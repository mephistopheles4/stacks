# ADR-0171 — The smoke gate is replaced by a three-device BrowserStack check after merge

**Date:** 2026-11-17
**Status:** accepted, built in [#618](https://github.com/mephistopheles4/stacks/issues/618)
**Issue:** [#618](https://github.com/mephistopheles4/stacks/issues/618)
**Spec:** [revision 2](https://github.com/mephistopheles4/stacks/issues/618#issuecomment-6955707557), with [the amendments](https://github.com/mephistopheles4/stacks/issues/618#issuecomment-6955792371)

## Decision

1. **There is no smoke gate.** `pnpm smoke:render` and every run of it are deleted. What its cells
   guarded is held by a unit test, held by the device check, or deleted: the pull request lists each
   cell by name.
2. **`pnpm check:devices` replaces it.** On a real Pixel in Chrome, a real iPhone in Safari and
   Chrome on Windows, in parallel, it opens the fixture build through BrowserStack Local. Each
   device opens the default room, and the two phones then open the scriptorium in a session of its
   own ([ADR-0262](0262-the-scriptorium-is-the-second-room.md)). The check is there for what only a real
   device shows: the room asked for is the one drawn, the shelf boots, a tap picks a book up with
   the address unchanged, the WebGL context lasts a hold (60 seconds on the Pixel, ten on the other
   two), and a finger scrolls a long page and turns the scriptorium's globe. It saves one screenshot
   a visit, five in all. The boot and the pickup are waited for on shelf state flags, never on a
   sleep. The steps are in
   [`docs/commands.md`](../commands.md#pnpm-checkdevices--the-three-device-check).
3. **CI runs it after merge only**, in `devices.yml` on a push to `main`, and it is no required check.
   A newer merge cancels an older run still going, so that commit gets no device verdict.
   The key is an environment secret of `browserstack`, whose branch policy allows `main` alone; a
   pull request, a fork and a pushed branch never hold it. The fixture is built and judged in a job
   with no secret; the job holding the key installs no package and runs `node` over this
   repository's own files, with a Local binary that BrowserStack's pinned key signed for
   ([ADR-0243](0243-the-local-binary-is-trusted-by-browserstacks-signature.md)) and one tunnel
   identifier per run. `scripts/lib/key-job.test.ts` holds the import
   graph and the environment.
4. **A change to what the shelf or a room draws, or to how a finger or a tap works there, runs it from
   its own branch first** (STACKS-87), by hand with the key saved on the owner's computer, before its
   pull request is marked ready. The pull request names the commit checked and each visit's result, a
   later commit that changes either needs a new run, and a red run is fixed first. Everything else needs
   no run. It is a rule and not a gate: the key stays out of every pull request job. The recipe is in
   [`docs/commands.md`](../commands.md#by-hand-from-a-branch).
5. **Nothing is added before a deploy.** If a deploy-time device check is ever wanted, it is a new
   issue.

## Why

A smoke gate drives a headless Chrome on a CI software renderer, and most of what it measured was
that renderer: G60 and G61 were four fifths of every pull request's wait, and the ones that stayed
flaked on a late sheet. ADR-0088 had already said that what kills the context on a phone is not
known and "is answered on a phone, not by arithmetic". The owner's direction (#618): delete the
smoke, do something in BrowserStack, and keep it to what code cannot check without flake.

## What it costs

Coverage against flake and agent time, decided by the owner's direction. Lost for good: the 50-book
render, the open-spread layout, the CSP-violation check, the keyboard, touch, focus and
accessibility cells, and any automatic warning before merge. The run from a branch is the warning
before then, and nothing but the rule makes a session do it. A broken boot that gets past it shows on
`main` right after the merge, red, and only GitHub's failure email announces it. The device screenshots are what a human looks at.

## What else left with it

Six rows of `docs/gates.md` are retired (G16, G59, G60, G61, G64, G65), and G35 is reduced to the
device check's pickup step, ⬜ until a live run is seen red.

## How this was decided

- **2027-01-01** — A change to the shelf's drawing or touch runs the check from its branch. The owner
  asked "why arent we running browserstack locally by default?" and, offered this rule, answered "Yes,
  make it a rule" (STACKS-87). #840 had reached `main` before any phone saw it.
- **2026-12-28** — Brought up to date with the second room, the 60-second hold on the Pixel, the
  finger scroll and the signed Local binary. The notes on athanor's browser and on `puppeteer-core` are
  gone, because both are. ADR-0108, on when two of the smoke gate's checks ran, is deleted: this page
  replaced it, and its rule for runs on `main` is in [ADR-0023](0023-ci-shape.md) (STACKS-67).
