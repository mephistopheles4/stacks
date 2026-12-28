// STACKS-73: the reading corner globe's pictures, so that its ball can turn under a light that stays.
//
//   node packages/site/rooms/reading-corner/globe_pictures.mjs
//
// The served room keeps the globe's colour, its light and each switch's share of that light in sheets of
// their own. This lays the ball's part of each out by longitude and latitude about its axis, the layout
// room-globe.ts reads. No bake: run it again when a globe sheet or a globe share changes.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const site = createRequire(path.resolve('packages/site/package.json'));
const three = (name) => import(pathToFileURL(site.resolve(name)));
const THREE = await three('three');
const { GLTFLoader } = await three('three/examples/jsm/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await three('three/examples/jsm/libs/meshopt_decoder.module.js');
const sharp = createRequire(path.resolve('packages/core/package.json'))('sharp');

const room = 'packages/site/public/rooms/reading-corner/';
const lights = 'packages/site/public/room-lights/reading-corner/';
const out = 'packages/site/public/room-globe/reading-corner/';
/** The ball, near enough to pick its triangles by; the fit below says exactly. */
const NEAR = { centre: new THREE.Vector3(8.361, 1.983, 9.21), radius: 1.01 };
/** The pins hold it upright. Longitude 0 looks along +x. */
const AXIS = [0, 1, 0];
const ZERO = [1, 0, 0];
/** Where the upright ring crosses the level one, in parts of the way round: see `smudges`. */
const CROSSINGS = [0.058, 0.557];

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v) => Math.min(1, Math.max(0, v));

// ---- the ball ------------------------------------------------------------------------------------------
const glb = fs.readFileSync(`${room}room-audition.glb`);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(new Uint8Array(glb).buffer, '');
gltf.scene.updateMatrixWorld(true);
const node = gltf.scene.getObjectByName('room_globe');
let mesh;
node.traverse((n) => (mesh = n.isMesh ? n : mesh));
const { position, uv, uv1 } = mesh.geometry.attributes;
const corners = Array.from({ length: position.count }, (_, i) =>
  new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
);
const index = [...mesh.geometry.index.array];
const triangles = index
  .flatMap((_, i) => (i % 3 === 0 ? [index.slice(i, i + 3)] : []))
  .filter((t) =>
    t.every((c) => Math.abs(corners[c].distanceTo(NEAR.centre) / NEAR.radius - 1) < 0.0045),
  );
const box = new THREE.Box3().setFromPoints(triangles.flat().map((c) => corners[c]));
const centre = box.getCenter(new THREE.Vector3());
const reach = triangles.flat().map((c) => corners[c].distanceTo(centre));
const radius = reach.reduce((a, b) => a + b) / reach.length;
console.log(triangles.length, 'triangles, radius', Math.min(...reach), 'to', Math.max(...reach));

/** Where on both layouts of the mesh each texel of a w x h map is drawn from. */
function lay(w, h) {
  const places = { uv: new Float64Array(w * h * 2), uv1: new Float64Array(w * h * 2) };
  const found = new Uint8Array(w * h);
  const d = new THREE.Vector3();
  const faces = triangles.map((t) => {
    const [a, b, c] = t.map((i) => corners[i].clone().sub(centre));
    const m = new THREE.Matrix3(a.x, b.x, c.x, a.y, b.y, c.y, a.z, b.z, c.z).invert();
    return { t, m };
  });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * 2 * Math.PI;
      const lat = Math.PI / 2 - ((y + 0.5) / h) * Math.PI;
      for (const { t, m } of faces) {
        d.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
        d.applyMatrix3(m);
        if (Math.min(d.x, d.y, d.z) < -1e-5) continue;
        const sum = d.x + d.y + d.z;
        const part = [d.x / sum, d.y / sum, d.z / sum];
        const i = y * w + x;
        for (const [name, from] of Object.entries({ uv, uv1 })) {
          places[name][i * 2] = part.reduce((s, p, k) => s + p * from.getX(t[k]), 0);
          places[name][i * 2 + 1] = part.reduce((s, p, k) => s + p * from.getY(t[k]), 0);
        }
        found[i] = 1;
        break;
      }
    }
  if (found.includes(0)) throw new Error('the ball has a hole');
  return places;
}

/** A sheet read at those places, in linear light, between its four nearest texels. */
async function read(file, places) {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const px = new Float64Array((places.length / 2) * 3);
  for (let i = 0; i < places.length / 2; i++) {
    const fx = (places[i * 2] - Math.floor(places[i * 2])) * w - 0.5;
    const fy = (places[i * 2 + 1] - Math.floor(places[i * 2 + 1])) * h - 0.5;
    const [x, y] = [Math.floor(fx), Math.floor(fy)];
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      // prettier-ignore
      const weight = Math.abs(1 - dx - (fx - x)) * Math.abs(1 - dy - (fy - y));
      const k =
        (Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))) * 3;
      for (let c = 0; c < 3; c++) px[i * 3 + c] += weight * lin(data[k + c] / 255);
    }
  }
  return px;
}

/** Smooths over the edges of the pieces a sheet is cut in. It goes round the ball, and stops at the poles. */
function smooth(px, w, h, sigma, channels = 3) {
  const far = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: far * 2 + 1 }, (_, i) =>
    Math.exp(-((i - far) ** 2) / 2 / sigma ** 2),
  );
  const all = kernel.reduce((a, b) => a + b);
  for (const across of [true, false]) {
    const from = px.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < channels; c++) {
          let sum = 0;
          for (let d = -far; d <= far; d++) {
            const at = across
              ? y * w + ((x + d + w) % w)
              : Math.min(h - 1, Math.max(0, y + d)) * w + x;
            sum += from[at * channels + c] * kernel[d + far];
          }
          px[(y * w + x) * channels + c] = sum / all;
        }
  }
  return px;
}

/**
 * The model's own colour has the shadow of its rings painted in. Under the level ring that is the same all
 * the way round, but where the upright ring crosses it there are two dark smudges, and they would turn with
 * the map. This is how dark they are, 1 where there is none: taken out of the colour and put into the light.
 */
function smudges(colour, w, h) {
  const cell = w / 128;
  const [cw, ch] = [128, h / cell];
  const paper = new Float64Array(cw * ch); // the bright end of each cell: the paper between the lines
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      const seen = [];
      for (let y = cy * cell; y < (cy + 1) * cell; y++)
        for (let x = cx * cell; x < (cx + 1) * cell; x++) {
          const k = (y * w + x) * 3;
          seen.push(0.2126 * colour[k] + 0.7152 * colour[k + 1] + 0.0722 * colour[k + 2]);
        }
      seen.sort((a, b) => a - b);
      paper[cy * cw + cx] = seen[Math.floor(seen.length * 0.8)];
    }
  smooth(paper, cw, ch, 1, 1);
  const REACH = 10; // cells to each side of a crossing, about 28 degrees
  const shade = new Float64Array(cw * ch).fill(1);
  for (const crossing of CROSSINGS)
    for (let cy = 0; cy < ch; cy++) {
      const high = Math.abs((cy + 0.5) / ch - 0.5) * 180;
      const row = clamp((30 - high) / 12);
      const at = (cx) => paper[cy * cw + ((cx + cw) % cw)];
      const middle = Math.round(crossing * cw);
      for (let d = -REACH; d <= REACH; d++) {
        const t = (d + REACH) / (2 * REACH);
        const clear = at(middle - REACH) * (1 - t) + at(middle + REACH) * t;
        const dark = Math.min(1, at(middle + d) / clear);
        const near = row * clamp((REACH - Math.abs(d)) / 3);
        shade[cy * cw + ((middle + d + cw) % cw)] = 1 - near * (1 - dark);
      }
    }
  return smooth(shade, cw, ch, 0.8, 1);
}

/** A 128-wide map read at a texel of a wider one. */
function between(map, x, y, w, h) {
  const [mw, mh] = [128, 64];
  const fx = ((x + 0.5) / w) * mw - 0.5;
  const fy = Math.min(mh - 1, Math.max(0, ((y + 0.5) / h) * mh - 0.5));
  const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
  const at = (cx, cy) => map[Math.min(mh - 1, cy) * mw + ((cx + mw) % mw)];
  const [tx, ty] = [fx - x0, fy - y0];
  return (
    (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) +
    (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty
  );
}

async function save(name, px, w, h, quality) {
  const bytes = Buffer.alloc(px.length);
  for (let i = 0; i < px.length; i++) bytes[i] = Math.round(255 * enc(clamp(px[i])));
  const file = `${out}${name}.webp`;
  await sharp(bytes, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality, effort: 6 })
    .toFile(file);
  console.log(name, fs.statSync(file).size);
}

fs.mkdirSync(out, { recursive: true });
const sheet = { ...node.userData };
const [W, H, LW, LH, SW, SH] = [2048, 1024, 512, 256, 256, 128];

const colour = await read(room + sheet.albedo, lay(W, H).uv);
const shade = smudges(colour, W, H);
for (let i = 0; i < W * H; i++) {
  const by = between(shade, i % W, Math.floor(i / W), W, H);
  for (let c = 0; c < 3; c++) colour[i * 3 + c] = Math.min(1, colour[i * 3 + c] / by);
}
await save('colour', colour, W, H, 72);

const light = smooth(await read(room + sheet.lightmap, lay(LW, LH).uv1), LW, LH, 1.5);
for (let i = 0; i < LW * LH; i++) {
  const by = between(shade, i % LW, Math.floor(i / LW), LW, LH);
  for (let c = 0; c < 3; c++) light[i * 3 + c] *= by;
}
await save('light', light, LW, LH, 90);

const { rest, shares, night } = JSON.parse(fs.readFileSync(`${lights}index.json`, 'utf8'))[
  sheet.lightmap
];
const places = lay(SW, SH).uv1;
for (const [name, file] of Object.entries({ rest, ...shares, night: night.picture }))
  await save(`light-${name}`, smooth(await read(lights + file, places), SW, SH, 3), SW, SH, 90);

const ball = {
  centre: centre.toArray(),
  radius,
  axis: AXIS,
  zero: ZERO,
  stored: 1 / (sheet.light_scale ?? 2),
  night: night.scale,
};
// one key to a line, as Prettier has it
const lines = Object.entries(ball).map(([key, value]) => {
  const text = Array.isArray(value) ? `[${value.join(', ')}]` : String(value);
  return `  "${key}": ${text}`;
});
fs.writeFileSync(`${out}ball.json`, `{\n${lines.join(',\n')}\n}\n`);
console.log(ball);
