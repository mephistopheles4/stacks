import { unknownOptionRefusal } from './options.ts';

/** Every option `pnpm deploy:site` reads. G45 (`deploy-flags`) holds it to the script and the docs. */
export const DEPLOY_OPTIONS = [
  '--dry-run',
  '--check-only',
  '--stop-after-record',
  '--any-branch',
] as const;

/**
 * Why the deploy will not run with these arguments, or `undefined` when it knows them all. A
 * mistyped `--dry-run` must stop the run: ignored, it would be a deploy nobody asked for.
 */
export function optionRefusal(argv: readonly string[]): string | undefined {
  return unknownOptionRefusal('deploy:site', { flags: DEPLOY_OPTIONS }, argv);
}
