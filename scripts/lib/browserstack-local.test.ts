/**
 * The launcher's decisions (ADR-0165), with a fake key and a fake binary: the key is
 * in the config file and in nothing else, and the config file does not outlive the run.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  binaryArgs,
  configFileText,
  makeLogFolder,
  onlyList,
  parseLauncherArgs,
  readKey,
  readKeyFile,
  requestStop,
  runTunnel,
  scrubLogFile,
  startBinary,
  stopReason,
  sweepStaleConfigs,
  sweepStaleLogs,
  writeConfigFile,
  type ConfigFile,
  type Tunnel,
} from './browserstack-local.ts';

const KEY = 'fakeKey0123456789abcdef';
const USER = 'fake_user_1';
const key = { username: USER, accessKey: KEY };

describe('parseLauncherArgs', () => {
  it('takes an optional binary, port and --key-file, and refuses everything else', () => {
    expect(parseLauncherArgs([])).toEqual({ binary: undefined, port: 8766, keyFile: false });
    expect(parseLauncherArgs(['--binary', '/b/BrowserStackLocal'])).toEqual({
      binary: '/b/BrowserStackLocal',
      port: 8766,
      keyFile: false,
    });
    expect(parseLauncherArgs(['--key-file', '--binary', 'b', '--port', '9000'])).toEqual({
      binary: 'b',
      port: 9000,
      keyFile: true,
    });
    for (const bad of [
      ['--binary'],
      ['--binary', '--port'],
      ['--binary', 'b', '--port', '80'],
      ['--binary', 'b', '--port', 'x'],
      ['--binary', 'b', '--key', 'k'],
      ['--binary', 'b', '--key-file', '/some/path'],
      ['--binary', 'b', 'stray'],
    ]) {
      expect(typeof parseLauncherArgs(bad), bad.join(' ')).toBe('string');
    }
  });

  it('never echoes an unknown argument past forty characters', () => {
    const refused = parseLauncherArgs(['--binary', 'b', `--${'x'.repeat(200)}`]);
    expect(typeof refused === 'string' && refused.length < 100).toBe(true);
  });
});

describe('onlyList', () => {
  it('names the three hosts a device may ask for on the one port, and nothing else', () => {
    expect(onlyList(8766)).toBe('localhost,8766,0,127.0.0.1,8766,0,bs-local.com,8766,0');
  });
});

describe('readKey', () => {
  it('needs both variables, plainly shaped, and names the one that is wrong', () => {
    expect(readKey({ BROWSERSTACK_USERNAME: USER, BROWSERSTACK_ACCESS_KEY: KEY })).toEqual(key);
    const noUser = readKey({ BROWSERSTACK_ACCESS_KEY: KEY });
    const noKey = readKey({ BROWSERSTACK_USERNAME: USER });
    expect(noUser).toContain('BROWSERSTACK_USERNAME');
    expect(noKey).toContain('BROWSERSTACK_ACCESS_KEY');
    // The reader the CI step uses: a refusal never holds either value.
    for (const refusal of [noUser, noKey].map(String)) {
      expect(refusal).not.toContain(KEY);
      expect(refusal).not.toContain(USER);
    }
    expect(readKey({ BROWSERSTACK_USERNAME: USER, BROWSERSTACK_ACCESS_KEY: '' })).toContain(
      'BROWSERSTACK_ACCESS_KEY',
    );
  });

  it('refuses a value that could end the YAML string early, and never prints it', () => {
    for (const odd of ['abc"def12345', 'abc\ndef12345', 'short', 'a b c d e f g h']) {
      const refused = readKey({ BROWSERSTACK_USERNAME: USER, BROWSERSTACK_ACCESS_KEY: odd });
      expect(typeof refused).toBe('string');
      expect(typeof refused === 'string' ? refused : '').not.toContain(odd);
    }
  });
});

describe('readKeyFile', () => {
  it('reads the saved key, and a refusal names the file and no value in it', () => {
    const root = mkdtempSync(join(tmpdir(), 'key-file-'));
    try {
      const file = join(root, 'browserstack.env');
      expect(readKeyFile(file)).toContain('no credential file');
      writeFileSync(file, `BROWSERSTACK_USERNAME=${USER}\nBROWSERSTACK_ACCESS_KEY="${KEY}"\n`);
      expect(readKeyFile(file)).toEqual(key);
      for (const text of [
        `BROWSERSTACK_ACCESS_KEY=${KEY}\n`,
        `BROWSERSTACK_USERNAME=${USER}\nBROWSERSTACK_ACCESS_KEY=${KEY}"odd\n`,
      ]) {
        writeFileSync(file, text);
        const refused = readKeyFile(file);
        expect(typeof refused).toBe('string');
        expect(refused).not.toContain(KEY);
        expect(refused).not.toContain(USER);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('stopping a bridge that has no terminal', () => {
  it('stops when asked or when its hour is up, and not before', () => {
    const hour = 60 * 60 * 1000;
    expect(stopReason(false, hour - 1)).toBeUndefined();
    expect(stopReason(true, 0)).toMatch(/asked/);
    expect(stopReason(false, hour)).toMatch(/hour/);
  });

  it('--stop is answered when the bridge takes the request away, and says so when none does', async () => {
    const root = mkdtempSync(join(tmpdir(), 'stop-'));
    try {
      const file = join(root, 'launcher', 'stop');
      const answered = await requestStop(file, () => {
        expect(existsSync(file)).toBe(true);
        rmSync(file);
        return Promise.resolve();
      });
      expect(answered).toBe(true);
      expect(await requestStop(file, () => Promise.resolve())).toBe(false);
      // It stays: a bridge still building its site has yet to look, and must not open afterwards.
      expect(existsSync(file)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the binary’s command line', () => {
  it('carries the config file path and the one port, and no element holds the key', () => {
    const args = binaryArgs({ configFile: '/t/local.yml', logFile: '/r/tunnel.log', port: 8766 });
    expect(args).toEqual([
      '--config-file',
      '/t/local.yml',
      '--only',
      onlyList(8766),
      '--log-file',
      '/r/tunnel.log',
      '--disable-dashboard',
    ]);
    expect(args.some((arg) => arg.includes(KEY))).toBe(false);
  });
});

describe('writeConfigFile', () => {
  it('holds the key, is mode 0600 in its own folder where modes apply, and removes itself', () => {
    const config = writeConfigFile(KEY);
    try {
      expect(readFileSync(config.path, 'utf8')).toBe(configFileText(KEY));
      if (process.platform !== 'win32') {
        expect(statSync(config.path).mode & 0o777).toBe(0o600);
        expect(statSync(dirname(config.path)).mode & 0o777).toBe(0o700);
      }
    } finally {
      config.remove();
    }
    expect(existsSync(config.path)).toBe(false);
    expect(existsSync(dirname(config.path))).toBe(false);
    expect(() => {
      config.remove();
    }).not.toThrow();
  });
});

describe('writeConfigFile on a disk that fails', () => {
  it('leaves nothing behind when the write stops halfway', async () => {
    const root = mkdtempSync(join(tmpdir(), 'full-disk-'));
    for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, root);
    vi.resetModules();
    vi.doMock('node:fs', async (original) => ({
      ...(await original<typeof import('node:fs')>()),
      writeFileSync: (path: string, text: string) => {
        writeFileSync(path, text.slice(0, -4));
        throw new Error('disk full');
      },
    }));
    try {
      const fresh = await import('./browserstack-local.ts');
      expect(() => fresh.writeConfigFile(KEY)).toThrow('disk full');
      expect(readdirSync(root)).toEqual([]);
    } finally {
      vi.doUnmock('node:fs');
      vi.resetModules();
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('sweepStaleConfigs', () => {
  it('removes a launcher folder holding only local.yml, and leaves every other folder alone', () => {
    const root = mkdtempSync(join(tmpdir(), 'sweep-'));
    try {
      // Names with no pid in them are an older launcher's: judged by age.
      mkdirSync(join(root, 'bs-local-aaa'));
      writeFileSync(join(root, 'bs-local-aaa', 'local.yml'), 'key: "x"\n');
      mkdirSync(join(root, 'bs-local-bbb'));
      writeFileSync(join(root, 'bs-local-bbb', 'local.yml'), 'key: "x"\n');
      writeFileSync(join(root, 'bs-local-bbb', 'notes.txt'), 'mine');
      mkdirSync(join(root, 'other'));
      writeFileSync(join(root, 'other', 'local.yml'), 'key: "x"\n');
      writeFileSync(join(root, 'bs-local-file'), 'not a folder');
      // A folder this minute may belong to a launcher that has not started its binary yet.
      expect(sweepStaleConfigs(root)).toBe(0);
      expect(existsSync(join(root, 'bs-local-aaa'))).toBe(true);
      // Ten minutes on, it is abandoned.
      expect(sweepStaleConfigs(root, Date.now() + 10 * 60 * 1000)).toBe(1);
      expect(existsSync(join(root, 'bs-local-aaa'))).toBe(false);
      expect(existsSync(join(root, 'bs-local-bbb', 'notes.txt'))).toBe(true);
      // A pid in the name: a folder of a live process stays however old, one of an ended process goes.
      const live = `bs-local-${String(process.pid)}-xyz`;
      const dead = 'bs-local-999999999-xyz';
      for (const name of [live, dead]) {
        mkdirSync(join(root, name));
        writeFileSync(join(root, name, 'local.yml'), 'key: "x"\n');
      }
      expect(sweepStaleConfigs(root, Date.now() + 10 * 60 * 1000)).toBe(1);
      expect(existsSync(join(root, live))).toBe(true);
      expect(existsSync(join(root, dead))).toBe(false);
      expect(existsSync(join(root, 'other', 'local.yml'))).toBe(true);
      expect(existsSync(join(root, 'bs-local-file'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('sweepStaleLogs', () => {
  it('removes the folders of bridges that have ended, and an unnamed one only when none runs', () => {
    const root = mkdtempSync(join(tmpdir(), 'sweep-logs-'));
    try {
      const add = (name: string, file = 'tunnel.log'): void => {
        mkdirSync(join(root, name), { recursive: true });
        writeFileSync(join(root, name, file), 'a made-up log\n');
      };
      for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, root);
      const live = basename(makeLogFolder());
      const unnamed = 'bridge-log-abc123';
      add(live);
      add('bridge-log-999999999-xyz');
      add(unnamed);
      add('bridge-log-999999999-abc');
      add('bridge-log-999999999-abc', 'notes.txt');
      add('other');
      expect(sweepStaleLogs(root)).toBe(1);
      const kept = ['bridge-log-999999999-abc', 'other'];
      expect(readdirSync(root).sort()).toEqual([live, unnamed, ...kept].sort());
      // A bridge of the older kind has a pid on its config folder alone.
      rmSync(join(root, live), { recursive: true });
      const config = `bs-local-${String(process.pid)}-xyz`;
      add(config, 'local.yml');
      expect(sweepStaleLogs(root)).toBe(0);
      rmSync(join(root, config), { recursive: true });
      expect(sweepStaleLogs(root)).toBe(1);
      expect(readdirSync(root).sort()).toEqual([...kept].sort());
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('scrubLogFile', () => {
  it('removes the key and the username from the binary’s own log, and tolerates no log', () => {
    const root = mkdtempSync(join(tmpdir(), 'scrub-'));
    try {
      const log = join(root, 'tunnel.log');
      const filler = 'a long diagnostic line '.repeat(20);
      writeFileSync(log, `start as ${USER}\nconfig key ${KEY}\n${filler}\nfine line\n`);
      scrubLogFile(log, key);
      const text = readFileSync(log, 'utf8');
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(USER);
      // The log keeps its lines and its length: it is what the owner reads when the tunnel fails.
      expect(text.split('\n')).toHaveLength(5);
      expect(text).toContain(filler);
      expect(text).toContain('fine line');
      expect(() => {
        scrubLogFile(join(root, 'absent.log'), key);
      }).not.toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/** A fake binary: prints the lines it is given (one echoing the key, as a careless one might), then exits. */
function fakeTunnel(lines: readonly string[], code: number | null): Tunnel {
  return {
    onLine: (listener) => {
      for (const line of lines) listener(line);
    },
    exited: Promise.resolve(code),
    stop: () => undefined,
  };
}

describe('runTunnel — a fake key and a refused connection', () => {
  it('finds the key in no printed line and no file left behind, and returns the failure code', async () => {
    const printed: string[] = [];
    let config: ConfigFile | undefined;
    let started: readonly string[] = [];
    const code = await runTunnel(
      key,
      { binary: '/b/BrowserStackLocal', port: 8766 },
      '/r/tunnel.log',
      {
        writeConfig: (accessKey) => {
          config = writeConfigFile(accessKey);
          return config;
        },
        start: (_binary, args) => {
          started = args;
          return fakeTunnel(
            [`connecting with ${KEY} as ${USER}`, `connection refused for ${KEY}`],
            1,
          );
        },
        print: (line) => printed.push(line),
      },
    );
    expect(code).toBe(1);
    expect(printed).toHaveLength(2);
    expect(printed.join('\n')).not.toContain(KEY);
    expect(printed.join('\n')).not.toContain(USER);
    expect(started.some((arg) => arg.includes(KEY))).toBe(false);
    expect(config).toBeDefined();
    expect(existsSync(config?.path ?? '')).toBe(false);
  });

  it('removes the config file when the binary cannot be started', async () => {
    let config: ConfigFile | undefined;
    await expect(
      runTunnel(key, { binary: '/none', port: 8766 }, '/r/tunnel.log', {
        writeConfig: (accessKey) => {
          config = writeConfigFile(accessKey);
          return config;
        },
        start: () => {
          throw new Error('spawn failed');
        },
        print: () => undefined,
      }),
    ).rejects.toThrow('spawn failed');
    expect(existsSync(config?.path ?? '')).toBe(false);
  });

  it('removes the config file on a hard exit too, and stops listening once it has ended', async () => {
    const before = process.listeners('exit');
    const added = () => process.listeners('exit').filter((listener) => !before.includes(listener));
    let left: boolean | undefined;
    await runTunnel(key, { binary: '/b', port: 8766 }, '/r/t.log', {
      writeConfig: writeConfigFile,
      start: (_binary, args) => {
        for (const listener of added()) listener.call(process, 1);
        left = existsSync(args[args.indexOf('--config-file') + 1] ?? '');
        return fakeTunnel([], 0);
      },
      print: () => undefined,
    });
    expect(left).toBe(false);
    expect(added()).toEqual([]);
  });

  it('hands the caller a way to stop the binary, for a signal', async () => {
    let stopped = false;
    let handle: (() => void) | undefined;
    await runTunnel(
      key,
      { binary: '/b', port: 8766 },
      '/r/t.log',
      {
        writeConfig: writeConfigFile,
        start: () => ({
          onLine: () => undefined,
          exited: Promise.resolve(null),
          stop: () => {
            stopped = true;
          },
        }),
        print: () => undefined,
      },
      (stop) => {
        handle = stop;
      },
    );
    handle?.();
    expect(stopped).toBe(true);
  });

  it('treats a signal exit as a failure', async () => {
    const code = await runTunnel(key, { binary: '/b', port: 8766 }, '/r/t.log', {
      writeConfig: writeConfigFile,
      start: () => fakeTunnel([], null),
      print: () => undefined,
    });
    expect(code).toBe(1);
  });
});

describe('startBinary — a real child process in place of the binary', () => {
  it('gives the program no BrowserStack variable, and sends what it says to the log', async () => {
    const root = mkdtempSync(join(tmpdir(), 'start-'));
    vi.stubEnv('BROWSERSTACK_ACCESS_KEY', KEY);
    vi.stubEnv('BROWSERSTACK_USERNAME', USER);
    try {
      const log = join(root, 'tunnel.log');
      const program =
        "console.log('names', Object.keys(process.env).filter((n) => /^browserstack_/i.test(n)).length)";
      expect(await startBinary(process.execPath, ['-e', program], log).exited).toBe(0);
      expect(readFileSync(log, 'utf8')).toBe('names 0\n');
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('ends the program when it is told to stop', async () => {
    const root = mkdtempSync(join(tmpdir(), 'stop-binary-'));
    try {
      // It waits on nothing that comes, so only `stop` can end it.
      const forever = 'setInterval(() => {}, 1_000_000)';
      const running = startBinary(process.execPath, ['-e', forever], join(root, 'tunnel.log'));
      running.stop();
      expect(await running.exited).not.toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
