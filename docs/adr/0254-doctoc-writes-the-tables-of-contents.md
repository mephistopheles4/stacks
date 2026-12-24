# ADR-0254 — doctoc writes the tables of contents

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-43
**Supersedes:** [ADR-0247](0247-the-toc-script-installs-its-own-npm-packages.md) whole, and in [ADR-0198](0198-long-reference-docs-carry-a-generated-table-of-contents.md) the copied script, its config file and the rule that every doc over 100 lines must have a table. Neither record is edited.

## Decision

The check on the docs' tables of contents is Stacks' own. `pnpm toc` runs [doctoc](https://github.com/thlorenz/doctoc), a dev dependency, and CI runs it with `--dryrun` (G76). `scripts/toc.mjs`, `scripts/toc.config.json` and `pact/deps` are gone.

It reads only docs that already have a table (`--update-only`). The docs that had one keep it.

## Why

The script was a copy of the pact's, and after ADR-0247 it brought the pact's whole package list with it. The check belongs to this repository, like any other test. A published package means no script to maintain here, and `pnpm install`, `pnpm audit`, the release-age gate (G67) and Dependabot all cover it.

## Approving accepts this

A new long doc with no table no longer fails CI. The old script required one over 100 lines. Without `--update-only`, doctoc puts a pair of empty markers in every short doc too, even with its minimum-length option set, and a script of our own to win the rule back is not worth its upkeep.

## What it costs

- **A heading with an arrow (→) gets a link GitHub does not follow.** Four headings were reworded for this. `pnpm lint:md` catches the next one (MD051).
- **About 60 more dev packages.** One, `domutils` 2, has known advisories and is lifted to a fixed major by an override in `pnpm-workspace.yaml`.

## How this was decided

The owner, 2026-12-24: "lol the TOC check is a repo specific gate like any other test, why are we enforcing it from the pact". Shown a plan that has Stacks remove `pact/deps` and run its own check, they answered "go" (PACT-457). Using doctoc, and rewording the four headings, were the building session's picks, and its lead agreed to both.
