# AGENTS.md — Stacks (reading tracker + 3D library)

## What this project is

A local-first reading tracker where the notes vault IS the database. A CLI (`stacks`) writes book notes with structured frontmatter into an Obsidian vault; a static site (Astro + vanilla Three.js) renders the vault as a 3D bookshelf. Public builds expose covers, metadata and each book's `## Thoughts` section as plain text — never the rest of a note body.

## Start here — orientation for a cold session

1. **The tracker** — Linear, team `STACKS`, its backlog included — is the only
   answer to what is open, in flight or waiting on the owner. Read it first,
   always; no file in this repository restates it
   ([ADR-0212](docs/adr/0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md)).
   Past investigations live one per file in `docs/log/`, dated by name.
2. `docs/plan.md` — the approved execution plan, rules of engagement, fixture spec.
3. `docs/library-brief.md` — full product spec. Read before starting any phase.
4. `docs/gates.md` — the invariant scoreboard: which rule each gate protects, and
   which rules are still protected by nothing.
5. `docs/spec/picked-up-book/02-design-patterns.md` — how a note's `## Thoughts`
   reaches the page and how a book is picked up; read it before changing
   invariant 2, the publisher, or the cover cap.
6. **The spec of your change** — a Linear document on its issue
   ([how it is created, approved and whose counts](docs/agents/issue-tracker.md#specs)).
   [`docs/spec/README.md`](docs/spec/README.md) lists the documents that say how
   five parts work now: the metadata merge, the picked-up book, the room, Ask the
   library and the site's notices. Read a part's before you change it, and bring
   it up to date in the same pull request.
7. `docs/blockers.md` — only if it exists; records gates that defeated 3 approaches.

Claude Code sessions also load [`CLAUDE.md`](CLAUDE.md), which imports this file
and adds harness-specific notes. **Nothing project-normative lives there** — if a
rule appears only in `CLAUDE.md`, it is in the wrong file, and G37 fails. Every
other agent reads this file and is missing nothing.

Update `docs/gates.md` in the same commit as the gate it scores. A new
investigation goes to `docs/log/<date>-<slug>.md`, and nothing indexes it.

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
4. **All vault access goes through the adapter.** No code outside `packages/core/src/adapters/` may read or write vault files directly. See "Vault adapter" below.
5. **Hand-edited notes are first-class.** The parser must tolerate extra frontmatter keys, reordered keys, and missing optional keys. Only `type: book` + `title` are required.

## Architecture

```text
packages/
  core/     # vault adapter interface + obsidian adapter, metadata fetchers, library.json builder
  cli/      # stacks CLI (commander), depends on core
  site/     # Astro site, vanilla Three.js island, reads library.json
  ask/      # the Ask the library Worker: answers questions at /api/chat from public build output
infra/      # Terraform: the WAF rule, the AI Gateway (its spend cap is a gateway policy), the Health Check
fixtures/
  vault/    # ~10 seed books: 2 missing covers, 1 malformed, 1 audiobook
docs/
  library-brief.md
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

- `unreadableNotes` is for the duplicate check: `stacks add` and `stacks import` stop at a note it can't read, name it and add nothing. `add --force` skips the check.
- `writeBook` **creates**; it never overwrites. A colliding filename gains a numeric suffix.
- `keysWithValues` names the frontmatter keys that hold a value, whether or not the parser can read it. **A command that fills gaps asks it first and leaves every key it names alone**, because a `BookRecord` cannot tell `pages: about 300` from no `pages`. An empty value (`pages:`, `""`, `~`) is not named, so it is still filled. `undefined` means the note cannot be edited safely ([ADR-0278](docs/adr/0278-a-value-the-parser-cannot-read-is-still-the-owners.md)).
- `updateBook` sets frontmatter keys on an existing note by editing the values alone: key order, quoting, comments, line endings, a byte order mark and the note body all survive byte for byte. Scalars only; a key whose value is a list is left alone. Re-serialising the YAML would reformat files the owner edits by hand. It returns `false`, with a warning naming the note and nothing written, for a note that is not UTF-8 or an edit that would not read back as asked; with `preview` it only says whether it would write.
- `addFormat` adds one item to a note's `formats` list and moves no other byte. It is the only method that adds to an existing list. It starts the list when the key is absent, and writes into a list on one line or in `- ` lines. Any other shape, a list with a comment among its items, or a note that is not UTF-8 is refused with a warning naming the note. It returns whether it wrote, and with `preview` whether it would have ([ADR-0273](docs/adr/0273-a-book-lists-the-formats-it-is-owned-in.md)).
- `insertBodySection` is **the only method that writes below the frontmatter**, and it exists for one thing: the provider description the merge stores under `## About`. It writes **only when the heading is absent** — absent-only applied to a section, which is also what makes a whole `enrich` pass idempotent — placing it above `## Notes` so a provider's prose never lands under the owner's own. Everything else in the file survives byte for byte, `updateBook`'s promise extended to the half it never touched. **The text it writes is disarmed**: every line ending becomes LF, `<`, `>` and `%%` are written as entities, every run of three or more backticks or tildes, every `$`, every `[^`, the `[` of every `![` and a `[` that opens a line become character references, and every line that would read as a heading, behind list markers too, and every setext underline, gains a backslash first; each line rule reads a line at any indent. So a provider's prose can never open a `## Thoughts` section of its own, carry `## Notes` out of one, embed an image, or land a live comment or HTML block. **And it is written as a block quote**, every line behind `> `, so if its heading is ever demoted or deleted the quote withholds the owner's Thoughts rather than shipping in them. **Five writes are refused**, each with a warning naming the note and never quoting the text: a note that is not UTF-8; a note holding a line ending other than LF or CRLF, tested before any parse; a text over 8,000 code points as it lands, disarmed, quoted and joined with the note's line ending; one that would leave the note body over the extractor's 20,000-code-point cap; and one whose parse fails, which covers `micromark`'s development build and a parse that disagrees with the text on where `## Notes` is, so it costs only that book. It returns whether it wrote, and takes the vault-relative path a `BookRecord` carries or the absolute one `writeBook` returns.
- `readPublicSection` is **the only method that returns text from below the frontmatter**, as `insertBodySection` is the only one that writes there. It is also the only reader of a note's Thoughts. It returns a note's `## Thoughts` section as plain-text paragraphs, or `undefined` when there is none or it is withheld — any shape but plain prose withholds it ([ADR-0106](docs/adr/0106-thoughts-ship-only-plain-prose.md)), judged on a CommonMark parser's tokens with hand rules where Obsidian departs from it and for characters that draw as nothing ([ADR-0107](docs/adr/0107-thoughts-are-read-by-a-commonmark-parser.md)), and it never returns the body — and the publisher is its only caller. A withheld section warns naming the note and never quoting it. See [ADR-0100](docs/adr/0100-the-thoughts-section-is-read-by-one-adapter-method.md) and [ADR-0101](docs/adr/0101-thoughts-ship-as-plain-text-and-withhold-whole.md).
- v1 ships `ObsidianAdapter` only (YAML frontmatter, `[[wikilinks]]`, `Library/` folder).
- Do NOT build a second adapter. Do NOT add adapter config plumbing beyond a single constructor arg (vault path). The interface exists so a Logseq/Anytype adapter is possible later, not to be a framework.

## Frontmatter contract (do not change without updating this file)

Required: `type: book`, `title`. Optional: `author`, `isbn`, `status` (reading|read|abandoned|wishlist, default: read), `started`, `finished`, `rating` (1–5), `cover` (relative path), `cover_source` (open-library|google-books|apple-books|oreilly|unknown), `spine_color` (hex), `pages`, `binding` (hardback|paperback), `formats` (list of physical|hardback|paperback|audiobook|kindle|ebook), `face_out` (bool), `tags`, `shelf_order` (number), `private` (bool), `publisher`, `published` (verbatim), `subjects` (semicolon-separated, max 5), `google_volume_id`, `apple_track_id`, `openlibrary_olid`, `oreilly_ourn`.

This list is the contract, and `gates/frontmatter-contract.test.ts` holds it to
the parser in both directions. The paragraphs below are commentary — adding a
key there and not here is exactly the drift that gate exists to catch.

`author` may be a list, which reads as one line with commas between the names.

`face_out` forces the book cover-forward on the shelf, or forces it not to. Unset means decide from `status` — a book you're reading stands face-out on its own.

`shelf_order` places a book by hand, lowest first. Books carrying one come before every book without one, so a few favourites can be pinned without numbering the whole shelf. Unset means the default order: newest finished first.

`private: true` keeps a book out of every public build. It still appears in a local build and on your own machine — private means "not published", not "hidden from you". **It is the only control**: a wishlist book not private publishes ([ADR-0170](docs/adr/0170-private-is-the-only-control-on-a-wishlist-book.md)). ⚠️ **Marking a book private after it was published takes it off the next deployment only**: every earlier site Worker version and Pages deployment keeps its cover and held copy at its own address until it is taken down, and the Pages project's production deployment, frozen at the last Pages deploy, can only go with the project (`docs/commands.md`).

**It fails closed, unlike every other key.** Anything present that is not clearly a "no", an empty value included, means private, because `private: yes` is a *string* under YAML 1.2 and a strict boolean check would drop it and publish the book. Wrongly private is a missing spine you notice in a second; wrongly public is someone's reading on a URL that may already have been shared or crawled. Only one of those is undoable.

`binding` is the one thing about a book's shape **no provider knows**: no cached
response carries it, and Google and Apple have no field for it at all. So it is
declared or it is invented, never looked up, and inference from cover aspect or
page count is struck permanently ([#52](https://github.com/mephistopheles4/stacks/issues/52)).

**Absent does not mean hardback.** It routes to a stable per-book hash, so no
missing key can flatten the shelf into one format — the fail-closed property met
by structure rather than by care, since there is no default value to fall into.
Binding moves the board and the binder's square *together* (a paperback is not a
hardback with the overhang removed) and biases the height band, which is the tell
that actually reads at shelf distance. `books.paperbackRatio` dials the mixture.

`formats` lists the formats a book is owned in, and the picked-up book shows it to
visitors as one line. A single value reads as a list of one, and a value outside
the set is dropped. **Absent means nobody has said**, so nothing is shown: neither
the `audiobook` tag nor `binding` stands in for it. It never sets the shape on the
shelf, and one note is one spine however many formats it lists. An import adds to
the list of a book already shelved only with `--add-formats`; without it, it
reports what it would add
([ADR-0273](docs/adr/0273-a-book-lists-the-formats-it-is-owned-in.md)).

`cover_source` records which provider a cover's bytes came from, taken from the URL that was actually downloaded. **It is provenance, not permission** — no build reads this key: `publish.ts` never looks at it and every cover ships whatever its source, Apple's included. What it buys is precision if a provider ever asks for its art down — that provider's covers, not all of them; see `packages/core/src/covers/cover-source.ts` and [ADR-0038](docs/adr/0038-oreilly-is-a-fourth-provider.md). **Absent and `unknown` are different**: absent means nobody looked (every cover cached before this key existed), `unknown` means somebody looked and did not recognise the host. `unknown` also marks a `covers --bigger` swap in progress or cut off ([ADR-0258](docs/adr/0258-a-hand-run-command-may-replace-a-cover.md)). An unrecognised value is dropped at parse time rather than kept, because a typo must not read as a permission. **A cover dropped in by hand is `unknown` too** — there is no `local`, because the honest reading of that value is *"somebody looked and did not recognise the host"*, which is exactly what a file from outside the providers is. ⚠️ **Write `cover_source: unknown` by hand on a cover you add by hand**: `stacks covers --backfill` infers an absent value from the image and guesses anything 700px or wider as `apple-books`, so an O'Reilly cover saved at 1200px would be recorded as Apple's. What must never survive is the *old* value: swapping the bytes under a note that still says `apple-books` is the one way this key can state something false, and it is the only failure here nothing would notice.

`publisher`, `published` and `subjects` come from the merge revision, and each
carries a rule worth knowing. **`published` is stored verbatim** — `2008` from
Open Library and `2027-02-25T00:00:00Z` from O'Reilly are both valid values,
because normalising at write time was the one irreversible option and undoing it
means re-asking every provider; the card renders the first four-digit run.
**`subjects` is semicolon-separated, never comma-separated**, capped at five:
provider categories contain commas natively — Apple's `Health, Mind & Body` is in
this repo's own G26 corpus — so a comma split would invent a genre nobody said,
and a value containing the separator is dropped rather than escaped.
⚠️ **`publisher` is mixed-provenance**: many notes carry a hand-written value and
absent-only leaves each one alone, so nothing downstream may assume a provider
supplied it.

`google_volume_id`, `apple_track_id`, `openlibrary_olid` and `oreilly_ourn` are
the **contributor ids**, and the set of them present *is* the record of which
providers matched this book — there is no `contributors:` list and no winner key,
because a list would be derivable from these. **Ids, never URLs**: a provider URL
lands in an `href`, where the card's `textContent` rule protects nothing, and
with an opaque id the worst a corrupted value can do is 404. Each is
shape-checked at parse and **dropped on mismatch**, `cover_source`'s rule for an
opaque value — ⚠️ **a typo guard and explicitly not a correctness guarantee**,
since a well-formed wrong id passes and always will. Each key names its
provider's own field, and for O'Reilly that is the guard rather than a
convention: `ourn` is not `archive_id`, and a key called `oreilly_id` would
invite pasting the identifier this file already documents as a trap.
**`oreilly_ourn` is recorded although it can never be linked** — its URL 403s
whether the book exists or not — because an O'Reilly early release is the one
book no other provider matches, and recording only linkable providers would leave
it with no provenance at all. ⚠️ **No provider writes it any more**: O'Reilly was removed ([ADR-0147](docs/adr/0147-oreilly-is-removed.md)), so the key survives on older notes only.

**A book you are reading comes ahead of all of that**, numbered or not. `stacks order --renumber` numbers every shelved book, so a rule that only applied to unnumbered books would stop applying after one run and the next book you picked up would sort behind every pin. Pinned by `gates/shelf-order.test.ts`.

## Tech decisions (made — don't relitigate)

- **Vanilla Three.js, not react-three-fiber.** Plain Astro island, no React on the page.
- **One `THREE.Group` per book, not `InstancedMesh`.** `buildBook` in `packages/site/src/shelf/scene.ts` builds each book as a case of single-material parts round a page block, and nothing on the shelf is instanced. Instancing was rejected because per-book covers would force a texture atlas, and the parts keep that rejection for the same reason ([ADR-0008](docs/adr/0008-book-geometry.md)). ⚠️ **The measurement it deferred has not been taken**: the brief's 200-book target is ~1200 objects, not ~200, so measure first and don't optimize blind. The one recorded live lead for instancing is the head cap, per-instance colour collapsing its ~20 draws to 1, and it is written up beside that mesh in `scene.ts`.
- **Real-time shadows are the default, and one program reads the map: the bookcase's, in 2 draws at every library size.** Every book part compiles with no shadow fetch (`withoutShadowFetch` in `packages/site/src/shelf/shadow-receivers.ts`) and the woodwork is one mesh. On the Pixel 10 Pro XL every book reading the map loses the WebGL context and this shape survives, and **what kills it is not known** — a count of sampling draws does not predict it — so a book that reads the map again, or a bookcase member with a mesh of its own, leaves the one configuration measured to survive, and no arithmetic says it holds: the device check's 60-second hold on a Pixel 9 after merge is the only check left ([ADR-0244](docs/adr/0244-the-hand-run-phone-check-is-retired.md), [ADR-0088](docs/adr/0088-one-program-samples-the-shadow-map-in-two-draws.md), [ADR-0090](docs/adr/0090-real-time-shadows-are-the-default.md)). Painted shading is the fallback a device takes after a lost context ([ADR-0091](docs/adr/0091-a-lost-context-falls-back-to-painted-shadows.md)).
- **A click picks the book up, it arrives closed, and the visitor opens it; the card overlay retired** ([ADR-0102](docs/adr/0102-pickup-replaces-the-card.md), [ADR-0137](docs/adr/0137-a-picked-up-book-arrives-closed.md)). The card's lines moved onto the held book's pages, which are plain DOM placed in the scene by three's `CSS3DRenderer` while the book moves and **in a flat layer at rest** ([ADR-0151](docs/adr/0151-the-open-book-reads-in-a-flat-layer.md)) — never in-canvas UI, and never markup: every text node goes through `textContent`. GSAP (`gsap/gsap-core`) plays the motion, stepped from the shelf's own frame ([ADR-0103](docs/adr/0103-gsap-plays-the-pickup-motion.md)).
- **The site may only `import type` from `@stacks/core`.** The package root
  re-exports the adapter, sharp and the metadata layer, so a *value* import
  drags `node:fs` and sharp into the browser bundle and the shelf silently never
  boots. Runtime values shared with the site live in a pure subpath —
  `@stacks/core/shelf-order` — that imports nothing.
- **Site code layout: no logic in `.astro` files.** They hold markup, styles, and
  a `<script>` that imports and calls a `.ts` module — nothing more. `.astro`
  frontmatter **is** typechecked, by TypeScript inside `pnpm build` (G50,
  `astro-types`); the rule stands on a different footing. **Logic in an `.astro`
  file is counted by nothing**: all ten globs in `stryker.scopes.json` end
  `*.ts` and the complexity populations are those same globs, so a function
  there earns no mutation score and no complexity series. Anything with a type
  or a branch lives in a `.ts` file, where the counters can see it.
- Metadata: **three providers, in this order** — Open Library first, Google Books as the fallback (needs `GOOGLE_BOOKS_API_KEY`; unauthenticated requests share one exhausted quota and 429 every time), and Apple Books consulted *only* for cover art, because its artwork is ~800x1200 against Google's ~128px. Cache all API responses in `.cache/` so tests and rebuilds don't re-hit APIs.
- **There is no O'Reilly provider** ([ADR-0147](docs/adr/0147-oreilly-is-removed.md)). `oreilly_ourn` and `cover_source: oreilly` stay as provenance on older notes; no provider writes them.
- **Which provider answered and which provider's bytes you kept are different questions.** The metadata layer completes one provider's record from another's, so a book's `source` need not be where its cover came from. `cover_source` is derived from the URL actually downloaded, and its rules are in the Frontmatter contract.
- TypeScript strict everywhere. Vitest. pnpm workspaces.

## Phase gates — a phase is DONE only when its gate passes

Every phase: `pnpm test && pnpm build` green, plus:

- **Phase 0 (scaffold):** `pnpm stacks --help` prints commands; site dev server renders empty shelf; fixtures vault committed.
- **Phase 1 (data layer):** `pnpm stacks build` on fixtures produces valid library.json with exactly the well-formed books; malformed fixture logged + skipped; tests cover ISBN hit / fuzzy title / API miss / malformed frontmatter (use cached API fixtures, no live calls in tests — gated by G21 (`no-live-network`), which records
  any request the suite makes and fails the test that made it; `vi.stubGlobal`
  is the escape hatch).
- **Phase 2 (shelf):** `pnpm check:devices`, which CI runs after merge, loads the 50-book fixture build on a real Pixel, a real iPhone and Windows Chrome in BrowserStack, and opens the scriptorium too on the two phones: the room each address asks for is drawn, the shelf reports ready, a click picks a book up with `location.href` unchanged, 60 seconds held on the Pixel, and ten on the other two, lose no WebGL context, a finger scrolls a long open page on the two phones, no console error, one screenshot a room on each device ([ADR-0171](docs/adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).
- **Phase 3 (public build):** `pnpm stacks build --public` output contains no note-body text outside `notes/` (grep gate against a canary planted in fixture note bodies, below and beside `## Thoughts`), and `notes/` carries the ship phrase planted inside one while the notes stage is on (`PUBLISH_THOUGHTS`) — switched off, `notes/` must hold no file; the committed share card reaches `dist/` intact.
- **Phase 4 (Audiobookshelf import):** import against mock ABS API dedupes by ISBN then normalized title+author; re-running import is idempotent.

## Working rules for agents

- **Assign an issue to yourself before you cut a branch or a worktree for it** — any issue an agent picks up. Reading, searching and triaging need no claim; the claim is due before the first durable artifact exists. **The assignee is an advisory, not a lock**: it records that somebody intends to work the issue, so the next session can decide knowingly, and it prevents nothing. Read it back through a window — **an assignment less than one hour old is presumed live** — and on finding a live one, take a different issue, or establish that whoever holds it has finished before carrying on. Nothing needs unassigning when work is abandoned, because the window expires the presumption on its own. ⚠️ **The case the tracker cannot answer is an assignee that is already your own account.** Every session here authenticates as the same user, so *mine, claimed a minute ago* and *free to take* are the same record. Establish outside the tracker whether another of your own sessions holds it; your own name on it is not permission. A Linear assignee carries no date, so a claim comment dates it. The invocation lives in [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md), and this rule is [not gated, deliberately](docs/gates.md#not-gated-deliberately).
- Commit at every green gate with a one-paragraph summary. Never batch multiple phases into one commit. **The subject is conventional and the body is that paragraph** — `<type>(<scope>): <subject>`, type from `build chore ci docs feat fix perf refactor revert style test`, scope optional and from `core cli site gates docs ci`. The type list is this repository's own decision: Conventional Commits mandates only `feat` and `fix`. ⚠️ **`docs` and `ci` are each a type *and* a scope, which is fine**: `docs: x`, `docs(docs): x` and `feat(docs): x` all pass, because the two slots are read separately and never compared. Both lists are parsed out of this sentence by `gates/pr-conventions.test.ts` (G55), so editing either here moves the checker or turns the build red. Branch names follow [Conventional Branch](https://conventionalbranch.org/) — `<type>/<description>`, lowercase `a-z`, `0-9` and hyphens, with no consecutive, leading or trailing hyphen, and trunk branches unprefixed. **Dots are allowed in a `release/` description and nowhere else** — `release/v1.2.0` is conformant — under the same no-consecutive, no-leading, no-trailing rule, and never adjacent to a hyphen. ⚠️ **`scripts/worktree.ts` is more permissive than this and is not the contract**: its `BRANCH` guard admits dots anywhere, plus underscores and uppercase, because it exists to refuse a path that would break the script. A branch you cut yourself is `<type>/<issue>-<slug>`: `fix/273-gates-in-the-dry-run`. ⚠️ **Four of this repo's prefixes are local extensions and not in the spec** — `docs/`, which Conventional Branch files under `chore/`, and `research/`, `prototype/` and `experiment/` for a branch that never becomes a commit; keep them, each says something `chore/` does not. ⚠️ **Put both on the pull request too, and treat that copy as the real one**: this repo squash-merges with `PR_TITLE`/`PR_BODY`, so the pull request title *is* the subject that reaches `main` and the local one is discarded ([ADR-0057](docs/adr/0057-the-pull-request-title-is-the-commit-subject.md)). A branch the harness named (`claude/…`) breaks no rule; rename it to a purposeful `<type>/<issue>-<slug>` before the first commit if you like. ⚠️ **The pull request half is gated; the local subject and the branch name are not** (G55, `pr-conventions`): the title and body a squash-merge lands are read on every `pull_request` event, and a branch that never opens a pull request is never read.
- When you make a decision the brief left open, record it in [`docs/adr/`](docs/adr/) in the same commit — if it is hard to reverse, surprising without context, and a real trade-off. A gate lesson goes to [`docs/gates.md`](docs/gates.md) instead.
- In Phase 2, a visual change is reviewed from a screenshot: the device check's, or one taken by hand into `artifacts/`.
- After changing a heading in a doc that has [a table of contents](docs/commands.md#pnpm-toc--the-tables-of-contents), run `pnpm toc`.
- If a gate can't pass after 3 distinct approaches, stop, write up what you tried in `docs/blockers.md`, and end the session rather than thrashing.
- Prefer zero-dep solutions for small utilities.
- Before you rule on anything security, read [`docs/threat-model.md`](docs/threat-model.md), boundaries first. Data loss in a vault with no attacker is no class there, and its gates (G1, G3, G4, G32, the staging-folder rule) stay. Loosening them, adding or widening a class, or changing the scope needs a new spec the owner approves.

## Commands

Held to reality by `gates/commands.test.ts` — both lists below, in both
directions. Adding a script or a CLI command without documenting it here is a
red build.

```sh
pnpm install
pnpm prepare             # husky, run for you by `pnpm install` — installs .husky/ as the hooks path
pnpm typecheck           # tsc --noEmit across every .ts in the repo
pnpm lint                # G46: the tuned type-checked rule set over every .ts
                         #   file, tests included   (--fix repairs about a quarter)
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
pnpm check:devices       # phase 2 gate: the fixture build on three real devices, in BrowserStack
                         #   (--dist <fixture build> --out <folder>; CI runs it after merge only)
pnpm gate:public         # phase 3 gate: the public build leaks nothing
pnpm deploy:site         # gates, then build from the real vault, then publish
pnpm deploy:ask          # the Ask the library Worker: main only   (--dry-run, --ai-off, --ai-on, --gateway <id>)
pnpm preview:fixture     # the fixture site on a named preview of the site Worker   (--probe, --control, --delete)
pnpm evals:ask           # the Ask the library evals, live, straight to Workers AI   (--site <dir>, --out <dir>)
pnpm ask:status          # the Worker's daily totals, from Workers Logs   (--record, --day <date>)
pnpm turnstile           # the Ask widget: create it once, rotate its secret later   (--create, --sync, --dry-run)
pnpm duplication:report  # jscpd over the ten scopes and the whole tree, as a table   (--history)
pnpm mutation:run        # Stryker over the ten declared scopes — minutes, not seconds
pnpm mutation:score      # that run's report, scored per declared scope   (--markdown)
pnpm mutation:stamp      # re-derive `stryker.floors.json`'s configHash — G56's remedy   (--check)
pnpm metrics:emit        # one run's trend series, as the OpenMetrics text CI commits
pnpm metrics:commit      # put that record on the orphan `metrics` branch
pnpm trend:sync          # set up or repair the trend page, which then syncs by itself, and ask the live site what it serves   (--rebuild)
```

`pnpm deploy:site` runs the three gates **first** and builds from the real vault
**last**, because `gate:public` stages a *fixture* vault into
`packages/site/public/` — run it after the real build and you publish eight
invented books. It then re-checks the actual `dist/` before uploading: the
gates prove the code path is safe using fixtures, and say nothing about the
folder about to go on the internet. `--dry-run` stops before the upload;
`--check-only` builds and uploads nothing, and goes to asking the live site which
build it is serving.

**Every run prints the trend record first, and refuses a stale one** — per
series, at 3 days, gated by G39 (`metrics-freshness`). No flag clears that;
`--check-only` reports it instead of refusing, because it publishes nothing, and
`--stop-after-record` ends the run before the verdict, publishing nothing. The
same is true of the zero-mutant residual G38 (`mutation-scope`) checks, so
neither flag reaches a refusal on any path that publishes.

`pnpm duplication:report` prints the same counts CI records — one counter, two
callers — for the ten declared scopes and for whole-tree TypeScript, plus a
permalink for every suppression block. **The ten scope rows do not sum to the
tree row**: a clone is a relation between two places, so a clone spanning two
scopes is counted by both ([ADR-0072](docs/adr/0072-a-clone-is-a-relation-between-two-places.md)).
It is a print and never a gate; nothing in it refuses on a number. **`--history`
is the one exception to "a print"**: it writes the committed
`jscpd.history.json`, and refuses a report short of a commit or out of order,
because a backfill with holes nobody can see is not one
([ADR-0126](docs/adr/0126-the-duplication-backfill-is-a-committed-file.md)).

`pnpm lint:md` is the Markdown gate, and its rule set is **narrow because a
default run here is dangerous**: at default rules a fix pass corrupts issue
references, strips documented separators out of code spans and renumbers a
verbatim quotation, with every test green. `pnpm lint:md:fix` is allowlisted to seven rules for that reason. Nothing can
narrow a markdownlint run below the root config, so the allowlist is a
**refusal**: the fix pass declines to run at all when a version bump widens what
the tool can rewrite, or when the tree holds a finding whose fix nobody has
watched. Every rule turned off carries its measured reason in
`.markdownlint.jsonc`.

`pnpm trend:sync` needs **Docker** and nothing else, and is run by hand once, from
the main checkout. It sets up **three** containers: the store, a sync that fetches
CI's record when it starts and every six hours, and the page you read at
<http://localhost:3000/d/stacks-trend-layer>, provisioned read-only from
[`grafana/`](grafana) on `main`, so the panel order is a diff somebody can review.
**The first tile is the age of the last good sync**; red means the numbers are old. **Read panel 1 before panel 2**, which is what the
page says at the top; there is no confidence figure on it and there will not be
one ([ADR-0062](docs/adr/0062-the-dashboard-is-provisioned-from-the-repo.md)).

**Run the suite through `athanor run` by default** — `test`, `typecheck`,
`lint` and `build` — rather than `pnpm` on the host. Each run gets a
fresh Linux container holding a snapshot of the working tree, so
sessions running in parallel never meet in the file system or on a port, and
`athanor status` shows which slots are held. It is the default where it is
installed, and **still not a gate**: not a dependency, not a `pnpm` script, and
nothing in CI reads it, so a contributor without it runs the same commands with
`pnpm` and loses nothing. How to run it, and what differs from the host, is in
[`docs/commands.md`](docs/commands.md)
([ADR-0122](docs/adr/0122-athanor-runs-the-suite-in-a-sealed-container.md)).

**A hook holds Claude Code sessions to that order**, and every other agent
follows it unheld. While `athanor --version` works, `.claude/settings.json`
refuses `pnpm test`, `typecheck`, `lint` and `build` on the host, and `vitest`
or `tsc --noEmit` run directly; when athanor is missing it says nothing. When an
athanor run produced no result — exit 124, 125 or 137 — rerun the host command
with the comment `# --host-fallback=<reason>` at the end of its line, naming the
reason and the exit code in your own words with no path, token or pasted error
text, and say in your report that you used it. The host run above, and the
forms that write to the tree or keep running (`--fix`, `-u`, watch mode), are
never refused. **Agents run only scoped mutation runs**, through athanor by the
recipe in `docs/commands.md`, with the report in `artifacts/stryker/scoped/` and
never in `current/`. A full `pnpm mutation:run` is refused to an agent on the
host whether or not athanor works, and inside `athanor run --` too; a full
report comes from the `mutation-report-<run id>` artifact of the latest
`metrics.yml` run, or from the owner
([ADR-0123](docs/adr/0123-a-hook-holds-agents-to-athanor.md)).

**The rest is in [`docs/commands.md`](docs/commands.md)** — read it before you
deploy, cut a worktree, read a mutation score, sync the trend store, or widen a
lint rule. It
carries `deploy:site`'s `main`-only branch guard and what it verifies after
upload, `worktree`'s three cases and the one shared `.env`, why a mutation score
is a trend and not a gate, what `trend:sync` refuses, and why `lint` loads a
config file of its own rather than the counter's.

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

## The shelf's inspectors — `?solo`, `?debug` and `?woodSeed`

Three query-string instruments, none of which exists for a visitor who does not
ask: `?solo` mounts one book on an unclamped turntable, `?debug` loads the black
box, the tuning panel and the debug pane (its first instrument is the pickup tuner), and `?woodSeed=<token>` pins the root the bookcase's
per-member figure is drawn off — no default, and never in the settings diff (`?debug=<json>`). **Read
[`docs/shelf-inspectors.md`](docs/shelf-inspectors.md) before changing the
renderer, the debug panel, or `shelf-settings.ts`** — it carries why each exists,
what only they can see, and the rule that a control must not lie.

## Decisions

Every choice this project has already made, one file each, lives in
**[`docs/adr/`](docs/adr/)** — with the original reasoning carried verbatim.
Read it before proposing anything that contradicts one.

A lesson about a *gate* rather than a decision goes to
[`docs/gates.md`](docs/gates.md); an environment finding goes to
[`docs/commands.md`](docs/commands.md#environment-findings).

## Agent skills

Configuration for the optional [engineering skills](https://github.com/mattpocock/skills).
**Nothing here is required to work on this repo** — the gates are the contract,
and a contributor with none of these installed must be able to pass every one of
them. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

### Issue tracker

Issues are on Linear (team `STACKS`, project `stacks`); pull requests stay on GitHub, `mephistopheles4/stacks`. A bare `#N` is an older GitHub issue, never posted to. Before you use the tracker, read [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md), including whose text counts.

### Triage labels

The five canonical roles — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix` — each label string equal to its name, all five existing on the Linear team. The label commands are in [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md#triage-labels).

### Domain docs

Single-context: four packages (`core`, `cli`, `site`, `ask`), one vocabulary, no `CONTEXT-MAP.md` unless a package grows a genuinely independent language. Beyond the "Start here" list, read `docs/adr/` (its [index](docs/adr/README.md) first, then the records touching the area you work in) and [`CONTEXT.md`](CONTEXT.md).

Vocabulary has two homes: the Frontmatter contract above carries every term a gate enforces (held both ways by `gates/frontmatter-contract.test.ts`), and `CONTEXT.md` carries the terms **no gate pins down**, linking anything a gate holds rather than restating it ([ADR-0026](docs/adr/0026-constitution-is-gated-not-duplicated.md)). When your output names a domain concept, use the project's term; a concept in neither is either invented language (reconsider) or a gap to note.

Where a new note belongs:

| It is… | It goes to |
| --- | --- |
| a decision — hard to reverse, surprising without context, a real trade-off | a new record in [`docs/adr/`](docs/adr/), numbered by the rule in its README |
| a lesson about a gate — what it caught, why it was vacuous | [`docs/gates.md`](docs/gates.md) |
| where the project is — what is open, in flight or waiting | the tracker: a Linear issue in team `STACKS` |
| a fact about the environment it runs in | [`docs/commands.md`](docs/commands.md#environment-findings) |
| none of those | a commit message |

A record says only what holds now: a change edits it in place, and a replaced one is deleted once what still holds has moved ([how](docs/adr/README.md#when-a-decision-changes)). A new record can be three sentences. If your output contradicts an existing record, surface it (*"Contradicts ADR-0013 on re-hosting cover art, but worth reopening because…"*) rather than silently overriding it.
