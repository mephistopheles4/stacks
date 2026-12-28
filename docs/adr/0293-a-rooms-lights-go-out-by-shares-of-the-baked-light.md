# ADR-0293 — A room's lights go out by shares of the baked light

**Date:** 2026-12-27
**Status:** accepted.
**Issue:** STACKS-59

## Decision

The owner asked that a visitor can click every candle in the room to put it out, and the reading corner's reading lamp, desk lamp and chandelier go out the same way. A room's light is baked into its sheets, so each sheet gets one small picture of the light each switch gives it, and one of the light no switch can take away. A switch that gives a sheet nothing a visitor would see has no picture for it: a table candle in the reading corner has pictures for the ten sheets it visibly reaches. The page draws the sheet times (shares still lit) / (all shares). With every light on that is exactly 1, and the room looks as it did. It was behind `?clickables` until two real phones had tried it.

- **The shares are added, as light is.** The other way was one factor a switch, multiplied. Against a bake of the scriptorium with every candle out, the two were about equally near on most sheets, and adding was clearly nearer on the cloth: 2.9 steps of 255 against 4.3, counting only the texels that get light. (`build.json` gives a smaller error because it averages over whole sheets, black parts included.)
- **The pictures are 256 px, and 512 px for three of the scriptorium's sheets.** On most sheets 512 px came no nearer to that bake and took over three times the bytes. The cloth needs it because the lit tapestry is drawn plain white near the stand, so its folds can only come from the small picture. The things on the desk and the stone need it because they are cut into small patches.
- **The scriptorium's stone is baked at the size it is served.** Its sheet is cut into thousands of slivers a few pixels wide, and a 1024 px bake blended each with its neighbours: the pillar kept its glow with its candle out.
- **A texel with almost no light takes its shares from those round it.** Its own are the bake's noise, and showed as a coloured stain near a candle.
- **What no switch takes away is kept in a finer format**, UASTC in KTX2 and quality 95 in WebP, and so is the night light. With a candle out it is all the page draws there, and ETC1S stained the dark stone round it blue and green.
- **They are served from `public/room-lights/<room>/` and fetched once somebody is about to use a switch**, so a visitor who goes near no light downloads none of them. The room waits for them a second and a half at most, because on a phone one of 66 files came six seconds after the rest. They count towards the room's 40 MB all the same.
- **G13 admits that folder** ([ADR-0162](0162-the-rooms-directory-is-allowed-on-its-sources-file.md)). The pictures are worked out from a room's own bake, so they stand on that room's `SOURCES.md`, and one with no such room is refused. They are not in `public/rooms/` because the room gates take every folder there for a whole baked room.
- **The books dim by a measured share.** The page lights them with its own lights, so a script measures how much of the light on their front each switch gives: `bake_books_light.py` in the scriptorium, `bake_lights.py` in the reading corner.
- **A room that would go black has a night light.** With every switch off the reading corner goes all but black and the books keep none of its light, so a faint cool light comes up as the last big light goes out, with a picture for each sheet and an ambient light for the books (`ROOM_NIGHTS`, `room-switches.ts`). It is added after the shares, because it is bluer than anything the warm sheets hold. It follows the lights that give more than a twentieth of the room's light and not whether every switch is off: held back by one lit candle, it left the room darker than with none. It stays out while the reading lamp is lit, though the desk's side is then darker than with every light out: half of it there turned the lamp's warm wall pink. The scriptorium has none: what no switch takes away is still there.

## What was not done

- **A full set of sheets for each combination.** Four switches make sixteen sets, and one set is most of the 40 MB.
- **Real lights in the page.** The room is unlit on purpose ([ADR-0164](0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)), and a real light would have no bounce and no soft shadow.

## What it costs

- 3.7 MB in either room, when somebody is about to use a switch.
- A new bake of a room needs its shares baked again. The scriptorium bakes every sheet with all lights on, with each switch out and with all of them out, which took about an hour and a quarter. The reading corner bakes each light alone onto the layout of the served GLB, because its own bake packs some sheets differently each time.
- Stone right behind a candle looks a little smoother with the candle out, and a faint trace of the candle's shadow stays.

## How this was decided

- **2026-12-27** — first for the scriptorium (STACKS-59), then for the reading corner (STACKS-62).
- **2026-12-28** — brought up to date (STACKS-67): it now covers both rooms, and the night light is
  written down.
- **2026-12-28** — the night light follows the big lights alone (STACKS-72).
