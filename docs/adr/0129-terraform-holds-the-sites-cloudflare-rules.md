# ADR-0129 — Terraform holds the site's Cloudflare rules, under `infra/`

**Date:** 2026-11-05
**Status:** accepted. The owner chose "infrastructure in the repo as code
wherever a tool allows it". Whether it has been applied is not confirmed here:
[`infra/README.md`](../../infra/README.md) lists what is still unverified.

## Decision

The rules the Ask the library feature depends on, which live in Cloudflare's
dashboard and not in a repository file, are written in `infra/` as Terraform: the
WAF rate-limit rule, the AI Gateway, and the Health Check with its notification.
Exact tool and provider versions are pinned and `.terraform.lock.hcl` is
committed. State is local and never committed.

**The gateway's spend cap is the exception.** It is a gateway policy, made once
with `cf` by the command in `infra/README.md`, because the pinned provider has no
resource for one ([ADR-0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md)).
`terraform plan` does not show it.

## Why

The WAF rule limits abuse. A rule that exists only in a dashboard can be edited
without a diff, and the repository's claims about it would go stale unseen. As
code, the first `terraform plan` is read for any change to an existing rule before
apply, and `terraform destroy` is the way back for the four resources it holds.

## Boundaries

- **The Turnstile widget and secret are made by `pnpm turnstile`**, outside
  Terraform ([ADR-0135](./0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md)).
  The secret must never enter Terraform state.
- **The token is scoped** to one zone, the account's AI Gateway and what the
  Health Check notification needs, has an expiry, is set only on the Terraform
  command and never goes in `.env`, so it cannot reach `deploy:ask`.
- **The zone also carries the root domain**, so any plan that changes a rule
  outside `infra/` is a stop-and-ask.
- **The alert recipient is a variable**, never committed.
- **No mutation scope, no CI job.** Applying is the owner's step.

## What was rejected

- **Dashboard-only.** Nothing to diff, review or roll back.
- **`cf`'s own config for the rules.** It covers the Worker, its routes and
  bindings (and does, in `packages/ask/cloudflare.config.ts`), but not zone rules
  or the gateway.
- **An encrypted state backend.** It is more machinery than one owner and one
  small zone need, and the secret is kept out of state instead.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): the spend cap is a gateway policy outside Terraform,
  the Turnstile widget is made by a script, and the Worker's config is `cf`'s.
