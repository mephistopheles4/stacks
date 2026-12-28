import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from '../adapters/obsidian-adapter.ts';
import type { HttpGet } from '../metadata/http.ts';
import { parseAudibleExport } from './audible.ts';
import { importBooks } from './index.ts';
import { plantedCover, readApiFixture, spyOnWarn, type WarnSpy } from '../test-support.ts';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, readFile: vi.fn(real.readFile) };
});

const EXPORT = readApiFixture('audible-export.json');

describe('parseAudibleExport', () => {
  it('joins title and subtitle, and always tags the book audiobook', () => {
    const [first] = parseAudibleExport(EXPORT);

    expect(first?.input.title).toBe('The Tidal Engine: Notes From an Estuary');
    expect(first?.input.author).toBe('Marisol Vane');
    expect(first?.input.tags?.[0]).toBe('audiobook');
    expect(first?.input.tags).toContain('engineering');
    expect(first?.input.tags).toContain('nature writing');
  });

  it('maps IsFinished onto status, since Audible has no richer notion', () => {
    const books = parseAudibleExport(EXPORT);
    expect(books[0]?.input.status).toBe('read');
    expect(books[1]?.input.status).toBe('reading');
  });

  it('carries narrator, ASIN, runtime and publisher as extra keys', () => {
    const [first] = parseAudibleExport(EXPORT);
    expect(first?.input.extra).toMatchObject({
      narrator: 'Priya Raman',
      asin: 'B0FIXAUD01',
      duration: '4h 38m',
      publisher: 'Riverbend Audio',
      source: 'audible',
    });
  });

  it('never carries the account email or the publisher blurb', () => {
    // The email is the owner's, and Description is someone else's copyrighted
    // marketing copy. Neither belongs in a note, still less in a public build.
    const json = JSON.stringify(parseAudibleExport(EXPORT));
    expect(json).not.toContain('reader@example.invalid');
    expect(json).not.toContain('marketing copy');
    expect(json).not.toContain('Description');
  });

  it('leaves finished unset unless asked, because the export has no such date', () => {
    expect(parseAudibleExport(EXPORT)[0]?.input.finished).toBeUndefined();

    const dated = parseAudibleExport(EXPORT, { dateAddedAsFinished: true });
    expect(dated[0]?.input.finished).toBe('2026-07-17');
    // An unfinished book never gets a finished date, whatever the flag says.
    expect(dated[1]?.input.finished).toBeUndefined();
    expect(dated[1]?.input.started).toBe('2026-07-17');
  });

  it('prefers the full-resolution cover', () => {
    expect(parseAudibleExport(EXPORT)[0]?.coverUrl).toBe(
      'https://m.media-amazon.com/images/I/81FIXTURELARGE.jpg',
    );
  });

  it('skips a record with no usable title rather than importing a blank book', () => {
    expect(parseAudibleExport(EXPORT)).toHaveLength(3);
  });

  it('returns nothing for input that is not an export', () => {
    expect(parseAudibleExport(null)).toEqual([]);
    expect(parseAudibleExport({ nope: true })).toEqual([]);
    expect(parseAudibleExport([1, 'two', null])).toEqual([]);
  });
});

describe('importBooks', () => {
  let dir: string;
  let warn: WarnSpy;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-import-'));
    warn = spyOnWarn();
  });

  afterEach(async () => {
    warn.restore();
    await rm(dir, { recursive: true, force: true });
  });

  it('writes the books, with their extra keys intact', async () => {
    const vault = new ObsidianAdapter(dir);
    const result = await importBooks(parseAudibleExport(EXPORT), vault, { skipCovers: true });

    expect(result.added).toBe(3);
    expect(result.duplicates).toBe(0);

    const added = result.outcomes.find((o) => o.kind === 'added');
    const note = await readFile((added as { path: string }).path, 'utf8');
    expect(note).toContain('narrator:');
    expect(note).toContain('asin:');
    expect(note).toContain('source: audible');
  });

  it('is idempotent — running it twice adds nothing the second time', async () => {
    const vault = new ObsidianAdapter(dir);
    const books = parseAudibleExport(EXPORT);

    const first = await importBooks(books, vault, { skipCovers: true });
    const second = await importBooks(books, vault, { skipCovers: true });

    expect(first.added).toBe(3);
    expect(second.added).toBe(0);
    expect(second.duplicates).toBe(3);
    expect(await vault.listBooks()).toHaveLength(3);
  });

  it('shelves each book in another script once', async () => {
    const vault = new ObsidianAdapter(dir);
    const books = parseAudibleExport([
      { Title: 'Маяк и море', AuthorNames: 'Анна Белова' },
      { Title: '灯台 2', AuthorNames: '山田花' },
      { Title: '庭園 2', AuthorNames: '川口実' },
    ]);

    expect((await importBooks(books, vault)).added).toBe(3);
    expect(await importBooks(books, vault)).toMatchObject({ added: 0, duplicates: 3 });
  });

  it('knows a shelved book by its ISBN under another title, and no other book by it', async () => {
    const vault = new ObsidianAdapter(dir);
    await vault.writeBook({ title: 'The Salt Road Ledger', isbn: '9781000000016' });

    const { outcomes } = await importBooks(
      [
        { input: { title: 'Ledgers of Salt', isbn: '978-1-00-000001-6' } },
        { input: { title: 'Lantern Work', isbn: '9781000000023' } },
      ],
      vault,
      { skipCovers: true },
    );

    expect(outcomes.map((o) => o.kind)).toEqual(['duplicate', 'added']);
  });

  it.each([
    ['nobody is asked for a print cover', {}],
    ['no provider has one', { get: async () => undefined }],
  ])('records the export’s own cover when %s', async (_name, options) => {
    const image = Uint8Array.from(await plantedCover(400, 600, { format: 'jpeg' }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(image, { headers: { 'content-type': 'image/jpeg' } })),
    );
    const vault = new ObsidianAdapter(dir);
    await importBooks(
      [{ input: { title: 'Lantern Work' }, coverUrl: 'https://example.invalid/cover.jpg' }],
      vault,
      options,
    );
    vi.unstubAllGlobals();

    expect((await vault.listBooks())[0]?.cover).toBeDefined();
  });

  it('does not shelve an audiobook beside the print edition of the same book', async () => {
    const vault = new ObsidianAdapter(dir);
    await vault.writeBook({ title: 'Staff Engineer', author: 'Will Larson', status: 'read' });

    const result = await importBooks(parseAudibleExport(EXPORT), vault, { skipCovers: true });

    // The export's title carries a long subtitle the vault's copy does not.
    expect(result.duplicates).toBe(1);
    const duplicate = result.outcomes.find((o) => o.kind === 'duplicate');
    expect(duplicate).toMatchObject({ existing: 'Staff Engineer' });
  });

  it.each([
    ['a key given twice', '---\ntype: book\ntitle: Kept\ntitle: Kept\n---\n'],
    ['no closing fence', '---\ntype: book\ntitle: Kept\n\nBody.\n'],
    ['a blank line first', '\n---\ntype: book\ntitle: Kept\n---\n'],
    ['a conflict marker first', '<<<<<<< HEAD\n---\ntype: book\ntitle: Kept\n---\n'],
    ['four dashes', '----\ntype: book\ntitle: Kept\n---\n'],
    ['a long dash', '\u2014\ntype: book\ntitle: Kept\n---\n'],
    ['the fence twice', '---\n---\ntype: book\ntitle: Kept\n\nBody.\n'],
    ['no space after the colons', '---\ntype:book\ntitle:Kept\n---\n'],
    ['properties as a list', '---\n- type: book\n- title: Kept\n---\n'],
    ['CR line endings', '---\rtype: book\rtitle: Kept\r---\r'],
    ['UTF-16', Buffer.from('\uFEFF---\ntype: book\ntitle: Kept\n---\n', 'utf16le')],
    ['Windows-1252', Buffer.from('---\ntype: book\ntitle: \u00C9lan\n---\n', 'latin1')],
  ])('stops at notes it cannot read and names each one: %s', async (_, source) => {
    await mkdir(join(dir, 'Library'), { recursive: true });
    await writeFile(join(dir, 'Library', 'Broken.md'), source);
    await writeFile(join(dir, 'Library', 'Other.md'), source);
    const books = parseAudibleExport(EXPORT);

    for (const dryRun of [true, false]) {
      await expect(
        importBooks(books, new ObsidianAdapter(dir), { dryRun, skipCovers: true }),
      ).rejects.toThrow(/Library\/Broken\.md, Library\/Other\.md/);
    }
    expect(await readdir(join(dir, 'Library'))).toEqual(['Broken.md', 'Other.md']);
  });

  it('stops at a note whose file cannot be opened', async () => {
    const vault = new ObsidianAdapter(dir);
    await vault.writeBook({ title: 'Locked' });
    vi.mocked(readFile).mockRejectedValueOnce(new Error('EBUSY'));

    await expect(
      importBooks(parseAudibleExport(EXPORT), vault, { skipCovers: true }),
    ).rejects.toThrow(/Library\/Locked\.md/);
  });

  it('does not stop at a note that is not a book', async () => {
    await mkdir(join(dir, 'Library'), { recursive: true });
    await writeFile(join(dir, 'Library', 'Prose.md'), 'Prose only.\n', 'utf8');
    await writeFile(join(dir, 'Library', 'Rule.md'), '---\nProse.\n', 'utf8');
    await writeFile(join(dir, 'Library', 'Accents.md'), Buffer.from('\u00C9lan.\n', 'latin1'));
    await writeFile(join(dir, 'Library', 'Format.md'), '```yaml\ntype: book\n```\n', 'utf8');
    await writeFile(join(dir, 'Library', 'Plain.md'), 'Prose.\n\n---\n\nMore.\n', 'utf8');
    await writeFile(join(dir, 'Library', 'Empty.md'), '---\n---\nProse.\n', 'utf8');
    await writeFile(join(dir, 'Library', 'Other.md'), '---\ntype: author\n---\n', 'utf8');

    const result = await importBooks(parseAudibleExport(EXPORT), new ObsidianAdapter(dir), {
      skipCovers: true,
    });

    expect(result.added).toBe(3);
  });

  it.each([
    '[Will Larson, Someone Else]',
    '\n  - Someone Else\n  - Will Larson',
    '[[Will Larson]]',
  ])('finds a shelved book whose authors are a list: %j', async (authors) => {
    await mkdir(join(dir, 'Library'), { recursive: true });
    await writeFile(
      join(dir, 'Library', 'Shelved.md'),
      `---\ntype: book\ntitle: Staff Engineer\nauthor: ${authors}\n---\n`,
    );

    const result = await importBooks(parseAudibleExport(EXPORT), new ObsidianAdapter(dir), {
      skipCovers: true,
    });

    expect(result.duplicates).toBe(1);
  });

  it('takes the note that matches with all its authors before one that shares a single one', async () => {
    const vault = new ObsidianAdapter(dir);
    const author = 'Ada Whitlock, Marisol Vane';
    await vault.writeBook({ title: 'Salt: Autumn', author });
    await vault.writeBook({ title: 'Salt: Harbour Winter', author });

    const result = await importBooks(
      [{ input: { title: 'Salt: Harbour Winter', author: 'Ada Whitlock' } }],
      vault,
      { skipCovers: true },
    );

    expect(result.outcomes).toMatchObject([
      { kind: 'duplicate', existing: 'Salt: Harbour Winter' },
    ]);
  });

  it.each([
    ['The Salt Road Ledger', 'The Salt Road Ledger: A History of Trade', 'duplicate'],
    ['Dune', 'Dune Messiah', 'added'],
    ['Team Topologies', 'Team Topologies in Practice', 'added'],
    ['Atomic Habits', 'Atomic Habits Planner', 'added'],
    ['Good Omens', 'Good Omens Script Book', 'added'],
    // The known limit: two books, told apart only after the colon.
    ['Dune', 'Dune: House Atreides', 'duplicate'],
    ['Calculus', 'Calculus: Early Transcendentals', 'duplicate'],
  ])('with one author shared, %s on the shelf and %s: %s', async (shelved, title, kind) => {
    const vault = new ObsidianAdapter(dir);
    await vault.writeBook({ title: shelved, author: 'Ada Whitlock, Marisol Vane' });

    const result = await importBooks([{ input: { title, author: 'Marisol Vane' } }], vault, {
      skipCovers: true,
    });

    expect(result.outcomes).toMatchObject([{ kind }]);
  });

  it.each([
    ['Ada Whitlock, M.D.', 'Marisol Vane, M.D.'],
    ['Vane, Marisol', 'Vane, Ada'],
    ['Ada Whitlock, \u6751\u4E0A \u6625\u6A39', 'Marisol Vane, \u6771\u91CE \u572D\u543E'],
  ])('does not take part of a name for an author: %s and %s', async (shelved, author) => {
    const vault = new ObsidianAdapter(dir);
    await vault.writeBook({ title: 'Long Harbour Winter', author: shelved });

    const result = await importBooks(
      [{ input: { title: 'Long Harbour Winter: A Memoir', author } }],
      vault,
      { skipCovers: true },
    );

    expect(result.added).toBe(1);
  });

  it('catches a book duplicated inside one export, even in a dry run', async () => {
    const vault = new ObsidianAdapter(dir);
    const books = parseAudibleExport(EXPORT);
    const doubled = [...books, ...books];

    const result = await importBooks(doubled, vault, { dryRun: true, skipCovers: true });

    // Nothing is written in a dry run, so a check that re-read the vault would
    // see an empty shelf every time and claim all six were new.
    expect(result.added).toBe(3);
    expect(result.duplicates).toBe(3);
    expect(await vault.listBooks()).toHaveLength(0);
  });

  describe('when the book is already shelved', () => {
    const AUDIOBOOK = parseAudibleExport([{ Title: 'Lantern Work', AuthorNames: 'Ida Marsh' }]);

    const shelve = async (name: string, ...keys: string[]): Promise<void> => {
      await mkdir(join(dir, 'Library'), { recursive: true });
      const title = keys.some((key) => key.startsWith('title:')) ? [] : ['title: Lantern Work'];
      const lines = ['---', 'type: book', ...title, 'author: Ida Marsh', ...keys];
      await writeFile(join(dir, 'Library', name), [...lines, '---', '', 'Body.', ''].join('\n'));
    };

    const files = async (): Promise<Record<string, string>> => {
      const names = (await readdir(join(dir, 'Library'))).sort();
      const read = names.map(async (name) => [
        name,
        await readFile(join(dir, 'Library', name), 'utf8'),
      ]);
      return Object.fromEntries(await Promise.all(read)) as Record<string, string>;
    };

    const run = async (options: { addFormats?: boolean; dryRun?: boolean } = {}) => {
      const vault = new ObsidianAdapter(dir);
      const result = await importBooks(AUDIOBOOK, vault, { skipCovers: true, ...options });
      const [outcome] = result.outcomes;
      if (outcome?.kind !== 'duplicate') throw new Error(`not a duplicate: ${outcome?.kind}`);
      return outcome;
    };

    it.each([
      ['a plain run', {}],
      ['a dry run', { dryRun: true }],
      ['a dry run asked to add formats', { dryRun: true, addFormats: true }],
    ])('only reports the format on %s', async (_name, options) => {
      await shelve('Lantern Work.md', 'formats: [paperback]');
      const before = await files();

      expect((await run(options)).format).toEqual({ state: 'would-add', formats: ['audiobook'] });
      expect(await files()).toEqual(before);
    });

    it('adds the format to the list, once', async () => {
      await shelve('Lantern Work.md', 'formats: [paperback]');

      const first = await run({ addFormats: true });
      const after = await files();

      expect(first.format).toEqual({ state: 'added', formats: ['audiobook'] });
      expect(after['Lantern Work.md']).toContain('\nformats: [paperback, audiobook]\n');
      expect((await run({ addFormats: true })).format).toBeUndefined();
      expect(await files()).toEqual(after);
    });

    it('adds no binding to a list the owner already wrote', async () => {
      await shelve('Lantern Work.md', 'binding: hardback', 'formats: [kindle]');
      await run({ addFormats: true });
      expect((await files())['Lantern Work.md']).toContain('\nformats: [kindle, audiobook]\n');
    });

    it('starts the list from a declared binding', async () => {
      await shelve('Lantern Work.md', 'binding: hardback');

      const outcome = await run({ addFormats: true });

      expect(outcome.format).toEqual({ state: 'added', formats: ['hardback', 'audiobook'] });
      expect((await files())['Lantern Work.md']).toContain('\nformats: [hardback, audiobook]\n');
    });

    it.each([
      ['by-hand', 'a note that says neither', []],
      ['wishlist', 'a wishlist book', ['status: wishlist', 'formats: [paperback]']],
      ['refused', 'a list in a shape it does not write', ['formats: [paperback] # blue']],
    ])('reports %s for %s, in a preview too, and writes nothing', async (state, _name, keys) => {
      await shelve('Lantern Work.md', ...keys);
      const before = await files();

      for (const addFormats of [false, true]) {
        expect((await run({ addFormats })).format).toEqual({ state, formats: ['audiobook'] });
      }
      expect(await files()).toEqual(before);
    });

    it('writes to the note with the very title, not to a sequel found first', async () => {
      await shelve('A.md', 'title: Lantern Work Returns', 'formats: [paperback]');
      await shelve('B.md', 'formats: [hardback]');
      const before = await files();

      expect((await run({ addFormats: true })).existing).toBe('Lantern Work');
      const after = await files();
      expect(after['A.md']).toBe(before['A.md']);
      expect(after['B.md']).toContain('formats: [hardback, audiobook]');
    });

    it('writes to the owned note, not to a wishlist one found first', async () => {
      await shelve('A.md', 'status: wishlist');
      await shelve('B.md', 'formats: [hardback]');

      expect((await run({ addFormats: true })).format?.state).toBe('added');
      expect((await files())['B.md']).toContain('formats: [hardback, audiobook]');
    });

    it.each([true, false])('counts a book listed twice once (adding: %s)', async (addFormats) => {
      await shelve('Lantern Work.md', 'formats: [paperback]');
      const result = await importBooks([...AUDIOBOOK, ...AUDIOBOOK], new ObsidianAdapter(dir), {
        skipCovers: true,
        addFormats,
      });

      const states = result.outcomes.map((o) =>
        o.kind === 'duplicate' ? o.format?.state : o.kind,
      );
      expect(states).toEqual([addFormats ? 'added' : 'would-add', undefined]);
    });

    it.each([
      ['the list', 'formats: [audiobook]'],
      ['the tag', 'tags: [audiobook]'],
      ['the tag as typed by hand', 'tags: ["#Audiobook"]'],
    ])('leaves a pair of notes alone when %s marks one of them', async (_name, mark) => {
      for (const [print, audio] of [
        ['A.md', 'B.md'],
        ['B.md', 'A.md'],
      ] as const) {
        await shelve(print, 'formats: [paperback]');
        await shelve(audio, mark);
        const before = await files();

        expect((await run({ addFormats: true })).format).toBeUndefined();
        expect(await files()).toEqual(before);
      }
    });

    it('writes the list on a new audiobook, beside its tag', async () => {
      const vault = new ObsidianAdapter(dir);
      await importBooks(AUDIOBOOK, vault, { skipCovers: true });

      const [record] = await vault.listBooks();
      expect(record?.formats).toEqual(['audiobook']);
      expect(record?.tags).toEqual(['audiobook']);
    });
  });

  describe('given a reading language the table does not hold', () => {
    // Hand-built, with no `coverUrl`, and a `get` that answers nothing: the
    // export's own cover is exactly what the old code fell back to, and
    // downloading it would be a live request.
    const BOOK = { input: { title: 'The Tidal Engine', author: 'Marisol Vane' } };
    const get: HttpGet = async () => undefined;

    it.each(['xx', 'constructor'])(
      'refuses %j before reading or writing the vault',
      async (language) => {
        const vault = new ObsidianAdapter(dir);
        const listBooks = vi.spyOn(vault, 'listBooks');
        const writeBook = vi.spyOn(vault, 'writeBook');

        // The cast is the bypass under test: a direct core caller, not the CLI.
        await expect(
          importBooks([BOOK], vault, { language: language as never, get }),
        ).rejects.toThrow(/unknown reading language/);

        expect(listBooks).not.toHaveBeenCalled();
        expect(writeBook).not.toHaveBeenCalled();
        expect(await readdir(dir)).toEqual([]);
      },
    );

    it('refuses it on a dry run too, where no lookup ever happens', async () => {
      const vault = new ObsidianAdapter(dir);

      await expect(
        importBooks([BOOK], vault, { language: 'xx' as never, dryRun: true }),
      ).rejects.toThrow(/unknown reading language/);
    });

    it('still imports at a language the table holds', async () => {
      const vault = new ObsidianAdapter(dir);

      const result = await importBooks([BOOK], vault, { language: 'tr', get });

      expect(result.added).toBe(1);
      expect(result.failed).toBe(0);
      expect(await vault.listBooks()).toHaveLength(1);
    });
  });
});

describe('one record of an export', () => {
  const parse = (fields: object) =>
    parseAudibleExport([{ Title: 'Harbour Lights', AuthorNames: 'Mara Vell', ...fields }])[0]
      ?.input;

  it('has the title alone when there is no subtitle', () => {
    expect(parse({})?.title).toBe('Harbour Lights');
  });

  it.each([
    [1, 1],
    [4, 4],
    [5, 5],
    ['4', 4],
    [0, undefined],
    [6, undefined],
    [null, undefined],
    ['none', undefined],
  ])('reads a rating of %j as %j', (given, rating) => {
    expect(parse({ MyRatingOverall: given })?.rating).toBe(rating);
  });

  it.each([undefined, null, 0, 'long'])('gives no running time for %j', (LengthInMinutes) => {
    expect(parse({ LengthInMinutes })?.extra).not.toHaveProperty('duration');
  });
});
