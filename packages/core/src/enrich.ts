import { cacheCover } from './covers/cache-cover.ts';
import { resolveCoverPath } from './covers/cover-path.ts';
import { spineColour } from './covers/dominant-colour.ts';
import { isProbablySameBook, isValidIsbn, normaliseIsbn } from './identity.ts';
import { formatSubjects } from './subjects.ts';
import {
  coverUrls,
  lookup,
  type BookMetadata,
  type HttpGet,
  type MetadataOptions,
} from './metadata/index.ts';
import type { VaultAdapter } from './adapters/vault-adapter.ts';
import type { BookRecord } from './types.ts';

/**
 * Filling the gaps in a note that already exists.
 *
 * The rule that makes this safe to run over a whole vault: it only ever writes
 * a key that is **absent or empty**. A value it cannot read counts as there, so
 * `pages: about 300` stays and is named in the outcome (ADR-0278). Anything you set by hand — a title you corrected, a
 * spine colour you chose, a rating — is never touched, and neither is the note
 * body. Before `updateBook` existed the only way to improve a note was to delete
 * and re-add it, which threw all of that away.
 *
 * Identity is checked before anything is written. Metadata for a book that
 * merely resembles this one is worse than no metadata, and a title search will
 * cheerfully return a near-miss.
 */

/**
 * Only these are ever filled. Notably absent: title, status, dates, rating, tags.
 *
 * **Field names, not frontmatter names.** These index `book[field]` on a
 * `BookRecord`, so they are camelCase; the `changes` object handed to
 * `updateBook` is keyed by *contract* names (`google_volume_id`, not
 * `googleVolumeId`) — see `FrontmatterChanges`. Both namespaces are live in this
 * file, which is why it is worth saying out loud.
 *
 * **This list and `BookInput` move together.** Both are closed lists, so a merge
 * that starts carrying `publisher` while these stay put would put it in no note
 * at all: taking a field in the merge and not here is an inert decision.
 *
 * ⚠️ **Growing it changed what `enrich` *is*.** `published` and `subjects` are
 * absent on every note in the real vault, so every book now has a gap and the
 * command is permanently a whole-vault network pass — it never short-circuits
 * before the network again. Fast while the cache is warm, a full pass when it is
 * not. See "O'Reilly is a name with no provider behind it" in
 * docs/spec/metadata-merge/02-design-patterns.md.
 */
const FILLABLE = [
  'author',
  'isbn',
  'pages',
  'cover',
  'publisher',
  'published',
  'subjects',
  'googleVolumeId',
  'appleTrackId',
  'openLibraryOlid',
  'oreillyOurn',
] as const;

/** Which frontmatter key each fillable record field is written under. */
const CONTRACT_NAME: Readonly<Record<(typeof FILLABLE)[number], string>> = {
  author: 'author',
  isbn: 'isbn',
  pages: 'pages',
  cover: 'cover',
  publisher: 'publisher',
  published: 'published',
  subjects: 'subjects',
  googleVolumeId: 'google_volume_id',
  appleTrackId: 'apple_track_id',
  openLibraryOlid: 'openlibrary_olid',
  oreillyOurn: 'oreilly_ourn',
};

/** Every key `enrich` can write, by the record field that would hold its value. */
const WRITTEN_KEYS = {
  ...CONTRACT_NAME,
  coverSource: 'cover_source',
  spineColor: 'spine_color',
} as const;

/**
 * The merge's new scalars, filled from one record by one rule.
 *
 * A table rather than six near-identical `if` statements, for the reason the
 * precedence table exists: a gate can read a table.
 *
 * **Two names per row, because the metadata layer and the vault disagree about
 * one field and only one.** `BookMetadata.volumeId` predates this work and is
 * named for what Google itself calls it; the frontmatter key is
 * `google_volume_id`, which names the provider so that a reader of a note knows
 * whose id it is. Mapping them here is cheaper than renaming a field whose doc
 * comment is the reason anyone knows Google's two endpoints disagree.
 */
const SIMPLE_FILLS = [
  ['publisher', 'publisher'],
  ['published', 'published'],
  ['googleVolumeId', 'volumeId'],
  ['appleTrackId', 'appleTrackId'],
  ['openLibraryOlid', 'openLibraryOlid'],
  ['oreillyOurn', 'oreillyOurn'],
] as const satisfies readonly (readonly [(typeof FILLABLE)[number], keyof BookMetadata])[];

/** The heading a provider's description is written under, and never published. */
export const ABOUT_HEADING = '## About';

/** Extends `MetadataOptions` for `AddBookOptions`' reason: nothing can drop the language. */
export interface EnrichOptions extends MetadataOptions {
  readonly dryRun?: boolean;
}

/**
 * What happened to one book.
 *
 * **`complete` and `unfilled` were one kind, and a report built on them did not
 * add up.** `complete` meant both *nothing was missing* and *something was
 * missing and none of it could be filled* — and the CLI, having no way to tell
 * them apart, said nothing about either. A book could be counted in "6 with
 * gaps" and appear in no line and no total. See docs/gates.md, row G27 (enrich-report).
 *
 * So `complete` now means only the first, and `unfilled` means the second.
 *
 * **Two paths reach `unfilled`, and they share a kind deliberately.** A lookup
 * that ran and offered nothing this note lacked, and a `spine_color` gap where
 * the cover on disk could not be read and no provider was ever asked. Neither
 * has anything to write, and neither should be reported in words that claim a
 * lookup happened. Split them if the unreadable-cover case ever needs its own
 * diagnosis — that one is a broken path rather than a missing fact, and it is
 * the only one here that says something is wrong.
 */
export type EnrichOutcome = (
  | { readonly kind: 'filled'; readonly title: string; readonly fields: readonly string[] }
  | { readonly kind: 'complete'; readonly title: string }
  | { readonly kind: 'unfilled'; readonly title: string }
  | { readonly kind: 'not-found'; readonly title: string }
  | { readonly kind: 'mismatch'; readonly title: string; readonly found: string }
  /** The note cannot be edited safely, so nothing was written. The adapter has said why. */
  | { readonly kind: 'refused'; readonly title: string }
) & {
  /** Keys left alone because they already hold a value it could not use. Absent when there are none. */
  readonly kept?: readonly string[];
};

export function missingFields(book: BookRecord): string[] {
  const missing: string[] = FILLABLE.filter((field) => book[field] === undefined);
  // A cover with no colour is a gap too, and one that needs no network at all.
  if (book.cover !== undefined && book.spineColor === undefined) missing.push('spine_color');
  return missing;
}

export async function enrichBook(
  book: BookRecord,
  vault: VaultAdapter,
  get: HttpGet,
  options: EnrichOptions = {},
): Promise<EnrichOutcome> {
  if (missingFields(book).length === 0) return { kind: 'complete', title: book.title };

  // Asked before the lookup, so a note that cannot be written costs no download.
  const held = await vault.keysWithValues(book.sourcePath);
  if (held === undefined) return { kind: 'refused', title: book.title };

  const kept = new Set(
    Object.entries(WRITTEN_KEYS)
      .filter(([field, key]) => held.has(key) && !isRead(book, field as WrittenField))
      .map(([, key]) => key),
  );
  const outcome = await fillGaps(book, vault, get, options, kept);
  return kept.size === 0 ? outcome : { ...outcome, kept: [...kept] };
}

type WrittenField = keyof typeof WRITTEN_KEYS;

/** Whether a field needs no filling. A source with no cover does: a new cover would write over it. */
function isRead(book: BookRecord, field: WrittenField): boolean {
  return book[field] !== undefined && !(field === 'coverSource' && book.cover === undefined);
}

async function fillGaps(
  book: BookRecord,
  vault: VaultAdapter,
  get: HttpGet,
  options: EnrichOptions,
  kept: ReadonlySet<string>,
): Promise<EnrichOutcome> {
  const isOpen = (field: WrittenField): boolean =>
    book[field] === undefined && !kept.has(WRITTEN_KEYS[field]);

  const changes: Record<string, string | number> = {};
  const filled: string[] = [];
  /** Held until the frontmatter writes are settled; see the insert below. */
  let about: string | undefined;

  // A spine colour can be read from the cover already on disk, so it is worth
  // doing before deciding whether the network is needed at all.
  if (isOpen('spineColor') && book.cover !== undefined) {
    const coverPath = resolveCoverPath(vault.coverDir(), book.cover);
    const colour = coverPath === undefined ? undefined : await spineColour(coverPath);
    if (colour !== undefined) {
      changes['spine_color'] = colour;
      filled.push('spine_color');
    }
  }

  if (FILLABLE.some(isOpen)) {
    const term = book.isbn ?? `${book.title} ${book.author ?? ''}`.trim();
    const [found] = await lookup(term, get, options);

    if (found === undefined) {
      if (filled.length === 0) return { kind: 'not-found', title: book.title };
    } else if (
      // An ISBN search is proof of identity; a title search is a suggestion, and a mistyped
      // ISBN is searched for as a title.
      !(book.isbn !== undefined && isValidIsbn(book.isbn)) &&
      !isProbablySameBook(
        `${book.title} ${book.author ?? ''}`,
        `${found.title} ${found.author ?? ''}`,
      )
    ) {
      return { kind: 'mismatch', title: book.title, found: found.title };
    } else {
      if (isOpen('author') && found.author !== undefined) {
        changes['author'] = found.author;
        filled.push('author');
      }
      if (isOpen('isbn') && found.isbn !== undefined) {
        changes['isbn'] = normaliseIsbn(found.isbn);
        filled.push('isbn');
      }
      if (isOpen('pages') && found.pages !== undefined) {
        changes['pages'] = found.pages;
        filled.push('pages');
      }

      // Every write here is behind `isOpen`, without exception. That
      // is what makes a merge change safe to run over a whole vault: it decides
      // what fills a *gap* and what a new `stacks add` records, never what
      // replaces a value already in a note. The accepted cost is the mirror
      // image — a book already carrying a wrong value keeps it, and correcting
      // it stays a hand edit.
      for (const [field, from] of SIMPLE_FILLS) {
        const value = found[from];
        if (isOpen(field) && typeof value === 'string') {
          changes[CONTRACT_NAME[field]] = value;
          filled.push(CONTRACT_NAME[field]);
        }
      }

      if (isOpen('subjects') && found.subjects !== undefined) {
        const subjects = formatSubjects(found.subjects);
        if (subjects !== undefined) {
          changes['subjects'] = subjects;
          filled.push('subjects');
        }
      }

      about = found.description;

      // A `cover_source` already there stays, and beside a new cover it would
      // describe the wrong bytes. So the cover is not filled either.
      if (isOpen('cover') && !kept.has('cover_source')) {
        const candidates = coverUrls(found);
        // Whether a URL was *on offer* is this command's own question, not the
        // downloader's: it is the difference between `--dry-run` reporting a
        // cover it would have fetched and reporting one it never could.
        const offered = candidates.some((url) => url !== undefined);
        const cover =
          options.dryRun === true ? undefined : await cacheCover(candidates, book.title, vault);
        if (cover !== undefined) {
          changes['cover'] = cover.relativePath;
          // Written alongside the cover, never on its own: the two describe the
          // same bytes, and a `cover_source` next to a cover it did not come
          // from would be worse than none at all.
          changes['cover_source'] = cover.source;
          filled.push('cover');
          if (isOpen('spineColor') && cover.spineColor !== undefined) {
            changes['spine_color'] = cover.spineColor;
            if (!filled.includes('spine_color')) filled.push('spine_color');
          }
        } else if (offered && options.dryRun === true) {
          filled.push('cover');
        }
      }
    }
  }

  // Before the body, so a note refused here is left whole.
  if (options.dryRun !== true && Object.keys(changes).length > 0) {
    const wrote = await vault.updateBook(book.sourcePath, changes);
    if (!wrote) return { kind: 'refused', title: book.title };
  }

  /**
   * The description, into the note body rather than into a property.
   *
   * Not a `FILLABLE` key and it cannot be one: `missingFields` reads a
   * `BookRecord`, and a `BookRecord` has no body — invariant 2 by construction.
   * So the absent-only gate cannot see this write, which is why whole-pass
   * idempotence gets a gate of its own.
   *
   * The consequence, stated rather than discovered: a book whose frontmatter has
   * no gaps at all short-circuits before the network and never acquires an
   * `## About`. In practice every note in the vault has a gap until the first
   * pass completes, so this affects a note that was already complete by hand.
   */
  if (about !== undefined) {
    /**
     * ⚠️ **Reported only when it actually wrote.**
     *
     * This used to push `## About` onto `filled` whenever the provider had a
     * description — but `insertBodySection` no-ops when the heading is already
     * there, so every re-run claimed to have written a section it did not touch,
     * and a book whose only remaining gaps were unfillable ids would report
     * `filled` forever instead of `unfilled`. That is G27's defect one field
     * over: a report that counts a book it did nothing to. `--dry-run` reports
     * nothing here for the same reason — it cannot know whether the heading is
     * absent without reading the note, and claiming a write it never attempted
     * is the same lie.
     */
    const wrote =
      options.dryRun !== true &&
      (await vault.insertBodySection(book.sourcePath, ABOUT_HEADING, about));
    if (wrote) filled.push(ABOUT_HEADING);
  }

  // Something was missing — that is why this function ran past its first line —
  // and none of it could be filled. Distinct from `complete` above, which is
  // reached only when there was nothing to do in the first place.
  if (filled.length === 0) return { kind: 'unfilled', title: book.title };

  return { kind: 'filled', title: book.title, fields: filled };
}
