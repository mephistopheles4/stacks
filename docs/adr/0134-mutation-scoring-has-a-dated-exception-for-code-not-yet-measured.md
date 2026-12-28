# ADR-0134 — Mutation scoring has a dated exception for code not yet measured

**Date:** 2026-11-05
**Status:** accepted. The owner chose "a dated exception" for the review's finding that
`stryker.scopes.json` excluded two directories with no mechanism (a conventions-lens finding on
PR #534). [ADR-0053](./0053-stryker-measures-eight-declared-scopes.md) holds the rule it is an
exception to. Neither directory is measured yet.

## Decision

`stryker.scopes.json` allows a source directory two states: declared as a scope, or excluded
with a named mechanism that puts it out of reach. Beside them it names **a dated third
reason**: a **dated exception**, for a directory the code could measure, kept out only because
it has not been declared yet.

Two entries use it, both carrying `DATED EXCEPTION 2026-11-05` (the site entry also names a
mechanism, for its two DOM files):

- `packages/ask/src`, the Worker, whose specs run in-process.
- `packages/site/src/ask`, the drawer: `drawer.ts` and `start.ts` stay a real mechanism (DOM
  glue: no in-process spec runs `start.ts`, and `drawer.test.ts` runs only part of
  `drawer.ts`), and the six files with specs (`client.ts`, `close.ts`,
  `bridge.ts`, `turnstile.ts`, `memory.ts`, `motion.ts`) are the exception.

Each ends when the directory is declared as an unarmed scope (`docs/commands.md`: every scope
ships `unarmed`) and the next full run measures it. That needs no floor and no first run, so the
exception is a delay the owner can end at any time, not a wait on something else.

## Why

The Ask spec chose "no mutation scope now", because a full run costs minutes and was barred
for agents. That is a real reason, and it was written as a mechanism it is not: the rule then
allowed two reasons, and the entries said the code "could be measured". Editing the rule in the
open, with a date and an end, is better than leaving an entry that contradicts it.

## Consequences

- **G38 (`mutation-scope`) is unchanged.** It reads that every directory is declared or excluded
  with a non-blank mechanism, and these two are. The rule's text is what changed.
- **`configHash` does not move.** `stryker.config.mjs` reads `scopes` only, not
  `excludedDirectories` or the header, so G56 owes no floors edit; `pnpm mutation:stamp --check`
  confirms it.
- **The exception is not a precedent.** A second one needs its own record. An entry that admits
  the code could be measured and carries no date is still refused by the rule as written.
- **What stands in for a score meanwhile:** the plants recorded in
  [the spec's S12](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/ask-the-library.md#s12-the-live-environment)
  (each break shown red).
- **Review enforces the format.** `scripts/lib/scope-check.ts` refuses a blank mechanism and
  nothing more, so "an entry that admits the code could be measured and carries no date" is
  refused by review, not by a gate.

## What was rejected

- **Declaring the scopes now with a guessed floor.** A floor with no measurement is the
  lowering-by-default the file's rules exist to prevent.
- **Declaring both scopes `unarmed` now and dropping the exception.** It is allowed
  (`scripts/lib/floors.ts`: an added scope may be unarmed with its date) and it is the end
  condition above, taken early. It adds both directories' mutants to every full run and re-stamps
  G56's hash; the owner chose to wait, and the cost was not measured.
- **Leaving the entries as they were.** The rule and the entries disagreed.

## How this was decided

- **2026-12-28** — ADR-0053 states this exception itself now, so this page no longer
  describes changing it, and the drawer's files are described as the entry has them
  (STACKS-67).
