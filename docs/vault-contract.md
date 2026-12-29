# The vault contract, in full

What each adapter method promises, and what each frontmatter key means. The rules every session needs
are in [`AGENTS.md`](../AGENTS.md): the invariants, the interface, and the list of keys that
`gates/frontmatter-contract.test.ts` (G8) holds to the parser. Read this page before you change the
adapter, a key, or anything that writes a note.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [The adapter, method by method](#the-adapter-method-by-method)
- [The frontmatter keys](#the-frontmatter-keys)
  - [`author`](#author)
  - [`face_out`](#face_out)
  - [`shelf_order`](#shelf_order)
  - [`private`](#private)
  - [`binding`](#binding)
  - [`formats`](#formats)
  - [`cover_source`](#cover_source)
  - [`publisher`, `published` and `subjects`](#publisher-published-and-subjects)
  - [The contributor ids](#the-contributor-ids)

<!-- END doctoc -->

## The adapter, method by method

The interface is in [`vault-adapter.ts`](../packages/core/src/adapters/vault-adapter.ts).
`ObsidianAdapter` (YAML frontmatter, `[[wikilinks]]`, the `Library/` folder) is the only one, and
`AGENTS.md` forbids a second. The interface exists so a Logseq or Anytype adapter is possible later,
not to be a framework.

- `unreadableNotes` is for the duplicate check: `stacks add` and `stacks import` stop at a note it can't read, name it and add nothing. `add --force` skips the check.
- `writeBook` **creates**; it never overwrites. A colliding filename gains a numeric suffix.
- `keysWithValues` names the frontmatter keys that hold a value, whether or not the parser can read it. **A command that fills gaps asks it first and leaves every key it names alone**, because a `BookRecord` cannot tell `pages: about 300` from no `pages`. An empty value (`pages:`, `""`, `~`) is not named, so it is still filled. `undefined` means the note cannot be edited safely ([ADR-0278](adr/0278-a-value-the-parser-cannot-read-is-still-the-owners.md)).
- `updateBook` sets frontmatter keys on an existing note by editing the values alone: key order, quoting, comments, line endings, a byte order mark and the note body all survive byte for byte. Scalars only; a key whose value is a list is left alone. Re-serialising the YAML would reformat files the owner edits by hand. It returns `false`, with a warning naming the note and nothing written, for a note that is not UTF-8 or an edit that would not read back as asked; with `preview` it only says whether it would write.
- `addFormat` adds one item to a note's `formats` list and moves no other byte. It is the only method that adds to an existing list. It starts the list when the key is absent, and writes into a list on one line or in `- ` lines. Any other shape, a list with a comment among its items, or a note that is not UTF-8 is refused with a warning naming the note. It returns whether it wrote, and with `preview` whether it would have ([ADR-0273](adr/0273-a-book-lists-the-formats-it-is-owned-in.md)).
- `insertBodySection` is **the only method that writes below the frontmatter**, and it exists for one thing: the provider description the merge stores under `## About`. It writes **only when the heading is absent** — absent-only applied to a section, which is also what makes a whole `enrich` pass idempotent — placing it above `## Notes` so a provider's prose never lands under the owner's own. Everything else in the file survives byte for byte, `updateBook`'s promise extended to the half it never touched. **The text it writes is disarmed**: every line ending becomes LF, `<`, `>` and `%%` are written as entities, every run of three or more backticks or tildes, every `$`, every `[^`, the `[` of every `![` and a `[` that opens a line become character references, and every line that would read as a heading, behind list markers too, and every setext underline, gains a backslash first; each line rule reads a line at any indent. So a provider's prose can never open a `## Thoughts` section of its own, carry `## Notes` out of one, embed an image, or land a live comment or HTML block. **And it is written as a block quote**, every line behind `> `, so if its heading is ever demoted or deleted the quote withholds the owner's Thoughts rather than shipping in them. **Five writes are refused**, each with a warning naming the note and never quoting the text: a note that is not UTF-8; a note holding a line ending other than LF or CRLF, tested before any parse; a text over 8,000 code points as it lands, disarmed, quoted and joined with the note's line ending; one that would leave the note body over the extractor's 20,000-code-point cap; and one whose parse fails, which covers `micromark`'s development build and a parse that disagrees with the text on where `## Notes` is, so it costs only that book. It returns whether it wrote, and takes the vault-relative path a `BookRecord` carries or the absolute one `writeBook` returns.
- `readPublicSection` is **the only method that returns text from below the frontmatter**, as `insertBodySection` is the only one that writes there. It is also the only reader of a note's Thoughts. It returns a note's `## Thoughts` section as plain-text paragraphs, or `undefined` when there is none or it is withheld — any shape but plain prose withholds it ([ADR-0106](adr/0106-thoughts-ship-only-plain-prose.md)), judged on a CommonMark parser's tokens with hand rules where Obsidian departs from it and for characters that draw as nothing ([ADR-0107](adr/0107-thoughts-are-read-by-a-commonmark-parser.md)), and it never returns the body — and the publisher is its only caller. A withheld section warns naming the note and never quoting it. See [ADR-0100](adr/0100-the-thoughts-section-is-read-by-one-adapter-method.md) and [ADR-0101](adr/0101-thoughts-ship-as-plain-text-and-withhold-whole.md).

## The frontmatter keys

### `author`

`author` may be a list, which reads as one line with commas between the names.

### `face_out`

`face_out` forces the book cover-forward on the shelf, or forces it not to. Unset means decide from `status` — a book you're reading stands face-out on its own.

### `shelf_order`

`shelf_order` places a book by hand, lowest first. Books carrying one come before every book without one, so a few favourites can be pinned without numbering the whole shelf. Unset means the default order: newest finished first.

**A book you are reading comes ahead of every other book**, numbered or not. `stacks order --renumber` numbers every shelved book, so a rule that only applied to unnumbered books would stop applying after one run and the next book you picked up would sort behind every pin. Pinned by `gates/shelf-order.test.ts`.

**A public build numbers its own books**: `library.json` carries 1, 2, 3 without gaps, in the order the notes' numbers give, and two books with one number still share one. A local build carries the numbers as the notes hold them.

### `private`

`private: true` keeps a book out of every public build. It still appears in a local build and on your own machine — private means "not published", not "hidden from you". **It is the only control**: a wishlist book not private publishes ([ADR-0170](adr/0170-private-is-the-only-control-on-a-wishlist-book.md)). ⚠️ **Marking a book private after it was published takes it off the next deployment only**: every earlier site Worker version and Pages deployment keeps its cover and held copy at its own address until it is taken down, and the Pages project's production deployment, frozen at the last Pages deploy, can only go with the project ([how to take one down](commands.md#pnpm-deploysite--published-thoughts-and-taking-them-back)).

**It fails closed, unlike every other key.** Anything present that is not clearly a "no", an empty value included, means private, because `private: yes` is a *string* under YAML 1.2 and a strict boolean check would drop it and publish the book. Wrongly private is a missing spine you notice in a second; wrongly public is someone's reading on a URL that may already have been shared or crawled. Only one of those is undoable.

### `binding`

`binding` is the one thing about a book's shape **no provider knows**: no cached
response carries it, and Google and Apple have no field for it at all. So it is
declared or it is invented, never looked up, and inference from cover aspect or
page count is struck permanently ([#52](https://github.com/mephistopheles4/stacks/issues/52)).

**Absent does not mean hardback.** It routes to a stable per-book hash, so no
missing key can flatten the shelf into one format — the fail-closed property met
by structure rather than by care, since there is no default value to fall into.
Binding moves the board and the binder's square *together* (a paperback is not a
hardback with the overhang removed) and biases the height band, which is the tell
that actually reads at shelf distance. `books.paperbackRatio` dials the mixture.

### `formats`

`formats` lists the formats a book is owned in, and the picked-up book shows it to
visitors as one line, except on a wishlist book. A single value reads as a list of one, and a value outside
the set is dropped. **Absent means nobody has said**, so nothing is shown: neither
the `audiobook` tag nor `binding` stands in for it. It never sets the shape on the
shelf, and one note is one spine however many formats it lists. An import adds to
the list of a book already shelved only with `--add-formats`; without it, it
reports what it would add
([ADR-0273](adr/0273-a-book-lists-the-formats-it-is-owned-in.md)).

### `cover_source`

`cover_source` records which provider a cover's bytes came from, taken from the URL that was actually downloaded. **It is provenance, not permission** — `library.json` carries the key, and nothing decides by it what ships: `publish.ts` never looks at it, and every cover ships whatever its source, Apple's included. What it buys is precision if a provider ever asks for its art down — that provider's covers, not all of them; see `packages/core/src/covers/cover-source.ts` and [ADR-0013](adr/0013-cover-provenance-and-rehosting.md). **Absent and `unknown` are different**: absent means nobody looked (every cover cached before this key existed), `unknown` means somebody looked and did not recognise the host. `unknown` also marks a `covers --bigger` swap in progress or cut off ([ADR-0258](adr/0258-a-hand-run-command-may-replace-a-cover.md)). An unrecognised value is dropped at parse time rather than kept, because a typo must not read as a permission. **A cover dropped in by hand is `unknown` too** — there is no `local`, because the honest reading of that value is *"somebody looked and did not recognise the host"*, which is exactly what a file from outside the providers is. ⚠️ **Write `cover_source: unknown` by hand on a cover you add by hand**: `stacks covers --backfill` infers an absent value from the image and guesses anything 700px or wider as `apple-books`, so an O'Reilly cover saved at 1200px would be recorded as Apple's. What must never survive is the *old* value: swapping the bytes under a note that still says `apple-books` is the one way this key can state something false, and it is the only failure here nothing would notice.

### `publisher`, `published` and `subjects`

All three can come from a provider, through the [metadata merge](spec/metadata-merge/02-design-patterns.md).
**`published` is stored verbatim** — `2008` from
Open Library and `2027-02-25T00:00:00Z` from O'Reilly are both valid values,
because normalising at write time was the one irreversible option and undoing it
means re-asking every provider; the picked-up book shows the first four-digit run.
**`subjects` is semicolon-separated, never comma-separated**, capped at five:
provider categories contain commas natively — Apple's `Health, Mind & Body` is in
this repo's own G26 corpus — so a comma split would invent a genre nobody said,
and a value containing the separator is dropped rather than escaped.
⚠️ **`publisher` is mixed-provenance**: many notes carry a hand-written value and
absent-only leaves each one alone, so nothing downstream may assume a provider
supplied it.

### The contributor ids

`google_volume_id`, `apple_track_id`, `openlibrary_olid` and `oreilly_ourn` are
the **contributor ids**, and the set of them present *is* the record of which
providers matched this book — there is no `contributors:` list and no winner key,
because a list would be derivable from these. **Ids, never URLs**: a provider URL
lands in an `href`, where the picked-up book's `textContent` rule protects nothing, and
with an opaque id the worst a corrupted value can do is 404. Each is
shape-checked at parse and **dropped on mismatch**, `cover_source`'s rule for an
opaque value — ⚠️ **a typo guard and explicitly not a correctness guarantee**,
since a well-formed wrong id passes and always will. Each key names its
provider's own field, and for O'Reilly that is the guard rather than a
convention: `ourn` is not `archive_id`, and a key called `oreilly_id` would
invite pasting `archive_id`, which passes the shape check once it is wrapped
as a URN.
**`oreilly_ourn` is recorded although it can never be linked** — its URL 403s
whether the book exists or not — because an O'Reilly early release is the one
book no other provider matches, and recording only linkable providers would leave
it with no provenance at all. ⚠️ **No provider writes it any more**: O'Reilly was removed ([ADR-0147](adr/0147-oreilly-is-removed.md)), so the key survives on older notes only.
