/**
 * `READY_AND_FIND`'s tap guard (#618): the page script is a string a hub runs, so the test runs
 * that string the way a hub does, against a fake page, and reads what it answers.
 */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_ID,
  roomIdFrom,
  roomsListed,
} from '../../packages/site/src/shelf/room-mode.ts';
import {
  DEVICES,
  EXPECTED_ROOM,
  PROBE_READ,
  READY_AND_FIND,
  READ_ROOM,
  SECOND_ROOM,
  brokenOff,
  judgeGlobe,
  judgeVisit,
  probeLost,
  readGlobe,
  readGlobeFound,
  readRoom,
  visitsOf,
  type Measured,
} from './device-check.ts';

interface Book {
  readonly y: number;
  /** 100 when absent. */
  readonly x?: number;
}

/** Runs the script as a hub would: the given arguments, then the callback it answers through. */
async function find(books: readonly Book[], args: readonly number[]): Promise<unknown> {
  let waits = 0;
  const canvas = {};
  const page = {
    __shelf: {
      ready: true,
      bookCount: books.length,
      projectBook: (i: number) => ({ x: books[i]?.x ?? 100, y: books[i]?.y ?? 0 }),
      bookAt: (x: number, y: number) => `id-${String(x)}-${String(y)}`,
    },
    innerWidth: 402,
    innerHeight: 678,
  };
  const document = {
    getElementById: () => canvas,
    elementFromPoint: () => canvas,
  };
  const library = {
    books: books.map((b) => ({
      id: `id-${String(b.x ?? 100)}-${String(b.y)}`,
      title: `Book ${String(b.x ?? b.y)}`,
    })),
  };
  const fetchLibrary = () => Promise.resolve({ json: () => Promise.resolve(library) });
  const script = runInNewContext(`(function () { ${READY_AND_FIND} })`, {
    window: page,
    document,
    fetch: fetchLibrary,
    location: { href: 'http://page.test/' },
    // The shelf is ready and a book stands in view, so the probe never waits:
    // its wait is counted here rather than run, and a test that made it wait
    // would see the count.
    setTimeout: (run: () => void) => {
      waits += 1;
      run();
    },
  }) as (...call: unknown[]) => void;
  const answer = await new Promise((resolve) => {
    script(...args, resolve);
  });
  expect(waits).toBe(0);
  return answer;
}

describe('READY_AND_FIND', () => {
  it('skips a book whose shifted tap point falls below the viewport', async () => {
    // y=650 shifted by 62 is 712, past a 678 px viewport, so the book at y=100 is the one chosen.
    const answer = await find([{ y: 650 }, { y: 100 }], [0, 62]);
    expect(answer).toMatchObject({ y: 100, title: 'Book 100' });
  });

  it('names the book under the whole pixel the driver taps, not under the exact point', async () => {
    // the first spine stands at 99.6 across, and the pixel tapped there, 100, belongs to its neighbour
    const spines = [99.6, 100, 99].map((x) => ({ x, y: 400 }));
    expect(await find(spines, [0, 0])).toMatchObject({ x: 100, y: 400, title: 'Book 100' });
  });

  it('takes the first book in view when the shift is zero', async () => {
    const answer = await find([{ y: 650 }, { y: 100 }], [0, 0]);
    expect(answer).toMatchObject({ y: 650 });
  });
});

/** Runs the probe's read script the way a hub does, on a page whose window is `page`. */
function readProbe(page: Record<string, unknown>): unknown {
  const script = runInNewContext(`(function () { ${PROBE_READ} })`, {
    window: page,
  }) as () => unknown;
  return script();
}

describe('PROBE_READ', () => {
  it('answers that the page was lost when it reloaded after the probe was armed', () => {
    // A reloaded page has a fresh window: no probe state at all. Today's main threw on this.
    const answer = readProbe({});
    expect(probeLost(answer)).toBe(true);
  });

  it('answers where the tap landed, and disarms, on the page that was armed', () => {
    let stopped = 0;
    const answer = readProbe({ __probe: { x: 2, y: 135 }, __probeStop: [() => (stopped += 1)] });
    expect(answer).toMatchObject({ x: 2, y: 135 });
    expect(probeLost(answer)).toBe(false);
    expect(stopped).toBe(1);
  });

  it('answers null when the page was armed and nothing landed', () => {
    const answer = readProbe({ __probeStop: [] });
    expect(answer).toBeNull();
    expect(probeLost(answer)).toBe(false);
  });
});

describe('the room a device draws', () => {
  const device = DEVICES[0];
  if (device === undefined) throw new Error('no device');
  const [visit, second] = visitsOf(device);
  if (visit === undefined || second === undefined) throw new Error('a phone opens two rooms');
  const passing: Measured = {
    room: { id: EXPECTED_ROOM, state: 'dressed' },
    held: { held: true, sameAddress: true },
    after: { fallback: 'none', stillHeld: true, sameAddress: true },
    swiped: { scrolled: true, line: 'scrolled: yes' },
    consoleErrors: 0,
  };
  const turned = { globe: { turned: true, roomStill: true } } as const;

  /** Runs `READ_ROOM` against a page whose shelf reports each of `states` in turn. */
  const read = async (states: readonly unknown[]): Promise<unknown> => {
    let at = 0;
    const room = (): unknown => states[Math.min(at++, states.length - 1)];
    const script = runInNewContext(`(function () { ${READ_ROOM} })`, {
      window: { __shelf: { room } },
      setTimeout: (run: () => void) => {
        run();
      },
    }) as (done: (answer: unknown) => void) => void;
    return new Promise((resolve) => {
      script(resolve);
    });
  };

  it('is the one the page would choose for the address opened', () => {
    for (const { path, room } of DEVICES.flatMap(visitsOf)) {
      expect(roomIdFrom(new URL(path, 'http://localhost').search)).toBe(room);
    }
    expect(EXPECTED_ROOM).toBe(DEFAULT_ROOM_ID);
  });

  it('is every listed room on a phone, and the default one on the desktop', () => {
    const all = roomsListed().map((r) => r.id);
    expect(DEVICES.map((d) => [d.slug, visitsOf(d).map((v) => v.room)])).toEqual([
      ['pixel', all],
      ['iphone', all],
      ['desktop', [DEFAULT_ROOM_ID]],
    ]);
  });

  it('gives every visit a screenshot of its own, on the list the workflow uploads', () => {
    const workflow = readFileSync(
      new URL('../../.github/workflows/devices.yml', import.meta.url),
      'utf8',
    );
    const uploaded = [...workflow.matchAll(/device-screenshots\/([a-z-]+)\.png/g)].map((m) => m[1]);
    expect(uploaded).toHaveLength(5);
    expect(
      DEVICES.flatMap(visitsOf)
        .map((v) => v.slug)
        .sort(),
    ).toEqual([...uploaded].sort());
  });

  it('fails at the second address when the default room is drawn', () => {
    expect(judgeVisit(second, { ...passing, ...turned }).line).toBe(
      `FAIL ${second.label}: another room is drawn; console errors: 0`,
    );
    const drawn = { ...passing, ...turned, room: { id: second.room, state: 'dressed' } } as const;
    expect(judgeVisit(second, drawn).ok).toBe(true);
  });

  it('passes when the room asked for is dressed', () => {
    expect(judgeVisit(visit, passing).ok).toBe(true);
  });

  it.each([
    // what the page reports once a room failed: it rebuilds the plain shelf at once
    ['none', 'no room was drawn: it failed to load, or none was asked for'],
    ['loading', 'the room never finished loading'],
    ['failed', 'the room failed to load'],
    ['unreadable', 'the room’s state could not be read'],
  ] as const)('fails when the room is %s, and says so', (state, said) => {
    const verdict = judgeVisit(visit, { ...passing, room: { id: EXPECTED_ROOM, state } });
    expect(verdict.ok).toBe(false);
    expect(verdict.line).toContain(said);
  });

  it('is still named when a later step throws', () => {
    const failed = { room: { id: EXPECTED_ROOM, state: 'failed' } } as const;
    expect(brokenOff(visit, failed, 'no book stands in view').line).toBe(
      `FAIL ${device.label}: the room failed to load; no book stands in view`,
    );
    expect(brokenOff(visit, {}, 'the session ended').line).toBe(
      `FAIL ${device.label}: the session ended`,
    );
  });

  it('fails when another room is drawn', () => {
    const verdict = judgeVisit(visit, { ...passing, room: { id: 'attic', state: 'dressed' } });
    expect(verdict.ok).toBe(false);
    expect(verdict.line).toContain('another room is drawn');
    // a page's own text is never printed
    expect(verdict.line).not.toContain('attic');
  });

  it('fails a phone’s first visit when a finger does not scroll the page, and asks no other visit', () => {
    const { swiped: _, ...unswiped } = passing;
    const still = { ...passing, swiped: { scrolled: false, line: 'scrolled: no' } };
    expect(judgeVisit(visit, still).line).toBe(
      `FAIL ${device.label}: a finger did not scroll the page (scrolled: no); console errors: 0`,
    );
    expect(judgeVisit(visit, unswiped).ok).toBe(false);
    expect(
      DEVICES.flatMap(visitsOf)
        .filter((v) => v.swipe)
        .map((v) => v.slug),
    ).toEqual(['pixel', 'iphone']);
    const drawn = { ...unswiped, ...turned, room: { id: second.room, state: 'dressed' } } as const;
    expect(judgeVisit(second, drawn).ok).toBe(true);
  });

  it('fails when the room was never read', () => {
    const { room: _, ...unread } = passing;
    expect(judgeVisit(visit, unread).line).toContain('the room was never read');
  });

  it('waits for a room that is still loading, then answers what it became', async () => {
    const loading = { id: EXPECTED_ROOM, state: 'loading', draws: 0 };
    const answer = await read([loading, loading, { ...loading, state: 'dressed', draws: 9 }]);
    expect(readRoom(answer)).toEqual({ id: EXPECTED_ROOM, state: 'dressed' });
  });

  it('reads a state it does not know as unreadable, and another shape as nothing', () => {
    expect(readRoom({ id: 'x', state: '<b>hi</b>' })).toEqual({ id: 'x', state: 'unreadable' });
    expect(readRoom({ id: 1, state: 'dressed' })).toBeUndefined();
    expect(readRoom(null)).toBeUndefined();
  });
});

describe('the globe a finger turns', () => {
  const visit = DEVICES.flatMap(visitsOf).find((v) => v.globe);
  if (visit === undefined) throw new Error('no visit turns the globe');
  const camera = [1, 2, 3];
  const passing: Measured = {
    room: { id: SECOND_ROOM, state: 'dressed' },
    globe: { turned: true, roomStill: true },
    held: { held: true, sameAddress: true },
    after: { fallback: 'none', stillHeld: true, sameAddress: true },
    consoleErrors: 0,
  };

  it('is tried on both phones, at the address that has one', () => {
    const visits = DEVICES.flatMap(visitsOf).filter((v) => v.globe);
    expect(visits.map((v) => v.device.slug)).toEqual(['pixel', 'iphone']);
    for (const { path } of visits) {
      expect(roomIdFrom(new URL(path, 'http://localhost').search)).toBe(SECOND_ROOM);
    }
  });

  it('is dragged toward the middle of the page, from either side', () => {
    const page = { y: 400, width: 400, angle: 0, camera };
    expect(readGlobeFound({ ...page, x: 60 })).toMatchObject({ to: { x: 120, y: 400 } });
    expect(readGlobeFound({ ...page, x: 340 })).toMatchObject({ to: { x: 280, y: 400 } });
  });

  it('turned only when it moved with the finger, and the room only stood when the camera did', () => {
    const before = { angle: 1, camera };
    expect(judgeGlobe(before, { angle: 0.2, camera })).toEqual({ turned: true, roomStill: true });
    expect(judgeGlobe(before, { angle: 1, camera: [1.5, 2, 3] })).toEqual({
      turned: false,
      roomStill: false,
    });
  });

  it('fails the visit when it did not turn, when the room moved, and when it was never tried', () => {
    expect(judgeVisit(visit, passing).ok).toBe(true);
    const { globe: _, ...untried } = passing;
    expect(judgeVisit(visit, untried).line).toContain('the globe was never tried');
    const turned = { ...passing, globe: { turned: true, roomStill: false } };
    expect(judgeVisit(visit, turned).line).toContain('the room moved with the globe');
    const still = { ...passing, globe: { turned: false, roomStill: true } };
    expect(judgeVisit(visit, still).line).toContain('the globe did not turn with the finger');
  });

  it('passes on no text of the page, and reads another shape as nothing', () => {
    expect(readGlobeFound({ error: '<b>hi</b>' })).toEqual({ error: 'the page script failed' });
    expect(readGlobe({ angle: null, camera })).toBeUndefined();
    expect(readGlobe({ angle: 1, camera: [1, 'x', 3] })).toBeUndefined();
  });
});
