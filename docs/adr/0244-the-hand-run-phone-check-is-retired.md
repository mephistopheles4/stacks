# 0244. The hand-run phone check is retired

Date: 2026-12-24

Status: accepted

Deciders: the owner, in chat on 2026-11-17, recorded on STACKS-3.

## Decision

`scripts/phone-check.ts` and everything only it used are deleted: its verdicts, G61's shadow-map
counts, and the two hooks on `window.__shelf` it alone read. No document or rule asks for a run on a
phone plugged in over USB. `pnpm check:devices`, which CI runs after each merge
([ADR-0171](0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)), is
the only automatic check on a real phone.

## Why

The owner's words: "why do we need a pixel check with the new ci and tunnel?" and "we should stop doing
pixel checks completely now". The run needed one person, one phone and a cable before a merge.

## What is given up

| | The phone check | The device check |
| --- | --- | --- |
| Android phone | the Pixel 10 Pro XL that lost its context | a Pixel 9, named in `scripts/lib/device-check.ts` |
| Watch | 120 seconds, three times for a verdict | one book held for 60 seconds, and for 10 on the iPhone and on Windows |
| Handling a book | on request: several in a loop, opened, turned, put back with the back key | one tap to pick it up, one finger scroll of a long page, and one drag of the globe in the second room |
| A notice open over the shelf | on request (site-notices C13, retired with it) | never |
| Shadow map | counted what read it | does not look |
| Evidence kept | the phone's log and driver version | five screenshots and the shelf's own reading |
| When | before a merge, by hand | after a merge, by itself; before one, from the branch, when the change alters the shelf's drawing or touch |

The Pixel 10 Pro XL is never tested now. A context lost there, or after the check
has finished on any device, is caught by nothing before a visitor meets it. That visitor sees the shelf's failure notice, and
gets the painted shelf on a later load: in every real loss measured on that phone, the page could not
redraw itself ([ADR-0091](0091-a-lost-context-falls-back-to-painted-shadows.md)). A book that starts
reading the shadow map again is counted on no rendered page. The unit test on a built hardback's
materials, `shadow-receivers.test.ts`, stays.

## How this was decided

- **2027-01-01** — The table's last row says the device check also runs from a branch (STACKS-87).
- **2026-12-28** — The device check holds a book for 60 seconds on the Pixel since #710, so the
  table says so and the section that left a longer hold for later is gone (STACKS-67).
