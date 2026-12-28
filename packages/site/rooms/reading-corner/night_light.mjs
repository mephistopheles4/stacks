// STACKS-65: two corrections to the night light on the desk, for light_shares.mjs and for pictures already served.
//
//   node packages/site/rooms/reading-corner/night_light.mjs <folder with the two .webp files> <out folder>
//
// `night` is the night light as a share of the served sheet's light, linear RGB. `real` is that sheet at the same
// size, 0 to 255. Run it once on a picture: dimGlass would darken the shade again.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** How much of the night light the desk lamp's green glass keeps: by eye, as dark as the wall behind it. */
const GLASS_KEEPS = 0.2;
/** How far one colour of the night light may stand above another, against the sheet's average. */
const TINT_SLACK = 1.3;
/** Of 255: a colour of the sheet above this says what the night light's average colour is. */
const WELL_LIT = 40;
/** Of 255: below this the sheet draws black whatever the night light is. */
const BLACK = 12;

const linear = (v) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const encoded = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** The mean of the texels round each one, itself included. */
function blurred(mask, n) {
  return mask.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let y = Math.floor(i / n) - 1; y <= Math.floor(i / n) + 1; y++)
      for (let x = (i % n) - 1; x <= (i % n) + 1; x++)
        if (x >= 0 && x < n && y >= 0 && y < n) {
          sum += mask[y * n + x];
          count++;
        }
    return sum / count;
  });
}

/**
 * The lamp's shade is the one thing on its sheet that is plainly green. Unlit it stood out: green glass gives back
 * far more of the night light than the brass and the wall by it. Its reflections are not green, so the gaps in
 * the green are filled first, or they would stay as bright specks.
 */
export function dimGlass(night, real, n) {
  let glass = new Float64Array(n * n).map((_, i) => {
    const [r, g, b] = [0, 1, 2].map((c) => linear(real[i * 3 + c]));
    return g > 0.01 && g > 1.5 * Math.max(r, b) ? 1 : 0;
  });
  for (let pass = 0; pass < 8; pass++) {
    const near = blurred(glass, n);
    glass = glass.map((v, i) => (v === 1 || near[i] > 0.5 ? 1 : 0));
  }
  glass = blurred(glass, n);
  for (let k = 0; k < night.length; k++)
    night[k] *= 1 - (1 - GLASS_KEEPS) * glass[Math.floor(k / 3)];
}

/**
 * The night light has one colour, more or less, wherever it falls. On the envelope's dark edges the blue share is so
 * high that the picture cannot hold it, and red and green alone drew yellow lines. A colour that stands too far
 * above the lowest is brought down to it.
 */
export function evenTint(night, real) {
  const light = (k) => [0, 1, 2].map((c) => night[k + c] * linear(real[k + c]));
  const average = [0, 0, 0];
  for (let k = 0; k < night.length; k += 3)
    if (Math.min(real[k], real[k + 1], real[k + 2]) >= WELL_LIT)
      light(k).forEach((v, c) => (average[c] += v));
  for (let k = 0; k < night.length; k += 3) {
    if (Math.min(real[k], real[k + 1], real[k + 2]) < BLACK) continue;
    const over = light(k).map((v, c) => v / average[c]);
    const most = TINT_SLACK * Math.min(...over);
    over.forEach((v, c) => {
      if (v > most) night[k + c] *= most / v;
    });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to] = process.argv.slice(2);
  if (!from || !to) throw new Error('usage: node night_light.mjs <folder> <out folder>');
  const sharp = createRequire(path.resolve('packages/core/package.json'))('sharp');
  const served = 'packages/site/public/rooms/reading-corner/';
  fs.mkdirSync(to, { recursive: true });
  for (const [file, sheet, correct] of [
    ['desk_glints-night.webp', 'bake/room-audition-desk_glints.webp', dimGlass],
    ['desk_props-night.webp', 'light/room-audition-desk_props.webp', evenTint],
  ]) {
    const { data, info } = await sharp(path.join(from, file))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const n = info.width;
    const real = await sharp(served + sheet)
      .removeAlpha()
      .resize(n, n, { fit: 'fill' })
      .raw()
      .toBuffer();
    const night = Float64Array.from(data, linear);
    correct(night, real, n);
    await sharp(Buffer.from(night.map((v) => Math.round(encoded(v)))), {
      raw: { width: n, height: n, channels: 3 },
    })
      .webp({ quality: 95, smartSubsample: true })
      .toFile(path.join(to, file));
    console.log(file, fs.statSync(path.join(to, file)).size, 'bytes');
  }
}
