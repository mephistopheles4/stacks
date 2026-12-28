// STACKS-62: how much each switch gives every sheet of the reading corner, as small pictures the page adds up.
//
//   node packages/site/rooms/reading-corner/light_shares.mjs <bake folder> <out folder> <size> [quality]
//
// The bake folder is bake_lights.py's. A share is a switch's light over what the served sheet holds there: the
// sheet clips at its brightest, so where more light fell than it holds, the shares add up to more than 1 and
// the page counts them no higher. `night` is not in the served sheet, so it has a scale of its own.
// A switch that gives a sheet nothing a visitor would see has no picture for it.
//
// It prints how far all the lights together are from the served sheet, so a bake in the wrong layout shows.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { dimGlass, evenTint } from './night_light.mjs';

const [from, to, sizeArg, quality = '80'] = process.argv.slice(2);
const n = Number(sizeArg);
const sharp = createRequire(path.resolve('packages/core/package.json'))('sharp');
const served = 'packages/site/public/rooms/reading-corner/';
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LIT = ['lamp', 'candle0', 'candle1', 'candle2', 'desk', 'chandelier', 'rest'];
/** The sheets whose `light_scale` is 4 in build_room.py and dress.py: keep the two alike. The rest have 2. */
const SCALE_4 = new Set(
  'pictures map desk plant desk_props floor_books wallpaper wallpaper_front wallpaper_left wallpaper_right'.split(
    ' ',
  ),
);
/** How strong the night light is, over what bake_lights.py gave it: chosen by eye in the browser. */
const NIGHT = 1.5;
/** One night tint for the chandelier's whole sheet, in place of a share for each colour. */
const NIGHT_TINT = [0.7, 1, 1.7];
/** The dark green panelling: its night light keeps one tint, the average over the sheet. */
const PANELLING = new Set(['walls', 'shell']);
/** The night light on the panelling nears this share of the sheet's own light and never passes it: by eye. */
const MOST_NIGHT = 2;
/** Below this, of 255, a colour of the served sheet is mostly compression noise. */
const NOISY = 40;
/** Above this a texel is a flame, which glows at 12, and not metal or glass that the chandelier lights. */
const FLAME = 3;
/**
 * The front wall's paper is dark behind the door and the clock, where nobody sees it. There the night light is
 * many times the paper's own, which set the scale for the whole sheet and drew the rest of it in coloured blocks.
 * A texel with less than this share of the middle one's light counts as not baked.
 * The rest of that sheet keeps its brightest night light: cut short, the coat stand's shadow turned yellow.
 */
const COVERED = { wallpaper_front: 0.25 };
/** A share this dark, encoded, is not worth a picture. */
const UNSEEN = 4;
fs.mkdirSync(to, { recursive: true });

/** Averaged down to n x n, top row first. */
function shrink(file) {
  const b = fs.readFileSync(file);
  const px = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const size = Math.sqrt(px.length / 3);
  const step = size / n;
  const out = new Float64Array(n * n * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let c = 0; c < 3; c++)
        out[(Math.floor((size - 1 - y) / step) * n + Math.floor(x / step)) * 3 + c] +=
          px[(y * size + x) * 3 + c] / (step * step);
  return out;
}

/** Spreads the baked texels into the empty ones, so a small mip does not pull in black. */
function spread(px, known) {
  for (let pass = 0; pass < 24; pass++) {
    const next = known.slice();
    for (let i = 0; i < n * n; i++) {
      if (known[i]) continue;
      const x = i % n;
      const near = [x > 0 && i - 1, x < n - 1 && i + 1, i >= n && i - n, i < n * n - n && i + n];
      const filled = near.filter((j) => j !== false && known[j]);
      if (filled.length === 0) continue;
      for (let c = 0; c < 3; c++)
        px[i * 3 + c] = filled.reduce((s, j) => s + px[j * 3 + c], 0) / filled.length;
      next[i] = 1;
    }
    known = next;
  }
}

/** Smooths the bake's noise: a light-only sheet is soft, so its shares can be. Empty texels stay out. */
function smooth(px, known) {
  const kernel = [1, 4, 7, 4, 1];
  for (const stride of [1, n]) {
    const before = px.slice();
    for (let i = 0; i < n * n; i++) {
      if (!known[i]) continue;
      const sum = [0, 0, 0];
      let weight = 0;
      for (let d = -2; d <= 2; d++) {
        const j = i + d * stride;
        if (j < 0 || j >= n * n || !known[j]) continue;
        if (stride === 1 && Math.floor(j / n) !== Math.floor(i / n)) continue;
        for (let c = 0; c < 3; c++) sum[c] += before[j * 3 + c] * kernel[d + 2];
        weight += kernel[d + 2];
      }
      for (let c = 0; c < 3; c++) px[i * 3 + c] = sum[c] / weight;
    }
  }
}

const luminance = (px, k) => 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];

/** A sheet's colour over its own luminance, averaged over the baked texels. */
function averageTint(px, known) {
  const sum = [0, 0, 0];
  for (let k = 0; k < px.length; k += 3)
    if (known[k / 3]) sum.forEach((_, c) => (sum[c] += px[k + c]));
  const grey = luminance(sum, 0);
  return sum.map((v) => v / grey);
}

/** Gives every texel the same colour, and leaves how bright it is. */
function oneTint(px, tint) {
  for (let k = 0; k < px.length; k += 3) {
    const grey = luminance(px, k);
    for (let c = 0; c < 3; c++) px[k + c] = grey * tint[c];
  }
}

const index = {};
const bytes = Object.fromEntries([...LIT, 'night'].map((id) => [id, 0]));
const parts = fs
  .readdirSync(from)
  .filter((f) => f.endsWith('-rest.f32'))
  .map((f) => f.slice(0, -'-rest.f32'.length));
for (const part of parts) {
  const read = (id) => {
    const file = path.join(from, `${part}-${id}.f32`);
    return fs.existsSync(file) ? shrink(file) : undefined;
  };
  const lit = new Map(LIT.map((id) => [id, read(id)]).filter(([, px]) => px));
  const night = read('night');
  const light = fs.existsSync(`${served}light/room-audition-${part}.webp`);
  const sheet = `${light ? 'light' : 'bake'}/room-audition-${part}.webp`;
  const real = await sharp(served + sheet)
    .removeAlpha()
    .resize(n, n, { fit: 'fill' })
    .raw()
    .toBuffer();
  const most = light ? (SCALE_4.has(part) ? 4 : 2) : 1; // the light a served sheet's 255 stands for
  const total = (k) => [...lit.values()].reduce((sum, px) => sum + px[k], 0);
  const known = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++)
    known[i] = total(i * 3) + total(i * 3 + 1) + total(i * 3 + 2) < 1e-5 ? 0 : 1;
  if (!known.includes(1)) throw new Error(`${part}: the bake is black`);
  if (COVERED[part]) {
    const grey = (i) => total(i * 3) + total(i * 3 + 1) + total(i * 3 + 2);
    const all = Array.from(known.keys(), grey).sort((a, b) => a - b);
    const least = COVERED[part] * all[all.length >> 1];
    for (let i = 0; i < n * n; i++) if (grey(i) < least) known[i] = 0;
  }
  if (part.startsWith('wallpaper'))
    for (let i = 0; i < 3; i++) for (const px of [...lit.values(), night]) smooth(px, known);

  // the chandelier's flames are solid shapes that glow: unlit, they would stand there white in the night light.
  // How much they keep was chosen by eye
  const flames = part === 'chandelier' ? lit.get('chandelier') : undefined;
  if (flames)
    for (let k = 0; k < night.length; k++) if (flames[k - (k % 3) + 1] > FLAME) night[k] *= 0.06;

  let off = 0;
  let count = 0;
  for (let k = 0; k < n * n * 3; k++) {
    if (!known[Math.floor(k / 3)]) continue;
    const all = total(k) + 1e-6;
    off += Math.abs(real[k] - 255 * srgb(Math.min(1, all / most)));
    count++;
    const held = Math.min(all, most);
    for (const px of [...lit.values(), night]) px[k] = px[k] / held;
  }
  // The chandelier's bake is far from its served sheet, and a night share of its own for each colour drew the
  // glass bowls green, blue and yellow. One tint for the whole sheet keeps the colours it is served in.
  if (flames) oneTint(night, NIGHT_TINT);

  // Where the served sheet is nearly black in one colour, the page would multiply its compression noise
  // into blotches. There the night light keeps nearer to its own grey.
  for (let k = 0; k < night.length; k += 3) {
    const grey = luminance(night, k);
    for (let c = k; c < k + 3; c++) {
      const dark = Math.min(1, Math.max(0, (NOISY - real[c]) / (NOISY / 2)));
      night[c] += dark * (Math.min(night[c], 1.5 * grey) - night[c]);
    }
  }
  // Blue patches stayed on the dark panelling. This comes after the step above, or the near-black texels,
  // whose blue share is far too high, would set the average.
  if (PANELLING.has(part)) {
    oneTint(night, averageTint(night, known));
    // Right of the desk the served sheet is so dark that the night light would lift its compression blocks
    // into view. Held back, that corner falls into shadow.
    for (let k = 0; k < night.length; k += 3) {
      const held = MOST_NIGHT / (MOST_NIGHT + luminance(night, k));
      for (let c = k; c < k + 3; c++) night[c] *= held;
    }
  }

  if (part === 'desk_glints') dimGlass(night, real, n);

  const nights = night.filter((_, k) => known[Math.floor(k / 3)]).sort((a, b) => a - b);
  const nightScale = Math.max(
    0.05,
    Number(nights[Math.floor(nights.length * (COVERED[part] ? 0.9999 : 0.995))].toPrecision(3)),
  );
  if (part === 'desk_props') {
    // cut to what the picture can hold first: that cut is what turns the light yellow
    for (let k = 0; k < night.length; k++) night[k] = Math.min(night[k], nightScale);
    evenTint(night, real);
  }
  const files = {};
  for (const [id, px] of [...lit, ['night', night]]) {
    spread(px, known);
    const out = Buffer.alloc(n * n * 3);
    for (let k = 0; k < out.length; k++) {
      const share = px[k] / (id === 'night' ? nightScale : 1);
      out[k] = Math.round(255 * srgb(Math.min(1, Math.max(0, share))));
    }
    const brightest = out.toSorted()[Math.floor(out.length * 0.999)];
    if (id !== 'rest' && brightest <= UNSEEN) continue;
    const file = `${part}-${id}.webp`;
    await sharp(out, { raw: { width: n, height: n, channels: 3 } })
      // `rest` and `night` are all there is to see with every switch out, so they keep their colour
      .webp(
        ['rest', 'night'].includes(id)
          ? { quality: 95, smartSubsample: true }
          : { quality: Number(quality) },
      )
      .toFile(path.join(to, file));
    bytes[id] += fs.statSync(path.join(to, file)).size;
    files[id] = file;
  }
  const { rest, night: nightFile, ...shares } = files;
  index[sheet] = {
    rest,
    shares,
    ...(nightFile && { night: { picture: nightFile, scale: nightScale * NIGHT } }),
  };
  console.log(
    part.padEnd(16),
    `${(off / count).toFixed(1)} of 255 from the served sheet; pictures: ${Object.keys(files).join(' ')}`,
  );
}
fs.writeFileSync(path.join(to, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(parts.length, 'sheets, bytes', bytes);
