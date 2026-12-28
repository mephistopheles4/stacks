# ADR-0042 — the packer runs the placer

`toRows` decides whether a book fits by **placing the row with the book on the
end and reading where it ends**. It does not estimate. One function answers "how
wide is a shelf" ([ADR-0031](0031-one-usable-width.md)), not two sums held to each
other. The cost model it used to estimate with, `shelfCost`, lives in
`shelf-width.test.ts`: it bounds and never decides.

## What was wrong

A row ended well short of the band and turned away a book that would have fitted.
It had been over-charged, because `shelfCost` prices every lean at the steepest
angle any book may reach: `MAX_LEAN` for a swing, `MAX_PROP_LEAN` for the parallel
push, and a year gap in full where a propped book hands `propShiftOf` of it back.
Books lean at about 3°, against a 14° ceiling.

## Why the bound was thought unavoidable, and was not

`placement.ts` said so, in as many words:

> The swing is charged at `MAX_LEAN` because the real lean comes from `leanFor`,
> which needs the row index, which is not known until the wrap this figure
> decides has happened.

That is true of the book's *other* possible home — the head of the next row — and
false of the row being offered it, which is the only place the fit test is
asking about. `leanFor(rowIndex, position, id)` is determined by its arguments,
and inside `toRows` all three are known:

- `rowIndex` is `rows.length`. Rows are finalised in order and never revisited.
- `position` is `current.length`.
- `id` is the candidate's own.

Two supporting facts, both checked rather than assumed:

- `rowsForBookcase` feeds only `shelfY`, which is Y. No X arithmetic reads the total
  row count or any later row. That is what let `placeRow` take `shelfY` as a
  parameter and the packer pass 0.
- **Appending is monotonic.** A book's position in the row, and its run's lean
  seed, are fixed by what comes *before* it — so nothing already placed moves
  when one more book is offered. Without this, greedy packing against a trial
  placement would be unsound.

So the estimate was never necessary, and the sentence explaining it outlived the
thing it explained.

## What it costs

`toRows` places the trial row for every candidate — O(n²) placements a row,
n ≤ ~30, on a pure-arithmetic function with no allocation beyond the placements
themselves. Unmeasurable against a scene build.

The trailing `TOUCHING` / `bookGap * 2` after a row's *last* book is no longer
charged. Nothing follows it, so nothing needs it.

`SHELF.endReserve` starts being genuinely consumed, where before the over-charge
kept rows clear of it. It is pinned at or above `swayOf(MAX_HEIGHT,
MAX_PROP_LEAN)`, which bounds everything that can reach right of a footprint, so
containment is unchanged. Nothing measures the rendered scene to confirm it
([ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

## Where the cost model went, and why it did not die

Nothing outside the tests calls `shelfCost` now. The tempting move is to delete it
and the group that exercises it. That is backwards. `spent ≤ charged` is the only
assertion bounding what the **cursor** spends against numbers the cursor cannot
move. Restating capacity in terms of `rowExtent`, the code under test, would make
the cursor its own judge.

So the model decides nothing and bounds everything. Its conservatism, which was a
defect while it steered the packer, is free now that no row wraps on it. How small
an over-spend it can see is in [`gates.md`, G25](../gates.md#g25--one-usable-width).

Beside it, `leaves a row no slack a book could have used` asserts `room < need`, so
`need` has to be a **ceiling** on what the next book would cost. Stated too small,
it turns a correct packer red. It was got wrong more than once by reading, and a
sweep over covers, page counts and positions is what caught it; one of those cases
is a fixture now.

## What this deliberately does not change

- **`SHELF.endReserve` stays 0.12.** Sizing it to the last book's actual lean
  would recover about 0.09 a row, but it is the only thing between the last spine
  and the upright, it touches `USABLE_WIDTH`, and `bookcase.ts` records that this
  exact constant was once pinned to the wrong angle and stayed green throughout.
  Separate change, own gate work. Owner's call.
- **Rows still trail off at the right.** Where the next book is a wide
  face-out cover, no packing change reaches the wood that is left. Books stand
  against the left upright and run right, as a shelf fills. No justification, no slack
  distribution. Owner's call.
- **No reordering.** "A book could fit there" reads as an invitation to bring a
  later, thinner book forward. Packing stays greedy and order-preserving;
  `gates/shelf-order.test.ts` pins the order.

## How this was decided

- **2026-08** — Charted as [issue #78](https://github.com/mephistopheles4/stacks/issues/78).
  The change was checked by deep equality of rows and placements before and after:
  the rows it was not predicted to touch were identical, and no book was lost,
  gained, duplicated or reordered.

- **2026-12-28** — **The page keeps the decision, its reasons and what it leaves
  alone.** The row-by-row measurements went, and the story of the
  assertion is down to its lesson (STACKS-67).
