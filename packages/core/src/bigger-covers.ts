import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { VaultAdapter } from './adapters/vault-adapter.ts';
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
  await mkdir(options.stage, { recursive: true });

  const books = await vault.listBooks();
  const users = new Map<string, number>();
  for (const { cover } of books) {
    if (cover === undefined) continue;
    const name = coverFileName(cover).toLowerCase();
    users.set(name, (users.get(name) ?? 0) + 1);
  }

  const offers: CoverOffer[] = [];
  const skipped: { title: string; reason: string }[] = [];
  const none: string[] = [];
  const unchecked: string[] = [];

  for (const book of books) {
    if (book.cover === undefined) continue;
    const skip = (reason: string): void => {
      skipped.push({ title: book.title, reason });
    };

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
      const usable = await usableCover(bytes, format);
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

/** The size a new cover has to beat. */
const MINIMUM: CoverSize = { width: MAX_COVER_EDGE, height: MAX_COVER_EDGE };

function longEdge({ width, height }: CoverSize): number {
  return Math.max(width, height);
}

function hashOf(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The bytes as they would be written, or `undefined` for anything that is not one whole cover. */
async function usableCover(
  bytes: Buffer,
  format: 'jpeg' | 'png' | 'webp',
): Promise<{ bytes: Buffer; size: CoverSize } | undefined> {
  try {
    const metadata = await sharp(bytes).metadata();
    const { width, height } = metadata;
    if (width / height > MAX_COVER_ASPECT) return undefined;
    // Reads every pixel, so an image cut short throws here rather than in the vault.
    await sharp(bytes).stats();
    if (await isBlank(bytes)) return undefined;

    const written =
      metadata.format === format
        ? bytes
        : await sharp(bytes)
            .flatten({ background: '#ffffff' })
            .toFormat(format, { quality: 90 })
            .toBuffer();
    return { bytes: written, size: { width, height } };
  } catch {
    return undefined;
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
  readonly newSource: CoverSource;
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
): AsyncGenerator<string, void, void> {
  const path = join(vault.coverDir(), offer.cover);
  const book = (await vault.listBooks()).find((b) => b.sourcePath === offer.sourcePath);
  if (
    book?.cover === undefined ||
    coverFileName(book.cover) !== offer.cover ||
    hashOf(await readFile(path)) !== offer.oldHash
  ) {
    throw new Error('the note or its cover changed after the page was made');
  }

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
  yield 'new cover copied in beside the old one';

  await copyFile(path, join(replaced, kept), constants.COPYFILE_EXCL);
  const record: SwapRecord = {
    note: offer.sourcePath,
    cover: offer.cover,
    kept,
    oldHash: offer.oldHash,
    newHash: hashOf(offer.newBytes),
    newSource: offer.source,
    ...(book.coverSource === undefined ? {} : { oldSource: book.coverSource }),
    ...(newSpine === undefined || book.spineColor === undefined
      ? {}
      : { oldSpine: book.spineColor, newSpine }),
  };
  await writeFile(join(replaced, `${kept}.json`), `${JSON.stringify(record, null, 2)}\n`);
  yield 'old cover kept';

  await vault.updateBook(offer.sourcePath, { cover_source: 'unknown' });
  yield 'source marked unknown';

  await rename(incoming, path);
  yield 'cover replaced';

  await vault.updateBook(offer.sourcePath, {
    cover_source: offer.source,
    ...(newSpine === undefined ? {} : { spine_color: newSpine }),
  });
  yield 'source recorded';
}

/** The newest record of each note still in the vault, with that note. */
async function latestSwaps(
  vault: VaultAdapter,
): Promise<{ readonly book: BookRecord; readonly record: SwapRecord }[]> {
  const replaced = join(vault.coverDir(), REPLACED_DIR);
  let names: string[];
  try {
    names = (await readdir(replaced)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    return [];
  }

  const latest = new Map<string, SwapRecord>();
  for (const name of names) {
    const record = await readRecord(join(replaced, name));
    if (record === undefined) console.warn(`stacks: could not read the swap record ${name}`);
    else latest.set(record.note, record);
  }

  return (await vault.listBooks()).flatMap((book) => {
    const record = latest.get(book.sourcePath);
    return record === undefined ? [] : [{ book, record }];
  });
}

async function readRecord(path: string): Promise<SwapRecord | undefined> {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const { note, cover, kept, oldHash, newHash, newSource, oldSource, oldSpine, newSpine } = value;
  if (
    typeof note !== 'string' ||
    typeof cover !== 'string' ||
    typeof kept !== 'string' ||
    typeof oldHash !== 'string' ||
    typeof newHash !== 'string' ||
    !isCoverSource(newSource)
  ) {
    return undefined;
  }
  return {
    note,
    cover: coverFileName(cover),
    kept: coverFileName(kept),
    oldHash,
    newHash,
    newSource,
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

/** Titles whose swap, or undo, was cut off: the source still reads `unknown`. */
export async function unfinishedSwaps(vault: VaultAdapter): Promise<string[]> {
  const titles: string[] = [];
  for (const { book, record } of await latestSwaps(vault)) {
    if (book.coverSource !== 'unknown') continue;
    const hash = await currentHash(vault, record.cover);
    const stopped =
      hash === record.newHash || (hash === record.oldHash && record.oldSource !== 'unknown');
    if (stopped) titles.push(book.title);
  }
  return titles;
}

/** Puts one book's old cover back, from its newest record. Throws, naming why, when it will not. */
export async function undoSwap(vault: VaultAdapter, title: string): Promise<string> {
  const wanted = title.trim().toLowerCase();
  const swaps = await latestSwaps(vault);
  const exact = swaps.filter(
    ({ book }) => book.title.toLowerCase() === wanted || book.sourcePath.toLowerCase() === wanted,
  );
  const matches =
    exact.length > 0
      ? exact
      : swaps.filter(({ book }) => book.title.toLowerCase().includes(wanted));

  const [match] = matches;
  if (match === undefined) throw new Error(`no swapped cover for "${title}"`);
  if (matches.length > 1) {
    const paths = matches.map(({ book }) => book.sourcePath).join(', ');
    throw new Error(`"${title}" fits more than one swapped book; give one of: ${paths}`);
  }

  const { book, record } = match;
  const hash = await currentHash(vault, record.cover);
  if (
    (hash !== record.oldHash && hash !== record.newHash) ||
    coverFileName(book.cover ?? '') !== record.cover
  ) {
    throw new Error(
      `the cover of "${book.title}" changed after the swap, so it is left alone; the old file is covers/${REPLACED_DIR}/${record.kept}`,
    );
  }

  const replaced = join(vault.coverDir(), REPLACED_DIR);
  const old = await readFile(join(replaced, record.kept));
  if (hashOf(old) !== record.oldHash) {
    throw new Error(`the kept file covers/${REPLACED_DIR}/${record.kept} is not the old cover`);
  }

  // The swap's own order, for the same reason: never the wrong provider's name.
  if (hash !== record.oldHash) {
    await vault.updateBook(book.sourcePath, { cover_source: 'unknown' });
    const incoming = join(replaced, `${record.kept}.new`);
    await writeFile(incoming, old);
    await rename(incoming, join(vault.coverDir(), record.cover));
  }
  await vault.updateBook(book.sourcePath, {
    cover_source: record.oldSource,
    // Only over the colour the swap wrote; one set by hand since then stays.
    ...(record.newSpine !== undefined && book.spineColor === record.newSpine
      ? { spine_color: record.oldSpine }
      : {}),
  });
  return book.title;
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

  for (const title of await unfinishedSwaps(vault)) {
    print(`! ${title}: an earlier swap was cut off; repair it with: covers --undo "${title}"`);
  }

  const found = await findBiggerCovers(vault, get, options);
  for (const { title, reason } of found.skipped) print(`  ${title}: skipped, ${reason}`);
  for (const title of found.none) print(`  ${title}: no bigger cover found`);
  for (const title of found.unchecked) print(`  ${title}: not fully checked, run again`);

  if (found.offers.length === 0) {
    print('no bigger covers to show');
    return;
  }

  const page = join(options.stage, 'index.html');
  await writeFile(page, comparisonPage(found.offers), 'utf8');
  print(`\n${String(found.offers.length)} bigger cover(s) to compare. Open this page:`);
  print(`  ${pathToFileURL(page).href}\n`);

  let swapped = 0;
  for (const [index, offer] of (ask === undefined ? [] : found.offers).entries()) {
    const answer = await ask?.(`${String(index + 1)}. ${offer.title}: use the new cover? [y/N] `);
    if (answer === undefined) break;
    if (!/^y(?:es)?$/i.test(answer.trim())) continue;

    try {
      for await (const _step of swapSteps(vault, offer, new Date()));
      swapped += 1;
      print(`   swapped; put it back with: covers --undo "${offer.title}"`);
    } catch (error) {
      print(`   ! not swapped: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  print(`\n${String(swapped)} cover(s) swapped`);
}
