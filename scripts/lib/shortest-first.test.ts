import { describe, expect, it } from 'vitest';
import type { TestSpecification, Vitest } from 'vitest/node';
import { ShortestFirst, shortestFirst } from '../../vitest.shortest-first.ts';
import strykerVitestConfig from '../../vitest.stryker.config.ts';

describe('shortestFirst — the order the mutation run tests in', () => {
  it('puts the quickest file first, and a file that never ran last', () => {
    const costs = {
      gate: { longest: 9800, size: 1 },
      unit: { longest: 50, size: 900 },
      unseen: { size: 1 },
    };
    expect(shortestFirst(['gate', 'unseen', 'unit'] as const, (name) => costs[name])).toEqual([
      'unit',
      'gate',
      'unseen',
    ]);
  });

  it('orders files that never ran by size, smallest first', () => {
    expect(shortestFirst([30, 10, 20], (size) => ({ size }))).toEqual([10, 20, 30]);
  });
});

describe('ShortestFirst — the order, from what Vitest remembers of each file', () => {
  const ROOT = '/repo';
  const specification = (path: string): TestSpecification =>
    ({ project: { name: '' }, moduleId: `${ROOT}/${path}` }) as TestSpecification;

  /** A sequencer over a cache that answers with these durations, by path. */
  function over(durations: Map<string, number>): ShortestFirst {
    return new ShortestFirst({
      config: { root: ROOT },
      cache: {
        getFileTestResults: (key: string) => {
          const duration = durations.get(key);
          return duration === undefined ? undefined : { duration, failed: false };
        },
        getFileStats: () => ({ size: 1 }),
      },
    } as unknown as Vitest);
  }

  it('is the order the mutation run uses', () => {
    expect(strykerVitestConfig.test?.sequence?.sequencer).toBe(ShortestFirst);
  });

  it('keeps the longest run it saw, so a run that stopped early does not look quick', async () => {
    const files = [specification('gates/slow.test.ts'), specification('unit.test.ts')];
    const durations = new Map([
      [':gates/slow.test.ts', 9800],
      [':unit.test.ts', 50],
    ]);
    const sequencer = over(durations);
    const paths = async () => (await sequencer.sort(files)).map(({ moduleId }) => moduleId);

    expect(await paths()).toEqual(['/repo/unit.test.ts', '/repo/gates/slow.test.ts']);

    durations.set(':gates/slow.test.ts', 3);
    expect(await paths()).toEqual(['/repo/unit.test.ts', '/repo/gates/slow.test.ts']);
  });
});
