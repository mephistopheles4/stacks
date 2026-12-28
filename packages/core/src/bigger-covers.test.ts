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

    it.each([
      { appleEdge: 900, googleEdge: 1200, larger: 'google-books' },
      { appleEdge: 1200, googleEdge: 900, larger: 'apple-books' },
    ])('offers the larger of two, from $larger', async ({ appleEdge, googleEdge, larger }) => {
      await book();
      serve({
        [APPLE_ART]: await art(600, appleEdge, '#7a4b2f'),
        [GOOGLE_ART]: await art(600, googleEdge, '#4b7a2f'),
      });

      const found = await findBiggerCovers(vault, replies({ apple: apple(), google: google() }), {
        stage,
      });

      expect(found.offers.map((offer) => offer.source)).toEqual([larger]);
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
      { what: 'another title, naming no ISBN', title: 'Harbour Lights', named: [], offered: 0 },
      {
        what: 'another title, naming the same ISBN',
        title: 'Harbour Lights',
        named: [{ type: 'ISBN_13', identifier: '9781603580557' }],
        offered: 1,
      },
      { what: 'the same title, naming no ISBN', title: 'The Tidal Engine', named: [], offered: 1 },
    ])('an ISBN answer with $what: $offered offer(s)', async ({ title, named, offered }) => {
      await book('isbn: "9781603580557"\n');
      serve({ [GOOGLE_ART]: await art(800, 1200, '#4b7a2f') });
      const imageLinks = { thumbnail: GOOGLE_ART };
      const authors = [offered === 0 ? 'Ines Cole' : 'Mara Voss'];
      const volumeInfo = { title, authors, industryIdentifiers: named, imageLinks };

      const found = await findBiggerCovers(
        vault,
        replies({ apple: NOTHING, google: { items: [{ volumeInfo }] } }),
        { stage },
      );

      expect(found.offers).toHaveLength(offered);
    });

    it.each([
      { what: 'a blank card', image: async () => await art(800, 1200, '#ffffff') },
      { what: 'a jacket spread', image: async () => await art(1400, 900, '#7a4b2f') },
      {
        what: 'a jacket spread stored on its side',
        image: async () =>
          await sharp(await art(900, 1400, '#7a4b2f'))
            .withMetadata({ orientation: 6 })
            .toBuffer(),
      },
      {
        what: 'a transparent picture',
        image: async () =>
          await sharp({
            create: {
              width: 800,
              height: 1200,
              channels: 4,
              background: { r: 0, g: 0, b: 0, alpha: 0 },
            },
          })
            .png()
            .toBuffer(),
      },
    ])('$what', async ({ image }) => {
      await book();
      serve({ [APPLE_ART]: await image() });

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
      { what: 'a word that starts like a yes', ask: async () => 'yikes' },
      { what: 'a sentence that ends in a yes', ask: async () => 'not a yes' },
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
      expect(printed.some((line) => line.startsWith('Nothing was asked'))).toBe(ask === undefined);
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

      const output = await review(replies({ apple: apple(), google: NOTHING }), async () => {
        await writeFile(join(dir, COVER), mine);
        return 'y';
      });

      expect(output).toContain('not swapped');
      expect((await readFile(join(dir, COVER))).equals(mine)).toBe(true);
    });

    it('leaves a note alone when it was given another cover after the page was made', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      let before = {};

      const output = await review(replies({ apple: apple(), google: NOTHING }), async () => {
        await vault.updateBook(NOTE, { cover: 'covers/mine.jpg' });
        before = await vaultFiles();
        return 'y';
      });

      expect(output).toContain('not swapped');
      expect(await vaultFiles()).toEqual(before);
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
      expect(shipped.map((name) => name.replaceAll('\\', '/'))).toContain('covers/tidal.jpg');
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
    it.each(
      [2, 3, 4, 5].flatMap((stopAfter) =>
        ['open-library', undefined].map((recorded) => ({ stopAfter, recorded })),
      ),
    )(
      'stopped after step $stopAfter, source $recorded: the cover is whole and undo restores it',
      async ({ stopAfter, recorded }) => {
        await book();
        const read = await spineColour(join(dir, COVER));
        const sourceLine = recorded === undefined ? '' : `cover_source: ${recorded}\n`;
        await book(`${sourceLine}spine_color: "${read ?? ''}"\n`);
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
          [500, recorded],
          [500, 'unknown'],
          [1200, 'unknown'],
          [1200, 'apple-books'],
        ]).toContainEqual([height, source]);
        expect((await unfinishedSwaps(vault)).size).toBe(source === 'unknown' ? 1 : 0);

        await undoSwap(vault, 'tidal');

        const after = await vaultFiles();
        expect({ [NOTE]: after[NOTE], [COVER]: after[COVER] }).toEqual(before);
        expect((await unfinishedSwaps(vault)).size).toBe(0);
      },
    );

    it('changes no cover or note in its first step', async () => {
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
    });

    it.each([3, 4])(
      'names a book cut off after step %i, and offers it once undone',
      async (stop) => {
        await book();
        serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
        const get = replies({ apple: apple(), google: NOTHING });
        const [offer] = (await findBiggerCovers(vault, get, { stage })).offers;
        if (offer === undefined) throw new Error('no offer to swap');
        const steps = swapSteps(vault, offer, new Date('2026-01-02T03:04:05Z'));
        for (let n = 0; n < stop; n += 1) await steps.next();

        const found = await findBiggerCovers(vault, get, { stage });
        expect(found.offers).toEqual([]);
        expect(found.skipped[0]?.reason).toContain('cut off');

        await undoSwap(vault, 'tidal');
        expect((await vault.listBooks())[0]?.coverSource).toBe('open-library');
        // A source recorded as unknown later is not a swap cut off.
        await vault.updateBook(NOTE, { cover_source: 'unknown' });
        expect((await findBiggerCovers(vault, get, { stage })).offers).toHaveLength(1);
      },
    );

    it('leaves a spine colour set by hand after the swap alone', async () => {
      await book();
      const read = await spineColour(join(dir, COVER));
      await book(`spine_color: "${read ?? ''}"\n`);
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      await vault.updateBook(NOTE, { spine_color: '#123456' });

      await undoSwap(vault, 'tidal');

      expect((await vault.listBooks())[0]?.spineColor).toBe('#123456');
    });

    it('says a swap did not finish when it fails after the note has changed', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const update = vault.updateBook.bind(vault);
      vi.spyOn(vault, 'updateBook').mockImplementation(async (path, changes, options) => {
        if (changes['cover_source'] === 'apple-books') throw new Error('disk full');
        return update(path, changes, options);
      });

      const output = await review(replies({ apple: apple(), google: NOTHING }));

      expect(output).toContain('did not finish: disk full');
      expect(output).not.toContain('not swapped');
    });

    it('keeps a title out of the command it prints, and control characters out of the terminal', async () => {
      await book();
      const note = await readFile(join(dir, NOTE), 'utf8');
      await writeFile(
        join(dir, NOTE),
        note.replace('title: The Tidal Engine', 'title: "The Tidal Engine $(x)\\L\\e[2K"'),
      );
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const asked: string[] = [];

      const output = await review(
        replies({ apple: apple('The Tidal Engine $(x)'), google: NOTHING }),
        async (question) => {
          asked.push(question);
          return 'y';
        },
      );

      expect(output).toContain('covers --undo "<title>"');
      expect(output).not.toContain('$(x)');
      expect(asked).toHaveLength(1);
      expect(asked[0]).not.toContain('\u001b');
      expect(asked[0]).not.toContain('\u2028');
      expect(await undoSwap(vault, 'tidal')).not.toContain('\u001b');
      expect(await review(replies({ apple: NOTHING, google: NOTHING }))).not.toContain('\u001b');
    });

    it('changes nothing for a title it swapped no cover of, or a note given another cover', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      const swapped = await vaultFiles();

      await expect(undoSwap(vault, 'Another Book')).rejects.toThrow(/no swapped cover/);
      expect(await vaultFiles()).toEqual(swapped);

      await vault.updateBook(NOTE, { cover: 'covers/mine.jpg' });
      const moved = await vaultFiles();
      await expect(undoSwap(vault, 'tidal')).rejects.toThrow(/changed/);
      expect(await vaultFiles()).toEqual(moved);
    });

    it('names no provider for a cover while an undo is cut off', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      const update = vault.updateBook.bind(vault);
      vi.spyOn(vault, 'updateBook').mockImplementation(async (path, changes, options) => {
        if (changes['cover_source'] !== 'unknown') throw new Error('disk full');
        return update(path, changes, options);
      });

      await expect(undoSwap(vault, 'tidal')).rejects.toThrow('disk full');
      expect((await vault.listBooks())[0]?.coverSource).toBe('unknown');
    });

    it('refuses an empty title', async () => {
      await expect(undoSwap(vault, ' ')).rejects.toThrow(/needs a title/);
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
      // It arrived, but cut short.
      const noise = { type: 'gaussian' as const, mean: 128, sigma: 40 };
      const whole = await sharp({
        create: { width: 800, height: 1200, channels: 3, background: '#7a4b2f', noise },
      })
        .jpeg()
        .toBuffer();
      serve({ [APPLE_ART]: whole.subarray(0, 40_000) });
      expect(await review(replies({ apple: apple(), google: NOTHING }))).toMatch(
        /The Tidal Engine.*not fully checked/,
      );
      printed.length = 0;
      expect(await review(replies({ apple: NOTHING, google: NOTHING }))).not.toContain(
        'not fully checked',
      );
    });
  });

  describe('a note a swap would damage', () => {
    it('is not offered when its cover_source holds a value that cannot be read', async () => {
      await book('cover_source: my own scan\n');
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const before = await vaultFiles();

      const output = await review(replies({ apple: apple(), google: NOTHING }));

      expect(output).toContain('skipped, its cover_source holds a value that cannot be read');
      expect(await vaultFiles()).toEqual(before);
    });

    it('is not swapped when it stops being UTF-8 after the page was made', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      let before: Record<string, string> = {};

      const output = await review(replies({ apple: apple(), google: NOTHING }), async () => {
        const note = await readFile(join(dir, NOTE), 'utf8');
        await writeFile(join(dir, NOTE), Buffer.from(note.replace('Mine', 'Caf\u00e9'), 'latin1'));
        before = await vaultFiles();
        return 'y';
      });

      expect(output).toContain('not swapped: its note cannot be edited safely');
      expect(await vaultFiles()).toEqual(before);
    });

    it('is not offered when its colour is shared with another key', async () => {
      await book();
      const colour = (await spineColour(join(dir, COVER))) ?? '';
      await book(`cover_source: open-library\nspine_color: &c "${colour}"\naccent: *c\n`);
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      const before = await vaultFiles();

      const output = await review(replies({ apple: apple(), google: NOTHING }));

      expect(output).toContain('skipped, its note cannot be edited safely');
      expect(await vaultFiles()).toEqual(before);
    });

    it('keeps a source typed after the swap when asked to undo it', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      const note = await readFile(join(dir, NOTE), 'utf8');
      const typed = note.replace(/cover_source: .*/, 'cover_source: my own scan');
      expect(typed).not.toBe(note);
      await writeFile(join(dir, NOTE), typed);
      const before = await vaultFiles();

      await expect(undoSwap(vault, 'tidal')).rejects.toThrow('cover_source holds a value');

      expect(await vaultFiles()).toEqual(before);
    });

    it('keeps the bigger cover and the record when an undo cannot write the note', async () => {
      await book();
      serve({ [APPLE_ART]: await art(800, 1200, '#7a4b2f') });
      await review(replies({ apple: apple(), google: NOTHING }));
      const note = await readFile(join(dir, NOTE), 'utf8');
      await writeFile(join(dir, NOTE), Buffer.from(note.replace('Mine', 'Caf\u00e9'), 'latin1'));
      const before = await vaultFiles();

      await expect(undoSwap(vault, 'tidal')).rejects.toThrow('cannot be edited safely');

      expect(await vaultFiles()).toEqual(before);
    });
  });
});
