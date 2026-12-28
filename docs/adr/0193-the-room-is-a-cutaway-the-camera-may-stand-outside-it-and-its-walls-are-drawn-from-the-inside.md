# ADR-0193 — The room is a cutaway: the camera may stand outside it, and its walls are drawn from the inside

**Date:** 2026-11-18
**Status:** accepted, built in [#637](https://github.com/mephistopheles4/stacks/issues/637).
**Issue:** [#637](https://github.com/mephistopheles4/stacks/issues/637), part of the room ([#593](https://github.com/mephistopheles4/stacks/issues/593))
**Spec:** [`## Spec: Anchor camera (revision 2)`](https://github.com/mephistopheles4/stacks/issues/637#issuecomment-6990624251) on #637, S4 D2, S6 and S7

## Decision

1. **The camera may stand up to 50 units (about 20 m) outside the room's box**, past every wall, the
   ceiling and the floor. It is still kept out of the main bookcase. A turn that would take it past that
   limit slides along the limit; it is never pulled in toward the anchor.
2. **Every wall is drawn from the inside only.** When a room loads, the faces of its walls, panelling,
   trim, ceiling and floor that point away from the room's centre are dropped from their geometry, so a
   camera outside sees through the walls between it and the room. The meshes cut are the ones named
   `room_shell*`, `room_walls*`, `room_ceiling*`, `room_wallpaper*` or `room_floor`; a theme room must use
   those names to be cut away. One-sided stonework that faces into the room must carry another name: it
   needs no cut, and the cut would take the parts of it that turn away from the room's centre
   ([ADR-0262](0262-the-scriptorium-is-the-second-room.md)). The geometry it replaces is disposed.
3. **What is on a wall goes with it.** A mesh that names its walls in the GLB (`on_walls`: frames, doors, the
   panelling) is hidden while the camera is outside that wall. One that names several is split by wall when
   the room loads, one more draw for each extra wall. **Part of the building goes the same way** when its
   wall names a reach, how far into the room that wall's own pieces come: each loose part of the mesh that
   lies within it goes whole, and one in a corner goes with either wall. A sheet that runs from wall to wall
   is counted face by face (`faces`). From inside, the mesh is drawn whole, as the bake left it, so the split
   costs no draw there. What belongs to no wall, such as a rib across the middle of a vault, stays.
   The backs of the stones got no light in the bake, so from outside and from above the vault they take the
   tone of one lit place in their own picture, which the room names (`unlit_tone`).
4. **Nothing else changes.** No material changes but the copy that carries that tone, which is never drawn from
   inside, and the room's meshes still neither cast nor read shadows, so the main bookcase's woodwork stays the one program
   reading the shadow map ([ADR-0088](0088-one-program-samples-the-shadow-map-in-two-draws.md)).
5. **The fog and the far plane follow the camera out.** Each frame in a room, the fog's near and far are
   the panel's range plus the camera's distance outside the box, and the far plane is
   `max(100, the panel's fog far + outside + 10)`. Inside the box both are what they were, and the panel's fog
   sliders still move what they say.
6. **It is the only wall mode.** The prototype's solid walls (`?walls=solid`) are deleted, not kept
   behind a flag.

## Why

Inside a closed room the camera could only ever see part of it, and a wall at the camera's back held
every turn. Standing outside with the near walls cut away, like
a doll's house, the visitor sees the whole room and the bookcase in it, and no wall ever holds the camera.
The faces are dropped rather than the walls hidden, because a wall the camera stands inside of must still
be drawn from the room's side.

**What is given up:** a room that is always a room. Backing out shows the void past the walls, which the
room spec's S8.2 kept out of view. Without item 5 the room faded into the background colour as the camera
backed out, because the fog is measured from the opening view.

**Considered and set aside:** a solid-walls mode kept beside the cutaway (two camera boxes to keep
matching, and a mode no visitor would find), and hiding whichever whole wall stands between the camera
and the room (the wall the camera is inside of would vanish from the room's side too). Item 3 hides only what is on a wall,
and only once the camera is past it.

## How this was decided

The prototype on `prototype/637-anchor-camera` added the cutaway behind `?walls=cutaway`, then fixed the
anchor landing beyond the walls, zooming out pulling the camera back in, and the room fading when the
camera stood far outside it. The owner tried it on a Pixel 10 Pro XL and desktop Edge and accepted the
cutaway as the default when asking for the spec.

- **2026-12-28** — brought up to date (STACKS-67): the naming rule for one-sided stonework added.
- **2026-12-28** — item 3 added (STACKS-80): frames and rails were left hanging in the air.
- **2026-12-28** — item 3 takes in the building's own pieces (STACKS-81). Hiding the scriptorium's middle ribs
  from outside too was tried and set aside: the vault behind them was baked black, and showed as black bands.
  So the middle ribs stay, and their black backs take the tone of lit stone. It is one tone for each picture:
  a tone for each face, from the nearest lit one, showed as a patchwork.
