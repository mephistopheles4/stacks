# ADR-0165 — The fixture preview and the tunnel launcher carry a fixture build only, and the BrowserStack key stays out of every `.env`

**Date:** 2026-11-16
**Status:** accepted, built in [#605](https://github.com/mephistopheles4/stacks/issues/605)
**Issue:** [#605](https://github.com/mephistopheles4/stacks/issues/605), a ticket of the room spec ([#593](https://github.com/mephistopheles4/stacks/issues/593)); how the room works now is in [`docs/spec/room`](../spec/room/02-design-patterns.md)

## Decision

1. **The fixture build is made by the tool, never assumed.** `scripts/browserstack-local.ts` (the
   tunnel launcher) and `pnpm preview:fixture` each build the 50-book fixture vault into a scratch
   `dist/` under `artifacts/room-devices/`, run G20's rules on it, and refuse a `library.json` that
   does not list the fixture's marker book (`FIXTURE_MARKER_ID`, the long-Thoughts book that only
   `scripts/make-50-book-fixture.ts` writes) or holds a title the generator could not have written.
   They serve or upload that folder alone, never the dev server or `packages/site/dist`.
2. **The preview is one named preview of the site Worker, a constant.** `PREVIEW_BRANCH` is
   `preview-fixture`; the command takes no name as an argument and refuses `main` and the production
   branch in any spelling. A preview is a public address, so it is read and then deleted
   (`--delete`, which removes that one name and nothing else). The version the upload made keeps its
   own address, still serving the fixture, until preview URLs are turned off
   ([ADR-0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md)).
3. **The confinement probe is a scratch-only file at the worker's path** (`--probe`). The worker's
   `_headers` block is keyed on that exact path, so the probe has to be served there to be read
   under it; it is written into the scratch copy after G20 has passed on it, never into `public/`.
   `--probe --control` loosens the block so the worker can fetch, and the probe must come back red.
   The page carries the real page's own policy, so a browser that applied the page's policy to the
   worker shows as eval blocked.
4. **The key lives in the launcher's own environment, or in a file outside the repository.** It is
   read from `process.env`, or with `--key-file` from the owner's credential file, goes to
   the binary through a temp `--config-file`, owner-only and deleted on exit, and is never in
   a URL, a command line, the binary's environment or a printed line. `deploy:site`, `deploy:ask`,
   `preview:fixture`, `turnstile`, `ask:status`, `evals:ask` and the launcher refuse to run while a
   root `.env` or `.env.local` names a `BROWSERSTACK_` variable (names only), because the deploys
   load the root `.env` into their own environment, and `uploadEnv` drops every such variable from
   what `cf` is given.

## Why

A tunnel carries whatever is on its one port to a device cloud, and a preview is a public address:
the only content either may carry is invented. Checking the build, and not the operator's care, is
what makes a mistake a refusal. The key is the one credential here that no gate can see leave, so the
rules keep it out of the places a process other than the launcher reads.

## A key in the shell

A key in the shell of a deploy is dropped from `cf`'s environment, not refused: the shell is the
owner's, and the refusal is of the repository's own env files.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): the preview is a named preview of the site Worker,
  not a Pages branch; the key may come from a file outside the repository
  ([ADR-0283](./0283-a-session-starts-the-browserstack-bridge.md)); and the config file's key name, `key`, is
  confirmed, since the device check brings its tunnel up with it.
