# The commands, in detail

The command lists live in [`AGENTS.md`](../AGENTS.md), where
`gates/commands.test.ts` (G14) holds them to `package.json` and the CLI in both
directions. This file says how some of them work and why, for a session that is
linting, formatting the tree, deploying, cutting a worktree or reading a
mutation score.

⚠️ **The order of `deploy:site`'s steps is in `AGENTS.md` and is not restated
here**: every session has to know it, and a rule with two homes drifts
([ADR-0026](adr/0026-constitution-is-gated-not-duplicated.md)).

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [`pnpm lint` — the rule set, the fix flag, and the file it is not in](#pnpm-lint--the-rule-set-the-fix-flag-and-the-file-it-is-not-in)
- [`pnpm format` and `pnpm format:check` — and the `.astro` files they never open](#pnpm-format-and-pnpm-formatcheck--and-the-astro-files-they-never-open)
- [Deploy your own — what to set, and what needs a zone](#deploy-your-own--what-to-set-and-what-needs-a-zone)
- [`pnpm deploy:site` — the branch guard](#pnpm-deploysite--the-branch-guard)
- [`pnpm deploy:site` — the upload, and what it refuses](#pnpm-deploysite--the-upload-and-what-it-refuses)
- [`pnpm deploy:site` — what it checks after the upload](#pnpm-deploysite--what-it-checks-after-the-upload)
- [`pnpm deploy:site` — published Thoughts, and taking them back](#pnpm-deploysite--published-thoughts-and-taking-them-back)
- [`pnpm deploy:site` — the trend panel, and what a stale record refuses](#pnpm-deploysite--the-trend-panel-and-what-a-stale-record-refuses)
- [`pnpm deploy:site` — the mutation floors, the complexity caps, and what they refuse](#pnpm-deploysite--the-mutation-floors-the-complexity-caps-and-what-they-refuse)
- [`pnpm deploy:ask`, `pnpm evals:ask` and `pnpm ask:status` — the Ask the library Worker](#pnpm-deployask-pnpm-evalsask-and-pnpm-askstatus--the-ask-the-library-worker)
- [`pnpm turnstile` — the Ask the library Turnstile widget and its secret](#pnpm-turnstile--the-ask-the-library-turnstile-widget-and-its-secret)
- [`pnpm preview:fixture` and `scripts/browserstack-local.ts` — the room on a real device](#pnpm-previewfixture-and-scriptsbrowserstack-localts--the-room-on-a-real-device)
  - [A finger on the open book, before a merge — `scripts/ios-swipe-check.ts`](#a-finger-on-the-open-book-before-a-merge--scriptsios-swipe-checkts)
- [`pnpm worktree <branch>`](#pnpm-worktree-branch)
- [`pnpm stacks covers --bigger` — swapping small covers](#pnpm-stacks-covers---bigger--swapping-small-covers)
- [`pnpm stacks import audible` — a book already on the shelf](#pnpm-stacks-import-audible--a-book-already-on-the-shelf)
- [`pnpm mutation:run` and `pnpm mutation:score`](#pnpm-mutationrun-and-pnpm-mutationscore)
  - [A scoped run through athanor — the only mutation run for an agent](#a-scoped-run-through-athanor--the-only-mutation-run-for-an-agent)
  - [A red dry run on a pull request (G70)](#a-red-dry-run-on-a-pull-request-g70)
  - [Incremental runs are fast, and they are not a score](#incremental-runs-are-fast-and-they-are-not-a-score)
  - [Survivors on every recent night — `scripts/persistent-survivors.ts`](#survivors-on-every-recent-night--scriptspersistent-survivorsts)
- [`pnpm mutation:stamp`](#pnpm-mutationstamp)
- [`pnpm duplication:report`](#pnpm-duplicationreport)
  - [Suppression blocks](#suppression-blocks)
- [`pnpm metrics:emit` and the trend layer](#pnpm-metricsemit-and-the-trend-layer)
  - [A night that is skipped](#a-night-that-is-skipped)
  - [A night that is cut off](#a-night-that-is-cut-off)
  - [When a full run takes too long](#when-a-full-run-takes-too-long)
- [`pnpm trend:sync` — the reading half, and surface D](#pnpm-trendsync--the-reading-half-and-surface-d)
  - [The page you actually read](#the-page-you-actually-read)
  - [Setup: Docker, and nothing else](#setup-docker-and-nothing-else)
  - [What it refuses, and the one flag](#what-it-refuses-and-the-one-flag)
  - [Surface D — the edge check between deploys](#surface-d--the-edge-check-between-deploys)
- [`pnpm lint:md` and `pnpm lint:md:fix` — the Markdown gate, and why its fix is allowlisted](#pnpm-lintmd-and-pnpm-lintmdfix--the-markdown-gate-and-why-its-fix-is-allowlisted)
- [`pnpm toc` — the tables of contents](#pnpm-toc--the-tables-of-contents)
- [The hooks — what arrives with `pnpm install`, and reading the CRAP table](#the-hooks--what-arrives-with-pnpm-install-and-reading-the-crap-table)
  - [The CRAP print is opt-in](#the-crap-print-is-opt-in)
  - [What it does, on every commit](#what-it-does-on-every-commit)
  - [Reading it](#reading-it)
- [`pnpm check:devices` — the three-device check](#pnpm-checkdevices--the-three-device-check)
  - [By hand, from a branch](#by-hand-from-a-branch)
- [Renovate — the npm updates](#renovate--the-npm-updates)
  - [Judging the dry run](#judging-the-dry-run)
  - [Starting `gates` on a Renovate pull request](#starting-gates-on-a-renovate-pull-request)
  - [The dashboard, and what is held](#the-dashboard-and-what-is-held)
  - [Moving the image and Node](#moving-the-image-and-node)
  - [If something looks wrong, and going back](#if-something-looks-wrong-and-going-back)
- [`athanor run` — the suite in a Linux container](#athanor-run--the-suite-in-a-linux-container)
  - [The agent guard — `scripts/agent-test-guard.ts`](#the-agent-guard--scriptsagent-test-guardts)
- [Analytics](#analytics)
- [Environment findings](#environment-findings)
  - [The deploy check and the zone](#the-deploy-check-and-the-zone)
  - [Notes for a cold session](#notes-for-a-cold-session)

<!-- END doctoc -->

## `pnpm lint` — the rule set, the fix flag, and the file it is not in

**G46.** Oxlint, with ESLint's recommended rules and typescript-eslint's type-checked
ones, less the few `.oxlintrc.json` names, and `switch-exhaustiveness-check`, over every `.ts` file
in the repository — **tests included, no split, no allowlist**. Over the site
package alone it adds `no-restricted-imports` and `no-import-type-side-effects`,
the pair that checks G6's rule a second way; see G6's row in `docs/gates.md`. It exits
non-zero on a single finding, and the `style` job in `gates.yml` runs it on every
pull request.

⚠️ **It is not `oxlint.complexity.json` or `oxlint.cognitive.json`.** Those are the
two complexity counters, each loaded by name with `--config`, which *replaces* the
lookup that finds `.oxlintrc.json`. So a lint rule added here moves no count.

⚠️ **The type-aware rules run on a TypeScript of their own**, built into
`oxlint-tsgolint`, whose version names it: 7.1.2000 is TypeScript 7.1.2. Dependabot
moves it with `typescript`, in one group
([ADR-0268](adr/0268-one-compiler-and-one-linter.md)).

**`pnpm exec oxlint --fix` repairs about a quarter of what this can report**: the rest
has no fix, or only an editor suggestion. Run it, then read the rest. It does what
`pnpm lint --fix` does, and a hook that holds `pnpm lint` to athanor lets it through.

**Four rule options are tuned, and each one is in the config with its reason.**
`require-await` is left out, `no-unused-vars` honours the `_` prefix,
`no-irregular-whitespace` skips regular expressions, and
`switch-exhaustiveness-check` accepts a `default:` clause. Each one stops a finding
that named deliberate, documented idiom and no real defect. ⚠️ **Do not remove one
of those reasons without removing the option it justifies**: no gate reads this
config, and the comment is what stands in for one.

The same call sits in `.husky/pre-push` and **not** in `.husky/pre-commit`: a
type-aware verdict is about the whole tree, since a commit can break a file it does
not touch.

## `pnpm format` and `pnpm format:check` — and the `.astro` files they never open

**`pnpm format` rewrites the tree; `pnpm format:check` exits non-zero and names
every file that would change.** The write is the check's whole remedy.

⚠️ **Neither opens an `.astro` file, and neither says so.** Prettier has no parser
for the extension, so a sweep skips every one in silence, and they hold every
stylesheet rule the site has: this repository has no `.css` file. Named on the
command line, the same files are an *error* (`No parser could be inferred`, exit 2).
So a green `format:check` says nothing about them.

**The gap is left open on purpose.** `prettier-plugin-astro` would close it, as a
new dependency, and it would split the short script blocks across more lines.
**G7 (`astro-no-logic`) counts lines, not statements**, so a block under its cap of 6
would go over it with no code moved. Taking the plugin means repairing G7 in the same
change.

The settings are in [`prettier.config.mjs`](../prettier.config.mjs) and the
exclusions in [`.prettierignore`](../.prettierignore), **each with its measured
reason beside it**; [ADR-0074](adr/0074-prettier-formats-code-and-nothing-else.md)
is the decision behind the set. **Prettier is pinned exact**, because a minor bump
that changes a default turns an unchanged tree red
([ADR-0067](adr/0067-the-counters-inputs-are-pinned-exact.md)).

## Deploy your own — what to set, and what needs a zone

Stacks is public, and nothing in the deploy names its owner: a copy deploys as
whoever runs it, from four environment names in `.env`, with no file edited
([ADR-0238](adr/0238-deploy-identity-comes-from-env-and-ask-needs-a-zone.md)).

| Name | What it is | Unset |
| --- | --- | --- |
| `SITE_URL` | `https://<host>`, lower case, nothing after the host | every deploy and `preview:fixture` refuse, and so does the site config under a bare `cf deploy` |
| `STACKS_ZONE` | the Cloudflare zone the host is in, by name or 32-character id | with a `workers.dev` `SITE_URL`, no route and the site serves there; with a host of your own, the site deploys refuse, since it would land with no route; `deploy:ask` refuses either way |
| `STACKS_SITE_WORKER` | the site Worker's name | `stacks-site` |
| `STACKS_ASK_WORKER` | the Ask Worker's name | `stacks-ask` |

The scripts check them before `cf` runs and refuse a value of the wrong shape: a
`SITE_URL` with a path or port, a zone the host is not in, a zone beside a
`workers.dev` host, a Worker name Cloudflare would not take. Both
`cloudflare.config.ts` files read them through `scripts/lib/deploy-identity.ts`.

**The site alone needs no domain.** Leave `STACKS_ZONE` unset, set
`SITE_URL=https://<site worker>.<your subdomain>.workers.dev`, and `pnpm
deploy:site` uploads a Worker with no route, served on `workers.dev`. **Ask the
library needs a zone**: it answers at `/api/chat` on the site's own host, which
takes a route, so on `workers.dev` the drawer finds nothing behind it and
`pnpm deploy:ask` refuses.

**On a domain of your own, a subdomain or the apex both work**:
`SITE_URL=https://example.com` with `STACKS_ZONE=example.com` routes `example.com/*`,
so the shelf takes every path on that host. A subpath (`https://example.com/books`)
is refused, because the site is built to be served from `/`. Three things the deploy
does not do for you:

- **The host needs a proxied DNS record**, because a route only runs for a hostname
  Cloudflare proxies; without one the name does not resolve and no request reaches
  the Worker. With nothing else on that host, add a proxied `AAAA` record pointing
  to `100::`, Cloudflare's placeholder for an originless host
  ([Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/#set-up-custom-domains-or-routes-correctly),
  [originless setups](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/#originless-setups)).
- **`www` is not covered**: only the exact host is routed. Send `www` to it with a
  [redirect rule](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/),
  which needs a proxied record for `www` too.
- **Anything else on that host stops answering**, apart from Ask's two `/api/chat`
  paths, which are more specific than `<host>/*` and win.

**Everything you upload stays public at its own address.** The site config turns
preview URLs on (`previewUrls: true`), so every `deploy:site` and every
`preview:fixture` leaves a version with its own `workers.dev` preview URL, and your
`workers.dev` address is public too. Marking a book `private: true` later takes it
off the next deploy only, never off a version already uploaded; how to take those
down is in [published Thoughts, and taking them back](#pnpm-deploysite--published-thoughts-and-taking-them-back).
Set `previewUrls: false` in `packages/site/cloudflare.config.ts` if you want no
version URLs at all.

Two values are taken on trust, and Cloudflare, not this repo, checks them:

- **A zone id** is passed as given. A zone *name* is looked up inside the account
  you deploy to and checked to hold the host; an id is not checked against the
  host here, so prefer the name unless you have a reason not to.
- **A `workers.dev` `SITE_URL`** is checked for the site Worker's name, not for your
  account's subdomain. Copy it from the first deploy's output rather than typing it:
  a wrong subdomain puts another account's address in the page's link preview.

**The whole of it, in order:**

1. `pnpm exec cf auth login`, once: every `cf` call uses that login, and `cf`
   reads no `.env` of ours. Set `CLOUDFLARE_ACCOUNT_ID` if the login holds more
   than one account.
2. The four names above, and `STACKS_VAULT`, in `.env` (`.env.example` says each).
3. For Ask, on a zone: apply `infra/` ([its README](../infra/README.md): the
   rate rule, the AI Gateway `stacks-ask` with its spend policy and the Health
   Check, with `TF_VAR_host` and `TF_VAR_zone_id` the same host and zone), then
   `pnpm deploy:ask`, then `pnpm turnstile --create` for the widget on the
   site's host and `PUBLIC_TURNSTILE_SITE_KEY`.
4. `pnpm deploy:site`. Its gates and refusals are the sections below.

Each deploy prints the Worker and the route it carries; `--dry-run` shows both
and uploads nothing.

## `pnpm deploy:site` — the branch guard

**It publishes `main` and refuses anything else**, before the gates rather than
after minutes of them. Every worktree reads the one `.env`, so the command looks
identical from each of them, whatever branch it is on. `--any-branch` is the
deliberate override, and a detached HEAD is refused because nobody could say
afterwards what went out. `--dry-run` and `--check-only` are exempt: neither
uploads, and a dry run from a feature branch is how you would check this path before
merging it. Pinned by `gates/deploy-branch.test.ts`.

**It also refuses unsaved or unmerged work on `main`**: a change to a tracked file that
is not committed, or a `main` that is not the `main` on GitHub, which it fetches first.
Each refusal says what to do next. `--dry-run` and `--check-only` say it and go on.
`--any-branch` clears the comparison with GitHub's `main` and never the uncommitted
changes. When git or GitHub gives no answer within a minute, it refuses. `pnpm deploy:ask`
does the same, and
`pnpm turnstile` reads the same facts (`scripts/lib/checkout.ts`).

**`--stop-after-record` runs as far as the trend record, and stops.** It exits
0 once the record has printed and before anything judges it, so no stale or
absent record decides where the run ends, and nothing is built or published. It
clears nothing: the branch guard runs before it and still refuses — unless
`--dry-run` or `--check-only` skipped the guard, in which case reaching the stop
proves nothing about the branch. It exists so G17's test can drive the real
checkout past the guard on a pull request without being able to deploy.

## `pnpm deploy:site` — the upload, and what it refuses

**Before the upload it checks the real `dist/`**, with the rules `gate:public` applies
to a fixture build: the gates prove the code path with fixtures and say nothing about
the folder about to go out. It also refuses a build that holds a fixture book, which
means the real build did not run last. No flag clears a problem; `--check-only`
reports it and goes on, since it uploads nothing.

**The upload runs the `cf` the lockfile holds**, by its entry point in the root
`node_modules` (`node_modules/cf/bin/cf`) under the deploy's own Node, with no
shell, not a version fetched at deploy time and not whatever `cf` a PATH lookup
or a package folder's `.bin` would find. ⚠️ **That holds only with `cf`'s delegation
off**: unless `CF_DELEGATION` is set to anything non-empty, `cf` hands the run to
whichever `cf` the folder it runs in resolves, a package's own `node_modules/cf` first
(`node_modules/cf/dist/delegate-*.mjs`), and the pin check below reads only the root
copy. So every script sets `CF_DELEGATION=1` beside the telemetry switches. `cf` is an exact-pinned root devDependency, so
the lockfile's release-age window and trust policy cover the one install that
carries the Cloudflare credential, and G67 (`release-age`) holds the pin and
holds every script that runs `cf` to that one form
([its row](gates.md), [ADR-0235](adr/0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md)).

**It uploads the site Worker, `STACKS_SITE_WORKER` (`stacks-site` unset).** `cf deploy ./dist` runs from
`packages/site`, whose `cloudflare.config.ts` declares an assets-only Worker: no
code, every unknown path answered with the shelf's `index.html`
(`single-page-application`), the headers still set by `_headers`, and, with
`STACKS_ZONE` set, the route `<SITE_URL's host>/*` on that zone; without it, a
`workers.dev` `SITE_URL` gets no route and the Worker serves there, and a host of your own
is refused rather than deployed with no route ([Deploy your own](#deploy-your-own--what-to-set-and-what-needs-a-zone)).
The run prints which. ⚠️ **On the owner's deploy, a route, not a custom
domain**: the hostname's DNS record still points at the Pages project the site
moved from, and the route runs in front of it, so **deleting the route is the way
back** and hands the hostname straight to Pages. ⚠️ **That way back serves the build from
before the move to Workers.** The Pages project's production
deployment is frozen at the last Pages deploy, and Cloudflare will not delete a project's
production deployment while the project exists: deleting the route puts that build
back on the hostname, and a book made private since would reappear. Once the Pages
project itself is deleted, the way back is a fresh deploy to Pages. The Ask Worker's
two exact routes are more specific than `/*`, so they keep `/api/chat`.

**It refuses before the upload** unless the version in the repository's own
`node_modules/cf/package.json` equals the pin in `package.json`, because a stale
install would otherwise upload with whatever `cf` that path holds. Cleared by `pnpm install`; no flag clears it.
`--dry-run` runs it, prints the version it checked, and runs `cf`'s own dry run
(`cf deploy ./dist --dry-run`), which checks the Worker's configuration and the
assets offline and uploads nothing. It prints `to publish: pnpm deploy:site`, never the bare
upload: `cf` reads no `.env` of ours, so typed by hand from `packages/site` it would deploy the
Worker with no route, off its own host.

**The upload's environment is the shell's, less what `.env` supplied.** The
Google Books key, the vault path and every other key `loadEnv` set are left out,
except names starting `CLOUDFLARE_` or `CF_`; every `BROWSERSTACK_` name is
dropped (G9), and `cf`'s usage telemetry is switched off for the call
(`CF_SEND_TELEMETRY=false`, `DO_NOT_TRACK=1`), as is its delegation (`CF_DELEGATION=1`). The Cloudflare credential is
`cf auth login`'s store in the user profile, which the shell's user-profile
variables (`USERPROFILE` or `HOME`) still reach. **The four deploy identity names go in
explicitly**: `SITE_URL`, `STACKS_ZONE`, `STACKS_SITE_WORKER` and `STACKS_ASK_WORKER`, checked
first and then set on the child in every letter case's place, an unset one as empty, so the config
evaluates exactly what was checked.

**`cf` reads `CLOUDFLARE_*` names from one place on disk**: the `.env` and
`.env.local` in the folder it runs in, and an environment variable beats either
file. The upload runs it from `packages/site`, so the repository root's `.env`
does not reach it.

**After a `cf` bump merges, run `pnpm install` before the next deploy**: the
refusal above is that reminder, and it fires after the three gates, so run the
install first and save the minutes. **Only a real deploy shows** that `cf`
reaches its login through that environment; it fails safe, since a failing upload
publishes nothing. A variable that only `.env` supplies, a proxy setting say, does
not reach the upload unless it is a `CLOUDFLARE_` or `CF_` name.

## `pnpm deploy:site` — what it checks after the upload

**After the upload it asks the live site which build it is serving**, and then
compares every cover the build produced against what the origin actually serves.
Every build stamps `index.html` with a hash of itself, because covers keep their names
and mostly their bytes from one deploy to the next, so they cannot say which build is
live. The cover check is for the opposite case: a cached copy with the right name and
an older image. The build check waits out edge propagation before complaining. A stale
build or cover is a warning, since the upload itself worked.

The cover check downloads each cover, the larger copies a held book shows included,
and compares its **bytes** with the build's: the site Worker answers a `HEAD` without a
`content-length`, even for a cover it has. A download that breaks or takes over 30
seconds is asked for once more. A cover
that comes back as something other than an image is named and not compared: the site
answers a path it does not have with the shelf's page. A build with no covers skips
the check and prints nothing.

It also compares the live page's `connect-src` with the shape the build
produced, and a difference fails the run; the Analytics switch that changes
that shape is described in [Analytics](#analytics) below.

**Both checks read the HTTP status before the body, and say "refused" rather
than guessing.** Bot protection answers a non-browser client with a *challenge
page*, HTML with no build stamp, which read as content looks like a stale build.
A refusal is retried, and reported only after every attempt. **Do not try to make it
pass by sending a browser user agent**: that was measured and does not work
([ADR-0027](adr/0027-deploy-check-reports-refusal.md)). What to change instead is in
[The deploy check and the zone](#the-deploy-check-and-the-zone).

## `pnpm deploy:site` — published Thoughts, and taking them back

A public build ships each public book's `## Thoughts` section as
`notes/<id>.json` (invariant 2), and `stacks build --public` prints how many
files it wrote: a count, never a title. The deploy publishes them with no pause
of its own. **Nothing publishes until a real note has a `## Thoughts` section
with text in it**, and the first deploy that does needs the owner's approval.

**What a section may hold.** Plain prose ships: paragraphs, `###` and deeper
subheadings, a thematic break, one level of bullet or numbered list, emphasis, and links
written with their address, `[text](address)`, of which only the text shows —
`[[wikilinks]]` flatten to their alias alone, or to their note's name without its
folder. Any other shape withholds the **whole** section, and the build warns naming the
note and the shape, never quoting it: a quote or callout, code or a code fence, a nested
list, a table, HTML, a link whose address is written in angle brackets, `[text](<My
Note.md>)`, a link definition, an image or embed, a `[[wikilink]]` straight before `(…)`
or a defined `[name]`, a link whose own text sits in square brackets, a line with `##`
straight before its text, a footnote, a Dataview field, a character reference such as
`&amp;`, a web address, an `About` heading or a lone `About` line, or **two `$` anywhere
in the section, escaped or not**, since they may be math — write one price as words. A
`%%` comment, a code fence, a `$$` or HTML anywhere **above** the section withholds it
too, because Obsidian may draw those blocks differently from the parser. A section over
8,000 characters is withheld, never cut, and a note body over 20,000 withholds its
section unread, since the parser slows sharply on some shapes past that. To publish a
withheld section, rewrite the shape the warning names. The reasons are
[ADR-0106](adr/0106-thoughts-ship-only-plain-prose.md) and
[ADR-0107](adr/0107-thoughts-are-read-by-a-commonmark-parser.md); every rule is in
`packages/core/src/adapters/thoughts-section.ts`.

**`stacks add` and `stacks enrich` write a provider description under
`## About`, as a quote.** Each skips a note in four cases, and warns which note
it skipped:

- the note holds a line ending other than LF or CRLF;
- the description is over 8,000 characters as it would be written;
- it would carry the note body past 20,000 characters;
- the parser fails on the note.

A skipped note gets its description on a later run, once the cause is fixed or
is removed. **If a description ends up in your Thoughts**, because its
`## About` heading was demoted or deleted, the quote withholds the whole
section. Restore the heading, or delete the quoted text. ⚠️ **Do not take the
quote marks off instead**: that publishes the description as your own words.
If `stacks enrich` has run since the heading went, it wrote a fresh
`## About`: delete the stranded quote rather than restore its heading.

**Withdrawing a section takes two moves, and the second is outside this repo.**

1. **Delete or empty the section and deploy.** The build prunes `notes/` to
   exactly the files it wrote, and the `/notes/*` block in `_headers`
   revalidates, so the production address and browsers drop it.
2. **Take down the earlier copies**, or put their addresses behind Cloudflare
   Access. Every version of the site Worker keeps its own preview URL while
   `previewUrls` is on in `packages/site/cloudflare.config.ts`, and every Pages
   deployment from before the move keeps its own address under the project's
   `pages.dev` host until it is deleted. Each still serves what it shipped to
   anyone holding that address; turn preview URLs off and deploy, and delete the
   Pages deployments. The project's production deployment, frozen at the last
   Pages deploy, cannot be deleted while the project exists: deleting the project
   is what removes it. The prune cannot reach them. Third-party caches and web
   archives are beyond both moves.

**To switch the stage off**, set `PUBLISH_THOUGHTS` in
`packages/core/src/publish.ts` to `false`. It then reads no note and writes no
file, but still prunes, so the next build empties `notes/` and the next deploy
takes every file off the production site. **Never undo it with a bare revert**:
a revert removes the prune with the stage, and the files the last build staged
into `packages/site/public/` reach `dist/` and deploy again. Keep the
`/notes/*` block. **The gates follow the switch**: G2's presence and mark tests
and `gate:public`'s presence check read `PUBLISH_THOUGHTS`, and switched off
they assert that no notes file and no `thoughts` mark ships, so
`pnpm deploy:site` runs the takedown through its own gates. G2's other split
tests force the stage on, whatever the constant says.

**Held copies come off the same way.** A public build also ships a 1200px
copy of each public cover over 512px, in `held-covers/`. To take
them all down, set `PUBLISH_HELD_COVERS` in `packages/core/src/publish.ts` to
`false`: the stage stages nothing and still prunes, and `gate:public`'s held
checks follow the switch. Never a bare revert, and keep the `/held-covers/*`
block. Earlier Worker versions and Pages deployments keep their copies at their
own addresses, as for `notes/` above, and a held copy is the larger file, named
for its book. **To finish a takedown, take those addresses down as step 2
above says** — and the same goes for **one book**: making a book `private`, or
replacing its cover, after a deploy removes its held copy from the next
deployment only. This project has no access policy on those addresses, so every
earlier one stays public until it is taken down; an access policy covering them
would make this step unnecessary, and nobody has yet checked that one covers
them all.

## `pnpm deploy:site` — the trend panel, and what a stale record refuses

**Before anything else it prints the trend record**, because a trend is obliged
to reach a person on a cadence and the deploy is the cadence this project has.
The panel is fixed in order: *is this real* — the run that produced the score,
its pull-request window, and each scope's delta — then *is this bad*, each scope
against its own history and never against a target line. Per-mutant resolution
comes from this machine's last `pnpm mutation:run`, so it may be a different run
from the score; the panel says so. **The score never refuses.**

**What refuses is the instrument.** Every CI-written series has a **3-day**
bound, checked **per series**: one going quiet while the others stay healthy is
the failure the record exists to expose, and an aggregate check cannot see it. A
gated series with **no sample at all** refuses exactly as a stale one does.

**Deploy judges what the last `pnpm trend:sync` imported**, named by the main
checkout's `.trend/state.json`, which is what makes the sync the route past the
refusal. A stale store has two causes wearing one face, so the refusal spends
**one anonymous fetch of the branch tip** and says which it is: *newer rows on the
branch* means run `trend:sync`, *a branch no fresher* means the nightly has
stopped, with the Actions link. That fetch changes nothing the check reads, so a
second `deploy:site` never clears the refusal by being run twice —
[ADR-0060](adr/0060-the-deploy-reads-the-mirror-and-the-probe-never-moves-it.md).

**No flag clears it**, and `--check-only` reports instead of refusing: it uploads
nothing, and a mode whose job is asking a live origin what it is serving must not
be blocked by the age of a local record. `--stop-after-record` never reaches the
verdict, and publishes nothing either. Gated by **G39**
(`metrics-freshness`) in [`docs/gates.md`](gates.md).

⚠️ **Honest cost: if you go a long time without deploying, you go that long
without learning.** Nothing in the design fixes that.

## `pnpm deploy:site` — the mutation floors, the complexity caps, and what they refuse

**Every floor and every cap ships `unarmed`, so today none of them refuses a deploy on
a number.** They live in `stryker.floors.json`, beside the Stryker config the hash
below ties them to, and the block prints at every deploy: each scope's state, how far
its calibration window has filled, and how long it has sat unarmed.

**Arming is a human judgement, per scope, after that scope's window fills** —
consecutive healthy nightlies covering **ten distinct trees**, no gap over three
days, all scored under the same configuration. Ten *trees*, not ten runs, because
several nightlies can measure one commit
([ADR-0084](adr/0084-the-counting-stamp-is-behaviour-not-a-version.md)). The floor is
the lowest score observed across that window, applied **once, at arming**. Type the
value the deploy prints beside `armable`: it is that lowest score rounded **down** to a
hundredth, because rounding to nearest can give a floor above a score the window
holds. After arming, a floor moves up only, by hand, and **re-deriving is lowering**.
A complexity cap is the same thing upside down: the highest count its window held, and
it only falls ([ADR-0068](adr/0068-the-complexity-cap-only-falls.md)). Nothing in the
tooling arms anything.

What the deploy refuses, and **no flag clears any of it**:

| Refusal | What it means |
| --- | --- |
| **breached floor or cap** | an armed scope scored under its floor, or counted over its cap. For a floor it names the scope, the score, the floor, and — when a local mutation report exists — what one mutant is worth in that scope |
| **unaccounted scope** | `stryker.scopes.json` declares a scope that `stryker.floors.json` does not name, or names without a cap. It would be measured by every run and held by nothing |
| **orphan entry** | the floors file names a scope nothing declares |
| **configuration mismatch** | the run was scored under a different Stryker configuration, or counted under a different counting rule, from the one these numbers were derived under. ⚠️ **A run stamped with a *different* hash refuses whatever is armed.** A run carrying **no** hash is a record from before the stamp existed, and refuses only once there is an armed number to protect |

Just before that block, a declared scope whose files exist and which **scored no
mutants in this machine's last run** refuses too (G38); `--check-only` only warns.

⚠️ **The absence of an override is the design, not an omission.** A blanket flag would
get reached for on a stale record, a blameless dead pipe, and silently clear the floor
at the same time. The only way past a breach is a committed lowering: a one-line diff
in `stryker.floors.json` plus a `notes` line saying why, in a pull request, because
deploy runs from `main` ([ADR-0061](adr/0061-the-mutation-floor-refuses-deploy.md)).
**So a breach can hold up a deploy that only adds a book**: the lowering is meant to be
visible, not avoidable.

**`--dry-run` runs all of these and uploads nothing**, which is the honest way to
watch one fail on purpose. **`--check-only` does not reach the floors block at all.**

⚠️ **No flag skips the gates**
([ADR-0064](adr/0064-no-flag-skips-the-deploy-gates.md)). **An option it does not know is
refused before anything runs**, by name and beside the ones it does, so a mistyped
`--dry-run` is never a deploy.

**The flags in the `deploy:site` sections are the roster.** `gates/deploy-flags.test.ts`
(**G45**) holds every section whose heading starts with that command to
`scripts/deploy.ts` in both directions, so a flag documented here and unread, or read
there and undocumented, is a red build. ⚠️ **The gate reads a flag as a code span**, so
name any other flag in prose, as the retired one above is. That includes the four this
command merely forwards: --public, --vault and --assets go to `stacks build` and
--filter to pnpm, and none of them can be typed at `deploy:site`.

`ignored` — the disable-directive counter beside each floor — is gated at merge, by
**G43** (`ignored-mutants`) in [`docs/gates.md`](gates.md). There are zero such
directives in this repo, so any increase is a real event.

## `pnpm deploy:ask`, `pnpm evals:ask` and `pnpm ask:status` — the Ask the library Worker

How the Worker works is in [its design patterns](spec/ask-the-library/02-design-patterns.md).
All three are owner-run and none is a gate.

**`pnpm deploy:ask` publishes `packages/ask`** with `deploy:site`'s guards and its
own: `main` only (`--any-branch` overrides; `--dry-run` skips it), the lockfile's
`cf` refused unless it equals its pin, and an environment narrowed to `cf`'s own
names. The Worker is configured by `packages/ask/cloudflare.config.ts`. **It
builds once and ships that build**: `cf build` writes the Worker under
`packages/ask/.cloudflare/output/v1/workers/default/`, the script refuses a built
`worker.config.json` that samples any log or keeps invocation logs, and a built
file that holds the vault or checkout path, and then `cf deploy --prebuilt
--provision=false` uploads exactly what was checked. G67 holds the file to
running `cf` by its entry path, with no shell. It runs before `deploy:site`.
**It refuses without `STACKS_ZONE`**, on `--dry-run` too: the Worker answers on the site's
own host at `<host>/api/chat` and `<host>/api/chat/health`, two routes on that zone, and a
site on `workers.dev` has none ([Deploy your own](#deploy-your-own--what-to-set-and-what-needs-a-zone)).
`pnpm ask:status` reads the logs of `STACKS_ASK_WORKER` the same way.

- **`--dry-run`** builds, runs both checks, and uploads nothing.
- **`--ai-off`** deploys with `ASK_AI_ENABLED` false and no commit: the emergency
  switch, to be committed afterwards. It does not ask GitHub what its `main` is, so it
  works in an outage; uncommitted changes still stop it. **`--ai-on`** turns it back on.
- **A plain deploy reads the live value first** and refuses to turn a switched-off
  Worker back on without `--ai-on`. ⚠️ **It also refuses when it cannot read the
  value**, and the read (`cf workers deployments list`, then `cf workers versions
  get`) has only been run against fakes, and no live run is recorded.
- **`--gateway <id>`** deploys `main` against a test gateway, only to see
  its spend cap stop the Worker. A plain `deploy:ask` afterwards puts the real one back.

**`pnpm deploy:site` and the Turnstile site key.** The drawer's `PUBLIC_TURNSTILE_SITE_KEY` is read at build
time (`.env.example` says where to set it), and `deploy:site` refuses to upload a page built with it
empty or with one of Cloudflare's test keys, on `--dry-run` as well; `--check-only` builds nothing and
skips it.

**`pnpm evals:ask`** asks its questions (the ten, the memory cases and the search-tool cases) twice through the
Worker's own answer code, over the real public build in
`packages/site/dist` (`--site` names another folder), and refuses a library built
from the fixture vault. Every model call is `cf ai run` under the owner's `cf` login: the
lockfile's `cf` behind its pin check, run by its own entry point from `packages/ask`, with
`cf`'s usage telemetry off. `CLOUDFLARE_ACCOUNT_ID`, when set, names the account, and nothing
prints it. ⚠️ **The calls go straight to Workers AI, through no gateway**, because `cf ai run`
has none, so **no spend limit stands in front of an eval run**
([ADR-0235](adr/0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md));
`--gateway` is refused, and so, before any call, is an option it does not know or one without its value. It prints, per question, the tools called with their arguments, tool errors, model calls, Neurons, the answer and a hand-check sheet, writes the full transcript, with the model's reasoning per call, to `--out` (default: the system temp directory, outside the repo), asks 18 cases twice,
spends real Neurons on the account (943 and 650 for the two recorded passes,
[ADR-0136](adr/0136-ask-the-library-runs-on-deepseek-v4-1-flash.md)) and is outside CI, because G21
forbids live calls. Neurons print as the responses reported them (`usage.neurons`, when every model call of the
question carried it) or, marked `~` and "estimated", from the model's published rates. A case also fails when
its answer still holds the follow-ups marker the Worker should have cut off. A failure prints its answer: the session that runs it records
whether the check or the answer was wrong. The two "was it any good" cases print
their answer even on a pass, because only a person can see an invented reason.

**Running the Worker locally with AI.** `pnpm --dir packages/ask exec cf dev --port 8787
--strictPort` serves the Worker through its Vite dev server on port 8787, where the site's
`/api/chat` dev proxy expects it. Its secrets come from `packages/ask/.dev.vars`, and its
local state goes to `packages/ask/.cloudflare/state`. The config names the real gateway,
`stacks-ask`, so for a local run set
`STACKS_ASK_GATEWAY_ID` to a test gateway in the shell that starts `cf dev`; with no gateway of
that name on the account, every question falls back to search within milliseconds. The AI
binding reaches Cloudflare,
so a local answer spends real Neurons. ⚠️ **`cf` sends usage telemetry by
default.** The scripts switch it off for every call they make, and the "ask worker"
entry in `.claude/launch.json` sets `CF_SEND_TELEMETRY=false` and `DO_NOT_TRACK=1`, with
`CF_DELEGATION=1`; a `cf` command typed by hand gets none of them. `cf cli telemetry disable`
switches telemetry off for good on a machine (`cf cli telemetry status` says whether it is off), and
`DO_NOT_TRACK=1` in the shell works too. The log says why a question fell back:
`reason` is `budget` (with `code` 2045 from the deprecated spend limit, and no `code` from a gateway policy), `timeout`, `blank` or `error`; `toolCalls` counts the model's tool calls; and `code` is the
platform's four-digit code when its message starts with one (such as 3043); it is digits only.

**`pnpm ask:status`** prints, for each completed UTC day still whole in Workers Logs,
the questions, outcomes by reason and limit, Neurons, AI time, and how many visitor-days
reached 1, 5, 10, 20 and 30 questions
([how the totals are read](spec/ask-the-library/02-design-patterns.md#daily-totals-are-read-by-hand-and-a-gap-is-shown)).
It reads `CLOUDFLARE_ACCOUNT_ID` from `.env` (`pnpm exec cf auth whoami` prints it).
**`ASK_STATUS_TOKEN` comes first when it is set**: an API token with one permission, **Account →
Workers → Metadata Read-only** (the current group; it covers observability, and the legacy
"Workers Observability Read" is the fallback), with an expiry and nothing else. It reads
every Worker's logs on the account, and is kept in plaintext `.env` on the owner's choice.
**Without it, the query goes through the owner's `cf` login**: `cf o11y telemetry query`, the
lockfile's `cf` behind its pin check, run by its own entry point from `packages/ask` with
`cf`'s usage telemetry off. Only its exit status is read on a failure, never its output, and
a refusal says the login may lack a Workers Observability scope.

- **A day is read** once it ended an hour ago, and only while all of it is kept: 7 days
  of logs. Run it at least every 6 days; a day missed is a gap on the page, never a low number.
- **Every reply is checked against Cloudflare's documented shape** and refused on any
  difference, a sampled count or a reply at the group limit included. The one exception:
  a sampled outcome count prints with `, sampled` and does not refuse. A refused day
  writes nothing, prints its status only, and is read again by the next run.
- **`--record`** also writes each day to `.trend/local/<day>-ask.prom`, which
  `pnpm trend:sync` imports, and the Ask page in Grafana draws. It refuses from a linked
  worktree, since that checkout's `.trend/` goes with it, and never rewrites a day.
  ⚠️ **Pass it only after the owner's first check has passed**: one day's Neurons are
  within 5% of the `stacks-ask` gateway's own cost for that day and not above it, and one
  stored log line, read in full, holds nothing a visitor sent. No run of that check is
  recorded yet. The shape is Cloudflare's documented one, corrected by the first deployed
  day's replies. **To undo a record**, delete its file and run `pnpm trend:sync --rebuild`;
  it can be written again only while its logs are kept.
- **`--day YYYY-MM-DD`** reads that one day alone, and refuses one that has not ended an
  hour ago or is no longer whole. Use it with `--record` to leave out a day the logs hold
  only part of, such as a deploy's first.

## `pnpm turnstile` — the Ask the library Turnstile widget and its secret

Why a script makes the widget: [ADR-0135](adr/0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md).
**Owner-run at a terminal, and never by an agent**: it needs the owner's API token typed at a prompt and the owner's
`cf auth login`. It is not a gate, and the agent guard does not refuse it; what stops
an agent is that it has no token and no terminal.

```bash
pnpm turnstile --create    # once, after pnpm deploy:ask: make the widget, set TURNSTILE_SECRET, print the site key
pnpm turnstile             # rotate: a new secret on the widget, set on the Worker (old one valid for 2 hours)
pnpm turnstile --sync      # set the widget's current secret on the Worker, rotating nothing (recovery)
pnpm turnstile --dry-run   # with any mode: print the calls; prompt, send and run nothing
```

**The token.** Make a Cloudflare API token with **Account > Turnstile > Edit** ("Turnstile
Sites Write") on this one account and nothing else, with an **expiry within 24 hours**
(the script reads it back and refuses a longer one or none; it cannot check scope). It is
**typed at the script's no-echo prompt**, never taken from an environment variable, a flag
or a file, and the script refuses when stdin is not a terminal. **Delete the token in the
dashboard when the run ends**; every successful run says so. **Wait for the prompt before typing or
pasting the token**: an empty Enter is asked once more, and a paste that arrives before the prompt
would reach the shell. A pasted token may stay in the clipboard history: type it, or use a password
manager's typing feature.

**What it refuses before it asks for anything** (no flag clears these): off `main`, a dirty
tree or a `HEAD` that is not `origin/main` (except `--dry-run`); a `cf` that is not the
pin; the shell, the repo root `.env` or `.env.local`, `packages/ask/.env` or `.env.local` (the
two files `cf` reads, since it runs from there), or the main checkout's `.env` naming
`TURNSTILE_API_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CF_API_TOKEN`, `CLOUDFLARE_API_KEY`,
`CF_API_KEY`, `CLOUDFLARE_EMAIL`, `CF_EMAIL`, `CF_API_BASE_URL`, `CLOUDFLARE_BASE_URL` or a
`CLOUDFLARE_API_BASE_URL` that is not Cloudflare's own (each would replace the owner's `cf`
login, put a token on disk or move the API host; **close the shell that held the Terraform
token first**); `NODE_TLS_REJECT_UNAUTHORIZED` in the shell unless `1`; `NODE_EXTRA_CA_CERTS`,
`NODE_USE_SYSTEM_CA` and `NODE_USE_ENV_PROXY` in the shell, and a `NODE_OPTIONS` holding
`--use-env-proxy`, `--use-system-ca`, `--use-openssl-ca` or `--tls-keylog`, in either the dash or the
underscore spelling Node reads as the same (the first three change who the script's own requests
trust or go through, and `--tls-keylog` writes their TLS session keys to a file; Node reads them for
its `fetch` as well as `cf`'s); and an account id
(`CLOUDFLARE_ACCOUNT_ID` or `--account`) or site key (`PUBLIC_TURNSTILE_SITE_KEY` or
`--sitekey`, for rotate and sync) of the wrong shape. Refusals name the place and the
name, never a value. The account id is not a secret to Cloudflare, but `--account` and a
`$env:CLOUDFLARE_ACCOUNT_ID = ...` line land in PowerShell history; that is accepted.

**Then, in order:** the typed token must verify as active with an expiry within 24 hours;
the Ask Worker (`STACKS_ASK_WORKER`, else `stacks-ask`) must exist (a read-only `cf workers deployments list`, parsed and never
printed), or the script says to run `pnpm deploy:ask` first, so it never creates a widget or
rotates a secret it has nowhere to store; the widget must be named `stacks-ask` with exactly
`SITE_URL`'s host as its domain, checked before a rotate and again on the response; then
the change, then `cf workers secrets update TURNSTILE_SECRET --type secret_text` with the secret
on **stdin only**, then `cf workers secrets list` to confirm the name is there (the value is never read). A create is
`name: stacks-ask`, Managed mode, other fields at their defaults; a rotate always sends
`invalidate_immediately: false`.

**What it prints.** The site key (public), the time the old secret stops working, and its own
messages. It never prints the secret, the token, a response body or any `cf` output (only its
own success line and a count of the lines withheld), and the account id appears as
`<account>`. An error it did not raise prints only its class. Run the read-only `cf`
command by hand, from `packages/ask`, to see `cf`'s own error.

**If something fails after a secret exists**, the secret is still at Cloudflare:
`pnpm turnstile --sync` reads it back and sets it. It is safe whether or not the failed put
landed. After a rotate, the old secret works for 2 hours, so the site keeps answering while you
sync; after a create the Worker refuses every question until the sync. A create that timed out
may have made the widget: `pnpm turnstile --create` again lists by name and, if it exists,
prints its site key for `--sync --sitekey <key>`. A second rotation inside the 2-hour overlap is
refused by Cloudflare. A 4xx answer means nothing changed, and the script says so; a 5xx, a 2xx that says
`success: false`, or an answer it cannot read, does not say whether the rotation ran, so the script says that instead and
names `--sync`.

**`cf` runs under its own rules.** Every call is the lockfile's `cf`, run by its entry path under
Node with no shell from `packages/ask`, whose
`.env` and `.env.local` are refused above, with an environment built from an **allowlist** of
what the spawn and the login store need plus forced values, which beat any file: the run's
account id, Cloudflare's API base URL, `NODE_TLS_REJECT_UNAUTHORIZED=1`, telemetry off
(`CF_SEND_TELEMETRY=false`, `DO_NOT_TRACK=1`), delegation off (`CF_DELEGATION=1`) and log sanitising on. The allowlist leaves out
`XDG_CONFIG_HOME` and `CLOUDFLARE_AUTH_PROFILE`: if the login relies on either, the Worker check
refuses and says so. G67 holds the entry file to that form, and the module to naming `cf`
nowhere.

**Accepted, and recorded in the ADR:** the secret stays readable at Cloudflare by any token with
Turnstile Sites Read or Account Settings Read (true of every widget); the secret and the token sit
in this process's memory for one run; there is no mode that invalidates the old secret
immediately (the dashboard's rotation remains); and a hostile process running as the owner is out
of scope. ⚠️ **Nothing here has run against Cloudflare**: the account-token verify path, the
error a second rotation gets, a site key's exact length and `cf`'s output are unverified until
the first run, and each fails closed.

## `pnpm preview:fixture` and `scripts/browserstack-local.ts` — the room on a real device

[ADR-0165](adr/0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md). Neither
is a gate. **A session starts the bridge itself, without asking, and stops it when done**
([ADR-0283](adr/0283-a-session-starts-the-browserstack-bridge.md)); the preview, a public address, is the
owner's to run. **Both carry the fixture build and nothing else**: each
builds the 50-book vault into a scratch `dist/` under `artifacts/room-devices/`, runs G20's rules and
the fixture-marker check on it, and serves or uploads that folder alone. ⚠️ They stage the fixture into
`packages/site/public/` as `gate:public` does, so a real deploy builds after them, as `deploy:site` does.

```sh
pnpm preview:fixture --dry-run           # build, judge, print the upload command
pnpm preview:fixture [--probe [--control]]   # upload; the probe at the worker's path; --control must come back RED
pnpm preview:fixture --delete            # a preview is public until deleted: delete it once read
pnpm exec tsx scripts/browserstack-local.ts --key-file   # the bridge; runs until stopped
pnpm exec tsx scripts/browserstack-local.ts --stop       # stop it, from the same checkout
```

The upload is one named preview of the site Worker (`STACKS_SITE_WORKER`, else `stacks-site`): `cf previews deploy` from `packages/site`
under the constant name `preview-fixture`, with the deploy identity checked and passed as
`deploy:site` passes it, and `--delete` runs `cf previews delete preview-fixture
--worker <site worker> --force`. ⚠️ **`--delete` removes the named preview, not the version behind
it**: the upload also made a version of the site Worker, and that version's own preview URL keeps
serving the fixture build until preview URLs are turned off in
`packages/site/cloudflare.config.ts` and the site deployed. A name that reads as `main` or the
production branch is refused. Read
the `_headers` block on `/rooms/basis/ktx2-worker.js`, the probe (`/probe.html`: green is `eval` reached and
`fetch`, `worker` and `importScripts` blocked) and the room's transfer size there.

**One copy of BrowserStack's program serves every worktree**: the bridge runs the one in the main
checkout's `artifacts/browserstack/`, wherever it is started. Windows asks about network connections
once per program path, so never fetch a copy into a worktree. When the shared one is missing, the
bridge says so and names the command that checks who signed the program and puts it there:
`node scripts/check-local-binary.ts --shared`. `--binary <path>` runs another copy. On macOS
`--shared` refuses, because BrowserStack's signed list names Linux builds only: use `--binary` there.

**To look at a change yourself on a real phone before a merge**, beside [the check](#by-hand-from-a-branch) and never at the same time: start the bridge in the background, wait for its line
*"the bridge is up"*, open `http://bs-local.com:8766/` on a phone through the owner's
BrowserStack connector with BrowserStack Local on, then end the phone's session and run `--stop`. The plan allows five devices at once and the check
after a merge takes three, so open two at most. Keep the default port: a second
bridge on this machine then refuses to start, where on another port a phone could reach the wrong one. Never share a session's `public_url`: it carries a
token. A bridge nobody stops ends itself after an hour. `--stop` reaches only the bridge its own
checkout started.

The launcher's `--only`
names `localhost`, `127.0.0.1` and `bs-local.com` on one port, and sends the key by a temp `--config-file`. The program starts with its own local pages off (`--disable-dashboard`). `--key-file` reads `~/.config/browserstack.env`, so nobody types or reads the key. Without it the key comes from the environment. **Set it there without typing it**, or the shell keeps it in its history: PowerShell `$env:BROWSERSTACK_ACCESS_KEY = Read-Host -MaskInput`, bash `read -rs BROWSERSTACK_ACCESS_KEY; export BROWSERSTACK_ACCESS_KEY`; likewise the username, and clear both in that shell when the run ends, as every later command in it inherits them. **The key** is otherwise read only by `scripts/check-devices.ts` and `scripts/ios-swipe-check.ts`: the
deploys, `preview:fixture` and the launcher refuse a root `.env` or `.env.local` naming a `BROWSERSTACK_`
variable, and `uploadEnv` drops them (G9). ⚠️ The binary's ports (45690, 45691) are fixed: on a machine
with a hidden Windows reservation over them it dies with `SYS_CONFLICT`, though nothing shows as using them.

### A finger on the open book, before a merge — `scripts/ios-swipe-check.ts`

`pnpm check:devices` swipes the open book on an iPhone and a Pixel, and [its run from the
branch](#by-hand-from-a-branch) covers anything that touches `held-flat.ts`, the held pages' stacking or
`CSS3DRenderer`'s layer. This is the same swipe alone, on one phone, to diagnose it or to try the live site. iOS will not start a scroll inside that layer, and only a
real iPhone shows it, since a script that sets `scrollTop` scrolls where a finger cannot
([ADR-0151](adr/0151-the-open-book-reads-in-a-flat-layer.md)). It is
[not a gate](gates.md#not-gated-deliberately): it needs the owner's BrowserStack account.

```sh
pnpm exec tsx scripts/ios-swipe-check.ts --local     # the branch's fixture build, on an iPhone, with the bridge above running
pnpm exec tsx scripts/ios-swipe-check.ts --local --device "Google Pixel 9" --os 15 --browser chrome
pnpm exec tsx scripts/ios-swipe-check.ts             # the live site
```

It opens the book with the longest Thoughts, swipes its page and passes when the page scrolled 100 px
or more with the book still open and no fallback to painted shadows. `--local` first refuses unless every title being served is one the fixture generator writes.
The key comes from `~/.config/browserstack.env` and is never printed, in a URL or on a command line.
Chrome on iOS is WebKit too, so the Safari result stands for it. The script's own header lists the
other flags: `--premise` tries the live page in a flat layer, and `--serve` and `--check-served` serve
and check `packages/site/dist` without the bridge. For those, build the fixture site there first, and
build nothing else there while it is served: the phone would load it. The bridge needs neither, since it
builds a copy of its own:

```sh
pnpm fixtures:50
pnpm stacks build --public --vault fixtures/vault-50 --assets packages/site/public
pnpm --filter @stacks/site build
```

## `pnpm worktree <branch>`

`pnpm worktree <branch>` adds a second checkout beside this one — `../stacks-<branch>` —
runs `pnpm install` in it, and tells you which `.env` it will read. Both of
those are needed because `node_modules` and `.env` are gitignored, so a bare
`git worktree add` produces a checkout where every command fails for a reason
that has nothing to do with the branch.

**Origin is fetched first, before anything is decided, and what you were given
is always printed.** Nothing here moves until somebody fetches, and making a
worktree is not that — so any base you did not check is whatever was last
pulled. That is the one failure here that says nothing: the checkout installs,
the tests pass, and the work sits on an old commit. The fetch does not fail the
command when it cannot reach the network, because being offline does not stop
the rest from working; it says so and carries on.

Three cases:

- **A new branch** is cut from `origin/main`, not from the local `main`.
- **A branch `origin` already has** is checked out from `origin/<branch>`,
  tracking it, so a branch a colleague or another machine already pushed does not
  come back as a new one of the same name, whose first push would bounce or, forced,
  take the work with it.
- **A branch already here** is fast-forwarded when it is strictly behind, and
  otherwise reported and left alone. Never merged or rebased: a branch that is
  ahead or has diverged is yours to resolve, and this command exists to make you
  a checkout.

**There is one `.env`, in the main checkout, and every worktree reads it.** It
is not copied: a copy drifts, and `STACKS_DEV_HOST=1` left behind in a stale one
keeps the shelf on the network long after anyone remembers enabling it. So
editing it changes every worktree at once, which is the point — and a surprise
if you assumed otherwise. Remove a worktree with `git worktree remove <path>`.

## `pnpm stacks covers --bigger` — swapping small covers

Run by hand, never by a build ([ADR-0258](adr/0258-a-hand-run-command-may-replace-a-cover.md)).

```sh
pnpm stacks covers --bigger             # find, show, then ask about each book
pnpm stacks covers --bigger --dry-run   # find and show; ask nothing, change nothing in the vault
pnpm stacks covers --undo "<title>"     # put one book's old cover back (no dry run)
```

It looks at every cover whose longest edge is 512 px or less, asks Apple Books and Google Books for one over 512 px, and prints the address of a local page showing each pair. **Check on that page that the new cover is the right book, and your edition of it.** The command drops most other books by title and author, but a sequel with a similar title can pass, and it cannot tell two editions of one book apart. Then answer `y` in the terminal for each cover to swap. Anything else means no. With no terminal it asks nothing, like `--dry-run`.

The title and author, or the ISBN, of every book it looks up go to Apple and Google, private books included.

A swap changes the cover file and `cover_source`. If the note's spine colour was read from the old cover, it is read again from the new one; a colour you set by hand stays.

- **"not fully checked, run again"** means a provider or an image did not arrive. Replies are cached, so a second run asks only for the missing ones. Images are downloaded again.
- **Old covers** go to `Library/covers/replaced/`, each with a `.json` record that `--undo` reads, and removes when it is done. Delete the folder whenever you like: only the undo is lost.
- **Cut off mid-swap?** The cover is whole, and `cover_source` may read `unknown`. The next `--bigger` run names the book and does not offer it. `--undo` puts the old cover back, and the book is offered again.
- **`--undo` refuses** when the cover is neither the old one nor the swapped one, because you have changed it since.
- **`--undo` restores the values** of `cover_source` and the spine colour. A comment or unusual quoting on those two lines is lost in the swap and does not come back.

The page and its images stay in `stacks-bigger-covers` in the system's temp folder until the next run.

## `pnpm stacks import audible` — a book already on the shelf

```sh
pnpm stacks import audible <file> --dry-run       # report everything, write nothing
pnpm stacks import audible <file>                 # add the new books; only report formats
pnpm stacks import audible <file> --add-formats   # also add `audiobook` to notes already there
```

The import stops at a note it can't read, a dry run too, and names it: fix the
properties at the top of that note, or save it as UTF-8, and run it again.

A book already in the vault is never imported twice. The report names it by both
titles, the export's and the note's, and says which format its note could gain. Check
those pairs before `--add-formats`: the match is by title and author, and it can be
wrong. The command keeps no copy of a note it changes, so back the vault up first.

Some notes are reported and never written to, even with the flag:

- one with neither `formats` nor `binding`, where the report gives the line to add;
- one on the wishlist;
- one whose `formats` is not a plain list, such as a list with a comment in it.

[ADR-0273](adr/0273-a-book-lists-the-formats-it-is-owned-in.md) says why.

## `pnpm mutation:run` and `pnpm mutation:score`

**`pnpm mutation:run` is a measurement, not a gate**, and nothing in `pnpm test`
or `pnpm build` calls it. (Its *dry run* is a gate, and a different thing: the
`mutation-dry-run` job in `gates.yml` runs `stryker run --dryRunOnly` on every
pull request, G70, and no mutant is tested — see
[A red dry run on a pull request](#a-red-dry-run-on-a-pull-request-g70).) It runs Stryker over the **ten declared scopes** in
[`stryker.scopes.json`](../stryker.scopes.json) — minutes on a workstation — and
`pnpm mutation:score` turns the one report into one number per scope, which is
the granularity the whole thing exists for. Stryker's own headline is a single
figure over whatever `mutate` matched, and that figure cannot say which scope
moved.

⚠️ **The scope list is the score's definition, so read
the comment at the top of `stryker.scopes.json` and
[ADR-0053](adr/0053-stryker-measures-eight-declared-scopes.md) before editing
it.** `packages/core/src` is the **non-recursive** scope, `timeoutMS` is part of
what a score means rather than a tuning knob, and every exclusion owes a *named
mechanism* — a file is out of reach because something specific puts it there, or
it is not excluded. `covers/measure.ts` has no spec and stays in the denominator
anyway, because "nothing tests it" is a gap and not a mechanism.

**`--markdown` prints the nightly's job summary** instead of the terminal
table: the same score table, then per scope the five files with the most
surviving and uncovered mutants, each with its mutants in a collapsed block,
capped at 50 per file. `.github/workflows/metrics.yml` appends it to
`$GITHUB_STEP_SUMMARY`, passing `--mutation-status`, `--artifact-url` and
`--commit`, and uploads both report files as a 30-day artifact the summary links
to. It exits 0 on every path, a missing or truncated report included — the
summary says which instead. ⚠️ The workflow calls it through `pnpm exec tsx`,
because `pnpm run` prints its own banner to stdout.

⚠️ **It is a flag and not a new script because of a hash.** A new `scripts/*.ts`
run by `tsx` would need an exclusion in `stryker.scopes.json`, which moves
`configHash`; the rendering lives in `scripts/lib/mutation-report.ts`, inside the
`scripts` scope, where its spec reaches it.

### A scoped run through athanor — the only mutation run for an agent

**An agent never runs a full mutation run**: 13–18 minutes of every core on the
owner's machine, and the hook refuses it on the host with no fallback (see
[The agent guard](#the-agent-guard--scriptsagent-test-guardts)). A scoped run
names its files with `--mutate` and goes through athanor. A command given after `--`
brings back no files, only what it prints — so the recipe sends Stryker's
own output to standard error and prints the report to standard output:

```sh
mkdir -p artifacts/stryker/scoped
athanor run -- sh -c 'pnpm exec stryker run --concurrency 4 --mutate scripts/lib/settle.ts >&2 && cat artifacts/stryker/current/mutation.json' > artifacts/stryker/scoped/mutation.json
pnpm mutation:score artifacts/stryker/scoped/mutation.json
```

One file takes seconds. `--mutate` takes a comma-separated list. `--concurrency 4` matches the
`cpus: 4` that the `athanor` key in the root `package.json` sets for every
command, rather than oversubscribe it; no cap is set for mutation alone. In PowerShell, run it under
PowerShell 7, whose `>` writes UTF-8. ⚠️ **The `>` empties the scoped report
before the run starts**, so a run that fails leaves an empty or partial file
behind: read the score only after athanor exits 0.

⚠️ **The report lands in `scoped/`, never in `current/`.** `deploy:site`'s
zero-mutant check reads `artifacts/stryker/current/mutation.json`, and a scoped
report there makes every scope it did not name read as empty, which refuses the
deploy. The `current/` in the recipe is the container's own folder, which is
thrown away with it. ⚠️ **A scoped run on the host writes `current/`
as it always has**, so delete `artifacts/stryker/current/` after
one, or `deploy:site` reads the partial report as the last run.

### A red dry run on a pull request (G70)

**The `mutation-dry-run` job runs the suite once against Stryker's instrumented
copy of the tree, and tests no mutant.** It runs on every event `gates.yml` runs
on, with no path filter, because a break comes from a spec that reads a file the
sandbox rewrites, or from a Stryker or Vitest bump, and a list of paths fails
closed on exactly the pull request it should have caught. Red means a spec
passed `pnpm test` and failed in the sandbox; the log names it after
`One or more tests failed in the initial test run`. The full run stays nightly.

**To reproduce it without a full run**, name the file the spec reads as text
**and a file the spec imports**, through athanor, with Stryker's output sent to
standard output (a command after `--` brings back no files, only what it prints):

```sh
athanor run -- sh -c 'pnpm exec stryker run --dryRunOnly --concurrency 4 --mutate scripts/lib/ask-status.ts,scripts/ask-status.ts 2>&1'
```

⚠️ **Naming the file the spec reads is not enough.** The Vitest runner narrows
the dry run to specs *related to the mutated files*, and a spec that reads a
script as text imports nothing from it, so `--mutate scripts/ask-status.ts`
alone answers `No tests were found` and reproduces nothing. Add a file the spec
does import. `--mutate` replaces the exclusions, so the command reproduces a
break an exclusion has since hidden. The guard admits the form, and a full run
(`stryker run` with neither `--mutate` nor `--incremental`) stays refused.

⚠️ **The scoped command confirms a break and cannot confirm a fix.** `--mutate`
overrides the scope's exclusions, so it stays red after the exclusion fix (it
fails at a head where the file is already excluded), and after leaving the spec
out of the dry run it most likely answers `No tests were executed`, which also
exits red. The fix is confirmed by the pull request's own `mutation-dry-run`
job, which is the unscoped dry run an agent cannot run.

**The usual fixes** differ in what they move:

- **Read the file differently.** A spec that reads a script as text asserts on
  what the sandbox rewrites. Read it from a place the sandbox does not copy, or
  assert on behaviour. Nothing here moves.
- **Leave the spec out of the dry run**, in `vitest.stryker.config.ts`'s
  `exclude`, with the reason beside it. `configHash` does not move, because the
  file is not part of the hashed config. The code the spec was the oracle for
  reads as uncovered, so say what keeps an oracle (see that file's header).
- **Or leave the file out of mutation**, in `stryker.scopes.json`, with a named
  mechanism. This moves `configHash`: run `pnpm mutation:stamp`, and add the
  renovation entry in `renovations.json`.

**A red that a rerun clears is a flake**, and it gets an issue, not an
exclusion. The job feeds `gates`, the one required check, so a flaky dry run
blocks every merge, docs-only ones included; do not hide it.

### Incremental runs are fast, and they are not a score

**While you work, reuse the last run's verdicts**, and pass every flag on the
command line — never in `stryker.config.mjs`:

```sh
pnpm exec stryker run --incremental --incrementalFile artifacts/stryker/incremental.json
```

⚠️ **For an agent this is a host run the guard refuses while athanor works**,
and inside athanor it finds no results file — `artifacts/` is ignored, so the
snapshot never carries one — and runs everything: scoped in name only. An
agent uses `--mutate`.

The first run is a full one and writes the results file. After that, a run
takes about a minute where a full one takes 13–18, and it answers *which
mutants moved in the code I just touched*. Keep the file under `artifacts/`:
Stryker's default is `reports/stryker-incremental.json`, and `reports/` is not
ignored.

⚠️ **It is not score-neutral, measured.** A verdict is carried forward when the
mutant's own text and its covering tests look unchanged, and some edits change
neither, and a carried-over verdict can read `Killed` where a full run says `Survived`.
What it cannot see:

- **A fixture, a helper outside the mutant's span, or `vitest.stryker.config.ts`.**
- **A lost test.** A surviving mutant is re-run only when a test is *added*, so
  a mutant whose only tests went away stays `Survived` instead of `NoCoverage`.

A spec edit is the opposite case: the Vitest runner reports no test positions,
so one changed line re-runs every mutant any test in that file covers — too
much, never too little. The measurements are in
[`docs/log/2026-09-22-incremental-is-not-score-neutral.md`](log/2026-09-22-incremental-is-not-score-neutral.md).

⚠️ **An incremental run overwrites `artifacts/stryker/current/mutation.json`**, the report
`deploy:site`'s resolution line reads and `pnpm mutation:score` scores by
default — so either then reports reused verdicts as if they were fresh. **Before
quoting a scope's score, or deploying, run plain `pnpm mutation:run`** — or, as
an agent, which never runs a full one, take the nightly's report or ask the
owner (see [The agent guard](#the-agent-guard--scriptsagent-test-guardts)). Pass
`--force` to re-run everything while keeping the file.

### Survivors on every recent night — `scripts/persistent-survivors.ts`

```sh
git fetch origin survivors
pnpm exec tsx scripts/persistent-survivors.ts 7          # --ref <ref> to read another
```

Lists, per scope, the survivors whose content key is on every one of the last N
records on the `survivors` branch, matched as a multiset
([ADR-0117](adr/0117-survivors-are-matched-by-content-and-recorded-on-their-own-orphan-branch.md)): the candidates for
an equivalent mutant, read before a floor is armed. **It lists nothing when
fewer than N records agree** on `keySchema`, the Stryker version and
`configHash` with the newest, and names the record where the run ended instead.
A read, never a gate, and not a `pnpm` script.

## `pnpm mutation:stamp`

**The remedy G56 (`config-hash`) prints, and the only thing in the repository
that writes a stamp.** It re-derives `stryker.floors.json`'s `configHash` from
the Stryker configuration beside it and writes the one line back. Run it in the
same diff as whatever moved the configuration — [ADR-0079](adr/0079-the-floors-stamp-is-compared-at-merge.md)
asks for both halves, and G56 is what makes forgetting
the second half a red pull request rather than an ambush at the next deploy.

⚠️ **`--check` asks and writes nothing, and its reader is `.husky/pre-commit`.**
It exits 1 on a stale stamp and 0 on a current one, and **the exit status is the
answer**: the hook discards the output and prints its own warning, so a `--check`
that only printed would make stale and fresh look the same to it. The hook must
never write — rewriting `stryker.floors.json` mid-commit would change what is
about to be committed, outside the staged set — so it needs a way to ask, which
the bare command cannot give. It warns and never refuses; G56 stays the
guarantee, because Dependabot commits with no working tree and `--no-verify`
skips the hook. See [the hooks](#the-hooks--what-arrives-with-pnpm-install-and-reading-the-crap-table).

⚠️ **It re-derives and re-scores nothing.** Running it makes the file
self-consistent, not correct — every floor in it is still a number measured
under the configuration that has just changed. While every floor is `unarmed`
that costs nothing and owes no `notes` entry, which is the case the floors
file's own comment describes. **Once a scope is armed, running this is a
re-derivation and owes a justification like any other lowering**, and neither
this command nor the gate can tell the two apart.

⚠️ **It does not touch `fixtureHash`**, which digests the two rule option sets
and the two counter **inventories** — what each rule is held to say about every
counted construct. G56 does not watch that stamp either, deliberately
([ADR-0079](adr/0079-the-floors-stamp-is-compared-at-merge.md),
[ADR-0084](adr/0084-the-counting-stamp-is-behaviour-not-a-version.md)): a
behaviour change reddens `complexity.test.ts` or `cognitive.test.ts` at merge
instead, and correcting that fixture is what moves the stamp.

## `pnpm duplication:report`

The duplication counts, printed rather than recorded. **The same counter CI
emits** — one counter, one set of thresholds, two callers — so the numbers on
your screen are the numbers that reach the `metrics` branch. Nothing here is a
gate and nothing here refuses on a number; it exits non-zero only when jscpd
could not run at all — except under `--history`, below, which also refuses a
report short of a commit or out of order.

**Two populations, and they do not add up.** The ten declared scopes, and
whole-tree TypeScript. A clone is a relation between two places, so a clone
whose halves sit in two scopes is counted by **both** — the ten scope rows do not
add up to the whole-tree row. That row exists because a scope
list cannot see that clone as one, and because `gates/` is read by no scope at all. See
[ADR-0072](adr/0072-a-clone-is-a-relation-between-two-places.md).

**Whole-tree means whole-tree *TypeScript*.** Over every file jscpd reports a
large share of duplicated lines in JSON this repository did not write — cached
provider responses and a provisioned dashboard — and a recorded response cannot
be de-duplicated without falsifying the fixture.

**The thresholds are the measurement, not settings around it.** 50 tokens, 5
lines, `mild` mode. A looser setting reports several times as many clones over the
identical tree, so the three are hashed together with the jscpd version into
`jscpd.floors.json`'s `duplicationHash`, kept **separate** from the complexity
counter's `fixtureHash`, and G47 (`ignored-clones`) holds the stamp to the tool
actually installed.

**The share column is derived here and recorded nowhere.** A ratio falls when the
tree grows and nothing else happens, so the record carries counts and the reader
derives the fraction — the rule the complexity counts already follow.

**`--history` measures the backfill and writes `jscpd.history.json`**. It
is the one mode here that writes. One `jscpd --history` run covers every
first-parent commit up to the parent of the commit that published the
first duplication series. The tip is a constant, so the range cannot drift. A
point holds the four whole-tree counts at each commit's landing time, and
nothing else from jscpd's report, so no commit message reaches the file. Run it
by hand, on the host. It takes about a minute, and a rerun at the same jscpd
writes the same bytes. The file is committed and reviewed as a diff, and
`pnpm trend:sync` puts it on the trend page. See
[ADR-0126](adr/0126-the-duplication-backfill-is-a-committed-file.md).

### Suppression blocks

`jscpd` suppression blocks are permitted, **counted, and declared**. A block
removes its lines from the clone count and from the total-line denominator
together — measured, 34 raw lines with a 12-line block report 20 — so the
percentage does not move and nothing else anywhere says a suppression happened.
The per-population count therefore lives in `jscpd.floors.json`, where a diff
shows it, and **G47 sweeps the tree at merge** to hold the file to it.

- **Write it as a whole-line `//` comment.** That is the only permitted form.
  jscpd honours four and removes a *different span* for each, so the other three
  are a red build rather than a wrong number.
- **Add a `notes` line** saying why the block is there. Append-only, never
  cleared — `stryker.floors.json`'s rule and its reason.
- ⚠️ **A block only works when no code follows it.** Measured: with the block
  ending the file jscpd removes it; with one line of code after it, jscpd
  honours **nothing at all**, silently. The counter records the block either
  way, because a block is an *intent* to take code out of a measurement.
- ⚠️ **`--ignore-pattern` is not this and must not be reached for.** Its help
  text reads like region suppression; measured, it skips matching *tokens* and
  leaves the clone reported.

**The permalinks are generated at print time and stored nowhere.** A pinned link
stays valid while it stops describing a block that moved, and a stale link that
still resolves reads as current. They are never a metrics label either —
Pushgateway never forgets a series, so a per-block label would mint a new one
every time a block moved a line.

## `pnpm metrics:emit` and the trend layer

**A score is a trend, not a gate, and `docs/gates.md` has a place for both.**
A check is a gate when its red has a named, reachable remedy *and* its verdict
does not depend on how much test code exists; otherwise it is a trend. The
taxonomy is **binary** — [ADR-0054](adr/0054-a-check-is-a-gate-or-a-trend.md) — and it decides
where any *future* check lands, including ones nobody has thought of. A trend
takes no row number and no status: it lives in `docs/gates.md`'s `## Trends`
table, and what is numbered is the gate that watches that table.

**`pnpm metrics:emit` is the writing half of that layer.**
[`.github/workflows/metrics.yml`](../.github/workflows/metrics.yml) calls it and
commits one `metrics/<timestamp>-<sha>.prom` per run on `main` to the orphan
**`metrics`** branch, and none for a night that is skipped; `pnpm trend:sync` below is the reading half. No secret exists anywhere in
that design, and `gates.yml` is untouched, because a required check whose verdict
came from a different commit is reporting about code that is not there.
⚠️ **The record is *durable*, never *immutable*:** the branch is unprotected and
force-pushable, and append-only is enforced by nothing
([ADR-0055](adr/0055-ci-writes-a-durable-record.md)).

**The survivor record is the nightly's second branch, and reading it is two
commands.** After a clean mutation run on `main`, the nightly commits one
`survivors/<timestamp>-<sha>.jsonl` to the orphan **`survivors`** branch
([ADR-0117](adr/0117-survivors-are-matched-by-content-and-recorded-on-their-own-orphan-branch.md)).
To read one, run `git fetch origin survivors`,
then `git show origin/survivors:survivors/<file>`; line 1 is the header and every
later line is one survivor. The night's job summary carries the one line saying
what moved, or why there is no record. A plain clone pulls the branch and its
growth forever; `git clone --single-branch` leaves it out.

**The step that writes it has a budget: 60 seconds, and 50 MB fetched.** Its log
prints both figures every night. A night past 60 seconds also adds a line to the
job summary; nothing flags a night past 50 MB. A night past either limit goes to
the owner before anything is changed, because the branch is never pruned and the
cost only grows.

### A night that is skipped

**A scheduled night is skipped when `main` has not moved since the newest healthy
full record**, until that record is 36 hours old
([ADR-0312](adr/0312-a-night-with-nothing-new-is-skipped.md)). So an unchanged
`main` is measured about every second day, inside the two 3-day limits that read
the record. A run asked for by hand always runs.

There are two slots a day, 03:17 and 15:17 UTC, and GitHub often starts them hours
late. The second one only catches up, after a night that failed. A skipped slot is
green with `nightly` skipped, and its job summary says why. It writes no record. To
ask the rule yourself:

```sh
node scripts/night-plan.ts --event schedule --commit "$(git rev-parse origin/main)"
```

### A night that is cut off

**The nightly stops its mutation run after 5 h 30, and the `finish` job carries it
on** ([ADR-0306](adr/0306-a-cut-off-night-is-finished-by-a-second-job.md)). GitHub
would stop the whole job at 6 hours and keep nothing.

| What you see | What happened |
| --- | --- |
| `nightly` and `finish` skipped | Nothing ran: [the night was skipped](#a-night-that-is-skipped) |
| `nightly` green, `finish` skipped | The run finished. This is every normal night |
| `nightly` green, `finish` green | The run was cut off and carried on. The record is whole, and its report is the run's `mutation-report-<run id>` artifact as usual |
| `nightly` green, `finish` red | The run was cut off, and `finish` was cut off too or failed. The night is recorded as failed (`run_ok 0`), with what could be computed |
| `nightly` red, `finish` skipped | The run failed without being cut off, and is recorded as failed. Or its journal could not be uploaded, and there is no record |

This is the one nightly use of `--incremental`: nothing changed between the two runs.
The cut-off run's results are in the `mutation-journal-<run id>` artifact for 30
days: one line for the tests, then one for each mutant. The seconds recorded for
such a night are both jobs' mutation runs added up.

### When a full run takes too long

**The limit is a typical full run of 200 minutes**, and it only warns. CI stops a
run after 330 minutes, and one commit has taken 1.65 times as long on one machine as
on another. So past 200 minutes, a night on a slow machine can be cut off, and the
`finish` job has to carry it on.

*Typical* is the median of the last 7 days' full runs, so one slow machine doesn't
move it. It needs at least three. It shows in two places:

- **On the trend page**, as *Typical full mutation run*, which turns orange.
- **In the `pnpm deploy:site` print**, as a line that starts with `!`.

It never refuses a deploy, never turns a night red and never stops its record. To
bring it down, find the files that take the time: in the nightly's log, the count of
mutants tested stands still while a slow one runs. Then make their tests cheaper.
Don't drop a test that holds a behaviour, and don't exclude a file to save time.

## `pnpm trend:sync` — the reading half, and surface D

**One command, run by hand, when you want to look.** It fetches the `metrics`
branch, imports every record this machine has not seen into a local Prometheus,
asks the live origin what it is serving, and restarts the store. Run it twice and
the second run imports nothing **from the branch** — the store records what it
holds by filename, so a merge and a nightly landing in the same second both
survive. The probe is deliberately not idempotent: each run asks the origin
again, so the only record a second run adds is surface D's own.

**It also imports the renovation markers**, which are the orange vertical lines
on the page. They are rendered from `renovations.json` in the repository rather
than read off the branch — a renovation is a repository fact, so CI emits none —
and the store remembers them **by a digest of each entry** rather than by
filename, because they all live in one file. So an unchanged file re-imports
nothing, and an appended entry imports only itself. ⚠️ **An entry appended on a day no nightly ran still syncs**: it
is the one thing that can make an otherwise empty import worth doing, and taking
the *nothing new* path would leave the page with no line at the moment the
counting rule changed. `--rebuild` re-imports them with everything else.

**It also renders the duplication backfill** from the committed
`jscpd.history.json` into `.trend/local/1787677348-history.prom`, under series
names of its own (`stacks_backfill_duplication_tree_*`) that no ratchet reader
matches ([ADR-0126](adr/0126-the-duplication-backfill-is-a-committed-file.md)).
The record is imported once by name, like any local row.

- **A missing or unreadable file only warns.** The sync carries on with the
  branch's records, because a broken data file must not keep the nightly off
  the page.
- ⚠️ **It refuses when the file changed after the store imported it**, because
  a changed value at the same timestamp cannot be undone by adding blocks.
  `--rebuild` is the way back.
- ⚠️ **It refuses when `.trend/local/` holds a history record under any other
  name.** Delete the stray one, then `--rebuild`.
- ⚠️ **A revert does not reach a store that already holds it.** The full
  rollback is a revert, then deleting `.trend/local/1787677348-history.prom`,
  then `pnpm trend:sync --rebuild`.

See
[ADR-0085](adr/0085-a-renovation-is-declared-and-the-window-may-survive.md).

**It also asks the ratchet's tightening question**, so a tightenable bound
reaches you on a day with no deploy. The answer is the same `askTightenings`
call the `deploy:site` print makes, over the same reads, written as a local
`-ratchet.prom` row and drawn as the last panel on the page. A row is written
only when the asks change — the store remembers a digest of them — so a sync
with nothing new still imports nothing. Each row says *every* ask at that sync,
an empty one included, so a bound you have tightened drops off the page at the
next sync. It asks only: it refuses, files and edits nothing
([ADR-0111](adr/0111-the-ratchet-asks-to-tighten-in-a-print.md)).

**No laptop cron and no daemon.** A second scheduled thing that can silently stop
is the failure class this design spends its budget containing, and this one would
leave no Actions history to inspect afterwards. The cost is stated rather than
hidden: nothing arrives until you ask.

**Replay is the point.** A hosted Prometheus rejects samples more than two hours
behind the newest for that series; a git record has no such window, so a sync
after two weeks away replays all fourteen days. *No history when the machine is
off* is a weakness of the **store**, never of the **record**.

### The page you actually read

**<http://localhost:3000/d/stacks-trend-layer>**, and the sync brings it up. It is
a second pinned container, `stacks-grafana`, provisioned **read-only from
[`grafana/`](../grafana) in this repository** — one datasource, two dashboards,
`allowUiUpdates: false`, nothing mounted for it to write to.

**Read panel 1 before panel 2, and the page says so at the top.** Panel 1 asks
*is this real*: the per-scope delta since the previous run, the **PR window**, and
the run's own commit and Actions link. An empty window (`[]`) against a movement
is the tool disagreeing with itself at a fixed commit; `unknown` is **not** an
empty window, it is no answer at all. Panel 2 asks *is this bad*: each scope
against its own history, never against a target line. There is **no confidence
figure** anywhere on it, and the refusal is written on the page rather than only
in the record. See [ADR-0062](adr/0062-the-dashboard-is-provisioned-from-the-repo.md).

**Editing the page means editing `grafana/dashboards/trend-layer.json`.** A layout
dragged around in the browser reverts on the next provisioning reload, by design:
the panel order is a design rule, and a rule that can be dragged is a rule nothing
holds.

**Every line chart joins runs up to three days apart and breaks on a longer gap**
(`"spanNulls": 259200000`, in milliseconds). Three days is the bound the deploy
and the calibration window use, so a run that went missing still shows as a
break. Give a new chart the same value: with `false`, runs a day apart draw as
dots. The duplication backfill alone joins every gap, because a gap there means
no commit landed.

**Grafana's own analytics, update checks, plugin downloads and news feed are switched
off**, because
the whole layer rests on nothing derived from your reading leaving the machine.

### Setup: Docker, and nothing else

The store is a container this command creates on first run — `stacks-prometheus`,
serving <http://localhost:9090>, with its data and the sync's state under
`.trend/` (gitignored). The dashboard is the second, and both sit on a
`stacks-trend` network so Grafana can reach the store by name. **Both bind to
`127.0.0.1`**, because *nobody else can see it* is one of the two honest costs
this design accepts for a localhost store — a property to keep rather than a
phrase. **The backfill tool and the server come from the same pinned image
deliberately**: `promtool` writes TSDB blocks and Prometheus reads
them, and a version disagreement between the two surfaces as *the sync worked and
the dashboard is empty*. A `promtool` on your PATH is deliberately not used. See
[ADR-0058](adr/0058-the-trend-store-is-a-container.md).

⚠️ **A container is reused only when its image, mounts, ports and settings match**,
so a setting added here reaches a running dashboard at the next sync. A
`stacks-prometheus` left by another checkout of this repo keeps that checkout's
`.trend/`, so the sync would write blocks here and Prometheus would serve there.
`pnpm worktree` makes two checkouts on one machine the ordinary case, and the
container name is global to the Docker daemon. A mismatch recreates the container
and says what differed.

If Docker is not answering, the command says so and imports nothing. The next run
imports those records instead: the store's state advances only after a backfill
succeeds.

### What it refuses, and the one flag

**A rewritten `metrics` branch.** The sync remembers the tip it last imported and
refuses when that tip is no longer an ancestor of the branch. It is
tamper-**evident** and not tamper-proof — nothing can stop a force-push to an
unprotected branch — and what it buys is that the store never silently mirrors a
history that changed underneath it. `pnpm trend:sync --rebuild` is the deliberate
answer once you know what happened: it drops the local blocks and replays the
branch as it now stands, plus every surface-D row, which only this machine has.
See [ADR-0059](adr/0059-the-sync-refuses-a-rewritten-record.md).

### Surface D — the edge check between deploys

`deploy:site` asks the origin what it is serving **at** a deploy; D asks the same
question **between** deploys, and it is folded in here rather than scheduled in
CI. That is a fact rather than a preference: the expected build stamp is
`sha256(index.html + library.json)` and `library.json` is built from the real
vault, which is not in the repo, **so CI can never compute it.** It could only be
told, which costs a token and breaks the property that no secret exists anywhere
in this design ([ADR-0055](adr/0055-ci-writes-a-durable-record.md)).

**D's row goes to the local store only, never the branch**, which keeps both ends
credential-free — at the cost that D's history lives on one machine. A **refusal**
by bot protection writes `run_ok 0` and no build number at all, and is reported as
refused rather than as a stale build: one is no answer, the other is a real answer
and a red one ([ADR-0027](adr/0027-deploy-check-reports-refusal.md)). D skips, and
says so, when `SITE_URL` is unset or the local `dist/` carries no build stamp — a
gap in D's series is honest where an invented row is not.

## `pnpm lint:md` and `pnpm lint:md:fix` — the Markdown gate, and why its fix is allowlisted

**`pnpm lint:md` reports; `pnpm lint:md:fix` repairs the seven rules whose fixes
were measured safe on this tree.** Both read tracked Markdown outside
`fixtures/`, at the rule set in
[`.markdownlint.jsonc`](../.markdownlint.jsonc), where every rule turned off
carries the measurement that turned it off. The gate runs in CI in the `style`
job, and a red there is this command's own output.

A Markdown rule break is a defect here because gates parse these documents: G19 holds
`docs/gates.md` to `AGENTS.md`, G45 reads the `deploy:site` sections of this file, G41
extracts `docs/log/2026-08-20-gate-register.md` **by heading**, and several gate regexes
read table pipes and emphasis markers as text.

⚠️ **The rule set is narrow because a default run here is actively dangerous,
and the danger is silent.** At default rules a fix pass over this tree turns
issue references into H1 headings, strips an intentional space from code spans —
some of them regexes gates depend on — and renumbers a **verbatim quotation** in
`docs/log/2026-08-20-gate-register.md`, and `pnpm test` stays **green** on the
damaged tree. The narrow allowlist is the entire protection
([ADR-0075](adr/0075-the-markdown-fix-flag-is-allowlisted.md)).

**Three settings are worth knowing about**, because each is a rule whose default
would have protected nothing:

| Setting | Why not the default |
| --- | --- |
| `MD060: compact` | MD060's default is `any`, which enforces consistency *within* a table and accepts a column-aligned one. G41 and G31 hardcode an exact single space at a pipe, so an aligned table passes the linter and goes invisible to both gates. Since Prettier excludes Markdown rather than repairing those regexes, this setting is their sole protection. |
| `MD050: asterisk` | MD050 governs `**strong**`, which is what those gate regexes match — MD049 governs `*emphasis*` and is measurably blind to `__G41__`. Zero findings today, so it is purely preventive. |
| `MD013: off` | Line length. It was three quarters of everything the tool reported here, it has no auto-fix, and no limit works: the longest lines are table rows, which do not wrap. Recorded in [`gates.md`](gates.md#not-gated-deliberately). |

⚠️ **The fix pass refuses rather than filters.** markdownlint-cli2's discovered root
config beats every mechanism for narrowing it: `--config`, `optionsOverride.config` and
an `overrides` entry at `combine: "replace"` all lose, measured at 0.23.2. So a second
config file would read as a restriction and restrict nothing. Instead
`scripts/lint-md.ts` measures what the installed version can actually rewrite,
against one probe document per adopted rule, and **stops before touching a file**
when that set is not exactly the allowlist **plus the declared exclusions** in
`scripts/lib/markdown-lint.ts` — eight names today, not seven, because MD050 is
fixable and declared. It stops for a second reason too: when the tree itself
holds a finding on one of those excluded rules.

That refusal is the mechanised form of a debt: what a rule's fix *does* is a
property of a version, not of a tool, so the allowlist is re-measured at every
bump. G48 (`markdown`) asserts the same measurement at merge, so neither the
command nor CI can drift away from it alone.

**MD050 is the one rule the tool can fix that the allowlist does not carry**, and
that omission is declared rather than accidental: it has zero findings here, so
no fix pass was ever run against it, and this list holds only names somebody
watched.

⚠️ **A declared exclusion is not a rule the fix pass skips.** Nothing narrows the
run — that is the paragraph above — so `--fix` would apply MD050's fix like any
other enabled rule's: `text __x__ text` becomes `text **x** text`. **So the exclusion
is enforced by declining the whole pass**: write `__G41__` into a scoreboard row
and `pnpm lint:md` goes red naming MD050 and the line, and `pnpm lint:md:fix`
**refuses** and tells you to repair it by hand and read the diff. Doing that, and
finding the fix right, is what promotes the rule to the allowlist.

**The version is pinned exact**, for
[ADR-0067](adr/0067-the-counters-inputs-are-pinned-exact.md)'s reason. ⚠️ **CodeRabbit
reads the same rules at a version of its own**, which this repo cannot pin. That is
tolerable because its review is advisory.

## `pnpm toc` — the tables of contents

**`pnpm toc` writes; `pnpm toc --dryrun` reports**, and exits 1 on a stale table,
which is how CI runs it (G76). It is [doctoc](https://github.com/thlorenz/doctoc),
and lists each doc's H2 and H3 headings
([ADR-0254](adr/0254-doctoc-writes-the-tables-of-contents.md)).

**To give a doc a table**, put these two lines before its first H2, then run
`pnpm toc`. A long reference doc should have one; nothing fails when it does not.

```html
<!-- START doctoc -->
<!-- END doctoc -->
```

It reads `CONTEXT.md`, `CONTRIBUTING.md`, `docs/` and `packages/`. A doc anywhere
else needs its path added to the `toc` script in `package.json`.

⚠️ **Keep arrows (→) out of H2 and H3 headings in these docs.** doctoc writes a
link for one that GitHub does not follow, and `pnpm lint:md` then fails on it.

## The hooks — what arrives with `pnpm install`, and reading the CRAP table

**Not commands, and not gates.** Two hook scripts live in
[`.husky/`](../.husky), and they **arrive on their own**: `husky` is a devDependency
and `prepare` is a lifecycle script, so `pnpm install` wires them for every
contributor ([ADR-0083](adr/0083-hooks-arrive-with-pnpm-install.md)).

⚠️ **The gates are still the whole contract.** Every check in either hook
already refuses in CI, so this layer buys **latency and no new coverage**: a
formatting slip found in three seconds locally instead of three minutes in CI.
A contributor whose hook is broken, skipped or absent passes every gate, and
`--no-verify` skips both hooks — that is not a defect, because nothing here is
a guarantee.

| Hook | Runs | Refuses? |
| --- | --- | --- |
| `pre-commit` | `lint-staged` → `prettier --write` over the staged files | **yes**, and it is the only step here that can |
| `pre-commit` | `pnpm mutation:stamp --check` | no — warns, and G56 refuses the merge |
| `pre-commit` | the CRAP print, opt-in per clone | no — it exits 0 whatever happens |
| `pre-push` | `pnpm lint` | **yes** |

⚠️ **`pnpm lint` is on the push and not the commit.** Its type-aware rules can
fail in a file the commit does not touch, so it reads the whole tree, and every
wait added to a commit is a reason to clear the hook with `--no-verify`.

⚠️ **`lint-staged` names extensions rather than `*`, and that is load-bearing
twice.** Prettier errors on a `.astro` file named explicitly (see above), so
`*` would fail every commit touching the site; and `.prettierignore` keeps
Markdown and `fixtures/` out.

**The list is wider than the tree**, deliberately: it carries extensions this
repository holds no file of, such as `jsx` and `cjs`. A glob that matches nothing costs
nothing, and each was checked to parse rather than error the way `.astro` does. ⚠️ **It
is not a policy instrument**: listing `tsx` is not a plan to adopt React. A file the
hook misses is still caught by `pnpm format:check`, which sweeps the whole tree.

### The CRAP print is opt-in

It is a ranking whose exponents nobody calibrated, and making it everybody's would be
the refusing hook [ADR-0068](adr/0068-the-complexity-cap-only-falls.md) turned down:

```sh
git config --bool stacks.hooks.crap true    # opt in
git config --unset stacks.hooks.crap        # opt out
```

**It prints and it never refuses.** Every failure — no dependencies installed,
a Vitest run that died, a file Oxlint could not parse — costs you the print and
nothing else. What holds complexity is the per-scope cap at `deploy:site`.

### What it does, on every commit

For the staged files that fall in a declared mutation scope, it runs
`vitest related <those files> --coverage` — one run, not one per file — counts
the functions with the same Oxlint rule the four complexity series use, and
joins the two:

```text
CRAP over 20 functions this commit touches — CC² × (1 − coverage)³ + CC, exponents never calibrated

       56.0  CC   7  0% (0/7)      untestedBranchy               packages/core/src/parse.ts:2
        8.0  CC   8  100% (11/11)  renderReport                  scripts/lib/crap.ts:370
        6.0  CC   2  0% (0/1)      (arrow)                       packages/core/src/parse.ts:9

  no in-process oracle: packages/site/src/shelf/scene.ts

  1.2s — this blocks nothing; `--no-verify` skips it.
```

### Reading it

**Highest first, and the ranking is the whole product.** `CRAP(m) = CC² ×
(1 − coverage)³ + CC` puts a complex function nobody executes at the top and
collapses to plain complexity once a function is fully covered — which is why an
8-complexity function at 100% sits *below* a 7-complexity one at 0%.

⚠️ **The exponents were never calibrated, by the authors' own account.** That is
why the caveat is on the same line as the word CRAP rather than in a footnote,
why the number is never a series, never a panel and never a threshold, and why
nothing anywhere asks anyone to lower it. It ranks the functions in front of you
right now. It is not a score for the codebase, and comparing today's table to
last week's is not a thing it can do: it keeps no history.

Three things print no number at all, and each says which:

- **`no in-process oracle`** — the file is on a mutation scope's exclusion list in
  `stryker.scopes.json`, for the mechanism named there, usually that no Vitest spec reaches it
  in-process. A CRAP computed for it would say more about Vitest's reach than about the code.
- **`implicit function — no counterpart in the coverage report`** — a class field
  initialiser or a static block. Oxlint scores both as functions; Istanbul has
  no entry for either, so there is a complexity and there is no coverage grain.
- **`not in the coverage report`** — the plumbing did not reach it. **This is
  never printed as 0%**, which is the distinction the whole table rests on: a
  file that is *in* the report untouched is a real 0% and a real, maximal CRAP,
  and a file that is *missing* is a broken pipe.

A function with no name — an arrow passed to `.filter()` — is identified by its
`file:line` and shown as `(arrow)`. Istanbul's own `anonymous_7` ids are
positional and shift when an unrelated arrow is added above them, so they are
safe to print and unsafe to store. Nothing here stores them.

Coverage exists in this repository for this print and for nothing else — no
floor, no threshold, no series, no badge. See
[ADR-0069](adr/0069-coverage-is-an-ingredient-not-a-goal.md).

## `pnpm check:devices` — the three-device check

**The shelf on real devices**, in CI after every merge and [by hand from a branch](#by-hand-from-a-branch) before a change to it is ready: a real Pixel in Chrome, a real iPhone in Safari and Chrome on
Windows, in BrowserStack,
the three in parallel ([ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).
Each device opens the fixture build at `/` through BrowserStack Local, and the two phones then open
`/?room=scriptorium`, in a session of its own. That second visit
drags the room's globe with one finger before it takes a book, and fails unless the globe turned and
the room stood still (STACKS-63). A visit waits until `__shelf.room()` has
finished loading and **fails unless the room drawn is the one that address asks for** (a room that fails to load
turns into the plain shelf, whose books can still be picked up), waits until `__shelf.ready`, taps a
book and waits until `__shelf.held()` names it with `location.href` unchanged, holds it 60 seconds
on the Pixel and ten on the other two,
fails if `__shelf.fallback()` is anything but `none` (a lost context), reads the console-error count
and saves one screenshot. A phone's first visit then puts that book back, opens the one with the
longest Thoughts and drags one finger up its page, and fails unless the page scrolled 100 px or more with
the book still open and the context kept. Every wait before the swipe is on a shelf state flag with a 60-second ceiling,
and a room still loading gets up to three of them in a row; the swipe's own waits stop at 20 and 8
seconds. The hold and the swipe's settling are measured with a clock. A device whose console log BrowserStack does not
return prints `console: not reported` and is not failed for it.

**The Pixel's hold sits under two limits.** BrowserStack ends a session that gets no command for
90 seconds, and no command is sent during a hold, so a longer one needs its `idleTimeout` raised
first. The `devices` job stops at 15 minutes.

**In CI it runs after merge only.** `.github/workflows/devices.yml`, on a push to `main` and nothing else:
the `build` job (no secret) builds and judges `fixtures/vault-50` and uploads `dist/`; the `devices`
job, in the `browserstack` environment (branch policy `main` alone, the user and key as environment
secrets), installs no package and runs `node scripts/check-devices.ts` with the key in that one step's
`env:`. It is no required check and in no `needs`: a broken boot is red on `main` right after the
merge, and GitHub's failure notice is the alarm. The five screenshots are the `device-screenshots`
artifact, kept seven days.

### By hand, from a branch

**When:** the change alters what the shelf or a room draws, or how a finger or a tap works there. Run
it before the pull request is marked ready, and again after any later commit that changes either. Docs,
tests, the command line and the build need no run. A session runs it without asking; no gate holds it to
that ([ADR-0171](adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

Commit first, so the run has a commit to name. Then, on the owner's Windows computer, in Git Bash from
the worktree's root:

```sh
# 1. Is CI's run going? Wait until this says "completed".
curl -s "https://api.github.com/repos/mephistopheles4/stacks/actions/workflows/devices.yml/runs?per_page=1" | grep -m1 '"status"'

# 2. Build the fixture site and judge it.
pnpm exec tsx scripts/build-device-fixture.ts --out artifacts/device-fixture

# 3. The five visits, about four minutes.
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
pnpm check:devices --dist artifacts/device-fixture --out artifacts/devices --binary "$main/artifacts/browserstack/BrowserStackLocal.exe" --key-file

# 4. Nothing is left running: this prints nothing.
netstat -ano | grep ':8766 .*LISTENING'; tasklist | grep -i BrowserStackLocal
```

- **Give step 3 ten minutes, or run it in the background.** A shell that stops it early can leave the
  tunnel open.
- **Only one run at a time.** The plan allows five devices at once and a run takes three. Another run or
  a bridge on this computer holds port 8766, and step 3 then stops with `EADDRINUSE` before it opens a
  device: wait for it to end, then run again. Never pass another `--port` to get round that, and never
  stop a program another session started.
- **In the pull request**, give the commit (`git rev-parse HEAD`) and the line step 3 printed for each of
  the five visits. A red visit is fixed before the pull request is ready. The screenshots are in
  `artifacts/devices/`.
- **If the program is missing**, `node scripts/check-local-binary.ts --shared` fetches it, checks who
  signed it and puts it there.

**The flags.** `--key-file` reads `~/.config/browserstack.env`; without it the user and key come from
`BROWSERSTACK_USERNAME` and `BROWSERSTACK_ACCESS_KEY`. `--binary <path>` is the
BrowserStack Local program: by hand, name the main checkout's copy, which
[the bridge](#pnpm-previewfixture-and-scriptsbrowserstack-localts--the-room-on-a-real-device) runs too. `node scripts/check-local-binary.ts --out <path>` fetches the latest Linux
one and **refuses it unless its SHA-256 is in a list signed by BrowserStack's key** (`scripts/lib/browserstack-signing-key.asc`,
[ADR-0243](adr/0243-the-local-binary-is-trusted-by-browserstacks-signature.md)), which takes `gpgv` on
the `PATH`, as its test in `pnpm test` does. On Windows it fetches the Windows program instead and **refuses it unless
Windows calls its code signature valid and the signer is BrowserStack, Inc.** ([ADR-0283](adr/0283-a-session-starts-the-browserstack-bridge.md)). A new BrowserStack release needs no change here. *"Signed by a key that is not the pinned
one"* means BrowserStack changed its key: compare the new fingerprint with
[its docs](https://www.browserstack.com/docs/local-testing/verify-local-binary) and
[keys.openpgp.org](https://keys.openpgp.org) before replacing the file and the fingerprint in
`scripts/lib/local-binary.ts`. It runs nothing and needs no key: `devices.yml` runs it before the step
that holds the key, and `local-binary.yml` on a pull request that touches these files. The fixture build is judged before it is kept, never the real
vault. Each run names its own tunnel (`device-check-<run id>`), so two runs on one key cannot cross.
`--device pixel|iphone|desktop` runs that one device, every visit of a phone, to diagnose it. Each visit's verdict is
also set as its BrowserStack session status, and the line ends `[BrowserStack status: set]` or
`not set`. **Before every real tap the check taps once where nothing listens and reads where it
landed**: iOS Safari takes tap coordinates from the screen, so a tap lands above where it was asked, by the height of the top bar;
a device that needs no correction reads zero. **If the page reloaded between the probe and its read**, the
calibration arms once more, and a second reload is the verdict `the page reloaded during the
calibration tap, twice`. A step that fails leaves `<device>-failed.png`, or `<device>-scriptorium-failed.png`, beside the
screenshots: what the page looked like when it did.

**What it cannot see**, and the owner chose it: the 50-book render, the open-spread layout, CSP
violations, and the keyboard, touch, focus, accessibility-tree and reduced-motion cases. A new inline
style the CSP blocks shows only on the device screenshots. The README image
(`scripts/make-readme-image.ts <screenshot>`) is cropped from the desktop one.

## Renovate — the npm updates

Renovate opens the npm updates from
[`.github/workflows/renovate.yml`](../.github/workflows/renovate.yml), under the rules
in [`.github/renovate.json`](../.github/renovate.json)
([ADR-0318](adr/0318-renovate-moves-npm-packages-on-the-built-in-token.md)). It is a
trial. ⚠️ **While the workflow sets `RENOVATE_DRY_RUN`, Renovate writes nothing and
Dependabot still opens the npm updates.** It runs daily at 11:23 UTC, after a merge that
moves the lock file or `renovate.json`, and by hand. New pull requests start only on Saturdays and Sundays.

### Judging the dry run

Start it on a Saturday or Sunday with `gh workflow run renovate.yml --ref main`, and
read the run's log. It passes when the log shows all of this, and a miss stops the
go-live:

- only the four groups as branches: `dev-tooling`, `overrides`, `other-packages` and
  `with-a-check`;
- titles that G55 (`pr-conventions`) passes;
- every held item as `needs-approval`, or `pending` while its version is under seven
  days old;
- no version under seven days old outside `pending`;
- no token, sign-in header or encoded credential left unmasked.

### Starting `gates` on a Renovate pull request

GitHub holds the runs of a pull request the workflow's token opened or updated. So a
session starts each one, **once, when its turn to merge comes**:

1. **Read the whole difference**, and do the checks its notes name. Note the newest
   commit's hash. The read comes first, because a check runs the new code on the
   machine.
2. **Start the runs**, with no Renovate run going on: it deletes the branch of a pull
   request it finds closed.
   - **Behind `main`:** update the branch, naming the commit you read. GitHub refuses if
     the branch has moved since.

     ```sh
     gh api -X PUT repos/mephistopheles4/stacks/pulls/<n>/update-branch -f expected_head_sha=<read hash>
     ```

     This adds a merge commit. Check that its two parents are the commit you read and
     the tip of `main`, and use its hash in step 3.

   - **Not behind:** check that the newest commit is still that hash, then close and
     reopen the pull request.
3. **`gates` and CodeQL run, and the owner approves.** A session that merges names the
   commit in `sha`, [as every merge here does](agents/issue-tracker.md#merge-it): the
   hash from step 2, never whatever is newest by then. Start the next pull request after
   this one has merged.

Renovate rebuilds a branch by itself when it conflicts or a newer version is ready. After
the update in step 2 it leaves the branch alone, because somebody else's commit is on
it. ⚠️ A pull request you closed and reopened has no such commit, so a later run can
still replace its branch: then start again from step 1. If the branch
conflicts then, tick its rebuild box and start it again.

⚠️ **During the trial, one rule covers every open pull request here, the sessions' own
included.** Before a session pulls, updates, reopens, edits or merges one, or presses
"Approve workflows to run" on it, its newest
commit must be the one that session last read or pushed, compared by hash and never by
author name. If it isn't, read the difference first. An approval survives a later push,
so this keeps a session from carrying a planted commit to `main`. It does not stop the
token from merging an approved pull request by itself, if its newest commit is already
green.

### The dashboard, and what is held

The dashboard is a GitHub issue that Renovate writes. What is held waits there with its
harm, its check and the end of the hold.

- **An agent ticks a box only on the word of the owner or its lead**, and never "Create
  all pending approval PRs at once" or a box under "Pending Status Checks". A tick
  passes the limit of three.
- **No held version waits more than four weeks without a look**, counted from its first
  appearance. The post after each weekly round on STACKS-92 lists the ages. A look ends
  with the update taken, or with a comment there naming the harm and the next date. "No
  time yet" is not a look.
- **When a check finds harm**, say so on the pull request and add the package to the
  held list in `renovate.json`, with its harm, check and end. Add it to `HELD` in
  `gates/renovate.test.ts` in the same commit, or G78 (`renovate`) won't notice when the
  hold is lifted.

### Moving the image and Node

Both are moved by hand, to a version at least seven days old: the image's version and
digest in `renovate.yml`, with the date in the comment above it, and `constraints.node`
in `renovate.json`. Renovate moves pnpm itself, through `packageManager`. ⚠️ **It runs the
new pnpm beside its token to write that lock file, before anyone has read it.**

### If something looks wrong, and going back

**If a run did something it should not have:** disable the workflow
(`gh workflow disable renovate.yml`) and cancel its run. Let no session pull a branch or
deploy until somebody has looked through the commits on every branch, `metrics` and
`survivors` included, the merges since the last good run, the tags and the releases, and
the text of open issues and pull requests.

**If a run only fails**, nothing else depends on it, and the next daily run tries again.
When pnpm refuses a version as too young, wait. When it refuses one for trust, look at
how it was published, and never add an exclude by reflex.

**To go back to Dependabot:** disable the workflow, and close Renovate's pull requests,
branches and dashboard. One pull request puts Dependabot's npm limit back to 3 and
removes the trial's files and edits. A second removes `github-actions[bot]` from
`BODY_EXEMPT_AUTHORS` in `scripts/lib/pr-conventions.ts`. The owner switches off "Allow
GitHub Actions to create and approve pull requests". Merged updates stay.

## `athanor run` — the suite in a Linux container

[athanor](https://github.com/mephistopheles4/athanor) runs a named command on
the working tree in a fresh container, at most N runs at a
time on the machine. It is for the case where several sessions share one
machine: only the test run goes into the container, so two suites cannot meet
in the file system or on a port. The `athanor` key in the root `package.json`
configures it, and [`docker/athanor/Dockerfile`](../docker/athanor/Dockerfile)
is the image ([ADR-0122](adr/0122-athanor-runs-the-suite-in-a-sealed-container.md)).

**It is not a dependency and not a `pnpm` script.** It is installed on the
machine with `npm install -g @mephistopheles4/athanor`, 0.6.0 or later, and run
as `athanor`, and nothing here needs it: CI and every gate run without it. It needs Node 24, git and a Docker
engine (Docker Desktop on Windows).

```sh
athanor run              # pnpm test
athanor run typecheck    # pnpm typecheck
athanor run lint         # pnpm lint
athanor run build        # pnpm build
athanor run --json       # one JSON object on stdout: outcome, exit code, image, timings
athanor status           # which slots are held
```

With the image already built, `test` takes about 20 s, `typecheck` 6 s, `lint`
18 s and `build` 16 s.

**What it tests is the tracked tree as it stands**, staged or not. ⚠️ **A new
test file you have not `git add`ed is left out** and the run says how many
untracked files it skipped; pass `--untracked`, or add it first. A green run
that never saw your new file looks exactly like a green run that did.

**The image holds the installed workspace, and the run lays the tree over it.**
athanor unpacks the snapshot into `$HOME/work` and runs the command there.
`node_modules` is gitignored, so the snapshot never carries one, and
the image installs the workspace into that same folder at build time, so a run
installs nothing. The image is keyed on the seven files listed under `inputs`
— the root `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and each
package's `package.json` — so a dependency change rebuilds it on the next run
and a source edit never does. The build installs with `--frozen-lockfile`,
under the same release-age window and trust policy as CI. pnpm is installed at
exactly `packageManager`'s version, because any other makes pnpm fetch that
one first.

**G21 holds in the container as it does on the host.** G21
replaces `fetch` before any request leaves, so a test that reaches for the
network fails saying so, container or not. Anything that goes round `fetch` —
`node:http`, a child process — is not recorded by G21, and since athanor 0.6.0
the container has the network too, so it reaches the server there as it does on
the host.

**What differs from the host.**

- **Git is one commit with no remote.** athanor's boot script makes the snapshot
  a fresh repository. Every gate passes against that today; a gate that starts
  reading history, a branch name or `origin/*` will see something the host
  does not.
- **There is no browser in the image**, and no gate needs one.
- **Limits are 6 GB and 4 CPUs**, under athanor's default ceilings of 8 GB and
  4. Node reads the CPU quota, so vitest starts 3 workers in the container
  rather than one per host core.

### The agent guard — `scripts/agent-test-guard.ts`

**Claude Code sessions are held to `athanor run` by a hook**, declared in
[`.claude/settings.json`](../.claude/settings.json), which runs before every
Bash and PowerShell call and reads the command as text
([ADR-0123](adr/0123-a-hook-holds-agents-to-athanor.md)). It never runs or
changes the command, and nothing in CI reads it.

**Refused while `athanor --version` works**, alone or chained, with or without
`run` and extra arguments, wherever the session's working folder is:

- `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` — `athanor run`,
  `athanor run typecheck`, `athanor run lint`, `athanor run build`.
- `vitest` run directly (`pnpm vitest`, `pnpm exec vitest`, `npx vitest`, a bare
  `vitest`) — one file is `athanor run -- pnpm vitest run <file>`.
- `tsc --noEmit` run directly.
- A scoped Stryker run: `--mutate` or `--incremental` — by the recipe in
  [A scoped run through athanor](#a-scoped-run-through-athanor--the-only-mutation-run-for-an-agent).

**Refused always, with no fallback**: a full mutation run from an agent —
`pnpm mutation:run`, or `stryker run` with neither `--mutate` nor
`--incremental`, by its bin, its package name or through `node`, on the host
or after `athanor run --` — where only `--mutate` makes it scoped, because the
container never holds a results file, so an `--incremental` run there runs
everything. A full report
comes from the nightly: `gh run list --workflow metrics.yml --event schedule`
lists the scheduled runs, and `gh run download <run id>` fetches the
`mutation-report-<run id>` artifact of the newest whose `nightly` job ran; a skipped
night has none. Or the owner runs one.

**Never refused**: `pnpm check:devices`, `gate:public`,
`deploy:site`, `lint:md`, `format`, `install`, `dev`, `worktree`,
`pnpm stacks <cmd>`; the forms that write to the tree or keep running, which a
container run cannot keep (`oxlint --fix`, `lint --fix`, `test -u`, `vitest -u`,
watch mode);
vitest's `list`, `bench` and `init`; package-scoped forms (`--filter`, `-F`,
`-C`, `--dir`, `-r`, `--recursive`); `athanor run` itself, unless it names a
full mutation run after `--`, directly or in `sh -c '…'`; and anything inside
quotes, a heredoc or a comment.

**When athanor can't run it, an agent's run doesn't move to the host**, where
several at once can bring the machine down:

- **Docker is down:** start it. If it won't start, push and leave the run to CI.
- **Exit 124 (time limit) or 137 (memory limit):** run a smaller part, or raise
  `timeoutMinutes` or `memory` under `athanor` in the root `package.json`, and
  say so.
- **Exit 125 (athanor could not run it):** do what its message says. If that
  doesn't help, leave the run to CI.

CI runs no scoped mutation run: that one waits for the nightly's report.

**The hook still reads a comment**, `# --host-fallback=<reason>` at the end of a
command's line, and lets the guarded runs on that line through. It is for a
person's own choice on a machine where nothing else holds test runs to athanor;
the refusal doesn't offer it, and no agent adds it unasked. **When athanor is
missing the hook is silent.**

**Everything that is not a refusal is silence** — exit 0, nothing on either
stream, never an explicit allow, so the owner's permission prompts stay in
force — and a fault in the hook is silence too, because a guard that failed
closed would stop all work in the repo. It runs with `node:` built-ins under
Node's own type stripping, so it works in a worktree before `pnpm install`.
A guarded command costs a few hundred milliseconds, because it probes athanor.
To switch it off, delete the `PreToolUse` entry.

## Analytics

Optional Plausible on the shelf ([ADR-0139](./adr/0139-optional-plausible-direct-to-plausible-io.md),
[how it works](./spec/site-notices/02-design-patterns.md#analytics-is-one-switch-read-once)). Off unless `PUBLIC_PLAUSIBLE_DOMAIN` is set at build
time, from the shell or `.env`. Unset is a complete and supported build.

- **The switch.** `PUBLIC_PLAUSIBLE_DOMAIN=stacks.aymandiab.com` where `deploy:site` runs, then
  deploy. A value outside lowercase letters, digits, dots and hyphens fails the build and
  `deploy:site`, and the message does not repeat it. `deploy:site` prints
  `analytics: Plausible on (...)` or `analytics: Plausible off`, proceeds in either state, and
  after upload fails if the live `connect-src` differs from the built shape.
- **The goals to create** in the Plausible site (the owner creates them; the site is named as
  the variable names it): `Book Picked Up`, `Book Opened` and `Ask Opened`. There is no
  `Outbound Link: Click` goal, since outbound links are off, and no `Ask Sent`.
- **What is sent.** Page views, how long a page stays open and how far it is scrolled, and those three
  events. The two book events carry one property, `book`, the book's public id. Nothing from `notes/`,
  no question, no setting. The page's address and the referrer keep their path, and of their query
  only `ref`, `source` and the five `utm_*` parameters. The tracker starts on `stacks.aymandiab.com`
  alone, so a preview built with the switch on sends nothing. Each of these is a claim in
  [Site notices](spec/site-notices/04-claims.md#what-analytics-sends).
- **Your own visits.** Run `localStorage.plausible_ignore = 'true'` in the console of the live
  site.
- **The gates check the shape they were asked to.** `gate:public` strips the variable from its
  build child, so it proves the off build only, and no gate opens the on build in a browser. G20
  reads no environment variable,
  so `athanor run -- sh -c 'PUBLIC_PLAUSIBLE_DOMAIN=stacks.aymandiab.com pnpm test'` is as green as
  the plain run.
- **Marking a book private** after it was published does not remove its past events from
  Plausible. A shared or public Plausible dashboard would expose the `book` values.
- **Rollback.** Unset the variable and run `deploy:site`. Earlier Worker versions and Pages
  deployments keep the tracker at their own addresses until they are taken down.

## Environment findings

Facts about the machines and services this repository runs on. What is open or in flight lives on Linear, team `STACKS`, and nowhere in the repository ([ADR-0212](./adr/0212-progress-md-is-retired-and-the-tracker-says-what-is-open.md)).

| Finding | Status |
| --- | --- |
| Node and pnpm | Node 24 or later (`engines` in the root `package.json`; CI and the container run 24), and pnpm at exactly `packageManager`'s version |
| **`.astro` files are typechecked and counted by nothing** | TypeScript reads them inside `pnpm build` as G50 (`astro-types`), through `@astrojs/ts-content-mapper`, pinned exact on `packages/site` and named in `packages/site/tsconfig.astro.json` ([ADR-0268](./adr/0268-one-compiler-and-one-linter.md)). ⚠️ **Never put `contentMappers` in a `tsconfig.json`**: Oxlint reads that name and refuses it. ⚠️ **Keep logic in `.ts`**: every mutation scope and every complexity population globs `*.ts`, so logic in an `.astro` file earns no score and no series |
| **On Windows, sharp keeps a file it read by path open** | ⚠️ libvips's file cache holds the handle, so the same process can neither rewrite nor delete the cover (EBUSY, or UNKNOWN on open). Linux allows both, so CI never sees it. Every module that opens an image by path imports sharp from `packages/core/src/covers/sharp.ts`, which sets `sharp.cache({ files: 0 })`. Import sharp from there in a new one |
| **`node -e` with ESM top-level await exits silently** | ⚠️ prints nothing, exit 0. Put scripts in a file and run with `pnpm tsx` |
| **The Bash tool sandbox blocks network** | ⚠️ outbound `fetch` needs `dangerouslyDisableSandbox` |
| **A worktree cut by anything but `pnpm worktree` has no `node_modules`** | ⚠️ every command fails with `'tsx' is not recognized`, which reads as a broken toolchain. Run `pnpm install` in it first. A root-only install (`pnpm add -w`) also leaves `packages/site/node_modules` missing: `astro` and `three` are the site package's dependencies, so `pnpm test` fails every spec that imports `three`, `pnpm build` dies at `Cannot find module 'three'`, and Stryker's sandbox fails with *"Failed to load tsconfig 'astro/tsconfigs/strict'"*, which names a tsconfig and misleads |
| Google Books unauthenticated | ⚠️ 429s on a shared quota: a bonus, never a dependable fallback |
| **Open Library's bare `/api/books` answers 404; `/api/books.json` answers 200** | ⚠️ the docs still show the bare path. The 404 is silent (`HttpGet` returns `undefined` for it as for a miss), so every ISBN lookup would fall through to Google's fuzzy `q=isbn:`. [ADR-0093](./adr/0093-open-library-isbn-lookups-ask-api-books-json.md) |
| **Fixture-capture scripts need the key in the *environment*** | ⚠️ a script that reads `process.env` without `loadEnv()` records a corpus of 429s when the key is only in `.env`, and G26 goes green against it. Check any capture script's env before trusting what it wrote. See [`gates.md`](gates.md) |
| **Zone bot protection can refuse the deploy check** | ⚠️ see *The deploy check and the zone*, below: the deploy works, the *verification* does not |
| **The scripts echo the commands they run** | ℹ️ `gate:public` prints two `$ pnpm …` lines and `pnpm worktree` one. Nothing asserts on that stdout |
| **Stryker's default plugin glob loads nothing under pnpm** | ⚠️ the child runner reports *"no TestRunner plugins were loaded"*. Name the plugin: `plugins: ["@stryker-mutator/vitest-runner"]`. See [ADR-0053](./adr/0053-stryker-measures-eight-declared-scopes.md) |
| **Stryker's TypeScript checker is not installed, and `tsconfigFile` names no file** | ℹ️ `checkers` stays `[]` by decision ([ADR-0070](./adr/0070-the-type-checker-stays-off-until-the-compiler-is-hashed.md)). `@stryker-mutator/core` rewrites the tsconfig it finds through `ts.parseConfigFileTextToJson`, which TypeScript 7 does not export from `typescript`, so a real filename crashes every run at startup. An absent one skips the rewrite ([ADR-0268](./adr/0268-one-compiler-and-one-linter.md)) |
| **`process.chdir()` does not exist in a worker thread** | ⚠️ Stryker's vitest-runner hardcodes `pool: 'threads'`, and `packages/cli/src/env.test.ts` calls `chdir`, so any mutation scope wide enough to pull that spec in dies at the **dry** run. `vitest.stryker.config.ts` drops the one spec |
| **A Stryker run that crashes leaves its sandbox behind** | ℹ️ `cleanTempDir: true` cleans after a run that *completes*; a failed one leaves a 3 MB `.stryker-tmp/sandbox-*`. Gitignored, so nothing notices: delete it by hand. It cannot pollute `pnpm test`: `vitest.config.ts`'s includes are anchored at `packages/` and `gates/` |
| **`promtool` rejects a naive concatenation of two `.prom` files, and the whole file dies** | ⚠️ `# EOF` terminates an OpenMetrics document, so a second document after it is *"unexpected data after # EOF"* and **no block is written**. Strip `# EOF` from all but the last file and the blocks ingest with timestamps intact; that is the join `trend:sync` does ([#158](https://github.com/mephistopheles4/stacks/issues/158)) |
| **CRLF anywhere in a `.prom` file is a parse error** | ⚠️ *"invalid metric type \"gauge\r\""*, met by concatenating records with PowerShell's `Set-Content`. The emitter writes a bare LF |
| **`promtool` comes out of the Prometheus image, and needs `--entrypoint`** | ℹ️ the image's entrypoint is `prometheus`, so the backfill is `docker run --rm --entrypoint promtool prom/prometheus:<tag> tsdb create-blocks-from openmetrics …`. `pnpm trend:sync` takes both halves from one pinned tag on purpose ([ADR-0058](./adr/0058-the-trend-store-is-a-container.md)): a `promtool` that disagrees with the server about block format fails as *the sync worked and the dashboard is empty*. ⚠️ Set `--storage.tsdb.retention.time` too: the default is 15 days and would delete a fourteen-day replay hours after it landed |
| **Actions minutes are free here** | ℹ️ `mephistopheles4/stacks` is public, and Actions on standard runners in a public repository has no minute quota. ⚠️ That is a property of the repository's visibility: made private, the nightly costs ~750 min/month against the 3,000 allowance on Pro, and the cadence becomes a real decision. `mutation-run-runtime` is the series that would price it |
| **A GitHub Actions `schedule:` only fires from the default branch** | ℹ️ `.github/workflows/metrics.yml`'s nightly, and `workflow_dispatch` on it, cannot be observed from a pull-request branch: the file has to be on `main` first. The emitter half is testable locally; the workflow half is observed after merge, by dispatch |
| **A check that only executes on `main` is a check no pull request can prove** | ⚠️ G17 (`deploy-branch`)'s real-checkout arm has a pull-request twin through a designed stop, and what stays `main`-only is the one decision `--any-branch` skips. The mechanism and what to do on a red `main` are on G17's row in [`gates.md`](gates.md) |
| **`git checkout -- <path>` discards uncommitted work on a tracked file, and is a no-op on one only the working tree has** | ⚠️ reverting a planted defect takes the real edits with it when the plant and the work are both uncommitted. Commit before planting |
| **The live site answers a `HEAD` with 200 and no `content-length`, for a cover it has and for a path it does not** | ⚠️ not a 404, and no size to compare. A missing path comes back as the shelf's page, so the cover check downloads each cover and reports one that is not an image as `uncomparable`, counted and named, never as stale and never silently dropped. See [the log](./log/2026-08-19-the-reading-half-lands-and-a-count-that-said-three.md) |
| **After a real context loss, Android Chrome blocks WebGL for the page, and a force-stop clears it** | ⚠️ on the Pixel 10 Pro XL, after `GPU process exited unexpectedly` a new canvas in the same page is refused (`Web page caused context loss and was blocked`) for at least 24 s, and a reload at about 9 s is refused too ([the log](./log/2026-09-25-a-lost-context-falls-back-to-painted.md)). **A run after a loss measures the block, not the shelf**, so force-stop Chrome and clear the site's lost-context record before looking again |
| Resolved versions | read `package.json` and `pnpm-lock.yaml`; the trend store's image is pinned in `scripts/trend-sync.ts` |

### The deploy check and the zone

When the zone answers automated requests with a Cloudflare challenge (`403`, `Cf-Mitigated: challenge`), `deploy:site` uploads correctly and then cannot confirm what the site is serving. Allow "definitely automated" traffic and the check reads the site again. The check reports the refusal instead of waiting it out ([ADR-0027](./adr/0027-deploy-check-reports-refusal.md)). Four things to know:

- **Images are exempt, so the loud part of the output stays green.** A run makes one HTML request and one per cover; only the HTML one is challenged. `.json` is challenged too, `.png` and `.jpg` are not.
- **A refusal reads like the edge propagation delay the check waits out.** It surfaces as "serving a build with no stamp". The check distinguishes the two rather than relying on a setting.
- **A DNS change is not the first suspect.** `stacks.aymandiab.com` is proxied through the zone, which is the necessary condition for zone rules to apply at all; a setting changed, not the routing.
- **Only the zone can date a change.** Security → Events names the service that mitigated a request, and the account Audit Log says who changed what and when. Nothing in this repository can see either.

### Notes for a cold session

- **`gate:public` and the fixture build for the device check each stage a fixture vault into `packages/site/public/`.** Running them while `pnpm dev:watch` is up swaps the live site to fixture data until the next vault edit. Rebuild with `pnpm stacks build --public --assets packages/site/public`.
- **Verify covers by eye, not by counting.** A contact sheet shows a placeholder graphic or a different book that no count distinguishes.
- Configuration lives in `.env` (gitignored): `STACKS_VAULT`, and `GOOGLE_BOOKS_API_KEY`, without which Google Books 429s on a shared quota. There is exactly one, in the main checkout, and every worktree reads it.
- The vault in `fixtures/` is invented, and the provider replies beside it keep only facts and invented blurbs. No copyrighted material, ever; see [`fixtures/README.md`](../fixtures/README.md).
