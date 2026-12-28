/**
 * `pnpm preview:fixture` — the fixture site on a named preview of the site Worker (ADR-0165).
 *
 *     pnpm preview:fixture                    the room, as built, for the real `_headers`, size and Safari rows
 *     pnpm preview:fixture --probe            the confinement probe at the worker's path; open `/probe.html`:
 *                                             green is eval reached, and fetch, worker and importScripts blocked
 *     pnpm preview:fixture --probe --control  the same with the worker's policy loosened: must come back red
 *     pnpm preview:fixture --dry-run          build and judge, print the command, upload nothing
 *     pnpm preview:fixture --delete           delete the named preview
 *
 * It builds the 50-book fixture vault into a scratch `dist/` of its own, runs G20's rules and the
 * fixture-marker check on it, and uploads **only that folder**, never `packages/site/dist`, never a
 * real vault. The preview's name is a constant (`PREVIEW_BRANCH`) and the command refuses one that
 * reads as production. A preview is a public address: read it, then `--delete`.
 *
 * The upload runs the `cf` the lockfile holds, by its entry point in the root `node_modules`
 * under this Node with no shell (G67), refuses one that is not the pin, and gives `cf` an environment without any `.env` key or BrowserStack variable
 * (`uploadEnv`). It is the owner's to run. See `docs/commands.md`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from '../packages/cli/src/env.ts';
import { withOverrides } from './lib/ask-deploy.ts';
import { browserstackRootRefusalsOnDisk } from './lib/browserstack-key.ts';
import { writeProbe } from './lib/confinement-probe.ts';
import { identityEnv, identityFromProcess, siteRoutes } from './lib/deploy-identity.ts';
import { buildFixtureDist, judgeFixtureDist, runScratch } from './lib/fixture-dist.ts';
import { branchRefusal, parsePreviewArgs, PREVIEW_BRANCH } from './lib/preview-fixture.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { INSTALLED_MANIFEST, pinIn, pinMismatch, uploadEnv, versionIn } from './lib/upload.ts';

const loadedEnvKeys = loadEnv();

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

// The BrowserStack key never rests where the Cloudflare CLI reads it (ADR-0165). No flag clears this.
const keyInRootEnv = browserstackRootRefusalsOnDisk();
if (keyInRootEnv.length > 0) fail(keyInRootEnv.join('\n'));

const args = parsePreviewArgs(process.argv.slice(2));
if (typeof args === 'string') fail(args);

// The branch is a constant and is checked here, where it is used: no flag clears this.
const branchProblem = branchRefusal(PREVIEW_BRANCH);
if (branchProblem !== undefined) fail(branchProblem);

// The site Worker this previews, and the route its config carries, from the four deploy identity
// names (ADR-0238), checked before `cf` runs and handed to it as checked: `cf` reads no `.env` of
// ours, and a preview evaluates the same config a deploy does. No flag clears this.
const identity = identityFromProcess();
if ('refusal' in identity) fail(identity.refusal);
const siteRouting = siteRoutes(identity);
if ('refusal' in siteRouting) fail(siteRouting.refusal);
const SITE_WORKER = identity.siteWorker;

// The lockfile's `cf`, never another off the PATH (ADR-0235). No flag clears this.
const readIfThere = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;
const cfPin = pinIn(readIfThere(join(REPO_ROOT, 'package.json')));
const cfInstalled = versionIn(readIfThere(join(REPO_ROOT, ...INSTALLED_MANIFEST)));
const cfRefusal = pinMismatch(cfInstalled, cfPin);
if (cfRefusal !== undefined) fail(cfRefusal);

// `cf` reads the site Worker's `cloudflare.config.ts` from the folder it runs in.
const SITE_PACKAGE = join(REPO_ROOT, 'packages', 'site');
const env = withOverrides(uploadEnv(process.env, loadedEnvKeys), identityEnv(identity));
const CF_ENTRY = join(REPO_ROOT, 'node_modules', 'cf', 'bin', 'cf');

/** One `cf` call from the site package, each argument passed as one; a failing `cf` stops the run. */
function runCf(args: readonly string[]): void {
  console.log(`\n$ cf ${args.join(' ')}`);
  const run = spawnSync(process.execPath, [CF_ENTRY, ...args], {
    cwd: SITE_PACKAGE,
    env,
    stdio: 'inherit',
  });
  if (run.status !== 0) fail(`cf ${args.join(' ')} exited ${String(run.status)}`);
}

if (args.remove) {
  // The one named preview and nothing else: a name, never a list read back and acted on.
  runCf(['previews', 'delete', PREVIEW_BRANCH, '--worker', SITE_WORKER, '--force']);
  console.log(`deleted the preview ${PREVIEW_BRANCH} of ${SITE_WORKER}`);
  process.exit(0);
}
const scratchRun = runScratch('preview');
const scratch = scratchRun.dist;
// A dry run leaves its folder to be looked at; any other run removes it on exit.
if (!args.dryRun) process.on('exit', scratchRun.remove);
buildFixtureDist(scratch);
const judged = await judgeFixtureDist(scratch);
for (const line of judged.lines) console.log(line);
if (!judged.ok) fail('the fixture build is not uploadable; nothing is uploaded');

// The probe goes in after G20 has passed on the folder, and into this scratch copy alone.
if (args.probe) {
  writeProbe(scratch, args.control);
  console.log(
    args.control
      ? 'the probe is at the worker path with the worker policy loosened: it must come back red'
      : 'the probe is at the worker path, under the worker policy: on /probe.html, green is eval reached, and fetch, worker and importScripts blocked',
  );
}

if (args.dryRun) {
  console.log(`\n--dry-run: not uploading. ${scratch} is ready.`);
  console.log(`checked: the installed cf is ${cfInstalled ?? 'missing'}, equal to its pin`);
  const route = siteRouting[0];
  console.log(
    `checked: a preview of the Worker ${SITE_WORKER}, whose config carries ${route === undefined ? 'no route (workers.dev)' : `the route ${route.pattern} on the zone ${route.zone}`}`,
  );
  const switches = [args.probe ? ' --probe' : '', args.control ? ' --control' : ''].join('');
  // Not the bare `cf previews deploy`: only this command builds the fixture and judges it first,
  // and keeps a BrowserStack key in the shell away from the upload.
  console.log(`to publish: pnpm preview:fixture${switches}`);
  process.exit(0);
}

// The upload, and the last refusal in the file: a failing `cf` stops the run here.
runCf(['previews', 'deploy', scratch, '--preview-name', PREVIEW_BRANCH]);
console.log(
  '\nuploaded to a preview. Read it, then `pnpm preview:fixture --delete`: a preview is a public address.',
);
