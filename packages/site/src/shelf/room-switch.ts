/**
 * TRIAL (STACKS-59): one candle a visitor can put out and light again. On `?candle` only.
 *
 * The room's light is baked into its sheets, so a candle that goes out has to take its light off them.
 * Each sheet it reaches has a small picture of off / on (`bake_switch.py`, `ratio.mjs`), and the page
 * multiplies the committed sheet by it. The live lamp that stands for the candle on the books dims with it.
 */
import * as THREE from 'three';
import { press, type Press } from './book-turn.ts';

/** The desk candle, `fire_desk_candle` in the bake. */
const CANDLE = {
  flame: 'flame_4',
  label: 'Desk candle',
  /** How far below the flame's root the wax and the stick can still be tapped, in shelf units. */
  reach: 1.1,
  /** What the live lamp keeps when this candle is out: the lamp stands where it burns. */
  lampLeft: 0.12,
} as const;

/** Where the trial's pictures are served from: not the room's own folder, which stays as committed. */
const SETS = '/trial-candle/';

/** `?candle=<set>` picks one of the trial's sets of pictures; `small` is the one recommended. */
function setFrom(search: string): string {
  const asked = new URLSearchParams(search).get('candle') ?? '';
  return `${SETS}${/^[a-z0-9]+$/.test(asked) ? asked : 'small'}/`;
}

const EASE_MS = 700;
/** Half of a 44 px target. */
const TAP_RADIUS_PX = 22;

export interface CandleSwitch {
  /** Takes the tap when it is on the candle, and says so. */
  tap(x: number, y: number): boolean;
  step(now: number): void;
  toggle(): void;
  readonly lit: boolean;
  readonly bytes: number;
  dispose(): void;
}

export interface CandleOptions {
  readonly group: THREE.Group;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  readonly lamp: THREE.PointLight;
  readonly lampIntensity: () => number;
  /** False while a book is in the hand: the tap is the book's then. */
  readonly free: () => boolean;
}

/** How far the point is from the segment a-b, in the screen's pixels. */
export function distanceToSegment(
  p: readonly [number, number],
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** The sheets' share, faded in: the committed colour times off / on. */
function dress(
  material: THREE.MeshBasicMaterial,
  ratio: { value: THREE.Texture },
  out: { value: number },
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uRatio'] = ratio;
    shader.uniforms['uOut'] = out;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uRatio;\nuniform float uOut;',
      )
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(uRatio, vMapUv).rgb, uOut);',
      );
  };
  material.customProgramCacheKey = () => 'candle-switch';
}

export async function mountCandleSwitch(options: CandleOptions): Promise<CandleSwitch | undefined> {
  const { group, camera, canvas, lamp, lampIntensity, free } = options;
  const flame = group.getObjectByName(CANDLE.flame);
  if (flame === undefined) return undefined;
  const folder = setFrom(window.location.search);
  const response = await fetch(`${folder}index.json`);
  if (!response.ok) return undefined;
  const files = (await response.json()) as Record<string, string>;

  const out = { value: 0 };
  let bytes = 0;
  const sheets = new Map<string, { value: THREE.Texture }>();
  group.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshBasicMaterial))
      return;
    const baked = (node.userData['baked'] ?? node.parent?.userData['baked']) as string | undefined;
    const file = baked === undefined ? undefined : files[baked];
    if (file === undefined) return;
    let sheet = sheets.get(file);
    if (sheet === undefined) {
      const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      white.needsUpdate = true;
      sheet = { value: white };
      sheets.set(file, sheet);
      const held = sheet;
      void new THREE.TextureLoader().loadAsync(folder + file).then((texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.flipY = false;
        texture.anisotropy = 4;
        held.value = texture;
        bytes += performance
          .getEntriesByName(new URL(folder + file, location.href).href)
          .reduce((sum, e) => sum + (e as PerformanceResourceTiming).encodedBodySize, 0);
      });
    }
    dress(node.material, sheet, out);
    node.material.needsUpdate = true;
  });

  const foot = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const at = (v: THREE.Vector3): [number, number] | undefined => {
    v.project(camera);
    if (v.z > 1) return undefined;
    const box = canvas.getBoundingClientRect();
    return [box.left + ((v.x + 1) / 2) * box.width, box.top + ((1 - v.y) / 2) * box.height];
  };
  const onScreen = (): { foot: [number, number]; tip: [number, number] } | undefined => {
    flame.getWorldPosition(foot);
    tip.copy(foot).setY(foot.y + 0.2);
    foot.setY(foot.y - CANDLE.reach);
    const a = at(foot);
    const b = at(tip);
    return a === undefined || b === undefined ? undefined : { foot: a, tip: b };
  };

  const caster = new THREE.Raycaster();
  const eye = new THREE.Vector3();
  /** Nothing of the room stands between the visitor and the flame. */
  const inSight = (): boolean => {
    flame.getWorldPosition(eye);
    const far = eye.distanceTo(camera.position);
    caster.set(camera.position, eye.sub(camera.position).normalize());
    caster.far = Math.max(0, far - 0.3);
    return caster.intersectObject(group, true).every((hit) => hit.object.name.endsWith('_live'));
  };
  const over = (x: number, y: number): boolean => {
    const spot = onScreen();
    return spot !== undefined && distanceToSegment([x, y], spot.foot, spot.tip) <= TAP_RADIUS_PX;
  };

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let lit = true;
  let from = 0;
  let started = -Infinity;

  // The switch a keyboard and a screen reader use. It lies over the candle and lets the pointer
  // through, so a drag that starts on the candle still turns the room.
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'candle-switch';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', 'true');
  button.setAttribute('aria-label', CANDLE.label);
  (canvas.parentElement ?? document.body).append(button);

  const toggle = (): void => {
    lit = !lit;
    from = out.value;
    started = performance.now();
    button.setAttribute('aria-checked', String(lit));
  };
  button.addEventListener('click', toggle);

  let hovering: Press | undefined;
  const onDown = (event: PointerEvent): void => {
    hovering = press(event.clientX, event.clientY);
  };
  const onUp = (): void => {
    hovering = undefined;
  };
  let pointing = false;
  const onMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || hovering !== undefined) return;
    const now = free() && over(event.clientX, event.clientY);
    if (now !== pointing) canvas.style.cursor = now ? 'pointer' : '';
    pointing = now;
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointermove', onMove);

  let placed = '';
  return {
    get lit() {
      return lit;
    },
    get bytes() {
      return bytes;
    },
    toggle,
    tap: (x, y) => {
      if (!free() || !over(x, y) || !inSight()) return false;
      toggle();
      return true;
    },
    step: (now) => {
      const goal = lit ? 0 : 1;
      const t = still.matches ? 1 : Math.min(1, (now - started) / EASE_MS);
      out.value = from + (goal - from) * t * t * (3 - 2 * t);
      // the flame goes first and comes first; the light on the room follows it
      flame.userData['lit'] = 1 - Math.min(1, out.value * 2);
      lamp.intensity = lampIntensity() * (1 - (1 - CANDLE.lampLeft) * out.value);
      const spot = onScreen();
      button.disabled = !free();
      if (spot === undefined) return;
      const height = Math.max(44, spot.foot[1] - spot.tip[1]);
      const box = canvas.getBoundingClientRect();
      const x = Math.min(box.width - 44, Math.max(0, spot.tip[0] - box.left - 22));
      const y = Math.min(box.height - 44, Math.max(0, spot.tip[1] - box.top));
      const next = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)|${height.toFixed(0)}`;
      if (next === placed) return;
      placed = next;
      button.style.transform = next.split('|')[0]!;
      button.style.height = `${height.toFixed(0)}px`;
    },
    dispose: () => {
      button.remove();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointermove', onMove);
      for (const sheet of sheets.values()) sheet.value.dispose();
    },
  };
}
