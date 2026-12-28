import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ObsidianAdapter } from '@stacks/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renumber } from './renumber.ts';

describe('renumber', () => {
  let dir: string;
  let vault: ObsidianAdapter;
  let printed: string[];

  beforeEach(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    printed = [];
    dir = await mkdtemp(join(tmpdir(), 'stacks-renumber-'));
    await mkdir(join(dir, 'Library'));
    vault = new ObsidianAdapter(dir);
    await note('A', 'shelf_order: 3', 'One.');
    await note('B', 'shelf_order: after A', 'Two.');
    await note('C', 'rating: 4', 'Caf\u00e9.');
    await note('D', 'rating: 4', 'Four.');
    // Its properties parse, and a new line under the braces would not.
    await writeFile(join(dir, 'Library', 'E.md'), '---\n{type: book, title: E}\n---\n');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  /** In Latin-1, so the one with an accent is not UTF-8. */
  async function note(title: string, key: string, body: string): Promise<void> {
    const text = `---\ntype: book\ntitle: ${title}\n${key}\n---\n\n${body}\n`;
    await writeFile(join(dir, 'Library', `${title}.md`), Buffer.from(text, 'latin1'));
  }

  const notes = async (): Promise<string[]> =>
    Promise.all(
      ['A', 'B', 'C', 'D', 'E'].map((t) => readFile(join(dir, 'Library', `${t}.md`), 'latin1')),
    );

  const run = async (dryRun: boolean): ReturnType<typeof renumber> =>
    renumber(vault, await vault.listBooks(), {
      step: 10,
      dryRun,
      print: (line) => printed.push(line),
    });

  it('numbers the notes it can, and leaves and names the others', async () => {
    const [a, b, c, d, e] = await notes();

    const summary = await run(false);

    expect(summary).toContain('\nrenumbered 2 of 5 book(s)');
    expect(summary).toMatch(/not changed[^]*\n {2}C\n {2}E$/);

    expect(await notes()).toEqual([
      a?.replace('shelf_order: 3', 'shelf_order: 10'),
      b,
      c,
      d?.replace('rating: 4', 'rating: 4\nshelf_order: 40'),
      e,
    ]);
    expect(printed.join('\n')).toMatch(/B — left alone: shelf_order/);
  });

  it('goes on after a note that cannot be opened, and names it', async () => {
    const books = await vault.listBooks();
    await rm(join(dir, 'Library', 'A.md'));

    const summary = await renumber(vault, books, {
      step: 10,
      dryRun: false,
      print: (line) => printed.push(line),
    });

    expect(summary).toContain('renumbered 1 of 5');
    expect(printed.join('\n')).toMatch(/! A — ENOENT/);
  });

  it('writes nothing on a dry run, and says the same', async () => {
    const before = await notes();

    expect(await run(true)).toMatch(/would renumber 3 of 5[^]*\n {2}C$/);
    expect(printed.join('\n')).toMatch(/10\s+A\n[^]*40\s+D/);

    expect(await notes()).toEqual(before);
  });
});
