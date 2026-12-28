import { describe, expect, it } from 'vitest';
import { CAPTURED_ISBN, fixtureHttpGet } from '../test-support.ts';
import * as appleBooks from './apple-books.ts';
import * as openLibrary from './open-library.ts';
import { toPlainText } from './types.ts';

/**
 * The fields the providers were always sending and the code threw away.
 *
 * Every assertion below reads a **real captured response** already in
 * `fixtures/api/` — these fields were sitting in those files the whole time,
 * which is the point: nothing new had to be fetched to prove the parser was
 * discarding them.
 */

const openLibraryHit = fixtureHttpGet({
  '/api/books': 'open-library-isbn-hit.json',
});

const appleHit = fixtureHttpGet({ 'itunes.apple.com': 'apple-search-hit.json' });
const appleNearMiss = fixtureHttpGet({ 'itunes.apple.com': 'apple-search-near-miss.json' });

describe('Open Library keeps what it always sent', () => {
  it('takes publisher, publication date, subjects and the OLID from the ISBN response', async () => {
    const result = await openLibrary.lookupByIsbn(CAPTURED_ISBN, openLibraryHit);

    expect(result?.publisher).toBe('Chelsea');
    // Bare `"2008"` — the field that puts Open Library last in the `published`
    // order, and the reason the note stores whatever it is given rather than a
    // normalised shape.
    expect(result?.published).toBe('2008');
    expect(result?.subjects?.slice(0, 3)).toEqual([
      'critical thinking',
      'systems thinking',
      'systems dynamics',
    ]);
    // `"key": "/books/OL26445570M"` — in the response the ISBN path already
    // fetches, and simply unread until now.
    expect(result?.openLibraryOlid).toBe('OL26445570M');
  });
});

describe('stripping tags takes more than one pass', () => {
  it.each([
    ['<p>plain</p>', 'plain'],
    // The case CodeQL named (`js/incomplete-multi-character-sanitization`): a
    // single pass removes `<x>` and *creates* the tag it was meant to remove.
    ['<scr<x>ipt>alert(1)</scr<x>ipt>', 'alert(1)'],
    ['<<b>b>bold<</b>/b>', 'bold'],
    // Nothing that could open a tag survives at all, which is a stronger claim
    // than "no tags survive" and a much easier one to be sure of.
    ['a < b and c > d', 'a b and c d'],
  ])('reduces %j to text', (input, expected) => {
    // The stripper every provider description passes through on its way into
    // `## About`. It was reached through the O'Reilly parser until that provider
    // was removed (#450); Google and Apple descriptions still depend on it.
    expect(toPlainText(input)).toBe(expected);
  });
});

describe('Apple stops throwing its match away', () => {
  it('returns the matched record, not one artwork URL', async () => {
    const result = await appleBooks.findRecord('Atomic Habits', 'James Clear', appleHit);

    expect(result?.appleTrackId).toBe('1384286945');
    expect(result?.published).toBe('2018-10-16T07:00:00Z');
    expect(result?.description).toBeDefined();
    // Still a *candidate* cover, at the size the artwork path is rewritten to.
    expect(result?.coverUrlLarge).toContain('/1200x1200bb.');
  });

  it("drops Apple's catch-all Books genre and keeps the rest in its own order", async () => {
    const result = await appleBooks.findRecord('Atomic Habits', 'James Clear', appleHit);

    expect(result?.subjects).not.toContain('Books');
    expect(result?.subjects?.[0]).toBe('Management & Leadership');
    // The value that decided the `; ` separator: split a `, `-joined scalar back
    // on a comma and this one genre becomes two.
    expect(result?.subjects).toContain('Health, Mind & Body');
  });

  it('refuses six confident near-misses rather than taking the first', async () => {
    // Apple has no English *Thinking in Systems*: two summaries, a study guide,
    // a different Meadows title and two translations. Wrong art is worse than
    // none, and a wrong id is worse still — it is invisible until a visitor
    // clicks it.
    const result = await appleBooks.findRecord(
      'Thinking in Systems',
      'Donella H. Meadows',
      appleNearMiss,
    );

    expect(result).toBeUndefined();
  });
});

describe('Apple’s id', () => {
  it('is left out when the record names none', async () => {
    const found = await appleBooks.findRecord('Harbour Lights', 'Mara Vell', async () => ({
      results: [{ trackName: 'Harbour Lights', artistName: 'Mara Vell' }],
    }));

    expect(found?.title).toBe('Harbour Lights');
    expect(found?.appleTrackId).toBeUndefined();
  });
});
