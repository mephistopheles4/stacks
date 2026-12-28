# ADR-0073 — Cognitive complexity is published beside cyclomatic, never instead of it

**Date:** 2026-08-23
**Status:** accepted
**Decided in:** [#234](https://github.com/mephistopheles4/stacks/issues/234),
measured in [#230](https://github.com/mephistopheles4/stacks/issues/230),
assembled by [`docs/spec/static-analysis-and-style.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/static-analysis-and-style.md)
§5, implemented by [#255](https://github.com/mephistopheles4/stacks/issues/255).

## Decision

`sonarjs/cognitive-complexity` is enabled as a **second counter**, in a config
of its own, publishing **four trend series** — `cognitive-functions`,
`cognitive-mass`, `cognitive-mass-over-15`, `cognitive-max` — beside the four
cyclomatic ones on the same cadence.

**It is not a replacement**, and the four cyclomatic series are untouched.

Three consequences that are the actual content of this record, because each is
hard to reverse and surprising without it:

1. **The cognitive series has its own denominator**, smaller than the
   cyclomatic one, and *absent at zero counts as zero*.
2. **One `fixtureHash` covers both counting rules**, so a change in how the plugin
   counts refuses a *cyclomatic* cap comparison too.
3. **An extraction that resets a nesting penalty is work**, which is the
   opposite of what this repo says about cyclomatic splitting — on purpose.

**`cognitive-max` is in `CAPPED_SERIES`, `unarmed` in every scope.** It is the only
cognitive series there, and always will be.

## Context

### Why not a replacement

Two measures, one of them strictly better, would be the cheap outcome — one
series instead of eight, one number to read. [#230](https://github.com/mephistopheles4/stacks/issues/230)
measured both across **1105 function pairs** and found they agree broadly *and*
diverge really: Pearson r **0.9159** overall (0.856–0.984 per scope), with **54
inversions** where cognitive exceeds cyclomatic, in 7 of 8 scopes. Seven of the
eight scopes agree on their worst function and `packages/core/src/import` does
not.

The decisive case was a single function. When this was measured, `resolveSettings`
scored **cyclomatic 17 and cognitive 0**, because the `complexity` rule counts
every `?.` link as a branch and the cognitive specification counts optional
chaining as neither branching nor nesting. **A replacement makes a 17-branch
function invisible.** That function has since been split. `optionalChain` in the
fixture shows the same case today: cyclomatic 4, and nothing at all from the
cognitive rule.

The same divergence runs the other way — `enrichBook` was CC41/cog75 and
`inspectPublicBuild` was CC57/cog80 — which is the argument for the second
series rather than against the first.

A replacement also **does not hold structurally**: it would delete the
cyclomatic caps and every calibration window behind them, leaving the trend
layer with no teeth at all.

The fixture now carries the argument rather than asserting it.
`fixtures/complexity/inventory.ts` holds `overTheCut` — twelve *flat* `if`s,
cyclomatic 13, cognitive 12, the two measures agreeing — and `deeplyNested`,
six *nested* `if`s at cyclomatic 7 and cognitive **21**. Half the branches,
nearly twice the score.

### The denominator is its own, and smaller

**Two silences, and they are not the same silence.** Both had to be written
down, or two implementations of this spec produce different numbers — which
[`complexity-on-the-trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/complexity-on-the-trend-layer.md)
§2 forbids in as many words.

- The rule hooks the `:function` selector, which **never visits** a
  `PropertyDefinition` or a `StaticBlock`. The `complexity` rule scores both as
  implicit functions. So the class field initialisers and static blocks are
  **not in the cognitive population at all**, and they are the whole gap between
  the two denominators. At adoption in August 2026 there were nine: 1133 functions
  against 1124.
- The rule reports only when a score is **above** its threshold, so at `0` a
  function scoring zero is **silently absent**. Those functions *are* in the
  population, and **absent at zero counts as zero**.

⚠️ **A shared denominator was refused for the reason this repo always refuses
that shape:** the error is small — nine in 1133 — and it is silent.

The structural consequence is that **this counter cannot derive its own
population**. The `complexity` rule at `max: 0` reports every function, so its
report *is* the population; the cognitive report is a subset of unknown size.
So `countCognitivePopulation` runs **both** rules over the same files and takes
the denominator from the cyclomatic one. That is a second Oxlint pass per scope,
and it is not optional.

### The cut is the supplier's 15, and nothing may ever refuse on it

There is no published bound for cognitive complexity. `complexity-mass-over-10`
rests on McCabe's own 1976 number, published **with his reasoning**. The only
number available here is `DEFAULT_THRESHOLD = 15` in the plugin's source,
published without any.

**The distinguishing test, stated so it can be applied again: is the number
published with reasoning, or merely published?** By that test 10 passes and 15
fails.

So 15 is adopted as a definition inside a number on a page, and the guard
against a silent change is the series *name* — `cognitive-mass-over-15` — which
is the guard the cyclomatic side already uses, because neither cut is a hash
input. Move a cut and it is either a red test or a rename, and a rename is G36's
to catch.

⚠️ **The condition on accepting 15 is that nothing may ever refuse on it**, and
the next section satisfies that by construction rather than by care.

### There is exactly one cognitive ratchet, and it is `cognitive-max` alone

A mirrored cap — capping `max` and `mass-over` together, the way the cyclomatic
side does — **is unreachable**. Follow the chain: a mirrored cap requires the
mass-over count; that count requires a cut; and **every available cut is
underived for this measure**. The supplier's 15 has no published derivation.
McCabe's 10 is *worse*, not better — it is a bound about cyclomatic complexity,
so it must not refuse a publication about a different measure.

**So `cognitive-max` carries a cap and nothing else does.** With nothing capping
`cognitive-mass-over-15`, the supplier's constant can never refuse anything, and
the condition above is discharged.

⚠️ **What is given up, recorded rather than hidden.**
[`complexity-on-the-trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/complexity-on-the-trend-layer.md)
§7 caps `complexity-mass-over-10` beside `complexity-max` for one stated reason
— *a split is the cheapest way under a `max` cap, and a split that leaves a 30
still counts*. **That closer does not close here**, because under cognitive
complexity a split lowers both numbers. The cognitive cap has no partner. What
stands in its place is the position below.

### An extraction that resets a nesting penalty is work

**This is a stated position, not a measurement, and it is what the cap rests
on.**

A developer extracts three helpers from a sixty-line nested function. No branch
is removed. Cyclomatic mass is flat — §7's tell fires, and this repo calls that
*satisfying the letter*. **Cognitive mass falls**, because the nesting penalty
resets at every function boundary.

The repo's answer for the two measures is now **different, on purpose**: the two
measures disagree about extraction because they disagree about what complexity
*is*. Cognitive complexity's whole thesis is that nested code is harder to read,
so removing the nesting removes the cost. That disagreement is the same argument
as optional chaining, seen from the other end —
and it is the strongest argument for carrying both series rather than one.

It is written here in those words because §7 says the opposite about the other
measure, and a reader who meets only one of the two will think one of them is a
mistake.

## The supplier objection, answered rather than outvoted

Cognitive complexity is one vendor's measure with no independent
reimplementation. No measurement dissolves that, and the objection had to be
answered rather than outvoted.

The answer this repo's own machinery offers: **the plugin version pinned exact,
and an inventory fixture carrying expected cognitive totals per construct, folded
into `fixtureHash`.** The version itself is not in the hash
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)). That
converts *"the implementation is the specification"* into *"a pinned
implementation, and a drift is red rather than quiet"*, for every construct the
fixture holds.

⚠️ **This makes the rule reproducible, not public.** The objection changes shape;
it does not dissolve. What the repo buys is that nobody can move the count of a
construct in the fixture without a red build.

The fixture pins **both silences separately** — a function the rule visits and
scores zero, and a node kind it never visits — because a fixture that only
checked the reported functions could not see the silence at all.

## Consequences

### One hash over two rules

⚠️ **`fixtureHash` covers both counting rules**, so a `sonarjs` upgrade that counts
differently refuses every *cyclomatic* cap comparison as well, although no
cyclomatic number moved. That is the fail-closed direction and the refusal names
the hash. A second stamp was the alternative and was refused: a cap is a number
about *the counting rule this repository runs*, and that rule is two rules — a
second hash would make *which stamp does this cap answer to* a question every
reader of the floors file has to hold.

**A counting change costs a window and a short refusal.** The calibration window
restarts, unless the change is declared to preserve it
([ADR-0085](./0085-a-renovation-is-declared-and-the-window-may-survive.md)). And
`pnpm deploy:site` refuses, armed caps or none, until a record counted under the
new rule exists and `pnpm trend:sync` has brought it local. The merge's own run
writes that record. No flag clears the refusal: `--check-only` publishes nothing, and
does not run this check.

⚠️ **A name joins `CAPPED_SERIES` only once the records carry its samples.**
`countedIn` keeps only records where every member has samples, and
`scripts/deploy.ts` takes `newestCount` off its result. So a name added early
empties it, and then:

- every cap reading prints `null`, and
- `countedRun` is absent, and **the counting-rule refusal cannot fire at all**.

**The caps go blind and the guard switches itself off, with nothing red.** It does
not restart the window: `capCalibration` walks `streakOf`, which reads the run's
health and its stamp and never its counts. `cognitive-max` waited for that reason,
and joined on 2026-09-21
([#269](https://github.com/mephistopheles4/stacks/issues/269)).

### The freshness bound grows with the series list

⚠️ **`GATED_SERIES` is derived from `TREND_SERIES`, and an absent sample and a
stale one are the same verdict.** So `pnpm deploy:site` demands a fresh sample of a
new series from the moment it lands, and refuses until the first `push: main` run
after the merge writes one and `pnpm trend:sync` brings it local. `--check-only`
reports instead. This is inherent to adding any series rather than special to this
one.

### Runtime

Two Oxlint passes per declared scope instead of one, for the denominator reason
above. Both are syntactic: neither config is type-aware.

## Alternatives refused

| Alternative | Why not |
| --- | --- |
| **Replace cyclomatic with cognitive** | Optional chaining is branches to one measure and nothing to the other, so a replacement blinded a function scoring cyclomatic 17 and cognitive 0. It also deletes every cyclomatic cap and calibration window, leaving the trend layer with no teeth. |
| **A local advisory print** | Nothing watches a local surface. [`complexity-on-the-trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/complexity-on-the-trend-layer.md) §7 already grades *the hook stops running* as **open by nature**, which is why CRAP is a preview and not the record. |
| **Three counts, dropping `mass-over` entirely** | Loses the concentration reading — *is the mass in a few bad functions or spread thin* — which is the one question the four counts answer that a single sum cannot. Recorded as the closest call in the box. |
| **A shared denominator with the cyclomatic series** | Wrong by nine in 1133 at adoption, and **silently** so. Small and silent is the combination this repo refuses. |
| **A second `fixtureHash`** | See above: it makes *which stamp does this cap answer to* a live question for every reader of the floors file, to avoid a refusal that is fail-closed. |
| **Cap `cognitive-mass-over-15` too** | Needs a defensible cut and there is none. A constant nobody derived must not be what stops a deploy. |
| **Enable both rules in one config** | `oxlint.complexity.json` and `oxlint.cognitive.json` hold one rule each on purpose: a second rule puts findings in the same report that the counter must then filter, and a filter is a place for a count to go quietly wrong. |

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): `cognitive-max` has joined the
  caps, the counters run Oxlint, no version is in the hash, and `resolveSettings`
  no longer shows the case it was quoted for. The gap between the two denominators
  is no longer given as a fixed nine, since it grows with the class fields. The
  account of what adoption did to one day's records is cut to the rule it taught.
