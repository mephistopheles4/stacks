/**
 * Publishing the Ask the library Worker (docs/commands.md).
 *
 * Owner-run, and the same shape as `deploy.ts`'s upload: main only, the
 * lockfile's `cf` refused unless it matches its pin, and an environment
 * narrowed to `cf`'s own names. It never touches the site; run it before
 * `deploy:site`.
 *
 *   pnpm deploy:ask               deploy the Worker, leaving AI as it is live
 *   pnpm deploy:ask --dry-run     build and check, upload nothing
 *   pnpm deploy:ask --ai-off      deploy with AI off, with no commit
 *   pnpm deploy:ask --ai-on       deploy with AI on, over a switched-off Worker
 *   pnpm deploy:ask --gateway <id>  deploy main against a test gateway, to trip its spend limit
 *   pnpm deploy:ask --any-branch  deliberately publish a branch other than main
 *
 * It builds once, checks what was built, and uploads exactly that with
 * `cf deploy --prebuilt`, so no check reads a different artifact from the one
 * that ships. Which flags clear which refusal is stated beside each, as in
 * `deploy.ts`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from '../packages/cli/src/env.ts';
import {
  bundleLeaks,
  decideAi,
  observabilityProblems,
  overrideEnv,
  parseAskArgs,
  withOverrides,
} from './lib/ask-deploy.ts';
import { readLiveAi } from './lib/ask-live.ts';
import { askRoutes, identityEnv, identityFromProcess } from './lib/deploy-identity.ts';
import { browserstackRootRefusalsOnDisk } from './lib/browserstack-key.ts';
import { deployProblems, GIT_ANSWER_MS } from './lib/checkout.ts';
import { gitOutput } from './lib/git.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { INSTALLED_MANIFEST, pinIn, pinMismatch, uploadEnv, versionIn } from './lib/upload.ts';

const loadedEnvKeys = loadEnv();
const PROJECT = join(REPO_ROOT, 'packages', 'ask');
const OUTPUT = join(PROJECT, '.cloudflare', 'output', 'v1', 'workers', 'default');

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

// The BrowserStack key never rests where the CLI reads it (ADR-0165). No flag clears this.
const keyInRootEnv = browserstackRootRefusalsOnDisk();
if (keyInRootEnv.length > 0) fail(keyInRootEnv.join('\n'));

const parsed = parseAskArgs(process.argv.slice(2));
if ('refusal' in parsed) fail(parsed.refusal);
const flags = parsed;

// Refuses to publish anything but `main`. Cleared by `--any-branch`, and not
// reached under `--dry-run`, which uploads nothing.
if (!flags.dryRun) {
  if (flags.anyBranch) {
    console.log('--any-branch: publishing a branch other than main, deliberately');
  } else {
    const branch = gitOutput(['rev-parse', '--abbrev-ref', 'HEAD'], REPO_ROOT);
    if (branch !== undefined && branch !== 'main') {
      fail(
        `on branch "${branch === 'HEAD' ? 'a detached HEAD' : branch}", not main.\n` +
          '  Merge first, or say so on purpose:\n      pnpm deploy:ask --any-branch',
      );
    }
  }
}

// Refuses unsaved changes to tracked files, or a `main` that is not GitHub's. A dry run says it and
// goes on; `--any-branch` clears the comparison with GitHub's `main`, never the unsaved changes.
// So does `--ai-off`, without asking GitHub: the emergency switch must work while GitHub is down.
const skipComparison = flags.anyBranch || flags.aiOff;
if (!skipComparison) console.log('asking GitHub for its main');
const problems = deployProblems((args) => gitOutput(args, REPO_ROOT, GIT_ANSWER_MS), {
  anyBranch: skipComparison,
});
if (problems.length > 0 && !flags.dryRun) fail(problems.join('\n'));
for (const problem of problems) console.warn(`\n! a deploy would stop here: ${problem}`);

// Who this deploy is (ADR-0238): the Worker's name, and its two routes on SITE_URL's host in the
// zone STACKS_ZONE names. The Ask Worker answers on the site's own host, so without a zone there
// is nothing to deploy it to, and this refuses before `cf` runs; the site alone still deploys to
// workers.dev. No flag clears this, and a dry run reaches it too.
const identity = identityFromProcess();
if ('refusal' in identity) fail(identity.refusal);
const routes = askRoutes(identity);
if ('refusal' in routes) fail(routes.refusal);
console.log(
  `checked: the Worker ${identity.askWorker} answers on ${routes.map((route) => route.pattern).join(' and ')}, on the zone ${identity.zone ?? ''}`,
);

// The upload runs the `cf` the lockfile holds, by its entry point in the root `node_modules`
// under this Node with no shell, and refuses one that is not the pin: no flag clears this.
// G67 holds this file to that one form. See ADR-0235.
const readIfThere = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;
const cfPin = pinIn(readIfThere(join(REPO_ROOT, 'package.json')));
const cfInstalled = versionIn(readIfThere(join(REPO_ROOT, ...INSTALLED_MANIFEST)));
const cfRefusal = pinMismatch(cfInstalled, cfPin);
if (cfRefusal !== undefined) fail(cfRefusal);
console.log(`checked: the installed cf is ${cfInstalled ?? 'missing'}, equal to its pin`);

// The AI switch. A dry run reads nothing live: it uploads nothing, so it cannot
// undo anything. Every other path reads the live value first, and `--ai-off`
// and `--ai-on` say what they want without it.
const env = uploadEnv(process.env, loadedEnvKeys);
const live =
  flags.dryRun || flags.aiOff || flags.aiOn ? 'none' : readLiveAi(env, identity.askWorker);
const decision = decideAi(flags, live);
if (decision.refusal !== undefined) fail(decision.refusal);
if (flags.gateway !== undefined) {
  console.log(
    `--gateway: deploying against ${flags.gateway}; a plain deploy:ask puts the real one back`,
  );
}

// One build, which every check below reads and the upload ships. The two values this deploy
// sets, and the four deploy identity names as checked above, reach `cloudflare.config.ts` as
// environment names, always all of them and in one letter case, whatever the shell held under
// those names: `cf` reads no `.env` of ours.
const buildEnv = withOverrides(env, { ...overrideEnv(decision, flags), ...identityEnv(identity) });
const CF_ENTRY = join(REPO_ROOT, 'node_modules', 'cf', 'bin', 'cf');

/** One `cf` call from `packages/ask`; a failing `cf` stops the run. */
function runCf(args: readonly string[]): void {
  console.log(`\n$ cf ${args.join(' ')}`);
  const run = spawnSync(process.execPath, [CF_ENTRY, ...args], {
    cwd: PROJECT,
    env: buildEnv,
    stdio: 'inherit',
  });
  if (run.status !== 0) fail(`cf ${args.join(' ')} exited ${String(run.status)}`);
}

runCf(['build']);

const builtConfig: unknown = (() => {
  try {
    return JSON.parse(readFileSync(join(OUTPUT, 'worker.config.json'), 'utf8')) as unknown;
  } catch {
    return fail('the build wrote no readable worker.config.json to check');
  }
})();

// ask-the-library C42: every log line kept, so ask:status counts the day and not a sample of it,
// and Cloudflare's own per-request records off. No flag clears this.
const observed = observabilityProblems(builtConfig);
if (observed.length > 0) fail(observed.join('\n'));
console.log('checked: the built Worker logs every request, with invocation logs off');

// ask-the-library C42: the vault path appears nowhere in what would be uploaded. No flag clears
// this; a dry run reaches it too.
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const bundles = new Map(
  files(OUTPUT)
    .filter((path) => /\.(?:js|mjs|map|json)$/.test(path))
    .map((path) => [path.slice(OUTPUT.length + 1), readFileSync(path, 'utf8')] as const),
);
if (![...bundles.keys()].some((name) => /\.m?js$/.test(name))) fail('the build wrote no bundle');
const leaks = bundleLeaks(bundles, [process.env['STACKS_VAULT'] ?? '', REPO_ROOT]);
if (leaks.length > 0) fail(leaks.join('\n'));
console.log(`checked: ${String(bundles.size)} built file(s) hold no vault or checkout path`);

if (flags.dryRun) {
  console.log('\n--dry-run: not uploading.');
  // Not a bare `cf deploy`: only this script reads the live off switch, and a bare deploy would
  // put `ASK_AI_ENABLED: "true"` back.
  console.log('to publish: pnpm deploy:ask');
} else {
  // `--provision=false`: this Worker's bindings need nothing created, so nothing is.
  runCf(['deploy', '--prebuilt', '--provision=false']);
  console.log('\ndeployed the Ask the library Worker');
}
