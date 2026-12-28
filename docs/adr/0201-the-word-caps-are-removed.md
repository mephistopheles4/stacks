# ADR-0201 — The word caps are removed

**Date:** 2026-11-29
**Status:** accepted.
**Issue:** STACKS-19

## Decision

No gate counts a document's words. G71 (`doc-word-budget`) and G72 (`threat-model-cap`) are retired and their tests deleted. What the agent docs and `docs/threat-model.md` hold does not change: the agent docs state what holds now, and the threat model puts its boundaries first.

Product budgets are not word caps and stay: the cover, room and head caps, the complexity cap and the input budget.

## Why

A word cap forced security text to be trimmed. The owner, 2026-11-29: *"just nuke the damn cap now"*. Earlier, on the same caps in another repository: *"We're literally just picking file names and throwing a random number at them and then we cry that we exceeded that number."*

## What it costs

A doc can grow with nothing going red. Keeping history out of the agent docs, and the threat model short enough to be read, is now review's work alone.

## How this was decided

- **2026-11-29**: on the owner's words above.
- **2026-12-28**: the list of sentences this ended in other records is cut, because those pages say what holds now themselves (STACKS-67).
