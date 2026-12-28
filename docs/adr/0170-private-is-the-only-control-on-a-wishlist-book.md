# ADR-0170 — `private` is the only control: a wishlist book publishes unless it is private

**Date:** 2026-11-16
**Status:** accepted, built in [#603](https://github.com/mephistopheles4/stacks/issues/603)
**Issue:** [#603](https://github.com/mephistopheles4/stacks/issues/603), ticket T4 of the room spec ([#593](https://github.com/mephistopheles4/stacks/issues/593))

## Decision

1. **A public build publishes a wishlist book unless it is `private`.** Its `library.json` entry,
   its cover and held cover under the same caps, its `## Thoughts` through the same extractor, and
   its place in Ask the library, as any other book's. `private` still fails closed
   ([ADR-0010](0010-private-fails-closed.md)), so `private: yes` withholds a book from every one of
   those. A wishlist book stays off the main bookcase, and `?shelf` does not draw it.
2. **One predicate decides it.** `isPublishable` in `packages/core/src/publish.ts` asks only
   `private`. The inspector's `private-book` rule holds a private wishlist book as it holds any
   other. The Ask Worker does not take `status: wishlist` as the sign of a local build, and
   refuses a library carrying `sourcePath` or `private`.
3. **No cover ships with what a camera wrote in it**, wishlist book or not. The stage re-encodes a
   cover that carries anything unlisted, or stages none
   ([ADR-0208](0208-a-published-cover-holds-only-listed-segments-and-chunks.md)). The inspector's
   `cover-metadata` rule reads `covers/` for the same list, as `held-metadata` reads
   `held-covers/`, so it refuses a deploy only if the stage has regressed.
4. **The wishlist fixture ships.** `The Quiet Protocol` carries a ship phrase of its own inside
   `## Thoughts` and the canary below the section, so G2 and `gate:public` prove a wishlist book's
   notes publish and its body does not.

## Why

The owner decided it: what they mean to read is theirs to publish or not, book by book, and the
floor stacks in the room are drawn from it. One control is simpler than two, and `private` already
fails closed. The old rule held a book back for being unowned, which the owner no longer wants.

## What it costs

- **A deployed copy stays until it is taken down.** Marking a book private later takes it off the
  next deployment only. Every earlier version of the site Worker, and the old Pages project's
  deployments, keep its cover and held copy at their own addresses
  ([`docs/commands.md`](../commands.md) says how to take one down).
- **The list of what the owner means to read is public**, for every wishlist book not marked
  private. That is the trade-off the spec names: what the site reveals against the stacks reading
  as real.

## How this was decided

- **2026-11-16** — The owner's decision, on #603.
- **2026-12-28** — **The finished steps left this page** (STACKS-67): the order of the first deploy,
  and a one-off list of newly published wishlist books, removed on 2026-12-25 after that deploy.
  Point 3 said a cover within the shelf cap is copied as it is and that a deploy stops on one with
  photo metadata; ADR-0208 changed the stage so that such a cover is cleaned instead.
