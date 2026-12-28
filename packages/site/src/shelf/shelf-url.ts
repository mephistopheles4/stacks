import {
  DEFAULT_SETTINGS,
  SHADOW_RECEIVER_NAMES,
  SHADOW_TYPE_NAMES,
  TONE_MAPPING_NAMES,
  type SettingsPatch,
  type ShadowTypeName,
  type ShelfSettings,
  type ToneMappingName,
} from './shelf-settings.ts';

/**
 * The query string, in both directions, in one place.
 *
 * It was three places: a reader in `boot.ts`, a translation in `scene.ts`, and a
 * writer in the tuning panel. The tell that this was wrong is that `shadowfetch`
 * appeared in the writer's table and had no control — it had been copied from
 * the reader rather than derived from anything. Two tables describing one
 * vocabulary is the shape G10 and G23 both caught, and the failure is silent in
 * both directions: a setting the writer forgets vanishes on reload, and one the
 * reader forgets is a URL that quietly does nothing.
 *
 * ## Two vocabularies, deliberately
 *
 * **The probes keep their own flat spellings** — `?aa=0`, `?shadows=1`,
 * `?shadowtype=vsm`, `?books=5`. They are documented in `docs/log/2026-11-12-progress-before-the-cleanup.md` with
 * measured results attached, they are typed by hand on a phone, and every one of
 * them has to keep meaning what it meant. They are the reason this is not simply
 * a blob. The original ten gained an eleventh, `?receivers=all`, for exactly
 * that rule: it is how `?shadows=1` still reaches what it drew before the books
 * stopped reading the map.
 *
 * **Everything else rides in `?debug=<json>`**, a URI-encoded JSON *diff from
 * the defaults* — the value of the one parameter that already mounts the
 * instruments, so a page without `?debug` cannot be tuned by a link
 * (ADR-0118). It was `?tune=` until then; `retiredTuneHint` says so to anyone
 * holding an old link. Lights, colours, fog, tone mapping and materials have no historic
 * spelling, there are thirty of them, and inventing thirty more parameters would
 * produce a URL nobody could read anyway. A diff rather than the whole object so
 * a shelf running defaults has a clean address, and so the parameter stays short
 * enough to paste.
 *
 * The two never overlap, so neither has to win.
 */

/* -------------------------------------------------------------------------- */
/*  reading                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `?books=N` — render only the first N, so a crash can be bisected on the device
 * that crashes.
 *
 * Ignored unless it parses to a whole number, so a typo shows the whole shelf
 * rather than an empty bookcase that looks like a different bug. `?books=0` is
 * meaningful and allowed: an empty bookcase still pays the entire fixed cost — the
 * framebuffer, the shadow map, the pixel ratio — so if *that* loses the context,
 * nothing about the books is involved at all.
 */
export function bookLimit(params: URLSearchParams): number | undefined {
  const raw = params.get('books');
  // `Number('')` is 0, so an empty value would read as `?books=0`.
  if (raw === null || raw.trim() === '') return undefined;

  const requested = Number(raw);
  if (!Number.isInteger(requested) || requested < 0) return undefined;
  return requested;
}

/**
 * `?solo=N` — one book, alone, with no bookcase and an unclamped orbit.
 *
 * A flat spelling, joining the ten historic probes rather than riding in
 * `?debug=`, for their reason: it is typed by hand while you are looking at
 * something, and it is a *mode* rather than a setting. `?solo` on its own is the
 * first book. See `book-inspector.ts`.
 *
 * Refused unless it parses to a whole index, so a typo shows the shelf rather
 * than an empty canvas that looks like a different bug — `bookLimit`'s rule.
 */
export function soloBook(params: URLSearchParams): number | undefined {
  const raw = params.get('solo');
  if (raw === null) return undefined;
  if (raw === '') return 0;

  const requested = Number(raw);
  if (!Number.isInteger(requested) || requested < 0) return undefined;
  return requested;
}

/**
 * `?woodSeed=<token>` — the root every member's dice are drawn off.
 *
 * A flat spelling, beside `?solo` and `?debug` rather than inside the settings diff in `?debug=<json>`, for
 * their reason and one of its own: a seed is an **instrument**, not a setting.
 * [#287](https://github.com/mephistopheles4/stacks/issues/287) settled that a
 * member of the bookcase has no identity — the dice are thrown fresh on every
 * page load and the promise is one page load only — and a shareable `?debug=`
 * link that froze them would be a control that lies about a shelf which is
 * supposed to be alive. `?woodSeed=` exists so the render harness can hold the
 * dice still and have two frames differ by the arm under test.
 *
 * ⚠️ **There is deliberately no default.** Absent, the page throws fresh dice
 * exactly as the shipped shelf does, so the refusal lives in the harness rather
 * than in a page-level default that would quietly reverse #287's promise and
 * make every render reproducible while the shipped shelf was not.
 *
 * ⚠️ **The guard tests for the absent value itself, and that shape is not
 * incidental.** `Number(null)` is `0` rather than `NaN`, so a guard written as
 * `Number.isFinite(value) && value >= 0` *passes* on a missing key — which is
 * how [#298](https://github.com/mephistopheles4/stacks/issues/298)'s
 * `?woodVary=` resolved an absent parameter to `0` against its own documented
 * default of `1`, disarming the variation in every render that branch took.
 * A seed is a token and never meets `Number` at all.
 *
 * ⚠️ **The absent value here is `undefined`, not the `null` its neighbours
 * see.** `getAll(...).at(-1)` answers `undefined` on a missing key where `get`
 * answers `null`, so `bookLimit`'s `raw === null` would never fire in this
 * function and would read as a guard while guarding nothing. Two spellings of
 * absence in one file is a small thing to get wrong and a silent one — which is
 * the whole failure mode this parameter exists to instrument.
 *
 * ⚠️ **The last occurrence wins, unlike `?books=` and `?solo=` above.** The
 * harness builds every URL as a fixed base plus a per-shot tail, so a repeated
 * key is its normal case rather than a typo — and `URLSearchParams.get` returns
 * the *first*, which is how #284's resolution control rendered 1024 for the arm
 * that asked for 512 and differenced to a perfect 0.000%. The two probes above
 * are hand-typed and keep `get`.
 *
 * An **empty** `?woodSeed=` falls through to a fresh draw rather than seeding on
 * the empty string: a shot whose seed dropped out of the query must not silently
 * agree with another shot whose seed also dropped out.
 *
 * ⚠️ **Empty-means-absent applies *after* last-wins, and the order is the whole
 * behaviour on `?woodSeed=fixed&woodSeed=`.** That reads as absent and draws
 * fresh; it does not fall back to `fixed`. Deliberate, and the safer of the two:
 * the tail is what a shot intends, so a tail whose seed dropped out is a shot
 * that meant to force something and lost it. Reaching back for the base's seed
 * would make that shot **silently agree** with the base's — a false zero, which
 * is the failure this parameter exists to instrument and cannot itself detect.
 * Drawing fresh produces a visible disagreement instead, and a disagreement is
 * something somebody investigates.
 */
export function woodSeed(params: URLSearchParams): string | undefined {
  const raw = params.getAll('woodSeed').at(-1);
  if (raw === undefined || raw === '') return undefined;
  return raw;
}

/**
 * Everything the URL asks for, as a partial.
 *
 * Partial, not total: absent means "no opinion", which is not the same as "asked
 * for the default". A typo therefore shows the shipped shelf rather than a
 * silently defaulted one.
 */
export function readSettings(params: URLSearchParams): SettingsPatch {
  const patch = readDiff(params);

  /**
   * `?aa=0` — MSAA resolve is the expensive path on a tile-based GPU, and a
   * 1054×1926 buffer with 4× MSAA colour and depth is ~65 MB, by far the largest
   * allocation in this scene. It is still not what kills the Pixel 10.
   *
   * `?dpr=1.5` — caps `devicePixelRatio`; the default cap is 2. It sets the size
   * everything else is a multiple of.
   *
   * `?guard=1` — skips `setSize` when the canvas has not actually changed size.
   * Assigning `canvas.width` reallocates the drawing buffer even when the value
   * is identical, so an unguarded `ResizeObserver` churns the whole multisampled
   * framebuffer on every layout event. Off by default so the probe measures a
   * change rather than smuggling in a fix.
   */
  // Inline conditional spreads rather than a helper: `keyIfPresent` lives in
  // `@stacks/core`, and the site may only `import type` from there — a value
  // import drags `node:fs` and sharp into the browser bundle and the shelf
  // silently never boots. Writing a local copy is what G23 exists to stop (it
  // caught this file doing exactly that), and G23's own record left the
  // seventeen inline spreads alone for this reason: each is one decision at one
  // call site, not a copy of anything.
  const antialias = flag(params, 'aa');
  const maxPixelRatio = positive(params, 'dpr');
  const guardResize = flag(params, 'guard');
  const renderer: Partial<ShelfSettings['renderer']> = {
    ...patch.renderer,
    ...(antialias === undefined ? {} : { antialias }),
    ...(maxPixelRatio === undefined ? {} : { maxPixelRatio }),
    ...(guardResize === undefined ? {} : { guardResize }),
  };

  /**
   * `?shadows=0` — the painted path: no shadow map, the shading drawn once from
   * the layout (ADR-0090). It is what a device shows after it has lost a
   * context while sampling the map, so this is how to see a fallen-back shelf
   * on purpose.
   *
   * `?shadows=1` — the real-time shadow map and the light that casts it, which
   * is **the default since ADR-0090**, so on a fresh device it changes nothing.
   * It means *books cast, the bookcase receives* — see `?receivers` below.
   *
   * **The URL beats the lost-context record, in both directions.** A device
   * that lost a context while sampling the map, with every other shadow
   * setting as shipped, remembers it and starts painted (`shadow-fallback.ts`); `?shadows=1` turns real-time shadows back on over
   * that record for one load — the way to re-test a device after a driver
   * update — and `?shadows=0` forces painted with or without one. Nothing here
   * reads the record: `boot.ts` folds this partial onto a base, and the record
   * only chooses the base.
   *
   * `?shadowmap=1024` — edge of the depth target; the default is 2048 (16 MB).
   *
   * `?shadowtype=basic|pcf|soft|vsm` — `soft` is `pcf` since three 0.185
   * deprecated `PCFSoftShadowMap`. Only `pcf` reads the map through a hardware
   * depth comparison (`sampler2DShadow`); `basic` and `vsm` both read it with a
   * plain `sampler2D` — this line used to say `vsm` alone did, which three 0.185
   * contradicts in `shadowmap_pars_fragment`.
   *
   * `?casters=0` — nothing casts, but the map is still allocated and the pass
   * still runs. The one switch that *discriminates* rather than just reducing.
   *
   * `?receivers=all` — every book reads the map too, which is what `?shadows=1`
   * drew before the default became `bookcase`. It loses the context on the
   * Pixel 10 Pro XL at frame 8; kept as the upstream reproduction, so that can
   * be re-tested after a driver update, not as a look.
   * ⚠️ **Re-test with `?shadows=1&receivers=all`, never `?receivers=all`
   * alone.** It is inert while shadows are off, and the device most likely to
   * be re-tested is the one carrying a lost-context record, which starts
   * painted: the page then reads no map, survives, and reads as a fixed driver.
   * See `shadow-receivers.ts`. **A loss under it writes no record**, like a
   * loss under every other shadow probe here: the page still redraws painted,
   * and the device's plain page is not painted for 30 days by a re-test of a
   * configuration it never ships (`runsShippedShadows`).
   *
   * `?shadowfetch=0` — draws the map once, then stops *reading* it. Separates
   * holding a depth attachment from sampling one.
   *
   * `?painted=0` — leaves out the painted shading entirely, which is the only
   * place a `MeshBasicMaterial` appears in this scene.
   */
  const enabled = flag(params, 'shadows');
  const mapSize = wholePositive(params, 'shadowmap');
  const type = oneOf(params, 'shadowtype', SHADOW_TYPE_NAMES);
  const casters = flag(params, 'casters');
  const receivers = oneOf(params, 'receivers', SHADOW_RECEIVER_NAMES);
  const fetch = flag(params, 'shadowfetch');
  const painted = flag(params, 'painted');
  const shadows: Partial<ShelfSettings['shadows']> = {
    ...patch.shadows,
    ...(enabled === undefined ? {} : { enabled }),
    ...(mapSize === undefined ? {} : { mapSize }),
    ...(type === undefined ? {} : { type }),
    ...(casters === undefined ? {} : { casters }),
    ...(receivers === undefined ? {} : { receivers }),
    ...(fetch === undefined ? {} : { fetch }),
    ...(painted === undefined ? {} : { painted }),
  };

  return { ...patch, renderer, shadows };
}

/* -------------------------------------------------------------------------- */
/*  writing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Puts the whole configuration back into the address bar.
 *
 * `replaceState`, not `pushState`: dragging a slider would otherwise write a
 * hundred history entries and make the back button useless.
 *
 * Only differences from the shipped defaults are written, so a shelf running
 * defaults has a clean address — bare `?debug`, which this always writes, since
 * only the panel calls it and the panel mounts only behind `?debug` — and a
 * dialled one has a URL you can read, paste into an issue, or send to a phone.
 *
 * ⚠️ **The probes diff against `base`, the settings this page started from**,
 * which is `PAINTED_BASE` on a device carrying a lost-context record. Diffing
 * against the shipped defaults there would write `?shadows=0` into the address
 * bar of a page that never asked for it — one device's fallback in a URL that
 * gets pasted into an issue and opened on every other device. A difference
 * from the base is what this visitor dialled; the base itself is not theirs to
 * share.
 *
 * ⚠️ **A probe the address bar already carries, at the value the setting still
 * has, stays.** Otherwise a `?shadows=0` typed on that same device equals the
 * base and the panel's first change deletes it — and the copied link opens
 * real-time everywhere else, the same leak run the other way. What this keeps
 * is only ever something the visitor put there: the panel writes nothing that
 * equals the base. Compared as the string the panel writes, so a typed
 * `?shadows=off` that equals the base is still dropped, as it always was.
 */
export function writeSettings(
  settings: ShelfSettings,
  base: ShelfSettings = DEFAULT_SETTINGS,
  room?: RoomView,
): void {
  const params = new URLSearchParams(window.location.search);
  const d = base;

  const probe = (name: string, differs: boolean, value: string): void => {
    if (differs || params.get(name) === value) params.set(name, value);
    else params.delete(name);
  };

  const r = settings.renderer;
  const s = settings.shadows;
  probe('aa', r.antialias !== d.renderer.antialias, r.antialias ? '1' : '0');
  probe('dpr', r.maxPixelRatio !== d.renderer.maxPixelRatio, String(r.maxPixelRatio));
  probe('guard', r.guardResize !== d.renderer.guardResize, r.guardResize ? '1' : '0');
  probe('shadows', s.enabled !== d.shadows.enabled, s.enabled ? '1' : '0');
  probe('shadowmap', s.mapSize !== d.shadows.mapSize, String(s.mapSize));
  probe('shadowtype', s.type !== d.shadows.type, s.type);
  probe('casters', s.casters !== d.shadows.casters, s.casters ? '1' : '0');
  probe('receivers', s.receivers !== d.shadows.receivers, s.receivers);
  probe('shadowfetch', s.fetch !== d.shadows.fetch, s.fetch ? '1' : '0');
  probe('painted', s.painted !== d.shadows.painted, s.painted ? '1' : '0');

  // `set` keeps `debug` where it already sat, so a diff does not reorder the query.
  params.set('debug', diffText(settings, room) ?? '');
  params.delete('tune');

  /**
   * An empty diff writes `?debug` without a value.
   *
   * `URLSearchParams.toString()` renders an empty value as `debug=`, and
   * `?debug=&aa=0` reads as broken to anyone about to paste it into an issue.
   * With no diff the parameter is a switch, not a value, and the URL should say so.
   */
  const query = params.toString().replace(/(^|&)debug=(&|$)/, '$1debug$2');
  // The current entry's state passes through untouched: a held book owns it
  // (`pickup-state.ts`), and a `null` here would erase the entry the back
  // button puts the book down with.
  const state: unknown = window.history.state;
  window.history.replaceState(state, '', `?${query}`);
}

/**
 * Writes the settings back into the address after every history step, for as
 * long as `current` has something to write.
 *
 * Put-back is a `history.back()`, and `writeSettings` only ever
 * replaces the entry it is on — so a setting dialled while a book is held was
 * written into the pickup's entry, and put-back returned to the entry from
 * before it, whose address lacks the change. The shelf kept the setting; a
 * reload or a copied tuning link lost it (#426). `current` returns `undefined`
 * until the panel has written once, so a history step on an untouched page
 * leaves a hand-typed address exactly as it was. Returns the remover.
 */
export function keepSettingsInAddress(
  current: () =>
    | {
        readonly settings: ShelfSettings;
        readonly base?: ShelfSettings;
        readonly room?: RoomView | undefined;
      }
    | undefined,
): () => void {
  const rewrite = (): void => {
    const now = current();
    if (now !== undefined) writeSettings(now.settings, now.base, now.room);
  };
  window.addEventListener('popstate', rewrite);
  return () => {
    window.removeEventListener('popstate', rewrite);
  };
}

/* -------------------------------------------------------------------------- */

/** The half of the settings with no historic spelling, as a diff from defaults. */
interface Diff {
  /** The room the link was made in: an id, checked against the list before it is used (ADR-0180). */
  room?: unknown;
  effects?: unknown;
  lighting?: unknown;
  scene?: unknown;
  materials?: unknown;
  books?: unknown;
  toneMapping?: ToneMappingName;
  exposure?: number;
}

/**
 * The room a page has dressed, as far as the address is concerned (ADR-0180): its id, and the
 * lighting and scene it shipped with. **A theme's defaults for those two groups**, so a link records
 * the differences from the room and not from the shelf; every other group stays the shelf's own.
 */
export interface RoomView {
  readonly id: string;
  readonly defaults: Pick<ShelfSettings, 'lighting' | 'scene'>;
}

function diffText(settings: ShelfSettings, room?: RoomView): string | undefined {
  const d = DEFAULT_SETTINGS;
  const owned = room?.defaults ?? d;
  const diff: Diff = {
    ...(room === undefined ? {} : { room: room.id }),
    ...(same(settings.lighting, owned.lighting) ? {} : { lighting: settings.lighting }),
    ...(same(settings.scene, owned.scene) ? {} : { scene: settings.scene }),
    ...(same(settings.materials, d.materials) ? {} : { materials: settings.materials }),
    ...(same(settings.books, d.books) ? {} : { books: settings.books }),
    ...(same(settings.effects, d.effects) ? {} : { effects: settings.effects }),
    ...(settings.renderer.toneMapping === d.renderer.toneMapping
      ? {}
      : { toneMapping: settings.renderer.toneMapping }),
    ...(settings.renderer.exposure === d.renderer.exposure
      ? {}
      : { exposure: settings.renderer.exposure }),
  };

  return Object.keys(diff).length === 0 ? undefined : JSON.stringify(diff);
}

/**
 * The sentence a page prints for a `?tune=` link, or `undefined` when there is
 * none. `?tune=` is retired and changes nothing; a link that still carries it
 * would otherwise show the shipped shelf with no word about why. The caller
 * prints it, so this stays pure and a Node test can hold it.
 */
export function retiredTuneHint(params: URLSearchParams): string | undefined {
  if (!params.has('tune')) return undefined;
  return '?tune= is retired and was ignored — the settings diff now rides in ?debug=<json>.';
}

/**
 * Whether a query string asks for anything beyond turning the instruments on.
 *
 * Bare `?debug` mounts the black box and the panel and changes no renderer
 * setting, so it is the safe address. Any other parameter is a configuration —
 * `?woodSeed` and the flat probes included, though the first is an instrument —
 * except the retired `?tune=`, which changes nothing. So is a `?debug=<json>`
 * whose diff changes at least one setting; a value that reads as no diff is
 * bare `?debug` by another spelling. A crash record implicates a
 * configuration (`diagnostics.ts`).
 */
export function carriesSettings(query: string): boolean {
  const params = new URLSearchParams(query);
  if (hasSettings(readDiff(params))) return true;
  // `tune` is retired and changes nothing, so a crash on an old link is not one
  // its settings can be blamed for.
  params.delete('debug');
  params.delete('tune');
  return [...params.keys()].length > 0;
}

function hasSettings(patch: SettingsPatch): boolean {
  return Object.values(patch).some((section) => Object.keys(section as object).length > 0);
}

/**
 * Reads the diff from the value of `?debug`, and refuses anything it does not recognise.
 *
 * The parameter is hand-editable and survives a paste through chat clients that
 * mangle characters, so it is validated rather than trusted: a malformed value
 * yields the shipped shelf instead of a half-applied one. Failing to defaults is
 * right here for the same reason a malformed `?books=` shows the whole shelf —
 * an unreadable setting must not look like a deliberate one.
 */
function readDiff(params: URLSearchParams): SettingsPatch {
  // The last non-empty value, so `?debug&debug=<json>` — a diff added by hand to
  // an address that already switches the instruments on — still applies.
  const raw = params
    .getAll('debug')
    .filter((value) => value !== '')
    .at(-1);
  if (raw === undefined) return {};

  const diff = diffObject(raw);
  if (diff === undefined) return {};
  for (const key of Object.keys(diff)) if (!DIFF_KEYS.includes(key)) refuse(key);

  return { renderer: diffRenderer(diff), ...diffSections(diff) };
}

/** Every top-level key `?debug` reads; any other is refused, as `conform` refuses below. */
const DIFF_KEYS: readonly string[] = [
  'room',
  'effects',
  'lighting',
  'scene',
  'materials',
  'books',
  'toneMapping',
  'exposure',
] satisfies readonly (keyof Diff)[];

/**
 * The room id a `?debug=<json>` link carries, as the text it holds, or `undefined` when it holds
 * none or holds something that is not text (ADR-0180). **Not checked here**: whether it is a room
 * is `room-mode.ts`'s one list, and a string that is not on it is never turned into a path.
 */
export function debugRoom(params: URLSearchParams): string | undefined {
  const raw = params
    .getAll('debug')
    .filter((value) => value !== '')
    .at(-1);
  if (raw === undefined) return undefined;
  const room = diffObject(raw)?.room;
  return typeof room === 'string' ? room : undefined;
}

/**
 * A patch split into the two groups a room owns and everything else (ADR-0180): on a page that
 * draws a room, lighting and scene are the room's to set, so the link's own are held back until the
 * room is dressed and laid over its defaults, and only when the link names a room.
 */
export function splitRoomGroups(patch: SettingsPatch): {
  readonly groups: SettingsPatch;
  readonly rest: SettingsPatch;
} {
  const { lighting, scene, ...rest } = patch;
  return {
    groups: {
      ...(lighting === undefined ? {} : { lighting }),
      ...(scene === undefined ? {} : { scene }),
    },
    rest,
  };
}

/**
 * Whether a `?debug=<json>` link carries lighting or scene values: the two groups a room owns, so a
 * link that carries them and no room id was made against the shelf's own, or against another room,
 * and says nothing about this room's (ADR-0180).
 */
export function debugCarriesRoomGroups(params: URLSearchParams): boolean {
  const patch = readDiff(params);
  return [patch.lighting, patch.scene].some(
    (group) => group !== undefined && Object.keys(group).length > 0,
  );
}

/** `?debug`'s value as an object, or `undefined` when it is not JSON or not an object. */
function diffObject(raw: string): Diff | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  return typeof parsed !== 'object' || parsed === null ? undefined : parsed;
}

/** The two renderer keys, each kept only when it is a value the renderer accepts. */
function diffRenderer(diff: Diff): Partial<ShelfSettings['renderer']> {
  return {
    ...(diff.toneMapping !== undefined && TONE_MAPPING_NAMES.includes(diff.toneMapping)
      ? { toneMapping: diff.toneMapping }
      : {}),
    ...(typeof diff.exposure === 'number' && Number.isFinite(diff.exposure)
      ? { exposure: diff.exposure }
      : {}),
  };
}

/**
 * The five sections, each kept only when it is an object, with every value of
 * the wrong type dropped on the way (#491).
 */
function diffSections(diff: Diff): Omit<SettingsPatch, 'renderer'> {
  const section = (name: 'lighting' | 'scene' | 'materials' | 'books' | 'effects') =>
    isRecord(diff[name])
      ? { [name]: conform(diff[name], DEFAULT_SETTINGS[name], name) }
      : (diff[name] !== undefined && refuse(name), {});
  return {
    ...section('lighting'),
    ...section('scene'),
    ...section('materials'),
    ...section('books'),
    ...section('effects'),
  };
}

/**
 * A diff's values, kept only where each has its default's type: a `null`, a
 * string or an object where a number, boolean or colour is bound would reach
 * Tweakpane unchecked, and Tweakpane refuses to mount the whole pane over one.
 * A refused value falls back to the default, as a malformed `?debug` does, and
 * warns naming its key so the inspector says why it ignored part of the link.
 *
 * An allowlist, never a denylist: a key the defaults do not *own* is refused
 * too, whatever it holds. Reading by own key is what keeps `constructor` from
 * comparing against a function, and `__proto__` from being assigned, which
 * would swap `kept`'s prototype and carry a wrong-typed group into the merge.
 */
function conform(value: object, template: object, path: string): object {
  const kept: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const expected: unknown = Object.hasOwn(template, key)
      ? (template as Record<string, unknown>)[key]
      : undefined;
    const at = `${path}.${key}`;
    if (expected === undefined) refuse(at);
    else if (isRecord(expected)) {
      if (isRecord(child)) kept[key] = conform(child, expected, at);
      else refuse(at);
    } else if (
      typeof child === typeof expected &&
      (typeof child !== 'number' || Number.isFinite(child))
    )
      kept[key] = child;
    else refuse(at);
  }
  return kept;
}

function refuse(path: string): void {
  // Quoted, because a refused key is the link's own text: escaped, line
  // separators and invisible format characters included, it cannot break the
  // line or reorder it to pass for another message.
  const quoted = JSON.stringify(path).replace(
    /[\p{Zl}\p{Zp}\p{Cf}]/gu,
    (c) => '\\u' + (c.codePointAt(0) ?? 0).toString(16).padStart(4, '0'),
  );
  console.warn(`?debug: ${quoted} is not a setting of that type, so it is ignored`);
}

function isRecord(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Anything other than `0`, `false` or `off` reads as on, so a bare `?aa` enables
 * rather than silently disabling.
 */
function flag(params: URLSearchParams, name: string): boolean | undefined {
  const raw = params.get(name);
  if (raw === null) return undefined;
  return raw !== '0' && raw !== 'false' && raw !== 'off';
}

function positive(params: URLSearchParams, name: string): number | undefined {
  const value = Number(params.get(name));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function wholePositive(params: URLSearchParams, name: string): number | undefined {
  const value = Number(params.get(name));
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

function oneOf<T extends string>(
  params: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T | undefined {
  const raw = params.get(name);
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined;
}

export type { ShadowTypeName };
