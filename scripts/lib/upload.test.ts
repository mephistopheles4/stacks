/**
 * The two things the deploy checks about its upload that a test can reach
 * without deploying: which cf is installed, and what environment it gets.
 *
 * `scripts/deploy.ts` runs at import, so neither can be driven through it; both
 * live in `./upload.ts` for that reason. Only the last case starts a process:
 * a trivial child, to prove `runShell` hands over the environment it is given.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../../packages/cli/src/env.ts';
import { runShell } from './run.ts';
import { pinIn, pinMismatch, uploadEnv, versionIn } from './upload.ts';

describe('versionIn and pinIn — the two manifests the refusal compares', () => {
  it('read a version or cf’s pin, and nothing else', () => {
    expect(versionIn('{"version":"1.0.0"}')).toBe('1.0.0');
    expect(pinIn('{"devDependencies":{"cf":"1.0.0"}}')).toBe('1.0.0');
    for (const unreadable of [undefined, '', '{', '{}', '{"version":4}', '[]']) {
      expect(versionIn(unreadable), String(unreadable)).toBeUndefined();
    }
    for (const unpinned of [undefined, '{', '{}', '{"devDependencies":{"cf":1}}']) {
      expect(pinIn(unpinned), String(unpinned)).toBeUndefined();
    }
    expect(pinIn('{"dependencies":{"cf":"1.0.0"}}')).toBeUndefined();
    expect(pinIn('{"devDependencies":{"other-cli":"1.0.0"}}')).toBeUndefined();
  });
});

describe('pinMismatch — the deploy refuses a cf that is not the pinned one', () => {
  it('says nothing when the installed version is the pin, and names both when it is not', () => {
    expect(pinMismatch('1.0.0', '1.0.0')).toBeUndefined();

    const stale = pinMismatch('0.9.0', '1.0.0');
    expect(stale).toContain('cf 0.9.0');
    expect(stale).toContain('1.0.0');

    // Nothing installed is a mismatch too, not a pass: there is no cf at the path
    // the scripts run.
    expect(pinMismatch(undefined, '1.0.0')).toContain('1.0.0');
    expect(pinMismatch(undefined, undefined)).toBe(
      'package.json does not pin cf as a devDependency',
    );
  });
});

describe('uploadEnv — the upload gets no .env key it does not need', () => {
  let dir: string | undefined;

  afterEach(() => {
    vi.unstubAllEnvs();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('drops what loadEnv set, keeps cf’s names and the shell’s, and pins telemetry off', () => {
    dir = mkdtempSync(join(tmpdir(), 'stacks-upload-env-'));
    const file = join(dir, '.env');
    writeFileSync(
      file,
      [
        'GOOGLE_BOOKS_API_KEY=planted-key',
        'STACKS_VAULT=/planted/vault',
        'CLOUDFLARE_API_TOKEN=planted-token',
        'SET_BY_THE_SHELL=from-the-file',
        'CF_SEND_TELEMETRY=from-the-file',
        'CF_DELEGATION=',
        'CF_PROFILE=planted-profile',
      ].join('\n'),
    );
    vi.stubEnv('CF_PROFILE', undefined);
    vi.stubEnv('CF_DELEGATION', undefined);
    vi.stubEnv('SET_BY_THE_SHELL', 'from-the-shell');
    vi.stubEnv('CF_SEND_TELEMETRY', 'true');
    vi.stubEnv('GOOGLE_BOOKS_API_KEY', undefined);
    vi.stubEnv('STACKS_VAULT', undefined);
    vi.stubEnv('CLOUDFLARE_API_TOKEN', undefined);

    const loaded = loadEnv(file);
    const env = uploadEnv(process.env, loaded);

    expect(loaded).toEqual(
      expect.arrayContaining(['GOOGLE_BOOKS_API_KEY', 'STACKS_VAULT', 'CLOUDFLARE_API_TOKEN']),
    );
    expect(env['GOOGLE_BOOKS_API_KEY']).toBeUndefined();
    expect(env['STACKS_VAULT']).toBeUndefined();
    expect(env['CLOUDFLARE_API_TOKEN']).toBe('planted-token');
    expect(env['SET_BY_THE_SHELL']).toBe('from-the-shell');
    expect(env['CF_SEND_TELEMETRY']).toBe('false');
    expect(env['DO_NOT_TRACK']).toBe('1');
    expect(env['CF_DELEGATION']).toBe('1');
    expect(env['CF_PROFILE']).toBe('planted-profile');
    expect(env['PATH'] ?? env['Path']).toBeDefined();
  });

  it('keeps one spelling of each forced switch, the override, as Windows would read one', () => {
    // A plain object keeps both spellings apart, as Windows would not.
    const env = uploadEnv(
      {
        CLOUDFLARE_API_TOKEN: 'planted-token',
        CF_AUTH_PROFILE_X: 'kept',
        GOOGLE_BOOKS_API_KEY: 'planted-key',
        Cf_Send_Telemetry: 'true',
        Do_Not_Track: '0',
        Cf_Delegation: '',
        INVENTED_CF_KEY: 'planted-key',
        KEPT: '1',
      },
      ['CLOUDFLARE_API_TOKEN', 'CF_AUTH_PROFILE_X', 'GOOGLE_BOOKS_API_KEY', 'INVENTED_CF_KEY'],
    );
    // Only a name that starts as one of cf's is cf's.
    expect(env['INVENTED_CF_KEY']).toBeUndefined();
    expect(env['CLOUDFLARE_API_TOKEN']).toBe('planted-token');
    expect(env['CF_AUTH_PROFILE_X']).toBe('kept');
    expect(env['GOOGLE_BOOKS_API_KEY']).toBeUndefined();
    expect(env['KEPT']).toBe('1');
    for (const name of ['CF_SEND_TELEMETRY', 'DO_NOT_TRACK', 'CF_DELEGATION']) {
      expect(Object.keys(env).filter((k) => k.toUpperCase() === name)).toEqual([name]);
    }
    expect(env['CF_SEND_TELEMETRY']).toBe('false');
    expect(env['DO_NOT_TRACK']).toBe('1');
    expect(env['CF_DELEGATION']).toBe('1');
  });

  it('is what runShell hands the child when it is given as the whole environment', () => {
    dir = mkdtempSync(join(tmpdir(), 'stacks-upload-run-'));
    const out = join(dir, 'seen.txt');
    vi.stubEnv('STACKS_PROBE', 'from-the-shell');
    const probe = join(dir, 'probe.cjs');
    writeFileSync(
      probe,
      "require('fs').writeFileSync(process.argv[2], String(process.env.STACKS_PROBE));",
    );
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const bare = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => name !== 'STACKS_PROBE'),
    );
    try {
      runShell('node', [probe, out], { wholeEnv: bare });
      expect(readFileSync(out, 'utf8')).toBe('undefined');
      runShell('node', [probe, out], {});
      expect(readFileSync(out, 'utf8')).toBe('from-the-shell');
    } finally {
      quiet.mockRestore();
    }
  });
});
