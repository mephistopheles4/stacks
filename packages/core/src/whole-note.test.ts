import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from './adapters/obsidian-adapter.ts';
import { addBook } from './add-book.ts';
import { enrichBook, type EnrichOptions } from './enrich.ts';
import type { HttpGet } from './metadata/index.ts';
import { isHost, plantedCover } from './test-support.ts';

/**
 * The whole note `stacks add` and `stacks enrich` leave behind, byte for byte.
 *
 * Checking a field at a time passed while a key went missing, was written under
 * no name or replaced a value the owner had set (STACKS-60).
 */
const ISBN = '9781603580557';

/** Between them the three providers have every field a note can take. */
const knowsEverything: HttpGet = async (url) => {
  if (isHost(url, 'openlibrary.org')) {
    return {
      [`ISBN:${ISBN}`]: {
        title: 'A Made-Up Book',
        authors: [{ name: 'Ann Example' }],
        number_of_pages: 240,
        publishers: [{ name: 'Example Press' }],
        publish_date: '2008',
        subjects: [{ name: 'Examples' }],
        key: '/books/OL26445570M',
      },
    };
  }
  if (isHost(url, 'www.googleapis.com')) {
    return {
      items: [
        {
          id: 'CpbLAgAAQBAJ',
          volumeInfo: {
            title: 'A Made-Up Book',
            authors: ['Ann Example'],
            description: 'A blurb.',
            language: 'en',
            industryIdentifiers: [{ type: 'ISBN_13', identifier: ISBN }],
          },
        },
      ],
    };
  }
  return {
    results: [
      {
        trackName: 'A Made-Up Book',
        artistName: 'Ann Example',
        trackId: 1384286945,
        artworkUrl100: 'https://example.invalid/100x100bb.jpg',
      },
    ],
  };
};

describe('the whole note', () => {
  let dir: string;
  let vault: ObsidianAdapter;
  let cover: Buffer;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-whole-'));
    vault = new ObsidianAdapter(dir);
    cover = await plantedCover(400, 600, { format: 'jpeg' });
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(Uint8Array.from(cover), { headers: { 'content-type': 'image/jpeg' } }),
      ),
    );
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  /** Enriches one hand-made note, and gives back what the file then holds. */
  const enriched = async (
    keys: readonly string[],
    get: HttpGet,
    options: EnrichOptions = {},
  ): Promise<string> => {
    await mkdir(join(dir, 'Library', 'covers'), { recursive: true });
    await writeFile(join(dir, 'Library', 'covers', 'mine.jpg'), cover);
    await writeFile(join(dir, 'Library', 'A.md'), hand(keys), 'utf8');
    const [book] = await vault.listBooks();
    await enrichBook(book!, vault, get, options);
    return await readFile(join(dir, 'Library', 'A.md'), 'utf8');
  };

  const hand = (keys: readonly string[], about = ''): string =>
    [
      '---',
      'type: book',
      'title: A Made-Up Book',
      ...keys,
      '---',
      '',
      `${about}## Notes`,
      '',
      'Mine.',
      '',
    ].join('\n');

  it.each([undefined, 'wishlist'] as const)(
    'add writes all it found, with status %s',
    async (status) => {
      const result = await addBook(ISBN, vault, knowsEverything, status && { status });
      if (result.kind !== 'added') throw new Error(result.kind);

      expect(await readFile(result.path, 'utf8')).toBe(
        [
          '---',
          'type: book',
          'title: A Made-Up Book',
          'author: Ann Example',
          `isbn: "${ISBN}"`,
          `status: ${status ?? 'read'}`,
          'cover: covers/a-made-up-book.jpg',
          'cover_source: unknown',
          'spine_color: "#2f6d7a"',
          'pages: 240',
          'publisher: Example Press',
          'published: "2008"',
          'subjects: Examples',
          'google_volume_id: CpbLAgAAQBAJ',
          'apple_track_id: "1384286945"',
          'openlibrary_olid: OL26445570M',
          '---',
          '',
          '![[a-made-up-book.jpg]]',
          '',
          '## Thoughts',
          '',
          '## About',
          '',
          '> A blurb.',
          '',
          '## Notes',
          '',
          '',
        ].join('\n'),
      );
    },
  );

  it('add refuses an answer to a term with no word in it', async () => {
    const get: HttpGet = async (url) =>
      isHost(url, 'www.googleapis.com')
        ? { items: [{ id: 'CpbLAgAAQBAJ', volumeInfo: { title: 'A Made-Up Book' } }] }
        : undefined;
    expect((await addBook('???', vault, get)).kind).toBe('mismatch');
  });

  it('enrich fills every gap, each under its own key', async () => {
    expect(await enriched([`isbn: "${ISBN}"`], knowsEverything)).toBe(
      hand(
        [
          `isbn: "${ISBN}"`,
          'author: Ann Example',
          'pages: 240',
          'publisher: Example Press',
          'published: "2008"',
          'google_volume_id: CpbLAgAAQBAJ',
          'apple_track_id: "1384286945"',
          'openlibrary_olid: OL26445570M',
          'subjects: Examples',
          'cover: covers/a-made-up-book.jpg',
          'cover_source: unknown',
          'spine_color: "#2f6d7a"',
        ],
        '## About\n\n> A blurb.\n\n',
      ),
    );
  });

  it('enrich reads a missing colour off the cover on disk when no provider answers', async () => {
    const keys = ['cover: covers/mine.jpg'];
    expect(await enriched(keys, async () => undefined)).toBe(
      hand([...keys, 'spine_color: "#2f6d7a"']),
    );
  });

  it.each([
    ['no cover', ['spine_color: "#123456"']],
    [
      'a cover, and values in another shape',
      ['cover: covers/mine.jpg', 'spine_color: abcdef', 'pages: "300"'],
    ],
  ])('enrich keeps what the owner set, beside %s', async (_name, keys) => {
    const after = await enriched([`isbn: "${ISBN}"`, ...keys], knowsEverything);
    expect(after).toContain(`\n${keys.join('\n')}\n`);
    expect(after.match(/spine_color|pages/g)).toHaveLength(2);
  });

  it('enrich writes nothing at all on a dry run', async () => {
    const keys = [`isbn: "${ISBN}"`];
    expect(await enriched(keys, knowsEverything, { dryRun: true })).toBe(hand(keys));
    expect(await readdir(join(dir, 'Library', 'covers'))).toEqual(['mine.jpg']);
  });
});
