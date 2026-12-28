import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callsMissing, gateBuildEnv } from './analytics-gate.ts';

describe('gateBuildEnv', () => {
  it('removes the switch from a parent that holds it, and keeps the rest', () => {
    const parent = { PUBLIC_PLAUSIBLE_DOMAIN: 'stacks.aymandiab.com', PATH: '/bin', SITE_URL: 'x' };
    expect(gateBuildEnv(parent)).toEqual({ PATH: '/bin', SITE_URL: 'x' });
  });

  it('sets it to the production host for --analytics-on, and only then', () => {
    const parent = { PUBLIC_PLAUSIBLE_DOMAIN: 'other.example', PATH: '/bin' };
    expect(gateBuildEnv(parent, true)).toEqual({
      PUBLIC_PLAUSIBLE_DOMAIN: 'stacks.aymandiab.com',
      PATH: '/bin',
    });
    expect(gateBuildEnv({ PATH: '/bin' })).not.toHaveProperty('PUBLIC_PLAUSIBLE_DOMAIN');
  });
});

describe('the gate scripts name gateBuildEnv at the calls that start a build (site-notices C25), read from source', () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

  it('finds a build call that passes the parent environment through', () => {
    const planted = "runShell('pnpm', ['build'], { wholeEnv: process.env });";
    expect(callsMissing(planted, 'runShell(', 'gateBuildEnv(')).toHaveLength(1);
    const stripped = "runShell('pnpm', ['build'], { wholeEnv: gateBuildEnv(process.env) });";
    expect(callsMissing(stripped, 'runShell(', 'gateBuildEnv(')).toEqual([]);
  });

  it('holds check-public-build.ts to it on every build it starts', () => {
    const source = read('../check-public-build.ts');
    expect(source).toContain('runShell(');
    expect(callsMissing(source, 'runShell(', 'gateBuildEnv(')).toEqual([]);
  });
});
