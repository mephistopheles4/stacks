import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from '../adapters/obsidian-adapter.ts';
import { coverUrls } from '../metadata/types.ts';
import { cacheCover } from './cache-cover.ts';

/**
 * `cacheCover`'s sequencing, as opposed to its parts.
 *
 * `blank.test.ts` and `download.test.ts` each prove one step in isolation.
 * Nothing proved the *order* they run in: which candidate wins, what happens
 * when none of them is cover-shaped, and which URL the recorded `source` is
 * taken from. That was exercised only incidentally, through `add-book.test.ts`
 * and `enrich.test.ts`, where a change in preference order would still leave a
 * cover on disk and every assertion green.
 *
 * The empty case matters more than it looks. Callers used to filter their own
 * candidate lists and skip the call entirely when nothing was left, so
 * `cacheCover` was never handed a list with nothing usable in it. Now it is.
 *
 * No test makes a live call: `fetch` is stubbed throughout.
 */

/** A disk with no room left: a new file is made, and nothing can be put in it. */
const disk = vi.hoisted(() => ({ full: false, tries: 0 }));
vi.mock('node:fs/promises', async (importActual) => {
  const actual = await importActual<typeof import('node:fs/promises')>();
  const write: typeof actual.writeFile = async (file, data, options) => {
    if (!disk.full) return actual.writeFile(file, data, options);
    disk.tries += 1;
    // the third try makes no file, so code that goes on to the next name ends here
    if (disk.tries < 3) await actual.writeFile(file, '');
    throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
  };
  return { ...actual, writeFile: write };
});

const SPREAD = 'https://books.google.com/jacket-spread.jpg';
const COVER = 'https://covers.openlibrary.org/b/id/1-L.jpg';
const DEAD = 'https://books.google.com/gone.jpg';

/** Cover-shaped: the ~0.65 ratio a print cover actually has. */
async function coverShaped(): Promise<Buffer> {
  return await sharp({ create: { width: 400, height: 600, channels: 3, background: '#2f6d7a' } })
    .jpeg()
    .toBuffer();
}

/** Front, spine and back together — what Google sometimes serves as "large". */
async function spreadShaped(): Promise<Buffer> {
  return await sharp({ create: { width: 1400, height: 600, channels: 3, background: '#7a4b2f' } })
    .jpeg()
    .toBuffer();
}

/** Routes each URL to its own bytes, so which candidate won is observable. */
function serve(bodies: Readonly<Record<string, Buffer | undefined>>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = bodies[url];
      if (body === undefined) return new Response(null, { status: 404 });
      return new Response(Uint8Array.from(body), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      });
    }),
  );
}

/**
 * Every URL `fetch` was called with, in call order.
 *
 * `fetch` takes `string | URL | Request`, and only the first two stringify to
 * anything useful — `String(new Request(url))` is `[object Object]`, so a
 * `toContain` assertion against it would pass or fail for reasons unrelated to
 * the URL. Every call here passes a string; the other two arms are read rather
 * than assumed.
 */
function fetched(): string[] {
  return vi
    .mocked(fetch)
    .mock.calls.map(([url]) =>
      typeof url === 'string' ? url : url instanceof URL ? url.href : url.url,
    );
}

describe('cacheCover', () => {
  let dir: string;
  let vault: ObsidianAdapter;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-cover-'));
    vault = new ObsidianAdapter(dir);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  describe('which candidate wins', () => {
    it('passes over a jacket spread for the next candidate', async () => {
      serve({ [SPREAD]: await spreadShaped(), [COVER]: await coverShaped() });

      const cached = await cacheCover([SPREAD, COVER], 'The Tidal Engine', vault);

      // The whole reason the downloader takes a list rather than one URL.
      expect(cached?.source).toBe('open-library');
    });

    it('keeps a spread rather than leaving the book bare', async () => {
      // Nothing cover-shaped anywhere: a wrong-shaped cover still beats none.
      serve({ [SPREAD]: await spreadShaped() });

      const cached = await cacheCover([SPREAD], 'The Tidal Engine', vault);

      expect(cached?.relativePath).toBe('covers/the-tidal-engine.jpg');
      expect(cached?.source).toBe('google-books');
    });

    it('keeps a spread that comes after a download that failed', async () => {
      serve({ [SPREAD]: await spreadShaped() });

      const cached = await cacheCover([DEAD, SPREAD], 'The Tidal Engine', vault);

      expect(cached?.relativePath).toBe('covers/the-tidal-engine.jpg');
    });

    it('passes over a blank card, and keeps none when there is nothing else', async () => {
      const blank = await sharp({
        create: { width: 400, height: 600, channels: 3, background: '#fbfbfb' },
      })
        .jpeg()
        .toBuffer();
      const cover = await coverShaped();
      serve({ [DEAD]: blank, [COVER]: cover });

      expect(await cacheCover([DEAD], 'The Tidal Engine', vault)).toBeUndefined();
      const cached = await cacheCover([DEAD, COVER], 'The Tidal Engine', vault);

      expect(cached?.source).toBe('open-library');
      expect(await readFile(join(vault.coverDir(), 'the-tidal-engine.jpg'))).toEqual(cover);
    });

    describe('a broken picture', () => {
      const cutShort = async (): Promise<Buffer> => (await coverShaped()).subarray(0, -200);
      const onlyStartsLikeOne = async (): Promise<Buffer> =>
        Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);

      const withoutItsLastByte = async (): Promise<Buffer> =>
        (
          await sharp(await coverShaped())
            .png({ compressionLevel: 0 })
            .toBuffer()
        ).subarray(0, -1);

      it.each([
        ['cut short', cutShort],
        ['a PNG without its last byte', withoutItsLastByte],
        ['a picture in its first bytes alone', onlyStartsLikeOne],
      ])('%s is passed over, and never kept', async (_, broken) => {
        const cover = await coverShaped();
        serve({ [DEAD]: await broken(), [COVER]: cover });

        // No cover at all, so `enrich` asks again next time.
        expect(await cacheCover([DEAD], 'The Tidal Engine', vault)).toBeUndefined();
        const cached = await cacheCover([DEAD, COVER], 'The Tidal Engine', vault);

        expect(cached?.source).toBe('open-library');
        expect(await readdir(vault.coverDir())).toEqual(['the-tidal-engine.jpg']);
        expect(await readFile(join(vault.coverDir(), 'the-tidal-engine.jpg'))).toEqual(cover);
      });
    });

    it('records the provider of the URL that won, not the one asked first', async () => {
      // `cover_source` describes the bytes on disk. A candidate that 404s must
      // not leave its provider's name next to somebody else's image.
      serve({ [COVER]: await coverShaped() });

      const cached = await cacheCover([DEAD, COVER], 'The Tidal Engine', vault);

      expect(cached?.source).toBe('open-library');
    });

    it('reads a spine colour from the bytes it kept', async () => {
      serve({ [COVER]: await coverShaped() });

      const cached = await cacheCover([COVER], 'The Tidal Engine', vault);

      expect(cached?.spineColor).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });

  describe('the file it is kept in', () => {
    const RED = 'https://covers.openlibrary.org/b/id/2-L.jpg';
    const BLUE = 'https://covers.openlibrary.org/b/id/3-L.jpg';
    const plain = async (background: string): Promise<Buffer> =>
      await sharp({ create: { width: 400, height: 600, channels: 3, background } })
        .jpeg()
        .toBuffer();

    it.each([
      ['two Japanese titles', '灯台', '庭園', 'cover'],
      ['two books of one title', 'Selected Poems', 'Selected Poems', 'selected-poems'],
    ])('is not shared by %s', async (_, first, second, stem) => {
      const [red, blue] = [await plain('#aa2222'), await plain('#2222aa')];
      serve({ [RED]: red, [BLUE]: blue });

      const one = await cacheCover([RED], first, vault);
      const two = await cacheCover([BLUE], second, vault);

      expect(one?.relativePath).toBe(`covers/${stem}.jpg`);
      expect(two?.relativePath).toBe(`covers/${stem}-2.jpg`);
      expect(await readFile(join(vault.coverDir(), `${stem}.jpg`))).toEqual(red);
      expect(await readFile(join(vault.coverDir(), `${stem}-2.jpg`))).toEqual(blue);
      expect(two?.spineColor).not.toBe(one?.spineColor);
    });

    it('ends in .jpg when the address names no picture type', async () => {
      const url = 'https://books.google.com/books/content?id=1&img=1';
      serve({ [url]: await coverShaped() });

      const cached = await cacheCover([url], 'The Tidal Engine', vault);

      expect(cached?.relativePath).toBe('covers/the-tidal-engine.jpg');
    });

    it('is written for a title longer than a file name can be', async () => {
      serve({ [COVER]: await coverShaped() });

      expect(await cacheCover([COVER], 'Long '.repeat(80), vault)).toBeDefined();
    });

    it('is given up, without an error, when the folder cannot be made', async () => {
      serve({ [COVER]: await coverShaped() });
      const inTheWay = join(dir, 'a-file');
      await writeFile(inTheWay, '');
      vi.spyOn(vault, 'coverDir').mockReturnValue(join(inTheWay, 'covers'));

      expect(await cacheCover([COVER], 'The Tidal Engine', vault)).toBeUndefined();
    });

    it('is given up on a full disk, and tried under no other name', async () => {
      serve({ [COVER]: await coverShaped() });
      Object.assign(disk, { full: true, tries: 0 });
      try {
        expect(await cacheCover([COVER], 'The Tidal Engine', vault)).toBeUndefined();
      } finally {
        disk.full = false;
      }
      expect(disk.tries).toBe(1);
    });

    it('is used again when the same picture comes back', async () => {
      serve({ [RED]: await plain('#aa2222'), [BLUE]: await plain('#2222aa') });

      for (const url of [RED, BLUE, RED, BLUE]) await cacheCover([url], '灯台', vault);

      expect((await readdir(vault.coverDir())).sort()).toEqual(['cover-2.jpg', 'cover.jpg']);
    });
  });

  describe('nothing to try', () => {
    it('returns undefined for an empty list without fetching', async () => {
      serve({});

      expect(await cacheCover([], 'The Tidal Engine', vault)).toBeUndefined();
      expect(fetch).not.toHaveBeenCalled();
    });

    it('returns undefined when every candidate is absent', async () => {
      // The shape callers actually hold: two optional metadata fields, neither
      // set. Filtering that list was duplicated at every call site until the
      // downloader took it on.
      serve({});

      expect(await cacheCover([undefined, undefined], 'The Tidal Engine', vault)).toBeUndefined();
      expect(fetch).not.toHaveBeenCalled();
    });

    it('tries the candidates that are present and ignores the gaps', async () => {
      serve({ [COVER]: await coverShaped() });

      const cached = await cacheCover([undefined, COVER], 'The Tidal Engine', vault);

      expect(cached?.source).toBe('open-library');
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('returns undefined when every download fails', async () => {
      serve({});

      expect(await cacheCover([DEAD], 'The Tidal Engine', vault)).toBeUndefined();
    });
  });

  /**
   * The preference rule end to end — the half a structural gate cannot reach.
   *
   * G22 proves the ranking is written in exactly one place. It cannot prove
   * that place ranks it the right way round, and for a while nothing did:
   * reversing `coverUrls` left all 290 tests green, because a reversed
   * preference is not an error anywhere. A cover still downloads, it is still
   * the right book, and `cover_source` is still correct for the bytes kept —
   * you have simply kept a ~128px thumbnail instead of the large image.
   *
   * Asserted through the downloader rather than on the tuple alone, because the
   * thing worth protecting is which bytes reach the shelf, not the shape of a
   * return value.
   */
  describe('the preference rule reaches the network', () => {
    const LARGE = 'https://books.google.com/large.jpg';
    const SMALL = 'https://books.google.com/thumbnail.jpg';

    it('asks for the large cover before the small one', async () => {
      serve({ [LARGE]: await coverShaped(), [SMALL]: await coverShaped() });

      await cacheCover(
        coverUrls({
          title: 'The Tidal Engine',
          coverUrl: SMALL,
          coverUrlLarge: LARGE,
          source: 'google-books',
        }),
        'The Tidal Engine',
        vault,
      );

      expect(fetched()[0]).toBe(LARGE);
    });

    it('falls back to the small cover when there is no large one', async () => {
      serve({ [SMALL]: await coverShaped() });

      const cached = await cacheCover(
        coverUrls({ title: 'The Tidal Engine', coverUrl: SMALL, source: 'google-books' }),
        'The Tidal Engine',
        vault,
      );

      expect(cached?.relativePath).toBe('covers/the-tidal-engine.jpg');
      expect(fetched()).toEqual([SMALL]);
    });
  });
});
