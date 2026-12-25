import { cacheCover } from '../covers/cache-cover.ts';
import { coverKeys } from '../covers/cover-keys.ts';
import { checkReadable } from '../check-readable.ts';
import { coverUrls, lookup, type MetadataOptions } from '../metadata/index.ts';
import type { HttpGet } from '../metadata/http.ts';
import { checkedReadingLanguage } from '../metadata/language.ts';
import { isProbablyShelved, normaliseIsbn, normaliseTitleAuthor } from '../identity.ts';
import { keyIfPresent } from '../key-if-present.ts';
import type { Format } from '../formats.ts';
import type { Binding, BookInput, BookStatus } from '../types.ts';
import type { VaultAdapter } from '../adapters/vault-adapter.ts';

export { parseAudibleExport, type AudibleBook, type AudibleImportOptions } from './audible.ts';

/**
 * Writing imported books into the vault.
 *
 * Idempotent by construction: every book is checked against what is already
 * there before anything is written, so running an import twice adds nothing the
 * second time. Dedupe is ISBN first, then normalised title+author — the same
 * path `stacks add` uses, so an audiobook cannot land beside the print edition
 * of the same book. Such a book can gain the export's format on the note it
 * already has, when the run asks for that (ADR-0273).
 */

export interface ImportableBook {
  readonly input: BookInput;
  readonly coverUrl?: string;
}

/** Extends `MetadataOptions` for `AddBookOptions`' reason: nothing can drop the language. */
export interface ImportOptions extends MetadataOptions {
  /** Report what would happen without touching the vault. */
  readonly dryRun?: boolean;
  /** Skip cover downloads — much faster, and offline. */
  readonly skipCovers?: boolean;
  /**
   * Look the book up and prefer a print cover over the export's own.
   *
   * Audible ships *square* artwork, because that is what an audiobook cover is.
   * On a shelf drawn as a bookcase they read as odd tiles among the spines, so
   * a print edition's cover is preferred when one can be found — falling back
   * to the export's art, which is always there and always correct for the
   * edition actually owned.
   */
  readonly get?: HttpGet;
  /**
   * Add the export's format to a note that is already shelved.
   *
   * Off by default, so an import only reports it: matching is fuzzy, and until
   * this a wrong match cost no more than a skip. A dry run never writes.
   */
  readonly addFormats?: boolean;
}

/**
 * What became of the format of a book that was already shelved.
 *
 * - `would-add`, `added`: `formats` are the items the note lacks, in order.
 * - `by-hand`: the note says nothing of how the book is owned. A list naming
 *   the export's format alone would say it is the only one, so none is started.
 * - `wishlist`: a book not owned yet, left for the owner to change.
 * - `refused`: the adapter would not write to the list; it has warned.
 */
export interface FormatNote {
  readonly state: 'would-add' | 'added' | 'by-hand' | 'wishlist' | 'refused';
  readonly formats: readonly Format[];
}

export type ImportOutcome =
  | { readonly kind: 'added'; readonly title: string; readonly path: string }
  | { readonly kind: 'would-add'; readonly title: string }
  | {
      readonly kind: 'duplicate';
      readonly title: string;
      readonly existing: string;
      /** Absent when the shelved book already has the export's format. */
      readonly format?: FormatNote;
    }
  | { readonly kind: 'failed'; readonly title: string; readonly reason: string };

export interface ImportResult {
  readonly outcomes: readonly ImportOutcome[];
  readonly added: number;
  readonly duplicates: number;
  readonly failed: number;
}

export async function importBooks(
  books: readonly ImportableBook[],
  vault: VaultAdapter,
  options: ImportOptions = {},
): Promise<ImportResult> {
  // Checked here, before the vault is read and outside every `catch`, because
  // `coverCandidates` swallows each lookup error to keep the export's cover —
  // so a bad language thrown from inside `lookup` would import every book
  // anyway. A bad option is a programming error whatever the flags, so a dry
  // run and `skipCovers` refuse it too.
  if (options.language !== undefined) checkedReadingLanguage(options.language);

  await checkReadable(vault);

  const outcomes: ImportOutcome[] = [];

  // Read the vault once, then track additions in memory — otherwise importing
  // two copies of one book in a single run would write both, since neither is
  // on disk when the other is checked.
  const existing = await vault.listBooks();
  const seen: SeenBook[] = existing.map(seenBook);

  for (const { input, coverUrl } of books) {
    const titleAuthor = `${input.title} ${input.author ?? ''}`;

    const matches = findMatches(seen, input.isbn ?? '', titleAuthor);
    // An owned copy before a wishlist one, when both are on the shelf.
    const match = matches.find((book) => book.status !== 'wishlist') ?? matches[0];
    if (match !== undefined) {
      try {
        const format = await shareFormat(input.formats?.[0], match, matches, vault, options);
        outcomes.push({
          kind: 'duplicate',
          title: input.title,
          existing: match.title,
          ...keyIfPresent('format', format),
        });
      } catch (error) {
        outcomes.push({ kind: 'failed', title: input.title, reason: describe(error) });
      }
      continue;
    }

    if (options.dryRun === true) {
      outcomes.push({ kind: 'would-add', title: input.title });
      seen.push(seenBook(input));
      continue;
    }

    try {
      const candidates =
        options.skipCovers === true ? [] : await coverCandidates(input, coverUrl, options);
      const cover = await cacheCover(candidates, input.title, vault);

      const path = await vault.writeBook({ ...input, ...coverKeys(cover) });

      outcomes.push({ kind: 'added', title: input.title, path });
      seen.push(seenBook(input));
    } catch (error) {
      outcomes.push({ kind: 'failed', title: input.title, reason: describe(error) });
    }
  }

  return {
    outcomes,
    added: outcomes.filter((o) => o.kind === 'added' || o.kind === 'would-add').length,
    duplicates: outcomes.filter((o) => o.kind === 'duplicate').length,
    failed: outcomes.filter((o) => o.kind === 'failed').length,
  };
}

/**
 * Cover URLs in preference order: a print edition first, the export's own last.
 *
 * The export's artwork is the safety net — it is always present and always the
 * right book, just the wrong shape for a bookcase.
 */
async function coverCandidates(
  input: BookInput,
  exportCover: string | undefined,
  options: ImportOptions,
): Promise<readonly (string | undefined)[]> {
  const fallback = [exportCover];
  if (options.get === undefined) return fallback;

  try {
    const [match] = await lookup(
      `${input.title} ${input.author ?? ''}`.trim(),
      options.get,
      options,
    );
    // The importer's own preference, and the reason the ordering rule is not
    // hidden inside the downloader: a print edition first, then whatever
    // `coverUrls` ranks, then the export's square artwork as the safety net.
    return [...coverUrls(match), ...fallback];
  } catch {
    // A lookup failing must not cost the book the cover it already had.
    return fallback;
  }
}

/** A shelved book, or one this run added: that has no `sourcePath`, and needs none. */
interface SeenBook {
  readonly isbn: string;
  readonly titleAuthor: string;
  readonly title: string;
  readonly author?: string;
  readonly sourcePath?: string;
  readonly status?: BookStatus;
  readonly binding?: Binding;
  readonly tags: readonly string[];
  formats: readonly Format[];
}

function seenBook(book: BookInput & { sourcePath?: string; binding?: Binding }): SeenBook {
  return {
    isbn: book.isbn ?? '',
    titleAuthor: `${book.title} ${book.author ?? ''}`,
    title: book.title,
    tags: book.tags ?? [],
    formats: book.formats ?? [],
    ...keyIfPresent('author', book.author),
    ...keyIfPresent('sourcePath', book.sourcePath),
    ...keyIfPresent('status', book.status),
    ...keyIfPresent('binding', book.binding),
  };
}

/**
 * Puts the export's format on the shelved book, or says why not.
 *
 * Every match is asked whether it has the format already, not only the first:
 * print and audiobook can be two notes, and the print one may be found first.
 */
async function shareFormat(
  format: Format | undefined,
  match: SeenBook,
  matches: readonly SeenBook[],
  vault: VaultAdapter,
  options: ImportOptions,
): Promise<FormatNote | undefined> {
  if (format === undefined || match.sourcePath === undefined) return undefined;
  if (matches.some((book) => hasFormat(book, format))) return undefined;
  if (match.status === 'wishlist') return { state: 'wishlist', formats: [format] };

  const start = match.formats.length === 0 ? match.binding : undefined;
  if (match.formats.length === 0 && start === undefined) {
    return { state: 'by-hand', formats: [format] };
  }

  const formats = start === undefined ? [format] : [start, format];
  const preview = options.addFormats !== true || options.dryRun === true;
  // A preview asks about the first item alone: once that one is in, the list is
  // in a shape that takes the next.
  for (const item of preview ? formats.slice(0, 1) : formats) {
    if (!(await vault.addFormat(match.sourcePath, item, { preview }))) {
      return { state: 'refused', formats };
    }
  }
  // So a second copy in the same export finds it there, in a preview too.
  match.formats = [...match.formats, ...formats];
  return { state: preview ? 'would-add' : 'added', formats };
}

/** By its list, or by the `audiobook` tag, in any case, as Obsidian reads tags. */
function hasFormat(book: SeenBook, format: Format): boolean {
  return (
    book.formats.includes(format) ||
    (format === 'audiobook' && book.tags.some((tag) => /^#?audiobook$/i.test(tag)))
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Matches against the in-memory set rather than re-reading the vault.
 *
 * Two reasons. `bookExists` re-parses every note on each call, which is a full
 * vault scan per imported book. And in a dry run nothing is written, so a book
 * duplicated *inside one export* would not be on disk for the second copy to
 * find — the run would claim it was adding both.
 *
 * Same rules as the adapter: ISBN first, then normalised title+author. Only the
 * closest kind of match is returned, because a format is now written to one: a
 * note with the very title outranks one that merely resembles it, which can be
 * the sequel.
 */
function findMatches(
  seen: readonly SeenBook[],
  isbn: string,
  titleAuthor: string,
): readonly SeenBook[] {
  const wanted = normaliseIsbn(isbn);
  const byIsbn = seen.filter((book) => wanted.length > 0 && normaliseIsbn(book.isbn) === wanted);
  if (byIsbn.length > 0) return byIsbn;

  const name = normaliseTitleAuthor(titleAuthor);
  const exact = seen.filter((book) => normaliseTitleAuthor(book.titleAuthor) === name);
  if (name.length > 0 && exact.length > 0) return exact;
  return seen.filter((book) => isProbablyShelved(titleAuthor, book));
}
