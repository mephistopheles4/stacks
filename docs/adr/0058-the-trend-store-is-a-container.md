# The trend store is a pinned container the sync owns

`pnpm trend:sync` creates a `stacks-prometheus` container from a **pinned
`prom/prometheus` image** and a `stacks-sync` container that fills it. The sync's
image is built on the computer from Node, git and the `promtool` **copied out of that
same Prometheus image**. The two share a Docker volume, `stacks-trend`. **Docker is
therefore a requirement of the reading half**, and a `promtool` already on the PATH is
deliberately not used.

The record itself is unaffected: it is git, and
[ADR-0055](./0055-ci-writes-a-durable-record.md) owns that half. This record is
only about the store the record is replayed into.

## Why one image rather than whatever is installed

**`promtool` writes TSDB blocks and Prometheus reads them.** The two are one
program's halves, and a version disagreement between them does not announce
itself: the backfill exits 0, the blocks land, and the dashboard is empty. That
failure reads as *the sync did not work* when the sync worked perfectly — the
shape this whole layer exists to refuse, arriving in the layer's own plumbing.
Taking both from one pinned tag makes it unrepresentable rather than unlikely.

**Pinned, for the reason every other tool here is pinned.** A tag is mutable. A
store that changes under you is not a record of anything, and the calibration
window the ratchet's floors depend on is twenty runs long — long enough for an
image to move twice.

## What it costs, stated rather than discovered

- **Docker is required**, and a maintainer with a native Prometheus cannot point
  this at it. The alternative is two code paths, of which only one would ever be
  exercised here.
- **The store is never stopped, so new numbers take up to a minute to show.**
  Prometheus looks for new blocks once a minute. The sync builds its blocks in a
  folder beside the store and moves them in whole.
- **Prometheus must never merge blocks.** A round whose import fails keeps the old
  blocks, and it knows them by name; a merged block has a new name and would be
  deleted as a leftover. Prometheus merges blocks that share a moment even when its
  block sizes are pinned: measured, two such blocks were one after about a minute. So
  `--no-storage.tsdb.allow-overlapping-compaction` is set beside the pinned sizes.
- **The store lives in a Docker volume, not in the repository's folder.** Block files
  on a Windows folder are slow to write and to rename. Deleting the volume loses
  nothing: the next round rebuilds it from the branches and from `.trend/local/`.
- **Retention is set to ten years, explicitly.** Prometheus defaults to fifteen
  days, which would delete older history quietly, some hours after a sync that
  looked like it worked. A default that eats the artifact is worth one flag.

## What was considered

**A `promtool` on the PATH, with the container only for the server.** Rejected on
the version-skew argument above: it reintroduces exactly the disagreement the
single image removes, and buys only the ability to skip one `docker run`.

**A native Prometheus install, managed by hand.** Rejected because *"restart
Prometheus"* then means managing somebody's service manager from a pnpm script,
on three platforms.

## How this was decided

Implementing [#158](https://github.com/mephistopheles4/stacks/issues/158). The
spec ([`docs/spec/trend-layer.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/trend-layer.md) §1) names `promtool`
and a local Prometheus and does not say where either comes from; the environment
finding it rests on was itself measured against `prom/prometheus` in Docker
([`docs/progress.md`](https://github.com/mephistopheles4/stacks/blob/bd9a080/docs/progress.md)), which is what made the single-image
answer the obvious one to check first.

**Edited in place on 2026-12-28, for [STACKS-66](https://linear.app/mephistopheles4/issue/STACKS-66)**, when the
sync moved into a container of its own. Before that the command stopped the store for
every import and kept its files under `.trend/`.
