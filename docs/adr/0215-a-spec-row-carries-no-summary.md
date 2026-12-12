# ADR-0215 — A spec row carries no summary

**Date:** 2026-12-07
**Status:** accepted.
**Issue:** STACKS-2
**Supersedes:** part of [ADR-0145](0145-new-specs-live-on-their-issues.md): the row's one-paragraph summary. No record is edited.

## Decision

A row in [`docs/spec/README.md`](../spec/README.md) is one table line: the spec's name, its link (a file, or its latest revision comment's full URL then each amendment's), its state and its tier. It carries no summary. The README holds the index and nothing else: the overview of the enhanced-card effort that sat below the table moved unedited to [`docs/spec/enhanced-card-overview.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/enhanced-card-overview.md), and the note on gate numbering moved to [`docs/gates.md`](../gates.md).

A row still does what ADR-0145 gave it to do: a spec comment counts only once a merged row names it. Every link the old rows carried in their Index cells is kept.

## Why

The owner, on STACKS-2 (moved from GitHub #638): *"The spec readme also, what is it doing? We're probably doing something wrong or trying to protect something that doesn't make sense."* The row exists to prove who wrote a spec. Its summary paragraph was most of the file's size, restated the spec, and went stale: on the day of the cut, rows still read "a draft until the owner merges it" for pull requests merged weeks before. Open warnings those paragraphs carried went to the tracker.

## What it costs

Scanning the index no longer tells a reader what each spec does or what it warns about; they open the spec, or the tracker for what is open. A row's state is still written by hand and can still go stale; it is one phrase now, not a paragraph.
