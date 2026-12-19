import { describe, expect, it } from 'vitest';
import {
  fileTimes,
  passingTests,
  relativeTo,
  renderTiming,
  type VitestJson,
} from './test-timing.ts';

const ROOT = '/work';

function report(): VitestJson {
  return {
    testResults: [
      {
        name: '/work/gates/slow.test.ts',
        startTime: 1_000,
        endTime: 9_000,
        assertionResults: [
          { fullName: 'slow one', status: 'passed', duration: 3_000 },
          { fullName: 'quick one', status: 'passed', duration: 10 },
          { fullName: 'failed one', status: 'failed', duration: 4_900 },
          { fullName: 'skipped one', status: 'skipped', duration: null },
        ],
      },
      {
        name: '/work/packages/core/src/fast.test.ts',
        startTime: 0,
        endTime: 200,
        assertionResults: [{ fullName: 'middle one', status: 'passed', duration: 2_400 }],
      },
    ],
  };
}

describe('the near-limit report', () => {
  it('names each passing test over half the limit, and no other', () => {
    const lines = renderTiming(report(), ROOT, 5_000);
    expect(lines[0]).toBe('near-limit report: 1 passing test(s) over half the 5.00 s limit');
    expect(lines[1]).toBe('  ! 3.00 s  gates/slow.test.ts > slow one');
    // A failed run is not a pass, so it is in neither list.
    expect(lines.join('\n')).not.toContain('failed one');
    // 2.4 s is under half of 5 s.
    expect(lines.filter((line) => line.startsWith('  !'))).toHaveLength(1);
  });

  it('reads the limit it is given, so a longer one names fewer', () => {
    expect(renderTiming(report(), ROOT, 120_000)[0]).toContain('0 passing test(s)');
  });

  it('orders tests and files slowest first, and skips a test with no duration', () => {
    expect(passingTests(report(), ROOT).map((test) => test.name)).toEqual([
      'slow one',
      'middle one',
      'quick one',
    ]);
    expect(fileTimes(report(), ROOT).map((file) => [file.file, file.ms])).toEqual([
      ['gates/slow.test.ts', 8_000],
      ['packages/core/src/fast.test.ts', 200],
    ]);
  });

  it('makes a path relative on either separator, and leaves a foreign one whole', () => {
    expect(relativeTo('C:\\src\\stacks', 'C:\\src\\stacks\\gates\\x.test.ts')).toBe(
      'gates/x.test.ts',
    );
    expect(relativeTo('/work/', '/work/a.test.ts')).toBe('a.test.ts');
    expect(relativeTo('/work', '/elsewhere/a.test.ts')).toBe('/elsewhere/a.test.ts');
  });
});
