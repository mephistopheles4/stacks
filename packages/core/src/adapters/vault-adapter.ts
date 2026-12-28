import type { Format } from '../formats.ts';
import type { BookInput, BookRecord } from '../types.ts';

/**
 * Frontmatter keys to set, by their contract names (`shelf_order`, not
 * `shelfOrder`). `undefined` removes the key, or only its value when a comment
 * stands beside it.
 */
export type FrontmatterChanges = Readonly<Record<string, string | number | boolean | undefined>>;

/**
 * The only way any code in this project touches vault files (invariant 4).
 *
 * v1 ships `ObsidianAdapter` and nothing else. This interface exists so that a
 * Logseq or Anytype adapter stays *possible*, not so that adapters become a
 * framework — AGENTS.md forbids a second adapter and any config plumbing beyond
 * a single vault-path constructor argument.
 */
export interface VaultAdapter {
  /**
   * Parse every `type: book` note in the vault.
   *
   * Must never throw because of one bad note (invariant 3): malformed
   * frontmatter is warned about by file name and skipped.
   */
  listBooks(): Promise<BookRecord[]>;

  /**
   * The vault-relative path of each note that says it is a book and does not
   * read as one, and of each file that cannot be opened: any of them could be a
   * book already on the shelf.
   */
  unreadableNotes(): Promise<readonly string[]>;

  /** Create a note and return the path it was written to. */
  writeBook(book: BookInput): Promise<string>;

  /**
   * The frontmatter keys that hold a value, whether or not this project can read it.
   *
   * A `BookRecord` has no field for a value it could not read, so it cannot tell
   * `pages: about 300` from no `pages` at all. A command that fills gaps asks
   * here first, and leaves every key in the set alone. An empty value (`pages:`,
   * `""`, `~`) is not in the set.
   *
   * **`undefined` means the note cannot be edited safely**, with a warning naming
   * it: it is not UTF-8, or its frontmatter is not plain YAML.
   */
  keysWithValues(sourcePath: string): Promise<ReadonlySet<string> | undefined>;

  /**
   * Change frontmatter keys on a note that already exists.
   *
   * Surgical on purpose: only the named keys' values move. Every other byte of
   * the file survives: comments, key order, line endings, a byte order mark and
   * the whole note body. Re-serialising the YAML would be simpler and would
   * quietly reformat a file the owner hand-edits.
   *
   * `sourcePath` is the vault-relative path from the `BookRecord`. Scalar
   * values only; a key whose current value is a list or a map is left alone
   * rather than mangled. It replaces a value that is there: a caller that only
   * fills gaps asks `keysWithValues` first.
   *
   * **Returns `false` when the note was refused**, with a warning naming it and
   * nothing written: it is not UTF-8, or the edit would not read back as asked.
   * With `preview` it writes nothing and returns whether it would have.
   */
  updateBook(
    sourcePath: string,
    changes: FrontmatterChanges,
    options?: { preview?: boolean },
  ): Promise<boolean>;

  /**
   * Add one format to a note's `formats` list, and change nothing else.
   *
   * The only method that adds to an existing list; `updateBook` still leaves
   * every list alone (ADR-0011, ADR-0273). It starts the list when the key is
   * absent, and adds to a list on one line or a `- ` list in that list's own
   * style. Any other shape is refused with a warning naming the note: an empty
   * value, a single value, brackets over several lines, a comment among the
   * items, a repeated key. So is a note that is not UTF-8, which a rewrite
   * would damage.
   *
   * **Returns whether it wrote**, so `false` is also the answer, with no
   * warning, for a format already there. With `preview` it writes nothing and
   * returns whether it would have, warning the same.
   */
  addFormat(sourcePath: string, format: Format, options?: { preview?: boolean }): Promise<boolean>;

  /**
   * Add a section to a note's **body**, and only when it is not already there.
   *
   * The sixth method, and the only one that writes below the frontmatter. It
   * exists for one thing: a provider's description, which the merge stores in
   * the note rather than in a property because 600–700 words above every note
   * would fight `updateBook`'s line rewriter and tax invariant 5 forever — and
   * because a body section **is not a `BookRecord` field**, so "never published"
   * becomes structural rather than a discipline. No build can carry it.
   *
   * Five rules:
   *
   * - **Written only when `heading` is absent.** That is the absent-only rule
   *   applied to a section, and it is what makes a re-run idempotent — no second
   *   `## About` appended, ever.
   * - **Everything else survives byte for byte**, `updateBook`'s promise
   *   extended to the half of the file it never touched.
   * - **The text it writes is disarmed**: every line ending becomes LF, `<`,
   *   `>` and `%%` are written as entities, every run of three or more
   *   backticks or tildes, every `$`, every `[^` and the `[` of every `![`
   *   become character references, a `[` that opens a line becomes one too,
   *   and every line that would read as a heading, behind list markers too,
   *   and every setext underline, gains a backslash first; each line rule
   *   reads a line at any indent. So a provider's prose can never open a
   *   `## Thoughts` section of its own, carry `## Notes` out of one, trip a
   *   guard that withholds the owner's, embed an image, or land a live comment
   *   or HTML block.
   * - **It is written as a block quote**, every line behind `> `, so a
   *   description whose heading is demoted or deleted withholds the owner's
   *   Thoughts rather than shipping in them.
   * - **Five writes are refused**, each with a warning naming the note and
   *   never quoting the text: a note that is not UTF-8; a note holding a line ending other than LF or
   *   CRLF, tested before any parse; a text over 8,000 code points as it
   *   lands, disarmed, quoted and joined with the note's line ending; one that
   *   would leave the note body over the extractor's 20,000-code-point cap;
   *   and one whose parse fails — `micromark`'s development build, or a parse
   *   that disagrees with the text on where `## Notes` is — so it costs only
   *   that book.
   *
   * ⚠️ **Any allowlist of published sections must never name `## About`**: the
   * whole point of storing a description here was that it stays local
   * (AGENTS.md, invariant 2).
   *
   * **Returns whether it wrote.** A caller that reports what it filled has to be
   * able to tell "added the section" from "the section was already there", or
   * every re-run claims to have written something and the report becomes a
   * control that lies — G27's defect, one field over.
   */
  insertBodySection(sourcePath: string, heading: string, text: string): Promise<boolean>;

  /**
   * A note's `## Thoughts` section, as plain-text paragraphs, or `undefined`
   * when it has none or it is withheld.
   *
   * The seventh method, and **the only one that returns text from below the
   * frontmatter**, as `insertBodySection` is the only one that writes there.
   * It is also the only reader of a note's Thoughts. It returns the section
   * and never the body, so no code outside the adapter ever holds the
   * private remainder, and it is never a `BookRecord` field, so `library.json`
   * has nowhere to put the text
   * ([ADR-0100](../../../../docs/adr/0100-the-thoughts-section-is-read-by-one-adapter-method.md)).
   * **The publisher is its only caller.** The body is read through a
   * CommonMark parser, and any shape but plain prose withholds the section
   * ([ADR-0107](../../../../docs/adr/0107-thoughts-are-read-by-a-commonmark-parser.md)).
   *
   * A withheld section warns naming the note and never quoting it.
   * `sourcePath` is the vault-relative path a `BookRecord` carries.
   */
  readPublicSection(sourcePath: string): Promise<readonly string[] | undefined>;

  /** Dedupe check: ISBN first, then a normalised title+author. */
  bookExists(isbn: string, titleAuthor: string): Promise<boolean>;

  /** Absolute path to where covers are cached. */
  coverDir(): string;
}
