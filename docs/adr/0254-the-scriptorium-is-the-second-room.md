# ADR-0254 — The scriptorium is the second room

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-42
**Amends:** [ADR-0180](0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md), item 1 (what a room carries) and item 6 (the shipped list held one room). It settles the two questions that record left open: what the second room is, and where the picker sits on a phone.

## Decision

1. **`ROOMS` holds a second room, `scriptorium`.** The reading corner stays the default, so a bare address still opens it for a visitor who never picked a room.
2. **A room may carry its own lens.** `view_open` in `room-data.json` takes an optional `fov`, and the page's 40 degrees stand where a room names none. The scriptorium opens at 47.
3. **Each part of the scriptorium has one texture, with the light in the colour.** The reading corner keeps a colour texture and a light texture for a surface. Two nodes that name the same file share one texture on the graphics card.
4. **The walls and the floor carry the names the page cuts away; the vault, the window's recess and the door's surround carry others.** Those three are built as single surfaces that face into the room, so they have no outward face to drop. Under a cut-away name the near side of the recess would go too.
5. **The picker sits at the bottom middle.** Below 52rem it takes a row of its own above the Attribution link and the Ask button, because the three do not fit side by side on a phone.
6. **The device check opens both rooms on the two phones**, one after the other. The desktop opens the default room only.

## Why

- **The lens.** The start view was chosen from pictures drawn at 47 degrees. At 40 half of the cabinet, the top of the tapestry and one of the wishlist stacks leave the frame.
- **One texture a part.** Most of the room is scanned objects and museum photographs with a texture layout of their own, and little in it repeats. A second layout and a second texture for light would have added files without letting two surfaces share one.
- **The phones.** What ends a WebGL context on a phone is not known ([ADR-0088](0088-one-program-samples-the-shadow-map-in-two-draws.md)), so the first room passing says nothing about the second.

## What it costs

- One texture a part can't be tiled, so a large surface such as the floor is as sharp as its share of one sheet and no sharper.
- A change to one lamp means baking every part again.
- The device check runs two sessions on each phone, one after the other, so it takes about twice as long.
