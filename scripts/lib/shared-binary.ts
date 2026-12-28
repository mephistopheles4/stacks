/**
 * The one copy of BrowserStack's Local program that every worktree on a computer runs.
 *
 * Windows asks about network connections once per program path, so a copy in each worktree asks
 * again each time. The copy therefore lives in the main checkout.
 *
 * ⚠️ Not in `browserstack-local.ts`: `check-devices.ts` imports that beside the key, and this file
 * reaches `mainCheckout`, which starts git (`key-job.test.ts`).
 */
import { copyFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The command that puts the shared copy in place, from any checkout. */
export const FETCH_SHARED = 'node scripts/check-local-binary.ts --shared';

/** Where the shared copy is, given the main checkout's folder. */
export function sharedBinary(main: string, platform: NodeJS.Platform = process.platform): string {
  const name = platform === 'win32' ? 'BrowserStackLocal.exe' : 'BrowserStackLocal';
  return join(main, 'artifacts', 'browserstack', name);
}

/** Where `check-local-binary.ts` keeps the program (`undefined`: nowhere), or why it refuses. */
export function binaryDestination(
  argv: readonly string[],
  main: string | undefined,
  platform: NodeJS.Platform = process.platform,
): { readonly path: string | undefined } | string {
  const [flag, out, ...rest] = argv;
  if (flag === undefined) return { path: undefined };
  if (flag === '--out' && out !== undefined && rest.length === 0) return { path: out };
  if (flag !== '--shared' || out !== undefined) {
    return 'the one argument is --shared or --out <path>';
  }
  if (platform === 'darwin') {
    return 'on macOS there is no program this can check: BrowserStack signs its list for Linux builds only';
  }
  if (main === undefined) return 'git names no main checkout here; use --out <path>';
  return { path: sharedBinary(main, platform) };
}

/**
 * Keeps a checked program at `to`, in one step, so a bridge starting meanwhile never finds half of
 * one. Windows refuses to replace a program that is running.
 */
export function keepBinary(checked: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true });
  const beside = `${to}.${String(process.pid)}.new`;
  try {
    copyFileSync(checked, beside);
    renameSync(beside, to);
  } finally {
    rmSync(beside, { force: true });
  }
}
