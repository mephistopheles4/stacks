# The complexity cap only falls, and a record counted under another rule is refused

`complexity-max`, `complexity-mass-over-10` and `cognitive-max` get **per-scope
caps** in `stryker.floors.json` — the mutation ratchet mirrored, because for these
series the bad direction is up. Why `cognitive-max` is the only cognitive one is
[ADR-0073](./0073-cognitive-complexity-is-published-beside-cyclomatic.md).

> **Cap for a scope = the highest value observed for that scope across its
> calibration window, applied once, at arming.** After arming it moves **down
> only, by hand**.

An armed cap that a scope exceeds **refuses `pnpm deploy:site`**, and no flag
clears it. Two refusals ship beside it: a declared scope carrying no cap entry
for a capped series, and a record counted under a different counting rule from
the one the caps were derived under. When a cap has been slack for a whole window,
the deploy print and the trend page ask for a tighter one
([ADR-0111](./0111-the-ratchet-asks-to-tighten-in-a-print.md)).

**It ships with every cap `unarmed`**, so today it refuses nothing. Arming is a
human judgement, per scope, after that scope's window fills — there is no moment
at which *the caps* become armed, and none at which one arms itself. Every entry
is its own decision, by hand.

`complexity-functions` and `complexity-mass` are **not** capped. They grow with
the codebase legitimately, and a cap on either would refuse a feature.

## Why a cap and not a ceiling, in the owner's terms

From [#198](https://github.com/mephistopheles4/stacks/issues/198): *experimenting
a lot, and raising the floor slowly.*

**A cap derived from the repo's own history asks nothing until the repo has shown
what it can hold. A ceiling picked from a blog post asks on day one and is gamed
by lunchtime.** That is the whole of it. A per-function ceiling red on a pull
request was refused for two further reasons the prototype measured: *"refactor
this function"* is not a finite diff, which fails Clause A; and a mechanical
split clears a ceiling without removing a single branch, so the check buys a
rename rather than a simplification.

A pre-commit hook that refuses was refused too. `--no-verify` makes a blocking
hook a gate anyone can skip — a check claiming coverage it does not have.

Clause A is met the way the mutation floor meets it: the remedy is **bring the
function back under the cap, or write the notes entry**. And the refusal lands in
front of a person, because `deploy:site` is human-invoked.

## Raising a cap is a lowering, and costs a notes entry

This is the point most likely to be read as a formality, so it is stated as a
rule rather than as an aspiration: **`notes` is append-only, one line per
raising, never cleared.**

A bare number going 12 to 17 is a diff that says nothing about why. The
justification belongs next to the permission, permanently, where whoever next
opens the file reads it. Nothing enforces this — the file makes an omission
visible, it does not make it impossible, exactly as
[ADR-0061](./0061-the-mutation-floor-refuses-deploy.md) says of the floor's own
notes.

## The fixture hash, and why it is required rather than optional

`stryker.floors.json` carries a top-level `fixtureHash` beside `configHash`, and
the floors reader **requires** it.

**An upgrade that counts one more construct raises every count with no branch
written.** Without the stamp, that upgrade would breach every armed cap at once
and read as a regression nobody caused — and the deploy would report it as one. So
a record counted under a different rule is **refused rather than compared**, naming
both hashes, and nothing else is compared until they agree.

Canonical inputs, in this order: the **resolved** options of the cyclomatic rule
and of the cognitive one, then the expected totals of the two inventory fixtures.
Hashed positionally, so swapping the two inventories is a different hash. **No tool
version is an input**: an upgrade that counts the same moves nothing, and one that
counts differently turns an inventory red first
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)).

Two judgements inside that are worth recording:

- **Severity is excluded from the options.** At `max: 0` every function reports
  whether the rule says `warn` or `error`, so severity cannot move a count —
  and hashing it would refuse every record across a `warn` → `error` edit whose
  numbers were identical either side. This is `SCORE_NEUTRAL_OPTIONS` applied to
  a different config: hash what changes the number, and nothing else.
- **The options are read back off the config Oxlint actually resolved**, never
  kept as a second literal. A copy in TypeScript is the one input the hash cannot
  see.

⚠️ **`MCCABE_CUT` is deliberately not an input, and the gap it leaves is closed
elsewhere.** It decides what `complexity-mass-over-10` means, but the canonical
list is the four above and a fifth would change a contract two implementations
are meant to agree on. The inventory fixture cannot see it either — its only
over-the-cut function scores 13, so a cut of 10, 11 or 12 produces identical
expected totals and an identical hash while every real count moves.

What closes it is the **series name**, asserted against the constant: change the
cut and the assertion is red, or the series is renamed and G36 catches the
missing Trends row. Cheaper than a fifth hash input, and it makes the
relationship between the name and the number structural rather than a
convention.

## The cap window is the floor's window

**CI nightlies only, ten distinct trees across consecutive healthy runs, no gap
over three days** — the floor's own rule
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)), walked by
the same `streakOf` so that "the same window" is structural rather than a claim in
a comment. A changed counting rule restarts it, unless the change is declared to
preserve it
([ADR-0085](./0085-a-renovation-is-declared-and-the-window-may-survive.md)).

⚠️ **Merges stay out because nothing has decided otherwise, and for no stronger
reason.** The counts are emitted on merges too, and this page first argued against
counting them: twenty merges can span two days where twenty nightlies span three
weeks, so the maximum would cover less history and the cap would come out tighter.
That is sound while each **build** is a sample. The window counts **trees**, and
twenty merges are twenty different trees.

The record still carries counts on both events, and the print block still reads
them per merge. That is about what is *measured and displayed*, never about which
runs a cap is *derived* from.

**The comparison and the window read different rows, on purpose.** A cap is
derived from nightlies and then applied to whatever ran last, including a merge
— see `countedIn`. The cap is a stable historical bound; any run that exceeds it
is the event worth refusing on, whichever half of the workflow produced it.

## What it costs

- ⚠️ **A legitimate refactor can stop a deploy, and this is not softened.** It is
  [ADR-0061](./0061-the-mutation-floor-refuses-deploy.md)'s cost, inherited whole,
  along with its answer: the way past is a committed raising with a notes line,
  visible in a pull request, because deploy runs from `main`.
- **The disarmed period is indefinite by design, and the print is what ends
  it.** The cap lands early — before anything can be armed — precisely so the
  countdown is visible for the whole window, converting *indefinite* from a
  silence into a dated question asked of the one person who can answer it.
- **A cap can be raised to make a refusal go away.** The date on each entry is
  the only guard against typing `unarmed` instead, and it prints on the line
  where the temptation is.

## Status

Accepted. Every cap is `unarmed`, so nothing is refused today.

Spec: [`docs/spec/complexity-on-the-trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/complexity-on-the-trend-layer.md) §4
and §9 step 4. Issue:
[#204](https://github.com/mephistopheles4/stacks/issues/204).

## How this was decided

- **2026-12-28** — Brought up to date with what later decisions did to it: a third
  capped series, no versions in the hash, a window of ten trees, and a print that
  asks for a tighter cap (STACKS-67). An early draft counted merges in the
  window on the claim that more samples can only raise a cap; that is false for a
  window bounded by runs.
