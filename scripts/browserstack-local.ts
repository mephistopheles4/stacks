/**
 * The BrowserStack Local launcher: the fixture site through one tunnel port, for the device
 * matrix (ADR-0165). A session may start it without asking, and stops it when done (ADR-0283).
 * **Not a `pnpm` script and not a gate**: it needs the owner's BrowserStack account and a
 * downloaded binary.
 *
 *     pnpm exec tsx scripts/browserstack-local.ts --key-file [--binary <path>] [--port 8766]
 *     pnpm exec tsx scripts/browserstack-local.ts --stop
 *
 *     --binary <path>   BrowserStack's program; without it, the one in the main checkout, as
 *                       `node scripts/check-local-binary.ts --shared` checked and kept it
 *     --key-file        read the user and key from ~/.config/browserstack.env; without it they come
 *                       from BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY in this environment
 *     --port <number>   the one port the tunnel carries (8766)
 *     --stop            stop the bridge this checkout started, and wait until it has
 *
 * It refuses to run while a root `.env` names a `BROWSERSTACK_` variable, builds the 50-book
 * fixture site into a scratch folder of its own, judges it (G20's rules and the fixture marker),
 * serves only that folder on 127.0.0.1, and starts the binary with `--only` naming that one port.
 * The key reaches the binary through a temp `--config-file` deleted on exit, and is never printed.
 * `--stop` or Ctrl-C stops it, and it stops itself after an hour. See `docs/commands.md`.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { mainCheckout } from '../packages/cli/src/env.ts';
import { dropBrowserstack, browserstackRootRefusalsOnDisk } from './lib/browserstack-key.ts';
import {
  makeLogFolder,
  parseLauncherArgs,
  readKey,
  readKeyFile,
  requestStop,
  runTunnel,
  scrubLogFile,
  stopReason,
  sweepStaleConfigs,
  sweepStaleLogs,
  tunnelIsUp,
  writeConfigFile,
  type Tunnel,
} from './lib/browserstack-local.ts';
import { scrub } from './lib/browserstack-driver.ts';
import {
  buildFixtureDist,
  judgeFixtureDist,
  runScratch,
  SCRATCH_ROOT,
} from './lib/fixture-dist.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { serveDist } from './lib/serve-dist.ts';
import { FETCH_SHARED, sharedBinary } from './lib/shared-binary.ts';

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

const logDir = join(SCRATCH_ROOT, 'launcher');
const stopFile = join(logDir, 'stop');

if (process.argv.slice(2).join(' ') === '--stop') {
  if (!(await requestStop(stopFile))) {
    fail('no bridge of this checkout answered; one still building will stop before it opens');
  }
  console.log('the bridge is stopped');
  process.exit(0);
}

// No flag clears this (ADR-0165).
const keyInRootEnv = browserstackRootRefusalsOnDisk();
if (keyInRootEnv.length > 0) fail(keyInRootEnv.join('\n'));

const args = parseLauncherArgs(process.argv.slice(2));
if (typeof args === 'string') fail(args);
const key = args.keyFile
  ? readKeyFile()
  : readKey({
      BROWSERSTACK_USERNAME: process.env['BROWSERSTACK_USERNAME'],
      BROWSERSTACK_ACCESS_KEY: process.env['BROWSERSTACK_ACCESS_KEY'],
    });
if (typeof key === 'string') fail(key);
const program = args.binary ?? sharedBinary(mainCheckout() ?? REPO_ROOT);
if (!existsSync(program)) {
  fail(
    args.binary === undefined
      ? `BrowserStack's program is not at ${program}. Put it there with: ${FETCH_SHARED}`
      : 'the --binary path does not exist',
  );
}

// A run that was killed outright could not clear up after itself.
const swept = sweepStaleConfigs() + sweepStaleLogs();
if (swept > 0) console.log(`removed ${String(swept)} folder(s) an earlier run left behind`);

// A request left from before this run is not for it; one made from here on is.
mkdirSync(logDir, { recursive: true });
rmSync(stopFile, { force: true });

const run = runScratch('launcher');
const scratch = run.dist;
process.on('exit', run.remove);
buildFixtureDist(scratch);
const judged = await judgeFixtureDist(scratch);
for (const line of judged.lines) console.log(line);
if (!judged.ok) fail('the fixture build is not servable; nothing is served');

if (existsSync(stopFile)) {
  rmSync(stopFile);
  console.log('asked to stop while building; nothing was opened');
  process.exit(0);
}

// Only the scratch folder, on loopback, on the tunnel's one port.
const { server, origin } = await serveDist({
  root: scratch,
  port: args.port,
  headers: { 'Cache-Control': 'no-store' },
});
console.log(`serving the fixture build on ${origin}`);
// `localhost` may resolve to ::1: serve the same folder there, so another server on that address
// fails this run instead of answering the tunnel. A machine without IPv6 loopback is fine.
const v6 = await serveDist({
  root: scratch,
  port: args.port,
  host: '::1',
  headers: { 'Cache-Control': 'no-store' },
}).catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') return undefined;
  throw error;
});

// The program writes this log itself, unscrubbed, so it stays out of the checkout, where a session
// could read it, until the run ends and a scrubbed copy is kept.
const rawLogDir = makeLogFolder();
const logFile = join(rawLogDir, 'tunnel.log');
const keptLog = join(logDir, 'tunnel.log');
rmSync(keptLog, { force: true });
const keepScrubbedLog = (): void => {
  if (existsSync(logFile)) {
    scrubLogFile(logFile, key);
    copyFileSync(logFile, keptLog);
  }
  rmSync(rawLogDir, { recursive: true, force: true });
};
// A hard exit skips the `finally` below; an `exit` listener still runs.
process.on('exit', keepScrubbedLog);

let stopTunnel: (() => void) | undefined;
const stop = (): void => {
  stopTunnel?.();
  server.close();
  v6?.server.close();
};
const startedAt = Date.now();
let up = false;
let stopped = false;
const watch = setInterval(() => {
  // The program says it is ready in its log and not on its output.
  if (!up && existsSync(logFile) && tunnelIsUp(readFileSync(logFile, 'utf8'))) {
    up = true;
    console.log(`the bridge is up: open http://bs-local.com:${String(args.port)}/ on the phone`);
  }
  const reason = stopReason(existsSync(stopFile), Date.now() - startedAt);
  if (reason === undefined) return;
  console.log(`stopping: ${reason}`);
  stopped = true;
  clearInterval(watch);
  stop();
}, 500);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) process.on(signal, stop);

try {
  const code = await runTunnel(
    key,
    { binary: program, port: args.port },
    logFile,
    {
      writeConfig: writeConfigFile,
      start: (binary, binaryArguments): Tunnel => {
        // No shell, an argument list, and an environment without any BrowserStack variable.
        const child = spawn(binary, [...binaryArguments], {
          env: dropBrowserstack(process.env),
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const exited = new Promise<number | null>((resolve, reject) => {
          child.on('error', (error) => {
            reject(new Error(scrub(error.message, [key.accessKey, key.username])));
          });
          child.on('exit', (exitCode) => {
            resolve(exitCode);
          });
        });
        return {
          onLine: (listener) => {
            for (const stream of [child.stdout, child.stderr]) {
              createInterface({ input: stream }).on('line', listener);
            }
          },
          exited,
          stop: () => {
            child.kill();
          },
        };
      },
      print: (line) => {
        console.log(line);
      },
    },
    (handle) => {
      stopTunnel = handle;
    },
  );
  console.log(`the tunnel ended (exit ${String(code)})`);
  // A stopped program reports a failure; being stopped on request is not one.
  process.exitCode = stopped ? 0 : code;
} finally {
  clearInterval(watch);
  keepScrubbedLog();
  server.close();
  v6?.server.close();
  // Last: `--stop` reads its absence as "stopped".
  rmSync(stopFile, { force: true });
}
