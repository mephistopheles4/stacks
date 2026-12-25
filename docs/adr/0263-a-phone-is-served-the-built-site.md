# ADR-0263 — A phone is served the built site, and the dev server stays on this machine

**Date:** 2026-12-24
**Status:** accepted. Changes what `STACKS_DEV_HOST=1` serves in [ADR-0020](0020-one-env-every-worktree.md); the setting, its default and the one `.env` stay as they are.
**Issue:** STACKS-46

## Decision

With `STACKS_DEV_HOST=1`, `pnpm dev:watch` builds the site into a folder of its own and serves that folder to the network, on the port after `PORT`. It rebuilds, the vault's public library first, when the vault, the site's source or the core source changes. The dev server runs beside it and listens on this machine alone, whatever the setting says.

The phone then shows what ships, the built site, rather than the development page.

## What it costs

- A change reaches the phone after a rebuild, a few seconds, and a reload by hand. The dev page on this machine still reloads itself.
- A build that fails, the vault's or the site's, takes the phone's page down until one succeeds, because the change it missed may be a book made private.
- The Ask drawer cannot answer on the phone: `/api/chat` belongs to the dev server's proxy.
- Analytics is off in this build, so a phone at home is never counted.
