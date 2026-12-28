/**
 * The confinement probe (ADR-0165): the files it writes are the ones G20 refuses in a
 * production build. A person reads its answer; no test here runs it in a browser.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PROBE_PAGE_PATH,
  PROBE_PAGE_SCRIPT,
  PROBE_TARGET_SOURCE,
  PROBE_WORKER_SOURCE,
  policyMetaOf,
  probePage,
  writeProbe,
} from './confinement-probe.ts';
import { CONFINEMENT_PROBE_MARKER, KTX2_WORKER_POLICY } from './public-build.ts';

describe('the probe’s sources', () => {
  it('carry the marker G20 refuses in a production build', () => {
    for (const text of [PROBE_WORKER_SOURCE, PROBE_TARGET_SOURCE, PROBE_PAGE_SCRIPT]) {
      expect(text).toContain(CONFINEMENT_PROBE_MARKER);
    }
    expect(probePage('<meta http-equiv="content-security-policy" content="x">')).not.toContain(
      'undefined',
    );
  });

  it('parse as scripts', () => {
    for (const text of [PROBE_WORKER_SOURCE, PROBE_TARGET_SOURCE, PROBE_PAGE_SCRIPT]) {
      expect(() => new Script(text)).not.toThrow();
    }
  });
});

describe('policyMetaOf', () => {
  it('finds the policy meta tag and nothing else', () => {
    const tag = '<meta http-equiv="content-security-policy" content="default-src \'none\'">';
    expect(policyMetaOf(`<head>${tag}</head>`)).toBe(tag);
    expect(policyMetaOf('<head><meta charset="utf-8"></head>')).toBeUndefined();
  });
});

describe('writeProbe', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function scratch(): string {
    const dir = mkdtempSync(join(tmpdir(), 'probe-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'rooms', 'basis'), { recursive: true });
    writeFileSync(join(dir, 'rooms', 'basis', 'ktx2-worker.js'), 'REAL WORKER');
    writeFileSync(
      join(dir, 'index.html'),
      '<head><meta http-equiv="content-security-policy" content="script-src \'self\'"></head>',
    );
    writeFileSync(
      join(dir, '_headers'),
      `/rooms/basis/ktx2-worker.js\n  Content-Security-Policy: ${KTX2_WORKER_POLICY}\n`,
    );
    return dir;
  }

  it('replaces the worker at its own path with the probe, and adds the target and the page', () => {
    const dir = scratch();
    writeProbe(dir, false);
    expect(readFileSync(join(dir, 'rooms', 'basis', 'ktx2-worker.js'), 'utf8')).toBe(
      PROBE_WORKER_SOURCE,
    );
    expect(
      readFileSync(join(dir, ...PROBE_PAGE_PATH.split('/').filter(Boolean)), 'utf8'),
    ).toContain('content-security-policy');
    expect(readFileSync(join(dir, '_headers'), 'utf8')).toContain(KTX2_WORKER_POLICY);
  });

  it('loosens the worker’s policy for the control, so the probe must come back red', () => {
    const dir = scratch();
    writeProbe(dir, true);
    const headers = readFileSync(join(dir, '_headers'), 'utf8');
    expect(headers).not.toContain(KTX2_WORKER_POLICY);
    expect(headers).not.toContain("default-src 'none'");
  });

  it('refuses a scratch folder with no policy meta or no worker policy to loosen', () => {
    const dir = scratch();
    writeFileSync(join(dir, 'index.html'), '<head></head>');
    expect(() => {
      writeProbe(dir, false);
    }).toThrow('policy meta');
    const other = scratch();
    writeFileSync(join(other, '_headers'), '/x\n  X-Test: 1\n');
    expect(() => {
      writeProbe(other, true);
    }).toThrow('worker policy');
  });
});
