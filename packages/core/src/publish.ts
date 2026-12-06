import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { HELD_COVER_EDGE, MAX_COVER_EDGE, measureCover } from './covers/cover-budget.ts';
import { NOT_A_COVER_FORMAT, UNREADABLE_STRUCTURE, unlistedContent } from './covers/cover-bytes.ts';
import { coverFileName, resolveCoverPath } from './covers/cover-path.ts';
import { buildLibrary, idFor, type Library } from './library.ts';
import type { BookRecord } from './types.ts';
import type { NewWishlistEntry } from './wishlist-report.ts';
import type { VaultAdapter } from './adapters/vault-adapter.ts';

/**
 * Stages everything the static site needs into one folder.
 *
 * `stacks build --public` writes here; `astro build` then folds this folder
 * into `dist/`. Keeping the two steps separate means the CLI never has to know
 * how the site is built, and the site never has to know where the vault is.
 *
 * One part of a note's body is staged, and only one: its `## Thoughts`
 * section, as `notes/<id>.json`, read through the adapter's
 * `readPublicSection`, which never hands back the rest. `library.json` still
 * carries no body text in any build — `BookRecord` has no body field to leak
 * (invariant 2).
 */

/** Where each book's published Thoughts are staged, as `notes/<id>.json`. */
const NOTES_DIR = 'notes';

/**
 * The notes stage's switch, and **the only sanctioned way to undo it**.
 *
 * `false` reads no note and writes no file, but still prunes `notes/`, so the
 * next build empties the folder and the next deploy takes every file off the
 * site. Spec §4's undo: switch the stage off, never revert it bare — a bare
 * revert removes the prune with the stage, and the files the last build staged
 * into `packages/site/public/` would reach `dist/` and deploy again. Keep the
 * `/notes/*` block in `_headers` too.
 *
 * **The gates follow it**, so the takedown deploy can run: G2's presence and
 * mark tests and `gate:public`'s presence check read this constant, and with
 * it off they assert that no notes file and no `thoughts` mark ships instead.
 * G2's other split tests force the stage on through `publishThoughts`.
 * Exported for them, never for another stage. See `docs/commands.md`.
 */
export const PUBLISH_THOUGHTS = true;

/**
 * The held stage's switch, and the only sanctioned way to undo it, on
 * `PUBLISH_THOUGHTS`'s pattern (spec §4).
 *
 * `false` stages no held copy and names none, but still prunes `held-covers/`,
 * so the next build empties the folder and the next deploy takes every copy off
 * the site. Never a bare revert: that removes the prune with the stage, and the
 * copies the last build staged into `packages/site/public/` would deploy again.
 * Keep the `/held-covers/*` block in `_headers` too. `gate:public`'s held-tier
 * checks read this constant, and switched off they assert that no copy and no
 * `heldCover` ships. Exported for them, never for another stage.
 */
export const PUBLISH_HELD_COVERS = true;

/**
 * Where each held copy is staged, as `held-covers/<name>`: a **sibling** of
 * `covers/`, never a folder inside it. G15 (`cover-budget`), the covers prune,
 * `withLocalCovers` and `orphan-cover` all read `covers/`, and a subfolder would
 * have had to be taught to each (spec §3.3).
 */
const HELD_DIR = 'held-covers';

export interface PublishOptions {
  readonly isPublic: boolean;
  readonly now?: Date;
  /**
   * The notes stage's switch for this one call: whether it reads and writes
   * Thoughts, `PUBLISH_THOUGHTS` when unset. Off, it still prunes `notes/`. An
   * option as well as a constant so a test can drive the off path the constant
   * never takes. Not the `thoughts` mark a book carries in `library.json`.
   */
  readonly publishThoughts?: boolean;
  /**
   * Whether the held stage stages copies; `PUBLISH_HELD_COVERS` when unset.
   * Off, it still prunes `held-covers/`. An option for `publishThoughts`'s
   * reason.
   */
  readonly heldCovers?: boolean;
}

export interface PublishResult {
  readonly library: Library;
  readonly libraryPath: string;
  readonly coversCopied: number;
  readonly coversMissing: readonly string[];
  /** How many `notes/<id>.json` files this build wrote: a count, never a title. */
  readonly notesWritten: number;
}

export async function publish(
  books: readonly BookRecord[],
  vault: VaultAdapter,
  assetsDir: string,
  options: PublishOptions,
): Promise<PublishResult> {
  await mkdir(assetsDir, { recursive: true });

  // One kind of book does not leave the machine: `private: true` ones, because
  // the owner said so. The shelf is published by a pipeline that never asks
  // again — a book is public the moment `stacks add` finishes — and this is the
  // per-book way to say no. A wishlist book is no longer held back for being
  // unowned (#603, ADR-0170): the floor stacks draw them, and `private` is the
  // control.
  //
  // Filtered here rather than in `buildLibrary`, so a local index still shows
  // you everything on your own machine. Private means "not published", not
  // "hidden from you".
  const shelved = options.isPublic ? books.filter(isPublishable) : books;

  // Before `library.json` is written, because the prune's signal that the
  // folder is ours is the previous build's `library.json`.
  const notesWrittenFor = await stageNotes(
    (options.publishThoughts ?? PUBLISH_THOUGHTS) ? books.filter(isPublishable) : [],
    vault,
    assetsDir,
  );

  const built = buildLibrary(shelved, {
    isPublic: options.isPublic,
    notesWrittenFor,
    ...(options.now === undefined ? {} : { now: options.now }),
  });

  const { copied, missing } = await copyCovers(shelved, vault, assetsDir);

  // Through the shelf stage's own filter, `shelved`, and never the notes
  // stage's: held copies follow the shelf covers, so `publish()`'s local mode
  // stages one for every book it shelves (spec §3.2, #377). A plain
  // `stacks build` never runs the publisher and stages none.
  const held = await stageHeldCovers(
    (options.heldCovers ?? PUBLISH_HELD_COVERS) ? shelved : [],
    vault,
    assetsDir,
  );

  // Measured after copying, from the files that actually shipped.
  const measured = withHeldCovers(await withCoverAspects(built, assetsDir), held);

  // Every `cover:` in a public build points at the copy beside it and nowhere
  // else. A hand-edited or imported note may carry `//elsewhere.example/x.png`
  // or an absolute `http` URL, and the shelf passes those straight to an <img>
  // src — which would have a visitor's browser fetching from a third party, and
  // leaking their IP to whatever host the note happened to name.
  const library = options.isPublic ? withLocalCovers(measured) : measured;

  const libraryPath = join(assetsDir, 'library.json');
  await writeFile(libraryPath, `${JSON.stringify(library, null, 2)}\n`, 'utf8');

  // The share image is *not* written here, and used to be. `og.png` is now
  // committed brand art sitting in the same folder this stages into, so a build
  // that rendered one would overwrite the designed card with a generated one
  // every time — silently, since both are a 1200x630 PNG at that path.
  // `gate:public` still checks it reaches `dist/` and is not a truncated file.

  return {
    library,
    libraryPath,
    coversCopied: copied,
    coversMissing: missing,
    notesWritten: notesWrittenFor.size,
  };
}

/**
 * Whether a public build publishes this book: any book not marked private.
 *
 * **`private` is the only control** (#603, ADR-0170). A wishlist book ships as any other does: its
 * `library.json` entry, its cover and held cover, its Thoughts and its place in Ask the library.
 * It used to be held back for being unowned, and the owner decided that the list of what they mean
 * to read is theirs to publish or not, book by book. `private` fails closed at parse, so
 * `private: yes` is private here too.
 *
 * One predicate, two callers: the public shelf filter, and the notes stage,
 * which asks it **in both of `publish()`'s modes** (spec §3.2). So `publish()`
 * in its local mode stands a private book on the shelf and picks it up to its
 * card's lines, never its Thoughts — you see what a visitor sees. (The plain
 * `stacks build` index never runs `publish()` and stages nothing.)
 */
function isPublishable(book: BookRecord): boolean {
  return book.private !== true;
}

/**
 * Writes `notes/<id>.json` for every candidate whose note carries a
 * `## Thoughts` section, prunes the folder to exactly those files, and returns
 * the `sourcePath` of each book it wrote for.
 *
 * The one stage that ships note-body text (invariant 2). It reads through
 * `readPublicSection`, which hands back the section and never the body.
 * `publish()` hands it only books `isPublishable` admits, in both of its
 * modes, so a private book's Thoughts are never read for a build
 * at all — and none at all when the stage is switched off, which still prunes.
 *
 * **A note that cannot be read is skipped with a warning**, never a failed
 * build (invariant 3): it can be deleted or locked between `listBooks` and
 * this second read.
 *
 * ⚠️ **An id two publishable books share gets no file.** `idFor` hashes the
 * ISBN, so two notes with one title and one ISBN collide, and one file would
 * carry whichever was read last under the other's name. A private duplicate is
 * never a candidate, so it cannot reach a public book's file this way.
 */
async function stageNotes(
  candidates: readonly BookRecord[],
  vault: VaultAdapter,
  assetsDir: string,
): Promise<ReadonlySet<string>> {
  const byId = new Map<string, BookRecord[]>();
  for (const book of candidates) {
    const id = idFor(book);
    byId.set(id, [...(byId.get(id) ?? []), book]);
  }

  const files = new Map<string, readonly string[]>();
  const written = new Set<string>();
  for (const [id, records] of byId) {
    const [record, ...others] = records;
    if (record === undefined) continue;
    if (others.length > 0) {
      console.warn(
        `stacks: wrote no Thoughts for ${records.map((book) => book.sourcePath).join(', ')} — ` +
          'they share one book id, so one file could carry another note’s text',
      );
      continue;
    }

    let paragraphs: readonly string[] | undefined;
    try {
      paragraphs = await vault.readPublicSection(record.sourcePath);
    } catch {
      // Named, never quoted, and the error itself is not printed: it could
      // carry a path the owner did not choose to show.
      console.warn(
        `stacks: wrote no Thoughts for ${record.sourcePath} — the note could not be read`,
      );
      continue;
    }
    if (paragraphs === undefined) continue;
    files.set(`${id}.json`, paragraphs);
    written.add(record.sourcePath);
  }

  // Pruned to exactly this build's files. `idFor` is stable, so a file left
  // from the last build still names a listed book: without this, a section the
  // owner deleted or that became withheld would ship again (spec §3.1).
  const outDir = join(assetsDir, NOTES_DIR);
  await pruneStaged(assetsDir, outDir, new Set(files.keys()), 'notes');
  if (files.size > 0) await mkdir(outDir, { recursive: true });
  for (const [name, paragraphs] of files) {
    await writeFile(join(outDir, name), `${JSON.stringify({ paragraphs })}\n`, 'utf8');
  }

  return written;
}

/**
 * Each wishlist book in the folder a build staged, by title, with whether a notes file and a cover or
 * held cover were staged for it: what `stacks build --public --list-new-wishlist` prints (#603, S10.1).
 *
 * **Read back from the staged folder, never from a second filter**: it reads that folder's
 * `library.json` and looks for the files the same run wrote beside it, so it cannot disagree with what
 * a deploy would ship. It writes nothing, and it is here because this is the module that owns that
 * folder.
 */
export async function listNewWishlist(assetsDir: string): Promise<NewWishlistEntry[]> {
  const raw = await readFile(join(assetsDir, 'library.json'), 'utf8');
  const books = (JSON.parse(raw) as { books?: readonly Record<string, unknown>[] }).books ?? [];

  const stagedFile = async (folder: string, value: unknown): Promise<boolean> => {
    if (typeof value !== 'string') return false;
    const name = coverFileName(value);
    return name !== '' && (await exists(join(assetsDir, folder, name)));
  };

  const entries: NewWishlistEntry[] = [];
  for (const book of books) {
    if (book['status'] !== 'wishlist' || typeof book['title'] !== 'string') continue;
    const notes =
      typeof book['id'] === 'string' &&
      (await exists(join(assetsDir, NOTES_DIR, `${book['id']}.json`)));
    const cover =
      (await stagedFile('covers', book['cover'])) ||
      (await stagedFile(HELD_DIR, book['heldCover']));
    entries.push({ title: book['title'], notes, cover });
  }
  return entries.sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * Stamps each book with the true proportions of the cover that shipped.
 *
 * Measured here rather than at parse time because it describes the *image*, not
 * the note — a derived build fact, like the rest of library.json. A cover that
 * cannot be read simply gets no aspect and the shelf falls back to a normal
 * book shape.
 */
async function withCoverAspects(library: Library, assetsDir: string): Promise<Library> {
  const books = await Promise.all(
    library.books.map(async (book) => {
      if (book.cover === undefined) return book;
      const coverPath = resolveCoverPath(join(assetsDir, 'covers'), book.cover);
      if (coverPath === undefined) return book;

      const size = await measureCover(coverPath);
      if (size === undefined || size.height === 0) return book;
      return { ...book, coverAspect: Number((size.width / size.height).toFixed(4)) };
    }),
  );

  return { ...library, books };
}

/**
 * Deletes staged files this build did not write: covers, and notes.
 *
 * This is the only thing in the build that removes data, so it is deliberate
 * about *where* as well as *what*. `wanted` holds bare filenames — from
 * `coverFileName`, or a book id — so no note can steer a deletion out of the
 * folder. But the folder itself comes from `--assets`, which is a user-supplied
 * flag, and `stacks build --public --assets ~/Pictures` must not empty
 * `~/Pictures/covers`.
 *
 * The signal that a directory is a staging area this tool owns is that a
 * previous run left its `library.json` in the parent. A folder without one is
 * either brand new — in which case its covers folder was just created and holds
 * nothing to prune — or it is somebody else's, and is left alone with a warning.
 * Files only, never directories.
 */
async function pruneStaged(
  assetsDir: string,
  outDir: string,
  wanted: ReadonlySet<string>,
  what: 'covers' | 'notes' | 'held copies',
): Promise<void> {
  let entries;
  try {
    entries = await readdir(outDir, { withFileTypes: true });
  } catch {
    return; // Nothing staged yet.
  }

  const files = entries.filter((entry) => entry.isFile());
  if (files.length === 0) return;

  const ours = await exists(join(assetsDir, 'library.json'));
  if (!ours) {
    console.warn(
      `warning: ${outDir} holds ${String(files.length)} file(s) but ${assetsDir} has no ` +
        'library.json from a previous build, so it does not look like a folder stacks stages ' +
        `into. Leaving it alone — ${what} from this build were still written.`,
    );
    return;
  }

  for (const entry of files) {
    if (wanted.has(entry.name)) continue;
    await rm(join(outDir, entry.name), { force: true });
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Rewrites every `cover:` to the copy staged beside `library.json`.
 *
 * `copyCovers` already reduces a cover to its filename before staging it, so
 * the file on disk is always `covers/<name>`. This makes the metadata say so
 * too, instead of repeating whatever the note happened to contain.
 */
function withLocalCovers(library: Library): Library {
  return {
    ...library,
    books: library.books.map((book) => {
      if (book.cover === undefined) return book;
      const filename = coverFileName(book.cover);
      if (filename === '') {
        const { cover: _dropped, ...rest } = book;
        return rest;
      }
      return { ...book, cover: `covers/${filename}` };
    }),
  };
}

/**
 * Copies exactly the covers referenced by a book, and removes anything else.
 *
 * A cover the vault lost is reported, not fatal: the shelf draws a generated
 * spine for a book with no cover, so a missing file degrades the look rather
 * than failing the build.
 *
 * The staging folder used to be additive, which was a real leak rather than
 * untidiness. Build from your own vault, then run either gate — both stage the
 * *fixture* vault into the same folder — and `library.json` is replaced while
 * every real cover stays behind, each filename a slug of a real book title. The
 * gate then greps the output, finds nothing (it reads text files, and these are
 * JPEGs), and reports the build clean. Deploying that ships an index of eight
 * invented books beside thirty-three orphaned real ones.
 *
 * So the folder is now exactly what this build references. That also settles
 * the filename question in general: a cover named after a book that is in the
 * index beside it reveals nothing the index does not.
 */
async function copyCovers(
  books: readonly BookRecord[],
  vault: VaultAdapter,
  assetsDir: string,
): Promise<{ copied: number; missing: string[] }> {
  const wanted = new Set(
    books
      .map((book) => book.cover)
      .filter((cover): cover is string => cover !== undefined)
      // Only the filename is used, so a `cover:` value cannot walk out of the
      // covers directory and stage something else into a public build. Shared
      // with `enrich.ts` — see covers/cover-path.ts for why it is not
      // `node:path`'s `basename`.
      .map((cover) => coverFileName(cover))
      .filter((filename) => filename !== ''),
  );

  const outDir = join(assetsDir, 'covers');
  await mkdir(outDir, { recursive: true });
  await pruneStaged(assetsDir, outDir, wanted, 'covers');

  if (wanted.size === 0) return { copied: 0, missing: [] };

  let copied = 0;
  const missing: string[] = [];

  for (const filename of wanted) {
    try {
      await stageCover(join(vault.coverDir(), filename), join(outDir, filename));
      copied += 1;
    } catch (error) {
      // A refused cover is named with its reason; the error itself is never
      // printed, since sharp's can carry the vault path. A file that is not there
      // is reported through `coversMissing` alone, as it always was.
      if (error instanceof CoverRefused) {
        console.warn(`stacks: cover ${filename} not staged: ${error.reason}`);
      }
      await rm(join(outDir, filename), { force: true });
      missing.push(filename);
    }
  }

  return { copied, missing };
}

/**
 * Copies one cover, shrinking it to something a phone can hold.
 *
 * The vault keeps whatever the provider gave — Apple's artwork runs to 2400px —
 * and that is right for the vault: it is your copy of the cover. It is wrong for
 * the shelf, where every cover becomes an uncompressed GPU texture and the
 * browser uploads all of them before the first frame. See cover-budget.ts for
 * the numbers; the short version is that the untouched vault covers came to
 * 314 MB decoded and phones were killing the tab.
 *
 * `withoutEnlargement` so a small cover is never blown up into a blurry big one,
 * and `fit: 'inside'` so the proportions survive — `withCoverAspects` measures
 * the file this writes, and a stretched cover would be measured as stretched and
 * then drawn that way on the shelf.
 *
 * A cover already inside the cap, holding only what the cover allowlist lists,
 * is copied byte for byte rather than re-encoded, so this never quietly degrades
 * an image it did not need to touch. One carrying anything else (EXIF, a
 * comment, a thumbnail, bytes after its end) is re-encoded at its own size,
 * which drops it (STACKS-15, ADR-0208). What it does to the ones it *must*
 * touch is `encoded` below.
 *
 * ⚠️ **A cover the allowlist cannot walk, or sharp cannot read, throws
 * `CoverRefused`** and is a missing cover, not a copied one: until STACKS-15 an
 * unreadable file was copied untouched, and nothing could vouch for what it held.
 */
async function stageCover(from: string, to: string): Promise<void> {
  const bytes = await readFile(from);
  const kinds = unlistedContent(bytes);
  const refused = refusedBy(kinds);
  if (refused !== undefined) throw new CoverRefused(refused);

  let metadata;
  try {
    metadata = await sharp(bytes).metadata();
  } catch {
    throw new CoverRefused('unreadable');
  }
  const { width, height, format } = metadata;
  if (width === undefined || height === undefined) throw new CoverRefused('unreadable');

  // Inside the cap and holding only listed structure: copied untouched, because
  // re-encoding an image that did not need it is a quiet quality loss (G15 pins it).
  if (kinds.length === 0 && Math.max(width, height) <= MAX_COVER_EDGE) {
    await writeFile(to, bytes);
    return;
  }

  // Anything else is re-encoded, which writes none of what the allowlist named
  // (STACKS-15, ADR-0208). `rotate()` applies an EXIF orientation before the
  // re-encode drops it, as `stageHeldCover` does; inside the cap the resize is a no-op.
  const resized = sharp(bytes).rotate().resize({
    width: MAX_COVER_EDGE,
    height: MAX_COVER_EDGE,
    fit: 'inside',
    withoutEnlargement: true,
  });
  await encoded(resized, format).toFile(to);
}

/**
 * Why the stage refused a cover, in words safe for a build log: never the error,
 * which can carry the vault path (spec S3, D3).
 */
type RefusedReason = 'unreadable' | 'not JPEG, PNG or WebP' | 'cannot be read to its end';

/** A cover the stage cannot vouch for: counted missing and staged nowhere (ADR-0208). */
class CoverRefused extends Error {
  constructor(readonly reason: RefusedReason) {
    super(reason);
  }
}

/**
 * Whether the cover allowlist could walk these bytes to their end, and if not,
 * why. A cover it could not is missing from the build, on the shelf and in the
 * held tier alike: wrongly missing is seen in a second, wrongly shipped is not
 * undone.
 */
function refusedBy(kinds: readonly string[]): RefusedReason | undefined {
  if (kinds.includes(NOT_A_COVER_FORMAT)) return 'not JPEG, PNG or WebP';
  if (kinds.includes(UNREADABLE_STRUCTURE)) return 'cannot be read to its end';
  return undefined;
}

/**
 * Stages a held copy of every shelved cover over the shelf cap, and prunes
 * every other file in `held-covers/`. Returns the filenames it staged.
 *
 * The held tier (spec §3.3, #377, ADR-0105): the one larger cover the
 * enlarged-cover viewer shows, and a picked-up book loads at the pickup, where
 * the cover shows closed in the hand. Only from the vault
 * file — a build never fetches a cover — and only for a cover larger than the
 * shelf's copy, since a held copy no larger than the shelf's is the same
 * picture twice.
 *
 * ⚠️ **Switched off, it is handed no books and still prunes** — see
 * `PUBLISH_HELD_COVERS`. With nothing wanted, the prune empties the folder at
 * the next build and the next deploy takes every copy off the site.
 */
async function stageHeldCovers(
  books: readonly BookRecord[],
  vault: VaultAdapter,
  assetsDir: string,
): Promise<ReadonlySet<string>> {
  // `coverFileName`, as for the shelf: no vault path decides where a copy lands.
  const candidates = new Set(
    books
      .map((book) => (book.cover === undefined ? '' : coverFileName(book.cover)))
      .filter((filename) => filename !== ''),
  );

  const wanted = new Set<string>();
  const sizes = new Map<string, number>();
  for (const filename of candidates) {
    const from = join(vault.coverDir(), filename);
    // A cover the allowlist cannot walk gets no held copy, as the shelf stage
    // gives it no file: the shelf's warning has already named it.
    const walkable = await readFile(from).then(
      (bytes) => refusedBy(unlistedContent(bytes)) === undefined,
      () => false,
    );
    if (!walkable) continue;
    const size = await measureCover(from);
    if (size === undefined) continue;
    const edge = Math.max(size.width, size.height);
    if (edge <= MAX_COVER_EDGE) continue;
    wanted.add(filename);
    sizes.set(filename, edge);
  }

  const outDir = join(assetsDir, HELD_DIR);
  await pruneStaged(assetsDir, outDir, wanted, 'held copies');
  if (wanted.size === 0) return wanted;

  await mkdir(outDir, { recursive: true });
  const staged = new Set<string>();
  for (const filename of wanted) {
    try {
      await stageHeldCover(join(vault.coverDir(), filename), join(outDir, filename));
      staged.add(filename);
    } catch {
      // Measured and then unwritable is a cover the shelf still has: the book
      // keeps its shelf texture, as it would with no held copy at all.
      await rm(join(outDir, filename), { force: true });
    }
  }
  return staged;
}

/**
 * Writes one held copy: oriented upright, at most `HELD_COVER_EDGE` on its long
 * edge, and **always re-encoded, never copied byte for byte**.
 *
 * That replaces #377's "copied byte for byte when already inside" the cap
 * (spec §3.3). A cover the owner photographed can carry camera metadata,
 * location included, and sharp writes none of it unless asked; a byte copy
 * would ship every tag. `gate:public` holds the result: no held file carries
 * EXIF or XMP.
 *
 * `rotate()` with no angle applies the EXIF orientation before it is dropped.
 * A phone stores a portrait photo landscape and tags it "rotate 90°"; dropping
 * the tag without applying it would ship the cover on its side, and the held
 * copy is shown in an `<img>`, which would honour a tag the file no longer has.
 */
async function stageHeldCover(from: string, to: string): Promise<void> {
  const format = (await sharp(from).metadata()).format;
  const resized = sharp(from).rotate().resize({
    width: HELD_COVER_EDGE,
    height: HELD_COVER_EDGE,
    fit: 'inside',
    withoutEnlargement: true,
  });
  await encoded(resized, format).toFile(to);
}

/**
 * Names each book's held copy, `held-covers/<name>`, where the stage wrote one.
 *
 * Keyed by the cover's filename, which is also what the stage and the shelf
 * key on, so a book whose copy was not written carries no `heldCover` and the
 * page keeps the shelf texture (#377).
 */
function withHeldCovers(library: Library, staged: ReadonlySet<string>): Library {
  if (staged.size === 0) return library;
  return {
    ...library,
    books: library.books.map((book) => {
      if (book.cover === undefined) return book;
      const filename = coverFileName(book.cover);
      return staged.has(filename) ? { ...book, heldCover: `${HELD_DIR}/${filename}` } : book;
    }),
  };
}

/**
 * The encoder settings a shrunk cover is written under.
 *
 * These used to be sharp's defaults, which nobody chose: **quality 80 with
 * 4:2:0 chroma subsampling**. 4:2:0 keeps colour at half resolution on both
 * axes. That is imperceptible on a photograph, which is what the default is
 * tuned for, and plainly visible on what a book cover actually is — hard-edged
 * type over a large flat saturated field. White serif type on red fringed pink,
 * and the fringe was introduced *here*, between a clean provider file and the
 * shelf.
 *
 * Quality 90 rather than 80 because this is a **second** lossy generation: the
 * vault already holds the provider's JPEG, and re-encoding a JPEG compounds its
 * artifacts rather than merely adding to a clean source.
 *
 * ⚠️ **Applied per format, never unconditionally**, because `.jpeg()` sets
 * sharp's *output* format — it does not merely configure it. Calling it on a
 * PNG cover writes JPEG bytes to a `.png` filename, which every browser sniffs
 * and renders, so nothing downstream would ever report it. PNG needs nothing
 * from this: it is lossless and has no chroma channel to subsample.
 *
 * The cost is bytes on the wire and only that — about 44 KB per re-encoded
 * cover, 1.2 MB to 1.9 MB across the owner's 43. `TEXTURE_BUDGET_BYTES` is
 * measured in *decoded* pixels and cannot move: the dimensions are unchanged.
 */
function encoded(image: Sharp, format: string | undefined): Sharp {
  switch (format) {
    case 'jpeg':
      return image.jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true });
    case 'webp':
      // The other lossy format `looksLikeImage` admits. `smartSubsample` is
      // WebP's spelling of the same fix; its default is likewise 4:2:0.
      return image.webp({ quality: 90, smartSubsample: true });
    default:
      return image;
  }
}
