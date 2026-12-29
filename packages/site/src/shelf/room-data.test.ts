import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  bookcaseBox,
  clampInto,
  contains,
  type Empty,
  frameRoom,
  lightsPatch,
  pullIn,
  readRoomData,
  type RoomData,
  RoomDataError,
  type RoomLights,
  type RoomView,
  type Vec3,
} from './room-data.ts';
import { mainRowCount, ROOM_MIN_ROWS, SHELF } from './bookcase.ts';
import { FOV } from './framing.ts';
import { DEFAULT_ROOM_ID, roomEntry, roomGlbUrl, roomsListed, type RoomId } from './room-mode.ts';
import { DEFAULT_SETTINGS, resolveSettings } from './shelf-settings.ts';

const vec = (p: { x: number; y: number; z: number }): Vec3 => [p.x, p.y, p.z];

interface GltfNode {
  name?: string;
  mesh?: number;
  translation?: Vec3;
  rotation?: [number, number, number, number];
  extras?: Record<string, unknown>;
}

/** The empties of a listed room's committed GLB, read off its JSON chunk: what the page's walk would find. */
function committedEmpties(id: RoomId = DEFAULT_ROOM_ID): Empty[] {
  const file = readFileSync(
    new URL(`../../public${roomGlbUrl(id, roomEntry(id))}`, import.meta.url),
  );
  const length = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + length).toString('utf8')) as { nodes: GltfNode[] };
  return json.nodes
    .filter((node) => node.mesh === undefined && node.name !== undefined)
    .map((node) => ({
      name: node.name ?? '',
      position: node.translation ?? [0, 0, 0],
      ...(node.rotation === undefined ? {} : { quaternion: node.rotation }),
      userData: node.extras ?? {},
    }));
}

/** The opening view as the room had it before #620, kept for the framing tests (the box below is the old one). */
const view: RoomView = {
  position: [-5.267, 4.306, 14.331],
  target: [2.334, 1.504, 1.335],
  span: 11,
  height: 8,
  aspect: 0.99,
  fov: FOV,
};
/** The camera box before #620: open at the front (z 18) and 0.8 short of the back wall. */
const box = { min: [-7.4, 0.5, 0.8] as Vec3, max: [9.4, 10.5, 18] as Vec3 };
/**
 * The room as it is closed (#620): the box's front comes in, to the front wall's side of it, and its
 * back face to z -0.2 so the 1.5 stand behind the target is inside it.
 */
const closed = { min: [-7.4, 0.5, -0.2] as Vec3, max: [9.4, 10.5, 12.452] as Vec3 };

/** The build's record of what the room's GLB carries. */
interface RoomDataFile {
  view_open: {
    position: Vec3;
    target: Vec3;
    span: number;
    height: number;
    aspect: number;
    narrow_fov?: number;
    narrow_target?: Vec3;
  };
  bounds_min: Vec3;
  bounds_max: Vec3;
  lights: Record<string, { position?: Vec3; [value: string]: unknown }>;
}

const numbered = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`);

/** How many wishlist stacks and flames each room was built with. */
const MARKERS: Record<string, { slots: string[]; flames: string[] }> = {
  'reading-corner': { slots: numbered('slot_wishlist_', 2), flames: numbered('flame_', 3) },
  scriptorium: { slots: numbered('slot_wishlist_', 3), flames: numbered('flame_', 8) },
};

describe.each(roomsListed())('the room $id, as committed', ({ id }) => {
  const empties = committedEmpties(id);
  const file = JSON.parse(
    readFileSync(new URL(`../../rooms/${id}/room-data.json`, import.meta.url), 'utf8'),
  ) as RoomDataFile;

  it('opens at its own camera, in its own box, under its own lights and no other room’s', () => {
    const data = readRoomData(empties);
    const { narrow_fov: narrowFov, narrow_target: narrowTarget, ...view } = file.view_open;
    expect(data.view).toEqual({
      fov: FOV,
      ...view,
      ...(narrowFov && { narrowFov }),
      ...(narrowTarget && { narrowTarget }),
    });
    expect([data.bounds.min, data.bounds.max]).toEqual([file.bounds_min, file.bounds_max]);
    const live = empties.filter((e) => e.name.startsWith('live_'));
    expect(
      Object.fromEntries(live.map((e) => [e.name, { position: e.position, ...e.userData }])),
    ).toEqual(
      Object.fromEntries(
        Object.entries(file.lights).map(([name, l]) => [name, { position: [0, 0, 0], ...l }]),
      ),
    );
  });

  it('has a place for both bookcases, each wishlist stack and each flame', () => {
    const { slots, flames } = MARKERS[id]!;
    const named = (prefix: string): string[] =>
      empties.filter((e) => e.name.startsWith(prefix)).map((e) => e.name);
    expect(Object.keys(readRoomData(empties).slots)).toEqual(
      expect.arrayContaining(['slot_bookcase', 'slot_abandoned']),
    );
    expect(named('slot_wishlist_').sort()).toEqual(slots);
    expect(named('flame_').sort()).toEqual(flames);
  });
});

describe('the committed room', () => {
  // Read before each test and not once for the file: a reader that throws fails tests, by name.
  let data: RoomData;
  beforeEach(() => {
    data = readRoomData(committedEmpties());
  });

  it('carries its camera, its box and its live lights in the GLB', () => {
    expect(data.view.position).toEqual([-1.4, 8.8, 12.35]);
    expect(data.bounds.max[2]).toBe(12.452);
    // the back face is far enough behind the target for the 1.5 stand the pull-in keeps (#620)
    expect(data.bounds.min[2]).toBe(-0.2);
    expect(data.view.target[2] - data.bounds.min[2]).toBeGreaterThanOrEqual(1.5);
    expect(data.bounds.min[0]).toBeLessThan(data.bounds.max[0]);
    expect(Object.keys(data.lights)).toEqual(['ambient', 'key', 'fill', 'lamp']);
  });

  it('opens the camera inside the box that holds it', () => {
    const framing = frameRoom(16 / 9, data.view, data.bounds);
    expect(clampInto(data.bounds, vec(framing.position))).toEqual(vec(framing.position));
  });

  it("opens through the shelf's own lens when it names none, and through its own when it does", () => {
    expect(data.view.fov).toBe(FOV);
    const named = committedEmpties().map((e) =>
      e.name === 'view_open' ? { ...e, userData: { ...e.userData, fov: 47 } } : e,
    );
    expect(readRoomData(named).view.fov).toBe(47);
  });

  it.each([
    ['an upright phone', 390 / 844],
    ['a phone with its browser’s bars showing', 393 / 659],
    ['an upright tablet', 820 / 1180],
    ['a wide screen', 16 / 9],
  ])('shows the whole bookcase and the armchair on %s (ADR-0164)', (_window, aspect) => {
    const { position, target, fov } = frameRoom(aspect, data.view, data.bounds);
    const camera = new PerspectiveCamera(fov, aspect, 0.1, 100);
    camera.position.set(position.x, position.y, position.z);
    camera.lookAt(target.x, target.y, target.z);
    camera.updateMatrixWorld();
    const half = SHELF.width / 2;
    const top = ROOM_MIN_ROWS * SHELF.rowHeight;
    // the armchair stands turned at (5.2, 2.4), 1.17 to each side and 3.4 high (layout.json)
    const seen: Vec3[] = [
      ...[-half, half].flatMap((x): Vec3[] => [
        [x, 0, 0],
        [x, top, 0],
      ]),
      ...[4.1, 6.3].flatMap((x): Vec3[] => [
        [x, 0, 2.4],
        [x, 3.4, 2.4],
      ]),
    ];
    for (const point of seen) {
      const { x, y } = new Vector3(...point).project(camera);
      expect(Math.abs(x), `${String(point)} across`).toBeLessThan(1);
      expect(Math.abs(y), `${String(point)} up`).toBeLessThan(1);
    }
  });

  it('places the bookcase at its slot', () => {
    expect(data.slots.slot_bookcase?.position).toEqual([0, 0, 0]);
  });

  it('reads the turn of a slot about y', () => {
    // slot_abandoned is turned a quarter about y, the way that sends +x along +z
    expect(data.slots.slot_abandoned?.rotationY).toBeCloseTo(-Math.PI / 2, 5);
  });
});

describe('readRoomData refuses a room that is missing what the page needs', () => {
  const empties = committedEmpties();
  const without = (name: string): Empty[] => empties.filter((empty) => empty.name !== name);

  it.each(['view_open', 'bounds_min', 'bounds_max', 'live_ambient', 'live_key', 'live_fill'])(
    'without %s',
    (name) => {
      expect(() => readRoomData(without(name))).toThrow(RoomDataError);
      expect(() => readRoomData(without(name))).toThrow(name);
    },
  );

  it('with no lamp, a room still reads: the lamp is optional', () => {
    expect(readRoomData(without('live_lamp')).lights.lamp).toBeUndefined();
  });

  /** The room with some of one empty's own values changed. */
  const changed = (name: string, userData: Record<string, unknown>): Empty[] =>
    empties.map((e) => (e.name === name ? { ...e, userData: { ...e.userData, ...userData } } : e));
  const moved = (name: string, position: Vec3): Empty[] =>
    empties.map((e) => (e.name === name ? { ...e, position } : e));

  it.each(['ffc89', 'ffc8900', 'xffc890', 'gggggg', 0xffc890, undefined])(
    'with a light whose colour is %j, not six hex digits',
    (colour) => {
      expect(() => readRoomData(changed('live_key', { colour }))).toThrow('live_key');
    },
  );

  it.each([
    ['intensity', -0.1],
    ['intensity', NaN],
    ['intensity', '2'],
    ['of_height', 'half'],
  ])('with a light whose %s is %j', (key, value) => {
    expect(() => readRoomData(changed('live_key', { [key]: value }))).toThrow(key);
  });

  it.each([
    ['distance', 0],
    ['decay', -1],
  ])('with a lamp whose %s is %j', (key, value) => {
    expect(() => readRoomData(changed('live_lamp', { [key]: value }))).toThrow(key);
  });

  it('but not with a light that is out, or a lamp that leaves its reach to three', () => {
    const { key } = readRoomData(
      changed('live_key', { intensity: 0, of_height: undefined }),
    ).lights;
    expect(key).toMatchObject({ intensity: 0, ofHeight: 0 });
    const plain = changed('live_lamp', { distance: undefined, decay: undefined });
    expect(readRoomData(plain).lights.lamp).toMatchObject({
      distance: undefined,
      decay: undefined,
    });
  });

  it.each([undefined, 'here', [1, 2], [1, 2, 3, 4], [1, NaN, 3], [1, 2, '3']])(
    'with a camera that looks at %j',
    (target) => {
      expect(() => readRoomData(changed('view_open', { target }))).toThrow('target');
    },
  );

  it.each(['span', 'height', 'aspect'])('with a view whose %s is nothing', (key) => {
    expect(() => readRoomData(changed('view_open', { [key]: 0 }))).toThrow(key);
    expect(() => readRoomData(changed('view_open', { [key]: undefined }))).toThrow(key);
  });

  it.each([0, 1, 2])('with a box that has no room, or a camera outside it, on axis %i', (axis) => {
    const { bounds, view: open } = readRoomData(empties);
    const at = (from: Vec3, value: number): Vec3 =>
      from.map((v, i) => (i === axis ? value : v)) as unknown as Vec3;
    const min = bounds.min[axis] ?? NaN;
    const max = bounds.max[axis] ?? NaN;
    expect(() => readRoomData(moved('bounds_max', at(bounds.max, min)))).toThrow('no room');
    for (const past of [min - 1, max + 1]) {
      expect(() => readRoomData(moved('view_open', at(open.position, past)))).toThrow(
        "outside the room's box",
      );
    }
  });

  it.each([39, 180])(
    'with a narrow_fov of %j degrees, no wider than its own lens',
    (narrow_fov) => {
      expect(() => readRoomData(changed('view_open', { narrow_fov }))).toThrow('narrow_fov');
    },
  );

  it('with a narrow_target and no narrow_fov, or one that is no place', () => {
    expect(() => readRoomData(changed('view_open', { narrow_fov: undefined }))).toThrow(
      'narrow_target',
    );
    expect(() => readRoomData(changed('view_open', { narrow_target: [1, 2] }))).toThrow(
      'narrow_target',
    );
  });

  it.each([0, -40, 180, '47'])('with a lens of %j degrees, which no camera has', (fov) => {
    const bad = empties.map((e) =>
      e.name === 'view_open'
        ? // no narrow lens: its own check would refuse 180 first
          {
            ...e,
            userData: { ...e.userData, fov, narrow_fov: undefined, narrow_target: undefined },
          }
        : e,
    );
    expect(() => readRoomData(bad)).toThrow('fov');
  });

  it('with a camera that stands on its own target, which no framing can use', () => {
    const open = empties.find((e) => e.name === 'view_open');
    const onTarget = empties.map((e) =>
      e.name === 'view_open' && open !== undefined
        ? { ...e, position: open.userData.target as Vec3 }
        : e,
    );
    expect(() => readRoomData(onTarget)).toThrow('stands on its target');
  });
});

describe('clampInto', () => {
  it('leaves a point inside the box where it is', () => {
    expect(clampInto(box, [0, 5, 10])).toEqual([0, 5, 10]);
  });

  it('stands a point past a wall, the floor or the ceiling against it', () => {
    expect(clampInto(box, [-20, 5, 10])).toEqual([-7.4, 5, 10]);
    expect(clampInto(box, [0, -3, 10])).toEqual([0, 0.5, 10]);
    expect(clampInto(box, [0, 99, 10])).toEqual([0, 10.5, 10]);
    expect(clampInto(box, [0, 5, 40])).toEqual([0, 5, 18]);
  });

  it('moves a point at one rate to the bound: a straight line in is the same line clamped', () => {
    const along = (t: number): Vec3 => [-5 * t, 4, 10 * t];
    const clamped = [1, 2, 3, 4, 5].map((t) => clampInto(box, along(t))[2]);
    expect(clamped).toEqual([10, 18, 18, 18, 18]);
  });
});

describe('the room’s bookcase is never smaller than the one its shadow was baked from (#620)', () => {
  let caster: Readonly<Record<string, unknown>>;
  beforeEach(() => {
    caster = readRoomData(committedEmpties()).slots.slot_bookcase?.extras ?? {};
  });

  it('stands at the baked caster’s height, however small the library', () => {
    expect(caster.caster_rows).toBe(ROOM_MIN_ROWS);
    expect(ROOM_MIN_ROWS * SHELF.rowHeight).toBeCloseTo(Number(caster.caster_height), 9);
    expect(mainRowCount(0, true) * SHELF.rowHeight).toBeGreaterThanOrEqual(
      Number(caster.caster_height),
    );
  });

  it('is as wide and as deep as the baked caster', () => {
    expect(SHELF.width + SHELF.sideThickness * 2).toBeCloseTo(Number(caster.caster_width), 9);
    expect(SHELF.depth).toBeCloseTo(Number(caster.caster_depth), 9);
  });

  it('gives the walk the case’s own space to stop at, centred on its slot (#620)', () => {
    const slot = readRoomData(committedEmpties()).slots.slot_bookcase;
    const space = bookcaseBox(slot, ROOM_MIN_ROWS * SHELF.rowHeight, 0);
    expect(space?.max[2]).toBeCloseTo(SHELF.depth / 2, 9);
    expect(space?.min[2]).toBeCloseTo(-SHELF.depth / 2, 9);
    expect(space?.max[0]).toBeCloseTo((SHELF.width + SHELF.sideThickness * 2) / 2, 9);
    expect(bookcaseBox(undefined, 4, 0.3)).toBeUndefined();
  });

  it('keeps that space round a case that stands anywhere, with the margin outside it', () => {
    const extras = { caster_width: 4, caster_depth: 2 };
    expect(bookcaseBox({ position: [10, 1, 20], rotationY: 0, extras }, 6, 0.5)).toEqual({
      min: [7.5, 1, 18.5],
      max: [12.5, 7.5, 21.5],
    });
  });

  it.each([
    { caster_depth: 2 },
    { caster_width: 4 },
    { caster_width: 'wide', caster_depth: 2 },
    { caster_width: 0, caster_depth: 2 },
    { caster_width: 4, caster_depth: 0 },
    { caster_width: -4, caster_depth: 2 },
    { caster_width: 4, caster_depth: -2 },
  ])('keeps none for a slot that says %j, rather than a box of no numbers', (extras) => {
    expect(bookcaseBox({ position: [0, 0, 0], rotationY: 0, extras }, 6, 0.5)).toBeUndefined();
  });

  it('still grows past the minimum with the library, one empty shelf ahead', () => {
    expect(mainRowCount(3, true)).toBe(4);
    expect(mainRowCount(6, true)).toBe(7);
  });

  it('keeps the plain shelf’s two-row minimum outside a room', () => {
    expect(mainRowCount(0, false)).toBe(2);
    expect(mainRowCount(6, false)).toBe(7);
  });
});

describe('pullIn (#620)', () => {
  const target: Vec3 = [2.334, 1.504, 1.335];
  /** `distance` from the target, `angle` about the vertical (0 faces the front wall), 3 up. */
  const away = (angle: number, distance: number): Vec3 => [
    target[0] + Math.sin(angle) * distance,
    target[1] + 3,
    target[2] + Math.cos(angle) * distance,
  ];
  const turnOf = (p: Vec3): number => Math.atan2(p[0] - target[0], p[2] - target[2]);
  const reach = (p: Vec3): number =>
    Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]);

  it('leaves a point inside the box where it is', () => {
    expect(pullIn(closed, target, [0, 5, 10])).toEqual([0, 5, 10]);
  });

  it('brings a point past a face in along the line to the target, onto the face', () => {
    const [x, y, z] = pullIn(closed, target, [2.334, 1.504 + 4, 1.335 + 30]);
    expect(z).toBeCloseTo(12.452, 9);
    expect(x).toBeCloseTo(2.334, 9);
    expect((y - target[1]) / (z - target[2])).toBeCloseTo(4 / 30, 9);
  });

  it('keeps the camera turning where it is turned: every step of a drag moves the view', () => {
    // a wish of 20 from the target, swung right round: the front wall, a side wall, the back wall
    const steps = Array.from({ length: 72 }, (_, i) => (((i + 0.5) / 72) * 2 - 1) * Math.PI);
    const stood = steps.map((angle) => pullIn(closed, target, away(angle, 20)));
    stood.forEach((p, i) => {
      expect(contains(closed, p)).toBe(true);
      expect(turnOf(p)).toBeCloseTo(steps[i] ?? NaN, 9);
    });
    for (let i = 1; i < stood.length; i += 1) expect(stood[i]).not.toEqual(stood[i - 1]);
  });

  it('comes in toward a close wall and goes back out as the view turns away from it', () => {
    expect(reach(pullIn(closed, target, away(Math.PI, 20)))).toBeLessThan(
      reach(pullIn(closed, target, away(0, 20))),
    );
  });

  it('holds the near limit where a face is close to the target, and stays in the box', () => {
    // the target 0.5 in front of the back face, the wish mostly along x and a little behind it:
    // without a near limit the line meets the back face 1.1 from the target
    const close: Vec3 = [2, 5, 0.3];
    const wish: Vec3 = [-18, 5, -9.7];
    const dist = (p: Vec3): number => Math.hypot(p[0] - close[0], p[1] - close[1], p[2] - close[2]);
    const without = pullIn(closed, close, wish);
    const held = pullIn(closed, close, wish, 1.5);
    expect(dist(without)).toBeCloseTo(1.118, 3);
    expect(dist(held)).toBeGreaterThan(dist(without) + 0.2);
    // 1.5 along the line, and then the box
    const along = 1.5 / dist(wish);
    expect(held[0]).toBeCloseTo(close[0] + (wish[0] - close[0]) * along, 9);
    expect(held[2]).toBe(closed.min[2]);
    expect(contains(closed, held)).toBe(true);
  });

  it('stands against the nearest face when the target itself is outside the box', () => {
    expect(pullIn(closed, [50, 1, 1], [60, 1, 1])).toEqual(clampInto(closed, [60, 1, 1]));
  });
});

describe('frameRoom', () => {
  it('stands on the owner’s line of sight, at the distance the window needs', () => {
    const wide = frameRoom(16 / 9, view, box);
    const [tx, ty, tz] = view.target;
    const [px, py, pz] = view.position;
    const base = Math.hypot(px - tx, py - ty, pz - tz);
    // along the line from the target through view_open, however far
    const k = wide.distance / base;
    expect(wide.position.y).toBeCloseTo(ty + (py - ty) * k, 6);
    expect(vec(wide.target)).toEqual(view.target);
  });

  it('stands nearer through a wider lens, and shows the same height of room', () => {
    const wide: RoomView = { ...view, fov: 60 };
    const shown = (v: RoomView): number =>
      2 * frameRoom(16 / 9, v, box).distance * Math.tan((v.fov / 2) * (Math.PI / 180));
    expect(frameRoom(16 / 9, wide, box).distance).toBeLessThan(
      frameRoom(16 / 9, view, box).distance,
    );
    expect(shown(wide)).toBeCloseTo(shown(view), 9);
  });

  it.each([0.46, 0.99, 1.5, 16 / 9, 3])(
    'shows all of the framed view, and no more than it needs, at a window of %d',
    (aspect) => {
      const { distance } = frameRoom(aspect, view, box);
      const tall = 2 * distance * Math.tan((view.fov / 2) * (Math.PI / 180));
      const wide = tall * Math.max(aspect, view.aspect);
      expect(tall).toBeGreaterThanOrEqual(view.height - 1e-9);
      expect(wide).toBeGreaterThanOrEqual(view.span - 1e-9);
      expect(Math.min(tall / view.height, wide / view.span)).toBeCloseTo(1, 9);
    },
  );

  it('comes in on a wide window, until the room fills its height', () => {
    const square = frameRoom(0.99, view, box);
    const wide = frameRoom(16 / 9, view, box);
    expect(wide.distance).toBeLessThan(square.distance);
  });

  it('opens an upright window as the one the view was framed in: no backing off', () => {
    const framed = frameRoom(view.aspect, view, box);
    const phone = frameRoom(0.46, view, box);
    expect(phone.distance).toBe(framed.distance);
    expect(phone.position).toEqual(framed.position);
  });

  it('keeps the camera inside the box at every window', () => {
    for (const aspect of [0.3, 0.46, 0.99, 1.5, 16 / 9, 3]) {
      const position = vec(frameRoom(aspect, view, closed).position);
      expect(clampInto(closed, position)).toEqual(position);
    }
  });

  it('comes in along the owner’s line of sight when the box cannot hold it farther out (#620)', () => {
    const [tx, ty, tz] = view.target;
    const [dx, dy, dz] = [view.position[0] - tx, view.position[1] - ty, view.position[2] - tz];
    for (const aspect of [0.3, 0.46, 0.99]) {
      const [x, y, z] = vec(frameRoom(aspect, view, closed).position);
      const k = (z - tz) / dz;
      expect(z).toBeLessThanOrEqual(12.452);
      expect(x - tx).toBeCloseTo(dx * k, 9);
      expect(y - ty).toBeCloseTo(dy * k, 9);
    }
  });

  describe('in a room that names a narrow_fov', () => {
    const opening: RoomView = { ...view, narrowFov: 90 };
    const base = Math.hypot(5.267 + 2.334, 4.306 - 1.504, 14.331 - 1.335);

    it('opens the lens on a narrow window until the span fits, and stands no farther than view_open', () => {
      const phone = frameRoom(0.46, opening, box);
      expect(phone.distance).toBeCloseTo(base, 9);
      expect(phone.fov).toBeGreaterThan(FOV);
      const shown = 2 * phone.distance * Math.tan((phone.fov / 2) * (Math.PI / 180)) * 0.46;
      expect(shown).toBeCloseTo(opening.span, 9);
    });

    it('opens it no wider than narrow_fov, however narrow the window', () => {
      expect(frameRoom(0.1, opening, box).fov).toBeCloseTo(90, 9);
    });

    it('leaves a window that has room for the span as it was', () => {
      expect(frameRoom(16 / 9, opening, box)).toEqual(frameRoom(16 / 9, view, box));
    });

    it('looks toward narrow_target as the lens opens, from the same place and with no jump', () => {
      const [x, y, z] = view.target;
      const tilted: RoomView = { ...opening, narrowTarget: [x, y + 1, z] };
      const at = (aspect: number) => frameRoom(aspect, tilted, box);
      expect(at(16 / 9)).toEqual(frameRoom(16 / 9, view, box));
      expect(at(0.1).target.y).toBeCloseTo(y + 1, 9);
      vec(at(0.46).position).forEach((v, i) => expect(v).toBeCloseTo(view.position[i]!, 9));
      // the window where the lens begins to open: the span just fits from view_open
      const begins = view.span / (2 * base * Math.tan((FOV / 2) * (Math.PI / 180)));
      expect(at(begins * 0.999).target.y).toBeGreaterThan(y);
      expect(at(begins * 0.999).target.y).toBeCloseTo(y, 2);
      expect(at(begins * 1.001).target.y).toBe(y);
    });

    it('never opens it in a room that names none', () => {
      expect(frameRoom(0.46, view, box).fov).toBe(FOV);
      // framed wider than its own stand shows, by as little as a rounding
      expect(frameRoom(0.46, { ...view, span: 30 }, box).fov).toBe(FOV);
    });
  });

  it('lets zoom out as far as the farthest corner of the box', () => {
    const { maxDistance } = frameRoom(16 / 9, view, box);
    expect(maxDistance).toBeCloseTo(Math.hypot(-7.4 - 2.334, 10.5 - 1.504, 18 - 1.335), 5);
  });
});

describe('lightsPatch', () => {
  let lights: RoomLights;
  beforeEach(() => {
    lights = readRoomData(committedEmpties()).lights;
  });

  it('puts the room’s lights into the settings the panel shows', () => {
    const settings = resolveSettings(lightsPatch(lights, 0x0d0b09));
    expect(settings.scene.background).toBe(0x0d0b09);
    expect(settings.lighting.key.colour).toBe(0xffc890);
    expect(settings.lighting.key.intensity).toBe(2.3);
    expect(settings.lighting.key.position.y).toEqual({ ofHeight: 0.5, plus: 4.6 });
    expect(settings.lighting.ambient.intensity).toBe(0.28);
    expect(settings.lighting.lamp.distance).toBe(18);
    expect(settings.lighting.fill).toMatchObject({
      colour: lights.fill.colour,
      intensity: lights.fill.intensity,
    });
  });

  it('gives a lamp the reach it names, and leaves one that names none the shelf’s own', () => {
    const named = { ...lights.fill, distance: 7, decay: 1.25 };
    expect(resolveSettings(lightsPatch({ ...lights, lamp: named }, 0)).lighting.lamp).toMatchObject(
      { distance: 7, decay: 1.25 },
    );
    const lamp = { ...lights.fill, distance: undefined, decay: undefined };
    const { lighting } = resolveSettings(lightsPatch({ ...lights, lamp }, 0));
    expect(lighting.lamp.distance).toBe(DEFAULT_SETTINGS.lighting.lamp.distance);
    expect(lighting.lamp.decay).toBe(DEFAULT_SETTINGS.lighting.lamp.decay);
  });

  it('puts the shelf’s own lamp out in a room that has none', () => {
    const settings = resolveSettings(lightsPatch({ ...lights, lamp: undefined }, 0));
    expect(settings.lighting.lamp.intensity).toBe(0);
  });
});
