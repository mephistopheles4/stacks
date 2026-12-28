import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { binaryDestination, keepBinary, sharedBinary } from './shared-binary.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'shared-binary-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('sharedBinary', () => {
  it.each([
    ['win32', 'BrowserStackLocal.exe'],
    ['darwin', 'BrowserStackLocal'],
    ['linux', 'BrowserStackLocal'],
  ] as const)('on %s it is the one in the main checkout', (platform, name) => {
    expect(sharedBinary('/main', platform)).toBe(join('/main', 'artifacts', 'browserstack', name));
  });
});

describe('binaryDestination', () => {
  it('reads --shared, --out <path> or nothing, and refuses everything else', () => {
    const shared = { path: sharedBinary('/main', 'linux') };
    expect(binaryDestination(['--shared'], '/main', 'linux')).toEqual(shared);
    expect(binaryDestination(['--out', 'x'], '/main', 'linux')).toEqual({ path: 'x' });
    expect(binaryDestination([], '/main', 'linux')).toEqual({ path: undefined });
    for (const bad of [['--out'], ['--out', 'x', 'y'], ['--shared', 'x'], ['--other']]) {
      expect(typeof binaryDestination(bad, '/main', 'linux'), bad.join(' ')).toBe('string');
    }
  });

  it('refuses --shared on macOS, where the checked program is the Linux one', () => {
    expect(binaryDestination(['--shared'], '/main', 'darwin')).toContain('macOS');
  });
});

describe('keepBinary', () => {
  it('makes the folder, replaces an older copy and leaves nothing beside it', () => {
    const checked = join(root, 'checked');
    const kept = join(root, 'artifacts', 'browserstack', 'program');
    for (const text of ['old', 'new']) {
      writeFileSync(checked, text);
      keepBinary(checked, kept);
      expect(readFileSync(kept, 'utf8')).toBe(text);
    }
    expect(readdirSync(join(kept, '..'))).toEqual(['program']);
    expect(existsSync(checked)).toBe(true);
  });
});
