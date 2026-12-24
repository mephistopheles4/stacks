# ADR-0247 — The table of contents script installs its own npm packages

**Date:** 2026-12-24
**Status:** accepted.
**Issue:** STACKS-37
**Supersedes:** one clause of [ADR-0198](0198-long-reference-docs-carry-a-generated-table-of-contents.md), named below. That record is not edited.

## Decision

`scripts/toc.mjs` now reads Markdown with npm packages. It loads them from `pact/deps`, whose `package.json` and `package-lock.json` are copied unchanged from the same commit of the pact as the script. `npm ci --prefix pact/deps --ignore-scripts` installs them, in CI and locally.

ADR-0198's *"so the check runs offline"* no longer holds: the install needs the npm registry. The rest stands. The script is still vendored, and nothing here reads the pact at run time.

## Why

The pact replaced its own heading and anchor code with `mdast-util-from-markdown` and `github-slugger`. Keeping the older script would mean a copy that no longer follows its source. Moving the packages into the pnpm workspace would mean editing the vendored script, which looks in `pact/deps`.

## What it costs

- The manifest is the pact's whole one: 19 direct packages, of which the script loads five.
- `pnpm audit` (G42) and the seven-day release age (G67) read `pnpm-lock.yaml` and not this lockfile. What holds here is the integrity hash on each entry and `--ignore-scripts`.
- Dependabot's weekly npm updates cover the repository root only. A bump arrives by copying the two files from the pact again.
