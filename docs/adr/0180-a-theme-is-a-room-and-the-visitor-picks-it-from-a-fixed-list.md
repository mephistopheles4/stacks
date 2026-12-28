# ADR-0180 — A theme is a room, and the visitor picks it from a fixed list

**Date:** 2026-11-17
**Status:** accepted, built in [#606](https://github.com/mephistopheles4/stacks/issues/606)
**Issue:** [#606](https://github.com/mephistopheles4/stacks/issues/606), ticket T7 of the room spec ([#593](https://github.com/mephistopheles4/stacks/issues/593), revision 3, S15)
**Spec:** [revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109)

## Decision

1. **A theme is a room.** Its GLB (with its slots, light empties, view, lens and bounds), its textures,
   its background colour, and so its defaults for the panel's lighting and scene groups all live in one
   room. Every other panel group stays global. Adding a theme takes an entry in `ROOMS`
   (`room-mode.ts`), a served folder under `public/rooms/`, a build folder under `packages/site/rooms/`,
   its credits in `room-credits.ts` and its list of light switches in `ROOM_SWITCHES`, which may be
   empty. The last two do not typecheck without it.
2. **A room id is checked against `ROOMS` before it is used**, wherever it came from: `?room=<id>`,
   the `room` a `?debug=<json>` link carries, and `localStorage`. An id not on the list is ignored,
   the default room loads, and nothing is written. The type system holds it: `roomFolder` and the
   loader take a `RoomId`, which only `isRoomId` can make from a string, so a value from the address
   or from storage cannot reach a path without the check. **The first source that says anything
   decides**: `?room=attic` is the default room, not whatever the browser remembers. A `?debug` link
   that carries a diff and no room id opens the default room too; a bare `?debug` takes the remembered
   one.
3. **The choice is remembered in `localStorage`**, under one key (`stacks.room`) holding the id and
   nothing else, read and written inside `try`/`catch`. A pick writes it; opening a `?room=` link
   does not. A blocked or full store means the pick lasts for the load it was made on. The stored
   value never leaves the browser; the address a pick opens carries the id to the host, as the room's
   file addresses do, and it is an id from a public list.
4. **The picker is a labelled `<select>` at the bottom middle of the page.** Below 52rem it takes a row of
   its own above the Attribution link and the Ask button, because the three do not fit side by side on a
   phone. It is **not built while `ROOMS` holds one room**: the page then has no picker, hidden or
   otherwise. A pick opens the page again at the address that asks for it, as a mode switch does, so the
   room not chosen is never fetched and a reload keeps the choice. When the address names no room, the
   pick first writes the room on screen into it, so Back returns to that room. Labels are set as text.
5. **A `?debug` link records its room and the differences from that room's defaults.** The room's
   lighting and scene come from its GLB's empties and its entry, and are what the panel shows, what
   "reset to shipped defaults" returns to, and what the written `lighting` and `scene` are a
   difference from. A link that names a room lays its differences over the room once it is dressed.
   **A link that does not name this room** (no room id, so made before themes or on a page with no room dressed; another room's id; or
   one not on the list) was made against other defaults: the room keeps its own lighting and scene
   and the pane says so in one line. `?shelf`, and the plain shelf a page
   falls back to when its room fails, read such a link as before. The pane also reaches every room, a button each.
6. **The machinery is tested on a list of its own.** `ROOMS` is the page's catalogue; the functions take a
   `Catalogue`, and the tests hand in one with a room that never ships. `room-build-record` refuses a
   served room folder with no `build.json`.

## Why

- **A fixed list, not a lookup from the file system.** The id reaches a URL path. The list is the
  allowlist, in the bundle, and an id that is not on it never becomes a path: the same shape as
  `private:` failing closed, an allowlist and never a denylist.
- **A page load per room, not a swap in place.** A swap would hold two rooms' textures, shadows and
  live things at once on the device that loses its WebGL context for less. Reloading costs the
  visitor one more load once, and it makes "only the chosen room's files are fetched" true by
  construction.
- **Storage holds the pick and the URL beats it.** A shared `?room=` link must show the room it was
  made in whatever the viewer last picked, and a bare address must remember the visitor.

## Trade-offs

- **Convenience against surprise.** A remembered room means the bare address no longer always shows
  the default room; the picker is the visible control that says why. Driver: the visitor's choice
  should survive a reload (C15).
- **Old links.** A pre-theme `?debug` link loses its lighting and scene in a room, with a notice;
  keeping them would paint the room with the shelf's lights. Driver: a link must not look
  deliberate when it has been read wrongly.

## How this was decided

The sources are the owner-signed spec
([revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109), S15) and
the picks made while building: a link that carries a diff and no room id opens the default room, and a
room that fails gives a link without a room id back to the plain shelf.

- **2026-12-24** — the scriptorium became the second room, so the picker shows, and its place on a phone
  was settled ([ADR-0262](0262-the-scriptorium-is-the-second-room.md)).
- **2026-12-28** — brought up to date (STACKS-67). The part of the proposed claim about a link's
  lighting and scene is claim C6 of [the room's claims](../spec/room/04-claims.md); item 5 holds the rest.
