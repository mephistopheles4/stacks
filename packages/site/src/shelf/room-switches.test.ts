import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOMS } from './room-mode.ts';
import {
  ROOM_SWITCHES,
  aimAt,
  liveShare,
  needsTurn,
  nearestSwitch,
  nightShare,
} from './room-switches.ts';

interface GlbNode {
  name?: string;
  extras?: { baked?: string; lightmap?: string };
}

/** The nodes in a room's served GLB. */
function glbNodes(room: keyof typeof ROOMS): GlbNode[] {
  const glb = readFileSync(
    new URL(`../../public/rooms/${room}/${ROOMS[room].glb}`, import.meta.url),
  );
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {
    nodes: GlbNode[];
  };
  return json.nodes;
}

const nodesOf = (room: keyof typeof ROOMS): string[] =>
  glbNodes(room).flatMap((n) => (n.name === undefined ? [] : [n.name]));

const lightIndex = (room: string): URL =>
  new URL(`../../public/room-lights/${room}/index.json`, import.meta.url);
/** The rooms whose light pictures are served. */
const LIT_ROOMS = (Object.keys(ROOMS) as (keyof typeof ROOMS)[]).filter((room) =>
  existsSync(lightIndex(room)),
);

describe('ROOM_SWITCHES', () => {
  it.each(['reading-corner', 'scriptorium'] as const)(
    'gives every flame of the %s exactly one switch',
    (room) => {
      const flames = nodesOf(room).filter((name) => name.startsWith('flame_'));
      expect(flames.length).toBeGreaterThan(0);
      const switched = ROOM_SWITCHES[room].flatMap((s) => s.flames);
      expect([...switched].sort()).toEqual([...flames].sort());
    },
  );

  it('has a room with light pictures to check', () => {
    expect(LIT_ROOMS).toContain('scriptorium');
  });

  // a sheet the index leaves out, or a share for a switch the room lacks, stops every light from loading
  it.each(LIT_ROOMS)(
    'names in the light index of the %s each of its sheets, and only its own switches',
    (room) => {
      const index = JSON.parse(readFileSync(lightIndex(room), 'utf8')) as Record<
        string,
        { shares: Record<string, string> }
      >;
      const sheets = glbNodes(room).flatMap(
        ({ extras }) => extras?.lightmap ?? extras?.baked ?? [],
      );
      expect(Object.keys(index).sort()).toEqual([...new Set(sheets)].sort());
      const known = ROOM_SWITCHES[room].map(({ id }) => id);
      const shared = new Set(Object.values(index).flatMap(({ shares }) => Object.keys(shares)));
      expect([...shared].filter((id) => !known.includes(id))).toEqual([]);
    },
  );
});

describe('nearestSwitch', () => {
  const spots = [
    { id: 'stand', foot: [100, 200], tip: [100, 100] },
    { id: 'stand', foot: [140, 200], tip: [140, 100] },
    { id: 'desk', foot: [170, 200], tip: [170, 100] },
  ] as const;

  it('takes a tap on any flame of a stand as the stand', () => {
    expect(nearestSwitch([98, 105], spots)).toBe('stand');
    expect(nearestSwitch([141, 150], spots)).toBe('stand');
  });

  it('takes the nearer of two in reach', () => {
    expect(nearestSwitch([157, 150], spots)).toBe('desk');
    expect(nearestSwitch([153, 150], spots)).toBe('stand');
  });

  it('leaves a tap more than 22 px from every flame to the room', () => {
    expect(nearestSwitch([193, 150], spots)).toBeUndefined();
    expect(nearestSwitch([100, 77], spots)).toBeUndefined();
  });

  it('reaches as far as a spot says, and still gives way to a nearer light', () => {
    const shade = { id: 'shade', foot: [250, 200], tip: [250, 100], radius: 60 } as const;
    expect(nearestSwitch([200, 150], [...spots, shade])).toBe('shade');
    expect(nearestSwitch([191, 150], [...spots, shade])).toBe('desk');
    expect(nearestSwitch([311, 150], [...spots, shade])).toBeUndefined();
  });
});

describe('liveShare', () => {
  it.each(LIT_ROOMS)('keeps for each switch of the %s what its bake measured', (room) => {
    const build = JSON.parse(
      readFileSync(new URL(`../../rooms/${room}/build.json`, import.meta.url), 'utf8'),
    ) as { lights: { books: { left: Record<string, number> } } };
    const { none, ...left } = build.lights.books.left;
    const keeps = ROOM_SWITCHES[room].map((s) => [s.id, s.keeps?.key ?? 1] as const);
    for (const [id, kept] of keeps) expect(kept, id).toBeCloseTo(left[id] ?? 1, 2);
    const allOut = liveShare(
      ROOM_SWITCHES[room],
      keeps.map(() => 1),
      'key',
    );
    expect(allOut).toBeCloseTo(none!, 2);
  });

  it('leaves the scriptorium books the light the bake measured with every candle out', () => {
    const left = (['key', 'fill', 'lamp', 'ambient'] as const).map((light) =>
      liveShare(ROOM_SWITCHES.scriptorium, [1, 1, 1, 1], light),
    );
    for (const share of left) expect(share).toBeCloseTo(0.782, 2);
  });

  it('leaves the reading corner books what the bake measured, and nothing with every light out', () => {
    const corner = ROOM_SWITCHES['reading-corner'];
    const left = (gone: (id: string) => boolean) =>
      (['key', 'fill', 'ambient'] as const).map((light) =>
        liveShare(
          corner,
          corner.map(({ id }) => (gone(id) ? 1 : 0)),
          light,
        ),
      );
    for (const share of left((id) => id === 'lamp')) expect(share).toBeCloseTo(0.754, 2);
    for (const share of left((id) => id === 'chandelier')) expect(share).toBeCloseTo(0.269, 2);
    for (const share of left(() => true)) expect(share).toBeCloseTo(0, 2);
    // the page's live lamp is the reading lamp itself, so it goes out with that switch and no other
    const live = (id: string): number =>
      liveShare(
        corner,
        corner.map((entry) => (entry.id === id ? 1 : 0)),
        'lamp',
      );
    expect(corner.filter(({ id }) => live(id) !== 1).map(({ id }) => id)).toEqual(['lamp']);
    expect(live('lamp')).toBe(0);
  });

  const entries = [
    { id: 'a', label: 'A', flames: [], keeps: { lamp: 0.4 } },
    { id: 'b', label: 'B', flames: [], keeps: { lamp: 0.7, fill: 0.5 } },
  ];

  it('takes off what each switch gives, and only from the lights it feeds', () => {
    expect(liveShare(entries, [0, 0], 'lamp')).toBe(1);
    expect(liveShare(entries, [1, 0], 'lamp')).toBeCloseTo(0.4);
    expect(liveShare(entries, [1, 1], 'lamp')).toBeCloseTo(0.1);
    expect(liveShare(entries, [0, 0.5], 'fill')).toBeCloseTo(0.75);
    expect(liveShare(entries, [1, 1], 'key')).toBe(1);
  });

  it('never goes below dark', () => {
    expect(liveShare([entries[0]!, entries[0]!], [1, 1], 'lamp')).toBe(0);
  });
});

describe('nightShare', () => {
  const corner = ROOM_SWITCHES['reading-corner'];
  const lit = (...ids: string[]): number =>
    nightShare(
      corner,
      corner.map(({ id }) => (ids.includes(id) ? 0 : 1)),
    );

  it('is all the way up in the reading corner with no more than its small lights lit', () => {
    for (const ids of [[], ['candle0'], ['desk'], ['candle0', 'candle1', 'candle2', 'desk']])
      expect(lit(...ids), ids.join()).toBe(1);
  });

  it('is dark in the reading corner while the reading lamp or the chandelier is lit', () => {
    for (const ids of [['lamp'], ['chandelier'], ['lamp', 'chandelier'], corner.map((s) => s.id)])
      expect(lit(...ids), ids.join()).toBe(0);
  });

  it.each(['lamp', 'chandelier'])('comes up in step with the %s as it fades out last', (last) => {
    // later than the fade, and the room dips darker than it ends
    for (const out of [0.1, 0.5, 0.9])
      expect(
        nightShare(
          corner,
          corner.map(({ id }) => (id === last ? out : 1)),
        ),
      ).toBeCloseTo(out);
  });
});

describe('needsTurn', () => {
  it('is for a light off the screen, behind the camera, or against its edge', () => {
    expect(needsTurn([0, 0, 0.5])).toBe(false);
    expect(needsTurn([0.7, -0.7, 0.5])).toBe(false);
    expect(needsTurn([1.4, 0, 0.5])).toBe(true);
    expect(needsTurn([0, 0.95, 0.5])).toBe(true);
    expect(needsTurn([0, 0, 1.2])).toBe(true);
  });
});

describe('aimAt', () => {
  const eye = [0, 0, 0] as const;

  it('starts where the camera looks, ends on the light, and keeps the distance', () => {
    const start = aimAt(eye, [0, 0, 5], [3, 0, 0], 0);
    const end = aimAt(eye, [0, 0, 5], [3, 0, 0], 1);
    expect(start.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 0, 5]);
    expect(end.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([5, 0, 0]);
  });

  it('ends on the light wherever the camera looked before', () => {
    const end = aimAt(eye, [3, 0, 3], [5, 0, 0], 1);
    expect(end.map((v) => Math.round((v / Math.hypot(3, 3)) * 1e6) / 1e6)).toEqual([1, 0, 0]);
  });

  it('turns the short way round', () => {
    // from 170 degrees to -170 degrees: through 180, never back through 0
    const at = (deg: number) =>
      [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)] as const;
    expect(aimAt(eye, at(170), at(-170), 0.5)[2]).toBeCloseTo(-1);
  });
});
