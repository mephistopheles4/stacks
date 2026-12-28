import * as THREE from 'three';
import type { Clickable } from './room-clickables.ts';
import {
  type LiveLight,
  type RoomNight,
  type RoomSwitch,
  type ScreenSpot,
  liveShare,
  distanceToSpot,
  nearestSwitch,
  nightShare,
} from './room-switches.ts';

/**
 * A room's lights, put out and lit again (STACKS-59): the half that touches three.
 *
 * The room's light is baked into its sheets, so a light that goes out has to take its own part off
 * them. Each sheet has a small picture of every switch's share of its light, and one of the rest,
 * which cannot be switched off (`light_shares.mjs`). The page draws the committed sheet times
 * (shares still lit) / (all the shares), each at most 1, plus the night light where a room has one.
 * **The pictures load once somebody is about to use a switch**: until then the shares are one white texel and a
 * black one, and the shader skips them. A sheet whose pictures come late darkens when they are here, and one
 * whose pictures fail stays as it was baked.
 */

/** Where a room's share pictures are served from: beside the room's folder, which stays as it was baked. */
export const sharesFolder = (room: string): string => `/room-lights/${room}/`;

/** One sheet's pictures in the index. A switch with no picture gives this sheet nothing. */
export interface SheetFiles {
  readonly rest: string;
  readonly shares: Readonly<Record<string, string>>;
  /** The night light, as a share of all the light the sheet has with every switch on, over `scale`. */
  readonly night?: { readonly picture: string; readonly scale: number };
}

/** `index.json`: each sheet's pictures, by the path the GLB names the sheet by. */
export type SharesIndex = Readonly<Record<string, SheetFiles>>;

const EASE_MS = 700;
/** The longest the room waits for a late picture before it darkens without that sheet: on a phone one came 6.5 s in. */
const WAIT_MS = 1500;
/** How far in front of a flame a hit is still the candle's own. */
const DEPTH = 0.3;
/** How far below a flame its wax and its stick can still be tapped, in the room's units. */
const REACH = 0.4;

export interface RoomSwitchOptions {
  readonly switches: readonly RoomSwitch[];
  readonly group: THREE.Group;
  /** Where the live lights stand, for the night light to stand with them: a held book's pass dims those. */
  readonly scene: THREE.Object3D;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** The live lights that fall on the books, and what each is set to with every light on. */
  readonly live: Readonly<Record<LiveLight, { light: THREE.Light; full: () => number }>>;
  readonly night?: RoomNight | undefined;
  readonly loadIndex: () => Promise<SharesIndex>;
  readonly loadPicture: (file: string) => Promise<THREE.Texture>;
  readonly still: () => boolean;
  readonly warn: (message: string) => void;
}

/**
 * The GLSL that takes the lights that are out off a sheet's colour, for `count` switches. `slot` is
 * the texture that holds the baked light, whose layout the shares keep. A sheet whose texture did not
 * load has no coordinates to read them at, and is left alone.
 */
export function sharesShader(
  count: number,
  slot: 'map' | 'lightMap',
): { declare: string; apply: string } {
  const [defined, uv] = slot === 'map' ? ['USE_MAP', 'vMapUv'] : ['USE_LIGHTMAP', 'vLightMapUv'];
  const each = (line: (i: number) => string): string =>
    Array.from({ length: count }, (_, i) => line(i)).join('\n');
  return {
    declare: `uniform float uAnyOut;
uniform float uHere;
uniform float uOut[${count}];
uniform float uNight;
uniform float uNightScale;
uniform sampler2D uRest;
uniform sampler2D uNightShare;
${each((i) => `uniform sampler2D uShare${i};`)}`,
    apply: `#ifdef ${defined}
if (uAnyOut > 0.0) {
  vec3 whole = texture2D(uRest, ${uv}).rgb;
  vec3 left = whole;
  vec3 share;
${each((i) => `  share = texture2D(uShare${i}, ${uv}).rgb; whole += share; left += share * (1.0 - uOut[${i}] * uHere);`)}
  // where a sheet was clipped, more light fell than it can hold, and the shares add up to more than 1.
  // The night light is not in the sheet, so it may be more than the sheet holds: it is added after.
  vec3 night = texture2D(uNightShare, ${uv}).rgb * uNightScale * uNight;
  diffuseColor.rgb *= (min(left, 1.0) + night) / clamp(whole, 0.001, 1.0);
}
#endif`,
  };
}

function texel(value: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array([value, value, value, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

type Uniform<T> = { value: T };

/** One baked sheet's pictures. The values change when they load, so hold the uniforms and not the textures. */
export interface Sheet {
  readonly rest: Uniform<THREE.Texture>;
  /** In the order of the room's switches. */
  readonly shares: readonly Uniform<THREE.Texture>[];
  readonly night: Uniform<THREE.Texture>;
  readonly nightScale: Uniform<number>;
  /** How far the sheet follows the switches: 0 until its pictures are here, then up to 1. */
  readonly here: Uniform<number>;
}

/** The light no switch puts out, and each switch's share of it, by the switch's id. */
export interface SharePictures {
  readonly rest: THREE.Texture;
  readonly shares: Readonly<Record<string, THREE.Texture>>;
  /** The night light, as `SheetFiles` has it. */
  readonly night?: { readonly picture: THREE.Texture; readonly scale: number };
}

export interface RoomLights {
  /** One for each switch, for the room's list of things to click. */
  readonly clickables: readonly Clickable[];
  /** How far out each switch is, 0 lit to 1 out, in the room's order; and the farthest of them. */
  readonly outs: Readonly<Uniform<readonly number[]>>;
  readonly anyOut: Readonly<Uniform<number>>;
  /**
   * Has a mesh that a room's sheet does not draw follow the switches too, from pictures of its own laid
   * out as its `slot`: the globe a visitor can turn.
   */
  readonly dress: (
    material: THREE.MeshBasicMaterial,
    slot: 'map' | 'lightMap',
    pictures: SharePictures,
  ) => void;
  /** The pictures of a sheet, by the path the GLB names it by, in that sheet's own layout. */
  readonly sheet: (path: string) => Sheet | undefined;
  /** Once a frame, before it is drawn. */
  step(now: number): void;
  dispose(): void;
}

export function mountRoomLights(options: RoomSwitchOptions): RoomLights {
  const { switches, group, scene, camera, canvas, live, loadIndex, loadPicture, still, warn } =
    options;
  const white = texel(255);
  const black = texel(0);
  const outs = { value: switches.map(() => 0) };
  const anyOut = { value: 0 };
  const nightOut = { value: 0 };
  const sheets = new Map<string, Sheet>();
  const nightLight = options.night && new THREE.AmbientLight(options.night.colour, 0);
  // on every layer, as the other lights are: the held book is drawn on one of its own
  nightLight?.layers.enableAll();
  if (nightLight !== undefined) scene.add(nightLight);

  const follow = (
    material: THREE.MeshBasicMaterial,
    slot: 'map' | 'lightMap',
    sheet: Sheet,
  ): void => {
    const shader = sharesShader(switches.length, slot);
    material.onBeforeCompile = (compiled) => {
      compiled.uniforms['uAnyOut'] = anyOut;
      compiled.uniforms['uOut'] = outs;
      compiled.uniforms['uHere'] = sheet.here;
      compiled.uniforms['uNight'] = nightOut;
      compiled.uniforms['uNightScale'] = sheet.nightScale;
      compiled.uniforms['uNightShare'] = sheet.night;
      compiled.uniforms['uRest'] = sheet.rest;
      sheet.shares.forEach((share, i) => (compiled.uniforms[`uShare${i}`] = share));
      compiled.fragmentShader = compiled.fragmentShader
        .replace('#include <common>', `#include <common>\n${shader.declare}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\n${shader.apply}`);
    };
    material.customProgramCacheKey = () => `room-lights-${switches.length}-${slot}`;
    material.needsUpdate = true;
  };

  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshBasicMaterial))
      return;
    const named = (key: 'lightmap' | 'baked'): string | undefined =>
      (node.userData[key] ?? node.parent?.userData[key]) as string | undefined;
    const slot = named('lightmap') === undefined ? 'map' : 'lightMap';
    const path = named('lightmap') ?? named('baked');
    if (path === undefined) return;
    const sheet = sheets.get(path) ?? {
      rest: { value: white },
      shares: switches.map(() => ({ value: black })),
      night: { value: black },
      nightScale: { value: 0 },
      here: { value: 0 },
    };
    sheets.set(path, sheet);
    follow(node.material, slot, sheet);
  });

  // ---- the pictures, on the first use -------------------------------------------------------------
  let disposed = false;
  let loading: Promise<void> | undefined;
  /** The sheets whose pictures are here, each with the fade it comes in by. */
  const landed: { sheet: Sheet; nightScale: number; fade: Ease }[] = [];
  let settled = false;
  const free = (): void => {
    for (const { rest, shares, night } of sheets.values())
      for (const slot of [rest, ...shares, night]) slot.value.dispose();
  };
  /** One sheet's pictures, all of them or none, and the names of those that did not load: with some of its shares it would draw a light that is not there. */
  const loadSheet = async (sheet: Sheet, files: SheetFiles): Promise<string[]> => {
    const wanted: [string | undefined, Uniform<THREE.Texture>][] = [
      [files.rest, sheet.rest],
      ...switches.map(({ id }, i): [string | undefined, Uniform<THREE.Texture>] => [
        files.shares[id],
        sheet.shares[i]!,
      ]),
      [files.night?.picture, sheet.night],
    ];
    const jobs = wanted.flatMap(([file, slot]) =>
      file === undefined
        ? []
        : [
            loadPicture(file).then(
              (texture) => ({ texture, slot }),
              () => file,
            ),
          ],
    );
    const put = await Promise.all(jobs);
    const come = put.flatMap((p) => (typeof p === 'string' ? [] : [p]));
    // named here: a browser's own error for a picture says nothing
    const failed = put.filter((p) => typeof p === 'string');
    if (failed.length > 0 || disposed) {
      for (const { texture } of come) texture.dispose();
      return failed;
    }
    for (const { texture, slot } of come) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = 4;
      slot.value = texture;
    }
    const fade = ease();
    fade.to(1);
    if (anyOut.value === 0) fade.at(Infinity, 0); // nothing is out yet, so there is nothing to fade
    landed.push({ sheet, nightScale: files.night?.scale ?? 1, fade });
    return [];
  };
  const loadShares = async (): Promise<void> => {
    const index = await loadIndex();
    const jobs = [...sheets].map(([path, sheet]) => {
      const files = index[path];
      if (files === undefined) throw new Error(`no light shares for ${path}`);
      const unknown = Object.keys(files.shares).find((id) => !switches.some((s) => s.id === id));
      if (unknown !== undefined) throw new Error(`${path} has a share for no switch, "${unknown}"`);
      return { sheet, files };
    });
    const failed = await Promise.all(jobs.map(({ sheet, files }) => loadSheet(sheet, files)));
    if (failed.flat().length > 0) throw new Error(failed.flat().join(', '));
  };
  const fetchShares = (): void => {
    loading ??= loadShares()
      .catch((error: unknown) => {
        warn(`room: some of the light shares did not load (${String(error)})`);
      })
      .finally(() => (settled = true));
  };
  /** When a switch was first used, by the frames' clock. */
  let used = false;
  let usedAt: number | undefined;
  let going = false;
  /** Whether the light on the room may follow its flames: every sheet is here, or the wait is over. */
  const mayGo = (now: number): boolean => {
    if (used) usedAt ??= now;
    const waited = usedAt !== undefined && now - usedAt >= WAIT_MS;
    going ||= used && landed.length > 0 && (settled || waited);
    return going;
  };

  // ---- the switches ---------------------------------------------------------------------------------
  const lights = switches.map((entry) => {
    const flames = entry.flames.flatMap((name) => group.getObjectByName(name) ?? []);
    return { entry, flames, lit: true, flame: ease(), out: ease() };
  });

  const world = new THREE.Vector3();
  const onScreen = (p: THREE.Vector3): [number, number] | undefined => {
    p.project(camera);
    if (p.z > 1) return undefined;
    const box = canvas.getBoundingClientRect();
    return [box.left + ((p.x + 1) / 2) * box.width, box.top + ((1 - p.y) / 2) * box.height];
  };
  const caster = new THREE.Raycaster();
  /** How far the point is, or `undefined` with something of the room in front of it. */
  const inSight = (point: THREE.Vector3, depth: number): number | undefined => {
    const far = point.distanceTo(camera.position);
    caster.set(camera.position, point.clone().sub(camera.position).normalize());
    caster.far = Math.max(0, far - depth);
    const hidden = caster
      .intersectObject(group, true)
      // a raycast hits what is hidden too: a door gone with its wall is in front of nothing
      .some((hit) => hit.object.visible && !hit.object.name.endsWith('_live'));
    return hidden ? undefined : far;
  };

  const clickables = lights.map((light): Clickable => {
    const { entry, flames } = light;
    /** Every place that works this switch: foot and tip in the room, and the points one of which has to be seen. */
    const places = [
      ...flames.map((flame) => {
        const root = flame.getWorldPosition(new THREE.Vector3());
        const reach = entry.reach ?? REACH;
        return {
          foot: root.clone().setY(root.y - reach),
          tip: root.clone().setY(root.y + 0.2),
          radius: undefined,
          depth: DEPTH,
          // a flame behind a beam still lights the candle under it, and that candle is what is tapped
          seen: [root, root.clone().setY(root.y - reach / 2)],
        };
      }),
      ...(entry.spots ?? []).map(({ foot, tip, radius, depth = DEPTH }) => {
        const [a, b] = [new THREE.Vector3(...foot), new THREE.Vector3(...tip)];
        return { foot: a, tip: b, radius, depth, seen: [a.clone().lerp(b, 0.5)] };
      }),
    ];
    const middle = places
      .reduce((sum, { seen }) => sum.add(seen[0]!), new THREE.Vector3())
      .divideScalar(Math.max(1, places.length));
    return {
      id: entry.id,
      label: entry.label,
      hit: (x, y) => {
        const spots = places.flatMap((place, i): ScreenSpot[] => {
          const foot = onScreen(world.copy(place.foot));
          const tip = onScreen(world.copy(place.tip));
          if (foot === undefined || tip === undefined) return [];
          const { radius } = place;
          return [{ id: String(i), foot, tip, ...(radius === undefined ? {} : { radius }) }];
        });
        // the nearest one in sight: a candle behind another does not swallow the tap
        for (let left = spots; ;) {
          const on = nearestSwitch([x, y], left);
          const spot = left.find(({ id }) => id === on);
          if (spot === undefined) return undefined;
          const { seen, depth } = places[Number(on)]!;
          for (const point of seen) {
            const far = inSight(point, depth);
            if (far !== undefined) return { far, off: distanceToSpot([x, y], spot) };
          }
          left = left.filter(({ id }) => id !== on);
        }
      },
      act: () => {
        light.lit = !light.lit;
        light.flame.to(light.lit ? 0 : 1);
        used = true;
        fetchShares();
      },
      near: fetchShares,
      at: () => [middle.x, middle.y, middle.z],
      pressed: () => light.lit,
    };
  });

  return {
    clickables,
    outs,
    anyOut,
    dress: (material, slot, { rest, shares, night }) => {
      follow(material, slot, {
        rest: { value: rest },
        shares: switches.map(({ id }) => ({ value: shares[id] ?? black })),
        night: { value: night?.picture ?? black },
        nightScale: { value: night?.scale ?? 0 },
        here: { value: 1 },
      });
    },
    sheet: (path) => sheets.get(path),
    step: (now) => {
      const at = still() ? Infinity : now;
      const go = mayGo(now);
      for (const [i, light] of lights.entries()) {
        const { flames, flame, out, lit } = light;
        // the flame answers at once; the light on the room follows it, once its pictures are here
        for (const node of flames) node.userData['lit'] = 1 - flame.at(at, EASE_MS / 2);
        if (go) out.to(lit ? 0 : 1);
        outs.value[i] = out.at(at, EASE_MS);
      }
      anyOut.value = Math.max(0, ...outs.value);
      for (const { sheet, nightScale, fade } of landed) {
        sheet.here.value = fade.at(at, EASE_MS);
        sheet.nightScale.value = nightScale * sheet.here.value;
      }
      nightOut.value = nightShare(switches, outs.value);
      if (nightLight !== undefined)
        nightLight.intensity = options.night!.intensity * nightOut.value;
      for (const [name, { light, full }] of Object.entries(live)) {
        light.intensity = full() * liveShare(switches, outs.value, name as LiveLight);
      }
    },
    dispose: () => {
      disposed = true;
      free();
      nightLight?.removeFromParent();
      white.dispose();
      black.dispose();
    },
  };
}

interface Ease {
  to: (goal: number) => void;
  at: (now: number, ms: number) => number;
}

/** A value on its way to 0 or 1. It starts on the first frame after it is sent. */
function ease(): Ease {
  let from = 0;
  let goal = 0;
  let value = 0;
  let began: number | undefined;
  return {
    to: (next) => {
      if (next === goal) return;
      from = value;
      goal = next;
      began = undefined;
    },
    at: (now, ms) => {
      if (value === goal) return value;
      if (now === Infinity) return (value = goal);
      began ??= now;
      const t = Math.min(1, (now - began) / ms);
      value = t === 1 ? goal : from + (goal - from) * t * t * (3 - 2 * t);
      return value;
    },
  };
}
