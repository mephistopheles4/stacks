# AGENTS.md — Stacks (reading tracker + 3D library)

A local-first reading tracker where the notes vault IS the database. A CLI (`stacks`) writes book notes with structured frontmatter into an Obsidian vault; a static site (Astro + vanilla Three.js) renders the vault as a 3D bookshelf. Public builds expose covers, metadata and each book's `## Thoughts` section as plain text — never the rest of a note body.

## Start here

1. **The tracker** — Linear, team `STACKS`, project `stacks`, its backlog included — is the only answer to what is open, in flight or waiting on the owner. Read it first, always; no file here restates it ([ADR-0212](docs/adr/0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md)). Before you use it, read [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md), including whose text counts. Pull requests stay on GitHub, `mephistopheles4/stacks`; a bare `#N` is an older GitHub issue, never posted to.
2. **The spec of your change** — a Linear document on its issue ([how it is created, approved and whose counts](docs/agents/issue-tracker.md#specs)).
3. **The page for what you touch**, read before you change it:

| You are changing | Read |
| --- | --- |
| the adapter, a frontmatter key, or anything that writes a note | [`docs/vault-contract.md`](docs/vault-contract.md). A new key, or a new field for `enrich` to fill, must also join [every closed list](docs/spec/metadata-merge/02-design-patterns.md#a-new-field-has-to-be-let-in-at-every-door), and no gate catches every miss |
| the metadata merge, the picked-up book, the room, Ask the library or the site's notices | that part's document in [`docs/spec/`](docs/spec/README.md); bring it up to date in the same pull request |
| invariant 2, the publisher, the cover cap, or how a book is picked up | [`docs/spec/picked-up-book/02-design-patterns.md`](docs/spec/picked-up-book/02-design-patterns.md) |
| the renderer, the debug panel or `shelf-settings.ts` | [`docs/shelf-inspectors.md`](docs/shelf-inspectors.md): `?solo`, `?debug` and `?woodSeed`, and the rule that a control must not lie |
| a gate, or a rule one holds | [`docs/gates.md`](docs/gates.md), the scoreboard: what each gate protects, and what nothing protects yet. A new row also needs its register entry ([how](CONTRIBUTING.md#what-a-change-has-to-do)) |
| a deploy, a worktree, a mutation score, the trend store, a lint rule | that command's section in [`docs/commands.md`](docs/commands.md) |

**Whatever you change, look in the [index of decisions](docs/adr/README.md) for records that touch the area, and read those**, before you propose anything that contradicts one. Read [`CONTEXT.md`](CONTEXT.md) for the project's words. Read `docs/blockers.md` too, if it exists: it records gates that defeated three approaches.

Claude Code also loads [`CLAUDE.md`](CLAUDE.md), which imports this file. **Nothing project-normative lives there**: every other agent reads this file and must be missing nothing, so a rule that appears only in `CLAUDE.md` is in the wrong file. G37 (`agents-import`) fails on a copy of the sections the gates read.

## Invariants — never violate these

**This list is the project's constitution**, and each numbered rule is an
article. [`docs/gates.md`](docs/gates.md) scores every one of them as either
gated in CI or visibly not, and `gates/constitution-scoreboard.test.ts` (G19)
holds these two documents to each other — so adding an article here without
scoring it there is a red build, in both directions.

1. **The vault is the source of truth.** No parallel database. `library.json` is a build artifact, always regenerable, never hand-edited, gitignored.
2. **Note bodies are private.** `library.json` never carries body text, in any build — that part is absolute. A build ships body text from *one explicitly allowlisted section* of a note, `## Thoughts`, and nothing else: the adapter's `readPublicSection` reads that section alone, strips it to plain paragraphs and withholds the whole of it on any shape that is not plain prose ([ADR-0106](docs/adr/0106-thoughts-ship-only-plain-prose.md)), reading the body through a CommonMark parser with that allowlist over its tokens ([ADR-0107](docs/adr/0107-thoughts-are-read-by-a-commonmark-parser.md)), and the publisher writes it as `notes/<id>.json`, one file per book a public build would publish, in both of `publish()`'s modes, public and local. A plain `stacks build` without `--public` never runs the publisher and stages no notes. The adapter reads the whole body to find that section, and nothing else below the frontmatter block leaves the adapter or ships; see [the picked-up book's claims](docs/spec/picked-up-book/04-claims.md) and [ADR-0100](docs/adr/0100-the-thoughts-section-is-read-by-one-adapter-method.md). An allowlist and never a denylist, for the same reason `private:` fails closed.

   ⚠️ **That allowlist must never name `## About`.** The merge *writes* a note body now — a provider's description, through `insertBodySection` — while still never reading one. Writing and publishing are different halves, and the body was chosen over a frontmatter property precisely so that "never published" is structural: a body section is not a `BookRecord` field, so no build can carry it. An allowlist that later picked this section up would publish third-party marketing prose under the owner's name.
3. **Never crash on a bad note.** Malformed frontmatter → skip with a console warning listing the file. One bad file must not break `stacks build`.
4. **All vault access goes through the adapter.** No code outside `packages/core/src/adapters/` may read or write vault files directly. See "Vault adapter contract" below.
5. **Hand-edited notes are first-class.** The parser must tolerate extra frontmatter keys, reordered keys, and missing optional keys. Only `type: book` + `title` are required.

## Architecture

```text
packages/
  core/     # vault adapter interface + obsidian adapter, metadata fetchers, library.json builder
  cli/      # stacks CLI (commander), depends on core
  site/     # Astro site, vanilla Three.js island, reads library.json
  ask/      # the Ask the library Worker: answers questions at /api/chat from public build output
gates/      # the rules as tests: they read the tree, and belong to no package
infra/      # Terraform: the WAF rule, the AI Gateway (its spend cap is a gateway policy), the Health Check
fixtures/   # the invented vault that tests and gates build from
```

## Vault adapter contract

```ts
interface VaultAdapter {
  listBooks(): Promise<BookRecord[]>;          // parse all type:book notes
  unreadableNotes(): Promise<readonly string[]>; // paths of the book notes it cannot read
  writeBook(book: BookInput): Promise<string>; // create note, return path
  keysWithValues(sourcePath: string): Promise<ReadonlySet<string> | undefined>;
  updateBook(sourcePath: string, changes: FrontmatterChanges, options?: { preview?: boolean }): Promise<boolean>;
  addFormat(sourcePath: string, format: Format, options?: { preview?: boolean }): Promise<boolean>;
  insertBodySection(sourcePath: string, heading: string, text: string): Promise<boolean>;
  readPublicSection(sourcePath: string): Promise<readonly string[] | undefined>;
  bookExists(isbn: string, titleAuthor: string): Promise<boolean>;
  coverDir(): string;                          // where covers are cached
}
```

Each method's full promise is in [`docs/vault-contract.md`](docs/vault-contract.md#the-adapter-method-by-method). What a caller gets wrong without it:

- `writeBook` **creates and never overwrites**. `updateBook` **replaces** what is there, scalars only, and moves no other byte: never re-serialise the YAML.
- **A command that fills gaps asks `keysWithValues` first and leaves every key it names alone**, because a `BookRecord` cannot tell `pages: about 300` from no `pages` ([ADR-0278](docs/adr/0278-a-value-the-parser-cannot-read-is-still-the-owners.md)). `undefined` means the note cannot be edited safely.
- `insertBodySection` is **the only method that writes below the frontmatter**, only for a provider's description under `## About`, only when that heading is absent, and always disarmed and block-quoted.
- `readPublicSection` is **the only method that returns text from below the frontmatter**, and the publisher is its only caller.
- A refused body write or a withheld section warns naming the note, and never quotes the text.
- `ObsidianAdapter` is the only adapter. Do NOT build a second one, and do NOT add adapter config beyond its single constructor argument, the vault path.

## Frontmatter contract (do not change without updating this file)

Required: `type: book`, `title`. Optional: `author`, `isbn`, `status` (reading|read|abandoned|wishlist, default: read), `started`, `finished`, `rating` (1–5), `cover` (relative path), `cover_source` (open-library|google-books|apple-books|oreilly|unknown), `spine_color` (hex), `pages`, `binding` (hardback|paperback), `formats` (list of physical|hardback|paperback|audiobook|kindle|ebook), `face_out` (bool), `tags`, `shelf_order` (number), `private` (bool), `publisher`, `published` (verbatim), `subjects` (semicolon-separated, max 5), `google_volume_id`, `apple_track_id`, `openlibrary_olid`, `oreilly_ourn`.

This list is the contract, and `gates/frontmatter-contract.test.ts` (G8) holds it to the parser in both directions. What each key means, and why, is in [`docs/vault-contract.md`](docs/vault-contract.md#the-frontmatter-keys). The rules that publish, lose or falsify something when broken:

- **`private` fails closed, unlike every other key**: anything present that is not clearly a "no", an empty value included, means private. It is the only control on what publishes, wishlist books included ([ADR-0170](docs/adr/0170-private-is-the-only-control-on-a-wishlist-book.md)). ⚠️ Set after publishing, it takes the book off the next deployment only; earlier ones keep serving it until they are taken down.
- **`cover_source` says where the cover's bytes came from**, and is not a permission: every cover ships whatever it says. Never leave the old value under new bytes, and write `unknown` on a cover added by hand, or `covers --backfill` may record it as Apple's. A `spine_color` read from the old cover stays until you remove it: `enrich` fills only what is absent.
- **`published` is stored verbatim.** Never normalise it: undoing that means asking every provider again.
- **`subjects` is split on semicolons, never commas**, because provider categories contain commas. A single subject that holds a semicolon is dropped, not escaped.
- **`publisher` may be the owner's own words.** Never assume a provider supplied it.
- **The four contributor ids are ids, never URLs**, and the set present is the record of which providers matched. A well-formed wrong id passes the shape check. Nothing writes `oreilly_ourn` any more.
- **`binding` is declared or hashed, never inferred** from a cover, a page count or `formats`; absent does not mean hardback. **`formats` absent means nobody has said**, and an import adds to a shelved book's list only with `--add-formats`.
- **A book you are reading sorts ahead of every `shelf_order`**, numbered or not (`gates/shelf-order.test.ts`).

## Tech decisions

Each has its reason in the record or the file it names.

- **Vanilla Three.js, not react-three-fiber.** A plain Astro island, no React on the page.
- **One `THREE.Group` per book, not `InstancedMesh`** ([ADR-0008](docs/adr/0008-book-geometry.md)). ⚠️ The 200-book target is about 1600 objects and has never been measured: measure first, don't optimise blind.
- **Real-time shadows are the default, and only the bookcase reads the shadow map, as one mesh in 2 draws** ([ADR-0088](docs/adr/0088-one-program-samples-the-shadow-map-in-two-draws.md), [ADR-0090](docs/adr/0090-real-time-shadows-are-the-default.md)). Give every lit book part `withoutShadowFetch` (`packages/site/src/shelf/shadow-receivers.ts`), and no bookcase member a mesh of its own. ⚠️ With every book reading the map, a Pixel 10 Pro XL lost the WebGL context, and nobody knows why. This shape is the only one measured to survive, and no arithmetic says another would. The only check left is the device check's 60-second hold, on a Pixel 9, so **a green one does not prove the phone that failed is safe** ([ADR-0244](docs/adr/0244-the-hand-run-phone-check-is-retired.md)). Painted shading is the fallback after a lost context ([ADR-0091](docs/adr/0091-a-lost-context-falls-back-to-painted-shadows.md)).
- **A click picks the book up, it arrives closed, and the visitor opens it** ([ADR-0102](docs/adr/0102-pickup-replaces-the-card.md), [ADR-0137](docs/adr/0137-a-picked-up-book-arrives-closed.md)). Its pages are plain DOM, never in-canvas UI and never markup: every text node goes through `textContent`. GSAP (`gsap/gsap-core`) plays the motion ([ADR-0103](docs/adr/0103-gsap-plays-the-pickup-motion.md)).
- **The site may only `import type` from `@stacks/core`.** A value import drags `node:fs` and sharp into the browser bundle, and the shelf silently never boots. Runtime values the site shares live in a pure subpath that imports nothing: `@stacks/core/shelf-order`, `@stacks/core/subjects`, `@stacks/core/cloth`.
- **Site code layout: no logic in `.astro` files.** They hold markup, styles, and a `<script>` that imports and calls a `.ts` module — nothing more. Anything with a type or a branch lives in a `.ts` file, because the mutation and complexity counts read only those.
- **Metadata: Open Library, then Google Books, then Apple Books.** Google needs `GOOGLE_BOOKS_API_KEY`, or it answers 429 every time. Apple is asked about every book, and its cover is taken only when the one in hand is weak. There is no O'Reilly provider ([ADR-0147](docs/adr/0147-oreilly-is-removed.md)). The provider that described a book need not be the one its cover came from. Every successful API response is cached in `.cache/`, so tests and rebuilds don't ask again.
- TypeScript strict everywhere. Vitest. pnpm workspaces.

## What a change must pass

```sh
git add <new files>      # athanor leaves an untracked file out, and can pass without your new test
athanor run && athanor run build && athanor run lint && pnpm gate:public
pnpm lint:md && pnpm format:check && pnpm toc --dryrun
```

- **A change is done only when these pass, and you show the output.** Without athanor, run `pnpm test`, `pnpm build` and `pnpm lint`. CI runs them all as the one required check, `gates`. CodeQL must find no new alert at high or above, and the owner approves every pull request.
- **Never weaken a gate to make it pass.** Fix the cause. If the gate itself is wrong, change it in its own pull request and say why.
- **If a gate can't pass after 3 distinct approaches, stop**: write up what you tried in `docs/blockers.md`, commit it, and end the session rather than thrashing.
- **Tests make no live calls.** They use cached API fixtures, and G21 (`no-live-network`) fails a test that makes a request; `vi.stubGlobal` is the escape hatch.
- **No third-party copyrighted material in the repository, ever**: no real cover, blurb or note text. What `fixtures/` may hold is in [`fixtures/README.md`](fixtures/README.md), and the few files allowed elsewhere are in [`CONTRIBUTING.md`](CONTRIBUTING.md#never-under-any-circumstances).
- **A change to what the shelf or a room draws, or to how a finger or a tap works there, runs `pnpm check:devices` from its own branch** before its pull request is marked ready, without asking ([the recipe](docs/commands.md#by-hand-from-a-branch)). The pull request names the commit checked and gives each visit's result. A later commit that changes drawing or touch needs a new run, and a red one is fixed first. Nothing else needs a run. CI runs the same check after every merge, and a red there is a red `main`.

## Working rules for agents

- **Claim any issue you pick up before its first durable artifact exists**, a branch, a worktree or a document: the owner as its assignee, your own app as its delegate, and a claim comment ([the call](docs/agents/issue-tracker.md#conventions)). Reading, searching and triaging need no claim. **The assignee is an advisory, not a lock**: an assignment less than one hour old is presumed live, dated by its claim comment, because a Linear assignee carries no date. On finding a live one, take a different issue, or establish that whoever holds it has finished. Nothing needs unassigning when work is abandoned: the hour expires the claim. ⚠️ **Your own account on an issue is not permission**, however old the claim. Every session here signs in as the same user, so establish outside the tracker, from your lead or the owner if need be, whether another session holds it. This rule is [not gated, deliberately](docs/gates.md#not-gated-deliberately).
- **Commit at every green gate, one change to a commit, with a one-paragraph summary.** The subject is conventional and the body is that paragraph — `<type>(<scope>): <subject>`, type from `build chore ci docs feat fix perf refactor revert style test`, scope optional and from `core cli site gates docs ci`. `gates/pr-conventions.test.ts` (G55) parses both lists out of that sentence, so editing either moves the checker or turns the build red.
- **Put the same subject and paragraph on the pull request, and treat that copy as the real one.** This repo squash-merges with `PR_TITLE`/`PR_BODY`, so the title is the subject that reaches `main` ([ADR-0057](docs/adr/0057-the-pull-request-title-is-the-commit-subject.md)). Start the body from [`.github/pull_request_template.md`](.github/pull_request_template.md) and keep its two questions. G55 reads the title and body; nothing checks the local subject or the branch name.
- **A branch is `<type>/<issue>-<slug>`**, such as `fix/273-gates-in-the-dry-run`: lowercase `a-z`, `0-9` and single hyphens, none leading or trailing ([Conventional Branch](https://conventionalbranch.org/)). Dots are allowed only in a `release/` description, such as `release/v1.2.0`, never doubled, leading, trailing or beside a hyphen. Four prefixes are this repo's own: `docs/`, and `research/`, `prototype/` and `experiment/` for a branch that never becomes a commit. `scripts/worktree.ts` accepts more than this and is not the contract. A branch the harness named (`claude/…`) breaks no rule.
- **Update `docs/gates.md` in the same commit as the gate it scores.**
- **Record a decision the docs leave open in the same commit**, when it is hard to reverse, surprising without context, and a real trade-off.
- **A visual change is reviewed from a screenshot**: one from the device check's run on its branch, or one taken by hand into `artifacts/`.
- **After changing a heading in a doc that has [a table of contents](docs/commands.md#pnpm-toc--the-tables-of-contents), run `pnpm toc`.**
- **Prefer zero-dep solutions for small utilities.**
- Before you rule on anything security, read [`docs/threat-model.md`](docs/threat-model.md), boundaries first. Data loss in a vault with no attacker is no class there, and its gates (G1, G3, G4, G32, the staging-folder rule) stay. Loosening them, adding or widening a class, or changing the scope needs a new spec the owner approves.

## Commands

`gates/commands.test.ts` (G14) holds both lists below to `package.json` and the CLI in both directions: adding a script or a CLI command without documenting it here is a red build. How each works, and what it refuses, is in [`docs/commands.md`](docs/commands.md).

```sh
pnpm install
pnpm prepare             # husky, run for you by `pnpm install` — installs .husky/ as the hooks path
pnpm typecheck           # tsc --noEmit across every .ts in the repo
pnpm lint                # G46: the tuned type-checked rule set over every .ts
                         #   file, tests included   (`pnpm exec oxlint --fix` repairs about a quarter)
pnpm test                # vitest: packages/**/src and gates/
pnpm format              # Prettier over code — Markdown and fixtures/ excluded
pnpm format:check        # the same check, reporting instead of writing (.astro reaches neither)
pnpm build               # typecheck, then the .astro check (G50), then astro build
pnpm dev                 # site dev server
pnpm dev:watch           # site + rebuild on every vault change
pnpm lint:md             # the Markdown gate: the narrow rule set over tracked docs
pnpm lint:md:fix         # the same, applying the seven fixes measured safe here
pnpm toc                 # rewrite the docs' tables of contents   (--dryrun reports instead, as CI does)
pnpm stacks <cmd>        # run the CLI from source
pnpm worktree <branch>   # a second checkout, cut from origin/main and installed
pnpm fixtures:50         # regenerate the 50-book fixture vault   (--books N for vault-N)
pnpm check:devices       # the fixture build on three real devices, in BrowserStack
                         #   (--dist <fixture build> --out <folder>; by hand before a shelf change is ready, in CI after merge)
pnpm gate:public         # the public build leaks nothing
pnpm deploy:site         # gates, then build from the real vault, then publish
pnpm deploy:ask          # the Ask the library Worker: main only   (--dry-run, --ai-off, --ai-on, --gateway <id>)
pnpm preview:fixture     # the fixture site on a named preview of the site Worker   (--probe, --control, --delete)
pnpm evals:ask           # the Ask the library evals, live, straight to Workers AI   (--site <dir>, --out <dir>)
pnpm ask:status          # the Worker's daily totals, from Workers Logs   (--record, --day <date>)
pnpm turnstile           # the Ask widget: create it once, rotate its secret later; the owner runs it, never an agent   (--create, --sync, --dry-run)
pnpm duplication:report  # jscpd over the ten scopes and the whole tree, as a table   (--history)
pnpm mutation:run        # Stryker over the ten declared scopes — minutes, not seconds
pnpm mutation:score      # that run's report, scored per declared scope   (--markdown)
pnpm mutation:stamp      # re-derive `stryker.floors.json`'s configHash — G56's remedy   (--check)
pnpm metrics:emit        # one run's trend series, as the OpenMetrics text CI commits
pnpm metrics:commit      # put that record on the orphan `metrics` branch
pnpm trend:sync          # pull that record into the local store, put the page up, and ask the live site what it serves
```

**`pnpm deploy:site` prints the trend record, runs its gates, and builds from the real vault last**, because `gate:public` stages a *fixture* vault into `packages/site/public/`: run it after the real build and you publish eight invented books. It then re-checks the actual `dist/`. It publishes `main` and refuses any other branch, unless the owner asks for `--any-branch` by name. It also refuses a stale trend record, and no flag clears that one. `--dry-run` stops before the upload; `--check-only` builds and uploads nothing, and asks the live site which build it is serving.

**Run the suite through `athanor run`** — `test`, `typecheck`, `lint` and `build` — rather than `pnpm` on the host, so parallel sessions never meet in the file system or on a port ([how](docs/commands.md#athanor-run--the-suite-in-a-linux-container)). It is a default where it is installed and **not a gate**: without it, run the same commands with `pnpm` and lose nothing. In a Claude Code session a hook refuses the host form while athanor works; every other agent follows the same order unheld. When athanor can't run it, **an agent's run doesn't move to the host**. With Docker down, start Docker; if it won't start, push and leave the run to CI. After exit 124 (time) or 137 (memory), run a smaller part, or raise `timeoutMinutes` or `memory` under `athanor` in the root `package.json` and say so. After 125, do what athanor's message says; if that doesn't help, leave the run to CI.

**Agents run only scoped mutation runs**, through athanor by [the recipe](docs/commands.md#a-scoped-run-through-athanor--the-only-mutation-run-for-an-agent), with the report in `artifacts/stryker/scoped/` and never in `current/`. A full `pnpm mutation:run` is refused to an agent everywhere; a full report comes from the `mutation-report-<run id>` artifact of the latest scheduled `metrics.yml` run whose `nightly` job ran, or from the owner ([ADR-0123](docs/adr/0123-a-hook-holds-agents-to-athanor.md)).

CLI commands — `pnpm stacks <cmd>`:

```text
add       fetch metadata and a cover, then write a note into the vault
build     parse the vault into library.json   (--public, --watch)
status    quick stats: books this year, in progress, covers still missing
covers    report where each cover came from, or record it   (--backfill)
          swap small covers for bigger ones, asking about each   (--bigger, --undo <title>)
enrich    fill missing metadata on notes that already exist, never overwriting
          (a whole-vault network pass — run it twice:
          docs/spec/metadata-merge/02-design-patterns.md says why)
order     show the shelf order, or renumber it with gaps   (--renumber)
import    import a library export into the vault   (audible)
          add its format to books already shelved   (--add-formats)
```

## Agent skills

Configuration for the optional [engineering skills](https://github.com/mattpocock/skills). **Nothing here is required to work on this repo**: a contributor with none of them installed must be able to pass every gate ([`CONTRIBUTING.md`](CONTRIBUTING.md)).

- **Issue tracker:** Linear, as under [Start here](#start-here).
- **Triage labels:** `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`, each label string equal to its name ([meanings](docs/agents/issue-tracker.md#triage-labels)).
- **Domain docs:** single-context, one vocabulary for all four packages. A term a gate enforces is in the Frontmatter contract above; every other term is in [`CONTEXT.md`](CONTEXT.md), which links what a gate holds rather than restating it ([ADR-0026](docs/adr/0026-constitution-is-gated-not-duplicated.md)). Use the project's term for a concept; one in neither place is either invented language or a gap to note.

Where a new note belongs:

| It is… | It goes to |
| --- | --- |
| a decision — hard to reverse, surprising without context, a real trade-off | a new record in [`docs/adr/`](docs/adr/), numbered by the rule in its README. Three sentences can be enough |
| a lesson about a gate — what it caught, why it was vacuous | [`docs/gates.md`](docs/gates.md) |
| an investigation | `docs/log/<date>-<slug>.md`; nothing indexes it |
| where the project is — what is open, in flight or waiting | the tracker |
| a fact about the environment it runs in | [`docs/commands.md`](docs/commands.md#environment-findings) |
| none of those | a commit message |

A record says only what holds now: a change edits it in place, and a replaced one is deleted once what still holds has moved ([how](docs/adr/README.md#when-a-decision-changes)). If your output contradicts an existing record, surface it (*"Contradicts ADR-0013 on re-hosting cover art, but worth reopening because…"*) rather than silently overriding it, and tell your lead or the owner before you build on it.
