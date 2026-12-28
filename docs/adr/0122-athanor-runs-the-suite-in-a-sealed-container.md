# ADR-0122 — athanor runs the suite in a container, from an image that holds the installed workspace

**Date:** 2026-10-21
**Status:** accepted

## Decision

The root `package.json` carries an `athanor` key, and
`docker/athanor/Dockerfile` is the image it builds. athanor is not a
dependency and not a `pnpm` script: it is installed on the machine, and
nothing in CI or in any gate needs it. Four commands are named: `test`,
`typecheck`, `lint` and `build`.

The image installs the workspace with `pnpm install --frozen-lockfile` into
`/home/node/work`, the folder athanor unpacks the snapshot into, and is keyed on
the manifests alone.

## Why

The container keeps parallel runs apart: two suites cannot meet in the file
system or on a port.

A run installs nothing, so the installed `node_modules` has to be in the image,
and it has to be where the run's tree lands: `node_modules` is gitignored, so the
snapshot never carries one and unpacks over it untouched. Keying the image on the
manifests rather than the source keeps a source edit from rebuilding it.

⚠️ **The container is not a sandbox to rely on.** Since athanor 0.6.0 a run has
the network, so a test that goes round `fetch` reaches a server there as it does
on the host. G21 (`no-live-network`) replaces `fetch` in both places.

## Consequences

- A dependency change rebuilds the image on the next run; the build obeys the
  release-age window and the trust policy as CI does.
- Git in the container is a single commit with no remote. Every gate passes
  against that today.

## Alternatives rejected

- **Installing at run time** from a store baked into the image. It costs an
  install on every run for no gain.
- **A pnpm script for athanor.** It would name a tool that is not installed by
  `pnpm install`, and G14 would hold `AGENTS.md` to it.

## How this was decided

- **2026-12-28** — The page called the container sealed and offline. It has had
  the network since athanor 0.6.0. The image has had no browser since
  [ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)
  retired the smoke gate, so the accepted risk of running Chromium without its own
  sandbox ended with it, and its reasoning is gone from here (STACKS-67).
