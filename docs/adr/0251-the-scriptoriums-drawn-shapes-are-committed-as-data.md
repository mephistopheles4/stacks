# ADR-0251 — The scriptorium's drawn shapes are committed as data

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-39
**Adds to:** [ADR-0161](0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md), which named scripts and listed inputs as what a room is baked from.

## Decision

The scriptorium's walls, vault, desk and other drawn furniture are committed as one file of untextured shapes, `packages/site/rooms/scriptorium/drawn.glb` (2.9 MB). G13 allows that one file by name and goes red when it is no longer tracked. A new shape is built in the Blender scripts.

## Why

The shapes were drawn for this project in a CAD tool, and their export existed only in an untracked folder on one PC. Without it the room can't be baked again. They have no page to fetch them from, so they can't be an entry in `inputs.json`.

Drawing them again in the Blender scripts was the alternative. It would have kept the folder free of binaries, at the price of modelling forty finished pieces a second time.

## What it costs

- 2.9 MB in the history for good, and the same again for each time the file is replaced.
- A diff cannot show what changed in it. A change to a drawn shape is reviewed from a picture.
