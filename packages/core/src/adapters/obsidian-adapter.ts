import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { coverFileName } from '../covers/cover-path.ts';
import { FRONTMATTER_BLOCK, isBrokenBook, parseNote } from '../frontmatter.ts';
import type { Format } from '../formats.ts';
import { isProbablySameBook, normaliseTitleAuthor, toObsidianTag } from '../identity.ts';
import type { BookInput, BookRecord } from '../types.ts';
import { addFormatToBlock } from './format-list.ts';
import { editBlock, keysHoldingValues } from './frontmatter-edit.ts';
import {
  disarmBodyText,
  extractThoughts,
  MAX_BODY_CODE_POINTS,
  notesHeadingAt,
  oddLineEnding,
  overBodyCap,
  quoteBodyText,
} from './thoughts-section.ts';
import type { FrontmatterChanges, VaultAdapter } from './vault-adapter.ts';

/**
 * The most text `insertBodySection` writes, in code points: three times the
 * longest real `## About`, 2,605 code points, measured on #411. A description
 * over it is not written, because provider text lands in the body the
 * extractor parses (round 4 of #411's review; the owner's choice). It counts
 * the text as it lands in the file — disarmed, which can make it five times
 * longer, quoted, and joined with the note's own line ending — so a
 * description never takes more than this share of the body cap (round 6; #424,
 * D22).
 */
export const MAX_DESCRIPTION_CODE_POINTS = 8_000;

/** Where notes and cached covers live inside the vault. */
const LIBRARY_DIR = 'Library';
const COVERS_DIR = 'covers';

/**
 * The one and only adapter (CLAUDE.md forbids a second).
 *
 * Takes a vault path and nothing else — no options bag, no config plumbing.
 * The interface exists so a Logseq adapter stays possible later, not so that
 * adapters become a framework.
 */
export class ObsidianAdapter implements VaultAdapter {
  readonly #vaultPath: string;

  constructor(vaultPath: string) {
    this.#vaultPath = resolve(vaultPath);
  }

  /**
   * Every `type: book` note under `Library/`.
   *
   * Never throws because of one bad note (invariant 3): a note that claims to
   * be a book and cannot be used is warned about **by name** and skipped. A
   * note that simply isn't a book is skipped silently.
   */
  async listBooks(): Promise<BookRecord[]> {
    const books: BookRecord[] = [];

    for (const file of await this.#markdownFiles()) {
      const vaultRelative = relative(this.#vaultPath, file).split(sep).join('/');

      let source: string;
      try {
        source = await readFile(file, 'utf8');
      } catch (error) {
        warn(vaultRelative, `could not be read — ${describe(error)}`);
        continue;
      }

      const parsed = parseNote(source, vaultRelative);
      if (parsed.kind === 'book') {
        books.push(parsed.record);
      } else if (parsed.kind === 'invalid') {
        warn(vaultRelative, parsed.reason);
      }
    }

    return books;
  }

  async unreadableNotes(): Promise<readonly string[]> {
    const unreadable: string[] = [];
    for (const file of await this.#markdownFiles()) {
      const vaultRelative = relative(this.#vaultPath, file).split(sep).join('/');
      const bytes = await readFile(file).catch(() => undefined);
      if (bytes === undefined || isBrokenBook(bytes)) {
        unreadable.push(vaultRelative);
      }
    }
    return unreadable;
  }

  /**
   * Creates a note and returns its path. Never overwrites one.
   *
   * The filename comes from the title, so adding a book that is already shelved
   * used to land on the same path and replace it — taking the reading dates, the
   * rating and the whole note body with it. `stacks add --force` did exactly
   * that, silently. A colliding name now gains a numeric suffix, which is what
   * "add it anyway" should mean, and leaves the original alone.
   */
  async writeBook(book: BookInput): Promise<string> {
    const dir = join(this.#vaultPath, LIBRARY_DIR);
    await mkdir(dir, { recursive: true });

    const base = safeFilename(book.title);
    let path = join(dir, `${base}.md`);
    for (let n = 2; await exists(path); n += 1) {
      path = join(dir, `${base} (${String(n)}).md`);
    }

    await writeFile(path, renderNote(book), 'utf8');
    return path;
  }

  async keysWithValues(sourcePath: string): Promise<ReadonlySet<string> | undefined> {
    const { block, isUtf8 } = await this.#openForEdit(sourcePath);
    const keys = isUtf8 ? keysHoldingValues(block) : undefined;
    if (keys === undefined) warnLeft(sourcePath, isUtf8 ? UNSAFE_EDIT : NOT_UTF8);
    return keys;
  }

  /**
   * Sets frontmatter keys on an existing note, changing nothing else.
   *
   * Edits the text rather than re-serialising the YAML, so key order, quoting
   * style, comments, line endings and the entire note body come through
   * untouched. These are files the owner edits by hand; a tool that reformats
   * them on every write would be a tool you stop pointing at your vault.
   */
  async updateBook(
    sourcePath: string,
    changes: FrontmatterChanges,
    options: { preview?: boolean } = {},
  ): Promise<boolean> {
    const { path, source, block, start, eol, isUtf8 } = await this.#openForEdit(sourcePath);
    const edited = isUtf8 ? editBlock(block, changes, eol) : undefined;
    if (edited === undefined) {
      warnLeft(sourcePath, isUtf8 ? UNSAFE_EDIT : NOT_UTF8);
      return false;
    }

    if (edited !== block && options.preview !== true) {
      await writeFile(
        path,
        source.slice(0, start) + edited + source.slice(start + block.length),
        'utf8',
      );
    }
    return true;
  }

  /** Adds one item to the `formats` list, by inserting it and moving no other byte. */
  async addFormat(
    sourcePath: string,
    format: Format,
    options: { preview?: boolean } = {},
  ): Promise<boolean> {
    const { path, source, block, start, eol, isUtf8 } = await this.#openForEdit(sourcePath);

    const refuse = (reason: string): false => {
      console.warn(`stacks: cannot add ${format} to ${sourcePath} — ${reason}`);
      return false;
    };
    if (!isUtf8) return refuse(NOT_UTF8);

    const edit = addFormatToBlock(block, format, eol);
    if (edit.kind === 'refused') return refuse('its formats are not a plain list');
    if (edit.kind === 'present') return false;
    if (options.preview === true) return true;

    await writeFile(
      path,
      source.slice(0, start) + edit.block + source.slice(start + block.length),
      'utf8',
    );
    return true;
  }

  /**
   * Adds a body section, once, and changes nothing else in the file.
   *
   * Placed **above `## Notes`** when there is one, so a provider's prose never
   * lands underneath what the owner wrote — and appended at the end when there
   * is not, which is what a hand-made note with no headings looks like.
   *
   * The heading test is `^##+ heading` at the start of a line, so a mention of
   * `## About` inside a sentence does not read as the section already existing.
   */
  async insertBodySection(sourcePath: string, heading: string, text: string): Promise<boolean> {
    const body = text.trim();
    if (body.length === 0) return false;

    // Either the vault-relative path a `BookRecord` carries, or the absolute one
    // `writeBook` hands back — `stacks add` has the second and nothing else, and
    // making it re-derive the first would mean teaching it the vault's layout.
    const path = isAbsolute(sourcePath)
      ? sourcePath
      : join(this.#vaultPath, ...sourcePath.split('/'));
    const bytes = await readFile(path);
    const source = bytes.toString('utf8');

    const match = FRONTMATTER_BLOCK.exec(source);
    if (match === null) {
      throw new Error(`${sourcePath} has no frontmatter block, so it is not a note to add to`);
    }

    if (hasHeading(source, heading)) return false;

    // Every refusal warns by the note's path and a fixed reason, never a word
    // of the text or of an error.
    const refuse = (reason: string): false => {
      console.warn(`stacks: did not write ${heading} in ${sourcePath} — ${reason}`);
      return false;
    };

    if (!isUtf8Text(bytes, source)) return refuse(NOT_UTF8);

    // 1. A lone CR, U+2028 or U+2029, before any parse: `## Notes`'s line
    // start is found by searching back for an LF, which, in a stretch ended
    // by lone CRs, would land among the owner's Thoughts. The extractor withholds such a note anyway (#424).
    if (oddLineEnding(source)) return refuse('the note holds a line ending other than LF or CRLF');

    // Disarmed, so no line opens a section or a fence, and quoted, so it
    // withholds the Thoughts if its heading is ever demoted or deleted (D20).
    const eol = source.includes('\r\n') ? '\r\n' : '\n';
    const written = quoteBodyText(disarmBodyText(body)).split('\n').join(eol);

    // 2. The cap, counted on the text as it lands: the disarm can make it five
    // times longer, and the quote and a CRLF longer again (round 6, D17; D22).
    if ([...written].length > MAX_DESCRIPTION_CODE_POINTS) {
      return refuse(
        `the text is over ${String(MAX_DESCRIPTION_CODE_POINTS)} characters as it would be written`,
      );
    }

    const section = `${heading}${eol}${eol}${written}${eol}`;
    let updated: string;
    try {
      // Found in the body only, through the extractor's own parse. A search
      // of the whole file used to match a `## Notes` YAML comment in the
      // frontmatter, which put provider lines among the properties, and a
      // `### Notes` inside the Thoughts, which put `## About` inside the
      // published section and cut the owner's later Thoughts from it.
      const bodyStart = match.index + match[0].length;
      const inBody = notesHeadingAt(source.slice(bodyStart));
      const notes = inBody === undefined ? undefined : bodyStart + inBody;
      updated =
        notes === undefined
          ? source + blankLineAfter(source, eol) + section
          : source.slice(0, notes) + section + eol + source.slice(notes);

      // 3. The body cap, on the note as written: a body carried over it would
      // withhold the owner's Thoughts on every build after, and absent-only
      // means nothing rewrites it (round 5, D16).
      if (overBodyCap(updated)) {
        return refuse(`the note would be over ${String(MAX_BODY_CODE_POINTS)} characters`);
      }
    } catch {
      // 4. A parse that throws, the development build's included, costs this
      // book's description, never the rest of an `enrich` pass (round 6, D18;
      // #424). Only the parse is in here: a failed write still throws.
      return refuse('the parser failed on the note');
    }

    await writeFile(path, updated, 'utf8');
    return true;
  }

  /**
   * The `## Thoughts` section of one note, stripped to plain paragraphs.
   *
   * The only read below the frontmatter that hands text on, and it hands back
   * the section alone:
   * the rest of the body is read here, scanned in `thoughts-section.ts`, and
   * dropped. A withheld section warns naming the note and the shape that
   * withheld it, never a word of the text, so the terminal holds none of it.
   */
  async readPublicSection(sourcePath: string): Promise<readonly string[] | undefined> {
    const path = resolve(this.#vaultPath, ...sourcePath.split('/'));
    const inside = relative(this.#vaultPath, path);
    if (inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
      throw new Error(`${sourcePath} is outside the vault, so it is not a note to read`);
    }

    const result = extractThoughts(await readFile(path, 'utf8'));
    if (result.kind === 'withheld') {
      console.warn(`stacks: withheld the Thoughts in ${sourcePath} — ${result.reason}`);
    }
    return result.kind === 'shipped' ? result.paragraphs : undefined;
  }

  /** ISBN first, then normalised title+author — the two dedupe paths. */
  async bookExists(isbn: string, titleAuthor: string): Promise<boolean> {
    const books = await this.listBooks();

    const wantedIsbn = isbn.replace(/[^0-9Xx]/g, '').toUpperCase();
    if (wantedIsbn.length > 0) {
      const hit = books.some(
        (book) =>
          book.isbn !== undefined &&
          book.isbn.replace(/[^0-9Xx]/g, '').toUpperCase() === wantedIsbn,
      );
      if (hit) return true;
    }

    if (normaliseTitleAuthor(titleAuthor).length === 0) return false;

    return books.some((book) =>
      isProbablySameBook(titleAuthor, `${book.title} ${book.author ?? ''}`),
    );
  }

  coverDir(): string {
    return join(this.#vaultPath, LIBRARY_DIR, COVERS_DIR);
  }

  /** A note's text and frontmatter block, and whether writing the text back keeps every byte. */
  async #openForEdit(sourcePath: string): Promise<{
    path: string;
    source: string;
    block: string;
    /** Where the block starts in the text. */
    start: number;
    /** The line ending the frontmatter uses, which need not be the body's. */
    eol: string;
    isUtf8: boolean;
  }> {
    const path = join(this.#vaultPath, ...sourcePath.split('/'));
    const bytes = await readFile(path);
    const source = bytes.toString('utf8');

    const block = FRONTMATTER_BLOCK.exec(source)?.[1];
    if (block === undefined) {
      throw new Error(`${sourcePath} has no frontmatter block to update`);
    }

    const start = source.indexOf('\n') + 1;
    const eol = source[start - 2] === '\r' ? '\r\n' : '\n';
    return { path, source, block, start, eol, isUtf8: isUtf8Text(bytes, source) };
  }

  /**
   * Markdown under `Library/`, falling back to the vault root when a vault has
   * no `Library/` folder yet. Dot-directories are skipped — `.obsidian/` holds
   * config, not books.
   */
  async #markdownFiles(): Promise<string[]> {
    const libraryDir = join(this.#vaultPath, LIBRARY_DIR);
    const root = (await isDirectory(libraryDir)) ? libraryDir : this.#vaultPath;

    const found: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          found.push(full);
        }
      }
    };

    await walk(root);
    return found.sort();
  }
}

/**
 * Frontmatter plus two empty headings, Thoughts and Notes — never a body.
 *
 * Keys use the frontmatter contract's names (`spine_color`, not `spineColor`)
 * because the file has to stay readable and editable in Obsidian.
 */
function renderNote(book: BookInput): string {
  const frontmatter: Record<string, unknown> = { type: 'book', title: book.title };

  if (book.author !== undefined) frontmatter['author'] = book.author;
  if (book.isbn !== undefined) frontmatter['isbn'] = book.isbn;
  frontmatter['status'] = book.status ?? 'read';
  if (book.started !== undefined) frontmatter['started'] = book.started;
  if (book.finished !== undefined) frontmatter['finished'] = book.finished;
  if (book.rating !== undefined) frontmatter['rating'] = book.rating;
  if (book.cover !== undefined) frontmatter['cover'] = book.cover;
  if (book.coverSource !== undefined) frontmatter['cover_source'] = book.coverSource;
  if (book.spineColor !== undefined) frontmatter['spine_color'] = book.spineColor;
  if (book.pages !== undefined) frontmatter['pages'] = book.pages;
  if (book.formats !== undefined) frontmatter['formats'] = book.formats;
  if (book.faceOut !== undefined) frontmatter['face_out'] = book.faceOut;
  if (book.shelfOrder !== undefined) frontmatter['shelf_order'] = book.shelfOrder;
  if (book.private === true) frontmatter['private'] = true;
  if (book.publisher !== undefined) frontmatter['publisher'] = book.publisher;
  if (book.published !== undefined) frontmatter['published'] = book.published;
  if (book.subjects !== undefined) frontmatter['subjects'] = book.subjects;
  // The contributor ids, under the frontmatter contract's names. Written at
  // creation as well as filled later, so a book added today needs no backfill.
  if (book.googleVolumeId !== undefined) frontmatter['google_volume_id'] = book.googleVolumeId;
  if (book.appleTrackId !== undefined) frontmatter['apple_track_id'] = book.appleTrackId;
  if (book.openLibraryOlid !== undefined) frontmatter['openlibrary_olid'] = book.openLibraryOlid;
  if (book.oreillyOurn !== undefined) frontmatter['oreilly_ourn'] = book.oreillyOurn;
  // Normalised at the single write path, so no import can produce a tag
  // Obsidian will reject however carelessly it names its categories.
  const tags = [...new Set((book.tags ?? []).map(toObsidianTag).filter(isTag))];
  if (tags.length > 0) frontmatter['tags'] = tags;

  // Extras are written last and never overwrite a contract key, so an import
  // cannot smuggle in a different title or status through the side door.
  for (const [key, value] of Object.entries(book.extra ?? {})) {
    if (!(key in frontmatter)) frontmatter[key] = value;
  }

  const yaml = stringifyYaml(frontmatter, { lineWidth: 0 }).trimEnd();

  // Embed the cover so Obsidian actually shows it. A `cover:` frontmatter value
  // is data the builder reads; it renders nothing in the note itself. The
  // wikilink embed resolves by filename anywhere in the vault, which is what
  // makes it survive the file being moved.
  //
  // This lives in the body, above `## Thoughts`, so it is never inside the one
  // section a build reads (invariant 2) — the embed is for the human reading
  // the note, not for the build, and an embed inside the section would withhold
  // it. Same filename rule as the builder uses, from the same place: a `cover:`
  // written with backslashes would otherwise embed as `![[covers\a.png]]` and
  // resolve to nothing.
  const embed = book.cover === undefined ? '' : `![[${coverFileName(book.cover)}]]\n\n`;

  // `## Thoughts` above `## Notes`, empty, for the owner to fill: the one
  // section a build publishes. `insertBodySection` puts `## About` directly
  // below it, as a quote, so a description whose heading the owner demotes or
  // deletes withholds the section rather than shipping in it (#424, D20).
  return `---\n${yaml}\n---\n\n${embed}## Thoughts\n\n## Notes\n\n`;
}

/**
 * Conservative: strips what Windows, macOS and Obsidian each dislike.
 *
 * **The length cap comes before the trailing-character strip**, and the order
 * is load-bearing twice over.
 *
 * It was the other way round, which left a real hole: stripping trailing dots
 * from the *whole* title and only then cutting to 120 can put the cut in the
 * middle, so a long title with a dot at position 120 produced a name ending in
 * `.` — exactly what the strip exists to prevent, and a name Windows will not
 * store faithfully. The same is true of a space landing on the boundary, which
 * is why both are stripped together now rather than relying on the earlier
 * `trim()` that runs before the cut.
 *
 * It also bounds the input to `/[.\s]+$/`. That anchored `+` backtracks
 * polynomially on a string of many dots, and a title arrives from a
 * hand-edited note or a provider response — CodeQL's `js/polynomial-redos`
 * found it. Nothing here is a security boundary, since it is a local CLI
 * spending its own CPU, but 120 characters is a cheap ceiling and the
 * reordering was worth doing for the truncation bug regardless.
 */
function safeFilename(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#^[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
    .replace(/[.\s]+$/, '');
  return cleaned.length > 0 ? cleaned : 'Untitled';
}

async function exists(path: string): Promise<boolean> {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    const entries = await readdir(path, { withFileTypes: true });
    return Array.isArray(entries);
  } catch {
    return false;
  }
}

const NOT_UTF8 = 'the note is not UTF-8';
const UNSAFE_EDIT = 'its properties cannot be edited without changing something else';

/** Whether the bytes were UTF-8. Decoding anything else loses characters a write cannot bring back. */
function isUtf8Text(bytes: Buffer, decoded: string): boolean {
  return Buffer.from(decoded, 'utf8').equals(bytes);
}

/** Says why a note is left as it is, by its path and a fixed reason. */
function warnLeft(sourcePath: string, reason: string): void {
  console.warn(`stacks: left ${sourcePath} as it was — ${reason}`);
}

/** What puts one blank line between the end of a note and a section added there. */
function blankLineAfter(source: string, eol: string): string {
  if (/\n[ \t]*\r?\n$/.test(source)) return '';
  return source.endsWith('\n') ? eol : eol + eol;
}

/**
 * Whether the note already carries this heading, as a heading.
 *
 * Anchored to the start of a line, so a sentence *mentioning* `## About` does
 * not read as the section existing — which would silently skip the write
 * forever on exactly the note that talks about the feature.
 */
function hasHeading(source: string, heading: string): boolean {
  const words = heading.replace(/^#+\s*/, '');
  return new RegExp(`^##+ +${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*$`, 'm').test(
    source,
  );
}

function isTag(value: string | undefined): value is string {
  return value !== undefined;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function warn(file: string, reason: string): void {
  // Naming the file is the point — invariant 3 says "skip with a console
  // warning listing the file", and a warning you cannot act on is noise.
  console.warn(`stacks: skipped ${file} — ${reason}`);
}
