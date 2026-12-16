/**
 * What `pnpm preview:fixture` decides (ADR-0165).
 *
 * The command uploads the fixture site, and only that, to a **named preview** of the site Worker so
 * that three things can be read where the local server cannot show them: the `_headers` block on
 * the worker's path, the confinement probe, and the real transfer size of the room. A preview is
 * a public address, so its name is a constant here and never an argument, and the command refuses
 * a name that reads as production. `scripts/preview-fixture.ts` does the work;
 * the decisions are here with no process and no network.
 */

/** The one preview name a fixture preview goes to. Never an argument. */
export const PREVIEW_BRANCH = 'preview-fixture';

/** The branch `deploy:site` publishes from, which no preview may be named after. */
export const PRODUCTION_BRANCH = 'main';

/**
 * Why a name may not take a fixture preview, or `undefined` when it may. Compared as git would
 * see a branch: case-blind, and with a `refs/heads/` prefix or surrounding space ignored,
 * so a spelling cannot slip past.
 */
export function branchRefusal(
  branch: string,
  production: string = PRODUCTION_BRANCH,
): string | undefined {
  const bare = branch
    .trim()
    .replace(/^refs\/heads\//i, '')
    .toLowerCase();
  if (bare === '') return 'the preview branch is empty';
  if (bare === 'main' || bare === 'master' || bare === production.trim().toLowerCase()) {
    return `the preview branch is ${JSON.stringify(bare)}, which is the production branch`;
  }
  return undefined;
}

export interface PreviewArgs {
  /** Serve the confinement probe at the worker's path in place of the worker. */
  readonly probe: boolean;
  /** With `probe`: loosen the worker's policy, so the probe must come back red. */
  readonly control: boolean;
  /** Build and judge, and print the command, without uploading. */
  readonly dryRun: boolean;
  /** Delete the named preview, after it has been read. */
  readonly remove: boolean;
}

export function parsePreviewArgs(argv: readonly string[]): PreviewArgs | string {
  const on = new Set(argv);
  const known = new Set(['--probe', '--control', '--dry-run', '--delete']);
  for (const arg of argv) {
    if (!known.has(arg)) return `unknown argument at position ${String(argv.indexOf(arg) + 1)}`;
  }
  if (on.size !== argv.length) return 'an argument is given twice';
  if (on.has('--control') && !on.has('--probe')) return '--control needs --probe';
  if (on.has('--delete') && argv.length > 1) return '--delete takes no other argument';
  return {
    probe: on.has('--probe'),
    control: on.has('--control'),
    dryRun: on.has('--dry-run'),
    remove: on.has('--delete'),
  };
}
