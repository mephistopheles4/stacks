import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Box } from './room-data.ts';
import { hideWithWall, stripOuterFaces, wallPieces } from './room-cutaway.ts';

/** The room: 20 wide, 10 high, 20 deep, its centre at (0, 5, 0). */
const box: Box = { min: [-10, 0, -10], max: [10, 10, 10] };

/** A triangle in the plane x = `x`, its normal toward +x when `towardPlusX`, else toward -x. */
function wall(x: number, towardPlusX: boolean): number[] {
  const a = [x, 2, 2];
  const b = [x, 2, 4];
  const c = [x, 4, 2];
  // (b - a) x (c - a) = (0,0,2) x (0,2,0) = (-4, 0, 0): toward -x
  return towardPlusX ? [...a, ...c, ...b] : [...a, ...b, ...c];
}

/** A triangle in the plane y = `y`, its normal up when `up`. */
function slab(y: number, up: boolean): number[] {
  const a = [1, y, 1];
  const b = [1, y, 3];
  const c = [3, y, 1];
  // (b - a) x (c - a) = (0,0,2) x (2,0,0) = (0, 4, 0): up
  return up ? [...a, ...b, ...c] : [...a, ...c, ...b];
}

function geometryOf(...triangles: number[][]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(triangles.flat(), 3));
  return geometry;
}

const keptCount = (mesh: THREE.Mesh): number => {
  const { index } = mesh.geometry;
  return (index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
};

/** The normal of every triangle a mesh still draws, rounded so that it reads as an axis. */
function normalsOf(mesh: THREE.Mesh): number[][] {
  const { index } = mesh.geometry;
  const position = mesh.geometry.getAttribute('position');
  const vertex = (i: number): number => (index === null ? i : index.getX(i));
  const count = index?.count ?? position.count;
  const out: number[][] = [];
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) =>
      new THREE.Vector3().fromBufferAttribute(position, vertex(i + k)),
    );
    const n = b!.clone().sub(a!).cross(c!.clone().sub(a!)).normalize();
    out.push([n.x, n.y, n.z].map((v) => Math.round(v) + 0));
  }
  return out;
}

/** A mesh under a wrapper node, as a GLB hands it over. */
function under(name: string, mesh: THREE.Mesh): THREE.Group {
  const holder = new THREE.Group();
  holder.name = name;
  holder.add(mesh);
  return holder;
}

describe('stripOuterFaces (#637)', () => {
  const material = new THREE.MeshBasicMaterial();

  it('keeps the faces that look into the room and drops the ones that look out, on every wall, the ceiling and the floor', () => {
    // each surface carries one inward face and one outward: which is which depends on the side of the
    // room's centre the surface stands on, so a rule blind to position, or inverted, keeps the wrong one
    const surface = (name: string, ...triangles: number[][]): [string, THREE.Mesh] => [
      name,
      new THREE.Mesh(geometryOf(...triangles), material),
    ];
    const cases: [[string, THREE.Mesh], number[]][] = [
      // the east wall at x = +10 looks into the room along -x, and the west one at x = -10 along +x
      [surface('room_walls_east', wall(10, false), wall(10, true)), [-1, 0, 0]],
      [surface('room_walls_west', wall(-10, false), wall(-10, true)), [1, 0, 0]],
      // the floor at y = 0 looks up and the ceiling at y = 10 looks down
      [surface('room_floor', slab(0, true), slab(0, false)), [0, 1, 0]],
      [surface('room_ceiling_slab', slab(10, true), slab(10, false)), [0, -1, 0]],
    ];
    const root = new THREE.Group();
    for (const [[name, mesh]] of cases) root.add(under(name, mesh));

    const dropped = stripOuterFaces(root, box);

    expect(dropped).toBe(cases.length);
    for (const [[name, mesh], inward] of cases) {
      expect(normalsOf(mesh), name).toEqual([inward]);
    }
  });

  it('a wall under a mirrored node keeps the face that renders from inside the room', () => {
    // CodeRabbit finding on room-cutaway.ts: a negative world determinant reverses the winding of every
    // face, and three flips its front-face test to match, so the classification must flip with it.
    // Local x = -10 under scale.x = -1 is the east wall at x = 10: its face that looks along +x in
    // local space looks into the room.
    const east = new THREE.Mesh(geometryOf(wall(-10, true), wall(-10, false)), material);
    const holder = under('room_walls_east', east);
    holder.scale.x = -1;
    const root = new THREE.Group();
    root.add(holder);

    expect(stripOuterFaces(root, box)).toBe(1);

    expect(normalsOf(east)).toEqual([[1, 0, 0]]);
  });

  it('a mesh under any other name, and one named room_floor_rug, is not cut', () => {
    // `room_floor` matches exactly: a rug laid on the floor keeps both of its faces
    const rug = new THREE.Mesh(geometryOf(slab(0, true), slab(0, false)), material);
    const prop = new THREE.Mesh(geometryOf(wall(10, true), wall(10, false)), material);
    const root = new THREE.Group();
    root.add(under('room_floor_rug', rug), under('stool', prop));
    const originals = [rug.geometry, prop.geometry];

    expect(stripOuterFaces(root, box)).toBe(0);

    expect(keptCount(rug)).toBe(2);
    expect(keptCount(prop)).toBe(2);
    expect([rug.geometry, prop.geometry]).toEqual(originals);
    expect(prop.geometry.index).toBeNull();
  });

  it('no mesh is added or removed and no material changes', () => {
    const east = new THREE.Mesh(geometryOf(wall(10, false), wall(10, true)), material);
    const prop = new THREE.Mesh(geometryOf(wall(10, true)), material);
    const root = new THREE.Group();
    root.add(under('room_walls_east', east), under('stool', prop));
    const meshes = (): THREE.Object3D[] => {
      const found: THREE.Object3D[] = [];
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) found.push(o);
      });
      return found;
    };
    const before = meshes();

    stripOuterFaces(root, box);

    expect(meshes()).toEqual(before);
    for (const mesh of [east, prop]) expect(mesh.material).toBe(material);
  });

  it('disposes the geometry it replaced, unless another mesh still draws it', () => {
    const own = geometryOf(wall(10, false), wall(10, true));
    const shared = geometryOf(wall(-10, true), wall(-10, false));
    const cut = new THREE.Mesh(own, material);
    const sharedCut = new THREE.Mesh(shared, material);
    const sharedProp = new THREE.Mesh(shared, material);
    const root = new THREE.Group();
    root.add(
      under('room_shell', cut),
      under('room_wallpaper', sharedCut),
      under('lamp', sharedProp),
    );
    const disposedOwn = vi.spyOn(own, 'dispose');
    const disposedShared = vi.spyOn(shared, 'dispose');

    stripOuterFaces(root, box);

    expect(disposedOwn).toHaveBeenCalledOnce();
    expect(cut.geometry).not.toBe(own);
    // the prop still draws the shared one
    expect(disposedShared).not.toHaveBeenCalled();
    expect(sharedProp.geometry).toBe(shared);
  });
});

describe('what hangs or stands on a wall (STACKS-76, STACKS-80)', () => {
  /** A triangle on each of the four walls, 0.2 into the room, in the order back, right, left, front. */
  const onEachWall = (): THREE.BufferGeometry =>
    geometryOf(
      [1, 4, -9.8, 3, 4, -9.8, 1, 6, -9.8],
      wall(9.8, false),
      wall(-9.8, true),
      [1, 4, 9.8, 3, 4, 9.8, 1, 6, 9.8],
    );
  const WALLS = [
    ['z', -10],
    ['x', 10],
    ['x', -10],
    ['z', 10],
  ];
  const cameraOutside = {
    back: new THREE.Vector3(0, 5, -10.1),
    right: new THREE.Vector3(10.1, 5, 0),
    left: new THREE.Vector3(-10.1, 5, 0),
    front: new THREE.Vector3(0, 5, 10.1),
  };
  /** The walls whose triangle is still drawn, by the corner every triangle here starts at. */
  const drawn = (root: THREE.Object3D): string[] => {
    const out: string[] = [];
    root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh !== true || !mesh.visible) return;
      const position = mesh.geometry.getAttribute('position');
      const { index } = mesh.geometry;
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        const at = new THREE.Vector3()
          .fromBufferAttribute(position, index?.getX(i) ?? i)
          .applyMatrix4(mesh.matrixWorld);
        out.push(at.z < -9 ? 'back' : at.x > 9 ? 'right' : at.x < -9 ? 'left' : 'front');
      }
    });
    return out.sort();
  };
  const framed = (walls: unknown): { root: THREE.Group; frames: THREE.Mesh } => {
    const frames = new THREE.Mesh(onEachWall(), new THREE.MeshBasicMaterial());
    const holder = under('room_frames', frames); // the packer leaves the extras on the node above
    holder.userData.on_walls = walls;
    const root = new THREE.Group();
    root.add(holder);
    return { root, frames };
  };

  it.each(Object.entries(cameraOutside))(
    'from outside the %s wall, what hangs there goes and the other walls keep theirs',
    (name, camera) => {
      const { root } = framed(WALLS);
      const { pieces } = wallPieces(root, box);

      hideWithWall(pieces, camera);
      expect(drawn(root)).toEqual(
        ['back', 'front', 'left', 'right'].filter((other) => other !== name),
      );

      hideWithWall(pieces, new THREE.Vector3(0, 5, 0));
      expect(drawn(root)).toEqual(['back', 'front', 'left', 'right']);
    },
  );

  it('keeps what hangs on every wall of a room that is not centred on the origin, seen from inside', () => {
    // as the served rooms stand: longer than wide, with the back wall near 0
    const long: Box = { min: [-10, 0, 0], max: [8, 10, 20] };
    const walls = [
      ['z', -0.2],
      ['x', 8.2],
      ['x', -10.2],
      ['z', 20.2],
    ] as const;
    const root = new THREE.Group();
    const pictures = walls.map((on) => {
      const picture = new THREE.Mesh(geometryOf(wall(0, true)), new THREE.MeshBasicMaterial());
      picture.userData.on_walls = [on];
      root.add(picture);
      return picture;
    });

    hideWithWall(wallPieces(root, long).pieces, new THREE.Vector3(-1, 5, 10));

    expect(pictures.map(({ visible }) => visible)).toEqual([true, true, true, true]);
  });

  it('splits a mesh into one piece for each wall, on the same material, and says how many it added', () => {
    const { root, frames } = framed(WALLS);

    const { pieces, added } = wallPieces(root, box);

    expect(added).toBe(3);
    expect(new Set(pieces.map(({ mesh }) => mesh.material))).toEqual(new Set([frames.material]));
    expect(pieces.map(({ mesh }) => mesh.parent)).toEqual(pieces.map(() => frames.parent));
  });

  it('leaves a mesh on one wall whole, and one that names no wall alone', () => {
    const door = new THREE.Mesh(geometryOf(wall(9.8, false)), new THREE.MeshBasicMaterial());
    door.userData.on_walls = [['x', 10]];
    const chair = new THREE.Mesh(geometryOf(wall(0, true)), new THREE.MeshBasicMaterial());
    const root = new THREE.Group();
    root.add(door, under('room_chair', chair));
    const whole = door.geometry;

    const { pieces, added } = wallPieces(root, box);
    hideWithWall(pieces, cameraOutside.right);

    expect([added, door.geometry === whole]).toEqual([0, true]);
    expect([door.visible, chair.visible]).toEqual([false, true]);
  });

  describe('a mesh whose walls name a reach (STACKS-81)', () => {
    /** Two triangles that share an edge's places and no vertex, from `from` to `to` along x, at height `y`. */
    const stone = (from: number, to: number, y: number, z = 0): number[] => [
      ...[from, y, z, to, y, z, from, y + 1, z],
      ...[to, y, z, to, y + 1, z, from, y + 1, z],
    ];
    const REACHING = [
      ['x', 10, 1],
      ['z', -10, 1],
    ];
    /** The stones as one mesh, in small units of its own under a scale and an offset, as a packed room has it. */
    const joined = (walls: unknown, ...stones: number[][]): THREE.Group => {
      const root = new THREE.Group();
      const mesh = new THREE.Mesh(geometryOf(...stones), new THREE.MeshBasicMaterial());
      const holder = under('room_stone', mesh);
      holder.position.set(-8, 0, -16);
      holder.scale.setScalar(32);
      holder.updateMatrix();
      mesh.geometry.applyMatrix4(holder.matrix.clone().invert());
      holder.userData.on_walls = walls;
      root.add(holder);
      return root;
    };
    /** The heights of the triangles drawn from `camera`: each stone here has its own, twice. */
    const heights = (
      root: THREE.Group,
      pieces: ReturnType<typeof wallPieces>['pieces'],
      camera: THREE.Vector3,
    ): number[] => {
      hideWithWall(pieces, camera);
      const out: number[] = [];
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh !== true || !mesh.visible) return;
        const position = mesh.geometry.getAttribute('position');
        const { index } = mesh.geometry;
        const at = new THREE.Vector3();
        for (let i = 0; i < (index?.count ?? position.count); i += 3) {
          at.fromBufferAttribute(position, index?.getX(i) ?? i).applyMatrix4(mesh.matrixWorld);
          out.push(Math.floor(at.y + 1e-3));
        }
      });
      return out.sort((a, b) => a - b);
    };
    const inside = new THREE.Vector3(0, 5, 0);

    it('a loose part within reach goes whole with its wall, and one that runs out of reach stays whole', () => {
      // the stone at height 3 is two that meet at 9.2: the outer one alone would be within reach
      const root = joined(REACHING, stone(9.2, 10.2, 1), stone(8, 9.2, 3), stone(9.2, 9.9, 3));
      const { pieces } = wallPieces(root, box);

      expect(heights(root, pieces, cameraOutside.right)).toEqual([3, 3, 3, 3]);
      expect(heights(root, pieces, cameraOutside.left)).toEqual([1, 1, 3, 3, 3, 3]);
      expect(heights(root, pieces, inside)).toEqual([1, 1, 3, 3, 3, 3]);
    });

    it('a part in a corner is gone from outside either wall and from past the corner', () => {
      const root = joined(REACHING, stone(9.2, 10, 1, -9.5), stone(0, 1, 3));
      const { pieces } = wallPieces(root, box);

      for (const camera of [
        cameraOutside.right,
        new THREE.Vector3(10.1, 5, -10.1),
        cameraOutside.back,
      ])
        expect(heights(root, pieces, camera)).toEqual([3, 3]);
    });

    it('from above the stonework its parts stand in for it, and none of them is gone', () => {
      // the room's box ends at 10; a door ends below it, and a vault at 12 above it
      for (const [highest, top] of [
        [3, 10],
        [11, 12],
      ] as const) {
        const root = joined(REACHING, stone(9.2, 10.2, 1), stone(0, 1, highest));
        const [whole] = root.children[0]!.children as THREE.Mesh[];
        const { pieces } = wallPieces(root, box);
        const drawn = [1, 1, highest, highest];

        expect(heights(root, pieces, new THREE.Vector3(0, top + 0.1, 0))).toEqual(drawn);
        expect(whole!.visible).toBe(false);
        expect(heights(root, pieces, new THREE.Vector3(0, top - 0.1, 0))).toEqual(drawn);
        expect(whole!.visible).toBe(true);
      }
    });

    it('counted face by face, a sheet loses the faces within reach and keeps the rest', () => {
      const faces = REACHING.map((wall) => [...wall, 'faces']);
      // one sheet: the second stone starts where the first one ends
      const root = joined(faces, stone(8, 9.2, 1), stone(9.2, 10, 1));
      const { pieces } = wallPieces(root, box);

      expect(heights(root, pieces, cameraOutside.right)).toHaveLength(2);
      expect(heights(root, pieces, inside)).toHaveLength(4);
    });

    it('from inside, the mesh drawn is the one the room came with, untouched and at no more draws', () => {
      const root = joined(REACHING, stone(9.2, 10.2, 1), stone(0, 1, 3));
      const [whole] = root.children[0]!.children as THREE.Mesh[];
      const { geometry } = whole!;

      const { pieces, added } = wallPieces(root, box);
      hideWithWall(pieces, inside);

      expect(added).toBe(0);
      expect(whole!.geometry).toBe(geometry);
      expect(pieces.filter(({ mesh }) => mesh.visible).map(({ mesh }) => mesh)).toEqual([whole]);
    });

    it('the parts take the tone, over the light switches and with the late picture, and the whole mesh does not', () => {
      const root = joined(REACHING, stone(9.2, 10.2, 1), stone(0, 1, 3));
      root.children[0]!.userData.unlit_tone = [0.25, 0.75];
      const [whole] = root.children[0]!.children as THREE.Mesh[];
      const own = whole!.material as THREE.MeshBasicMaterial;
      const { pieces } = wallPieces(root, box);
      const parts = pieces.filter(({ standsInAt }) => standsInAt !== undefined);
      expect(whole!.material).toBe(own);
      expect(parts).toHaveLength(2);
      for (const { mesh } of parts) expect(mesh.material).not.toBe(own);
      const toned = parts[0]!.mesh.material as THREE.MeshBasicMaterial | undefined;

      // the page does both after the split: the picture on the whole mesh, the switches on every material
      own.map = new THREE.Texture();
      own.customProgramCacheKey = toned!.customProgramCacheKey = () => 'switches';
      toned!.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\nSWITCHES',
        );
      };
      const [stays] = pieces.filter(({ mesh }) => mesh.material === toned);
      const draw = (): void => {
        const none = undefined as never;
        stays!.mesh.onBeforeRender(none, none, none, none, none, none);
      };
      draw();
      const { version } = toned!;
      draw();

      const shader = { fragmentShader: 'void main() {\n#include <map_fragment>\n}' };
      toned!.onBeforeCompile(shader as never, undefined as never);
      expect(toned!.map).toBe(own.map);
      expect(toned!.version).toBe(version); // a second draw compiles nothing
      // with the whole mesh's key, or another place's, three would draw it with that one's program
      expect(toned!.customProgramCacheKey()).toMatch(/^switches.*0\.25000, 0\.75000/);
      expect(shader.fragmentShader).toMatch(/vec2\(0\.25000, 0\.75000\)[^]*SWITCHES/);
      expect(shader.fragmentShader.match(/SWITCHES/g)).toHaveLength(1);
      // ahead of `main` the lines would not compile, and the stonework would not be drawn
      expect(shader.fragmentShader).toMatch(/^void main\(\) \{\n#include <map_fragment>\n/);
    });
  });

  /** What each node of a room's committed file names under `key`: its walls, unless told otherwise. */
  const namedIn = (path: string, key = 'on_walls'): Record<string, unknown> => {
    const file = readFileSync(new URL(`../../public/rooms/${path}`, import.meta.url));
    const { nodes } = JSON.parse(
      file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'),
    ) as { nodes: { name?: string; extras?: Record<string, unknown> }[] };
    const named: Record<string, unknown> = {};
    for (const { name, extras } of nodes)
      if (name !== undefined && extras?.[key] !== undefined) named[name] = extras[key];
    return named;
  };

  it('the scriptorium names its walls for the stonework, the vault, the door and the tapestries', () => {
    const data = JSON.parse(
      readFileSync(new URL('../../rooms/scriptorium/room-data.json', import.meta.url), 'utf8'),
    ) as Record<'on_walls' | 'unlit_tone', Record<string, unknown[]>>;
    expect(namedIn('scriptorium/room.glb')).toEqual(data.on_walls);
    expect(namedIn('scriptorium/room.glb', 'unlit_tone')).toEqual(data.unlit_tone);

    const walls = Object.entries(data.on_walls).map(([name, on]) => [name, on.length]);
    expect(Object.fromEntries(walls)).toEqual({
      room_cloth: 2,
      room_front: 1,
      flame_7: 1,
      room_stone_0: 4,
      room_stone_1: 4,
    });
    expect(Object.keys(data.unlit_tone)).toEqual(['room_stone_0', 'room_stone_1']);
  });

  it('the reading corner names a wall for everything that hangs on one', () => {
    expect(namedIn('reading-corner/room-audition.glb')).toEqual({
      room_shell: [
        ['z', -0.5],
        ['z', 13],
      ],
      room_walls: [
        ['x', -7.89],
        ['x', 9.89],
      ],
      room_frames: [
        ['z', -0.5],
        ['x', 9.89],
      ],
      room_pictures: [
        ['z', -0.5],
        ['x', 9.89],
      ],
      room_map: [['x', -7.89]],
      room_doorway: [['z', 13]],
      room_hall: [['z', 13]],
    });
  });
});
