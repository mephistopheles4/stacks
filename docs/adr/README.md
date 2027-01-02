# Architecture Decision Records

One file per decision: what this project decided, and why. **A page here says
only what holds now.** Numbers follow the order the decisions were made in.

Agents read what they find. One handed an old page follows a decision that no
longer holds, so an old page is edited or deleted, never marked. Git keeps the
history.

**Adding one.** A new decision earns a record when all three are true: it is
hard to reverse, it would be surprising to a reader without the context, and it
was a real trade-off with alternatives. If any is missing, it probably belongs
in a commit message, or in [`gates.md`](../gates.md) if it is about a gate.

## When a decision changes

- **Part of it changes:** edit the page so it says only what holds now, in the
  pull request that makes the change. Add a dated line on what changed and why
  under **How this was decided**.
- **It is replaced or reversed:** do all of this in one pull request.
  1. Write what holds now on the page that takes over, new or existing.
  2. Read the old page whole and search the repository for its number. Move
     whatever still holds, such as a reason, a control or an accepted risk.
  3. Have someone who didn't write the change compare the old page with its new
     home.
  4. Point every link to it at the new home. In a dated log or a dated
     research note, change only the address, to the page on GitHub at a commit
     that has it.
  5. Delete the page and its row in the table, and add its line to the
     [Deleted list](#deleted).

G58 (`adr-index`) fails on a page that says it was superseded, amended,
replaced or reversed. A dated line under **How this was decided** may say so.
It can't tell whether a page is true: that is what step 3 is for.

## Numbering

Take a number that no page here, no line of the Deleted list and no branch you
can see already holds, and **leave room rather than taking the lowest free
one**: other sessions are writing records on branches nobody has pushed yet,
and they are reaching for the same number you are. The two ways to get this
wrong do not cost the same. **A gap is free**: 0071 is missing, on purpose, and
stays missing. **A duplicate is silent** until G58 turns it red at merge, and
then it means renaming your file and every reference to it. So **check the
number again immediately before the branch merges**, not only when the record is
written: the last moment is the cheapest one to rename at. A deleted page's
number is never used again.

Add the record's row to the table below in the same change. A record with no row
is invisible here, and is red too.

## Deleted

These pages hold nothing now: follow the page named beside each. To read an old
one, or bring it back:

```sh
git log -p --diff-filter=D -- 'docs/adr/<number>-*'
git checkout <deleting commit>^ -- 'docs/adr/<number>-*'
```

One bullet a page, never a table row, because G58 reads every table row in this
file as a live record. The shape is number, colon, old title, new home, date:
`- NNNN: Old title. Now in [NNNN](./NNNN-slug.md). Deleted YYYY-MM-DD.`

- 0116: wrangler is a pinned devDependency, and the upload's environment is narrowed. Now in [0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md). Deleted 2026-12-28.
- 0140: Stay on Pages until the hostname switch is tried. Now in [0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md). Deleted 2026-12-28.
- 0131: The input budget is 6,000 estimated tokens, and memory is never dropped. Now in [0132](./0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md). Deleted 2026-12-28.

- 0108: G60 and G61 run after merge and at deploy, not on pull requests. Now in [0171](./0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md). The rule for runs on `main` is in [0023](./0023-ci-shape.md). Deleted 2026-12-28.
- 0040: `progress.md` is a spine; the log is one file per episode. Now in [0150](./0150-the-agent-docs-hold-what-holds-now.md). Deleted 2026-12-28.
- 0066: TypeScript 6.0.3, until 7.1 ships a stable programmatic API. Now in [0268](./0268-one-compiler-and-one-linter.md). Deleted 2026-12-28.
- 0077: `astro check` is the checker for `.astro`, and it runs inside `pnpm build`. Now in [0268](./0268-one-compiler-and-one-linter.md). Deleted 2026-12-28.
- 0078: A tool rewrites prose before it reaches GitHub. Now in [0115](./0115-the-repo-ships-no-posting-tool.md). Deleted 2026-12-28.
- 0145: New specs live on their issues, and the ones written before stay files. Now in [0220](./0220-a-spec-is-a-linear-document-on-its-issue.md). Deleted 2026-12-28.
- 0198: Long reference docs carry a generated table of contents. Now in [0254](./0254-doctoc-writes-the-tables-of-contents.md). Deleted 2026-12-28.
- 0215: A spec row carries no summary. Now in [0224](./0224-the-older-specs-fold-into-the-docs-that-say-what-holds-now.md). Deleted 2026-12-28.
- 0247: The table of contents script installs its own npm packages. Now in [0254](./0254-doctoc-writes-the-tables-of-contents.md). Deleted 2026-12-28.
- 0017: Every book stays inside its own case. Now in [0031](./0031-one-usable-width.md). Deleted 2026-12-28.
- 0038: O'Reilly is a fourth provider, consulted last, covers included. Now in [0147](./0147-oreilly-is-removed.md), [0047](./0047-the-contributor-set-is-the-id-keys.md) and [0013](./0013-cover-provenance-and-rehosting.md). Deleted 2026-12-28.
- 0016: Shadows are painted, not rasterised. Now in [0090](./0090-real-time-shadows-are-the-default.md), [0088](./0088-one-program-samples-the-shadow-map-in-two-draws.md) and [0032](./0032-shelf-settings-are-one-object.md). Deleted 2026-12-28.

- 0049: The card is a non-modal bottom sheet below one breakpoint, and focus never moves. Now in [0102](./0102-pickup-replaces-the-card.md). Deleted 2026-12-28.
- 0052: The enlarged cover is a real `<dialog>`, and the card is still not one. Now in [0138](./0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md). Deleted 2026-12-28.
- 0109: The held book is examined in 3D, in the dialog's place. Now in [0138](./0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md). Deleted 2026-12-28.
- 0185: Two fingers pan the room, and a touch is a pinch or a pan, decided once. Now in [0192](./0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md). Deleted 2026-12-28.
- 0188: One finger turns the room the other way from a mouse. Now in [0192](./0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md). Deleted 2026-12-28.

## The decisions

Two other files hold what these deliberately do not:

- [`../gates.md`](../gates.md) — which rule each gate protects, what it caught,
  and which rules are protected by nothing.
- [`../commands.md`](../commands.md#environment-findings) — the environment
  findings that only matter while working on it. Where the project is lives on
  the tracker (Linear, team `STACKS`), not in a file.

| # | Decision |
| --- | --- |
| [0001](./0001-vanilla-threejs.md) | Vanilla Three.js, not react-three-fiber |
| [0002](./0002-no-build-step.md) | No build step for `core` and `cli` |
| [0003](./0003-site-import-type-only.md) | The site may only `import type` from `@stacks/core` |
| [0004](./0004-fixtures-invented.md) | The fixture vault is entirely invented, and third-party material is committed only as a named exception |
| [0005](./0005-three-metadata-providers.md) | Three metadata providers, in a fixed order |
| [0006](./0006-spine-colour-binding-edge.md) | Spine colour is sampled from the cover's binding edge |
| [0007](./0007-fuzzy-book-matching.md) | Matching a book is fuzzy, not exact |
| [0008](./0008-book-geometry.md) | A book is a case wrapped round a page block, not one painted box |
| [0009](./0009-shelf-layout.md) | Books flow continuously and wrap, at real bookcase proportions |
| [0010](./0010-private-fails-closed.md) | `private:` fails closed, alone among the optional keys |
| [0011](./0011-frontmatter-ordering-and-updates.md) | What outranks `shelf_order`, and what `updateBook` will not touch |
| [0012](./0012-public-build-staging.md) | A public build ships exactly its own files |
| [0013](./0013-cover-provenance-and-rehosting.md) | Cover provenance comes from the bytes, and all of it is re-hosted knowingly |
| [0014](./0014-invariant-2-splits.md) | Invariant 2 splits: a public build may ship one allowlisted section |
| [0015](./0015-cover-texture-budget.md) | The shelf's covers are resized to 512px, under a per-cover cap and a total budget |
| [0018](./0018-bounded-cover-downloads.md) | Bounded cover downloads: the magic-byte allowlist matters more than the size cap |
| [0019](./0019-deploying-is-local.md) | Deploying is a local operation, and `deploy:site` publishes `main` |
| [0020](./0020-one-env-every-worktree.md) | One `.env` in the main checkout, read by every worktree — never copied |
| [0021](./0021-audible-via-libation.md) | Audible, through a Libation export |
| [0022](./0022-invariants-get-gates.md) | The invariants get gates, and the gates get a scoreboard |
| [0023](./0023-ci-shape.md) | CI: one required check named `gates`, on `pull_request` |
| [0024](./0024-decision-record-is-adrs.md) | The decision record is ADRs, and a page says only what holds now |
| [0025](./0025-history-not-rewritten.md) | The git history was checked by inspection, and not rewritten |
| [0026](./0026-constitution-is-gated-not-duplicated.md) | The constitution is AGENTS.md's invariants, gated rather than duplicated |
| [0027](./0027-deploy-check-reports-refusal.md) | The deploy's live check reports what it cannot verify, and is never routed around |
| [0028](./0028-one-inspector-for-the-public-build.md) | One inspector for the folder about to be published; `gate:public` and `deploy:site` are callers |
| [0029](./0029-placement-imports-the-case.md) | The shelf's placement arithmetic imports the case rather than being handed one |
| [0030](./0030-two-spawn-helpers-not-one.md) | Two spawn helpers, one of which refuses a shell — never one with a `shell` flag |
| [0031](./0031-one-usable-width.md) | One usable width, and a row never spends more than it |
| [0032](./0032-shelf-settings-are-one-object.md) | Everything the shelf looks like is one settings object |
| [0033](./0033-painters-follow-the-light.md) | The painters follow the light |
| [0034](./0034-bloom-behind-a-composer.md) | Bloom, behind a composer that costs the multisampling |
| [0035](./0035-books-is-a-settings-category.md) | `books` is a settings category, and the line is shape against shading |
| [0036](./0036-printed-faces-are-decals.md) | The printed faces are decals, not floats |
| [0037](./0037-ranking-does-not-reward-a-sparse-record.md) | Ranking scores brevity over the title alone, and breaks ties on completeness |
| [0039](./0039-a-book-after-a-year-gap-props-against-its-neighbour.md) | A book after a year gap leans across it, pivoting on its base |
| [0041](./0041-a-gate-has-a-number-and-a-name.md) | A gate has a number *and* a name, and the name is anchored to its spec |
| [0042](./0042-the-packer-runs-the-placer.md) | The packer runs the placer instead of estimating it |
| [0043](./0043-codeql-is-a-second-required-gate.md) | CodeQL is a second required gate, as a ruleset rule rather than a check name |
| [0044](./0044-precedence-is-a-table-not-a-judgement.md) | Precedence is a table of fixed provider orders, never a rule about the value |
| [0045](./0045-a-description-lives-in-the-note-body.md) | A provider's description lives in the note body, not in frontmatter |
| [0046](./0046-absent-only-holds-unconditionally.md) | Absent-only holds for every merge, so a merge change cannot rewrite a correct book |
| [0047](./0047-the-contributor-set-is-the-id-keys.md) | The contributor set *is* the set of id keys, and they are ids rather than URLs |
| [0048](./0048-google-attribution-is-a-vendored-page-element.md) | Google's attribution binds this site, and is discharged by a vendored page element |
| [0050](./0050-provider-marks-are-redrawn-monotone.md) | The provider marks are redrawn monotone glyphs, not the providers' artwork |
| [0051](./0051-the-staging-resize-chooses-its-encoder.md) | The staging resize chooses its encoder, and it is chosen per format |
| [0053](./0053-stryker-measures-eight-declared-scopes.md) | Stryker measures the declared scopes, pinned exactly, and its score gates nothing |
| [0054](./0054-a-check-is-a-gate-or-a-trend.md) | A check is a gate or a trend, and the taxonomy is binary |
| [0055](./0055-ci-writes-a-durable-record.md) | CI writes a durable record; the machine pulls it |
| [0056](./0056-the-constitution-is-agents-md.md) | The constitution is AGENTS.md, and CLAUDE.md imports it |
| [0057](./0057-the-pull-request-title-is-the-commit-subject.md) | The pull request title is the commit subject, so the convention lands there |
| [0058](./0058-the-trend-store-is-a-container.md) | The trend store is a pinned container the sync owns |
| [0059](./0059-the-sync-refuses-a-rewritten-record.md) | `trend:sync` refuses a rewritten record |
| [0060](./0060-the-deploy-reads-the-mirror-and-the-probe-never-moves-it.md) | The deploy reads what the last sync imported, and the probe never moves it |
| [0061](./0061-the-mutation-floor-refuses-deploy.md) | The mutation floor refuses `deploy:site`, and there is no override |
| [0062](./0062-the-dashboard-is-provisioned-from-the-repo.md) | The dashboard is provisioned from the repo, and the panel order is the artifact |
| [0063](./0063-the-pr-window-is-a-label-on-the-run.md) | The PR window is a label on the run, derived in CI |
| [0064](./0064-no-flag-skips-the-deploy-gates.md) | No flag skips the deploy gates |
| [0065](./0065-the-csp-is-generated-not-written.md) | The CSP is generated per page by Astro, and it names the beacon it cannot remove |
| [0067](./0067-the-counters-inputs-are-pinned-exact.md) | The counter's inputs are pinned exact, and its rule options are read back rather than copied |
| [0068](./0068-the-complexity-cap-only-falls.md) | The complexity cap only falls, and a record counted under another rule is refused |
| [0069](./0069-coverage-is-an-ingredient-not-a-goal.md) | Coverage is an ingredient, not a goal |
| [0070](./0070-the-type-checker-stays-off-until-the-compiler-is-hashed.md) | Stryker's type checker stays off until the compiler version is a hashed ingredient |
| [0072](./0072-a-clone-is-a-relation-between-two-places.md) | A clone is a relation between two places, so duplication is measured per scope *and* whole-tree |
| [0073](./0073-cognitive-complexity-is-published-beside-cyclomatic.md) | Cognitive complexity is published beside cyclomatic, never instead of it |
| [0074](./0074-prettier-formats-code-and-nothing-else.md) | Prettier formats code and nothing else, and two of its settings are load-bearing |
| [0075](./0075-the-markdown-fix-flag-is-allowlisted.md) | The Markdown fix flag is allowlisted, and the allowlist is measured rather than declared |
| [0076](./0076-the-linter-is-type-aware-and-pinned.md) | The linter is type-aware, and every input to its verdict is pinned exact |
| [0079](./0079-the-floors-stamp-is-compared-at-merge.md) | The floors stamp is compared at merge, and the hash stays one hash over the whole configuration |
| [0080](./0080-the-woodwork-is-rosewood-and-its-relief-is-drawn.md) | The woodwork is rosewood, its relief is drawn rather than photographed, and species and resolution are one choice |
| [0081](./0081-the-woodwork-sheet-is-a-menu-and-the-shelf-says-what-it-resolved.md) | The woodwork sheet is a menu, and the shelf states the configuration it resolved |
| [0082](./0082-zizmor-lints-the-workflows.md) | zizmor lints the workflows, run by pipx and pinned exact |
| [0083](./0083-hooks-arrive-with-pnpm-install.md) | Hooks arrive with `pnpm install`, and the gates stay the only contract |
| [0084](./0084-the-counting-stamp-is-behaviour-not-a-version.md) | The counting stamp is behaviour, not a version, and a sample is a tree |
| [0085](./0085-a-renovation-is-declared-and-the-window-may-survive.md) | A renovation is declared, it is due at merge, and the window may survive it |
| [0086](./0086-g29-slugs-with-github-slugger.md) | G29 slugs headings with `github-slugger`, not an imitation of it |
| [0088](./0088-one-program-samples-the-shadow-map-in-two-draws.md) | One program samples the shadow map, in two draws |
| [0090](./0090-real-time-shadows-are-the-default.md) | Real-time shadows are the default, and painted is the fallback |
| [0091](./0091-a-lost-context-falls-back-to-painted-shadows.md) | A lost context falls back to painted shadows, and the device remembers |
| [0092](./0092-the-fog-range-is-measured-in-framing-distances.md) | The fog range is measured in framing distances, not world units |
| [0093](./0093-open-library-isbn-lookups-ask-api-books-json.md) | Open Library ISBN lookups ask `/api/books.json` |
| [0094](./0094-a-title-search-takes-one-edition-in-the-reading-language.md) | A title search takes one edition, in the reading language |
| [0095](./0095-a-comment-carries-the-date-and-an-ignore-expires-in-30-days.md) | A comment carries the date, and an ignore expires in 30 days |
| [0100](./0100-the-thoughts-section-is-read-by-one-adapter-method.md) | The Thoughts section is read by one adapter method |
| [0101](./0101-thoughts-ship-as-plain-text-and-withhold-whole.md) | Thoughts ship as plain paragraphs, and anything hidden withholds the whole section |
| [0102](./0102-pickup-replaces-the-card.md) | Pickup replaces the card for every book |
| [0103](./0103-gsap-plays-the-pickup-motion.md) | GSAP plays the pickup motion, for fluency over a zero-byte option |
| [0104](./0104-tweakpane-tunes-the-pickup-behind-debug.md) | Tweakpane with essentials tunes the pickup, behind `?debug`, styled through placeholders and a lazy link |
| [0105](./0105-a-cover-has-a-shelf-tier-and-a-held-tier.md) | A cover has a shelf tier and a held tier |
| [0106](./0106-thoughts-ship-only-plain-prose.md) | Thoughts ship only plain prose; any other shape withholds the section |
| [0107](./0107-thoughts-are-read-by-a-commonmark-parser.md) | The Thoughts section is read by a CommonMark parser, and the allowlist applies to its tokens |
| [0110](./0110-node-24-is-the-floor.md) | Node 24 is the floor, and CI tests it alone |
| [0111](./0111-the-ratchet-asks-to-tighten-in-a-print.md) | The ratchet asks to tighten, in the deploy print and on the trend page |
| [0112](./0112-g26-pins-the-ranking-rule.md) | G26 pins the ranking rule, and its corpus is refreshed by splicing |
| [0113](./0113-a-google-volume-in-another-language-is-refused-whole.md) | A Google volume in another language is refused whole |
| [0115](./0115-the-repo-ships-no-posting-tool.md) | The repository ships no posting tool |
| [0117](./0117-survivors-are-matched-by-content-and-recorded-on-their-own-orphan-branch.md) | Survivors are matched by content and recorded on their own orphan branch |
| [0118](./0118-the-settings-diff-rides-in-debug.md) | The settings diff rides in `?debug=<json>`, and `?tune=` is retired |
| [0119](./0119-one-pane-for-every-debug-instrument.md) | One pane for every `?debug` instrument: a shell, and a view file and a model file per instrument |
| [0122](./0122-athanor-runs-the-suite-in-a-sealed-container.md) | athanor runs the suite in a container, from an image that holds the installed workspace |
| [0123](./0123-a-hook-holds-agents-to-athanor.md) | A hook holds agents to athanor, silent on failure, and no agent's run falls back to the host |
| [0126](./0126-the-duplication-backfill-is-a-committed-file.md) | The duplication backfill is a committed file under series names of its own, and a chart title may name a direction but never a verdict |
| [0127](./0127-the-ask-worker-is-the-sites-first-endpoint-and-its-first-outbound-flow.md) | The Ask the library Worker is the site's first endpoint, and carries the first outbound flow of reading content |
| [0128](./0128-the-csp-admits-turnstile-and-nothing-else.md) | The CSP admits Turnstile's origin in two directives, and nothing else for Turnstile |
| [0129](./0129-terraform-holds-the-sites-cloudflare-rules.md) | Terraform holds the site's Cloudflare rules, under `infra/` |
| [0130](./0130-the-page-remembers-two-exchanges-and-sends-them-in-the-user-message.md) | The page remembers two exchanges and sends them in the user message |
| [0132](./0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md) | The model searches the library with two tools, and the catalogue leaves the Ask prompt |
| [0133](./0133-the-ask-worker-runs-on-workers-paid-and-the-spend-limit-is-its-only-cap.md) | The Ask Worker runs on Workers Paid, and the gateway spend policy is its only hard cap |
| [0134](./0134-mutation-scoring-has-a-dated-exception-for-code-not-yet-measured.md) | Mutation scoring has a dated exception for code not yet measured (the Ask Worker and drawer) |
| [0135](./0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md) | The Turnstile widget is made and rotated by a script, outside Terraform |
| [0136](./0136-ask-the-library-runs-on-deepseek-v4-1-flash.md) | Ask the library runs on DeepSeek V4.1 Flash |
| [0137](./0137-a-picked-up-book-arrives-closed.md) | A picked-up book arrives closed, and the visitor opens it |
| [0138](./0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md) | The closed book in your hand turns, and no dialog holds it |
| [0139](./0139-optional-plausible-direct-to-plausible-io.md) | Plausible is optional, bundled from npm, and reports straight to plausible.io |
| [0146](./0146-the-notices-open-in-one-modal-over-the-shelf.md) | The attribution and privacy notices open in one modal over the shelf |
| [0147](./0147-oreilly-is-removed.md) | O'Reilly is removed as a metadata provider |
| [0148](./0148-stacks-has-a-threat-model-boundaries-first.md) | Stacks has a threat model, boundaries first |
| [0150](./0150-the-agent-docs-hold-what-holds-now.md) | The agent docs hold what holds now, and the history lives in `docs/log/` |
| [0151](./0151-the-open-book-reads-in-a-flat-layer.md) | The open book reads in a flat layer at rest, so iOS can scroll it |
| [0160](./0160-gltfpack-is-a-pinned-root-devdependency-run-through-node.md) | gltfpack is a pinned root devDependency, run through node (the room's pack step) |
| [0161](./0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md) | The room is committed baked, with a build record and fetchable inputs |
| [0162](./0162-the-rooms-directory-is-allowed-on-its-sources-file.md) | The rooms directory is allowed on its SOURCES.md, and G13 admits CC BY there |
| [0163](./0163-wasm-is-allowed-on-the-page-and-eval-is-confined-to-the-ktx2-worker.md) | WebAssembly is allowed on the page, and eval is confined to the KTX2 worker |
| [0164](./0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md) | The room is the default page, and the GLB carries its camera and lights (answers #602) |
| [0165](./0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md) | The fixture preview and the tunnel launcher carry a fixture build only, and the BrowserStack key stays out of every .env (answers #605) |
| [0170](./0170-private-is-the-only-control-on-a-wishlist-book.md) | `private` is the only control: a wishlist book publishes unless it is private |
| [0171](./0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md) | The smoke gate is replaced by a three-device BrowserStack check after merge (answers #618) |
| [0175](./0175-the-abandoned-books-leave-the-main-bookcase-for-one-of-their-own-in-the-room.md) | The abandoned books leave the main bookcase for one of their own in the room: two rows, spine out, the most recent kept (answers #604) |
| [0178](./0178-the-room-is-closed-by-its-own-wall-pieces-and-the-camera-comes-in-at-the-box.md) | The room is closed by its own wall pieces, and its opening view comes in along the line of sight (answers #620) |
| [0180](./0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md) | A theme is a room, and the visitor picks it from a fixed list: the id is checked before it is used, the pick is remembered, the picker is not built for a list of one (answers #606) |
| [0192](./0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md) | The room turns, pans and zooms with `OrbitControls` as it ships, about an anchor picked at the centre of the screen (answers #637) |
| [0193](./0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md) | The room is a cutaway: the camera may stand outside it, and its walls are drawn from the inside |
| [0196](./0196-issues-and-specs-live-on-linear.md) | Issues live on Linear, and pull requests stay on GitHub |
| [0201](./0201-the-word-caps-are-removed.md) | The word caps are removed: G71 and G72 are retired |
| [0205](./0205-a-cover-redirect-is-followed-only-to-its-own-host-or-archive-org.md) | A cover download is https only, and a redirect is followed by hand only to its own host or `archive.org` (STACKS-10) |
| [0208](./0208-a-published-cover-holds-only-listed-segments-and-chunks.md) | A published cover holds only listed segments and chunks: the stage re-encodes or refuses anything else, and G20 reads the same allowlist (STACKS-15) |
| [0212](./0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md) | `docs/progress.md` is retired: the tracker says what is open, and the environment findings live in `docs/commands.md` (STACKS-2) |
| [0220](./0220-a-spec-is-a-linear-document-on-its-issue.md) | A spec is a Linear document on its issue, approved by a comment that gives its last-edited time (STACKS-30) |
| [0224](./0224-the-older-specs-fold-into-the-docs-that-say-what-holds-now.md) | The older specs fold into the docs that say what holds now, and five parts get a document of numbered claims (STACKS-30) |
| [0227](./0227-consistency-is-a-defect-here-so-a-style-rule-may-block-a-merge.md) | Consistency is a defect here, so a style rule may block a merge (#229) |
| [0232](./0232-ask-the-library-runs-on-deepseek-v4-1-flash-1214.md) | Ask the library runs on DeepSeek V4.1 Flash 1214 |
| [0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md) | The site is a Workers static-assets Worker, and `cf` is the only Cloudflare CLI (owner decision) |
| [0238](./0238-deploy-identity-comes-from-env-and-ask-needs-a-zone.md) | Deploy identity comes from the environment: the site needs no zone and serves on `workers.dev` without one, and Ask needs one (owner decision) |
| [0243](./0243-the-local-binary-is-trusted-by-browserstacks-signature.md) | The Local binary is trusted by BrowserStack's signature, not by one build's hash (STACKS-3) |
| [0244](./0244-the-hand-run-phone-check-is-retired.md) | The hand-run phone check is retired (STACKS-3; owner decision) |
| [0251](./0251-the-scriptoriums-drawn-shapes-are-committed-as-data.md) | The scriptorium's drawn shapes are committed as data, one file G13 allows by name (STACKS-39) |
| [0254](./0254-doctoc-writes-the-tables-of-contents.md) | Long reference docs carry a table of contents, written by doctoc (STACKS-43) |
| [0258](./0258-a-hand-run-command-may-replace-a-cover.md) | A hand-run command may replace a cover, one yes at a time, and keeps the old file (STACKS-16; owner decision) |
| [0262](./0262-the-scriptorium-is-the-second-room.md) | The scriptorium is the second room: one baked texture a part, a lens of its own, and the picker at the bottom middle (STACKS-42) |
| [0263](./0263-a-phone-is-served-the-built-site.md) | A phone is served the built site, and the dev server stays on this machine (STACKS-46) |
| [0268](./0268-one-compiler-and-one-linter.md) | One compiler and one linter: TypeScript 7.1 and Oxlint (STACKS-49) |
| [0273](./0273-a-book-lists-the-formats-it-is-owned-in.md) | A book lists the formats it is owned in, and an import may add to that list (STACKS-50) |
| [0278](./0278-a-value-the-parser-cannot-read-is-still-the-owners.md) | A value the parser cannot read is still the owner's, and a note that cannot be edited whole is not edited (STACKS-61) |
| [0283](./0283-a-session-starts-the-browserstack-bridge.md) | A session starts the BrowserStack bridge itself, and the Windows program is trusted by its code signature (STACKS-64; owner decision) |
| [0293](./0293-a-rooms-lights-go-out-by-shares-of-the-baked-light.md) | A room's lights go out by shares of the baked light, added up and fetched on the first use of a switch (STACKS-59) |
| [0299](./0299-a-hardbacks-cloth-is-worked-out-at-build-time.md) | A hardback's cloth colour is worked out at build time, and never stored in a note (STACKS-71) |
| [0306](./0306-a-cut-off-night-is-finished-by-a-second-job.md) | A cut-off nightly mutation run is finished by a second job, on the same commit (STACKS-88) |
| [0312](./0312-a-night-with-nothing-new-is-skipped.md) | A scheduled night is skipped while `main` stands still, until the newest healthy full record is 36 hours old (STACKS-91) |
| [0318](./0318-renovate-moves-npm-packages-on-the-built-in-token.md) | Renovate moves the npm packages, on the token GitHub gives every run (STACKS-92, trial; owner decision) |
