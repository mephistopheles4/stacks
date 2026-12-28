# ADR-0254 — Long reference docs carry a table of contents, written by doctoc

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-43

## Decision

A long reference doc should carry a table of contents. `pnpm toc` writes it from each doc's H2 and H3 headings with [doctoc](https://github.com/thlorenz/doctoc), a dev dependency, and CI runs it with `--dryrun` (G76). The check is Stacks' own.

It reads only docs that already have a table (`--update-only`). `AGENTS.md`, `CLAUDE.md`, skills, `README.md`, records and logs carry none. Nor does `docs/threat-model.md`, which is read whole before any security ruling.

## Why

An agent often reads only the start of a long file. A table at the top shows it everything the file holds.

The tables were first written by a copy of the pact's script, which brought the pact's whole package list with it. The check belongs to this repository, like any other test. A published package means no script to maintain here, and `pnpm install`, `pnpm audit`, the release-age gate (G67) and Dependabot all cover it.

## Approving accepts this

A new long doc with no table does not fail CI. Without `--update-only`, doctoc puts a pair of empty markers in every short doc too, even with its minimum-length option set, and a script of our own to win the rule back is not worth its upkeep.

## What it costs

- **Each table costs words every time its doc is read**, and a contributor who changes a heading has one more command to run.
- **A heading with an arrow (→) gets a link GitHub does not follow.** Four headings were reworded for this. `pnpm lint:md` catches the next one (MD051).
- **About 60 more dev packages.** One, `domutils` 2, has known advisories and is lifted to a fixed major by an override in `pnpm-workspace.yaml`.

## How this was decided

The owner, 2026-12-24: "lol the TOC check is a repo specific gate like any other test, why are we enforcing it from the pact". Shown a plan that has Stacks remove `pact/deps` and run its own check, they answered "go" (PACT-457). Using doctoc, and rewording the four headings, were the building session's picks, and its lead agreed to both.

The tables themselves date from 2026-11-28. The owner asked for the pact's tables on their other repositories, and said: "Please don't overcorrect this as if it's a blanket rule."

**2026-12-28**: why a long doc carries a table, and what it costs, moved here from the deleted ADR-0198 (STACKS-67). Nothing in the deleted ADR-0247 still held.
