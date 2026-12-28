import * as THREE from 'three';
import { press, type Press } from './book-turn.ts';
import { createSpin, turnUnder } from './globe-spin.ts';
import { createPointPick, warmCentrePick } from './room-anchor.ts';
import type { Clickable } from './room-clickables.ts';
import type { RoomLights, SharePictures } from './room-switch.ts';

/**
 * A room's floor globe, which a visitor can spin (STACKS-63, STACKS-73): the half that touches three and
 * the pointer.
 *
 * The room's light is baked into its sheets, so a ball that turned as it stands would carry its lit
 * side round with it. The ball is taken out of the room's mesh and drawn as a sphere with two pictures:
 * its own colour, which turns, and the light that falls on it, which stays. The sphere
 * itself never moves: turning it is sliding the colour round its axis. The room's switches darken it as
 * they darken the room, from pictures laid out like its light, so its dark side stays too. The scripts
 * that make a room's pictures are named in the `SOURCES.md` beside them.
 *
 * **A press on the ball is the globe's, to its end.** It is taken on the way down to the canvas, so the
 * room's camera and the books never see it. A second finger gives it up: the first is announced to the
 * room again, and the two pinch as they would anywhere else.
 */

/** Where a room's globe pictures are served from: beside the room's folder, which stays as it was baked. */
export const globeFolder = (room: string): string => `/room-globe/${room}/`;

export interface GlobeEntry {
  /** The mesh the ball is baked into, by its node's name. */
  readonly sheet: string;
  /** The switches that light the ball: each has a picture of its share. The others give it nothing. */
  readonly shares: readonly string[];
  /** Whether the room's night light falls on it, from a picture too. */
  readonly night: boolean;
}

/** The rooms that have a globe. */
export const ROOM_GLOBES: Readonly<Partial<Record<string, GlobeEntry>>> = {
  'reading-corner': { sheet: 'room_globe', shares: ['lamp', 'desk', 'chandelier'], night: true },
  scriptorium: { sheet: 'room_scans', shares: ['desk', 'stand', 'tall', 'wall'], night: false },
};

/** `ball.json`: where the ball stands in the room, in the room's units. */
export interface Ball {
  readonly centre: readonly [number, number, number];
  readonly radius: number;
  readonly axis: readonly [number, number, number];
  /** The direction of longitude 0. */
  readonly zero: readonly [number, number, number];
  /** The part of the light its picture holds. */
  readonly stored: number;
  /** What the night light's picture is multiplied by, in a room that has one. */
  readonly night?: number;
}

export interface GlobePictures {
  readonly ball: Ball;
  readonly colour: THREE.Texture;
  readonly light: THREE.Texture;
  /** What each of the room's switches gives of that light. */
  readonly shares: SharePictures;
}

export interface GlobeOptions {
  readonly group: THREE.Group;
  /** Everything that can stand in front of the globe: the room, the bookcase and the books. */
  readonly scene: THREE.Object3D;
  /** The mesh the ball is baked into, by its node's name. */
  readonly sheet: string;
  /** The room's lights, where they can be put out. */
  readonly lights: Pick<RoomLights, 'dress'> | undefined;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** False while a book is in the hand: a press is the book's then. */
  readonly free: () => boolean;
  /** The visitor asked for less motion. */
  readonly still: () => boolean;
}

export async function loadGlobe(
  folder: string,
  { shares, night }: Pick<GlobeEntry, 'shares' | 'night'>,
): Promise<GlobePictures> {
  const pictures = new THREE.TextureLoader();
  const picture = (name: string): Promise<THREE.Texture> =>
    pictures.loadAsync(`${folder}${name}.webp`).catch(() => {
      throw new Error(`${name}.webp did not load`); // a browser's own error for a picture says nothing
    });
  const [ball, colour, light, rest, dark, ...lit] = await Promise.all([
    fetch(`${folder}ball.json`).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
      return response.json() as Promise<Ball>;
    }),
    picture('colour'),
    picture('light'),
    picture('light-rest'),
    night ? picture('light-night') : undefined,
    ...shares.map((id) => picture(`light-${id}`)),
  ]);
  for (const texture of [colour, light, rest, dark, ...lit]) {
    if (texture === undefined) continue;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = 8;
  }
  return {
    ball,
    colour,
    light,
    shares: {
      rest,
      shares: Object.fromEntries(shares.map((id, i) => [id, lit[i]!])),
      ...(dark && { night: { picture: dark, scale: ball.night ?? 1 } }),
    },
  };
}

/**
 * How far from round a corner of the ball may be, in parts of its radius. The scriptorium's scan is round
 * to 4 thousandths, and the ring that hugs it starts at 5; the reading corner's is round to 3, and nothing
 * else of it comes nearer than 24.
 */
const ROUND = 0.0045;

/** Takes the ball's own triangles out of the room's mesh, and says how many there were. */
export function takeOut(mesh: THREE.Mesh, centre: THREE.Vector3, radius: number): number {
  const { geometry } = mesh;
  const index = geometry.getIndex();
  if (index === null) return 0;
  const position = geometry.getAttribute('position');
  mesh.updateWorldMatrix(true, false);
  const corner = new THREE.Vector3();
  const onBall = Array.from({ length: position.count }, (_, i) => {
    corner.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    return Math.abs(corner.distanceTo(centre) / radius - 1) < ROUND;
  });
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!corners.every((c) => onBall[c] === true)) kept.push(...corners);
  }
  geometry.setIndex(kept);
  return (index.count - kept.length) / 3;
}

/** One press on the ball. `side` is how far the hand stands from the axis, as `turnUnder` reads it. */
interface Hold {
  readonly down: PointerEvent;
  readonly press: Press;
  readonly side: (x: number, y: number) => number;
  last: number;
  /** The canvas's cursor before the hand closed on the globe. */
  readonly cursor: string;
  x: number;
  y: number;
}

export interface RoomGlobe extends Clickable {
  /** Radians turned, for a check to read. */
  readonly angle: () => number;
  /** A point of the page where a hand would take hold of it, or nothing when none of it is in view. */
  readonly grip: () => { readonly x: number; readonly y: number } | undefined;
}

export function mountRoomGlobe(options: GlobeOptions, pictures: GlobePictures): RoomGlobe {
  const { group, scene, sheet, lights, camera, canvas, free, still } = options;
  const { ball, colour, light, shares } = pictures;
  const centre = new THREE.Vector3(...ball.centre);
  const axis = new THREE.Vector3(...ball.axis).normalize();
  const zero = new THREE.Vector3(...ball.zero).normalize();

  let baked: THREE.Mesh | undefined;
  group.getObjectByName(sheet)?.traverse((node) => {
    if (node instanceof THREE.Mesh) baked = node;
  });
  if (baked === undefined || takeOut(baked, centre, ball.radius) === 0)
    throw new Error(`no ball in "${sheet}"`);
  warmCentrePick(baked); // its triangles changed, and the tree a pick walks has to be built again

  const material = new THREE.MeshBasicMaterial({
    map: colour,
    lightMap: light,
    lightMapIntensity: Math.PI / ball.stored, // MeshBasicMaterial divides a light map by PI
  });
  lights?.dress(material, 'lightMap', shares);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(ball.radius, 96, 64), material);
  globe.name = 'globe_live';
  globe.position.copy(centre);
  // three's sphere starts its u at -x and runs through +z; the pictures start at `zero` and run the way
  // longitude does about the axis
  globe.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      zero.clone().negate(),
      axis,
      new THREE.Vector3().crossVectors(axis, zero),
    ),
  );
  group.add(globe);

  const spin = createSpin();
  const seconds = (): number => performance.now() / 1000;

  // ---- where the globe is on the screen ---------------------------------------------------------------
  const sphere = new THREE.Sphere(centre, ball.radius);
  const caster = new THREE.Raycaster();
  const nearest = createPointPick(scene, camera);
  const at = new THREE.Vector2();
  const met = new THREE.Vector3();
  /** Whether the ray through this point of the screen meets the ball; `met` is where. */
  const aim = (x: number, y: number): boolean => {
    const box = canvas.getBoundingClientRect();
    at.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    caster.setFromCamera(at, camera);
    return caster.ray.intersectSphere(sphere, met) !== null;
  };
  const hit = (x: number, y: number): number | undefined => {
    if (!aim(x, y)) return undefined;
    const far = met.distanceTo(camera.position);
    // the drawn ball has flat faces, so it is met a hair behind the round one
    return (nearest(at) ?? Infinity) < far - ball.radius * 0.01 ? undefined : far;
  };
  const onPage = (point: THREE.Vector3): THREE.Vector2 => {
    const box = canvas.getBoundingClientRect();
    point.project(camera);
    return new THREE.Vector2(
      box.left + ((point.x + 1) / 2) * box.width,
      box.top + ((1 - point.y) / 2) * box.height,
    );
  };
  /** How far a point of the screen stands to the side of the axis, for the place at `met`. */
  const sideOf = (): Hold['side'] => {
    const from = met.clone().sub(centre);
    const height = from.dot(axis);
    // the circle the held place turns on; near a pole it is so small that a touch would whirl the globe
    const circle = Math.max(
      0.35 * ball.radius,
      Math.sqrt(Math.max(0, from.lengthSq() - height ** 2)),
    );
    const across = new THREE.Vector3()
      .crossVectors(axis, camera.position.clone().sub(centre))
      .setLength(circle);
    const middle = centre.clone().addScaledVector(axis, height);
    const origin = onPage(middle.clone());
    const way = onPage(middle.add(across)).sub(origin);
    return (x, y) => ((x - origin.x) * way.x + (y - origin.y) * way.y) / way.lengthSq();
  };

  // ---- the hand on the globe -----------------------------------------------------------------------------
  const page = canvas.parentElement ?? document.body;
  let held: Hold | undefined;
  /** The finger given back to the room, whose announcement below must not be taken for a new press. */
  let returning = false;

  const letGo = (): void => {
    canvas.style.cursor = held?.cursor ?? '';
    held = undefined;
  };
  const giveBack = ({ down, x, y }: Hold, now: number): void => {
    spin.release(now, true);
    letGo();
    returning = true;
    const { pointerId, pointerType, isPrimary, button, buttons } = down;
    const first = { pointerId, pointerType, isPrimary, button, buttons, clientX: x, clientY: y };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...first, cancelable: true }));
    returning = false;
  };
  const onDown = (event: PointerEvent): void => {
    if (returning) return;
    if (held !== undefined) {
      giveBack(held, seconds());
      return;
    }
    if (event.target !== canvas || event.defaultPrevented || !event.isPrimary) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey) return; // the room's own pan
    if (event.button !== 0 || !free() || hit(event.clientX, event.clientY) === undefined) return;
    event.stopPropagation();
    canvas.setPointerCapture(event.pointerId);
    const side = sideOf();
    held = {
      down: event,
      press: press(event.clientX, event.clientY),
      side,
      last: turnUnder(side(event.clientX, event.clientY)),
      cursor: canvas.style.cursor,
      x: event.clientX,
      y: event.clientY,
    };
    spin.hold(seconds());
    canvas.style.cursor = 'grabbing';
  };
  const onMove = (event: PointerEvent): void => {
    if (held?.down.pointerId !== event.pointerId) return;
    event.stopPropagation();
    held.press.move(event.clientX, event.clientY);
    const under = turnUnder(held.side(event.clientX, event.clientY));
    // a click's small tremble does not take hold of a globe that turns
    if (!held.press.isTap() || !spin.turning(seconds())) spin.drag(seconds(), under - held.last);
    held.last = under;
    held.x = event.clientX;
    held.y = event.clientY;
  };
  const onEnd = (event: PointerEvent): void => {
    if (held?.down.pointerId !== event.pointerId) return;
    event.stopPropagation();
    // `defaultPrevented`: a click that only closed the Ask the library drawer does nothing else
    if (event.type === 'pointerup' && held.press.isTap() && !event.defaultPrevented)
      spin.tap(seconds(), still());
    else spin.release(seconds(), still() || event.type !== 'pointerup');
    letGo();
  };
  const listeners = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onEnd],
    ['pointercancel', onEnd],
  ] as const;
  for (const [type, listener] of listeners) page.addEventListener(type, listener, true);

  return {
    id: 'globe',
    label: 'Spin the globe',
    cursor: 'grab',
    hit: (x, y) => {
      const far = hit(x, y);
      return far === undefined ? undefined : { far };
    },
    act: () => {
      spin.push(seconds(), still());
    },
    at: () => ball.centre,
    angle: () => spin.angle(seconds()),
    grip: () => {
      const middle = onPage(centre.clone());
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const top = onPage(centre.clone().addScaledVector(up, ball.radius));
      const across = middle.distanceTo(top);
      // up from the middle first: a globe on the floor has things standing in front of its foot
      for (const [right, rise] of [0.3, 0.5, 0, 0.7, -0.3].flatMap(
        (r) =>
          [
            [0, r],
            [-0.3, r],
            [0.3, r],
          ] as const,
      )) {
        const x = Math.round(middle.x + right * across);
        const y = Math.round(middle.y - rise * across);
        if (hit(x, y) !== undefined) return { x, y };
      }
      return undefined;
    },
    step: () => {
      colour.offset.x = -(spin.angle(seconds()) / (2 * Math.PI)) % 1;
    },
    dispose: () => {
      for (const [type, listener] of listeners) page.removeEventListener(type, listener, true);
      // the room frees what its materials name, and these are only in the shader
      for (const picture of [shares.rest, ...Object.values(shares.shares)]) picture.dispose();
      shares.night?.picture.dispose();
    },
  };
}
