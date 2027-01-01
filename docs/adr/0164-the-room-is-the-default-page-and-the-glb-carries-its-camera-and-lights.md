# ADR-0164 — The room is the default page, and the GLB carries its camera and lights

**Date:** 2026-11-16
**Status:** accepted, built in [#602](https://github.com/mephistopheles4/stacks/issues/602)
**Issue:** [#602](https://github.com/mephistopheles4/stacks/issues/602), part of the room ([#593](https://github.com/mephistopheles4/stacks/issues/593))
**Spec:** [revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109)

## Decision

1. **The room is the default page.** `/` loads the baked room round the bookcase. `?shelf` draws the
   bookcase alone, and `?solo` wins over `?shelf`. A visitor whose
   browser says `prefers-reduced-data: reduce` gets the bookcase alone. `?room=<id>` names a room,
   and only an id on the fixed list in `room-mode.ts` reaches a path: anything else is the default,
   so no query value is ever joined into a URL.
2. **The GLB carries where the camera opens and where it may go.** Named empties in the room's
   file: `view_open` (the camera and its target, the span, height and aspect the view was framed for,
   and optionally the lens, `fov`, and how wide that lens may open for a narrow window, `narrow_fov`, and where it
   then looks, `narrow_target`), `bounds_min` and `bounds_max` (the box the opening view is framed
   in; how far out the camera may go from there is in
   [ADR-0193](0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md)),
   `live_ambient`, `live_key`, `live_fill` and `live_lamp` (the lights the page adds, with their colour
   and intensity), and the slots the bookcases and stacks stand at. The page reads them in one place,
   `room-data.ts`. A room that lacks the view, the box, the ambient, key or fill light, or
   `slot_abandoned` is a failed room. **The lamp is optional**: without it the shelf's own lamp is put
   out. The one kind of place kept in code is where a lamp or chandelier with no flame in the GLB can be
   tapped (`spots`, `room-switches.ts`).
3. **They are written into the packed GLB, so moving the camera or a light needs no rebake.** The
   Blender inputs are fetched, not committed
   ([ADR-0161](0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md)), and a rebake
   can change the room's look, which only the owner's screenshot sign-off may do.
   `rooms/shared/add_room_data.mjs` adds the empties to the JSON chunk and leaves the binary chunk
   byte for byte, so every mesh and every texture stays the one approved. A bake runs it last, so a
   rebake carries them.
4. **`live_lamp` is a point light in the reading corner's lamp.** The prototype's look had one, and
   dropping it would change the room's look. Only `live_key` casts a shadow.
5. **A failed room is the plain shelf, once.** A GLB that does not fetch or parse, a room that is
   dressed wrongly, or a load that has not settled after 60 seconds, takes the room out, lifts the
   loading screen and warns once. A texture that does not load counts as settled, so one missing
   file cannot hold the screen up. After a lost WebGL context the page rebuilds the plain shelf,
   painted, and does not fetch the room again ([ADR-0091](0091-a-lost-context-falls-back-to-painted-shadows.md)).
   In a room that is not the default, it also forgets the visitor's pick of that room and takes it out
   of the address, so a reload does not walk back into it (`forgetLostRoom`).

## Why

The room's look is the owner's, and it is signed off from a picture; a decision that kept every
position in the file the artist already approved moves nothing. Putting the camera and lights in the
GLB means a new room brings its own view and light as data, and the page's code reads any room the same
way. What else a room needs is in [ADR-0180](0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md). Failing to the plain shelf is the one outcome that costs the visitor nothing: the library is
the product, and the room is a setting for it.

## Consequences

- **The reading corner is framed for an upright phone too.** Its room names a `narrow_fov`, so a window too
  narrow for the span is seen from `view_open` through a wider lens, and shows the bookcase and the whole
  armchair. Standing farther back does not do it: the camera is already near the front wall, and from
  outside that wall a phone shows black where the floor ends. The cost is a wide lens, about 80 degrees on
  a phone, which makes the far things small. The camera looks higher as the lens opens, toward
  `narrow_target`, so the chandelier hangs clear of the page's buttons on a phone and stays out of a wide
  screen's picture; it moves with the lens, so no width makes the picture jump. A window that changes shape takes the lens of its new shape
  and leaves the camera where it is, looking where it looked.
- A room that names no `narrow_fov`, such as the scriptorium, opens a narrow window as the one its view was
  framed in, the sides cut off.
- A stand the box cannot hold is brought in on the same line of sight ([ADR-0178](0178-the-room-is-closed-by-its-own-wall-pieces-and-the-camera-comes-in-at-the-box.md)).
- `slot_bookcase`'s position is not honoured: the main bookcase stands at the origin in every room, and
  the room is built round it.
- What a real device draws is checked from the branch of a change to it and after every merge, in the default room on all three devices and in the
  scriptorium on the two phones
  ([ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

## How this was decided

No Decision Log entries exist for this record: the log was retired before it. The sources are the
owner-signed spec ([revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109):
S2, S3, S7, S8, S14.4) and two picks made while building. A failed room draws the plain shelf
**painted**, as a lost context does (S2.5, C13).

- **2026-12-28** — the owner picked the reading corner's opening view from pictures of four, each on a
  phone, a tablet and a wide screen: the higher one, from the left (STACKS-77). It was then raised a
  little, so that the lit chandelier hangs clear of the logo. "No special portrait framing" went with that
  pick: on a phone it showed the candles, with the bookcase and the armchair cut off.
- **2026-12-28** — brought up to date (STACKS-67): the lamp and the lens are optional, `slot_abandoned` is
  required, a lost room is forgotten, and the browser checks that left with the smoke gate are gone.
