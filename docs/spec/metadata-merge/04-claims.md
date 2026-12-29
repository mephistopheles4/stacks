# Metadata merge claims

Each test link is followed by the title of its case. A title is written as it
stands in the file, so `%s` and `${name}` are the test's own placeholders.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [The lookup](#the-lookup)
- [What the note gets](#what-the-note-gets)
- [`add` and `enrich`](#add-and-enrich)
- [Choosing a cover](#choosing-a-cover)
- [Staging a cover](#staging-a-cover)
- [Swapping a small cover by hand](#swapping-a-small-cover-by-hand)

<!-- END doctoc -->

## The lookup

**C1.** The default provider order in the [design patterns](02-design-patterns.md#precedence-is-a-table) is the order the code uses. Test: [`gates/merge-precedence.test.ts`](../../../gates/merge-precedence.test.ts), "holds the default order to the one the document states".

**C2.** The orders for `published`, `subjects` and `description` in that table are the ones the code uses. Test: [`gates/merge-precedence.test.ts`](../../../gates/merge-precedence.test.ts), "implements the order each exception row documents". An exception deleted from the code is caught by "gives each field the value of the first provider the document ranks that has one" in the same file, and by [`precedence.test.ts`](../../../packages/core/src/metadata/precedence.test.ts), "takes the full date over Open Library’s bare year" · "takes curated categories over Open Library’s raw subject headings" · "lets the table decide even when the primary has an answer".

**C3.** A merged field goes to the first provider in its order that has a value, even when the primary record holds a different one. Test: [`gates/merge-precedence.test.ts`](../../../gates/merge-precedence.test.ts), "gives each field the value of the first provider the document ranks that has one" · [`precedence.test.ts`](../../../packages/core/src/metadata/precedence.test.ts), "overrules the primary’s own value when the table says another provider wins" · "falls through to the next provider when the winner has nothing".

**C4.** The primary's own value is kept when no provider in the field's order has one. Held by no test: the case with that name finds the value through the order.

**C5.** A lookup that Open Library answers also asks Google and Apple, even when the record has no gaps. Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "asks Google and Apple even when the primary record has no gaps".

**C6.** Google lends a cover and a page count to an Open Library record that lacks them, and its confirmed cover replaces one guessed from an ISBN. Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "borrows a cover from the fallback when the primary has none" · "replaces a guessed cover with a confirmed one".

**C7.** When an Open Library record has no ISBN, no cover is borrowed from a Google record that is not probably the same book. With an ISBN, nothing is taken from an answer that names another one, and one that names none is [taken as proof](02-design-patterns.md#where-a-wrong-book-can-still-get-in). Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "refuses a cover from a book that is not the same book" · "takes nothing from it for the book Open Library has" · "gives no book, by the ISBN or by a search for its digits". Without an ISBN, that no other field or id is borrowed is held by no test.

**C8.** A title search that settles on a Google volume with no page count asks for that volume by id and takes its pages. Test: [`gates/lookup-recall.test.ts`](../../../gates/lookup-recall.test.ts), "finds ${name}", the case *The New Emotional Intelligence*.

**C9.** An ISBN lookup answered by Google does not ask again for a missing page count. Held by no test.

**C10.** A record is not ranked above its fuller sibling for having no author. Test: [`identity.test.ts`](../../../packages/core/src/identity.test.ts), "does not reward a record for having no author" · [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "does not prefer a record for lacking an author".

**C11.** An Open Library title search takes its ISBN, edition id, publisher, date and cover from one edition in the reading language, and none of them when that edition is in another language. Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "takes the ISBN, OLID, publisher, date and cover of the English edition" · "takes no ISBN when the edition that came back is in another language".

**C12.** A Google title search supplies nothing from a volume in another language, and keeps a volume that names no language. Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "refuses the volume when it is not in the reading language" · "keeps the ISBN of a volume that reports no language" · "refuses a same-titled translation as a contributor to another primary".

**C13.** No lookup sends a request to O'Reilly. Test: [`metadata.test.ts`](../../../packages/core/src/metadata/metadata.test.ts), "is not asked for an ISBN every provider misses" · "is not asked for a title every provider misses" · "is not asked to lend a cover to an Open Library hit that has none".

**C14.** A provider that answers 401 or 403 gives one warning for the life of the reader, which names the provider and never the URL. Test: [`http.test.ts`](../../../packages/core/src/metadata/http.test.ts), "warns once per provider for a whole pass, not once per book" · "warns naming the provider on a %i, and still returns nothing" · "never prints the URL, which can carry an API key".

## What the note gets

**C15.** Each of the four id keys is read into its own field. A value of the wrong shape is dropped and the book is still shelved. Test: [`provider-ids.test.ts`](../../../packages/core/src/provider-ids.test.ts), "reads each key into the field named for the provider" · "drops %s" · "still shelves the book — a bad id is not a bad note".

**C16.** An id comes only from its own provider, and is absent when that provider did not match. Test: [`precedence.test.ts`](../../../packages/core/src/metadata/precedence.test.ts), "takes each id from the one provider that can supply it" · "leaves an id absent when its provider did not match, and takes it from nobody else".

**C17.** `subjects` holds at most five values in the winning provider's order, joined with `;` and a space. A value that holds a `;` is dropped, and a value with a comma stays whole. Test: [`provider-ids.test.ts`](../../../packages/core/src/provider-ids.test.ts), "caps at five, in the winning provider’s own order" · "drops a subject containing the separator rather than writing it" · "keeps a comma-bearing category whole in both directions".

**C18.** Apple's genre `Books`, which says nothing about a book, is never recorded as a subject. Test: [`provider-fields.test.ts`](../../../packages/core/src/metadata/provider-fields.test.ts), "drops Apple's catch-all Books genre and keeps the rest in its own order".

**C19.** The function that cleans a provider's description removes markup until no `<` or `>` is left. Test: [`provider-fields.test.ts`](../../../packages/core/src/metadata/provider-fields.test.ts), "reduces %j to text". That each provider calls it is held by no test.

**C20.** A description is written under `## About`, above `## Notes`, and only when the note has no such heading. Test: [`insert-body-section.test.ts`](../../../packages/core/src/adapters/insert-body-section.test.ts), "inserts the section above the owner’s own notes" · "writes nothing at all when the heading is already there".

**C21.** Every field in the gate's own full record, the four ids and the three merged fields included, reaches `library.json` in both builds. The public build leaves out `sourcePath` alone. Test: [`gates/library-seam.test.ts`](../../../gates/library-seam.test.ts), "carries every record field into a local build" · "strips exactly the named exclusions from a public build, and nothing else".

## `add` and `enrich`

**C22.** `add` refuses a title search whose answer is neither probably the same book nor holds at least 70% of the words typed, and `--force` writes it anyway. Test: [`add-book.test.ts`](../../../packages/core/src/add-book.test.ts), "refuses a near miss instead of writing it" · "--force writes it anyway".

**C23.** `enrich` never changes a key that holds a value, whatever the providers say and whether or not the parser can read it. It names each key it left alone for that reason. An empty value is filled. Test: [`gates/absent-only.test.ts`](../../../gates/absent-only.test.ts), "leaves a fully-answered note byte-identical, whatever the providers say" · "leaves a value the parser cannot read, for every key, found by $by"; [`enrich.test.ts`](../../../packages/core/src/enrich.test.ts), "fills an empty value and keeps the comment beside it".

**C24.** For a note with no ISBN, or a mistyped one, `enrich` writes nothing when the answer is not probably the same book. Test: [`enrich.test.ts`](../../../packages/core/src/enrich.test.ts), "refuses metadata from a book that merely shares words with this one" · "takes nothing for a mistyped ISBN from another book".

**C25.** Running `enrich` again with the same answers changes no byte and adds no second `## About`. Test: [`gates/enrich-idempotence.test.ts`](../../../gates/enrich-idempotence.test.ts), "writes on the first run and nothing at all on the second" · "appends no second ## About when the note already has one".

**C26.** A book whose provider failed keeps a plain gap, and the next run fills it. Test: [`gates/enrich-convergence.test.ts`](../../../gates/enrich-convergence.test.ts), "leaves the id absent when the provider fails, and fills it next time".

**C27.** A failed request leaves nothing in the cache, and one reader does not ask again for a successful answer. Test: [`gates/enrich-convergence.test.ts`](../../../gates/enrich-convergence.test.ts), "writes nothing to the cache when the request fails" · "caches a success and never asks again". That a later run reads the answer from `.cache/` is held by no test.

**C28.** A note that lacks only `oreilly_ourn` still counts as having a gap. Test: [`gates/absent-only.test.ts`](../../../gates/absent-only.test.ts), "reaches the fill loop at all, with exactly one key legitimately open".

**C29.** The `enrich` report has one line for every book with a gap and counts it in one total. Test: [`gates/enrich-report.test.ts`](../../../gates/enrich-report.test.ts), "gives every book one line and one total".

**C30.** `enrich --dry-run` leaves the note unchanged, saves no cover and writes no `## About`. Test: [`whole-note.test.ts`](../../../packages/core/src/whole-note.test.ts), "enrich writes nothing at all on a dry run". It does fill `.cache/`, which that test does not check.

## Choosing a cover

**C31.** The large candidate is tried before the small one, and one function holds that order. Test: [`cache-cover.test.ts`](../../../packages/core/src/covers/cache-cover.test.ts), "asks for the large cover before the small one" · [`gates/cover-candidates.test.ts`](../../../gates/cover-candidates.test.ts), "is the only place that ranks the two cover URLs".

**C32.** A picture too wide to be one cover is passed over for the next candidate, and kept only when nothing better downloads. Test: [`cache-cover.test.ts`](../../../packages/core/src/covers/cache-cover.test.ts), "passes over a jacket spread for the next candidate" · "keeps a spread rather than leaving the book bare". A picture that cannot be decoded whole is never kept. Test: the same file, the block "a broken picture".

**C33.** A near-white, near-flat picture counts as blank, and a pale cover does not. Test: [`blank.test.ts`](../../../packages/core/src/covers/blank.test.ts), "rejects a near-white, near-featureless image" · "keeps a pale cover that still has something on it". The downloader skips a blank one. Test: [`cache-cover.test.ts`](../../../packages/core/src/covers/cache-cover.test.ts), "passes over a blank card, and keeps none when there is nothing else".

**C34.** `cover_source` names the provider of the URL that was kept. Test: [`cache-cover.test.ts`](../../../packages/core/src/covers/cache-cover.test.ts), "records the provider of the URL that won, not the one asked first".

**C35.** `covers --backfill` never replaces a recorded source, recognised or not, and writes `unknown` when the picture's size does not settle it. Test: [`backfill-covers.test.ts`](../../../packages/core/src/backfill-covers.test.ts), "never overwrites a source that was recorded at fetch time" · "writes unknown when the shape is not diagnostic". "leaves a source it cannot read, and a note it cannot edit, and records the rest" covers a value it does not recognise.

## Staging a cover

**C36.** A cover of 512px or less that holds only listed content is copied byte for byte. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "still copies a clean small cover byte for byte".

**C37.** Any other cover is encoded again, at the same size when it was 512px or less, and neither staged copy then holds anything unlisted. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "re-encodes a small cover carrying %s, same size, nothing unlisted" · "stages a large cover carrying %s clean in both tiers".

**C38.** A photographed cover is turned upright before its orientation tag is dropped. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "turns a small photographed cover upright before its orientation tag is dropped" · "turns a large photographed cover upright on the shelf too" · "turns a photographed cover upright before its orientation tag is dropped".

**C39.** A cover that is unreadable, cut short, or not JPEG, PNG or WebP is staged in neither folder. The build lists it as missing and warns with the reason, without the vault path. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "stages nothing for a cover it cannot vouch for: %s".

**C40.** A cover that can no longer be vouched for loses the copies an earlier build staged. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "takes away a copy an earlier build staged once the cover can no longer be vouched for".

**C41.** The inspector refuses a site whose `covers/` or `held-covers/` holds a file with unlisted content, and names the kind. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "cover-metadata: a cover carrying %s, which sharp does not report (#616, STACKS-15)" · "held-metadata: a held copy carrying %s, which sharp does not report (STACKS-15)".

**C42.** No message about unlisted content repeats a byte from the file. Test: [`cover-bytes.test.ts`](../../../packages/core/src/covers/cover-bytes.test.ts), "names each kind once, and never a byte from the file" · "a private chunk is named without its type".

**C43.** A JPEG the stage encodes again is stored at full colour resolution, and a PNG stays a PNG. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "does not subsample chroma on a jpeg it has to shrink" · "leaves a png a png".

**C44.** A `cover:` value cannot read or write outside the covers folder, whichever slash it uses. Test: [`cover-path.test.ts`](../../../packages/core/src/covers/cover-path.test.ts), "never escapes the covers directory, whatever the separator" · [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "refuses to let a cover path climb out of the covers directory".

## Swapping a small cover by hand

**C45.** `covers --bigger` looks up only covers of 512px or less and offers only pictures over 512px, the larger when both providers have one. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 1".

**C46.** A blank picture, a jacket spread, and an ISBN answer with another title that does not name that ISBN are never offered. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 2".

**C47.** Nothing in the vault changes without a yes, and a yes writes the bytes the page showed. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 3".

**C48.** A yes changes the cover, `cover_source` and a spine colour read from the old cover, and keeps the old file where no build ships it. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 4".

**C49.** Stopped after any step, the cover is whole and `cover_source` names no wrong provider. `--undo` puts back the old file and the old values. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 5".

**C50.** A book whose provider or picture did not arrive is reported as not fully checked. Test: [`bigger-covers.test.ts`](../../../packages/core/src/bigger-covers.test.ts), the block that starts "claim 6".
