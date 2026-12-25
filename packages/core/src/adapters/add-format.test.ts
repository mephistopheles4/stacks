import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { spyOnWarn, type WarnSpy } from '../test-support.ts';
import { ObsidianAdapter } from './obsidian-adapter.ts';

/**
 * `addFormat` writes into a list the owner may have typed, so each case compares
 * the whole file: the wanted item is in, and no other byte moved.
 */
describe('addFormat', () => {
  let dir: string;
  let vault: ObsidianAdapter;
  let warn: WarnSpy;

  /** A note around some `formats` lines, with a comment, a body and a stray `---`. */
  const noteWith = (formats: readonly string[], eol = '\n'): string =>
    [
      '---',
      'type: book',
      '# a comment the owner wrote',
      "title: 'The Tidal Engine'",
      ...formats,
      'tags: [nonfiction,  engineering]',
      '---',
      '',
      '## Notes',
      '',
      'formats: [not, frontmatter]',
      '---',
      '',
    ].join(eol);

  const add = async (source: string, format: 'audiobook' | 'paperback' = 'audiobook') => {
    const path = join(dir, 'Library', 'Tidal.md');
    await writeFile(path, source, 'utf8');
    const wrote = await vault.addFormat('Library/Tidal.md', format);
    return { wrote, after: await readFile(path, 'utf8') };
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-format-'));
    await mkdir(join(dir, 'Library'));
    vault = new ObsidianAdapter(dir);
    warn = spyOnWarn();
  });

  afterEach(async () => {
    warn.restore();
    await rm(dir, { recursive: true, force: true });
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ])('adds the key at the end of the frontmatter when it is absent (%s)', async (_name, eol) => {
    const source = noteWith([], eol);
    const { wrote, after } = await add(source);

    const lastKey = 'tags: [nonfiction,  engineering]';
    expect(wrote).toBe(true);
    expect(after).toBe(source.replace(lastKey, `${lastKey}${eol}formats: [audiobook]`));
  });

  it.each([
    ['a one-line list', ['formats: [paperback]'], ['formats: [paperback, audiobook]']],
    ['its inner spaces', ['formats: [ paperback ]'], ['formats: [ paperback, audiobook ]']],
    ['quoted items', ['formats: ["Paperback"]'], ['formats: ["Paperback", audiobook]']],
    [
      'an item outside the set',
      ['formats: [vinyl, kindle]'],
      ['formats: [vinyl, kindle, audiobook]'],
    ],
    [
      'an indented block list',
      ['formats:', '  - paperback', '  - kindle'],
      ['formats:', '  - paperback', '  - kindle', '  - audiobook'],
    ],
    [
      'a block list at the margin',
      ['formats:', '- paperback'],
      ['formats:', '- paperback', '- audiobook'],
    ],
  ])('adds one item to %s, in its own style', async (_name, before, wanted) => {
    for (const eol of ['\n', '\r\n']) {
      const { wrote, after } = await add(noteWith(before, eol));

      expect(wrote).toBe(true);
      expect(after).toBe(noteWith(wanted, eol));
    }
  });

  it('adds to a block list that ends the frontmatter', async () => {
    const { after } = await add('---\ntype: book\ntitle: T\nformats:\n  - ebook\n---\nBody\n');

    expect(after).toBe(
      '---\ntype: book\ntitle: T\nformats:\n  - ebook\n  - audiobook\n---\nBody\n',
    );
  });

  it.each([
    ['a one-line list', ['formats: [paperback, Audiobook]']],
    ['a block list', ['formats:', '  - audiobook']],
    ['a single value', ['formats: audiobook']],
  ])('writes nothing, and says nothing, when %s already has it', async (_name, formats) => {
    const source = noteWith(formats);
    const { wrote, after } = await add(source);

    expect(wrote).toBe(false);
    expect(after).toBe(source);
    expect(warn.lines).toEqual([]);
  });

  it.each([
    ['an empty value', ['formats:']],
    ['an empty list', ['formats: []']],
    ['a single value', ['formats: paperback']],
    ['a bracketed list over several lines', ['formats: [paperback,', '  kindle]']],
    ['a comment beside a one-line list', ['formats: [paperback] # the blue one']],
    ['a comment inside a block list', ['formats:', '  - paperback # the blue one']],
    ['a trailing comma', ['formats: [paperback,]']],
    ['a comment on a later item', ['formats:', '  - paperback', '  - kindle # new']],
    ['a repeated key', ['formats: [paperback]', 'formats: [kindle]']],
    ['a quoted key', ['"formats": [paperback]']],
    ['a map', ['formats: {paperback: true}']],
  ])('leaves %s alone, and warns with the name of the note', async (_name, formats) => {
    const source = noteWith(formats);
    const { wrote, after } = await add(source);

    expect(wrote).toBe(false);
    expect(after).toBe(source);
    expect(warn.lines).toHaveLength(1);
    expect(warn.lines[0]).toContain('Library/Tidal.md');
  });

  it('refuses a note that is not UTF-8, which a rewrite would damage', async () => {
    const path = join(dir, 'Library', 'Old.md');
    const bytes = Buffer.concat([Buffer.from(noteWith([])), Buffer.from([0xe9, 0xff])]);
    await writeFile(path, bytes);

    expect(await vault.addFormat('Library/Old.md', 'audiobook')).toBe(false);
    expect((await readFile(path)).equals(bytes)).toBe(true);
  });
});
