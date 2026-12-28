# ADR-0293 — A room's lights go out by shares of the baked light

**Date:** 2026-12-27
**Status:** accepted.
**Issue:** STACKS-59

## Decision

The owner asked that a visitor can click every candle in the room to put it out. A room's light is baked into its sheets, so each sheet gets one small picture of the light each switch gives it, and one of the light no switch can take away. The page draws the sheet times (shares still lit) / (all shares). With every light on that is exactly 1, and the room looks as it did.

- **The shares are added, as light is.** The other way was one factor a switch, multiplied. Against a bake of the scriptorium with every candle out, the two were about equally near on most sheets, and adding was clearly nearer on the cloth: 2.9 steps of 255 against 4.3.
- **The pictures are 256 px.** At 512 px they came no nearer to that bake and took over three times the bytes.
- **What no switch takes away is kept in a finer format**, UASTC in KTX2 and quality 95 in WebP. With a candle out it is all the page draws there, and ETC1S stained the dark stone round it blue and green.
- **They are served from `public/room-lights/<room>/` and fetched on the first use of a switch**, so a visitor who never clicks a light downloads nothing more. They count towards the room's 40 MB all the same.
- **The books dim by a measured share.** The page lights them with its own lights, so `bake_books_light.py` measures how much of the light on their front each switch gives.

## What was not done

- **A full set of sheets for each combination.** Four switches make sixteen sets, and one set is most of the 40 MB.
- **Real lights in the page.** The room is unlit on purpose ([ADR-0164](0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)), and a real light would have no bounce and no soft shadow.

## What it costs

- 2.1 MB for the scriptorium, on the first use of a switch.
- A new bake of a room needs its shares baked again: one bake of every sheet for each switch, and one with all of them out. That took about an hour for the scriptorium.
- Stone right behind a candle looks a little smoother with the candle out, and a faint trace of the candle's shadow stays.
