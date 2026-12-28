import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spyOnWarn } from '../test-support.ts';
import { ObsidianAdapter } from './obsidian-adapter.ts';

/**
 * `updateBook` edits notes the owner also edits by hand, so the test that
 * matters most is what it *doesn't* touch.
 */
describe('updateBook', () => {
  let dir: string;
  let vault: ObsidianAdapter;

  const note = async (name: string, contents: string): Promise<void> => {
    await mkdir(join(dir, 'Library'), { recursive: true });
    await writeFile(join(dir, 'Library', name), contents, 'utf8');
  };

  const read = async (name: string): Promise<string> =>
    readFile(join(dir, 'Library', name), 'utf8');

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stacks-update-'));
    vault = new ObsidianAdapter(dir);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('changes one key and leaves every other byte alone', async () => {
    const original = [
      '---',
      'type: book',
      'title: "The Tidal Engine"',
      '# a comment the owner wrote',
      'author: Marisol Vane',
      'status: read',
      'tags:',
      '  - engineering',
      '  - nonfiction',
      '---',
      '',
      '![[the-tidal-engine.png]]',
      '',
      '## Notes',
      '',
      'Thoughts with [[backlinks]] and a --- inside the body.',
      '',
    ].join('\n');
    await note('Tidal.md', original);

    await vault.updateBook('Library/Tidal.md', { shelf_order: 20 });
    const updated = await read('Tidal.md');

    expect(updated).toContain('shelf_order: 20');
    // The comment, the key order, the embed, the body, the stray --- all survive.
    expect(updated).toContain('# a comment the owner wrote');
    expect(updated).toContain('![[the-tidal-engine.png]]');
    expect(updated).toContain('Thoughts with [[backlinks]] and a --- inside the body.');
    expect(updated.indexOf('type: book')).toBeLessThan(updated.indexOf('author: Marisol Vane'));
  });

  it('replaces an existing value rather than adding a second line', async () => {
    await note('A.md', '---\ntype: book\ntitle: A\nshelf_order: 10\n---\n\n## Notes\n');

    await vault.updateBook('Library/A.md', { shelf_order: 30 });
    const updated = await read('A.md');

    expect(updated).toContain('shelf_order: 30');
    expect(updated).not.toContain('shelf_order: 10');
    expect(updated.match(/shelf_order:/g)).toHaveLength(1);
  });

  it('removes a key when given undefined', async () => {
    await note('B.md', '---\ntype: book\ntitle: B\nshelf_order: 10\n---\n\n## Notes\n');

    await vault.updateBook('Library/B.md', { shelf_order: undefined });
    expect(await read('B.md')).not.toContain('shelf_order');
  });

  it('refuses to mangle a key whose value is a list', async () => {
    // Rewriting the `tags:` line would orphan the items under it.
    const original = '---\ntype: book\ntitle: C\ntags:\n  - one\n  - two\n---\n\n## Notes\n';
    await note('C.md', original);

    await vault.updateBook('Library/C.md', { tags: 'three' });
    const updated = await read('C.md');

    expect(updated).toContain('  - one');
    expect(updated).toContain('  - two');
    expect(updated).not.toContain('tags: three');
  });

  /** `rating: 5`, on notes whose other bytes are easy to move by accident. */
  it.each<[string, string, string]>([
    [
      'CRLF line endings',
      '---\r\ntype: book\r\ntitle: D\r\n---\r\n\r\n## Notes\r\n',
      '---\r\ntype: book\r\ntitle: D\r\nrating: 5\r\n---\r\n\r\n## Notes\r\n',
    ],
    [
      'LF properties over a CRLF body',
      '---\ntype: book\ntitle: D\nrating: 3\n---\n\r\nOne.\r\n',
      '---\ntype: book\ntitle: D\nrating: 5\n---\n\r\nOne.\r\n',
    ],
    [
      'one CRLF among LF properties',
      '---\ntype: book\r\ntitle: D\n---\nOne.',
      '---\ntype: book\r\ntitle: D\nrating: 5\n---\nOne.',
    ],
    [
      'a byte order mark, and spaces after the fences',
      '\uFEFF--- \ntype: book\ntitle: D\n---  \nOne.\n',
      '\uFEFF--- \ntype: book\ntitle: D\nrating: 5\n---  \nOne.\n',
    ],
    [
      'a comment beside the value',
      '---\ntype: book\nrating:  3   # second reading\ntitle: D\n---\n',
      '---\ntype: book\nrating:  5   # second reading\ntitle: D\n---\n',
    ],
    [
      'a comment beside an empty value',
      '---\ntype: book\nrating: # not yet\ntitle: D\n---\n',
      '---\ntype: book\nrating: 5 # not yet\ntitle: D\n---\n',
    ],
    [
      'an empty value above a CRLF line',
      '---\r\ntype: book\r\nrating:\r\ntitle: D\r\n---\r\n',
      '---\r\ntype: book\r\nrating: 5\r\ntitle: D\r\n---\r\n',
    ],
    [
      'a key in quotes',
      '---\ntype: book\n"rating": 3\ntitle: D\n---\n',
      '---\ntype: book\n"rating": 5\ntitle: D\n---\n',
    ],
    [
      'a value over several lines',
      '---\ntype: book\nrating: >-\n  three\n  or four\n\ntitle: D\n---\n',
      '---\ntype: book\nrating: 5\n\ntitle: D\n---\n',
    ],
  ])('moves no other byte: %s', async (_name, before, after) => {
    await note('D.md', before);

    expect(await vault.updateBook('Library/D.md', { rating: 5 })).toBe(true);

    expect(await read('D.md')).toBe(after);
  });

  it.each<[string, string, string]>([
    ['in the middle', 'type: book\r\nrating: 3\r\ntitle: D', 'type: book\r\ntitle: D'],
    ['at the end', 'type: book\ntitle: D\nrating: 3', 'type: book\ntitle: D'],
    ['with no value', 'type: book\nrating:\ntitle: D', 'type: book\ntitle: D'],
  ])('removes the line of a key %s, and no other byte', async (_name, before, after) => {
    await note('D.md', `---\n${before}\n---\nOne.\n`);

    await vault.updateBook('Library/D.md', { rating: undefined });

    expect(await read('D.md')).toBe(`---\n${after}\n---\nOne.\n`);
  });

  it('empties a removed key that has a comment beside it, and keeps the comment', async () => {
    await note('D.md', '---\ntype: book\nrating: 3 # second reading\ntitle: D\n---\n');

    expect(await vault.updateBook('Library/D.md', { rating: undefined })).toBe(true);

    expect(await read('D.md')).toBe('---\ntype: book\nrating: # second reading\ntitle: D\n---\n');
  });

  it.each<[string, Buffer, string]>([
    [
      'a note that is not UTF-8',
      Buffer.from('---\ntype: book\ntitle: D\n---\n\nCaf\u00e9.\n', 'latin1'),
      'not UTF-8',
    ],
    [
      'a value another key points at',
      Buffer.from('---\ntype: book\ntitle: D\nrating: &r 3\nshelf_order: *r\n---\n'),
      'cannot be edited',
    ],
    [
      'properties written as one map in braces',
      Buffer.from('---\n{type: book, title: D}\n---\n'),
      'cannot be edited',
    ],
    [
      'a key that is there twice',
      Buffer.from('---\ntype: book\ntitle: D\nrating: 3\nrating: 4\n---\n'),
      'cannot be edited',
    ],
  ])('refuses %s, names it and writes nothing', async (_name, bytes, reason) => {
    const warn = spyOnWarn();
    await note('D.md', '');
    await writeFile(join(dir, 'Library', 'D.md'), bytes);

    expect(await vault.updateBook('Library/D.md', { rating: 5 })).toBe(false);

    expect(await readFile(join(dir, 'Library', 'D.md'))).toEqual(bytes);
    expect(warn.lines.join('\n')).toMatch(new RegExp(`Library/D\\.md.*${reason}`));
  });

  it.each(['No Starch Press ', 'true', 'A: B', '2008', "Ann's #1"])(
    'writes the text %j so that it reads back the same',
    async (publisher) => {
      await note('D.md', '---\ntype: book\ntitle: D\n---\n');

      expect(await vault.updateBook('Library/D.md', { publisher })).toBe(true);

      expect((await vault.listBooks())[0]?.publisher).toBe(publisher.trim());
    },
  );

  it('says which keys hold a value, readable or not', async () => {
    await note(
      'D.md',
      '---\ntype: book\n"title": D\npages: about 300\nauthor: [A, B]\nrating:\nisbn: ""\n' +
        'cover: ~\npublisher: # to look up\n---\n',
    );

    expect(await vault.keysWithValues('Library/D.md')).toEqual(
      new Set(['type', 'title', 'pages', 'author']),
    );
  });

  it('has no answer for a note it could not edit, and names it', async () => {
    const warn = spyOnWarn();
    await note('D.md', '---\ntype: book\ntitle: [D\n---\n');

    expect(await vault.keysWithValues('Library/D.md')).toBeUndefined();

    expect(warn.lines.join('\n')).toMatch(/Library\/D\.md.*cannot be edited/);
  });

  it('round-trips through the parser', async () => {
    await note('E.md', '---\ntype: book\ntitle: E\nstatus: read\n---\n\n## Notes\n');

    await vault.updateBook('Library/E.md', { shelf_order: 40, face_out: true });
    const [book] = await vault.listBooks();

    expect(book?.shelfOrder).toBe(40);
    expect(book?.faceOut).toBe(true);
    expect(book?.title).toBe('E');
  });

  it('throws for a note with no frontmatter, rather than inventing one', async () => {
    await note('F.md', 'just a note, no frontmatter at all\n');
    await expect(vault.updateBook('Library/F.md', { shelf_order: 1 })).rejects.toThrow(
      /no frontmatter/,
    );
  });
});
