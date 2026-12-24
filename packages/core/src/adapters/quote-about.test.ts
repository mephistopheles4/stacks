/**
 * The one-off quoting tool, against the plan's claims Q1 to Q12 (STACKS-14).
 * All text is invented for this file (ADR-0004).
 */
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from './obsidian-adapter.ts';
import { main, planNote, saveInPlace, writeCopy, type Io } from './quote-about.ts';
import { extractThoughts } from './thoughts-section.ts';

/** The body text that makes the mocked parser throw, quoting it. */
const BREAK = 'BREAK_THE_PARSER';

vi.mock('micromark', async (importOriginal) => {
  const actual = await importOriginal<typeof import('micromark')>();
  return {
    ...actual,
    preprocess: () => {
      const run = actual.preprocess();
      return (...args: Parameters<typeof run>) => {
        if (String(args[0]).includes(BREAK)) throw new Error(`broke on ${String(args[0])}`);
        return run(...args);
      };
    },
  };
});

/** Sits in every description, so a leak into the terminal or a build shows. */
const CANARY = 'lighthouse_canary';
const STORY = `A story about a ${CANARY}.\n\nIt won a prize.`;
const QUOTED = `> A story about a ${CANARY}.\n>\n> It won a prize.`;

const book = (title: string, body: string): string =>
  `---\ntype: book\ntitle: ${title}\n---\n\n${body}`;
const plain = (title: string, about = STORY): string =>
  book(title, `## Thoughts\n\nMine.\n\n## About\n\n${about}\n\n## Notes\n\nPrivate.\n`);
const planned = (source: string): ReturnType<typeof planNote> => planNote(Buffer.from(source));
const quotedForm = (source: string): string => {
  const result = planned(source);
  if (result.kind !== 'quote') throw new Error(`not quoted: ${JSON.stringify(result)}`);
  return result.after.toString('utf8');
};

let root: string;
let vault: string;
let run: string;
let printed: string[];
let io: Io;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'stacks-quote-')));
  vault = join(root, 'vault');
  run = join(root, 'run');
  await mkdir(join(vault, 'Library'), { recursive: true });
  printed = [];
  io = {
    print: (...parts: string[]) => printed.push(parts.join(' ')),
    ask: () => Promise.resolve('write'),
    save: saveInPlace,
    copy: writeCopy,
  };
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const at = (name: string): string => join(vault, 'Library', `${name}.md`);
const note = (name: string, contents: string | Buffer): Promise<void> =>
  writeFile(at(name), contents);
const read = (name: string): Promise<string> => readFile(at(name), 'utf8');
const tool = (command: string, folder = run): Promise<number> =>
  main([command, '--vault', vault, '--run', folder], io);
const output = (): string => printed.join('\n');

/** Every file under a folder, by its path, as base64: equal means byte for byte. */
async function tree(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path)] = await readFile(path, 'base64');
  }
  return files;
}

describe('the quoted form', () => {
  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ])('Q1: changes only the lines under `## About`, on %s', (_, eol) => {
    const native = (text: string): string => text.replaceAll('\n', eol);
    expect(quotedForm(native(plain('A')))).toBe(native(plain('A', QUOTED)));
  });

  it('Q1: keeps a byte-order mark, a missing blank line and a missing last line ending', () => {
    const source = `\uFEFF${book('A', '## Notes\n\nPrivate.\n\n## About\nA story.')}`;
    expect(quotedForm(source)).toBe(source.replace('A story.', '> A story.'));
  });

  it('Q1: keeps every blank line round the text, and drops the indent of its first line', () => {
    expect(quotedForm(plain('A', `\n\n  ${STORY}\n\n`))).toBe(plain('A', `\n\n${QUOTED}\n\n`));
  });

  it('Q2: is what `insertBodySection` writes for the same text', async () => {
    const text = 'Costs $5 & up, <b>bold</b>.\n\n[1] A line\n\n![x](y) and ~~~ too.';
    await note('Writer', book('A', '## Thoughts\n\nMine.\n\n## Notes\n\nPrivate.\n'));
    await new ObsidianAdapter(vault).insertBodySection('Library/Writer.md', '## About', text);

    expect(quotedForm(plain('A', text))).toBe(await read('Writer'));
  });

  it.each([
    ['deleted', ''],
    ['demoted', '### About'],
    ['reworded', '### The story'],
  ])('Q3: never publishes the description once its heading is %s', (_, heading) => {
    const lose = (source: string): string => source.replace('## About', heading);
    const ships = (source: string): string => JSON.stringify(extractThoughts(source));

    // A demoted heading was withheld before the quoting too; the others shipped.
    if (heading !== '### About') expect(ships(lose(plain('A')))).toContain(CANARY);
    expect(ships(lose(quotedForm(plain('A'))))).not.toContain(CANARY);
  });

  it.each(['$$', '%%'])('Q4: refuses a note whose Thoughts a `%s` withholds today', (mark) => {
    const source = book('A', `## About\n\nA ${mark} story.\n\n## Thoughts\n\nMine.\n`);
    expect(extractThoughts(source).kind).toBe('withheld');
    expect(planned(source)).toEqual({
      kind: 'refused',
      reason: 'quoting it would change what the note publishes, or why its Thoughts are withheld',
    });
  });

  it('Q4: publishes the same Thoughts before and after', () => {
    const source = plain('A');
    expect(extractThoughts(source)).toEqual({ kind: 'shipped', paragraphs: ['Mine.'] });
    expect(extractThoughts(quotedForm(source))).toEqual(extractThoughts(source));
  });
});

describe('Q5: a refused note keeps its bytes and is named with no note text', () => {
  const twoAbouts = 'more than one `About` heading';
  const cases: [string, string | Buffer, string][] = [
    [
      'R1 bad UTF-8',
      Buffer.concat([Buffer.from(plain('A')), Buffer.from([0xff])]),
      'not valid UTF-8',
    ],
    ['R2 lone CR', plain('A', `${STORY}\rMore.`), 'a line ending other than LF or CRLF'],
    ['R2 mixed', plain('A').replace('Mine.\n', 'Mine.\r\n'), 'mixes LF and CRLF'],
    ['R3 two', `${plain('A')}\n## About\n\nAgain.\n`, twoAbouts],
    ['R3 another level', plain('A').replace('## About', '### About'), twoAbouts],
    ['R3 underlined', plain('A').replace('## About', 'About\n---'), twoAbouts],
    ['R3 in a list', plain('A').replace('## About', '- ## About'), twoAbouts],
    ['R4 a heading inside', plain('A', `${STORY}\n\n### Mine`), 'the section holds a heading'],
    ['R4 another end', plain('A').replace('## Notes', '## Quotes'), 'ends at a heading other than'],
    ['R4 a heading first', plain('A', `# Great book\n\n${STORY}`), 'ends at a heading other than'],
    [
      'R4 an underlined line first',
      plain('A', `Praise\n---\n\n${STORY}`),
      'ends at a heading other',
    ],
    [
      'R4 a quote, then a heading',
      plain('A', `> Wow.\n\n# It\n\n${STORY}`),
      'ends at a heading other',
    ],
    ['R5 part quoted', plain('A', `> Quoted.\n\n${STORY}`), 'part quoted, part plain'],
    ['R6 an open fence inside', plain('A', `${STORY}\n\n\`\`\``), 'unclear where the section ends'],
    [
      'R6 a fence round the heading',
      plain('A').replace('Mine.', '```'),
      'unclear where `## About` is',
    ],
    [
      'R6 a second one in code',
      `${plain('A')}\n\`\`\`\n## About\n\`\`\`\n`,
      'unclear where `## About` is',
    ],
    [
      'R6 a body that opens with a byte-order mark',
      plain('A').replace('\n\n## Thoughts', '\n\uFEFF\n## Thoughts'),
      'unclear where the section starts or ends',
    ],
    [
      'a first line that is blank to the eye alone',
      plain('A', `\u00A0\n${STORY}`),
      'does not read back as one quote',
    ],
    [
      'R7 a long section',
      plain('A', `${CANARY} ${'word '.repeat(1_700)}`),
      'over 8000 characters once quoted',
    ],
    ['R7 a long body', `${plain('A')}${'word '.repeat(4_100)}`, 'its body is over 20000'],
    [
      'R7 a body the quoting makes long',
      `${plain('A', `${STORY} ${'$'.repeat(100)}`)}${'word '.repeat(3_930)}`,
      'its body would be over 20000',
    ],
    [
      'R8 withheld Thoughts',
      book('A', `## About\n\n${STORY} $$\n\n## Thoughts\n\nMine.\n`),
      'would change what the note publishes',
    ],
    ['R9 a parser that fails', plain('A', `${STORY} ${BREAK}`), 'the parser failed'],
  ];

  it.each(cases)('%s', async (_, contents, reason) => {
    await note('Refused', contents);
    await note('Fine', plain('Fine'));
    const before = await tree(vault);
    const consoles = (['log', 'warn', 'error'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation((...parts) => void printed.push(parts.join(' '))),
    );

    expect(await tool('plan')).toBe(0);
    expect(output()).toContain('refused         1');
    expect(output()).toContain(reason);
    expect(output()).toContain('Library/Refused.md');

    // A refusal never stops the others.
    expect(await tool('write')).toBe(0);
    const after = await tree(vault);
    expect(after[join('Library', 'Refused.md')]).toBe(before[join('Library', 'Refused.md')]);
    expect(after[join('Library', 'Fine.md')]).not.toBe(before[join('Library', 'Fine.md')]);
    expect(output()).not.toContain(CANARY);
    for (const spy of consoles) spy.mockRestore();
  });

  it('R9 the development build, before any parse', () => {
    const entry = 'file:///x/node_modules/micromark/dev/index.js';
    expect(planNote(Buffer.from(plain('A', BREAK)), entry)).toEqual({
      kind: 'refused',
      reason: 'the parser loaded its development build (check NODE_OPTIONS)',
    });
  });
});

describe('the commands', () => {
  it('Q6: `plan` changes no byte in the vault, and lists what it would do', async () => {
    // A title can be a provider's, and an escape sequence could hide a line.
    await note('A', plain('"First\\e[2K Book"'));
    await note('B', book('Last Book', `## About\n\n${STORY}\n`));
    await note('C', plain('Quoted Book', QUOTED));
    await note('D', plain('Empty Book', ''));
    const before = await tree(vault);

    expect(await tool('plan')).toBe(0);

    expect(await tree(vault)).toEqual(before);
    expect(output()).toMatch(/^would quote +2$/m);
    expect(output()).toMatch(/^ {2}First \[2K Book .*\(Library\/A\.md\)$/m);
    expect(output()).toMatch(/^ {2}Last Book .*end of the note: check .*\(Library\/B\.md\)$/m);
    expect(output()).toMatch(/^already quoted +1$/m);
    expect(output()).toMatch(/^empty +1$/m);
    expect(output()).toMatch(/^refused +0$/m);
    expect(await readFile(join(run, 'preview.txt'), 'utf8')).toContain(
      `${STORY}\n-------- quoted\n${QUOTED}`,
    );
  });

  it.each([
    ['empty', '', '## Thoughts\n\nBlurb.\n'],
    ['already quoted', `${QUOTED}\n\n`, '## Thoughts\n\nBlurb.\n'],
  ])('Q6: names a note whose section is %s and runs up to the Thoughts', async (_, about, next) => {
    await note('A', book('Its Book', `## About\n\n${about}${next}`));

    expect(await tool('plan')).toBe(0);

    expect(output()).toMatch(/Its Book .*check they are your own words .*\(Library\/A\.md\)/);
  });

  it('Q7: `write` skips a note edited since, and one the owner took off the list', async () => {
    for (const name of ['A', 'B', 'C', 'D', 'E', 'F']) await note(name, plain(`Book ${name}`));
    await tool('plan');
    // The last entry deleted by hand, its comma left behind.
    const file = join(run, 'plan.json');
    const listed = await readFile(file, 'utf8');
    await writeFile(
      file,
      listed
        .replace(/\{[^{}]*Library\/F\.md[^{}]*\}/, '')
        // An entry whose new text is not the one the owner read.
        .replace(/(Library\/E\.md[^{}]*"after": ")\w+/, '$1other'),
    );
    await note('C', `${plain('Book C')}Edited.\n`);
    // Edited while the tool waits for the word.
    io = {
      ...io,
      ask: async () => {
        await note('D', `${plain('Book D')}Edited.\n`);
        return 'write';
      },
    };

    expect(await tool('write')).toBe(0);

    expect(await read('A')).toBe(plain('Book A', QUOTED));
    expect(await read('B')).toBe(plain('Book B', QUOTED));
    expect(await read('C')).toBe(`${plain('Book C')}Edited.\n`);
    expect(await read('D')).toBe(`${plain('Book D')}Edited.\n`);
    expect(await read('E')).toBe(plain('Book E'));
    expect(await read('F')).toBe(plain('Book F'));
    expect(await readdir(join(vault, 'Library'))).toHaveLength(6);
    expect(printed).toContain('skipped, changed since the plan: Book C');
    expect(printed).toContain('skipped, changed just now: Book D');
    expect(printed).toContain('skipped, it no longer comes out as planned: Book E');
    const copies = await tree(join(run, 'backup'));
    expect(Object.keys(copies).sort()).toEqual(
      ['A', 'B', 'D'].map((n) => join('Library', `${n}.md`)),
    );
    expect(copies[join('Library', 'A.md')]).toBe(Buffer.from(plain('Book A')).toString('base64'));
  });

  it.each([
    ['A', '{ to }', /\{[^{}]*Library\/A\.md[^{}]*\}/],
    ['B', '{ to }', /\{[^{}]*Library\/B\.md[^{}]*\}/],
    ['A', 'up to the bracket', /\s*\{[^{}]*Library\/A\.md[^{}]*\}/],
    ['B', 'up to the comma', /\s*\{[^{}]*Library\/B\.md[^{}]*\}/],
    ['B', 'the comma too', /\{[^{}]*Library\/B\.md[^{}]*\},/],
  ])('Q7: `write` takes a plan with %s deleted, %s', async (gone, _, entry) => {
    for (const name of ['A', 'B', 'C']) await note(name, plain(`Book ${name}`));
    await tool('plan');
    const file = join(run, 'plan.json');
    await writeFile(file, (await readFile(file, 'utf8')).replace(entry, ''));

    expect(await tool('write')).toBe(0);

    for (const name of ['A', 'B', 'C']) {
      const about = name === gone ? STORY : QUOTED;
      expect(await read(name)).toBe(plain(`Book ${name}`, about));
    }
  });

  it('Q7: `write` changes nothing without the word', async () => {
    await note('A', plain('Book A'));
    await tool('plan');
    io = { ...io, ask: () => Promise.resolve('yes') };

    await tool('write');

    expect(await read('A')).toBe(plain('Book A'));
  });

  it('Q8: a failed backup copy means no note is written', async () => {
    await note('A', plain('Book A'));
    await mkdir(join(vault, 'Library', 'sub'));
    await writeFile(join(vault, 'Library', 'sub', 'B.md'), plain('Book B'));
    await tool('plan');
    const before = await tree(vault);
    // A file where the second copy's folder has to go.
    await mkdir(join(run, 'backup', 'Library'), { recursive: true });
    await writeFile(join(run, 'backup', 'Library', 'sub'), '');

    expect(await tool('write')).toBe(1);

    expect(await tree(vault)).toEqual(before);
    expect(output()).toContain('The backup copy of Book B failed');
  });

  it('Q8: a backup copy that is not the note means no note is written', async () => {
    await note('A', plain('Book A'));
    await tool('plan');
    const before = await tree(vault);
    io = { ...io, copy: (path, bytes) => writeCopy(path, bytes.subarray(1)) };

    expect(await tool('write')).toBe(1);

    expect(await tree(vault)).toEqual(before);
    expect(output()).toContain('The backup copy of Book A failed');
  });

  const marker = (name: string): string => `${at(name)}.quote-about-unfinished`;
  /** What the marker held when a save was cut: a dead process adds none afterwards. */
  let marked: string | undefined;
  /** A save that a dying process leaves half done, at the note named. */
  const cutAt =
    (name: string) =>
    async (path: string, bytes: Buffer): Promise<void> => {
      if (path !== at(name)) return saveInPlace(path, bytes);
      marked = await readFile(marker(name), 'utf8').catch(() => undefined);
      await writeFile(path, bytes.subarray(0, 20));
      throw new Error('cut');
    };

  it('Q9: a cut-off `write` is named by the next run, and `restore` then `write` finish it', async () => {
    await note('A', plain('Book A'));
    await note('B', plain('Book B'));
    const original = await tree(vault);
    await tool('plan');
    const working = io;
    io = { ...io, save: cutAt('B') };
    expect(await tool('write')).toBe(1);
    expect(marked).toBe(run);
    expect(output()).toContain('Quoted 1 of 2.');
    const half = await read('B');
    expect(half).toHaveLength(20);

    io = working;
    const cut = await tree(vault);
    for (const [command, folder] of [
      ['plan', join(root, 'run2')],
      ['write', run],
    ] as const) {
      printed.length = 0;
      expect(await tool(command, folder)).toBe(1);
      expect(output()).toContain('A run was cut off while saving Library/B.md');
      expect(output()).toContain(`Run restore with --run "${run}"`);
    }
    expect(await tree(vault)).toEqual(cut);

    // B is no book any more, with half its properties gone, and is repaired all the same.
    expect(await tool('restore')).toBe(0);
    expect(await tree(vault)).toEqual(original);
    expect(Object.values(await tree(join(run, 'cut-off')))).toEqual([
      Buffer.from(half).toString('base64'),
    ]);

    expect(await tool('write')).toBe(0);
    expect(await read('B')).toBe(plain('Book B', QUOTED));
    expect(await tree(join(run, 'backup'))).toEqual(original);
    const finished = await tree(vault);
    expect(Object.keys(finished)).toHaveLength(2);
    expect(await tool('write')).toBe(0);
    expect(await tree(vault)).toEqual(finished);
    expect(printed.at(-1)).toBe('Nothing to write.');
  });

  it('Q9: a note that cannot be saved is left as it was, with nothing to repair', async () => {
    await note('A', plain('Book A'));
    await tool('plan');
    const before = await tree(vault);
    io = { ...io, save: () => Promise.reject(new Error('locked')) };

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('Book A could not be saved, and is as it was');
    expect(await tree(vault)).toEqual(before);
  });

  it('Q9: a cut before the marker was filled says the note was not touched', async () => {
    await note('A', plain('Book A'));
    await tool('plan');
    await writeFile(marker('A'), '');

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('just before saving Library/A.md, and did not touch it');
    expect(await read('A')).toBe(plain('Book A'));
  });

  it('Q9: a note with no room for a marker is left as it was and named', async () => {
    const name = 'n'.repeat(240);
    await note(name, plain('Long Book'));
    await tool('plan');
    const before = await tree(vault);

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('Long Book is as it was');
    expect(await tree(vault)).toEqual(before);
  });

  it('Q9: a note that does not read back as written stops the run and is named', async () => {
    await note('A', plain('Book A'));
    await note('B', plain('Book B'));
    await tool('plan');
    io = { ...io, save: (path) => writeFile(path, 'damaged') };

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('Book A does not read back as it was written');
    expect(await read('B')).toBe(plain('Book B'));
  });

  it('Q10: a cut-off `restore` is repaired by the next one', async () => {
    await note('A', plain('Book A'));
    const original = await tree(vault);
    await tool('plan');
    await tool('write');
    const working = io;
    io = { ...io, save: cutAt('A') };
    marked = undefined;
    expect(await tool('restore')).toBe(1);
    expect(marked).toBe(run);
    const cut = await tree(vault);

    // The repair itself cannot save: the note is still half-written, and still marked.
    io = { ...working, save: () => Promise.reject(new Error('locked')) };
    expect(await tool('restore')).toBe(1);
    expect(output()).toContain('is still half-written');
    expect(await tree(vault)).toEqual(cut);

    io = working;
    expect(await tool('restore')).toBe(0);
    expect(await tree(vault)).toEqual(original);
  });

  it('Q10: `restore` clears the marker of a note the cut never reached', async () => {
    await note('A', plain('Book A'));
    const original = await tree(vault);
    await tool('plan');
    await writeFile(marker('A'), run);

    expect(await tool('restore')).toBe(0);

    expect(await tree(vault)).toEqual(original);
  });

  it('Q10: `restore` leaves a note that another run was cut off in', async () => {
    await note('A', plain('Book A'));
    await tool('plan');
    await tool('write');
    await note('A', 'half');
    await writeFile(marker('A'), join(root, 'run2'));
    const before = await tree(vault);

    expect(await tool('restore')).toBe(1);

    expect(await tree(vault)).toEqual(before);
    expect(output()).toContain(`--run "${join(root, 'run2')}"`);
  });

  it('Q10: `restore` gives back the original bytes, and skips a note edited since', async () => {
    await note('A', plain('Book A').replaceAll('\n', '\r\n'));
    await note('B', plain('Book B'));
    await note('C', plain('Book C'));
    const original = await readFile(at('A'), 'base64');
    await tool('plan');
    await tool('write');
    await writeFile(join(run, 'backup', 'Library', 'C.md'), 'damaged');
    await note('B', `${await read('B')}Edited.\n`);

    expect(await tool('restore')).toBe(0);

    expect(await readFile(at('A'), 'base64')).toBe(original);
    expect(await read('B')).toBe(`${plain('Book B', QUOTED)}Edited.\n`);
    expect(printed).toContain('left, edited since: Book B');
    expect(await read('C')).toBe(plain('Book C', QUOTED));
    expect(printed).toContain('left, its backup copy is missing or damaged: Book C');
  });

  it('Q12: `write` and `restore` keep the file itself, and so its creation date', async () => {
    await note('A', plain('Book A'));
    // A rename over the note would give it another file's number, on any system.
    const file = async (): Promise<bigint> => (await stat(at('A'), { bigint: true })).ino;
    const before = await file();
    await tool('plan');

    await tool('write');
    expect(await read('A')).toBe(plain('Book A', QUOTED));
    expect(await file()).toBe(before);

    await tool('restore');
    expect(await read('A')).toBe(plain('Book A'));
    expect(await file()).toBe(before);
  });
});

describe('Q11: the folders', () => {
  beforeEach(async () => {
    await note('A', plain('Book A'));
    await mkdir(join(root, 'checkout', '.git'), { recursive: true });
    await mkdir(join(root, 'worktree'));
    await writeFile(join(root, 'worktree', '.git'), 'gitdir: elsewhere');
    // A junction needs no special right on Windows; elsewhere the type is ignored.
    await symlink(vault, join(root, 'to-vault'), 'junction');
    await symlink(join(root, 'checkout'), join(root, 'to-checkout'), 'junction');
    await mkdir(join(root, 'used'));
    await writeFile(join(root, 'used', 'plan.json'), '{}');
  });

  it.each([
    ['the vault', 'vault', 'inside the vault'],
    ['a folder in the vault', 'vault/run', 'inside the vault'],
    ['a link into the vault', 'to-vault/deep/run', 'inside the vault'],
    ['a checkout', 'checkout/run', 'inside a Git checkout'],
    ['a linked worktree', 'worktree/deep/run', 'inside a Git checkout'],
    ['a link into a checkout', 'to-checkout/run', 'inside a Git checkout'],
    ['a folder in use', 'used', 'already in use'],
  ])('refuses %s as the run folder', async (_, folder, reason) => {
    const before = await tree(root);

    expect(await tool('plan', join(root, folder))).toBe(1);

    expect(output()).toContain(reason);
    expect(await tree(root)).toEqual(before);
  });

  it('refuses a run folder inside a vault that is named through a link', async () => {
    vault = join(root, 'to-vault');
    expect(await tool('plan', join(root, 'vault', 'run'))).toBe(1);
    expect(output()).toContain('inside the vault');
  });

  it('refuses a missing `--vault`, whatever the environment names', async () => {
    vi.stubEnv('STACKS_VAULT', vault);
    try {
      expect(await main(['plan', '--run', run], io)).toBe(1);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(output()).toContain('naming both folders');
    expect(await readdir(root)).not.toContain('run');
  });

  it('refuses a plan made for another vault', async () => {
    await tool('plan');
    vault = join(root, 'other');
    await mkdir(join(vault, 'Library'), { recursive: true });
    await note('A', plain('Book A'));

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('made for another vault');
    expect(await read('A')).toBe(plain('Book A'));
  });
});
