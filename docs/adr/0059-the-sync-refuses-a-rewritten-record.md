# `trend:sync` refuses a rewritten record

The sync stores the tips of the `metrics` and `survivors` branches it last imported,
and **imports nothing when either one is no longer an ancestor of its branch**. The
page says so in its *Sync problem* tile, naming the branch, and goes on showing what
the last good sync brought. It stays that way until `pnpm trend:sync --rebuild`, which
forgets both tips and accepts the branches as they now stand.

**Tamper-evident, and explicitly not tamper-proof.** Nothing here can prevent a
force-push to an unprotected branch. What this buys is that the **next sync
notices**, within six hours while Docker runs, and while the store still holds what was there before.

## Why it is worth a refusal

**Once any mutation floor is armed, the branch's history *is* its calibration
evidence.** Rewrite it and every armed floor becomes a number nobody can
re-derive — which is worse than an unarmed floor, because it is
*indistinguishable from a good one*. A store that silently followed the rewrite
would destroy the only local copy of the evidence at the same moment.

**The record is durable, never immutable**
([ADR-0055](./0055-ci-writes-a-durable-record.md)): the branch is unprotected and
force-pushable by construction, and append-only is a convention enforced by
nothing. This is the first thing in the design that can *detect* the convention
being broken.

## What it costs

- **A legitimate rewrite now needs a flag.** Deliberate: `--rebuild` reads in
  shell history as what it is, and the message says to establish what happened
  before running it. A rewritten record is not a sync problem.
- **A tip the sync's clone does not have counts as rewritten.** The clone fetches
  both branches whole, so the commit can only be missing because the branch no longer
  leads to it. A deleted clone or volume does not get around the check either: the
  tips are kept in `.trend/state.json`, outside both.
- **A damaged `.trend/state.json` stops the sync too**, because without it nobody can
  say whether a history was replaced. `--rebuild` is the way past that as well.
- **It says nothing about a record edited in place before it was ever fetched.**
  This compares two tips; it does not verify content.

## How this was decided

[`docs/spec/trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/trend-layer.md) §8 recorded the mechanism as
a **candidate and not adopted**, so the next reader would not re-derive it, and
left the choice to the implementation session in as many words: *"adopting it is
the implementation session's call, not this spec's."*

Adopted while building [#158](https://github.com/mephistopheles4/stacks/issues/158),
on cost: the tip is one field to keep and the check is one `merge-base --is-ancestor`. The
argument against — that a detection which cannot prevent anything is theatre —
loses to the calibration-evidence point above: the whole design is a record that
survives things, and *noticing* is the only move available to the reading end.

**Edited in place on 2026-12-28, for [STACKS-66](https://linear.app/mephistopheles4/issue/STACKS-66)**, when the
sync began to run by itself: the refusal moved onto the page, `survivors` joined
`metrics`, and a missing commit became a rewrite instead of a pass.
