/**
 * Prints the near-limit report for one Vitest JSON report:
 *
 *   tsx scripts/test-timing.ts <vitest-report.json>
 *
 * CI's `suite` job runs it after the tests, pass or fail, and keeps the JSON as
 * an artifact, so a test's slowest pass can be read before it fails. The limit
 * is `testTimeout` from `vitest.config.ts`, or Vitest's 5 s default when that
 * sets none. A print: it exits 0 whatever it finds. See scripts/lib/test-timing.ts.
 */
import { readFileSync } from 'node:fs';
import config from '../vitest.config.ts';
import { renderTiming, type VitestJson } from './lib/test-timing.ts';
import { REPO_ROOT } from './lib/repo-root.ts';

const VITEST_DEFAULT_MS = 5_000;

const path = process.argv[2];
if (path === undefined) {
  console.error('usage: tsx scripts/test-timing.ts <vitest-report.json>');
  process.exit(2);
}

const report = JSON.parse(readFileSync(path, 'utf8')) as VitestJson;
const limit = config.test?.testTimeout ?? VITEST_DEFAULT_MS;
console.log(renderTiming(report, REPO_ROOT, limit).join('\n'));
