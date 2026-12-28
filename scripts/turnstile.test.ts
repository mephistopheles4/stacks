/**
 * The `pnpm turnstile` entry: the real effects it hands `lib/turnstile.ts`, and the facts it reads
 * about this checkout. The entry runs as it is imported, so each test imports a fresh copy with
 * `runTurnstile`, git and the child process replaced, and reads what the entry passed on. The
 * folder, the key and the token are made up; nothing is sent and no `cf` is run.
 */
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenProblem, type Deps, type Local, type TurnstileArgs } from './lib/turnstile.ts';

const TOKEN = 'made-up-token-7q2w9e';
const HEAD = 'a'.repeat(40);
const CLEAN_MAIN: Readonly<Record<string, string>> = {
  'rev-parse HEAD': HEAD,
  'rev-parse refs/remotes/origin/main': HEAD,
  'rev-parse --abbrev-ref HEAD': 'main',
  'status --porcelain': '',
};

let root: string;
let handlers: Map<string | symbol, (error: unknown) => void>;
let errors: string[];
const spawnSync = vi.fn();
const runTurnstile = vi.fn<(args: TurnstileArgs, local: Local, deps: Deps) => Promise<number>>();

/** Imports the entry once and gives the code it exited with. */
async function runEntry(
  over: { git?: Readonly<Record<string, string>>; refusals?: string[] } = {},
): Promise<string> {
  const git = over.git ?? CLEAN_MAIN;
  vi.doMock('node:child_process', async (original) => ({
    ...(await original<typeof import('node:child_process')>()),
    spawnSync,
  }));
  vi.doMock('../packages/cli/src/env.ts', async (original) => ({
    ...(await original<typeof import('../packages/cli/src/env.ts')>()),
    mainCheckout: () => undefined,
  }));
  vi.doMock('./lib/git.ts', () => ({ gitOutput: (args: string[]) => git[args.join(' ')] }));
  vi.doMock('./lib/repo-root.ts', () => ({ REPO_ROOT: root }));
  vi.doMock('./lib/browserstack-key.ts', () => ({
    browserstackRootRefusalsOnDisk: () => over.refusals ?? [],
  }));
  vi.doMock('./lib/turnstile.ts', async (original) => ({
    ...(await original<typeof import('./lib/turnstile.ts')>()),
    runTurnstile,
  }));
  return import('./turnstile.ts').then(
    () => 'did not exit',
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

/** What the entry passed to the run. */
async function handedOver(git?: Readonly<Record<string, string>>): Promise<[Local, Deps]> {
  expect(await runEntry(git === undefined ? {} : { git })).toBe('exit 0');
  const call = runTurnstile.mock.calls[0];
  if (call === undefined) throw new Error('the entry never reached the run');
  return [call[1], call[2]];
}

beforeEach(() => {
  vi.resetModules();
  root = mkdtempSync(join(tmpdir(), 'turnstile-entry-'));
  handlers = new Map();
  errors = [];
  spawnSync.mockReset().mockReturnValue({ status: 0, stdout: '', stderr: '' });
  runTurnstile.mockReset().mockResolvedValue(0);
  vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'turnstile.ts', '--sync']);
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exit ${String(code)}`);
  });
  vi.spyOn(process, 'on').mockImplementation((event, listener) => {
    handlers.set(event, listener as (error: unknown) => void);
    return process;
  });
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
    errors.push(String(line));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const path of [
    'node:child_process',
    '../packages/cli/src/env.ts',
    './lib/git.ts',
    './lib/repo-root.ts',
    './lib/browserstack-key.ts',
    './lib/turnstile.ts',
  ]) {
    vi.doUnmock(path);
  }
  rmSync(root, { recursive: true, force: true });
});

describe('what the entry says about this checkout', () => {
  it('calls it clean and at origin/main only when git says both', async () => {
    const [local] = await handedOver();
    expect(local.branch).toBe('main');
    expect(local.clean).toBe(true);
    expect(local.headAtOriginMain).toBe(true);
  });

  it.each([
    ['an unsaved edit', { ...CLEAN_MAIN, 'status --porcelain': ' M a.ts' }, 'clean'],
    ['an unmerged commit', { ...CLEAN_MAIN, 'rev-parse HEAD': 'b'.repeat(40) }, 'headAtOriginMain'],
    ['no answer from git', {}, 'clean'],
    ['no answer from git', {}, 'headAtOriginMain'],
  ] as const)('%s is never reported as fine (%s)', async (_what, git, fact) => {
    const [local] = await handedOver(git);
    expect(local[fact]).not.toBe(true);
  });

  it('hands over the env files that exist, for the refusals to read', async () => {
    writeFileSync(join(root, '.env'), 'EXAMPLE_NAME=made-up\n');
    const [local] = await handedOver();
    expect(local.envFiles).toEqual([
      { label: 'the repo root .env', text: 'EXAMPLE_NAME=made-up\n' },
    ]);
  });
});

describe('the effects the entry supplies', () => {
  it('runs cf with exactly the environment and input it is given', async () => {
    const [, deps] = await handedOver();
    const env = { PATH: 'only-this' };
    deps.run(['workers'], { env, input: 'made-up-input', timeoutMs: 60_000 });
    const [, args, options] = spawnSync.mock.calls[0] as [string, string[], { env: unknown }];
    expect(options).toMatchObject({ input: 'made-up-input', timeout: 60_000 });
    expect(options.env).toEqual(env);
    expect(args.join(' ')).not.toContain('made-up-input');
  });

  it('has a clock the token lifetime check can use', async () => {
    const [, deps] = await handedOver();
    const twoDays = new Date(Date.now() + 48 * 3_600_000).toISOString();
    expect(tokenProblem({ status: 'active', expires_on: twoDays }, deps.now())).toBeDefined();
  });

  it('takes the token with the terminal’s echo off, and writes none of it', async () => {
    const [, deps] = await handedOver();
    let echo = true;
    const stdin = Object.assign(new EventEmitter(), {
      setRawMode: (raw: boolean) => {
        echo = !raw;
      },
      resume: () => undefined,
      pause: () => undefined,
      setEncoding: () => undefined,
    });
    vi.spyOn(process, 'stdin', 'get').mockReturnValue(stdin as unknown as typeof process.stdin);
    const written: string[] = [];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
      written.push(String(text));
      return true;
    });
    const answer = deps.prompt('Token: ');
    const echoWhileTyping = echo;
    stdin.emit('data', `${TOKEN}\r`);
    const typed = await answer;
    write.mockRestore();
    expect(echoWhileTyping).toBe(false);
    expect(typed).toBe(TOKEN);
    expect(written.join('')).not.toContain(TOKEN);
  });
});

describe('the entry’s own refusals', () => {
  it('stops before the run when a root env file is refused', async () => {
    expect(await runEntry({ refusals: ['a refused name'] })).toBe('exit 1');
    expect(errors.join('\n')).toContain('a refused name');
    expect(runTurnstile).not.toHaveBeenCalled();
  });

  it('prints only the class of an error nothing caught', async () => {
    await handedOver();
    for (const event of ['uncaughtException', 'unhandledRejection']) {
      const handler = handlers.get(event);
      expect(handler, event).toBeDefined();
      expect(() => handler?.(new TypeError(`quoted ${TOKEN}`))).toThrow('exit 1');
    }
    expect(errors.join('\n')).toContain('TypeError');
    expect(errors.join('\n')).not.toContain(TOKEN);
  });
});
