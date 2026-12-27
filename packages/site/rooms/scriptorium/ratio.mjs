// TRIAL (STACKS-59): off / on for each sheet bake_switch.py baked, small, as the page multiplies it.
//   node packages/site/rooms/scriptorium/ratio.mjs <bake folder> <out folder> <size> [quality]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const [from, to, size, quality = '80'] = process.argv.slice(2);
const sharp = createRequire(path.resolve('packages/core/package.json'))('sharp');
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const table = Float32Array.from({ length: 65536 }, (_, i) => lin(i / 65535));
const read = async (f) => {
  const { data, info } = await sharp(f)
    .toColourspace('rgb16')
    .removeAlpha()
    .raw({ depth: 'ushort' })
    .toBuffer({ resolveWithObject: true });
  return { px: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), info };
};
const index = {};
let total = 0;
fs.mkdirSync(to, { recursive: true });
for (const file of fs.readdirSync(from).filter((f) => f.endsWith('-on.png'))) {
  const group = file.slice(0, -7);
  const on = await read(path.join(from, file));
  const off = await read(path.join(from, `${group}-off.png`));
  const { width, height } = on.info;
  const n = Number(size);
  const step = width / n;
  const out = Buffer.alloc(n * n * 3);
  // a texel is the light left of all the light that fell on it: sums, so a dark pixel weighs little
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      for (let c = 0; c < 3; c++) {
        let a = 0.0004;
        let b = 0.0004;
        for (let j = 0; j < step; j++)
          for (let i = 0; i < step; i++) {
            const k = ((y * step + j) * width + x * step + i) * 3 + c;
            a += table[off.px[k]];
            b += table[on.px[k]];
          }
        out[(y * n + x) * 3 + c] = Math.round(255 * srgb(Math.min(1, a / b)));
      }
  const name = `${group}.webp`;
  await sharp(out, { raw: { width: n, height: n, channels: 3 } })
    .webp({ quality: Number(quality) })
    .toFile(path.join(to, name));
  await sharp(out, { raw: { width: n, height: n, channels: 3 } })
    .png()
    .toFile(path.join(from, `${group}-ratio.png`));
  index[`bake/${group}.webp`] = name;
  const bytes = fs.statSync(path.join(to, name)).size;
  total += bytes;
  console.log(group, height, '->', n, bytes);
}
fs.writeFileSync(path.join(to, 'index.json'), JSON.stringify(index));
console.log('total', total);
