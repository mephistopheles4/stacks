# ADR-0278 — A value the parser cannot read is still the owner's

**Date:** 2026-12-27
**Status:** accepted.
**Issue:** STACKS-61

## Decision

A command that fills gaps in a note asks the adapter which keys hold a value, and leaves those keys alone. It names each one it left. Until now it asked the parsed record, where `pages: about 300` and no `pages` at all look the same, so `enrich` replaced the first. [ADR-0046](0046-absent-only-holds-unconditionally.md) holds the rule this keeps.

- **`keysWithValues` is a new adapter method.** The record cannot carry the answer, because a build ships the record.
- **An empty value is a gap.** `pages:`, `pages: ""` and `pages: ~` are filled, as before. A comment beside one stays.
- **A `cover_source` with no cover stops the cover from being filled.** Writing over it breaks the rule, and leaving it beside a new picture would make it false.
- **`updateBook` edits the value and no other byte**, and reads its own edit back before it writes. It used to rewrite the fences, every line ending in the properties and the comment beside the value. [ADR-0011](0011-frontmatter-ordering-and-updates.md) still holds: a list is left alone.
- **A note that is not UTF-8, or an edit that does not read back as asked, is refused.** Nothing is written, and a run over many notes goes on and names the note at the end.

`covers --bigger` and `order --renumber` replace values on purpose, and still do. They leave a value they cannot read, because an undo or a renumbering could not bring it back. So does `covers --undo`, for a source typed after the swap.

## What it costs

- A typo such as `pages: 24O` keeps its gap until somebody corrects it by hand. The command names it on every run.
- A note saved in another encoding gets nothing filled until it is saved as UTF-8.
- A book whose `cover:` line was deleted gets no new cover until its `cover_source` line goes too.

## How this was decided

- **2026-12-28** — **A sentence on what 0046 had failed to prevent went**, because that page now says what holds (STACKS-67).
