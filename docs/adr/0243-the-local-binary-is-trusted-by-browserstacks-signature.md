# ADR-0243 — The Local binary is trusted by BrowserStack's signature, not by one build's hash

**Date:** 2026-12-23
**Status:** accepted
**Issue:** STACKS-3

## Decision

The device check runs BrowserStack's Local binary only when its SHA-256 is in the checksum list
BrowserStack publishes beside it, and that list carries a good signature by one key. The key is
pinned: `scripts/lib/browserstack-signing-key.asc`, fingerprint
`2F33 AD14 CAEC B66D C20C F5F4 0B2D E38D BDE3 6F90`. `gpgv` checks the signature in a step of
`devices.yml` that runs before the key-holding one and has no secret. Anything else is refused and not
run.

This covers the Linux program, which is what CI runs. The Windows one is checked by its code signature
([ADR-0283](0283-a-session-starts-the-browserstack-bridge.md)).

## Why

The pin was the hash of one build, at an address that serves only the latest one. BrowserStack
replaced the build on 2026-12-08 and the next 30 runs on `main` were refused, two weeks without a
device check. The refusal was right; the pin could only ever end that way.

- **A versioned download** does not exist for current builds: addresses naming 8.9.35 to 8.9.40
  answer 403, and the one `v8.9` address holds a build from 2023.
- **The `browserstack-local` npm package** under a lock file pins the wrapper and not the program,
  which it downloads itself, unchecked. It would also put an installed package beside the key.
- **A new hash by hand at each release** keeps a person's eye on every build, and the check is red
  from each release until someone looks.

## What it costs

Nobody here approves a new build before it runs beside the access key, with the reach of the CI
machine for that job: whoever holds BrowserStack's signing key is trusted to. A signed older build is
accepted too. The key has no end date, and the
copy is fixed, so a key BrowserStack revokes is not noticed, and one it replaces is noticed
when its lists stop verifying; the run is then red with *"signed by a key that is not the pinned one"*, and the new key
is checked by hand against BrowserStack's docs before it replaces this one.

## How this was decided

- **2026-12-28** — Accepted: the pull request merged on 2026-12-24 (#697). The line on Windows is new (STACKS-67).
