# ADR-0079 — The floors stamp is compared at merge, and the hash stays global

**Date:** 2026-08-26
**Status:** accepted
**Ticket:** [#224](https://github.com/mephistopheles4/stacks/issues/224)

## Decision

A gate, G56 (`config-hash`), compares `stryker.floors.json`'s `configHash` to
`configHashOf(strykerConfig)` and fails the build when they disagree. It watches
**`configHash` only**. Its failure prints the command that re-derives the stamp,
`pnpm mutation:stamp`. The deploy print shows the stamp it is counting under,
beside the count.

Three widenings are **declined**, and the rest of this record is why. The hash
stays one hash over the whole configuration. `tsconfigFile` stays hashed.
`fixtureHash`'s value stays unwatched at merge. The compiler version is not in a
stamp either, and
[ADR-0070](./0070-the-type-checker-stays-off-until-the-compiler-is-hashed.md) says
why that is safe while the type checker is off. The `typescript` pin is exact, so a
bump shows in a diff; what is missing is anything in the record that says a score
moved because of it.

## Context

`stryker.floors.json` records a hash of the Stryker configuration that scored
the floors beside it. Two commits — [`738ee75`](https://github.com/mephistopheles4/stacks/commit/738ee75)
and [`6478a69`](https://github.com/mephistopheles4/stacks/commit/6478a69) —
changed scoring configuration and did not re-derive that stamp. Both reached
`main` with every check green.

**The drift was never silent, and the correction matters.** `floorRefusals`
reads a run stamped with a *different* hash as evidence that somebody changed
scoring configuration without re-deriving, so it refuses whatever is armed —
`unarmed` buys no quiet. Measured against `main`'s floors file with zero armed
scopes: one refusal with the stale stamp, zero with the refreshed one. So
`pnpm deploy:site` stops, and it stops with a release in hand.

What nothing did was catch it **earlier**. No gate, no test and no CI check
compared the two files, although both sit in the repository root and neither
needs an armed scope or a metrics record to compare.

⚠️ **The genuinely silent half was the calibration window.** `calibration()` counts
only rows carrying the floors file's stamp, or one a renovation declares it
preserves, so a restarted window reads `0/10` — the same as a window that has not
filled yet. Printing the stamp beside the count separates the two for a reader who
remembers the last one. *Why* the stamp moved is written in `renovations.json`,
which G57 requires
([ADR-0085](./0085-a-renovation-is-declared-and-the-window-may-survive.md)).

## The precedent

[G47](../../gates/ignored-clones.test.ts) compares `jscpd.floors.json`'s
`duplicationHash` to the rule this checkout would count with, and did so before
G56 existed. The repository had therefore already accepted this gate's one real
cost — a legitimate two-step edit shows red in between — for the sibling file.

## The three widenings, and why each is declined

**A per-scope hash — declined.** One exclusion on one scope resets every scope's
calibration window, for a change that in general touches one. The complaint is
real. But the pain is the **unexplained** reset more than the frequent one, and
renovation markers answer that from the other end: they say why, and an entry may
keep the window. Per-scope stamps are not cheap: `calibration()` computes one
streak from one filter, so they mean a streak and a floors entry per scope, and a
change to `stacks_run_info`, which carries one `config_hash` per run. And the
score-affecting options are genuinely global, so a per-scope hash must still fold
them in.

**`tsconfigFile` added to `SCORE_NEUTRAL_OPTIONS` — declined, as correct
conservatism.** It changed in `738ee75` with `checkers: []` set, where it cannot
reach a verdict, and it was hashed anyway. The list's own doctrine answers this:
a field wrongly hashed produces a loud refusal that costs one re-derivation; a
field wrongly ignored produces two numbers that do not mean the same thing and
nothing that says so. `tsconfigFile` is neutral only **while** the checker is
off, and ADR-0070 makes that a condition rather than a permanent state — so
adding it plants a hole that opens on the day the checker flips on, in the half
nobody re-reads. Today it names a file that does not exist, on purpose
([ADR-0268](./0268-one-compiler-and-one-linter.md)).

**`fixtureHash` watched by the same gate — declined, on cost, and the gate says
so.** The hole is the same shape; the cost is not. Re-deriving `fixtureHash` needs
a full counting run, which a merge check will not do. Its **reason** is watched at
merge, by G57: a stamp that moves with no entry in `renovations.json` is a red
pull request.

## Consequences

- A two-step edit that changes scoring configuration is red between the two
  steps. That is the accepted cost, and it is the same one G47 already charges.
- **`pnpm mutation:stamp` writes the stamp**, and `--check` prints what it would
  write and exits non-zero. The rewrite is line-level rather than a
  `JSON.parse`/`stringify` round trip — that file is hand-written, and
  re-serialising it would expand every collapsed cap object and drop its long
  `$comment` on a one-field edit. G56 asserts the command exists, so the message
  cannot outlive it.
- Nothing here arms anything. Every floor and every cap stays `unarmed`; arming
  remains a human judgement per scope after that scope's window fills.
- The window's length is decided in
  [ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md). The warning
  that goes with it holds: a rule fixed in advance is *"still gameable once"*, by
  choosing the length after watching the numbers.

## How this was decided

- **2026-12-28** — Later decisions are now stated here instead of left to be found
  (STACKS-67): the window is ten trees and not twenty runs, `renovations.json` says
  why a stamp moved, and `fixtureHash` is left unwatched on cost, since it no longer
  holds a version. A per-scope hash had been put off to
  [#227](https://github.com/mephistopheles4/stacks/issues/227), which shipped
  without one. The section on the compiler's version is cut to what ADR-0070 doesn't say.
