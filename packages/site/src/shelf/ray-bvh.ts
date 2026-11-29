import * as THREE from 'three';

/** Minimum triangle count before a mesh geometry gets an AABB BVH instead of linear triangle scan. */
export const BVH_MIN_TRIANGLES = 256;

const LEAF_SIZE = 16;
const MAX_DEPTH = 32;

/**
 * Flat typed-array binary AABB BVH over one `THREE.BufferGeometry`'s triangles.
 *
 * `right[node] >= 0` marks an internal node (`left[node]`, `right[node]` are child indices);
 * `right[node] < 0` marks a leaf whose triangle slice in `order` starts at `left[node]` with length `-right[node]`.
 */
export interface MeshBvh {
  readonly geometry: THREE.BufferGeometry;
  readonly order: Uint32Array;
  readonly bounds: Float64Array;
  readonly left: Int32Array;
  readonly right: Int32Array;
}

interface CachedBvh {
  readonly index: THREE.BufferAttribute | null;
  readonly position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  readonly posVersion: number;
  readonly idxVersion: number;
  readonly bvh: MeshBvh;
}

const cache = new WeakMap<THREE.BufferGeometry, CachedBvh>();

interface TriStats {
  readonly triCount: number;
  readonly triBounds: Float64Array;
  readonly triCenters: Float32Array;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _nodeStack = new Int32Array(MAX_DEPTH + 4);
const _distStack = new Float64Array(MAX_DEPTH + 4);

function computeTriStats(geometry: THREE.BufferGeometry): TriStats {
  const position = geometry.getAttribute('position');
  if (position === undefined) {
    return { triCount: 0, triBounds: new Float64Array(0), triCenters: new Float32Array(0) };
  }
  const index = geometry.getIndex();
  const vertexCount = index !== null ? index.count : position.count;
  const triCount = Math.floor(vertexCount / 3);
  const triBounds = new Float64Array(triCount * 6);
  const triCenters = new Float32Array(triCount * 3);

  for (let t = 0; t < triCount; t += 1) {
    const base = t * 3;
    const i0 = index !== null ? index.getX(base) : base;
    const i1 = index !== null ? index.getX(base + 1) : base + 1;
    const i2 = index !== null ? index.getX(base + 2) : base + 2;

    _vA.fromBufferAttribute(position, i0);
    _vB.fromBufferAttribute(position, i1);
    _vC.fromBufferAttribute(position, i2);

    const b = t * 6;
    triBounds[b] = Math.min(_vA.x, _vB.x, _vC.x);
    triBounds[b + 1] = Math.min(_vA.y, _vB.y, _vC.y);
    triBounds[b + 2] = Math.min(_vA.z, _vB.z, _vC.z);
    triBounds[b + 3] = Math.max(_vA.x, _vB.x, _vC.x);
    triBounds[b + 4] = Math.max(_vA.y, _vB.y, _vC.y);
    triBounds[b + 5] = Math.max(_vA.z, _vB.z, _vC.z);

    triCenters[base] = (_vA.x + _vB.x + _vC.x) / 3;
    triCenters[base + 1] = (_vA.y + _vB.y + _vC.y) / 3;
    triCenters[base + 2] = (_vA.z + _vB.z + _vC.z) / 3;
  }

  return { triCount, triBounds, triCenters };
}

function writeNodeBounds(
  bounds: Float64Array,
  nodeIndex: number,
  order: Uint32Array,
  triBounds: Float64Array,
  start: number,
  end: number,
): void {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = start; i < end; i += 1) {
    const b = order[i]! * 6;
    if (triBounds[b]! < minX) minX = triBounds[b]!;
    if (triBounds[b + 1]! < minY) minY = triBounds[b + 1]!;
    if (triBounds[b + 2]! < minZ) minZ = triBounds[b + 2]!;
    if (triBounds[b + 3]! > maxX) maxX = triBounds[b + 3]!;
    if (triBounds[b + 4]! > maxY) maxY = triBounds[b + 4]!;
    if (triBounds[b + 5]! > maxZ) maxZ = triBounds[b + 5]!;
  }
  const dst = nodeIndex * 6;
  bounds[dst] = minX;
  bounds[dst + 1] = minY;
  bounds[dst + 2] = minZ;
  bounds[dst + 3] = maxX;
  bounds[dst + 4] = maxY;
  bounds[dst + 5] = maxZ;
}

function chooseSplitAxis(
  order: Uint32Array,
  triCenters: Float32Array,
  start: number,
  end: number,
): { axis: 0 | 1 | 2; mid: number; extent: number } {
  let cMinX = Infinity;
  let cMinY = Infinity;
  let cMinZ = Infinity;
  let cMaxX = -Infinity;
  let cMaxY = -Infinity;
  let cMaxZ = -Infinity;
  for (let i = start; i < end; i += 1) {
    const c = order[i]! * 3;
    const cx = triCenters[c]!;
    const cy = triCenters[c + 1]!;
    const cz = triCenters[c + 2]!;
    if (cx < cMinX) cMinX = cx;
    if (cy < cMinY) cMinY = cy;
    if (cz < cMinZ) cMinZ = cz;
    if (cx > cMaxX) cMaxX = cx;
    if (cy > cMaxY) cMaxY = cy;
    if (cz > cMaxZ) cMaxZ = cz;
  }
  const ex = cMaxX - cMinX;
  const ey = cMaxY - cMinY;
  const ez = cMaxZ - cMinZ;
  if (ex >= ey && ex >= ez) return { axis: 0, mid: (cMinX + cMaxX) * 0.5, extent: ex };
  if (ey >= ez) return { axis: 1, mid: (cMinY + cMaxY) * 0.5, extent: ey };
  return { axis: 2, mid: (cMinZ + cMaxZ) * 0.5, extent: ez };
}

function partitionMidpoint(
  order: Uint32Array,
  triCenters: Float32Array,
  start: number,
  end: number,
  axis: 0 | 1 | 2,
  mid: number,
): number {
  let i = start;
  let j = end - 1;
  while (i <= j) {
    while (i <= j && triCenters[order[i]! * 3 + axis]! < mid) i += 1;
    while (i <= j && triCenters[order[j]! * 3 + axis]! >= mid) j -= 1;
    if (i < j) {
      const tmp = order[i]!;
      order[i] = order[j]!;
      order[j] = tmp;
      i += 1;
      j -= 1;
    }
  }
  return i === start || i === end ? (start + end) >> 1 : i;
}

/** Builds a flat typed-array AABB BVH over every triangle in `geometry`. */
export function buildMeshBvh(geometry: THREE.BufferGeometry): MeshBvh {
  const { triCount, triBounds, triCenters } = computeTriStats(geometry);
  const order = new Uint32Array(triCount);
  for (let i = 0; i < triCount; i += 1) order[i] = i;

  if (triCount === 0) {
    return {
      geometry,
      order,
      bounds: new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]),
      left: new Int32Array([0]),
      right: new Int32Array([0]),
    };
  }

  const maxNodes = Math.max(1, triCount * 2);
  const bounds = new Float64Array(maxNodes * 6);
  const left = new Int32Array(maxNodes);
  const right = new Int32Array(maxNodes);
  let nextNode = 0;

  const buildNode = (start: number, end: number, depth: number): number => {
    const node = nextNode;
    nextNode += 1;
    writeNodeBounds(bounds, node, order, triBounds, start, end);
    const count = end - start;
    if (count <= LEAF_SIZE || depth >= MAX_DEPTH) {
      left[node] = start;
      right[node] = -count;
      return node;
    }
    const { axis, mid, extent } = chooseSplitAxis(order, triCenters, start, end);
    if (extent < 1e-7) {
      left[node] = start;
      right[node] = -count;
      return node;
    }
    const split = partitionMidpoint(order, triCenters, start, end, axis, mid);
    left[node] = buildNode(start, split, depth + 1);
    right[node] = buildNode(split, end, depth + 1);
    return node;
  };

  buildNode(0, triCount, 0);

  return {
    geometry,
    order,
    bounds: bounds.slice(0, nextNode * 6),
    left: left.slice(0, nextNode),
    right: right.slice(0, nextNode),
  };
}

function attributeVersion(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
): number {
  return 'isInterleavedBufferAttribute' in attribute ? attribute.data.version : attribute.version;
}

/**
 * Returns a cached BVH for `geometry` when it holds at least `minTriangles` triangles, rebuilding
 * automatically if vertex positions or index buffers change.
 */
export function meshBvhFor(
  geometry: THREE.BufferGeometry,
  minTriangles = BVH_MIN_TRIANGLES,
): MeshBvh | undefined {
  const position = geometry.getAttribute('position');
  if (position === undefined) return undefined;
  const index = geometry.getIndex();
  const triCount = Math.floor((index !== null ? index.count : position.count) / 3);
  if (triCount < minTriangles) return undefined;

  const posVersion = attributeVersion(position);
  const idxVersion = index !== null ? index.version : -1;
  const existing = cache.get(geometry);
  if (
    existing !== undefined &&
    existing.position === position &&
    existing.index === index &&
    existing.posVersion === posVersion &&
    existing.idxVersion === idxVersion
  ) {
    return existing.bvh;
  }

  const bvh = buildMeshBvh(geometry);
  cache.set(geometry, { index, position, posVersion, idxVersion, bvh });
  return bvh;
}

/** Near intersection distance along `ray` into node `nodeIndex`'s AABB within `[0, bestT]`, or `Infinity` on miss. */
function rayBoxDistance(
  bounds: Float64Array,
  nodeIndex: number,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  bestT: number,
): number {
  const base = nodeIndex * 6;
  let tmin = 0;
  let tmax = bestT;
  for (let axis = 0; axis < 3; axis += 1) {
    const o = axis === 0 ? ox : axis === 1 ? oy : oz;
    const d = axis === 0 ? dx : axis === 1 ? dy : dz;
    const bMin = bounds[base + axis]!;
    const bMax = bounds[base + 3 + axis]!;
    const inv = 1 / d;
    // Handle axis-aligned rays (`d === 0` or subnormal) without `0 * Infinity = NaN`.
    if (!Number.isFinite(inv)) {
      if (o < bMin || o > bMax) return Infinity;
      continue;
    }
    let t1 = (bMin - o) * inv;
    let t2 = (bMax - o) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/**
 * Finds the closest hit distance along local-space `ray` against `bvh` within `maxDistance`,
 * matching Three.js `Mesh.raycast` culling for `FrontSide`, `BackSide`, and `DoubleSide`.
 */
export function raycastBvh(
  bvh: MeshBvh,
  ray: THREE.Ray,
  side: THREE.Side,
  maxDistance = Infinity,
): number | undefined {
  const position = bvh.geometry.getAttribute('position');
  if (position === undefined || bvh.order.length === 0) return undefined;
  const index = bvh.geometry.getIndex();
  const { bounds, left, right, order } = bvh;
  const ox = ray.origin.x;
  const oy = ray.origin.y;
  const oz = ray.origin.z;
  const dx = ray.direction.x;
  const dy = ray.direction.y;
  const dz = ray.direction.z;

  let bestT = maxDistance;
  let found = false;
  if (rayBoxDistance(bounds, 0, ox, oy, oz, dx, dy, dz, bestT) === Infinity) return undefined;

  const backfaceCulling = side !== THREE.DoubleSide;
  const swapWinding = side === THREE.BackSide;

  _nodeStack[0] = 0;
  _distStack[0] = 0;
  let sp = 1;

  while (sp > 0) {
    sp -= 1;
    const node = _nodeStack[sp]!;
    if (_distStack[sp]! > bestT) continue;

    const r = right[node]!;
    if (r < 0) {
      const start = left[node]!;
      const end = start + -r;
      for (let i = start; i < end; i += 1) {
        const base = order[i]! * 3;
        const i0 = index !== null ? index.getX(base) : base;
        const i1 = index !== null ? index.getX(base + 1) : base + 1;
        const i2 = index !== null ? index.getX(base + 2) : base + 2;
        _vA.fromBufferAttribute(position, i0);
        _vB.fromBufferAttribute(position, i1);
        _vC.fromBufferAttribute(position, i2);
        const point = swapWinding
          ? ray.intersectTriangle(_vC, _vB, _vA, true, _hit)
          : ray.intersectTriangle(_vA, _vB, _vC, backfaceCulling, _hit);
        if (point === null) continue;
        const dist = ray.origin.distanceTo(point);
        if (dist < bestT || (!found && dist === maxDistance)) {
          bestT = dist;
          found = true;
        }
      }
      continue;
    }

    const l = left[node]!;
    const dLeft = rayBoxDistance(bounds, l, ox, oy, oz, dx, dy, dz, bestT);
    const dRight = rayBoxDistance(bounds, r, ox, oy, oz, dx, dy, dz, bestT);

    // Push farther child first so the nearer child pops next and tightens `bestT`.
    if (dLeft !== Infinity && dRight !== Infinity) {
      if (dLeft <= dRight) {
        _nodeStack[sp] = r;
        _distStack[sp] = dRight;
        _nodeStack[sp + 1] = l;
        _distStack[sp + 1] = dLeft;
      } else {
        _nodeStack[sp] = l;
        _distStack[sp] = dLeft;
        _nodeStack[sp + 1] = r;
        _distStack[sp + 1] = dRight;
      }
      sp += 2;
    } else if (dLeft !== Infinity) {
      _nodeStack[sp] = l;
      _distStack[sp] = dLeft;
      sp += 1;
    } else if (dRight !== Infinity) {
      _nodeStack[sp] = r;
      _distStack[sp] = dRight;
      sp += 1;
    }
  }

  return found ? bestT : undefined;
}
