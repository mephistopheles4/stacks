import * as THREE from 'three';
import { type Box, CUTAWAY_NAMES } from './room-data.ts';

/**
 * Drops the faces of the room's walls, panelling, trim, ceiling and floor that point out of the room, so
 * every wall is drawn from the inside only and a camera outside sees through the ones between it and the
 * room (#637, ADR-0193). A face points out when it points away from the room's centre on its own
 * axis: a vertical face by its horizontal normal, a horizontal one by its vertical normal.
 *
 * **It changes geometry only**: no mesh is added or removed and no material changes, so the draw count and
 * the shadow-map readers are what they were. Which meshes are cut is `CUTAWAY_NAMES`' rule. It runs once,
 * on the loaded group before it enters the scene. Each cut mesh gets a geometry of its own with the same
 * attributes and a shorter index, and the geometry it replaces is disposed once no mesh in the group
 * still uses it (`GLTFLoader` may share one geometry across meshes).
 *
 * Returns how many triangles were dropped.
 */
export function stripOuterFaces(root: THREE.Object3D, box: Box): number {
  root.updateMatrixWorld(true);
  const centre = new THREE.Vector3(
    (box.min[0] + box.max[0]) / 2,
    (box.min[1] + box.max[1]) / 2,
    (box.min[2] + box.max[2]) / 2,
  );
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const replaced = new Set<THREE.BufferGeometry>();
  let dropped = 0;
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh !== true) return;
    if (!CUTAWAY_NAMES.test(mesh.parent?.name ?? mesh.name)) return;
    const geometry = mesh.geometry;
    // a mirrored node reverses every face's winding and three flips its front-face test to match, so the normal flips with it
    const mirrored = mesh.matrixWorld.determinant() < 0;
    const position = geometry.getAttribute('position');
    const { index } = geometry;
    const count = index === null ? position.count : index.count;
    const vertex = (i: number): number => (index === null ? i : index.getX(i));
    const kept: number[] = [];
    // a mesh with several materials draws them as groups of the index: they are rebuilt over what is kept
    const original = geometry.groups;
    const counts = original.map(() => 0);
    for (let i = 0; i < count; i += 3) {
      const [i0, i1, i2] = [vertex(i), vertex(i + 1), vertex(i + 2)];
      a.fromBufferAttribute(position, i0).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, i1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, i2).applyMatrix4(mesh.matrixWorld);
      n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
      if (mirrored) n.negate();
      mid.copy(a).add(b).add(c).divideScalar(3).sub(centre);
      const outward = Math.abs(n.y) > 0.5 ? n.y * mid.y > 0 : n.x * mid.x + n.z * mid.z > 0;
      if (outward) {
        dropped += 1;
        continue;
      }
      const g = original.findIndex(({ start, count: size }) => i >= start && i < start + size);
      if (g >= 0) counts[g]! += 3;
      kept.push(i0, i1, i2);
    }
    const stripped = geometry.clone();
    stripped.setIndex(kept);
    stripped.clearGroups();
    let start = 0;
    original.forEach(({ materialIndex }, g) => {
      stripped.addGroup(start, counts[g]!, materialIndex);
      start += counts[g]!;
    });
    mesh.geometry = stripped;
    replaced.add(geometry);
  });
  // a geometry another mesh still draws stays; the rest are let go of
  const inUse = new Set<THREE.BufferGeometry>();
  root.traverse((object) => {
    if ((object as THREE.Mesh).isMesh === true) inUse.add((object as THREE.Mesh).geometry);
  });
  for (const geometry of replaced) if (!inUse.has(geometry)) geometry.dispose();
  return dropped;
}

/** A wall as the GLB names it: the axis it stands across, and where on that axis. */
type Wall = readonly ['x' | 'z', number];

/** A piece that hangs or stands on one of the room's walls, and that wall. */
export interface WallPiece {
  readonly mesh: THREE.Mesh;
  readonly axis: 'x' | 'z';
  readonly at: number;
  /** 1 when outside is past the wall on its axis, -1 when it is short of it. */
  readonly side: 1 | -1;
}

/**
 * The pieces that go away with their wall (STACKS-76, STACKS-80): a mesh whose extras name the walls it is
 * on, as `on_walls`. A frame or a door has a back, which `stripOuterFaces` leaves, so from outside it would
 * hang in the air where the wall is not drawn. The packer names the node, so the extras are the mesh's or
 * its parent's.
 *
 * The bake joins the frames of several walls into one mesh. Such a mesh is split here, each triangle going
 * to the nearest of the walls it names, into meshes that share its vertices and its material. `added` is
 * how many meshes that made, each of them one more draw.
 */
export function wallPieces(
  root: THREE.Object3D,
  box: Box,
): { readonly pieces: WallPiece[]; readonly added: number } {
  root.updateMatrixWorld(true);
  const found: { mesh: THREE.Mesh; walls: readonly Wall[] }[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh !== true) return;
    const walls = (mesh.userData.on_walls ?? mesh.parent?.userData.on_walls) as
      readonly Wall[] | undefined;
    if (walls !== undefined) found.push({ mesh, walls });
  });
  // after the walk: a split adds meshes to the group being walked
  const pieces = found.flatMap(({ mesh, walls }) =>
    splitByWall(mesh, walls).map(({ part, wall: [axis, at] }): WallPiece => {
      const k = axis === 'x' ? 0 : 2;
      return { mesh: part, axis, at, side: at > (box.min[k] + box.max[k]) / 2 ? 1 : -1 };
    }),
  );
  return { pieces, added: pieces.length - found.length };
}

/** One mesh for each wall, the first of them `mesh` itself. */
function splitByWall(mesh: THREE.Mesh, walls: readonly Wall[]): { part: THREE.Mesh; wall: Wall }[] {
  if (walls.length === 1) return walls.map((wall) => ({ part: mesh, wall }));
  const whole = mesh.geometry;
  const position = whole.getAttribute('position');
  const { index } = whole;
  const vertex = (i: number): number => (index === null ? i : index.getX(i));
  const kept = walls.map((): number[] => []);
  const corner = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const triangle = [vertex(i), vertex(i + 1), vertex(i + 2)];
    mid.set(0, 0, 0);
    for (const v of triangle) mid.add(corner.fromBufferAttribute(position, v));
    mid.divideScalar(3).applyMatrix4(mesh.matrixWorld);
    const away = walls.map(([axis, at]) => Math.abs(mid[axis] - at));
    kept[away.indexOf(Math.min(...away))]!.push(...triangle);
  }
  return walls.map((wall, w) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(whole.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(kept[w]!);
    if (w === 0) {
      mesh.geometry = geometry;
      return { part: mesh, wall };
    }
    const part = mesh.clone();
    part.geometry = geometry;
    mesh.parent?.add(part);
    return { part, wall };
  });
}

/** Hides each piece while the camera is outside its wall, and shows it again inside. */
export function hideWithWall(pieces: readonly WallPiece[], camera: THREE.Vector3): void {
  for (const { mesh, axis, at, side } of pieces) mesh.visible = (camera[axis] - at) * side < 0;
}
