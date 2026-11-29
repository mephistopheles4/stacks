# ADR-0201 — The word caps are removed

**Date:** 2026-11-29
**Status:** accepted.
**Issue:** STACKS-19
**Supersedes:** parts of [ADR-0148](0148-stacks-has-a-threat-model-boundaries-first-capped-at-3000-words.md), [ADR-0150](0150-the-agent-docs-hold-what-holds-now.md) and [ADR-0198](0198-long-reference-docs-carry-a-generated-table-of-contents.md), named below. No record is edited.

## Decision

No gate counts a document's words. G71 (`doc-word-budget`) and G72 (`threat-model-cap`) are retired and their tests deleted.

- ADR-0148: the 3,000-word cap on `docs/threat-model.md`, and *"Raising the cap is a spec change"*, no longer hold. The rest stands, boundaries first included.
- ADR-0150: the word ceilings no longer hold. Its decision stands: the agent docs state what holds now, and the history lives in `docs/log/`.
- ADR-0198: the sentences about word budgets, and the cap as a reason to leave `docs/threat-model.md` without a table of contents, no longer hold. The exclusion itself is unchanged.

Product budgets are not word caps and stay: the cover, room and head caps, the complexity cap and the input budget.

## Why

A word cap forced security text to be trimmed. The owner, 2026-11-29: *"just nuke the damn cap now"*. Earlier, on the same caps in another repository: *"We're literally just picking file names and throwing a random number at them and then we cry that we exceeded that number."*

## What it costs

A doc can grow with nothing going red. Keeping history out of the agent docs, and the threat model short enough to be read, is now review's work alone.
