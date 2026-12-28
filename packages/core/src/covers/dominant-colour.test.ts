import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dominantColour, spineColour } from './dominant-colour.ts';
import sharp from './sharp.ts';
import { FIXTURE_VAULT } from '../test-support.ts';

const cover = (file: string): string => join(FIXTURE_VAULT, 'Library', 'covers', file);

/**
 * The expected values are the base colours in `scripts/make-fixture-covers.ts`,
 * documented in `fixtures/README.md`. They are exact on purpose: the covers are
 * two-tone rather than flat, so "picked the dominant colour" and "picked any
 * pixel" give different answers, and this asserts the former.
 */
describe('dominantColour', () => {
  it.each([
    ['the-tidal-engine.png', '#2f6d7a'],
    ['compilers-for-the-impatient.png', '#8a3b2e'],
    ['signal-and-sediment.png', '#4a6b5a'],
    ['nine-ways-of-seeing-a-warehouse.png', '#6a5a8c'],
    ['the-salt-road-ledger.png', '#b08442'],
    ['the-salt-road-ledger-audio.png', '#3a4a6b'],
  ])('reads %s as %s', async (file, expected) => {
    expect(await dominantColour(cover(file))).toBe(expected);
  });

  it('picks the base field, not the accent band', async () => {
    // The accent on this cover is a pale cream over ~16% of the image. Any
    // implementation that sampled a corner, an edge, or the mean of all pixels
    // would drift towards it.
    expect(await dominantColour(cover('the-tidal-engine.png'))).not.toBe('#e0c8a0');
  });

  it('ignores a white margin instead of calling the paper the spine colour', async () => {
    // Regression. The first real `stacks add` produced spine_color "#fefffe":
    // real covers are printed on and photographed against white, so white is
    // genuinely the commonest colour. Here the border is 44% of the image and
    // the true cover colour only 56%, and the answer must still be the cover.
    expect(await dominantColour(cover('white-bordered.png'))).toBe('#7a3f5d');
  });

  it('still returns white for a cover that really is white', async () => {
    // The extremes are only set aside when something else survives. A cover
    // with nothing but paper in it should not come back undefined.
    const white = await dominantColour(cover('all-white.png'));
    expect(white).toBe('#ffffff');
  });

  it('returns undefined for a missing or unreadable file, rather than throwing', async () => {
    await expect(dominantColour(cover('does-not-exist.png'))).resolves.toBeUndefined();
    await expect(
      dominantColour(join(FIXTURE_VAULT, 'Library', 'The Tidal Engine.md')),
    ).resolves.toBeUndefined();
  });
});

describe('a cover drawn for one rule', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-colour-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** Plain rectangles, `[left, top, width, height, colour]`, painted in order. */
  async function drawn(...parts: [number, number, number, number, string][]): Promise<string> {
    const rects = parts.map(
      ([x, y, w, h, fill]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`,
    );
    const path = join(dir, 'cover.png');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300">${rects.join('')}</svg>`;
    await sharp(Buffer.from(svg)).flatten().png().toFile(path);
    return path;
  }

  it('gives the spine the colour of the binding edge, not of the grey paper round the cover', async () => {
    const path = await drawn(
      [0, 0, 200, 300, '#e7e7e7'],
      [20, 20, 160, 260, '#ddb020'],
      [20, 20, 30, 260, '#205080'],
    );

    expect(await spineColour(path)).toBe('#205080');
  });

  it('gives the commonest colour as it is, whatever comes first in the picture', async () => {
    // Both colours are far apart, so a mix of the two would be on neither book.
    const path = await drawn([0, 0, 200, 300, '#c80000'], [0, 0, 200, 120, '#003800']);

    expect(await dominantColour(path)).toBe('#c80000');
  });

  it('passes over black ink for the colour under it', async () => {
    const path = await drawn([0, 0, 200, 300, '#000000'], [0, 200, 200, 100, '#ddb020']);

    expect(await dominantColour(path)).toBe('#ddb020');
  });
});

describe('spineColour', () => {
  it('trims the padding before reading the binding edge', async () => {
    // Regression, found pointing the tool at a real vault. Open Library covers
    // are scans sitting on white, so the leftmost pixels are the paper the book
    // was photographed against. Edge sampling alone returned #e7e7e7 / #ecedeb
    // for every real book; trimming first is what makes the edge mean anything.
    expect(await spineColour(cover('white-bordered.png'))).toBe('#7a3f5d');
  });

  it('agrees with the whole-cover reading when a cover has no padding', async () => {
    // These fixtures are edge-to-edge colour, so both routes must land together.
    for (const file of ['the-tidal-engine.png', 'the-salt-road-ledger.png']) {
      expect(await spineColour(cover(file))).toBe(await dominantColour(cover(file), 'all'));
    }
  });

  it('still gives a white book a white spine', async () => {
    expect(await spineColour(cover('all-white.png'))).toBe('#ffffff');
  });

  it('returns undefined rather than throwing on an unreadable file', async () => {
    await expect(spineColour(cover('does-not-exist.png'))).resolves.toBeUndefined();
  });
});
