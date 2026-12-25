import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeOf } from '../../gates/repo.ts';
import { isIgnored, startPhoneView, type PhoneView } from './phone-view.ts';

let folder: string;
let view: PhoneView | undefined;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'stacks-phone-view-'));
});

afterEach(async () => {
  const server = view?.served.server;
  view = undefined;
  if (server !== undefined) await new Promise((resolve) => server.close(resolve));
  rmSync(folder, { recursive: true, force: true });
});

function writePage(outDir: string, text: string): void {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), text);
}

async function start(
  buildSite: (outDir: string) => Promise<void>,
  buildVault: () => Promise<void> = () => Promise.resolve(),
): Promise<PhoneView> {
  view = await startPhoneView({
    folder: join(folder, 'phone'),
    host: '127.0.0.1',
    port: 0,
    buildVault,
    buildSite,
    log: () => undefined,
  });
  return view;
}

/** `node:http` sends the path as written, where `fetch` would tidy it first. */
function ask(path: string): Promise<{ status: number; body: string }> {
  if (view === undefined) throw new Error('no view was opened');
  const { port } = view.served.server.address() as AddressInfo;
  return new Promise((resolve, reject) => {
    get({ host: '127.0.0.1', port, path, agent: false }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, body });
      });
    }).on('error', reject);
  });
}

describe('what the phone is served', () => {
  it('serves the finished build and nothing beside it', async () => {
    writeFileSync(join(folder, 'outside.md'), 'OUTSIDE');
    const { rebuild } = await start((outDir) => {
      writePage(outDir, 'PAGE');
      writePage(join(outDir, 'privacy'), 'PRIVACY');
      return Promise.resolve();
    });
    await rebuild();

    expect(await ask('/')).toEqual({ status: 200, body: 'PAGE' });
    expect(await ask('/privacy')).toEqual({ status: 200, body: 'PRIVACY' });
    for (const path of [
      '/../../outside.md',
      '/%2e%2e/%2e%2e/outside.md',
      '/..%5c..%5coutside.md',
      '/api/chat',
    ]) {
      expect((await ask(path)).status, path).toBe(404);
    }
  });

  it('serves no page left by an earlier run', async () => {
    writePage(join(folder, 'phone', 'a'), 'OLD');
    writePage(join(folder, 'phone', 'b'), 'OLD');
    await start(() => Promise.reject(new Error('no build')));

    expect((await ask('/')).status).toBe(404);
  });

  it('keeps the page up during a build, and takes it down after one fails', async () => {
    let attempt = 0;
    const { rebuild } = await start(async (outDir) => {
      attempt += 1;
      writePage(outDir, `PAGE ${String(attempt)}`);
      if (attempt !== 2) return;
      expect((await ask('/')).body).toBe('PAGE 1');
      throw new Error('broken');
    });
    await rebuild();
    await rebuild();
    expect((await ask('/')).status).toBe(404);

    await rebuild();
    expect((await ask('/')).body).toBe('PAGE 3');
  });

  it('takes the page down when the vault does not build, and builds no site from it', async () => {
    let vaultBuilds = true;
    let sites = 0;
    const { rebuild } = await start(
      (outDir) => {
        sites += 1;
        writePage(outDir, 'PAGE');
        return Promise.resolve();
      },
      () => (vaultBuilds ? Promise.resolve() : Promise.reject(new Error('broken'))),
    );
    await rebuild();
    expect((await ask('/')).status).toBe(200);

    vaultBuilds = false;
    await rebuild();
    expect((await ask('/')).status).toBe(404);
    expect(sites).toBe(1);
  });

  it('builds once more for changes that arrive during a build', async () => {
    let builds = 0;
    const phone = await start((outDir) => {
      builds += 1;
      writePage(outDir, `PAGE ${String(builds)}`);
      if (builds === 1) {
        void phone.rebuild();
        void phone.rebuild();
      }
      return Promise.resolve();
    });
    await phone.rebuild();

    expect(builds).toBe(2);
    expect((await ask('/')).body).toBe('PAGE 2');
  });
});

describe('isIgnored', () => {
  it.each([
    ['generated', true],
    ['generated/tuner.css', true],
    ['generated\\tuner.css', true],
    ['shelf/generated.ts', false],
    ['.obsidian/workspace.json', true],
    ['.trash\\A Book.md', true],
    ['Library/A Book.md', false],
    ['Library', false],
    [null, false],
  ])('%s: %s', (name, ignored) => {
    expect(isIgnored(name)).toBe(ignored);
  });
});

describe('dev:watch', () => {
  it('starts the dev server on this machine alone', () => {
    const code = codeOf('scripts/dev-watch.ts');

    expect(code).toContain("start('site'");
    expect(code).not.toContain('--host');
  });
});
