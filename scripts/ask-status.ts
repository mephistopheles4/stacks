/**
 * Daily totals for the Ask the library Worker
 * (docs/spec/ask-the-library/02-design-patterns.md): for each completed UTC day still in
 * Workers Logs, the questions, outcomes, Neurons, limit refusals and how many visitor-days
 * reached each question number. Counts only; the Worker logs no question, answer, address
 * or key, so there is nothing else to read.
 *
 *   pnpm ask:status            print each day still whole in the logs
 *   pnpm ask:status --record   also write each one to .trend/local/, for pnpm trend:sync
 *   --day YYYY-MM-DD           read that one day alone, so a partial day is never recorded
 *
 * ⚠️ **Pass `--record` only after the owner's first check has passed (docs/commands.md).**
 * The replies are read against Cloudflare's documented shape, corrected by the first
 * deployed day's replies (#548), and refused on any other difference; a sampled outcome
 * count prints as sampled and is recorded as it came (decision 413, not yet the owner's). A
 * record is imported once and never corrected. A wrong one is undone by deleting its file
 * and running `pnpm trend:sync --rebuild`, and can be written again only while its logs are
 * kept.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv } from '../packages/cli/src/env.ts';
import {
  Refused,
  daysToRead,
  checkoutIsLinked,
  parseArgs,
  queryBody,
  runDays,
  type QueryName,
} from './lib/ask-status.ts';
import { browserstackRootRefusalsOnDisk } from './lib/browserstack-key.ts';
import { identityFromProcess } from './lib/deploy-identity.ts';
import { renderAskDay } from './lib/metrics.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { INSTALLED_MANIFEST, pinIn, pinMismatch, uploadEnv, versionIn } from './lib/upload.ts';

/** Ends the run with a message written here, never one quoting a reply or a token. */
function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

const keyInRootEnv = browserstackRootRefusalsOnDisk();
if (keyInRootEnv.length > 0) fail(keyInRootEnv.join('\n'));

const parsed = parseArgs(process.argv.slice(2), daysToRead(Date.now()));
if ('error' in parsed) fail(parsed.error);
const { record, days } = parsed;

const loaded = loadEnv();
// The Worker whose logs are read: STACKS_ASK_WORKER, else stacks-ask (ADR-0238).
const found = identityFromProcess();
if ('refusal' in found) fail(found.refusal);
// Narrowed once, here, so the functions below see a checked identity.
const identity = found;
const account = process.env['CLOUDFLARE_ACCOUNT_ID'];
if (account === undefined || !/^[0-9a-f]{32}$/.test(account)) {
  fail('CLOUDFLARE_ACCOUNT_ID is not set in .env (pnpm exec cf auth whoami prints it)');
}

const store = join(REPO_ROOT, '.trend', 'local');
if (record) {
  const git = (flag: string) =>
    spawnSync('git', ['rev-parse', '--path-format=absolute', flag], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).stdout.trim();
  const linked = checkoutIsLinked(git);
  if (linked === undefined) fail('git could not say which checkout this is');
  if (linked) {
    fail(
      'this is a linked worktree, and its .trend/ goes with it. Run --record from the main checkout.',
    );
  }
}

/**
 * The telemetry query needs an observability read. `ASK_STATUS_TOKEN` in `.env`, an API token
 * with Account > Workers > Metadata Read-only, comes first when it is set (measured 2026-11-06:
 * every query 200). Otherwise the query goes through the owner's `cf` login (STACKS-13, the
 * owner's choice): `cf o11y telemetry query` posts the same body to the same endpoint.
 */
const TOKEN = /^[A-Za-z0-9_.-]{20,}$/;
const ownToken = process.env['ASK_STATUS_TOKEN'] ?? '';
// A stray character would make fetch refuse the header with a message that quotes it.
if (ownToken !== '' && !TOKEN.test(ownToken)) {
  fail('ASK_STATUS_TOKEN is not an API token (letters, digits, _ . -)');
}
const usingLogin = ownToken === '';

// The lockfile's `cf`, never another off the PATH (ADR-0235). No flag clears this.
const readIfThere = (file: string): string | undefined =>
  existsSync(file) ? readFileSync(file, 'utf8') : undefined;
if (usingLogin) {
  const refusal = pinMismatch(
    versionIn(readIfThere(join(REPO_ROOT, ...INSTALLED_MANIFEST))),
    pinIn(readIfThere(join(REPO_ROOT, 'package.json'))),
  );
  if (refusal !== undefined) fail(refusal);
}

/**
 * `cf`'s answer as the API's envelope: passed through when it is one, wrapped when `cf` printed
 * the result alone. Anything else is left for the parser to refuse.
 */
function asEnvelope(parsed: unknown): unknown {
  if (typeof parsed === 'object' && parsed !== null && 'success' in parsed) return parsed;
  return { success: true, errors: [], messages: [], result: parsed };
}

/** One query through the `cf` login: `cf`'s own entry point under this Node, so no shell reads the body. */
function askThroughLogin(name: QueryName, dayStart: number): unknown {
  const run = spawnSync(
    process.execPath,
    [
      join(REPO_ROOT, 'node_modules', 'cf', 'bin', 'cf'),
      'o11y',
      'telemetry',
      'query',
      '--body',
      JSON.stringify(queryBody(name, dayStart, identity.askWorker)),
    ],
    {
      // `packages/ask`: `cf` reads credentials from a `.env` in the folder it runs in, and the
      // root's holds other keys. Of what `.env` added, `uploadEnv` passes on only `cf`'s own names.
      cwd: join(REPO_ROOT, 'packages', 'ask'),
      encoding: 'utf8',
      env: uploadEnv(process.env, loaded),
      timeout: 60_000,
    },
  );
  // The exit status only: `cf`'s output is never printed (ask-the-library C43).
  if (run.status !== 0) throw new Refused(name, run.status ?? 'unreachable');
  try {
    return asEnvelope(JSON.parse(run.stdout) as unknown);
  } catch {
    throw new Refused(name, 'not JSON');
  }
}

/**
 * One telemetry query for one day, parsed. Every way it can fail, unreachable, refused or not
 * JSON, becomes a `Refused` in fixed words, so no reply text reaches the terminal
 * (ask-the-library C43).
 */
async function ask(name: QueryName, dayStart: number): Promise<unknown> {
  if (usingLogin) return askThroughLogin(name, dayStart);
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${account ?? ''}/workers/observability/telemetry/query`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${ownToken}` },
        body: JSON.stringify(queryBody(name, dayStart, identity.askWorker)),
        signal: AbortSignal.timeout(30_000),
      },
    );
  } catch {
    // A fetch error can carry the URL or a header in its message: fixed words only.
    throw new Refused(name, 'unreachable');
  }
  // The status only: a reply body is never printed.
  if (!response.ok) throw new Refused(name, response.status);
  try {
    return (await response.json()) as unknown;
  } catch {
    // A JSON parse error quotes the start of the body.
    throw new Refused(name, 'not JSON');
  }
}

console.log(
  `Ask the library, ${String(days.length)} completed UTC day(s) still whole in Workers Logs${record ? ', recording' : ''}`,
);
const refused = await runDays({
  days,
  record,
  reply: ask,
  onDisk: (file) => existsSync(join(store, file)),
  write: (file, text) => {
    mkdirSync(store, { recursive: true });
    writeFileSync(join(store, file), text, 'utf8');
  },
  render: renderAskDay,
  print: (line) => {
    console.log(line);
  },
});
if (refused > 0) {
  console.log(
    '\nA refused day is read again by the next run while its logs are kept. In the dashboard:',
  );
  console.log(`  Workers & Pages > ${identity.askWorker} > Logs > Query Builder, group by outcome`);
  if (usingLogin) {
    console.log('');
    console.log(
      'If the cf login lacks a Workers Observability scope, that is what a refusal looks like.',
    );
    console.log(
      'Set ASK_STATUS_TOKEN in .env to an API token with Account > Workers > Metadata Read-only.',
    );
  }
  process.exit(1);
}
if (record) console.log('\nRun pnpm trend:sync to load the records into the store.');
