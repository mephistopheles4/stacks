# ADR-0032: The shelf's look is one settings object, and moving it reports back

**Status:** accepted
**Context:** [#39](https://github.com/mephistopheles4/stacks/issues/39) (map),
[#40](https://github.com/mephistopheles4/stacks/issues/40),
[#41](https://github.com/mephistopheles4/stacks/issues/41)

## What was decided

Everything the shelf's look depends on lives in one total object,
`ShelfSettings` in `packages/site/src/shelf/shelf-settings.ts`, and
`ShelfHandle.applySettings` moves the live scene to a new one and **reports what
it could not move**.

Three things sit beside it on purpose. The pickup's timings are a constant of
their own, `PICKUP_MOTION`, in the same file. And a room brings its own lights
and background, which stand in for this object's defaults while the page is in
that room
([ADR-0180](0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)).
And the fixed roughness of a book's boards, pages, cloth and jacket paper is set
where each is built, in `scene.ts`, because nobody has needed to dial it.

## Why one object

The debug panel exports a **JSON blob** you can paste back as the shipped
defaults. That forces a single thing to serialise. Before it, the tunables were
spread across `COLOURS` and three light intensities written inline in
`scene.ts`, nine probe switches in a type of their own, and a dozen alphas in
`contact-shadow.ts`. Nothing could ask "what is the shelf running", so nothing
could answer it.

It is a `.ts` file rather than a `.json` fetched at runtime because JSON is a
subset of TypeScript object-literal syntax: dial, copy, paste between the braces,
and `pnpm build` typechecks what you pasted. A key you invented is a red build
rather than a silent default. A runtime `.json` would also be a new artifact in
`public/` for `gate:public` to reason about, and a fetch on the boot path for
data that cannot change without a redeploy.

## Why two types and not one

`SettingsPatch` is partial. `ShelfSettings` is total. They mean different
things:

- A **partial** says what a URL had an opinion about. Absent is not the same as
  "asked for the default" — `flag()` in `shelf-url.ts` returns `undefined` for a
  missing parameter precisely so a typo shows the whole shelf rather than a
  silently defaulted one.
- A **total** says what the shelf is running. A blob with a missing key cannot be
  pasted back and reproduce what you saw.

`resolveSettings` is the one place they meet. This is the same shape [Cover
acquisition — G22](../log/2026-08-03-cover-acquisition-g22.md) records:
`writeBook` speaks the domain (`coverSource`), `updateBook` speaks the file
(`cover_source`), and letting the boundary show in one named place beat
collapsing the vocabularies.

## What is deliberately excluded

**The bookcase's geometry.** `SHELF` stays in `bookcase.ts`. It is not an
aesthetic knob: `placement.ts` packs against `USABLE_WIDTH`, and G25 /
[ADR-0031](0031-one-usable-width.md) exist *because* that number had five live
answers which disagreed by 0.162 across a row. Putting it in a hand-editable
blob re-creates that defect with a slider on it, and a control that silently
re-places every book is not what was asked for.

**Anything derived.** `bookcaseLight()` computes the two ratios the painted
shadows are drawn from, out of the key light's position. Derived values stay
functions of the settings and are never stored, or a hand-edited blob could
describe a light that does not exist.

## Why `applySettings` returns a report

This is the part that is hard to reverse, and the reason is a rule this project
has already paid for:

> A probe that silently did nothing would be worse than no probe.

Every one of the original ten probes was verified to have a real measured effect
before it shipped, because a probe that appears to work and does not sends the
owner off to rule out the actual cause. A panel control is the same hazard
wearing a nicer UI. So `ApplyReport` has five lists: `applied`, `needsRebuild`,
`needsReload`, `refused` for a change that cannot take effect as configured, and
`resolved` for what the shelf is running
([ADR-0081](0081-the-woodwork-sheet-is-a-menu-and-the-shelf-says-what-it-resolved.md)).
Every branch of `applyLive` either changes something and says so, or refuses and
says so. Nothing is silently dropped.

**Each probe is a knob of its own, never one "mobile profile".** A bundle of
cheaper settings might make a fault go away and leave nobody able to say which
one did it, and then ship every loss of quality in it to fix one bug. Separate
knobs name the cause.

Three faults were caught this way rather than by a test, and each would have been
a control that lied:

1. **The shadow toggle.** `shadowMap.enabled` alone is not enough — the key
   light's `castShadow` is what allocates the depth target and what gets anything
   drawn into it, and it was set once at mount. Turning shadows on without it
   leaves the shelf looking identical.
2. **The shadow frustum.** `far` is measured from the light to its target, so
   moving the light left the frustum sized for where it used to be. A shadow
   clipped by its own frustum ends in a hard straight line across the wood, which
   reads as a rendering fault rather than a stale setting. `fitShadowCamera` is
   extracted so it can run again.
3. **The program set.** Three decides what to recompile through
   `materialNeedsLights()`, which returns **false** for `MeshBasicMaterial`. So a
   live shadow toggle relinks the lit materials and leaves the painted shadow
   planes alone, and a painted plane is what would not link on the Pixel 10 in
   August. A live toggle would then show something a fresh load of the same
   settings does not. The control dirties every material explicitly
   (`dirtyEveryMaterial`), which keeps the panel and the URL it writes equal.

## Consequences

- `profile` is a getter reading current state rather than a string built at
  mount. It has to be: it is written into every black box snapshot, and a
  `profile` naming the settings the page *started* with would lie on the one
  instrument that survives a tab death.
- `mountShelf` holds a mutable `settings` binding. Everything that reports on
  the shelf reads through it.
- **A rebuild is not free.** It uploads every cover to the graphics card again. It
  does not fetch or decode them again: the covers' cache lives as long as the
  page (`COVERS` in `scene.ts`).
- Moving the values here moved no pixels: every default is the literal that used
  to sit where it was used.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): the names, the five lists, the
  cover cache that outlives a mount, and what sits beside the object. The reason
  probes are separate knobs came from ADR-0016, now deleted.
- **2026-12-31** — The fixed roughness of a book's parts is named beside the object
  (STACKS-71). Boards and pages already had theirs in `scene.ts`; a hardback's
  cloth and jacket paper join them.
