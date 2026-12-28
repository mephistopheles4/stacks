# ADR-0162 — The rooms directory is allowed on its SOURCES.md, and G13 admits CC BY

**Date:** 2026-11-16
**Status:** accepted
**Issue:** [#600](https://github.com/mephistopheles4/stacks/issues/600)
**Spec:** [#593 revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109), S16 and S4.14

## Decision

G13 (`no-third-party-material`) admits `packages/site/public/rooms/` as a
**directory**, on a provenance that each room folder's own `SOURCES.md`
carries, and the material under it may be CC0, CC BY or public domain. A room
folder that tracks a binary and no `SOURCES.md` beside it is red, and a binary
directly in `rooms/`, outside any room folder, is red. `glb` and `ktx2` join the
`BINARY` extension list, so a room's files are read by G13 and by no text sweep.

- **A room's light pictures are admitted on the same file.**
  `packages/site/public/room-lights/<room>/` holds pictures worked out from that
  room's own bake, so they stand on that room's `SOURCES.md`, and one with no such
  room is red ([ADR-0293](0293-a-rooms-lights-go-out-by-shares-of-the-baked-light.md)).
- **`rooms/basis/` is not a room.** It holds the texture transcoder, and its files
  are named one by one
  ([ADR-0163](0163-wasm-is-allowed-on-the-page-and-eval-is-confined-to-the-ktx2-worker.md)).

These are G13's only third-party directories. Everywhere else it allows named files,
and a third party's image only as CC0, with one exception: the pictures of a room's globe
in `packages/site/public/room-globe/<room>/`. They are read out of that room's bake, so they
stand on its licences, CC BY included, and a `SOURCES.md` beside them credits the author.

## Why

A room is about eighty files (a GLB, WebP and KTX2 textures) that a rebake
renames, and the credit CC BY asks for is an author and a link, which a list of
filenames cannot hold. The models are the reason a room is worth having: eight of
the reading corner's sources and two of the scriptorium's are CC BY 4.0, and no CC0
stand-in for the reading corner's eight exists in the library.

The reasons G13 refuses a directory elsewhere do not hold here. The refusal
protects `packages/site/public/`, where `stacks build --public` stages a real
vault's covers, held covers and notes; those three are siblings of `rooms/` and not
inside it, and every one of them is gitignored.

## What stays

- `packages/site/public/` itself is never allowed as a prefix.
- G75 (`room-inputs`) holds each CC BY source to being credited in `SOURCES.md`
  by author and page.
- Nothing in G13 can tell a CC0 model from a stolen one. The claim is the
  owner's, made once, in `inputs.json` and read against each host's API in the
  audit ([ADR-0161](0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md)).

## What was refused

- **Naming each file**, as the CC0 woodwork sheets are. Eighty names that change
  on every rebake would be a list nobody re-checks, which is how G13 describes a
  standing permission.
- **Leaving the files out of git** and fetching them at deploy: the site is built
  from the repository, and a deploy that depends on third-party hosts, and on inputs
  placed by hand, is a worse failure than a larger history.

## How this was decided

- **2026-11-16** — proposed in #600, against two rules G13 had then: named files and
  never a directory, and CC0 alone. Both were accepted when it was merged.
- **2026-12-28** — brought up to date (STACKS-67): the status, the light pictures and
  the second room.
- **2026-12-28** — the globe pictures became an exception to CC0 alone (STACKS-73): the reading
  corner's globe can turn now, and its model is CC BY 4.0.
