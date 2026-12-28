/**
 * `scripts/check-pr.ts` as CI runs it: what it reads from the environment, and the code it ends
 * with. The entry runs as it is imported, so each test imports a fresh copy. The titles and bodies
 * are made up; the judgement itself is tested in `scripts/lib/pr-conventions.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const GOOD_BODY = [
  '## Which invariant does this touch?',
  '',
  'None.',
  '',
  '## Which gate would catch this breaking again?',
  '',
  'G55.',
].join('\n');

const NAMES = ['GITHUB_EVENT_NAME', 'PR_TITLE', 'PR_BODY', 'PR_AUTHOR'] as const;
type Env = Partial<Record<(typeof NAMES)[number], string>>;

let printed: string[];
let before: typeof process.exitCode;

/** Runs the entry on exactly these variables and gives the code it leaves behind. */
async function runEntry(env: Env): Promise<typeof process.exitCode> {
  for (const name of NAMES) vi.stubEnv(name, env[name]);
  vi.resetModules();
  process.exitCode = undefined;
  await import('./check-pr.ts');
  return process.exitCode;
}

beforeEach(() => {
  before = process.exitCode;
  printed = [];
  const keep = (line: unknown): void => {
    printed.push(String(line));
  };
  vi.spyOn(console, 'log').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
});

afterEach(() => {
  process.exitCode = before;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const PULL = { GITHUB_EVENT_NAME: 'pull_request', PR_AUTHOR: 'someone' };
const GOOD = { ...PULL, PR_TITLE: 'feat(site): a thing', PR_BODY: GOOD_BODY };

describe('on a pull request', () => {
  it('passes a title and body that conform', async () => {
    expect(await runEntry(GOOD)).toBeUndefined();
  });

  it('fails a title that does not conform', async () => {
    expect(await runEntry({ ...GOOD, PR_TITLE: 'a thing' })).toBe(1);
    expect(printed.join('\n')).toContain('[shape]');
  });

  it('fails a body that answers neither question', async () => {
    expect(await runEntry({ ...GOOD, PR_BODY: '' })).toBe(1);
    expect(printed.join('\n').match(/\[body\]/g)).toHaveLength(2);
  });

  it('fails when the title or the body did not arrive', async () => {
    expect(await runEntry({ ...PULL, PR_BODY: GOOD_BODY })).toBe(1);
    expect(await runEntry({ ...PULL, PR_TITLE: 'feat(site): a thing' })).toBe(1);
  });
});

describe('elsewhere', () => {
  it('judges a run by hand, which names no event', async () => {
    expect(await runEntry({ PR_TITLE: 'a thing', PR_BODY: GOOD_BODY })).toBe(1);
  });

  it('has nothing to judge on a push, and says so', async () => {
    expect(await runEntry({ GITHUB_EVENT_NAME: 'push' })).toBeUndefined();
    expect(printed.join('\n')).toContain('no pull request');
  });
});
