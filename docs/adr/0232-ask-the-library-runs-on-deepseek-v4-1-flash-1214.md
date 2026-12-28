# ADR-0232 — Ask the library runs on DeepSeek V4.1 Flash 1214

**Date:** 2026-12-15
**Status:** accepted. The owner asked to run the evals on the new release ("lets run the eval") and
accepted the switch after reading the result (`/pact:make-it-so`, 2026-12-15). It is a release of the
model [ADR-0136](./0136-ask-the-library-runs-on-deepseek-v4-1-flash.md) chose, whose reasons and costs hold.
Issue STACKS-13, on whose branch the evals first ran through the `cf` login.

## Decision

The Ask the library Worker calls `@cf/deepseek-ai/deepseek-v4.1-flash-1214` in place of
`@cf/deepseek-ai/deepseek-v4.1-flash-1017`. `MODEL` in `packages/ask/src/limits.ts` is still the only
place the code reads the id. The rules text does not change; the contract's **Built for** line and its
changelog say so (version 0.5.2).

## Why

1214 is the newer release of the same model at the same price: Workers AI's pricing page lists both at
27,273 Neurons per million input tokens, 545 per million cached and 109,091 per million output. On the
18 eval cases, each asked twice through the Worker's own answer code, it passed 36 of 36, for 92,458
input and 7,655 output tokens, about 1,514 Neurons in all as the responses reported them.

Two answers called `search_library` where the case expected no tool: a bare "what did you like most
about the book?" and a follow-up asking for a python script. Both passed, the first by asking which book
was meant and the second by declining. A wasted search costs one tool call against the limit of two and
leaks nothing, so it does not block the switch.

## Consequences

- The evals ran with `cf ai run` under the owner's login, straight to Workers AI and not through a
  gateway, so the gateway's spend cap was not in front of them; the Worker itself still calls through
  its gateway.
- Rolling back is the one-line change to `MODEL`, then `pnpm deploy:ask`.

## How this was decided

- **2026-12-28** — reworded (STACKS-67): ADR-0136 now names this release itself.
