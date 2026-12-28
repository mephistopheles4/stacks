/**
 * What the deploy checks about its upload before it starts one.
 *
 * `scripts/deploy.ts` runs at import and cannot be driven by a test, so the
 * decisions the upload owes the lockfile live here, where they can. Nothing in
 * this file reads a file or spawns a process; `deploy.ts` reads the two
 * manifests and hands their text over.
 *
 * The Cloudflare CLI is `cf`, an exact root devDependency (STACKS-13).
 *
 * See [ADR-0235](../../docs/adr/0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md) and
 * `docs/commands.md`, "`pnpm deploy:site` — the upload, and what it refuses".
 */

import { dropBrowserstack } from './browserstack-key.ts';

/** The Cloudflare CLI an upload runs, an exact root devDependency. */
const CLI = 'cf';

/**
 * Why the installed CLI is not the pinned one, or `undefined` when it is.
 *
 * ⚠️ **`verifyDepsBeforeRun: warn` does not stop a stale install.** The
 * scripts run the CLI by its path in the root `node_modules`, so without this
 * refusal a checkout whose `node_modules` predates a bump would upload with the
 * old CLI, which the lockfile's age and trust checks never covered. No flag
 * clears it.
 */
export function pinMismatch(
  installed: string | undefined,
  pinned: string | undefined,
): string | undefined {
  if (pinned === undefined) return `package.json does not pin ${CLI} as a devDependency`;
  if (installed === undefined) {
    return `${CLI} ${pinned} is pinned but node_modules holds none; run \`pnpm install\``;
  }
  if (installed === pinned) return undefined;
  return `node_modules holds ${CLI} ${installed} but package.json pins ${pinned}; run \`pnpm install\``;
}

/** Where the installed CLI's manifest sits under the repository root. */
export const INSTALLED_MANIFEST: readonly string[] = ['node_modules', CLI, 'package.json'];

/** The `version` of a `package.json`'s text, or `undefined` if it has none. */
export function versionIn(manifest: string | undefined): string | undefined {
  if (manifest === undefined) return undefined;
  try {
    const parsed = JSON.parse(manifest) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : undefined;
  } catch {
    return undefined;
  }
}

/** What a root `package.json`'s text pins the CLI to, or `undefined` if nothing. */
export function pinIn(manifest: string | undefined): string | undefined {
  if (manifest === undefined) return undefined;
  try {
    const parsed = JSON.parse(manifest) as { devDependencies?: Record<string, unknown> };
    const pin = parsed.devDependencies?.[CLI];
    return typeof pin === 'string' ? pin : undefined;
  } catch {
    return undefined;
  }
}

/** The names `cf` reads, which the upload keeps even from `.env`. */
const CF_NAMES = /^(?:CLOUDFLARE_|CF_)/i;

/**
 * Values pinned last, so neither the shell nor `.env` changes them.
 *
 * `cf`'s usage telemetry, off: `DO_NOT_TRACK` wins even over a `CF_SEND_TELEMETRY` that turns it
 * on (`cf`'s own docs). And its delegation, off: `cf` 1.0.0's bin hands the run to whichever `cf`
 * the working folder resolves (a `packages/<pkg>/node_modules/cf` first) unless `CF_DELEGATION`
 * is set to anything non-empty (`dist/delegate-*.mjs`), so without it the pin check, which reads
 * the root copy, would not be the copy that runs.
 */
const FORCED: Readonly<Record<string, string>> = {
  CF_SEND_TELEMETRY: 'false',
  DO_NOT_TRACK: '1',
  CF_DELEGATION: '1',
};

/**
 * The whole environment the upload's child process gets.
 *
 * `loadEnv` copies `.env` into `process.env`, and the deploy used to hand all of
 * it to every child, so the upload received the Google Books key and the vault
 * path. The upload needs neither. `cf` loads only its own authentication and
 * context names from a `.env` in its working directory. This drops every key
 * `loadEnv` set — the names it returned — except `cf`'s own (`CLOUDFLARE_*` and
 * `CF_*`), so a credential kept in `.env` still reaches it. The shell's own
 * variables all stay, user-profile ones included, because `cf` finds its login
 * store through them.
 *
 * The forced values go in last, so neither the shell nor `.env` can turn `cf`'s
 * usage telemetry back on, or its delegation, for the upload.
 */
export function uploadEnv(shell: NodeJS.ProcessEnv, loaded: readonly string[]): NodeJS.ProcessEnv {
  const forcedNames = new Set(Object.keys(FORCED));
  const dropped = new Set(loaded.filter((name) => !CF_NAMES.test(name)));
  // Case-insensitive, since Windows environment names are: a `Cf_Send_Telemetry`
  // left beside the override could be the one the child reads.
  const kept = Object.entries(dropBrowserstack(shell)).filter(
    ([name]) => !dropped.has(name) && !forcedNames.has(name.toUpperCase()),
  );
  return { ...Object.fromEntries(kept), ...FORCED };
}
