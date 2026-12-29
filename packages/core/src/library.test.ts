import { describe, expect, it } from 'vitest';
import { ObsidianAdapter } from './adapters/obsidian-adapter.ts';
import { buildLibrary } from './library.ts';
import { compareShelfPosition } from './shelf-order.ts';
import { FIXTURE_VAULT } from './test-support.ts';
import type { BookRecord } from './types.ts';

const NOW = new Date('2026-07-31T00:00:00.000Z');

async function fixtureLibrary(isPublic: boolean) {
  const books = await new ObsidianAdapter(FIXTURE_VAULT).listBooks();
  return buildLibrary(books, { isPublic, now: NOW });
}

describe('buildLibrary', () => {
  it('contains exactly the well-formed books', async () => {
    const library = await fixtureLibrary(false);
    expect(library.version).toBe(1);
    // Nine, including the `private: true` one — a local build shows you
    // everything on your own machine; only `--public` holds it back.
    expect(library.bookCount).toBe(9);
    expect(library.books).toHaveLength(9);
    expect(library.generatedAt).toBe(NOW.toISOString());
  });

  it('gives the print and audiobook editions distinct ids', async () => {
    const library = await fixtureLibrary(false);
    const editions = library.books.filter((b) => b.title === 'The Salt Road Ledger');

    expect(editions).toHaveLength(2);
    expect(editions[0]?.id).not.toBe(editions[1]?.id);
  });

  it('sorts newest-finished first, with unfinished books last', async () => {
    const library = await fixtureLibrary(false);
    const finished = library.books.filter((b) => b.finished !== undefined).map((b) => b.finished);

    expect([...finished]).toEqual([...finished].sort().reverse());
    // Reading / wishlist / abandoned-without-a-finish-date go to the back.
    expect(library.books.at(-1)?.finished).toBeUndefined();
  });

  it('carries the formats a note lists, and no key for a note with none', () => {
    const bare = { sourcePath: 'Library/T.md', title: 'T', status: 'read', tags: [] } as const;
    const books = [bare, { ...bare, formats: ['kindle'] } as const];

    for (const isPublic of [false, true]) {
      const [without, listed] = buildLibrary(books, { isPublic, now: NOW }).books;
      expect(without).not.toHaveProperty('formats');
      expect(listed).toEqual({ ...without, formats: ['kindle'] });
    }
  });

  it('numbers a public shelf from 1 without gaps, in the order the notes give', () => {
    const numbered = (title: string, finished: string, shelfOrder?: number): BookRecord => ({
      sourcePath: `Library/${title}.md`,
      title,
      status: 'read',
      finished,
      tags: [],
      ...(shelfOrder === undefined ? {} : { shelfOrder }),
    });
    const records = [
      numbered('Unnumbered', '2026-06-01'),
      numbered('Last', '2026-05-01', 20.5),
      { ...numbered('Being read', '2023-01-01', 100), status: 'reading' as const },
      numbered('Tied, older', '2025-01-01', 0),
      numbered('First', '2024-01-01', -3),
      numbered('Tied, newer', '2025-02-01', 0),
    ];
    const shelf = (isPublic: boolean) =>
      [...buildLibrary(records, { isPublic, now: NOW }).books]
        .sort(compareShelfPosition)
        .map((book) => [book.title, book.shelfOrder]);

    expect(shelf(true)).toEqual([
      ['Being read', 4],
      ['First', 1],
      ['Tied, newer', 2],
      ['Tied, older', 2],
      ['Last', 3],
      ['Unnumbered', undefined],
    ]);
    // A local build keeps the notes' own numbers.
    expect(shelf(false)).toEqual([
      ['Being read', 100],
      ['First', -3],
      ['Tied, newer', 0],
      ['Tied, older', 0],
      ['Last', 20.5],
      ['Unnumbered', undefined],
    ]);
  });

  it('is deterministic — same vault, same output', async () => {
    expect(JSON.stringify(await fixtureLibrary(false))).toBe(
      JSON.stringify(await fixtureLibrary(false)),
    );
  });
});

describe('the public build leaks nothing (invariants 1 and 2)', () => {
  it('carries no note body text', async () => {
    const json = JSON.stringify(await fixtureLibrary(true));
    expect(json).not.toContain('NOTE_BODY_CANARY_do_not_ship');
  });

  it('carries no vault paths', async () => {
    const library = await fixtureLibrary(true);
    expect(library.books.every((book) => book.sourcePath === undefined)).toBe(true);
    expect(JSON.stringify(library)).not.toContain('Library/');
    expect(JSON.stringify(library)).not.toContain('.md');
  });

  it('still keeps the local build’s source paths, which are useful for debugging', async () => {
    const library = await fixtureLibrary(false);
    expect(library.books.every((book) => book.sourcePath !== undefined)).toBe(true);
  });
});
