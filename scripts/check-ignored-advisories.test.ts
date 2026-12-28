/**
 * `scripts/check-ignored-advisories.ts` as CI runs it: what it asks GitHub and npm for, and the
 * code it ends with. The entry runs as it is imported, so each test imports a fresh copy with the
 * workspace file, `fetch` and npm replaced. Every advisory and package here is made up, and nothing
 * is sent. The judgement itself is tested in `gates/ignored-advisories.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ID = 'GHSA-aaaa-bbbb-cccc';
const ENTRY = `auditConfig:\n  ignoreGhsas:\n    - ${ID}  # 2026-10-06, made up\n`;

const advisory = (name = 'made-up-pkg', range = '>= 1.0.0, < 1.2.0'): unknown => ({
  vulnerabilities: [{ package: { ecosystem: 'npm', name }, vulnerable_version_range: range }],
});

/** What npm answers: the full list of versions, then the ones inside the range. */
interface Npm {
  readonly all: string;
  readonly affected: string;
}
const NO_FIX: Npm = { all: '["1.0.0","1.1.0"]', affected: '["1.0.0","1.1.0"]' };
const FIXED: Npm = { all: '["1.0.0","1.1.0","1.2.0"]', affected: '["1.0.0","1.1.0"]' };

let printed: string[];
let asked: string[];
let npmCalls: string[];
let before: typeof process.exitCode;

interface World {
  readonly workspace?: string;
  readonly npm?: Npm;
  readonly reply?: () => Response;
  /** Replaces the reader of the advisory record, to hand the npm call a value it must refuse. */
  readonly spec?: { readonly name: string; readonly range: string };
}

async function runEntry(world: World = {}): Promise<typeof process.exitCode> {
  const { workspace = ENTRY, npm = NO_FIX, spec } = world;
  const reply = world.reply ?? (() => Response.json(advisory()));
  const answer = (line: string): string => {
    npmCalls.push(line);
    return /\bversions\b/.test(line) ? npm.all : npm.affected;
  };
  vi.resetModules();
  vi.doMock('node:fs', async (original) => ({
    ...(await original<typeof import('node:fs')>()),
    readFileSync: () => workspace,
  }));
  vi.doMock('node:child_process', async (original) => ({
    ...(await original<typeof import('node:child_process')>()),
    execSync: (line: string) => answer(line),
    execFileSync: (file: string, args: string[]) => answer([file, ...args].join(' ')),
  }));
  vi.doMock('./lib/repo-root.ts', () => ({ REPO_ROOT: '/made-up' }));
  if (spec !== undefined) {
    vi.doMock('./lib/ignore-ghsas.ts', async (original) => ({
      ...(await original<typeof import('./lib/ignore-ghsas.ts')>()),
      npmEntriesOf: () => [spec],
    }));
  }
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return Promise.resolve(reply());
  });
  process.exitCode = undefined;
  await import('./check-ignored-advisories.ts');
  return process.exitCode;
}

beforeEach(() => {
  before = process.exitCode;
  printed = [];
  asked = [];
  npmCalls = [];
  const keep = (line: unknown): void => {
    printed.push(String(line));
  };
  vi.spyOn(console, 'log').mockImplementation(keep);
  vi.spyOn(console, 'error').mockImplementation(keep);
});

afterEach(() => {
  process.exitCode = before;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const path of [
    'node:fs',
    'node:child_process',
    './lib/repo-root.ts',
    './lib/ignore-ghsas.ts',
  ]) {
    vi.doUnmock(path);
  }
});

describe('an ignored advisory', () => {
  it('passes while npm lists no fix, having asked about that advisory and that package', async () => {
    expect(await runEntry()).toBe(0);
    expect(asked).toEqual([`https://api.github.com/advisories/${ID}`]);
    expect(npmCalls).toHaveLength(2);
    for (const line of npmCalls) expect(line).toContain('made-up-pkg');
    expect(npmCalls[1]).toContain('>= 1.0.0 < 1.2.0');
  });

  it('fails once a fix is published, and names it', async () => {
    expect(await runEntry({ npm: FIXED })).toBe(1);
    expect(printed.join('\n')).toContain('made-up-pkg@1.2.0');
  });

  it('fails when it is written in a form the reader does not know', async () => {
    expect(await runEntry({ workspace: `auditConfig:\n  ignoreGhsas:\n    - ${ID}\n` })).toBe(1);
    expect(printed.join('\n')).toContain('no date');
  });

  it('passes a workspace that ignores nothing, and asks nobody', async () => {
    expect(await runEntry({ workspace: 'packages:\n  - x\n' })).toBe(0);
    expect(asked).toEqual([]);
  });
});

describe('a lookup that cannot be trusted', () => {
  it('fails when GitHub refuses, whatever the refusal carries', async () => {
    expect(await runEntry({ reply: () => Response.json(advisory(), { status: 403 }) })).toBe(1);
    expect(printed.join('\n')).toContain('403');
  });

  it('fails when the request itself fails', async () => {
    const reply = (): Response => {
      throw new Error('made-up outage');
    };
    expect(await runEntry({ reply })).toBe(1);
    expect(printed.join('\n')).toContain('lookup failed');
  });

  it('fails when npm answers with nothing', async () => {
    expect(await runEntry({ npm: { all: '', affected: '' } })).toBe(1);
  });
});

describe('what reaches npm', () => {
  it.each([
    ['a character outside a version range', { name: 'made-up-pkg', range: '1.0.0"&x' }],
    ['a first character outside a package name', { name: '%made-up', range: '1.0.0' }],
    ['a leading dash', { name: '-made-up', range: '1.0.0' }],
  ])('is refused with %s, before npm is started', async (_what, spec) => {
    expect(await runEntry({ spec })).toBe(1);
    expect(npmCalls.filter((line) => /["%&]|npm view "?-/.test(line.replace(/"/g, '')))).toEqual(
      [],
    );
    expect(printed.join('\n')).toContain('refusing to run npm view');
  });
});
