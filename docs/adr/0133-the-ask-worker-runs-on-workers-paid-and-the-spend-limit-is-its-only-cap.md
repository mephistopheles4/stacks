# ADR-0133 — The Ask Worker runs on Workers Paid, and the gateway spend policy is its only hard cap

**Date:** 2026-11-05
**Status:** accepted. The owner added Workers Paid on 2026-11-04 and says billing moves to
Unified Billing with budgets.

## Decision

The Ask the library Worker is built and sized for **Workers Paid**. The free plan's daily stop
at 10,000 Neurons is not there to protect anything, so **the AI Gateway's spend policy is the
only hard cap on calls that go through the gateway**, and G69 (`one-ai-call`) is what keeps every
call going through it.

The policy is $0.09 over a sliding 86,400 seconds, for every request. It is created with `cf` and
not by Terraform, as [`infra/README.md`](../../infra/README.md#the-spend-limit-moves-to-a-gateway-policy)
says, because the pinned provider has no resource for one.

## Why

Another need of the owner's put the account on Paid, and a plan belongs to the account, not to one
feature. Staying on the free plan would have kept its daily stop as a second cap; the owner chose
Paid knowing that.

## What this means

- **Limits.** A search reads every note with Thoughts, one fetch each
  ([ADR-0132](./0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md)).
  The free plan's 50 subrequests a request would have left room for only a few more books.
- **The cap is an estimate.** A burst can pass it by a little: on 2026-12-16 a $0.001 policy on a
  test gateway refused the third call, at $0.0018. It also fails open when the gateway cannot read
  current spend, as Cloudflare's docs say. Budget alerts only notify.
- **The rest of the bill is outside it.** Plain Worker requests on the paid plan do not go through
  the gateway, and what they can cost has not been read yet.
- **How a spent budget looks.** The Worker treats error 2045, or the policy's "Spending limit
  exceeded", as a spent budget and answers with plain search results.
- **Unified Billing.** The owner chose it for the gateway on 2026-11-06, and `infra/main.tf` sets it:
  calls are paid from AI Gateway credits, whose balance can go negative and is then charged to the
  card, so the policy stays the cap. Two things are not yet read: whether free daily Neurons still
  apply, and the error when credits run out. Until that error is known, the Worker logs it as an
  ordinary failure.

## What was rejected

- **Keeping Free for the Worker.** A plan applies to the account.
- **A second spend cap in code.** The gateway's policy is the cap; a counter in the Worker would be
  a second, softer one.

## How this was decided

- **2026-12-16** — the cap moved from a gateway spend limit, which Cloudflare has deprecated, to a
  gateway policy of the same size (STACKS-13).
- **2026-12-28** — brought up to date (STACKS-67) with that move, with what the cap does not cover,
  and with the Worker being deployed.
