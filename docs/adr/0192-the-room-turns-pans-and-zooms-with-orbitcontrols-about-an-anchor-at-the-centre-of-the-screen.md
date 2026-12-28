# ADR-0192 — The room turns, pans and zooms with `OrbitControls` as it ships, about an anchor picked at the centre of the screen

**Date:** 2026-11-18
**Status:** accepted, built in [#637](https://github.com/mephistopheles4/stacks/issues/637) (and closes [#636](https://github.com/mephistopheles4/stacks/issues/636)).
**Issue:** [#637](https://github.com/mephistopheles4/stacks/issues/637), part of the room ([#593](https://github.com/mephistopheles4/stacks/issues/593))
**Spec:** [`## Spec: Anchor camera (revision 2)`](https://github.com/mephistopheles4/stacks/issues/637#issuecomment-6990624251) on #637, S4 D1, S5 and S8

## Decision

1. **`OrbitControls` drives the room as it ships.** One finger or the left button turns, two fingers pan
   and pinch at once, the right button and a modified left drag pan, damping stays on, and every
   direction is `OrbitControls`' own. No gesture layer of ours sits on top. Only the dolly is off in a
   room, because the zoom walks (item 4).
2. **The target is an anchor picked at the centre of the screen.** A raycast from the screen's centre
   finds the first visible mesh, and the anchor goes that far along the line the camera already looks
   down, so placing it never moves the view. A hit outside the room's box (with a 1-unit margin), or no
   hit, falls back to the point on the line of sight nearest the room's centre, or the hit if that is nearer; when that point is behind
   the camera the hit is kept, or 6 units ahead. The anchor stays between 0.5 and 60 units ahead.
3. **It is placed at room open, after a reframe or a held book, at the start of every pan, and at the
   first turn after a walk, a pinch or a pan.** A turn on its own never moves it, so a drag orbits what
   the visitor was looking at, and a turn after moving orbits what is in front now. Turning the room to a
   light, from the keyboard or "Find a light", swings the anchor round to that light's direction and keeps
   its distance.
4. **A zoom walks the camera and the anchor together by a share of the distance ahead**, straight
   ahead and not toward the cursor or the fingers: half a unit a wheel notch, or 0.02 a pixel of pinch,
   times the distance to the first mesh at the centre, clamped to 1..40, over 6 — about 8% a wheel notch. The wheel is eased, a quarter of what is left a frame; the pinch is applied as the fingers move.
   `OrbitControls`' own dolly slows near its target and stops at `minDistance`, so it never reaches a book
   beyond the target; the plain shelf keeps it. A wheel that reports lines counts a line as a third of a
   notch (a click is 3 lines), so a step is the same size in every browser.
5. **The pan has a rate floor**: `panSpeed` is `max(1, 2 / reach)`, so panning a surface right in front
   never crawls.
6. **The distance limits are written every step** (`minDistance` 0.05, `maxDistance` unbounded), because
   the page's framing sets `maxDistance` after the room is entered and `OrbitControls` clamps to it each
   frame.
7. **The keyboard turns and walks in a room**: W/S forward and back, A/D sideways, Space up and C down
   (not Ctrl, which closes the tab with W), Q/E orbit the anchor, Shift three times faster. Taken only in
   a room, only when the event's target is the page body or the canvas, with no dialog open, no book
   held and no Ctrl, Meta or Alt, so Space still presses a focused button; a key let go always lets go,
   and every held key is dropped on blur and when a book is picked up.

## Why

The issue named two costs of the gesture layer the room had before: the two-finger pan lagged because it
ran through a queue easing 25% a frame, and the one-finger turn was flipped (on purpose, at the owner's
ask, and on a phone it read as wrong). A prototype behind `?cam=anchor` replaced the layer with `OrbitControls` as it ships
and added the anchor, because a fixed target far across the room swung the camera through a huge arc on
every drag and made the pan's rate depend on a point the visitor could not see. The owner tried it on a
Pixel 10 Pro XL and in desktop Edge and called it ready to ship.

**What is given up:** a zoom at one rate to the bound, which the room spec's S8.3 asked for, a touch
decided once as a pinch or a pan (a two-finger touch can do both), a pan of a fixed length a pixel, a refusal of Ctrl and Meta as pan keys (`OrbitControls` takes them), and a camera
that turns its head in place after a walk.

**Near the main bookcase** a turn comes in along the line to the anchor, as far as the keep-out asks
([ADR-0178](0178-the-room-is-closed-by-its-own-wall-pieces-and-the-camera-comes-in-at-the-box.md)). The
distance the visitor asked for is kept, so turning away lets the camera back out, and a camera that finds
itself inside the case is put outside it. Nearer than 1.5, or when its step would cross the case, a turn is made in
place instead, so the bookcase never holds a drag still.

**Considered and set aside:** a fixed anchor a set distance ahead (the issue's first candidate, `?pivot=`),
which made the pan and the zoom feel the same at any depth but orbited empty air in front of a far wall;
and keeping the earlier layer behind a switch, which would be two cameras to keep matching.

## How this was decided

The owner opened #637 with the question and the fixed-pivot candidate. The prototype's thirteen commits
on `prototype/637-anchor-camera` moved from the fixed pivot to the auto anchor, then fixed what the phone
showed: a snap when a second finger landed, a pan that crawled near the anchor, a zoom whose speed varied
with depth. The owner accepted the anchor camera as the only room camera, the keyboard, and the removal
of the prototype's scaffolding when asking for the spec. The build reuses the prototype's code rather
than rewriting it.

- **2026-12-28** — brought up to date (STACKS-67). ADR-0185 (two fingers pan) and ADR-0188 (one finger
  turns the other way), which described the earlier layer, are deleted. Why the dolly is off, and how a
  wheel's lines count, moved here from ADR-0178.
