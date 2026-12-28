# ADR-0220 — A spec is a Linear document on its issue

**Date:** 2026-12-11
**Status:** accepted. The form of the trust rule is a session's pick that the session leading the work took; it is flagged for the owner's review.
**Issue:** STACKS-30

## Decision

The spec of a change is a Linear document on the change's issue. It is edited in place. An approval is a comment on the issue that links the document and gives the time it was last edited; a later edit needs a new approval. The repository keeps no form, numbering, revision or index rule for a spec: how one is written comes from the configuration a person runs.

A spec counts only when the owner's Linear account or the sessions' app, Mephisto's Homunculus, created it, edited it last and wrote its approval. Private material is still left out and marked `[withheld]`.

No spec is a file or a comment, and a comment never counts as one. Those written that way were folded into the docs ([ADR-0224](0224-the-older-specs-fold-into-the-docs-that-say-what-holds-now.md)).

## Why

The owner, relayed by the session leading the work: *"i want a linear document on the issue. we can write that in the issue tracker i think? we should probably drop wayfinder too"*.

## Whose text counts is a security control

The repository is public, the workspace has other members, and agents read the tracker as decided text. So the rule that says whose words count decides whose words bind an agent, which is a form of authorization. It is a written rule in [`docs/agents/issue-tracker.md`](../agents/issue-tracker.md#whose-text-counts) with no code behind it.

Its limit: every session posts as one app or one account, so the rule separates outsiders from the owner's sessions and nothing finer.

## What it costs

A spec needs the network to read, and no gate holds it. That is accepted, and [`docs/gates.md`](../gates.md#not-gated-deliberately) scores it.

An approval comment proves only that the owner's account or the app wrote it. It does not prove that the owner approved. Linear names a document's last editor alone, so an edit by someone else that the app then edits over does not show; the tracker doc tells a session to look before it edits or approves.

A session's approval counts with no end date.

## How this was decided

- **2026-11-08**: whose text counts was sorted as a security control, for specs that were then comments on GitHub issues ([#533](https://github.com/mephistopheles4/stacks/issues/533)). The session coordinating that work sorted it, acting for the owner, and flagged it to the owner.
- **2026-12-11**: a spec became a Linear document, on the owner's words above.
- **2026-12-28**: the control and its limit moved here from the deleted ADR-0145, and the paragraph that kept older specs and their rows is cut, because ADR-0224 removed them (STACKS-67).
