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

  it('the reading corner names a wall for everything that hangs on one', () => {
    const file = readFileSync(
      new URL('../../public/rooms/reading-corner/room-audition.glb', import.meta.url),
    );
    const { nodes } = JSON.parse(
      file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'),
    ) as { nodes: { name?: string; extras?: { on_walls?: unknown } }[] };
    const named = nodes.flatMap(({ name, extras }) =>
      extras?.on_walls === undefined ? [] : [[name, extras.on_walls]],
    );

    expect(Object.fromEntries(named)).toEqual({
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
