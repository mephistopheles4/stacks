import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decodedTextureBytes } from './cover-budget.ts';
import { measureCover } from './measure.ts';
import sharp from './sharp.ts';

describe('measureCover', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-measure-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('gives the width and the height of a picture, and nothing for another file', async () => {
    const cover = join(dir, 'cover.png');
    await sharp({ create: { width: 32, height: 50, channels: 3, background: '#205080' } }).toFile(
      cover,
    );
    const text = join(dir, 'text.png');
    await writeFile(text, 'not a picture');

    expect(await measureCover(cover)).toEqual({ width: 32, height: 50 });
    expect(await measureCover(text)).toBeUndefined();
  });
});

describe('decodedTextureBytes', () => {
  it('counts four bytes a pixel, and a third more for the smaller copies', () => {
    expect(decodedTextureBytes(300, 500)).toBe(800_000);
  });
});
