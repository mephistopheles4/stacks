# Metadata merge design patterns

How a lookup becomes one book record, what reaches the note, and what reaches
the site's cover folders. The [claims](04-claims.md) name the test behind each
rule that has one.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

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
- [A small cover is swapped only by hand](#a-small-cover-is-swapped-only-by-hand)
- [The vault keeps the cover, and the site gets a staged copy](#the-vault-keeps-the-cover-and-the-site-gets-a-staged-copy)
- [A staged cover holds only listed content](#a-staged-cover-holds-only-listed-content)
- [Where a wrong book can still get in](#where-a-wrong-book-can-still-get-in)

<!-- END doctoc -->

## One record leads, and the others complete it

`lookup` in [`metadata/index.ts`](../../../packages/core/src/metadata/index.ts)
takes one provider's record as the primary and completes it. Open Library is
asked first. Google is asked for a primary only when Open Library has no record
for the ISBN, or no title result that matches the query. The best title result
is the one that is probably the book asked for. Next comes a score of the words
matched, lowered for a long title, and then how much the record says
([ADR-0037](../../adr/0037-ranking-does-not-reward-a-sparse-record.md)).

Once there is a primary, the other providers are asked whether or not it has a
gap. An Open Library primary is completed from Google and then Apple, and a
Google primary from Apple alone. Asking only when something is missing would
make the ids a note records depend on how full another provider's answer was.

Google fills three fields of an Open Library primary: the cover, the page count
and the author. It never lends an ISBN, and a primary's title is never replaced.

## Precedence is a table

Four fields are decided by a fixed order of providers, never by a rule about
the value, so a gate can compare the table with the code
([ADR-0044](../../adr/0044-precedence-is-a-table-not-a-judgement.md)).

**Default order — Open Library → Google → O'Reilly → Apple.** It decides
`publisher`. Three fields have an order of their own:

| Field | Order | Why |
| --- | --- | --- |
| `published` | Google → O'Reilly → Apple → Open Library | Open Library often gives only a year; the others give full dates |
| `subjects` | Google → Apple → O'Reilly → Open Library | Google's and Apple's categories are short and curated; Open Library's are many and raw |
| `description` | O'Reilly → Google → Apple | Open Library's record carries none |

**This table and the default order are read by a test.** G31
(`merge-precedence`) compares them with
[`precedence.ts`](../../../packages/core/src/metadata/precedence.ts), and runs
the merge to see that it follows them. Change both in one commit, and keep the
form of the rows, of the bold line and of the sentence after it, which names the
fields the default order decides. The test
also looks for the sentence below that starts "`pages` and `cover` are
exceptions", and for Apple's `Health, Mind & Body` further down.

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
  candidate only when the record is Google's, or when its cover is missing,
  guessed from an ISBN, or already has a large candidate. A cover Open Library reports by
  its own id is left alone.

## O'Reilly is a name with no provider behind it

`oreilly` stays in all four orders, in the id table, in `FILLABLE`, and in the
host names [`http.ts`](../../../packages/core/src/metadata/http.ts) uses for its
warnings. Nothing asks it for anything. Removing the entries would change no
behaviour and would touch G31 and G32 (`absent-only`)
([ADR-0147](../../adr/0147-oreilly-is-removed.md)).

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
URLs, so the worst a corrupted one can do is lead to a page that does not exist
([ADR-0047](../../adr/0047-the-contributor-set-is-the-id-keys.md)).

Apple has no ISBN lookup, so every `apple_track_id` is matched by title. A wrong
one passes the shape check, leads to another book's page, and shows only when
somebody follows the link.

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
- `LibraryBook` and `toLibraryBook`, for the site;
- `FULL` in [`gates/library-seam.test.ts`](../../../gates/library-seam.test.ts),
  which is what makes G30 look for it.

G8 (`frontmatter-contract`) catches a miss between the parser and the contract.
G30 (`library-seam`) catches one in `toLibraryBook`, but only once the field is
in `FULL`. No gate catches one in `FILLABLE`, `BookInput` or `renderNote`.

Four kinds of field were left out on purpose: the language, which would write
`en` on nearly every note; user ratings, which do not compare between providers;
the price, which a reading tracker has no use for; and the series, translator
and edition, which no provider gives.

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
[What the write does](../../vault-contract.md#the-adapter-method-by-method)

## `enrich` fills gaps and corrects nothing

Every write to an existing note is meant to happen only when the key is absent,
so a change to the merge can fill a gap and cannot change a value the parser
reads. A wrong value stays until it is corrected by hand
([ADR-0046](../../adr/0046-absent-only-holds-unconditionally.md)).

A value the parser cannot read counts as there. A note keeps `pages: about 240`,
a mistyped provider id or `spine_color: teal`, and the command names the key it
left alone. `covers --backfill` and `order --renumber` do the same. A
`cover_source` with no cover stays too, and then no cover is filled, because the
old source would describe the new picture. An empty value is a gap and is filled
([ADR-0278](../../adr/0278-a-value-the-parser-cannot-read-is-still-the-owners.md)).

A note that is not UTF-8 is never written. The run goes on and names it at the
end.

`enrich` looks a book up by its ISBN, or by title and author when it has none.
Without one, or with one whose check digit is wrong, an answer that is not
probably the same book is refused and nothing is written.

One command replaces provider data on purpose, by hand and one yes at a time:
[`covers --bigger`](#a-small-cover-is-swapped-only-by-hand).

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
jacket, so it is used only when nothing better downloads. A blank "no image"
card is skipped, and so is a picture that is broken or cut short: with no whole
one the note gets no cover, and `enrich` asks again. The download limits, the allowed formats and the redirect
rule are in [ADR-0018](../../adr/0018-bounded-cover-downloads.md) and
[ADR-0205](../../adr/0205-a-cover-redirect-is-followed-only-to-its-own-host-or-archive-org.md).

The file is named after the title's letters a to z and digits. A name that
another picture holds is never written over: the next book of that title, or the
next whose title has none of them, gets `-2`, then `-3`. The same picture
downloaded again uses the file that is there.

`cover_source` comes from the URL that won, because the provider that described
the book is often not the one whose picture was kept. `stacks covers --backfill`
can only guess it from the picture's size, so it fills an absent value and never
replaces one.
[Provenance](../../adr/0013-cover-provenance-and-rehosting.md) ·
[The rules for the key](../../vault-contract.md#cover_source)

## A small cover is swapped only by hand

`enrich` never improves a small cover, and `lookup` keeps Open Library's, which
is at most 500px. `stacks covers --bigger` asks Apple and Google directly, shows
each pair on a local page, and replaces a file only on the owner's yes. Unlike
`cacheCover`, it never offers a jacket spread. It writes `cover_source`, and a
spine colour that was read from the old cover. `covers --undo` puts the old file
and values back.
[Why](../../adr/0258-a-hand-run-command-may-replace-a-cover.md) ·
[How to run it](../../commands.md#pnpm-stacks-covers---bigger--swapping-small-covers)

## The vault keeps the cover, and the site gets a staged copy

The vault's cover file is never rewritten by a build. The publisher stages a
copy of at most 512px in `covers/`, and for a larger cover a second one of at
most 1200px in `held-covers/`.
[Shelf cap and budget](../../adr/0015-cover-texture-budget.md) ·
[Held tier](../../adr/0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)

A cover of 512px or less is copied byte for byte when it holds only
[listed content](#a-staged-cover-holds-only-listed-content). Everything else is turned upright, shrunk if needed and encoded again,
with settings chosen for each format.
[Encoder](../../adr/0051-the-staging-resize-chooses-its-encoder.md)

## A staged cover holds only listed content

`unlistedContent` in
[`cover-bytes.ts`](../../../packages/core/src/covers/cover-bytes.ts) walks a file
against a list of allowed segments and chunks. The stage calls it to decide
whether to re-encode. The public build's inspector,
[`public-build.ts`](../../../scripts/lib/public-build.ts), calls it again on the
finished site, so one change to the list moves both. A cover the walk cannot read to its end is
not staged at all. The book then draws with no cover, and the build's warning
names the file.
[The list, and the four things it lets through](../../adr/0208-a-published-cover-holds-only-listed-segments-and-chunks.md)

## Where a wrong book can still get in

Google matches an ISBN query loosely, so an answer that names another ISBN is
dropped, and so is a search result for the number that does not name it. An
ISBN-10 and its ISBN-13 are the same ISBN.

Three paths can still take the wrong book's answer. No test covers them.

- **An answer that names no ISBN is taken as proof.** Google's first answer to
  an ISBN query is then accepted without checking its title. This holds in a
  title search too, when Open Library's record brings an ISBN: Google's cover,
  pages, date, description and id then come from that answer. Only the first
  answer is asked for, so the right volume further down is not seen.
- **`add` accepts a title that holds most of the words typed.** An answer that
  is not probably the same book still passes when it has at least 70% of them,
  so *12 rules for life* accepts its sequel when that is the best answer.
- **An import takes a cover on trust.** `stacks import` uses the cover of the
  best title result without checking that it is the same book.

`covers --bigger` can show a sequel with a similar title, or another edition. The
owner sees both covers and the provider's title before saying yes.
