# ADR-0102 — Pickup replaces the card for every book

**Date:** 2026-10-09
**Status:** accepted; built in [#413](https://github.com/mephistopheles4/stacks/issues/413) — [`docs/spec/picking-a-book-up.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/picking-a-book-up.md)
**Issue:** [#366](https://github.com/mephistopheles4/stacks/issues/366), [#369](https://github.com/mephistopheles4/stacks/issues/369), [#371](https://github.com/mephistopheles4/stacks/issues/371)

## Decision

Clicking a book picks it up: it slides out of the shelf, comes to the camera and
turns. It rests there closed, and the visitor opens it
([ADR-0137](0137-a-picked-up-book-arrives-closed.md)). **This happens for every
book**, whether or not it has Thoughts. There is no card over the shelf.

- **A book with Thoughts** opens to them on the right-hand page.
- **A book without** opens to its own lines laid out on that page: the reading
  line, the object line, the subjects and the links.
- **Where the lines go.** Title and author on the left page; the rest on the
  right, below the Thoughts when there are any. On a phone, which frames the
  right-hand page alone, the title and author lead that page too.
- **The pages are in the 3D scene while the book moves and in a flat layer at
  rest** ([ADR-0151](0151-the-open-book-reads-in-a-flat-layer.md)).
- **Four ways put the book back:** the X at the top right of the window, Escape,
  a click on empty space and the back button.
- **The book in the hand wears the larger cover** when one exists
  ([ADR-0105](0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)).

## Focus does not move, and one short line is spoken

- **A pickup from the shelf moves no focus.** A book is chosen by a raycaster hit
  on a canvas with no accessible children, so there is no focus origin to return
  to. ⚠️ A keyboard path to the books on the shelf would reopen this. A chat link
  is the one keyboard path there is, and ADR-0137 says what it does.
- **With focus unmoved, the announcement is what tells a screen-reader user which
  book they hit**, so it is short, `«Title» by «Author»`, and not complete.
- **It lives in a permanent, visually hidden `role="status"` element**, outside
  everything that hides: a hidden element is out of the accessibility tree, so a
  live region inside one could not announce the book arriving.

## Why every book

Two interactions, one for books with Thoughts and one without, would make a
visitor learn which kind of book they had clicked before they knew what a
click does. #369's prototype showed that a book with no Thoughts, its lines on
the open page, reads as the same interaction.

## Alternatives rejected

- **Pickup for books with Thoughts, the card for the rest.** Two interactions.
- **Keep the card beside a held book.** Two surfaces showing one book's
  metadata.
- **The camera moves to the book.** Measured on #371: a swap then jumps,
  because the camera flies from wherever it was.

## How this was decided

- **2026-10-09** — the card, a bottom sheet on a phone, gave way to the pickup.
- **2026-12-28** — brought up to date (STACKS-67): the book arrives closed, the X
  is in the header, and the separate view of an enlarged cover is gone. The
  reasons focus stays put and the spoken line is short moved here from ADR-0049,
  the card's own page, which is deleted.
