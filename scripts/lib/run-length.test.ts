import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DAY, parseRecord } from './metrics-read.ts';
import { metricNameOf } from './metrics.ts';
import {
  LONG_RUN_MINUTES,
  renderRunLength,
  TYPICAL_DAYS,
  TYPICAL_RUNS,
  typicalRunMinutes,
} from './run-length.ts';

const NOW = 1_800_000_000;

/** One full run per length, in minutes, the first of them a day old. */
const runs = (...minutes: number[]) =>
  minutes.map((length, index) => {
    const at = String(NOW - (index + 1) * DAY);
    return parseRecord(
      `# TYPE stacks_trend_mutation_run_runtime gauge\nstacks_trend_mutation_run_runtime ${String(length * 60)} ${at}\n# EOF`,
    );
  });
const merge = parseRecord(`stacks_run_ok 1 ${String(NOW - 60)}\n# EOF`);

describe('typicalRunMinutes — the median of the last week of full runs', () => {
  it('is not moved by one slow machine', () => {
    expect(typicalRunMinutes(runs(150, 290, 160), NOW)).toBe(160);
  });

  it('takes the middle of the two middle runs when they are even in number', () => {
    expect(typicalRunMinutes(runs(100, 400, 150, 170), NOW)).toBe(160);
  });

  it('reads 7 days back and no further, and passes over a merge', () => {
    expect(typicalRunMinutes([merge, ...runs(10, 20, 30, 40, 50, 60, 70, 900, 900)], NOW)).toBe(40);
  });

  it('has no answer from fewer than three runs', () => {
    expect(typicalRunMinutes(runs(150, 290), NOW)).toBeUndefined();
  });
});

describe('renderRunLength — the line a deploy prints', () => {
  it('warns past 200 minutes and not at it', () => {
    expect(renderRunLength(runs(200, 200, 200), NOW)).not.toMatch(/^!/);
    expect(renderRunLength(runs(201, 201, 201), NOW)).toMatch(/^! .*201 minutes.*past the limit/);
  });

  it('says so when there is nothing to compare', () => {
    expect(renderRunLength([], NOW)).toContain('no typical length');
  });
});

describe('the trend page — the same number, asked of Prometheus', () => {
  it('reads the same runs and warns at the same length', () => {
    const { panels } = JSON.parse(readFileSync('grafana/dashboards/trend-layer.json', 'utf8')) as {
      panels: {
        title: string;
        targets?: { expr: string }[];
        fieldConfig?: { defaults: { thresholds?: { steps: { value: number | null }[] } } };
      }[];
    };
    const panel = panels.find(({ title }) => title.startsWith('Typical full mutation run'));
    const runs = `${metricNameOf('mutation-run-runtime')}[${String(TYPICAL_DAYS)}d]`;

    expect(panel?.targets?.[0]?.expr).toBe(
      `(quantile_over_time(0.5, ${runs}) / 60) and (count_over_time(${runs}) >= ${String(TYPICAL_RUNS)})`,
    );
    expect(panel?.fieldConfig?.defaults.thresholds?.steps.at(-1)?.value).toBe(LONG_RUN_MINUTES);
  });
});
