# `docs/spec/`: how five parts work now

These documents say what each part does today and why. They are not specs of a change: the spec of a
change is a [Linear document on its issue](../agents/issue-tracker.md#specs), and the pull request
that builds it brings these up to date.

| Part | What it covers | Documents |
| --- | --- | --- |
| Metadata merge | Which provider's answer each field of a book keeps, and what `enrich` may write | [patterns](metadata-merge/02-design-patterns.md) · [claims](metadata-merge/04-claims.md) |
| Picked-up book | Taking a book off the shelf, turning it, opening it and reading its pages | [patterns](picked-up-book/02-design-patterns.md) · [claims](picked-up-book/04-claims.md) |
| Room | The room around the bookcase, the bookcase's wood, the camera and the themes | [patterns](room/02-design-patterns.md) · [claims](room/04-claims.md) |
| Ask the library | The chat drawer, the Worker that answers, its limits and its logs | [patterns](ask-the-library/02-design-patterns.md) · [claims](ask-the-library/04-claims.md) |
| Site notices | The attribution and privacy notices, what providers are owed, and the optional visit counter | [patterns](site-notices/02-design-patterns.md) · [claims](site-notices/04-claims.md) |

## The two documents of a part

- `02-design-patterns.md` explains how the part works and the reasons a person changing it needs.
  A section with a decision record behind it links the record.
- `04-claims.md` lists what people rely on, and for each claim names the test that holds it or says
  that none does. A claim starts a line as `**C<n>.**`; cite it as `<part> C<n>`. It keeps its number
  for good, and a removed claim leaves a gap.

G29 (doc-links) checks that the links resolve and that each quoted test title exists. No gate compares
a claim with what the test does, so a claim can still go stale when its test changes.

The older specs of single changes were folded into these documents and the rest of `docs/`
([ADR-0224](../adr/0224-the-older-specs-fold-into-the-docs-that-say-what-holds-now.md)).
`git show 2681f61:docs/spec/<file>` prints one that was a file.
