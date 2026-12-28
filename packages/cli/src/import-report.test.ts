import { describe, expect, it } from 'vitest';
import { parseAudibleExport, type FormatNote, type ImportResult } from '@stacks/core';
import { foundLines, importSummary, outcomeLines } from './import-report.ts';

const shelved = (format?: FormatNote): ImportResult => ({
  outcomes: [
    {
      kind: 'duplicate',
      title: 'Lantern Work: A Memoir',
      existing: 'Lantern Work',
      ...(format === undefined ? {} : { format }),
    },
  ],
  added: 0,
  duplicates: 1,
  failed: 0,
});

const report = (format?: FormatNote, dryRun = false): string => {
  const result = shelved(format);
  return [...result.outcomes.flatMap(outcomeLines), ...importSummary(result, { dryRun })].join(
    '\n',
  );
};

describe('importReport', () => {
  it('names both titles and the format, and the flag that writes it', () => {
    const text = report({ state: 'would-add', formats: ['paperback', 'audiobook'] });

    expect(text).toContain('Lantern Work: A Memoir');
    expect(text).toContain('"Lantern Work"');
    expect(text).toContain('would add to its formats: paperback, audiobook');
    expect(text).toContain('--add-formats');
  });

  it('gives the line to add by hand when the note says nothing', () => {
    const text = report({ state: 'by-hand', formats: ['audiobook'] });
    expect(text).toContain('formats: [physical, audiobook]');
  });

  it('counts what it wrote, and offers the flag only when something waits', () => {
    const written = report({ state: 'added', formats: ['audiobook'] });
    expect(written).toContain('added formats to 1 note(s)');
    expect(written).not.toContain('--add-formats');
    expect(report()).not.toContain('formats');
  });

  it.each(['wishlist', 'refused'] as const)('never says a %s note gained a format', (state) => {
    const text = report({ state, formats: ['audiobook'] });
    expect(text).toContain('audiobook');
    expect(text).not.toMatch(/^ *added to|would add to|--add-formats/m);
  });

  it('says what a dry run would add', () => {
    expect(report(undefined, true)).toContain('would add 0');
  });
});

describe('what an export holds', () => {
  const books = [{ Title: 'Harbour Lights' }, { Title: 'Lanterns' }];

  it('says how many records were left out, and nothing about them', () => {
    const data = [...books, { AuthorNames: 'Mara Vell' }, { Title: ' ' }];
    const lines = foundLines(data, parseAudibleExport(data).length);
    expect(lines).toEqual(['2 book(s) in the export', '2 record(s) left out: no title']);
  });

  it('says nothing of it when every record is a book', () => {
    expect(foundLines(books, parseAudibleExport(books).length)).toHaveLength(1);
  });
});

describe('what became of each book', () => {
  it('names every book in a line of its own', () => {
    expect(outcomeLines({ kind: 'added', title: 'Harbour Lights', path: 'x.md' })).toEqual([
      '  + Harbour Lights',
    ]);
    expect(outcomeLines({ kind: 'would-add', title: 'Harbour Lights' })).toEqual([
      '  + Harbour Lights  (dry run)',
    ]);
    const [failed, ...rest] = outcomeLines({
      kind: 'failed',
      title: 'Harbour Lights',
      reason: 'invented reason',
    });
    expect(failed).toMatch(/Harbour Lights.*invented reason/);
    expect(rest).toEqual([]);
    expect(outcomeLines({ kind: 'duplicate', title: 'Lanterns A', existing: 'Lanterns' })).toEqual([
      expect.stringMatching(/Lanterns A.*"Lanterns"/),
    ]);
  });

  it('says a format was added, or left off for the wishlist, and asks for nothing', () => {
    const added = report({ state: 'added', formats: ['audiobook'] });
    expect(added).toMatch(/added to its formats: audiobook/);
    const wished = report({ state: 'wishlist', formats: ['audiobook'] });
    expect(wished).toContain('wishlist');
    expect(added + wished).not.toContain('by hand');
  });

  it('counts what was added, skipped and failed', () => {
    const counted: ImportResult = { outcomes: [], added: 3, duplicates: 2, failed: 1 };
    const [line] = importSummary(counted, {});
    expect(line).toMatch(/^added 3\b.*\b2 already shelved.*\b1 failed/);
  });
});
