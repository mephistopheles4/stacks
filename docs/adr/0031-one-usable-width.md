# One usable width, and a row never spends more than it

`packages/site/src/shelf/bookcase.ts` states `USABLE_WIDTH`, and it is the only
answer to "how wide is a shelf". `toRows` packs into it. The placement cursor
runs from `-SHELF.width / 2`, which is where that band begins — the left inner
face — and is flush on purpose.

The packer estimates nothing: it places the row and reads where it ends
([ADR-0042](./0042-the-packer-runs-the-placer.md)). So the packer depends on the
placer, which looks backwards until you see why: a row's capacity means nothing
unless what it counts for a book is what the cursor then spends on it.

## What was actually wrong

Three answers to "how wide is a shelf" were live at once, and settling them found
two more faults, both larger:

- The packer used the width less padding at both ends and a flat allowance for
  leaning. The cursor ran flush from the left face. The cap on leaning used the
  full width.
- The packer charged every book a gap that the cursor did not spend, which left
  about as much bare wood in a full row as the declared reserves did.
- The cap on leaning, `leanThatFits`, miscounted the angle changes and had never
  once bound. It is gone.

## A leaning book is wider than its thickness

A book rotated about its centre swings its corners out by half its height times
the sine of the angle, which can be a thin book's whole thickness, while the
cursor advances by thickness alone. So where the angle changes the cursor pays
the larger of the two swings (`swayOf`, `clearanceBefore`). Two cases differ, and
[ADR-0039](./0039-a-book-after-a-year-gap-props-against-its-neighbour.md)
describes both: a book propped across a year gap gives room back, and between two
books at one angle the cursor moves by a smaller push, either way.

G25 (`one-usable-width`) holds two inequalities:

```text
row end ≤ -W/2 + USABLE_WIDTH        spent ≤ modelled
```

The first is containment, read at the last book's footprint. The second bounds the cursor by a cost model that lives
in `shelf-width.test.ts` and decides nothing.

## The trade-off

**`toRows(books)` takes no capacity**, for
[ADR-0029](./0029-placement-imports-the-case.md)'s reason. The cost is that row
wrap has to be provoked in a test by feeding more books. Handing it a shelf that
does not exist, or keeping a copy of the capacity formula in a test, is the
failure this record is about.

**`SHELF.endReserve` is at one end, not two.** Clearance is charged to the *left*
of the book that leans, so the last book of a row has nothing on its right to
charge, and its own swing is paid for by the reserve and by nothing else. G25
holds it at or above `swayOf(MAX_HEIGHT, MAX_PROP_LEAN)`, and below one and a half
times that, so it cannot grow to hide a defect. Read that assertion before tuning
the number.

## Nothing measures the drawn scene

Everything in G25 asserts what the placements *claim*. Containment is a fact about
the rendered scene's real bounds, because re-checking the arithmetic only repeats
its assumption: the cursor's first error was believing a rotated book is as wide
as its thickness. The shelf still computes those bounds (`bookcaseOverflow` in
`scene.ts`), but no gate reads them since G16 was retired
([ADR-0171](./0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

## The flush start stays flush

The cursor begins at the left inner face and the first book immediately pays its
own swing, because the bookcase's side is vertical and the book's lean is not —
which puts the leaning corner on the wood. A book that leans left and starts a
finger's width clear of the side is leaning on nothing, and that is the tell that
made the whole row look wrong.

It is worth writing down that this is *not* the identity it looks like. The swept
left extent does not equal `-W/2`; it sits `(t/2)(1 - cos θ)` inside it, about
1e-4, because half the book's thickness foreshortens under the lean. The
footprint edge is the exact claim, and it is what G25 asserts.

## How this was decided

- **2026-08-01** — **A leaning book is wider than its thickness, and the layout
  never reserved the difference.** Both collisions the owner found were this one
  bug: a leaning book driven into the face-out book on its right, and a row's
  first book driven into the bookcase's own side.

- **2026-08-04** — **One usable width; `leanThatFits` deleted.** Three answers
  were filed; five were found. Reconciling was chosen over characterizing because
  the gap was not a rounding difference: a "full" shelf was leaving three books'
  worth of wood bare. The packer was made to charge the placer's own arithmetic,
  as an upper bound; since ADR-0042 it runs the placer instead. The reserve was
  0.06 then and is 0.12 since books lean across a year gap (ADR-0039).

- **2026-12-28** — **The page says what holds since the packer runs the placer**,
  and takes in what still held in the deleted record on books staying in their
  case: why a leaning book needs room, and that nothing measures the drawn scene
  (STACKS-67).
