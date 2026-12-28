/**
 * G58 — `docs/adr/`'s record files ↔ `docs/adr/README.md`'s index table.
 *
 * The index is a second copy of the directory listing with nothing holding it to
 * the first, the shape G14, G19, G41 and G45 each close for their own pair of
 * documents. This closes it for the decision records: **every record file has
 * exactly one row, and no number means two records** — among the files, and
 * separately among the rows.
 *
 * ## Why two uniqueness clauses and not one
 *
 * Two files at 0075 with a single row between them fails *files are unique* and
 * passes *rows are unique*. Two rows at 0075 over one file fails the other way.
 * **A check stating only one of them passes half the failure**, so both are
 * written, and every clause counts rather than asks — G41's recorded lesson,
 * where *"each row has an entry"* was satisfied by a file carrying two.
 *
 * The number is read from the index's **number column**, and held equal to the
 * number of the file that row links to. A check comparing filenames alone
 * cannot see a duplicate number at all, and `[0075](./0076-….md)` is a row that
 * means one record to a reader and another to the link resolver.
 *
 * ## Uniqueness, never contiguity — and 0071 is why
 *
 * ⚠️ **There is no gapless clause here, and adding one would be red on `main`.**
 * On 2026-08-23 four sessions each committed a `0071-*.md`, and every one of
 * them moved off it: the tree has held records up to 0085 with **0071 missing**
 * ever since. That hole is correct and stays. Gate rows in `docs/gates.md` are
 * gapless because retiring one means marking it; an ADR number abandoned on a
 * dead branch has no row to mark, and filling it later lets a reference written
 * on that branch name a different decision — so a gap here is not merely
 * legitimate but sometimes unavoidable, with only `main` able to say so.
 * **The two errors are not equally costly**: a gap is free, and a duplicate is
 * silent. This gate makes the duplicate loud and leaves the gap alone.
 *
 * ## What it does not do, and must not be sold as doing
 *
 * ⚠️ **It would have prevented none of the four 0071 and 0075 collisions** that
 * produced it (#263). Every duplicate lived on an unmerged branch, and a
 * merge-time check sees only the second branch to merge. What it buys is the
 * conversion of a **silent landed collision** into a **late red**, at the one
 * moment renaming a file on your own branch is cheapest — instead of a human
 * noticing a directory listing months later. **It is not coordination between
 * sessions**, and nothing in it reads another branch.
 *
 * The row-to-file direction — a row whose link names no file — is G29's
 * (`doc-links`), which resolves every local Markdown link. It is not rebuilt.
 *
 * ## A record says only what holds now
 *
 * `docs/adr/README.md` has a changed record edited in place and a replaced one
 * deleted. The clauses hold the part of that a check can see: no record says it
 * was superseded, amended, replaced or reversed; no number is used twice, the
 * Deleted list included, and every line of that list can be read; and every ADR
 * number a tracked text file names has a record or a line there. A link to a
 * missing record is G29's. The marks are read as Grimoire's `tests/adr.test.mts`
 * reads them, which came from the pact, with the forms this repository also used:
 * "changed by", "extended by", "as the default by", "by spec D20", and a mark
 * behind a quote mark, a warning sign or an indent.
 *
 * ⚠️ **It cannot tell whether a record is true**, and most of what goes stale is a
 * plain false line with no mark on it. It also cannot see a record deleted with no
 * line in the list when nothing names its number, a mark in other words, a number
 * cited without "ADR" or its path, such as "0050's reason", or a live page that
 * still follows a deleted record it names without a link.
 *
 * ## The floors
 *
 * 80 files and 80 rows. A floor exists because a record pattern that stops
 * matching would leave both directions passing over nothing. Records may be
 * deleted, so it sits far below the count: 175 records on 2026-12-28, of which 20
 * were due to go.
 *
 * See docs/gates.md, row G58 (adr-index).
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BINARY,
  expectFound,
  filesUnder,
  markdownSection,
  readRepoFile,
  REPO_ROOT,
  tableCells,
  trackedFiles,
} from './repo.ts';

const DIRECTORY = 'docs/adr';
const INDEX = `${DIRECTORY}/README.md`;

/** The one filename a record may take: four digits, a kebab slug, `.md`. */
const RECORD_FILE = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

/**
 * The one row shape the index may take: `| [0079](./0079-slug.md) | Decision |`.
 * Written once and used twice, by the sweep that reads rows and by the
 * near-miss check that refuses everything else — G41's reason, where two
 * patterns were two definitions of "an entry" and the gap between them the hole.
 */
const ROW_CELL = /^\[(\d{4})\]\(\.\/([^)]+)\)$/;

/**
 * The records not yet brought to the rule, by number. `edit` carries a mark saying
 * a later decision changed it; `delete` was replaced and is due to go. Take an
 * entry off in the pull request that edits or deletes its page: an entry with
 * nothing left to do is red. **It lists marks and pages that go, not every page
 * that needs an edit.** The last pull request of STACKS-67 removes the list, with
 * the `toDo` parameter, `finishedToDos`, their tests, and the sentences on it in
 * `docs/adr/README.md` and G58's row.
 */
const TO_DO: Readonly<Record<string, 'edit' | 'delete'>> = {
  // Lane 2: what goes public
  '0045': 'edit',
  '0101': 'edit',
  // Lane 3: deploy, hosting and keys
  '0116': 'delete',
  '0140': 'delete',
  // Lane 4: Ask, page policy, notices, threat model
  '0127': 'edit',
  '0130': 'edit',
  '0131': 'delete',
  // Lane 5: checks, hooks, CI, the device check
  '0057': 'edit',
  '0108': 'delete',
  // Lane 6: compiler, linter, records, specs
  '0003': 'edit',
  '0040': 'delete',
  '0066': 'delete',
  '0077': 'delete',
  '0078': 'delete',
  '0145': 'delete',
  '0198': 'delete',
  '0215': 'delete',
  '0247': 'delete',
  // Lane 7: mutation, coverage, floors
  '0085': 'edit',
  // Lane 8: book data, shelf layout
  '0005': 'edit',
  '0017': 'delete',
  '0038': 'delete',
  // Lane 9: shadows, wood, motion, debug tools
  '0016': 'delete',
  '0104': 'edit',
  // Lane 10: the picked-up book, the room camera, themes
  '0049': 'delete',
  '0052': 'delete',
  '0102': 'edit',
  '0109': 'delete',
  '0137': 'edit',
  '0185': 'delete',
  '0188': 'delete',
};

interface Row {
  readonly number: string;
  readonly target: string;
}

/**
 * Every index row, as a list and never a map: a map keyed on the number would
 * silently collapse a duplicate row, which is one of the failures this is for.
 */
function rowsOf(index: string): { rows: Row[]; strays: string[] } {
  const rows: Row[] = [];
  const strays: string[] = [];

  for (const line of index.split('\n')) {
    // A row may omit its leading pipe — legal Markdown, and MD055 is off here —
    // so a line is a row candidate when it starts with one *or* pairs a pipe
    // with a record link. Not every line with a pipe: a code span in prose
    // would then be refused as a stray row.
    if (!line.startsWith('|') && !(line.includes('|') && line.includes('](./'))) continue;
    const first = tableCells(line)[0] ?? '';
    if (first === '#' || /^:?-+:?$/.test(first)) continue;

    const match = ROW_CELL.exec(first);
    if (match) rows.push({ number: match[1] ?? '', target: match[2] ?? '' });
    else strays.push(line);
  }
  return { rows, strays };
}

/** How many times each value occurs — counted, because membership was G41's hole. */
function countsOf(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

/** The numbers that occur more than once, each named with how many times. */
function duplicated(numbers: readonly string[]): string[] {
  return [...countsOf(numbers)]
    .filter(([, count]) => count > 1)
    .map(([number, count]) => `${number} × ${count}`);
}

/**
 * Every disagreement between a directory listing and an index, by clause.
 *
 * Pure over its two inputs so the planted failures below are asserted forever
 * rather than observed once and reverted.
 */
function problems(names: readonly string[], index: string) {
  const records = names.filter((name) => name !== 'README.md');
  const files = records.filter((name) => RECORD_FILE.test(name));
  const { rows, strays } = rowsOf(index);

  const rowCounts = countsOf(rows.map(({ target }) => target));

  return {
    files,
    rows,
    strayFiles: records.filter((name) => !RECORD_FILE.test(name)),
    strayRows: strays,
    duplicateFileNumbers: duplicated(files.map((name) => RECORD_FILE.exec(name)?.[1] ?? '')),
    duplicateRowNumbers: duplicated(rows.map(({ number }) => number)),
    filesWithoutOneRow: files
      .map((name) => ({ name, count: rowCounts.get(name) ?? 0 }))
      .filter(({ count }) => count !== 1)
      .map(({ name, count }) => `${name} has ${count} rows`),
    mislabelledRows: rows
      .filter(({ number, target }) => RECORD_FILE.exec(target)?.[1] !== number)
      .map(({ number, target }) => `[${number}] links ${target}`),
  };
}

/** Above a record's first section, any of these words with a capital. A quoted word is talk about marks. */
const MARK = /(?<!["“`])\b(?:Superseded|Amended|Replaced|Reversed|No longer true)\b/;

/** Below it, only a line that starts with one: a dated line may say what changed. */
const MARK_LINE =
  /^[ \t]*(?:>[ \t]*)?(?:[-*][ \t]+)?(?:⚠️[ \t]*)?(?:\*\*)?(?:Superseded|Amended|Replaced|Reversed|No longer true)\b/m;

/** A status that holds one of the words, whatever its case and with nothing named. */
const MARK_STATUS = /^\*\*Status:\*\*.*\b(?:superseded|amended|replaced|reversed)\b/im;

/** Anywhere but in the dated section: a mark inside a sentence, naming what replaced the record. */
const MARK_BY =
  /\b(?:[Ss]uperseded|[Aa]mended|[Rr]eplaced|[Rr]eversed|[Cc]hanged|[Ee]xtended)[*`]*(?:,?\s+(?:in\s+(?:part|full)|as\s+the\s+default|on\s+\d{4}-\d\d-\d\d),?)?\s+by:?(?:\s+the)?[\s>*`]+(?:\[|ADR\b|[A-Z]+-\d|#\d|(?:issue|spec)\s+[A-Z]?\d)/;

const DECIDED = /^## How this was decided\n[\s\S]*?(?=^## |(?![\s\S]))/m;

/** Whether a record says a later decision replaced or changed it. */
function isMarked(text: string): boolean {
  return (
    MARK.test(text.split(/^## /m)[0] ?? '') ||
    MARK_LINE.test(text) ||
    MARK_STATUS.test(text) ||
    MARK_BY.test(text.replace(DECIDED, ''))
  );
}

/** An ADR number as text names it: `ADR-` or `ADR ` before it, or its path. */
const CITATION = /\bADR[- ](\d{4})\b|\badr\/(\d{4})-/gi;

/** Every ADR number the files name, with the files that name it. */
function citedIn(files: ReadonlyMap<string, string>): Map<string, Set<string>> {
  const cited = new Map<string, Set<string>>();
  for (const [path, text] of files) {
    for (const match of text.matchAll(CITATION)) {
      const number = match[1] ?? match[2] ?? '';
      cited.set(number, (cited.get(number) ?? new Set()).add(path));
    }
  }
  return cited;
}

/** The numbers in the index's Deleted list, and every list item or numbered line there in another shape. */
function deletedIn(index: string): { numbers: string[]; strays: string[] } {
  const bullets = markdownSection(index, 'Deleted', INDEX)
    .split('\n')
    .filter((line) => /^\s*(?:(?:[-*+]|\d+[.)])\s|\d{4}\b)/.test(line));
  const numbers = bullets.map((line) => /^- (\d{4}): \S/.exec(line)?.[1]);

  return {
    numbers: numbers.filter((number) => number !== undefined),
    strays: bullets.filter((_, at) => numbers[at] === undefined),
  };
}

/** Every way the records break the rule that a record says only what holds now. */
function staleness(
  records: ReadonlyMap<string, string>,
  index: string,
  files: ReadonlyMap<string, string>,
  toDo: Readonly<Record<string, 'edit' | 'delete'>>,
) {
  const texts = new Map([...records].map(([name, text]) => [name.slice(0, 4), text]));
  const deleted = deletedIn(index);
  const marked = [...texts].filter(([, text]) => isMarked(text)).map(([number]) => number);

  return {
    marked: marked.filter((number) => !(number in toDo)),
    finishedToDos: Object.entries(toDo)
      .filter(([number, what]) =>
        what === 'delete' ? !texts.has(number) : !marked.includes(number),
      )
      .map(([number]) => number),
    strayDeletions: deleted.strays,
    reusedNumbers: [
      ...new Set([
        ...deleted.numbers.filter((number) => texts.has(number)),
        ...duplicated(deleted.numbers),
      ]),
    ],
    lostNumbers: [...citedIn(files)]
      .filter(([number]) => !texts.has(number) && !deleted.numbers.includes(number))
      .map(([number, paths]) => `${number} in ${[...paths].join(', ')}`),
  };
}

const HEADER = '| # | Decision |\n| --- | --- |\n';
const row = (number: string, file: string): string => `| [${number}](./${file}) | A decision |\n`;

describe('G58 — the clauses, against planted failures', () => {
  it('is clean on a gap: no contiguity clause exists', () => {
    const found = problems(
      ['README.md', '0070-a.md', '0072-b.md'],
      HEADER + row('0070', '0070-a.md') + row('0072', '0072-b.md'),
    );

    expect(found).toMatchObject({
      strayFiles: [],
      strayRows: [],
      duplicateFileNumbers: [],
      duplicateRowNumbers: [],
      filesWithoutOneRow: [],
      mislabelledRows: [],
    });
  });

  it('refuses two files numbered the same, both indexed', () => {
    const found = problems(
      ['0075-a.md', '0075-b.md'],
      HEADER + row('0075', '0075-a.md') + row('0075', '0075-b.md'),
    );

    expect(found.duplicateFileNumbers).toEqual(['0075 × 2']);
    expect(found.duplicateRowNumbers).toEqual(['0075 × 2']);
  });

  it('refuses two files numbered the same under a single row', () => {
    const found = problems(['0075-a.md', '0075-b.md'], HEADER + row('0075', '0075-a.md'));

    expect(found.duplicateFileNumbers).toEqual(['0075 × 2']);
    expect(found.duplicateRowNumbers).toEqual([]);
    expect(found.filesWithoutOneRow).toEqual(['0075-b.md has 0 rows']);
  });

  it('refuses a record with no row', () => {
    const found = problems(['0001-a.md', '0002-b.md'], HEADER + row('0001', '0001-a.md'));

    expect(found.filesWithoutOneRow).toEqual(['0002-b.md has 0 rows']);
  });

  it('refuses two rows for one number over one file', () => {
    const found = problems(
      ['0075-a.md'],
      HEADER + row('0075', '0075-a.md') + row('0075', '0075-a.md'),
    );

    expect(found.duplicateRowNumbers).toEqual(['0075 × 2']);
    expect(found.filesWithoutOneRow).toEqual(['0075-a.md has 2 rows']);
  });

  it('reads a row written without its leading pipe', () => {
    // Legal Markdown, rendered as the same table row, and MD055 is off here —
    // so a duplicate in this form must not slip past the row sweep.
    const found = problems(
      ['0075-a.md'],
      `${HEADER + row('0075', '0075-a.md')}[0075](./0075-a.md) | A decision |\n`,
    );

    expect(found.duplicateRowNumbers).toEqual(['0075 × 2']);
    expect(found.filesWithoutOneRow).toEqual(['0075-a.md has 2 rows']);
  });

  it('leaves a pipe in prose alone', () => {
    const found = problems(
      ['0001-a.md'],
      `Split on \`a | b\` in prose.\n${HEADER}${row('0001', '0001-a.md')}`,
    );

    expect(found.strayRows).toEqual([]);
  });

  it('refuses a row whose number is not its link’s', () => {
    const found = problems(['0076-a.md'], HEADER + row('0075', '0076-a.md'));

    expect(found.mislabelledRows).toEqual(['[0075] links 0076-a.md']);
  });

  it('refuses a record filename and an index row this sweep cannot read', () => {
    const found = problems(
      ['86-a.md', '0086_b.md', '0086.md'],
      `${HEADER}| 0086 | Unlinked |\n| [86](./86-a.md) | Short |\n`,
    );

    expect(found.strayFiles).toEqual(['86-a.md', '0086_b.md', '0086.md']);
    expect(found.strayRows).toHaveLength(2);
    expect(found.files).toEqual([]);
  });
});

describe('G58 — a record says only what holds now, against planted failures', () => {
  const CLEAN = {
    marked: [],
    finishedToDos: [],
    strayDeletions: [],
    reusedNumbers: [],
    lostNumbers: [],
  };
  const indexWith = (...bullets: string[]): string =>
    `# Records\n\n## Deleted\n\n${bullets.join('\n')}\n\n## The decisions\n`;
  const GONE = '- 0002: Old title. Now in [0003](./0003-c.md). Deleted 2026-01-01.';
  // Put together here, so this file does not itself name a record that is not there.
  const cite = (number: string): string => `ADR-${number}`;

  const record = (text: string) => new Map([['0001-a.md', `# A\n\n${text}\n`]]);
  const check = (
    records: ReadonlyMap<string, string>,
    index = indexWith(GONE),
    text = '',
    toDo: Readonly<Record<string, 'edit' | 'delete'>> = {},
  ) => staleness(records, index, new Map([['notes.md', text]]), toDo);

  it('leaves talk about marks, a dated line and a deleted number alone', () => {
    const found = check(
      record(
        'The file is replaced by a rename. Pages used to say "Superseded by" at the top.\n\n' +
          '## Why\n\nIt was superseded by habit.\n\n' +
          `## How this was decided\n\n- **2026-01-01.** Amended by ${cite('0003')}: the name, replaced by ${cite('0003')}.`,
      ),
      indexWith(GONE),
      `${cite('0001')} and ${cite('0002')}`,
    );

    expect(found).toEqual(CLEAN);
  });

  it.each([
    ['a status line', '**Status:** accepted. Superseded, see the later one.'],
    ['a bare status', '**Status:** superseded.'],
    ['a line of its own', '**Amended in part by:** [a later one](0003-c.md)'],
    ['the middle of the opening', 'One thing holds. Reversed on 2026-01-01.'],
    ['a sentence', '## Why\n\nPartly superseded by\n[a later one](0003-c.md) on that.'],
    ['a default', '**Status:** accepted, and superseded as the default by [it](0003-c.md)'],
    ['a spec', 'It is amended by spec D20.'],
    ['an issue', '## Why\n\nOne. Replaced by #12 on that.'],
    ['a ticket', '## Why\n\nOne, reversed on 2026-01-01 by STACKS-1.'],
    ['a citation', `## Why\n\nOne, superseded in part by ${cite('0003')}.`],
    ['a change', '## Why\n\n- One. **Changed by [a later one](0003-c.md): two.**'],
    ['an extension', '**Status:** accepted, and **extended by [it](0003-c.md)**'],
    ['a line below a heading', '## Status\n\nReplaced on 2026-01-01.'],
    ['a warning', '## Why\n\n⚠️ **Superseded 2026-01-01.** Kept for the reasoning.'],
    ['an indented quote', '## Costs\n\n- One.\n\n  > ⚠️ **Superseded on 2026-01-01.**'],
    ['an undated bullet', '## How this was decided\n\n- **No longer true above:** the name.'],
  ])('refuses a mark in %s', (_, text) => {
    expect(check(record(text))).toEqual({ ...CLEAN, marked: ['0001'] });
  });

  it('allows a mark on the to-do list, and a page there that is due to go', () => {
    const marked = record('Superseded by a later one.');

    expect(check(marked, undefined, '', { '0001': 'edit' })).toEqual(CLEAN);
    expect(check(record('Unmarked.'), undefined, '', { '0001': 'delete' })).toEqual(CLEAN);
  });

  it('refuses a to-do entry whose page is already edited or deleted', () => {
    const found = check(record('Clean.'), undefined, '', { '0001': 'edit', '0002': 'delete' });

    expect(found).toEqual({ ...CLEAN, finishedToDos: ['0001', '0002'] });
  });

  it('refuses a deleted number used again', () => {
    const found = check(new Map([['0002-new.md', '# New\n']]));

    expect(found).toEqual({ ...CLEAN, reusedNumbers: ['0002'] });
  });

  it('refuses one number deleted twice', () => {
    const found = check(record('Clean.'), indexWith(GONE, GONE));

    expect(found).toEqual({ ...CLEAN, reusedNumbers: ['0002 × 2'] });
  });

  it.each(['- **0002** Old title.', '1. 0002: Old title.', '0002: Old title.'])(
    'refuses a Deleted line it cannot read: %s',
    (line) => {
      const found = check(record('Clean.'), indexWith(line));

      expect(found).toEqual({ ...CLEAN, strayDeletions: [line] });
    },
  );

  it.each([cite('0004'), cite('0004').replace('-', ' '), `docs/${'adr'}/0004-d.md`])(
    'refuses %s when no record and no Deleted line has the number',
    (text) => {
      expect(check(record('Clean.'), undefined, text)).toEqual({
        ...CLEAN,
        lostNumbers: ['0004 in notes.md'],
      });
    },
  );
});

describe('G58 — the tree', () => {
  const names = filesUnder(DIRECTORY, ['.md']).map((path) => path.slice(DIRECTORY.length + 1));
  const found = problems(names, readRepoFile(INDEX));
  const files = new Map(
    trackedFiles()
      // A page just deleted stays tracked until the deletion is staged.
      .filter((path) => !BINARY.test(path) && existsSync(join(REPO_ROOT, path)))
      .map((path) => [path, readRepoFile(path)]),
  );
  const stale = staleness(
    new Map(found.files.map((name) => [name, readRepoFile(`${DIRECTORY}/${name}`)])),
    readRepoFile(INDEX),
    files,
    TO_DO,
  );

  it('reads the records and the rows', () => {
    expectFound(found.files, `record files in ${DIRECTORY}`, 80);
    expectFound(found.rows, `index rows in ${INDEX}`, 80);
  });

  it('has no record file or index row in a form this gate cannot see', () => {
    expect(
      [...found.strayFiles, ...found.strayRows],
      `files in ${DIRECTORY} not named \`NNNN-kebab-slug.md\`, or table rows in ${INDEX} ` +
        'not shaped `| [NNNN](./NNNN-slug.md) | … |`. Each is a record a human sees and ' +
        'this sweep does not',
    ).toEqual([]);
  });

  it('numbers no two record files the same', () => {
    expect(
      found.duplicateFileNumbers,
      `ADR numbers carried by more than one file in ${DIRECTORY}. Records cite each ` +
        'other by number, so this number now means two decisions. Rename the record on ' +
        'your branch to a free number — a gap is fine — and update its inbound references',
    ).toEqual([]);
  });

  it('numbers no two index rows the same', () => {
    expect(
      found.duplicateRowNumbers,
      `ADR numbers carried by more than one row of ${INDEX}`,
    ).toEqual([]);
  });

  it('gives every record file exactly one row', () => {
    expect(
      found.filesWithoutOneRow,
      `record files without exactly one row in ${INDEX}. A record with no row is ` +
        'invisible to a reader of the index; one with two is a duplicate',
    ).toEqual([]);
  });

  it('labels every row with the number of the file it links', () => {
    expect(
      found.mislabelledRows,
      `rows of ${INDEX} whose number column disagrees with their link`,
    ).toEqual([]);
  });

  it('marks no record as replaced or changed by a later one', () => {
    expect(
      stale.marked,
      `records in ${DIRECTORY} that say a later decision superseded, amended, replaced or ` +
        'reversed them. Edit the page so it says only what holds now and drop the line, or ' +
        `delete it if nothing in it holds: "When a decision changes" in ${INDEX}`,
    ).toEqual([]);
  });

  it('keeps no finished page on the to-do list', () => {
    expect(
      stale.finishedToDos,
      'entries of TO_DO in this file whose page no longer carries a mark, or is gone. ' +
        'Take each one off the list',
    ).toEqual([]);
  });

  it('uses no deleted number again', () => {
    expect(
      stale.reusedNumbers,
      `ADR numbers in the Deleted list of ${INDEX} that a record also carries, or that the ` +
        'list holds twice. Give a new record a free number; for one brought back, take its ' +
        'line off the list',
    ).toEqual([]);
  });

  it('has no Deleted line in a form this gate cannot see', () => {
    expect(
      stale.strayDeletions,
      `bullets in the Deleted list of ${INDEX} not shaped \`- NNNN: Old title. …\``,
    ).toEqual([]);
  });

  it('finds a record or a Deleted line for every ADR number a tracked file names', () => {
    expectFound([...citedIn(files).keys()], 'ADR numbers named in tracked files', 80);
    expect(
      stale.lostNumbers,
      `ADR numbers with no record in ${DIRECTORY} and no line in the Deleted list of ${INDEX}. ` +
        'Add the line if the record was deleted, or correct the number',
    ).toEqual([]);
  });
});
