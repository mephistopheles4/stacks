import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  browserstackSigningKey,
  dearmor,
  downloadBinary,
  downloadWindowsBinary,
  LOCAL_BINARY,
  WINDOWS_BINARY,
  type SigningKey,
  type WindowsSignature,
} from './local-binary.ts';
import { REPO_ROOT } from './repo-root.ts';

describe('the signed binary', () => {
  const fixture = (name: string): string =>
    readFileSync(join(REPO_ROOT, 'fixtures', 'local-binary', name), 'utf8');
  const vendor: SigningKey = {
    armored: fixture('vendor-key.asc'),
    fingerprint: 'EB16984C406FEABF2D4A465205786670302D32FB',
  };
  const lapsed: SigningKey = {
    armored: fixture('lapsed-key.asc'),
    fingerprint: 'B2C09EFE84582BBB40D64F10BE8E9E6F9620A106',
  };
  const revoked: SigningKey = {
    armored: fixture('revoked-key.asc'),
    fingerprint: '95AEA36FCFFECEA259E938CBF33E161C810C6D43',
  };
  const signed = {
    binary: 'pretend binary\n',
    sums: fixture('sums'),
    signature: fixture('good.asc'),
  };

  /** Serves the three files (`undefined` is a 404) and reports what came back and what was written. */
  async function download(
    served: Partial<Record<keyof typeof signed, string | undefined>>,
    key: SigningKey = vendor,
  ): Promise<{
    readonly outcome: string;
    readonly written: string | undefined;
    readonly asked: string[];
  }> {
    const dir = mkdtempSync(join(tmpdir(), 'signed-test-'));
    const files = { ...signed, ...served };
    const asked: string[] = [];
    const get = (url: string, init: RequestInit): Promise<Response> => {
      expect(init.redirect).toBe('error');
      asked.push(url);
      const name = url.split('/').at(-1);
      const body =
        name === LOCAL_BINARY.name
          ? files.binary
          : name === LOCAL_BINARY.sums
            ? files.sums
            : files.signature;
      return Promise.resolve(
        new Response(body ?? null, { status: body === undefined ? 404 : 200 }),
      );
    };
    try {
      const outcome = await downloadBinary(dir, get, key).then(
        ({ line }) => line,
        (error: unknown) => `refused: ${(error as Error).message}`,
      );
      return {
        outcome,
        written: existsSync(join(dir, 'BrowserStackLocal'))
          ? readFileSync(join(dir, 'BrowserStackLocal'), 'utf8')
          : undefined,
        asked,
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('is kept when its hash is in a list the pinned key signed, from one https host', async () => {
    const { outcome, written, asked } = await download({});
    expect(outcome).toMatch(/signed for on 2026-12-01, SHA-256 530f2072/);
    expect(written).toBe(signed.binary);
    expect(new Set(asked.map((url) => new URL(url).origin))).toEqual(
      new Set(['https://local-downloads.browserstack.com']),
    );
  });

  it.each([
    ['a changed binary', { binary: 'other bytes' }, vendor, 'not the one BrowserStack signed for'],
    [
      'a changed list',
      { sums: fixture('sums').replace('530f', '530e') },
      vendor,
      'no valid signature',
    ],
    [
      'a list signed by another key',
      { signature: fixture('other-signer.asc') },
      vendor,
      'not the pinned one',
    ],
    ['a missing signature', { signature: undefined }, vendor, 'SHA256SUMS.asc answered HTTP 404'],
    ['an empty signature', { signature: '' }, vendor, 'no valid signature'],
    ['a missing list', { sums: undefined }, vendor, 'SHA256SUMS answered HTTP 404'],
    [
      'an expired signature',
      { signature: fixture('expired.asc') },
      vendor,
      'signature that has expired',
    ],
    ['a revoked key', { signature: fixture('revoked-signer.asc') }, revoked, 'no valid signature'],
    [
      'a list naming the binary twice',
      { sums: fixture('sums-twice'), signature: fixture('twice.asc') },
      vendor,
      'exactly once',
    ],
    ['an expired key', { signature: fixture('lapsed-signer.asc') }, lapsed, 'key that has expired'],
    [
      'a signed list without the binary',
      { sums: fixture('sums-no-x64'), signature: fixture('no-x64.asc') },
      vendor,
      'does not name the Local binary',
    ],
    [
      'a key file that is not the stated key',
      {},
      { ...vendor, fingerprint: lapsed.fingerprint },
      'no valid signature',
    ],
  ])('refuses %s, and writes nothing', async (_what, served, key, why) => {
    const { outcome, written } = await download(served, key);
    expect(outcome).toMatch(/^refused: /);
    expect(outcome).toContain(why);
    expect(written).toBeUndefined();
  });

  it('refuses when gpgv cannot be run', async () => {
    vi.stubEnv('PATH', '');
    vi.stubEnv('Path', '');
    try {
      const { outcome, written } = await download({});
      expect(outcome).toContain('gpgv could not be run');
      expect(written).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('pins BrowserStack’s own key: the committed file has the fingerprint its docs give', () => {
    const key = browserstackSigningKey();
    const packets = dearmor(key.armored);
    // The first packet is the primary key: a one-byte tag, a one-byte length, then the body a v4
    // fingerprint is taken over (RFC 9580, 5.5.4).
    const body = packets.subarray(2, 2 + (packets[1] ?? 0));
    const fingerprint = createHash('sha1')
      .update(Buffer.from([0x99, 0, body.length]))
      .update(body)
      .digest('hex')
      .toUpperCase();
    expect(fingerprint).toBe('2F33AD14CAECB66DC20CF5F40B2DE38DBDE36F90');
    expect(key.fingerprint).toBe(fingerprint);
  });
});

describe('the Windows binary, which BrowserStack code-signs (ADR-0283)', () => {
  const good: WindowsSignature = {
    status: 'Valid',
    kind: 'Authenticode',
    subject: 'CN="BrowserStack, Inc.", O="BrowserStack, Inc.", S=Texas, C=US',
  };

  /** Serves the program and has Windows say `signature` of it; reports what was kept. */
  async function download(signature: WindowsSignature | undefined, status = 200) {
    const dir = mkdtempSync(join(tmpdir(), 'windows-signed-test-'));
    const asked: string[] = [];
    try {
      const outcome = await downloadWindowsBinary(
        dir,
        (url, init) => {
          expect(init.redirect).toBe('error');
          asked.push(url);
          return Promise.resolve(new Response('pretend program', { status }));
        },
        (path) => {
          expect(readFileSync(path, 'utf8')).toBe('pretend program');
          return signature;
        },
      ).then(
        ({ line }) => line,
        (error: unknown) => `refused: ${(error as Error).message}`,
      );
      return { outcome, asked, left: readdirSync(dir) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('is kept when Windows calls the signature valid and BrowserStack is the signer', async () => {
    const { outcome, asked, left } = await download(good);
    expect(outcome).toMatch(
      /^the Local program is signed by BrowserStack, Inc\., .*SHA-256 [0-9a-f]{64}$/,
    );
    expect(asked).toEqual([WINDOWS_BINARY.url]);
    expect(new URL(WINDOWS_BINARY.url).origin).toBe('https://local-downloads.browserstack.com');
    expect(left).toEqual(['BrowserStackLocal.exe']);
  });

  it.each([
    ['a changed file', { ...good, status: 'HashMismatch' }],
    ['an unsigned file', { status: 'NotSigned', kind: 'None', subject: '' }],
    ['a root Windows does not trust', { ...good, status: 'UnknownError' }],
    ['a catalog signature', { ...good, kind: 'Catalog' }],
    ['another signer', { ...good, subject: 'CN="Other, Inc.", O="Other, Inc.", S=Texas, C=US' }],
    [
      'the name in another field',
      { ...good, subject: 'CN="BrowserStack, Inc.", O=Other, OU="BrowserStack, Inc.", C=US' },
    ],
    [
      'the name quoted inside another company’s',
      { ...good, subject: 'CN=x, O="Other, O=""BrowserStack, Inc."", C=US", C=US' },
    ],
    ['two organisations', { ...good, subject: 'O="BrowserStack, Inc.", O=Other, C=US' }],
    ['the name in another country', { ...good, subject: good.subject.replace('C=US', 'C=ZZ') }],
    ['no answer from Windows', undefined],
  ])('refuses %s, and leaves nothing', async (_what, signature) => {
    const { outcome, left } = await download(signature);
    expect(outcome).toMatch(/^refused: .*not run/);
    expect(left).toEqual([]);
  });

  it('refuses an address that does not answer', async () => {
    const { outcome, left } = await download(good, 403);
    expect(outcome).toContain('HTTP 403');
    expect(left).toEqual([]);
  });
});
