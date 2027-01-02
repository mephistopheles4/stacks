# Threat model — Stacks

Read the boundaries first. Place each finding on one: where something
comes in from outside, or where an act goes out. What starts and ends on
the machine (your own computer, or a sandbox run on it) is the machine's,
and no finding; what came in from outside stays outside input. Name the
control that holds the boundary against the path, with when it doesn't
hold; if one does, add nothing. Check the residual against the classes.
Bring the owner what the guide's step 5 lists, every `security?` row
included; no class covers a change that weakens a rule or control, adds a
route for outside text into a session or more reach to one that reads it,
adds text to files sessions load, or writes a secret into text sessions
read. The full guide is the pact's threat-model reference
(`~/.pact/references/threat-model.md`; public copy:
<https://github.com/mephistopheles4/the-pact/blob/main/pact/references/threat-model.md>).

## Boundaries

```mermaid
flowchart LR
  vault[(Machine: vault, sessions, builds)]
  subgraph lookups[Outside lookups and imports]
    prov[Provider replies, cover bytes, import files]
  end
  subgraph deploy[Deploy]
    up[deploy:site, deploy:ask, terraform]
  end
  subgraph site[Public site]
    pages[Static files on the host]
  end
  subgraph ask[Ask Worker]
    worker[Visitor questions, Workers AI]
  end
  subgraph tracker[Tracker and PRs]
    gh[Issues, PRs, comments, posts]
  end
  subgraph updates[Updates and CI]
    reg[Packages, actions, Dependabot, Renovate]
  end
  prov --> vault
  vault --> prov
  vault --> up --> pages
  pages --> worker
  gh --> vault
  vault --> gh
  reg --> vault
  style lookups stroke-dasharray: 5 5
  style deploy stroke-dasharray: 5 5
  style site stroke-dasharray: 5 5
  style ask stroke-dasharray: 5 5
  style tracker stroke-dasharray: 5 5
  style updates stroke-dasharray: 5 5
```

### Public site

**Crosses:** out, to the host and to any reader: `library.json`, covers, and each
book's `## Thoughts` as plain text in `notes/<id>.json`. No other part of a note
body, in any build (invariant 2). Also out, from visitors' browsers: page views to
Cloudflare Web Analytics, and to Plausible when switched on (approved by the
optional-Plausible spec).
And out, while the owner has `STACKS_DEV_HOST` on: anyone on the same network can
open the finished public build over plain HTTP, on the phone view's port
([ADR-0263](adr/0263-a-phone-is-served-the-built-site.md)).

**Controls:**

- *Repo.* `readPublicSection`, the adapter's one reader of a note's body, allows
  `## Thoughts` alone and withholds the whole section on any shape but plain
  prose. G2 (`public-build`) reads `publish()`'s output in both modes. It does
  not hold if the allowlist ever names `## About`, which `AGENTS.md` forbids.
- *Repo.* `private` fails closed: anything present that is not clearly "no" keeps
  a book out of every public build, wishlist books too ([ADR-0170](adr/0170-private-is-the-only-control-on-a-wishlist-book.md)).
  It does not hold for a deployment already published: marking a book private
  removes it from the next deployment only.
- *Repo.* G20 (`public-build-artifact`) inspects the real `dist/` before upload
  for private books, orphan covers, vault paths and unknown keys, refuses a cover
  carrying embedded metadata, and holds the
  site's CSP (`connect-src 'self'` unless analytics is on; `script-src` with
  `'wasm-unsafe-eval'` and never `'unsafe-eval'`; `worker-src 'self'`; no `blob:`).
  It reads key names,
  never values, and its note-body canary exists only in the fixture vault, so on
  a real vault invariant 2 rests on structure.
- *Repo.* The room's texture transcoder needs eval, and gets it in one place: a
  dedicated worker loaded from its own file, under its own response policy in
  `_headers` (`default-src 'none'`, so it can fetch nothing). The page keeps no
  `'unsafe-eval'` and no `blob:`; G20 counts the `'unsafe-eval'` grants in
  `_headers` and reads that policy back. It does not hold in a browser that
  applies neither policy, and it was read back once on the live site (2026-12-25), so a
  later change in how the host serves that header is not seen (ADR-0163).
- *Repo.* All vault access goes through the adapter (invariant 4, G1). G1 reads
  import specifiers under `packages/` and `scripts/`, not `gates/` or run-time reach;
  its allowlist admits `scripts/ios-swipe-check.ts`, which reads the BrowserStack
  credential file and no note, and six T6 scripts, none reading a note:
  `scripts/browserstack-local.ts`, `scripts/preview-fixture.ts`,
  `scripts/lib/browserstack-key.ts`, `scripts/lib/browserstack-local.ts`,
  `scripts/lib/confinement-probe.ts`, `scripts/lib/fixture-dist.ts`.
- *Repo.* A room id reaches a path only as a key of `ROOMS` (`isRoomId`); any other loads
  the default room ([ADR-0180](adr/0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)).
- *Repo.* The phone view serves only files inside a finished public build, and
  nothing after a vault or site build that failed. `pnpm dev:watch` starts the dev
  server on this machine alone, so it is not reachable from the network. It does
  not hold for a dev server started by hand with `--host`. A book made private
  stays on the page until the next build finishes, or until some other change when
  the vault's `Library/` is a link the watcher cannot see behind. The checks
  `deploy:site` runs on `dist/` do not run on this build.
- *Host.* None. Whatever is uploaded is public.

**Residual:** What you publish.

### Deploy

**Crosses:** out, by the owner's hand from their machine: the built `dist/` to
the site Worker, named by `STACKS_SITE_WORKER` (`stacks-site` by default; ADR-0238), on its
route, or on `workers.dev` when no zone is set (`pnpm deploy:site`), the Worker bundle and its two secrets
(`pnpm deploy:ask`), the fixture build to one named preview (`pnpm preview:fixture`) and the
Terraform change in `infra/`. Every upload to the site Worker also makes a version with its own
preview URL, which serves what it shipped while `previewUrls` is on, after a
`preview:fixture --delete` too (What you publish). The Pages project the site moved from is kept
until the owner deletes it: its production deployment holds the last Pages build at its
`pages.dev` address, cannot be deleted while the project exists, and takes the hostname again if
the route is deleted, books made private since included (What you publish).
`cf` also sends of its own accord, wherever it runs. Its usage telemetry is on by
default: every script switches it off for the calls it makes (`CF_SEND_TELEMETRY=false`,
`DO_NOT_TRACK=1`) and the owner's machine has it off for good (`cf cli telemetry
disable`), so only a command typed by hand on another machine sends it. And run with
stderr on a terminal outside CI, a script's call included, it asks `registry.npmjs.org`
for a newer release at most once a day, in a background process. No telemetry switch
stops that check; npm is already a third party here (Updates and CI).

**Controls:**

- *Repo.* `deploy:site` runs the gates first, builds from the real vault last,
  and re-checks the real `dist/` (G20's rules) before upload. It refuses any
  branch but `main` (G17); `--any-branch` overrides that on purpose.
- *Repo.* `cf` is an exact root devDependency, and every script that runs it
  runs it by its entry point in the root `node_modules`, with no shell and no
  package runner (G67). A change to which packages may run install scripts is
  the owner's call. The scripts drop every key the root `.env` loaded except
  `CLOUDFLARE_*` and `CF_*` names, so the Google key and the vault path do not
  reach `cf` (`uploadEnv`), and run it from `packages/site` or `packages/ask`, so
  it reads no root `.env` file itself. The pinned copy is the one that runs
  because every script also sets `CF_DELEGATION=1`: without it, `cf` 1.4.0's bin
  hands the run to whichever `cf` the folder it runs in resolves, a package's own
  `node_modules/cf` first (`dist/delegate-*.mjs`), and the pin check reads only
  the root copy. What `cf` 1.4.0 reads from disk is measured in its dist
  (`dotenv-*.mjs`): `.env` and `.env.local` in the folder it runs in, and
  `.env.<mode>` and `.env.<mode>.local` under `--mode`, nothing above it; of
  those it takes only `CLOUDFLARE_ACCESS_CLIENT_ID`,
  `CLOUDFLARE_ACCESS_CLIENT_SECRET`, `CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_COMPLIANCE_REGION`,
  `CLOUDFLARE_DEPENDENCIES_INSTRUMENTATION`, `CLOUDFLARE_ZONE_ID` and
  `WRANGLER_API_ENVIRONMENT`, and the environment beats a file. Only
  `pnpm turnstile` refuses such a file (`docs/commands.md`).
- *Repo.* `deploy:ask` reads the live AI switch first and refuses to turn AI
  back on without `--ai-on`, and refuses log sampling below every line. It checks
  the Worker's own settings and never the gateway's.
- *Repo.* `preview:fixture` uploads a fixture build to one named preview, never to `main`.

**Residual:** What you publish. The rule it rests on: the Cloudflare
token for Terraform has an expiry, is set only on the command, and never enters
`.env` (`infra/README.md`). Nothing checks it.

### Outside lookups and imports

**Crosses:** in: replies and cover bytes from Open Library, Google Books and
Apple Books (cover URLs come out of those replies), a Libation export of an Audible
library, given to `stacks import audible`, and a room's bake inputs: files from
`dl.polyhaven.org`, `images.metmuseum.org` and `upload.wikimedia.org`, fetched
by `fetch_inputs.py` on the owner's machine alone, plus models placed by hand (a bake-input fetch sends the owner's address and the asset URL to those hosts). Out: each looked-up book's ISBN, title and author, private
and wishlist ones included, and the Google key, to the providers' HTTPS endpoints
(approved by `AGENTS.md`'s tech decisions); and, on an Audible import, the
export's picture ids and the owner's address to Amazon's image CDN, which no
record approves.

**Controls:**

- *Repo.* A cover download is bounded: a 15 s timeout, a 20 MB cap counted as
  the body arrives, and an allowlist of three magic-byte signatures, so an SVG or
  an HTML error page never reaches `sharp` (G18). A cover URL must be `https:`,
  and a redirect is followed by hand, at most three hops, each over `https:` to
  the starting host or `archive.org`, where Open Library's covers live (G18);
  anything else is refused with a warning naming the book and the host. A flaw
  in the decoder for an accepted format gets past it, and so do bytes served by
  the provider's own host or `archive.org`.
- *Repo.* Provider ids are opaque, shape-checked and dropped on mismatch, and
  are never URLs, so no provider value lands in an `href`. A well-formed wrong id
  passes.
- *Repo.* A provider's description is written only under `## About`, disarmed
  and as a block quote, by `insertBodySection`, and is never read back for a
  build. It does not hold if the public allowlist ever names `## About`.
- *Repo.* The Audible mapper is pure and never carries `Account` or
  `Description`. The adapter creates the note, never overwrites, and strips path
  characters from the title. Both trust the file's own fields.

- *Repo.* A bake input is fetched over HTTPS from those three hosts only, a
  redirect is re-checked against them, and each file is held to the SHA-256 in
  `inputs.json`: a fetched file that differs is deleted and refused, a hand-placed
  one is refused and kept, and a name that would leave the inputs folder is
  refused. G75 holds each entry to a licence and, for CC BY, a credit.

**Residual:** Provider bytes are trusted. A bake input's hash is the owner's
record of the first fetch and its licence is typed, not read from the host again;
a model the baker opens is third-party content, run with Blender's auto-run off.

### Tracker and PRs

**Crosses:** in: issue and pull-request text, comments and outside pull
requests, read by people and by agent sessions. Out: issues, comments, pull
requests and commits, all public.

**Controls:**

- *GitHub.* Ruleset `main-protection` on the default branch: no deletion or
  force-push, a pull request, the `gates` check up to date, review threads
  resolved, and CodeQL's code-scanning rule at high or above for a security
  alert and for any error, with no bypass actor. One approving review is required, from a code owner, and
  `.github/CODEOWNERS` names only the owner. A push after the approval does not cancel it.
  A pull request runs its own copy of the workflow and the gates, so a change to
  `.github/workflows/` or `gates/` is judged by the changed copy and only the
  owner's read holds it. No gate reads the setting, and it lapses silently when
  switched off.
- *GitHub.* Secret scanning and push protection are on. They match credential
  patterns, not a private book's title or a personal detail, and they lapse
  silently when switched off.
- *Repo.* `gates` runs on `pull_request`, never `pull_request_target`, so a
  fork's pull request sees no secret; its token is `contents: read` and each
  checkout drops its credentials. G55 (`pr-conventions`) reads each title and
  body, again on an edit, and refuses a `run:` step in its own job that
  interpolates event data; zizmor lints every workflow for the same. None of
  this holds against text a session reads.
- *Harness.* Permission prompts and limits hold what a session does with that
  text, as Claude Code documents them. They do not hold in auto mode or under
  `bypassPermissions`, and the owner's merge does not hold a post.

**Residual:** Text steers a session; Posts are public; Review rests on gates. The
rules they rest on: only a spec document that the owner or the sessions' app created, edited last and
approved counts (`docs/agents/issue-tracker.md`, Specs), and every other document or
comment is data (unheld: nothing in a clone reads an author, someone else can edit a
document and Linear names only its last editor, and every session posts as one account or app); a spec and its issue carry the owner's ask with a
private book, note text, vault path, token or account id left out as `[withheld]`,
and every post is read for a secret or a personal detail before it posts (the
pact's posting rules) and read back after (a person's read is the only check).

### Updates and CI

**Crosses:** in: npm packages and their install scripts, GitHub Actions and
Dependabot pull requests, run on the machine and on a runner. Also in: Renovate's
image from GitHub's container registry, with the Node (from containerbase's GitHub
releases) and pnpm (from npm) it downloads at each run, run on a runner with a token
that can write here ([ADR-0318](adr/0318-renovate-moves-npm-packages-on-the-built-in-token.md)).
Its pull requests, dashboard issue and run log are public, and carry text from package
authors to the sessions that read them. Out: Astro's build telemetry from CI, which the
owner's machine switches off.

**Controls:**

- *GitHub.* Dependabot alerts and security updates, secret scanning, push
  protection and CodeQL default setup (Actions, JavaScript and TypeScript) are
  on. Alerts and updates trail a disclosure, and no gate reads these settings, so each lapses silently when
  switched off.
- *Repo.* pnpm runs install scripts for `esbuild` and `sharp` only; a release
  must be seven days old, trust downgrades are refused, each lockfile entry is
  integrity-pinned, and each exception names one exact version (G67). Dependabot's
  own seven-day cooldown does not apply to security updates.
- *Repo.* The site's build script, which `pnpm build`, `gate:public` and
  `deploy:site` all run (the deploy with `.env` loaded), passes TypeScript
  `--runExternalCode`. So `tsc` starts `@astrojs/ts-content-mapper`, and that
  package's code runs with the build's full reach. The mapper is pinned to one
  version, the lockfile holds the packages it uses, and only
  `packages/site/tsconfig.astro.json` names it. Nothing sandboxes it, as nothing sandboxes any other dev dependency
  ([ADR-0268](adr/0268-one-compiler-and-one-linter.md)).
- *Repo.* Every `uses:` line pins a 40-character commit SHA with a version
  comment (G40). The comment's truth is not checked: actions have no lockfile.
- *Repo.* `pnpm audit --audit-level=high` is a required job (G42), and an ignored
  advisory expires in 30 days or when a fix is published (G62, G63). A malicious
  package with no advisory yet passes. zizmor lints the workflows, and no test
  reaches the network (G21).
- *Repo.* `gates` holds `contents: read`, but the commit jobs in `metrics.yml`
  hold `contents: write` with credentials kept.
- *Repo.* Renovate runs in one job of `renovate.yml`, only on `main`, for at most 30
  minutes, with no checkout and no secret. Its token is the run's own `GITHUB_TOKEN`:
  `contents`, `pull-requests` and `issues` at write, `checks` and `statuses` at read.
  So it can't push to `main`, give the code owner's approval, write a check or a
  status, change a workflow or read a secret. It can change any branch no ruleset protects,
  tags and releases, add commits to `metrics` and `survivors`, and merge a pull request
  the owner approved once `gates` is green. While the workflow is
  enabled, only the owner's review approval counts as their word on GitHub
  ([the rule](agents/issue-tracker.md#whose-text-counts)). The image is pinned by digest, and Node and
  pnpm by exact version, outside the digest. A new pnpm is the exception: to write the
  lock file of its own update, Renovate runs it beside the token before anyone has read
  it, in the dry run too. G78 (`renovate`) holds the workflow to one
  exact text. ⚠️ The dry run is Renovate's own setting, so it does not limit a bad release.
- *Repo.* Renovate writes the lock file with install scripts and the pnpmfile off, so no
  package's code runs. It leaves the token out of pnpm's environment, but the clone pnpm
  runs in holds it in `.git/config`, so this does not keep it from a bad pnpm. That is
  Renovate's behaviour, read in its source.
- *GitHub.* GitHub and Renovate each mask the token in the public run log, raw and in
  base64. A form neither knows gets through, and works only until the job ends.
- *GitHub.* The runs of a pull request this token opened or updated are held until
  somebody with write access starts them, and a session does that only after reading the
  difference. An approval survives a later push, so before a session pulls, updates,
  reopens, edits or merges any pull request, or approves its held runs, it compares the
  newest commit by hash with the one it last read or pushed ([the steps](commands.md#renovate--the-npm-updates)).
  Nothing checks that it did.
- *GitHub.* The setting "Allow GitHub Actions to create and approve pull requests"
  decides whether any workflow here can open one. Renovate needs it on to go live. An
  approval from a workflow is not the code owner's, so it merges nothing. No gate reads
  the setting.
- *GitHub.* Ruleset `record-branches` blocks deletion and force-push on the
  `metrics` and `survivors` branches, and no other branch has one but `main`. No
  gate reads it, and it lapses silently when switched off.

**Residual:** What you install and CI run; An update bot holds a write token; Text steers a session.

### The Ask the library Worker

**Crosses:** in: a visitor's question at `/api/chat`, and catalogue text a
provider wrote, which the model reads through its tools. Out: the question, the
catalogue and some Thoughts to Workers AI through an AI Gateway, and the visitor's
address to Turnstile. Also out, by the owner's hand: `pnpm evals:ask` sends its fixed
questions with the public build's catalogue and Thoughts to Workers AI directly, under the
owner's `cf` login and through no gateway, so no spend limit stands in front of a run (the
owner's choice, ADR-0235; Questions reach Workers AI). The host keeps a hashed-address count for a day and outcome
lines carrying that count for a week. The Worker reads public build output only,
so invariants 1, 2 and 4 hold by structure.

**Controls:**

- *Repo, the Worker's source.* A request passes in order: the right shape (POST,
  JSON, the production `Origin`, 8 KB, a question of at most 1,500 characters and
  at most two remembered exchanges), a single-use Turnstile token, then a
  per-visitor count (30 a day) and rate (5 a minute) keyed on an HMAC of address
  and day. A check that cannot run refuses. AI runs only when `ASK_AI_ENABLED` is
  exactly `"true"`. The Worker is deployed, so these checks stand in front of live
  questions; each holds as of the version last deployed, not the one on `main`.
- *Repo.* Every model call goes through one function that passes the gateway and
  `skipCache` (G69). G69 reads source text, never the gateway's settings.
- *Repo.* The model has two read-only tools over public output, its text reaches
  the page only as `textContent`, and the Worker stores and logs no question or
  answer: its logs hold fixed outcome codes and invocation logs are off. That
  says nothing about what the gateway keeps.

**Residual:** Ask availability can be spent; Questions reach Workers AI; Provider bytes are trusted.

### Device-cloud checks

**Crosses:** out, from a session or the owner on the owner's machine, and after merge from `devices.yml`: the
BrowserStack key, in an `Authorization` header to the Automate hub and in the Local
binary's temporary config file, and the fixture build, over Local's one-port tunnel,
to a cloud phone. In: the hub's and the page's replies, and BrowserStack's Local
binary: on Linux with its signed checksum list, on Windows with its code signature.

**Controls:**

- *Repo.* The key goes only to constant HTTPS addresses and is masked.
  In CI it is an environment secret of `browserstack` (branch policy `main`
  alone), read by one step that installs no package. A step before it, with no key,
  keeps the Local binary only when a checksum list signed by BrowserStack's
  pinned key names its hash (ADR-0243); the build is made in a job with no secret.
- *Repo.* On Windows the Local program is kept only when Windows calls its code
  signature valid and the signer is BrowserStack, Inc. (ADR-0283). That relies on
  the certificate authorities Windows trusts; no key is pinned.
- *Repo.* A session starts the bridge without asking (ADR-0283), so no person looks
  first. What holds is in the launcher: it builds and judges the fixture build
  itself and serves nothing else, reads the saved key without showing it, and ends
  after an hour if nobody stops it.
- *Repo.* Only fixture titles are served.
- *Repo.* The tunnel runs with `--only` one port and `--force-local` off.

**Residual:** A device cloud runs the probe; Text steers a session.

## Scope

**In:** the seven boundaries above.

**Out:**

- **The machine:** the owner's own computer, or a sandbox run on it, and every
  program, process, account, file and memory made there: the vault and its notes
  at rest, `.cache/`, `.env`, other local accounts. Text a provider or an import
  wrote into a note stays outside input. A hostile vault is the machine's. A
  `cover:` value that escapes its directory is too (G10).
- **Data loss in a vault with no attacker** is not a class here. Its gates stay:
  G1, G3, G4 and G32, and the rule that the public build deletes only inside its
  own staging folder. Loosening any of them is a spec change.
- **Held by the machine's own controls**, named only generically: account
  isolation, disk encryption and antivirus. None is a control on a boundary above.
- **Third parties relied on:** Open Library, Google Books, Apple Books, Cloudflare
  (Pages, Workers, Workers AI, AI Gateway, Turnstile, Web Analytics, the WAF),
  Plausible, GitHub (its container registry too), Renovate's publisher, BrowserStack, the npm registry, Amazon's image CDN, Obsidian, and wherever a generated site is
  hosted.
- **Root of trust:** the owner's machine and their GitHub and Cloudflare accounts.
  One maintainer.

## Residual risk

```mermaid
quadrantChart
  title Residual risk
  x-axis Unlikely --> Likely
  y-axis Low impact --> High impact
  quadrant-1 Likely and high impact
  quadrant-2 Unlikely and high impact
  quadrant-3 Unlikely and low impact
  quadrant-4 Likely and low impact
  What you publish: [0.5, 0.35]
  Provider bytes are trusted: [0.3, 0.4]
  What you install and CI run: [0.3, 0.8]
  An update bot holds a write token: [0.15, 0.85]
  Review rests on gates: [0.4, 0.6]
  Text steers a session: [0.6, 0.5]
  Posts are public: [0.35, 0.45]
  Ask availability can be spent: [0.6, 0.3]
  Questions reach Workers AI: [0.7, 0.2]
  A device cloud runs the probe: [0.2, 0.3]
```

## Accepted threat classes

- **What you publish:** a public build ships titles, authors, reading dates, ratings, covers and each book's Thoughts as plain text, which is the product; a deploy sends that and the Worker from the owner's machine; earlier deployments, each site Worker version's preview URL and the retained Pages project keep what they held until deleted.
- **Provider bytes are trusted:** a provider's reply or an import file's fields are taken as facts, and the bytes at a cover URL as an image wherever it leads, so a decoder flaw, a wrong fact or text that steers the Ask model gets through.
- **What you install and CI run:** dependencies, actions and the two packages allowed install scripts run with the maintainer's or the runner's reach, and neither a pin's version comment nor an advisory below high stops a merge.
- **An update bot holds a write token:** At each run, once a day or more, an outside program (Renovate, with the Node and pnpm it downloads) holds a token that can write to this repository for at most 30 minutes; nothing lasting is left to steal. If a bad release of one of them got in, it could add a commit to any open branch, and that code could run on your machine when a session pulls it, or reach `main`, and from there your deploys and the BrowserStack key, under an approval you already gave.
- **Review rests on gates:** one maintainer gives the only approving review `main` requires, and no second person reads a change, so the required check and CodeQL catch what that maintainer misses, and the gates do too, except a change to the gates themselves.
- **Text steers a session:** an agent session reading tracker text, pull requests, fetched pages or cloned files can be steered by them; only the harness's prompts, where on, hold what it then does, and a post is public before anyone reads it back.
- **Posts are public:** an issue, comment or pull request is public the moment it posts and may be cached or indexed after deletion; the posting rules and the read before posting are the only check.
- **Ask availability can be spent:** a few addresses can use up the Worker's request allowance and keep AI off, search keeps working, and ADR-0127 accepts it.
- **Questions reach Workers AI:** a visitor's question, the catalogue and some Thoughts go to Workers AI through the gateway, and Turnstile sees the address and browser signals; the Worker stores no question, and ADR-0127 approves the flow. An eval run sends the owner's fixed questions and the same public text straight to Workers AI, with no gateway and no spend cap, and ADR-0235 records that choice.
- **A device cloud runs the probe:** a BrowserStack session loads the fixture build or the live site on a cloud phone and keeps its recordings; a real-vault build on the tunnel's port would cross it, which the launcher and `check:devices` each refuse before the tunnel opens, and `--check-served` refuses when run by hand before one is opened.

## Open issues

- The Ask Worker's host controls (a WAF rate rule, and an AI Gateway with authentication on and logging off) are declared in `infra/`, and nothing in the repository records them applied and read back. Its $0.09-a-day spend cap is a gateway policy created by hand with `cf` and read back once, on 2026-12-16 (`infra/README.md`). No control is named for them, and until the declared ones are read back the two Ask classes rest on a promise nothing checks: bring the owner a finding on the Worker's cost, flooding or retention ([#532](https://github.com/mephistopheles4/stacks/issues/532)).
