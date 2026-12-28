import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deployProblems, readCheckout, type Git } from './checkout.ts';
import { gitOutput } from './git.ts';

let root: string;
/** The clone under test. */
let here: string;
/** Another clone, standing for a pull request merged from elsewhere. */
let other: string;

const run = (cwd: string, ...args: string[]): void => {
  execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd,
    stdio: 'ignore',
    timeout: 60_000,
  });
};
const commit = (cwd: string, text: string): void => {
  writeFileSync(join(cwd, 'tracked.txt'), text);
  run(cwd, 'add', '-A');
  run(cwd, 'commit', '--quiet', '-m', text);
};
const git: Git = (args) => gitOutput(args, here);
const problems = (anyBranch = false): string[] => deployProblems(git, { anyBranch });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stacks-checkout-'));
  const github = join(root, 'github.git');
  here = join(root, 'here');
  other = join(root, 'other');
  run(root, 'init', '--quiet', '--bare', '--initial-branch=main', github);
  run(root, 'clone', '--quiet', github, other);
  run(other, 'checkout', '--quiet', '-B', 'main');
  commit(other, 'one');
  run(other, 'push', '--quiet', 'origin', 'main');
  run(root, 'clone', '--quiet', github, here);
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
});

describe('deployProblems: a deploy publishes saved work that is on GitHub’s main', () => {
  it('finds nothing in a saved checkout of GitHub’s main', () => {
    expect(problems()).toEqual([]);
    expect(problems(true)).toEqual([]);
    expect(readCheckout(git)).toEqual({
      branch: 'main',
      clean: true,
      trackedClean: true,
      headAtOriginMain: true,
    });
  });

  it.each([
    [
      'changed',
      () => {
        writeFileSync(join(here, 'tracked.txt'), 'edited');
      },
    ],
    [
      'staged',
      () => {
        writeFileSync(join(here, 'new.txt'), 'new');
        run(here, 'add', '-A');
      },
    ],
    [
      'deleted',
      () => {
        rmSync(join(here, 'tracked.txt'));
      },
    ],
  ])('stops on a tracked file %s and not committed, whatever the branch', (_, change) => {
    change();
    for (const anyBranch of [false, true]) {
      expect(problems(anyBranch)).toEqual([expect.stringContaining('not committed')]);
    }
  });

  it('goes on beside a file git does not track, which the Turnstile script does not', () => {
    writeFileSync(join(here, 'stray.txt'), 'stray');
    expect(problems()).toEqual([]);
    expect(readCheckout(git)).toMatchObject({ clean: false, trackedClean: true });

    writeFileSync(join(here, 'tracked.txt'), 'edited');
    expect(problems()).toEqual([expect.stringContaining('not committed')]);
  });

  it('stops on a commit GitHub does not have', () => {
    commit(here, 'unpushed');
    expect(problems()).toEqual([expect.stringContaining('not the main on GitHub')]);
    expect(problems(true)).toEqual([]);
  });

  it('is cleared by its own advice once a commit made here is squash-merged', () => {
    commit(here, 'made on main');
    // The squash merge: the same change on GitHub's main, as another commit.
    commit(other, 'something else first');
    commit(other, 'made on main');
    run(other, 'push', '--quiet', 'origin', 'main');
    expect(() => {
      run(here, 'pull', '--quiet', '--ff-only');
    }).toThrow();
    expect(problems()).toEqual([expect.stringContaining('git reset --keep origin/main')]);

    run(here, 'fetch', '--quiet', 'origin');
    run(here, 'reset', '--quiet', '--keep', 'origin/main');
    expect(problems()).toEqual([]);
  });

  it('stops when GitHub’s main has moved on, though nothing here was fetched since', () => {
    commit(other, 'two');
    run(other, 'push', '--quiet', 'origin', 'main');
    expect(readCheckout(git).headAtOriginMain).toBe(true);
    expect(problems()).toEqual([expect.stringContaining('git pull --ff-only')]);

    run(here, 'pull', '--quiet', '--ff-only');
    expect(problems()).toEqual([]);
  });

  it('stops when GitHub does not answer, whatever an older fetch said', () => {
    run(here, 'remote', 'set-url', 'origin', join(root, 'gone.git'));
    expect(problems()).toEqual([expect.stringMatching(/GitHub did not say[^]*--any-branch/)]);
    expect(problems(true)).toEqual([]);
  });

  it('never takes no answer from git for a yes', () => {
    const silent: Git = () => undefined;
    expect(readCheckout(silent)).toEqual({
      branch: undefined,
      clean: undefined,
      trackedClean: undefined,
      headAtOriginMain: undefined,
    });
    for (const missing of ['HEAD', 'refs/remotes/origin/main']) {
      const partly: Git = (args) =>
        args.join(' ') === `rev-parse ${missing}` ? undefined : git(args);
      expect(readCheckout(partly).headAtOriginMain, missing).toBeUndefined();
      expect(deployProblems(partly, { anyBranch: false }), missing).toEqual([
        expect.stringContaining('GitHub did not say'),
      ]);
    }
    expect(deployProblems(silent, { anyBranch: true })).toEqual([
      expect.stringContaining('git could not say'),
    ]);
    expect(deployProblems(silent, { anyBranch: false })).toHaveLength(2);
  });
});
