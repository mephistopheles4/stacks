import type { Library, LibraryBook } from '@stacks/core';
import { attempted, type Attempt } from '../analytics/events.ts';
import { onCanPickUp, onPickUpRequest } from '../ask/bridge.ts';
import { createRecovery, type Notice, type Recovery, type Surface } from './context-recovery.ts';
import { mountDiagnostics, type DiagnosticsPort } from './diagnostics.ts';
import {
  forgetLostRoom,
  pageMode,
  roomEntry,
  roomsListed,
  ROOMS,
  startingRoom,
} from './room-mode.ts';
import { mountRoomPicker } from './room-picker.ts';
import {
  createPickup,
  type HeldControls,
  type HeldReading,
  type Pickup,
  type SpreadReading,
} from './pickup.ts';
import { mountShelf, type RoomRequest, type ShelfHandle, type ShelfStats } from './scene.ts';
import {
  browserStore,
  describeFallback,
  forgetRecord,
  initialState,
  PAINTED_BASE,
  readRecord,
  RESTORE_WAIT_MS,
  runsShippedShadows,
  samplesShadowMap,
  startingBase,
  writeRecord,
  type FallbackKind,
  type FallbackState,
} from './shadow-fallback.ts';
import {
  LOST_MESSAGE,
  mountFailed,
  noticeFor,
  settleNotice,
  SHADER_MESSAGE,
  showNotice,
  UNAVAILABLE_MESSAGE,
} from './shelf-notice.ts';
import { resolveSettings, type ShelfSettings } from './shelf-settings.ts';
import {
  bookLimit,
  debugCarriesRoomGroups,
  debugRoom,
  readSettings,
  retiredTuneHint,
  soloBook,
  splitRoomGroups,
} from './shelf-url.ts';

/**
 * Wires the page up: load the library, mount the shelf, pick a book up on click.
 *
 * All of this lives in a .ts module rather than in the .astro file because
 * logic in an .astro file is counted by nothing: every mutation scope and every
 * complexity population globs `*.ts`. See "Site code layout" in AGENTS.md.
 *
 * It is no longer true that .astro is untypechecked -- G50 (`astro-types`) runs
 * `astro check` inside `pnpm build` -- and that is exactly why the rule now
 * rests on coverage rather than on the compiler.
 */

declare global {
  /**
   * Just the slice of Vite's `import.meta.env` this file uses.
   *
   * Declared rather than pulled from `vite/client`: vite is a transitive
   * dependency of astro, so it is not resolvable from the root tsconfig under
   * pnpm's strict layout, and adding it as a direct dependency to satisfy one
   * boolean would be worse than six lines.
   *
   * ⚠️ **Every part of this shape is load-bearing, because it has to merge
   * with vite's own declaration member for member.** The root config excludes
   * the generated `.astro` type directory and the site's config includes it,
   * so under `astro check` this block meets `vite/types/importMeta.d.ts` and
   * `astro/client.d.ts`, while under `pnpm typecheck` it stands alone.
   * Describing the same slice is not enough: an inline
   * `{ readonly DEV: boolean }` here was TS2717 against astro's
   * `readonly env: ImportMetaEnv`, and a `readonly DEV` would be TS2687
   * against vite's mutable one. Named interface, mutable `DEV`, readonly
   * `env` — do not tighten either modifier.
   */
  interface ImportMetaEnv {
    DEV: boolean;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }

  interface Window {
    /** Read by `pnpm check:devices` to know the shelf is up. */
    __shelf?: {
      bookCount: number;
      /** Shelves in the bookcase. */
      rowCount: number;
      ready: boolean;
      /** Worst breach of the bookcase's sides, in world units. */
      bookcaseOverflow: number;
      shaderErrors: readonly string[];
      /** The live shelf's `profile`, so the gate can read what a fallback drew. */
      readonly profile: string;
      /** Where the lost-context fallback stands. See `shadow-fallback.ts`. */
      fallback(): FallbackKind;
      projectBook(index: number): { x: number; y: number } | undefined;
      /** Wishlist books on the room's floor stacks, and each stack top on screen (#603). */
      readonly stacked: number;
      /** The abandoned bookcase's books, how many are not drawn, and its rows (#604). */
      readonly abandoned: ShelfHandle['abandoned'];
      projectStack(slot: number): { x: number; y: number } | undefined;
      projectStackBase(): { x: number; y: number } | undefined;
      /** Where the room stands on this page, and what it cost: `none` for `?shelf` and the fallback. */
      room(): ShelfHandle['room'];
      /**
       * Every analytics event asked for since load, sent or not, so a check
       * can count call sites with the tracker never started
       * (site-notices C34). It never leaves the page.
       */
      attempted(): readonly Attempt[];
      /**
       * What the renderer is holding, so the gate can report what a change cost.
       *
       * Every effect on map #50 states a per-book texture and draw-call cost, and
       * the one gate that renders 49 books could not see any of them — so a slice
       * that quietly cost more than its ticket claimed came back green. A live
       * getter, not a snapshot: the counters are reset at the top of every frame.
       */
      stats(): ShelfStats;
      /**
       * The book in your hand, read back — what the device check
       * reads. Nothing while the hand is empty.
       */
      held(): HeldReading | undefined;
      /**
       * The latest book in motion, whatever its phase, with its timeline's own
       * progress: the one reading that outlives `held()` while a book goes back,
       * for the gate to see the return play (#553). Read-only.
       */
      current(): ReturnType<Pickup['tunable']['state']>;
      /** Picks up the book at this index, as a click on it would. */
      pickUp(index: number): void;
      /** Opens the book in hand, as the Open button would: a gate need not aim at it. */
      open(): void;
      putBack(): void;
      /** The open spread's numbers at rest, desktop only. */
      spread(): SpreadReading | undefined;
      /** The id of the book under a viewport point, as a click there would pick: for the gate. */
      bookAt(x: number, y: number): string | undefined;
    };
  }
}

/** The page's own pieces, handed over by the template that owns the markup. */
export interface PageHandles {
  /**
   * A permanently present, visually hidden `role="status"`: «Title» by
   * «Author» on pickup, changed on a second book, empty after put-back.
   */
  readonly status: HTMLElement;
  /** The X, the Open button and the hint, outside the pages. See `pickup.ts`. */
  readonly controls: HeldControls;
}

/**
 * What the panel says of a `?debug` link that does not name this room but carries lighting or
 * scene (ADR-0180).
 */
const FOREIGN_LINK_NOTICE =
  'This link was not made in this room: its lighting and scene are ignored and the room keeps its own.';

export async function boot(
  canvas: HTMLCanvasElement,
  page: PageHandles,
): Promise<ShelfHandle | undefined> {
  const params = new URLSearchParams(window.location.search);
  const limit = bookLimit(params);
  const all = await loadLibrary();
  const books = limit === undefined ? all : all.slice(0, limit);
  const debug = params.has('debug');
  const retired = retiredTuneHint(params);
  if (retired !== undefined) console.info(retired);

  /**
   * The lost-context record, read before anything is drawn.
   *
   * A device that lost a context while sampling the shadow map starts from
   * `PAINTED_BASE` rather than the shipped defaults, and the URL is folded on
   * top — so `?shadows=1` still turns real-time shadows on over the record and
   * `?shadows=0` still forces painted, with no code of their own. The record
   * chooses the base and nothing else. See `shadow-fallback.ts`.
   */
  const store = browserStore();
  const record = readRecord(store, Date.now());
  const asked = readSettings(params);
  let base = startingBase(record);

  /**
   * `?solo=N` — one book on a turntable instead of the shelf.
   *
   * Returns before anything else is built: there is no book to pick up, no panel to
   * dial and no `window.__shelf` to publish, because this is an inspection mode
   * and not a shelf. Everything the shelf would have done is skipped rather than
   * suppressed, which is why it cannot half-apply.
   *
   * It publishes `window.__solo` instead — the turntable, drivable by number, so
   * that a before-and-after is the same picture twice. See `book-inspector.ts`.
   * It starts from the same base as the shelf, so a remembered device does not
   * sample the map here either; it has no fallback of its own.
   */
  const solo = soloBook(params);
  if (solo !== undefined) {
    const { mountBookInspector } = await import('./book-inspector.ts');
    mountBookInspector(canvas, all, solo, resolveSettings(asked, base));
    return undefined;
  }

  /**
   * The canvas the shelf is drawn on **now**.
   *
   * A lost context that is never restored leaves a canvas that hands back the
   * same dead context for ever, so the fallback may swap a new element in.
   * ⚠️ **Every closure below reads this, never the `canvas` parameter**: once
   * the old element is replaced it has no parent, and a notice shown against it
   * is shown nowhere — a blank rectangle with no sentence.
   */
  let surface = canvas;
  let handle: ShelfHandle | undefined;
  /** Made once, after the first shelf comes up, and moved onto every later one. */
  const held: { pickup?: Pickup } = {};
  /** Set once the panel's chunk has loaded, and only behind `?debug`. */
  let showPanel: ((current: ShelfHandle) => void) | undefined;
  /**
   * Set right after the first mount, because the GPU string it needs comes from
   * that mount. A context event is dispatched as a task of its own and cannot
   * arrive before then; `onContextLost` still says so if it ever did.
   */
  let recovery: Recovery | undefined = undefined;

  const fallback = (): FallbackState => recovery?.state() ?? { kind: 'none' };

  /** The sentence for the last mount that threw, read only right after one did. */
  let failure = UNAVAILABLE_MESSAGE;

  /**
   * The room this page asks for, until it is given up (#602, docs/spec/room/02-design-patterns.md,
   * "How a room loads, and how it fails"). `?shelf`, `?solo` and a browser that asked for reduced
   * data ask for none. **It is asked for once and never again after a loss:** a lost context, and a
   * room that failed, end with the plain shelf painted and no room, and the page does not reload
   * the room. The panel's rebuild keeps it.
   */
  const mode = pageMode(
    window.location.search,
    matchMedia('(prefers-reduced-data: reduce)').matches,
  );
  // Which room (ADR-0180): `?room=`, then a `?debug` link's, then the visitor's last pick, then the
  // default, each checked against the one list before it is used. A link that carries a diff and no
  // room id skips the last pick and opens the default room (`roomIdFrom`).
  const chosen = startingRoom(window.location.search, store);
  // A link that names the room this page loads records lighting and scene as differences from that
  // room's defaults. One that does not name this room (no room id, so made before themes or on a page
  // with no room dressed; another room's id; or one not on the list) was made against other defaults;
  // a room takes none of its lighting or scene, and the pane says so.
  const linkNamesRoom = debugRoom(params) === chosen;
  const roomGroups = splitRoomGroups(asked);
  const linkNotForRoom = mode === 'room' && !linkNamesRoom && debugCarriesRoomGroups(params);
  let roomWanted: RoomRequest | undefined =
    mode === 'room'
      ? {
          id: chosen,
          entry: roomEntry(chosen),
          ...(linkNamesRoom ? { overrides: roomGroups.groups } : {}),
          // The room's lights are in the settings now: the panel shows them.
          onDressed: () => {
            if (handle !== undefined) showPanel?.(handle);
          },
          // The plain shelf, painted, as after a lost context — drawn again once the
          // failing load has finished with its own mount. No record is written: a room that would
          // not load says nothing about this GPU, so the next visit tries the room again.
          onFailed: () => {
            roomWanted = undefined;
            queueMicrotask(() => {
              // A rebuild that does not come up leaves a blank canvas: say so, as the recovery does.
              if (handle?.room.state === 'failed' && !remount('same')) showNotice(surface, failure);
            });
          },
        }
      : undefined;

  const mount = (
    settings: ShelfSettings,
    target: HTMLCanvasElement = surface,
  ): ShelfHandle | undefined => {
    // Per mount: a rebuilt shelf has not failed to link anything yet.
    let shaderFailed = false;
    try {
      return mountShelf(target, books, {
        settings,
        ...(roomWanted === undefined ? {} : { room: roomWanted }),
        onSelect: (book, prevented) => {
          // A click the drawer closed on leaves a held book alone; with an empty
          // hand it still picks up. A click on the book in hand opens it.
          held.pickup?.clicked(book, prevented);
        },
        onContextLost: (running) => {
          // A held book goes back as a hard cut: the recovery rebuilds the
          // shelf with nothing held, and nothing resumes a pickup across it.
          held.pickup?.drop();
          const loss = {
            sampling: samplesShadowMap(running),
            visible: document.visibilityState === 'visible',
            // A shader failure takes the context with it a moment later on the
            // hardware where this happens, and the generic message would land
            // on top of the specific one and bury the only useful sentence.
            shaderFailed,
            // `?shadows=1&receivers=all` and the other shadow probes still fall
            // back, and write no record: their loss says nothing about the
            // shelf the record would turn off. See `runsShippedShadows`.
            probe: !runsShippedShadows(running),
          };
          // Before the recovery, which gives the room up. A probe's loss says nothing about the room
          // a visitor gets, as above.
          if (roomWanted !== undefined && !loss.probe) {
            forgetLostRoom({
              id: chosen,
              store,
              search: () => window.location.search,
              replace: (search) => {
                // The entry's state is kept: a held book's put-back reads it.
                const state: unknown = window.history.state;
                window.history.replaceState(state, '', search + window.location.hash);
              },
              onReturn: (run) => {
                window.addEventListener('popstate', run, { once: true });
              },
            });
          }
          if (recovery !== undefined) recovery.lost(loss);
          else if (!shaderFailed) showNotice(surface, LOST_MESSAGE);
        },
        onContextRestored: () => {
          // `handled`: this shelf was just replaced by a painted one, inside this
          // call, and the notice is the recovery's to clear. Otherwise the shelf
          // resumes in place — safe as far as the shadow map goes (see
          // `Recovery.restored`), and no resume at all for a shelf that halted
          // on a program that would not link, which keeps its sentence.
          if (recovery?.restored() !== 'handled') settleNotice(surface, handle);
        },
        onShaderFailure: (_report, running) => {
          // One frame can fail several programs, and each one reports.
          if (shaderFailed) return;
          shaderFailed = true;
          showNotice(surface, SHADER_MESSAGE);

          // A shelf sampling the map falls back painted, as a loss does. Read
          // off the settings running now, since the panel turns shadows on and
          // off live; a probe's failure writes nothing (`runsShippedShadows`).
          const unlinked = {
            sampling: samplesShadowMap(running),
            probe: !runsShippedShadows(running),
          };
          // ⚠️ **A microtask, not a call.** This runs inside three's render —
          // inside `mountShelf` itself when the first frame fails — and the
          // redraw disposes that renderer mid-walk. The microtask runs once the
          // stack has unwound: after the render returns, or on the first mount,
          // after `createRecovery` below, since nothing between here and there
          // awaits. That is also why `recovery` is read in it and not here.
          queueMicrotask(() => {
            recovery?.shaderFailed(unlinked);
          });
        },
      });
    } catch (error) {
      // `mountShelf` throws `ContextRefused` when the browser will not hand out
      // a context — no WebGL at all, or, more often here, a browser that has
      // just killed this page's renderer and is refusing to try again — and
      // anything else when the site's own code failed; either way it has let go
      // of what it made. The caller does nothing with the rejection (the .astro
      // script may not, by the "no logic in .astro" rule), so an unhandled throw
      // here is a blank page with no explanation. That is the exact thing the
      // user saw on reload. `mountFailed` logs a throw of the site's and picks
      // the sentence; a caller with no fallback of its own shows it.
      failure = mountFailed(error);
      return undefined;
    }
  };

  /**
   * The one way a new shelf becomes the live one.
   *
   * It clears the notice, and with it shows the canvas again: a notice hides the
   * canvas it stands in for (`shelf-notice.ts`), so a panel rebuild that draws
   * after one that could not would otherwise be a live shelf nobody can see.
   * ⚠️ **Unless the new shelf halted**: its first frame is drawn inside
   * `mountShelf`, so a program that would not link has stopped it before this
   * runs, and `settleNotice` keeps the shader's sentence up over it.
   */
  const adopt = (next: ShelfHandle): void => {
    handle = next;
    settleNotice(surface, next);
    held.pickup?.attach(next.stage);
    publish(next, () => fallback().kind, held.pickup);
    showPanel?.(next);
  };

  /**
   * Disposes the lost shelf and draws it again, painted.
   *
   * `paintedOf` flips one key and keeps every dial, so the visitor gets the
   * shelf they had with its shadows painted — not the shipped defaults. The
   * base moves too: from here this is a painted page, and a URL the panel
   * writes is a difference from that (`writeSettings`).
   */
  const remount = (where: Surface): boolean => {
    const old = handle;
    const stood = paintedOf(old?.settings ?? resolveSettings(asked, base));
    // A room that failed ends on the plain shelf, which reads a link that does not name a room as it
    // always did: the lighting and scene held back for the room are put back (ADR-0180 item 5).
    const painted =
      old?.room.state === 'failed' && !linkNamesRoom
        ? resolveSettings(roomGroups.groups, stood)
        : stood;
    roomWanted = undefined; // the plain shelf, painted: the room is not reloaded on this page
    old?.dispose();
    handle = undefined;
    base = PAINTED_BASE;
    return where === 'same' ? remountInPlace(painted) : remountOnFreshCanvas(painted);
  };

  const remountInPlace = (settings: ShelfSettings): boolean => {
    const next = mount(settings, surface);
    if (next === undefined) return false;
    adopt(next);
    return true;
  };

  /**
   * A new `<canvas>`, because the old one's context is gone for good.
   *
   * A shallow clone keeps `id`, `tabindex` and Astro's scoped `data-astro-cid-*`
   * attribute, so `Shelf.astro`'s `canvas {}` rule still reaches it. It is
   * mounted while detached — `resize()` returns while the size is 0, and the
   * shelf's `ResizeObserver` sizes it once it is in the page — and it replaces
   * the old element only if a context was actually handed out. On failure the
   * old element stays, so the notice has somewhere to go, and the notice hides
   * it: Chrome paints a lost canvas it will not restore opaque white, and on the
   * Pixel that was the whole page. See `shelf-notice.ts`.
   */
  const remountOnFreshCanvas = (settings: ShelfSettings): boolean => {
    const old = surface;
    const fresh = old.cloneNode(false);
    if (!(fresh instanceof HTMLCanvasElement)) return false;

    const next = mount(settings, fresh);
    if (next === undefined) return false;

    // A restore that still arrives for the old context would reallocate its
    // buffer at full size, for an element nobody can see.
    old.width = 1;
    old.height = 1;
    old.replaceWith(fresh);
    surface = fresh;
    adopt(next);
    return true;
  };

  /**
   * Whether the address a reload would load asks for real-time shadows, which
   * beats the record (ADR-0091 item 3) — so no sentence may promise that the
   * reload comes back painted. Read at the moment of asking, not at boot: the
   * panel rewrites the address as it is dialled.
   */
  const addressAsksForShadows = (): boolean =>
    readSettings(new URLSearchParams(window.location.search)).shadows?.enabled === true;

  const tell = (notice: Notice, state: FallbackState): void => {
    // A redraw the recovery counts as drawn can still have halted on its first
    // frame; `settleNotice` reads the live shelf rather than trusting the word.
    if (notice === 'clear') settleNotice(surface, handle);
    else showNotice(surface, noticeFor(notice, state, addressAsksForShadows()));
  };

  // URL (partial) → the total object the shelf runs, folded onto the base the
  // record chose. `shelf-url.ts` owns the query vocabulary in both directions;
  // nothing else parses or writes it.
  handle = mount(resolveSettings(mode === 'room' ? roomGroups.rest : asked, base));
  if (handle === undefined) showNotice(surface, failure);

  const initial = initialState(record, asked.shadows?.enabled, handle?.gpu);
  // A record from a different GPU string is retired: this load was mounted
  // painted and stays so, and the next load tries real-time shadows again.
  if (initial.kind === 'retired') forgetRecord(store);

  recovery = createRecovery({
    waitMs: RESTORE_WAIT_MS,
    now: () => performance.now(),
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: (timer) => {
      window.clearTimeout(timer);
    },
    // The GPU string of the shelf that was lost, which is the one the record
    // is compared with on the next load.
    remember: () => writeRecord(store, Date.now(), handle?.gpu),
    remount,
    notify: tell,
    initial,
  });

  // Mounted whether or not the shelf came up: a browser that refused a context
  // is exactly the state worth having a record of, and the record is the only
  // thing that survives the tab being killed.
  //
  // A **static** import, unlike the panel below. The black box has to be running
  // before the thing it measures fails, and a dynamic import adds a round trip
  // on exactly the device and connection where the first seconds of a crash
  // record are the ones worth having. The panel can afford that latency; this
  // cannot.
  //
  // Its readout is lent to the debug pane through the returned port: the plain
  // element shows whenever nobody holds the claim, so the page where the pane
  // never arrives still shows the previous session's record.
  let blackbox: DiagnosticsPort | undefined;
  if (debug && surface.parentElement !== null) {
    blackbox = mountDiagnostics(surface.parentElement, {
      books: books.length,
      // A getter, so a rebuild does not leave the black box reading a shelf that
      // was disposed. See `DiagnosticsOptions.handle`.
      handle: () => handle,
      fallback: () =>
        describeFallback(
          fallback(),
          handle === undefined
            ? 'no shelf'
            : handle.settings.shadows.enabled
              ? 'real-time'
              : 'painted',
          addressAsksForShadows(),
        ),
      record: {
        exists: () => readRecord(store, Date.now()) !== undefined,
        forget: () => forgetRecord(store),
      },
    });
  }

  if (handle === undefined) return undefined;

  const host = surface.parentElement ?? document.body;
  // The visible picker (ADR-0180): built only for a page that draws a room, and only while the
  // list holds more than one. A pick opens the page again at the room it asks for.
  if (mode === 'room') {
    mountRoomPicker({
      host,
      current: chosen,
      store,
      search: () => window.location.search,
      open: (search) => {
        window.location.assign(search);
      },
    });
  }
  const live = createPickup(handle.stage, {
    status: page.status,
    host,
    controls: page.controls,
  });
  held.pickup = live;
  // The Ask the library drawer asks for a book by id when a visitor clicks its link.
  onPickUpRequest(window, (id) => {
    live.pickUpById(id);
  });
  onCanPickUp(window, (id) => live.canPickUp(id));
  publish(handle, () => fallback().kind, live);

  /**
   * The debug pane, loaded only if asked for.
   *
   * A dynamic import so Vite splits it into its own chunk: an ordinary visitor
   * downloads neither Tweakpane, its essentials plugin, their stylesheet nor
   * any instrument in it. The tuner-split gate holds that, since #376 measured
   * a plain CSS import hoisted onto every page as silent. That matters more the
   * moment postprocessing joins the graph — see #42, which measured a bloom
   * chain at +4.7 KB gzip and adding ambient occlusion at +12.5 KB.
   */
  if (debug) {
    // A chunk that is slow, refused or never arrives must not take the shelf with
    // it: the black box's plain readout stays up, and says what the pane could not.
    try {
      const { mountDebugPane } = await import('./debug-pane.ts');
      const pane = mountDebugPane(host, {
        mode: {
          current: mode,
          search: () => window.location.search,
          open: (search) => {
            window.location.assign(search);
          },
          rooms: { list: roomsListed(ROOMS), current: chosen },
          ...(linkNotForRoom ? { notice: FOREIGN_LINK_NOTICE } : {}),
        },
        tunable: live.tunable,
        blackbox,
        base: () => base,
        rebuild: (current, settings) => {
          // Dispose before mounting: two live renderers on one canvas is two
          // contexts, and the browser hands out a limited number of those.
          current.dispose();
          // The room dresses with its own lights over what it is handed, and the link's overrides
          // with them: hand it the panel's lighting and scene as overrides so an edit survives.
          if (roomWanted !== undefined) {
            roomWanted = {
              ...roomWanted,
              overrides: { lighting: settings.lighting, scene: settings.scene },
            };
          }
          const next = mount(settings);
          if (next === undefined) {
            handle = undefined;
            showNotice(surface, failure);
            return;
          }
          // Adopted so the black box's getter — and anything else holding one —
          // follows the live shelf rather than the disposed one.
          adopt(next);
        },
      });
      showPanel = (current) => {
        pane.adopt(current);
      };

      // Read again after the import: a fallback while the chunk was in flight has
      // already replaced the shelf, or left none.
      if (handle !== undefined) showPanel(handle);
    } catch (error) {
      console.warn('the debug pane did not load; the black box stays plain', error);
    }
  }

  watchForRebuilds();
  return handle;
}

/**
 * Republished after every remount.
 *
 * `window.__shelf` is what `pnpm check:devices` reads, and it closes over one
 * handle. A rebuild makes a new one, so without this the gate would be asking a
 * disposed shelf how many books it has.
 */
function publish(handle: ShelfHandle, fallback: () => FallbackKind, pickup?: Pickup): void {
  window.__shelf = {
    bookCount: handle.bookCount,
    rowCount: handle.rowCount,
    ready: true,
    bookcaseOverflow: handle.bookcaseOverflow,
    shaderErrors: handle.shaderErrors,
    get profile(): string {
      return handle.profile;
    },
    fallback,
    projectBook: (index) => handle.projectBook(index),
    get stacked(): number {
      return handle.stacked;
    },
    get abandoned(): ShelfHandle['abandoned'] {
      return handle.abandoned;
    },
    projectStack: (slot) => handle.projectStack(slot),
    projectStackBase: () => handle.projectStackBase(),
    room: () => handle.room,
    attempted: () => attempted(),
    stats: () => handle.stats(),
    held: () => pickup?.held(),
    current: () => pickup?.tunable.state(),
    pickUp: (index) => {
      pickup?.pickUp(index);
    },
    open: () => {
      pickup?.open();
    },
    putBack: () => {
      pickup?.putBack();
    },
    spread: () => pickup?.measureSpread(),
    bookAt: (x, y) => pickup?.bookAt(x, y),
  };
}

/** One key flipped, every dial kept: the shelf the visitor had, painted. */
function paintedOf(settings: ShelfSettings): ShelfSettings {
  return resolveSettings({ shadows: { enabled: false } }, settings);
}

/** How often the dev page checks whether the vault was rebuilt. */
const REBUILD_POLL_MS = 1500;

/**
 * Reloads the page when `stacks build --watch` writes a new library.
 *
 * Astro's HMR watches `src/`, not `public/`, so a regenerated `library.json`
 * would otherwise sit there unnoticed until a manual refresh.
 *
 * Development only. A published shelf polling itself forever would be pointless
 * traffic — the file cannot change without a redeploy.
 */
function watchForRebuilds(): void {
  if (!import.meta.env.DEV) return;

  let current: string | undefined;

  const check = async (): Promise<void> => {
    try {
      const response = await fetch('/library.json', { cache: 'no-store' });
      if (!response.ok) return;
      const { generatedAt } = (await response.json()) as Library;

      if (current === undefined) {
        current = generatedAt;
      } else if (generatedAt !== current) {
        location.reload();
      }
    } catch {
      // The dev server restarting is not worth reporting.
    }
  };

  setInterval(() => void check(), REBUILD_POLL_MS);
}

/**
 * `library.json` is a build artifact fetched at runtime, not imported.
 *
 * That way a site built before `stacks build` has run shows an empty shelf
 * rather than failing to build at all.
 */
async function loadLibrary(): Promise<LibraryBook[]> {
  try {
    const response = await fetch('/library.json');
    if (!response.ok) return [];
    // ⚠️ **Two assertions and one real check, and the check is only the shape.**
    // `response.json()` is `any`, so `as Library` is a promise about a file
    // nothing validated; `Array.isArray` then confirms `books` is an array and
    // says nothing about what is in it, which is what the second assertion
    // admits. The `unknown` binding exists because `Array.isArray` narrows to
    // `any[]`, and without it that `any` would leave through the return type
    // and spread into every caller.
    //
    // That is the honest description of a JSON boundary with no validator, and
    // it is deliberate: a malformed `library.json` shows an empty or a broken
    // shelf, never a failed build. The shelf reads a build artifact it produced.
    const books: unknown = ((await response.json()) as Library).books;
    return Array.isArray(books) ? (books as LibraryBook[]) : [];
  } catch {
    return [];
  }
}
