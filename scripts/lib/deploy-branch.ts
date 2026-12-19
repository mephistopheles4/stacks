/**
 * The branch guard's decision, apart from the script that acts on it.
 *
 * `scripts/deploy.ts` publishes only `main`, because every worktree shares one
 * `.env` and the command looks the same from each. This module decides; the
 * script prints the line or fails with the message. G17 (`deploy-branch`)
 * calls it directly for each flag and branch shape, and starts the whole script
 * only to see the decision wired in (STACKS-34, after grimoire's GRIM-493).
 */

export type BranchDecision =
  /** `--dry-run` or `--check-only`: nothing is uploaded, so git is not read. */
  | { readonly kind: 'skip' }
  /** `--any-branch`, said on purpose; `line` is what the run prints. */
  | { readonly kind: 'override'; readonly line: string }
  /** `main`, or no checkout to read at all (a tarball, say). */
  | { readonly kind: 'pass' }
  | { readonly kind: 'refuse'; readonly message: string };

/** The deploy's flags, each read by the script as one whole argv entry (G45). */
export interface BranchFlags {
  readonly dryRun: boolean;
  readonly checkOnly: boolean;
  readonly anyBranch: boolean;
  readonly stopAfterRecord: boolean;
}

/**
 * `readBranch` is called only when the answer depends on it, and answers
 * `undefined` outside a checkout.
 */
export function branchDecision(
  flags: BranchFlags,
  readBranch: () => string | undefined,
  siteUrl: string | undefined,
): BranchDecision {
  if (flags.checkOnly || flags.dryRun) return { kind: 'skip' };
  if (flags.anyBranch) {
    // A control must not lie: beside the stop, this run publishes nothing.
    return {
      kind: 'override',
      line: flags.stopAfterRecord
        ? '--any-branch: past the branch guard; --stop-after-record ends this run before it publishes'
        : '--any-branch: publishing a branch other than main, deliberately',
    };
  }
  const branch = readBranch();
  if (branch === undefined || branch === 'main') return { kind: 'pass' };
  return {
    kind: 'refuse',
    message:
      `on branch "${branch === 'HEAD' ? 'a detached HEAD' : branch}", not main.\n` +
      `  This publishes to ${siteUrl ?? 'the live site'}, and every worktree\n` +
      '  shares one .env — so this command looks the same from every checkout you have open.\n\n' +
      '  Merge first, or say so on purpose:\n' +
      '      pnpm deploy:site --any-branch',
  };
}
