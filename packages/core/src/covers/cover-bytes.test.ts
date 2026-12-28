/**
 * The cover allowlist: what a published cover may hold besides its picture (STACKS-15).
 *
 * Every plant is first shown to carry what it plants, through sharp where sharp sees it and through
 * the bytes where it does not, so a walk that missed a kind cannot pass by being handed a file that
 * never had it. Every planted string is invented (ADR-0004).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';
import { FIXTURE_VAULT, plantedCover, type PlantedCoverOptions } from '../test-support.ts';
import { unlistedContent } from './cover-bytes.ts';

const plant = (options: PlantedCoverOptions = {}): Promise<Buffer> => plantedCover(20, 30, options);

const blank = (): Sharp =>
  sharp({ create: { width: 20, height: 30, channels: 3, background: '#2f6d7a' } });

/** The chunk types a PNG holds, in order, read off its bytes. */
function pngChunkTypes(bytes: Buffer): string[] {
  const types: string[] = [];
  for (let at = 8; at + 8 <= bytes.length; at += 12 + bytes.readUInt32BE(at)) {
    types.push(bytes.subarray(at + 4, at + 8).toString('latin1'));
  }
  return types;
}

/** One JPEG marker segment: `FF`, the marker, a two-byte length counting itself, the payload. */
function jpegSegment(marker: number, payload: Buffer): Buffer {
  const length = Buffer.alloc(2);
  length.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, payload]);
}

describe('unlistedContent: what sharp writes is listed', () => {
  it.each([
    ['a baseline JPEG', () => blank().jpeg().toBuffer()],
    ['a progressive JPEG', () => blank().jpeg({ progressive: true }).toBuffer()],
    [
      'the JPEG the stage writes',
      () => blank().jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer(),
    ],
    ['a JPEG with an ICC profile', () => blank().withIccProfile('srgb').jpeg().toBuffer()],
    ['a PNG', () => blank().png().toBuffer()],
    ['a palette PNG', () => blank().png({ palette: true }).toBuffer()],
    ['a PNG with an ICC profile', () => blank().withIccProfile('srgb').png().toBuffer()],
    ['a WebP', () => blank().webp().toBuffer()],
    ['a WebP with an ICC profile', () => blank().withIccProfile('srgb').webp().toBuffer()],
    [
      'a WebP with alpha',
      () =>
        sharp({ create: { width: 20, height: 30, channels: 4, background: '#2f6d7a80' } })
          .webp()
          .toBuffer(),
    ],
  ] as const)('%s', async (_, write) => {
    expect(unlistedContent(await write())).toEqual([]);
  });

  it('every committed fixture cover', () => {
    const dir = join(FIXTURE_VAULT, 'Library', 'covers');
    const files = readdirSync(dir).filter((name) => /\.(png|jpe?g|webp)$/i.test(name));
    expect(files.length, 'the fixture vault has covers to read').toBeGreaterThan(5);
    for (const name of files) {
      const bytes = readFileSync(join(dir, name));
      // The one fixture planted with EXIF and XMP is over the shelf cap and is re-encoded by design.
      const expected = name === 'signal-and-sediment.png' ? ['EXIF', 'XMP'] : [];
      expect(unlistedContent(bytes), name).toEqual(expected);
    }
  });
});

describe('unlistedContent: each planted kind is named', () => {
  it.each([
    ['EXIF in a JPEG', { format: 'jpeg', exif: true }, 'EXIF'],
    ['XMP in a JPEG', { format: 'jpeg', xmp: true }, 'XMP'],
    ['EXIF in a PNG', { exif: true }, 'EXIF'],
    ['XMP in a PNG', { xmp: true }, 'XMP'],
    ['EXIF in a WebP', { format: 'webp', exif: true }, 'EXIF'],
    ['XMP in a WebP', { format: 'webp', xmp: true }, 'XMP'],
    ['IPTC in a JPEG', { format: 'jpeg', iptc: true }, 'IPTC or a Photoshop block'],
    ['text in a PNG', { text: true }, 'PNG text'],
  ] as const)('%s, which sharp also sees', async (_, options, kind) => {
    const bytes = await plant(options);
    const seen = await sharp(bytes).metadata();
    expect(
      seen.exif ?? seen.xmp ?? seen.iptc ?? seen.comments,
      'the plant carries it',
    ).toBeDefined();
    expect(unlistedContent(bytes)).toContain(kind);
  });

  it('a JPEG comment, which sharp does not see', async () => {
    const bytes = await plant({ format: 'jpeg', comment: true });
    expect(bytes.includes(Buffer.from([0xff, 0xfe])), 'a COM marker is in the bytes').toBe(true);
    expect(unlistedContent(bytes)).toEqual(['a JPEG comment']);
  });

  it('an MPF segment, the index of a second image', async () => {
    const bytes = await plant({ format: 'jpeg', mpf: true });
    expect(bytes.includes(Buffer.from('MPF\0', 'latin1'))).toBe(true);
    expect(unlistedContent(bytes)).toEqual(['a second image']);
  });

  it.each(['jfif', 'jfxx'] as const)('a %s thumbnail', async (thumbnail) => {
    const bytes = await plant({ format: 'jpeg', thumbnail });
    const id = thumbnail === 'jfif' ? 'JFIF\0' : 'JFXX\0';
    expect(bytes.includes(Buffer.from(id, 'latin1')), `a ${id} segment is in the bytes`).toBe(true);
    expect(unlistedContent(bytes)).toEqual(['a thumbnail']);
  });

  it('a JFIF header with no thumbnail is listed', () => {
    const header = Buffer.from([0x4a, 0x46, 0x49, 0x46, 0x00, 1, 2, 0, 0, 1, 0, 1, 0, 0]);
    const segment = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 16]), header]);
    return blank()
      .jpeg()
      .toBuffer()
      .then((jpeg) => {
        expect(
          unlistedContent(Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)])),
        ).toEqual([]);
      });
  });

  it('a tIME chunk, which no one listed', async () => {
    const bytes = await plant({ timeChunk: true });
    expect(pngChunkTypes(bytes)).toContain('tIME');
    expect(unlistedContent(bytes)).toEqual(['an unlisted PNG chunk']);
  });

  it.each(['jpeg', 'png', 'webp'] as const)('bytes after the end of a %s', async (format) => {
    const clean = await plant({ format });
    const bytes = await plant({ format, trailing: true });
    expect(bytes.length, 'the plant is longer than the clean file').toBeGreaterThan(clean.length);
    expect(unlistedContent(bytes)).toEqual(['bytes after the end of the image']);
  });

  it('a file that is not an image', () => {
    expect(unlistedContent(Buffer.from('pretend jpeg'))).toEqual([
      'a format other than JPEG, PNG or WebP',
    ]);
    expect(unlistedContent(new Uint8Array())).toEqual(['a format other than JPEG, PNG or WebP']);
  });

  it.each(['jpeg', 'png', 'webp'] as const)('a truncated %s', async (format) => {
    const bytes = await plant({ format });
    expect(unlistedContent(bytes.subarray(0, bytes.length - 5))).toEqual([
      'a structure that cannot be read to its end',
    ]);
  });

  it('names each kind once, and never a byte from the file', async () => {
    const bytes = await plant({ format: 'jpeg', exif: true, xmp: true, comment: true, iptc: true });
    const doubled = Buffer.concat([
      bytes.subarray(0, 2),
      Buffer.from([0xff, 0xfe, 0x00, 0x06]),
      Buffer.from('More', 'latin1'),
      bytes.subarray(2),
    ]);
    const kinds = unlistedContent(doubled);
    expect(kinds.toSorted()).toEqual(
      ['EXIF', 'IPTC or a Photoshop block', 'XMP', 'a JPEG comment'].toSorted(),
    );
    expect(kinds.join(' ')).not.toMatch(/Invented|More/);
  });

  it('lists the same JPEG markers before the picture and after it, and no other', async () => {
    const jpeg = await plant({ format: 'jpeg' });
    const text = Buffer.from('Invented', 'latin1');
    const end = jpeg.length - 2;
    const listedAt = (at: number): number[] => {
      const listed: number[] = [];
      for (let marker = 0x01; marker < 0xff; marker++) {
        // The scan and the end of the image are not segments a reader steps over.
        if (marker === 0xd9 || marker === 0xda) continue;
        const bytes = Buffer.concat([
          jpeg.subarray(0, at),
          jpegSegment(marker, text),
          jpeg.subarray(at),
        ]);
        if (unlistedContent(bytes).length === 0) listed.push(marker);
      }
      return listed;
    };

    const framesAndTables = [
      ...[0xc0, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7],
      ...[0xc9, 0xca, 0xcb, 0xcc, 0xcd, 0xce, 0xcf],
    ];
    const restarts = [0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7];
    const counts = [0xdb, 0xdc, 0xdd];
    expect(listedAt(2)).toEqual([...framesAndTables, ...counts]);
    // After a scan, a restart marker is part of the scan.
    expect(listedAt(end)).toEqual([...framesAndTables, ...restarts, ...counts]);
  });

  it.each([
    [
      'an APP0 segment the size of a JFIF header, under another name',
      () => jpegSegment(0xe0, Buffer.from('Invented txt\0\0', 'latin1')),
      'an APP0 segment',
    ],
    [
      'a JFIF header longer than the standard one',
      () =>
        jpegSegment(
          0xe0,
          Buffer.concat([
            Buffer.from([0x4a, 0x46, 0x49, 0x46, 0x00, 1, 2, 0, 0, 1, 0, 1, 0, 0]),
            Buffer.from('Invented', 'latin1'),
          ]),
        ),
      'a thumbnail',
    ],
    [
      // Shaped as a listed table but for its first byte, so only its place gives it away.
      'bytes between two segments',
      () =>
        Buffer.concat([
          jpegSegment(0xee, Buffer.from('Adobe\0\0\0\0\0\0\0', 'latin1')),
          Buffer.from([0x00, 0xdb, 0x00, 0x0a]),
          Buffer.from('Invented', 'latin1'),
        ]),
      'a structure that cannot be read to its end',
    ],
  ] as const)('%s', async (_, planted, kind) => {
    const jpeg = await plant({ format: 'jpeg' });
    const bytes = Buffer.concat([jpeg.subarray(0, 2), planted(), jpeg.subarray(2)]);
    expect(unlistedContent(bytes)).toEqual([kind]);
  });

  it('a private chunk is named without its type', async () => {
    const png = await plant();
    const body = Buffer.from('prVtInvented', 'latin1');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length - 4);
    const bytes = Buffer.concat([
      png.subarray(0, 33),
      length,
      body,
      Buffer.alloc(4),
      png.subarray(33),
    ]);
    expect(unlistedContent(bytes)).toEqual(['an unlisted PNG chunk']);
  });
});
