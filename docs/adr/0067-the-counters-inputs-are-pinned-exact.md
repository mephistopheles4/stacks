# The counter's inputs are pinned exact, and its rule options are read back rather than copied

`oxlint` and `eslint-plugin-sonarjs` are dev dependencies pinned **exact**, not
caret ranges. Oxlint runs both complexity counters, and the plugin holds the
cognitive rule. Each rule's options live in one file, `oxlint.complexity.json`
or `oxlint.cognitive.json`, and nowhere else: `scripts/lib/oxlint-report.ts`
gets them by asking Oxlint what it resolved. The inventory fixture that pins
the counting rule lives under `fixtures/`, not beside its spec.

Three decisions, one subject: **what a complexity count means, and what would
change it without saying so.**

## Why exact, and not caret

**They are inputs to the number, the way `timeoutMS` is an input to the mutation
score.** The complexity series are read as trends across months, so the
question a reader asks of a movement is *did the code change*. A caret range
makes `pnpm install` a second answer to that question, and one that leaves no
diff.

This is not hypothetical arithmetic. ESLint's `complexity` rule, which the
counter ran on at first, gained **every `?.` link** and **every default value**
as branches in v9.0.0 (PR #18152). On this repository's own `parseNote` that is
the difference between 11 and 12. A caret range would let a Tuesday's
`pnpm install` move `complexity-mass` on all ten scopes at once, in the same
direction, at a commit that changed no code. That is indistinguishable from the
repository genuinely getting harder to reason about, which is the one thing the
series exists to detect.

**The same argument pins Stryker exactly**
([ADR-0053](./0053-stryker-measures-eight-declared-scopes.md)): an input that
can change under a `pnpm install` is one the record cannot account for.

⚠️ **The pin is not what refuses a comparison.** No tool version is in the stamp
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)). The pin
makes an upgrade a diff somebody chose, and the inventories turn red if that
upgrade counts differently.

## Why the count comes from a maintained rule

A walk of our own was built and not merged. It disagreed with ESLint by one on
`parseNote`, 11 against 12, because ESLint counts `?.` as a branch. A trend
cannot carry that kind of drift.

## Why the rule options are read back, not kept as a constant

The obvious shape was a `COMPLEXITY_RULE_OPTIONS` constant in TypeScript,
imported by both the lint config and the library. It was written that way
first and replaced, because it puts the one input outside the hash's reach.

The cap ([ADR-0068](./0068-the-complexity-cap-only-falls.md)) refuses a record
stamped under a different counting rule rather than comparing it, and
`fixtureHashOf` in `scripts/lib/floors.ts` is what tells the two apart. It
hashes both rules' options and both inventories. **A second literal would break
that**: edit `oxlint.complexity.json` to `max: 5` and a constant elsewhere would
go on hashing the old value, so every cap would be compared across two different
counting rules and nothing anywhere would say so. The failure is silent and
lands on the deploy path.

So `counterInputs()` calls `optionsOf`, which runs `oxlint --print-config` and
takes what Oxlint actually resolved. It is `RunFacts.configHash`'s rule one
layer over: *the run stamps its own, computed from the config it actually loaded
rather than passed in from outside*.

**The cost is real and small**: the options are available only through an async
call, since each read is a process. That is one `await` in the places that need
it, against a failure mode nothing else could see.

**Severity is dropped from what is returned, and that is the one judgement in
this record.** A resolved rule is `[severity, ...options]`, and `counterInputs()`
keeps only the tail. At `max: 0` every function reports under `warn` and under
`error` alike, so severity cannot move a single count, and hashing it would
refuse records on the deploy path whose numbers either side were identical. That
is `configHashOf`'s `SCORE_NEUTRAL_OPTIONS` applied to a different configuration
file: *hash what changes the number, and nothing else*. The counter-argument,
recorded because it is what would reopen this: it sits awkwardly beside *stamp
the configuration you loaded*, since severity is part of what was loaded. The
reply is that `configHashOf` already draws exactly this line and drew it first.

## Why the fixture is not beside its spec

`fixtures/complexity/inventory.ts` holds every construct the rule counts. The
natural home is `scripts/lib/`, next to `complexity.test.ts`. It cannot go
there.

`scripts/**/*.ts` is both a declared Stryker scope and a **complexity
population**. A fixture under `scripts/` would therefore be counted into the
`scripts` series, so the file whose job is to hold the counting rule still
would move a series every time it was edited, and adding a construct to it (the
maintenance this fixture is designed to receive) would read on the dashboard as
the `scripts` scope getting more complex. Stryker would mutate it besides.

`fixtures/` is in none of `scope-check.ts`'s `SOURCE_ROOTS`, matches no scope
glob, and is outside `tsconfig.json`'s `include`. **The last of those is a cost,
stated plainly**: the fixture is not typechecked, so it is kept valid TypeScript
by hand and by review rather than by a gate. That is acceptable because Oxlint
must parse the file to count it, so a fixture that stopped parsing would fail the
spec loudly, and because nothing imports it or executes it.

## What was ruled out

- **A caret range on either.** Above.
- **A `COMPLEXITY_RULE_OPTIONS` constant in TypeScript.** Above. Written first,
  then removed.
- **Resting the count on an API marked unstable.** A series built on one cannot
  promise that last year's number and this year's mean the same thing. The
  counter reads the rule's own message instead, anchored on its literal spans,
  and an unreadable message **throws**.
- **Counting a failed parse as zero functions.** A file Oxlint cannot parse
  reports no functions, which is indistinguishable from a file that has none. It
  raises instead, and so do a file Oxlint did not lint and a function a disable
  comment hides. The caller decides what a broken step means: for the emitter
  that is `RunFacts.failed`, for the opt-in pre-commit print a line saying so,
  and the commit goes on.
- **A sampled fixture.** The un-sampled construct is exactly the silent change
  the fixture exists to catch.

## How this was decided

- **2026-08**: locked as §§3–4 of
  [`docs/spec/complexity-on-the-trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/complexity-on-the-trend-layer.md),
  from the spike in [#196](https://github.com/mephistopheles4/stacks/issues/196),
  which measured `parseNote` at 12 and `asPrivate` at 11 but **did not record
  which ESLint version produced them**, the clearest argument for an exact pin.
  Implemented in [#201](https://github.com/mephistopheles4/stacks/issues/201),
  where both numbers reproduced on ESLint 10.9.0.
- **2026-12-28**: brought up to what holds now (STACKS-67). The tools are Oxlint
  and the SonarJS plugin since
  [ADR-0268](./0268-one-compiler-and-one-linter.md), the cap and its hash exist,
  and versions left the hash with ADR-0084. The reason for a maintained rule came
  from the deleted ADR-0066.
