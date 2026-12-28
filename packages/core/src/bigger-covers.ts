import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { FrontmatterChanges, VaultAdapter } from './adapters/vault-adapter.ts';
import { comparisonPage } from './bigger-covers-page.ts';
import { download, isBlank, MAX_COVER_ASPECT } from './covers/cache-cover.ts';
import { MAX_COVER_EDGE, measureCover, type CoverSize } from './covers/cover-budget.ts';
import { coverFileName, resolveCoverPath } from './covers/cover-path.ts';
import { coverSourceFor, isCoverSource, type CoverSource } from './covers/cover-source.ts';
import { spineColour } from './covers/dominant-colour.ts';
import sharp from './covers/sharp.ts';
import { findLargeArt } from './metadata/bigger-art.ts';
import type { HttpGet, MetadataOptions } from './metadata/index.ts';
import type { BookRecord } from './types.ts';

/**
 * Swapping small covers for bigger ones, one yes at a time.
 *
 * The first command that replaces a cover file (ADR-0258). Finding writes only to
 * the stage folder; `swapSteps` is the only thing here that replaces a cover, and
 * `undoSwap` the only thing that puts one back.
 */

/** Below `covers/`, where no `cover:` value can reach: only its file name is ever used. */
const REPLACED_DIR = 'replaced';

/**
 * Printed as it stands, never with a book's own title in it: a title is outside
 * text, and this line is made to be pasted into a shell.
 */
const UNDO = 'pnpm stacks covers --undo "<title>"';

/** What each cover file name says its bytes are. A swap keeps the name, so it keeps the format. */
const FORMATS: Readonly<Record<string, 'jpeg' | 'png' | 'webp'>> = {
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.png': 'png',
  '.webp': 'webp',
};

export interface CoverOffer {
  readonly title: string;
  readonly sourcePath: string;
  /** The cover's file name inside `covers/`. */
  readonly cover: string;
  readonly source: CoverSource;
  readonly foundTitle: string;
  readonly foundAuthor?: string;
  /** File names inside the stage folder, as the page shows them. */
  readonly oldImage: string;
  readonly newImage: string;
  readonly oldSize: CoverSize;
  readonly newSize: CoverSize;
  readonly oldHash: string;
  readonly newBytes: Buffer;
}

export interface FoundCovers {
  readonly offers: readonly CoverOffer[];
  readonly skipped: readonly { readonly title: string; readonly reason: string }[];
  /** Small covers with nothing bigger, every provider having answered. */
  readonly none: readonly string[];
  /** Small covers with nothing bigger so far, and a provider or image that did not arrive. */
  readonly unchecked: readonly string[];
}

export interface FindOptions extends MetadataOptions {
  /** Emptied and filled by each run: the page and its images. Never inside the vault. */
  readonly stage: string;
}

export async function findBiggerCovers(
  vault: VaultAdapter,
  get: HttpGet,
  options: FindOptions,
): Promise<FoundCovers> {
  await rm(options.stage, { recursive: true, force: true });
  // The page names private books, so only this account may read the folder.
  await mkdir(options.stage, { recursive: true, mode: 0o700 });

  const books = await vault.listBooks();
  const users = new Map<string, number>();
  for (const { cover } of books) {
    if (cover === undefined) continue;
    const name = coverFileName(cover).toLowerCase();
    users.set(name, (users.get(name) ?? 0) + 1);
  }

  const unfinished = await unfinishedSwaps(vault);
  const offers: CoverOffer[] = [];
  const skipped: { title: string; reason: string }[] = [];
  const none: string[] = [];
  const unchecked: string[] = [];

  for (const book of books) {
    if (book.cover === undefined) continue;
    const skip = (reason: string): void => {
      skipped.push({ title: book.title, reason });
    };

    // A second swap would record `unknown` as the old source, and undo would restore that.
    if (unfinished.has(book.sourcePath)) {
      skip(`an earlier swap was cut off. Put its old cover back with: ${UNDO}`);
      continue;
    }

    const blocked = await whyNotEditable(vault, book);
    if (blocked !== undefined) {
      skip(blocked);
      continue;
    }

    const cover = coverFileName(book.cover);
    const path = resolveCoverPath(vault.coverDir(), book.cover);
    const oldSize = path === undefined ? undefined : await measureCover(path);
    if (path === undefined || oldSize === undefined) {
      skip('its cover is missing or unreadable');
      continue;
    }
    if (longEdge(oldSize) > MAX_COVER_EDGE) continue;

    const format = FORMATS[extname(cover).toLowerCase()];
    if (format === undefined) {
      skip('its cover file is not named .jpg, .jpeg, .png or .webp');
      continue;
    }
    if ((users.get(cover.toLowerCase()) ?? 0) > 1) {
      skip('another note uses the same cover file');
      continue;
    }

    const search = await findLargeArt(book, get, options);
    let complete = search.allAnswered;
    let best: Pick<CoverOffer, 'source' | 'foundTitle' | 'newSize' | 'newBytes'> | undefined;
    let foundAuthor: string | undefined;

    for (const art of search.offers) {
      // The swap records this, so art from a host nobody listed is never offered.
      const source = coverSourceFor(art.url);
      if (source === 'unknown') continue;

      const bytes = await download(art.url, book.title);
      if (bytes === undefined) {
        complete = false;
        continue;
      }
      let usable: Awaited<ReturnType<typeof usableCover>>;
      try {
        usable = await usableCover(bytes, format);
      } catch {
        complete = false;
        continue;
      }
      if (usable === undefined) continue;
      if (longEdge(usable.size) <= longEdge(best?.newSize ?? MINIMUM)) continue;
      best = { source, foundTitle: art.title, newSize: usable.size, newBytes: usable.bytes };
      foundAuthor = art.author;
    }

    if (best === undefined) {
      (complete ? none : unchecked).push(book.title);
      continue;
    }

    const oldBytes = await readFile(path);
    const number = String(offers.length + 1);
    const oldImage = `${number}-old.${format}`;
    const newImage = `${number}-new.${format}`;
    await writeFile(join(options.stage, oldImage), oldBytes);
    await writeFile(join(options.stage, newImage), best.newBytes);
    offers.push({
      ...best,
      ...(foundAuthor === undefined ? {} : { foundAuthor }),
      title: book.title,
      sourcePath: book.sourcePath,
      cover,
      oldImage,
      newImage,
      oldSize,
      oldHash: hashOf(oldBytes),
    });
  }

  return { offers, skipped, none, unchecked };
}

/**
 * The size a new cover has to beat. A build stages a second, larger copy only of
 * a cover over this edge, so at or below it a picked-up book shows the shelf's copy.
 */
const MINIMUM: CoverSize = { width: MAX_COVER_EDGE, height: MAX_COVER_EDGE };

function longEdge({ width, height }: CoverSize): number {
  return Math.max(width, height);
}

function hashOf(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * A title with every control character shown as a space: a provider's or an import's title is outside
 * input, and a carriage return or an escape code in one could hide a line the owner reads.
 */
function printable(title: string): string {
  return title.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
}

/**
 * The bytes as they would be written, or `undefined` for a blank or a jacket
 * spread. Throws on an image cut short. Everything is judged after the picture is
 * turned upright and made opaque, because that is what the owner would see.
 */
async function usableCover(
  bytes: Buffer,
  format: 'jpeg' | 'png' | 'webp',
): Promise<{ bytes: Buffer; size: CoverSize } | undefined> {
  const served = await sharp(bytes).metadata();
  const asServed = served.format === format && !served.hasAlpha && (served.orientation ?? 1) === 1;
  const written = asServed
    ? bytes
    : await sharp(bytes)
        .rotate()
        .flatten({ background: '#ffffff' })
        .toFormat(format, { quality: 90 })
        .toBuffer();

  // Reads every pixel, so an image cut short throws here rather than in the vault.
  await sharp(written).stats();
  const { width, height } = await sharp(written).metadata();
  if (width / height > MAX_COVER_ASPECT || (await isBlank(written))) return undefined;
  return { bytes: written, size: { width, height } };
}

/** Why a swap would lose something in this note, or `undefined` when it would not. */
async function whyNotEditable(vault: VaultAdapter, book: BookRecord): Promise<string | undefined> {
  const held = await vault.keysWithValues(book.sourcePath);
  if (held === undefined) return 'its note cannot be edited safely';
  // Neither a swap nor an undo could bring back a source it cannot read.
  if (book.coverSource === undefined && held.has('cover_source')) {
    return 'its cover_source holds a value that cannot be read';
  }
  // Tried before a cover moves: one of these keys may share its value with another.
  const changes = {
    cover_source: 'unknown',
    ...(book.spineColor === undefined ? {} : { spine_color: 'unknown' }),
  };
  return (await vault.updateBook(book.sourcePath, changes, { preview: true }))
    ? undefined
    : 'its note cannot be edited safely';
}

/** Throws on a refusal: the steps after it depend on the note saying what it was told to. */
async function setKeys(
  vault: VaultAdapter,
  sourcePath: string,
  changes: FrontmatterChanges,
): Promise<void> {
  if (!(await vault.updateBook(sourcePath, changes))) {
    throw new Error('the note cannot be edited safely');
  }
}

/** What is needed to put one old cover back, written before anything is replaced. */
interface SwapRecord {
  readonly note: string;
  readonly cover: string;
  /** The old file's name inside `replaced/`. */
  readonly kept: string;
  readonly oldHash: string;
  readonly newHash: string;
  readonly oldSource?: CoverSource;
  /** Both present only when the swap changes the colour. */
  readonly oldSpine?: string;
  readonly newSpine?: string;
}

/**
 * One swap, a step at a time, so that stopping after any of them is a state the
 * tests can stand in. At every one the cover file is whole, and `cover_source`
 * is true of it or says `unknown`.
 */
export async function* swapSteps(
  vault: VaultAdapter,
  offer: CoverOffer,
  now: Date,
): AsyncGenerator<void, void, void> {
  const path = join(vault.coverDir(), offer.cover);
  const book = (await vault.listBooks()).find((b) => b.sourcePath === offer.sourcePath);
  if (
    book?.cover === undefined ||
    coverFileName(book.cover) !== offer.cover ||
    hashOf(await readFile(path)) !== offer.oldHash
  ) {
    throw new Error('the note or its cover changed after the page was made');
  }

  const blocked = await whyNotEditable(vault, book);
  if (blocked !== undefined) throw new Error(blocked);

  const replaced = join(vault.coverDir(), REPLACED_DIR);
  await mkdir(replaced, { recursive: true });
  const kept = `${now.toISOString().replace(/[:.]/g, '-')}-${offer.cover}`;
  const incoming = join(replaced, `${kept}.new`);

  // A colour set by hand is not the one read from the old cover, and stays.
  const oldSpine = await spineColour(path);
  const spineFollows =
    oldSpine !== undefined && book.spineColor?.toLowerCase() === oldSpine.toLowerCase();

  await writeFile(incoming, offer.newBytes);
  const newSpine = spineFollows ? await spineColour(incoming) : undefined;
  yield; // 1: the new cover is copied in beside the old one

  await copyFile(path, join(replaced, kept), constants.COPYFILE_EXCL);
  const record: SwapRecord = {
    note: offer.sourcePath,
    cover: offer.cover,
    kept,
    oldHash: offer.oldHash,
    newHash: hashOf(offer.newBytes),
    ...(book.coverSource === undefined ? {} : { oldSource: book.coverSource }),
    ...(newSpine === undefined || book.spineColor === undefined
      ? {}
      : { oldSpine: book.spineColor, newSpine }),
  };
  await writeFile(join(replaced, `${kept}.json`), `${JSON.stringify(record, null, 2)}\n`);
  yield; // 2: the old cover and its record are kept, so undo works from here on

  await setKeys(vault, offer.sourcePath, { cover_source: 'unknown' });
  yield; // 3: the source reads unknown

  await rename(incoming, path);
  yield; // 4: the cover is replaced

  await setKeys(vault, offer.sourcePath, {
    cover_source: offer.source,
    ...(newSpine === undefined ? {} : { spine_color: newSpine }),
  });
  yield; // 5: the source is recorded
}

/** The newest record of each note still in the vault, with that note. */
async function latestSwaps(
  vault: VaultAdapter,
): Promise<{ readonly book: BookRecord; readonly record: SwapRecord; readonly file: string }[]> {
  const replaced = join(vault.coverDir(), REPLACED_DIR);
  let names: string[];
  try {
    names = (await readdir(replaced)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    return [];
  }

  const latest = new Map<string, { record: SwapRecord; file: string }>();
  for (const name of names) {
    const file = join(replaced, name);
    const record = await readRecord(file);
    if (record === undefined) console.warn(`stacks: could not read the swap record ${name}`);
    else latest.set(record.note, { record, file });
  }

  return (await vault.listBooks()).flatMap((book) => {
    const swap = latest.get(book.sourcePath);
    return swap === undefined ? [] : [{ book, ...swap }];
  });
}

async function readRecord(path: string): Promise<SwapRecord | undefined> {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const { note, cover, kept, oldHash, newHash, oldSource, oldSpine, newSpine } = value;
  if (
    typeof note !== 'string' ||
    typeof cover !== 'string' ||
    typeof kept !== 'string' ||
    typeof oldHash !== 'string' ||
    typeof newHash !== 'string'
  ) {
    return undefined;
  }
  return {
    note,
    cover: coverFileName(cover),
    kept: coverFileName(kept),
    oldHash,
    newHash,
    ...(isCoverSource(oldSource) ? { oldSource } : {}),
    ...(typeof oldSpine === 'string' && typeof newSpine === 'string' ? { oldSpine, newSpine } : {}),
  };
}

async function currentHash(vault: VaultAdapter, cover: string): Promise<string | undefined> {
  try {
    return hashOf(await readFile(join(vault.coverDir(), cover)));
  } catch {
    return undefined;
  }
}

/** Notes, by path, whose swap or undo was cut off: the source still reads `unknown`. */
export async function unfinishedSwaps(vault: VaultAdapter): Promise<ReadonlySet<string>> {
  const notes = new Set<string>();
  for (const { book, record } of await latestSwaps(vault)) {
    if (book.coverSource !== 'unknown') continue;
    const hash = await currentHash(vault, record.cover);
    const stopped =
      hash === record.newHash || (hash === record.oldHash && record.oldSource !== 'unknown');
    if (stopped) notes.add(book.sourcePath);
  }
  return notes;
}

/** Puts one book's old cover back, from its newest record. Throws, naming why, when it will not. */
export async function undoSwap(vault: VaultAdapter, title: string): Promise<string> {
  const wanted = title.trim().toLowerCase();
  if (wanted.length === 0) throw new Error('--undo needs a title');
  const swaps = await latestSwaps(vault);
  const exact = swaps.filter(
    ({ book }) => book.title.toLowerCase() === wanted || book.sourcePath.toLowerCase() === wanted,
  );
  const matches =
    exact.length > 0
      ? exact
      : swaps.filter(({ book }) => book.title.toLowerCase().includes(wanted));

  const [match] = matches;
  if (match === undefined) {
    throw new Error(
      `no swapped cover for "${title}". If its note was renamed, the old file is still in covers/${REPLACED_DIR}/`,
    );
  }
  if (matches.length > 1) {
    const paths = matches.map(({ book }) => book.sourcePath).join(', ');
    throw new Error(`"${title}" fits more than one swapped book; give one of: ${paths}`);
  }

  const { book, record, file } = match;
  const hash = await currentHash(vault, record.cover);
  if (
    (hash !== record.oldHash && hash !== record.newHash) ||
    coverFileName(book.cover ?? '') !== record.cover
  ) {
    throw new Error(
      `the cover of "${printable(book.title)}" changed after the swap, so it is left alone; the old file is covers/${REPLACED_DIR}/${record.kept}`,
    );
  }

  const blocked = await whyNotEditable(vault, book);
  if (blocked !== undefined) {
    throw new Error(`the cover of "${printable(book.title)}" is left alone: ${blocked}`);
  }

  const replaced = join(vault.coverDir(), REPLACED_DIR);
  const old = await readFile(join(replaced, record.kept));
  if (hashOf(old) !== record.oldHash) {
    throw new Error(`the kept file covers/${REPLACED_DIR}/${record.kept} is not the old cover`);
  }

  // The swap's own order, for the same reason: never the wrong provider's name.
  if (hash !== record.oldHash) {
    await setKeys(vault, book.sourcePath, { cover_source: 'unknown' });
    const incoming = join(replaced, `${record.kept}.new`);
    await writeFile(incoming, old);
    await rename(incoming, join(vault.coverDir(), record.cover));
  }
  await setKeys(vault, book.sourcePath, {
    // `undefined` removes the key, on purpose: the note had none before the swap.
    cover_source: record.oldSource,
    // Only over the colour the swap wrote; one set by hand since then stays.
    ...(record.newSpine !== undefined && book.spineColor === record.newSpine
      ? { spine_color: record.oldSpine }
      : {}),
  });
  // Last, so an undo cut off can run again. The old cover's file stays.
  await rm(file);
  return printable(book.title);
}

export interface ReviewOptions extends FindOptions {
  readonly print: (line: string) => void;
  /** One question, one answer; `undefined` is the end of input. Left out, nothing is asked. */
  readonly ask?: (question: string) => Promise<string | undefined>;
}

/** The whole command: find, show, ask about each, swap on a yes. */
export async function reviewBiggerCovers(
  vault: VaultAdapter,
  get: HttpGet,
  options: ReviewOptions,
): Promise<void> {
  const { ask, print } = options;
  const found = await findBiggerCovers(vault, get, options);
  for (const { title, reason } of found.skipped) print(`  ${printable(title)}: skipped, ${reason}`);
  for (const title of found.none) print(`  ${printable(title)}: no bigger cover found`);
  for (const title of found.unchecked) print(`  ${printable(title)}: not fully checked, run again`);

  if (found.offers.length === 0) {
    print('no bigger covers to show');
    return;
  }

  const page = join(options.stage, 'index.html');
  await writeFile(page, comparisonPage(found.offers), 'utf8');
  print(`\n${String(found.offers.length)} bigger cover(s) to compare. Open this page:`);
  print(`  ${pathToFileURL(page).href}\n`);

  if (ask === undefined) {
    print('Nothing was asked and nothing changed. To swap covers, run it in a terminal');
    print('without --dry-run.');
    return;
  }

  let swapped = 0;
  for (const [index, offer] of found.offers.entries()) {
    const answer = await ask(
      `${String(index + 1)}. ${printable(offer.title)}: use the new cover? [y/N] `,
    );
    if (answer === undefined) break;
    if (!/^y(?:es)?$/i.test(answer.trim())) continue;

    let steps = 0;
    try {
      for await (const _step of swapSteps(vault, offer, new Date())) steps += 1;
      swapped += 1;
      print(`   swapped. To put the old cover back: ${UNDO}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // From the second step on the note or the cover may have changed already.
      print(
        steps < 2
          ? `   ! not swapped: ${reason}`
          : `   ! the swap did not finish: ${reason}. Put the old cover back with: ${UNDO}`,
      );
    }
  }
  print(`\n${String(swapped)} cover(s) swapped`);
}
