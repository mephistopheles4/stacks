# `docs/spec/` — the older specs

The specs written before specs became documents on their Linear issues: each
one's name, its link (a file in this folder, or the comment that holds it), its
state and its tier. A row here is what makes a spec that is a comment count.
[The tracker doc](../agents/issue-tracker.md#specs) says where a spec lives now.

They are being folded into the docs that say what holds now
([ADR-0224](../adr/0224-the-older-specs-fold-into-the-docs-that-say-what-holds-now.md)).
`git show 2681f61:docs/spec/<file>` prints one that has gone.

These parts have documents of their own, one on how the part works and one that
lists its numbered claims:

- Metadata merge, provider ids and covers: [design patterns](metadata-merge/02-design-patterns.md) and [claims](metadata-merge/04-claims.md)
- The picked-up book and its Thoughts: [design patterns](picked-up-book/02-design-patterns.md) and [claims](picked-up-book/04-claims.md)
- The room and the bookcase: [design patterns](room/02-design-patterns.md) and [claims](room/04-claims.md)

| Spec | Index | State | Tier |
| --- | --- | --- | --- |
| Ask the library — a chat drawer on the shelf | [`ask-the-library.md`](ask-the-library.md) | built, not deployed | standard + security pair |
| Ask the library: observability before launch | [`ask-observability.md`](ask-observability.md) | signed off, being built | standard + security pair |
| Optional Plausible on the shelf, switched on by an environment variable | [`optional-plausible.md`](optional-plausible.md) | built | standard + security pair |
| The attribution and privacy notices open in a modal over the shelf | [`notice-modals.md`](notice-modals.md) | built | standard |
