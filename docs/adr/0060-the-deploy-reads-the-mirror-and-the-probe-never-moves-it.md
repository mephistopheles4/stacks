# The deploy reads what the last sync imported, and the probe never moves it

`pnpm deploy:site`'s staleness check judges the `metrics` branch **at the commit the
last sync imported**. That commit is the `tip` in the main checkout's
`.trend/state.json`, and the check parses the record files at it out of the local
object store. It reaches no network on the happy path.

**When the refusal fires it spends exactly one anonymous fetch, into a ref of its
own.** `refs/remotes/origin/metrics-probe` answers *"does the branch have rows I have
not imported?"* without changing the answer to *"is my store stale?"*.

## Why the imported commit is what "the local store" means

The question is whether the trend page has seen the record. The store is a Prometheus
database inside a container, and reading it would need it running. `state.json` says
what is in it: `pnpm trend:sync` writes the tip there only after its import succeeded.

A stale commit means either *you have not synced* or *CI stopped writing*: one symptom,
opposite fixes. The fetch exists to tell them apart.

## Why the probe has a ref of its own

The refusal must not clear itself by being hit twice, or the first thing it teaches is
how to get past it. The probe can't reach the imported commit, so that holds whatever
it fetches. The separate ref keeps a deploy from moving a branch this checkout tracks.
Naming a refspec is not enough for that, because git also updates the branch a fetched
ref normally lands on; `--refmap=`, an empty refmap, stops it.

`gates/metrics-freshness.test.ts` runs the refusal twice and compares the ref.

## What it costs

- **A second remote-tracking ref that nothing prunes.** One ref, updated only on
  the refusal path, holding objects a sync would fetch anyway.
- **A deploy from a linked worktree judges the main checkout's store.** A sync run from
  a worktree fills that worktree's own `.trend/` and does not clear the refusal.
- **The check trusts `.trend/state.json`,** one person's own file on their own computer.
- **It says nothing about a record edited in place on the branch.** Same
  limitation as [ADR-0059](./0059-the-sync-refuses-a-rewritten-record.md): tips
  and filenames are compared, content is not.

## How this was decided

The spec left *where the deploy reads from* to the implementation session, naming
only the property it had to preserve — one piece of code knowing where the record
lives. Chosen while building [#161](https://github.com/mephistopheles4/stacks/issues/161)
on the second point above: the self-clearing refusal was found by asking what the
second run of a failing deploy would do, and it is not a defect a test would have
reported, because every test would have passed.

**Edited on 2026-12-28 ([STACKS-66](https://linear.app/mephistopheles4/issue/STACKS-66)):** the check reads what
was imported, where it read the branch as this machine last fetched it.
