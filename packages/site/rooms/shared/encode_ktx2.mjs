// #593: every room texture as KTX2 (ETC1S), beside the WebPs it is made from (ADR-0161).
// The one encoder.
//
//   node packages/site/rooms/shared/encode_ktx2.mjs <room> <path to ktx> [lights]
//
// With `lights` it encodes the room's light shares (light_shares.mjs) in public/room-lights/<room>/,
// into `ktx-etc1s/` beside them. The `-rest` pictures there are UASTC despite the folder's name: see FINE.
//
// `ktx` is KTX-Software 4.4.2's command-line tool (github.com/KhronosGroup/KTX-Software, release
// v4.4.2). Each WebP goes to PNG through sharp (core's own dependency), then `ktx create` encodes it
// as ETC1S with mipmaps into public/rooms/<room>/ktx-etc1s/, at the same relative path.
//
// Block compression needs both sides a multiple of 4, so a size that is not is resampled up to the
// next one: the Willow wallpaper (768x1203) drew black until it was encoded at 768x1204.
//
// Measured on bake 10 (49 textures): WebP 23.7 MB to download and about 1.5 GB of GPU memory
// unpacked with mipmaps; ETC1S 31.7 MB and about 190 MB. UASTC was 157 MB and was not taken for them.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [room, ktx, set] = process.argv.slice(2);
if (!room || !ktx || (set && set !== 'lights')) {
  throw new Error('usage: node encode_ktx2.mjs <room> <path to ktx> [lights]');
}
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(room)) throw new Error(`not a room id: ${room}`);
const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..', '..');
const src = path.join(site, 'public', set ? 'room-lights' : 'rooms', room);
const out = path.join(src, 'ktx-etc1s');
const sharp = createRequire(path.resolve(site, '../core/package.json'))('sharp');
// a room whose light is baked into its colour has no `light` and no `tex`
const dirs = (set ? ['.'] : ['bake', 'light', 'tex']).filter((dir) =>
  fs.existsSync(path.join(src, dir)),
);
if (!dirs.some((dir) => fs.readdirSync(path.join(src, dir)).some((f) => f.endsWith('.webp')))) {
  const needs = set ? '.webp files' : 'a bake, light or tex folder with .webp files';
  throw new Error(`no texture in ${src}: it needs ${needs}`);
}
console.log(`[ktx2] ${room}: ${dirs.join(', ')}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'room-ktx2-'));
const up4 = (n) => Math.ceil(n / 4) * 4;

let webp = 0;
let packed = 0;
const ETC1S = ['--encode', 'basis-lz', '--clevel', '4', '--qlevel', '255'];
// What is left of a sheet's light with every switch out is dim and is all the page draws then: ETC1S
// stains it with colour near a candle, UASTC does not, at about three times the bytes (STACKS-59).
// The night light is drawn then too, over sheets that are nearly black in places (STACKS-62).
const FINE = ['--encode', 'uastc', '--uastc-quality', '2', '--zstd', '18'];
// The reading corner's green panelling is nearly black by the desk, and ETC1S drew it in coloured blocks, faint
// with the lights on and plain in the night light (STACKS-62). Finer, the two sheets take 0.4 MB more.
const FINE_SHEETS = { 'reading-corner': ['room-audition-shell.webp', 'room-audition-walls.webp'] };
const fine = (name) =>
  set ? /-(rest|night)\.webp$/.test(name) : (FINE_SHEETS[room] ?? []).includes(name);

for (const dir of dirs) {
  for (const name of fs.readdirSync(path.join(src, dir)).filter((f) => f.endsWith('.webp'))) {
    const input = path.join(src, dir, name);
    const png = path.join(tmp, `${dir}-${name}.png`);
    const { width, height } = await sharp(input).metadata();
    await sharp(input).removeAlpha().png().toFile(png);
    // the rug's pile grain is an occlusion map, read as data rather than as colour
    const linear = name.startsWith('rug-pile');
    const dst = path.join(out, dir, name.replace(/\.webp$/, '.ktx2'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    execFileSync(ktx, [
      'create',
      '--format',
      linear ? 'R8G8B8_UNORM' : 'R8G8B8_SRGB',
      '--assign-tf',
      linear ? 'linear' : 'srgb',
      '--width',
      String(up4(width)),
      '--height',
      String(up4(height)),
      '--generate-mipmap',
      ...(fine(name) ? FINE : ETC1S),
      png,
      dst,
    ]);
    webp += fs.statSync(input).size;
    packed += fs.statSync(dst).size;
    console.log(`${dir}/${name}: ${width}x${height} -> ${path.relative(src, dst)}`);
  }
}
fs.rmSync(tmp, { recursive: true });
console.log(
  `[room] KTX2: ${(webp / 1e6).toFixed(1)} MB of WebP -> ${(packed / 1e6).toFixed(1)} MB of KTX2`,
);
