/**
 * The near-limit report: which tests ran close to the limit that would fail
 * them, read from Vitest's JSON report (STACKS-34 item 6).
 *
 * The flaky-test research in the-pact ranks this first: in the-pact and in
 * grimoire, every test that failed most often had already passed at over half
 * its limit before it failed. So the report reads a test's slowest pass, not a
 * median, and names each one over half the limit.
 *
 * ⚠️ **A print, never a gate.** Nothing refuses on a duration: a number that
 * fails a build on a busy runner is the flake this report exists to find.
 */

/** The part of Vitest's `--reporter=json` output this reads. */
export interface VitestJson {
  testResults: {
    name: string;
    startTime: number;
    endTime: number;
    assertionResults: { fullName: string; status: string; duration?: number | null }[];
  }[];
}

export interface Timed {
  readonly file: string;
  readonly name: string;
  readonly ms: number;
}

/** A path from the report, relative to the checkout it ran in. */
export function relativeTo(root: string, path: string): string {
  const unix = path.split('\\').join('/');
  const base = root.split('\\').join('/').replace(/\/?$/, '/');
  return unix.startsWith(base) ? unix.slice(base.length) : unix;
}

/** Every passing test with a duration, slowest first. */
export function passingTests(report: VitestJson, root: string): Timed[] {
  return report.testResults
    .flatMap((file) =>
      file.assertionResults
        .filter((test) => test.status === 'passed' && typeof test.duration === 'number')
        .map((test) => ({
          file: relativeTo(root, file.name),
          name: test.fullName,
          ms: test.duration ?? 0,
        })),
    )
    .sort((a, b) => b.ms - a.ms);
}

/** Every file's wall time, slowest first. */
export function fileTimes(report: VitestJson, root: string): Timed[] {
  return report.testResults
    .map((file) => ({
      file: relativeTo(root, file.name),
      name: `${String(file.assertionResults.length)} tests`,
      ms: Math.max(0, file.endTime - file.startTime),
    }))
    .sort((a, b) => b.ms - a.ms);
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

/** The report as lines: the near-limit list first, then the slowest of each kind. */
export function renderTiming(
  report: VitestJson,
  root: string,
  limitMs: number,
  top = 10,
): string[] {
  const tests = passingTests(report, root);
  const near = tests.filter((test) => test.ms > limitMs / 2);
  const lines = [
    `near-limit report: ${String(near.length)} passing test(s) over half the ${seconds(limitMs)} limit`,
  ];
  for (const test of near) lines.push(`  ! ${seconds(test.ms)}  ${test.file} > ${test.name}`);
  lines.push('', `slowest ${String(top)} tests:`);
  for (const test of tests.slice(0, top)) {
    lines.push(`  ${seconds(test.ms)}  ${test.file} > ${test.name}`);
  }
  lines.push('', `slowest ${String(top)} files:`);
  for (const file of fileTimes(report, root).slice(0, top)) {
    lines.push(`  ${seconds(file.ms)}  ${file.file} (${file.name})`);
  }
  return lines;
}
