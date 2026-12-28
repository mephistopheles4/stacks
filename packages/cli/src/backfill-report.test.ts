import type { BackfillResult } from '@stacks/core';
import { describe, expect, it } from 'vitest';
import { backfillReport } from './backfill-report.ts';

const RESULT: BackfillResult = {
  outcomes: [
    { kind: 'recorded', title: 'A', source: 'apple-books' },
    { kind: 'refused', title: 'B' },
    { kind: 'kept', title: 'C' },
  ],
  recorded: 1,
  bySource: new Map([['apple-books', 1]]),
};

describe('backfillReport', () => {
  it.each([
    { backfill: true, dryRun: false, says: 'recorded cover_source on 1 book(s)' },
    { backfill: true, dryRun: true, says: 'would record cover_source on 1 book(s)' },
    { backfill: false, dryRun: false, says: '1 book(s) have no cover_source' },
  ])('names what was left alone, and refused notes last: $says', ({ says, ...options }) => {
    const report = backfillReport(RESULT, options);

    expect(report).toContain(says);
    expect(report).toMatch(/C +\(left alone: cover_source/);
    expect(report).toMatch(/not changed[^]*\n {2}B$/);
  });
});
