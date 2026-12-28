# The placement arithmetic imports the case, rather than being handed one

`placeShelf(rows)` takes no bookcase geometry. Its one other argument, an optional
`rowCount`, sets only how high each row stands, for a bookcase whose height is not
the library's own: the main one in a room, and the abandoned one of two rows. The bookcase's dimensions live in
[`packages/site/src/shelf/bookcase.ts`](../../packages/site/src/shelf/bookcase.ts)
and both halves of the shelf — the arithmetic in `placement.ts` and the scene
graph in `scene.ts` — import the same `SHELF`.

The obvious alternative, and the one the issue this came from proposed, is
`placeShelf(rows, shelf)`: inject the geometry, and a unit test can hand it a
narrow case to force a row wrap or drive a book through an upright. That is the
cheapest way to test both, and it was turned down.

## The trade-off

Against importing: a test can no longer shrink the shelf. Row wrap and case
overflow have to be provoked by *feeding more books*, which is slower to write
and reads less directly. This is a real cost and it is paid on the two most
interesting properties.

For importing: an injected case is a case that can silently stop being the one
that ships. The numbers here are load-bearing to a degree that is easy to
underestimate — `SHELF.endReserve` is 0.12 against a worst swing of 0.1175. A test
carrying its own `width` and `endReserve` would keep passing on the day production's changed, and would report green about a shelf nobody can
see.

That is not a hypothetical risk in this file. When the arithmetic was lifted out
of the scene, several answers to "how wide is a shelf" were live at once and
nothing compared them. There is one now, `USABLE_WIDTH`
([ADR-0031](./0031-one-usable-width.md)). Injection would have added another, the
test's, in the one place that is supposed to be watching.

## What the unit tests cannot see

The tests on `placement.ts` assert what the placements **claim**. Nothing in CI
measures the rendered scene since G16 was retired
([ADR-0171](./0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

`ShelfHandle` still carries `bookCount` and `projectBook`, which the device check
reads, and `bookcaseOverflow`, which no script reads.

## How this was decided

- **2026-08-03** — **The case is imported, not injected.** Argued above. The
  deciding consideration was that this repo's characteristic failure is the
  **vacuous pass** — a check that reports success because it examined nothing —
  and a test asserting about its own private shelf is that failure with the
  arithmetic still correct.

- **2026-08-03** — **`bookCount` stays on `ShelfHandle`, and became *more*
  valuable, not less.** Before the lift, placement and `scene.add` happened in
  one loop: a book that was placed was a book that was added, and the two could
  not disagree. Splitting them makes "the arithmetic produced 50 placements, the
  scene received 49" possible for the first time. A unit test asserting
  `placeShelf(rows).flat().length === 50` cannot see that — it would pass while
  the shelf showed 49. The live count read off the rendered page is the only
  thing watching the new seam, so the seam's own change is the argument for
  keeping it.

- **2026-08-03** — **`Placement` carries the contact rect rather than the shadow
  pass deriving it.** A book's contact is not recoverable from its position: a
  face-out book stands at `cursor + coverWidth / 2` but leaves a rect
  `coverWidth` across and only its own `thickness` deep. Taking the cover's width
  for both painted a shadow the size of the cover flat on the wood — a smudge in
  front of a book, thrown by a light in front of it. Deriving it later means
  handing the shadow pass the `ShelfBook` and re-doing the same case split, which
  is the same interface in a worse place; carrying it puts the one contact-shadow
  defect this project has actually shipped inside a unit test's reach.
  `contact.x` equalled `position.x` for every book that day and was kept anyway.
  It has not since books began to lean across a year gap: a leaning book's foot
  is not under its middle ([ADR-0039](./0039-a-book-after-a-year-gap-props-against-its-neighbour.md)).

- **2026-08-03** — **The lift was proved inert against the scene graph, not
  against a re-reading of the code.** A throwaway probe dumped every book's real
  world transform out of the rendered shelf, before and after; the two captures
  are identical, and `caseOverflow` agrees to the last digit
  (`0.0012000000000000899`). The alternative — transcribing the old arithmetic
  into a comparison function — would have compared the new code against a fresh
  copy of the same misreading. Recorded because the probe is deleted and the
  method is the part worth keeping.

- **2026-12-28** — **The support for the decision is today's**: one usable width, G16 retired, and `rowCount` named. The entries on screenshot noise and on a function's name went (STACKS-67).
