import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_MIN_ROWS, SHELF } from './bookcase.ts';
import { FOV } from './framing.ts';
import { bookcaseBox, type Box, frameRoom, type Vec3 } from './room-data.ts';
import { roomEntry, roomGlbUrl, roomsListed } from './room-mode.ts';
import { BOOKCASE_STANDOFF } from './room-walk.ts';
import { createRoomOrbit } from './room-orbit.ts';

const box: Box = { min: [-7.4, 0.5, -0.2], max: [9.4, 10.5, 12.452] };
/** How far past the box the camera may go (ADR-0192). */
const OUT = 50;

type Handler = (event: unknown) => void;

/** The part of a canvas `OrbitControls` and the walk listen on: events go to every listener, as a browser sends them. */
function fakeTarget(): {
  target: Pick<HTMLElement, 'addEventListener' | 'removeEventListener'>;
  send: (type: string, event: Record<string, unknown>) => { prevented: boolean };
} {
  const listeners = new Map<string, Handler[]>();
  return {
    target: {
      addEventListener(type: string, handler: Handler): void {
        listeners.set(type, [...(listeners.get(type) ?? []), handler]);
      },
      removeEventListener(type: string, handler: Handler): void {
        listeners.set(
          type,
          (listeners.get(type) ?? []).filter((h) => h !== handler),
        );
      },
    },
    send(type, event) {
      let prevented = false;
      const at = { clientX: 640, clientY: 400, ...event };
      const full = {
        button: 0,
        ...at,
        pageX: at.clientX,
        pageY: at.clientY,
        preventDefault: () => {
          prevented = true;
        },
      };
      for (const handler of listeners.get(type) ?? []) handler(full);
      return { prevented };
    },
  };
}

function fakeCanvas(): { element: HTMLElement; send: ReturnType<typeof fakeTarget>['send'] } {
  const { target, send } = fakeTarget();
  const element = {
    ...target,
    style: {},
    clientWidth: 1280,
    clientHeight: 800,
    ownerDocument: target,
    getRootNode: () => target,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 800 }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
  } as unknown as HTMLElement;
  return { element, send };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

interface Options {
  keepOut?: readonly Box[];
  /** What the centre pick finds ahead. */
  hit?: number | undefined;
  /** Set up `controls` as the page leaves it before the room is entered. */
  before?: (controls: OrbitControls) => void;
}

function room(
  camera: [number, number, number],
  target: [number, number, number],
  { keepOut = [], hit = 6, before }: Options = {},
) {
  const canvas = fakeCanvas();
  const keyboard = fakeTarget();
  vi.stubGlobal('window', keyboard.target);
  const view = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 100);
  view.position.set(...camera);
  const controls = new OrbitControls(view, canvas.element);
  controls.enableDamping = true;
  controls.minDistance = 1.5;
  controls.maxDistance = 30;
  controls.target.set(...target);
  before?.(controls);
  controls.update();
  const clock = { t: 0 };
  /** Picks by the phase the test says it is in. */
  const picks: { phase: string; by: Map<string, number>; hit: number | undefined } = {
    phase: 'enter',
    by: new Map<string, number>(),
    hit,
  };
  const pick = (): number | undefined => {
    picks.by.set(picks.phase, (picks.by.get(picks.phase) ?? 0) + 1);
    return picks.hit;
  };
  const orbit = createRoomOrbit(view, controls, pick, { now: () => clock.t });
  orbit.enter(box, keepOut);
  orbit.attach(canvas.element);
  const frames = (n: number, ms = 16): void => {
    for (let i = 0; i < n; i += 1) {
      clock.t += ms;
      orbit.step();
    }
  };
  const phase = (name: string): void => {
    picks.phase = name;
  };
  const counted = (name: string): number => picks.by.get(name) ?? 0;
  /** What the centre pick finds from now on. */
  const seeing = (ahead: number | undefined): void => {
    picks.hit = ahead;
  };
  const key = (
    type: 'keydown' | 'keyup',
    code: string,
    event: Record<string, unknown> = {},
  ): { prevented: boolean } => keyboard.send(type, { code, target: { tagName: 'BODY' }, ...event });
  const blur = (): void => {
    keyboard.send('blur', {});
  };
  return { ...canvas, view, controls, orbit, frames, clock, phase, counted, seeing, key, blur };
}

type Room = ReturnType<typeof room>;

const mouse = { pointerType: 'mouse', pointerId: 1, button: 0, buttons: 1 };
const touch = { pointerType: 'touch' };
const at = (r: Room): number[] => [r.view.position.x, r.view.position.y, r.view.position.z];
const turn = (r: Room, dx = 150): void => {
  r.send('pointerdown', { ...mouse, clientX: 640, clientY: 400 });
  r.send('pointermove', { ...mouse, clientX: 640 + dx, clientY: 400 });
  r.send('pointerup', { ...mouse, clientX: 640 + dx, clientY: 400, buttons: 0 });
  r.frames(60);
};
/** A shift-drag: a pan, `dx` and `dy` pixels. */
const pan = (r: Room, dx: number, dy: number): void => {
  const shifted = { ...mouse, shiftKey: true };
  r.send('pointerdown', { ...shifted, clientX: 640, clientY: 400 });
  r.send('pointermove', { ...shifted, clientX: 640 + dx, clientY: 400 + dy });
  r.send('pointerup', { ...shifted, clientX: 640 + dx, clientY: 400 + dy, buttons: 0 });
  r.frames(30);
};
const wheel = (r: Room, notches: number): void => {
  r.send('wheel', { deltaY: -100 * notches, deltaMode: 0 });
  r.frames(30);
};
/** Two fingers down, then the second moves `by` pixels in `steps` moves, `ms` apart. */
const pinch = (r: Room, by: number, steps = 1, ms = 16): void => {
  r.send('pointerdown', { ...touch, pointerId: 1, clientX: 400, clientY: 400 });
  r.send('pointerdown', { ...touch, pointerId: 2, clientX: 500, clientY: 400 });
  r.phase('pinch');
  for (let i = 1; i <= steps; i += 1) {
    r.send('pointermove', {
      ...touch,
      pointerId: 2,
      clientX: 500 + (by * i) / steps,
      clientY: 400,
    });
    r.frames(1, ms);
  }
};
const lift = (r: Room): void => {
  r.send('pointerup', { ...touch, pointerId: 1, buttons: 0 });
  r.send('pointerup', { ...touch, pointerId: 2, buttons: 0 });
};

describe('the camera in a room (#637)', () => {
  it('the opening view does not move when the anchor is placed', () => {
    const { position, target } = frameRoom(
      1.6,
      {
        position: [-3.9, 3.8, 11],
        target: [2.334, 1.504, 1.335],
        aspect: 1.6,
        height: 6,
        span: 12,
        fov: FOV,
      },
      box,
    );
    const r = room([position.x, position.y, position.z], [target.x, target.y, target.z], {
      hit: 5,
    });
    r.frames(1);
    const opened = new THREE.Vector3(position.x, position.y, position.z);
    expect(r.view.position.distanceTo(opened)).toBeLessThan(1e-9);
    const sight = new THREE.Vector3(
      target.x - position.x,
      target.y - position.y,
      target.z - position.z,
    ).normalize();
    expect(r.view.getWorldDirection(new THREE.Vector3()).distanceTo(sight)).toBeLessThan(1e-9);
    // and the anchor is where the pick said, along that line
    expect(r.view.position.distanceTo(r.controls.target)).toBeCloseTo(5, 9);
  });

  it('the anchor is placed at the times ADR-0192 gives and at no other', () => {
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    expect(r.counted('enter')).toBe(1);

    r.phase('turn alone');
    turn(r);
    turn(r, -80);
    expect(r.counted('turn alone')).toBe(0);

    // a wheel walk, then the first turn places it, and the second does not
    r.phase('walk');
    wheel(r, 2);
    r.phase('after the wheel');
    turn(r);
    turn(r);
    expect(r.counted('after the wheel')).toBe(1);

    // a pinch: the second finger landing is a pan's start and places it; the first turn after places it again
    pinch(r, 60, 3);
    lift(r);
    r.phase('after the pinch');
    turn(r);
    turn(r);
    expect(r.counted('after the pinch')).toBe(1);

    // the second finger landing is a pan's start and places the anchor, the first finger does not
    r.phase('fingers');
    r.send('pointerdown', { ...touch, pointerId: 1, clientX: 400, clientY: 400 });
    expect(r.counted('fingers')).toBe(0);
    r.send('pointerdown', { ...touch, pointerId: 2, clientX: 500, clientY: 400 });
    expect(r.counted('fingers')).toBe(1);
    lift(r);

    // a pan places it once at its start, however long it runs, and once again at the first turn
    r.phase('pan');
    pan(r, 100, 0);
    expect(r.counted('pan')).toBe(1);
    r.phase('after the pan');
    turn(r);
    turn(r);
    expect(r.counted('after the pan')).toBe(1);

    // a Q turn after a W walk places it once, and keeps it while it lasts
    r.phase('walk keys');
    r.key('keydown', 'KeyW');
    r.frames(5);
    r.key('keyup', 'KeyW');
    r.phase('q turn');
    r.key('keydown', 'KeyQ');
    r.frames(10);
    r.key('keyup', 'KeyQ');
    r.key('keydown', 'KeyQ');
    r.frames(10);
    r.key('keyup', 'KeyQ');
    expect(r.counted('q turn')).toBe(1);

    // the camera framed anew, and a held book giving it back, each place it once
    r.phase('forget');
    r.orbit.forget();
    r.frames(3);
    expect(r.counted('forget')).toBe(1);
    r.phase('hold');
    r.orbit.hold();
    r.frames(3);
    expect(r.counted('hold')).toBe(1);
  });

  it('a right drag with Shift turns in OrbitControls, so it does not place the anchor as a pan does', () => {
    // CodeRabbit finding on room-orbit.ts: with Shift held, OrbitControls turns on the right button
    // and pans on the left, so classing every right-button drag as a pan repicked the anchor
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    r.phase('shift right');
    r.send('pointerdown', { ...mouse, button: 2, buttons: 2, shiftKey: true });
    expect(r.counted('shift right')).toBe(0);
    r.send('pointerup', { ...mouse, button: 2, buttons: 0, shiftKey: true });
    // the unmodified right button still pans, and so places it
    r.send('pointerdown', { ...mouse, button: 2, buttons: 2 });
    expect(r.counted('shift right')).toBe(1);
  });

  it('the finger left after a pan or a pinch turns on a fresh anchor, with the turn rule and not the pan rule', () => {
    // CodeRabbit finding on room-orbit.ts: lifting one of two fingers makes OrbitControls turn with the
    // other without a new pointerdown, so `panning` stayed set and the turn kept the old anchor
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    pinch(r, 60, 3);
    r.send('pointerup', { ...touch, pointerId: 1, buttons: 0 });
    r.phase('one finger left');
    r.send('pointermove', { ...touch, pointerId: 2, clientX: 600, clientY: 400 });
    r.frames(1);
    expect(r.counted('one finger left')).toBe(1);
    r.send('pointermove', { ...touch, pointerId: 2, clientX: 640, clientY: 400 });
    r.frames(1);
    expect(r.counted('one finger left')).toBe(1);
  });

  it('the pan rate for a close hit is set when the pan starts, before its first move can reach OrbitControls', () => {
    // CodeRabbit finding on room-orbit.ts: the rate was written once a frame, so a move in the frame the
    // pan began in ran at the rate of the anchor the pan replaced
    const r = room([1, 5, 8], [1, 5, 2]);
    r.frames(2);
    expect(r.controls.panSpeed).toBeCloseTo(1, 6);
    r.seeing(0.5);
    r.send('pointerdown', { ...mouse, shiftKey: true, clientX: 640, clientY: 400 });
    expect(r.controls.panSpeed).toBeCloseTo(4, 6);
  });

  it('a pinch raycasts at most once per 100 ms', () => {
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    r.clock.t = 1000;
    pinch(r, 30, 3, 0);
    // the three steps stand at the same instant: one pick; then 50 ms on is still the same
    expect(r.counted('pinch')).toBe(1);
    r.clock.t = 1050;
    r.send('pointermove', { ...touch, pointerId: 2, clientX: 540, clientY: 400 });
    expect(r.counted('pinch')).toBe(1);
    r.clock.t = 1150;
    r.send('pointermove', { ...touch, pointerId: 2, clientX: 550, clientY: 400 });
    expect(r.counted('pinch')).toBe(2);
  });

  it('a two-finger move that keeps spread constant does not raycast during pointermove', () => {
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    r.clock.t = 1000;
    r.send('pointerdown', { ...touch, pointerId: 1, clientX: 400, clientY: 400 });
    r.send('pointerdown', { ...touch, pointerId: 2, clientX: 450, clientY: 400 });
    r.phase('constant spread');
    // Pythagorean offsets alternate both fingers while keeping Math.hypot(...) === 50 exactly.
    const moves: readonly [1 | 2, number, number][] = [
      [2, 430, 440],
      [1, 400, 480],
      [2, 440, 450],
      [1, 410, 410],
    ];
    for (const [pointerId, x, y] of moves) {
      r.clock.t += 120;
      r.send('pointermove', { ...touch, pointerId, clientX: x, clientY: y });
      r.frames(1, 0);
    }
    expect(r.counted('constant spread')).toBe(0);
  });

  it('the 100 ms pinch cooldown starts after pickAhead finishes, not before', () => {
    const canvas = fakeCanvas();
    const keyboard = fakeTarget();
    vi.stubGlobal('window', keyboard.target);
    const view = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 100);
    view.position.set(1, 5, 8);
    const controls = new OrbitControls(view, canvas.element);
    controls.target.set(1, 5, 5);
    controls.update();
    const clock = { t: 1000 };
    let phase = 'enter';
    let pinchPicks = 0;
    const pick = (): number | undefined => {
      if (phase === 'pinch') {
        pinchPicks += 1;
        // Simulate a slow 150 ms CPU raycast (> PICK_EVERY_MS = 100).
        clock.t += 150;
      }
      return 6;
    };
    const orbit = createRoomOrbit(view, controls, pick, { now: () => clock.t });
    orbit.enter(box, []);
    orbit.attach(canvas.element);
    orbit.step();

    canvas.send('pointerdown', { ...touch, pointerId: 1, clientX: 400, clientY: 400 });
    canvas.send('pointerdown', { ...touch, pointerId: 2, clientX: 500, clientY: 400 });
    phase = 'pinch';
    canvas.send('pointermove', { ...touch, pointerId: 2, clientX: 520, clientY: 400 });
    expect(pinchPicks).toBe(1);
    expect(clock.t).toBe(1150);

    // 99 ms after the slow pick completed (249 ms after it started): must still be throttled.
    clock.t += 99;
    canvas.send('pointermove', { ...touch, pointerId: 2, clientX: 540, clientY: 400 });
    expect(pinchPicks).toBe(1);

    // At 100 ms after completion: picks again.
    clock.t += 1;
    canvas.send('pointermove', { ...touch, pointerId: 2, clientX: 560, clientY: 400 });
    expect(pinchPicks).toBe(2);
  });

  it('a framing that sets maxDistance after enter does not snap a panned camera in', () => {
    // the pan places the anchor 8 ahead, and the page's framing then says no farther than 3
    const r = room([1, 5, 12], [1, 5, 4], { hit: 8 });
    r.frames(2);
    // `frameCamera` sets this after `enter`, and OrbitControls clamps to it every frame
    r.controls.maxDistance = 3;
    // the pan comes before the next step (a CodeRabbit finding on this test): OrbitControls
    // updates inside the pointermove, so the limits must already be put back by then
    pan(r, 100, 0);
    r.frames(10);
    expect(r.view.position.distanceTo(r.controls.target)).toBeGreaterThan(7.9);
    // the distance alone would also hold for a camera snapped in and turned back out: it went sideways by
    // the pan and no nearer. OrbitControls pans 2 * distance * tan(fov / 2) * dx / clientHeight, the content
    // following the pointer, and damping has played out all but 0.95 ** 41 of it
    const full = (2 * 8 * Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * 100) / 800;
    const shifted = 1 - r.view.position.x;
    expect(shifted).toBeGreaterThan(full * 0.95 * (1 - 0.95 ** 40));
    expect(shifted).toBeLessThan(full * 1.001);
    expect(r.view.position.z).toBeCloseTo(12, 9);
    expect(r.view.position.y).toBeCloseTo(5, 9);
  });
});

/** The main bookcase's space in every listed room, as the page hands it to the walk. */
const bookcases = roomsListed().map(({ id }): [string, Box] => {
  const file = readFileSync(
    new URL(`../../public${roomGlbUrl(id, roomEntry(id))}`, import.meta.url),
  );
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as {
    nodes: { name?: string; translation?: Vec3; extras?: Record<string, unknown> }[];
  };
  const node = json.nodes.find(({ name }) => name === 'slot_bookcase');
  const slot = {
    position: node?.translation ?? ([0, 0, 0] as const),
    rotationY: 0,
    quaternion: [0, 0, 0, 1] as const,
    extras: node?.extras ?? {},
  };
  const space = bookcaseBox(slot, ROOM_MIN_ROWS * SHELF.rowHeight, BOOKCASE_STANDOFF);
  if (space === undefined) throw new Error(`${id} has no bookcase to stop at`);
  return [id, space];
});

/** Whether the straight way from `a` to `b` goes through `space`, by more than a face's thickness. */
const goesThrough = (space: Box, a: readonly number[], b: readonly number[]): boolean => {
  let enter = 0;
  let leave = 1;
  for (const axis of [0, 1, 2] as const) {
    const first = space.min[axis] + 1e-6;
    const last = space.max[axis] - 1e-6;
    const d = b[axis]! - a[axis]!;
    if (d === 0) {
      if (a[axis]! <= first || a[axis]! >= last) return false;
      continue;
    }
    const [t1, t2] = [(first - a[axis]!) / d, (last - a[axis]!) / d];
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
  }
  return enter < leave;
};

describe('the camera stays within bounds (#637)', () => {
  const faces: [string, 0 | 1 | 2, 1 | -1][] = [
    ['east', 0, 1],
    ['west', 0, -1],
    ['up', 1, 1],
    ['down', 1, -1],
    ['north', 2, 1],
    ['south', 2, -1],
  ];
  const limit = (axis: 0 | 1 | 2, sign: 1 | -1): number =>
    sign > 0 ? box.max[axis] + OUT : box.min[axis] - OUT;

  for (const [name, axis, sign] of faces) {
    it(`a walk toward the ${name} face stops ${String(OUT)} units past it`, () => {
      const ahead: [number, number, number] = [1, 5, 6];
      ahead[axis] += sign * 6;
      const r = room([1, 5, 6], ahead);
      r.frames(2);
      for (let i = 0; i < 70; i += 1) wheel(r, 3);
      expect(at(r)[axis]).toBeCloseTo(limit(axis, sign), 6);
      expect(sign * (at(r)[axis]! - limit(axis, sign))).toBeLessThanOrEqual(1e-9);
    });
  }

  it('a pan toward the east and west faces stops 50 past them', () => {
    // looking along -z, screen right is +x; the content follows the pointer, so a left drag moves the camera right
    for (const sign of [1, -1] as const) {
      const r = room([1, 5, 6], [1, 5, 0]);
      r.frames(2);
      for (let i = 0; i < 60; i += 1) pan(r, -600 * sign, 0);
      expect(r.view.position.x).toBeCloseTo(limit(0, sign), 6);
    }
  });

  it('a pan up and down stops 50 past the ceiling and the floor', () => {
    for (const sign of [1, -1] as const) {
      const r = room([1, 5, 6], [1, 5, 0]);
      r.frames(2);
      // a drag down is the camera up
      for (let i = 0; i < 60; i += 1) pan(r, 0, 600 * sign);
      expect(r.view.position.y).toBeCloseTo(limit(1, sign), 6);
    }
  });

  it('Space held past the ceiling and C held past the floor stop 50 past them', () => {
    const up = room([1, 5, 6], [1, 5, 0]);
    up.key('keydown', 'Space');
    up.frames(140, 100);
    expect(up.view.position.y).toBeCloseTo(limit(1, 1), 6);
    const down = room([1, 5, 6], [1, 5, 0]);
    down.key('keydown', 'KeyC');
    down.frames(140, 100);
    expect(down.view.position.y).toBeCloseTo(limit(1, -1), 6);
  });

  describe('and the main bookcase', () => {
    const shelves: Box = { min: [-2, 0.5, 2], max: [4, 10, 3.2] };
    const inside = (r: Room): boolean =>
      [0, 1, 2].every((a) => at(r)[a]! > shelves.min[a]! && at(r)[a]! < shelves.max[a]!);

    it('a walk at it stops at its face, however many notches', () => {
      const r = room([1, 5, 8], [1, 5, 4], { keepOut: [shelves] });
      r.frames(2);
      for (let i = 0; i < 30; i += 1) {
        wheel(r, 3);
        expect(inside(r)).toBe(false);
      }
      expect(r.view.position.z).toBeCloseTo(shelves.max[2], 6);
    });

    it('a pinch step longer than the keep-out is thick stops at its near face, not behind it', () => {
      // CodeRabbit finding on room-orbit.ts: only the end of a step was tested against the keep-out, so one
      // that landed beyond the far face was accepted. 400 px of pinch is 8 units; the case is 1.2 thick
      const r = room([1, 5, 8], [1, 5, 4], { keepOut: [shelves] });
      r.frames(2);
      pinch(r, 400);
      expect(r.view.position.z).toBeCloseTo(shelves.max[2], 6);
      expect(inside(r)).toBe(false);
      // and a second one from the face goes no farther in: a move that starts on a face is stopped by it
      lift(r);
      pinch(r, 400);
      expect(r.view.position.z).toBeCloseTo(shelves.max[2], 6);
    });

    it('a pan at it stops at its face', () => {
      // beside the case's west end, looking along -z, so screen right is +x: a drag to the left moves the
      // camera right, into the end face
      const r = room([-6, 5, 2.6], [-6, 5, -3], { keepOut: [shelves] });
      r.frames(2);
      for (let i = 0; i < 20; i += 1) {
        pan(r, -100, 0);
        expect(inside(r)).toBe(false);
      }
      expect(r.view.position.x).toBeCloseTo(shelves.min[0], 6);
    });

    /** The camera at `from`, looking along `along` (a unit vector) with what it sees `hit` ahead. */
    const looking = (from: Vec3, along: Vec3, hit = 6, settle = 2): Room => {
      const target: [number, number, number] = [
        from[0] + along[0] * hit,
        from[1] + along[1] * hit,
        from[2] + along[2] * hit,
      ];
      const r = room([...from], target, { keepOut: [shelves], hit });
      r.frames(settle);
      return r;
    };
    const expectLooking = (r: Room, along: Vec3): void => {
      const seen = r.view.getWorldDirection(new THREE.Vector3());
      expect(seen.distanceTo(new THREE.Vector3(...along))).toBeLessThan(1e-6);
    };

    it('a camera that finds itself inside it comes out through the nearest side, looking the same way', () => {
      const middle: Vec3 = [1, 5, 2.6];
      for (const axis of [0, 1, 2] as const) {
        for (const [face, inward] of [
          [shelves.min[axis], 1],
          [shelves.max[axis], -1],
        ] as const) {
          const from: [number, number, number] = [...middle];
          from[axis] = face + inward * 0.2;
          const r = looking(from, [0, 0, -1], 6, 0);
          r.key('keydown', 'Space');
          r.frames(1);
          r.key('keyup', 'Space');
          expect(at(r)[axis]).toBeCloseTo(face, 6);
          expect(at(r).every(Number.isFinite)).toBe(true);
          expectLooking(r, [0, 0, -1]);
        }
      }
    });

    it('is as solid from its end as from its front, for a first long step and for the next', () => {
      const r = looking([-3, 5, 2.6], [1, 0, 0]);
      for (let i = 0; i < 2; i += 1) {
        pinch(r, 400);
        lift(r);
        expect(at(r)[0]).toBeCloseTo(shelves.min[0], 6);
      }
    });

    it('does not stop a walk past its end, or away from it', () => {
      for (const x of [-4, 6]) {
        const r = looking([x, 5, 8], [0, 0, -1]);
        for (let i = 0; i < 6; i += 1) wheel(r, 3);
        expect(at(r)[0]).toBeCloseTo(x, 6);
        expect(at(r)[2]).toBeCloseTo(-1, 2);
      }
      // past its corner: the step leaves the case's depth before it comes level with its end
      const corner = looking([-6, 5, 2.6], [0.6, 0, 0.8]);
      pinch(corner, 400);
      expect(at(corner)[2]).toBeGreaterThan(8.5);
      // and back from its face
      const face = looking([1, 5, 8], [0, 0, -1]);
      pinch(face, 400);
      lift(face);
      expect(at(face)[2]).toBeCloseTo(shelves.max[2], 6);
      face.key('keydown', 'KeyS');
      face.frames(5, 100);
      expect(at(face)[2]).toBeCloseTo(shelves.max[2] + 3, 6);
    });

    it('stops a slanting step where it meets it, and the view does not swing', () => {
      const r = looking([1, 8, 6], [0, -0.6, -0.8]);
      r.key('keydown', 'KeyW');
      r.frames(20, 100);
      [1, 5.9, shelves.max[2]].forEach((v, axis) => {
        expect(at(r)[axis]).toBeCloseTo(v, 6);
      });
      expectLooking(r, [0, -0.6, -0.8]);

      const side = looking([-6, 5, 5], [0.8, 0, -0.6]);
      side.key('keydown', 'KeyW');
      side.frames(20, 100);
      expect(inside(side)).toBe(false);
      expectLooking(side, [0.8, 0, -0.6]);
    });

    // rooms that stand the same bookcase are walked once
    const distinct = new Map(
      bookcases.map(([id, space]) => [JSON.stringify(space), [id, space] as const]),
    );
    for (const [id, space] of distinct.values()) {
      const middle = [0, 1, 2].map((a) => (space.min[a]! + space.max[a]!) / 2);
      const half = [0, 1, 2].map((a) => (space.max[a]! - space.min[a]!) / 2);
      /** 400 ways at it, from all round it: at its sides, its edges and its corners. */
      const ways = Array.from({ length: 400 }, (_, i) => {
        const up = 0.9 - (1.8 * (i + 0.5)) / 400;
        const round = i * Math.PI * (3 - Math.sqrt(5));
        const out = [
          Math.cos(round) * Math.sqrt(1 - up * up),
          up,
          Math.sin(round) * Math.sqrt(1 - up * up),
        ];
        // aimed at a different part of it each time, now and then exactly at a corner or an edge
        const aim = [i % 5, (i >> 2) % 5, (i >> 4) % 5].map((n) => (n - 2) / 2);
        const from = [0, 1, 2].map((a) => middle[a]! + out[a]! * (half[a]! + 3));
        const to = [0, 1, 2].map((a) => middle[a]! + aim[a]! * half[a]!);
        return { from, to } as unknown as Record<'from' | 'to', [number, number, number]>;
      });

      it(`${id}: a walk held at it from any side never gets through, at any frame rate`, () => {
        for (const ms of [16, 100]) {
          const through = ways.filter(({ from, to }) => {
            const r = room(from, to, { keepOut: [space] });
            r.frames(1, ms);
            r.key('keydown', 'KeyW');
            r.key('keydown', 'ShiftLeft');
            let was = at(r);
            for (let t = 0; t < 1600; t += ms) {
              r.frames(1, ms);
              if (goesThrough(space, was, at(r))) return true;
              was = at(r);
            }
            return false;
          });
          expect(through).toEqual([]);
        }
      });

      it(`${id}: a visitor who walked up to it can walk away again`, () => {
        for (const { from, to } of ways) {
          const r = room(from, to, { keepOut: [space] });
          r.frames(1);
          r.key('keydown', 'KeyW');
          r.frames(12, 100);
          r.key('keyup', 'KeyW');
          const stood = at(r);
          r.key('keydown', 'KeyS');
          r.frames(5, 100);
          expect(r.view.position.distanceTo(new THREE.Vector3(...stood))).toBeCloseTo(3, 5);
        }
      });

      for (const how of ['a key', 'a drag'] as const) {
        it(`${id}: turning by ${how} while walking never carries the camera through it, or holds the view still`, () => {
          // a turn may cut a corner of the space it stands off by, never reach the case
          const skin = BOOKCASE_STANDOFF / 2;
          const deep: Box = {
            min: [space.min[0] + skin, space.min[1] + skin, space.min[2] + skin],
            max: [space.max[0] - skin, space.max[1] - skin, space.max[2] - skin],
          };
          for (const [ms, hit] of [
            [16, 6],
            [33, 2],
            [100, 6],
            [100, 12],
          ] as const) {
            // every eighth way: a long walk each, and the mutation run plays this for every change
            const bad = ways
              .filter((_, i) => i % 8 === 0)
              .filter(({ from, to }) => {
                const r = room(from, to, { keepOut: [space], hit });
                // no momentum, so each frame is one move and the way it took is a straight line
                r.controls.enableDamping = false;
                r.frames(1, ms);
                let x = 640;
                if (how === 'a drag') r.send('pointerdown', { ...mouse, clientX: x, clientY: 400 });
                /** One frame after `act`: whether the camera stayed out of the case on the way. */
                const clear = (act: () => void): boolean => {
                  const was = at(r);
                  act();
                  r.frames(1, ms);
                  return !goesThrough(deep, was, at(r)) && !goesThrough(space, at(r), at(r));
                };
                const looked = new THREE.Vector3();
                const looks = new THREE.Vector3();
                for (let t = 0; t < 2400; t += ms) {
                  const walked = clear(() => r.key('keydown', 'KeyW'));
                  r.key('keyup', 'KeyW');
                  r.view.getWorldDirection(looked);
                  const turned = clear(() => {
                    if (how === 'a drag') {
                      x += ms / 2;
                      r.send('pointermove', { ...mouse, clientX: x, clientY: 400 });
                    } else r.key('keydown', 'KeyQ');
                  });
                  if (!walked || !turned) return true;
                  r.key('keyup', 'KeyQ');
                  if (r.view.getWorldDirection(looks).distanceTo(looked) < 1e-4) return true;
                }
                return false;
              });
            expect(bad).toEqual([]);
          }
        });
      }
    }

    it('a drag all the way round never puts the camera in it, on what it looks at, or farther off', () => {
      const away = 3;
      const up = 0.3;
      const r = looking(
        [1, 5 + away * up, 4.2 + away * Math.sqrt(1 - up * up)],
        [0, -up, -Math.sqrt(1 - up * up)],
        away,
      );
      const anchor = r.controls.target.clone();
      r.send('pointerdown', { ...mouse, clientX: 640, clientY: 400 });
      let cameIn = false;
      for (let x = 650; x <= 1500; x += 10) {
        r.send('pointermove', { ...mouse, clientX: x, clientY: 400 });
        r.frames(1);
        expect(inside(r)).toBe(false);
        const off = r.view.position.distanceTo(r.controls.target);
        expect(off).toBeGreaterThanOrEqual(1.5 - 1e-9);
        expect(off).toBeLessThanOrEqual(away + 1e-6);
        if (off < away - 0.1) cameIn = true;
        // well clear of the bookcase it turns about what it looks at
        if (x === 700) expect(r.controls.target.distanceTo(anchor)).toBeLessThan(1e-9);
      }
      expect(cameIn).toBe(true);
    });
  });

  it('a camera framed anew stays where it was put, however close what it looks at is', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    r.frames(5);
    r.seeing(1);
    r.view.position.set(-4, 6, 1);
    r.controls.target.set(-4, 6, 0);
    r.orbit.forget();
    r.frames(3);
    expect(r.view.position.distanceTo(new THREE.Vector3(-4, 6, 1))).toBeLessThan(1e-6);
  });

  it('a turn that would leave the outer limit slides along it and is not pulled in toward the anchor', () => {
    // standing on the limit, the anchor 20 ahead and outside it: a turn swings the camera over the
    // face, where it is held on the face and not taken along the line to the anchor
    const edge = box.max[0] + OUT;
    const r = room([edge, 5, 6], [edge + 20, 5, 6], { hit: 20 });
    r.frames(2);
    for (let i = 0; i < 6; i += 1) turn(r, 200);
    const [x, y] = at(r);
    expect(x).toBeLessThanOrEqual(edge + 1e-9);
    expect(y).toBeCloseTo(5, 6);
    // it ended on the face, and never nearer the anchor than the face itself is
    expect(x).toBeCloseTo(edge, 6);
    expect(r.view.position.distanceTo(r.controls.target)).toBeGreaterThanOrEqual(20 - 1e-6);
  });
});

describe('fingers and the wheel', () => {
  it('a pinch walks by how far the fingers moved apart, and back as they close', () => {
    // 0.02 a pixel at 6 ahead, and twice that with twice as far to go
    for (const [hit, by, walked] of [
      [6, 100, 2],
      [12, 100, 4],
      [6, -60, -1.2],
    ] as const) {
      const r = room([1, 5, 8], [1, 5, 2], { hit });
      r.frames(1);
      pinch(r, by, 2);
      expect(8 - r.view.position.z).toBeCloseTo(walked, 6);
    }
  });

  it('listens for the wheel so that it can stop the page moving under it', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    const add = vi.fn();
    r.orbit.attach({ addEventListener: add, removeEventListener: vi.fn() });
    const wheelCall = add.mock.calls.find(([type]) => type === 'wheel');
    expect(wheelCall?.[2]).toEqual({ passive: false });
  });

  it('on the plain shelf every gesture does what it does with no room at all', () => {
    const gestures = (send: Room['send'], frame: () => void): void => {
      const one = { ...touch, pointerId: 1 };
      const two = { ...touch, pointerId: 2 };
      for (const shiftKey of [false, true, false]) {
        send('pointerdown', { ...mouse, shiftKey });
        send('pointermove', { ...mouse, shiftKey, clientX: 700, clientY: 420 });
        frame();
        send('pointerup', { ...mouse, shiftKey, clientX: 700, clientY: 420, buttons: 0 });
      }
      send('pointerdown', { ...one, clientX: 400 });
      send('pointerdown', { ...two, clientX: 500 });
      send('pointermove', { ...two, clientX: 560 });
      frame();
      send('pointerup', { ...two, clientX: 560, buttons: 0 });
      send('pointermove', { ...one, clientX: 420 });
      frame();
      send('pointerup', { ...one, clientX: 420, buttons: 0 });
      // a finger put down again after a pan
      send('pointerdown', { ...one, clientX: 400 });
      send('pointermove', { ...one, clientX: 430 });
      frame();
      send('pointerup', { ...one, clientX: 430, buttons: 0 });
    };
    const r = room([1, 5, 8], [1, 5, 2]);
    r.orbit.leave();
    r.phase('shelf');
    gestures(r.send, () => {
      r.frames(1);
    });

    const plain = fakeCanvas();
    const view = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 100);
    view.position.set(1, 5, 8);
    const controls = new OrbitControls(view, plain.element);
    controls.enableDamping = true;
    controls.minDistance = 1.5;
    controls.maxDistance = 30;
    controls.target.set(1, 5, 2);
    controls.update();
    gestures(plain.send, () => {
      controls.update();
    });

    expect(r.view.position.distanceTo(view.position)).toBeLessThan(1e-9);
    expect(r.controls.target.distanceTo(controls.target)).toBeLessThan(1e-9);
    expect([r.controls.minDistance, r.controls.maxDistance, r.controls.panSpeed]).toEqual([
      1.5, 30, 1,
    ]);
    expect(r.counted('shelf')).toBe(0);
  });
});

describe('a turn held on the outer limit (#637)', () => {
  it('a turn in place from the limit does not leave the box when OrbitControls has already swung the camera out', () => {
    // CodeRabbit finding on room-orbit.ts: OrbitControls moves the camera inside its pointermove, before
    // the step runs, so the position the turn in place went back to was already past the limit. The
    // anchor is 1 ahead (under TURN_IN_PLACE), so the turn swings the camera 1 unit about it: east or west
    const edge = box.max[0] + OUT;
    for (const dx of [150, -150]) {
      const r = room([edge, 5, 6], [edge, 5, 7], { hit: 1 });
      r.frames(2);
      turn(r, dx);
      expect(r.view.position.x).toBeLessThanOrEqual(edge + 1e-9);
    }
  });

  it('after a turn slides the camera along the limit it still looks at the anchor', () => {
    // CodeRabbit finding on room-orbit.ts: confineTurn moved the camera after OrbitControls had pointed
    // it at the anchor, so the centre of the screen and the line to the anchor disagreed until the next update
    const edge = box.max[0] + OUT;
    const r = room([edge, 5, 6], [edge + 20, 5, 6], { hit: 20 });
    r.frames(2);
    r.send('pointerdown', { ...mouse, clientX: 640, clientY: 400 });
    r.send('pointermove', { ...mouse, clientX: 840, clientY: 400 });
    r.frames(1);
    expect(r.view.position.x).toBeCloseTo(edge, 9);
    const toAnchor = r.controls.target.clone().sub(r.view.position).normalize();
    expect(r.view.getWorldDirection(new THREE.Vector3()).distanceTo(toAnchor)).toBeLessThan(1e-9);
  });
});

describe('the keyboard (#637)', () => {
  /** Holds `code` for `n` frames of 100 ms, as a visitor on the page does. */
  const hold = (r: Room, code: string, n = 5): void => {
    r.key('keydown', code);
    r.frames(n, 100);
    r.key('keyup', code);
  };
  const angleAbout = (r: Room, from: THREE.Vector3): number => {
    const before = from.clone().sub(r.controls.target).setY(0).normalize();
    const after = r.view.position.clone().sub(r.controls.target).setY(0).normalize();
    return Math.atan2(before.x * after.z - before.z * after.x, before.dot(after));
  };

  it('each key, by its code, moves or turns the camera', () => {
    // looking along -z: forward is -z and right is +x
    const moved = (code: string, shift = false): THREE.Vector3 => {
      const r = room([1, 5, 8], [1, 5, 2]);
      if (shift) r.key('keydown', 'ShiftLeft');
      hold(r, code);
      return r.view.position.clone().sub(new THREE.Vector3(1, 5, 8));
    };
    // 5 frames of 100 ms at 6 units a second
    expect(moved('KeyW').z).toBeCloseTo(-3, 6);
    expect(moved('KeyS').z).toBeCloseTo(3, 6);
    expect(moved('KeyD').x).toBeCloseTo(3, 6);
    expect(moved('KeyA').x).toBeCloseTo(-3, 6);
    expect(moved('Space').y).toBeCloseTo(3, 6);
    expect(moved('KeyC').y).toBeCloseTo(-3, 6);
    expect(moved('KeyW', true).z).toBeCloseTo(-9, 6);
    // Q and E turn about the anchor, a quarter turn a second, in opposite ways
    const turned = (code: string): number => {
      const r = room([1, 5, 8], [1, 5, 2]);
      const start = r.view.position.clone();
      hold(r, code, 10);
      return angleAbout(r, start);
    };
    expect(Math.abs(turned('KeyQ'))).toBeCloseTo(Math.PI / 2, 6);
    expect(turned('KeyE')).toBeCloseTo(-turned('KeyQ'), 6);
  });

  it('nothing moves while typing in an input, with Ctrl, Meta or Alt held, or after a blur', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    const start = r.view.position.clone();
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      r.key('keydown', 'KeyW', { target: { tagName } });
    }
    r.key('keydown', 'KeyW', { target: { tagName: 'DIV', isContentEditable: true } });
    for (const held of ['ctrlKey', 'metaKey', 'altKey']) {
      r.key('keydown', 'KeyW', { [held]: true });
      r.key('keydown', 'Space', { [held]: true });
    }
    r.frames(5, 100);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
    // a key held when the window loses focus is dropped
    r.key('keydown', 'KeyW');
    r.blur();
    r.frames(5, 100);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
  });

  it('off a room, a Space keydown is not taken and no key is held', () => {
    // the plain shelf and ?solo never enter a room; a room taken down leaves
    const r = room([1, 5, 8], [1, 5, 2]);
    r.orbit.leave();
    expect(r.key('keydown', 'Space').prevented).toBe(false);
    r.key('keydown', 'KeyW');
    r.orbit.enter(box);
    r.frames(5, 100);
    expect(r.view.position.z).toBeCloseTo(8, 9);
    expect(r.view.position.y).toBeCloseTo(5, 9);
  });

  it('Space on a focused button, and any key with a dialog open or a book held, are not taken', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    const start = r.view.position.clone();
    expect(r.key('keydown', 'Space', { target: { tagName: 'BUTTON' } }).prevented).toBe(false);
    vi.stubGlobal('document', { querySelector: () => ({}) });
    expect(r.key('keydown', 'Space').prevented).toBe(false);
    r.key('keydown', 'KeyW');
    vi.stubGlobal('document', { querySelector: () => null });
    r.orbit.hold();
    expect(r.key('keydown', 'Space').prevented).toBe(false);
    r.key('keydown', 'KeyW');
    r.orbit.step();
    r.frames(5, 100);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
    // and the page body or the canvas does take it
    expect(r.key('keydown', 'Space', { target: r.element }).prevented).toBe(true);
  });

  it('asks the page for an open dialog in words the browser understands, and walks when there is none', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    vi.stubGlobal('document', {
      querySelector: (selector: string) => {
        if (selector !== 'dialog[open]') throw new SyntaxError(`not a selector: ${selector}`);
        return null;
      },
    });
    r.key('keydown', 'KeyW');
    r.frames(5, 100);
    expect(r.view.position.z).toBeCloseTo(5, 6);
  });

  it('walks by the page’s own clock when it is given none, and never to nowhere', () => {
    let t = 1000;
    vi.stubGlobal('performance', { now: () => t });
    const canvas = fakeCanvas();
    const keyboard = fakeTarget();
    vi.stubGlobal('window', keyboard.target);
    const view = new THREE.PerspectiveCamera(FOV, 1.6, 0.1, 100);
    view.position.set(1, 5, 8);
    const controls = new OrbitControls(view, canvas.element);
    controls.target.set(1, 5, 2);
    const orbit = createRoomOrbit(view, controls, () => 6);
    orbit.enter(box);
    orbit.attach(canvas.element);
    keyboard.send('keydown', { code: 'KeyW', target: { tagName: 'BODY' } });
    t += 100;
    orbit.step();
    expect(view.position.z).toBeCloseTo(7.4, 6);
  });

  it('letting go of one key leaves the others down', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    r.key('keydown', 'KeyW', { key: 'w' });
    r.key('keydown', 'KeyD', { key: 'd' });
    r.key('keyup', 'KeyD', { key: 'd' });
    r.frames(5, 100);
    expect(r.view.position.x).toBeCloseTo(1, 6);
    expect(r.view.position.z).toBeCloseTo(5, 6);
  });

  it('on a Mac, letting go of Cmd stops the walk, and a key pressed with it starts none', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    r.key('keydown', 'KeyW', { key: 'w' });
    r.key('keydown', 'MetaLeft', { key: 'Meta', metaKey: true });
    // W is let go here, and a Mac sends nothing for it
    r.key('keyup', 'MetaLeft', { key: 'Meta' });
    r.key('keydown', 'KeyD', { key: 'd', metaKey: true });
    const stood = at(r);
    r.frames(20);
    expect(r.view.position.distanceTo(new THREE.Vector3(...stood))).toBeLessThan(1e-9);
    r.key('keydown', 'KeyW', { key: 'w' });
    r.frames(5, 100);
    expect(r.view.position.z).toBeCloseTo(5, 6);
  });

  it('a key held when a book is picked up is no longer held when it is put back', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    r.key('keydown', 'KeyW');
    r.frames(2, 100);
    r.orbit.hold();
    // put back
    r.frames(5, 100);
    const back = r.view.position.clone();
    r.frames(5, 100);
    expect(r.view.position.distanceTo(back)).toBeLessThan(1e-9);
  });

  it('a held book owns the camera: a pinch does not walk it, even in the moves before the controls are disabled (6e34596)', () => {
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    const start = r.view.position.clone();
    // the page calls hold() every frame a book is held, and the pickup disables OrbitControls
    r.controls.enabled = false;
    r.orbit.hold();
    pinch(r, 200, 5);
    r.orbit.hold();
    r.frames(1);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);

    // the move straight after hold(), before the pickup has disabled the controls and before a frame
    const q = room([1, 5, 8], [1, 5, 5]);
    q.frames(1);
    const first = q.view.position.clone();
    pinch(q, 0);
    q.orbit.hold();
    expect(q.controls.enabled).toBe(true);
    q.send('pointermove', { ...touch, pointerId: 2, clientX: 700, clientY: 400 });
    q.frames(1);
    // the enabled controls may still pan sideways on that move; a walk would be along the line of sight (z)
    expect(Math.abs(q.view.position.z - first.z)).toBeLessThan(1e-9);
  });

  it('a wheel walk queued when a book is picked up is dropped, not played out over the held book', () => {
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    const start = r.view.position.clone();
    r.send('wheel', { deltaY: -300, deltaMode: 0 });
    r.orbit.hold();
    r.frames(10);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
  });

  it('a wheel notch that lands after the last held frame is not walked when the book is put back', () => {
    // CodeRabbit finding on room-orbit.ts: onWheel queued while `holding`, and the first step after the
    // book went back played that one notch out
    const r = room([1, 5, 8], [1, 5, 5]);
    r.frames(1);
    const start = r.view.position.clone();
    r.orbit.hold();
    const { prevented } = r.send('wheel', { deltaY: -300, deltaMode: 0 });
    expect(prevented).toBe(true);
    r.frames(10);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
  });

  it('the wheel is taken in a room, so the page does not scroll under it', () => {
    // OrbitControls' own zoom is off in a room, so only the walk's listener can have prevented it
    const r = room([1, 5, 8], [1, 5, 5]);
    expect(r.send('wheel', { deltaY: -100, deltaMode: 0 }).prevented).toBe(true);
  });

  it('a notch walks a share of a close hit, and a pan takes the speed for its reach', () => {
    const r = room([1, 5, 8], [1, 5, 5], { hit: 0.5 });
    r.frames(1);
    const start = r.view.position.clone();
    wheel(r, 1);
    // zoomScaleFor(0.5) is 1/6 and a notch is WALK_PER_NOTCH (0.5)
    expect(r.view.position.distanceTo(start)).toBeCloseTo(0.5 / 6, 3);

    const q = room([1, 5, 8], [1, 5, 7.5], { hit: 0.5 });
    q.frames(1);
    pan(q, 40, 0);
    // panSpeedFor(0.5) is PAN_FLOOR / 0.5 = 4
    expect(q.controls.panSpeed).toBeCloseTo(4, 6);
  });

  it('a key pressed on the body and let go with a button focused, or a dialog open, is no longer held', () => {
    const r = room([1, 5, 8], [1, 5, 2]);
    r.key('keydown', 'KeyW');
    r.key('keyup', 'KeyW', { target: { tagName: 'BUTTON' } });
    const start = r.view.position.clone();
    r.frames(5, 100);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
    r.key('keydown', 'KeyS');
    vi.stubGlobal('document', { querySelector: () => ({}) });
    r.key('keyup', 'KeyS');
    vi.stubGlobal('document', { querySelector: () => null });
    r.frames(5, 100);
    expect(r.view.position.distanceTo(start)).toBeLessThan(1e-9);
  });
});

describe('leaving a room puts every field back (#637)', () => {
  it('after enter then leave each OrbitControls field the room changed is what it was', () => {
    const r = room([1, 5, 8], [1, 5, 5], {
      before: (c) => {
        c.enableZoom = true;
        c.enablePan = false;
        c.enableRotate = false;
        c.panSpeed = 1.5;
        c.minDistance = 1.5;
        c.maxDistance = 30;
        c.maxPolarAngle = Math.PI * 0.52;
      },
    });
    r.frames(3);
    expect(r.controls.enableZoom).toBe(false);
    expect(r.controls.enablePan).toBe(true);
    expect(r.controls.enableRotate).toBe(true);
    expect(r.controls.maxPolarAngle).toBeCloseTo(Math.PI * 0.9, 9);
    r.orbit.leave();
    expect({
      enableZoom: r.controls.enableZoom,
      enablePan: r.controls.enablePan,
      enableRotate: r.controls.enableRotate,
      panSpeed: r.controls.panSpeed,
      minDistance: r.controls.minDistance,
      maxDistance: r.controls.maxDistance,
      maxPolarAngle: r.controls.maxPolarAngle,
    }).toEqual({
      enableZoom: true,
      enablePan: false,
      enableRotate: false,
      panSpeed: 1.5,
      minDistance: 1.5,
      maxDistance: 30,
      maxPolarAngle: Math.PI * 0.52,
    });
  });
});
