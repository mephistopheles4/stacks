# Gates

**The scoreboard.** One row per rule that must never break, mapped to the named
spec that goes red when it does.

Update it in the **same commit** as the gate it describes.

---

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Why this file exists](#why-this-file-exists)
- [Status key](#status-key)
  - [Every row has a number and a name](#every-row-has-a-number-and-a-name)
  - [Retiring a row](#retiring-a-row)
- [Invariants to gates](#invariants-to-gates)
- [Contract seams to gates](#contract-seams-to-gates)
- [Defect gates](#defect-gates)
- [G25 — one usable width](#g25--one-usable-width)
  - [The estimate is gone; the model stayed and changed sides](#the-estimate-is-gone-the-model-stayed-and-changed-sides)
- [G28 — no book's board passes through its neighbour's](#g28--no-books-board-passes-through-its-neighbours)
- [G38 — one row, two surfaces](#g38--one-row-two-surfaces)
- [G39 — the row that could not live in `pnpm test`](#g39--the-row-that-could-not-live-in-pnpm-test)
- [G2 in full — the public build gate](#g2-in-full--the-public-build-gate)
  - [The Thoughts split, armed before the extractor exists](#the-thoughts-split-armed-before-the-extractor-exists)
  - [The held tier, gated before it is staged](#the-held-tier-gated-before-it-is-staged)
- [Where cover art may go](#where-cover-art-may-go)
- [G42 — the dependency audit, and the hatch to reach for second](#g42--the-dependency-audit-and-the-hatch-to-reach-for-second)
- [Trends](#trends)
- [Triaging a CodeQL finding](#triaging-a-codeql-finding)
- [Not gated, deliberately](#not-gated-deliberately)
- [What building these gates taught](#what-building-these-gates-taught)

<!-- END doctoc -->

## Why this file exists

A rule written down and checked by nothing is a comment: it can stop being true
and nothing goes red. A row here exists so the rule **can go red**, and it has
been *observed* going red at least once. *A gate never observed failing is not
yet a gate.*

## Status key

| | |
| --- | --- |
| ✅ | gated, and proven red-capable |
| 🔴 | gate written, currently failing on a real defect |
| ⬜ | no gate yet |
| ⚪ | retired: the rule's gate is gone and the row stays, so the number is not reused |

### Every row has a number and a name

`G19` is a stable identifier and tells you nothing. The **Name** column carries a
kebab-case slug (`constitution-scoreboard`, `no-live-network`) and citations
elsewhere spell both: *"See docs/gates.md, row G19 (constitution-scoreboard)."*
Same convention as [`docs/adr/`](adr/), where a record is a number *and* a name.

**The number stays because it is the retirement mechanism.** A rule that stops
applying keeps its number and its row, and the numbering is gapless so the hole
is visible; see below. A name cannot encode absence: a deleted name leaves
nothing behind.

**The slug is anchored, not a third name to maintain.** Where a row names
exactly one `gates/*.test.ts` once and no other row names that same spec, the
slug **must equal** the file's stem, so moving a spec forces the name to move
with it. The clause self-exempts the rest without an allowlist: G5
(`vault-is-truth`) and G13 (`no-third-party-material`) share
`repo-hygiene.test.ts`, so neither uniquely claims it, and rows such as G18, G25
and G28 name no `gates/` spec at all. A row like these declares its slug. ⚠️ **Naming another
row's spec takes that row out of the check**: cite the other row by number and
slug instead.

G19 asserts all of it: every row has a well-formed slug, no two rows share one,
a derivable slug matches its stem, and every citation in the repo names a row by
its **current** slug. A name written down in twenty files and gated in none is
the second copy [ADR-0026](adr/0026-constitution-is-gated-not-duplicated.md) is
about.

Bare `G8` mentions in ordinary prose stay bare; the citation idiom is what a
reader follows.

### Retiring a row

**Mark it, do not delete it.** A rule that stops applying keeps its number and
its row; a deleted row takes with it the fact that the rule was ever considered.
Row numbers are therefore unique and gapless, and G19 asserts both.

⚠️ **Gate numbers are per-rollout and never reusable.** The enhanced-card
rollout landed **G30–G35**; the mutation and trend rollout landed **G36 and
G38–G43**, numbered by its own landing order, not chosen: `agents-import` took
**G37** out of band while that rollout was open, so the gap in that rollout's
run of numbers is not a typo; the table itself has none. A row number is a fact about when
something landed, not a name — **cite slug and number together, never the number
alone.**

The same goes for a rule that was never gated: ⬜ is an honest answer and an
absent row is not. This file is only useful if it is as easy to find what is
*not* protected as what is.

## Invariants to gates

| Row | Name | Rule | Source | Gate | Status |
| --- | --- | --- | --- | --- | --- |
| **G1** | `adapter-boundary` | All vault access goes through the adapter | invariant 4 | `gates/adapter-boundary.test.ts` — an allowlist, each entry justified, each reverse-asserted | ✅ |
| **G2** | `public-build` | Note bodies are private except the `## Thoughts` split, which ships as `notes/<id>.json` and carries nothing else; a public build is coherent | invariant 2 | `gates/public-build.test.ts` — asserted against `publish()`'s output in both build modes, see below | ✅ |
| **G3** | `bad-note` | Never crash on a bad note | invariant 3 | `gates/bad-note.test.ts` — 12 hostile inputs, each with a stated expected kind | ✅ |
| **G4** | `hand-edited-notes` | Hand-edited notes are first-class | invariant 5 | `gates/hand-edited-notes.test.ts` | ✅ |
| **G5** | `vault-is-truth` | The vault is the source of truth | invariant 1 | `gates/repo-hygiene.test.ts` — `library.json` untracked and gitignored, and the staged `covers/`, `notes/` and `held-covers/` with it | ✅ |
| **G13** | `no-third-party-material` | No third-party material is committed, ever — except the rooms' baked files and the pictures made from them, under a `SOURCES.md` ([ADR-0162](adr/0162-the-rooms-directory-is-allowed-on-its-sources-file.md)) | `fixtures/README.md`, `CONTRIBUTING.md` | `gates/repo-hygiene.test.ts` — no tracked binary outside two generated directories, the named brand and CC0 files, the one Apache-2.0 `basis_transcoder.wasm` copied from three, by filename ([ADR-0163](adr/0163-wasm-is-allowed-on-the-page-and-eval-is-confined-to-the-ktx2-worker.md)), the scriptorium's own drawn shapes, `packages/site/rooms/scriptorium/drawn.glb`, by filename, the pictures of each room's globe, colour and light, in `packages/site/public/room-globe/<room>/`, by filename and with a `SOURCES.md` beside them, and `packages/site/public/rooms/`, where every room folder with a binary tracks a `SOURCES.md`, and `packages/site/public/room-lights/`, light pictures made from a room's own scene and held to that room's `SOURCES.md` | ✅ |
| **G14** | `commands` | The documented commands are the commands that exist | AGENTS.md "Commands" | `gates/commands.test.ts` — CLI subcommands and pnpm scripts, both directions, by whole name, read from the two code blocks and not the prose. The subcommand pattern reads either quote form, planted both ways | ✅ |

## Contract seams to gates

A seam is a correspondence between two artifacts that nothing verifies. Red
means the two have drifted.

| Row | Name | Seam | Failure mode | Gate | Status |
| --- | --- | --- | --- | --- | --- |
| **G6** | `site-core-imports` | site → `@stacks/core` | a *value* import drags `node:fs` and sharp into the browser bundle and **the shelf silently never boots** | `gates/site-core-imports.test.ts`. ⚠️ **Two lint rules reproduce this gate, and both checks are kept on purpose**. `no-restricted-imports` on `@stacks/core` with `allowTypeImports`, and `typescript/no-import-type-side-effects`, both scoped to `packages/site/**/*.ts` in `.oxlintrc.json` and run by G46 (`lint`), agree with this gate on all four documented cases. **Both are load-bearing**: the first *admits* `import { type X }`, the case this gate exists for, and the second is what catches it, with a `--fix`. **They fail independently, which is the argument**: this gate reads source as text, needs no TypeScript program and survives an edit to a lint config nothing gates; the pair needs type information, names the file, line and rule, and survives a regex a Prettier run breaks. ⚠️ **This gate reaches further**: a dynamic `import('@stacks/core')` passes the pair and fails here, and the pair matches a subpath by name where this gate measures that it imports nothing. Removing either check is a separate change owing its own reason | ✅ |
| **G7** | `astro-no-logic` | logic in `.astro` | ⚠️ **This row's warrant is not that `.astro` goes untypechecked**: TypeScript reads it inside `pnpm build` (G50). What holds is that `.astro` sits outside **one** scope list, which both counters read. All ten globs in `stryker.scopes.json` end `*.ts`, and `scripts/lib/complexity.ts`'s `populationOf` takes its population from those same globs — so logic in an `.astro` file is **counted by nothing**, by neither mutation score nor complexity series, and the text scan is what stands in for that | `gates/astro-no-logic.test.ts` | ✅ |
| **G8** | `frontmatter-contract` | frontmatter contract ↔ parser ↔ AGENTS.md | a key the parser accepts but the contract never documents | `gates/frontmatter-contract.test.ts` | ✅ |
| **G9** | `env-contract` | `.env.example` ↔ `process.env` (`PUBLIC_PLAUSIBLE_DOMAIN` is held through `scripts/deploy.ts`, which reads it literally; the config and `vite.define` are invisible to this gate, #562). ⚠️ **It also holds the BrowserStack key rules** ([ADR-0165](adr/0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md)): each entry calls the root `.env` refusal, `uploadEnv` drops the variables, and exactly three scripts take the key: the launcher, `scripts/check-devices.ts` and `scripts/ios-swipe-check.ts` | a variable the code needs and no one knows to set, or the BrowserStack key reaching `cf` | `gates/env-contract.test.ts` | ✅ |
| **G19** | `constitution-scoreboard` | the constitution ↔ this scoreboard | an invariant nothing scores, a row naming a moved file, a gate nobody recorded | `gates/constitution-scoreboard.test.ts` | ✅ |
| **G29** | `doc-links` | a document's links, the paths and `pnpm` names in a guide's code, and the test titles its claims quote ↔ the file tree, `package.json` and the tests | a moved or renamed file, a removed command or a renamed test leaves every route to it a dead end, and nothing says so | `gates/doc-links.test.ts` | ✅ |
| **G30** | `library-seam` | `BookRecord` ↔ `library.json`, both ways | a field the vault holds and no `keyIfPresent` line ships: the note has it, the shelf never sees it, every other test passes | `gates/library-seam.test.ts` — its record is `Required<BookRecord>`, so a new optional field fails `pnpm typecheck` until it is added there | ✅ |
| **G31** | `merge-precedence` | the precedence table in the [metadata merge design patterns](spec/metadata-merge/02-design-patterns.md#precedence-is-a-table) ↔ the merge | a provider order the code implements and no document names, or the reverse; a merge that does not follow the documented order, run for every merged field with each ranked provider in turn as the primary; a merged field the document gives no order for, or the reverse — and the subjects separator, which `packages/core/src/subjects.ts` both joins and splits on | `gates/merge-precedence.test.ts` | ✅ |
| **G32** | `absent-only` | a key a note already carries is never rewritten, a value the parser cannot read included ([ADR-0278](adr/0278-a-value-the-parser-cannot-read-is-still-the-owners.md)) | a merge change quietly replacing values on books that were correct — the characteristic failure of this effort, and structurally prevented rather than detected | `gates/absent-only.test.ts` | ✅ |
| **G33** | `enrich-idempotence` | running `enrich` twice changes nothing the second time | the only gate that reaches the `## About` body insert, since a body section is not a `FILLABLE` key and the absent-only gate cannot see it | `gates/enrich-idempotence.test.ts` | ✅ |
| **G34** | `enrich-convergence` | a book a provider failed on is filled by the next run | the pacing answer for iTunes' ~20/min is "run it twice", and it rests entirely on an `http.ts` property nothing checked: a success is cached forever, a failure is never cached at all | `gates/enrich-convergence.test.ts` | ✅ |
| **G35** | `enhanced-card` | picking a book up, as a real device does it | A real tap on a book on a real Pixel, a real iPhone and Windows Chrome reaches the held state with that book's title and **`location.href` unchanged**, and 60 seconds held on the Pixel, and ten on the other two, lose no WebGL context ([ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)). **The room each address asks for must be the one drawn**, the default on all three and the scriptorium too on the phones: a room that fails to load turns into the plain shelf, whose books can still be picked up. **On the second visit, to the scriptorium, a finger first drags the globe**, which must turn while the room stands still (STACKS-63). On the phones' first visit a finger then scrolls the open page of the book with the longest Thoughts, 100 px or more, with the book still open and the context kept. ⚠️ **That is the whole row since #618, the room since STACKS-40, and the scroll since STACKS-4.** The smoke gate's cells for it left with the gate and are held by nothing in CI now: the closed arrival and its angle, turning the closed book, the close controls, the open spread's layout, the page layer beyond that one scroll, the notices over a held book, the Ask drawer's tables over one, a lost context with a book held, the floor stacks (#603) and the abandoned bookcase (#604). The pure decisions behind them are still unit-specced in `packages/site/src/shelf/`. ⚠️ **No status above ⬜ yet**: the gate is written and has not been observed red on a real device, and *a gate never observed failing is not yet a gate* | `scripts/check-devices.ts` over `scripts/lib/device-check.ts`'s `judgeVisit`, run after merge by `.github/workflows/devices.yml`, and [by hand from the branch](commands.md#by-hand-from-a-branch) of a change to the shelf's drawing or touch; the key rules in `scripts/lib/key-job.test.ts` and `scripts/lib/browserstack-local.test.ts` | ⬜ |
| **G36** | `trend-layer` | the series CI writes ↔ the `## Trends` table | a number nobody was told to read, a row promising a line that will never be drawn, or a trend named after a gate slug — which G19 structurally cannot see, because `slugByRow()` reads three hardcoded tables and the Trends table is a fourth | `gates/trend-layer.test.ts` — asserted against the rendered OpenMetrics text, not against the declaration list | ✅ |
| **G37** | `agents-import` | the rules ↔ the file Claude Code opens by name | `AGENTS.md` carries the rules and Claude Code reads only `CLAUDE.md`, so the stub's `@AGENTS.md` import is the whole mechanism — and a rule pasted into the stub is the second constitution [ADR-0026](adr/0026-constitution-is-gated-not-duplicated.md) refused, per [ADR-0056](adr/0056-the-constitution-is-agents-md.md) | `gates/agents-import.test.ts` — the import line is also the control the absences rest on | ✅ |
| **G38** | `mutation-scope` | the declared mutation scopes ↔ the tree they claim to score | excluding a directory takes it out of numerator and denominator together, so the score does not move — it stops covering that code, and the change is invisible in the instrument built to catch changes. Renaming `packages/core/src/covers` resets a floor and reads as a refactor in review | `gates/mutation-scope.test.ts` — **and `scripts/deploy.ts`; this row runs on two surfaces**, see below | ✅ |
| **G40** | `action-pins` | `gates.yml`'s pinning argument ↔ every `uses:` line under `.github/` | a tag or a branch where a SHA is claimed, or a SHA whose version comment was deleted to satisfy the pin — and the file argues the case carefully while nothing holds it to its own argument. ⚠️ **It proves the shape of the reference, never the truth of the comment**: a hand-edit swapping in a different valid SHA under `# v7.0.1` passes cleanly, because that fact lives at GitHub and G21 forbids the suite from asking — `cover_source`'s failure verbatim, and there is no offline route because actions have no lockfile | `gates/action-pins.test.ts` — sweeping `.github/**/*.yml\|yaml`, not `.github/workflows/`, because a composite action is the cheap way past a narrow glob. It also holds the required check to every other job in `gates.yml`: each must be in the aggregator's `needs:` and compared against `success`, a list derived from the file rather than written down | ✅ |
| **G41** | `gate-register` | `docs/gates.md`'s numbered rows ↔ `docs/log/2026-08-20-gate-register.md`'s row sections | a row whose five questions nobody asked, or an entry for a row that never landed — and **membership is not enough**: a file with two `## G26` sections satisfies *"each row has an entry"*, and one merged verdict bullet names all five category words while a count keyed on one of them reports a total silently short. Cardinality, in both directions | `gates/gate-register.test.ts` — row-side floor at 42, safe only under mark-never-delete plus gapless making the count non-decreasing | ✅ |
| **G43** | `ignored-mutants` | `stryker.floors.json`'s `ignored` counter ↔ a real sweep of the mutated source | a disable directive takes a mutant out of the denominator from inside a source file, nowhere near the Stryker config and nowhere near the floors file — of the three routes down it is the only one leaving no trace in either file a deploy reads. Caught at merge rather than at deploy, which is what matters where `required_approving_review_count: 0` leaves the gate suite and CodeQL the only two things that can stop one | `gates/ignored-mutants.test.ts` — the judgement is planted in `scripts/lib/floors.test.ts`; this asserts only what the disk says | ✅ |
| **G47** | `ignored-clones` | `jscpd.floors.json`'s `ignoredLines` counters ↔ a real sweep of the tree, and its `duplicationHash` ↔ the installed jscpd | a suppression block takes its lines out of the clone count and out of the total-line denominator **together** — so the percentage does not move, the count falls, and the change lives in a source file nowhere near any file a deploy reads. G43's shape applied to a second tool, at merge for G43's reason. ⚠️ **The counter records what the source *declares*, not what jscpd removed**: jscpd honours a block only when no code follows it, so one in the middle of a file does nothing, silently. ⚠️ The hash half does **nothing** for `stryker.floors.json`: that file's `configHash` is **G56**'s, and its `fixtureHash` is watched by nothing at merge, deliberately — and that stamp digests the two counter **inventories** rather than the installed tool versions, so a behaviour change reddens `complexity.test.ts` or `cognitive.test.ts` instead ([ADR-0084](adr/0084-the-counting-stamp-is-behaviour-not-a-version.md)) | `gates/ignored-clones.test.ts` — the judgement is planted in `scripts/lib/duplication.test.ts`; this asserts only what the disk says. ⚠️ **It cannot run inside Stryker's dry run, and is excluded in `vitest.stryker.config.ts`**: the sandbox is a copy of the tree with every mutant site rewritten, so a gate that reads the real tree would assert against instrumented files. **Every gate not excluded there runs in the dry run.** | ✅ |
| **G56** | `config-hash` | `stryker.floors.json`'s `configHash` ↔ `configHashOf(strykerConfig)` | scoring configuration changed without its stamp, or a stamp without its configuration, and the change reaches `main` with every check green. ⚠️ **The drift is never silent, and *not caught* and *not noticed* are different sentences**: `floorRefusals` reads a run stamped with a different hash as evidence and refuses **whatever is armed**, because the `armed` predicate guards only the absent-hash branch — so the cost of a stale stamp is that `pnpm deploy:site` stops with a release in hand. ⚠️ **`fixtureHash`'s *value* is deliberately not watched here and the gate says so**, G47's convention: re-deriving `fixtureHash` needs a full counting run, which a merge check will not do, so the value stays unwatched at merge on cost ([ADR-0079](adr/0079-the-floors-stamp-is-compared-at-merge.md)). The stamp no longer digests the installed tool versions, so a dependency bump reddens nothing here. **G57 watches its *reason* instead** | `gates/config-hash.test.ts` — the judgement is planted in `scripts/lib/floors.test.ts`; this asserts only what the disk says. It needs no armed scope and no metrics record, which is what lets it run at merge rather than at deploy. ⚠️ **The red names `pnpm mutation:stamp`, the command that writes the stamp**, and a clause reads `package.json` so the message cannot outlive it. ⚠️ **It runs inside Stryker's dry run and G47 does not**, which is a difference of fact rather than of care: both files it reads are matched by no `mutate` glob, so the sandbox holds them uninstrumented. ⚠️ It compares two stamps and says **nothing about the floors between them** — restamping makes the file self-consistent, not correct | ✅ |
| **G57** | `renovation-markers` | every stamp in a floors file ↔ an entry in `renovations.json` explaining it | a stamp says *these two numbers are not comparable* and never *why*, so a reader of the trend page meets a step change and supplies their own story — and calibration-window restarts, each justified only in prose inside `stryker.floors.json`, are never summed. ⚠️ **This is a merge check and not a deploy refusal**: a refusal a written sentence clears is an override wearing a reason, and [ADR-0061](adr/0061-the-mutation-floor-refuses-deploy.md) and [ADR-0068](adr/0068-the-complexity-cap-only-falls.md) provide none on purpose. It reads the disk and needs no metrics record, which is what lets it run at merge — G56's footing. ⚠️ What is watched here is the **reason**, never the value: a bot cannot re-derive a stamp, and nothing here asks it to ([ADR-0079](adr/0079-the-floors-stamp-is-compared-at-merge.md)) | `gates/renovation-markers.test.ts` — three stamps, keyed on the stamp and never on the file, because `duplicationHash` lives in `jscpd.floors.json` and a fix landing on one instance leaves its siblings alive. ⚠️ **Observed red three ways**, recorded in [the gates history log](log/2026-11-12-gates-history.md). A typo'd stamp name is a **parse error** by design — `parseCaps`' rule, so `"fixturehash"` cannot land as a free entry and leave the real stamp unmarked. ⚠️ **A change that moves no stamp is uncheckable here by construction**: `renovations.json` accepts a free entry for one, and nothing can force it, because forcing means a comparison and there is no stamp to compare against | ✅ |
| **G58** | `adr-index` | `docs/adr/`'s record files ↔ `docs/adr/README.md`'s index table, keyed by the number; a record ↔ what holds now | a record that says a later decision superseded, amended, replaced or reversed it, in place of being edited or deleted ([how](adr/README.md#when-a-decision-changes)). ⚠️ **It cannot tell whether a record is true**: a false line with no mark passes. And an ADR number carried by two records, which **merges silently** in a corpus whose records cite each other by number. ⚠️ **Uniqueness and never contiguity**: a number abandoned on a dead branch leaves a hole that filling would let a stale reference on that branch misread. **A gap is free and a duplicate is silent**. ⚠️ **It is not coordination between sessions**: a collision lives on an unmerged branch and a merge-time check sees only the second to merge, so it turns a silent landed collision into a late red. The row-to-file direction stays with G29 (`doc-links`) | `gates/adr-index.test.ts` — uniqueness is asserted **twice**, among the files and among the rows, because two files under one row fails only the first and two rows over one file fails only the second. Each row's number column is held to its link's number. A record filename or index row in a shape the sweep cannot read is refused rather than skipped. A duplicate-numbered file with its row, a record with no row, and a second row for one number are each kept permanently as a synthetic case in the same file. So are a mark in each wording the sweep reads, a deleted number used again, a Deleted line the sweep cannot read, and an ADR number named in a tracked file with no record and no Deleted line. | ✅ |

**G13 allows one file this project did not make**: Google's *powered by
Google* graphic, which the API terms require displayed and forbid altering — so
unlike the card's three provider marks, which are redrawn
([ADR-0050](adr/0050-provider-marks-are-redrawn-monotone.md)), it cannot be
redrawn or replaced with text. It is named as a **file**, for the reason the
paragraph below gives about directories.

⚠️ G13 reads what git tracks, so a local `pnpm test` before `git add` passes
over an untracked binary, and CI goes red on the same code. Stage, then run.

**G13 allowlists a directory for the README's screenshot**,
and that is the most dangerous kind of entry in this file: a *directory* is a
standing permission, where every other line here names a file. Nothing in a test
can look at a PNG and tell an invented shelf from a real one — and a picture of
a real shelf publishes real titles and real cover art, which is the whole thing
G13 exists to stop.

So the filename is pinned instead: `docs/images/` must track exactly
`shelf.png`. Dropping another picture in beside it goes red, while *replacing*
that one stays possible and shows up in review as a changed binary rather than
as a new file nobody opens. It is a weaker guarantee than the covers row, stated
as such rather than dressed up: the image is safe because
`scripts/make-readme-image.ts` crops the desktop screenshot `pnpm check:devices`
saves, and that check loads the fixture build.

**The brand art is four filenames, not a directory**, and the reason is
the same rule read the other way round. Its provenance is the cleanest this list
holds — the mark and the share card were drawn for this app, so there is no
third party anywhere near them, and that is exactly the claim an entry here is
*for*. But they live in `packages/site/public/`, which is where
`stacks build --public` stages a real vault's covers. A prefix entry there would
have permitted the thing G13 exists to stop, in the one directory where a real
cover is already on disk.

The row checks the other direction too: an allowlisted file that stops being
tracked goes red, because the page links all four and nothing else here would
notice a 404 on every visit. `og.png` is why that half is worth having: the
way it breaks is a build quietly rendering over the committed art, or somebody
deleting it as stale output — and a 1200×630 PNG at the expected path passes the
size check either way. G5 pins the same seam from the other side, asserting that
no ignore rule names `og.png` while everything else `publish()` stages is
ignored.

**`packages/site/public/rooms/` is the one directory of third-party files the list admits, and `packages/site/public/room-lights/` stands on it** ([ADR-0162](adr/0162-the-rooms-directory-is-allowed-on-its-sources-file.md)), on a `SOURCES.md` beside each room's files rather than on CC0 alone: a room is baked from CC0, CC BY and public-domain models, and CC BY wants the author credited. The light pictures in `room-lights/` are worked out from a room's own bake, and stand on that room's `SOURCES.md` ([ADR-0293](adr/0293-a-rooms-lights-go-out-by-shares-of-the-baked-light.md)). A room folder with a binary and no `SOURCES.md` is red, and so is a binary outside any room folder. ⚠️ **The claim is the owner's**; nothing here tells a CC0 model from a stolen one.

The assertion that no ignore rule names `og.png` reads the ignore
*rule* rather than asking whether the file is ignored. `git check-ignore`
consults the index and never reports a tracked file as ignored — correct, since
tracking wins — so the obvious spelling passes green with the rule sitting right
there in `.gitignore`, which is the exact state it exists to catch. `--no-index`
reads the rules instead of the outcome.

**Columns are found by reading the header row, never by position.** `[2]` on a
table with a column inserted before it returns a real string from the wrong
cell rather than nothing, so the citation check would ask the wrong column
whether it mentions an invariant and keep passing. A missing header **throws
naming the column** rather than returning `-1` and reporting "no invariant is
cited" — the `markdownSection` argument one level further in — and the message
names `Source` or `Name` rather than the symptom.

**G19 gates this file**, so the document whose entire job is to record which
rules are mechanically enforced is not itself a documented claim resting on
somebody remembering.

It asserts in both directions: every numbered invariant in `AGENTS.md` is cited
by some row (⬜ is an acceptable and honest answer); no row cites an invariant
that no longer exists; every spec path named here resolves to a real file; every
`gates/*.test.ts` appears somewhere here, so a gate cannot be written and left
unrecorded; every row carries a status drawn from this file's **own key** rather
than a list hardcoded in the test; row numbers are unique and gapless, so
retiring a rule means marking it rather than deleting the evidence it was ever
considered.

A renamed `## Invariants` heading throws rather than passing over an empty set.
Adding an invariant, moving a spec or writing a gate owes this file a matching
edit in the same change.

Three anchoring rules hold the checks to the cell that carries the claim:

- **A spec path is any backticked path in a row with a directory separator and
  a `.ts` ending**, not only one beginning with `gates/`, `packages/` or
  `scripts/`; the filesystem answers whether it resolves.
- **A gate counts as scored only if its filename appears in a row**, never in a
  paragraph.
- **A citation counts only from the Source cell of the Invariants table**,
  never from the words "invariant N" in another cell or row — a gate that
  matches prose matches anything.

The shared lesson is one line — *anchor an assertion to the cell that carries
the claim, not to the row and never to the document* — and the constitution's
article numbers are held to the same uniqueness-and-no-gaps rule as these row
numbers.

**G29 exists because the documentation is a graph and nothing checked its
edges.** `AGENTS.md` routes a cold session to the files it names by link, every
ADR links back here, and this file links out to the specs it scores. The count
of links lives in the gate's vacuity floor, where it can go red, and never in
prose.

**No network, by construction.** `http(s):` and `mailto:` targets are skipped
rather than fetched. Fetching would violate G21 and be flaky, and the failure
this gate is for — a moved file — is entirely local. An external link checker is
a different tool with a different failure mode and does not belong in `pnpm test`.

**Prose *quoting* a link is not a link.** Fenced blocks and inline code
spans are blanked before links are extracted, so documenting the gate in a code
span is not an error. Blanking inline code can in principle hide a *real*
link — a line with mismatched backticks pairs the wrong two and swallows
whatever sits between them — which would be a false green of exactly the kind
this row exists to prevent.

**A same-document link — `[x](#heading)` — is checked against its own file's
headings.** It has its own floor, just under the real count, apart from the
cross-file fragment floor — a single combined floor would let either population
fall to zero while the other held it up.

**This row states no totals**: a prose claim about a corpus is stale one commit
later, not one release later, so the count of links belongs in the gate's own
vacuity floors in `gates/doc-links.test.ts`, where it can go red, and never in
prose. Each floor is set just under the real number rather than at a round
order-of-magnitude guess — left far below, most of the corpus could stop being
checked in silence — and is raised as the corpus grows.

**A guide's code names things too, and sessions follow the names.** The guides
kept naming a retired page and a removed command. So in every tracked page
except the decisions, the logs, the changelog and the invented notes:

- a path in backticks that starts at a top-level folder, or ends in a source
  file's name (`.ts`, `.astro`, `.py`, `.md`), must be tracked by git, whole or
  as the end of a longer path. A path that is never committed goes in
  `NEVER_COMMITTED` with its reason, and an entry nothing needs is red;
- `pnpm <name>`, in backticks or a fence, must be a script, the package name of
  a root dev dependency, or one of pnpm's own commands;
- a test title quoted after a claim's first link to a test file must be in
  a test file that claim links. ⚠️ It is matched as text, so part of a longer
  title passes, and that a title exists does not say the test holds the claim.

What it does not read: a bare file name, a path in a fence or against other
punctuation, any other path with a slash (`origin/main`, `dist/`), a glob, a
`<placeholder>`, a `pnpm` name that follows a flag, and what follows the name,
such as the command after `pnpm stacks` or `pnpm exec`. Reading every path with
a slash gave mostly false alarms. So a path whose top-level folder is itself
gone is read only when it ends in a source file's name.

**The slug is `github-slugger`'s — the offline reimplementation of GitHub's
anchors that G29 follows — and not a hand-kept imitation of it.** A slug that
disagrees with GitHub has no direction: the author of the red link writes the
anchor the gate accepts, and that anchor is dead on GitHub.

## Defect gates

Rows that exist because a specific defect got through — except **G17, G18, G22
and G61**, written for defects that had not happened (G17 and G61 because the
change each shipped with made one reachable, G18 because somebody outside the
project looked, G22 because a rule was copied a third time), and G20, G23, G24
and G25, which exist because one rule had several implementations. Each was
written to fail first.

Rows are named, never counted or placed by position ("the last", "four"). A
positional reference to a table that grows is the same species as a count in
prose: it goes stale with nothing red. A name breaks loudly when a row is
renumbered, and a row's number is not knowable until it lands.

| Row | Name | Rule | Gate | Status |
| --- | --- | --- | --- | --- |
| **G10** | `cover-path` | one cover-path rule, one implementation | `gates/cover-path.test.ts` + `packages/core/src/covers/cover-path.test.ts` | ✅ |
| **G11** | `build-modes` | the two build modes differ only where documented | `gates/build-modes.test.ts` | ✅ |
| **G12** | `shelf-order` | `shelf_order` semantics | `gates/shelf-order.test.ts` | ✅ characterized |
| **G15** | `cover-budget` | the covers a build stages fit in a phone's graphics memory, measured on the fixture vault. ⚠️ **The real library's total is not measured** | `gates/cover-budget.test.ts` | ✅ |
| **G16** | `books-in-case` | every book stays inside its own case | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing measures a rendered scene now | ⚪ |
| **G17** | `deploy-branch` | a deploy publishes `main`, saved and the same as GitHub's, or says why not. ⚠️ **The arm asserting the guard lets `main` through executes only on the push run after a merge**: `gates.yml` runs on `pull_request`, `actions/checkout` builds `refs/pull/N/merge`, so `branch === 'main'` is never true on a pull request — **every pull request is green on it by construction, including one that breaks it**. ⚠️ **So this row fails the merge rather than the change**: in a merge train it reddens `main` between merges and blocks whoever is queued, for a defect in nobody's diff. **Its reds have had one cause** — an assertion that could not hold on a CI checkout, or a cold spawn past the guard on a loaded runner; the next would be the same cause, not bad luck. **The path has a pull-request twin**: `--stop-after-record` ends the run by design after step 0b's line and before G39 judges anything, so a test drives the real checkout with `--any-branch` down the same path — no mirror, the same cold spawn, the same budget — on every pull request, and the `main`-only test ends at the same designed stop instead of at the absent ref. ⚠️ **What is still `main`-only is one decision**: `--any-branch` returns before git is read, so `branch === 'main'` on the real checkout is still exercised only after a merge — the scratch repositories cover the decision, not the wiring. **The discriminator** still applies to that residue: on a red `main` here, re-run the failed jobs unchanged before investigating, and after merging anything, check the push run and not only the pull request | `gates/deploy-branch.test.ts` — its last two tests read the real checkout, the pull-request twin and the `main`-only arm, each with a timeout whose reasoning lives in the comment beside the second | ✅ |
| **G18** | `bounded-cover-bytes` | a provider's bytes are bounded, are an image, and come over https from the named host | `packages/core/src/covers/download.test.ts` | ✅ |
| **G20** | `public-build-artifact` | one inspection of the folder about to be published. ⚠️ **It holds two CSP shapes, off and on, by an `analytics` argument and never by the environment** ([ADR-0139](./adr/0139-optional-plausible-direct-to-plausible-io.md)): on adds `https://plausible.io` to `connect-src` and nothing else, an off build may hold no `plausible.io` and no module script on its notice pages, and `/privacy` names Plausible only in an on build (the `privacy` rule), **and the same three checks read the `notice-privacy` panel sliced out of `index.html`** when the page holds the notice modal ([site-notices C15](spec/site-notices/04-claims.md#what-the-notices-say)): text elsewhere on the shelf page cannot satisfy it, and a page that holds the modal without that panel is red. `gate:public` always passes `off`. ⚠️ **It also holds the room's WebAssembly and worker policy** ([ADR-0163](adr/0163-wasm-is-allowed-on-the-page-and-eval-is-confined-to-the-ktx2-worker.md)): `script-src` carries `'wasm-unsafe-eval'`, no directive carries `'unsafe-eval'` or `blob:`, `worker-src` is `'self'` alone; `'unsafe-eval'` is in exactly one `_headers` block, keyed on `/rooms/basis/ktx2-worker.js`, under exactly `default-src 'none'; script-src 'unsafe-eval' 'wasm-unsafe-eval'`, with the worker, its wasm and the wasm's Apache-2.0 licence text in the build; and no `*probe*` file under `rooms/`, nor text file carrying `stacks-confinement-probe`, is in a production build. ⚠️ **It reads `_headers`, never the served response**: whether the host serves that header and Safari applies it is read by hand on a preview in #593 T6 | `gates/public-build-artifact.test.ts` | ✅ |
| **G21** | `no-live-network` | no test makes a live network call | `gates/no-live-network.ts` + `gates/no-live-network.setup.ts`, specced by `gates/no-live-network.test.ts` | ✅ |
| **G22** | `cover-candidates` | one cover-preference rule, one implementation, right way round | `gates/cover-candidates.test.ts` + `packages/core/src/covers/cache-cover.test.ts` | ✅ |
| **G23** | `key-if-present` | one absent-key helper, one implementation, under any name, called by exactly the files the gate names | `gates/key-if-present.test.ts` + `packages/core/src/key-if-present.test.ts` | ✅ |
| **G24** | `repo-root` | one repo root, one derivation | `gates/repo-root.test.ts` | ✅ |
| **G25** | `one-usable-width` | the packer's capacity and the placer's consumption are one number | `packages/site/src/shelf/shelf-width.test.ts` + `packages/site/src/shelf/books.test.ts` | ✅ |
| **G26** | `lookup-recall` | a lookup finds books the providers demonstrably have — and still refuses the ones they do not | `gates/lookup-recall.test.ts` + `gates/recall-corpus.ts`, replayed from `fixtures/api/lookup-recall.json` | ✅ |
| **G27** | `enrich-report` | a command's report accounts for every book it counted | `gates/enrich-report.test.ts`, over `packages/cli/src/enrich-report.ts` | ✅ |
| **G28** | `no-board-collisions` | no book's board passes through its neighbour's | `packages/site/src/shelf/placement.test.ts` | ✅ |
| **G39** | `metrics-freshness` | the trend record is fresh **per series**, because one series going quiet while the others stay healthy is the failure the record exists to expose — and an aggregate check cannot see it. A gated series with **no sample at all** refuses exactly as a stale one does, which makes the check parse samples rather than filenames | `gates/metrics-freshness.test.ts` — the refusal is `pnpm deploy:site`'s, driven onto a scratch repository via `GIT_DIR` on G17's idiom, an empty record included; the 3-day edge is `scripts/lib/metrics-read.test.ts`, because the script cannot be told what day it is | ✅ |
| **G42** | `dependency-audit` | a dependency with a known high or critical advisory reaching `main` | the `audit` job in `.github/workflows/gates.yml`, running `pnpm audit --audit-level=high` — asserted by the `action-pins` spec, which reads the job, a step that is only that command and can fail the job, and its place in the `gates` aggregator's `needs:`. It is a row because G19 (`constitution-scoreboard`) reads rows only: a job described in a paragraph would sit green and false the day the job was deleted | ✅ |
| **G44** | `stryker-reporters` | the mutation run's Vitest reporters ↔ the ones a laptop resolves, and the nightly's `--reporters` flag ↔ Stryker's own list. Vitest appends its `github-actions` reporter **only to a list that resolved empty**, and that reporter's job summary appends to `$GITHUB_STEP_SUMMARY` once per `onTestRunEnd` — once under `pnpm test`, once **per mutant** under Stryker. Over the real scope of ~5900 mutants that is 1054k, past the 1024k GitHub accepts. ⚠️ **Nothing local can catch it**: `GITHUB_ACTIONS` is unset on a developer machine, so the reporter is never added and the file is never written | `gates/stryker-reporters.test.ts` — three clauses. The option is worth nothing in a file Stryker does not load, so first the `vitest.configFile` wiring, then a **non-empty** `reporters`. Third, the nightly's `--reporters` is Stryker's own list plus `journal`, because the flag replaces the list ([ADR-0306](adr/0306-a-cut-off-night-is-finished-by-a-second-job.md)). ⚠️ The first two prove the condition, never Vitest's honouring of it — G40's stated limit | ✅ |
| **G45** | `deploy-flags` | every flag `pnpm deploy:site` reads is a flag `docs/commands.md` documents, and the reverse. A flag that skips the whole three-gate contract on a path that still uploads must be documented, not left in the implementation alone. ⚠️ **G17 pins which spellings override the branch guard; this row pins the flags that clear the contract.** | `gates/deploy-flags.test.ts` — the roster in both directions, floored at 3 a side so a regex that stops matching cannot pass two empty sets off as agreement, plus a third clause pinning the extraction itself: every `process.argv` occurrence in the script must be a literal `--flag` test, or a flag read some other way is undocumented by construction. The one exception is the call that refuses an unknown option, whose own list is held to the same roster. That pattern reads either quote form, planted both ways. ⚠️ It pins the roster, **never a flag's reach**: the gate commands sit past step 0 and every harness that drives this script stops there. Reach is held by the comment convention at `fail()`, and named as a comment | ✅ |
| **G46** | `lint` | a floating promise, an unhandled union case or an unsafe use of `any` reaching `main`. The two complexity counters' Oxlint configs are population reports and never verdicts, so this row has a config of its own; `tsc --noEmit` does not catch these. ⚠️ **This row overlaps G6 (`site-core-imports`) on purpose.** The two rules that reproduce G6 exactly, on all four of its documented cases, are `no-restricted-imports` and `no-import-type-side-effects`, **in none of the five presets**: both are enabled for the site package only; why both checks stay is recorded on G6's row | `pnpm lint` — Oxlint with `.oxlintrc.json`, the type-checked recommended set tuned to four repository idioms plus `switch-exhaustiveness-check`, over every `.ts` file, tests included, and G6's two opt-in rules over the site package. Run by the `style` job in `.github/workflows/gates.yml`, beside `audit` rather than inside the `suite` matrix, because a lint verdict cannot move with the Node version. ⚠️ **Nothing gates the config**: four tuned options are four places a rule can be weakened later, the site pair's two entries and their `files` glob are more, and no gate here reads a lint config — [recorded, not solved](#not-gated-deliberately) | ✅ |
| **G48** | `markdown` | a pull request that breaks the documentation's shape, with the fix command in the output. It catches what the other documentation gates cannot: a row with the wrong cell count, whose `✅` does not render; a dead same-document anchor (G29 (`doc-links`) checks `#` targets, and MD051 stays for a wrongly cased `[x](#Title)`, which G29 accepts and MD051 refuses); and a duplicate heading in the file G41 extracts **by heading**. ⚠️ **The rule set is narrow because a default run is dangerous and its damage is silent**: at default rules a fix pass rewrites files, corrupts issue references, code spans and a verbatim quotation, with every test green (the figures are in [ADR-0075](adr/0075-the-markdown-fix-flag-is-allowlisted.md)) | the `style` job in `.github/workflows/gates.yml`, running `pnpm lint:md` at the rule set in `.markdownlint.jsonc` — asserted by `gates/markdown.test.ts`, which reads the job, its command and that the `pnpm lint:md:fix` script exists; G40 (`action-pins`) reads its place in the `gates` aggregator's `needs:`. ⚠️ Its second clause **measures rather than declares**: one probe document per adopted rule is linted, fixed and linted again, so the seven rules `pnpm lint:md:fix` may rewrite are checked against what the installed version actually rewrites. A bump that widens that set is red here and refused by the command before it touches a file | ✅ |
| **G49** | `format` | a source file whose shape nobody normalised. The cost is not cosmetic: an extraction regex that hardcodes one quote form finds nothing in the other, and its red (*extraction found 0 CLI subcommands*) names no quote. ⚠️ **It is blind to every `.astro` file**: Prettier infers a parser from the extension and has none for `.astro`, so a directory sweep skips them **in silence, exiting 0**. Named on the command line those same files error. So a green here is not a coverage figure, and `docs/commands.md` says so where the command is documented | the `style` job in `.github/workflows/gates.yml`, running `pnpm format:check`; `pnpm format` is the whole remedy, which is what admits a style rule to the aggregator under the reach test ([ADR-0227](adr/0227-consistency-is-a-defect-here-so-a-style-rule-may-block-a-merge.md)). Configured in `prettier.config.mjs` and `.prettierignore`, each setting carrying its measured reason; [ADR-0074](adr/0074-prettier-formats-code-and-nothing-else.md) | ✅ |
| **G50** | `astro-types` | a type error in an `.astro` page's frontmatter reaching `dist/`. G7 reads `<script>` blocks as text and `pnpm typecheck` does not read `.astro` at all, so the **frontmatter** — real TypeScript that really runs at build time — is typechecked by this row alone; a wrong-typed call planted there passes `pnpm typecheck`, G7 and an unchecked build, and ships into `dist/index.html` | `tsc -p tsconfig.astro.json --noEmit --runExternalCode` in `packages/site`'s `build` script, between `astro sync` and `astro build`, inside `pnpm build`, which the `suite` matrix already runs. TypeScript reads the `.astro` files through `@astrojs/ts-content-mapper`. `gates/astro-types.test.ts` pins the wiring, because a gate living only as a substring of one npm script is G45's finding exactly. ⚠️ **The order is load-bearing and asserted**: checked after the build, the error is still reported and the output carrying it is already written. ⚠️ It pins the wiring, **never the checker's verdict** — G40's and G44's stated limit; the verdict is the planted error recorded in [ADR-0268](adr/0268-one-compiler-and-one-linter.md). ⚠️ **`--runExternalCode` lets TypeScript run the mapper's code during the check**, which is why the mapper is pinned exact and that record states the risk | ✅ |
| **G51** | `coplanar-faces` | a member of the bookcase sitting back on a plane an upright owns. Every member is a box, and **two faces that share a plane while overlapping in the other two axes** are the condition for two fragments to arrive at the same depth and let floating-point precision decide which one draws, with the camera's near and far of 0.1 and 100 leaving the depth buffer nothing to separate them with. ⚠️ **A texture does not cause this, it reveals it**: the backboard is a second material in a second colour while every other woodwork face carries the identical flat one, so only the pairs the backboard takes part in could flicker, and every other pair becomes visible at once the moment a texture lands. ⚠️ **Fixing the pair somebody points at leaves the rest**: shortening the planks in `x` still leaves every backboard pair *and* the plank front and back faces at `z = ±0.36` | `gates/coplanar-faces.test.ts` — the whole class enumerated from `SHELF`, `PLANK_INSET` and `BACKBOARD_INSET` at five row counts, the count derived as `8 × (rows + 1) + 6` rather than written down. ⚠️ **The un-inset count is asserted first, as the positive control**: an enumerator that has stopped matching reports zero ties on a geometry riddled with them, and a gate asserting only *zero* would call that a pass. A further clause holds the backboard at **twice** the plank's inset by re-creating the tie an equal one would make — 10 pairs at `±1.786`, which the uprights happen to hide. ⚠️ **It mirrors `buildShelf`'s arithmetic and never reads the scene graph**, G40's and G44's stated limit, so a last clause reads the three `BoxGeometry` calls in `buildShelf` and refuses a member sized off no inset — the vacuous green where `bookcase.ts` is correct and nothing consumes it. | ✅ |
| **G52** | `sheet-size` | a woodwork sheet too big for the shelf to afford. **G15 (`cover-budget`) counts cover bytes only and would not notice an 8192-square file**: it stages the fixture vault through the publisher and measures what lands in `covers/`, and a file committed straight into `packages/site/public/` passes through none of that — so the shelf's *furniture* is measured by this row alone. ⚠️ **The cost that matters is decode, not download**: a sheet is a few hundred kilobytes on the wire and `edge² × 4` bytes of RGBA once it reaches the GPU — 4.0 MB at 1024, **16.0 MB at 2048**, uploaded before the first frame beside every cover. It is the arithmetic G15 applies to covers, held here for the one asset class G15 does not read. ⚠️ **A desktop render sees none of it** (the smoke gate, retired in #618, ran on one) — a desktop context with gigabytes of headroom | `gates/sheet-size.test.ts` — two caps over every file in the site's public wood directory, because two different things go wrong: the **long edge**, which is what reaches graphics memory, and the **byte size**, which notices a sheet re-encoded at a quality nobody asked for and dimensionally innocent. ⚠️ **Neither cap is derived from what is in the directory today**, which would be a floor equal to a population — both are set against the sheets the roster is meant to hold, so a later sheet lands without relitigating this number. ⚠️ **A directory sweep passes perfectly when the directory is empty or renamed**, so three clauses close that: the sweep is floored, a file `sharp` cannot open is a red naming it rather than a silent skip, and every URL `woodwork.ts` resolves must name a file that is really there — which is also what points the caps at the sheets that ship. ⚠️ **Every sheet a default page fetches, not the woodwork's alone**: it fetches two, the backboard's being a constant, and a clause naming one leaves the other pointed at by nothing. It caps what is committed and **never what is fetched**: G21 records any request the suite makes | ✅ |
| **G53** | `one-sheet` | a woodwork sheet nobody selected reaching every visitor | Merged into `packages/site/src/shelf/woodwork.test.ts` (the species menu), with the count of sheets a default page fetches in **G52** `sheet-size` | ✅ |
| **G54** | `woodwork-readback` | a shelf reporting a configuration it is not running. ⚠️ **A query string is an assumption until something states what came out of it.** A repeated parameter resolves to the *first* (`URLSearchParams.get`) and an absent one read through `Number(null)` is `0`, not its documented default; neither is a change anybody makes, so the shelf is wrong from its first frame. Unlike the look, which is the owner's verdict on a live build and never a number, that is machine-checkable | `gates/woodwork-readback.test.ts` over `describeWoodwork`, which is pure and lives in the module with no Three.js in it — so this gate needs no WebGL context, the same split `page-edges.ts` and its spec already make. ⚠️ **`ApplyReport` carries a fifth category, because the other four are all *transitions***: `applied`, `needsRebuild`, `needsReload` and `refused` each answer *what changed*, and a shelf wrong from its first frame never changed. `resolved` answers *what is running*, on every apply, whether or not anything moved. ⚠️ **The line count is the assertion, not a search for two strings**, since a partial report is how a knob hides: a knob dropped from the list is a knob nothing states. Clauses hold it to naming the species, the sheet or *no map*, the world size it laid at — the half no whole-frame number sees — and the fibre scale **in force** rather than the one asked for. An unrecognised species is **refused in the report and not dropped at parse**, which is where `cover_source`'s drop-on-mismatch rule stops transferring: a note nobody is watching may drop a bad value, a control somebody just moved may not, because a dropped value looks exactly like a value that was applied. ⚠️ **A correct read-back that nothing calls reports nothing**, so a text clause reads `applyLive` and refuses a body that does not call `describeWoodwork` and spread **both** of its lists, and a second gives the panel's pure row model (`panel-model.ts`) an `ApplyReport` and asserts every resolved line reaches the status text (the shipped panel is a loop over that model, and the retired smoke gate read the status monitor's text off the real pane for the `resolved` line, which nothing reads now) — G51's closing move, on the model rather than a search of the panel's source. ⚠️ **It asserts against shipped code and never against the render harness** | ✅ |
| **G55** | `pr-conventions` | the pull request title and body, which are the strings a squash-merge lands on `main`. `squash_merge_commit_title: PR_TITLE` and `squash_merge_commit_message: PR_BODY`, so the title **is** the commit subject and the local one is discarded ([ADR-0057](adr/0057-the-pull-request-title-is-the-commit-subject.md)). ⚠️ **A `commit-msg` hook is the wrong instrument**: it lints the subject the squash throws away, leaving the landed one unchecked *while making the convention feel enforced* — a layer that reads as coverage and is not, which is worse than the honest gap it replaces. ⚠️ **The body half is exempted for two bots, `dependabot[bot]` and `github-actions[bot]`**: the list is one array in `scripts/lib/pr-conventions.ts`, and its test states it whole. A bot body is a changelog and has never carried the two questions, because the bot does not read the template, and a weekly red only a human can clear is the tax half of Clause A. The second entry is there for Renovate (STACKS-92) and covers every workflow here that opens a pull request with its own token. A bot's *title* is exempted by nothing: `.github/dependabot.yml` sets `commit-message.prefix: 'ci'` on both ecosystems, so Dependabot's conforms by construction rather than by somebody renaming it every week | the `conventions` job in `.github/workflows/gates.yml`, running `scripts/check-pr.ts` over the pure matcher in `scripts/lib/pr-conventions.ts` — asserted by `gates/pr-conventions.test.ts`, which holds the type and scope lists to `AGENTS.md`'s prose in both directions, the two protected questions to `.github/pull_request_template.md`, and the job to the aggregator's `needs:`. ⚠️ **The lists are parsed, never copied**, which is G14's and G19's shape. ⚠️ **A heading counts only where the page shows one**: comments are stripped before the heading is searched for, so a body carrying both protected questions inside one `<!-- … -->` — rendering as nothing at all — fails, and a fenced one fails too. A fence is *unheaded* rather than deleted, since deleting it would redden a section whose whole answer is a code block. ⚠️ **A title is attacker-controlled text on a workflow that runs on forks by design**, so every string arrives through `env:` and a clause refuses any `run:` step in the file interpolating event data — with `zizmor` in the `audit` job carrying that rule to every workflow this spec does not read ([ADR-0082](adr/0082-zizmor-lints-the-workflows.md)). ⚠️ **That clause is proven by planting the hazard in the very step this row is about**: a `run:` anchor at an indentation neither of the file's two step shapes uses clears its own floor of eight and reports nothing. ⚠️ **No job-level `if:`**, because the aggregator fails on a skipped dependency and this workflow also runs on `push` to main; the script reads `GITHUB_EVENT_NAME` and reports instead of skipping. ⚠️ It pins the trigger list and **never GitHub's honouring of it** — G40's, G44's and G50's stated limit; that an `edited` event re-runs the check was observed rather than in a test, and the register entry names the runs | ✅ |
| **G59** | `large-library-lit` | a large library is not drawn dark by the fog | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing reads a tall bookcase's picture now | ⚪ |
| **G60** | `context-loss-fallback` | a lost WebGL context ends with the shelf drawn again, painted | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing stages a lost context now | ⚪ |
| **G61** | `one-shadow-reader` | one program reads the shadow map, in at most 4 draws a frame | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing counts a rendered page now | ⚪ |
| **G62** | `ignore-expiry` | an `auditConfig.ignoreGhsas` entry outliving its reason. Each entry carries a date in its trailing comment (`# YYYY-MM-DD, <why>, fix pending`) and **fails once more than 30 UTC calendar days old**, on day 31 and not day 30; an entry with no readable date, a date that is not a calendar date, a date in the future, or a shape the reader does not recognise **fails closed**, like `private:`. ⚠️ **The date is data in a comment**, so the reader works on raw lines and reads only the live uncommented `auditConfig` block — the template at the foot of `pnpm-workspace.yaml` is never an entry, and an absent or empty block passes. ⚠️ **The live assertion is vacuous while no entry exists**; the synthetic cases carry the proof. ⚠️ **Its answer changes with the calendar, on purpose**: the renewal is the re-decision ([ADR-0095](adr/0095-a-comment-carries-the-date-and-an-ignore-expires-in-30-days.md)) | `gates/ignored-advisories.test.ts`, over `scripts/lib/ignore-ghsas.ts` — the pure judgement with an injected `now`, G39's shape | ✅ |
| **G63** | `ignore-fix-published` | an ignored advisory whose fix has shipped. A step in the `audit` job, after `pnpm audit`, reads each ignored advisory from GitHub and its package's versions from npm and fails when **a stable version above the vulnerable ones and outside the vulnerable range is published** — decided from npm's own list, never from the advisory's `first_patched_version`, which is `null` for GHSA-vfj7-8cjw-p6xm. **Fails closed** on a failed lookup, an advisory with no npm entry, and an affected range matching no published version (a wrong name and a broken read both look like "no fix"). ⚠️ **Never `pnpm audit --ignore-unfixable`**: it ignores nothing and writes `auditConfig: {}` into `pnpm-workspace.yaml`. **The step's I/O is tested in `scripts/check-ignored-advisories.test.ts`**, with GitHub and npm replaced (G21 stays untouched); the gate file drives the pure judgement and asserts the step exists, follows `pnpm audit` and takes its token through `env:`, so deleting it goes red | the `ignoreGhsas guard` step in `.github/workflows/gates.yml` running `scripts/check-ignored-advisories.ts`, judged by `scripts/lib/ignore-ghsas.ts` and asserted by `gates/ignored-advisories.test.ts` | ✅ |
| **G64** | `tuner-split` | a page without `?debug` fetches no tuner byte | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing reads what a page fetches now | ⚪ |
| **G65** | `styled-pane` | the `?debug` pane is styled under the site's CSP | Retired (#618, [ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)): nothing opens the pane now | ⚪ |
| **G66** | `control-characters` | a C0 control character in a tracked text file, other than tab, LF and CR. PowerShell reads a backtick as an escape inside a double-quoted string, so a Markdown code span written through one — `` `auditConfig` `` — loses its backtick and first letter to U+0007, which draws as nothing. **Nothing else reads bytes a renderer hides**, so the loss ships with every gate green. ⚠️ **Bytes, not characters**: a UTF-8 file holds a byte below 0x20 only as that character, so the sweep needs no decoding and reads a file that is not valid UTF-8 too. ⚠️ **Text is every tracked path `BINARY` does not match**, the extension list G13 (`no-third-party-material`) reads, moved into `gates/repo.ts` for both — so a binary with an unlisted extension is read as text and reddens this row alone, since G13 never looks at a path `BINARY` does not match. The remedy is one line, and it moves the file rather than clearing it: adding the extension to `BINARY` hands the file to G13, which reddens unless the file is allowlisted or sits in a generated directory. DEL (U+007F) and the C1 range are not read | `gates/control-characters.test.ts` — the sweep over every tracked text file, with a vacuity floor of 400 files, and the judgement planted on synthetic bytes in the same file | ✅ |
| **G67** | `release-age` | pnpm's release-age window left to pnpm's default. The row fails unless `pnpm-workspace.yaml` carries `minimumReleaseAge` **once, as a top-level key, as a plain integer of at least 10080**: absent, under seven days, only in a comment, nested, quoted or written twice all **fail closed**. **The hatch is held too**: every `minimumReleaseAgeExclude` entry must name one exact `package@version`, because pnpm 11.18.0 takes `'*'` there as every package and a bare name as every version, so one wildcard would switch the window off with the key still at 10080. **So are the two switches** that do the same, each measured on 11.18.0: `minimumReleaseAgeStrict`, if present, must be `true`, and `trustLockfile`, if present, must be `false`, quoted keys included. **The other side doors are held too**: `minimumReleaseAgeIgnoreMissingTime` must be present and `false`, and `trustPolicy` present and `no-downgrade`, both required because pnpm's default for each is the unsafe value; `trustPolicyExclude` gets the hatch's exact-version rule, and `trustPolicyIgnoreAfter`, `configDependencies`, `pnpmfile` and a root `.pnpmfile.*` fail. **Every exclude, age or trust, must name a `name@version` the lockfile holds**, or an old one would let that exact version back in unreviewed. **Every `resolution` in `pnpm-lock.yaml` must be `{integrity: sha512-…}` and nothing else**, counted against the package keys; ⚠️ that rule, not the missing-time key, is what keeps git and tarball dependencies out, measured on 11.18.0. `trustPolicyExclude` is empty today, and an entry turns the row red until the test names it. `cf`, the Cloudflare CLI, must be an exact root devDependency, and **every script that runs it runs it one way**: its entry point in the root `node_modules`, `join(REPO_ROOT, 'node_modules', 'cf', 'bin', 'cf')`, written once, under `process.execPath` an exact number of times, with no `shell: true`, no quoted `'cf'` outside that path (so neither a PATH `spawnSync('cf', …)` nor `'exec', 'cf'`, where a package folder's `.bin` comes first), no command string starting `cf`, no package runner, no `cf@` version and no wrangler in its code (STACKS-13, the owner's answer to the review's A2). `scripts/deploy.ts` runs `cf`'s offline dry run and the upload through one spawn, prints `to publish: pnpm deploy:site` and never the bare `pnpm exec cf` upload, which would skip its checks, and keeps its pin refusal and narrowed environment. The cooldown on the github-actions entry in `dependabot.yml` is **not gated**, like the npm entry's. ⚠️ **It reads raw lines, not YAML**, because the root has no parser and one key is not worth a dependency. ⚠️ **It cannot see whether pnpm honours the key**; that was measured once: `pnpm config get` read 10080 and a frozen install of a four-day-old entry failed under it. ⚠️ **Nor does it see an override**: `--config.minimum-release-age` on a command, or `pnpm_config_minimum_release_age` in the environment, beats the file (measured with `pnpm config get` on 11.18.0). The owner's read of a workflow change is what holds that. **The Worker's deploy is held to the same form**: `scripts/deploy-ask.ts` as `deploy.ts` is, its build and upload through one spawn, printing `pnpm deploy:ask`; `scripts/lib/ask-live.ts`, which only reads; and the two scripts that use the owner's `cf` login (`scripts/evals-ask.ts`, `scripts/ask-status.ts`), each behind its own pin check, with `evals-ask.ts`'s refusal of `--gateway` pinned too. The Turnstile module names `cf` nowhere and spawns nothing, its entry runs `cf` in one spawn behind the pin check from `packages/ask`, neither asks `cf` for the login's token, and the entry loads no `.env`; and `scripts/deploy.ts` must still call both Turnstile key checks. **`scripts/preview-fixture.ts` is held to the same form**, the upload and the delete of the one named preview through one spawn, and never asks for the login's token. Each rule has a planted failing case | `gates/release-age.test.ts` | ✅ |
| **G68** | `debug-pane-imports` | the `?debug` pane growing a second door, or a second holder of the library. `boot.ts` reaches the instruments through `debug-pane.ts` by one dynamic import, and `debug-pane.ts` is the only file in the site that imports `tweakpane`, `@tweakpane/*` or a `.css?url` as a value ([ADR-0119](adr/0119-one-pane-for-every-debug-instrument.md)). **Nothing else could see it**: G64 (`tuner-split`), now retired, asked only that a page without `?debug` fetches no Tweakpane byte, and a second lazy import of an instrument, or a view that imported `Pane` itself, stays lazy behind `?debug` either way and reaches no visitor. Two clauses: `boot.ts` imports `debug-pane.ts` exactly once, by `import()`, and reaches no file the shell itself imports (its other lazy imports are not this row's concern); and no file under `packages/site/src` but the shell imports the library as a value, statically or by `import()`. A statement-level `import type` is erased and passes, as in G6; `import { type X }` does not. A third clause holds the black box's direction: `diagnostics.ts` reaches none of the pane's files in any form, and `blackbox-readout.ts` reaches `diagnostics.ts` only as a statement-level `import type`, because the recording is an eager static import and one value edge into the pane would put Tweakpane in front of the page it measures. ⚠️ **It reads value imports only.** A view that imported Tweakpane as a type would pass, though ADR-0119 asks for none, and the rule is otherwise held by review. | `gates/debug-pane-imports.test.ts` — the two clauses over the real files, a vacuity guard, and the judgement planted on synthetic sources in every import form | ✅ |
| **G69** | `one-ai-call` | an unmetered model call. The Ask the library Worker's spend is capped by an AI Gateway rule that counts only calls made through the gateway, and the prototype measured that a call without the `gateway` option is **not blocked at all** ([ADR-0127](adr/0127-the-ask-worker-is-the-sites-first-endpoint-and-its-first-outbound-flow.md)). Four clauses: `AI.run` appears in `packages/ask/src/ai.ts` exactly once and nowhere else in the TypeScript or JavaScript under `packages/`, `scripts/` and `gates/` (test files excepted); that call passes `gateway: { id: env.ASK_GATEWAY_ID }` and `skipCache: true`; and no other Worker file names the binding at all, `env.ts`'s declaration excepted, so a destructured `{ AI }` cannot route round the first clause; and `ai.ts` itself names the binding exactly once, by the call, so a local alias (`const m = env.AI`) cannot let a second call through while the count stays 1. ⚠️ **It reads source text.** A call built from a string, or through a helper that receives the binding as an argument, is not matched; the one function is the only place the binding is in scope, and the third and fourth clauses are what hold that. ⚠️ **It cannot see the gateway's own settings**: that the rule exists, authentication is on and logging and caching are off are [read back after `terraform apply` and tripped by a live call](spec/ask-the-library/02-design-patterns.md#what-only-the-deployed-worker-can-show), both the owner's steps | `gates/one-ai-call.test.ts` — the four clauses over the real files with a vacuity guard, and the judgement planted on synthetic sources | ✅ |
| **G70** | `mutation-dry-run` | a spec that Stryker's sandbox breaks, merged because no pull request ran the dry run, so the first place it showed was the next nightly (a spec reading an instrumented file such as `scripts/ask-status.ts` as source text). The job runs `pnpm exec stryker run --dryRunOnly` on **every** event the workflow runs on, with **no filter**: the sandbox rewrites `.ts` files that no `mutate` glob matches, and a Stryker or Vitest bump breaks it without touching a line of code, so a list of paths that can break it fails closed on the pull request it should have caught. ⚠️ **A dry run, not the mutation run**: the full run stays nightly and `pnpm mutation:run` stays a measurement. ⚠️ **A flake is not hidden**: a red that a rerun clears gets an issue and not an exclusion. The structural gate that would fail when a spec reads an instrumented file as text **is not built** and is the owner's call: it would back no acceptance claim, and it would cost regexes over spec sources | the `mutation-dry-run` job in `.github/workflows/gates.yml`, asserted by G40 (`action-pins`), which reads its place in the `gates` aggregator's `needs:` and its `success` comparison, and by a G70 clause in the same file, which holds the job's text to exactly one `run:` line reading `pnpm exec stryker run --dryRunOnly` with no `continue-on-error:` and no `if:` — so a swallowed exit code, a narrowing `--mutate`, `continue-on-error` or a condition is red, each planted on a copy and one on the real workflow. Its reproduction and the usual fixes are in `docs/commands.md`. The register entry cites the run that observed it red | ✅ |
| **G71** | `doc-word-budget` | an agent-facing doc stays short enough to read whole | Retired (STACKS-19, [ADR-0201](adr/0201-the-word-caps-are-removed.md)): nothing counts a doc's words | ⚪ |
| **G72** | `threat-model-cap` | the threat model stays short enough to read | Retired (STACKS-19, [ADR-0201](adr/0201-the-word-caps-are-removed.md)): nothing counts its words | ⚪ |
| **G73** | `room-build-record` | any room serving files its `build.json` does not describe: a texture swapped in by hand, or left behind by a rebake that renamed it. The record holds the bake command, the tool versions and the SHA-256 of every input and served file, and the row holds it and the disk to each other **both ways**: an unlisted file in the room's folder is red, and so is a listed file that is not served, and so is a served file the GLB does not name (a cover copied in and refreshed into the record). It also refuses an absolute path, drive letter, `~` or `..` in the record, a bake command without `--factory-startup` or with an auto-run flag, and an input hash that is not `inputs.json`'s. A room's light pictures (`public/room-lights/<room>/`, STACKS-59) are held the same way by the record's `lights.files` and to their own `index.json`. ⚠️ **It proves the files are the recorded ones, not that the bake would make them again** ([ADR-0161](adr/0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md)). The remedy for a red is `node packages/site/rooms/shared/record_build.mjs <room>` | `gates/room-build-record.test.ts` — the real record against the real folder, floors of ten files and ten inputs, and each judgement planted red on a copy | ✅ |
| **G74** | `room-budget` | any served room growing past what a phone should download. Three caps, for each room, read from the committed files: the packed GLB at most **5 MB**, the GLB with **either texture set** at most **40 MB each** so the cap holds whichever is the default, and no served file over **25 MiB**. The room's light pictures count towards both sets, though they are fetched only once somebody is about to use a switch. A globe that turns counts in both sets too. ⚠️ **MB is decimal and MiB binary**, as the spec reads them. ⚠️ **A file the GLB names that is not served is red**, never counted as zero. ⚠️ **It reads committed bytes, not the transfer size**, which `pnpm preview:fixture` reads | `gates/room-budget.test.ts` — the three caps over every served room, each GLB's image list floored at ten, each cap planted red on numbers | ✅ |
| **G75** | `room-inputs` | a bake input nobody can trace. Every `inputs.json` entry carries an https page URL with no query string and nothing that reads as a signed link, a licence of CC0, public domain or CC BY, a SHA-256, a destination `fetch_inputs.py` would not refuse, and either `manual: true` or a fetch URL on a host that script allows (read from it, so the list is in one place); a CC BY entry is credited in `SOURCES.md` by author and page. **And every input has a credit row in the 3D credits modal** ([#621](https://github.com/mephistopheles4/stacks/issues/621)): `credits.json` beside `inputs.json` holds one entry per page the inputs name and none for a page they do not, read through the page's own `buildCredits`, and a CC BY row says what the bake changed. The creator, link and licence are read from `inputs.json`, never typed twice. ⚠️ **It holds that a note exists and is not empty, not that it is true**: what the bake changed is the author's word. ⚠️ **It reads what the file claims, not what a host says**: the audit against each host's API ran once, by hand, on 2026-11-16 | `gates/room-inputs.test.ts` — every entry of every served room, floors of ten entries and one CC BY a room, the three allowed hosts, each rule planted red on a copy; and the credit clauses over every room, shown red on an input with no `credits.json` entry and on a new input added with none | ✅ |
| **G76** | `doc-toc` | a doc whose table of contents names headings it no longer has, so a model that reads only part of it is misled about what it holds ([ADR-0254](adr/0254-doctoc-writes-the-tables-of-contents.md)). It checks each doc that has a table, under the paths in `package.json`'s `toc` script. The remedy is `pnpm toc`. ⚠️ **A long doc with no table passes**, and so does one whose markers were deleted. ⚠️ **Nothing here holds the step**: deleting it passes every other gate | the `style` job in `.github/workflows/gates.yml`, running `pnpm toc --dryrun` | ✅ |
| **G77** | `test-hygiene` | a test that passes or fails on how busy the machine is, or hangs its worker. Read as a syntax tree, every tracked test, setup file and `gates/` helper is refused a timer, a stopwatch, a difference with `Date.now()`, a `vi.waitFor` or `vi.waitUntil` of its own, a numeric limit under 60 s, a `spawnSync`, `execFileSync` or `execSync` without a written `timeout`, and a copy of the kit's names. `gates/test-kit.ts` is the one file allowed them: `until` (one 90 s deadline that only ends a hang) and `growthRatio` (a ratio, not a stopwatch). Ported from grimoire (GRIM-491, GRIM-468; STACKS-34). ⚠️ **No comment lifts a rule and there is no exception list**: a case nothing fits goes to the owner by name. ⚠️ **A syntax scan cannot see** a timer in an imported product module, a short time handed to the product as a setting, a name built at run time, a wait in a program written as a string, or a count of event-loop turns; the header of the spec lists them | `gates/test-hygiene.test.ts` | ✅ |
| **G78** | `renovate` | Renovate, which holds a token that can write to this repository, doing more than the trial approved ([ADR-0318](adr/0318-renovate-moves-npm-packages-on-the-built-in-token.md)). `.github/workflows/renovate.yml` without its comments must be **one exact text**, so a new trigger, permission, step, secret or setting is red, and so is an image that is not pinned by version and digest. No other workflow may hand its token `pull-requests: write`. **Exactly one of Renovate and Dependabot opens ordinary npm updates**: Renovate's dry run and Dependabot's npm limit of 0 are one switch. In `.github/renovate.json` the top-level settings are compared whole (seven days of age, three open, no automerge), Node is one exact version, and the package rules are **applied in order to every dependency here**, so a later rule that lifts a hold is red, and so is a rule this gate would read differently from Renovate. What is held must need a tick and carry its own harm, check and end, and a package with a check must carry its note. A `renovate.json` at the root, which Renovate would read instead, is red. ⚠️ **It reads two files and never Renovate**: that Renovate honours them was seen in a lookup run and in a full dry run. ⚠️ **It does not know how old a pin is**, and the image and Node are moved by hand. ⚠️ **It cannot read the GitHub setting** that lets a workflow open pull requests | `gates/renovate.test.ts` — the real files, with the workflow, switch, hold, group and note rules planted red on copies, and floors on the workflows, dependencies, overrides and rules it finds | ✅ |

**G21 gates a rule that two files already claimed was true.** `AGENTS.md`
says that tests make no live calls and use cached API fixtures, and
`packages/core/src/covers/download.test.ts` opens by stating "No test makes a
live call". Prose does not hold that; the gate records every request a test
makes.

**Nothing goes red by itself when a test calls the network, because the test
passes either way.** Assertions that never look at the cover pass offline and
online alike; the only symptom is a test several times slower than its
siblings, which reads as an outlier and then as an intermittent timeout on a
loaded runner.

The seam is worth naming, because the gate does not close it. The metadata layer
takes an injected `HttpGet` precisely so tests stay off the network, but the
injection stops short of the bytes: `covers/cache-cover.ts`'s `download` reaches
for the global `fetch`. A caller passing a fake `get` still makes a real
request, and `enrich.ts`, `add-book.ts` and `import/index.ts` all reach it.

**Recording the attempt is the whole design, and the throwing is not.** The
obvious guard — replace `fetch` with one that throws — does not work here, and
it does not fail loudly enough to tell you so. `download` wraps its fetch in
`catch { return undefined }`, deliberately, because a missing cover must not
stop a book being logged; so the refusal is swallowed, the cover is dropped, and
every assertion still passes. So the guard records each attempt and asserts in
an `afterEach`, where no `try/catch` in the code under test can reach it. The
throw stays — it keeps the call off the wire and lands the error near its cause
— but it is not what makes this gate red. The record is cleared per test, so
the failure names the URL and the stub that fixes it, and only the test that
made the call fails.

**The spec cannot install the guard by asking about it.** Installation lives in
`no-live-network.setup.ts`, apart from the guard, so `globalThis.fetch ===
guardedFetch` is true only if the setup file ran. Were the two one file, the
spec would install the guard by importing it to compare, and deleting
`setupFiles` from `vitest.config.ts` would leave every check green. This is the
same lesson as G19's three holes — *anchor the assertion to the thing that
carries the claim* — and the reason a gate is not finished when it passes.

**What it covers is `fetch`, in this process** — every request this repo makes,
since nothing here uses `node:http` directly. Two things sit outside it, stated
rather than implied: a test that shells out to a script making its own requests
(`gates/deploy-branch.test.ts` really does spawn one, driven onto paths that
upload nothing, but that is the script's own guard), and any future code that
reaches the network by some other API. The escape hatch for a test that
genuinely needs a response is `vi.stubGlobal`, named in the failure message
rather than only here, since the message is where somebody will meet this rule.

**G17 gates the deploy script's refusal to publish from any branch but
`main`.** There can be several worktrees on several branches, and all of them
read the same `.env` — so all of them hold SITE_URL and can publish to the live
domain with a command that looks identical from every one.

**Both directions are asserted unconditionally.** A check that reads the branch
the suite happens to be on and returns early when it is `main` would only ever
exercise the refusal in CI, which runs on `pull_request` and is never on `main`,
while the owner, who mostly is, would run a gate that quietly asserts nothing.
So `GIT_DIR` points the child's git at a scratch repository sitting on a known
branch: the script is real, the guard is real, git really resolves the branch,
and only *which checkout is being asked about* is controlled. One test
deliberately omits that redirection, so something still proves the guard is
wired to the actual repository.

A positive check cannot detect a missing guard on its own, so the gate is held
by two mutations that must both go red: deleting the guard, and inverting the
comparison — refuse `main`, allow everything else — which includes "lets main
through", the check that proves that one is not vacuous. Among the checks is
that `--any`, `--branch`, `--anybranch` and `--any_branch` do *not* work as the
override: an escape hatch you can stumble into is not one.

**G18 gates the cover download.** Disclosing a gap is not the same as gating it,
and a threat model that lists a hole indefinitely is a comment, exactly like an
ungated rule.

`download` fetches a URL that comes out of a third-party API response and hands
the bytes to `sharp`, a native decoder, so it holds a 15s abort, a 20 MB cap
counted **as the body streams** rather than believed from `Content-Length`, and
a magic-byte allowlist of JPEG, PNG and WebP. The allowlist matters more than
the cap. `sharp` also decodes SVG, which is not an image but a document with its
own parser and its own rules about external references, and nothing here has any
reason to hand a provider's response to that. The cap is a limit only because
something counts, and `Content-Length` is a claim like any other.

It also refuses a cover URL that is not `https:`, and never lets `fetch` follow
a redirect: each hop is re-checked by hand, `https:` and on the starting host or
`archive.org`, at most three. Refusing every redirect was the ask, and it would
have cost every Open Library cover, whose host redirects to `archive.org` for
the bytes. The allowlisted redirect has a passing test of its own, so the suite
cannot go green by refusing everything (STACKS-10).

A test that asserts "the body was never read" must build its `ReadableStream`
with `highWaterMark: 0`: a default stream pulls once the moment it is
constructed, so the test would measure its own scaffolding.

**Every case here stubs `fetch`, which is the failure mode a gate made of stubs
cannot see**, so before tightening these checks, run them once against the live
providers. A tightened `Content-Type` check refuses covers *silently*, because
`cacheCover` treats every failure as "no cover" by design, so a provider
answering `application/octet-stream` would mean books quietly logged bare with
nothing going red. Google Books serves PNG whatever the URL suggests.

**G22 gates which cover URL is tried first.** The preference — `coverUrlLarge`
before `coverUrl` — is one rule, and a second implementation would diverge
**silently**: reverse the pair and a cover still downloads, `cover_source` is
still correct for the bytes kept, and the shelf is quietly worse.

So the row is structural: `coverUrlLarge` may be named only inside
`packages/core/src/metadata/`, where the field is produced and where
`coverUrls()` ranks it, and every module calling `cacheCover` must get its list
from there. It is held in both directions: a module naming the pair goes red,
and so does the `routes every cover download` assertion, which stops the first
half being satisfied by a caller that simply stops downloading covers. Both
directions matter for the reason G17 records: a positive check cannot detect a
missing one.

A structural check cannot see which way round two elements of a tuple are, so
the preference itself is pinned in `covers/cache-cover.test.ts`, asserted
**through the downloader** — that the large URL is the one actually fetched
first — rather than on the tuple, because what is worth protecting is which
bytes reach the shelf. Reversing `coverUrls` fails one test, by name.

The lesson generalises: **a structural gate proves there is one implementation
and says nothing about whether it is right.** Any row here promising "one rule,
one implementation" needs the first clause asserted somewhere too. G10's is —
`covers/cover-path.test.ts` is exactly that half, which is why that row names
two files.

The rest of `cache-cover.test.ts` pins the order `cacheCover`'s steps run in.
`blank.test.ts` and `download.test.ts` each prove one step in isolation; this
file proves which candidate wins, what happens when none is cover-shaped, and
which URL the recorded `source` is taken from — a change in preference would
otherwise still leave a cover on disk and every assertion in `add-book.test.ts`
and `enrich.test.ts` green.

Three properties keep the checks honest about their own claims:

- the exemption list for the caller check has a **stale-entry assertion**, which
  ADR-0022 requires and G10 has. Asking whether each exempt file still *defines
  or re-exports* `cacheCover` is not enough, since `index.ts` does forever, so a
  file could re-export it **and** call it and still pass both checks, which is
  precisely the case the exemption exists to make impossible. The check strips
  the one `cacheCover(` that is a definition and asserts no call site remains;
  the mutation to run is "a file that still qualifies for the exemption and
  calls anyway", not only "a file that stopped needing it";
- the `coverUrlLarge` sweep **anchors the symbol itself**, not only the file
  walk: it first expects the metadata layer's files naming it, so renaming the
  field fails instead of passing over an empty set;
- both halves match **code with comments blanked**, never raw file text — a gate
  that matches prose matches anything, and a caller that hand-ordered its
  candidates would otherwise look compliant by mentioning `coverUrls()` in a
  comment. The stripper skips `//` preceded by a colon, because `//` inside
  `https://covers.openlibrary.org/…` is not a comment and treating it as one
  would hide real code from the sweep, and says in its own docstring that it is
  not a parser and does not know a `//` inside a string literal from one
  starting a comment.

**What this row does not gate**: that `cover`, `cover_source` and `spine_color`
are written together. That rule — *a note's `cover_source` describes the bytes of
that note's `cover`* — has five writers. `stacks covers --bigger` holds it in
`packages/core/src/bigger-covers.test.ts`, and another, `stacks covers
--backfill`, never downloads anything at all: it infers provenance from the shape
of a cover already on disk and upholds the rule by a different route. So no
structural check can demand the three appear together, and `covers/cover-keys.ts`
makes the pairing unconstructible on the *creation* path only. Stated here
because that is a narrower guarantee than the section heading suggests.

**G10 guards against a hand-rolled `basename`.** A `/`-only split shadowing
`node:path`'s `basename` lets `..\..\x.png` traverse on Windows, the platform
this project runs on, whatever a comment beside it says. The structural half
covers every copy of the rule, `obsidian-adapter.ts`'s wikilink embed among
them.

**G15 holds the size of what ships, because a phone pays for decoded textures
and not for bytes on the wire.** Every cover is uploaded before the first frame:
31 covers at whatever size the provider supplied were 8.4 MB on the wire and
**314 MB once decoded into GPU textures**. `gate:public` opens no picture for its
size on the GPU, so this row alone measures it.

It asserts two things: no staged cover exceeds `MAX_COVER_EDGE`, and the covers
together fit `TEXTURE_BUDGET_BYTES`. ⚠️ **Both are read on the fixture vault. The
real library's total is not measured, by this row or by anything else.** The edge
cap is a property of the staging code, so it holds for a real build; the total
grows with the library, and no check adds it up. If the budget goes red, **the
answer is to stop uploading every cover at once, not to raise the number**: a
budget that gets raised whenever it fails is a comment.

**A green G15 is not "phones are fine".** It counts cover files only, so the
spine textures, the shadow target and the framebuffer are outside it, and it says
nothing about why a phone loses the shelf's context, which is not known
([ADR-0088](./adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)). What
covers part of that is `pnpm check:devices`: see *The shelf survives
on real hardware* under [Not gated, deliberately](#not-gated-deliberately).

**G11 pins exactly which keys may differ between a local and a public build.**
The dev flow runs `--public`, so nothing renders a local build, and a missing
`coverAspect` on a local build is not a rendering bug. The difference between the
two modes is written down and checked, and the gate fails on any key outside that
list.

**G12: a book you are reading wins.** Status sorts ahead of `shelf_order`.
`--renumber` numbers *every* shelved book, so a rule that applied to unnumbered
books only would describe a state the vault could no longer be in, and the next
book picked up would sort behind every pin. `--renumber` keeps its purpose: the
pins still order themselves among the finished books.

**G4 holds `updateBook`'s "scalars only" rule for a flow collection as well as a
block list.** A one-line list such as `author: [Marisol Vane, Tomas Ek]` is left
alone. `asString` returns undefined for an array, so a two-author note parses as
*authorless*, which is exactly what sends `stacks enrich` to look an author up;
replacing the list wholesale would be silent data loss in a hand-edited note,
which is the thing invariant 5 exists to prevent.

**G2's orphan-cover assertion exists because the staging folder must be pruned,
never additive.** A real-vault build followed by either gate — both stage the
*fixture* vault into the same folder — would leave every real cover in place
under a filename slugged from a real book title while `gate:public` reported the
build clean: it reads text-file contents, and these are JPEGs. Disabling the
prune fails the gate. A wishlist book ships in `library.json` unless it is private
([ADR-0170](adr/0170-private-is-the-only-control-on-a-wishlist-book.md)), and a
`cover:` may not be protocol-relative or absolute `http`, so a hand-edited note
cannot have a visitor's browser fetch from a third party.

**G20: "is this folder safe to publish?" has one implementation.**
`scripts/lib/public-build.ts` answers it, and `gate:public` and `deploy:site`'s
pre-flight are both callers — two calls, not two implementations. The deliberate
separation stands: the gates still stage fixtures and still run first, the real
build still runs last, and `gate:public` still says nothing about the folder
about to go on the internet. Neither caller may keep a weaker private copy of a
rule, least of all the one that publishes.

**It is cheap enough to observe every rule go red.** The module builds nothing —
it is handed a directory — so the gate assembles a synthetic `dist/` in a temp
folder, plants one defect, and asserts that defect fires that rule *and no
other*. No build, no network, milliseconds. A final assertion holds the rule list
to the defects: a rule with nothing that produces it fails the build, so this
gate cannot quietly come to cover all but one.

**The `_headers` rule reads the file as blocks and reads the covers block by
name**, never as *find `/covers/*`, then look ahead for a `Cache-Control` with
`max-age=0`*: a lazy scan does not stop at the end of a block, and the real
`_headers` has an `/og.png` block directly after `/covers/*` carrying exactly
that directive, so deleting the covers block's own `Cache-Control` line would
leave the rule green. **A defect the gate plants must be a defect the file could
actually have** — a `_headers` containing nothing but the covers block is a shape
this repo has never had, and the one shape in which that bug is invisible.

Two more rules each have two halves that must stay one:

- **The share image.** The URL is the whole `<origin>/og.png`, not merely an
  absolute one: `<origin>/hero.png` is a file no build ever wrote. It is *two*
  rules rather than one, because `--check-only` has to excuse a SITE_URL mismatch
  without also excusing a page that lost its share tag altogether.
- **The canary.** The module owns it, as one literal: a canary that drifts
  between where it is planted and where it is looked for leaves both halves
  passing.

**One check deliberately stays in `deploy.ts`**: that no fixture book is in the
build. `gate:public` requires those titles *present* in the folder it inspects
and the deploy requires them *absent* — the same strings with opposite verdicts
— so a module that cannot know which vault produced a folder is the wrong owner.
It also asserts build *ordering* rather than publishability.

That check reads the fixture vault through `ObsidianAdapter` — the same parser
the build uses, which is invariant 4 and the only way to get it right, since a
note's filename is not always its title. An empty list refuses the deploy
outright rather than passing over nothing.

**G23 matches what the body returns and never what the function is called.**
`keyIfPresent` once existed six times under three names, and the copies were not
discoverable from each other: grepping one name finds some of them and reads like
a small local habit rather than a repo-wide rule. An identifier check would be
satisfied by every copy under its own name. The anchor is `return <ident> ===
undefined ? {}`: absent in, nothing out, which is what makes this helper itself.

**Its limit is the shape rather than the behaviour, and that is a choice with a
name on it.** Two rewrites return `{}` for an absent value and escape — an early
return, and an expression-bodied arrow. Widening to catch the early return would
flag `coverKeys` in `covers/cover-keys.ts`, which has that line exactly and is
not a copy of anything. So the options were a narrow anchor with a stated gap or a broad one
carrying a standing exemption for a file that has done nothing wrong, and
ADR-0022's maintenance cost falls on the second. The anchor catches the shape
copy-paste produces; the gap is stated here.

Two things follow from choosing the return statement as the anchor:

- **The inline `...(x === undefined ? {} : { k: x })` spreads need no
  exemption.** They contain the same text and are not copies of anything — each
  is one decision at one call site. A spread has no `return`, so the anchor
  separates them by construction, with no allowlist and so no allowlist entry
  that can go stale.
- **`packages/site/` is not exempt either**, though the site cannot value-import
  `@stacks/core` (G6). A copy appearing there goes red, and the fix is to promote
  the owner to a pure subpath beside `@stacks/core/shelf-order`. This is the
  first structural gate here with no exempt list at all.

**The vacuity anchor is the assertion this row needs most**: *every clause of
this gate is phrased as an absence*, and an absence is satisfied for free the
moment the pattern stops matching anything. So the gate asserts the owner still
matches before asserting nothing else does; changing the owner to return
`Object.create(null)` instead of `{}` makes the clause fail by name rather than
quietly greening the other three.

`\s` matches newlines, so **a copy that arrives reformatted is still caught**:
the anchor is robust to layout and brittle only to the behaviour changing.

The other half is asserted too, for G17's reason: *a positive check cannot
detect a missing one*. "No file defines its own" is satisfied perfectly by a
repo where every caller has gone back to writing the key unconditionally, so the
gate also names the files that must go on calling the helper — a clause
that belongs in any row promising "one rule, one implementation". `key-if-present.test.ts` is not among them: it
names the helper on every line and *uses* it for nothing, and a spec is not a
caller. **An inflated floor is slack, and slack in a floor is indistinguishable
from the defect it is meant to stop** — the general form of this file's rule for
allowlists, applied to a number.

A `keyIfPresent(` left behind in a comment does not rescue a caller that reverted
to a bare `{ key: value }`, because the shared `codeOf` in `gates/repo.ts` blanks
comments before anything is counted. That is why `codeOf` lives in
`gates/repo.ts` and is not written a second time inside a change about not
writing things a second time.

**What this row does not gate.** `FrontmatterChanges` inverts the rule this
helper embodies: near `updateBook`, `undefined` *removes* a key from a note in
the owner's vault, so the ordinary absent-is-harmless reflex writes to somebody's
files. That is stated in `CONTEXT.md` under **Removal** and has no gate here,
because its one live instance is deliberate: `undoSwap` in `bigger-covers.ts`
removes a `cover_source` that the note did not have before the swap, and
`bigger-covers.test.ts` holds it. Every other `updateBook` caller builds its
changes from literals or guarded assignment, and `enrich.ts` cannot express a
removal at all, since its accumulator is typed `Record<string, string | number>`
and needs a cast to widen. A gate on the rest would be a rule nothing can fail
on, which is what this file is against.

**G24 is the fourth "one rule, one implementation" row**, after G10, G22 and G23.
Scripts each worked out where the repo starts, and the `.cmd`-shim / DEP0190
comment had been written three times; `dev-watch.ts` and the smoke gate's script were
passing an args array alongside `shell: true`, the shape that comment exists to
avoid. Platform knowledge written in three places was absent from two scripts
that also needed it, which is the argument for one home.

**Consolidating does not shrink G1's allowlist.** G1 allowlists files that import
`fs`; `REPO_ROOT` is `node:path` and `run` is `node:child_process`, so neither can
ever appear on that list, and `walk` earned an allowlist entry when it was
extracted. Do not argue for a shared harness from a smaller G1 allowlist.

**The gate can anchor on a name where G23 could not**: a module cannot reach its
own location without `import.meta`, so `import.meta.(url|dirname|filename)`
catches every spelling including the `new URL('..', import.meta.url)` form. G23
had to match a returned *shape* because its helper had three names; this one has
no name to hide behind.

**One owner rather than a directory**, on G1's own argument against
directory-level permissions: `scripts/lib/` holds other shared files and none of
them has any business deriving a root. A permission granted to a folder collects
whatever later lands in it. The owner is `scripts/lib/repo-root.ts`, and a
derivation anywhere else goes red.

## G25 — one usable width

The packer's capacity and the placer's consumption are one number, `USABLE_WIDTH`.
`toRows` runs the cursor and wraps on the answer, not on an estimate
([ADR-0042](adr/0042-the-packer-runs-the-placer.md)), so no row's right edge can
pass the band. See [ADR-0031](adr/0031-one-usable-width.md). The row asserts an
inequality, not an equality:

```text
right edge = -W/2 + spent  ≤  -W/2 + USABLE_WIDTH,   spent ≤ modelled
```

Containment is asserted against the band directly, and the model is the
independent ceiling on what the cursor may spend to get there. The model is
bounded above as well: asserting only `charged ≥ spent` passes on a packer that
charges the whole shelf for every book, so the excess is bounded too. Naming the
slop is what stops the row from recording the disagreement instead of closing it.

**The bound has three terms**, and the third is charged where the first two say
nothing is owed:

| term | charged where | because |
| --- | --- | --- |
| one maximal swing | the angle changes | the real lean needs the row index, which the wrap has not decided |
| one maximal prop | a book props across a gap | the prop angle needs the neighbour, which the wrap has not chosen |
| one maximal parallel push | every pair of spines in a run | two parallel books of different heights do not stand where their footprints say |

*"Neighbours at the same angle stay parallel and never collide"* is true of the
boards and false of the books: a book tilted about its middle stands on a base
swung `sway` off its footprint, and `sway` scales with height, so a tall book
followed by a short one has its low corner inside its neighbour's board.

⚠️ **The bound for the parallel push must not call `parallelPushOf`**, the
function it bounds: a bound built from the same arguments and the same trailing
term cannot fail for any value of the charge. It is `WORST_PARALLEL_PUSH`,
re-derived from the geometry against `THICKEST_SPINE` and the height band,
constants the charge cannot move.

**The row names two files.** `shelf-width.test.ts` asserts the capacity rule
against the cursor, with the fold over `shelfCost` stated once as `rowCost`.
`books.test.ts` asserts only that the packer wraps: its assertion asks
`rowExtent`, the packer's own predicate, so it catches a packer that stops
wrapping and nothing finer, and says so in place. Naming both files is what keeps
an assertion this row depends on from sitting in a file the scoreboard does not
point at, where it could be weakened without anything noticing.

**An assertion's judge must not be the defendant.** "One more book would not have
fitted" has to price the candidate from the packer's own exported rules (`yearOf`,
`YEAR_GAP`, `shelfCost`) *with* the year gap and the clearance an upright book
pays, and compare against `USABLE_WIDTH`, which the packer does not get a vote on.
Pricing it without its gap is stronger than anything the packer promises: green
today, red on a correct packer the day a book gets thinner. Handing the row's
books back to `toRows` with one more appended and requiring two rows prices it
perfectly and proves nothing, because a deterministic function always agrees with
itself: it passes with the packer mutated to wrap at nine tenths of the shelf.

The lesson is the one this file keeps restating: **a gate must compare against
something the code under test cannot move.**

**The mutations this row is observed red against are recorded in the gates
history log.** One matters more than it looks: the exactness case on a row that
changes angle nowhere is the only thing that catches a constant over-charge of
every book's cost, which would otherwise hide inside the bound.

**Nothing here measures a rendered scene.** Everything in this row asserts what
the placements *claim*; G16 (`books-in-case`), which measured the drawn books
against the case's inner faces, is retired.

### The estimate is gone; the model stayed and changed sides

⚠️ **The packer no longer estimates.** `toRows` runs the cursor and wraps on the
answer ([ADR-0042](adr/0042-the-packer-runs-the-placer.md)); the model that used
to decide the wrap, conservative by construction, left shelf empty at the end of a
row. The circularity once cited for needing it was in the sentence, not in the
code: `leanFor(rowIndex, position, id)` is determined by its arguments, and both
indices are fixed at pack time (the row being filled is `rows.length`, the
candidate's place in it is `current.length`).

**`shelfCost` and `rowCost` live in `shelf-width.test.ts`**, and the direction of
the inequality is why. They decide nothing and bound everything: without them
nothing would bound what the *cursor* spends against numbers the cursor cannot
move, and restating capacity as `rowExtent` is the defendant-as-judge defect
again. Being loose costs nothing now that no row wraps on it.

**A third group asks what the first two cannot.** "Packs no row past the band"
and "packs every row tight" are both about the *decision*, and both read
`rowExtent` on the left, which is what `fitsRow` wraps, so a cursor that
over-spends moves the wrap and the measurement together and neither notices.
`leaves a row no slack a book could have used` is about the outcome: the wood left
at a row's end, against a cursor-free number.

⚠️ **That number is a ceiling, never a floor.** The assertion is `room < need`, so
a `need` stated too small turns a *correct* packer red: a book rejected *because
of* the clearance it would have paid leaves room above such a floor. It is
`separator + gap + footprint + WORST_CLEARANCE`, every term at its worst. Charging
`YEAR_GAP` in full makes it too large by up to 0.088 at a propped boundary, and
the separator is taken from the book the cursor is *leaving*, not the one it is
arriving at (reading it off `next` understates the cost for every face-out book
followed by a spine).

⚠️⚠️ **`WORST_CLEARANCE` is `MAX_PROP_LEAN`, never `MAX_LEAN`.** The angle-change
branch spends `Math.max(sway, left.sway)`, and `left.lean` is a *run* lean: a run
that begins on a book propped across a year gap hands that angle to every spine
behind it. So the swing reachable there is `swayOf(MAX_HEIGHT, MAX_PROP_LEAN)` =
0.1175 against the 0.0263 `MAX_LEAN` allows, and a ceiling built on `MAX_LEAN` is
under half the real worst case.

`squareCoverAfterProp` is the fixture that holds it: every book its own year so
every run inherits a prop angle, and one face-out book with an audiobook's square
cover landing against it at 11.9°. The packer is *correct* on it, so both decision
assertions pass and only the outcome one goes red when the constant is `MAX_LEAN`,
so the constant cannot quietly go back.

**The detection floors are measured, not assumed.** Bisected on
`cursor += entry.thickness + TOUCHING + δ`, the shelved branch:

| δ | verdict | caught by |
| --- | --- | --- |
| 0.005 | green | — |
| **0.0055** | **red** | `never spends more than the model allows` (`mixed`) |

The face-out branch catches **any** over-spend: δ = 0.00001 is red on the
exactness case, which is exact to the bit. The floor is 0.005 green / 0.0055 red
and belongs to the cost model, which does not read `WORST_CLEARANCE`. A floor
sharper than that was bought while the outcome assertion was unsound, and
sharpness bought with unsoundness is a gate that fails on a day nobody changed
anything. Note that "adding a hair to every book's cost" is a hair added to the
*charge*, not to the *spend*. **A detection floor that is written down is a gate;
one that is assumed is what this row exists to prevent.** Do not restate these in
either direction without re-running the bisection.

**The one thing this row carries alone.** Clearance is charged to the *left* of
the book that leans, where the angle changes, so the last book of a row has
nothing on its right to charge and its swing is paid for by `SHELF.endReserve`
and by nothing else. The assertion `endReserve ≥ swayOf(MAX_HEIGHT, MAX_PROP_LEAN)`
is the one to read before tuning that number, and it is why the reserve is not
merely aesthetic.

⚠️ **That assertion must name `MAX_PROP_LEAN`, not `MAX_LEAN`.** `MAX_LEAN` is the
steepest a book slumps *of its own accord* — 3.5°. A book propped across a year
gap leans four times further, and a run inherits the prop angle, so the last book
of a row can carry it: a swing of 0.117, where `MAX_LEAN` allows 0.03. **A
scoreboard row does not protect an invariant; the assertion does, and only while
it still names the right number.** The row is `endReserve = 0.12`, bounded above
as well as below so the reserve cannot quietly grow to paper over a defect
instead.

## G28 — no book's board passes through its neighbour's

**No other gate can see a book inside another book.** Two books can intersect
each other well inside the case. G25 works in *footprints*, the untilted
slab a book would occupy, which is the right coordinate for the cursor's budget
and the wrong one for this question: two neighbours can have disjoint footprints
and still intersect, and overlapping footprints and not. And `placement.test.ts`'s
own flushness assertion uses three books of *identical height*, where the defect
is identically zero. The collisions this row exists for are a propped book
measuring its reach to its neighbour's *footprint* rather than its corners, and a
tall book followed by a shorter one in the same run.

The row walks the actual boards: the minimum horizontal air between every
neighbouring pair over the heights they share, across a ninety-book fixture with
dense year changes and mixed face-out books. Both edges are straight lines, so
the minimum sits at an end of the shared range and there is no step size to be
wrong about.

**It is bounded above as well as below.** Asserting only `gap ≥ 0` pins the
direction that reads as one book inside another and leaves the mirror direction,
a slot of missing book, entirely free. They are one error with two signs: a tall
book followed by a short one closes too much, a short one followed by a tall one
opens too much, and the same correction fixes both. Clamped at zero, it fixes
half an error and calls the collision closed. Two spines of one run owe each other
`TOUCHING` and nothing else, so that is what the row asserts.

⚠️ **The corner heights must use the real centre.** `height / 2` is true only of a
book that is not leaning; the real centre is `(h/2)cos θ + (t/2)sin θ`. For two
parallel books the gap is the same at every height, so the wrong height still
reads a plausible gap, off by `(δ_left − δ_right)·tan θ`, which looks exactly like
a placer that is nearly right. An independent re-derivation of the same quantity
is what settles it: **a check that disagrees with the code is not automatically
the one that is right.** G25's version of the lesson is a judge who was the
defendant; this is a judge who was simply wrong.

Observed red against four mutations of the placer, recorded in the gates history
log: measuring the prop's reach to the footprint rather than the corners, adding
the neighbour's lean in the corner case as well as the board case, clamping the
parallel push at zero, and dropping it altogether.

## G38 — one row, two surfaces

`mutation-scope` runs on two surfaces under one slug: a `pnpm test` assertion
*and* a `pnpm deploy:site` refusal. No column of this file says which surface a
row runs on, so it is said here.

**The split is by available evidence, not by taste.** Everything the disk can
answer is a **declaration fault** and lands at merge, in two seconds, in front of
whoever caused it — **seven kinds**: a declared scope whose directory is gone, a
source directory in neither the declared nor the excluded list, an exclusion
carrying no mechanism, two scopes claiming one file, a glob matching nothing, an
exclusion naming a file that has moved, and a directory that is declared *and*
excluded at once. The last two apply *"exists on disk"* and *"no overlap"* to the
exclusion list as well as to the scopes.

**An eighth check answers a different question**, and it is why *"a `mutate`
change"* belongs on the merge side at all: `stryker.config.mjs` **derives**
`mutate` from `stryker.scopes.json`, so the declaration the seven clauses just
checked is not necessarily the one Stryker runs. The gate imports the real config
and compares. Without it, an edit to the derivation — dropping a scope, adding a
negation, losing the test-file negation that keeps the test suite's own mutations
out of a score — leaves every clause above green and empties a scope silently.

So every structural cause of a scope going quiet — a rename, a widening
exclusion, a `mutate` change in either file, the code genuinely going away —
needs no mutation run to detect.

One clause is left over, and only a run can see it: **the glob matched files and
Stryker still produced zero mutants.** That is `scripts/deploy.ts`'s, against
~41 minutes on a runner for the rest.

⚠️ **Asked of the tally, never of the score.** An empty denominator produces
100% arithmetically, which is indistinguishable from a scope that is genuinely
perfect. `total === 0` is the only reading that separates them — and it is also
the only reading that survives what Stryker actually does: a zero-mutant scope is
**omitted from the report entirely**, so there is no number to compare at all.

⚠️ **The remedy list contains the weakening, and that is why the rename rules
sit in `stryker.scopes.json` itself.** *Delete the scope* is a legitimate fix for
a zero-mutant refusal **and** the cheapest way to stop measuring an inconvenient
one — and unlike lowering a floor, it does not read as a lowering. It reads as
cleanup. So a scope's identity is its declared **name**, and the config edit
carries the number across explicitly: a rename is a delete and an add in one
diff with the number visible on both sides, a split gives every child the
parent's floor, and a removal takes the same visible diff plus the floors-file
notes entry every other lowering carries.

⚠️ **G38 does not look inside an excluded file.** It checks that the file exists
and that a reason is written beside it. Logic added later to a file that is
already excluded gets no mutants and turns nothing red. Put new logic in a module
a test can import, and keep the excluded file thin.

⚠️ **The residual: the deploy half reads a snapshot and nothing there knows how
old it is.** A legitimate scope change made after the last local run reads
exactly like a scope that stopped producing mutants. The refusal names
`pnpm mutation:run` for that case; staleness itself belongs to G39, which reads
the record's own timestamps.

Observed red is recorded in [`docs/log/2026-08-20-gate-register.md`](log/2026-08-20-gate-register.md), the G38 entry, which carries the
plants and what each one printed.

## G39 — the row that could not live in `pnpm test`

**The record's age is a property of the tree, not of a diff.** A freshness
assertion in the suite goes red on a quiet week, and a contributor opening a pull
request after ten idle days would meet a red gate whose remedy — *restart the
nightly* — is not a diff they can make. That fails Clause A **for the person who
hit it**: *a stranger paying for your dead pipe is not a gate; it is a tax.* So
`metrics-freshness` is the **deploy refusal**, spec'd on G17 (`deploy-branch`)'s
scratch-repository idiom, and `gates/metrics-freshness.test.ts` drives that
refusal rather than asserting live state.

⚠️ **The slug names the property checked, not the consequence**: *the record is
fresh*, not *the deploy refuses*.

**Per-series, and the cost of that is stated.** The series are written by
different things on different clocks; an aggregate bound cannot see one of them
going quiet while a working merge pipeline keeps the newest row minutes old.
**Absent and stale are one verdict**: *"the newest sample is older than 3 days"*
is undefined for a series with no samples, and a series that never emitted is
precisely the failure this exists to expose. That is what makes the check
**parse samples**: a filename cannot say which series a run emitted.

**3 days, one number in two places.** The ratchet's calibration window breaks on
any gap over 3 days, so a record too stale to deploy on is exactly a record too
stale to calibrate on. **An empty record refuses on any day.** The bound is a
multiple of the nightly, never of pushes.

⚠️ **What the gate cannot plant is the calendar.** The deploy has no way to be
told what day it is, so the bound's exact edge, and an empty record on any day,
are observed against the judgement itself in `scripts/lib/metrics-read.test.ts`.

Observed red is recorded in [`docs/log/2026-08-20-gate-register.md`](log/2026-08-20-gate-register.md), the
G39 entry.

⚠️ **A test whose sentinel lies past a dated check inherits that check's
calendar.** G17 (`deploy-branch`) sat one check *before* the sentinel both files
share, so a scratch repository with no record at all is refused before it gets
there. Its `repoOn` plants a fresh four-series nightly and a
`.trend/state.json` that names it, so a run that crosses the branch guard reaches the
vault refusal and not the freshness one. Every fixture on the path has to satisfy
the checks it does not mean to test.

⚠️ **The real-checkout row cannot plant a record.** It reads the **real**
checkout, the only evidence the guard is wired to anything, and no
`actions/checkout` carries the `.trend/state.json` that G39's check reads. On `main` it would refuse on the record and never reach the vault,
and no pull request can catch that, because CI on `pull_request` is never on
`main`. The sentinel therefore sits *upstream* of every environment-dependent
check, at the step-0b line printed unconditionally once the guard has allowed the
run. **A sentinel must sit upstream of every check the environment decides**, and
**a row whose two directions run in different CI events is only half-observed by
the event you are looking at.**

## G2 in full — the public build gate

Two checks, two claims. **G2 (`public-build`) proves the filter works**, on
`publish()`'s output. **The artifact rules prove it ran**, on the built folder:
they live in `scripts/lib/public-build.ts`, and `gate:public` and `deploy:site`
both apply them. `gate:public` adds the half about the *source*: it refuses to
run unless the canary, both ship phrases and the held-cover cases are planted in
the fixture vault, then builds from it. G20 plants the rest in a folder of its own.

1. **No note bodies.** A canary sits in several fixture note bodies, and no
   shipped file may hold it.

   ⚠️ **True here and false one caller along.** `deploy:site` runs the same rule
   over the **real** `dist/`, where a fixture's canary cannot be, so there it
   cannot fire. What protects a real build is structural: no `BookRecord` field
   carries a body, and the `unknown-key` rule asserts that on the artifact.
   ⚠️ **It reads key names, never values**: body text in a named field passes
   both. **Do not repair this by comparing the build with the real notes.** That
   needs an adapter method that hands whole note bodies to a script, which is the
   access invariant 2 rests on not having. *A check that is honest against
   fixtures can be vacuous against production.*
2. **No orphan covers.** Every file in `covers/` must be named by a book in the
   `library.json` beside it. `publish()` prunes the folder to exactly this build,
   and this rule catches a prune that stopped: a cover's filename is a slug of
   its book's title, so an orphan leaks the title.
3. **Only books you meant to publish.** `private: true` is the only control
   ([ADR-0170](adr/0170-private-is-the-only-control-on-a-wishlist-book.md)): a
   wishlist book ships. The fixture vault carries one of each.
4. **Same-origin covers.** A `cover:` that is protocol-relative or absolute
   `http` would make a visitor's browser ask a third party, and a hand-edited
   note can carry one.
5. **The link preview works.** `og:image` and `twitter:image` must be absolute
   against `SITE_URL`, and the share card must be in the folder. The gate builds
   with an origin and checks what a scraper would fetch.

### The Thoughts split, armed before the extractor exists

A note's `## Thoughts` ships as `notes/<id>.json`
([the claims](spec/picked-up-book/04-claims.md)). G2's row carries the split; it
has no row of its own.

- **G2, in a public and a local build.** The split book's file is exactly
  `{ paragraphs }` and holds the ship phrase; the canary is in no staged file;
  `library.json` holds no sentence of a planted section; and `notes/` holds no
  file but the split book's and the wishlist book's. Each planted case is first
  shown to be in the fixtures, on a book that would publish, so none can go quiet
  by turning private. A section withheld or removed takes its file and its mark
  away on the next build.
- **G20, on any built folder.** `orphan-note` reads both ways: every file is
  named for a book marked `thoughts: true`, and every marked book has its file.
  `notes-shape` holds a file to the writer's own bytes, non-empty paragraphs and
  40,000 bytes, and refuses a URL scheme, a hidden-text marker, a tag start and
  the marks Obsidian reads. ⚠️ **It names four schemes, not any `word:`**: a rule
  that refuses "Note: …" gets switched off. Its messages never quote a file, and
  its list is a twin of the extractor's, never a shared import. `headers` requires
  a revalidating `/notes/*` block.
- **`gate:public`** fails unless the ship phrase reaches `dist/notes/`.
- **G5** holds the staged folder ignored, **G11** names `thoughts` as a documented
  difference, and **G30** traces the key.
- **The extractor's unit tests** hold every shape that withholds a section, each
  with the canary where a misread would leak it. The shapes and the reasons are in
  [ADR-0106](adr/0106-thoughts-ship-only-plain-prose.md) and
  [ADR-0107](adr/0107-thoughts-are-read-by-a-commonmark-parser.md). Two more tests
  hold the parser: a development build of it withholds every section, and every
  package it brings is at a committed version.
- **The `## About` writer** disarms and quotes what it writes, so a provider's
  prose cannot open a `## Thoughts` of its own. `AGENTS.md` lists the five writes
  it refuses. G2 plants a quoted description under a demoted heading.
- **An id two published books share gets no file**, and an unreadable note costs
  its own Thoughts, never the build (invariant 3). Both are `publish()` unit tests.

**The stage has a switch**, `PUBLISH_THOUGHTS` in `publish.ts`. Off, it writes
nothing and still prunes, and the gates follow it, so a takedown deploy passes its
own gates; a G2 case drives the off path whatever the constant says. The takedown
steps are in [`docs/commands.md`](commands.md).

### The held tier, gated before it is staged

Every published cover over the shelf's 512px gets a copy of up to 1200px in
`held-covers/`, named by `heldCover` in `library.json`
([ADR-0105](adr/0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)). It has no row
of its own: the inspector rules ride G20, and the rest is `gate:public`, G5 and
`publish()`'s unit tests.

- **`orphan-held`**: every file is named by a shipped book. ⚠️ **It does not read
  the other way**: a `heldCover` with no file costs a 404, and the held book falls
  back to the shelf's copy, so nothing leaks.
- **`held-oversize`**: no file over 1200px on its long edge. It reads a cap of its
  own, because one that imported the stage's constant would rise with it; a test
  holds the two equal.
- **`held-metadata`, and `cover-metadata` for `covers/`**: no EXIF, XMP, IPTC, PNG
  text or Photoshop block, nothing sharp cannot read, and no segment, chunk or
  trailing byte that is not on `unlistedContent`'s list
  ([ADR-0208](./adr/0208-a-published-cover-holds-only-listed-segments-and-chunks.md)).
  The stage strips by the same list, so in a real build these catch a stage that
  regressed. ⚠️ **The walk reads each segment's kind and length, never what a
  listed one holds**; that record names the four things that still pass.
- **`foreign-cover`** holds `heldCover` to one same-origin segment under
  `held-covers/`, judged decoded, as a browser reads it, and refuses dots alone, a
  space and a control character. **`headers`** requires a revalidating
  `/held-covers/*` block, so a cover taken down does not linger in browsers.
- **`gate:public` refuses to run** unless the fixtures hold a published cover over
  1200px, one over 512px carrying EXIF or XMP, and one over 512px on a private
  book and on a published wishlist book. After the build it requires a copy, named
  by its book, for every published cover over 512px, and none for a private one.
- **The stage re-encodes every copy, never copies one**, and turns it upright
  first: dropping a phone photo's orientation tag without applying it would ship
  the cover on its side. The unit tests hold that, the prunes, and the private
  book that gets no copy.
- **G5** holds the staged folder ignored, **G11** names `heldCover` as a documented
  difference, and **G15** asserts that it never counts a held copy.

⚠️ **sharp is imported inside the inspector's functions, never at the top of the
module**: `deploy.ts` loads the inspector on every run, and the import is slow
enough to push G17's spawns past their limit.

**The stage has a switch**, `PUBLISH_HELD_COVERS` in `publish.ts`, on the notes
stage's pattern: off, it names no copy and still prunes, and `gate:public` then
requires that none ships. ⚠️ **Making a book private, or replacing its cover,
leaves its held copy on every earlier deployment**; the steps are in
[`docs/commands.md`](commands.md).

## Where cover art may go

| Surface | Rule |
| --- | --- |
| The repo | **Never.** The covers in `fixtures/` are generated; see `fixtures/README.md`. |
| A public build | **Every cover the build has**, whatever its source, re-hosted knowingly; a takedown request is honoured. |

The decision, its reasons and the alternative that would satisfy Apple's terms are
in [ADR-0013](adr/0013-cover-provenance-and-rehosting.md). The providers' own terms
are stricter than copyright here: Open Library's docs contemplate public display
and appreciate a link back, while Google's and Apple's do not allow re-hosting as
this site does it. Shipping their art anyway is the owner's decision and not an
oversight.

**Provenance is recorded, and no build reads it.** `cover_source` names the
provider the bytes came from, taken from the URL that was downloaded. It lets a
takedown request cost one provider's covers and not all of them. `stacks covers
--backfill` infers it from the image's size on a note that lacks it.

What the gate enforces whatever the source: no orphans, no private books, and
same-origin covers only.

**The held tier re-hosts the same art larger**, so a takedown covers both folders.
`PUBLISH_HELD_COVERS` takes every held copy down at once
([`docs/commands.md`](./commands.md)).

## G42 — the dependency audit, and the hatch to reach for second

The audit is a scored gate with teeth in `gates/action-pins.test.ts`, which reads
the CI workflow: **the `audit` job exists, it runs `pnpm audit --audit-level=high`,
and the `gates` aggregator lists it in `needs:` and tests its `result` against
`success`.** Deleting the job fails that test; the paragraph describing it cannot
go green and false. ⚠️ **Observed red is recorded for the job going red on an
advisory, not for the row going red on the job disappearing**, and those are
different failures.

The audit is one of two gates whose result changes without the code changing —
CodeQL, below, is the other: an advisory published tomorrow turns yesterday's
green commit red. That is correct — a vulnerability is news about code already
shipped — but it also means a transitive dependency nobody can fix will block
unrelated work. The escape hatch is `auditConfig.ignoreGhsas` in
`pnpm-workspace.yaml`, which takes the GHSA id, a date and a reason, and appears
as a one-line reviewable diff. Same shape as the allowlists in `gates/`, and the
same rule applies: an entry that outlives its reason is a permission nobody
revisits.

**Reach for that hatch second, and only after checking whether a fix exists.**
A patch can exist and still not install: `pnpm update <name>` can report success
and leave a transitive copy on the vulnerable version. A silent decline is the
dangerous shape here — the command that looks like it remediated the advisory is
the one that did nothing. An explicit `overrides` entry is honoured where
auto-resolution is not, so name the version rather than ignore the GHSA; an
`ignoreGhsas` entry for a solvable problem suppresses it and outlives its reason.
G67 holds `minimumReleaseAge` at seven days, so an override naming a version
inside the window **fails**, and the route for a security fix inside the window is
a `minimumReleaseAgeExclude` entry beside the override. See
[the log](log/2026-10-16-the-window-that-was-not-set.md).

**An entry that is there at all is held by G62 and G63.** Each entry's trailing comment carries a date that a test reads (it expires after 30 days), and the `audit` job fails once npm publishes a stable version outside the advisory's affected range. Both exist because pnpm audit reads the tree, and a stale ignore is a config line it has been told to skip. See [ADR-0095](adr/0095-a-comment-carries-the-date-and-an-ignore-expires-in-30-days.md).

Separately, and not a gate: **Dependabot alerts** and **security updates** are
enabled on the repository, so a vulnerable dependency also arrives as a pull
request — which then has to pass everything above like any other change.

## Trends

**A check is a gate if its red has a named, reachable remedy and its verdict does
not depend on how much test code exists. Otherwise it is a trend.** The taxonomy
is binary — there is no third column — and the rule is
[ADR-0054](adr/0054-a-check-is-a-gate-or-a-trend.md), which decides where any
*future* check lands too.

**A trend takes no row number and carries no status.** ✅ 🔴 ⬜ stay the whole
vocabulary above, and this table joins none of it: a numbered row in a fourth
table would collect uniqueness, gapless and status checks from G19 and no slug
checks at all, which is scored-looking and half-checked. **G19 is not edited.**
What is numbered is the ordinary gate that watches this table.

**The series is never red; its absence is.** No merge is ever blocked by a
movement, because *"write better tests"*
is not a diff and a mutation score of 71.4% has no named remedy. What is watched
is whether a number arrived at all, which is a question about the pipe rather
than a judgment about the code. A trend that reaches nobody and a deleted one
are the same artifact.

| Trend | Measures | Cadence | Reader | Silence watched by |
| --- | --- | --- | --- | --- |
| `mutation-score` | killed ÷ total, per declared scope | nightly | maintainer, at `pnpm deploy:site` | **G39** `metrics-freshness` |
| `gate-suite-runtime` | wall-clock of `pnpm test` | merge and nightly | ” | ” |
| `mutation-run-runtime` | wall-clock of the Stryker run; both jobs' runs added up on a night that was cut off | nightly | ” | ” |
| `live-exclusions` | declared exclusions that produced ≥1 **executed** mutant, of N declared | nightly | ” | ” |
| `complexity-functions` | functions counted — the denominator the other three are read against | merge and nightly | ” | ” |
| `complexity-mass` | Σ cyclomatic complexity over those functions | merge and nightly | ” | ” |
| `complexity-mass-over-10` | Σ complexity over functions with CC > 10 | merge and nightly | ” | ” |
| `complexity-max` | the largest single function's complexity | merge and nightly | ” | ” |
| `duplication-clones` | clones found, over the ten declared scopes | merge and nightly | ” | ” |
| `duplication-lines` | duplicated lines, over the ten declared scopes | merge and nightly | ” | ” |
| `duplication-ignored-lines` | lines inside a `jscpd` suppression block, over the ten declared scopes | merge and nightly | ” | ” |
| `duplication-total-lines` | lines scanned, over the ten declared scopes — the denominator | merge and nightly | ” | ” |
| `duplication-tree-clones` | clones found, whole-tree TypeScript | merge and nightly | ” | ” |
| `duplication-tree-lines` | duplicated lines, whole-tree TypeScript | merge and nightly | ” | ” |
| `duplication-tree-ignored-lines` | lines inside a `jscpd` suppression block, whole-tree TypeScript | merge and nightly | ” | ” |
| `duplication-tree-total-lines` | lines scanned, whole-tree TypeScript — no scope list can shrink it | merge and nightly | ” | ” |
| `cognitive-functions` | functions in the cognitive population — **its own denominator**, smaller than `complexity-functions` by the nodes the rule never visits | merge and nightly | ” | ” |
| `cognitive-mass` | Σ cognitive complexity over those functions, a function the rule was silent about counting zero | merge and nightly | ” | ” |
| `cognitive-mass-over-15` | Σ cognitive complexity over functions scoring above 15 | merge and nightly | ” | ” |
| `cognitive-max` | the largest single function's cognitive complexity | merge and nightly | ” | ” |

*Nightly* means every night that `main` has moved, and about every second day when it
hasn't ([ADR-0312](adr/0312-a-night-with-nothing-new-is-skipped.md)).

⚠️ **The cognitive four are published *beside* the cyclomatic four and never
instead of them.** The two measures agree broadly and diverge really, and
`optionalChain` in `fixtures/complexity/inventory.ts` scores cyclomatic 4 and
cognitive **0**, because every `?.` link is a branch to one measure and nothing at
all to the other. A replacement makes such a function invisible, however long the
chain.
[ADR-0073](adr/0073-cognitive-complexity-is-published-beside-cyclomatic.md).

⚠️ **`cognitive-functions` is a different denominator, not a copy of
`complexity-functions`, and that has to be said or two implementations
produce different numbers.** Two silences set them apart, and they are not the
same silence. The rule hooks the `:function`
selector, so it **never visits** a `PropertyDefinition` or a `StaticBlock`:
those carry cyclomatic mass and no cognitive mass, and are **not in the
population at all**. They are the whole gap between the two totals, so it grows
with the class fields in the tree. And it reports only
above its threshold, so at `0` a function scoring zero is **silently absent** —
those *are* in the population, and **absent at zero counts as zero**.

⚠️ **The cut of 15 is the supplier's own default and nothing may ever refuse on
it.** McCabe published 10 in 1976 with his reasoning; `DEFAULT_THRESHOLD = 15`
is published without any. The distinguishing test — *is the number published
with reasoning, or merely published?* — passes 10 and fails 15. So
`cognitive-mass-over-15` is published and takes **no cap**, which discharges the
condition on accepting 15 at all, and `cognitive-max` is the only cognitive
series a cap may ever reach. A mirrored cap is unreachable: it needs a mass-over
count, which needs a cut, and McCabe's 10 is *worse* — a bound about a different
measure.

✅ **`cognitive-max` is in `CAPPED_SERIES`**, disarmed in all ten scopes.
Duplication has no cap, and `parseCaps` rejects every duplication name.

⚠️ **A name joins `CAPPED_SERIES` only once records carry its family, and that is
a code constraint rather than a caution.** `countedIn` filters to rows where
**every** member of that set has samples, so adding a name before records carry
it makes it return nothing at all. **What that breaks is the *reading*, not the
window.** `capCalibration` takes its window from `streakOf`, which filters on
`row.ok` and the fixture hash and **never reads `row.counts`** — the window is
roster-independent. What collapses is downstream: `askTightenings` takes
`newestCount` from `countedIn`, so **every cap line prints `null`**, and
`countedRun` — the sole input to the counting-rule refusal — is spread in only
when `newestCount` is defined, so **that refusal silently disarms itself**. The
caps go blind and the guard switches off, with nothing red. Waiting costs
nothing, because `countedIn` reads what a record carries rather than what a type
declares.

⚠️ **`mutation-score` is spelled *killed ÷ total* on purpose.** The score is
gameable by adding trivially-killable code, which dilutes the denominator upward
— not the coverage failure mode, and closed by neither clause of the rule above.
It sits in the Measures column so a reader meets it, rather than in a closed
ticket.

⚠️ **The four complexity counts are read side by side, and no ratio is offered
because none survived the measurement.** Every candidate ratio hid one of two
games — a mechanical three-way split of the worst function, or thirty trivial
functions appended beside it. Counts hide neither: dilution is *functions and
mass up by the same amount and nothing else moving*, a split is *functions up,
mass flat, max down*. The record carries counts and the page derives shares,
which is `mutation-score` being spelled *killed ÷ total* applied one step
earlier. **The `> 10` cut is McCabe's own 1976 bound and is not a threshold** —
nothing goes red when a function crosses it, and the four rows take no gate
number for the reason every row here doesn't.

⚠️ **The complexity series are written on both events**, so a movement is
attributable to a single pull request rather than to a night's worth of them;
`gate-suite-runtime` is too. **G36 reads only the `Trend` column**: every other
cell in this table is prose nothing holds, which is worth knowing before trusting
one. A merge record carries **seventeen** series — the suite runtime, four
`complexity-*`, eight `duplication-*` and four `cognitive-*` — and **does not
read as a scored one**: `scoresOf` stays mutation-specific, or every push would
be paired against a nightly in the deploy's delta.

⚠️ **Duplication takes eight rows because a clone is a relation between two
places, and a relation does not partition into scopes.** Ten per-scope numbers
are structurally blind to a clone whose halves sit in two of them, and `gates/`
is read by no scope at all — so one whole-tree TypeScript number sits beside
them that no scope list can shrink. **The ten scope samples therefore do not
sum to the tree number**, deliberately: a cross-scope clone is counted by both
scopes it touches. Whole-tree means whole-tree *TypeScript*: over every file
jscpd reports, more than half of the duplicated lines are JSON this repository
did not write, and a recorded response cannot be de-duplicated without falsifying
the fixture. Counts and never a ratio, for the reason the four complexity rows
give.
See [ADR-0072](adr/0072-a-clone-is-a-relation-between-two-places.md).

⚠️ **`duplication-ignored-lines` counts what the source declares, not what
jscpd removed, and the two are different numbers.** What jscpd removes depends on
what follows the closing directive: a block ending the file removes its lines, a
blank line or a comment after it removes one more, and **one line of code after
it removes none**. A suppression block in the middle of a file does nothing,
silently. The counter records the block anyway, because a block is
an **intent** to take code out of a measurement and the intent belongs in a diff
whether or not the tool acts on it. **So `total-lines + ignored-lines` is an
approximation, not an identity.**

⚠️ **Adding a series widens `GATED_SERIES`, so the first `pnpm deploy:site` after
it lands refuses until a CI run writes a record carrying it.** That is inherent
to adding any series — the pipe genuinely has not delivered the new one yet — and
it fails in the safe direction, refusing to publish rather than publishing
against an instrument that is partly dark. `--check-only` reports it instead of
refusing. The remedy is to let the workflow run, not to exempt the names.

⚠️ **Duplication is counted and has no limit**, so more copied code never refuses
a deploy ([ADR-0072](adr/0072-a-clone-is-a-relation-between-two-places.md)).

⚠️ **`live-exclusions` cannot move yet.** An exclusion is negated out of
Stryker's `mutate`, so an excluded file is never mutated and never reaches a
report — which means the run that produces this record reports **0 by
construction**, not 0 as a finding. The measurement the row describes needs a
deliberately wider run that nothing builds today. What ships is a config-drift
tripwire under the right name. Carried as an open weakness on **G36
(`trend-layer`)** in [`2026-08-20-gate-register.md`](log/2026-08-20-gate-register.md),
because *a series incapable of movement is a flat line*, and a flat line arriving
on time is the shape this layer exists to refuse.

**`metrics-freshness` is G39** — the deploy-side refusal, per series, at
`pnpm deploy:site`. Row numbers are derived from landing order, so a row's number
is written when the row lands and never pre-allocated, and a Trends cell names
the mechanism until then.

**Where the numbers come from.** `.github/workflows/metrics.yml` writes one
`metrics/<timestamp>-<sha>.prom` per run on `main` to the orphan `metrics` branch, in the
OpenMetrics text `promtool` ingests. `pnpm trend:sync` pulls it into a local
Prometheus, by hand, when you want to look. No secret exists anywhere in that
design — the mechanism is stated once, in
[ADR-0055](adr/0055-ci-writes-a-durable-record.md), rather than again here.

⚠️ **Surface D's row is in that store and is deliberately not a trend.** The
edge check between deploys writes to the **local** store only, under a metric
prefix of its own, so this table owes it no row — one for a series CI never
emits would make G36's reverse direction red against every CI run. The rows
above are the whole of what the record carries as a trend, and the
staleness bound the deploy-side check applies covers all of them; D is reported
and never refused. See
[Surface D](commands.md#surface-d--the-edge-check-between-deploys).

**A row is written unconditionally, red `main` included.** A crashed run writes
`run_ok 0` **plus whatever computed** and still exits red, so *never ran* — a gap
in the branch — stays distinguishable from *ran and broke*, an explicit zero.
A nightly that is cut off leaves its row to the `finish` job, which writes it either
way ([ADR-0306](adr/0306-a-cut-off-night-is-finished-by-a-second-job.md)). A night
that is skipped writes none, and its run says so
([ADR-0312](adr/0312-a-night-with-nothing-new-is-skipped.md)).
`run_ok` is not a trend and takes no row here: it lives under a different metric
prefix, which is what makes its exclusion structural rather than a list G36 would
have to maintain.

## Triaging a CodeQL finding

**CodeQL blocks a merge.** `main`'s ruleset carries a `code_scanning` rule
alongside the required `gates` check: no new security alert at **high or above**,
and no new alert at error level. Its output is still evidence rather than a
verdict — this section is what decides what to do with an alert, and a reasoned
dismissal is a first-class outcome — but the decision has to be made before the
pull request can land, not after. Expect most alerts to be dismissals, not bugs.

⚠️ **Nothing in a clone can check that CodeQL blocks a merge**: the ruleset lives
outside the tree, and a gate that asked GitHub would need the network, which G21
(`no-live-network`) forbids for the whole suite. So the claim belongs to the
*GitHub repository settings* row of *"Not gated, deliberately"* — relied upon and
unverifiable — which is why it is stated here rather than checked.

**Read what the rule is for before reading its severity.** Most of CodeQL's
JavaScript rules assume a server handling untrusted input. This is a local CLI
and a static site, plus one small Worker (`docs/threat-model.md` names it): the severity is calibrated for someone else's threat model,
and `docs/threat-model.md` states this one.

Three questions, in order:

1. **Is the flagged code a security boundary here?** `js/insufficient-password-hash`
   fired on the SHA-256 that names a cache file after a URL. There is no
   account, no database and no authentication in the CLI or the static site (the
   Ask the library Worker has none either: a visitor is counted by a hashed
   address, never identified), so
   there is no credential for a password-hashing rule to apply to. Dismissed as
   a false positive.
2. **If it is in a gate, is the real question vacuity?** A rule complaining that
   an extractor's regex is approximate is asking "what if it matches nothing" —
   which this repo already answers with `expectFound`. `js/bad-tag-filter` fired
   on `SCRIPT_BLOCK` in `gates/astro-no-logic.test.ts`; the miss it warns about
   throws at line 135. Fixing it properly means an HTML parser dependency, in the
   gates layer, for a file format that is not HTML, to protect against a
   first-party commit. Dismissed as used-in-tests. **The tempting half-fix —
   tweaking the regex until the alert clears while it stays just as
   approximate — is the worst outcome available**, because it buys the
   appearance of a fix.
3. **Is it worth fixing anyway, for a reason that is not security?** Usually
   yes. `js/polynomial-redos` on `safeFilename` was real: bounding the input
   fixed the backtracking *and* a truncation bug, where the 120-character cap ran
   after the trailing-dot strip and could put a dot back on the end of a Windows
   filename. The `js/incomplete-url-substring-sanitization` hits were test-only
   and still worth fixing, because `url.includes('googleapis.com')` does not
   assert what the test claims to assert.

**A dismissal carries its reasoning in the dismissal comment**, not only here —
the next person meets the alert, not this file. And a fix earns a test that goes
red against the old code like any other. Size a ReDoS test so the cost clears
its own threshold: the cost is quadratic, 60k dots landed under it, and the test
needs 200k. A test written against a defect it cannot reproduce is the oldest
failure in this file.

## Not gated, deliberately

| | Why |
| --- | --- |
| Coverage percentage | Coverage measures execution, not detection. An AI asked to raise it produces exactly the gap it is asked to close. No ticket should ever exist to raise it. |
| Changed-lines coverage floor | It fails [ADR-0054](adr/0054-a-check-is-a-gate-or-a-trend.md)'s Clause B at any surface. Vitest 4 dropped `coverage.all`, so a pull request adding a wholly untested module scores **100%**. An AI asked to satisfy a floor on its own diff writes tests that execute the lines it just wrote, so AI-written diffs are no reason to reverse this. |
| **Mutation testing (Stryker)** | A trend, not a gate: see [Trends](#trends). The number never goes red. |
| Article XI-style residency rules | No infrastructure; nothing to pin. |
| **An `.editorconfig` file** | The tree already holds what such a file states, so a gate on it could not go red for any file that exists. ⚠️ **Adding one is not free, because Prettier reads it**: a key the Prettier config does not set (`indent_size`, `max_line_length`) silently steers the formatter. |
| **A link is about what it claims to be about** | G29 (`doc-links`) checks that a link *resolves*. A link reading `[invariant 1](CLAUDE.md)` resolves at a file with no invariants in it. Whether a link is about what it says is a judgement, and a gate that matched prose would match anything. |
| GitHub repository settings | Dependabot alerts, malware alerts, grouped security updates, branch protection. They live outside the tree, and a gate that asked GitHub would need the network, which **G21 (`no-live-network`) forbids for the whole suite**. `docs/threat-model.md` names them under the boundary each holds, except malware alerts and grouped security updates, which have no read. Each lapses silently when switched off. |
| **An agent's session files hold no note text** | A coding agent that reads a note keeps what it read, in plain text, in its own files on your machine, such as Claude Code's transcripts under `~/.claude`. Every leak check here reads `library.json`, `notes/` or `dist/`, and no gate can read a folder outside the repository. Nothing there is published, so invariant 2 holds. **Do not upload or share those files as if they were logs.** |
| **A branch name follows the convention** ([ADR-0057](adr/0057-the-pull-request-title-is-the-commit-subject.md)) | The pull request title is gated, as G55 (`pr-conventions`). The branch name exists in CI **only on a pull request**, so a branch that never opens one is never checked, and a check that fires on some branches reads as covering all of them. |
| **The linter's own config** (`.oxlintrc.json`) | G46 (`lint`) gates the tree and nothing gates the rule set. Four tuned options and G6's two opt-in rules can each be widened or switched off in a diff that reads as configuration. A gate would need a second copy of the rule set. What stands in its place is the comment convention: **do not remove a reason without removing the option it justifies.** The same goes for `zizmor`'s `--min-severity=low` and its two `# zizmor: ignore[artipacked]` comments in `metrics.yml`: G55 asserts only that the tool runs and is pinned exact ([ADR-0082](adr/0082-zizmor-lints-the-workflows.md)). |
| **Test-code complexity as a series or a population** | **Refused on measurement.** No test function here was over McCabe 10 when it was measured, across 1931 of them, so the two cyclomatic counts that take a cap would be flat lines. Cognitive complexity does not reopen it: its over-the-cut count was zero too. `cognitive-max` would not be flat, since any test helper with a `for` or an `if` scores at least 1; the refusal rests on the over-the-cut count. One form is not ruled out: all test files as one population, the two volume counts, uncapped, behind its own ADR. |
| **Markdown line length (MD013)** | **No limit works.** It gave 1540 findings when G48 (`markdown`) landed, 76% of everything markdownlint reported, with no auto-fix. The longest lines are table rows, and a table row does not wrap. The rule is off in `.markdownlint.jsonc`, and this row is the reason. |
| **Claiming an issue before working it** (the rule in `AGENTS.md`'s *Working rules for agents*) | A claim is a property of the tracker and of the clock, not of the tree: a check would go red for a contributor who never touched an issue, as in [G39's section](#g39--the-row-that-could-not-live-in-pnpm-test), and reading it needs the network, which G21 forbids. **The assignee and its one-hour window are an advisory, not a lock**: every session here signs in as the same account, so nothing on the tracker can tell two of them apart. The window needs no cleanup, where a `claimed` label would. |
| **Prose posted to GitHub is safe for a GitHub body** | There is nothing in the tree to check. The risk, such as prose hard-wrapped at 80 columns that renders as broken lines, lives in bodies that never touch the repository. No tool here stands in its place (ADR-0115). |
| **A mutation score is never built from reused verdicts** | **Held by a fresh checkout, not by a check.** Stryker's `--incremental` changes the score ([the measurement](log/2026-09-22-incremental-is-not-score-neutral.md)), and a command-line flag never reaches `configHash`. Written into `stryker.config.mjs` it is gated: the stamp moves and G56 (`config-hash`) refuses. `metrics.yml` runs `pnpm mutation:run` on a new runner that caches only the pnpm store, and passes no `--incremental`. **One exception:** the `finish` job carries on a night that was cut off, from that night's own journal on the same commit ([ADR-0306](adr/0306-a-cut-off-night-is-finished-by-a-second-job.md)). ⚠️ **Caching `artifacts/` or `reports/` between nightlies would break this with every gate green.** |
| **The git hooks, and anything they check** (`.husky/pre-commit`, `.husky/pre-push`) | Gating them would make them a second contract, which [ADR-0083](adr/0083-hooks-arrive-with-pnpm-install.md) exists to prevent: `CONTRIBUTING.md` promises that a contributor whose hook is broken, skipped or absent passes every gate. **Every check inside them already refuses in CI**, so they buy time and no coverage. **`--no-verify` skips both and is supported.** |
| **The shelf survives on real hardware** | **It needs a device, and a pull request's CI has none.** Two phone failures shipped past every gate here: too much cover texture, and a driver that loses the context when too much of the scene reads the shadow map. G15 (`cover-budget`) gates the staged covers' size. Nothing gates the second on a pull request since G61 (`one-shadow-reader`) was retired; the configuration that survived is in [ADR-0088](adr/0088-one-program-samples-the-shadow-map-in-two-draws.md). `pnpm check:devices` covers part of it, after merge and [from the branch](commands.md#by-hand-from-a-branch) of a change to the shelf's drawing or touch. Nothing makes a session do that second run: the key is in no pull request job. A run holds a book for 60 seconds on a Pixel 9 and ten on the other two devices. A context lost later, or on another GPU, the Pixel 10 Pro XL's included, is caught by nothing ([ADR-0244](adr/0244-the-hand-run-phone-check-is-retired.md)). |
| **An agent runs the suite through athanor** (the agent guard, [ADR-0123](adr/0123-a-hook-holds-agents-to-athanor.md)) | **A local nudge, not a control.** `scripts/agent-test-guard.ts` is tested; that a session obeys it cannot be. The hook sees only the text of a call, so a launcher it does not know, a script that runs the suite inside itself, or another agent's harness passes, and a fault in it is silent by design. ⚠️ **It is no control against running a branch's code on the host**: the branch's own copy of the script is the one that runs. |
| **Where a new spec lives** (a Linear document on its issue, [ADR-0220](adr/0220-a-spec-is-a-linear-document-on-its-issue.md)) | **A spec on the tracker is read over the network**, which G21 forbids a gate. Whose document counts is a written convention in [`docs/agents/issue-tracker.md`](agents/issue-tracker.md#specs): nothing in a clone reads a document's author or its edit history. A session without the network learns what was decided from the docs the build changed. |
| **The survivor record keeps arriving** | **Nothing watches, by the owner's choice.** The nightly's `record the survivors` step only warns ([ADR-0117](adr/0117-survivors-are-matched-by-content-and-recorded-on-their-own-orphan-branch.md)), because a good night turned red by a secondary record is a cost the owner declined. ⚠️ **A record that stops arriving shows only as a gap on the `survivors` branch and a *not recorded* line on that night's run page.** `scripts/commit-metrics.test.ts` and the pure record tests hold the code. |
| **iOS scrolls the open book under a finger** ([ADR-0151](adr/0151-the-open-book-reads-in-a-flat-layer.md)) | **It needs a real iPhone, and a pull request's CI has none.** iOS WebKit will not start a native overflow scroll inside a 3D subtree, no desktop engine shows it, and G35's held-at-rest check set `scrollTop` from script, which scrolls where a finger cannot. G35's flat-layer cells held the *structure* that lets a finger scroll and left with the smoke gate (#618), so **no gate before a merge holds the structure or says the finger scrolls**. `pnpm check:devices` swipes the longest-Thoughts book on an iPhone and a Pixel, after a merge and [from the branch](commands.md#by-hand-from-a-branch) of anything that touches `held-flat.ts`, the held pages' stacking, or `CSS3DRenderer`'s layer. `scripts/ios-swipe-check.ts` is that swipe alone: it swipes the open book on a BrowserStack iPhone and reads `scrollTop`, and it is a tool run by hand rather than a `pnpm` script, since it needs the owner's BrowserStack account and a tunnel ([`commands.md`](commands.md#a-finger-on-the-open-book-before-a-merge--scriptsios-swipe-checkts)). ⚠️ **A browser other than iOS WebKit is no stand-in**: Chrome on iOS is WebKit, and every other engine scrolls the old layout too |
| **The room draws on real devices, and the worker is confined where it is served** ([ADR-0165](adr/0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md)) | **It needs a device cloud and a preview, and CI has neither.** G20 reads `_headers`, never the served response. `pnpm preview:fixture --probe` shows what the worker can reach on a named preview of the site Worker (`--control` must come back red), and `scripts/browserstack-local.ts` runs the device matrix. Run by hand when the worker, its `_headers` block, three or the codec changes |

## What building these gates taught

Each line is a standing rule. The decisions behind the gates are in
[`docs/adr/`](./adr/) and the dated entries are in [the gates history log](log/2026-11-12-gates-history.md).

**Before you write or change a gate**

- Search [the gate register](log/2026-08-20-gate-register.md) for entries marked `gated` or with a remedy "named, not built", and check your change against the **routing around** verdict of every row that works the same way. Search each time instead of trusting a remembered list.
- Aim it at the class, not at the one case somebody is thinking about: G45 pins every deploy flag.
- "One rule, one implementation" says nothing about whether the rule is right. Assert that too.

**What makes a green mean something**

- Plant the defect both ways: a positive check cannot detect a missing guard, and an absence is satisfied for free once the pattern stops matching.
- A test whose name states a property must assert it. The tell is an assertion that mentions one quantity where the name mentions two.
- Do not return early on the branch the suite happens to run on. G17 points git at a scratch repository with `GIT_DIR`, so the guard is real and only the checkout is controlled.
- Measure the event itself, not a proxy, a flag named after it or a capped count. When a flake is rare, slow the race down until it is not.
- A number measured on one configuration is a fact about that configuration: try to falsify it before writing it down as the rule. Never write a duration or a cost nobody measured.
- A gate that renders on a machine unlike the visitor's goes green on the failures that matter most. That is why a check on real devices replaced the smoke gate; what it left unchecked is under G35.

**Reading text**

- A gate that matches prose matches anything: anchor to the cell, the heading or the start of the line that carries the claim.
- Do not pin an incidental property such as the quote character. Accept `['"]`, and plant both forms.
- Use the real algorithm when its output is what the author types next: G29 slugs headings with `github-slugger` itself ([ADR-0086](adr/0086-g29-slugs-with-github-slugger.md)).
- After a rename, search for every form of the name, comments included, and run the search against a control you know is there. In a decision record, change the link's target and leave its words.
- G14 (`commands`) does not read the README, so its lists point at the gated ones.
- Put no count in prose. A number belongs in a gate's output or its floor, where it can go red. Measure a width or a line number from the data; never freeze today's.

**Fixtures and environments**

- No test writes into the checkout it runs from: from a linked worktree, "the main checkout" is the owner's own, and two runs at once delete each other's files. Build a scratch folder under the system temp folder, as `packages/cli/src/env.test.ts` does. No gate holds this; [the log](log/2026-11-27-tests-speed-in-athanor.md) has the command that lists what a run touched.
- Stryker's sandbox is not the checkout: a spec that reads a file the sandbox rewrites passes `pnpm test` and fails G70 (`mutation-dry-run`). Code shipped as a string is changed by each toolchain, so test its behaviour by calling it.
- Adding a trend series makes `pnpm deploy:site` demand a fresh sample of it, so every hand-built record fixture, G17's (`deploy-branch`) among them, must grow with it.
- G26 pins the ranking rule, not the providers' answers on one day. Refresh its corpus with `scripts/capture-lookup-recall.ts --only <url-prefix>`, never a bare run ([ADR-0112](adr/0112-g26-pins-the-ranking-rule.md)). A quota error is not a negative result ([ADR-0005](adr/0005-three-metadata-providers.md)).

**When a gate goes red**

- If it flags something it was not written to find, fix the code it flagged. Do not widen the gate with an exception.
- Trace a reported root cause before hunting it, with the query the code really sends.
- A report is an instrument: assert its claim, not its branches. G27 requires every book the header counted to appear in one line and one total.
