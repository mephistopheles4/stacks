# A book is a case wrapped round a page block, not one painted box

Each book is two boards plus a spine strip enclosing a smaller block of paper, recessed on a hardback at head, tail and fore-edge by the binder's *square*. A paperback has no square, and a thin card in place of boards. A hardback's case is cloth, and a paper jacket is wrapped round it, taken out of the book's size and not added to it ([`book-jacket.ts`](../../packages/site/src/shelf/book-jacket.ts)). The printed cover and spine are planes laid exactly on the jacket, or on a paperback's boards, which win the depth tie by a polygon offset ([ADR-0036](0036-printed-faces-are-decals.md)), rather than faces of them.

A single box has to answer for the cover, the spine, the boards and the page edges with one set of faces — which is why the top and bottom of every book came out spine-coloured. Each part is its own object and its own draw call: a paperback is 6 parts and a hardback 11, with two board tops, a head cap and a jacket of two, because the front of the jacket swings with the front board. At the shipped 60% paperback that is about 1600 for 200 books. `InstancedMesh` stays rejected, because per-book covers would force a texture atlas.

## How this was decided

*The entries of July and August 2026 come from the Decision Log this repository kept then, newest last.*

- **2026-07-31** — **One mesh per book, not InstancedMesh.** CLAUDE.md says measure before optimising: the library renders fine, and InstancedMesh would force a texture atlas for per-book covers. Revisit at the 200-book performance target, with a measurement. *(Superseded below: a book is now a small group of parts. InstancedMesh is still rejected, for the same reason.)*

- **2026-07-31** — **A book is a case wrapped round a page block, not one painted box.** Superseding the entry above. A single box has to answer for the cover, the spine, the boards *and* the page edges with one set of faces, which is why the top and bottom of every book came out spine-coloured — the owner spotted it. A real hardback is two boards plus a spine strip enclosing a smaller block of paper, recessed at head, tail and fore-edge by the binder's *square*. That is now the geometry: `BOARD` 0.011 and `SQUARE` 0.013 world units, ≈2.5mm and ≈3mm at the shelf's 1 unit ≈ 24cm. So the top of a book reads as paper with a thin rim of cover, and the cover stands proud of the pages.

- **2026-07-31** — **Draw calls are unchanged by that; object count is not.** `BoxGeometry` emits one draw call per *face group*, so the old six-material box already cost six draws — exactly what the six single-material parts cost now. What did change is per-object work: matrix updates and frustum culling go 1 → 6 per book, so the 200-book target is ~1200 objects rather than ~200. That is the number the measurement deferred above should now look at first.

- **2026-07-31** — **The cover and the spine are planes of their own**, not faces of their boards. Costs nothing extra given the per-group draw call, and lets each printed face be exactly the size of its own artwork — a face-out cover keeps its true aspect instead of inheriting the board's.

- **2026-07-31** — **The picker raycasts recursively and every part of a book is registered against it**, so a click on the pages or a board does what a click on the spine does. Both halves are needed: with one missing, clicks return `undefined` and nothing errors.

- **2026-12-28** — **The head describes both bindings and today's part counts**, and the printed faces lie on their boards (STACKS-67).

- **2026-12-31** — **A hardback wears a paper jacket over a cloth case**, which takes it from 9 parts to 11 (STACKS-71). The cloth's colour is [ADR-0299](0299-a-hardbacks-cloth-is-worked-out-at-build-time.md).
