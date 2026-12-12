# Metadata merge design patterns

How a lookup becomes one book record, what reaches the note, and what reaches
the site's cover folders. The [claims](04-claims.md) name the test behind each
rule.

<!-- toc -->

- [One record leads, and the others complete it](#one-record-leads-and-the-others-complete-it)
- [Precedence is a table](#precedence-is-a-table)
- [O'Reilly is a name with no provider behind it](#oreilly-is-a-name-with-no-provider-behind-it)
- [A title search takes one edition, in the reading language](#a-title-search-takes-one-edition-in-the-reading-language)
- [A contributor is a confirmed match](#a-contributor-is-a-confirmed-match)
- [A new field has to be let in at every door](#a-new-field-has-to-be-let-in-at-every-door)
- [The note keeps what the provider said](#the-note-keeps-what-the-provider-said)
- [`enrich` fills gaps and corrects nothing](#enrich-fills-gaps-and-corrects-nothing)
- [The pass paces itself across runs](#the-pass-paces-itself-across-runs)
- [A cover is judged by its bytes](#a-cover-is-judged-by-its-bytes)
- [The vault keeps the cover, and the site gets a staged copy](#the-vault-keeps-the-cover-and-the-site-gets-a-staged-copy)
- [A staged cover holds only listed content](#a-staged-cover-holds-only-listed-content)
- [Where a wrong book can still get in](#where-a-wrong-book-can-still-get-in)

<!-- /toc -->

## One record leads, and the others complete it

`lookup` in [`metadata/index.ts`](../../../packages/core/src/metadata/index.ts)
takes one provider's record as the primary and completes it. Open Library is
asked first. Google is asked for a primary only when Open Library has no record
for the ISBN, or no title result that matches the query. The best title result
is picked by words matched, then by how short its title is, then by how much the
record says. [Ranking](../../adr/0037-ranking-does-not-reward-a-sparse-record.md)

Once there is a primary, the other providers are asked whether or not it has a
gap. An Open Library primary is completed from Google and then Apple, and a
Google primary from Apple alone. Asking only when something is missing would
make the ids a note records depend on how full another provider's answer was.

Google fills three fields of an Open Library primary: the cover, the page count
and the author. It never lends an ISBN, and a primary's title is never replaced.

## Precedence is a table

Four fields are decided by a fixed order of providers, never by a rule about
the value, so a gate can compare the table with the code.
[Decision](../../adr/0044-precedence-is-a-table-not-a-judgement.md)

**Default order — Open Library → Google → O'Reilly → Apple.** It decides
`publisher`. Three fields have an order of their own:

| Field | Order | Why |
| --- | --- | --- |
| `published` | Google → O'Reilly → Apple → Open Library | Open Library often gives only a year; the others give full dates |
| `subjects` | Google → Apple → O'Reilly → Open Library | Google's and Apple's categories are short and curated; Open Library's are many and raw |
| `description` | O'Reilly → Google → Apple | Open Library's record carries none |

**This table and the default order are read by a test.** G31
(`merge-precedence`) compares them with
[`precedence.ts`](../../../packages/core/src/metadata/precedence.ts), so change
both in one commit and keep the form of the rows and of the bold line.

The primary gets no advantage here. Its own value competes at its provider's
place in the order, and is kept only when no provider in the order has one.
"Already set" protects a value in a note, not a value in a lookup. Skipping
fields the primary already held made the table do nothing, because Open Library
is the primary for most books and almost always has a date and subjects.

When a provider's data gets better or worse, the table is wrong until somebody
edits it. Nothing detects that.

**`pages` and `cover` are exceptions implemented as mechanisms**, and neither
belongs in the table:

- **Pages.** The primary's count stands, then Google's. A Google volume can
  report no pages in a search answer and the real number when asked by id, so a
  title search that settles on a Google volume without pages asks for it again
  by id. An ISBN lookup does not ask again.
- **Cover.** A lookup offers a large candidate and a small one, and the
  downloader tries the large one first. Apple's artwork becomes the large
  candidate only when the cover in hand is missing, guessed from an ISBN,
  Google's, or already has a large candidate. A cover Open Library reports by
  its own id is left alone.

## O'Reilly is a name with no provider behind it

`oreilly` stays in both orders, in the id table, in `FILLABLE` and in the
refusal labels, and nothing asks it for anything. Removing the entries would
change no behaviour and would touch two gates.
[Removal, and what stays](../../adr/0147-oreilly-is-removed.md)

`oreilly_ourn` is still a key `enrich` would fill, and no provider can fill it.
So a note without one always has a gap, and `enrich` looks it up on every run.

## A title search takes one edition, in the reading language

An Open Library work mixes the ISBNs, publishers and dates of every edition in
every language. The ISBN, publisher, date, cover and edition id therefore come
from the one edition the search projects, and only when that edition is in the
reading language. A Google volume in another language is refused whole, and a
volume that names no language counts as in it. `STACKS_LANGUAGE` sets the
language, English when unset.
[One edition](../../adr/0094-a-title-search-takes-one-edition-in-the-reading-language.md) ·
[Refused whole](../../adr/0113-a-google-volume-in-another-language-is-refused-whole.md)

`SEARCH_FIELDS` in
[`open-library.ts`](../../../packages/core/src/metadata/open-library.ts) is part
of the URL, and the URL is the cache key. Widening it makes every cached search
a miss and means capturing the search fixtures again.

## A contributor is a confirmed match

A provider counts as a contributor when its record was confirmed to be this
book: by ISBN lookup, or by `isProbablySameBook`. It need not have supplied
anything. The four id keys in the note are the whole record of who matched, and
each id comes from its own provider or from nowhere. They are ids and never
URLs, so the worst a wrong one can do is lead to a page that does not exist.
[Decision](../../adr/0047-the-contributor-set-is-the-id-keys.md)

Apple has no ISBN lookup, so every `apple_track_id` is matched by title. A wrong
one passes the shape check and shows only when somebody follows the link.

All four ids, with `publisher`, `published` and `subjects`, ship in the public
build as well as the local one. A field meant for local builds only goes beside
`sourcePath`, in the last line of `toLibraryBook` in
[`library.ts`](../../../packages/core/src/library.ts).

## A new field has to be let in at every door

Taking a field in the merge writes it nowhere. These are closed lists, and a
field has to be added to each:

- `BookMetadata` and `MERGED_FIELDS`, for the lookup;
- `BookInput`, `addBook` and the adapter's `renderNote`, for a new note;
- `FILLABLE` and its fill table in
  [`enrich.ts`](../../../packages/core/src/enrich.ts), for a note that exists;
- the parser and the
  [frontmatter contract](../../../AGENTS.md#frontmatter-contract-do-not-change-without-updating-this-file);
- `LibraryBook` and `toLibraryBook`, for the site.

G8 (`frontmatter-contract`) and G30 (`library-seam`) catch a miss in the last
two. No gate catches one in `FILLABLE`, `BookInput` or `renderNote`.

## The note keeps what the provider said

`published` is stored exactly as given, and the page shortens it to a year.
Shortening it on the way in would be the one step that could not be undone
without asking every provider again.

`subjects` is one line of at most five, joined with `;` and a space. A comma
would split a real category: Apple's `Health, Mind & Body` is one genre. A
subject that holds a `;` itself is dropped rather than escaped.
[`subjects.ts`](../../../packages/core/src/subjects.ts) holds the join and the
split, and the site imports the split from there.

A description goes into the note body under `## About`, never into a property,
so no build can carry it. Its markup is removed at the provider, and the adapter
disarms what is left.
[Why the body](../../adr/0045-a-description-lives-in-the-note-body.md) ·
[What the write does](../../../AGENTS.md#vault-adapter-contract)

## `enrich` fills gaps and corrects nothing

Every write to an existing note is made only when the key is absent. A change to
the merge can alter a new note or fill a gap, and cannot change a value a note
already holds. A wrong value therefore stays until it is corrected by hand.
[Decision](../../adr/0046-absent-only-holds-unconditionally.md)

`enrich` looks a book up by its ISBN, or by title and author when it has none.
Without an ISBN, an answer that is not probably the same book is refused and
nothing is written.

`--dry-run` lists the keys it would fill. It never says a description would be
written, because only the adapter knows whether `## About` is already there.

## The pass paces itself across runs

A successful answer is cached under `.cache/` with no expiry, and a failed
request is never cached. The second run of `enrich` therefore asks again only
for what the first one missed. That is why there is no delay between requests,
although Apple limits them: a refused book is left with its gap, and the next
run fills it. Caching a failure would break this without any other sign.

"Nothing found" is a successful answer, and it is cached too. A book that a
provider lists later is not found until its file in `.cache/`, or the folder, is
deleted. No flag skips the cache. A Google key is part of the URL, so a new key
starts Google's cache afresh.

A gap nobody can fill stays a plain gap. A marker such as `apple_track_id: none`
would put something that is not an id in an id key, and would still say so after
Apple listed the book.

## A cover is judged by its bytes

A cover URL is only a candidate. `cacheCover` downloads candidates in order and
takes the first one shaped like a cover. A wider picture is probably a whole
jacket, so it is used only when nothing better downloads, and a blank "no image"
card is never used. The download limits, the allowed formats and the redirect
rule are in [ADR-0018](../../adr/0018-bounded-cover-downloads.md) and
[ADR-0205](../../adr/0205-a-cover-redirect-is-followed-only-to-its-own-host-or-archive-org.md).

The file is named after the title. Two books with the same title share one file,
and the later download replaces the earlier picture. No test covers that.

`cover_source` comes from the URL that won, because the provider that described
the book is often not the one whose picture was kept. `stacks covers --backfill`
can only guess it from the picture's size, so it fills an absent value and never
replaces one.
[Provenance](../../adr/0013-cover-provenance-and-rehosting.md) ·
[The rules for the key](../../../AGENTS.md#frontmatter-contract-do-not-change-without-updating-this-file)

## The vault keeps the cover, and the site gets a staged copy

The vault's cover file is never rewritten by a build. The publisher stages a
copy of at most 512px in `covers/`, and for a larger cover a second one of at
most 1200px in `held-covers/`.
[Shelf cap and budget](../../adr/0015-cover-texture-budget.md) ·
[Held tier](../../adr/0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)

A cover of 512px or less is copied byte for byte when it holds only listed
content. Everything else is turned upright, shrunk if needed and encoded again,
with settings chosen for each format.
[Encoder](../../adr/0051-the-staging-resize-chooses-its-encoder.md)

## A staged cover holds only listed content

`unlistedContent` in
[`cover-bytes.ts`](../../../packages/core/src/covers/cover-bytes.ts) walks a file
against a list of allowed segments and chunks. The stage calls it to decide
whether to re-encode, and the inspector calls it again on the finished site, so
one change to the list moves both. A cover the walk cannot read to its end is
not staged at all. The book then draws with no cover, and the build's warning
names the file.
[The list, and the four things it lets through](../../adr/0208-a-published-cover-holds-only-listed-segments-and-chunks.md)

## Where a wrong book can still get in

Three paths take an answer without comparing titles. No test covers them.

- **An ISBN is taken as proof.** Google's first answer to an ISBN query is
  accepted without checking that it carries that ISBN.
- **An ISBN nobody holds becomes a search term.** `lookup` then runs a title
  search on the number, and `add` and `enrich` skip their title check because
  the term was an ISBN. Whatever Google returns for the number is written.
- **An import takes a cover on trust.** `stacks import` uses the cover of the
  best title result without checking that it is the same book.
