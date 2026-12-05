# ADR-0205 — A cover redirect is followed only to its own host or archive.org

**Date:** 2026-12-05
**Status:** accepted, as the lead session's pick, flagged for the owner's review.
**Issue:** STACKS-10

## Decision

`download` in `packages/core/src/covers/cache-cover.ts` refuses a cover URL that is not `https:`, before sending anything. It never lets `fetch` follow a redirect (`redirect: 'manual'`). It follows a redirect by hand, at most three hops. Each hop must be `https:` and go to the host the download started on, or to `archive.org` or one of its subdomains. Anything else is refused with a console warning that names the book and the host, never the full URL. G18 (`bounded-cover-bytes`) holds each refusal.

## Why

STACKS-10 asked for every redirect to be refused, so that a cover is fetched only from the address the provider named. That would drop every Open Library cover. Open Library is the first provider, and its cover host answers with a redirect to `archive.org`, which holds the bytes. `docs/log/2026-08-20-gate-register.md` records a real cover fetched from there. The bake-input fetcher already follows the same pattern: HTTPS only, and a redirect is re-checked against a host list.

## Alternatives

- **Refuse every redirect.** This was the ask. It would cost Open Library's covers.
- **Follow any `https:` redirect.** This fixes the scheme but not where the bytes come from.
- **Keep a separate redirect list for each provider.** It is more precise, but nothing today needs more than one extra host.

## What it costs

`archive.org` can serve a cover for any provider's URL that redirects there. A new provider whose host redirects elsewhere gets no cover until its host is added to `REDIRECT_HOSTS`, and the warning says which host it was.
