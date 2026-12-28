// STACKS-59: how much of a room's baked light each switch gives, as small pictures the page adds up.
//
//   node packages/site/rooms/shared/light_shares.mjs <bake folder> <out folder> <size>[,<sheet>=<size>...] <switch,switch,...> [sheet,...]
//
// The size is the side of every picture in pixels, and `cloth=1024` gives one sheet its own: a sheet cut
// into narrow patches, or one with detail in a part the lit sheet shows as plain white, needs more.
//
// The bake folder holds <sheet>-on.png with every light burning, <sheet>-<switch>.png with that
// switch's lights out, and <sheet>-none.png with all of them out (scriptorium/bake_switch.py). Light
// adds up, so a texel's light is what cannot be switched off plus each switch's own part. This writes
// each part as a share of the whole, <sheet>-<switch>.webp and <sheet>-rest.webp, sRGB-encoded, and
// index.json. A switch that gives a sheet nothing gets no picture. The page multiplies the room's sheet by (shares still lit) / (all the shares): exactly 1
// with every light on, whatever the encoding lost.
//
// It prints how far that lands from the real all-out bake, in steps of 255.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [from, to, size, list, only] = process.argv.slice(2);
const [common, ...own] = (size ?? '').split(',');
const sizes = new Map(own.map((entry) => entry.split('=')));
const sizeOf = (sheet) => Number(sizes.get(sheet) ?? common);
if (!from || !to || !list || ![common, ...sizes.values()].every((n) => Number(n) > 0)) {
  throw new Error(
    'usage: node light_shares.mjs <bakes> <out> <size>[,<sheet>=<size>...] <switch,...> [sheet,...]',
  );
}
const switches = list.split(',');
const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.resolve(here, '../../../core/package.json'))('sharp');

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const table = Float64Array.from({ length: 65536 }, (_, i) => lin(i / 65535));

/** A bake, averaged down to n x n in linear light, so a dark pixel weighs little. */
async function light(file, n) {
  const { data, info } = await sharp(file)
    .toColourspace('rgb16')
    .removeAlpha()
    .raw({ depth: 'ushort' })
    .toBuffer({ resolveWithObject: true });
  if (info.width !== info.height || info.width % n)
    throw new Error(`${file}: not a square ${n} divides`);
  const px = new Uint16Array(data.buffer, data.byteOffset, data.length / 2);
  const step = info.width / n;
  const out = new Float64Array(n * n * 3);
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      for (let c = 0; c < 3; c++)
        out[(Math.floor(y / step) * n + Math.floor(x / step)) * 3 + c] +=
          table[px[(y * info.width + x) * 3 + c]] / (step * step);
  return out;
}

/** Light this faint, of 1, is too little to tell whose it is: such a texel goes mostly by those round it. */
const FAINT = 0.004;

/** Half the size, each texel the mean of four. */
function half(v, n) {
  const m = n / 2;
  const out = new Float64Array(m * m * 3);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      for (let c = 0; c < 3; c++)
        out[((y >> 1) * m + (x >> 1)) * 3 + c] += v[(y * n + x) * 3 + c] / 4;
  return out;
}

/**
 * Each part's share of the light. A texel with hardly any (the edge of a patch, the gap beside it) would
 * give the bake's noise as a colour, and the page draws it when it blends towards that edge, so it takes the
 * shares of the texels round it, from the same picture at half the size, and so on down.
 */
function sharesOf(parts, n) {
  const whole = parts.reduce((sum, part) => sum.map((v, i) => v + part[i]));
  if (n % 2 === 1)
    return parts.map((part, k) =>
      part.map((v, i) => (whole[i] > 0 ? v / whole[i] : k === 0 ? 1 : 0)),
    );
  const m = n / 2;
  const round = sharesOf(
    parts.map((part) => half(part, n)),
    m,
  );
  const near = (at) => {
    const place = Math.min(m - 1, Math.max(0, (at + 0.5) / 2 - 0.5));
    const low = Math.floor(place);
    return [low, Math.min(m - 1, low + 1), place - low];
  };
  return parts.map((part, k) => {
    const out = new Float64Array(part.length);
    for (let y = 0; y < n; y++) {
      const [y0, y1, fy] = near(y);
      for (let x = 0; x < n; x++) {
        const [x0, x1, fx] = near(x);
        for (let c = 0; c < 3; c++) {
          const at = (row, column) => round[k][(row * m + column) * 3 + c];
          const blend =
            (at(y0, x0) * (1 - fx) + at(y0, x1) * fx) * (1 - fy) +
            (at(y1, x0) * (1 - fx) + at(y1, x1) * fx) * fy;
          const i = (y * n + x) * 3 + c;
          out[i] = (part[i] + FAINT * blend) / (whole[i] + FAINT);
        }
      }
    }
    return out;
  });
}

const sheets = only
  ? only.split(',')
  : fs
      .readdirSync(from)
      .filter((f) => f.endsWith('-on.png'))
      .map((f) => f.slice(0, -'-on.png'.length))
      .sort();
fs.mkdirSync(to, { recursive: true });
const index = {};
let total = 0;
for (const sheet of sheets) {
  const n = sizeOf(sheet);
  const read = (state) => light(path.join(from, `${sheet}-${state}.png`), n);
  const [on, none, ...offs] = await Promise.all(['on', 'none', ...switches].map(read));
  const parts = [none, ...offs.map((off) => on.map((v, i) => Math.max(0, v - off[i])))];
  const shares = sharesOf(parts, n);
  const kept = [];
  const names = { rest: '', shares: {} };
  for (const [k, id] of ['rest', ...switches].entries()) {
    const picture = Buffer.alloc(on.length);
    for (let i = 0; i < on.length; i++) picture[i] = Math.round(255 * srgb(shares[k][i]));
    // less than one step of 255 everywhere: this switch gives the sheet nothing
    if (k > 0 && !picture.some((v) => v > 13)) continue;
    const name = `${sheet}-${id}.webp`;
    const file = path.join(to, name);
    await sharp(picture, { raw: { width: n, height: n, channels: 3 } })
      // the light that stays on is all there is to see with every switch out, so it keeps its colour
      .webp(k === 0 ? { quality: 95, smartSubsample: true } : { quality: 80 })
      .toFile(file);
    total += fs.statSync(file).size;
    if (k === 0) names.rest = name;
    else names.shares[id] = name;
    kept.push(await sharp(file).removeAlpha().raw().toBuffer());
  }
  index[`bake/${sheet}.webp`] = names;

  let sum = 0;
  let count = 0;
  for (let i = 0; i < on.length; i++) {
    if (on[i] < 1e-3) continue;
    const share = kept.map((p) => lin(p[i] / 255));
    const left =
      share[0] /
      Math.max(
        1e-6,
        share.reduce((a, b) => a + b, 0),
      );
    sum += 255 * Math.abs(srgb(on[i] * left) - srgb(none[i]));
    count++;
  }
  console.log(`${sheet}: ${(sum / count).toFixed(2)} of 255 from the all-out bake`);
}
fs.writeFileSync(path.join(to, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`${Object.keys(index).length} sheets, ${total} bytes`);
