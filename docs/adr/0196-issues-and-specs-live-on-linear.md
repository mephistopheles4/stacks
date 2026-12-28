# ADR-0196 — Issues live on Linear, and pull requests stay on GitHub

**Date:** 2026-11-27
**Status:** accepted.

## Decision

Issues for this repo live on Linear, team `STACKS`, project `stacks`; pull requests stay on GitHub. Older GitHub issues stay where they are and are read there; nothing new is posted to them. A session's text on Linear counts when its author is the connector's app, Mephisto's Homunculus, because sessions post as that app there. The rules are in [`docs/agents/issue-tracker.md`](../agents/issue-tracker.md), and where a spec lives is [ADR-0220](0220-a-spec-is-a-linear-document-on-its-issue.md)'s.

## Why

The owner keeps every repository's issues on Linear, and two agents filed on GitHub because this repo's rules still said to.

**What is given up:** the `gh` read-back by byte comparison for issue posts, and an assignment timestamp: the connector shows no assignment time, so a claim is dated by the claim comment that goes with it.

## How this was decided

The owner, in chat: "Yeah, everything should be on linear, so we need to fix the issue tracker of Grimoire and Stacks."

**2026-12-28**: the half about specs is cut, because a spec is a Linear document since ADR-0220 (STACKS-67).
