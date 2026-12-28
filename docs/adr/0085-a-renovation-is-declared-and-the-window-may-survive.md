# ADR-0085 — A renovation is declared, it is due at merge, and the window may survive it

**Date:** 2026-09-12
**Status:** accepted
**Ticket:** [#227](https://github.com/mephistopheles4/stacks/issues/227)

## Decision

Six choices, taken together as one configuration rather than one at a time.

1. **`renovations.json` is the home of record**, at the repository root beside
   the two floors files it explains. One dated entry per change, each naming the
   stamp, its new value, the reason, and the pull request.
2. **It covers all three stamps** — `configHash` and `fixtureHash` from
   `stryker.floors.json`, `duplicationHash` from `jscpd.floors.json` — and it is
   **keyed on the stamp, never on the file**.
3. **It also accepts a free entry**, `"stamp": "none"`, for a change a reader
   notices and no stamp records.
4. **A merge gate forces it.** [G57](../gates.md) compares each stamp on disk to
   the newest entry naming it. A stamp that moves without an entry is a red pull
   request.
5. **A marker reaches the trend page** as a Prometheus series, drawn by a Grafana
   annotation query provisioned from `grafana/`.
6. **A marker may preserve the calibration window**, per entry, through a
   required `preserves` field.

**The deploy is explicitly rejected as the enforcement point.** See below.

## Context

A **stamp** records the rule a number was produced under. When one moves, the
numbers either side of it are not comparable, so the calibration window restarts.
The stamp therefore *detects* a change and says nothing about **why** — a reader
of the trend page meets a step change and supplies their own story.

**The pattern was invisible until somebody asked.** Four windows restarted in
about three weeks. Every one was individually justified, and
`stryker.floors.json` recorded each as dated prose in its own `$comment`. Nothing
summed them, and dated prose marks the **file** rather than the series.

**A version bump no longer moves `fixtureHash`** since
[#342](https://github.com/mephistopheles4/stacks/pull/342) took the installed
versions out of that digest
([ADR-0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md)). Extra lint
rules, markdownlint and Prettier move no count either.

⚠️ **That is true of two stamps and false of the third.** `duplicationHashOf`
digests `inputs.jscpdVersion` — the version **as installed** — because a clone
detector's own version decides what a clone is, which is a different claim from a
linter's version deciding what a branch is. So a jscpd bump still moves
`duplicationHash`, as [#339](https://github.com/mephistopheles4/stacks/pull/339)
did. Two of the three triggers are human-caused; the third is a bot.

**The consequence is stated rather than discovered.** A jscpd Dependabot pull
request reddens **G47 and G57 together**, and a bot can re-derive neither stamp nor
reason. It is accepted rather than answered, on a measurement: **G47 already
reddened that pull request**, so the human was already required and this adds a
second red to a build that was not going to merge itself. #328 and #339 are both
that case, and both were handled by a person in minutes.

## Why a merge gate, and not the deploy

[#227](https://github.com/mephistopheles4/stacks/issues/227)'s fourth question
warns that a marker must not become an override flag by the back door, and
[ADR-0061](./0061-the-mutation-floor-refuses-deploy.md) and
[ADR-0068](./0068-the-complexity-cap-only-falls.md) provide none on purpose.

⚠️ **That warning binds hardest in exactly the configuration chosen here.** A
deploy refusal cleared by writing a sentence is tolerable while the marker only
*explains* a restart: the floor refusal is untouched, and the reason is the only
thing supplied. It stops being tolerable once a marker can **preserve** the
window, because then the sentence changes what the floor is derived from. A
written sentence would move a number that gates the deploy. That is the flag both
records decline, arriving through a door neither of them named.

The gate also acts **first** rather than last. A deploy refusal arrives with a
release in hand, which this repository has paid for once already: a stale stamp
blocked a deploy for two days ([#292](https://github.com/mephistopheles4/stacks/issues/292)).
G57 reads the disk and needs no metrics record, which is what lets it run at
merge — [G56](../gates.md)'s footing exactly.

## The gate watches the reason, not `fixtureHash`'s value

G57 answers one question: does a detected change with no declared reason refuse?
**Yes, at merge, about the reason.** `fixtureHash`'s **value** stays unwatched at
merge, because re-deriving it needs a full counting run, which a merge check will
not do ([ADR-0079](./0079-the-floors-stamp-is-compared-at-merge.md)).

## Why the free entry is not a hole

`renovations.json` accepts `"stamp": "none"` for a change no stamp records.
**Nothing can force such an entry**, because forcing means a comparison and there
is no stamp to compare against. That is a property of the class rather than a gap
in the gate, and it is stated in three places — the file, the gate's header, and
here — rather than left to be discovered.

⚠️ **A morphological box is what found this.** *Any declared event* was drawn as a
peer of the three stamps in a row called *what a marker covers*. Read against the
three forcing mechanisms, it conflicted with **all** of them, for one reason each
time. A cell that nothing can ever force is not a peer of cells that can: the row
was two dimensions wearing one, and it split into *what must carry a marker* and
*what else the file accepts*.

## Why `preserves` is required and never defaulted

`preserves` says whether the calibration window survives a change. It is required
on every stamp entry and has no default.

**A default would let *nobody decided* read as a decision.** `false` is the
conservative value, and the failure it invites is not a wrong number — it is a
field nobody thought about reading as a field somebody answered. This is
`private:`'s fail-closed reasoning applied to a different question: the safe value
is still stated rather than fallen into.

⚠️ **`true` is a claim about a measurement.** It says runs counted under the
previous value still count, so it is for a change whose counts were measured
unchanged. The three entries seeded when the file landed were `false` for that
reason: the measurement at hand had been taken to prove a stamp need not move, not
to prove that two windows may be joined.

## Alternatives considered

- **A label on the CI run record.** Declined: CI writes the record to an orphan
  branch *after* the merge, so no merge gate can read it, and a restamp writes no
  run record. It would also date the marker at the run rather than at the change.
- **Dated prose in each floors file, as it was done before.** Declined: prose
  carries no field a gate can compare, no date a series can plot, and it marks the
  file rather than the series.
- **An annotation typed into Grafana.** Declined: nothing in the repository can
  read Grafana's store, so no gate, command or deploy could check it, and
  [ADR-0062](./0062-the-dashboard-is-provisioned-from-the-repo.md) exists to keep
  the page a diff somebody reviews rather than a state on one machine.
- **A text panel listing renovations.** Declined: it does not sit on the time
  axis, so a reader still matches dates by eye against four timeseries panels.
- **The restamp command demands a reason and writes the entry.** Not declined —
  **deferred, and it is the cheaper half of the same idea.** It was the first
  recommendation here. ⚠️ **Measured against it:** `pnpm mutation:stamp` writes
  `configHash` only, deliberately, and `fixtureHash` and `duplicationHash` have no
  writing command at all — both were hand-copied on #342. So the command route
  costs a writer for two more stamps before it forces anything, and it only ever
  forces the stamp somebody remembers to restamp. A gate catches all three
  whatever route moved them.
- **Rebasing each cap by a declared amount** so history stays one series.
  Declined: it needs a measured delta per scope, and a typo in that number lowers
  a cap with nothing saying so.

## Consequences

- **G57 was green on the commit that landed it**, because three entries were seeded
  carrying the three values then on disk. Observed red three ways first.
- **Every stamp change now costs a sentence.** That is the intended friction, and
  it is smaller than the two-day deploy block the same machinery has already
  caused once.
- ⚠️ **The gate asserts that a reason exists and never that it is any good.** The
  entry is prose, read by a person and by nothing else. This is the relationship
  G41 has to the quality of a register entry, and it is a real limit rather than
  an oversight.
- ⚠️ **The free-entry class decays quietly.** Nobody is obliged to write one, so
  it rots into an empty section with no red anywhere. The only signal is a reader
  meeting a step change the record does not explain — which is the original
  complaint, surviving in the one corner no gate can reach.
- **`preserves` is in use.** The first `true` to join a window is the 2026-10-09
  `configHash` entry, corrected in place on 2026-10-17 on the owner's decision
  ([#464](https://github.com/mephistopheles4/stacks/issues/464)): both files whose
  exclusions moved the stamp were created in the same commit, and a Stryker run on
  the newest tree under the previous value scored the same mutants, mutant for
  mutant, under both configurations. The measurement is in the entry's `reason` and
  in
  [`docs/spec/a-full-window-read.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/a-full-window-read.md) §S6.
- ⚠️ **Preservation reaches two of the three stamps, because the third has no
  window yet.** `calibration` and `capCalibration` consume `configHash` and
  `fixtureHash`. The six duplication caps exist in `jscpd.floors.json`, all
  `unarmed`, and nothing computes a window for them. So `preserves` on a
  `duplicationHash` entry is **required by the parser and read by nothing**, and a
  `true` there does nothing at all. Uniformity was chosen over a special case: a
  field required on two stamps and forbidden on the third is a rule nobody
  remembers, and the entry is still the honest record of a decision somebody made.
  **Whoever builds that window wires `acceptedValues(…, 'duplicationHash', …)` into
  it**, and this bullet plus the note in `renovations.json` are what say so —
  nothing reddens to remind them, which is the cost.

## How this was decided

- **2026-12-28** — The page said `preserves` was unused, with a box below it saying
  otherwise, and that the duplication caps were unbuilt. It now says what is there.
  A section on what this did to ADR-0079 without editing it is cut to the one point
  that holds (STACKS-67).
