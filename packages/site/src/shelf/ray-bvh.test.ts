import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BVH_MIN_TRIANGLES, buildMeshBvh, meshBvhFor, raycastBvh } from './ray-bvh.ts';

function threeClosestDistance(
  geometry: THREE.BufferGeometry,
  side: THREE.Side,
  ray: THREE.Ray,
  far = Infinity,
): number | undefined {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side }));
  const caster = new THREE.Raycaster(ray.origin.clone(), ray.direction.clone(), 0, far);
  const hits = caster.intersectObject(mesh, false);
  return hits[0]?.distance;
}

function expectMatchesThree(
  geometry: THREE.BufferGeometry,
  side: THREE.Side,
  rays: readonly THREE.Ray[],
  far = Infinity,
): void {
  const bvh = buildMeshBvh(geometry);
  for (const ray of rays) {
    const actual = raycastBvh(bvh, ray, side, far);
    const expected = threeClosestDistance(geometry, side, ray, far);
    if (expected === undefined) {
      expect(actual).toBeUndefined();
    } else {
      expect(actual).toBeDefined();
      expect(actual).toBeCloseTo(expected, 5);
    }
  }
}

describe('raycastBvh', () => {
  it('matches THREE.Raycaster across indexed high-poly geometry', () => {
    const geometry = new THREE.TorusKnotGeometry(2, 0.5, 64, 16);
    const rays: THREE.Ray[] = [];
    for (let x = -3; x <= 3; x += 1) {
      for (let y = -3; y <= 3; y += 1) {
        const origin = new THREE.Vector3(x * 0.8, y * 0.8, 10);
        const dir = new THREE.Vector3(
          x * 0.1 - origin.x * 0.05,
          y * 0.1 - origin.y * 0.05,
          -1,
        ).normalize();
        rays.push(new THREE.Ray(origin, dir));
      }
    }
    expectMatchesThree(geometry, THREE.FrontSide, rays);
    geometry.dispose();
  });

  it('matches THREE.Raycaster on non-indexed geometry', () => {
    const indexed = new THREE.SphereGeometry(2, 24, 16);
    const geometry = indexed.toNonIndexed();
    indexed.dispose();
    const rays = [
      new THREE.Ray(new THREE.Vector3(0, 0, 8), new THREE.Vector3(0, 0, -1)),
      new THREE.Ray(new THREE.Vector3(1.2, 0.7, 8), new THREE.Vector3(0, 0, -1)),
      new THREE.Ray(new THREE.Vector3(4, 4, 8), new THREE.Vector3(0, 0, -1)),
    ];
    expectMatchesThree(geometry, THREE.FrontSide, rays);
    geometry.dispose();
  });

  it('honors FrontSide, BackSide, and DoubleSide from outside and inside', () => {
    const geometry = new THREE.SphereGeometry(4, 24, 16);
    const rays = [
      // Outside looking at center
      new THREE.Ray(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1)),
      // Inside looking out
      new THREE.Ray(new THREE.Vector3(0.3, -0.2, 0.1), new THREE.Vector3(0.4, 0.3, -1).normalize()),
    ];
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
      expectMatchesThree(geometry, side, rays);
    }
    geometry.dispose();
  });

  it('handles axis-aligned rays and rays grazing AABB planes without NaN', () => {
    const geometry = new THREE.BoxGeometry(2, 2, 2, 8, 8, 8);
    const rays = [
      new THREE.Ray(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1)),
      new THREE.Ray(new THREE.Vector3(5, 0, 0), new THREE.Vector3(-1, 0, 0)),
      new THREE.Ray(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, -1, 0)),
      // Coplanar with x=1 face of the box AABB
      new THREE.Ray(new THREE.Vector3(1, 0, 5), new THREE.Vector3(0, 0, -1)),
      // Grazing outside
      new THREE.Ray(new THREE.Vector3(1.01, 0, 5), new THREE.Vector3(0, 0, -1)),
    ];
    expectMatchesThree(geometry, THREE.DoubleSide, rays);
    geometry.dispose();
  });

  it('prunes hits past maxDistance and keeps closer and exact-boundary hits', () => {
    const geometry = new THREE.SphereGeometry(2, 24, 16);
    const bvh = buildMeshBvh(geometry);
    const ray = new THREE.Ray(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1));
    // Nearest surface is at z=2 -> distance 8
    expect(raycastBvh(bvh, ray, THREE.FrontSide, 7.5)).toBeUndefined();
    const hit = raycastBvh(bvh, ray, THREE.FrontSide, 8.5);
    expect(hit).toBeCloseTo(8, 5);
    geometry.dispose();

    const plane = new THREE.PlaneGeometry(4, 4);
    plane.translate(0, 0, 2);
    const planeBvh = buildMeshBvh(plane);
    expect(raycastBvh(planeBvh, ray, THREE.FrontSide, 8)).toBe(8);
    expect(raycastBvh(planeBvh, ray, THREE.FrontSide, 8 - 1e-6)).toBeUndefined();
    plane.dispose();

    // Float64 bounds must not round inward past Float32 precision (`Math.fround(1 + 5e-8) === 1`).
    const f64X = 1 + 5e-8;
    expect(Math.fround(f64X)).toBeLessThan(f64X);
    const f64Geo = new THREE.BufferGeometry();
    f64Geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float64Array([f64X, -1, 0, f64X, 1, 0, 1 - 5e-8, 0, 0]), 3),
    );
    const f64Bvh = buildMeshBvh(f64Geo);
    const f64Ray = new THREE.Ray(new THREE.Vector3(1 + 2.5e-8, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(raycastBvh(f64Bvh, f64Ray, THREE.DoubleSide)).toBeCloseTo(5, 9);
    f64Geo.dispose();
  });
});

describe('raycastBvh in a cluttered room', () => {
  /** A repeatable run of numbers from 0 to 1, so a failure is the same failure every time. */
  const numbers = (seed: number): (() => number) => {
    let state = seed;
    return () => {
      state = (state * 1664525 + 1013904223) % 4294967296;
      return state / 4294967296;
    };
  };

  it('finds the nearest surface from every side, and none past the reach it was given', () => {
    const next = numbers(9);
    const spread = (size: number): number => (next() - 0.5) * size;
    const corners: number[] = [];
    for (let t = 0; t < 700; t += 1) {
      const middle = [spread(5), spread(5), spread(5)];
      for (let v = 0; v < 3; v += 1) for (const m of middle) corners.push(m + spread(1.4));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));

    const rays: THREE.Ray[] = [];
    for (let i = 0; i < 160; i += 1) {
      const origin = new THREE.Vector3(spread(2), spread(2), spread(2)).normalize();
      const towards = new THREE.Vector3(spread(4), spread(4), spread(4));
      origin.multiplyScalar(i % 4 === 0 ? 1 : 9);
      rays.push(new THREE.Ray(origin, towards.sub(origin).normalize()));
    }
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) {
      for (const far of [Infinity, 8, 3, 1]) expectMatchesThree(geometry, side, rays, far);
    }
    geometry.dispose();
  });

  it('hits a pile of surfaces that lie exactly on each other', () => {
    const one = [-1, -1, 0, 1, -1, 0, 0, 1, 0];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(Array.from({ length: 40 }, () => one).flat(), 3),
    );
    const ray = new THREE.Ray(new THREE.Vector3(0, 0, 4), new THREE.Vector3(0, 0, -1));
    expectMatchesThree(geometry, THREE.FrontSide, [ray]);
    geometry.dispose();
  });
});

describe('meshBvhFor', () => {
  const triCountGeometry = (triCount: number): THREE.BufferGeometry => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triCount * 9), 3));
    return geo;
  };

  it('returns undefined below threshold and caches/invalidates above it', () => {
    const below = triCountGeometry(BVH_MIN_TRIANGLES - 1);
    const atThreshold = triCountGeometry(BVH_MIN_TRIANGLES);
    expect(meshBvhFor(below)).toBeUndefined();
    expect(meshBvhFor(atThreshold)).toBeDefined();
    below.dispose();
    atThreshold.dispose();

    const large = new THREE.SphereGeometry(1, 16, 12);
    const first = meshBvhFor(large);
    expect(first).toBeDefined();
    expect(meshBvhFor(large)).toBe(first);

    const pos = large.getAttribute('position') as THREE.BufferAttribute;
    pos.needsUpdate = true;
    const afterPosEdit = meshBvhFor(large);
    expect(afterPosEdit).toBeDefined();
    expect(afterPosEdit).not.toBe(first);

    large.getIndex()!.needsUpdate = true;
    const afterIndexEdit = meshBvhFor(large);
    expect(afterIndexEdit).toBeDefined();
    expect(afterIndexEdit).not.toBe(afterPosEdit);

    large.setIndex(large.getIndex()!.clone());
    const afterIndexSwap = meshBvhFor(large);
    expect(afterIndexSwap).toBeDefined();
    expect(afterIndexSwap).not.toBe(afterIndexEdit);
    large.dispose();
  });

  it('looks at the new shape when a mesh is given new points or new triangles', () => {
    // New attributes start at version 0, as the old ones did: the version alone says nothing changed.
    const ray = new THREE.Ray(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, -1));
    const reach = (geometry: THREE.BufferGeometry): number | undefined => {
      const bvh = meshBvhFor(geometry);
      return bvh === undefined ? undefined : raycastBvh(bvh, ray, THREE.DoubleSide);
    };
    // first off to one side, where the ray misses it, then straight ahead
    const geometry = new THREE.SphereGeometry(4, 24, 16).translate(20, 0, 0);
    const aside = geometry.getAttribute('position');
    geometry.setAttribute('position', aside.clone());
    expect(reach(geometry)).toBeUndefined();
    geometry.setAttribute(
      'position',
      aside.clone().applyMatrix4(new THREE.Matrix4().makeTranslation(-20, 0, 0)),
    );
    expect(reach(geometry)).toBeCloseTo(6, 5);

    const triangles = Array.from(geometry.getIndex()!.array);
    const behind = triangles.filter((_, i) => {
      const first = Math.floor(i / 3) * 3;
      const z = [0, 1, 2].map((v) => geometry.getAttribute('position').getZ(triangles[first + v]!));
      return Math.max(...z) <= 1e-6;
    });
    geometry.setIndex(new THREE.Uint16BufferAttribute(behind, 1));
    expect(reach(geometry)).toBeCloseTo(14, 5);
    geometry.dispose();
  });
});
