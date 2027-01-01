/**
 * The journal a mutation run keeps (`stryker.journal.mjs`), read back as a report
 * Stryker's incremental mode can carry on from.
 */

interface JournalTest {
  id: string;
  name: string;
  file: string;
}

interface JournalMutant {
  id: string;
  status: string;
}

interface ResumeReport {
  schemaVersion: '1.0';
  thresholds: { high: number; low: number };
  files: Record<string, { language: string; source: string; mutants: JournalMutant[] }>;
  testFiles: Record<string, { source?: string; tests: { id: string; name: string }[] }>;
}

export interface Resumed {
  report: ResumeReport;
  results: number;
  /** Lines that were cut short, or name a file that can't be read. Their mutants are tested again. */
  broken: number;
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * `undefined` when the first line, the list of tests, is missing or broken:
 * without it no result can be tied to the test that decided it.
 */
export function resumeFrom(
  journal: string,
  readSource: (file: string) => string | undefined,
): Resumed | undefined {
  const [first = '', ...rest] = journal.split('\n');
  const head = parseLine(first) as { tests?: JournalTest[] } | undefined;
  if (head?.tests === undefined) return undefined;

  const report: ResumeReport = {
    schemaVersion: '1.0',
    thresholds: { high: 80, low: 60 },
    files: {},
    testFiles: {},
  };
  for (const { id, name, file } of head.tests) {
    const source = readSource(file);
    report.testFiles[file] ??= { ...(source === undefined ? {} : { source }), tests: [] };
    report.testFiles[file].tests.push({ id, name });
  }

  let results = 0;
  let broken = 0;
  for (const line of rest) {
    if (line === '') continue;
    const entry = parseLine(line) as { file: string; mutant: JournalMutant } | undefined;
    const source = entry && readSource(entry.file);
    if (entry === undefined || source === undefined) {
      broken += 1;
      continue;
    }
    report.files[entry.file] ??= { language: 'typescript', source, mutants: [] };
    report.files[entry.file]?.mutants.push(entry.mutant);
    results += 1;
  }
  return { report, results, broken };
}
