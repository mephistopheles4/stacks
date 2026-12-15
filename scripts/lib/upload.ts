/**
 * What the deploy checks about its upload before it starts one.
 *
 * `scripts/deploy.ts` runs at import and cannot be driven by a test, so the
 * decisions the upload owes the lockfile live here, where they can. Nothing in
 * this file reads a file or spawns a process; `deploy.ts` reads the two
 * manifests and hands their text over.
 *
 * Two Cloudflare CLIs are named while the move from wrangler to `cf` is under
 * way (STACKS-13): each caller says which one it runs.
 *
 * See [ADR-0116](../../docs/adr/0116-wrangler-is-a-pinned-dev-dependency.md) and
 * `docs/commands.md`, "`pnpm deploy:site` — the upload, and what it refuses".
 */

import { dropBrowserstack } from './browserstack-key.ts';

/** The Cloudflare CLIs an upload may run, each an exact root devDependency. */
export type CloudflareCli = 'wrangler' | 'cf';

/**
 * Why the installed CLI is not the pinned one, or `undefined` when it is.
 *
 * ⚠️ **`pnpm exec` puts `node_modules/.bin` first on the PATH, and
 * `verifyDepsBeforeRun: warn` does not stop a stale install.** Without this
 * refusal a checkout whose `node_modules` predates a bump would upload with the
 * old CLI, or with some other one the PATH happens to offer — and the
 * lockfile's age and trust checks would have covered neither. No flag clears it.
 */
export function pinMismatch(
  installed: string | undefined,
  pinned: string | undefined,
  cli: CloudflareCli = 'wrangler',
): string | undefined {
  if (pinned === undefined) return `package.json does not pin ${cli} as a devDependency`;
  if (installed === undefined) {
    return `${cli} ${pinned} is pinned but node_modules holds none; run \`pnpm install\``;
  }
  if (installed === pinned) return undefined;
  return `node_modules holds ${cli} ${installed} but package.json pins ${pinned}; run \`pnpm install\``;
}

/** Where the installed CLI's manifest sits under the repository root. */
export function installedManifest(cli: CloudflareCli): readonly string[] {
  return ['node_modules', cli, 'package.json'];
}

/** Where the installed wrangler's manifest sits under the repository root. */
export const INSTALLED_MANIFEST: readonly string[] = installedManifest('wrangler');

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
export function pinIn(
  manifest: string | undefined,
  cli: CloudflareCli = 'wrangler',
): string | undefined {
  if (manifest === undefined) return undefined;
  try {
    const parsed = JSON.parse(manifest) as { devDependencies?: Record<string, unknown> };
    const pin = parsed.devDependencies?.[cli];
    return typeof pin === 'string' ? pin : undefined;
  } catch {
    return undefined;
  }
}

/** The names wrangler itself reads, which the upload keeps even from `.env`. */
const WRANGLER_NAMES = /^(?:CLOUDFLARE_|WRANGLER_)/i;

/** The names `cf` reads, which the upload keeps even from `.env`. */
const CF_NAMES = /^(?:CLOUDFLARE_|CF_)/i;

/** Each CLI's usage telemetry, pinned off last so neither the shell nor `.env` turns it on. */
const TELEMETRY_OFF: Readonly<Record<CloudflareCli, Readonly<Record<string, string>>>> = {
  wrangler: { WRANGLER_SEND_METRICS: 'false' },
  // `DO_NOT_TRACK` wins even over a `CF_SEND_TELEMETRY` that turns it on (`cf`'s own docs).
  cf: { CF_SEND_TELEMETRY: 'false', DO_NOT_TRACK: '1' },
};

/**
 * The whole environment the upload's child process gets.
 *
 * `loadEnv` copies `.env` into `process.env`, and the deploy used to hand all of
 * it to every child, so the upload received the Google Books key and the vault
 * path. The upload needs neither. ⚠️ **This covers the inherited environment
 * only**: wrangler loads the repository root's `.env` and `.env.local` itself at
 * start-up, so those keys reach it anyway (accepted by the owner, #459); `cf`
 * loads only its own authentication and context names from a `.env`. It drops
 * every key `loadEnv` set — the names it returned — except the CLI's own
 * (`CLOUDFLARE_*`, and `WRANGLER_*` or `CF_*`), so a credential kept in `.env`
 * still reaches it. The shell's own variables all stay, user-profile ones
 * included, because each CLI finds its login store through them.
 *
 * The CLI's telemetry switch goes in last, so neither the shell nor `.env` can
 * turn its usage telemetry back on for the upload.
 */
export function uploadEnv(
  shell: NodeJS.ProcessEnv,
  loaded: readonly string[],
  cli: CloudflareCli = 'wrangler',
): NodeJS.ProcessEnv {
  const own = cli === 'cf' ? CF_NAMES : WRANGLER_NAMES;
  const forced = TELEMETRY_OFF[cli];
  const forcedNames = new Set(Object.keys(forced));
  const dropped = new Set(loaded.filter((name) => !own.test(name)));
  // Case-insensitive, since Windows environment names are: a `Wrangler_Send_Metrics`
  // left beside the override could be the one the child reads.
  const kept = Object.entries(dropBrowserstack(shell)).filter(
    ([name]) => !dropped.has(name) && !forcedNames.has(name.toUpperCase()),
  );
  return { ...Object.fromEntries(kept), ...forced };
}
