import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './lib/repo-root.ts';

/** With no PATH, a script that got past its refusal would find no Docker and no git to run. */
const WITHOUT_PATH = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'),
);

describe('the scripts run by hand refuse an option they do not know', { timeout: 120_000 }, () => {
  it.each([
    // The folder does not exist, so a run past the refusal stops before any model call.
    ['evals:ask', 'evals-ask.ts', ['--site', 'no-such-folder-for-this-test', '--otu'], '--otu'],
    ['mutation:stamp', 'stamp-floors.ts', ['--chek'], '--chek'],
    ['trend:sync', 'trend-sync.ts', ['--rebuidl'], '--rebuidl'],
    ['duplication:report', 'duplication-report.ts', ['--histroy'], '--histroy'],
  ])('%s, before anything runs', (command, script, args, typed) => {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', join(REPO_ROOT, 'scripts', script), ...args],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 110_000, env: WITHOUT_PATH },
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(`FAILED: ${command} does not know "${typed}", so nothing ran.`);
  });
});
