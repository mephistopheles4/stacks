# ADR-0119 — One pane for every `?debug` instrument: a shell, and a view file and a model file per instrument

**Date:** 2026-10-21
**Status:** accepted; first built in [#493](https://github.com/mephistopheles4/stacks/issues/493)
**Issue:** [#485](https://github.com/mephistopheles4/stacks/issues/485), [#489](https://github.com/mephistopheles4/stacks/issues/489)

## Decision

The `?debug` instruments share **one Tweakpane `Pane`**, the *debug pane*: the
mode switch, the pickup tuner
([ADR-0104](0104-tweakpane-tunes-the-pickup-behind-debug.md)), the black box's
readout and the tuning panel.

- **A shell owns the pane.** `debug-pane.ts` is the only file that imports
  `tweakpane`, `@tweakpane/plugin-essentials` and the stylesheet as values, and
  the only `?debug` instrument file `boot.ts` imports dynamically, once. So a page
  without `?debug` fetches no Tweakpane byte, though nothing checks that on a
  built page since G64 was retired. The black box's recording (`diagnostics.ts`)
  is a static import on purpose: it has to run before the thing it measures
  fails. It draws a plain readout of its own when the pane never arrives.
- **An instrument is a view file and, where it has logic, a model file.** The
  view takes a folder, imports nothing from Tweakpane, not even as a type (it
  types the folder with `FolderSlice`, a declared slice of Tweakpane's API in
  `pane-slots.ts`), and has a `mount` that returns its dispose. The model is
  pure and is unit-tested in Node. The pickup tuner's model is
  `pickup-motion.ts`, as before.
- **Ordering is a unit-tested module.** `pane-slots.ts` has no Tweakpane and no
  DOM: it adds a folder per instrument, and can dispose one and add it again at
  the same index while the others keep their folders and timers. The tuning
  panel's rebuild needs that.
- **The pane is titled and starts collapsed at 700px wide or less**, except when
  the previous session died: then it starts open at any width, so the warning is
  not behind a tap (`startsExpanded` in `pane-slots.ts`).

## Why

Stryker allows a file two states only, excluded with a mechanism or measured, so
a file that mixes view and model fits neither. The shell and the views are
browser-only and carry exclusions in `stryker.scopes.json`, except the mode
switch, which is measured, as are the model files and `pane-slots.ts`. The cost accepted: the honesty checks of an
instrument reach its model in Node, and nothing in CI reads the pane as it is
drawn. The order the tuning panel writes in is tested against a stand-in for the
pane (`tuning-panel.test.ts`).

## Consequences

- An instrument leaves the pane by deleting its view file and its one
  `slots.add` line in the shell. The tuning panel is the exception: `adopt`
  mounts it again after every rebuild.
- **The `written` flag belongs to the module, not to a panel** (#426). It records
  whether the address has been written yet, and lives in `tuning-panel.ts`, which
  loads once a page, so a re-mount does not reset it.
- **G68 (`debug-pane-imports`) guards the import rule** for value imports:
  `boot.ts` imports the shell once and no instrument, and only the shell
  value-imports Tweakpane, its plugin or the stylesheet. A view that imported
  Tweakpane as a type would pass; that half is held by review.
- **Disposing a slot disposes the folder**, not only detaches it: Tweakpane's
  `remove` leaves a read-only row's polling timer running, and only a dispose
  clears it (found by running the real pane in a browser, #493).
- A new dependency is not added; Tweakpane and essentials are as ADR-0104 left
  them.

## How this was decided

- **2026-12-28** — Brought up to date (STACKS-67): every instrument has moved in, the
  pane opens by itself after a crash, and the browser checks it leaned on are
  retired.
