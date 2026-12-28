# ADR-0135 — The Turnstile widget is made and rotated by a script, outside Terraform

**Date:** 2026-11-05
**Status:** accepted. The owner asked for it ("Could we write a script that will be creating the
turnstile secret, and we could use it to rotate that secret in the future if we need?", then "Yes,
build it") and signed off the spec after two security-pair rounds on issue
[#537](https://github.com/mephistopheles4/stacks/issues/537).

## Decision

The Ask the library Turnstile widget is created, and its secret rotated, by `pnpm turnstile`
(`scripts/turnstile.ts`, with its logic in `scripts/lib/turnstile.ts`), through Cloudflare's
Turnstile API, in place of the dashboard. It sets the secret on the Ask Worker as `TURNSTILE_SECRET`
with `cf workers secrets update`, the secret on standard input and nowhere else. The widget's one
domain is `SITE_URL`'s host and the Worker is `STACKS_ASK_WORKER`
([ADR-0238](./0238-deploy-identity-comes-from-env-and-ask-needs-a-zone.md)).

- **Outside Terraform.** The provider could create the widget, but its `secret` attribute
  would then sit in the local state file. A script keeps the secret in one process's memory for one
  run, so it never rests on this machine.
- **After `deploy:ask`.** `--create` sets the secret on the Worker straight away, so the Worker has
  to exist: the script checks for it, read-only, before any Turnstile call.
- **Rotation sends `invalidate_immediately: false`** every time. Cloudflare keeps the old secret
  valid for two hours and refuses a second rotation inside that window; its docs name no default.
- **`--sync`** sets the widget's current secret without rotating. Cloudflare's widget GET returns
  `result.secret`, so a put that fails after a create or rotate loses nothing: the secret is read
  back. The list response does not carry it.
- **Transport settings are refused, not just forced.** Node reads `NODE_EXTRA_CA_CERTS`,
  `NODE_USE_SYSTEM_CA`, `NODE_USE_ENV_PROXY` and the `--use-env-proxy`, `--use-system-ca` and
  `--use-openssl-ca` options of `NODE_OPTIONS` for the script's own `fetch`, which carries the typed
  token, so forcing `cf`'s environment does not cover it. `--tls-keylog` is refused with them: it
  writes TLS session keys to a file. Node reads `_` and `-` in an option name as the same, so the
  match is made on the dash spelling after the underscores are turned into dashes. The script refuses
  each in the shell, in any letter case, naming the variable and never its value, beside the refusal
  of `NODE_TLS_REJECT_UNAUTHORIZED` unless it is `1`.
- **The token is typed.** A short-lived API token (Account > Turnstile > Edit, expiry within 24
  hours, checked by `GET /user/tokens/verify` or its account form) is read from a no-echo prompt on
  Node's raw-mode stdin, never from an environment variable, flag or file; the script refuses when
  stdin or stdout is not a terminal. Every successful run ends by telling the owner to delete the
  token.

## Why

- **The secret must never rest here.** Terraform state is a file on disk the plan reads and apply
  rewrites. A dashboard click has the same property but leaves the owner copying a secret by hand
  into a terminal, which is the step most likely to land in shell history or a screen share. A script
  that pipes it removes that step.
- **A script handling a live secret has to be built to be unable to print it.** What shaped the code:
  - **`cf` is the larger surface**, because it takes settings from its environment and from the folder
    it runs in. So every call is the lockfile's `cf`, run by its entry point under Node with no shell
    (G67, `release-age`); it runs from `packages/ask`, whose own `.env` and `.env.local` are refused
    like the root's when they name an API token, an API key or another API host; its environment is an
    **allowlist** plus forced values, rather than the shell minus a denylist; and the Worker check
    comes first.
  - **Responses are parsed in one place and never quoted.** A library's parse error can quote a
    fragment of its input, and the input may hold the secret, so an error the script did not raise
    prints its class only.
  - **Branch checks stop accidents.** `main`, a clean tree and `HEAD` at `origin/main` stop a run
    from an agent's branch or unsaved edits. They do not stop a hostile process running as the
    owner (editing `node_modules`, `NODE_OPTIONS` or the shell profile), which the owner put out of
    scope.

## The allowlist

Kept from the shell, by upper-cased name: `PATH`, `PATHEXT`, `SYSTEMROOT`, `SYSTEMDRIVE`, `WINDIR`,
`COMSPEC`, `TEMP`, `TMP`, `TMPDIR`, `USERPROFILE`, `HOME`, `HOMEDRIVE`, `HOMEPATH`, `APPDATA`,
`LOCALAPPDATA`, `ALLUSERSPROFILE`: what the spawn needs, and the home and app-data names `cf`'s login
store is found from. `XDG_CONFIG_HOME` and `CLOUDFLARE_AUTH_PROFILE` are deliberately left out; an
owner who relies on either gets no login, so the Worker check refuses, which fails closed.

Forced: the account id, Cloudflare's API base URL, `NODE_TLS_REJECT_UNAUTHORIZED=1`,
`CF_SEND_TELEMETRY=false`, `DO_NOT_TRACK=1`, `CF_DELEGATION=1` and `WRANGLER_LOG_SANITIZE=true`, a
name `cf` still reads (`buildCfEnv`).

## Accepted, with the owner's agreement

- The secret stays **readable at Cloudflare** by any token with Turnstile Sites Read or Account
  Settings Read, as for every widget made by hand. Keeping it out of Terraform state is about it
  never resting on this machine, not about it being unreadable.
- The secret and the token are held in the script's memory for one run; a token pasted from a
  clipboard may stay in Windows clipboard history, which deleting the token after the run ends.
- **There is no mode that invalidates the old secret immediately.** A leaked Turnstile secret
  verifies tokens and cannot mint them, so a two-hour overlap after a leak is accepted. For an
  emergency the dashboard's rotation remains.
- A hostile process running as the owner is out of scope.

## Not confirmed

No run against Cloudflare is recorded in this repository. Written from Cloudflare's docs
and not from a live run: the account-token verify path, the error a second rotation gets, a site
key's exact length, and `cf`'s output lines. Each fails closed.

## Consequences

- G67 holds both script files to `cf`'s entry-path form, with planted cases.
- No dependency is added: the prompt is Node's raw-mode stdin.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): the script runs `cf` and not wrangler, so its
  command, its refused files, its environment and its open questions are `cf`'s, and the domain and
  Worker name come from ADR-0238's environment names.
