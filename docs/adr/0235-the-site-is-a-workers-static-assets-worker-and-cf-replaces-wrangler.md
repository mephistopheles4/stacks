# ADR-0235 — The site is a Workers static-assets Worker, and `cf` is the only Cloudflare CLI

**Date:** 2026-12-15
**Status:** accepted. **Owner decision, from chat**, on issue STACKS-13: "you keep writing rules in
stacks to stop the migration, im done with your rules, migrate it", then "you can also use the
cloudflare docs to make sure the setup fits our needs and we use latest best practices". The owner's
design answers, the same day: keep two Workers; the way back is "already proven"; previews use
preview URLs; the gateway's spend cap moves to a policy in the same work; the scripts use the owner's
`cf` login; the evals call the model with that login and no gateway.

## Decision

- **`cf` is the only Cloudflare CLI**, an exact root devDependency, and every script runs it by its
  entry point in the root `node_modules` under Node, with no shell (the owner's answer to the
  review's A2). G67 (`release-age`) holds the pin and that one form. Each Worker is configured by a
  `cloudflare.config.ts` beside it.
- **A run refuses unless the installed `cf` is the pinned version.** After a bump merges, the
  scripts refuse until `pnpm install` brings `node_modules` up to the new pin. No flag clears it.
- **`cf` runs in a narrowed environment** (`uploadEnv` in `scripts/lib/upload.ts`), for the uploads,
  the fixture preview, `ask:status` and the evals: it leaves out every key the root `.env` set except
  `CLOUDFLARE_*` and `CF_*`, and every BrowserStack variable. Telemetry is forced off last, so neither
  the shell nor `.env` can turn it back on. The Turnstile script builds a stricter one
  ([ADR-0135](./0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md)).
- **The site is an assets-only Worker**, deployed with `cf deploy ./dist` from `packages/site`.
  Unknown paths answer with the index page (`single-page-application`), and `_headers` still sets the
  headers. The Worker's name, host and zone come from the environment
  ([ADR-0238](./0238-deploy-identity-comes-from-env-and-ask-needs-a-zone.md)).
- **With a zone, it takes its host as a route, `<host>/*`, not a custom domain.** A route outranks a
  Pages custom domain on the same hostname, so the first deploy takes traffic with no gap, and
  deleting the route hands it back to Pages. The Ask Worker's exact `/api/chat` routes are more
  specific and still win.
- **The Ask Worker builds once with `cf build`**, the built config and bundle are checked, and exactly
  that build is uploaded (`cf deploy --prebuilt --provision=false`).
- **The fixture preview is one named preview**, `preview-fixture`, of the site Worker, which has
  preview URLs on.
- **The scripts that read Cloudflare use the owner's `cf` login**: `ask:status` through `cf o11y
  telemetry query` (an `ASK_STATUS_TOKEN` still comes first), the Turnstile script through `cf workers
  secrets`, the evals through `cf ai run`, straight to Workers AI and through no gateway.
- **The gateway's spend cap is a gateway policy** (`infra/README.md`), because Cloudflare has
  deprecated spend limits and the pinned provider has no policy resource.

## Why

**The host.** The owner asked for it. Cloudflare's docs point new static sites at Workers static
assets, and `cf` is the CLI it now publishes for both Workers. A route rather than a custom domain was
chosen from Cloudflare's docs, because it is the one cutover with no gap and a one-step way back.

**The pin.** The upload runs with the owner's Cloudflare login, so the CLI has to be a package the
supply-chain checks fully reach. Only the lockfile puts one under both the release-age window and the
trust policy. Measured on pnpm 11.18.0, `pnpm dlx` applied the window and not the trust policy, even
with the policy passed on the call. Dependabot cannot see a version inside a script string either, and
a `package.json` pin is exactly what it bumps. The trust policy covers every package the deploy runs,
not `cf` alone, because they all run as the user who holds that login. The login never enters the
repository, `.env` or CI.

## Consequences

- **Every version uploaded stays public at its own address** while preview URLs are on, as every Pages
  deployment did. `previewUrls: false` in `packages/site/cloudflare.config.ts`, then a deploy, closes
  them all at once. It does not reach the Pages deployments from before the move: each stays public
  until it is deleted, and the production one until the project is.
- `cf` and its packages are in every install, CI's included, and in the `audit` job's scan.
- `cf` reads credentials from disk only in the folder it runs in, so the scripts run it from
  `packages/ask` or `packages/site`. The pinned `cf`'s dist (`dotenv-*.mjs`) shows what it reads: `.env`
  and `.env.local` there, plus `.env.<mode>` and `.env.<mode>.local` under `--mode`, and of those only
  `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`, `CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_COMPLIANCE_REGION`, `CLOUDFLARE_DEPENDENCIES_INSTRUMENTATION`,
  `CLOUDFLARE_ZONE_ID` and `WRANGLER_API_ENVIRONMENT`; a name in the environment beats a file. The
  Turnstile script refuses some of them there; the other scripts do not look.
- **The pinned `cf` runs only because delegation is off.** `cf`'s bin hands the run to whichever
  `cf` the folder it runs in resolves, a package's own `node_modules/cf` first, unless `CF_DELEGATION`
  is set to anything non-empty (`dist/delegate-*.mjs`). The pin check reads the root copy, so every
  script sets `CF_DELEGATION=1` beside the telemetry switches, and so does the "ask worker" entry in
  `.claude/launch.json`.
- **The way back serves the build from before the cutover.** The Pages project's production
  deployment is frozen at the last Pages deploy and cannot be deleted while the project exists, so
  deleting the route puts that build back on the hostname, and a book made private since would
  reappear. The [threat model](../threat-model.md) accepts this while the
  project is kept; the plan is to delete the Pages
  project once the Worker is confirmed live, after which the way back is a fresh deploy to Pages.
  Whether the project still exists is not confirmed here.
- `preview:fixture --delete` removes the named preview, but the version the upload made keeps its own
  preview URL until preview URLs are turned off and the site deployed.
- **An eval run has no spend limit in front of it**, since `cf ai run` has no gateway option.
- A policy fails open when the gateway cannot read spend; its docs say so.

## How this was decided

- **2026-12-28** — Took in what still held from ADR-0116 (the CLI pin and the narrowed environment) and
  ADR-0140 (old versions stay public), and both pages were deleted (STACKS-67). The Worker's name and
  host moved to ADR-0238's environment names.
