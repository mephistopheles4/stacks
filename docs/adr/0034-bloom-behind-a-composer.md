# ADR-0034: Bloom, behind a composer that costs the multisampling

**Status:** accepted
**Context:** [#42](https://github.com/mephistopheles4/stacks/issues/42), under
map [#39](https://github.com/mephistopheles4/stacks/issues/39)

## What was decided

The shelf can render bloom, off by default, through an `EffectComposer` built
only when it is asked for and imported dynamically. Ambient occlusion is **not**
built — see the end.

## The addons are not a new dependency

`three/examples/jsm/postprocessing/*` ships inside the `three` package already
installed, and `scene.ts` has imported `OrbitControls` from exactly that place
since the shelf existed. Nothing is added to `package.json`, there is no new
publisher, and the files are already on disk under three's own `exports`.

What *does* deserve a decision is the composer, because it changes how every
frame is produced and it takes something away.

## It costs the multisampling, and that had to be said out loud

**`EffectComposer` never sets `samples` on its render targets.** Its passes draw
into offscreen buffers, and those are not the multisampled drawing buffer the
context was created with. So the moment a composer is in the chain, the shelf's
MSAA silently stops applying — on a scene which is almost entirely thin vertical
spines, which is the worst possible geometry to lose it on.

The second-order problem is worse than the aliasing. `?aa` is a documented probe
with measured results attached in [the old progress
page](../log/2026-11-12-progress-before-the-cleanup.md), and under a composer it
would flip a context attribute that no pixel reads. That is a probe that
silently does nothing — the failure this project has already named as worse than
having no probe at all, and which has already happened once here
(`SHADOW_TYPES`, where `?shadowtype=soft` had quietly been `pcf`).

So when bloom is on:

- the context is created **without** `antialias`, rather than allocating a
  multisampled buffer nothing draws into;
- antialiasing moves to an **SMAA pass** inside the chain;
- `profile` reports **`aa=smaa`**, not `on` or `off`.

The setting keeps meaning something. It means a different implementation of the
same thing, and the instrument says so.

## Two things that would have been silent bugs

**`OutputPass` is not optional.** Everything inside a composer runs in linear
space; `OutputPass` converts back to sRGB and applies tone mapping at the end.
Leaving it out does not produce "no post-processing" — it produces a visibly
washed-out shelf and silently disables the tone mapping control that
[#43](https://github.com/mephistopheles4/stacks/issues/43) was about.

**`renderer.info` had to stop resetting itself.** `info.render` is cleared inside
every `render()` call, which is right for one call a frame and wrong under a
composer: the scene is drawn, then several fullscreen quads, so the numbers that
survive describe the last quad. The panel read **`draws 1  tris 1`** on a shelf
drawing 331. A readout that under-reports by two orders of magnitude on exactly
the configuration you enabled in order to measure is the instrument failing at
its one job. `info.autoReset = false` with a manual `reset()` at the top of the
frame fixes it.

## Measured

On the 49-book fixture, at 1280×800 on an RTX 5090:

| | distinct colours | non-background | fps |
| --- | --- | --- | --- |
| bloom off | 1281 | 25.3% | 240 |
| bloom on (shipped defaults) | 1214 | 25.4% | 240 |
| bloom on, strength 0.9 | 1329 | 28.8% | 240 |

Free on this hardware, and it visibly changes the image in both directions —
checked, because a new effect gets the same treatment every original probe got.
The drop to 1214 at defaults is SMAA against MSAA, not bloom.

Bundle: the bloom chain measured **+4,725 bytes gzipped** (+3.3%) under #42, and
it is behind a dynamic `import()`, so a visitor who does not ask for it pays
nothing.

## Ambient occlusion is not built

Three reasons, and the first is on its own sufficient:

1. **It is one more program reading a depth texture.** GTAO samples a native
   `DepthTexture` for every fragment. What kills the context on the Pixel 10 Pro
   XL is not known, and the one shape measured to survive has a single program
   reading the shadow map in 2 draws a frame
   ([ADR-0088](0088-one-program-samples-the-shadow-map-in-two-draws.md)).
   Ambient occlusion leaves that shape.
2. **It double-darkens the painted shading.** Beside the real-time map, the
   corners, the recess and the tight line under each book are still painted
   ([ADR-0090](0090-real-time-shadows-are-the-default.md)), because a directional
   shadow does not draw them. AO would compute the same darkening again, per
   fragment. It is replace-or-nothing.
3. **Most of its one unique contribution is already painted.** What AO would have added is
   the *shaped* shadow a taller neighbour throws on a cover. The cover shade
   draws it (ADR-0088, decision 6), for one draw and no program that reads a map.
   A spine still takes no neighbour's shadow (ADR-0088).

Recorded as out of scope on the map rather than filed as work, because the
decision is "not this", not "not yet". If it is ever revisited it starts as a
`?ao=1` probe, tried on a real phone, and is expected to close in one line.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67). The three reasons against ambient
  occlusion are restated: real-time shadows are the default, the August finding
  narrowed to what ADR-0088 says, and the neighbour's shadow has been built.
