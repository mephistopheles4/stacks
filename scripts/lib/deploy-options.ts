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
  const known: ReadonlySet<string> = new Set(DEPLOY_OPTIONS);
  const unknown = argv.filter((arg) => !known.has(arg));
  if (unknown.length === 0) return undefined;
  return (
    `deploy:site does not know ${unknown.map((arg) => `"${arg}"`).join(', ')}, so nothing ran.\n` +
    `Its options are ${DEPLOY_OPTIONS.join(', ')}.`
  );
}
