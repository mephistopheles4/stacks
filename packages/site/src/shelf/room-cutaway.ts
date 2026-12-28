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

/**
 * A wall as the GLB names it: the axis it stands across, where on that axis, and how far into the room what
 * belongs to it may reach. A mesh joined from pieces of the building names a reach, one of hangings none.
 * `faces` is for a sheet that runs on from wall to wall, whose parts are then its triangles.
 */
type Wall = readonly ['x' | 'z', number, number?, 'faces'?];

/** A place in a mesh's baked picture, across and down, each 0 to 1. */
type Place = readonly [number, number];

/** The place of a wall, or of the top of the vault, and which way is out of the room there. */
interface WallPlane {
  readonly axis: 'x' | 'y' | 'z';
  readonly at: number;
  /** 1 when outside is past the wall on its axis, -1 when it is short of it. */
  readonly side: 1 | -1;
}

/** A piece that hangs or stands on the room's walls, or is part of them. One in a corner is on two. */
export interface WallPiece {
  readonly mesh: THREE.Mesh;
  readonly walls: readonly WallPlane[];
  /** The walls of the mesh this is a part of, and its top: it stands in for that mesh while the camera is past one. */
  readonly standsInAt?: readonly WallPlane[];
}

/** Some of a mesh's triangles, as the corners an index holds, and the walls they go away with. */
interface Share {
  readonly corners: readonly number[];
  readonly walls: readonly WallPlane[];
}

/**
 * The pieces that go away with their wall (STACKS-76, STACKS-80, STACKS-81): a mesh whose extras name the
 * walls it is on, as `on_walls`. A frame, a door or a rib has a back, which `stripOuterFaces` leaves, so
 * from outside it would hang in the air where the wall is not drawn. The packer names the node, so the
 * extras are the mesh's or its parent's.
 *
 * The bake joins the frames of several walls into one mesh. Such a mesh is split here, each triangle going
 * to the nearest of the walls it names, into meshes that share its vertices and its material. `added` is
 * how many meshes that made, each of them one more draw.
 *
 * Stonework and the door are joined with things that stay, so their walls name a reach, and the mesh is
 * split by loose part. The whole mesh is what is drawn from inside, as if it were never split: its parts
 * stand in for it only while the camera is outside one of its walls or above it, and `added` leaves them
 * out. The stonework is then seen from behind, so it takes the tone its extras name (`toneUnlit`).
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
  const pieces = found.flatMap(({ mesh, walls }) => {
    const planes = walls.map(([axis, at]): WallPlane => {
      const k = axis === 'x' ? 0 : 2;
      return { axis, at, side: at > (box.min[k] + box.max[k]) / 2 ? 1 : -1 };
    });
    const reaches = walls.flatMap(([, , reach]) => (reach === undefined ? [] : [reach]));
    if (reaches.length === walls.length) {
      const { max } = new THREE.Box3().setFromObject(mesh);
      // the vault stands higher than the room's box, and the door ends far below it
      const top: WallPlane = { axis: 'y', at: Math.max(max.y, box.max[1]), side: 1 };
      const edges = [...planes, top];
      const tone = (mesh.userData.unlit_tone ?? mesh.parent?.userData.unlit_tone) as
        Place | undefined;
      const parts = sharesByPart(mesh, planes, reaches, walls[0]![3] === 'faces').map((share) => {
        const part = partOf(mesh, share);
        if (tone !== undefined) toneUnlit(part.mesh, tone);
        return { ...part, standsInAt: edges };
      });
      return [{ mesh, walls: edges }, ...parts];
    }
    if (walls.length === 1) return [{ mesh, walls: planes }];
    const [own, ...others] = sharesByTriangle(mesh, planes);
    const parts = others.map((share) => partOf(mesh, share));
    mesh.geometry = geometryOf(mesh.geometry, own!.corners);
    return [{ mesh, walls: own!.walls }, ...parts];
  });
  const standIns = pieces.filter(({ standsInAt }) => standsInAt !== undefined).length;
  return { pieces, added: pieces.length - standIns - found.length };
}

/** A mesh's triangles as the vertices of their corners, three to each, and where each vertex is in the room. */
function trianglesOf(mesh: THREE.Mesh): { corners: number[]; places: THREE.Vector3[] } {
  const { index } = mesh.geometry;
  const position = mesh.geometry.getAttribute('position');
  return {
    corners: Array.from({ length: index?.count ?? position.count }, (_, i) => index?.getX(i) ?? i),
    places: Array.from({ length: position.count }, (_, v) =>
      new THREE.Vector3().fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld),
    ),
  };
}

/** Each triangle to the nearest of the walls. */
function sharesByTriangle(mesh: THREE.Mesh, planes: readonly WallPlane[]): Share[] {
  const { corners, places } = trianglesOf(mesh);
  const kept = planes.map((): number[] => []);
  for (let i = 0; i < corners.length; i += 3) {
    const triangle = corners.slice(i, i + 3);
    const away = planes.map(({ axis, at }) =>
      Math.abs(triangle.reduce((sum, v) => sum + places[v]![axis], 0) / 3 - at),
    );
    kept[away.indexOf(Math.min(...away))]!.push(...triangle);
  }
  return planes.map((plane, w) => ({ corners: kept[w]!, walls: [plane] }));
}

/**
 * Which loose part each corner is in. The parts are the stones as they were built: triangles that meet at a
 * place in the room, whether or not they share a vertex.
 */
function loosePartsOf(corners: readonly number[], places: readonly THREE.Vector3[]): number[] {
  const first = new Map<string, number>();
  const up = places.map(({ x, y, z }, v) => {
    const key = `${String(x)},${String(y)},${String(z)}`;
    if (!first.has(key)) first.set(key, v);
    return first.get(key)!;
  });
  const rootOf = (v: number): number => {
    let top = v;
    while (up[top] !== top) top = up[top] = up[up[top]!]!;
    return top;
  };
  for (let i = 0; i < corners.length; i += 3) {
    const root = rootOf(corners[i]!);
    up[rootOf(corners[i + 1]!)] = root;
    up[rootOf(corners[i + 2]!)] = root;
  }
  return corners.map(rootOf);
}

/**
 * Each part whole, to every wall that holds all of it within that wall's reach. A part in a corner goes with
 * either wall, so it does not come back as the camera passes the corner.
 */
function sharesByPart(
  mesh: THREE.Mesh,
  planes: readonly WallPlane[],
  reaches: readonly number[],
  faces: boolean,
): Share[] {
  const { corners, places } = trianglesOf(mesh);
  const parts = faces ? corners.map((_, i) => Math.floor(i / 3)) : loosePartsOf(corners, places);
  // how far into the room each part comes from each wall
  const reached = new Map<number, number[]>();
  corners.forEach((v, i) => {
    const far = reached.get(parts[i]!) ?? planes.map(() => -Infinity);
    planes.forEach(({ axis, at, side }, w) => {
      far[w] = Math.max(far[w]!, (at - places[v]![axis]) * side);
    });
    reached.set(parts[i]!, far);
  });
  const shares = new Map<string, { corners: number[]; walls: WallPlane[] }>();
  corners.forEach((v, i) => {
    const far = reached.get(parts[i]!)!;
    const walls = planes.filter((_, w) => far[w]! <= reaches[w]!);
    const key = walls.map((plane) => planes.indexOf(plane)).join();
    const share = shares.get(key) ?? { corners: [], walls };
    share.corners.push(v);
    shares.set(key, share);
  });
  return [...shares.values()];
}

/** The same vertices, drawing these corners alone. */
function geometryOf(whole: THREE.BufferGeometry, corners: readonly number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(whole.attributes))
    geometry.setAttribute(name, attribute);
  geometry.setIndex([...corners]);
  return geometry;
}

/**
 * Draws a stand-in in the tone of one lit `place` of its baked picture wherever that picture is black: a face
 * that turns away from the room got no light in the bake, and nobody inside sees it. The light switches read
 * their pictures at that place there too, so the tone dims with the stone it is taken from.
 *
 * The material is a copy, so the mesh this stands in for is drawn as it was. The page gives a room's
 * materials their picture and the switches' shader after this runs, so the copy takes both up when it is drawn.
 */
function toneUnlit(part: THREE.Mesh, [across, down]: Place): void {
  const whole = part.material as THREE.MeshBasicMaterial;
  const toned = whole.clone();
  const place = `vec2(${across.toFixed(5)}, ${down.toFixed(5)})`;
  let withTone: THREE.Material['onBeforeCompile'] | undefined;
  const addTone = (): void => {
    const before = toned.onBeforeCompile.bind(toned);
    const key = toned.customProgramCacheKey();
    withTone = (shader, renderer) => {
      before(shader, renderer);
      // the switches' lines come after these, and read their pictures by `vMapUv`
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
float lit = smoothstep(0.002, 0.04, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
diffuseColor.rgb = mix(texture2D(map, ${place}).rgb, diffuseColor.rgb, lit);
vec2 tonedUv = lit < 0.5 ? ${place} : vMapUv;
#define vMapUv tonedUv
#endif`,
      );
    };
    toned.onBeforeCompile = withTone;
    toned.customProgramCacheKey = () => `${key}-toned-${place}`;
  };
  part.material = toned;
  part.onBeforeRender = () => {
    if (toned.map === whole.map && toned.onBeforeCompile === withTone) return;
    toned.map = whole.map;
    if (toned.onBeforeCompile !== withTone) addTone();
    toned.needsUpdate = true;
  };
}

/** A mesh of its own for a share, beside `mesh` and on its material. */
function partOf(mesh: THREE.Mesh, { corners, walls }: Share): WallPiece {
  const part = mesh.clone();
  part.geometry = geometryOf(mesh.geometry, corners);
  mesh.parent?.add(part);
  return { mesh: part, walls };
}

/** Hides each piece while the camera is outside a wall it is on, and shows it again inside. */
export function hideWithWall(pieces: readonly WallPiece[], camera: THREE.Vector3): void {
  const inside = ({ axis, at, side }: WallPlane): boolean => (camera[axis] - at) * side < 0;
  for (const { mesh, walls, standsInAt } of pieces)
    mesh.visible = walls.every(inside) && standsInAt?.every(inside) !== true;
}
