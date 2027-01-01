/**
 * The journal both ways: what `stryker.journal.mjs` writes, `resumeFrom` reads
 * back as a report Stryker can carry on from. That Stryker then ends with the
 * same result was shown by running it (ADR-0306), not here.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JournalReporter } from '../../stryker.journal.mjs';
import { resumeFrom } from './mutation-journal.ts';

const SOURCES: Record<string, string> = { 'src/a.ts': 'const a = 1;', 'src/a.test.ts': 'test' };
const readSource = (file: string): string | undefined => SOURCES[file];

const TESTS = [
  { id: 'src/a.test.ts#adds', name: 'adds', fileName: resolve('src/a.test.ts') },
  { id: 'src/a.test.ts#subtracts', name: 'subtracts', fileName: resolve('src/a.test.ts') },
  { id: 'gone.test.ts#old', name: 'old', fileName: resolve('gone.test.ts') },
];

const killed = {
  id: '1',
  fileName: resolve('src/a.ts'),
  status: 'Killed',
  coveredBy: ['src/a.test.ts#adds', 'src/a.test.ts#subtracts'],
  killedBy: ['src/a.test.ts#subtracts'],
};
const uncovered = { id: '2', fileName: resolve('src/a.ts'), status: 'NoCoverage' };

let folder: string;
let journal: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'journal-'));
  journal = join(folder, 'deep', 'journal.jsonl');
  vi.stubEnv('STRYKER_JOURNAL', journal);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(folder, { recursive: true, force: true });
});

function write(...mutants: object[]): string {
  const reporter = new JournalReporter();
  reporter.onDryRunCompleted({ result: { tests: TESTS } });
  for (const mutant of mutants) reporter.onMutantTested(mutant);
  // Read before `wrapUp`: a run that is killed never gets there.
  const text = readFileSync(journal, 'utf8');
  reporter.wrapUp();
  return text;
}

describe('a journal read back', () => {
  it('holds every result so far, tied to its tests, without the run finishing', () => {
    expect(resumeFrom(write(killed, uncovered), readSource)).toEqual({
      results: 2,
      broken: 0,
      report: {
        schemaVersion: '1.0',
        thresholds: { high: 80, low: 60 },
        files: {
          'src/a.ts': {
            language: 'typescript',
            source: 'const a = 1;',
            mutants: [
              { id: '1', status: 'Killed', coveredBy: ['0', '1'], killedBy: ['1'] },
              { id: '2', status: 'NoCoverage' },
            ],
          },
        },
        testFiles: {
          'src/a.test.ts': {
            source: 'test',
            tests: [
              { id: '0', name: 'adds' },
              { id: '1', name: 'subtracts' },
            ],
          },
          'gone.test.ts': { tests: [{ id: '2', name: 'old' }] },
        },
      },
    });
  });

  it('keeps an id it has no number for, so the mutant is not tied to another test', () => {
    const resumed = resumeFrom(write({ ...killed, killedBy: ['unknown'] }), readSource);
    expect(resumed?.report.files['src/a.ts']?.mutants[0]).toMatchObject({ killedBy: ['unknown'] });
  });

  it('starts again for each run', () => {
    write(killed, uncovered);
    expect(resumeFrom(write(killed), readSource)?.results).toBe(1);
  });
});

describe('a journal that was damaged', () => {
  it('drops a last line cut in the middle, and says so', () => {
    const resumed = resumeFrom(write(killed, uncovered).slice(0, -10), readSource);
    expect(resumed).toMatchObject({ results: 1, broken: 1 });
    expect(resumed?.report.files['src/a.ts']?.mutants).toHaveLength(1);
  });

  it('drops a result for a file that is not there', () => {
    const resumed = resumeFrom(write({ ...killed, fileName: resolve('no.ts') }), readSource);
    expect(resumed).toMatchObject({ results: 0, broken: 1, report: { files: {} } });
  });

  it.each([
    ['empty', ''],
    ['cut inside its first line', '{"tests":[{"id":"0"'],
    ['without its list of tests', '{"file":"src/a.ts","mutant":{"id":"1"}}\n'],
  ])('is refused whole when it is %s', (_, text) => {
    expect(resumeFrom(text, readSource)).toBeUndefined();
  });
});
