# ADR-0235 — The site is a Workers static-assets Worker, and `cf` replaces wrangler

**Date:** 2026-12-15
**Status:** accepted. **Owner decision, from chat**, on issue STACKS-13: "you keep writing rules in
stacks to stop the migration, im done with your rules, migrate it", then "you can also use the
cloudflare docs to make sure the setup fits our needs and we use latest best practices". **Overrules**
[ADR-0140](./0140-stay-on-pages-until-the-hostname-switch-is-tried.md), with no spec gate, and
**supersedes** [ADR-0116](./0116-wrangler-is-a-pinned-dev-dependency.md)'s choice of CLI while keeping
its rule. The owner's design answers, the same day: keep two Workers; the way back is "already
proven"; previews use preview URLs; the gateway's spend cap moves to a policy in the same work; the
scripts use the owner's `cf` login; the evals call the model with that login and no gateway.

## Decision

- **`cf` 1.0.0 is the only Cloudflare CLI**, an exact root devDependency checked against its pin before
  every run, as wrangler was, and every script runs it by its entry point in the root `node_modules`
  under Node, with no shell (the owner's answer to the review's A2). wrangler and
  `packages/ask/wrangler.jsonc` are gone; each Worker is configured by a `cloudflare.config.ts`
  beside it.
- **The site is an assets-only Worker, `stacks-site`**, deployed with `cf deploy ./dist` from
  `packages/site`. Unknown paths answer with the index page (`single-page-application`), and
  `_headers` still sets the headers.
- **It takes `stacks.aymandiab.com/*` as a route, not a custom domain.** A route outranks the Pages
  custom domain on the same hostname, so the first deploy takes traffic with no gap, and deleting the
  route hands it back to Pages: that is the way back, and the Pages project stays until the owner
  removes it. The Ask Worker's exact `/api/chat` routes are more specific and still win.
- **The Ask Worker builds once with `cf build`**, the built config and bundle are checked, and exactly
  that build is uploaded (`cf deploy --prebuilt --provision=false`).
- **The fixture preview is one named preview**, `preview-fixture`, on `stacks-site`, with
  `workers.dev` off and preview URLs on.
- **The scripts that read Cloudflare use the owner's `cf` login**: `ask:status` through `cf o11y
  telemetry query` (an `ASK_STATUS_TOKEN` still comes first), the Turnstile script through `cf workers
  secrets`, the evals through `cf ai run`, straight to Workers AI and through no gateway.
- **The gateway's spend cap becomes a gateway policy** (`infra/README.md`), because Cloudflare has
  deprecated spend limits and the pinned provider has no policy resource.

## Why

The owner asked for it, overruling the rule that held the move back. Cloudflare's docs point new static sites at Workers static assets, and `cf` is the CLI it now publishes for both Workers. A route rather than a custom domain was chosen from
Cloudflare's docs, because it is the one cutover with no gap and a one-step way back.

## Consequences

- `cf` reads credentials from disk only in the folder it runs in, so the scripts run it from
  `packages/ask` or `packages/site`. `cf` 1.0.0's dist (`dotenv-*.mjs`) shows what it reads: `.env`
  and `.env.local` there, plus `.env.<mode>` and `.env.<mode>.local` under `--mode`, and of those only
  `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`, `CLOUDFLARE_ACCOUNT_ID`,
  `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_COMPLIANCE_REGION`, `CLOUDFLARE_DEPENDENCIES_INSTRUMENTATION`,
  `CLOUDFLARE_ZONE_ID` and `WRANGLER_API_ENVIRONMENT`; a name in the environment beats a file. Only
  the Turnstile script refuses a `.env` there that names one; the other scripts do not look.
- **The pinned `cf` runs only because delegation is off.** `cf` 1.0.0's bin hands the run to whichever
  `cf` the folder it runs in resolves, a package's own `node_modules/cf` first, unless `CF_DELEGATION`
  is set to anything non-empty (`dist/delegate-*.mjs`). The pin check reads the root copy, so every
  script sets `CF_DELEGATION=1` beside the telemetry switches, and so does the "ask worker" entry in
  `.claude/launch.json`.
- **The way back serves the build from before the cutover.** The Pages project's production
  deployment is frozen at the last Pages deploy and cannot be deleted while the project exists, so
  deleting the route puts that build back on the hostname, and a book made private since would
  reappear. Until the cutover is checked, that is the accepted risk; the plan is to delete the Pages
  project once the Worker is confirmed live, after which the way back is a fresh deploy to Pages.
- `preview:fixture --delete` removes the named preview, but the version the upload made keeps its own
  preview URL until preview URLs are turned off and the site deployed.
- **An eval run has no spend limit in front of it**, since `cf ai run` has no gateway option.
- A policy fails open when the gateway cannot read spend; its docs say so.
- [ADR-0019](./0019-deploying-is-local.md), [ADR-0027](./0027-deploy-check-reports-refusal.md),
  [ADR-0135](./0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md) and
  [ADR-0165](./0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md) keep
  their decisions; where they name wrangler, Pages or an empty env file, read `cf`, the site Worker and
  the folder `cf` runs in.
