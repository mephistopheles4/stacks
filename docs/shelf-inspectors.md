# The shelf's inspectors — `?solo`, `?debug` and `?woodSeed`

All three are query-string instruments on the ordinary page, and none exists for
a visitor who does not ask for it. [`AGENTS.md`](../AGENTS.md) points at this
file.

Read this before changing the renderer, the debug panel, or `shelf-settings.ts`.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [The page mode — `?shelf` and `?room=<id>`](#the-page-mode--shelf-and-roomid)
- [One book, alone — `?solo`](#one-book-alone--solo)
- [The dice, held still — `?woodSeed`](#the-dice-held-still--woodseed)
- [The `?debug` page](#the-debug-page)
  - [The lost-context record, on the black box](#the-lost-context-record-on-the-black-box)

<!-- END doctoc -->

## The page mode — `?shelf` and `?room=<id>`

The default page draws the room ([ADR-0164](adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)); `?shelf` draws the bookcase alone. `?solo` wins over `?shelf`. `?room=<id>` takes a listed id ([ADR-0180](adr/0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)). `?debug` adds Room, Shelf, Solo buttons. `window.__shelf.room()` reports the room. `?tex=webp` or `?tex=etc1s` picks the room's texture set for that load, any other value is ignored, and nothing remembers it.

## One book, alone — `?solo`

`?solo=N` mounts a single book on a turntable: no case, no neighbours, and an
orbit with **no polar clamp**, so you can go over the head and under the tail.
`?solo` on its own is the first book. It builds through `toRows`, `placeShelf`,
`buildBook` and `addLighting` — the shelf's own functions — because an inspector
with its own copy of the geometry would agree with the shelf right up until the
moment it mattered.

**It exists because the shelf is the worst place to look at a book.** Books
occlude each other, the case occludes the row, and the camera cannot get above or
below. A defect at the head of a hardback can pass code review, the test suite
and a gate that reports every renderer counter, because it moves none of them;
`?solo` shows it in one screenshot.

**Stand somewhere by number, not by dragging: `window.__solo.look()`.** It takes
`{ azimuth, elevation, distance, target }` — degrees, and distances in the book's
own heights — and it is the sibling of the `window.__shelf` that `check:devices`
reads. A change judged from a hand-dragged orbit has no two before-and-afters
that are the same picture, so *"it looks better"* is not checkable. `distance` is
clamped by the inspector's own `minDistance`: it magnifies, it does not invent.

⚠️ **What you can see here, nobody can see at all — and that cuts two ways.**

- **Angle.** On the plain shelf (`?shelf`) `maxPolarAngle` is `PI * 0.52`, so the
  camera goes at most 3.6° below level, and no book's tail is in frame. In a room,
  which is what a visitor gets, the limit is `PI * 0.9`, and the camera can look up
  from below the floor. Nobody has checked whether a plank always hides a tail from
  there ([Head](../CONTEXT.md#books-and-the-shelf)).
- **Distance.** `?solo` sets `minDistance` to 0.4 of a book's height, about
  **four times closer than the plain shelf's 1.5**. In a room the limit is 0.05, so
  a visitor can come closer there than `?solo` does.

⚠️ **It is still the right instrument, and "a visitor could never see that" is
not a disposal.** A claim of that kind is easily made from a render the writer
has already decided is clean. **Anything you want to dismiss on visibility
grounds gets a render first, in the room and on the plain shelf, at the closest and
lowest the camera goes, and somebody other than the person who wants it dismissed
should look at it.**

## The dice, held still — `?woodSeed`

`?woodSeed=<token>` pins the root every member of the bookcase draws its figure
off, so two renders differ by the arm under test and not by the dice.

**A member of the bookcase has no identity.** The root is drawn fresh on every
page load and the promise is *one page load only* — two loads give two different
bookcases, by decision. A book-derived seed was declined on arithmetic as well as on taste:
`woodKeys` names one plank per shelf **plus a lid** — the top plank never holds
a book — `rowsForBookcase` keeps one empty row ahead, and an empty vault gives
three planks and no books at all.

That is exactly what defeats a comparison of two renders. With a per-load draw the
two frames differ by the dice as well as by the treatment, and a count of
just-noticeable pixels stops meaning anything. Forced, the dice are equal and the
difference is the arm. No script here makes that comparison now, so whoever
compares two renders sets the seed by hand.

⚠️ **Byte identical is a property of the renderer as well as of the seed.**
Two shots at one seed are byte identical under **SwiftShader**, which is what
the retired smoke gate selected when `CI=true`. On a **GPU** path the identical pair
differs on a few samples at worst Δ 1, and a longer settle does not shrink it.
That residual is rasterisation, not the dice, and two seeds move orders of
magnitude more samples. A comparison that asserts byte identity has to say which
renderer it means, or it will read a GPU's noise floor as a seed that did not
hold.

⚠️ **No default, and never in the settings diff (`?debug=<json>`).** A default would quietly make every
render reproducible while the shipped shelf was not, so whoever compares renders
asks for a seed and the page never picks one. And a shareable settings link that froze the
dice would be a control that lies about a shelf which is supposed to be alive —
so the seed is a **flat spelling** beside `?solo` and `?debug`, and is not a
member of `ShelfSettings` at any depth.

⚠️ **Absent and empty both fall through to a fresh draw**, and the last of a
repeated key wins. Two query-string traps produce false zeros:
`URLSearchParams.get` returns the *first* of a duplicated key, so an arm asking
for 512 can render 1024 and difference to a perfect 0.000%; and `Number(null)`
is `0` rather than `NaN`, so an absent `?woodVary=` passes a `>= 0` guard and
disarms the whole variation. A seed that dropped out of a query must not
silently agree with another shot whose seed also dropped out.

Read in `shelf-url.ts`; the keys are built in `woodwork.ts`'s `woodKeys`, which
is where the backboard's is held to carrying the root.

## The `?debug` page

Loads a **black box** and the **debug pane** onto the ordinary page. The pane holds
four instruments, in this order: the **page mode** buttons, the **pickup tuner**, the
black box's readout and the **tuning panel**. None of them exists for a visitor who does not ask.

- **The black box** (`diagnostics.ts`) records a crash that leaves no error
  behind, and is a **static** import: it has to be running before the thing it
  measures fails. See [The mobile crash](log/2026-08-01-the-mobile-crash-g15.md).
  Only its **recording** is eager and unchanged; its **readout** is lent to the
  pane through a claimable port that `mountDiagnostics` returns (`text`, `died`,
  `copy`, `canForget`, `forget`, `claim`, `release`). The plain element shows
  whenever nobody holds the claim, so a pane that has not loaded, one that never
  loads (`boot.ts` returns before the import when no shelf mounted) and one a
  rebuild unmounts are the same case. The pane's **Black box** folder
  (`blackbox-readout.ts`) claims the port on mount and shows `text()` whole, live
  part and record part, with `copy` and `forget` working from it. Behind `?debug`
  the black box publishes `window.__blackbox.text()`, apart from `window.__shelf`,
  returning exactly that string: a Tweakpane monitor draws into a `<textarea>`,
  which `textContent` cannot read. No check reads it now. The folder starts open. When the previous record has no clean exit, the
  pane opens itself too, at any width. `diagnostics.ts` imports nothing from the pane
  and the readout takes only `import type` from it (G68), so Tweakpane never
  reaches the eager bundle.
- **The tuning panel** (`tuning-panel.ts`, the pane's last instrument) is every
  setting the shelf has, live. It is a **loop over `panel-model.ts`**, which gives
  each row's lamp, label, disabled reason, list options, range and the rebuild
  button's hidden flag as plain values Node tests on every pull request; the view
  copies them onto Tweakpane bindings, folders and buttons, and imports no
  Tweakpane. Lazy with the pane, not on its own. Its honesty comes from the order
  it copies in: a slider's range is stretched, and a list offered the stray value,
  *before* the value is written and before any `refresh()`, because Tweakpane
  would otherwise clamp or rewrite it and write that back; everything it writes is
  inside a re-entry guard, which also absorbs the float step a range leaves behind
  when it narrows again. A rebuild disposes and re-adds only this instrument's
  folder, at its index. `?debug=<json>` and the address writer are
  `shelf-url.ts`'s, and the module-level `written` flag lives in the view,
  which loads once per page. Nothing in CI reads the rendered state of the pane now (#618).
- **The debug pane** (`debug-pane.ts`) is one Tweakpane `Pane`, titled, collapsed
  at 700px wide or less, and **lazy** behind one dynamic import from `boot.ts`.
  It is **the only file that imports `tweakpane`, the essentials plugin and the
  stylesheet as values**, and it gives each instrument a folder through
  `pane-slots.ts`, which holds the ordering and is unit-tested: an instrument is
  a view file with a `mount(folder)` that returns its dispose, importing no
  Tweakpane, plus a pure model file where it has logic. A slot can dispose one
  instrument's folder and add it again at the same index while the others keep
  theirs, which the tuning panel's rebuild needs. To remove an instrument, delete
  its view file (and its model file, where it has one) and its one `slots.add`
  line in the shell ([ADR-0119](adr/0119-one-pane-for-every-debug-instrument.md)).
  The tuning panel is the exception on the shell's side: it is not added once but
  by `adopt`, which `boot.ts` calls after every rebuild or fallback, so removing it
  is two files, the shell's `adopt` and the `base` and `rebuild` sources `boot.ts`
  hands over.
- **The page mode buttons** (`mode-switch.ts`, the pane's first instrument) open the
  room, `?shelf` or `?solo`, and each listed room, with the rest of the address kept.
- **The pickup tuner** (`pickup-tuner.ts`, the pane's second instrument) scrubs
  the held book's timeline, shapes the eases with the curve editor, and exports
  `PICKUP_MOTION` as the constant to paste back into `shelf-settings.ts`, which
  is where the values live
  ([ADR-0104](adr/0104-tweakpane-tunes-the-pickup-behind-debug.md)). Its layout
  is the owner's to shape in use. The pane is styled under the page's CSP through
  two empty `<style data-tp-style>` placeholders and a lazy `<link>`, with the
  CSS extracted from the packages' text at build time (`tuner-css.ts`). Two gates
  held that, G64 and G65, retired in #618: nothing in CI asserts now that no pane
  byte reaches a page without `?debug`, or that it is styled with zero violations.

Everything the shelf looks like is one object — `ShelfSettings` in
`shelf-settings.ts` — and the panel exports it as JSON you paste back into
`DEFAULT_SETTINGS`. `shelf-url.ts` owns the query string in both directions: the
ten historic probes keep their flat spellings because the old progress file,
[archived in `docs/log/`](log/2026-11-12-progress-before-the-cleanup.md), documents them with measured results.
`?receivers=all` is an eleventh flat probe, for their reason: it is how
`?shadows=1` reaches the books reading the shadow map
([ADR-0088](adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)).
Everything else rides in `?debug=<json>`, a diff from the defaults (a room's, for lighting and scene) in the
value of the parameter that mounts the instruments — so a page without `?debug`
cannot be tuned by a link. `?tune=` is ignored: a page prints one
console line naming the new spelling
([ADR-0118](adr/0118-the-settings-diff-rides-in-debug.md)). ⚠️ **To re-test the crash by hand, open
`?shadows=1&receivers=all`, never `?receivers=all` alone**: it is inert while
shadows are off, and a device carrying a lost-context record starts painted, so
the page reads no map, survives, and looks like a fixed driver.
Clear the record first.
**Two probes read against the default of real-time shadows**
([ADR-0090](adr/0090-real-time-shadows-are-the-default.md)): `?shadows=1` asks
for what a fresh device gets anyway, and overrides a remembered fallback for
one load; `?shadows=0` is the painted shelf, which is what a device that lost
its context shows.

**A control must not lie, and that is the whole design.** `applySettings`
returns an `ApplyReport` — `applied`, `needsRebuild`, `needsReload`, `refused` —
and the panel renders what the shelf reported rather than what it was asked for.
This is the old progress file's rule about instruments, kept in
[ADR-0032](adr/0032-shelf-settings-are-one-object.md),
*"a probe that silently did nothing would be worse than no probe"*, applied to a
slider.

**The pickup tuner keeps the same floor, through Tweakpane's own API.** A
Tweakpane binding redraws from the object it is bound to, so a control there
shows what was asked unless something writes back what was applied. The tuner
writes back: every 100 ms it sets the scrub from the held book's timeline
progress and the status line from the pickup's own phase, then calls
`pane.refresh()`, so the scrub moves when the book moves and a value the
timeline did not take is not shown as taken. An edit to a timing or an ease
rebuilds the timeline from the live copy and keeps its place. Public API and
custom plugins only; nothing patches Tweakpane's DOM, which a release would
break without warning (ADR-0104).

Decisions: [ADR-0032](adr/0032-shelf-settings-are-one-object.md),
[ADR-0033](adr/0033-painters-follow-the-light.md),
[ADR-0034](adr/0034-bloom-behind-a-composer.md).

**Each new tone mapping, and each new fog mode, leaves compiled programs behind.**
Changing either makes three compile and link another program for each kind of material,
and three frees one only when the last material using it is disposed. The panel disposes
none until a rebuild, so going back to a mode already seen is free and every new one
adds to the pile. One session of flipping modes took the shelf from 3 programs to 24
(measured on three 0.185.1, before the rooms). Exposure, and fog's distances and colour,
are plain numbers and compile nothing.

**There is no environment map (`scene.environment`) and no `MeshPhysicalMaterial`, on
purpose.** An environment map reads a texture for every lit pixel, in every frame, and on
a shelf with nothing smooth on it that showed only as slightly brighter ambient light,
which the ambient light's own slider gives for free. A physical material is a larger
program to link, and a phone has already refused to link one here.

### The lost-context record, on the black box

When the shelf loses its WebGL context while it samples the shadow map, or one
of its programs will not link there, it writes one record — `{ v, at, gpu }`
under `stacks.shadows.fallback.v1` in `localStorage` — redraws painted, and
starts painted on later loads for 30 days
([ADR-0091](adr/0091-a-lost-context-falls-back-to-painted-shadows.md), items 1
and 9). It is the one thing the shelf writes to a visitor's device without being
asked, and only after it has seen the failure. ⚠️ **A page running a shadow probe redraws the
same way and writes nothing** — `?shadows=1&receivers=all` above all, so
re-running the reproduction does not paint the phone's plain page for 30 days.

- **The `fallback` line** says where that stands: `real-time`, `painted`, or
  `no shelf`, then why — `remembered from a failure on …, retries after …` (a lost context or a program that would not link; the record does not say which),
  `?shadows=1 overrides a record from …`, `record … retired, GPU string
  changed`, or how a loss in this session settled: `restored in 1.1s, redrawn
  painted`, `no restore in 2.5s, redrawn on a new canvas`, or `lost — no restore
  and no new canvas`. `storage refused, not remembered` is added when the write
  failed, and `a shadow probe, not remembered` when the page was running one.
  The black box keeps the line, so a dead session's record carries it.
- **`forget`**, beside `copy`, shows only while a record exists. It removes the
  record and says to reload. It is the only way off the record without
  devtools; `?shadows=1` goes around it for one load without removing it.

To stage a loss by hand, in the console of a page that samples the map:

```js
(() => {
  const gl = document.getElementById('shelf-canvas').getContext('webgl2');
  window.__lc = gl.getExtension('WEBGL_lose_context');
  window.__lc.loseContext();
})()
```

Then `window.__lc.restoreContext()` inside 2.5 s for the restore path, or
nothing for the new-canvas path. ⚠️ **A staged loss is not a driver's.** It never
restores on its own, never takes the GPU process down and never gets the page
blocked, which on the Pixel 10 Pro XL is what a real one does.

No check runs these paths now: G60 (`context-loss-fallback`), which did, is retired. Two
more are worth staging by hand. In the first the new canvas is refused a context, staged
by making `getContext` answer `null` before the loss. That is where every real loss on the
Pixel ended, and the page must show the failure sentence on its own background with the lost
canvas hidden — left shown, Chrome painted it white over the whole page. The second is the
same restore under `?receivers=all`, which must write nothing and
leave the plain page as shipped.
