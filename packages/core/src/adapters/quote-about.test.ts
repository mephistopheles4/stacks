import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ObsidianAdapter } from './obsidian-adapter.ts';
import { main, planNote, type Io } from './quote-about.ts';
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

/**
 * The one-off quoting tool, against the plan's claims Q1 to Q11 (STACKS-14).
 * All text is invented for this file (ADR-0004).
 */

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
    rename,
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

    // A demoted heading was held back before the quoting too; the others shipped.
    if (heading !== '### About') expect(ships(lose(plain('A')))).toContain(CANARY);
    expect(ships(lose(quotedForm(plain('A'))))).not.toContain(CANARY);
  });

  it.each(['$$', '%%'])('Q4: refuses a note whose Thoughts a `%s` holds back today', (mark) => {
    const source = book('A', `## About\n\nA ${mark} story.\n\n## Thoughts\n\nMine.\n`);
    expect(extractThoughts(source).kind).toBe('withheld');
    expect(planned(source)).toEqual({
      kind: 'refused',
      reason: 'quoting it would change what the note publishes, or why it is held back',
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
    ['R5 part quoted', plain('A', `> Quoted.\n\n${STORY}`), 'part quoted, part plain'],
    [
      'R6 an open fence inside',
      plain('A', `${STORY}\n\n\`\`\``),
      'disagree on where the section ends',
    ],
    [
      'R6 a fence round the heading',
      plain('A').replace('Mine.', '```'),
      'disagree on where `## About` is',
    ],
    [
      'R6 a second one in code',
      `${plain('A')}\n\`\`\`\n## About\n\`\`\`\n`,
      'disagree on where `## About` is',
    ],
    [
      'R6 a body that opens with a byte-order mark',
      plain('A').replace('\n\n## Thoughts', '\n\uFEFF\n## Thoughts'),
      'disagree on where the section is',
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
      'R8 held-back Thoughts',
      book('A', `## About\n\n${STORY} $$\n\n## Thoughts\n\nMine.\n`),
      'would change what the note publishes',
    ],
    ['R9 a parser that fails', plain('A', `${STORY} ${BREAK}`), 'the parser failed'],
  ];

  it.each(cases)('%s', async (_, contents, reason) => {
    await note('Refused', contents);
    await note('Fine', plain('Fine'));
    const before = await tree(vault);

    expect(await tool('plan')).toBe(0);
    expect(output()).toContain('refused         1');
    expect(output()).toContain(reason);
    expect(output()).toContain('Library/Refused.md');
    expect(output()).not.toContain(CANARY);

    // A refusal never stops the others.
    expect(await tool('write')).toBe(0);
    const after = await tree(vault);
    expect(after[join('Library', 'Refused.md')]).toBe(before[join('Library', 'Refused.md')]);
    expect(after[join('Library', 'Fine.md')]).not.toBe(before[join('Library', 'Fine.md')]);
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
    expect(printed).toEqual([
      'would quote     2',
      '  First [2K Book   3 lines',
      '  Last Book   3 lines   ends at the end of the note: check nothing below is yours',
      'already quoted  1',
      'empty           1',
      'refused         0',
      'Nothing was written. Read preview.txt, delete any entry you do not want from plan.json, then run write.',
    ]);
    expect(await readFile(join(run, 'preview.txt'), 'utf8')).toContain(
      `${STORY}\n-------- quoted\n${QUOTED}`,
    );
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
    // Left beside C by an earlier run that was cut off.
    await writeFile(`${at('C')}.quote-about-tmp`, 'half');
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

  it('Q9: a cut-off `write` leaves every note whole, and the next one finishes', async () => {
    await note('A', plain('Book A'));
    await note('B', plain('Book B'));
    const original = await tree(vault);
    await tool('plan');
    // The second note's temporary file is written, and the run dies before its rename.
    const working = io;
    let atCut: Record<string, string> = {};
    io = {
      ...io,
      rename: async (from, to) => {
        if (String(to) === at('B')) {
          atCut = await tree(vault);
          throw new Error('cut');
        }
        await rename(from, to);
      },
    };
    expect(await tool('write')).toBe(1);

    expect(atCut[join('Library', 'B.md')]).toBe(original[join('Library', 'B.md')]);
    expect(Object.keys(atCut)).toContain(join('Library', 'B.md.quote-about-tmp'));
    expect(await read('A')).toBe(plain('Book A', QUOTED));
    expect(await read('B')).toBe(plain('Book B'));

    // What a dead process leaves, which no cleanup of its own removed.
    await writeFile(`${at('B')}.quote-about-tmp`, 'half');
    io = working;
    expect(await tool('write')).toBe(0);
    expect(await read('B')).toBe(plain('Book B', QUOTED));
    expect(await tree(join(run, 'backup'))).toEqual(original);

    const finished = await tree(vault);
    expect(Object.keys(finished)).toHaveLength(2);
    expect(await tool('write')).toBe(0);
    expect(await tree(vault)).toEqual(finished);
    expect(printed.at(-1)).toBe('Nothing to write.');
  });

  it('Q9: a note that does not read back as written stops the run and is named', async () => {
    await note('A', plain('Book A'));
    await note('B', plain('Book B'));
    await tool('plan');
    io = {
      ...io,
      rename: async (from, to) => {
        await rename(from, to);
        await writeFile(to, 'damaged');
      },
    };

    expect(await tool('write')).toBe(1);

    expect(output()).toContain('Book A does not read back as it was written');
    expect(await read('B')).toBe(plain('Book B'));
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

  it('refuses a missing `--vault`, whatever the environment names', async () => {
    vi.stubEnv('STACKS_VAULT', vault);
    try {
      expect(await main(['plan', '--run', run], io)).toBe(1);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(output()).toContain('usage:');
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
