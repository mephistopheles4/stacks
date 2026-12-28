import type { Vec3 } from './room-data.ts';
import type { ROOMS } from './room-mode.ts';

/**
 * The lights a visitor can put out in each room, and the rules of a switch (STACKS-59).
 *
 * No `three` at run time and no DOM, so vitest's node environment runs every rule here.
 * `room-switch.ts` is the half that draws and listens.
 */

/** The live lights a room's candles feed: what falls on the books and the bookcases. */
export type LiveLight = 'ambient' | 'key' | 'fill' | 'lamp';

/** A place in the room that can be tapped, from foot to tip in the GLB's own coordinates. */
export interface RoomSpot {
  readonly foot: Vec3;
  readonly tip: Vec3;
  /** How near a tap has to be, in the screen's pixels: `TAP_RADIUS_PX` when it does not say. */
  readonly radius?: number;
  /** How far in front of its middle its own surface may stand, in the room's units: a shade round a bulb. */
  readonly depth?: number;
}

/** The faint light that comes up on the books as the room's own light goes, so they can still be read. */
export interface RoomNight {
  readonly colour: number;
  readonly intensity: number;
}

export interface RoomSwitch {
  readonly id: string;
  /** What a screen reader calls it. Set as text, never as markup. */
  readonly label: string;
  /** The GLB's flame nodes it works: a tap on any of them is a tap on the switch. */
  readonly flames: readonly string[];
  /** How far below a flame its wax and stick can still be tapped, in the room's units. */
  readonly reach?: number;
  /** Where else it can be tapped, for a light the GLB has no flame node for: a lamp's shade, a chandelier. */
  readonly spots?: readonly RoomSpot[];
  /** The share of each live light left when this switch alone is off. A light it leaves out keeps all. */
  readonly keeps?: Partial<Readonly<Record<LiveLight, number>>>;
}

/** The same share left of every live light. */
const allKeep = (share: number): RoomSwitch['keeps'] => ({
  key: share,
  fill: share,
  lamp: share,
  ambient: share,
});

/** A room's switches, in the order the keyboard reaches them. An empty list is a room with none. */
export const ROOM_SWITCHES: Readonly<Record<keyof typeof ROOMS, readonly RoomSwitch[]>> = {
  // `keeps` is measured on the front of the books by rooms/reading-corner/bake_lights.py; its numbers are
  // under `lights.books` in the room's build.json. The desk lamp gives the books a thousandth: left out.
  // `lamp` is the reading lamp's own live light, so only that switch puts it out
  'reading-corner': [
    {
      id: 'lamp',
      label: 'Reading lamp',
      flames: [],
      spots: [{ foot: [5.31, 4.4, 2.28], tip: [5.31, 5.4, 2.28], radius: 36, depth: 0.9 }],
      keeps: { ambient: 0.755, key: 0.755, fill: 0.755, lamp: 0 },
    },
    {
      id: 'candle0',
      label: 'Tall candle',
      flames: ['flame_0'],
      reach: 1,
      keeps: { ambient: 0.991, key: 0.991, fill: 0.991 },
    },
    {
      id: 'candle1',
      label: 'Short candle',
      flames: ['flame_1'],
      reach: 0.6,
      keeps: { ambient: 0.995, key: 0.995, fill: 0.995 },
    },
    {
      id: 'candle2',
      label: 'Thick candle',
      flames: ['flame_2'],
      reach: 0.3,
      keeps: { ambient: 0.991, key: 0.991, fill: 0.991 },
    },
    {
      id: 'desk',
      label: 'Desk lamp',
      flames: [],
      spots: [{ foot: [-7.34, 2.5, 4.91], tip: [-7.23, 3.4, 5.02], radius: 36, depth: 0.8 }],
    },
    {
      id: 'chandelier',
      label: 'Chandelier',
      flames: [],
      spots: [
        { foot: [-1.9, 7.5, 4.5], tip: [0.3, 7.5, 4.5], radius: 40, depth: 1.6 },
        { foot: [-0.8, 7.5, 3.4], tip: [-0.8, 7.5, 5.6], radius: 40, depth: 1.6 },
      ],
      keeps: { ambient: 0.269, key: 0.269, fill: 0.269 },
    },
  ],
  // `keeps` is measured on the front of the books by rooms/scriptorium/bake_books_light.py. All four live
  // lights dim alike: the lamp and fill alone give the books less light than the candles do in the bake.
  scriptorium: [
    { id: 'desk', label: 'Desk candle', flames: ['flame_4'], reach: 1.1, keeps: allKeep(0.917) },
    {
      id: 'stand',
      label: 'Candle stand',
      flames: ['flame_0', 'flame_1', 'flame_2', 'flame_3', 'flame_5'],
      keeps: allKeep(0.948),
    },
    { id: 'tall', label: 'Tall candle', flames: ['flame_6'], keeps: allKeep(0.937) },
    { id: 'wall', label: 'Wall candle', flames: ['flame_7'], keeps: allKeep(0.98) },
  ],
};

/** The rooms that have a night light. In a room with none, what cannot be switched off is all that is left. */
export const ROOM_NIGHTS: Partial<Readonly<Record<keyof typeof ROOMS, RoomNight>>> = {
  'reading-corner': { colour: 0xb4c4ea, intensity: 0.65 },
};

type Point = readonly [number, number];

/** Half of a 44 px target. */
export const TAP_RADIUS_PX = 22;

/** How far the point is from a light, foot to tip, in the screen's pixels. */
export function distanceToSpot(p: Point, { foot: a, tip: b }: ScreenSpot): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** A light on the screen: from its foot to its tip, and the switch it belongs to. */
export interface ScreenSpot {
  readonly id: string;
  readonly foot: Point;
  readonly tip: Point;
  readonly radius?: number;
}

/** The switch a tap is on: the nearest light's, of those whose radius the tap is within. */
export function nearestSwitch(tap: Point, spots: readonly ScreenSpot[]): string | undefined {
  let best: string | undefined;
  let least = Infinity;
  for (const spot of spots) {
    const { id, radius = TAP_RADIUS_PX } = spot;
    const d = distanceToSpot(tap, spot);
    if (d <= radius && d < least) {
      least = d;
      best = id;
    }
  }
  return best;
}

/**
 * What is left of a live light with each switch `outs[i]` of the way out. Light adds up, so each
 * switch takes off its own share, whatever the others do.
 */
export function liveShare(
  switches: readonly RoomSwitch[],
  outs: readonly number[],
  light: LiveLight,
): number {
  const gone = switches.reduce(
    (sum, { keeps }, i) => sum + (1 - (keeps?.[light] ?? 1)) * (outs[i] ?? 0),
    0,
  );
  return Math.max(0, 1 - gone);
}

/**
 * How much of a room's light is gone when its night light starts to come up, and when it is all the way
 * up. In the reading corner 75.4% is gone with the reading lamp alone lit, and that look stays as it was
 * baked. The small lights give 2.3% together, so lighting one never holds the night light down.
 */
const NIGHT_FROM = 0.76;
const NIGHT_FULL_AT = 0.97;

/** How far up the night light is, 0 to 1, from how much of the room's own light is gone. */
export function nightShare(switches: readonly RoomSwitch[], outs: readonly number[]): number {
  const gone = 1 - liveShare(switches, outs, 'ambient');
  return Math.min(1, Math.max(0, (gone - NIGHT_FROM) / (NIGHT_FULL_AT - NIGHT_FROM)));
}

/** How near the edge a light may be drawn before the room turns to it: 1 is the edge itself. */
const EDGE = 0.8;

/** Whether the room turns to a light, from where it is on the screen (three's `project`: -1 to 1, z past 1 behind). */
export function needsTurn([x, y, z]: Vec3): boolean {
  return z > 1 || Math.abs(x) > EDGE || Math.abs(y) > EDGE;
}

/**
 * Where the camera at `eye` looks, `t` of the way through a turn from `from` to `to`: about the
 * vertical the short way round, and up or down, at the distance it looked before.
 */
export function aimAt(eye: Vec3, from: Vec3, to: Vec3, t: number): Vec3 {
  const polar = (p: Vec3) => {
    const [x, y, z] = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const flat = Math.hypot(x, z);
    return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, flat), far: Math.hypot(flat, y) };
  };
  const a = polar(from);
  const b = polar(to);
  const round = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  const yaw = a.yaw + round * t;
  const pitch = a.pitch + (b.pitch - a.pitch) * t;
  return [
    eye[0] + Math.sin(yaw) * Math.cos(pitch) * a.far,
    eye[1] + Math.sin(pitch) * a.far,
    eye[2] + Math.cos(yaw) * Math.cos(pitch) * a.far,
  ];
}
