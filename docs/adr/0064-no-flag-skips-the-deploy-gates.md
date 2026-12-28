# No flag skips the deploy gates

`--skip-gates` is **deleted**. `pnpm deploy:site` reads four flags — `--dry-run`,
`--check-only`, `--stop-after-record`, `--any-branch` — and none of them clears
the three gates (`pnpm test`, `typecheck`, `gate:public`) on any path that
publishes. **Any other argument is refused before anything runs.**

The roster is no longer a fact about the source. `gates/deploy-flags.test.ts`
(**G45**, `deploy-flags`) holds every flag
[`scripts/deploy.ts`](../../scripts/deploy.ts) reads to the `pnpm deploy:site`
sections of [`commands.md`](../commands.md), in both directions.

## What the flag was

Two lines in one file, both the implementation:

```ts
const skipGates = process.argv.includes('--skip-gates');
...
} else if (skipGates) {
  console.warn('\n! --skip-gates: publishing without running the contract');
```

It sat between `--check-only`, which uploads nothing, and the `else` that runs
`pnpm test`, `typecheck`, `gate:public` and `smoke:render`, a fourth gate since
retired ([ADR-0171](./0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).
**It was not a dry run.** It warned, and then built and uploaded to the live address.

**It shipped in this file's first commit** — `7724545`, *"Add a deploy that
cannot publish the fixtures"* (#6), on **2026-08-01** — and no record, doc or
usage line ever explained it. `git grep` found it in two lines of one file for
the **19 days** after. `docs/commands.md` gained a sentence about it on
**2026-08-20**, in `4c77f84`, two days before this record; that fixed the title
of [#152](https://github.com/mephistopheles4/stacks/issues/152) and not its
subject.

⚠️ **Those dates are measured, and the first draft of this record said "eight
months" instead — a number nobody had checked, in a file whose whole promise is
reasoning carried verbatim.** The flag lived **21 days**. It is a smaller number
than the draft claimed and it does not soften anything: the deploy script is
three weeks old, so the flag was undocumented for **90% of the time it existed**,
and three separate verification passes read it without anyone timing what it
saved.

## Why deleted rather than kept

**It bought about 35 seconds.** Measured in August 2026 on one machine, warm, at
`origin/main` immediately before the deletion, so the numbers are what the flag
was skipping then, not what a deploy runs now:

| Gate | |
| --- | --- |
| `pnpm test` — 83 files, 893 tests | 11.9s |
| `pnpm typecheck` | 0.7s |
| `pnpm gate:public` | 3.3s |
| `pnpm smoke:render` | 19.1s |
| **the whole contract** | **~35s** |

That number is the decision. A blanket override on the most irreversible command
in the repo is not worth half a minute, and **nothing else was ever claimed for
it** — there is no record to weigh against the measurement, because there is no
record at all.

## The alternative, and the evidence that nearly carried it

**Narrowing it to `--dry-run`'s no-upload path was seriously considered**, and it
was not the ticket's own reasoning that argued for it. #152 proposed deletion on
the grounds that the flag's *"only plausible use — skipping a slow suite while
iterating — is already served better by `--dry-run`, which runs all four gates."*

⚠️ **That premise is false, and this repo's own log is the counter-example.**
[`progress.md`](https://github.com/mephistopheles4/stacks/blob/bd9a080/docs/progress.md) records `pnpm deploy:site --dry-run --skip-gates`
as how a planted red was observed against the real 41-book `dist/` — and
`--dry-run` alone cannot serve that loop, because it *runs* the suite the loop
exists to skip. The two flags composed, and the composition was useful.

**The measurement settled it anyway.** The loop that evidence documents costs 35
seconds more per iteration now, which is a cost worth paying rather than a niche
worth a flag. Narrowing would have kept a flag, its documentation, its gate and
its explanation permanently, to save that. Recorded because the reasoning that
survives is not the reasoning the ticket gave: the flag's niche was **real** and
is **cheap**, not occupied by a safer flag.

## Why a gate as well, when deletion was the decision

#152 offered *"pin its shape under G17"* only as an alternative **if deletion is
wrong**, so the gate is more than the ticket asked for. It is here because the
ticket's own diagnosis was about a class and its proposal was about an instance:
*"The mechanism for pinning an override's shape exists, is proven, and was never
aimed at the one override that clears the whole contract."* Deleting the flag
leaves that mechanism still aimed one flag to the left, and leaves *"deploy:site
has no blanket override"* — a claim [#115](https://github.com/mephistopheles4/stacks/issues/115)'s
ratchet was designed around — true and held by nothing. `docs/gates.md` scores
every rule as gated or visibly not, and this one now has a row rather than a
line in that file's *Not gated, deliberately* table.

## What this closes, and what it does not

[ADR-0061](0061-the-mutation-floor-refuses-deploy.md) places the mutation-floor
refusals outside every flag's reach on the merits, so it does not depend on this
decision.

**`pnpm deploy:site --skip-gates` is refused, like every argument the script does
not know** (`scripts/lib/deploy-options.ts`). Ignoring it was once called the safe
direction here. That holds for a flag that skipped a check and not for one that
holds the upload back: a mistyped `--dry-run`, ignored, is a real deploy.

⚠️ **G45 pins the roster, never a flag's reach.** That `--dry-run` runs all three
gates while `--check-only` never reaches them is not gated and cannot easily be:
the gate commands sit past step 0, and every harness that drives this script
stops the run at step 0 rather than spend two minutes and a network. What holds
reach is the convention `scripts/deploy.ts` adopted at `fail()` — *a refusal says
which flags clear it, written at the refusal.* A comment, named as one, and the
thing that makes it hold is that the comment sits beside the code it describes.

## How this was decided

From [#152](https://github.com/mephistopheles4/stacks/issues/152), which was
itself the record its own last section asked for:

> That ticket needed to know what the flag does, because #115's mutation-score
> ratchet was designed around the claim that `deploy:site` has *no* blanket
> override. It resolved the half it owned — the ratchet's refusals sit outside
> this flag's reach, per #140 — and deliberately did **not** decide this flag's
> fate, on the grounds that a pre-existing override on the publish path is a repo
> decision with its own record rather than a line in a spec. This is that record.

Found by the cold grading pass in #139 and verified three times before it was
filed: by the grading agent, by the session that posted that resolution, and
again while resolving #147.

- **2026-12-28** — Brought up to date (STACKS-67): four flags and three gates, since
  `--stop-after-record` was added and `smoke:render` retired.
