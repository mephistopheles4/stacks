import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clothColour } from './cloth-colour.ts';
import sharp from './sharp.ts';

describe('clothColour', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-cloth-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** A flat cover with bands across it, each a share of its height. */
  async function drawn(
    field: string,
    ...bands: readonly (readonly [share: number, colour: string])[]
  ): Promise<string> {
    let top = 0;
    const rects = bands.map(([share, colour]) => {
      const rect = `<rect y="${top}" width="640" height="${share * 960}" fill="${colour}"/>`;
      top += share * 960;
      return rect;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960"><rect width="640" height="960" fill="${field}"/>${rects.join('')}</svg>`;
    const path = join(dir, 'cover.png');
    await sharp(Buffer.from(svg)).png().toFile(path);
    return path;
  }

  const BLUE = '#205080';
  const YELLOW = '#e0b020';
  const MUSTARD = '#a07a2c';

  // In rows of the 96 the cover is sampled at. The blur at a band's edge costs it
  // one, so six count as five, which is 5.2%, and five count as four, 4.2%.
  it('takes a second colour that fills just over 5% of the cover', async () => {
    expect(await clothColour(await drawn(BLUE, [6 / 96, YELLOW]), BLUE)).toBe(MUSTARD);
  });

  it('passes over a yellow patch of just under 5%', async () => {
    expect(await clothColour(await drawn(BLUE, [5 / 96, YELLOW]), BLUE)).toBeUndefined();
  });

  it('takes the heavier of two second colours, whichever it is', async () => {
    const RED = '#c02020';
    const redder = await drawn(BLUE, [0.1, YELLOW], [0.25, RED]);
    expect(await clothColour(redder, BLUE)).toBe('#7d2330');
    const yellower = await drawn(BLUE, [0.25, YELLOW], [0.1, RED]);
    expect(await clothColour(yellower, BLUE)).toBe(MUSTARD);
  });

  it('never takes the colour of the spine, across the red end of the circle too', async () => {
    const path = await drawn('#c02028', [0.1, YELLOW]);
    expect(await clothColour(path, '#c02820')).toBe(MUSTARD);
  });

  it('takes the main colour when the spine is grey or unknown', async () => {
    const path = await drawn(BLUE);
    expect(await clothColour(path, '#808080')).toBe('#27477a');
    expect(await clothColour(path, undefined)).toBe('#27477a');
  });

  it('takes the pale cloth beside a dark spine', async () => {
    expect(await clothColour(await drawn('#0a1a40', [0.1, YELLOW]), '#0a1a40')).toBe('#c9a24d');
  });

  it('gives nothing for a cover in greys and off-white', async () => {
    expect(await clothColour(await drawn('#e8e0d0', [0.3, '#202020']), '#808080')).toBeUndefined();
  });

  it('gives nothing for a file that is not a picture, or is not there', async () => {
    const path = join(dir, 'not-a-cover.png');
    await writeFile(path, 'not a picture');
    expect(await clothColour(path, BLUE)).toBeUndefined();
    expect(await clothColour(join(dir, 'missing.png'), BLUE)).toBeUndefined();
  });
});
