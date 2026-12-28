# ADR-0090 — Real-time shadows are the default

**Date:** 2026-09-25
**Status:** accepted; the default is the owner's decision
**Ticket:** [#381](https://github.com/mephistopheles4/stacks/issues/381)
**Builds on:** [ADR-0088](./0088-one-program-samples-the-shadow-map-in-two-draws.md),
[ADR-0091](./0091-a-lost-context-falls-back-to-painted-shadows.md)

## Decision

One configuration, decided as a whole, the way
[ADR-0085](./0085-a-renovation-is-declared-and-the-window-may-survive.md)
records its pieces: any one of them alone would have been the wrong change.

1. **Real-time shadows are on for every visitor.**
   `DEFAULT_SETTINGS.shadows.enabled` is `true`. A bare URL gets the shadow map;
   `?shadows=0` shows the painted path on purpose.
2. **Only the bookcase reads the map, in 2 draws from 1 program at every
   library size.** Books cast and compile no shadow fetch; the woodwork is one
   mesh ([ADR-0088](./0088-one-program-samples-the-shadow-map-in-two-draws.md)).
   `?receivers=all` has the books read it too, as the upstream reproduction.
3. **What the books stopped receiving is painted back** — the plank's band
   across the covers and a neighbour's wedge — and reads no map (ADR-0088,
   decision 6).
4. **Painted is the fallback, no longer the default.** A context lost while the
   shelf samples the map rebuilds it painted, and the device starts painted for
   30 days; the page reacts to a failure it saw, never to a device it guessed
   ([ADR-0091](./0091-a-lost-context-falls-back-to-painted-shadows.md)).
5. **Beside the map, only what the map does not draw is painted**: the contact
   roots, the corners, the recess and the bands on the covers. The painted pieces
   that imitate a shadow the map casts step aside, or the same wood would be
   darkened twice. See
   [The painted pieces the map casts step aside](#the-painted-pieces-the-map-casts-step-aside).
6. **No browser flag is ever part of a fix.** A setting on a visitor's browser
   is not something this site can ship, and the one flag examined — ANGLE's
   Vulkan backend on Android — was prepared on the phone and never run.
7. **The map is drawn once, not every frame.** Nothing on a resting shelf moves
   but the camera, and a directional light's map does not depend on the camera. So
   `shadowMap.autoUpdate` is `false` and each redraw is asked for: at first
   paint, after a restored context, when the panel applies a setting, and when a
   held book leaves its slot, comes to rest and is back.

## How the painted shading works

It is computed from the same contacts the books were placed with, so the two
cannot disagree, and drawn to canvas textures: no depth target and no read per
fragment. That is the right tool for a scene that stands still, and it is why
the fallback costs a visitor so little. It is the whole of the shading under
`?shadows=0`, after a lost context or a program that would not link, and when a
room fails to load. See
[`contact-shadow.ts`](../../packages/site/src/shelf/contact-shadow.ts).

## Context

In August every real-time configuration lost the WebGL context on the owner's
Pixel 10 Pro within a minute, down to one that drew nothing into the map, so the
shelf painted its shadows instead. The owner wants real-time shadows for
everyone, so #381 measured the failure again on a Pixel 10 Pro XL (PowerVR
D-Series DXT-48-1536, driver `25.3@6908880`, Chrome 153, ANGLE on GLES), over
about 230 runs with shader hooks on the live site. It is not memory and not
time, and it depends on what reads the shadow map:

- five programs read it on the live site, and the page died at frame 8 ± 1
  after about 3,474 such draws, and at the same frame throttled to 1.9 fps;
- with only the bookcase's program reading it, the page survived every run, up
  to 300 s;
- one program sampling alone survived **12** sampling draws a frame and died
  at **13**.

⚠️ **That edge is not a rule.** On this build, 2 programs at 53 sampling draws a
frame held 120 s where that edge predicted a death, so what kills the context is
not known; ADR-0088 has the runs. The shipped default is a configuration
measured to survive, and that is all this record claims for it.

ADR-0088 built the configuration that survived, ADR-0091 built what a device
does when it does not, and on the phone `?shadows=1` on that build held 120 s at
60 fps with no loss. On this build the default page itself held 120 s in four
runs of four, measured by a script since deleted, with 1 program and 2 sampling
draws a frame counted on the device, while `?receivers=all` lost its context 1.2
s in, through the same script. A Galaxy S25 (Adreno) and the iOS simulator held
`?shadows=1` fine even before any of this. The narrative, including what did not
work, is in [the log](../log/2026-09-25-real-time-shadows-by-default.md).

## Why a default, and not an opt-in

The owner set the rule in August: shadows stay, because they are most of what
makes the case read as furniture and not as coloured boxes, and *"whatever
survives becomes the default for everyone."* Painted was what survived then.
With one reader in two draws, real-time is what survives now on the one device
that ever failed, so the same rule makes it the default. Deciding by device was
rejected in August — *"mobile" is not detectable in any way that stays true* —
and is rejected still: the fallback reacts to an observed loss, the same code
for every visitor.

## Why a fallback, and not a halt

A lost context is an event the page sees. The fallback says what it did on the
black box's `fallback` line and in the shelf's profile, so it hides nothing. Its
decisions are held by unit tests
([`context-recovery.test.ts`](../../packages/site/src/shelf/context-recovery.test.ts),
`shadow-fallback.test.ts` and `shelf-notice.test.ts`); no check stages a loss in
a browser.

A shader that will not link on a **painted** shelf still halts, with its own
sentence. There is nothing simpler left to fall back to, and one bad frame is
enough to know. One that will not link while the shelf samples the map falls back
painted and is remembered, for the reason
[ADR-0091](0091-a-lost-context-falls-back-to-painted-shadows.md) item 9 gives:
halting there would write nothing, so a driver that will not link the one
shipped program would die on every load.

## What it costs

- **Every visitor holds the 2048² shadow target**: 32 MB, measured at 23.8 →
  55.8 MB. Half is a depth texture and half a colour texture three allocates
  beside it and never samples. G15 counts covers only, and its own comment names
  the shadow map as outside the number; no budget moves.
- **One more program and one shadow pass.** At the 50-book fixture the default
  page goes from 7 programs and 67 textures to 8 and 69; draws a frame stay at
  315, because the map is not drawn every frame. Option B, below, then takes one
  texture and one draw a shelf back off: 65 and 311 there.
- **No shadow falls on a book's spine.** Books read no map, and the cover shade
  covers face-out covers only, so a spine no longer takes its neighbour's shadow
  (ADR-0088).
- **PCF only.** `?shadowtype=basic` with only the bookcase reading the map still
  died, at frame 11; `vsm` was never run.
- **Few devices are watched.** Another GPU could have a lower edge. The device
  check after merge holds the shelf on a Pixel 9 for 60 seconds, and on an
  iPhone 16 Pro and Windows Chrome for 10. The Pixel 10 Pro XL and every other
  device are watched by nothing
  ([ADR-0244](./0244-the-hand-run-phone-check-is-retired.md)). It checks that the
  shelf survives, and counts no readers.
- **A still-broken driver loses one context a device every 30 days**, when the
  record expires and real-time is tried again (ADR-0091).

## The painted pieces the map casts step aside

**Date:** 2026-09-25 — the owner's decision on
[#381](https://github.com/mephistopheles4/stacks/issues/381), option B, taken
against screenshots of four states.

Beside the shipped map, the full painted shading darkens the same wood twice. So
when the shelf runs the shipped real-time configuration — shadows on, casters
on, fetch on, `receivers: 'bookcase'` — the painted pieces that imitate a shadow
the map now draws step aside, and the pieces the map does not draw stay.

| piece | beside the shipped map | why |
| --- | --- | --- |
| backboard shade | dropped | the map casts the plank and the upright on the back wall |
| upright wedge across each plank | dropped | the map casts the upright |
| soft body of each contact shadow | dropped | books cast into the map, and the planks read it |
| contact root | kept | the tight line where a book meets the wood, which the map does not draw |
| plank corner and recess | kept | ambient darkening, which a directional shadow does not model |
| cover shade and neighbour band | kept | books read no map, so these are the only bands on a cover |

Everywhere else the full painted set draws exactly as before: with shadows off —
`?shadows=0` and the painted fallback of ADR-0091 — under `?casters=0` and
`?shadowfetch=0`, where no real shadow reaches the bookcase, and under
`?receivers=all`, the upstream reproduction. The owner named three keys;
`casters` joined them because stepping aside over an empty map would leave the
bookcase with no cast shadow at all. Map size and filter are not in the test: a
512 map, or a `basic` one, still draws the shadow. The decision is one pure,
specced function, `paintedPieces` in `painted-pieces.ts`, and a live shadow
toggle behind `?debug` repaints from it, so the panel shows what a reload would.
No strength was retuned.

Measured on the 50-book fixture at `?woodSeed=review`, in headless Chrome, as
mean luma (0–255) over two fixed rectangles: the empty bottom shelf, and the
band of backboard under that shelf's plank.

| state | desktop empty shelf | desktop backboard | phone empty shelf | phone backboard |
| --- | --- | --- | --- | --- |
| no shading (`?shadows=0&painted=0`) | 55.3 | 54.2 | — | — |
| painted only (`?shadows=0`) | 49.2 | 36.3 | 47.5 | 36.1 |
| real only (`?painted=0`) | 47.9 | 33.3 | 44.9 | 33.5 |
| **default, option B** | **46.2** | **28.6** | **43.7** | **28.5** |
| default before B (both) | 43.6 | 22.3 | 40.5 | 22.3 |

The desktop is 1440×900; the phone is 527×1003 at a pixel ratio of 2.55 with
an Android user agent. B still sits below real only on the backboard, because
the recess it keeps lies over the top of every shelf. Against the build before
B, `?shadows=0`, `?casters=0` and `?shadows=1&receivers=all` rendered the same
image: at most one level apart on at most 115 pixels, the order of the headless
renderer's own run-to-run noise, which was 8 and 89 pixels between two loads of
one build. A live toggle off and back on matched a fresh load of each state to
the same level. The default page drops one texture and one draw a shelf: 69 →
65 textures and 315 → 311 draws at four shelves.

## Alternatives

- **Painted by default, real-time behind `?shadows=1`.** What shipped from
  August. The owner decided against it.
- **Deciding by device.** Rejected in August and in ADR-0091: a rule about
  visitors nothing here can test.
- **ANGLE's Vulkan backend on Android.** A browser flag, which item 6 rules out,
  and a site cannot set one anyway. Chromium widened its ANGLE-on-Vulkan field
  trial to Imagination drivers upstream on 2026-09-14, so what this phone runs
  may change with no change here.
- **Waiting for a driver fix.** Android 17 QPR2 Beta 4 cites a fix for Google
  issue 541322087 on the same driver build — a different trigger, vertex colours
  in a shadow-receiving program, which does not reproduce on this device.
  Whether it touches this one is unknown.
- **`WebGPURenderer`.** A renderer migration, not a fix; see ADR-0088.

## How this was decided

- **2026-12-28** — Accepted, and brought up to date (STACKS-67). It had said
  "proposed" while every visitor ran it. ADR-0016, which painted every shadow, is
  deleted: how the painted shading works, why the map is not drawn every frame
  and the owner's rule from August moved here. The section on G61 went with the
  gate, and `docs/gates.md` keeps how it worked. The README's picture has been
  made again since.
