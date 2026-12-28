/**
 * `probeAthanor()` with the child process replaced: what it starts, what it makes of the answer,
 * and that a check which hangs is ended. Both platforms are read here, because CI runs on Linux
 * and the hook mostly runs on Windows. No process is started; the real script against a stand-in
 * `athanor` is in `scripts/agent-test-guard-hook.test.ts`.
 */
import { EventEmitter } from 'node:events';
import { delimiter } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { probeAthanor } from './agent-test-guard.ts';

const { spawn, spawnSync } = vi.hoisted(() => ({ spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  spawn,
  spawnSync,
}));

const PID = 4242;
const LIMIT = 1000;
const WINDOWS = { platform: 'win32', limitMs: LIMIT, env: { SYSTEMROOT: 'D:\\Win' } } as const;
const LINUX = { platform: 'linux', limitMs: LIMIT, env: { PATH: '/usr/bin' } } as const;

class Child extends EventEmitter {
  readonly pid = PID;
  readonly stdout = Object.assign(new EventEmitter(), { destroy: vi.fn() });
  readonly unref = vi.fn();
  /** Prints `text` and ends with `code`, as a program that answers does. */
  answer(text: string, code: number): void {
    this.stdout.emit('data', Buffer.from(text));
    this.emit('close', code);
  }
}

let child: Child;
let kill: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  child = new Child();
  spawn.mockReset().mockReturnValue(child);
  spawnSync.mockReset();
  kill = vi.fn(() => true);
  vi.spyOn(process, 'kill').mockImplementation(kill as unknown as typeof process.kill);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The one call that started the check, with either slash read as `/`. */
function started(): { file: string; args: string[]; options: Record<string, unknown> } {
  expect(spawn).toHaveBeenCalledTimes(1);
  const [file, args, options] = spawn.mock.calls[0] as [string, string[], Record<string, unknown>];
  return { file: file.replaceAll('\\', '/'), args, options };
}

describe.each([
  ['Windows', WINDOWS],
  ['Linux', LINUX],
] as const)('the answer, on %s', (_name, options) => {
  it('counts a version and a clean exit as present', async () => {
    const verdict = probeAthanor(options);
    child.answer('  0.5.0\n', 0);
    expect(await verdict).toBe(true);
  });

  it('counts a failed run as missing, even when it printed a version', async () => {
    const verdict = probeAthanor(options);
    child.answer('0.5.0\n', 1);
    expect(await verdict).toBe(false);
  });

  it('counts a program that prints no version as missing', async () => {
    const verdict = probeAthanor(options);
    child.answer('not version 5\n', 0);
    expect(await verdict).toBe(false);
  });

  it('counts a program that cannot start as missing', async () => {
    const verdict = probeAthanor(options);
    child.emit('error', new Error('ENOENT'));
    expect(await verdict).toBe(false);
    spawn.mockImplementation(() => {
      throw new Error('EINVAL');
    });
    expect(await probeAthanor(options)).toBe(false);
  });

  it('ends nothing when the check answered in time', async () => {
    const verdict = probeAthanor(options);
    child.answer('0.5.0\n', 0);
    await verdict;
    await vi.advanceTimersByTimeAsync(LIMIT * 2);
    expect(kill).not.toHaveBeenCalled();
    expect(spawnSync).not.toHaveBeenCalled();
  });
});

describe('what it starts', () => {
  it('goes through the system cmd.exe on Windows, from the system folder', () => {
    void probeAthanor(WINDOWS);
    const { file, args, options } = started();
    expect(file).toBe('D:/Win/System32/cmd.exe');
    expect(args).toEqual(['/d', '/s', '/c', 'athanor --version']);
    expect(String(options['cwd']).replaceAll('\\', '/')).toBe('D:/Win/System32');
    expect(options['env']).toEqual({
      SYSTEMROOT: 'D:\\Win',
      NoDefaultCurrentDirectoryInExePath: '1',
    });
    expect(options).toMatchObject({
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      detached: false,
    });
  });

  it('falls back to C:\\Windows when the environment names no system folder', () => {
    void probeAthanor({ ...WINDOWS, env: { OTHER: 'x' } });
    expect(started().file).toBe('C:/Windows/System32/cmd.exe');
  });

  it('runs athanor itself elsewhere, in a group of its own', () => {
    void probeAthanor(LINUX);
    const { file, args, options } = started();
    expect(file).toBe('athanor');
    expect(args).toEqual(['--version']);
    expect(options).toMatchObject({
      cwd: '/',
      env: LINUX.env,
      stdio: ['ignore', 'pipe', 'ignore'],
      detached: true,
    });
  });

  it('starts nothing where PATH has an empty or a relative entry', async () => {
    for (const PATH of ['', `/usr/bin${delimiter}`, `bin${delimiter}/usr/bin`]) {
      expect(await probeAthanor({ ...LINUX, env: { PATH } }), PATH).toBe(false);
    }
    expect(await probeAthanor({ ...LINUX, env: {} })).toBe(false);
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe('a check that hangs', () => {
  it('is ended with everything it started, on Windows', async () => {
    const verdict = probeAthanor(WINDOWS);
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(await verdict).toBe(false);
    expect(spawnSync).toHaveBeenCalledTimes(1);
    const [file, args, options] = spawnSync.mock.calls[0] as [string, string[], object];
    expect(file.replaceAll('\\', '/')).toBe('D:/Win/System32/taskkill.exe');
    expect(args).toEqual(['/t', '/f', '/pid', String(PID)]);
    expect(options).toEqual({ stdio: 'ignore', windowsHide: true });
    expect(kill).not.toHaveBeenCalled();
    expect(child.unref).toHaveBeenCalled();
    expect(child.stdout.destroy).toHaveBeenCalled();
  });

  it('is ended with its whole group elsewhere', async () => {
    const verdict = probeAthanor(LINUX);
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(await verdict).toBe(false);
    expect(kill.mock.calls).toEqual([[-PID, 'SIGKILL']]);
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it('still counts as missing when it had already gone', async () => {
    kill.mockImplementation(() => {
      throw new Error('ESRCH');
    });
    const verdict = probeAthanor(LINUX);
    await vi.advanceTimersByTimeAsync(LIMIT);
    expect(await verdict).toBe(false);
  });
});
