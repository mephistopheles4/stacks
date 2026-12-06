/**
 * What a published cover may hold besides its picture: an allowlist over JPEG segments, PNG chunks
 * and WebP chunks (STACKS-15, ADR-0208).
 *
 * One function, two callers. The publish stage copies a cover byte for byte only when this finds
 * nothing, and re-encodes it otherwise; the public-build inspector runs it again over the real
 * `dist/` and refuses a deploy on anything it names. Neither trusts the other, and both read this
 * list, so a change to it moves both.
 *
 * An allowlist for the reason `private:` fails closed and `looksLikeImage` admits three formats: a
 * kind nobody thought of is refused by default. Each kind is named in words and **never by a byte
 * from the file**, not a value and not a chunk type, because these names land in a deploy log.
 *
 * ⚠️ **It reads the kind and the length of each segment, never what a listed one holds.**
 * Text inside an ICC profile, bytes inside compressed picture data, slack inside a listed segment
 * or chunk whose length is not pinned (APP14, DQT, DHT, DAC, DNL, PNG's fixed-size chunks, the
 * WebP alpha and lossless tails), and a second frame repeated inside listed structure all pass
 * (ADR-0208's residuals).
 * No camera or editor writes the last three; a provider's crafted file is the threat model's
 * accepted "Provider bytes are trusted".
 *
 * Pure and zero-dep: no sharp, no file system.
 */

/** Said of a file whose signature is none of the three. The stage treats it as a missing cover. */
export const NOT_A_COVER_FORMAT = 'a format other than JPEG, PNG or WebP';
/** Said of a truncated file, or one whose lengths run past its end. Also a missing cover. */
export const UNREADABLE_STRUCTURE = 'a structure that cannot be read to its end';
const AFTER_THE_END = 'bytes after the end of the image';

/**
 * The kinds of content in `bytes` that are not on the list, each named once, in the order first
 * found. Empty means the file holds only listed structure.
 */
export function unlistedContent(bytes: Uint8Array): string[] {
  const found = new Set<string>();
  const say = (kind: string): void => {
    found.add(kind);
  };
  if (startsWith(bytes, 0, [0xff, 0xd8])) walkJpeg(bytes, say);
  else if (startsWith(bytes, 0, PNG_SIGNATURE)) walkPng(bytes, say);
  else if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') walkWebp(bytes, say);
  else say(NOT_A_COVER_FORMAT);
  return [...found];
}

type Say = (kind: string) => void;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** DQT, DHT, DAC, DRI and DNL: tables and counts a decoder needs, never text. */
const JPEG_TABLES = new Set([0xdb, 0xc4, 0xcc, 0xdd, 0xdc]);

/** Every start-of-frame marker: C0–CF except DHT (C4), JPG (C8) and DAC (CC). */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function walkJpeg(bytes: Uint8Array, say: Say): void {
  let at = 2;
  for (;;) {
    // Fill bytes: any number of 0xFF may precede a marker.
    while (bytes[at] === 0xff && bytes[at + 1] === 0xff) at += 1;
    if (at + 1 >= bytes.length || bytes[at] !== 0xff) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xd9) {
      if (at + 2 !== bytes.length) say(AFTER_THE_END);
      return;
    }
    if (at + 3 >= bytes.length) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    const kind = jpegSegmentKind(marker, bytes, at + 4, length - 2);
    if (kind !== undefined) say(kind);
    at = marker === 0xda ? skipEntropyCoded(bytes, end) : end;
  }
}

/** Where the next marker after a scan's entropy-coded data starts, or the end of the file. */
function skipEntropyCoded(bytes: Uint8Array, from: number): number {
  let at = from;
  while (at + 1 < bytes.length) {
    if (bytes[at] === 0xff) {
      const next = bytes[at + 1] ?? 0;
      // A stuffed zero, or a restart marker, is part of the scan.
      if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) return at;
    }
    at += 1;
  }
  return bytes.length;
}

/** What a JPEG segment is, in words, or `undefined` when it is on the list. */
function jpegSegmentKind(
  marker: number,
  bytes: Uint8Array,
  payload: number,
  size: number,
): string | undefined {
  if (JPEG_TABLES.has(marker) || isStartOfFrame(marker) || marker === 0xda) return undefined;
  const id = (text: string): boolean =>
    size >= text.length && ascii(bytes, payload, text.length) === text;
  switch (marker) {
    case 0xe0:
      if (id('JFXX\0')) return 'a thumbnail';
      if (!id('JFIF\0')) return 'an APP0 segment';
      // The standard JFIF header is 14 bytes; its last two are the thumbnail's width and height.
      if (size === 14 && bytes[payload + 12] === 0 && bytes[payload + 13] === 0) return undefined;
      return 'a thumbnail';
    case 0xe1:
      if (id('Exif\0')) return 'EXIF';
      if (id('http://ns.adobe.com/')) return 'XMP';
      return 'an APP1 segment';
    case 0xe2:
      if (id('ICC_PROFILE\0')) return undefined;
      if (id('MPF\0')) return 'a second image';
      return 'an unlisted APP segment';
    case 0xed:
      return 'IPTC or a Photoshop block';
    case 0xee:
      return id('Adobe') ? undefined : 'an unlisted APP segment';
    case 0xfe:
      return 'a JPEG comment';
    default:
      return marker >= 0xe0 && marker <= 0xef
        ? 'an unlisted APP segment'
        : 'an unlisted JPEG marker';
  }
}

/** Colour, transparency and pixel-size chunks, and the four a PNG cannot do without. */
const PNG_LISTED = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'cHRM',
  'gAMA',
  'iCCP',
  'sBIT',
  'sRGB',
  'cICP',
  'pHYs',
  'bKGD',
]);

const PNG_NAMED: Readonly<Record<string, string>> = {
  tEXt: 'PNG text',
  zTXt: 'PNG text',
  iTXt: 'PNG text',
  eXIf: 'EXIF',
  acTL: 'an animation',
  fcTL: 'an animation',
  fdAT: 'an animation',
};

function walkPng(bytes: Uint8Array, say: Say): void {
  let at = PNG_SIGNATURE.length;
  for (;;) {
    if (at + 8 > bytes.length) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    const length = uint32BE(bytes, at);
    const type = ascii(bytes, at + 4, 4);
    const end = at + 12 + length;
    if (end > bytes.length) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    // XMP rides in a text chunk under one fixed keyword (iTXt by the spec, zTXt as libvips writes
    // it), and is named as what it is.
    const xmp =
      (type === 'iTXt' || type === 'zTXt') && ascii(bytes, at + 8, 18) === 'XML:com.adobe.xmp\0';
    if (xmp) say('XMP');
    else if (!PNG_LISTED.has(type)) say(PNG_NAMED[type] ?? 'an unlisted PNG chunk');
    if (type === 'IEND') {
      if (end !== bytes.length) say(AFTER_THE_END);
      return;
    }
    at = end;
  }
}

const WEBP_LISTED = new Set(['VP8X', 'ICCP', 'ALPH', 'VP8 ', 'VP8L']);

const WEBP_NAMED: Readonly<Record<string, string>> = {
  EXIF: 'EXIF',
  'XMP ': 'XMP',
  ANIM: 'an animation',
  ANMF: 'an animation',
};

function walkWebp(bytes: Uint8Array, say: Say): void {
  const riffEnd = 8 + uint32LE(bytes, 4);
  if (riffEnd > bytes.length) {
    say(UNREADABLE_STRUCTURE);
    return;
  }
  if (riffEnd < bytes.length) say(AFTER_THE_END);
  let at = 12;
  while (at < riffEnd) {
    if (at + 8 > riffEnd) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    const type = ascii(bytes, at, 4);
    const size = uint32LE(bytes, at + 4);
    // An odd-sized chunk carries one pad byte.
    const end = at + 8 + size + (size % 2);
    if (end > riffEnd) {
      say(UNREADABLE_STRUCTURE);
      return;
    }
    if (!WEBP_LISTED.has(type)) say(WEBP_NAMED[type] ?? 'an unlisted WebP chunk');
    at = end;
  }
}

function startsWith(bytes: Uint8Array, at: number, expected: readonly number[]): boolean {
  return expected.every((byte, index) => bytes[at + index] === byte);
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  let text = '';
  for (let index = at; index < at + length && index < bytes.length; index++) {
    text += String.fromCharCode(bytes[index] ?? 0);
  }
  return text;
}

function uint32BE(bytes: Uint8Array, at: number): number {
  return (
    (bytes[at] ?? 0) * 0x1000000 +
    (((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0))
  );
}

function uint32LE(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16)) +
    (bytes[at + 3] ?? 0) * 0x1000000
  );
}
