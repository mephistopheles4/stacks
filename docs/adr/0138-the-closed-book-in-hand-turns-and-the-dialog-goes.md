# ADR-0138 — The closed book in your hand turns, and no dialog holds it

**Date:** 2026-11-07
**Status:** accepted; built in [#553](https://github.com/mephistopheles4/stacks/issues/553), spec revision 2 on that issue
**Issue:** [#553](https://github.com/mephistopheles4/stacks/issues/553), and [#418](https://github.com/mephistopheles4/stacks/issues/418) for the turning rules

## Decision

**A book closed in your hand can be turned at once.** It is the closed rest the
pickup lands on ([ADR-0137](0137-a-picked-up-book-arrives-closed.md)), and a drag
on the canvas, or the arrow keys, turn it there. A tap on the book opens it, and a
turned book eases square as it opens.

- **Closing an open book returns it to that same rest.** A back arrow sits at
  the top left of the page that carries the title, with no words: its name,
  "Close the book", is for a screen reader and the hover. The foot of the right
  page carries a second way, a book's outline and the words "Close the book".
  Both run the pickup's track backward and hold at the closed rest, which
  `pickup-track.ts` does with a hold mode on the stop that every other call
  disarms. So there is one closed state, not two, and a put-back after a close is
  the normal animated return.
- **There is no modal and no separate view.** The closed state must leave the
  shelf live, so that a click on another book swaps. Back is answered by the
  pickup's own history entry, Escape puts the book back, and the X's description
  says the book turns. The one thing a modal would add is a focus trap, and going
  without it is accepted. Nor does the book claim `role="dialog"`: a pickup moves no
  focus, and several screen readers announce a dialog only when focus enters it.
- **The X is at the top right.** Under the logo it lay over the open book's left
  page. The hint is hidden while a book is open (#553: it was drawn across the
  page), reads "Drag to turn it" over "click to open" at the closed rest, two
  short lines that stay clear of the book at every width, and is the shelf's again
  when the hand empties.
- **On a phone the close control stays in view** while the Thoughts scroll,
  held at the top of the right page by `position: sticky`. A control that
  scrolled away would make the reader scroll back past the Thoughts to close the
  book, which is the thing the owner asked to avoid.
- **A tap on the book while it is closing is ignored** until it lands.
- **One tap rule.** The shelf's click and the turn both use `book-turn.ts`'s
  `press()`, farthest travel under 6 CSS px. With two rules, a wobble out and back
  could both turn the book and open it.

## How it turns

- **The held book turns; the camera does not.** A yaw and a pitch, about the
  camera's own axes, are composed after the pose that squares the book to the
  camera, about the book's own centre.
- **The rules are a pure module**, `book-turn.ts`. Yaw is free and wrapped. Pitch
  stops at ±75°, so the head and the tail show and the book never goes upside
  down. A drag is measured against the viewport's short side, the whole of which
  is half a turn, so a phone and a desktop turn alike. An arrow key turns 15° and
  Home squares the book.
- **`?solo`'s `mountBookInspector` is not reused.** It brings a second
  `WebGLRenderer` ([ADR-0088](0088-one-program-samples-the-shadow-map-in-two-draws.md),
  [ADR-0091](0091-a-lost-context-falls-back-to-painted-shadows.md)), a second
  animation loop, and an orbit that would swing the shelf behind the book.
- **Every held book turns, with a cover or without.** What is looked at is the
  book, and one with no cover still has its binding and its spine colour.

**Accepted: turning is visual only for a screen-reader user.** Browse and
quick-nav modes may keep the arrow keys, and a turn is not announced. The book has
no text that a turn would reveal, and Open, the X and the close controls stay
reachable.

## Alternatives rejected

- **A modal `<dialog>` over the closed book.** It would make the shelf behind it
  inert. The swap, picking up another book while one is in hand, would need its
  own path through the dialog, and so would the chat link's pickup.
- **A flat, larger picture of the cover.** The book itself is in the hand, wearing
  the larger cover ([ADR-0105](0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)).

## How this was decided

- **2026-10-10** — the owner asked to close the book in the hand and turn it in 3D,
  the way `?solo` does, in place of a flat picture of the cover (#418). It was
  built as a separate view inside a modal `<dialog>`.
- **2026-11-07** — the owner found opening the book first and pressing "Turn the
  book over" to reach that view awkward, and asked for it gone (#553).
- **2026-12-28** — brought up to date (STACKS-67). The turning rules moved here
  from ADR-0109, the separate view's page, which is deleted; so is ADR-0052, the
  flat picture's. The line on `phone-check.ts` went with that script.
