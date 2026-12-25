import { describe, expect, it } from 'vitest';
import type { FormatNote, ImportResult } from '@stacks/core';
import { importReport } from './import-report.ts';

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

const report = (format?: FormatNote): string =>
  importReport(shelved(format), { dryRun: false }).join('\n');

describe('importReport', () => {
  it('names both titles and the format, and says that no note was changed', () => {
    const text = report({ state: 'would-add', formats: ['paperback', 'audiobook'] });

    expect(text).toContain('Lantern Work: A Memoir');
    expect(text).toContain('"Lantern Work"');
    expect(text).toContain('would add to its formats: paperback, audiobook');
    expect(text).toContain('none was changed');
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
});
