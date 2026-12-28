# ADR-0137 — A picked-up book arrives closed, and the visitor opens it

**Date:** 2026-11-07
**Status:** accepted; built in [#531](https://github.com/mephistopheles4/stacks/issues/531) — [`docs/spec/picking-up-closed.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/picking-up-closed.md)
**Issue:** [#531](https://github.com/mephistopheles4/stacks/issues/531)

## Decision

Clicking a book picks it up ([ADR-0102](0102-pickup-replaces-the-card.md)): it
slides out of the shelf, comes to the camera and turns. **It then stops closed
and cover-on, and the visitor opens it.** The owner's reason is that the pickup
is more fun when the visitor opens the book; the cost, which they accepted by
asking, is that reading a book's Thoughts takes a second action.

- **`held` means in the hand and past the lift**: closed at rest, opening, open or
  closing. Which of them is a reading of its own (`opened`, `closed()`), so every put-back and swap rule that reads
  `held` covers both.
- **One timeline, which stops at closed.** The slide and the turn run, the track
  rests, and opening plays the rest from there (`pickup-track.ts`). Going
  backward for a put-back it passes the stop without resting, so a put-back from
  either state is one reversed motion. Cuts are only under reduced motion and on
  a lost context.
- **Mouse and touch: a click or tap on the held book opens it.** The cursor is a
  pointer over the book while it is closed, and the header's hint reads "Drag to
  turn it" over "click to open"
  ([ADR-0138](0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md) has the
  turning).
- **Keyboard and screen reader: a real button, "Open «Title»"**, visually hidden
  until it has focus. The canvas is not a tab stop and a key handler on the
  document is not reachable by a screen reader, so without it there is no way
  to the Thoughts for everyone but a pointer user.
- **The put-back control is not on the page.** The pages are hidden until the
  cover passes 95°, so on a closed book a control there could be neither seen nor
  focused. It is an X, a hard-coded inline SVG in a real `<button>` at the top
  right of the window, on screen while a book is in hand, closed or open.
- **Focus** does not move on a shelf pickup, for the reason in ADR-0102. A chat
  link is a keyboard path to a book: after one, with focus on the launcher, focus
  moves to Open when the book lands. After Open is pressed, focus lands on the
  right-hand page.

## The stop was measured

`addPause` snaps the playhead to the stop in either direction, and it pauses a
timeline playing backward as well, so its callback resumes a reverse. A plain
callback overshoots on a large step, and a pause called from it fires again from
the stop. A jump to the closed rest lands 0.1 ms past the stop for the same
reason: a pause placed exactly on an `addPause` fires it again when played on.
`pickup-track.test.ts` runs the real library through the stop and the jump to the
rest, and takes a large time step across the stop in each direction, because the
track is stepped from the shelf's frame and a stalled tab jumps.

## Consequences

- **No check before a merge looks at the closed arrival in a browser.** The device
  check after one taps a book and holds it, and reads neither its angle nor the
  hidden pages
  ([ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md));
  the state and the track are unit-tested.
- A sighted visitor who misses the hint and never clicks the book sees no
  Thoughts. A book with no cover art arrives as a plain coloured board. Both are
  residuals the owner accepted (spec S12).

## Alternatives rejected

- **A new phase for opened.** Every rule that reads `held` would change, to say
  what `opened` already says.
- **Closing before returning, as two motions.** One reversed motion needs no new
  case.
- **An Open button that is always visible.** The owner chose a clean closed
  book; the hint and the cursor carry the invitation to a pointer user.

## How this was decided

- **2026-11-07** — the owner asked for the book to arrive closed (#531), and the
  same day for the closed book to turn in the hand (#553), which changed the hint
  and moved the X to the top right.
- **2026-12-28** — brought up to date (STACKS-67): the hint's words, the X's
  place, the cuts, and the browser checks that left with the smoke gate.
