# The staging resize chooses its encoder, and it is chosen per format

`publish.ts` writes every cover it re-encodes, the shelf's and the larger held copy
([ADR-0105](0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)) alike, with **quality 90, 4:4:4
chroma, mozjpeg** for a JPEG and `smartSubsample` for a WebP, and leaves a PNG
alone. Left to itself, `sharp` uses **quality 80 with
4:2:0 chroma subsampling**.

## The artifacts were ours

The owner reported that one cover "looks badly optimized with artifacts" and
asked for a replacement image. The source file was clean. The staged one was not.

4:2:0 stores colour at half resolution on both axes. That is the right default
for the thing JPEG was tuned on — a photograph — and the wrong one for what a
book cover actually is: hard-edged type over a large flat saturated field. The
reported cover is white serif on a saturated red, which is the worst case in the
format, and the staged copy fringed the letterforms pink. Side by side at
1:1 the difference is not subtle.

**Nothing had chosen those settings.** The resize was added for
[the mobile crash](../log/2026-08-01-the-mobile-crash-g15.md) and the whole
argument at the time was about *pixels* — 314 MB of decoded texture, and how
many of them a phone can hold. The encoder was whatever came with the call.

**It reaches every cover the build re-encodes, and no other**: one over
`MAX_COVER_EDGE`, and a smaller one that carries anything not on the list of what a
cover may hold
([ADR-0208](0208-a-published-cover-holds-only-listed-segments-and-chunks.md)). Any
other small cover is copied byte for byte.

## Quality 90, because this is the second generation

The vault already holds a provider's JPEG. Re-encoding a JPEG compounds its
existing artifacts rather than adding to a clean source, which is the argument
for spending here that would not apply to a first encode.

Measured when this was decided, it cost about 44 KB per re-encoded cover.
`TEXTURE_BUDGET_BYTES` cannot move, because it is counted in *decoded* pixels and
the dimensions are unchanged — the only cost is bytes on the wire, on a static
site.

## ⚠️ Per format, and that is the whole trap

`sharp`'s `.jpeg()` **sets** the output format; it does not merely configure it.
An unconditional call writes JPEG bytes to a `.png` filename — and every browser
sniffs the bytes and renders it, so nothing downstream would ever report it. The
fixture vault's oversized covers are all PNGs, so this is not hypothetical.

Two tests in `packages/core/src/publish.test.ts`, both observed red before the
fix and one of them written *for* the trap: a JPEG over the cap comes out 4:4:4,
and a PNG over the cap comes out a PNG.

## What was not done

**No cover was replaced.** The one the owner asked about was correct in the
vault the whole time, and swapping it would have papered over a defect affecting
every large cover.

## How this was decided

The owner's report, then a 1:1 comparison of the source, the staged file, and
three candidate encoder settings — kept out of the repo, since the finding is in
the numbers above and in the test.

**2026-12-28** — The page says which covers are re-encoded now: small ones with
unlisted content too, and the held copies (STACKS-67). It said a cover inside the
cap was always copied as it is, and that the fixture vault had one oversized cover.
