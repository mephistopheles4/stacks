# ADR-0220 — A spec is a Linear document on its issue

**Date:** 2026-12-11
**Status:** accepted. The form of the trust rule is a session's pick that the session leading the work took; it is flagged for the owner's review.
**Issue:** STACKS-30
**Supersedes:** [ADR-0145](0145-new-specs-live-on-their-issues.md), [ADR-0196](0196-issues-and-specs-live-on-linear.md) and [ADR-0215](0215-a-spec-row-carries-no-summary.md), for a spec written from now on: the comment form, the revisions, and the row that makes one count. No record is edited.

## Decision

The spec of a change is a Linear document on the change's issue. It is edited in place. An approval is a comment on the issue that links the document and gives the time it was last edited; a later edit needs a new approval. The repository keeps no form, numbering, revision or index rule for a spec: how one is written comes from the configuration a person runs.

A spec counts only when the owner's Linear account or the sessions' app, Mephisto's Homunculus, created it, edited it last and wrote its approval. Private material is still left out and marked `[withheld]`.

The specs written before stay where they are, and their rows stay in [`docs/spec/README.md`](../spec/README.md). A spec that is a comment still needs its row to count.

## Why

The owner, relayed by the session leading the work: *"i want a linear document on the issue. we can write that in the issue tracker i think? we should probably drop wayfinder too"*.

## What it costs

A merged row proved that a spec had passed a pull request the owner merged. An approval comment proves only that the owner's account or the app wrote it, as the sign-off comment already did while a build was open. Linear names a document's last editor alone, so an edit by someone else that the app then edits over does not show; the tracker doc tells a session to look before it edits or approves.

A session's approval counts with no end date. Before, it stood in for the row only while one build pull request was open.
