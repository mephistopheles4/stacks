# `docs/spec/` — the locked specs

**This README indexes every spec, whether it is a file in this folder or a comment
on its issue** ([ADR-0145](../adr/0145-new-specs-live-on-their-issues.md)). A spec
written since [#533](https://github.com/mephistopheles4/stacks/issues/533) is a
comment on its issue (on Linear,
[ADR-0196](../adr/0196-issues-and-specs-live-on-linear.md)), titled `## Spec: <name> (revision <n>)`, and its row carries its state, its
tier, a one-paragraph summary, and in the Index cell the full URL of its latest
revision comment, then of each amendment comment. An older row may link only an
issue or a file. The rules for writing, revising and counting a spec comment are
in [`docs/agents/issue-tracker.md`](../agents/issue-tracker.md#specs).

**Sixteen efforts have produced a locked spec in this folder.** Each is decided end to
end, and **each carries its own build order and its own gate roster** — they do not
share one. **The third and the fifth are waiting for an implementation session**, and every
other one is built, as the State column below says (the fifteenth is built on a
branch, not deployed).

⚠️ **The fifth's finish line is not a document**: it is done when a rendered
bookcase is on `main`, not when this folder is complete.

| Spec | Index | State |
| --- | --- | --- |
| The enhanced book card, provider provenance, and the merge | **this file, below** | **built** on a branch; kept as written |
| What comes after the scoreboard — mutation scoring, the trend layer, the gaming analysis | [`after-the-scoreboard.md`](after-the-scoreboard.md) | **built**; kept as written. All seven rows landed. ⚠️ **Built is not armed** — the ratchet ships with every scope `unarmed`, and arming one is a human judgement per scope after its calibration window fills. [#154](https://github.com/mephistopheles4/stacks/issues/154) is the live answer |
| Complexity on the trend layer — four counts, a cap that only falls, and CRAP kept local | [`complexity-on-the-trend-layer.md`](complexity-on-the-trend-layer.md) | **waiting for an implementation session**. Four series, a deploy-side cap mirroring the ratchet, TypeScript pinned to 6.0.3 until 7.1, coverage admitted as an ingredient for a pre-commit CRAP print — and **no gate row**. Twelve tickets; [the map](https://github.com/mephistopheles4/stacks/issues/186) carries the trail and the override list |
| Static analysis and style — one routing rule, a verdict per candidate | [`static-analysis-and-style.md`](static-analysis-and-style.md) | **built.** All four gate rows landed — **G46** (`lint`), **G48** (`markdown`), **G49** (`format`), and **G50** (`astro-types`) inside `pnpm build` — and all twelve trend rows **this rollout adds** emit: eight duplication and four cognitive. ⚠️ **Twelve is this spec's count, not the nightly's** — `metrics.yml`'s `--expect` list carries sixteen trend series, the other four being the `complexity-*` rows [`complexity-on-the-trend-layer.md`](complexity-on-the-trend-layer.md) landed. `cognitive-max` is in `CAPPED_SERIES` and the six duplication caps are in `jscpd.floors.json`, **every cap disarmed** ([#269](https://github.com/mephistopheles4/stacks/issues/269)). ⚠️ **Arming is not part of this spec** and waits on each window — ten distinct trees, and **a nightly that fails breaks the streak rather than pausing it**; the duplication caps have no window printed yet. ⚠️ **Deliberately thin**: eleven tickets hold the reasoning ([ADR-0026](../adr/0026-constitution-is-gated-not-duplicated.md)). [The map](https://github.com/mephistopheles4/stacks/issues/228) carries the trail |
| The woodwork reads as wood — rosewood, a drawn fibre, and per-member variation | [`the-woodwork-reads-as-wood.md`](the-woodwork-reads-as-wood.md) | **waiting for an implementation session**. Nine closed decision tickets, six implementation tickets in a linear chain, and four gate rows. ⚠️ **Tickets two to six must not be run in parallel** — every one edits the same module. ⚠️ **Ticket one is the exception**: it heads the chain, shares no source file with the rest, and fixes the backboard flicker. ⚠️ **The prose spec is on the tracker**, [#300](https://github.com/mephistopheles4/stacks/issues/300); this file is the index that survives when a branch does not. [The map](https://github.com/mephistopheles4/stacks/issues/280) carries the trail |
| Picking a book up — the split gate, the Thoughts extractor, and the motion | [`picking-a-book-up.md`](picking-a-book-up.md) | **built, step 4 awaiting its first deploy**: four steps in a chain — the split gate ([#410](https://github.com/mephistopheles4/stacks/issues/410)), the extractor ([#411](https://github.com/mephistopheles4/stacks/issues/411)), the held cover tier ([#412](https://github.com/mephistopheles4/stacks/issues/412)), the motion ([#413](https://github.com/mephistopheles4/stacks/issues/413)) — **every one on the security route**, because it publishes note-body text, sanitises it through a CommonMark parser and an allowlist over its tokens, publishes a larger cover copy, or changes what the page's CSP admits. Two new gate rows and five extensions; eight records, [ADR-0100](../adr/0100-the-thoughts-section-is-read-by-one-adapter-method.md) to [ADR-0107](../adr/0107-thoughts-are-read-by-a-commonmark-parser.md). ⚠️ **Thin on purpose**: eight closed tickets hold the reasoning. [The map](https://github.com/mephistopheles4/stacks/issues/366) carries the trail |
| A picked-up book arrives closed, and the visitor opens it | [`picking-up-closed.md`](picking-up-closed.md) | **built** on [#531](https://github.com/mephistopheles4/stacks/issues/531), standard tier, one build session: a click picks a book up and it stops closed; a click on it, or the Open button, opens it; the put-back X leaves the page for the header. [ADR-0137](../adr/0137-a-picked-up-book-arrives-closed.md) supersedes ADR-0102 in part. G35 gains the closed read, the controls, the drawer cells and the lost-context read; G61 reads the book closed and open. ⚠️ **G61 skips pull requests**, so a green pull request does not cover the closed book on a phone: the owner watches `main`'s push run and runs `phone-check.ts --pickups 5` and `--turn 60` after merge ([the spec's S14](picking-up-closed.md#s14-needs-a-human)) |
| `smoke:render` waits for state, not for time | [`smoke-render-waits.md`](smoke-render-waits.md) | **built** ([#456](https://github.com/mephistopheles4/stacks/pull/456)), standard tier, one build session. 46 waits classified into five kinds, each with one rule; eleven stay fixed and two go against the issue's letter, each on the owner's approval (§S7), and no gate row's assertion changes. ⚠️ **Proved by eight green CI samples and three planted breaks; the planted slowness did not make `main` red at two waits, as §S6.1 asked, and the owner accepted the samples** — [the log](../log/2026-10-17-smoke-render-waits-for-state.md) holds the run. [#436](https://github.com/mephistopheles4/stacks/issues/436) carries the trail and the override list |
| The ratchet tightens — a print line that asks, and never acts | [`the-ratchet-tightens.md`](the-ratchet-tightens.md) | **built** on [#322](https://github.com/mephistopheles4/stacks/issues/322), standard tier, one build session, no gate row. One print clause beside each armed bound the arming rule says could be tighter, naming the value and its age, and doing nothing else ([ADR-0111](../adr/0111-the-ratchet-asks-to-tighten-in-a-print.md)). ⚠️ **Nothing is armed by it**: arming is the owner's, by hand. [#322](https://github.com/mephistopheles4/stacks/issues/322) carries the trail and §S9 the override list |
| Retire `scripts/gh-post.ts` | [`retire-gh-post.md`](retire-gh-post.md) | **built**, standard tier, one build session. The repository stops shipping a posting tool, and `AGENTS.md` names none ([ADR-0115](../adr/0115-the-repo-ships-no-posting-tool.md), superseding 0078). No gate row changes. ⚠️ The build re-stamps G56's `configHash` in the same commit. [#461](https://github.com/mephistopheles4/stacks/issues/461) carries the trail |
| `smoke:render` closes its main page before the checks that boot their own | [`close-the-main-page.md`](close-the-main-page.md) | **built** ([#476](https://github.com/mephistopheles4/stacks/pull/476)), standard tier, one build session. The gate's own main page, left open, draws beside every later check and slows each boot, so it closes after the phone check. No gate row, wait or case order changes. [#397](https://github.com/mephistopheles4/stacks/issues/397) carries the trail |
| The survivor record — every night's survivors, kept past 30 days | [`survivor-record.md`](survivor-record.md) | **built in the pull request for #344 (a draft until the owner merges it), unproven until its first nightly**; standard tier. A clean nightly on `main` writes its survivors to a new orphan branch, `survivors`, matched by content key as a multiset, and adds one line to the job summary saying what moved. Warn-only, no new token scope, and no gate row. [#344](https://github.com/mephistopheles4/stacks/issues/344) carries the trail |
| Close the release-age window's remaining side doors | [`release-age-side-doors.md`](release-age-side-doors.md) | **built in [#477](https://github.com/mephistopheles4/stacks/pull/477)** (a draft pull request until the owner merges it), standard tier, one build session. Four doors. Two of the issue's premises were false and are corrected: the missing-time key does not stop git or tarball dependencies, and dlx already applies the window. The trust policy fails today's lockfile on three entries, which the owner let through by exact exclude, with chromium-bidi's tied to puppeteer-core. pnpm dlx doesn't apply the trust policy, so wrangler becomes an exact-pinned devDependency, with an ADR. G67 (`release-age`) is extended; no new row. [#459](https://github.com/mephistopheles4/stacks/issues/459) carries the trail |
| The deploy reads a full window, the 2026-10-09 renovation preserves, and the armable line rounds down | [`a-full-window-read.md`](a-full-window-read.md) | **built** in [#471](https://github.com/mephistopheles4/stacks/pull/471), standard tier, one session, spec and build in one pull request. ⚠️ **After merge the owner runs `pnpm trend:sync --rebuild` once**, because the corrected renovation is already in the store. [#464](https://github.com/mephistopheles4/stacks/issues/464) carries the trail |
| The duplication series, backfilled from history, and a trend page you can read | [`duplication-backfill.md`](duplication-backfill.md) | **built in the pull request for [#454](https://github.com/mephistopheles4/stacks/issues/454)**, standard tier on the security route, one session. The whole-tree duplication series reach back to the first commit through one `jscpd --history` run, kept in a committed `jscpd.history.json` that `pnpm trend:sync` renders under series names of its own, so no ratchet reader sees a backfilled point ([ADR-0126](../adr/0126-the-duplication-backfill-is-a-committed-file.md)). The trend page gains a duplication chart, draws its charts as lines across gaps up to three days. No gate row. ⚠️ **After merge the owner runs `pnpm trend:sync` once.** [#454](https://github.com/mephistopheles4/stacks/issues/454) carries the trail |
| Ask the library — a chat drawer on the shelf | [`ask-the-library.md`](ask-the-library.md) | **built on a branch, not deployed**: the live probe and the live runs are done and recorded in S12; steps 8 to 11 are the owner's. Standard tier with the security pair. A Worker answers visitors in the owner's voice from public build output only, through Workers AI and an AI Gateway spend limit, with search as the fallback. ⚠️ **The steps left are the owner's (S13 steps 8 to 11)**, because they publish, and the prototype only ran locally with test keys. [#532](https://github.com/mephistopheles4/stacks/issues/532) carries the record |
| Ask the library: observability before launch | [`ask-observability.md`](ask-observability.md) | **signed off on 2026-11-06, being built**, standard tier, the security pair at Test. Counts-only additions to the Worker's log line (a per-visitor question number, Cloudflare's Neurons, a limit reason), `pnpm ask:status` writing one record per day into the local trend store, and an Ask page in Grafana. [#541](https://github.com/mephistopheles4/stacks/issues/541) carries the record |
| Optional Plausible on the shelf, switched on by an environment variable | [`optional-plausible.md`](optional-plausible.md) | **built** on [#562](https://github.com/mephistopheles4/stacks/issues/562), standard tier with the security pair. Off unless `PUBLIC_PLAUSIBLE_DOMAIN` is set at build time; the tracker is bundled, `connect-src` gains `https://plausible.io` only when on, and G20 checks both CSP shapes. Two events carry a book's public id and one carries nothing; no note text or question is sent. A ninth mutation scope. [#562](https://github.com/mephistopheles4/stacks/issues/562) carries the record |
| The closed book in your hand turns, and closes again from its pages | no file in this folder: spec revision 2 lives on [#553](https://github.com/mephistopheles4/stacks/issues/553) | **built** on #553, standard tier: the closed rest turns in place, a back arrow by the title and "Close the book" at the foot return an open book to it, the examining dialog goes, the X moves to the top right and the hint hides over an open book. [ADR-0138](../adr/0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md) supersedes ADR-0109 and ADR-0137 in part. G35's examining checks move onto the closed rest; the owner waived the Pixel run for this change |
| The attribution and privacy notices open in a modal over the shelf | [`notice-modals.md`](notice-modals.md) | **built in the pull request for [#536](https://github.com/mephistopheles4/stacks/issues/536)**, standard tier, spec revision 3. One native `<dialog>` holds both notices; the pages stay; the text exists once and is set at 18 px and 7:1. [ADR-0146](../adr/0146-the-notices-open-in-one-modal-over-the-shelf.md). The phone run is the owner's |
| New specs live on their issues, and the ones written before stay files | no file in this folder: [revision 3](https://github.com/mephistopheles4/stacks/issues/533#issuecomment-6724747498), then [the amendments A1 to A7](https://github.com/mephistopheles4/stacks/issues/533#issuecomment-6724861535), both on [#533](https://github.com/mephistopheles4/stacks/issues/533) | **built** on #533, standard tier, one build session, with the security pair run on step 6 and the whose-comment rule. A new spec is a comment on its issue titled `## Spec: <name> (revision <n>)`; the 28 spec files here stay as written and this table stays the one index. Only a spec comment posted by the owner's account counts, and only once a merged row names it (while its build pull request is open, a sign-off comment from that account that links it and that pull request stands in, and it lapses when the pull request closes). |
| The O'Reilly metadata provider is removed | no file in this folder: [revision 4](https://github.com/mephistopheles4/stacks/issues/450#issuecomment-6728372984), signed off by [this comment](https://github.com/mephistopheles4/stacks/issues/450#issuecomment-6728402276), on [#450](https://github.com/mephistopheles4/stacks/issues/450) | **built in the pull request for #450**, standard tier, one build session. The provider, its fixtures and its G26 recording are deleted; lookups go Open Library, Google, with Apple for covers only. `oreilly_ourn` and `cover_source: oreilly` stay on older notes. [ADR-0147](../adr/0147-oreilly-is-removed.md) supersedes ADR-0038. Revisions 1 and 2, which moved the provider to O'Reilly's MCP search with a personal token, were not built; re-adding O'Reilly starts from [revision 2](https://github.com/mephistopheles4/stacks/issues/450#issuecomment-6728059674). G26 and G31 keep their code and pass. Amendments A1 to A3: [the amendment comment](https://github.com/mephistopheles4/stacks/issues/450#issuecomment-6728828080) |
| The room around the bookcase, with floor stacks, an abandoned bookcase and themes | no file in this folder: [revision 3](https://github.com/mephistopheles4/stacks/issues/593#issuecomment-6904699109) on [#593](https://github.com/mephistopheles4/stacks/issues/593) | **signed off on 2026-11-15, waiting for its tickets**, thorough, eight sub-issues: [#600](https://github.com/mephistopheles4/stacks/issues/600) and [#601](https://github.com/mephistopheles4/stacks/issues/601) run now; [#602](https://github.com/mephistopheles4/stacks/issues/602) waits on them and [#599](https://github.com/mephistopheles4/stacks/issues/599). #593 carries the record |
| The open book reads in a flat layer, so iOS can scroll it | no file in this folder: [revision 3](https://github.com/mephistopheles4/stacks/issues/599#issuecomment-6897605694) on [#599](https://github.com/mephistopheles4/stacks/issues/599) | **built in the pull request for #599**, standard tier. [ADR-0151](../adr/0151-the-open-book-reads-in-a-flat-layer.md); the real-device runs are not made yet |
| The smoke gate is replaced by a three-device check after merge | no file in this folder: [revision 2](https://github.com/mephistopheles4/stacks/issues/618#issuecomment-6955707557) on [#618](https://github.com/mephistopheles4/stacks/issues/618), amended by [the amendment comment](https://github.com/mephistopheles4/stacks/issues/618#issuecomment-6955792371) | **built in the pull request for #618**, standard tier, two commits. [ADR-0171](../adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md); G16, G59, G60, G61, G64 and G65 retired, G35 reduced to the device check; the live run waits on the owner |
| The room's camera turns about an anchor, and the room is a cutaway | no file in this folder: [revision 2](https://github.com/mephistopheles4/stacks/issues/637#issuecomment-6990624251) on [#637](https://github.com/mephistopheles4/stacks/issues/637) | **built in the pull request for #637**, standard tier. [ADR-0192](../adr/0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md) supersedes ADR-0185 and ADR-0188; [ADR-0193](../adr/0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md) records the cutaway and departs from #593's S8.2 |
| No test writes into the checkout, and the measured suite | no file in this folder: [revision 1](https://linear.app/mephistopheles4/issue/STACKS-18#comment-709fc152) on STACKS-18, amended by [the amendment comment](https://linear.app/mephistopheles4/issue/STACKS-18#comment-dc1c7a8c) | **built in the pull request for STACKS-18**, standard tier, one build session. Two test files stop writing into the checkout; no speed-up. [Measurement](../log/2026-11-27-tests-speed-in-athanor.md) |
| Resolve cross-spawn advisory GHSA-ghv9-86vm-4v8m | no file in this folder: [revision 2](https://linear.app/mephistopheles4/issue/STACKS-22#comment-b4f13ce2) on STACKS-22, amended by [the amendment comment](https://linear.app/mephistopheles4/issue/STACKS-22#comment-1f3ed9fd) | **built in the pull request for STACKS-22**, standard tier, one build session. Adds `'cross-spawn@7': '^7.1.2'` override and temporary `minimumReleaseAgeExclude` entry `cross-spawn@7.1.2` (remove after 2026-12-06); `trustPolicyExclude` unchanged |
| Strip embedded metadata from shelf-tier covers | no file in this folder: [revision 2](https://linear.app/mephistopheles4/issue/STACKS-15#comment-76d9d166) on STACKS-15 | **built in the pull request for STACKS-15**, thorough tier, one build session. One allowlist of JPEG segments, PNG chunks and WebP chunks (`cover-bytes.ts`), read by the stage and by G20's `cover-metadata` and `held-metadata`; a small cover carrying anything unlisted is re-encoded, one the walk cannot read is missing. Four residuals accepted ([ADR-0208](../adr/0208-a-published-cover-holds-only-listed-segments-and-chunks.md)) |

⚠️ **Gate numbers are per-rollout and never reusable.** The first spec landed
**G30–G35**; the second landed **G36 and G38–G43**, numbered by its own landing order, not chosen: `agents-import` took **G37** out of band while that rollout was
open, so the gap is not a typo. A row number is a fact about when
something landed, not a name — **cite slug and number together, never the number
alone.**

---

## The enhanced card, provider provenance, and the merge

> Kept as written. Where this spec names `docs/progress.md`, that file is
> retired: what is open is on Linear, team `STACKS`, and an environment finding
> goes to [`docs/commands.md`](../commands.md#environment-findings)
> ([ADR-0212](../adr/0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md)).

This folder is the output of [Map: the enhanced book card, and the provider
provenance behind it](https://github.com/mephistopheles4/stacks/issues/88) — 15
closed decision tickets, assembled into something an implementation session can
execute **without reopening any of them**.

**Everything here is decided.** Where a resolution and a later amendment
disagree, these files carry the later one and footnote the supersession. Where a
decision went against a recommendation, the counter-argument is recorded, because
that is what would have to be true for the decision to reopen.

> **Built.** This spec has been implemented on
> [`claude/mattpocock-skills-wayfinder-ce3871`](https://github.com/mephistopheles4/stacks/tree/claude/mattpocock-skills-wayfinder-ce3871).
> It is kept as written — the decisions, their counter-arguments and the
> residuals are the artifact — with the build order below reading as what
> happened rather than what to do. **Step 4 has run**: `pnpm stacks enrich`,
> twice, against the real vault, which is the convergence property G34 asserts.
>
> ⚠️ **Absent-only is a rule about *the note*, not about which provider
> wins.** Enforcing it one layer too low, in `mergeFields`, makes the whole
> precedence table decorative.
>
> The decisions are recorded in
> [ADR-0044](../adr/0044-precedence-is-a-table-not-a-judgement.md) to
> [ADR-0049](../adr/0049-the-card-is-a-non-modal-bottom-sheet.md); absent-only
> has its own record
> ([0046](../adr/0046-absent-only-holds-unconditionally.md)), because it is a
> separate decision with a separate cost — a book already wrong stays wrong.
>
> **The card's three provider marks are redrawn monotone glyphs**, which trades
> this spec's redistribution residual for a modification one — see
> [ADR-0050](../adr/0050-provider-marks-are-redrawn-monotone.md). Google's
> powered-by graphic is vendored unaltered, is 62×30 and dark on transparent, so
> it sits on a plate.

**This spec does not implement.** It states the edits; the implementation session
makes them. In particular, **do not edit AGENTS.md's contract blocks ahead of the
code** — `gates/frontmatter-contract.test.ts` (G8) holds the contract to the
parser in both directions, so adding seven keys to the document before the parser
knows them is a red build.

---

## The four files

| File | Covers |
| --- | --- |
| [`metadata-merge.md`](metadata-merge.md) | Per-field provider precedence, Apple as a full contributor, which fields are taken and in what container, absent-only, the `## About` body section, and **the `enrich` pass** that runs all of it |
| [`provider-provenance.md`](provider-provenance.md) | What a contributor is, the four id keys, ids-never-URLs, parse-time shape checks, and how all seven new fields reach `library.json` |
| [`enhanced-card.md`](enhanced-card.md) | The card's content and hierarchy, the bottom sheet, dismissal and motion, accessibility, the provider links row, DOM structure, and acceptance |
| [`attribution-surface.md`](attribution-surface.md) | Google's "powered by Google" obligation, the bottom-left surface, and the `/attribution` route |

**Read them in that order.** Each one depends on the ones above it: the card
renders fields the merge invents and ids provenance records, and the attribution
surface exists because the merge takes more Google data.

Background that is *not* restated here: each spec file names its source tickets
at the top, and the measured findings behind them live in **research documents
that are not in this checkout** — each was captured on its own throwaway
`research/*` branch and linked from its ticket:

| Finding | Branch |
| --- | --- |
| [`outbound-links-from-isbn.md`](https://github.com/mephistopheles4/stacks/blob/55f9303/docs/research/outbound-links-from-isbn.md) | `research/outbound-links` |
| [`provider-id-urls.md`](https://github.com/mephistopheles4/stacks/blob/04eb320/docs/research/provider-id-urls.md) | `research/provider-id-urls` |
| [`discarded-provider-fields.md`](https://github.com/mephistopheles4/stacks/blob/491efdf/docs/research/discarded-provider-fields.md) | `research/discarded-fields` |
| [`apple-book-url-form.md`](https://github.com/mephistopheles4/stacks/blob/4fef0df/docs/research/apple-book-url-form.md) | `research/apple-url-form` |
| [`provider-mark-usage.md`](https://github.com/mephistopheles4/stacks/blob/64f861c/docs/research/provider-mark-usage.md) | `research/provider-marks` |
| [`google-books-search-url.md`](https://github.com/mephistopheles4/stacks/blob/8924fd4/docs/research/google-books-search-url.md) | `research/google-search` |

The card prototype and its shots are on [`prototype/enhanced-card`](https://github.com/mephistopheles4/stacks/tree/prototype/enhanced-card),
also throwaway.

---

## Build order

Nothing here is optional and the order is not arbitrary — three steps produce
data the next step needs, and one of them is a network pass over the real vault.

1. **Core: the merge.** `findCover` returns the matched record (one change
   serving both Apple-as-contributor and `apple_track_id`); the precedence table;
   `publisher` / `published` / `subjects` / `description` taken; the `; `
   separator; `BookInput` and `FILLABLE` grown; every write still
   `if (book.X === undefined)`.
2. **Core: provenance and the adapter.** The four id keys through the parser with
   their shape checks; `VaultAdapter`'s **sixth method** (body-section insert,
   written only when `## About` is absent); the Open Library `fields=` widening
   and the **re-captured OL fixtures** it invalidates.
3. **Gates and contracts.** M1, M2, P1, P2, P3 (below), G26's corpus re-captured
   through `loadEnv()`, and the AGENTS.md edits that move with them.
4. **`pnpm stacks enrich`, twice, over the real vault.** All seven new keys are
   absent on **every** note that exists, so nothing downstream can be judged
   against real data until this runs — and run one undercounts by design.
5. **`library.json`.** Seven `keyIfPresent` lines in `toLibraryBook`, seven
   fields on `LibraryBook`.
6. **The card.** Content, sheet, dismissal, accessibility, links row, and the
   puppeteer assertions.
7. **The attribution surface and the `/attribution` route**, with the
   `gate:public` `robots` rule widened past `index.html`.

Steps 6 and 7 are independent of each other; everything else is a chain.

---

## Gate roster

Numbers are deliberately **unassigned** — a row's number is not knowable until
it lands (`docs/gates.md`).
Each new gate costs a row in [`docs/gates.md`](../gates.md), which **G19**
(`constitution-scoreboard`) enforces in both directions, so landing a gate
without scoring it is a red build.

Landed as **G30**–**G34**; the labels below are the spec's own, from before they
had numbers.

| Label | Gate | Why nothing today catches it |
| --- | --- | --- |
| **M1** | Precedence contract seam — the documented table ↔ the implementation, **both directions** | Precedence is gated by nothing. Also the natural home for the `; ` subjects separator, which two packages hold. |
| **M2** | Absent-only over the grown `FILLABLE` — a note already carrying a key comes back **byte-identical** whatever the providers say | True by construction today, and about to grow from four fillable fields to eleven |
| **M3** | *(not a new gate)* G26 `lookup-recall`'s corpus **re-captured through `loadEnv()`** | A merge change moves its expectations, and a corpus captured without the Google key replays refusals as answers |
| **P1** | `BookRecord` → `library.json`, **both directions**, with a **named** exclusion set | G8 stops at the parser; `build-modes` pins only the two known per-build differences. **Seven new fields cross this seam.** |
| **P2** | Whole-pass idempotence — `enrich` twice over a fixture vault against a stubbed `HttpGet`, every note byte-identical after run two | The **only** gate that reaches the `## About` body insert, since a body section is not a `FILLABLE` key |
| **P3** | Convergence after a provider failure — stub a provider to fail on run one and answer on run two; assert the id lands | Otherwise the whole rate-limit answer rests on an undocumented property of `http.ts:64` that nothing checks |
| **C1** | The card, in the Phase-2 puppeteer idiom — eight assertions, listed in [`enhanced-card.md`](enhanced-card.md#11-acceptance) | The existing click test asserts only that a card opens |

Landed as **G35** (`enhanced-card`), inside `scripts/smoke-render.ts` rather than
as a new script: six of the eight assertions need a real browser, and the other
two — `published` rendering and the collapse rules — are pure functions asserted
in `card.test.ts`, where they cost nothing.

**Existing gates that move or must be honoured:** G8 (frontmatter contract) gains
seven keys; G19 needs a row per new gate; G4 already pins `updateBook`'s
scalars-only rule; G21 forbids live network, which is why re-capturing the Open
Library fixtures is a real cost; G20 watches each `gate:public` rule go red, so
widening the `robots` rule means watching it red on a second page.

**One gate was offered and declined**, recorded as declined rather than
overlooked: a deploy-time check that the `powered by Google` graphic is still
served. In a gate-heavy repo the absence of one is worth a sentence.

---

## Contract edits

Each of these is a **document edit that must land in the same commit as the code
it describes**, never before it.

**`AGENTS.md` — frontmatter contract.** Seven new optional keys:

```text
publisher, published, subjects,
google_volume_id, apple_track_id, openlibrary_olid, oreilly_ourn
```

with `published` **stored verbatim** (whatever the provider said, timestamp
included — the card does the tidying), `subjects`' `; ` separator and cap of 5,
and each id key's shape check and drop-on-mismatch behaviour. G8 moves with it.

**`AGENTS.md` — vault adapter contract.** The block lists five methods and gains
a **sixth**: a body-section insert, scalar-free, written only when the heading is
absent. The paragraph explaining why `updateBook` rewrites lines rather than
re-serialising applies to it verbatim and should say so.

**`AGENTS.md` — invariant 2.** One clause: the future allowlisted-section
publishing **must never name `## About`**. An allowlist and never a denylist is
what makes this safe to state once — but it has to be stated.

**`AGENTS.md` — commands.** `stacks enrich`'s line changes meaning: it is
permanently a whole-vault network pass, and **"run it twice" is the operating
instruction**, not a workaround. `gates/commands.test.ts` holds both lists in
both directions.

**`docs/gates.md`.** A row per new gate. G19 enforces this in both directions.

**`docs/progress.md`.** Updated in the same commit as each gate, per its own
rule; a new investigation goes to `docs/log/<date>-<slug>.md` with one index
line.

---

## What belongs in `docs/adr/` rather than here

AGENTS.md's test for an ADR is: **hard to reverse, surprising without context,
and a real trade-off.** Five decisions in this effort meet all three; they are
recorded in ADR-0044 to ADR-0049, six records because absent-only has its own.

| Proposed record | Thesis | Source |
| --- | --- | --- |
| Precedence is a table of fixed provider orders, never a rule about the value | A quality judgement embedded in the merge would have to be re-encoded in the gate to check it; a fixed table is one line and one fixture per field. Accepted cost: the table goes stale silently. | [#97](https://github.com/mephistopheles4/stacks/issues/97) |
| A provider description lives in the note **body**, not in frontmatter | "Never published" becomes structural rather than a discipline — a body section is not a `BookRecord` field. Costs the adapter a sixth method: the riskiest write this project would own. | [#97](https://github.com/mephistopheles4/stacks/issues/97) |
| The contributor set *is* the set of id keys present — ids, never URLs, and no winner key | An `href` is outside the `textContent` rule's protection; a note records an answer, never who gave it, so there is no inference escape hatch and backfill is a real pass. | [#96](https://github.com/mephistopheles4/stacks/issues/96), [#99](https://github.com/mephistopheles4/stacks/issues/99) |
| Google's attribution binds this site, and is discharged by a vendored page-level graphic | Reversing it means either dropping Google fields or publishing without attribution. Vendored against a recommendation, to keep the page's zero third-party requests. | [#104](https://github.com/mephistopheles4/stacks/issues/104), [#106](https://github.com/mephistopheles4/stacks/issues/106) |
| The card is a non-modal bottom sheet below `(max-width: 700px), (max-height: 500px)` | Non-modality buys tap-to-swap and costs occlusion; the breakpoint becomes a fact two languages hold, which is why nothing else may key off it. | [#91](https://github.com/mephistopheles4/stacks/issues/91), [#92](https://github.com/mephistopheles4/stacks/issues/92) |

Everything else in these four files is spec, not ADR: it is either mechanical
(field lists, type scales, URL forms) or already carries its reasoning inline. A
lesson about a *gate* goes to [`docs/gates.md`](../gates.md); an environment
finding goes to [`docs/progress.md`](https://github.com/mephistopheles4/stacks/blob/bd9a080/docs/progress.md).

---

## Out of scope — and the spec says so

Ruled out during this effort. Each returns only as a fresh effort, never as a
resumption of this one.

- **Picking a book up** and the **public/private notes pipeline** — both halves
  of [`docs/notes-on-the-shelf.md`](../notes-on-the-shelf.md). This work enhances
  the overlay as an overlay.
- **Reading-timeline content** (started→finished duration on the card).
- **Desktop placement and motion** — positioning the card next to the clicked
  book, open/close animation tied to the hit. The card stays a corner overlay on
  desktop.
- **Moving the scene to clear the card.** `ShelfHandle.projectBook` already
  reports where a book sits on screen, so this is declined rather than
  unavailable. Accepted consequence: a book on the bottom row is occluded by its
  own card.
- **Reading `coverSource` as a proxy for which provider described a book.**
  `cover_source` is cover-byte provenance; recording the real contributor set
  removes the need for any proxy.
- **Adding a fifth provider.** The merge works the four that exist.
- **A keyboard path to the shelf itself.** ⚠️ **This one carries a revisit
  condition**: the card's "focus does not move on open" leans on there being no
  focus origin to return to, so the moment the shelf gains a keyboard path, that
  decision is the one to reopen. The dependence is one-way. ⚠️ **Reopened for one
  case by [#531](https://github.com/mephistopheles4/stacks/issues/531)**: the Ask
  drawer's chat link is that path, and after one, with focus on the launcher,
  focus moves to the Open button
  ([ADR-0137](../adr/0137-a-picked-up-book-arrives-closed.md)). A click on the
  shelf still moves nothing.
- **`binding` inference** from cover aspect or page count — permanently struck
  ([#52](https://github.com/mephistopheles4/stacks/issues/52)), and the field
  audit confirmed no provider supplies binding.

---

## The residual register

Every open risk this effort accepted, in one place, so none of them is
rediscovered as a surprise. Detail is in the file named.

| Residual | Where |
| --- | --- |
| Vendoring three provider SVGs plus the Google graphic is an open **redistribution** question, accepted as ordinary risk | [card §12](enhanced-card.md#12-residuals--carried-not-smoothed), [attribution §5](attribution-surface.md#5-the-asset-vendored-not-hotlinked) |
| `apple_track_id` is **title-matched on all 41 books** — Apple has no ISBN endpoint. A wrong id is invisible until a visitor clicks it and hits a hard-404 | [provenance §9](provider-provenance.md#9-residuals) |
| Parse-time shape checks are a **typo guard, not a correctness guarantee** | [provenance §4](provider-provenance.md#4-unrecognised-values-are-dropped-at-parse-per-provider) |
| `trackId` stability across an edition change is **inference, not measurement** | [card §12](enhanced-card.md#12-residuals--carried-not-smoothed) |
| The precedence table **goes stale silently** when a provider's data quality changes | [merge §8](metadata-merge.md#8-residuals) |
| `publisher` is **mixed-provenance from day one** — 17 hand values, 24 provider values, indistinguishable | [merge §5](metadata-merge.md#5-absent-only-holds-unconditionally) |
| A book already carrying a **wrong value keeps it forever**; correcting it stays a hand edit | [merge §5](metadata-merge.md#5-absent-only-holds-unconditionally) |
| `enrich`'s run one **undercounts by design**; "run it twice" is the instruction | [merge §6](metadata-merge.md#6-the-pass) |
| A provider that cannot supply an id leaves a **permanent gap**, re-asked forever | [merge §6](metadata-merge.md#6-the-pass) |
| `'★'.repeat(rating)` has **never been rendered by anything** — 0 of 41 books carry a rating | [card §12](enhanced-card.md#12-residuals--carried-not-smoothed) |
| Apple's icon is **unlabelled for a sighted touch user**; `title` never fires on touch | [card §8](enhanced-card.md#naming--title-and-no-aria-label) |
| `title`-as-accessible-name is the **weakest mechanism** in the accname computation | [card §8](enhanced-card.md#naming--title-and-no-aria-label) |
| The landscape phone sheet **overflows the cap by 103px** | [card §4](enhanced-card.md#4-layout) |
| The **slide-down on dismiss exists in no code** — the defaulted number is also the unimplemented one | [card §6](enhanced-card.md#6-dismissal-drag-and-motion) |
| While a phone card is open, **no Google graphic is on screen** | [attribution §4](attribution-surface.md#4-placement-measured-and-the-phone-occlusion-accepted) |
| 35 of 41 books carry `pages` with **no recoverable provenance** — unclosable in principle | [attribution §7](attribution-surface.md#7-residuals) |
| The Google graphic's footprint is **assumed 144×26**, unmeasured | [attribution §5](attribution-surface.md#5-the-asset-vendored-not-hotlinked) |
| **No gate protects the graphic being served** — declined deliberately | [attribution §5](attribution-surface.md#5-the-asset-vendored-not-hotlinked) |
| Google's "no competing search services" clause is **read narrowly** — a judgement | [attribution §5](attribution-surface.md#5-the-asset-vendored-not-hotlinked) |
| The **`## About` insert is the riskiest write this project would own**; gate P2 is the only check that reaches it | [merge §4](metadata-merge.md#-about-why-the-body-and-what-it-costs) |

---

## One thing the map noticed and left as fog

Whether Google's `intitle:` / `inauthor:` operators help or hurt on a two-term
query. Left unticketed because nothing turns on it now that the search fallback
targets Open Library, and because it is **currently unmeasurable** — Google's
refusal is sticky and its result content is unverifiable from a script. Revisit
only if the search target moves back.
