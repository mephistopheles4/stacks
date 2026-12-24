// Two patches of a baked sheet must not claim the same texel: one of them would show the other's light
// (STACKS-41). `node packages/site/rooms/shared/overlap.mjs <group.glb>...`, on a bake's own files.
//
// It marks the texels whose middle falls inside triangles of two different patches. A patch is what is
// joined on the sheet and in space. Neighbours that touch along an edge claim a line of texels twice, which
// nobody sees, so a sheet fails only when a marked spot is three texels wide both ways.
import fs from 'node:fs';

const SIZE = 4096;
const ARRAYS = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

function readGlb(path) {
  const file = fs.readFileSync(path);
  const length = file.readUInt32LE(12);
  const doc = JSON.parse(file.subarray(20, 20 + length));
  const bin = file.subarray(28 + length);
  const read = (index, width) => {
    const accessor = doc.accessors[index];
    const view = doc.bufferViews[accessor.bufferView];
    const Kind = ARRAYS[accessor.componentType];
    if (view.byteStride !== undefined && view.byteStride !== Kind.BYTES_PER_ELEMENT * width)
      throw new Error(`${path}: interleaved, so not a bake's own file`);
    const from = bin.byteOffset + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return new Kind(bin.buffer.slice(from, from + accessor.count * width * Kind.BYTES_PER_ELEMENT));
  };
  return doc.meshes.flatMap((mesh) =>
    mesh.primitives.map(({ attributes, indices }) => ({
      place: read(attributes.POSITION, 3),
      sheet: read(attributes.TEXCOORD_0, 2),
      index: read(indices, 1),
    })),
  );
}

/** The patch each vertex belongs to, as the number of one of its vertices. */
function patches({ place, sheet, index }) {
  const parent = Int32Array.from({ length: sheet.length / 2 }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const join = (a, b) => (parent[find(a)] = find(b));
  for (let t = 0; t < index.length; t += 3) {
    join(index[t], index[t + 1]);
    join(index[t + 1], index[t + 2]);
  }
  const seen = new Map();
  for (let i = 0; i < parent.length; i++) {
    const uv = [sheet[2 * i], sheet[2 * i + 1]].map((v) => Math.round(v * 1e5));
    const at = [0, 1, 2].map((k) => place[3 * i + k].toFixed(4));
    const key = [...uv, ...at].join();
    if (seen.has(key)) join(i, seen.get(key));
    else seen.set(key, i);
  }
  return Array.from(parent, (_, i) => find(i));
}

/** How many texels are used and claimed twice, how many of those are the middle of a 3 by 3 spot, and where. */
function count(path) {
  const owner = new Int32Array(SIZE * SIZE).fill(-1);
  const marked = new Map(); // a texel claimed twice, and the place in the room of its second claim
  let used = 0;
  let base = 0; // a second primitive's patches are never the first one's
  for (const part of readGlb(path)) {
    const patch = patches(part);
    const { place, sheet, index } = part;
    for (let t = 0; t < index.length; t += 3) {
      const v = [index[t], index[t + 1], index[t + 2]];
      const [x0, x1, x2] = v.map((i) => sheet[2 * i] * SIZE - 0.5);
      const [y0, y1, y2] = v.map((i) => sheet[2 * i + 1] * SIZE - 0.5);
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 1e-9) continue;
      const id = base + patch[v[0]];
      const right = Math.min(SIZE - 1, Math.max(x0, x1, x2));
      const top = Math.min(SIZE - 1, Math.max(y0, y1, y2));
      for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2))); y <= top; y++) {
        for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2))); x <= right; x++) {
          const a = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area;
          const b = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area;
          if (a < 1e-6 || b < 1e-6 || a + b > 1 - 1e-6) continue;
          const texel = y * SIZE + x;
          if (owner[texel] < 0) {
            owner[texel] = id;
            used++;
          } else if (owner[texel] !== id) {
            const at = [0, 1, 2].map((k) => {
              const [p, q, r] = v.map((i) => place[3 * i + k]);
              return (p + (q - p) * a + (r - p) * b).toFixed(1);
            });
            marked.set(texel, at.join());
          }
        }
      }
    }
    base += patch.length;
  }
  const around = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => y * SIZE + x));
  const wide = [...marked.keys()].filter((texel) => around.every((d) => marked.has(texel + d)));
  const spots = new Map();
  for (const texel of wide) spots.set(marked.get(texel), (spots.get(marked.get(texel)) ?? 0) + 1);
  const worst = [...spots].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return { used, twice: marked.size, wide: wide.length, worst };
}

const files = process.argv.slice(2);
if (files.length === 0) throw new Error('usage: node overlap.mjs <group.glb>...');
for (const path of files) {
  const { used, twice, wide, worst } = count(path);
  if (used === 0) throw new Error(`${path}: no texel is used, so this checked nothing`);
  const bad = wide > 0;
  if (bad) process.exitCode = 1;
  const where = bad ? `, most at ${worst.map(([at, n]) => `(${at}): ${n}`).join('  ')}` : '';
  console.log(
    `[overlap] ${bad ? 'FAIL' : 'ok'} ${path}: ${twice} of ${used} texels claimed twice, ${wide} in spots 3 wide${where}`,
  );
}
