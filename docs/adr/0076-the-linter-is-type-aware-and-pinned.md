# ADR-0076 — The linter is type-aware, and every input to its verdict is pinned exact

**Date:** 2026-08-23
**Status:** accepted
**Decided on:** [#233](https://github.com/mephistopheles4/stacks/issues/233),
across a resolution and two amendments. Executed by
[#253](https://github.com/mephistopheles4/stacks/issues/253).

## Decision

`pnpm lint` is Oxlint with `"typeAware": true` in `.oxlintrc.json`: one rule set
over every `.ts` file, tests included. Two dev dependencies decide its verdict,
and both are **pinned exact**:

| Package | Why it is here |
| --- | --- |
| `oxlint` | The linter, and the rules that need only syntax. |
| `oxlint-tsgolint` | The rules that need types. It carries a TypeScript of its own, and its version names which. |

**Every type-aware verdict therefore depends on the TypeScript inside
`oxlint-tsgolint`**, not on the `typescript` package, and this record exists to
say that out loud rather than let it be discovered.

## Context — the dependencies are the small half

What earns a record is the type information. It is not a performance setting: it
is the difference between a linter that reads syntax and one that asks the
compiler what a value *is*. Every rule this repository actually wanted is on the
far side of that line. Measured over 188 files on `c8ba4ee` in August 2026, with
ESLint and typescript-eslint, whose rules `.oxlintrc.json` carries over:

| Rule set | Findings |
| --- | --- |
| `eslint:recommended` alone | 702, of which **632 are false** |
| `+ typescript-eslint` recommended, syntactic | 6 |
| `recommendedTypeChecked` | 75 |
| `recommendedTypeChecked`, tuned, plus opt-ins | **36** |
| `strictTypeChecked` | 267 |

Type-aware lint cost about 5.5 seconds more than syntactic lint then. With
Oxlint the whole run takes about a second
([`docs/commands.md`](../commands.md)).

⚠️ **The syntactic option is not a cheaper version of the same thing.** It found
**2** defects across 188 files. `no-floating-promises` exists only in the two
type-aware presets, and `switch-exhaustiveness-check` — the rule
[#233](https://github.com/mephistopheles4/stacks/issues/233) opened by naming —
is **in none of the five presets** and had to be turned on by hand. Choosing
syntactic would have been choosing not to adopt.

## The tension with ADR-0070, stated rather than left implicit

[ADR-0070](./0070-the-type-checker-stays-off-until-the-compiler-is-hashed.md)
refuses Stryker's type checker, and its reason is exactly the property this
record accepts:

> A one-line Dependabot bump of the compiler would then move every scope's score
> with **no hash change and nothing saying so**.

A type-aware lint verdict moves with the compiler in the same way. ADR-0070's
condition — the `typescript` version becoming a hashed ingredient — is **not
met**, and nothing here meets it. So the two documents would disagree if this
one did not explain why they do not.

**They govern different kinds of output, and that is the whole difference.**

- **A mutation score is a number compared against a stored floor.** Nobody reads
  it; a gate does. When it moves for a reason nothing recorded, the comparison is
  silently wrong and the refusal — or the failure to refuse — is invisible. The
  hash exists so that a moved input refuses the comparison instead of corrupting
  it.
- **A lint verdict is a list of file-and-line findings a person reads at merge.**
  When it moves for a reason nothing recorded, the pull request goes red with a
  message naming a file, a line and a rule. The cost is a session's work; it is
  never a wrong answer that looks right.

The failure ADR-0067 and ADR-0070 are both built against is *a number that
changed and nothing said so*. A linter cannot produce that failure, because its
output is not a number.

⚠️ **What this does not buy: the two upgrade hazards are not the same size, and
the smaller one is still real.** An `oxlint` or `oxlint-tsgolint` bump that
changes what a rule reports reddens an unchanged tree, on a pull request that has
nothing to do with it. That is why both packages are pinned exact — the same
reasoning as [ADR-0067](./0067-the-counters-inputs-are-pinned-exact.md). A bump
cannot add a rule in silence: `.oxlintrc.json` lists every rule by name.

⚠️ **And the reach of the pin is narrower than it looks.** `configHash` and
`fixtureHash` make the *counter's* inputs part of the record. **Nothing hashes
the linter's**, because a lint verdict never reaches the trend layer — there is
no row for it and there should not be. The pin is a lockfile promise, and a
lockfile promise is all it is.

## Why the rule set is tuned, and why that is not a weakening

Four rule options are set away from their defaults. Each was chosen against a
finding that named **deliberate, documented repository idiom and no defect**, and
the four together took the report from 75 findings to 36 without removing one
real finding:

- **`require-await` left out** — 37 of its 38 findings were async test helpers that
  await nothing. A helper is `async` because its callers await it.
- **`no-unused-vars` honouring `_`** — the repository already marks an
  intentionally unused binding that way; the rule honours the prefix only when
  told to.
- **`no-irregular-whitespace` with `skipRegExps`** — `FRONTMATTER_BLOCK` matches
  an optional U+FEFF byte-order mark on purpose, in the parser that enforces
  invariant 2 by construction.
- **`switch-exhaustiveness-check` accepting `default:`** — all three findings sat
  on a deliberate `default:` clause, one of them with a comment explaining why.

**A linter that flags the house style trains people to ignore it**, which is the
cost this avoids. The cost it accepts is the one G46's register entry records
under *weakening*: four options are four places a rule can be silently widened
later, and no gate reads a lint config.

## Consequences

- `pnpm lint` is documented in `AGENTS.md` and
  [`docs/commands.md`](../commands.md), and runs in the `style` job in
  `.github/workflows/gates.yml` — a job of its own beside `audit`, because a lint
  verdict cannot move with the Node version. It is in the `gates` aggregator's
  `needs:` list **and** in one of its `= "success"` assertions; a job missing
  from either is a red that merges anyway.
- The two complexity counters keep configs of their own,
  `oxlint.complexity.json` and `oxlint.cognitive.json`, each loaded by name with
  `--config`. So a lint rule added here moves no count.
- **The two rules that reproduce G6 (`site-core-imports`) are on, for the site
  package only.** `no-restricted-imports` and `no-import-type-side-effects`
  reproduce G6 on all four of its documented cases, and **only together**,
  because `no-restricted-imports` alone allows the inline `import { type X }`
  form G6 exists for. Neither is in any preset. G6 is kept beside them, and its
  row in [`docs/gates.md`](../gates.md) says why.
- **If this ever proves too noisy, the cheapest reversal is named and it is not
  loosening a rule.** *Skip test code* removed 52 of the 75 untuned findings at
  no cost to product code, and nothing in #233's box refuses it. It was declined
  on a judgement rather than on evidence: `gates/` is mostly test files, and it is
  the code that holds every other rule.

## How this was decided

- **2026-08-23**: decided on #233, for ESLint.
- **2026-12-24**: the tool became Oxlint
  ([ADR-0268](./0268-one-compiler-and-one-linter.md)). The rules, the tuned
  options and their reasons came over.
- **2026-12-28**: this page brought up to that change (STACKS-67).
