/**
 * What git says about this checkout, for the scripts that change something live: `deploy:site`,
 * `deploy:ask` and `turnstile`. They read it here, so "clean" and "at GitHub's main" mean one
 * thing in all three.
 */

/** How long a deploy waits for one answer from git, its fetch from GitHub included. */
export const GIT_ANSWER_MS = 60_000;

/** Asks git one question; `undefined` when git gave no answer (`gitOutput`). */
export type Git = (args: readonly string[]) => string | undefined;

/** `undefined` in any field means git could not say, and no caller may read that as fine. */
export interface Checkout {
  readonly branch: string | undefined;
  /** No change at all, files git does not track included. */
  readonly clean: boolean | undefined;
  /** No change to a file git tracks. */
  readonly trackedClean: boolean | undefined;
  /** HEAD is the commit `refs/remotes/origin/main` names, as of the last fetch. */
  readonly headAtOriginMain: boolean | undefined;
}

export function readCheckout(git: Git): Checkout {
  const head = git(['rev-parse', 'HEAD']);
  const origin = git(['rev-parse', 'refs/remotes/origin/main']);
  const status = git(['status', '--porcelain']);
  return {
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    clean: status === undefined ? undefined : status === '',
    trackedClean: status?.split('\n').every((line) => line === '' || line.startsWith('??')),
    headAtOriginMain: head === undefined || origin === undefined ? undefined : head === origin,
  };
}

/**
 * Why a deploy from here would publish work that is not on GitHub's `main`, each with what to do
 * next; empty when it would not. It fetches `main` first, so a checkout that is merely out of date
 * is found too. `anyBranch` says the commit is not `main` on purpose, so only unsaved changes count.
 */
export function deployProblems(git: Git, options: { readonly anyBranch: boolean }): string[] {
  const fetched = options.anyBranch
    ? ''
    : git([
        'fetch',
        '--no-tags',
        '--refmap=',
        'origin',
        '+refs/heads/main:refs/remotes/origin/main',
      ]);
  const checkout = readCheckout(git);
  const problems: string[] = [];
  if (checkout.trackedClean === undefined) {
    problems.push(
      'git could not say whether the files here are committed.\n' +
        '  Deploy from a git checkout, with git on the PATH.',
    );
  } else if (!checkout.trackedClean) {
    problems.push(
      'files here have changes that are not committed, and a deploy would publish them.\n' +
        '  See them with `git status`. Commit and merge them, set them aside with\n' +
        '  `git stash`, or undo them, then deploy again.',
    );
  }
  if (options.anyBranch) return problems;
  if (fetched === undefined || checkout.headAtOriginMain === undefined) {
    problems.push(
      'GitHub did not say what its main is, so this cannot tell whether main here is the same.\n' +
        '  Check the connection with `git fetch origin main`, then deploy again. If GitHub is down\n' +
        '  and you know this is its main, `--any-branch` deploys without the comparison.',
    );
  } else if (!checkout.headAtOriginMain) {
    problems.push(
      'main here is not the main on GitHub.\n' +
        '  Run `git pull --ff-only`, then deploy again. If the pull is refused or changes\n' +
        '  nothing, main here holds commits GitHub does not: merge them through a pull request.\n' +
        '  Once they are merged, `git fetch origin` and `git reset --keep origin/main` put main\n' +
        '  back in step, dropping the local copies of those commits.',
    );
  }
  return problems;
}
