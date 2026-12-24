# 0244. The hand-run phone check is retired

Date: 2026-12-24

Status: accepted. ADR-0088 and ADR-0090 stand; the phone run they ask for before a change to what reads
the shadow map is no longer made.

Deciders: the owner, in chat on 2026-11-17, recorded on STACKS-3.

## Decision

`scripts/phone-check.ts` and everything only it used are deleted: its verdicts, G61's shadow-map
counts, and the two hooks on `window.__shelf` it drove. No document or rule asks for a run on a phone
plugged in over USB. `pnpm check:devices`, which CI runs after each merge
([ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)), is
the only check on a real phone.

## Why

The owner's words: "why do we need a pixel check with the new ci and tunnel?" and "we should stop doing
pixel checks completely now". The run needed one person, one phone and a cable before a merge.

## What is given up

| | The phone check | The device check |
| --- | --- | --- |
| Phone | the Pixel 10 Pro XL that lost its context | whichever Pixel BrowserStack assigns |
| Watch | 120 seconds, three times for a verdict | one book held for 10 seconds |
| Pickups | several books in a loop | one book |
| Shadow map | counted what read it | does not look |
| When | before a merge, by hand | after a merge, by itself |

A context lost after more than ten seconds, or a fault on that one GPU, is now caught by nothing before
a visitor meets it. A visitor who does meet it gets the painted shelf
([ADR-0091](0091-a-lost-context-falls-back-to-painted-shadows.md)). A book that starts reading the
shadow map again is counted by nothing.

## Considered

Holding the book longer on the device check would win part of this back. It is a separate change, and
not made here.
