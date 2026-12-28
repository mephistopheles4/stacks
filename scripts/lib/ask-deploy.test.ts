import { describe, expect, it, vi } from 'vitest';
import {
  bundleLeaks,
  decideAi,
  keyProblem,
  siteKeyProblem,
  liveAiValue,
  observabilityProblems,
  overrideEnv,
  parseAskArgs,
  REAL_GATEWAY,
  withOverrides,
  type AskFlags,
} from './ask-deploy.ts';

/**
 * The committed `packages/ask/cloudflare.config.ts`'s Worker, evaluated as `cf` evaluates it, with
 * a deploy identity in the environment (ADR-0238) and every other name it reads unset.
 */
async function committedAskWorker(): Promise<{
  env: { ASK_GATEWAY_ID: { value: string } };
}> {
  vi.stubEnv('SITE_URL', 'https://books.example.com');
  vi.stubEnv('STACKS_ZONE', 'example.com');
  vi.stubEnv('STACKS_ASK_WORKER', undefined);
  vi.stubEnv('STACKS_SITE_WORKER', undefined);
  vi.stubEnv('STACKS_ASK_AI_ENABLED', undefined);
  vi.stubEnv('STACKS_ASK_GATEWAY_ID', undefined);
  vi.resetModules();
  try {
    const config = (await import('../../packages/ask/cloudflare.config.ts')).default as {
      worker: (ctx: { isPreview: boolean; mode: string | undefined }) => unknown;
    };
    return config.worker({ isPreview: false, mode: undefined }) as {
      env: { ASK_GATEWAY_ID: { value: string } };
    };
  } finally {
    vi.unstubAllEnvs();
  }
}

const flags = (over: Partial<AskFlags> = {}): AskFlags => ({
  dryRun: false,
  aiOff: false,
  aiOn: false,
  anyBranch: false,
  ...over,
});

describe('parseAskArgs', () => {
  it('turns nothing on that was not asked for', () => {
    expect(parseAskArgs([])).toEqual(flags());
  });
  it('reads the flags', () => {
    expect(parseAskArgs(['--dry-run', '--ai-off', '--any-branch'])).toEqual(
      flags({ dryRun: true, aiOff: true, anyBranch: true }),
    );
  });
  it('reads a gateway id', () => {
    expect(parseAskArgs(['--gateway', 'stacks-test'])).toMatchObject({ gateway: 'stacks-test' });
  });
  it.each([
    ['--gateway'],
    ['--gateway', 'Bad Id'],
    ['--gateway', '-x'],
    ['--gateway', 'stacks-test/other'],
    ['--gateway', 'default'],
    ['--gateway', 'stacks-ask'],
    ['--nope'],
    ['--nope', 'stacks-test'],
  ])('refuses %s', (...argv) => {
    expect(parseAskArgs(argv)).toHaveProperty('refusal');
  });
  it('refuses --ai-off with --ai-on', () => {
    expect(parseAskArgs(['--ai-off', '--ai-on'])).toHaveProperty('refusal');
  });
});

describe('liveAiValue', () => {
  it('finds the binding wherever the answer nests it', () => {
    const view = {
      resources: {
        bindings: [
          { name: 'X', text: 'a' },
          { type: 'plain_text', name: 'ASK_AI_ENABLED', text: 'false' },
        ],
      },
    };
    expect(liveAiValue(view)).toBe('false');
  });
  it('is unreadable when the binding is absent or has no string value', () => {
    expect(liveAiValue({ resources: { bindings: [] } })).toBe('unreadable');
    expect(liveAiValue({ name: 'ASK_AI_ENABLED', text: 3 })).toBe('unreadable');
    expect(liveAiValue(null)).toBe('unreadable');
  });
});

describe('decideAi (C18)', () => {
  it('--ai-off deploys with AI off, whatever is live', () => {
    expect(decideAi(flags({ aiOff: true }), 'true')).toEqual({ value: 'false' });
    expect(decideAi(flags({ aiOff: true }), 'unreadable')).toEqual({ value: 'false' });
  });
  it('--ai-on deploys with AI on, even over a switched-off Worker', () => {
    expect(decideAi(flags({ aiOn: true }), 'false')).toEqual({ value: 'true' });
  });
  it('a plain deploy refuses to turn a switched-off Worker back on', () => {
    expect(decideAi(flags(), 'false').refusal).toContain('--ai-on');
  });
  it('a plain deploy refuses when the live value cannot be read', () => {
    expect(decideAi(flags(), 'unreadable').refusal).toContain('could not read');
  });
  it('a plain deploy goes ahead over a live "true", and before any deploy exists', () => {
    expect(decideAi(flags(), 'true')).toEqual({});
    expect(decideAi(flags(), 'none')).toEqual({});
  });
  it('refuses any live value other than the exact string "true"', () => {
    expect(decideAi(flags(), 'TRUE').refusal).toBeDefined();
  });
});

describe('bundleLeaks (C42)', () => {
  it('finds a vault path in any of its spellings', () => {
    const bundles = new Map([
      ['a.js', 'x C:/Users/me/Vault y'],
      ['b.js', 'clean'],
    ]);
    expect(bundleLeaks(bundles, ['C:\\Users\\me\\Vault'])).toEqual(['a.js holds the vault path']);
    expect(bundleLeaks(new Map([['a.js', 'x /abc y']]), ['/abc'])).not.toEqual([]);
  });
  it.each([
    ['C:\\Invented\\Notes', 'C:\\Invented\\Notes'],
    ['C:\\Invented\\Notes', 'C:\\\\Invented\\\\Notes'],
    ['C:/Invented/Notes', 'C:/Invented/Notes'],
    ['C:/Invented/Notes', 'C:\\Invented\\Notes'],
    ['C:/Invented/Notes', 'C:\\\\Invented\\\\Notes'],
    ['C:/Invented\\Notes', 'C:\\\\Invented\\\\Notes'],
  ])('finds the vault set as %s written as %s, and says so once', (vault, written) => {
    const bundles = new Map([['a.js', `x "${written}" y`]]);
    expect(bundleLeaks(bundles, [vault])).toEqual(['a.js holds the vault path']);
  });
  it('finds nothing in a clean bundle, and ignores an empty vault setting', () => {
    expect(bundleLeaks(new Map([['a.js', 'clean']]), ['C:\\Users\\me\\Vault', ''])).toEqual([]);
  });
});

describe('observabilityProblems (C42)', () => {
  const built = (obs: Record<string, unknown>): unknown => ({ name: 'w', observability: obs });
  const good = { enabled: true, headSamplingRate: 1, logs: { invocationLogs: false } };

  it('accepts full sampling with invocation logs off', () => {
    expect(observabilityProblems(built(good))).toEqual([]);
    expect(
      observabilityProblems(
        built({ ...good, logs: { headSamplingRate: 1, invocationLogs: false } }),
      ),
    ).toEqual([]);
  });
  it('refuses a missing block, a rate left out, a sampled rate anywhere, or a rate as text', () => {
    expect(observabilityProblems({ name: 'w' })).toEqual([
      'the built Worker sets no observability',
    ]);
    expect(observabilityProblems(null)).toHaveLength(1);
    expect(observabilityProblems(built({ ...good, headSamplingRate: undefined }))).toEqual([
      'observability.headSamplingRate is not 1',
    ]);
    expect(observabilityProblems(built({ ...good, headSamplingRate: 0.5 }))).toHaveLength(1);
    expect(observabilityProblems(built({ ...good, headSamplingRate: '1' }))).toHaveLength(1);
    expect(
      observabilityProblems(
        built({ ...good, logs: { headSamplingRate: 0.1, invocationLogs: false } }),
      ),
    ).toEqual(['observability.logs.headSamplingRate is not 1']);
    expect(observabilityProblems(built({ ...good, traces: { headSamplingRate: 0.1 } }))).toEqual([
      'observability.traces.headSamplingRate is not 1',
    ]);
  });
  it('refuses invocation logs on or left at their default', () => {
    expect(observabilityProblems(built({ ...good, logs: { invocationLogs: true } }))).toEqual([
      'observability.logs.invocationLogs is not false',
    ]);
    expect(observabilityProblems(built({ ...good, logs: {} }))).toEqual([
      'observability.logs.invocationLogs is not false',
    ]);
    expect(observabilityProblems(built({ ...good, enabled: false }))).toEqual([
      'observability is not enabled',
    ]);
  });
  it('passes the committed packages/ask/cloudflare.config.ts, read by importing it (integrity I2)', async () => {
    // The source block, evaluated with neither STACKS_ASK_ name set. What ships is checked again
    // at deploy time, in the `worker.config.json` that `cf build` writes from it.
    expect(observabilityProblems(await committedAskWorker())).toEqual([]);
  });
  it('is checked by deploy:ask outside every dry-run branch, so a dry run refuses too', async () => {
    const { readFileSync } = await import('node:fs');
    const script = readFileSync('scripts/deploy-ask.ts', 'utf8');
    // At the top level of the script, not inside a block a flag can skip.
    expect(script).toMatch(
      /^const observed = observabilityProblems\(builtConfig\);\nif \(observed\.length > 0\) fail\(/m,
    );
  });
});

describe('overrideEnv', () => {
  it('always sets both names: the decided value and gateway, else AI on and the real gateway', () => {
    expect(overrideEnv({}, flags())).toEqual({
      STACKS_ASK_AI_ENABLED: 'true',
      STACKS_ASK_GATEWAY_ID: REAL_GATEWAY,
    });
    expect(overrideEnv({ value: 'false' }, flags({ gateway: 'g1' }))).toEqual({
      STACKS_ASK_AI_ENABLED: 'false',
      STACKS_ASK_GATEWAY_ID: 'g1',
    });
  });
  it('falls back to the gateway the committed config falls back to (integrity I3)', async () => {
    // The config evaluated with the name unset, so what it binds is its own fallback; a
    // REAL_GATEWAY that drifted from it would deploy against a gateway the config never names.
    const fallback = (await committedAskWorker()).env.ASK_GATEWAY_ID.value;
    expect(overrideEnv({}, flags())['STACKS_ASK_GATEWAY_ID']).toBe(fallback);
  });
  it('replaces a shell value under either name, in any letter case (A6)', () => {
    const shell = {
      PATH: 'p',
      stacks_ask_gateway_id: 'left-over',
      Stacks_Ask_Ai_Enabled: 'false',
      STACKS_ASK_AI_ENABLED: 'false',
    };
    expect(withOverrides(shell, overrideEnv({}, flags()))).toEqual({
      PATH: 'p',
      STACKS_ASK_AI_ENABLED: 'true',
      STACKS_ASK_GATEWAY_ID: REAL_GATEWAY,
    });
  });
  it('names exactly what packages/ask/cloudflare.config.ts reads', async () => {
    const { readFileSync } = await import('node:fs');
    const config = readFileSync('packages/ask/cloudflare.config.ts', 'utf8');
    for (const name of Object.keys(overrideEnv({ value: 'true' }, flags({ gateway: 'g' })))) {
      expect(config).toContain(`'${name}'`);
    }
  });
});

describe('siteKeyProblem (C53)', () => {
  const page = (key: string): string =>
    `<section id="ask-panel" data-site-key="${key}" hidden></section>`;

  it('refuses an empty key, a missing panel, and each of the test keys of Cloudflare', () => {
    expect(siteKeyProblem(page(''))).toMatch(/empty/);
    expect(siteKeyProblem(page('   '))).toMatch(/empty/);
    expect(siteKeyProblem('<html></html>')).toMatch(/no data-site-key/);
    for (const key of [
      '1x00000000000000000000AA',
      '2x00000000000000000000AB',
      '3x00000000000000000000FF',
    ]) {
      expect(siteKeyProblem(page(key)), key).toMatch(/test key/);
    }
  });

  it('refuses the same keys before a build, from the environment', () => {
    expect(keyProblem('')).toMatch(/empty/);
    expect(keyProblem('2x00000000000000000000AB')).toMatch(/test key/);
    expect(keyProblem('0x4AAAAAAABkMYinukE8nzYS')).toBeUndefined();
  });

  it('accepts a production-shaped key', () => {
    expect(siteKeyProblem(page('0x4AAAAAAABkMYinukE8nzYS'))).toBeUndefined();
    expect(siteKeyProblem(page('1x0000000000000000000'))).toBeUndefined();
  });
});
