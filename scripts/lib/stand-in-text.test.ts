/**
 * The invented text the capture scripts write in place of a provider's prose.
 *
 * **Not a gate and it takes no `docs/gates.md` row** — an ordinary unit test,
 * beside the code it covers.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './repo-root.ts';
import { isStandInText, PROSE_FIELDS, standInProse, standInText } from './stand-in-text.ts';

const BLURB =
  '<b>THE Quiet Gardener&#39;s Almanac</b><br />\n• Plant 12 rows — it’s “easy”…\r\n\tAnd wait for the rain.';

/** Everything but letters and digits, which is what must survive a swap. */
const skeleton = (text: string): string =>
  text.replace(/<[^>]*>|&#?\w+;|[\p{L}\d]+/gu, (part) => (/^[<&]/.test(part) ? part : 'w'));

function proseIn(value: unknown, field = ''): string[] {
  if (typeof value === 'string') return PROSE_FIELDS.has(field) ? [value] : [];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, child]: [string, unknown]) => proseIn(child, name));
}

describe('standInText', () => {
  it('keeps markup, entities, line breaks, punctuation and capitals, and no word', () => {
    const swapped = standInText(BLURB);
    expect(skeleton(swapped)).toBe(skeleton(BLURB));
    expect(swapped).toMatch(/^<b>[A-Z]{3} [A-Z][a-z]+ [A-Z][a-z]+&#39;s /);
    expect(swapped).not.toMatch(/\b(quiet|gardener|almanac|plant|rows|easy|wait|rain)\b/i);
    expect(isStandInText(BLURB)).toBe(false);
    expect(isStandInText(swapped)).toBe(true);
    expect(Math.abs(swapped.length - BLURB.length)).toBeLessThanOrEqual(3);
    expect(standInText(BLURB)).toBe(swapped);
  });

  it('answers in the language it was given, accents included', () => {
    expect(standInText('uma história para os leitores, não mais')).toMatch(/[ãáéíóúçêâ]/);
    expect(standInText('il libro che parla di città')).toMatch(/[àèéìòù]/);
  });
});

describe('standInProse', () => {
  it('swaps the prose fields at any depth and keeps every other value', () => {
    const facts = { title: 'The Quiet Gardener', pageCount: 212, isbn: null };
    const swapped = standInProse({ items: [{ ...facts, description: BLURB }] });
    expect(swapped).toEqual({ items: [{ ...facts, description: standInText(BLURB) }] });
  });
});

describe('PROSE_FIELDS', () => {
  // Written out: the check of the committed files below reads the same list, so a field that fell
  // off it would let a publisher's words in and be looked for by nobody.
  it.each(['description', 'textSnippet'])('swaps %s, the publisher’s words', (field) => {
    expect(standInProse({ [field]: BLURB })).toEqual({ [field]: standInText(BLURB) });
  });
});

describe('the committed API fixtures', () => {
  it('hold stand-in text and no provider prose', () => {
    const folder = join(REPO_ROOT, 'fixtures', 'api');
    const captured = readdirSync(folder).filter((name) =>
      /^(apple|google-books-isbn|lookup)/.test(name),
    );
    const prose = captured.flatMap((name) =>
      proseIn(JSON.parse(readFileSync(join(folder, name), 'utf8'))),
    );
    expect(prose.length).toBeGreaterThan(50);
    expect(prose.filter((text) => !isStandInText(text))).toEqual([]);
  });
});
