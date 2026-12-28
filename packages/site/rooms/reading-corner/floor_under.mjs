// STACKS-76: lights the floor under what stands on the front wall, for a camera outside that wall.
//
//   node packages/site/rooms/reading-corner/floor_under.mjs
//
// The page hides the door, the clock and the coat stand while the camera is outside their wall, and no
// light reached the floor under them, so their feet were left as black holes. Those texels take the light
// round them instead. Inside the room the pieces cover them, and the soft shadows about them stay. Run it
// once after a bake, before the encode and the light shares: a second run finds nothing left to fill.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const sharp = createRequire(path.resolve('packages/core/package.json'))('sharp');
const file = 'packages/site/public/rooms/reading-corner/light/room-audition-floor.webp';
/** The strip of floor they stand on, in the room's units: the skirting covers what lies nearer the wall. */
const STRIP = { left: -4.6, right: 6.2, near: 11, wall: 12.9 };
/** Of 255: under a foot the floor holds less, and in the darkest shadow beside one it holds more. */
const COVERED = 32;

const { width, height } = await sharp(file).metadata();
// the floor's light is laid out over 34 by 22 units, its back edge half a unit behind the back wall's face
const px = (x) => Math.round(((x + 17) / 34) * width);
const py = (z) => Math.round(((z + 0.5) / 22) * height);
const area = {
  left: px(STRIP.left),
  top: py(STRIP.near),
  width: px(STRIP.right) - px(STRIP.left),
  height: py(STRIP.wall) - py(STRIP.near),
};
const { data } = await sharp(file)
  .removeAlpha()
  .extract(area)
  .raw()
  .toBuffer({ resolveWithObject: true });

/** Halves the strip until nothing is empty, then hands each empty texel the average found above it. */
function fill(px, known, w, h) {
  if (!known.includes(0) || (w === 1 && h === 1)) return;
  const [w2, h2] = [Math.ceil(w / 2), Math.ceil(h / 2)];
  const small = new Float32Array(w2 * h2 * 3);
  const count = new Float32Array(w2 * h2);
  const above = (i) => Math.floor(Math.floor(i / w) / 2) * w2 + Math.floor((i % w) / 2);
  for (let i = 0; i < w * h; i++) {
    if (!known[i]) continue;
    count[above(i)] += 1;
    for (let c = 0; c < 3; c++) small[above(i) * 3 + c] += px[i * 3 + c];
  }
  for (let j = 0; j < w2 * h2; j++)
    for (let c = 0; c < 3; c++) small[j * 3 + c] /= Math.max(1, count[j]);
  fill(
    small,
    Uint8Array.from(count, (n) => (n > 0 ? 1 : 0)),
    w2,
    h2,
  );
  for (let i = 0; i < w * h; i++)
    if (!known[i]) for (let c = 0; c < 3; c++) px[i * 3 + c] = small[above(i) * 3 + c];
}

const light = Float32Array.from(data);
const known = new Uint8Array(area.width * area.height);
for (let i = 0; i < known.length; i++)
  known[i] = Math.max(light[i * 3], light[i * 3 + 1], light[i * 3 + 2]) < COVERED ? 0 : 1;
const empty = known.filter((k) => k === 0).length;
fill(light, known, area.width, area.height);
if (empty > 0) {
  const strip = { width: area.width, height: area.height, channels: 3 };
  let patch = sharp(Buffer.from(light.map((v) => Math.round(v))), { raw: strip });
  // the averages are square: a blur of the filled texels alone hides their edges
  const soft = await patch.clone().blur(9).raw().toBuffer();
  patch = Buffer.from(light.map((v, k) => Math.round(known[Math.floor(k / 3)] ? v : soft[k])));
  const out = await sharp(file)
    .removeAlpha()
    .composite([{ input: patch, raw: strip, left: area.left, top: area.top }])
    .webp({ quality: 88 })
    .toBuffer();
  fs.writeFileSync(file, out);
}
console.log(`[room] floor: ${empty} of ${known.length} texels were covered`);
