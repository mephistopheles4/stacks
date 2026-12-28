# ADR-0128 — The CSP admits Turnstile's origin in two directives, and nothing else for Turnstile

**Date:** 2026-11-05
**Status:** accepted. The owner approved it on 2026-11-04.

## Decision

`https://challenges.cloudflare.com` is in `script-src` and is the one source of
`frame-src`, on every page, because Astro emits one policy for the whole site.
Turnstile adds nothing to `connect-src`: the drawer's one request is to
`/api/chat` on the site's own hostname. G20's `CSP_DIRECTIVES` holds the full set,
and any source in the policy that the list does not name is red.
[ADR-0065](./0065-the-csp-is-generated-not-written.md) says how the policy is
made and which decision added each source.

## Why

Turnstile is the one check that does not key on an address, so it is the
check that holds up when addresses are many. It runs a script and a challenge
frame from Cloudflare's origin. This is the first origin the project chose to
add: the beacon origin ADR-0065 names is one Cloudflare injects.

## What limits the damage

- Turnstile's script loads when the drawer first opens, not on page load, so a
  visitor who never opens it makes no request to that origin.
- The set stays enumerable. An origin the list does not name, a
  `script-src-elem`, or the frame directive widened fails G20, and so does either
  of the two being dropped.
- `_headers` still denies framing the site, through `frame-ancestors`.

## What was rejected

- **Loading Turnstile on every page.** It sends browser signals and an address to
  Cloudflare for every visitor, including those who never ask a question.
- **A nonce or `strict-dynamic`.** The policy is a `<meta>` generated from the
  build; the origin list is the smaller change and the one a gate can read.

## Not confirmed

A question that reached the live Worker on 2026-12-17 had passed Turnstile's check
(#684), so a token can be earned. No record says that anyone read the live page's
console for a refused directive, for example a `style-src` or `connect-src` entry
Turnstile's frame might ask the parent for. A real question on the live page is one
of the owner's checks by hand
([what only the deployed Worker can show](../spec/ask-the-library/02-design-patterns.md#what-only-the-deployed-worker-can-show)),
and a finding there reopens this record.

## How this was decided

- **2026-12-28** — brought up to date (STACKS-67): later decisions added sources for
  other reasons, so "nothing else" is now said of Turnstile alone.
