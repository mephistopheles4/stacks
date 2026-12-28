# ADR-0118 — The settings diff rides in `?debug=<json>`, and `?tune=` is retired

**Date:** 2026-10-21
**Status:** accepted
**Issue:** [#492](https://github.com/mephistopheles4/stacks/issues/492), carrying out the fold resolved in [#490](https://github.com/mephistopheles4/stacks/issues/490)

## Decision

The URL-encoded JSON diff from the defaults, which rode in `?tune=`, rides in
the value of `?debug`. `readSettings` reads it from there and from nowhere else;
`writeSettings` writes it there, and writes bare `debug` when the diff is empty.
Once a room has loaded, the diff names the room, and its lights and scene are a
difference from that room's defaults, so that page never writes bare `debug`
([ADR-0180](0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)).
When `debug` appears more than once the last non-empty value is the diff, so
`?debug&debug=<json>` applies. A page ignores `?tune=` and prints one console
line naming the new spelling (`retiredTuneHint`, called from `boot.ts`).
`?woodSeed` and the flat probes stay where they were, and no setting writes
`tune`.

`carriesSettings` moved from `diagnostics.ts` to `shelf-url.ts`, beside the
reader it must agree with, and is exported so a Node test can fail on it. A
`?debug=<json>` whose diff changes a setting counts as carrying settings; bare
`?debug`, a diff that only names a room, a value that reads as no diff and a
retired `?tune=` do not; any other parameter still does. Deleting `debug` before
asking would make the crash warning silent for every link that carries its
settings in that value.

## Why

A page without `?debug` can no longer be tuned by a link. The pane, the black box
and the pickup tuner all mount behind `?debug`, and a diff that applied without
it would configure a shelf with nothing on the page that shows it did. One
parameter now says both that the instruments are on and what they changed.

## Consequences

Old `?tune=` links are history. They open the shipped shelf, with the console
line as the only trace. The cost is a shelf that looks untuned to someone
holding an old link, who has to retype the value. The console line says so, and
nothing is converted.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): what a room's link carries, and
  that naming a room is not a setting. The paragraph on G59's planted frame went
  with that check.
