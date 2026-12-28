import { describe, expect, it } from 'vitest';
import { enrichReport, enrichSummary, reportEntry } from './enrich-report.ts';

const title = 'Harbour Lights';
const gaps = 'pages';

describe('the enrich report', () => {
  it('says which fields it filled, and does not call that book unknown', () => {
    const { line, bucket } = reportEntry({
      outcome: { kind: 'filled', title, fields: ['pages'] },
      gaps,
    });
    expect(bucket).toBe('filled');
    expect(line).toMatch(/Harbour Lights\n +pages/);
  });

  it('names every total that is not zero in its closing line', () => {
    const report = enrichReport([
      { outcome: { kind: 'filled', title, fields: ['pages'] }, gaps },
      { outcome: { kind: 'not-found', title }, gaps },
      { outcome: { kind: 'mismatch', title, found: 'Lanterns' }, gaps },
      { outcome: { kind: 'unfilled', title }, gaps },
      { outcome: { kind: 'complete', title }, gaps: '' },
    ]);
    const line = enrichSummary(report, false);
    expect(line).toMatch(
      /\b1 book.*\b2 left alone.*\b1 with nothing to fill.*\b1 already complete/,
    );
  });
});
