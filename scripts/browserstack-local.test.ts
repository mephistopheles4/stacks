/**
 * The device bridge's entry: what it refuses, what it opens, and what is left when it ends. The
 * entry runs as it is imported, so each test imports a fresh copy with the fixture build, the
 * server and the vendor's program replaced. The key is made up, every file is in a scratch folder,
 * and nothing listens or is started.
 */
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedBinary } from './lib/shared-binary.ts';

const KEY = 'fakeKey0123456789abcdef';
const USER = 'fake_user_1';

/** The vendor's program, as far as the entry can tell: it logs its key and runs until ended. */
class FakeProgram extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly kill = vi.fn(() => this.emit('exit', null));
}

interface World {
  readonly refusals?: string[];
  readonly servable?: boolean;
  /** What serving on `::1` fails with. */
  readonly v6Error?: string;
  /** Runs while the fixture site is being built. */
  readonly whileBuilding?: () => void;
  /** The program ends by itself as soon as it has started. */
  readonly endsAtOnce?: boolean;
}

let root: string;
let temp: string;
let stopFile: string;
let exitCode: typeof process.exitCode;
let listeners: [string | symbol, () => void][];
let served: { host?: string; port?: number }[];
let closed: number;
let started: {
  binary: string;
  args: readonly string[];
  options: SpawnOptions;
  program: FakeProgram;
}[];

/** Starts the entry; `ended` settles as its import does, and `running` once the program is started. */
function open(world: World = {}): { ended: Promise<string>; running: Promise<FakeProgram> } {
  let up: (program: FakeProgram) => void;
  const running = new Promise<FakeProgram>((resolve) => {
    up = resolve;
  });
  vi.doMock('node:child_process', async (original) => ({
    ...(await original<typeof import('node:child_process')>()),
    spawn: (binary: string, args: readonly string[], options: SpawnOptions) => {
      const program = new FakeProgram();
      started.push({ binary, args, options, program });
      writeFileSync(args[args.indexOf('--log-file') + 1] ?? '', `key ${KEY} user ${USER}\nready\n`);
      process.nextTick(() => {
        if (world.endsAtOnce === true) program.emit('exit', 0);
        up(program);
      });
      return program as unknown as ChildProcess;
    },
  }));
  vi.doMock('./lib/browserstack-key.ts', async () => ({
    dropBrowserstack: (
      await vi.importActual<typeof import('./lib/browserstack-local.ts')>(
        './lib/browserstack-local.ts',
      )
    ).dropBrowserstack,
    browserstackRootRefusalsOnDisk: () => world.refusals ?? [],
  }));
  vi.doMock('../packages/cli/src/env.ts', () => ({ mainCheckout: () => root }));
  vi.doMock('./lib/fixture-dist.ts', () => ({
    SCRATCH_ROOT: join(root, 'scratch'),
    runScratch: () => ({ dist: join(root, 'dist'), remove: () => undefined }),
    buildFixtureDist: () => world.whileBuilding?.(),
    judgeFixtureDist: () => Promise.resolve({ ok: world.servable ?? true, lines: [] }),
  }));
  vi.doMock('./lib/serve-dist.ts', () => ({
    serveDist: (options: { host?: string; port?: number }) => {
      served.push(options);
      if (options.host !== undefined && world.v6Error !== undefined) {
        return Promise.reject(Object.assign(new Error(world.v6Error), { code: world.v6Error }));
      }
      return Promise.resolve({ origin: 'http://made-up', server: { close: () => (closed += 1) } });
    },
  }));
  const ended = import('./browserstack-local.ts').then(
    () => 'ended',
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
  return { ended, running };
}

/** Every file under the scratch folder that holds the key. */
const filesWithKey = (): string[] =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => readFileSync(path, 'utf8').includes(KEY));

const call = (event: string): void => {
  for (const [name, listener] of listeners) if (name === event) listener();
};

beforeEach(() => {
  vi.resetModules();
  root = mkdtempSync(join(tmpdir(), 'bridge-entry-'));
  temp = join(root, 'temp');
  mkdirSync(temp);
  stopFile = join(root, 'scratch', 'launcher', 'stop');
  const binary = join(root, 'program');
  writeFileSync(binary, '');
  listeners = [];
  served = [];
  closed = 0;
  started = [];
  exitCode = process.exitCode;
  for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, temp);
  vi.stubEnv('BROWSERSTACK_USERNAME', USER);
  vi.stubEnv('BROWSERSTACK_ACCESS_KEY', KEY);
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'entry.ts', '--binary', binary]);
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exit ${String(code)}`);
  });
  vi.spyOn(process, 'on').mockImplementation((event, listener) => {
    listeners.push([event, listener as () => void]);
    return process;
  });
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const path of [
    'node:child_process',
    './lib/browserstack-key.ts',
    '../packages/cli/src/env.ts',
    './lib/browserstack-local.ts',
    './lib/fixture-dist.ts',
    './lib/serve-dist.ts',
  ]) {
    vi.doUnmock(path);
  }
  process.exitCode = exitCode;
  rmSync(root, { recursive: true, force: true });
});

describe('what the bridge refuses to open', () => {
  it.each([
    ['a root env file that is refused', { refusals: ['a refused name'] }, 'exit 1'],
    ['a build that is not the fixture', { servable: false }, 'exit 1'],
    [
      'a request to stop that came while it was building',
      {
        whileBuilding: () => {
          writeFileSync(stopFile, '');
        },
      },
      'exit 0',
    ],
  ] as [string, World, string][])('%s: nothing is served or started', async (_what, world, end) => {
    expect(await open({ ...world, endsAtOnce: true }).ended).toBe(end);
    expect(served).toEqual([]);
    expect(started).toEqual([]);
  });

  it('another server already on the port at ::1: no program is started', async () => {
    expect(await open({ v6Error: 'EADDRINUSE', endsAtOnce: true }).ended).toBe('EADDRINUSE');
    expect(started).toEqual([]);
  });
});

describe('which program the bridge starts', () => {
  const withoutPath = (): void => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'entry.ts']);
  };
  const putShared = (): string => {
    const shared = sharedBinary(root);
    mkdirSync(dirname(shared), { recursive: true });
    writeFileSync(shared, '');
    return shared;
  };

  it('starts the main checkout’s copy when no path is named', async () => {
    withoutPath();
    const shared = putShared();
    await open({ endsAtOnce: true }).ended;
    expect(started.map(({ binary }) => binary)).toEqual([shared]);
  });

  it('opens nothing when that copy is missing, and gives the command that fetches it', async () => {
    withoutPath();
    expect(await open({ endsAtOnce: true }).ended).toBe('exit 1');
    expect(served).toEqual([]);
    expect(started).toEqual([]);
    const said = vi.mocked(console.error).mock.calls.join('\n');
    expect(said).toContain(sharedBinary(root));
    expect(said).toContain('node scripts/check-local-binary.ts --shared');
  });

  it('starts the program a path names, with the shared copy there too', async () => {
    putShared();
    await open({ endsAtOnce: true }).ended;
    expect(started.map(({ binary }) => binary)).toEqual([join(root, 'program')]);
  });
});

describe('what the bridge opens', () => {
  it('serves on the two loopback addresses only, on the one port the program is given', async () => {
    await open({ endsAtOnce: true }).ended;
    // No host is `serveDist`'s own default, 127.0.0.1.
    expect(served.map(({ host, port }) => [host, port])).toEqual([
      [undefined, 8766],
      ['::1', 8766],
    ]);
    const args = started[0]?.args ?? [];
    expect(args[args.indexOf('--only') + 1]).toBe(
      'localhost,8766,0,127.0.0.1,8766,0,bs-local.com,8766,0',
    );
  });

  it('starts the program with its own local pages off', async () => {
    await open({ endsAtOnce: true }).ended;

    expect(started[0]?.args).toContain('--disable-dashboard');
  });

  it('starts the program with the key in neither its arguments nor its environment', async () => {
    await open({ endsAtOnce: true }).ended;
    const [run] = started;
    expect(run?.args.join(' ')).not.toContain(KEY);
    expect(run?.options.env).toBeDefined();
    const names = Object.keys(run?.options.env ?? {});
    expect(names.filter((name) => /^browserstack_/i.test(name))).toEqual([]);
  });
});

describe('--stop', () => {
  it.each([
    [true, 'exit 0', 'the bridge is stopped'],
    [false, 'exit 1', undefined],
  ])('when a bridge answers is %s: ends with %s, and opens nothing', async (answers, end, said) => {
    const requestStop = vi.fn(() => Promise.resolve(answers));
    vi.doMock('./lib/browserstack-local.ts', async (original) => ({
      ...(await original<typeof import('./lib/browserstack-local.ts')>()),
      requestStop,
    }));
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'entry.ts', '--stop']);
    expect(await open({ endsAtOnce: true }).ended).toBe(end);
    expect(requestStop).toHaveBeenCalledExactlyOnceWith(stopFile);
    expect(vi.mocked(console.log).mock.calls.flat()).toEqual(said === undefined ? [] : [said]);
    expect(served).toEqual([]);
    expect(started).toEqual([]);
  });
});

describe('how the bridge ends', () => {
  it('leaves the key in no file when the program ends, and keeps a readable log', async () => {
    await open({ endsAtOnce: true }).ended;
    expect(started).toHaveLength(1);
    expect(filesWithKey()).toEqual([]);
    const log = readFileSync(join(root, 'scratch', 'launcher', 'tunnel.log'), 'utf8');
    expect(log).toContain('ready');
    expect(log).not.toContain(USER);
  });

  it('leaves the key in no file on a hard exit', async () => {
    const { ended, running } = open();
    const program = await running;
    expect(filesWithKey()).not.toEqual([]);
    call('exit');
    expect(filesWithKey()).toEqual([]);
    program.emit('exit', null);
    await ended;
  });

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'])(
    '%s stops the program and both servers',
    async (signal) => {
      const { ended, running } = open();
      const program = await running;
      call(signal);
      expect(program.kill).toHaveBeenCalled();
      expect(closed).toBe(2);
      program.emit('exit', null);
      await ended;
    },
  );

  it('a request to stop, made while it runs, stops the program and is taken away', async () => {
    const { ended, running } = open();
    const program = await running;
    writeFileSync(stopFile, '');
    expect(await ended).toBe('ended');
    expect(program.kill).toHaveBeenCalled();
    expect(existsSync(stopFile)).toBe(false);
  });
});
