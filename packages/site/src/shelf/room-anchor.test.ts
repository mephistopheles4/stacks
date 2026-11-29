import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { meshBvhFor } from './ray-bvh.ts';
import {
  chooseAnchor,
  createCentrePick,
  panSpeedFor,
  warmCentrePick,
  zoomScaleFor,
} from './room-anchor.ts';
import type { Box, Vec3 } from './room-data.ts';

const room: Box = { min: [-10, 0, -10], max: [10, 10, 10] };
/** A room wide enough that a hit 70 ahead is still in it. */
const wide: Box = { min: [-200, 0, -200], max: [200, 10, 200] };
/** At the room's middle, at its mid height, looking along x (east) or against it (west). */
const from: Vec3 = [0, 5, 0];
const east: Vec3 = [1, 0, 0];
const west: Vec3 = [-1, 0, 0];

describe('chooseAnchor (#637, C2: S5.3)', () => {
  // Each expected distance is derived from S5.3. The rows with a room box were checked against the
  // prototype's `reanchor` (6f66bd5) over the same line of sight; the two with no room box were derived
  // from the spec and not run against the prototype.
  const rows: [string, number | undefined, Box | undefined, Vec3, Vec3, number][] = [
    ['a hit in the room', 7, room, from, east, 7],
    // standing off-centre: the hit at 18.5 lands at x=10.5, inside the margin; the centre is 8 ahead, so
    // a margin of 0 would give 8
    ['a hit just past the wall, inside the margin', 18.5, room, [-8, 5, 0], east, 18.5],
    // the centre is 8 ahead; the hit at 25 lands at x=17, past the margin
    ['a hit beyond the margin with the centre nearer', 25, room, [-8, 5, 0], east, 8],
    // standing outside the room: the hit at 4 lands at x=-26, outside it, and the centre is 30 ahead
    ['a hit beyond the margin with the centre farther', 4, room, [-30, 5, 0], east, 4],
    ['no hit, the centre ahead', undefined, room, [-8, 5, 0], east, 8],
    [
      'the room’s centre behind the camera, with a hit outside the room',
      30,
      room,
      [-3, 5, 0],
      west,
      30,
    ],
    ['the room’s centre behind the camera, with no hit', undefined, room, [-3, 5, 0], west, 6],
    // the centre is behind, the hit at 80 lands at x=-83, outside the room: the hit stands, clamped to 60
    [
      'the room’s centre behind, with a hit outside the room beyond 60',
      80,
      room,
      [-3, 5, 0],
      west,
      60,
    ],
    ['an in-room hit of 0.3 is too near', 0.3, room, from, east, 6],
    ['an in-room hit of 70 is too far', 70, wide, [-90, 5, 0], east, 6],
    ['no room box, a hit of 10', 10, undefined, from, east, 10],
    ['no room box, a hit of 70', 70, undefined, from, east, 6],
  ];
  for (const [name, hit, box, at, direction, expected] of rows) {
    it(`${name}: ${String(expected)} ahead`, () => {
      expect(chooseAnchor(hit, box, at, direction)).toBeCloseTo(expected, 9);
    });
  }
});

describe('panSpeedFor (#637, C4: S5.7)', () => {
  it('is 1, 4, 1 and 1 at reach 0, 0.5, 2 and 10', () => {
    expect([0, 0.5, 2, 10].map(panSpeedFor)).toEqual([1, 4, 1, 1]);
  });
});

describe('zoomScaleFor (#637, C5: S5.6)', () => {
  it('is 1, 1/6, 1, 2 and 40/6 with nothing ahead, and 0.5, 6, 12 and 100 ahead', () => {
    const scales = [undefined, 0.5, 6, 12, 100].map(zoomScaleFor);
    expect(scales[0]).toBe(1);
    expect(scales[1]).toBeCloseTo(1 / 6, 12);
    expect(scales[2]).toBe(1);
    expect(scales[3]).toBe(2);
    expect(scales[4]).toBeCloseTo(40 / 6, 12);
  });
});

describe('createCentrePick (#637)', () => {
  it('skips a mesh under an invisible group and finds the first one that is drawn', () => {
    // CodeRabbit finding on room-anchor.ts: the renderer skips a hidden group's children, but the
    // raycaster does not, so a mesh at 2 under a hidden group must not set the anchor ahead of the one at 8
    const plane = (z: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 10),
        new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      );
      mesh.position.z = z;
      return mesh;
    };
    const scene = new THREE.Scene();
    const hidden = new THREE.Group();
    hidden.visible = false;
    hidden.add(plane(-2));
    scene.add(hidden, plane(-8));
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    expect(createCentrePick(scene, camera)()).toBeCloseTo(8, 9);
  });

  it('C3: matches THREE.Raycaster across transforms, non-uniform/negative scale, multi-material, and hollow boxes', () => {
    const scene = new THREE.Scene();

    // High-poly mesh with non-uniform and mirrored (negative) scale
    const mirrored = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.5, 0.4, 48, 12),
      new THREE.MeshBasicMaterial({ side: THREE.FrontSide }),
    );
    mirrored.position.set(1.5, -0.5, -14);
    mirrored.rotation.set(0.4, 0.9, -0.2);
    mirrored.scale.set(-2, 0.5, 3);

    // Multi-material high-poly mesh
    const multiGeo = new THREE.BoxGeometry(3, 3, 3, 8, 8, 8);
    const multiMat = [
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
      new THREE.MeshBasicMaterial(),
    ];
    const multi = new THREE.Mesh(multiGeo, multiMat);
    multi.position.set(-2, 1, -10);

    // Low-poly mesh (below BVH threshold), visited before `farScaled` so `bestDistance / scale`
    // runs with finite `bestDistance` and `scale !== 1`.
    const lowPoly = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.5, 1.5),
      new THREE.MeshBasicMaterial(),
    );
    lowPoly.position.set(0.2, 0.1, -6);

    // High-poly non-uniformly scaled mesh behind `lowPoly` along the same sightline
    const farScaled = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.5, 0.4, 48, 12),
      new THREE.MeshBasicMaterial({ side: THREE.FrontSide }),
    );
    farScaled.position.set(0.2, 0.1, -12);
    farScaled.scale.set(0.5, 2, 0.5);

    // Hollow room surrounding the camera (inward-facing triangles, like cutaway room walls)
    const roomShell = new THREE.Mesh(
      new THREE.BoxGeometry(30, 20, 30, 8, 8, 8),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide }),
    );

    // Enclosing FrontSide high-poly shell around the camera: rays from inside must cull its back faces
    // and continue through to roomShell rather than returning a false hit on the exit wall.
    const enclosingFront = new THREE.Mesh(
      new THREE.SphereGeometry(5, 24, 16),
      new THREE.MeshBasicMaterial({ side: THREE.FrontSide }),
    );

    // Hidden closer high-poly mesh must be ignored
    const hidden = new THREE.Group();
    hidden.visible = false;
    const hiddenMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2, 24, 16),
      new THREE.MeshBasicMaterial(),
    );
    hiddenMesh.position.set(0, 0, -3);
    hidden.add(hiddenMesh);

    scene.add(mirrored, multi, lowPoly, farScaled, roomShell, enclosingFront, hidden);

    warmCentrePick(scene);
    const warmedMirrored = meshBvhFor(mirrored.geometry);
    expect(warmedMirrored).toBeDefined();
    expect(mirrored.geometry.boundingBox).not.toBeNull();
    expect(mirrored.geometry.boundingSphere).not.toBeNull();
    expect(meshBvhFor(lowPoly.geometry)).toBeUndefined();

    const bvhSpies = [
      vi.spyOn(mirrored, 'raycast'),
      vi.spyOn(farScaled, 'raycast'),
      vi.spyOn(roomShell, 'raycast'),
      vi.spyOn(hiddenMesh, 'raycast'),
    ];

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    const referenceCaster = new THREE.Raycaster();
    const centre = new THREE.Vector2(0, 0);
    const pick = createCentrePick(scene, camera);

    const viewDirections = [
      new THREE.Vector3(0.2, 0.1, -6),
      new THREE.Vector3(1.5, -0.5, -14),
      new THREE.Vector3(-2, 1, -10),
      new THREE.Vector3(10, 4, 8),
      new THREE.Vector3(-12, -5, 10),
    ];

    for (const lookTarget of viewDirections) {
      camera.position.set(0.5, 0.2, 1.5);
      camera.lookAt(lookTarget);
      camera.updateMatrixWorld();
      scene.updateMatrixWorld(true);

      referenceCaster.setFromCamera(centre, camera);
      const expected = referenceCaster.intersectObjects(scene.children, true).find((h) => {
        for (let o: THREE.Object3D | null = h.object; o !== null; o = o.parent) {
          if (!o.visible) return false;
        }
        return true;
      })?.distance;

      for (const spy of bvhSpies) spy.mockClear();
      const actual = pick();
      for (const spy of bvhSpies) expect(spy).toHaveBeenCalledTimes(0);

      expect(actual).toBeDefined();
      expect(expected).toBeDefined();
      expect(actual!).toBeCloseTo(expected!, 5);
    }
    expect(meshBvhFor(mirrored.geometry)).toBe(warmedMirrored);
  });
});
