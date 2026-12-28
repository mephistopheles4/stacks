# ADR-0111 — The ratchet asks to tighten, in the deploy print and on the trend page

**Date:** 2026-10-17
**Status:** accepted, built in [#322](https://github.com/mephistopheles4/stacks/issues/322)
**Issue:** [#322](https://github.com/mephistopheles4/stacks/issues/322)
**Spec:** [`docs/spec/the-ratchet-tightens.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/the-ratchet-tightens.md)

## Decision

When an armed bound has been slack for a full calibration window, the
`pnpm deploy:site` print says so: one line beside that bound naming the tighter
value and how long it has been available. A mutation floor is **tightenable**
when its window's lowest score beats it by at least one mutant; a complexity cap
is tightenable when its window's highest count is at least one below it.

**Nothing is named while the current reading is worse than the value it would
name**: a cap whose current count is above the window's highest, or a floor whose
current score is under the window's lowest. A reading equal to the value still
asks. A cap's current count comes from the newest counted run, often a merge run,
while the window reads nightlies alone, so without this the print could name a cap
that refuses the very next deploy. Floors cannot hit it today, since a merge run
carries no score, so it is guarded rather than observed there.

**The trend page carries the same asks.** `pnpm trend:sync` writes them as a local
`-ratchet.prom` row, only when they change, and the page's last panel reads the
newest row. `askTightenings` in `scripts/lib/floors.ts` answers for both the print
and the sync, over the same reads in `scripts/lib/ratchet-inputs.ts`, so neither
the window walk nor its inputs exist twice.

**The ask does nothing else**, in either place. It edits no bound, opens no issue
and no pull request, refuses nothing and escalates nothing. Every bound still moves
by hand, in a pull request, and a tightening needs no `notes` line, while a
loosening still does. Every bound is `unarmed` today, so nothing asks yet.

## Why

The ratchet's mechanical half ran once: arming derives a bound from history, and
nothing afterwards read that history again in the tightening direction.
[ADR-0061](0061-the-mutation-floor-refuses-deploy.md) recorded the result as an
accepted risk — *the floor will probably never be raised*, and the piece looks
armed and does nothing — and #322 is the owner declining to keep accepting it: the
ratchet exists to raise the floor *"with something that is deterministic and
mechanical"*.

**The rule adds no number.** It is the arming rule run again, in one direction
only: the same window, the same distinct-tree count, the same stamp,
preservation and gap rules, walked by the same code. The margin is the smallest
change a test or a refactor can make — one mutant, one count — rather than a
figure chosen now, because nobody has measured the churn a chosen margin would have
to absorb. And because the rule was fixed before any bound was armed, it cannot be
chosen after watching the numbers, which is the gameability #322's first decision
names.

**Re-deriving a bound is still a lowering.** The arming rule run again would
produce a *looser* bound after a regression, which is why it initialises a bound
and does not maintain one. This record runs it again in the tightening direction
only, and only to ask. A looser window never prints anything.

## What was rejected

- **Never asking, which was the rule before this.** The accepted risk stays, and the
  ratchet stays silent after arming.
- **A nightly that opens an issue.** It reaches the owner without a deploy, and
  a closed issue would record a decline for free. It was tried in the
  decision box and dropped: it files something, and the ratchet escalates never and
  files nothing. ADR-0061 already rejected an auto-opened pull request as *a job
  acting on a metric movement*; an auto-opened issue is the same kind of act.
- **A margin chosen in the spec**, in points or counts. One number cannot serve
  a percentage and a count, and either figure would be invented.
- **The newest reading alone.** A value named from one sample is a bound derived
  from one sample, which is forbidden for arming.
- **A line that names no value.** The armable line already names one, and a
  person would recompute what the tool knows.
- **A decline recorded in `notes`, or a dated snooze.** A note costs a pull
  request per decline, which pushes toward accepting the value unread; a snooze
  is a second value somebody can type to make a prompt go away, the weakness
  `unarmed` already has.

## What it costs

- ⚠️ **You only see it when you deploy or sync.** Both are run by hand.
- ⚠️ **The line can be ignored forever.** The printed age makes a long
  ignore visible; it does not make it impossible. That is the same answer
  `unarmed` gets.
- ⚠️ **The `armable` line has no such guard.** It names a cap from the nightly window
  alone, so the newest merge run may already be over it. Check the current count
  before arming.
- **The named value invites acceptance unread.** It is what the arming rule
  would produce, so accepting it unread lands the bound the window supports and
  no tighter — but nothing checks that anyone looked.
- **The age can overstate.** It walks back against today's bound, and the
  record does not say when a bound last moved, so a run of slack that began
  before the last tightening is counted whole.

## How this was decided

- **2026-10-17** — During the build the print was found able to name a cap that the
  next deploy would refuse, and the owner chose that it names nothing then. The spec
  (§S4) said otherwise and was left as it was.
- **2026-10-24** — The asks reached the trend page
  ([#463](https://github.com/mephistopheles4/stacks/issues/463)).
- **2026-12-28** — Those two changes sat below the decision as amendments, while the
  title and the decision still said the opposite. They are folded in, and the title
  is corrected (STACKS-67).
