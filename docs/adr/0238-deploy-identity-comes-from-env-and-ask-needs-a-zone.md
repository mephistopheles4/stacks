# ADR-0238 — Deploy identity comes from the environment: the site needs no zone and serves on `workers.dev` without one, and Ask needs one

**Date:** 2026-12-15
**Status:** accepted. **Owner decision, from chat**, on PR #677 (STACKS-13): "yes we should fix it,
its not a tool just for me, its public / and yes definitely check the docs".

## Decision

- **Four environment names say who a deploy is**: `SITE_URL` (`https://<host>`), `STACKS_ZONE` (the
  zone's name or id), `STACKS_SITE_WORKER` (default `stacks-site`) and `STACKS_ASK_WORKER` (default
  `stacks-ask`). No deploy config and no script that runs `cf` names the owner's host or zone; a
  copy deploys as whoever runs it, with no file edited. Three owner-specific constants stay on
  purpose, none of them reaching `cf`: the analytics host (`PRODUCTION_HOST`, so a copy's
  visitors are never counted in the owner's analytics), the iOS swipe check's `LIVE_URL`, and the
  AI Gateway id, which is per account.
- **One zero-dependency module parses them**, `scripts/lib/deploy-identity.ts`, and both
  `cloudflare.config.ts` files and every script that runs `cf` for a Worker (`deploy:site`,
  `deploy:ask`, `preview:fixture`, `turnstile`, `ask:status`) read them through it. A value of the
  wrong shape is refused with a message before `cf` runs, never passed through.
- **The scripts hand the four names to `cf` explicitly**, set on the child in every letter case's
  place, an unset one as empty. `cf` reads only its own `CLOUDFLARE_*` names, and only from a `.env`
  in the folder it runs in, and the scripts narrow its environment (`uploadEnv`), so a value in our
  `.env` would otherwise never reach the config.
- **With a zone, routes; without one, `workers.dev`.** With `STACKS_ZONE` the site Worker takes
  `<host>/*` and the Ask Worker `<host>/api/chat` and `<host>/api/chat/health` on that zone, which
  is the owner's deploy unchanged. Without it the site Worker has no route and `workersDev: true`,
  and `SITE_URL` must then be the site Worker's own `workers.dev` address: a host of one's own
  with no zone is refused, because deployed with no route the Worker would land on `workers.dev`
  while the hostname went on serving whatever answered it before, with nothing said.
- **Ask needs a zone.** It answers on the site's own host, which takes a route, so `deploy:ask`
  refuses without `STACKS_ZONE`, and the Ask config throws if evaluated without one. The site alone
  still deploys.
- **`worker` is a function in both configs**, so the checks run when a Worker is built or deployed
  and not when `cf` only reads the file's settings.
- **infra/ takes the host as `var.host`**, with no default, as `zone_id` and `account_id` already
  are.

## Why

The project is public, and a copy that has to edit configs to deploy will one day deploy the
owner's routes, or commit its own. The facts this rests on, checked in `cf` 1.0.0's own
`node_modules/cf/dist`, its `@cloudflare/config` 1.0.0, and Cloudflare's docs:

- `workersDev` "Defaults to `true` when the Worker has no fetch triggers or `domains`, and `false`
  otherwise", and `previewUrls` defaults to `workersDev`: the `WorkerConfig` type in
  `@cloudflare/config`. The site sets both explicitly, `previewUrls: true` as before.
- `worker` is `ConfigInput<WorkerConfig>`, an object, a promise or a function of `{ isPreview, mode }`
  (<https://developers.cloudflare.com/cf/projects/cloudflare-config/>), and settings-only reads
  resolve the top level and never call it (`resolveAndParseConfigSettings` in `@cloudflare/config`).
  `cf` reads the settings to find the account and compliance region on commands like
  `cf workers deployments list --worker`, so a top-level throw would break those.
- `cf previews deploy` "builds the project with `isPreview` set to `true`"
  (<https://developers.cloudflare.com/cf/projects/>), and evaluates the same config, so
  `preview:fixture` passes the same four names.
- The config is loaded with Node's own `import()` and type stripping (`loadConfig` in
  `@cloudflare/config`), which follows a relative `.ts` import; checked by loading both configs
  through it with and without a zone.
- A more specific route pattern wins
  (<https://developers.cloudflare.com/workers/configuration/routing/routes/>), so Ask's exact paths
  still beat `<host>/*`.

## Consequences

- **The owner's `.env` needs `STACKS_ZONE=aymandiab.com`** beside its `SITE_URL`, and infra needs
  `TF_VAR_host`; nothing else changes for them. Without the zone, `deploy:site` refuses, naming
  `STACKS_ZONE`, rather than dropping the route; the dry run prints the route it carries.
- A bare `cf deploy` from `packages/site` without the names deploys no route. The dry run now
  prints `pnpm deploy:site` as the way to publish, not the bare upload.
- The analytics `PRODUCTION_HOST` stays the owner's: Plausible is opt-in, and on another host the
  tracker does not start.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): the hand-run phone check is gone, so the constant that
  stays is the iOS swipe check's.
