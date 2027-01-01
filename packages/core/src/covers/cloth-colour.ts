import { clothForHue, isGrey, toneOf, toneOfHex, type Tone } from '../cloth.ts';
import sharp from './sharp.ts';

/**
 * The cloth for a hardback's case: the cover's second colour, as one of the
 * cloths in `cloth.ts`.
 *
 * Worked out at build time and never stored in a note
 * ([ADR-0299](../../../../docs/adr/0299-a-hardbacks-cloth-is-worked-out-at-build-time.md)).
 */

const SAMPLE_WIDTH = 64;
const SAMPLE_HEIGHT = 96;

/** A pixel under this chroma, or outside these lightnesses, is paper, ink or grey. */
const MIN_CHROMA = 0.18;
const MIN_LIGHTNESS = 0.08;
const MAX_LIGHTNESS = 0.94;

const HUE_BINS = 24;

/**
 * The share of the whole cover a colour must fill to count. Without it a few
 * yellow letters made a case mustard.
 */
const MIN_SHARE = 0.05;

/** How far round the hue circle a second colour must be from the spine's. */
const MIN_HUE_DISTANCE = 0.1;

interface HueBin {
  pixels: number;
  /** Chroma, summed: what the bins are ranked by. */
  weight: number;
  /** Hue times chroma, summed, so the mean leans to the strongest pixels. */
  weightedHue: number;
}

/** The cloth, or `undefined` for an unreadable cover or one with no second colour. */
export async function clothColour(
  imagePath: string,
  spineColor: string | undefined,
): Promise<string | undefined> {
  let raw: { data: Buffer; info: { channels: number } };
  try {
    raw = await sharp(imagePath)
      .resize({ width: SAMPLE_WIDTH, height: SAMPLE_HEIGHT, fit: 'fill' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    // As for the spine's colour: no cloth of its own, never a failed build.
    return undefined;
  }

  const spine = spineColor === undefined ? undefined : toneOfHex(spineColor);
  const hue = secondHue(hueBins(raw.data, raw.info.channels), spine);
  return hue === undefined ? undefined : clothForHue(hue, spine);
}

function hueBins(data: Buffer, stride: number): readonly HueBin[] {
  const bins = Array.from({ length: HUE_BINS }, (): HueBin => ({
    pixels: 0,
    weight: 0,
    weightedHue: 0,
  }));
  for (let i = 0; i + 2 < data.length; i += stride) {
    const { hue, chroma, lightness } = toneOf(data[i]!, data[i + 1]!, data[i + 2]!);
    if (chroma < MIN_CHROMA || lightness < MIN_LIGHTNESS || lightness > MAX_LIGHTNESS) continue;
    const bin = bins[Math.floor(hue * HUE_BINS)]!;
    bin.pixels += 1;
    bin.weight += chroma;
    bin.weightedHue += hue * chroma;
  }
  return bins;
}

/** The mean hue of the heaviest bin that is big enough and is not the spine's colour. */
function secondHue(bins: readonly HueBin[], spine: Tone | undefined): number | undefined {
  const floor = SAMPLE_WIDTH * SAMPLE_HEIGHT * MIN_SHARE;
  let heaviest: HueBin | undefined;
  for (const bin of bins) {
    if (bin.pixels < floor) continue;
    if (spine !== undefined && !isGrey(spine)) {
      const apart = Math.abs(bin.weightedHue / bin.weight - spine.hue);
      if (Math.min(apart, 1 - apart) <= MIN_HUE_DISTANCE) continue;
    }
    if (heaviest === undefined || bin.weight > heaviest.weight) heaviest = bin;
  }
  return heaviest === undefined ? undefined : heaviest.weightedHue / heaviest.weight;
}
