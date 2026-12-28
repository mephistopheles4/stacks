# ADR-0070 — Stryker's type checker stays off until the compiler version is a hashed ingredient

**Date:** 2026-08-23
**Status:** accepted

## Decision

`checkers` stays `[]`. **Not "not yet" — not until a stated condition is met:**
the `typescript` version becomes an ingredient of `RunFacts.configHash`, or of a
sibling hash beside it, so that a compiler upgrade refuses a comparison instead
of silently changing one.

⚠️ **There is a second bar today.** Stryker's checker needs an API that the
installed compiler, TypeScript 7, does not export, and
`@stryker-mutator/typescript-checker` is not installed. It ran on TypeScript 6,
where a spike saw 2 of `measure.ts`'s 11 mutants come back `CompileError`
([#196](https://github.com/mephistopheles4/stacks/issues/196)).

## Context

**What a `CompileError` actually does to the number.** The score is Stryker's
total variant, and `scripts/lib/mutation-score.ts` states the arithmetic:

```text
(killed + timeout) / (killed + timeout + survived + noCoverage)
```

> `Pending` sits outside the denominator either way, alongside `CompileError`,
> `RuntimeError` and `Ignored`. That is Stryker's own arithmetic, not a choice
> made here: excluding a mutant is not the same as counting it as killed.

So the checker does not **reclassify** a mutant. It **deletes** it from the
measurement. Which direction each scope moves is therefore unknown and unmeasured
— removing a mutant the suite was killing lowers the score, removing one it was
surviving raises it, and nobody has counted which kind the 2-of-11 were.

## The argument for turning it on, which is real

A mutant that fails `tsc` cannot ship. `pnpm typecheck` runs in CI and `pnpm
build` runs it again, so such a mutant is already caught — by a gate that is
**not the test suite**. Leaving it in the denominator makes the tests answer for
something the compiler owns, and the mutation score is supposed to be a
statement about tests. On that reading, excluding it is more honest, and the
checker makes the score purer.

This is the better argument on the merits and it is why this ADR states a
condition rather than a refusal.

## Why it stays off anyway

**Turning the checker on adds an input to the score that nothing hashes.**

`configHashOf` hashes the Stryker configuration object, minus the output and
logging options in `SCORE_NEUTRAL_OPTIONS`. `checkers` is hashed, correctly — so
the *flip itself* would be visible. What is **not** in that object, and cannot
be, is the version of `typescript` doing the checking. A one-line Dependabot bump
of the compiler would then move every scope's score with **no hash change and
nothing saying so**.

The complexity counter has the same exposure and an answer to it: its
inventories say what each rule must report about every counted construct, so an
upgrade that counts differently goes red at merge
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)). The
mutation score has no inventory. An unhashed compiler would move it with nothing
red at all.

`SCORE_NEUTRAL_OPTIONS`' own doctrine points the same way. It is a **denylist in
a repo that prefers allowlists**, and its comment says why: *"this fails closed
by treating anything unrecognised as score-affecting: an option nobody has
classified is hashed."* An unhashed compiler version is the one score-affecting
input that failure mode cannot reach, because it is not an option at all.

**The mutant is not lost meanwhile.** With `checkers: []` the mutant still runs —
Vitest strips the types without checking them — and gets a real
killed-or-survived verdict. Measured across eight runs in August 2026:
`CompileError` 0, `RuntimeError` 0–1. The information is redundant with the
compiler, not absent.

**And the price of being wrong is about three weeks.** Enabling the checker
restarts every calibration window: healthy nightlies over ten distinct trees per
scope, no gap over three days. Doing it on a 2-of-11 sample from one small file,
without knowing which direction any scope moves, spends that on a guess.

## Consequences

- `stryker.config.mjs` keeps `checkers: []`, and its comment names the hashing
  gap as the reason.
- **The condition is checkable, and it is somebody's next move rather than a
  wish.** Fold the resolved `typescript` version into the score's stamp — the
  shape `duplicationHashOf` already uses for jscpd, read back from what is
  actually installed rather than from `package.json`. With that in place this
  is decided again on purpose, not by drift.
- **Do it before a window fills, never during.** The flip restarts every window,
  so its cheapest moment is immediately after a deliberate re-derivation and its
  most expensive is tree 9 of 10.
- `tsconfigFile` stays hashed
  ([ADR-0079](./0079-the-floors-stamp-is-compared-at-merge.md)). It names a file
  that does not exist, which TypeScript 7 needs
  ([ADR-0268](./0268-one-compiler-and-one-linter.md)). A checker that is on would
  need a real one.

## How this was decided

- **2026-08-23**: decided once the repository was on TypeScript 6 and the checker
  could run, a question
  [#186](https://github.com/mephistopheles4/stacks/issues/186) had kept for a
  record of its own.
- **2026-12-28**: brought up to what holds now (STACKS-67): the compiler is
  TypeScript 7 again, the complexity stamp holds no version, and the window is
  ten trees rather than twenty nightlies.
