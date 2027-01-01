# Picked-up book design patterns

How a click on a book becomes a book in your hand, how its pages are drawn, and
how a note's `## Thoughts` reaches them. [The claims](04-claims.md) name the test
that holds each rule. [`CONTEXT.md`](../../../CONTEXT.md#picking-a-book-up) holds
the words.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Deciding and drawing are two modules](#deciding-and-drawing-are-two-modules)
- [One track, with a stop at the closed rest](#one-track-with-a-stop-at-the-closed-rest)
- [The closed book turns, and a tap opens it](#the-closed-book-turns-and-a-tap-opens-it)
- [One history entry, and the address never changes](#one-history-entry-and-the-address-never-changes)
- [Clicks belong to one owner each](#clicks-belong-to-one-owner-each)
- [The controls outside the pages](#the-controls-outside-the-pages)
- [Focus is moved only when it would be lost](#focus-is-moved-only-when-it-would-be-lost)
- [The pages are in 3D while they move and flat at rest](#the-pages-are-in-3d-while-they-move-and-flat-at-rest)
- [What the pages carry](#what-the-pages-carry)
- [The links out](#the-links-out)
- [What the shelf does while a book is out](#what-the-shelf-does-while-a-book-is-out)
- [The held cover](#the-held-cover)
- [The page asks for Thoughts only when the index says so](#the-page-asks-for-thoughts-only-when-the-index-says-so)
- [Only a section the owner wrote for readers ships](#only-a-section-the-owner-wrote-for-readers-ships)
- [The extractor withholds the whole section](#the-extractor-withholds-the-whole-section)
- [Two lists that must stay apart](#two-lists-that-must-stay-apart)
- [A description is written so it cannot become Thoughts](#a-description-is-written-so-it-cannot-become-thoughts)
- [One predicate and two switches](#one-predicate-and-two-switches)
- [What no check covers](#what-no-check-covers)

<!-- END doctoc -->

## Deciding and drawing are two modules

[`pickup-state.ts`](../../../packages/site/src/shelf/pickup-state.ts) decides: which
book is in hand, whether it is open, what a click or Back does next. It imports no
three and no GSAP, and reaches the page only through the effects it is given, so
every rule in it has a unit test.
[`pickup.ts`](../../../packages/site/src/shelf/pickup.ts) draws what it decides. It
has no unit test. No check before a merge opens a page, and the one that runs after
it only opens one book and scrolls it. A rule put in `pickup.ts` is a
rule almost nothing holds, so put a decision in the state machine or in one of the small
pure modules beside it.

`pickup.ts` moves the shelf's own `THREE.Group`. `lift` changes the group and
`settle` undoes every change. A change added to one needs its undo in the other, or
the book goes back to its slot altered.
[A click picks the book up, and the card overlay is gone](../../adr/0102-pickup-replaces-the-card.md)

## One track, with a stop at the closed rest

A pickup is one timeline: slide, turn, then open, with a stop before the open. It
plays to the stop and waits. Opening plays on from it, and closing and putting back
run the same track backwards. The stop fires in both directions, so the callback
lets a reverse pass unless a close asked it to hold there. The track parks a hair
past the stop, because a play that starts exactly on a pause stops on it again.
[A picked-up book arrives closed](../../adr/0137-a-picked-up-book-arrives-closed.md)

GSAP's own ticker is removed. The shelf's frame steps the timeline, then both
renderers draw, so a page cannot slide off its paper by a frame.
[GSAP plays the pickup motion](../../adr/0103-gsap-plays-the-pickup-motion.md)

Every number the motion uses is in `PICKUP_MOTION` in
[`shelf-settings.ts`](../../../packages/site/src/shelf/shelf-settings.ts). The pickup
tuner edits a copy and prints it to paste back. Two are kept elsewhere: the veil's
strength in a room is `ROOM_DIM` in `pickup.ts`, which the tuner does not move, and
the text's fade is `FADE_SPAN_DEGREES` in `pickup-motion.ts`. The open angle is not a
setting at all:
180 degrees is what makes both pages lie flat.

What swings is every part named in `FRONT_PARTS` in
[`scene.ts`](../../../packages/site/src/shelf/scene.ts): the front board, its top, the
printed cover and, on a hardback, the front of the paper jacket with its turn round the
fore-edge and the strip of spine over the board's edge, which would otherwise stand up
through the left page. The rest of the jacket stays with the spine and the back board. A part that
should swing and is not in the list stays behind in the air when the book opens.
[A book is a case wrapped round a page block](../../adr/0008-book-geometry.md)

## The closed book turns, and a tap opens it

At the closed rest, and only there, a drag on the canvas or the arrow keys turn the
book, and Home squares it. A press counts as a drag by the farthest it travelled and
not by where it ended, so a wobble never both turns the book and opens it. Pitch
stops at 75 degrees, so the book never flips over. Opening squares the book first.
Under reduced motion the open is a cut with no opening stage, so it is squared in
`opened` instead.
[The closed book in hand turns](../../adr/0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md)

## One history entry, and the address never changes

Picking up pushes one history entry that carries the book's id in its state. The
address stays the same, so the book a visitor opens never reaches the address bar or
a page-view count. Put-back goes through `history.back()`, whichever way it was
asked for, and a swap replaces the entry. A second put-back before the first has
landed is ignored, and so is the step a lost context would add, or either would
step off the site. No address opens one book yet: a
link to a book is not built.

Anything else on the page that calls `replaceState` must pass `history.state`
through. A `null` there erases the entry that Back puts the book down with.

## Clicks belong to one owner each

The canvas hands `clicked` the book under the pointer and whether another layer
already took the click. A click that closed the Ask drawer leaves a held book alone.
With an empty hand it still picks one up. Escape, the arrow keys and Home do nothing
while a notice is open or when the event is already handled, so one press does one
thing.

## The controls outside the pages

The pages are hidden until the book opens, so a control on them could be neither
seen nor focused at the closed rest. The X and the Open button are real buttons in
[`index.astro`](../../../packages/site/src/pages/index.astro). The X shows while a
book is in hand. Open, the hint "Drag to turn it, click to open" and the pointer
cursor show only at the closed rest. Open is visually hidden until it has focus. No
hint shows while the book moves or is open, because it would lie over the pages.
With the Ask panel open and the window 40rem wide or more, the controls move left of
the panel.

The pages carry two controls of their own, an arrow and "Close the book". Both close
the book to the closed rest. Neither puts it back.

## Focus is moved only when it would be lost

A pickup from the shelf moves no focus. A pickup from a chat link moves it from the
Ask launcher to Open once the book lands. Opening from the controls moves it to the
right page. Closing moves it from the pages to the X before the pages hide. When an
element that holds focus is about to hide, focus goes to the canvas and not to
`<body>`. Moving a focused page between layers blurs it, so the order matters:
focus leaves before the page goes back into 3D, and arrives after it lands in the
flat layer.

## The pages are in 3D while they move and flat at rest

The pages are ordinary DOM. While the book moves, `CSS3DRenderer` places them. At the
open rest they move to `.held-flat`, a sibling layer with no transform of its own,
because iOS starts no native scroll inside the 3D layer. Never give `.held-flat` a
`transform`, a `perspective` or a `transform-style`: scrolling then breaks on iOS, and
nothing in CI says so.
[The open book reads in a flat layer](../../adr/0151-the-open-book-reads-in-a-flat-layer.md)

The renderer appends its own element again on every render, so a page cannot leave
an object it is the element of. The object's element is an empty slot, and the page
sits in the slot. The slot takes no pointer events: it would swallow the click that
opens the book.

A page moves to the flat layer only when its four corners fit a flat rectangle. A
refused move is retried on every frame, and warns once.

`pnpm check:devices` scrolls the page with a finger on a real iPhone and a real Pixel,
after merge. `scripts/ios-swipe-check.ts` is the same swipe, run by hand.

## What the pages carry

[`held-page.ts`](../../../packages/site/src/shelf/held-page.ts) builds both pages and
[`card.ts`](../../../packages/site/src/shelf/card.ts) decides the lines. The left
page has the title and author. The right page has the Thoughts, then what the reader
did with the book, then what the book is, then the links out. A screen narrower than
0.9 of its height frames the right page alone, so that page then leads with the title
and author, and the left page is blank. When the window changes between the two shapes
with a book in hand, both pages are laid out again: the line being read stays at the top
of the right page, and focus stays on its control.

The pages are laid out 460px wide and drawn smaller, by an amount that depends on the
window. So the type and the targets in
[`Shelf.astro`](../../../packages/site/src/components/Shelf.astro) are larger than what
lands on the screen, and a phone's page, marked `held-page-narrow`, is larger again. A
gap parts what the reader did with the book from what the book is.

Five lines never invent a fact or vanish by accident:

- The reading line always leads with the status word, `read` included. Many books
  have no dates and no rating, and their line would otherwise be empty.
- A book being read shows when it was started, never an earlier finish date. An
  abandoned one shows its date without the word "finished". Ask the library's search
  results follow the same rule.
- The binding shows only when the note declares it. The shelf draws an undeclared
  one from a hash, and that guess must not read as a fact.
- The formats owned show only when the note lists them, and never on a wishlist
  book. A tag or a binding does not stand in for the list
  ([ADR-0273](../../adr/0273-a-book-lists-the-formats-it-is-owned-in.md)).
- `published` shows its first four-digit run, and the whole string when it has none.

Every string reaches the page through `textContent`. Icons are built as elements.
[The frontmatter contract](../../vault-contract.md#the-frontmatter-keys)
says how each key is stored.

## The links out

[`provider-links.ts`](../../../packages/site/src/shelf/provider-links.ts) builds each
address from an id, never from a URL in the note. Open Library is linked by ISBN
before its own id, because a stale id is a 404 and an unknown ISBN is still a page. A
book with no identifier gets one text link that searches Open Library. A row never
mixes marks and that text link. `title` is both the tooltip and the accessible name,
so no link there also takes an `aria-label`: a screen reader would read it twice.

## What the shelf does while a book is out

Three passes draw the frame: the shelf, a dark veil, then the held book on a layer of
its own. The shelf's painted pieces are drawn again without the lifted book, so its
slot shows no contact shadow of a book that is not there. The shadow map is drawn
once on leaving, once at each rest and once on return, not on each frame. The paper sheets
read no shadow map, which keeps them clear of
[the one program that may](../../adr/0088-one-program-samples-the-shadow-map-in-two-draws.md).
In a room the held book has a light of its own, so a dark room does not swallow it.

A book in its slot is hidden by the upright and the books beside it. A book in the hand
is hidden by nothing, however close the camera is: the held place can lie across a
shelf board, which would cut the book. The change from one to the other runs with the
turn, by squeezing the book's depths towards the camera, and ends with the room's depth
cleared ([`held-depth.ts`](../../../packages/site/src/shelf/held-depth.ts)). It is not a
switch at the end of the slide, because a book slides out by less than its own depth and
would show through its neighbours in one frame.

A lost WebGL context puts every book back at once, with no motion, and no pickup is
resumed after the shelf is rebuilt.

## The held cover

A cover larger than 512px on disk has a second published copy, capped at 1200px. The
held book uploads it before it is swapped in and frees it on put-back. With no such
copy, or a failed load, the shelf's texture stays and nothing is shown to the visitor.
[A cover has a shelf tier and a held tier](../../adr/0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)

## The page asks for Thoughts only when the index says so

`library.json` carries `thoughts: true` and never the text. The page fetches
`notes/<id>.json` only for a marked book whose id has the publisher's own shape, so
nothing in the index can steer the fetch. A missing or misshapen file shows the book
as if it had no Thoughts. The heading and its rule stay hidden until text arrives, so
a failed fetch leaves no rule over nothing.

## Only a section the owner wrote for readers ships

Only text under `## Thoughts` may ship, and nothing else in the body does. The next
section says when even that is withheld. This is an allowlist, and never "everything except `## Private`". With an allowlist a misspelled
heading publishes nothing, and the owner notices the gap. With a denylist one forgotten
heading publishes the whole note, on an address that may already have been sent or crawled.
[Invariant 2 splits](../../adr/0014-invariant-2-splits.md)

The section being there is the only signal, so there is no draft state: text under the
heading goes to the extractor at the next public build. A book goes out without its Thoughts when the
note has no such section, which needs no key and no third value of `private`. Add a way to
hold a draft back only if the lack of one causes trouble.

Highlights imported from a reading service would be the book's own words, quoted, and not
the owner's. Whether they may be republished is a separate question that nobody has
settled. Until it is, an import must not write them under `## Thoughts`.

## The extractor withholds the whole section

[`thoughts-section.ts`](../../../packages/core/src/adapters/thoughts-section.ts) is an
allowlist over a CommonMark parser's tokens. One shape it does not know withholds the
whole section: dropping only the odd part would publish a text the owner did not
write. Its reasons are fixed words, and no warning quotes the note.
[Thoughts ship as plain text](../../adr/0101-thoughts-ship-as-plain-text-and-withhold-whole.md),
[only plain prose ships](../../adr/0106-thoughts-ship-only-plain-prose.md),
[a CommonMark parser reads them](../../adr/0107-thoughts-are-read-by-a-commonmark-parser.md)

The order of the steps is part of the rule, and the file's comments carry it. Line
endings are read before the heading is looked for, because every later pattern knows
only LF. The body cap is tested before the parse, because some shapes make the parser
very slow. The text is checked once more after the marks are stripped, because an
escape the strip removes can leave a live mark behind.

The parser has a development build that Node loads under one export condition. Under
it, every section is withheld.

## Two lists that must stay apart

The published file is checked again by
[`public-build.ts`](../../../scripts/lib/public-build.ts), in lists of its own:
`HIDDEN_MARKER` and `OUTPUT_MARKS` there, `COMMENT_MARKER`, `HTML_START` and
`SECTION_GUARDS` in the extractor. Do not share a constant between them. A shared one
would move both sides of the check with a single mistake. A mark added to one goes in
the other. The held copies' 1200px cap is written twice for the same reason,
as `HELD_COVER_EDGE` in the build and `HELD_EDGE_CAP` in the check.

## A description is written so it cannot become Thoughts

The merge writes a provider's description under `## About`, in the same body.
[The adapter contract](../../vault-contract.md#the-adapter-method-by-method) lists how it is
disarmed and the writes that are refused. The block quote is the last guard. If
the owner demotes or deletes that heading, the quote lands in the section above, and
a quote withholds it.

One case stays open. A description written before the quote was added is plain text,
and if its heading line is deleted it ships as the owner's own words. A lone `About`
line or heading in the section still withholds it. The owner's old sections were
quoted on 25 December 2026 and none was left plain, so this holds only for a plain
description in another vault.

## One predicate and two switches

`isPublishable` in [`publish.ts`](../../../packages/core/src/publish.ts) answers for
the index, the notes and, in a public build, the covers. A notes file follows it in
the local mode too, because a notes file is text that could be copied somewhere
public. Held copies follow the list of books the build shelves.
[`private` is the only control on a wishlist book](../../adr/0170-private-is-the-only-control-on-a-wishlist-book.md)

Each stage prunes its folder to exactly what this build wrote, and only where an
earlier `library.json` shows that this tool stages there. `PUBLISH_THOUGHTS` and
`PUBLISH_HELD_COVERS` are the way to stop publishing. Off, a stage writes nothing and
still prunes. Reverting the code instead removes the prune with it, and the files of
the last build ship again.
[The takedown steps](../../commands.md#pnpm-deploysite--published-thoughts-and-taking-them-back)

## What no check covers

`pnpm check:devices` runs in CI after merge, and by hand from the branch of a change to the
shelf's drawing or touch ([the recipe](../../commands.md#by-hand-from-a-branch)). It checks on three devices
that the default room is drawn, and on the two phones the scriptorium too. In each it
taps a book, and checks that the address is unchanged and that the context survives the
hold: 60 seconds on the Pixel, ten on the other two. On the two phones it then opens the
book with the longest Thoughts and scrolls its page with a finger.
[`gates.md`](../../gates.md), row G35 (`enhanced-card`), lists what lost its check with the smoke gate. The
open spread, focus, the controls, the flat layer, the held cover and the veil are
checked by opening the page.
