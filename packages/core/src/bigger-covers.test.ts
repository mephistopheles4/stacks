import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from './adapters/obsidian-adapter.ts';
import {
  findBiggerCovers,
  reviewBiggerCovers,
  swapSteps,
  undoSwap,
  unfinishedSwaps,
  type ReviewOptions,
} from './bigger-covers.ts';
import { spineColour } from './covers/dominant-colour.ts';
import type { HttpGet } from './metadata/index.ts';
import { publish } from './publish.ts';
import { isHost, spyOnWarn, type WarnSpy } from './test-support.ts';

/**
 * `stacks covers --bigger` and `--undo`, one block per claim of the spec
 * (STACKS-16). Every book, cover and reply here is made up, `fetch` is stubbed
 * and no provider is called.
 */

const NOTE = 'Library/The Tidal Engine.md';
const COVER = 'Library/covers/tidal.jpg';
const APPLE_ART = 'https://is1-ssl.mzstatic.com/image/thumb/tidal/1200x1200bb.jpg';
const GOOGLE_ART = 'https://books.google.com/books/content?id=tidal&zoom=4';

async function art(
  width: number,
  height: number,
  background: string,
  format: 'jpeg' | 'png' = 'jpeg',
): Promise<Buffer> {
  return await sharp({ create: { width, height, channels: 3, background } })
    .toFormat(format)
    .toBuffer();
}

function apple(title = 'The Tidal Engine', author = 'Mara Voss'): unknown {
  return {
    results: [
      {
        trackId: 1,
        trackName: title,
        artistName: author,
        artworkUrl100: APPLE_ART.replace('1200x1200bb', '100x100bb'),
      },
    ],
  };
}

function google(title = 'The Tidal Engine', author = 'Mara Voss'): unknown {
  return {
    items: [
      {
        id: 'tidal',
        volumeInfo: {
          title,
          authors: [author],
          language: 'en',
          imageLinks: { thumbnail: GOOGLE_ART.replace('zoom=4', 'zoom=1') },
        },
      },
    ],
  };
}

/** Each provider's reply; `undefined` is what the reader gives for one that is down. */
function replies(from: { apple?: unknown; google?: unknown }): HttpGet {
  return async (url) => (isHost(url, 'itunes.apple.com') ? from.apple : from.google);
}

const NOTHING = { results: [], items: [] };

function serve(images: Readonly<Record<string, Buffer>>): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = images[url];
      return body === undefined
        ? new Response(null, { status: 404 })
        : new Response(Uint8Array.from(body), { headers: { 'content-type': 'image/jpeg' } });
    }),
  );
}

describe('bigger covers', () => {
  let root: string;
  let dir: string;
  let stage: string;
  let vault: ObsidianAdapter;
  let warn: WarnSpy;
  let printed: string[];

  beforeEach(async () => {
    warn = spyOnWarn();
    printed = [];
    root = await mkdtemp(join(tmpdir(), 'stacks-bigger-'));
    dir = join(root, 'vault');
    stage = join(root, 'cache', 'bigger-covers');
    await mkdir(join(dir, 'Library', 'covers'), { recursive: true });
    vault = new ObsidianAdapter(dir);
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    warn.restore();
    await rm(root, { recursive: true, force: true });
  });

  /** One book with a small Open Library cover, the case `enrich` never improves. */
  async function book(extra = 'cover_source: open-library\n'): Promise<void> {
    await writeFile(
      join(dir, NOTE),
      `---\ntype: book\ntitle: The Tidal Engine\nauthor: Mara Voss # as printed\ncover: covers/tidal.jpg\n${extra}---\n\n## Thoughts\n\nMine.\n`,
    );
    await writeFile(join(dir, COVER), await art(333, 500, '#2f6d7a'));
  }

  /** Every file under the vault by path, so "unchanged" means byte for byte. */
  async function vaultFiles(): Promise<Record<string, string>> {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    const files: Record<string, string> = {};
    for (const entry of entries.filter((e) => e.isFile())) {
      const path = join(entry.parentPath, entry.name);
      files[relative(dir, path).replaceAll('\\', '/')] = createHash('sha256')
        .update(await readFile(path))
        .digest('hex');
    }
    return files;
  }

  async function review(
    get: HttpGet,
    ask: ReviewOptions['ask'] = async () => 'y',
  ): Promise<string> {
    await reviewBiggerCovers(vault, get, {
      stage,
      print: (line) => printed.push(line),
      ...(ask === undefined ? {} : { ask }),
    });
    return printed.join('\n');
  }

  describe('claim 1 — which covers are small, and what counts as bigger', () => {
    it.each([
      { old: 512, offered: 1 },
      { old: 513, offered: 0 },
    ])('an old cover $old px tall gets $offered offer(s)', async ({ old, offered }) => {
      await book();
      await writeFile(join(dir, COVER), await art(340, old, '#2f6d7a'));
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const get = vi.fn(replies({ apple: apple(), google: NOTHING }));

      const found = await findBiggerCovers(vault, get, { stage });

      expect(found.offers).toHaveLength(offered);
      expect(get.mock.calls.length > 0).toBe(offered === 1);
    });

    it.each([
      { edge: 512, offered: 0 },
      { edge: 513, offered: 1 },
    ])('new art $edge px tall gets $offered offer(s)', async ({ edge, offered }) => {
      await book();
      serve({ [APPLE_ART]: await art(340, edge, '#7a4b2f') });

      const found = await findBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), {
        stage,
      });

      expect(found.offers).toHaveLength(offered);
    });

    it('offers the larger of two', async () => {
      await book();
      serve({
        [APPLE_ART]: await art(600, 900, '#7a4b2f'),
        [GOOGLE_ART]: await art(800, 1200, '#4b7a2f'),
      });

      const found = await findBiggerCovers(vault, replies({ apple: apple(), google: google() }), {
        stage,
      });

      expect(found.offers.map((offer) => offer.source)).toEqual(['google-books']);
    });
  });

  describe('claim 2 — what is never offered', () => {
    it('another book, by title or by ISBN', async () => {
      serve({
        [APPLE_ART]: await art(800, 1200, '#7a4b2f'),
        [GOOGLE_ART]: await art(800, 1200, '#4b7a2f'),
      });
      const other = replies({
        apple: apple('Summary of The Tidal Engine'),
        google: {
          items: [
            {
              volumeInfo: {
                title: 'Harbour Lights',
                authors: ['Ines Cole'],
                industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780306406157' }],
                imageLinks: { thumbnail: GOOGLE_ART },
              },
            },
          ],
        },
      });

      await book();
      expect((await findBiggerCovers(vault, other, { stage })).offers).toEqual([]);
      await book('isbn: "9781603580557"\n');
      expect((await findBiggerCovers(vault, other, { stage })).offers).toEqual([]);
    });

    it.each([
      { what: 'a blank card', width: 800, height: 1200, colour: '#ffffff' },
      { what: 'a jacket spread', width: 1400, height: 900, colour: '#7a4b2f' },
    ])('$what', async ({ width, height, colour }) => {
      await book();
      serve({ [APPLE_ART]: await art(width, height, colour) });

      const found = await findBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), {
        stage,
      });

      expect(found.offers).toEqual([]);
    });
  });

  describe('claim 3 — nothing is written without a yes', () => {
    it.each<{ what: string; ask: ReviewOptions['ask'] }>([
      { what: 'a no', ask: async () => 'n' },
      { what: 'an empty answer', ask: async () => '' },
      { what: 'the end of input', ask: async () => undefined },
      { what: 'a dry run, which asks nothing', ask: undefined },
    ])('after $what', async ({ ask }) => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const before = await vaultFiles();

      await reviewBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), {
        stage,
        print: (line) => printed.push(line),
        ...(ask === undefined ? {} : { ask }),
      });

      expect(await vaultFiles()).toEqual(before);
      expect(printed.join('\n')).toContain('index.html');
    });

    it('asks after the page exists, and a yes writes the bytes the page shows', async () => {
      await book();
      // Served as PNG for a file named .jpg, so the bytes shown are converted ones.
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f', 'png') });
      let shown: Buffer | undefined;

      await review(
        replies({ apple: apple('The Tidal Engine', 'Mara Voss <b>'), google: NOTHING }),
        async () => {
          const page = await readFile(join(stage, 'index.html'), 'utf8');
          expect(page).toContain('Mara Voss &lt;b&gt;');
          expect(page).not.toContain('<b>');
          const image = /src="([^"]*new[^"]*)"/.exec(page)?.[1] ?? '';
          shown = await readFile(join(stage, image));
          return 'y';
        },
      );

      expect((await readFile(join(dir, COVER))).equals(shown ?? Buffer.alloc(0))).toBe(true);
      expect((await sharp(shown).metadata()).format).toBe('jpeg');
    });

    it('leaves a cover alone when it changed after the page was made', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const mine = await art(400, 500, '#101080');

      await review(replies({ apple: apple(), google: NOTHING }), async () => {
        await writeFile(join(dir, COVER), mine);
        return 'y';
      });

      expect((await readFile(join(dir, COVER))).equals(mine)).toBe(true);
    });

    it('skips a cover file two notes share', async () => {
      await book();
      await writeFile(
        join(dir, 'Library', 'Second.md'),
        '---\ntype: book\ntitle: Second\ncover: covers/tidal.jpg\n---\n',
      );
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });

      const found = await findBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), {
        stage,
      });

      expect(found.offers).toEqual([]);
      expect(found.skipped).toHaveLength(2);
    });
  });

  describe('claim 4 — what a yes changes', () => {
    it('swaps the cover, names its provider, keeps the rest and the old file', async () => {
      await book('cover_source: open-library\nspine_color: "#123456"\n');
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const old = await readFile(join(dir, COVER));
      const note = await readFile(join(dir, NOTE), 'utf8');

      await review(replies({ apple: apple(), google: NOTHING }));

      expect((await sharp(join(dir, COVER)).metadata()).height).toBe(1200);
      // Everything but the one line, the hand-set spine colour included.
      expect(await readFile(join(dir, NOTE), 'utf8')).toBe(
        note.replace('cover_source: open-library', 'cover_source: apple-books'),
      );
      const replaced = join(dir, 'Library', 'covers', 'replaced');
      const kept = (await readdir(replaced)).filter((name) => name.endsWith('.jpg'));
      expect(kept).toHaveLength(1);
      expect((await readFile(join(replaced, kept[0] ?? ''))).equals(old)).toBe(true);

      const out = join(root, 'public');
      await publish(await vault.listBooks(), vault, out, { isPublic: true });
      const shipped = await readdir(out, { recursive: true });
      expect(shipped.filter((name) => /\.jpg$/.test(name))).toHaveLength(2);
      expect(shipped.filter((name) => name.includes(kept[0] ?? ''))).toEqual([]);
    });

    it('moves a spine colour that was read from the old cover', async () => {
      await book();
      const read = await spineColour(join(dir, COVER));
      await book(`spine_color: "${read ?? ''}"\n`);
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });

      await review(replies({ apple: apple(), google: NOTHING }));

      const [after] = await vault.listBooks();
      expect(after?.spineColor).toBe(await spineColour(join(dir, COVER)));
      expect(after?.spineColor).not.toBe(read);
    });
  });

  describe('claim 5 — a swap cut off, and undone', () => {
    it.each([2, 3, 4, 5])(
      'stopped after step %i the cover is whole and undo restores it',
      async (stopAfter) => {
        await book();
        const read = await spineColour(join(dir, COVER));
        await book(`cover_source: open-library\nspine_color: "${read ?? ''}"\n`);
        serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
        const before = await vaultFiles();
        const [offer] = (
          await findBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), { stage })
        ).offers;
        if (offer === undefined) throw new Error('no offer to swap');

        // Abandoned, never closed: nothing after the step runs, as when the process dies.
        const steps = swapSteps(vault, offer, new Date('2026-01-02T03:04:05Z'));
        for (let n = 0; n < stopAfter; n += 1) expect((await steps.next()).done).toBe(false);

        const height = (await sharp(await readFile(join(dir, COVER))).metadata()).height;
        const source = (await vault.listBooks())[0]?.coverSource;
        expect([
          [500, 'open-library'],
          [500, 'unknown'],
          [1200, 'unknown'],
          [1200, 'apple-books'],
        ]).toContainEqual([height, source]);
        expect(await unfinishedSwaps(vault)).toEqual(
          source === 'unknown' ? ['The Tidal Engine'] : [],
        );

        await undoSwap(vault, 'tidal');

        const after = await vaultFiles();
        expect({ [NOTE]: after[NOTE], [COVER]: after[COVER] }).toEqual(before);
        expect(await unfinishedSwaps(vault)).toEqual([]);
      },
    );

    it('changes no cover or note in its first step, and takes five in all', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const before = await vaultFiles();
      const [offer] = (
        await findBiggerCovers(vault, replies({ apple: apple(), google: NOTHING }), { stage })
      ).offers;
      if (offer === undefined) throw new Error('no offer to swap');

      const steps = swapSteps(vault, offer, new Date('2026-01-02T03:04:05Z'));
      await steps.next();
      expect(await vaultFiles()).toMatchObject(before);

      let taken = 1;
      while ((await steps.next()).done !== true) taken += 1;
      expect(taken).toBe(5);
    });

    it('refuses to undo over a cover the owner added since', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      const mine = await art(700, 1000, '#101080');
      await writeFile(join(dir, COVER), mine);

      await expect(undoSwap(vault, 'The Tidal Engine')).rejects.toThrow(/changed/);

      expect((await readFile(join(dir, COVER))).equals(mine)).toBe(true);
    });

    it('refuses a title that fits two swapped books, unless it is one of them exactly', async () => {
      await book();
      await writeFile(
        join(dir, 'Library', 'Return.md'),
        '---\ntype: book\ntitle: The Tidal Engine Returns Again At Last\nauthor: Mara Voss\ncover: covers/return.jpg\n---\n',
      );
      await writeFile(join(dir, 'Library', 'covers', 'return.jpg'), await art(330, 500, '#2f6d7a'));
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const get: HttpGet = async (url) =>
        !isHost(url, 'itunes.apple.com')
          ? NOTHING
          : apple(
              url.includes('Returns')
                ? 'The Tidal Engine Returns Again At Last'
                : 'The Tidal Engine',
            );
      await review(get);

      await expect(undoSwap(vault, 'tidal')).rejects.toThrow(/more than one/);
      await undoSwap(vault, 'the tidal engine');

      expect((await sharp(await readFile(join(dir, COVER))).metadata()).height).toBe(500);
    });
  });

  describe('claim 6 — one provider silent', () => {
    it('still offers the other one’s cover', async () => {
      await book();
      serve({ [GOOGLE_ART]: await art(800, 1200, '#4b7a2f') });

      const found = await findBiggerCovers(vault, replies({ google: google() }), { stage });

      expect(found.offers.map((offer) => offer.source)).toEqual(['google-books']);
    });

    it('reports a book left without one as not fully checked, and a real miss as none', async () => {
      await book();
      serve({});

      expect(await review(replies({ google: NOTHING }))).toMatch(
        /The Tidal Engine.*not fully checked/,
      );
      printed.length = 0;
      // Found, but the image itself did not arrive.
      expect(await review(replies({ apple: apple(), google: NOTHING }))).toMatch(
        /The Tidal Engine.*not fully checked/,
      );
      printed.length = 0;
      expect(await review(replies({ apple: NOTHING, google: NOTHING }))).not.toContain(
        'not fully checked',
      );
    });
  });
});
