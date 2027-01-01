# ADR-0283 — A session starts the BrowserStack bridge itself

**Date:** 2026-12-28
**Status:** accepted; owner decision, from chat, recorded on STACKS-64.
**Issue:** STACKS-64
**Adds to:** [ADR-0165](0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md), whose launcher was the owner's to start and stop, and [ADR-0243](0243-the-local-binary-is-trusted-by-browserstacks-signature.md), which covers the Linux program only.

## Decision

1. **A session may start `scripts/browserstack-local.ts` without asking, and stops it when done.** The rule that only the owner starts and stops it is gone, and no other permission step replaces it. The bridge still carries the fixture build and nothing else. It is for looking at a change; when a change must be checked on real devices is decided in [ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md).
2. **`--key-file` reads the saved key**, from `~/.config/browserstack.env`, as `pnpm check:devices` does. Nobody types it and no session reads it.
3. **`--stop` ends the bridge, and an hour ends it anyway.** A session has no terminal to press Ctrl-C in, and one that ends early would leave the port open.
4. **On Windows, BrowserStack's program is kept only when Windows calls its code signature valid and the signer's organisation is exactly `BrowserStack, Inc.`, in the US.** `scripts/check-local-binary.ts` fetches it from BrowserStack's own host and deletes anything else.
5. **Every worktree runs one copy of the program, in the main checkout's `artifacts/browserstack/`** (STACKS-74). `--shared` puts it there after the same check, and `--binary` still names another.

## Why

The owner's words: "That was literally the purpose of the bridge, but somehow it was safer to ask me for permission first." A change that only a real phone can show was reaching `main` before any phone saw it ([ADR-0244](0244-the-hand-run-phone-check-is-retired.md)).

BrowserStack's signed checksum list names its Linux builds only, and [its docs](https://www.browserstack.com/docs/local-testing/verify-local-binary) say the Windows program is code-signed instead. Pinning today's certificate would refuse the program at the next renewal, as the pinned hash did before ADR-0243.

Windows asks about network connections once per program path, so a copy in each worktree asked the owner again each time. A program outside every worktree would do as well; the main checkout's `artifacts/` was already there, ignored by git, and is found from any worktree.

## What it costs

- **No person looks before a tunnel opens.** The launcher's own checks are what is left: it builds the fixture site, judges it, and serves that folder alone.
- **The Windows check is weaker than the Linux one.** It trusts every certificate authority Windows trusts not to give that company's name to somebody else, where Linux trusts one pinned key. A certificate revoked since the signing may not be noticed.

## How this was decided

- **2027-01-01** — Says where the rule for when to run the check lives, now that there is one (STACKS-87).
