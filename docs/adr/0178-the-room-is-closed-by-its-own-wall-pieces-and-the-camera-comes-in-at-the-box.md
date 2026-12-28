# ADR-0178 — The room is closed by its own wall pieces, and its opening view comes in along the line of sight

**Date:** 2026-11-17
**Status:** accepted, built in [#620](https://github.com/mephistopheles4/stacks/issues/620)
**Issue:** [#620](https://github.com/mephistopheles4/stacks/issues/620), part of the room ([#593](https://github.com/mephistopheles4/stacks/issues/593))

This is about the reading corner. How the camera moves once the room is open is in
[ADR-0192](0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md),
and how far out it may stand in
[ADR-0193](0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md).

## Decision

1. **The room is closed.** The side walls run on from y -10 to y -13 (Blender's axes, z up; three's z 10
   to 13), and a front wall closes them there. The front wall is **the back wall's own pieces**, the
   painted dado, the rail with its bead and cove, the skirting and the Willow paper above, built by the
   same function (`wall_pieces` in `build_room.py`, and `lightmaps.wallpaper` with `toward=1`) with the
   room on its other side. No new texture or material comes in; its paper is the back wall's tile,
   running left to right as the room sees it, from the same row height, so the rows meet at the corners.
   The trim runs to the middle of each side wall's thickness and the paper to its inner face, so the
   corner shows neither a gap nor a sliver of the void.
2. **A room whose walls change is rebaked, all of it.** New walls change the bounced light everywhere, so
   every `bake/` and `light/` texture is a new file
   ([ADR-0161](0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md): a rebake is the
   same room and not the same bytes), and the front wall's paper has a lightmap of its own
   (`room_wallpaper_front`). The side walls' boxes in `layout.json` are 13.5 long, centred on y -6.25.
3. **Where the globe and the desk group stand.** The globe is at (8.363, -9.216), clear of the chest by
   about 0.6 and of the right wall by about 0.25, to its outer ring. The desk, its chair, its lamp,
   everything on it and the map pinned above it are moved 0.95 toward the front (`DESK_SHIFT`), so they
   sit centred on the longer left wall. The map moves with them: it was a pick of the lead's, the owner's
   hand-moved try-out having left it where it was.
4. **The room's box frames the opening view.** Its front face is z 12.452, 0.548 short of the front wall,
   and `view_open` stands inside it on the owner's line of sight. The camera may leave the box afterwards.
5. **A window that the box cannot hold opens closer, on the same line of sight.** `frameRoom` brings the
   camera in along the line to the target (`pullIn`, `room-data.ts`) and does not clamp it onto a face:
   clamping slides the camera along the face and leaves the line of sight, so a narrow window would open
   on another view.
6. **The main bookcase is never shorter than its baked shadow.** The wall's shadow was baked from a
   four-row stand-in (`bookcase_proxy`), and a two-row case left that shadow empty round it. In a room
   the case has at least `ROOM_MIN_ROWS` (4) rows, the bake writes the stand-in's size onto
   `slot_bookcase` (`caster_rows`, `caster_width`, `caster_depth`, `caster_height`), and a test holds the
   page's minimum to those numbers. A live shadow in place of the baked one was looked at and set aside:
   it would be another program reading the shadow map, which
   [ADR-0088](0088-one-program-samples-the-shadow-map-in-two-draws.md) keeps at one.
7. **The camera is kept out of the main bookcase and of nothing else.** The keep-out reaches
   `BOOKCASE_STANDOFF` (0.3) past the case's front, back, sides and top (`bookcaseBox`, `room-data.ts`, from
   the baked caster's width and depth and the case's own height), so the camera's near plane clears the
   spines. Nothing else would stop the camera there, because it may leave the room's box. It holds for a turn, a pan, a walk and the keys (`room-orbit.ts`). The
   armchair, the plant and the other furniture can be walked through: keeping out of them needs their
   boxes in the room's data, and nobody has asked for it.

## Why

The room was open past the walls' front edge, and turning the camera showed empty floor beyond them. The
walls had to be the room's own, because a second kind of wall would be a second thing to keep matching
as the paper, the trim or the light changed.

## How this was decided

The owner's Blender try-out with the lead of #593, 2026-11-17: the globe's and the desk group's places
were moved by hand in `room-revise-closed3.blend`, the closed walls were copies of `room_walls`,
`room_shell` and the wallpaper planes, and the camera box's front was set at 12.452. The build takes the
places from that file and makes the walls in the room's scripts, not by copying from a `.blend`.

- **2026-11-18** — the camera's own rules, the pull-in while turning and the walk that carried the view's
  pivot, gave way to ADR-0192 and ADR-0193.
- **2026-12-28** — brought up to date (STACKS-67): those rules left this page, and what still held of them
  is on ADR-0192. The keep-out now reads as it works for every move.
