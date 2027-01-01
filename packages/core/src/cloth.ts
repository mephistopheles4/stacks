/**
 * The cloth a hardback's case is covered in, as a table and a fallback.
 *
 * **A pure subpath, `@stacks/core/cloth`, that imports nothing**, like
 * `@stacks/core/shelf-order`: the build picks a cloth from a cover
 * (`covers/cloth-colour.ts`) and the site picks one where the build could not,
 * and the site may take a runtime value from core only this way (G6).
 */

/** A colour's hue (0..1 round the circle), chroma and lightness (0..1 each). */
export interface Tone {
  readonly hue: number;
  readonly chroma: number;
  readonly lightness: number;
}

/** Below this chroma a book's own colour counts as grey, and its hue means nothing. */
const GREY_CHROMA = 0.15;

/** A spine darker than this gets the pale cloth, or the case would vanish against it. */
const DARK_SPINE = 0.25;

/** Each cloth, from the hue it starts at up to the next one's. */
const CLOTHS: readonly (readonly [from: number, cloth: string, pale: string])[] = [
  [0, '#7d2330', '#b0454a'],
  [0.035, '#8f4527', '#c0703f'],
  [0.1, '#a07a2c', '#c9a24d'],
  [0.19, '#4d6130', '#8a9a55'],
  [0.28, '#2b5a41', '#6c9a78'],
  [0.45, '#1d5a61', '#5b9aa0'],
  [0.55, '#27477a', '#6a8fc0'],
  [0.69, '#513869', '#9277ac'],
  [0.82, '#74294f', '#b0658a'],
  [0.95, '#7d2330', '#b0454a'],
];

/** The two neutral cloths, for a book whose own colour is grey. */
const NEUTRAL = '#34373d';
const NEUTRAL_PALE = '#b9a888';
const NEUTRAL_PALE_BELOW = 0.4;

/** Hue, chroma and lightness of a colour given as 0..255 channels. */
export function toneOf(red: number, green: number, blue: number): Tone {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  return { hue: hueOf(r, g, b, max, chroma), chroma, lightness: (max + min) / 2 };
}

function hueOf(r: number, g: number, b: number, max: number, chroma: number): number {
  if (chroma === 0) return 0;
  if (max === r) return (((g - b) / chroma + 6) % 6) / 6;
  if (max === g) return ((b - r) / chroma + 2) / 6;
  return ((r - g) / chroma + 4) / 6;
}

/** The tone of a `#rrggbb` colour, or `undefined` for anything else. */
export function toneOfHex(hex: string): Tone | undefined {
  const [, r, g, b] = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex) ?? [];
  if (r === undefined || g === undefined || b === undefined) return undefined;
  return toneOf(Number.parseInt(r, 16), Number.parseInt(g, 16), Number.parseInt(b, 16));
}

/** Whether this colour has no hue worth comparing. Unknown counts as grey. */
export function isGrey(tone: Tone | undefined): boolean {
  return tone === undefined || tone.chroma < GREY_CHROMA;
}

/** The cloth for a hue, beside a spine of this tone. */
export function clothForHue(hue: number, spine: Tone | undefined): string {
  const pale = spine !== undefined && spine.lightness < DARK_SPINE;
  const row = CLOTHS.findLast(([from]) => hue >= from) ?? CLOTHS[0]!;
  return pale ? row[2] : row[1];
}

/** The cloth for a book the build found no second colour for, from its own colour. */
export function fallbackCloth(colour: string): string {
  const tone = toneOfHex(colour);
  if (tone === undefined) return NEUTRAL;
  if (!isGrey(tone)) return clothForHue(tone.hue, tone);
  return tone.lightness < NEUTRAL_PALE_BELOW ? NEUTRAL_PALE : NEUTRAL;
}
