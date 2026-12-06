# Stacks — Execution Plan (Phases 0–3)

**Status:** awaiting approval of Phase 0. Nothing built yet.
**Live state:** the tracker (Linear, team `STACKS`), not this file, says what is open ([ADR-0212](./adr/0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md)).
**Why this project exists:** see [`library-brief.md`](./library-brief.md).
**Contracts and invariants:** see [`../AGENTS.md`](../AGENTS.md) — invariants there win over anything here.

This document is the *revisable whole*. Edit it directly. If you change a phase's
scope, change it here and the executing session will pick it up on next read.

---

<!-- toc -->

- [1. Rules of engagement for this run](#1-rules-of-engagement-for-this-run)
  - [Hard constraint: no third-party copyrighted material in the repo](#hard-constraint-no-third-party-copyrighted-material-in-the-repo)
- [2. Working agreement for agent sessions](#2-working-agreement-for-agent-sessions)
- [3. Phase 0 — Scaffold](#3-phase-0--scaffold)
  - [Ground work](#ground-work)
  - [Files](#files)
  - [Dependencies](#dependencies)
  - [Decisions taken here](#decisions-taken-here)
  - [Two probes before building on the scaffold](#two-probes-before-building-on-the-scaffold)
  - [Gate](#gate)
- [4. Phase 1 — Data layer](#4-phase-1--data-layer)
- [5. Phase 2 — Shelf renderer](#5-phase-2--shelf-renderer)
- [6. Phase 3 — Public build](#6-phase-3--public-build)
- [7. Fixture design](#7-fixture-design)
- [8. Out of scope for this run](#8-out-of-scope-for-this-run)
- [9. Agent tooling — decided, do not re-litigate](#9-agent-tooling--decided-do-not-re-litigate)
- [10. Open items](#10-open-items)

<!-- /toc -->

## 1. Rules of engagement for this run

These came from the human and must survive context compaction. They are not
inferable from the code.

1. Execute **Phase 0 → Phase 3**. Phase 4 (Audiobookshelf) is **out of scope for
   this run** — do not start it.
2. Stop and check in at **exactly two points**:
   - after the Phase 0 plan, before executing it *(← we are here)*
   - after Phase 2's **first** rendered screenshot lands in `artifacts/`, for an
     aesthetics review before any polish
   Otherwise run autonomously until Phase 3's gate is green.
3. A phase is done **only** when its gate passes: `pnpm test && pnpm build` green
   **plus** the phase-specific check in AGENTS.md. Commit at every green gate.
   Never batch two phases into one commit.
4. Any decision the brief leaves open: **make the call**, record it in
   [`docs/adr/`](adr/) in the same commit, move on. Do not ask about library
   choices. A lesson about a *gate* goes to [`gates.md`](gates.md) instead.
5. If a gate will not pass after **3 distinct approaches**: write up what was
   tried in `docs/blockers.md`, commit, and stop. Do not thrash.

### Hard constraint: no third-party copyrighted material in the repo

*One exception, added with [#600](https://github.com/mephistopheles4/stacks/issues/600) and decided in [ADR-0162](adr/0162-the-rooms-directory-is-allowed-on-its-sources-file.md): the baked rooms in `packages/site/public/rooms/`, made from CC0, CC BY and public-domain models and credited in each room's `SOURCES.md`. Everything below stands for the rest of the repo.*

Stated explicitly by the owner. Fixtures are **invented**. No book cover art, no
book text, no EPUB-extracted assets are committed — ever. Real covers exist only
at runtime, downloaded by `stacks add` into the vault, which is gitignored.

The single exception, and the reason it is not a violation: one cached Open
Library **JSON metadata response** for one real ISBN, checked in under test
fixtures. That is bibliographic fact (title, author, identifiers) — no cover
binary, no book text. It exists so the parser is tested against the API's real
response shape instead of a schema we invented.

---

## 2. Working agreement for agent sessions

Read this if you are a session picking this project up cold.

| Question | Answer |
| --- | --- |
| Where am I? | the tracker — Linear, team `STACKS` |
| What am I building? | this file, the phase below the last green gate |
| Why? | `docs/library-brief.md` |
| What must I never break? | Invariants in `AGENTS.md` |
| What has already been decided? | `docs/adr/` |
| What went wrong before? | `docs/blockers.md` (may not exist — that's fine) |

**Session protocol**

- **One phase per session** where practical. Phases are sized to fit one context.
- At every green gate, in the same commit: append any new decision records to
  `docs/adr/`, commit with a one-paragraph summary, and move the issue on the
  tracker. A status file that duplicates the plan will drift and then lie, which
  is why there is none.
- Prefer the gate command as the source of truth over your own belief that
  something works. Show the command output, don't assert success.

---

## 3. Phase 0 — Scaffold

**Goal:** an empty but real monorepo where every later phase has somewhere to go.

### Ground work

- `git init` — not a repo yet, and rule 3 requires commits per gate.
- `.gitignore`: `node_modules/`, `dist/`, `.cache/`, `artifacts/`, `library.json`,
  `.env`. `library.json` is gitignored per AGENTS.md invariant 1 — doing it now
  avoids a Phase 1 cleanup commit.

### Files

```text
package.json                 workspaces + scripts: test, build, dev, stacks, typecheck
pnpm-workspace.yaml
tsconfig.base.json           strict, noUncheckedIndexedAccess, NodeNext
vitest.config.ts
.gitignore  .nvmrc  README.md

packages/core/               src/index.ts, src/types.ts (BookRecord, BookInput),
                             src/adapters/vault-adapter.ts  — interface only, stubs.
                             Real parsing is Phase 1.

packages/cli/                package.json (bin: stacks), src/index.ts
                             commander program registering add | build | import | status,
                             each stubbed to exit 1 "not implemented in phase 0".
                             Commands must be REGISTERED — the gate is that
                             `--help` prints a command list, not a bare program.

packages/site/               astro.config.mjs, src/pages/index.astro,
                             src/components/Shelf.astro (island),
                             src/shelf/scene.ts — vanilla Three.js: shelf furniture,
                             lighting, damped orbit, zero books.

fixtures/vault/              10 notes + covers/ + README.md   (see §7)
```

### Dependencies

Each also gets a record in `docs/adr/`.

| Dep | Scope | Why |
| --- | --- | --- |
| `typescript` | root dev | strict TS mandated by AGENTS.md |
| `vitest` | root dev | mandated |
| `tsx` | root dev | runs the CLI from TS source so `pnpm stacks` needs no build step |
| `commander` | cli | mandated by the brief |
| `astro` | site | mandated |
| `three`, `@types/three` | site | mandated; vanilla, not R3F (already decided) |

Deferred, with the phase that introduces them: `yaml` (P1 — will not hand-roll a
YAML parser), `puppeteer` (P2), cover-color/OG image library (P1/P3, choose and
log then).

### Decisions taken here

- **No build step for `core` and `cli`.** They export TS source consumed directly
  by tsx, vitest and Vite — the "internal packages" pattern. `pnpm build` is
  `tsc --noEmit` across packages + `astro build`. Avoids dual-ESM/`dist` plumbing
  in what is an app monorepo, not a library release.

### Two probes before building on the scaffold

Cheap now, expensive to discover late.

1. **Module resolution.** Prove `@stacks/core` resolves identically under all
   three consumers — tsx, vitest, astro — with one stub export. This is the one
   piece of the scaffold that can silently not work and cost a rewrite of every
   `package.json`.
2. **Headless Chrome launches on this Windows box.** Phase 2's gate depends on
   puppeteer. If it can't run here, that must surface now, not after the shelf is
   built — rule 5 burns a lot of session on an environment problem found late.

### Gate

`pnpm test && pnpm build` green · `pnpm stacks --help` prints all four commands ·
`pnpm dev` serves a page rendering an empty shelf · fixtures committed. → commit.

---

## 4. Phase 1 — Data layer

**Goal:** the vault becomes readable and writable; `library.json` is generated.

- Metadata fetchers: Open Library first, Google Books fallback. All responses
  cached to `.cache/` so tests and rebuilds never hit the network.
- `ObsidianAdapter` implementing the full `VaultAdapter` contract. **All** vault
  I/O lives here (invariant 4).
- Frontmatter parser: tolerates extra keys, reordered keys, missing optionals.
  Only `type: book` + `title` required (invariant 5). Malformed → warn naming the
  file, skip, keep going (invariant 3).
- `library.json` builder. Frontmatter only — **never** note bodies (invariant 2).
- `spine_color` dominant-colour extraction from the cover.

**Gate:** `pnpm stacks build` on fixtures emits valid `library.json` containing
exactly the well-formed books; the malformed fixture is logged and skipped; tests
cover ISBN hit / fuzzy title / API miss / malformed frontmatter, all against
cached fixtures with **no live calls in tests**.

---

## 5. Phase 2 — Shelf renderer

**Goal:** the shelf is a place, not a chart.

- Procedural shelf from `library.json`; books as boxes; cover texture on the face,
  `spine_color` on the spine; width from page count with a fixed fallback.
- Shelf rows grouped by year finished.
- InstancedMesh for the boxes; **measure before optimizing** textures (atlas vs
  lazy per-book planes) — AGENTS.md says don't optimize blind. *(Not built: each
  book is one group of meshes, per
  [ADR-0008](adr/0008-book-geometry.md) and the decision below.)*
- Damped orbit/pan. Click → detail card as a **DOM overlay** positioned from
  raycaster hits, not in-canvas UI.
- Generated fallback spine with title text when a book has no cover.
- 50-book fixture: **generated by a script** from the 10-book shapes, not committed.

**Gate:** `pnpm check:devices --dist <fixture build> --out <screenshot folder>`, run
after merge, loads the 50-book fixture on three real devices and picks a book up on
each (ADR-0171; this line named the retired `pnpm smoke:render`).

> **Stop point.** The first screenshot that lands in `artifacts/` ends the
> autonomous run. Present it and wait for the aesthetics review before any
> polish. Save a screenshot on every meaningful visual change thereafter.

---

## 6. Phase 3 — Public build

**Goal:** a static folder that can be sent to a friend, leaking nothing.

- `stacks build --public` → deployable static output, no note bodies, no vault paths.
- OG image: flat 2D render of the shelf for link previews.
- Year grouping + shelf labels.
- Decide and log: do `wishlist` books render ghosted or not at all? (Brief leaves
  this open as a taste call "decide when the shelf exists" — so decide in P2/P3.)

**Gate:** `pnpm test && pnpm build` green · the `--public` output contains **zero**
occurrences of the canary phrase planted in fixture note bodies (grep gate, must
exit non-zero on any hit) · OG image generated.

---

## 7. Fixture design

Fixtures were derived from the *structure* of a real personal library, with all
copyrighted content discarded. Titles, authors, identifiers and covers are
invented. See §1 for the constraint this satisfies.

**Structural traits mirrored** (each exists because it was observed in a real
library and will otherwise break something later):

| Trait | Fixture |
| --- | --- |
| 9-author edited volume | one book with a long `author` list |
| `Title (Series Name and Suffix)` | one title with a parenthetical series suffix |
| colon subtitles | several |
| same book, two files, one identifier | duplicate note pair — exercises `bookExists` |
| ASIN identifiers, no ISBN | 3 books ASIN-only; the rest carry ISBNs |
| print + separate audio narration | audiobook fixture sharing a print title |
| publication dates spanning years | `finished` dates spread across 2024–2026 |

**Deliberate breakage** — 10 notes total:

- 2 books with `cover` omitted → exercises the fallback spine.
- 1 note with **genuinely unparseable YAML** → the "never crash" case (invariant 3).
- 1 note with valid YAML but **no `title`** → a different skip path. A note
  missing `type: book` is *not* malformed, it is simply not a book, and must not
  warn.

**Covers:** generated PNGs — solid field, title text, a distinct hue each. Better
than real art here, because `spine_color` extraction then has a *known expected
value* per fixture, so the test asserts a real number rather than "some hex came back."

**Note bodies:** several notes, including the malformed one, contain the canary
phrase `NOTE_BODY_CANARY_do_not_ship`. Phase 3's grep gate greps for exactly this.
Putting it in the malformed note too means the gate cannot pass by accident of
that file being skipped.

**Fabricated dates:** `finished` dates are plausible but invented, not anyone's
real reading history. `fixtures/README.md` states this so no later session
mistakes fixtures for data.

---

## 8. Out of scope for this run

- **Phase 4, Audiobookshelf import.** Explicitly excluded.
- Deployment to a live URL. Phase 3 produces a static folder; publishing it is the
  owner's call, not an agent's.
- A second `VaultAdapter`. AGENTS.md forbids it — the interface exists so a
  Logseq/Anytype adapter is *possible*, not to build a framework.
- Obsidian plugin packaging, multi-room shelves, highlights import (all P2 in the
  brief: design for, don't build).

## 9. Agent tooling — decided, do not re-litigate

The `mattpocock/skills` set is installed in `~/.claude/skills` (20 skills).
This repo **deliberately does not opt into its issue-tracker pipeline.**

- **Use freely:** the model-invoked skills — `tdd`, `diagnosing-bugs`,
  `codebase-design`, `domain-modeling`, `resolving-merge-conflicts`, `pr-review`.
  They trigger on their own and conflict with nothing here.
- **Use when a session runs hot:** `/handoff`, to bail out of a session mid-phase
  with context intact. Complements the tracker, which covers only the scheduled
  handoff at phase boundaries.
- **Do not run:** `setup-matt-pocock-skills`, `to-prd`, `to-issues`, `triage`,
  `implement`. They publish to an issue tracker this project does not have, and
  their PRD→issues→implement pipeline is a *substitute* for the phase-gate model,
  not an addition to it. The phases in §3–§6 already are the tickets, and their
  gates are executable commands rather than issue states. Running both means every
  session must first work out which system it is obeying.
- ~~**Not installed, not needed:** `wayfinder`.~~ **Reversed.** The original
  reasoning was that this project has a brief, four phases and executable gates,
  so the fog it clears is already cleared. That was true of the four phases and
  stopped being true after them: the debug-panel work arrived as a loose idea
  with five open decisions and no spec to gate against, which is the exact shape
  the skill is for. The map is
  [#39](https://github.com/mephistopheles4/stacks/issues/39), and the tracker
  mechanics are in
  [`docs/agents/issue-tracker.md`](agents/issue-tracker.md#wayfinding-operations).
  Note this does **not** reverse the entry above it: `to-prd`, `to-issues` and
  `implement` stay off, because a wayfinder map ends in decisions and a spec,
  and does not replace the phase gates with issue states.

Reversing this is a legitimate call if the project grows past one person, but it
is a deliberate decision, not an oversight.

## 10. Open items

Nothing blocking. Recorded so they aren't rediscovered:

**Settled:**

- Google Books needs a personal API key; unauthenticated it 429s on a shared
  quota. Configured via `GOOGLE_BOOKS_API_KEY`.
- `wishlist` books are excluded from the shelf, not ghosted. Owner's call. They lie
  on the room's floor stacks instead, and a public build publishes one unless it is
  `private` ([ADR-0170](adr/0170-private-is-the-only-control-on-a-wishlist-book.md)).
- One mesh per book, not InstancedMesh — 49 books render fine. **Still unmeasured
  at the brief's 200-book target.**

**Actually open:**

- **Never deployed.** The brief's lagging success metric is sending a friend a
  link, and no build has left this machine. Everything else is unproven against
  that.
- **`stacks add` checks for duplicates after the metadata lookup**, so a book
  already shelved that the APIs cannot find reports "nothing found" rather than
  "already in the vault". The duplicate message also names the search result
  rather than the shelved book it matched.
- **No way to enrich an existing note.** Filling gaps in a book already in the
  vault means deleting it and adding it again.
- **`finished` dates for the Audible import are add-dates**, so all 31 books sit
  in 2026 and year grouping has never been seen doing its job on real data.
- **Both gates stage their own vault into `packages/site/public/`**, so running
  them while `dev:watch` is up swaps the live site to fixtures until the next
  vault edit.
