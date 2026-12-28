# The deploy reads what the sync imported, and the probe never moves it

`pnpm deploy:site`'s staleness check judges the `metrics` branch **at the commit the
last good sync imported**. That commit is the `tip` in the main checkout's
`.trend/state.json`, and the check parses the record files at it out of git.

**When the refusal fires it spends one anonymous fetch, into a ref of its own.**
`refs/remotes/origin/metrics-probe` answers *"does the branch have rows I have not
imported?"* without changing the answer to *"is my store stale?"*.

## Why the imported commit is what "the local store" means

The question is whether the dashboard has seen the record. The store is a Prometheus
database inside a Docker volume, and reading it would need it running.
`.trend/state.json` says what is in it, and only a good import moves its `tip`.

⚠️ **A remote-tracking ref cannot answer this.** `refs/remotes/origin/metrics` moves
on any `git fetch`, with nothing imported, so a check that reads it passes on records
the dashboard has never shown.

A stale commit means either *the sync has stopped* or *CI stopped writing*: one
symptom, opposite fixes. The fetch exists to tell them apart.

## Why the probe has a ref of its own

The refusal must not clear itself by being hit twice, or the first thing it teaches is
how to get past it. The imported commit is out of the probe's reach, so that holds
whatever the probe fetches. The separate ref keeps a deploy from moving a branch the
checkout tracks. Naming a refspec is not enough for that, because git also updates the
branch a fetched ref normally lands on; `--refmap=`, an empty refmap, stops it.

`gates/metrics-freshness.test.ts` runs the refusal twice, and again after a plain
`git fetch`.

## What it costs

- **A second remote-tracking ref that nothing prunes.** One ref, updated only by the
  deploy, holding objects a later fetch would bring anyway.
- **A deploy may fetch once before it judges.** The sync fetches in a clone of its own,
  so this checkout can lack the imported commit. The deploy then makes the same
  anonymous fetch to get it. With no internet and no commit, it says there is no record.
- **The check trusts `.trend/state.json`.** A hand edit there can make a stale store
  look fresh. It is one person's own file on their own computer.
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

**Edited in place on 2026-12-28, for [STACKS-66](https://linear.app/mephistopheles4/issue/STACKS-66)**, when the
sync began to run by itself in a clone of its own. Until then the check read
`refs/remotes/origin/metrics`, which only the sync was meant to move.
