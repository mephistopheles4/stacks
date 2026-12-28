# A clone is a relation between two places, so duplication is measured per scope *and* whole-tree

Duplication publishes **eight** trend series where every other measure in this
repository publishes four: the four counts over the declared scopes, and
the same four over whole-tree TypeScript.

> **A clone is a relation between two places, and a relation does not partition
> into scopes.**

Per-scope numbers are structurally blind to a clone whose halves sit in two
different scopes, and `gates/` is read by no scope at all. One whole-tree
TypeScript number sits beside them, and **no scope list can shrink it**.

The scope samples therefore **do not sum** to the tree number, deliberately:
a clone spanning two scopes is counted by both scopes it touches.

## Why this is not the obvious shape

The obvious shape is the one every other counter here uses — one population, four
counts, one sample per declared scope — and it is the shape
`complexity-on-the-trend-layer.md` §2 already argues for. Duplication is the one
measure it does not fit, and the reason is not a preference about coverage.

Complexity is a property of **one function**. You can ask a scope for its own
complexity and get a complete answer, because every function belongs to exactly
one place. Duplication is a property of a **pair**. Ask a scope for its own
duplication and the answer is complete only for clones that happen to sit inside
it; a clone between `packages/core/src` and `scripts` belongs to neither scope
alone, and one run per scope cannot see it at all.

**The hole was latent when it was closed, and that was the argument for closing it
then.** [#232](https://github.com/mephistopheles4/stacks/issues/232)
ran the eight scopes of August 2026 separately and ran their union, and the two
agreed exactly — 12 clones, 133 duplicated lines, either way. There was no
cross-scope clone in the tree. So switching to a union run **cost nothing**, and
it could not have been done cheaply once the first one appeared: the numbers would
move on the commit that changed the method, and nothing would separate the two
causes.

⚠️ **The per-scope numbers come from one run, not one per scope.** The union run is
where every clone count and duplicated-line count comes from, attributed to every
scope whose glob matches either half. Separate runs are the configuration
this record exists to refuse.

## Why whole-tree is TypeScript only

**Measured, not argued.** Over every file jscpd reports 74 clones and 1042
duplicated lines, **of which 570 — 55% — are JSON this repository did not
write**: `fixtures/api/`'s cached provider responses, and the Grafana dashboard
provisioned from `grafana/`. Two O'Reilly fixtures share **105 identical lines**
because one book comes back from two endpoints.

**A recorded response cannot be de-duplicated without falsifying the fixture.** A
number more than half composed of duplication with no available remedy is not a
number about this codebase, and [#237](https://github.com/mephistopheles4/stacks/issues/237)'s
own question 4 had already named that outcome as a reason to refuse rather than
to tune.

Restricting by file type removes them all at once and removes nothing else:
190 files, 45,384 lines, 35 clones, 363 duplicated lines.

⚠️ **The earlier argument against whole-tree was weak and is replaced rather than
kept.** It said the cell *"reads code no scope declares, which is the opposite of
G38's rule."* Reading everything means nothing can silently leave the
measurement, which is **more** fail-closed than a declared list, not less. What
refutes the unrestricted version is the data.

⚠️ **The tree population includes test code, and that is a live open question
rather than a settled one.** [#239](https://github.com/mephistopheles4/stacks/issues/239)
refused a test population **for complexity**, on the measurement that test code
is structurally simple — four fifths of test functions score 1, and the maximum
across all 1931 of them is exactly 10, so both capped complexity series are
identically zero over it. **That reason inverts here.** Test code is the
population on which duplication is most extreme: #232 measured `gates/` moving
from 4 clones at jscpd's defaults to **119** one threshold step looser, a 30×
swing against 5× over the source scopes. A population that is flat for one
measure is the loudest for the other, and for the same underlying property —
repeated structure with few branches in it. Nothing has ruled on whether it
should be there; it is there because the whole-tree number is the one no
declaration can shrink, and carving test code out of it would be a declaration.

## What this costs

**Eight rows where every other measure has four**, on `docs/gates.md`'s `## Trends`
table and in `TREND_SERIES`, and a reader who has to know that two of them are
different populations rather than two statistics.

**Two numbers that look like they should add up and do not.** Stated in the
Measures column, in `docs/commands.md`, and printed under the table
`pnpm duplication:report` produces, because a reader who discovers it by
subtraction concludes the counter is broken.

**A population that cannot live in `stryker.floors.json`.** That file is keyed by
declared mutation scope, and the whole tree is not one and never will be:
`correspondence()` compares its keys to the declared scopes in both directions and
would refuse every deploy over a `whole-tree` key. So the suppressed lines and the
`duplicationHash` stamp live in a file of their own, `jscpd.floors.json`.

## Duplication is counted and has no limit

**No amount of copied code refuses a deploy or a merge.** Copied code was 1,233 of
127,581 lines on 2026-12-26, under 1%. A limit would need a calibration window
under `duplicationHash`, a print and a refusal in `pnpm deploy:site`, and nobody
needs them at that size. The trend page still shows the counts, so growth is seen
there and by nothing else.

Switching one on means building all of that first. Until then a `caps` key in
`jscpd.floors.json` is a parse error, because a number nothing reads would look
like protection.

## What was considered and refused

**One number for the whole repository.** The only option with no cross-scope
blind spot at all. It buys that by giving up the per-scope reading every panel
offers.

**One run per scope, no whole-tree number.** The configuration this record
refuses. Structurally blind to the clone the effort exists to catch.

**Whole-tree over every file type.** Refuted by measurement, above.

**Whole-tree as a *label* on the scoped series rather than four names of its
own.** G36 holds series *names* to `## Trends` rows and reads no labels, so the
whole-tree number could then disappear entirely with no row going red.

## Consequences

- `duplication-*` and `duplication-tree-*` are eight names in `TREND_SERIES`,
  eight rows in `## Trends`, and eight entries in `GATED_SERIES`, so
  `pnpm deploy:site` refuses when a record without them is all it has.
- `jscpd.floors.json` carries one population per declared scope, and
  `whole-tree`.
- **No duplication name ever joins `CAPPED_SERIES`.** That list is calibrated
  under `fixtureHash`, and a duplication number is produced under
  `duplicationHash`. ⚠️ A name that joins before the records carry its samples
  does harm of its own: `countedIn` keeps only records where every member has
  samples, so it returns nothing, **every cap line prints `null`**, and the
  counting-rule refusal **switches itself off** with nothing red.
- The tool is **jscpd**, pinned exact. The ESLint rule that sounds like it does
  this job compares whole function bodies only and gets a fresh closure per file,
  so it is structurally unable to look across files — and it found **zero** clones
  here, including on the clearest cross-file duplicate present.

Decided in [#237](https://github.com/mephistopheles4/stacks/issues/237) and
[#232](https://github.com/mephistopheles4/stacks/issues/232); assembled in
[`docs/spec/static-analysis-and-style.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/static-analysis-and-style.md)
§5; built in [#254](https://github.com/mephistopheles4/stacks/issues/254).

## How this was decided

- **2026-12-28** — The duplication caps this page called impossible exist, in
  `jscpd.floors.json`, and there are ten scopes where it said eight. Both
  corrected (STACKS-67).
- **2026-12-28** — The 33 duplication limits in `jscpd.floors.json` are removed.
  None was ever switched on and nothing read them (STACKS-69).
