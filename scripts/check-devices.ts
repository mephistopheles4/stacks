/**
 * The three-device check (#618): does the fixture build boot, pick a book up and keep its WebGL
 * context on a real Pixel, a real iPhone and Chrome on Windows? It replaces the local smoke gate.
 *
 *     pnpm check:devices --dist <fixture dist> --out <screenshot folder> --binary <path>
 *         [--key-file] [--port 8766]
 *
 *     --dist <dir>      the fixture build to serve, already judged by `scripts/build-device-fixture.ts`
 *     --out <dir>       where the seven screenshots go: pixel.png, iphone.png, desktop.png, and
 *                       -scriptorium.png and -scriptorium-clickables.png for each phone
 *     --binary <path>   the BrowserStack Local binary; `scripts/check-local-binary.ts --out <path>`
 *                       fetches the Linux one and checks who signed for it
 *     --key-file        read the user and key from ~/.config/browserstack.env, for your own runs;
 *                       without it they come from BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY
 *     --port <number>   the one port the tunnel carries (8766)
 *
 * Each device opens the build at `/`, and a phone then opens it again at `/?room=scriptorium`, and
 * at that address with `&clickables`, each in a session of its own. The devices run in parallel, through BrowserStack Local. A visit waits for
 * the room to finish loading and fails unless it is the one that address asks for, waits for the
 * shelf to report ready, taps a book and waits for the shelf to name it held with the address
 * unchanged, holds it (60 seconds on the Pixel, 10 on the others), fails if the shelf fell back to
 * painted shadows (a lost context), reads the session's console-error count and saves one
 * screenshot. The visit with `&clickables` first drags the globe with one finger, and fails unless the
 * globe turned and the room stood still. A phone's first visit then puts that book back, opens the one with the longest Thoughts
 * and swipes its page with one finger, and fails unless the page scrolled (`lib/ios-swipe.ts`).
 * Every wait before the swipe is on a shelf state flag with a 60-second ceiling, and a room still
 * loading gets up to three of them; the hold and the swipe's settling are measured with a clock.
 *
 * **It runs in CI after merge only**, in the key-holding job of `.github/workflows/devices.yml`,
 * under Node's own type stripping with no installed package. So everything it imports is a Node
 * built-in or a `.ts` file of this repository, and `scripts/lib/key-job.test.ts` holds that.
 *
 * **The key** is held in one object, sent in an `Authorization` header and written, for the
 * binary only, to a temp config file deleted on exit. It is never in a URL, on a command line or in
 * a log. The binary's own output goes to a log file outside every upload path, scrubbed after.
 * A page's text is never printed: a verdict line is this tool's sentence with a count in it.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createDriver,
  parseCredentials,
  scrub,
  type Driver,
  type Point,
} from './lib/browserstack-driver.ts';
import {
  binaryArgs,
  readKey,
  scrubLogFile,
  startBinary,
  tunnelIsUp,
  waitForTunnel,
  writeConfigFile,
  type Key,
} from './lib/browserstack-local.ts';
import {
  DEVICES,
  FIND_GLOBE,
  GLOBE_DRAG_MS,
  PAGE_RELOADED,
  PROBE_ARM,
  PROBE_READ,
  READ_AFTER_HOLD,
  READ_GLOBE,
  READY_AND_FIND,
  READ_ROOM,
  SCRIPT_TIMEOUT_MS,
  UNEXPECTED,
  WAIT_HELD,
  brokenOff,
  judgeGlobe,
  judgeVisit,
  probeLost,
  tapShift,
  readAfterHold,
  readViewport,
  readFound,
  readGlobe,
  readGlobeFound,
  readHeld,
  readRoom,
  runId,
  runNames,
  visitsOf,
  type Device,
  type GlobeAnswer,
  type Measured,
  type Verdict,
  type Visit,
} from './lib/device-check.ts';
import {
  ARM_SCROLL_COUNT,
  CLOSE_AND_READ_FALLBACK,
  DEFAULT_PORT,
  FIND_AND_OPEN,
  READ_AFTER,
  judge,
  judgeServed,
  readAfter,
  readArmed,
  readClosing,
  readOpened,
  swipePath,
  type Verdict as SwipeVerdict,
} from './lib/ios-swipe.ts';
import { serveDist } from './lib/serve-dist.ts';

const CREDENTIAL_FILE = join(homedir(), '.config', 'browserstack.env');
const REQUEST_TIMEOUT_MS = 120_000;
const TUNNEL_CEILING_MS = 60_000;
const DRAG_MS = 700;
const MOMENTUM_MS = 1500;

interface Args {
  readonly dist: string;
  readonly out: string;
  readonly binary: string;
  readonly keyFile: boolean;
  readonly port: number;
  /** One device's slug, for a run that diagnoses it; every device when absent. */
  readonly device: string | undefined;
}

/** The arguments, or the sentence that says why they are refused. */
function parseArgs(argv: readonly string[]): Args | string {
  const values = new Map<string, string>();
  let keyFile = false;
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    if (arg === '--key-file') {
      keyFile = true;
    } else if (
      arg === '--dist' ||
      arg === '--out' ||
      arg === '--binary' ||
      arg === '--port' ||
      arg === '--device'
    ) {
      const value = argv[at + 1];
      if (value === undefined || value.startsWith('--')) return `${arg} needs a value`;
      values.set(arg, value);
      at += 1;
    } else {
      return `unknown argument at position ${String(at + 1)}`;
    }
  }
  const dist = values.get('--dist');
  const out = values.get('--out');
  if (dist === undefined) return '--dist <the fixture build> is required';
  if (out === undefined) return '--out <the screenshot folder> is required';
  const binary = values.get('--binary');
  if (binary === undefined) return '--binary <the BrowserStack Local binary> is required';
  const port = Number(values.get('--port') ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return '--port is not a usable port';
  const device = values.get('--device');
  if (device !== undefined && !DEVICES.some((known) => known.slug === device)) {
    return `--device is one of ${DEVICES.map((known) => known.slug).join(', ')}`;
  }
  return { dist, out, binary, keyFile, port, device };
}

function fail(message: string): never {
  // Thrown, not exited: what is open must reach its cleanup.
  throw new Error(message);
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The key, from this step's environment or, for the owner's own run, from the credential file. */
function loadKey(fromFile: boolean): Key {
  let env: Readonly<Record<string, string | undefined>> = process.env;
  if (fromFile) {
    if (!existsSync(CREDENTIAL_FILE)) {
      return fail('no credential file at ~/.config/browserstack.env');
    }
    const parsed = parseCredentials(readFileSync(CREDENTIAL_FILE, 'utf8'));
    if (parsed === undefined) {
      return fail(
        '~/.config/browserstack.env must set BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY',
      );
    }
    env = { BROWSERSTACK_USERNAME: parsed.user, BROWSERSTACK_ACCESS_KEY: parsed.key };
  }
  const key = readKey(env);
  return typeof key === 'string' ? fail(key) : key;
}

interface RunOptions {
  readonly port: number;
  readonly out: string;
  readonly build: string;
  readonly identifier: string;
}

/**
 * Puts the held book back, opens the one with the longest Thoughts and drags one finger up its page.
 * iOS starts a scroll from a finger only (ADR-0151), so a script setting `scrollTop` would show nothing.
 */
async function swipeLongPage(driver: Driver, shift: Point): Promise<SwipeVerdict> {
  const back = readClosing(await driver.runAsync(CLOSE_AND_READ_FALLBACK));
  if (back === undefined) fail(UNEXPECTED);
  if (back !== 'none') fail(`the first book did not go back cleanly (${back})`);
  const opened = readOpened(await driver.runAsync(FIND_AND_OPEN));
  if (opened === undefined) fail(UNEXPECTED);
  if ('error' in opened) fail(opened.error);
  const armed = readArmed(await driver.run(ARM_SCROLL_COUNT));
  if (armed === undefined) fail(UNEXPECTED);
  if ('error' in armed) fail(armed.error);
  const { from, to } = swipePath(armed);
  const shifted = (at: Point): Point => ({ x: at.x + shift.x, y: at.y + shift.y });
  await driver.swipe(shifted(from), shifted(to), DRAG_MS);
  await sleep(MOMENTUM_MS);
  const after = readAfter(await driver.run(READ_AFTER));
  if (after === undefined) fail(UNEXPECTED);
  const closing = readClosing(await driver.runAsync(CLOSE_AND_READ_FALLBACK));
  if (closing === undefined) fail(UNEXPECTED);
  return judge(armed, after, false, closing);
}

/** Drags one finger across the room's globe, and answers what turned. */
async function turnGlobe(driver: Driver, shift: Point): Promise<GlobeAnswer> {
  const found = readGlobeFound(await driver.runAsync(FIND_GLOBE));
  if (found === undefined) fail(UNEXPECTED);
  if ('error' in found) fail(found.error);
  const shifted = (at: Point): Point => ({ x: at.x + shift.x, y: at.y + shift.y });
  await driver.swipe(shifted(found.from), shifted(found.to), GLOBE_DRAG_MS);
  const after = readGlobe(await driver.run(READ_GLOBE));
  if (after === undefined) fail(UNEXPECTED);
  return judgeGlobe(found.before, after);
}

/** One visit from open to verdict. A failure is a verdict, never a thrown page string. */
async function runVisit(visit: Visit, key: Key, options: RunOptions): Promise<Verdict> {
  const driver = createDriver({ user: key.username, key: key.accessKey }, (url, init) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
  );
  const { device } = visit;
  let measured: Measured = {};
  try {
    await driver.start({
      ...device.caps,
      local: true,
      sessionName: visit.slug,
      buildName: options.build,
      localIdentifier: options.identifier,
      consoleLogs: 'errors',
    });
    await driver.setScriptTimeout(SCRIPT_TIMEOUT_MS);
    await driver.navigate(`http://bs-local.com:${String(options.port)}${visit.path}`);

    // First, so the verdict names a missing or wrong room even when a later step throws. The later
    // steps run either way. The room is some 30 MB through the tunnel, so it may take more than one script's ceiling.
    let room = readRoom(await driver.runAsync(READ_ROOM));
    for (let more = 0; more < 2 && room?.state === 'loading'; more += 1) {
      room = readRoom(await driver.runAsync(READ_ROOM));
    }
    if (room === undefined) fail(UNEXPECTED);
    measured = { ...measured, room };

    // A real iPhone takes tap coordinates from the screen, not the page: tap once where nothing
    // listens, read where it landed, and ask for the book that much off. The shift is read first so
    // the book chosen is one whose shifted tap still falls inside the viewport.
    // The page can reload under the tap (a phone's browser restarts a heavy page): arm again once.
    let shift: { x: number; y: number } | undefined;
    for (let attempt = 0; attempt < 2 && shift === undefined; attempt += 1) {
      const viewport = readViewport(await driver.run(PROBE_ARM));
      if (viewport === undefined) fail(UNEXPECTED);
      const centre = { x: Math.round(viewport.x / 2), y: Math.round(viewport.y / 2) };
      await driver.click(centre, device.pointer);
      const landed = await driver.run(PROBE_READ);
      if (!probeLost(landed)) shift = tapShift(centre, landed);
    }
    if (shift === undefined) fail(PAGE_RELOADED);

    if (visit.globe) measured = { ...measured, globe: await turnGlobe(driver, shift) };

    const found = readFound(await driver.runAsync(READY_AND_FIND, [shift.x, shift.y]));
    if (found === undefined) fail(UNEXPECTED);
    if ('error' in found) fail(found.error);

    await driver.click({ x: found.x + shift.x, y: found.y + shift.y }, device.pointer);
    const held = readHeld(await driver.runAsync(WAIT_HELD, [found.title, found.href]));
    if (held === undefined) fail(UNEXPECTED);
    measured = { ...measured, held };

    await sleep(device.holdMs);
    const after = readAfterHold(await driver.run(READ_AFTER_HOLD, [found.href]));
    if (after === undefined) fail(UNEXPECTED);
    measured = { ...measured, after };

    const png = Buffer.from(await driver.screenshot(), 'base64');
    writeFileSync(join(options.out, `${visit.slug}.png`), png);

    // After a failed hold the verdict names that failure, which a throw from the swipe would hide.
    if (visit.swipe && after.fallback === 'none' && after.stillHeld) {
      measured = { ...measured, swiped: await swipeLongPage(driver, shift) };
    }
  } catch (error) {
    // A step that failed is the visit's verdict; the hub's and the page's text were scrubbed.
    const reason = scrub(error instanceof Error ? error.message : 'unknown failure', [
      key.accessKey,
      key.username,
    ]);
    try {
      // What the page looked like when the step failed, so a red run shows more than one line.
      const failed = Buffer.from(await driver.screenshot(), 'base64');
      writeFileSync(join(options.out, `${visit.slug}-failed.png`), failed);
    } catch {
      // The session may be the thing that failed; the verdict below stands without it.
    }
    await driver.end();
    const verdict = brokenOff(visit, measured, reason);
    const told = await driver.setStatus(verdict.ok, verdict.line);
    return {
      ...verdict,
      line: `${verdict.line} [BrowserStack status: ${told ? 'set' : 'not set'}]`,
    };
  }
  await driver.end();
  let consoleErrors: number | undefined;
  try {
    consoleErrors = await driver.consoleErrorCount();
  } catch {
    consoleErrors = undefined;
  }
  const verdict = judgeVisit(visit, { ...measured, consoleErrors });
  const told = await driver.setStatus(verdict.ok, verdict.line);
  return { ...verdict, line: `${verdict.line} [BrowserStack status: ${told ? 'set' : 'not set'}]` };
}

/** One device's visits, one after another, so no more sessions are open at once than there are devices. */
async function runDevice(device: Device, key: Key, options: RunOptions): Promise<Verdict[]> {
  const verdicts: Verdict[] = [];
  for (const visit of visitsOf(device)) verdicts.push(await runVisit(visit, key, options));
  return verdicts;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args === 'string') return fail(args);
  if (!existsSync(join(args.dist, 'index.html'))) return fail('--dist holds no index.html');
  if (!existsSync(join(args.dist, 'library.json'))) return fail('--dist holds no library.json');

  const key = loadKey(args.keyFile);
  const { build, identifier } = runNames(runId(process.env, Date.now()));
  mkdirSync(args.out, { recursive: true });

  // Outside the checkout and every upload path: the binary's log, and the config holding the key.
  const scratch = mkdtempSync(join(tmpdir(), 'device-check-'));
  const logFile = join(scratch, 'tunnel.log');
  const config = writeConfigFile(key.accessKey);
  process.on('exit', config.remove);
  const servers: { close: () => void }[] = [];
  let stopTunnel: (() => void) | undefined;
  try {
    // The fixture build, on loopback and nothing else. The build was judged before it was
    // uploaded; a tunnel serves whatever is on its port, so what answers here is read once more.
    const first = await serveDist({
      root: args.dist,
      port: args.port,
      headers: { 'Cache-Control': 'no-store' },
    });
    servers.push(first.server);
    // `localhost` may resolve to ::1: serve the same folder there, so another server on that
    // address fails this run instead of answering the tunnel.
    const v6 = await serveDist({
      root: args.dist,
      port: args.port,
      host: '::1',
      headers: { 'Cache-Control': 'no-store' },
    }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT') return undefined;
      throw error;
    });
    if (v6 !== undefined) servers.push(v6.server);
    const reply = await fetch(`${first.origin}/library.json`, { redirect: 'error' });
    const served = judgeServed(await reply.json());
    console.log(served.line);
    if (!served.ok) return 1;

    const tunnel = startBinary(
      args.binary,
      binaryArgs({
        configFile: config.path,
        logFile,
        port: args.port,
        localIdentifier: identifier,
      }),
      logFile,
    );
    stopTunnel = tunnel.stop;
    const up = await waitForTunnel(
      () => existsSync(logFile) && tunnelIsUp(readFileSync(logFile, 'utf8')),
      tunnel.exited,
      TUNNEL_CEILING_MS,
    );
    if (!up) return fail('the BrowserStack Local tunnel did not come up');
    console.log('the tunnel is up');

    const options = { port: args.port, out: args.out, build, identifier };
    const chosen = DEVICES.filter(
      (device) => args.device === undefined || device.slug === args.device,
    );
    const ran = await Promise.all(chosen.map((device) => runDevice(device, key, options)));
    const verdicts = ran.flat();
    for (const verdict of verdicts) console.log(verdict.line);
    return verdicts.every((verdict) => verdict.ok) ? 0 : 1;
  } finally {
    stopTunnel?.();
    // Let the binary close its end before the log is scrubbed and the folder removed.
    await sleep(500);
    scrubLogFile(logFile, key);
    for (const server of servers) server.close();
    config.remove();
    rmSync(scratch, { recursive: true, force: true });
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(
      `check-devices: ${scrub(error instanceof Error ? error.message : 'unknown failure')}`,
    );
    process.exitCode = 1;
  },
);
