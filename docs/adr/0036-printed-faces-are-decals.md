# ADR-0036 — The printed faces are decals, not floats

**Status:** accepted
**Date:** 2026-08-06

## Context

Every printed face on a book — the cover artwork and the spine with its title —
is a `UNIT_PLANE` laid over the case's boards. Two surfaces at the same depth
z-fight, so from the first version the planes floated a constant `SKIN` (0.0012
world units, 0.03cm at shelf scale) in front of the board they print on.

That number bought the right thing and charged for it somewhere else. Face-on
you cannot see 0.03cm. Edge-on you cannot miss it: at the joint, where the
printed spine at `z = D/2 + SKIN` meets the printed cover at `x = T/2 + SKIN`,
the board's own front face shows in the gap between them — a hairline in
`boards` colour, `entry.colour × 0.82`, running the full height of every book.
Measured at `?solo`'s minimum distance it is four pixels wide. The owner circled
it on a **shelf** screenshot at the shelf's own `minDistance`, which is what
settled that it reads at all, after this file's author had claimed from a render
that it did not.

The same gap exists at every corner of every book for the same reason. The joint
is where it was noticed, not where it is.

## Decision

The printed planes sit **exactly on** the book's outside — a paperback's case, or the
paper jacket over a hardback's ([ADR-0008](./0008-book-geometry.md)) — `x = thickness / 2`,
`z = depth / 2` — and their materials carry

```ts
polygonOffset = true
polygonOffsetFactor = -1
polygonOffsetUnits = -2
```

so the depth test resolves the tie in the artwork's favour without the geometry
having to move. `factor` scales with the polygon's depth slope, so the bias
grows at exactly the grazing angles where the hairline showed; `units` is the
spec's minimum resolvable step, doubled for margin on the hardware this project
has history with.

The head cap is real volume rather than a decal and takes no offset of its own. It
rolls over the cloth case, so its foot lands on the case's spine, one sheet of
paper behind the printed one. That step is the jacket's top edge and is meant to
show. A cap in front of the printed spine would be a lip across the whole head.

## Consequences

No printed face stands off the surface it lies on.

⚠️ **Anything laid over a printed face must carry the same offset**, through
`onPrintedFace` in `cover-shade.ts`. The face's bias grows with its slope and a
plain lift does not, so without it the overlay flickers and then vanishes once
the shelf turns.

⚠️ **Nothing here reaches the shadow pass, and that is checked rather than
assumed.** three's `WebGLShadowMap.getDepthMaterial` copies `side`, `alphaTest`,
`map`, displacement and clipping — not `polygonOffset`. So decal and board write
the same depth into the shadow map, which is harmless because it is the *same*
depth; and the printed planes do not cast anyway.

⚠️ **The one change that breaks this is a depth or normal prepass.** SSAO and
its relatives render the scene through an override `MeshDepthMaterial` that
ignores per-material offset. Coplanar surfaces would then fight in the depth
*texture*, and every decal on every book would speckle along its edges. ADR-0034
put bloom behind a composer through an ordinary `RenderPass`, which is fine;
the next effect may not be.

## Alternatives rejected

**Widen the planes by `SKIN` so each overhangs the gap.** Closes the joint and
opens the same hairline at the fore-edge, where the cover would then overhang
the board instead. It moves the defect rather than removing it, and it cannot
close the head and tail edges at all.

**Shrink `SKIN`.** There is no value that is both large enough to beat depth
precision at the far end of a 100-unit frustum and small enough to be invisible
at `minDistance`. That is the trade `polygonOffset` exists to dissolve: it is a
bias in depth, not in space.

## How this was decided

- **2026-12-28** — **The rule for overlays is stated here**, and the measurement by the retired `smoke:render` went (STACKS-67).
- **2026-12-31** — **A hardback's faces lie on its jacket, and its head cap a sheet behind them**, now that the case is cloth with the jacket over it (STACKS-71).
