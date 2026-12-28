# ADR-0127 — The Ask the library Worker is the site's first endpoint, and carries the first outbound flow of reading content

**Date:** 2026-11-05
**Status:** accepted. The owner approved the flows and the exception below on
2026-11-04: "we could go with your picks".

## Decision

A Cloudflare Worker, `packages/ask`, answers visitors' questions about the
library at `/api/chat`, on the site's own hostname, with Workers AI through an AI
Gateway whose policy caps the day's AI spend. When AI is unavailable it returns
plain word-search results. It reads only public build output, `/library.json` and
`/notes/<id>.json`, through a service binding to the site Worker, so it has no
access to the vault, the adapter or a note body: invariants 1, 2 and 4 hold by
structure, not by care. The Worker keeps no question or answer, logs only fixed
outcome codes and counts, and counts a visitor by an HMAC of the address and the
day.

## The exception

The trend layer was built under a rule that it adds no new outbound flow carrying
anything derived from the owner's reading. This feature is an approved exception
to that rule: a question, the remembered exchanges, catalogue lines and some
Thoughts go to Workers AI through the AI Gateway, and Turnstile sees a visitor's
browser signals and address. The content is already public and the owner asked for
the feature. G20 cannot see the flow, because it
leaves from the server and not the page.

## Why exact routes on a Worker of its own

The zone's rate rule must cover every address the endpoint answers on. So the
Worker has two exact routes on the site's hostname and no `workers.dev` or
preview address, and every other path stays with the site Worker. The two stay
separate Workers
([ADR-0235](./0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md)).

## What was rejected

- **A third-party chat service.** It would send the questions to a company the
  owner has no account with and bill per message.
- **Sending all Thoughts every time.** It costs far more a question than sending
  what a search finds
  ([ADR-0132](./0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md)).
- **A Pages Function**, when the site was on Pages. It would likely have answered
  on every old deployment address too, outside the zone's rule.

## Consequences

- Availability is not guaranteed, and that is accepted: a few addresses can spend
  a day's AI budget, and one visitor's 30 dearest questions could
  ([ADR-0136](./0136-ask-the-library-runs-on-deepseek-v4-1-flash.md)). Search
  results still come back.
- The cap holds the AI spend that goes through the gateway, and nothing else on
  the bill
  ([ADR-0133](./0133-the-ask-worker-runs-on-workers-paid-and-the-spend-limit-is-its-only-cap.md)).
- `packages/ask` has no `@cloudflare/workers-types`: the few binding methods the
  Worker calls are declared in `env.ts`, so the package adds no dependency.
- G69 (`one-ai-call`) holds every model call to one function that passes the
  gateway and `skipCache`, because a call without the gateway option is not
  counted against the cap.
- A log line carries the tokens and Neurons Workers AI reports for a question.
  The reply to the visitor carries neither.

## How this was decided

- **2026-11-05** — a live probe showed that an exact Worker route on the zone's
  hostname reaches the Worker while the site keeps every other path.
- **2026-12-28** — brought up to date (STACKS-67). The Worker is deployed, reads
  the library through a service binding, logs Neurons, and runs on Workers Paid;
  the page had said none of that, and that the whole bill was capped.
