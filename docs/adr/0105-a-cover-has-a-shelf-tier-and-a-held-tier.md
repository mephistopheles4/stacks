# ADR-0105 — A cover has a shelf tier and a held tier

**Date:** 2026-10-09
**Status:** accepted; the held stage and its gates built in [#412](https://github.com/mephistopheles4/stacks/issues/412), the pickup's swap in [#413](https://github.com/mephistopheles4/stacks/issues/413)
**Issue:** [#377](https://github.com/mephistopheles4/stacks/issues/377)

## Decision

The 512 px cap of [ADR-0015](0015-cover-texture-budget.md) is the **shelf tier**. A
second, **held tier** exists for the one book in your hand.

| | Shelf tier | Held tier |
| --- | --- | --- |
| Cap | 512 px long edge (`MAX_COVER_EDGE`) | 1200 px long edge (`HELD_COVER_EDGE`) |
| Which books | every book with a cover | a book whose vault cover is larger than 512 px |
| When it uploads | before the first frame | on pickup, decoded off the main thread |
| Lifetime | the page | until put-down |
| Where it is staged | `covers/` | `held-covers/`, a sibling |
| How the page knows | `cover` | `heldCover`, absent when there is none |

- **The held copy comes from the vault file only.** A build never fetches a
  cover (invariant 1).
- **Every held copy is re-encoded through sharp**, even one already inside
  1200 px, because a cover the owner photographed can carry camera metadata,
  location included, and sharp drops it by default.
- **The inspector refuses a held file that holds anything not on the list of what
  a cover may hold** ([ADR-0208](0208-a-published-cover-holds-only-listed-segments-and-chunks.md)):
  EXIF, XMP, IPTC, PNG text, a Photoshop block, and any other unlisted content.
  `gate:public` and `deploy:site` both run it.
- **The inspector holds `heldCover` as it holds `cover`**: same-origin, one
  segment under `held-covers/`, and no file there that no book names. A
  revalidating `_headers` block keeps a cover taken down from lingering in
  browsers.
- **No held copy is made for a cover of 512 px or less**, the shelf stage's rule:
  never enlarge a small cover. None is made for a cover the build cannot read to
  its end, which gets no shelf copy either.
- **The shelf texture shows until the held copy has decoded**, then swaps in.
- **The held cover is a texture on the book, never an image in the page.** No held
  cover's path is written into the DOM.
- **The other covers stay resident during a pickup.**
- **A private book has no held copy in a public build**, and none is above the cap.
  A wishlist book's ships like any other
  ([ADR-0170](0170-private-is-the-only-control-on-a-wishlist-book.md)).

## Why 1200 px

#369 measured a 342×512 cover drawn 1192 device pixels tall on a phone at the
shipped pixel-ratio cap of 2: a 2.33× upscale, with small type visibly soft.
About 1200 px draws 1:1 there. A vault original of up to 2400 px is about 30 MB
decoded, which no budget counts.

## Why the other covers are not released

ADR-0015's own log found that the covers were not the cause of the mobile
crash, and [ADR-0090](0090-real-time-shadows-are-the-default.md) traced the later
context loss to shadow-map sampling. One held texture adds about 5 MB to the
shelf's covers. Building release now would answer a problem nothing is showing.

⚠️ **No check will say when that changes.** G15 (`cover-budget`) adds up the
fixture vault's covers only, and the real library's total isn't measured
([ADR-0015](0015-cover-texture-budget.md)).

## Why a sibling folder

G15 measures what lands in `covers/`, and would count every held copy against
the shelf's budget. `withLocalCovers` and the `orphan-cover` rule read that
folder too. A sibling touches none of them, and `pruneStaged` prunes each folder
on its own.

## Consequences

- A second published file per book with large art. When this was decided, `dist/`
  was estimated to grow by 10 MB, not measured.
- GPU memory for the held tier is one texture at any library size.
- A book whose vault cover is 512 px or less stays at shelf quality in the hand.
  `stacks covers --bigger` looks for larger art, asking about each
  ([ADR-0258](0258-a-hand-run-command-may-replace-a-cover.md)).

## How this was decided

- **2026-10-09** — #377 had a cover already inside 1200 px copied byte for byte. The
  spec's security review replaced that with a re-encode of every held copy.
- **2026-12-28** — **Brought up to date** (STACKS-67). The page held a wishlist
  book's copy back, named two kinds of metadata where the inspector refuses every
  unlisted one, described an enlarged-cover viewer that is gone, and waited for G15
  to go red before releasing the other covers, which the real library cannot cause.
