import { describe, expect, it, vi } from 'vitest';
import {
  ASK_NEEDS_A_ZONE,
  SITE_NEEDS_A_HOST,
  IDENTITY_NAMES,
  askRoutes,
  identityEnv,
  identityFrom,
  siteRoutes,
  type DeployIdentity,
  type IdentitySource,
} from './deploy-identity.ts';

const ok = (source: IdentitySource): DeployIdentity => {
  const result = identityFrom(source);
  if ('refusal' in result) throw new Error(result.refusal);
  return result;
};
const refusal = (source: IdentitySource): string => {
  const result = identityFrom(source);
  return 'refusal' in result ? result.refusal : '(none)';
};

const ZONED = { SITE_URL: 'https://books.example.com', STACKS_ZONE: 'example.com' };

describe('identityFrom (ADR-0238)', () => {
  it('routes the site and Ask on the host, in the zone, under the default Worker names', () => {
    const identity = ok(ZONED);
    expect(identity).toEqual({
      origin: 'https://books.example.com',
      host: 'books.example.com',
      zone: 'example.com',
      siteWorker: 'stacks-site',
      askWorker: 'stacks-ask',
    });
    expect(siteRoutes(identity)).toEqual([{ pattern: 'books.example.com/*', zone: 'example.com' }]);
    expect(askRoutes(identity)).toEqual([
      { pattern: 'books.example.com/api/chat', zone: 'example.com' },
      { pattern: 'books.example.com/api/chat/health', zone: 'example.com' },
    ]);
  });

  it('takes a zone id, and a host that is the zone apex', () => {
    const id = '0123456789abcdef0123456789abcdef';
    expect(siteRoutes(ok({ SITE_URL: 'https://books.example.org/', STACKS_ZONE: id }))).toEqual([
      { pattern: 'books.example.org/*', zone: id },
    ]);
    expect(ok({ SITE_URL: 'https://example.com', STACKS_ZONE: 'example.com' }).zone).toBe(
      'example.com',
    );
  });

  it('refuses both Workers with no SITE_URL, rather than build the site with no route', () => {
    const identity = ok({});
    expect(siteRoutes(identity)).toEqual({ refusal: SITE_NEEDS_A_HOST });
    expect(askRoutes(identity)).toEqual({ refusal: ASK_NEEDS_A_ZONE });
  });

  it('refuses the site on a host of its own with no zone, rather than deploy it with no route', () => {
    for (const STACKS_ZONE of [undefined, '']) {
      expect(siteRoutes(ok({ SITE_URL: 'https://books.example.com', STACKS_ZONE }))).toEqual({
        refusal:
          'SITE_URL books.example.com is not a workers.dev address, so it needs STACKS_ZONE: ' +
          'the zone it is in, for the route books.example.com/*',
      });
    }
  });

  it("takes a workers.dev host with no zone, when it is the site Worker's own", () => {
    const identity = ok({
      SITE_URL: 'https://shelf.someone.workers.dev',
      STACKS_SITE_WORKER: 'shelf',
    });
    expect(siteRoutes(identity)).toEqual([]);
    expect(askRoutes(identity)).toHaveProperty('refusal');
    expect(refusal({ SITE_URL: 'https://shelf.someone.workers.dev' })).toMatch(
      /stacks-site\.<subdomain>\.workers\.dev/,
    );
    // One subdomain, no fewer and no more.
    for (const host of ['stacks-site.workers.dev', 'stacks-site.a.someone.workers.dev']) {
      expect(refusal({ SITE_URL: `https://${host}` }), host).toMatch(/is not the site Worker's/);
    }
  });

  it('takes the Worker names it is given', () => {
    const identity = ok({ STACKS_SITE_WORKER: 'my-books', STACKS_ASK_WORKER: 'my-books-ask' });
    expect([identity.siteWorker, identity.askWorker]).toEqual(['my-books', 'my-books-ask']);
  });

  it('refuses a SITE_URL that is not exactly https://<host>', () => {
    for (const url of [
      'http://books.example.com',
      'https://books.example.com/shelf',
      'https://books.example.com:8443',
      'https://books.example.com/?x',
      'https://books.example.com/#top',
      'https://user@books.example.com',
      // Spellings `new URL` rewrites: upper case, a tab, a trailing backslash.
      'https://Books.example.com',
      'https://books.exa\tmple.com',
      'https://books.example.com\\',
      'https://192.168.0.1',
      'https://localhost',
      'not a url',
    ]) {
      expect(refusal({ SITE_URL: url }), url).toMatch(/^SITE_URL/);
    }
  });

  it('refuses a zone of the wrong shape, without a host, on workers.dev, or not holding the host', () => {
    expect(refusal({ ...ZONED, STACKS_ZONE: 'Example.com' })).toMatch(/neither a zone id/);
    expect(refusal({ ...ZONED, STACKS_ZONE: 'example.com/*' })).toMatch(/neither a zone id/);
    // A zone id is all of the value, not a part of it.
    for (const zone of [`x${'0'.repeat(32)}`, `${'0'.repeat(32)}x`]) {
      expect(refusal({ ...ZONED, STACKS_ZONE: zone }), zone).toMatch(/neither a zone id/);
    }
    expect(refusal({ STACKS_ZONE: 'example.com' })).toMatch(/SITE_URL is not/);
    expect(
      refusal({ SITE_URL: 'https://stacks-site.someone.workers.dev', STACKS_ZONE: 'example.com' }),
    ).toMatch(/takes no zone/);
    expect(refusal({ ...ZONED, STACKS_ZONE: 'other.com' })).toMatch(
      /is not in the zone other\.com/,
    );
    expect(refusal({ SITE_URL: 'https://notexample.com', STACKS_ZONE: 'example.com' })).toMatch(
      /is not in the zone/,
    );
  });

  it('refuses a Worker name of the wrong shape, and one name for both', () => {
    for (const name of ['Stacks', 'stacks_site', '-stacks', 'stacks-', 'a'.repeat(64)]) {
      expect(refusal({ STACKS_SITE_WORKER: name }), name).toMatch(/^STACKS_SITE_WORKER is not/);
      expect(refusal({ STACKS_ASK_WORKER: name }), name).toMatch(/^STACKS_ASK_WORKER is not/);
    }
    expect(refusal({ STACKS_ASK_WORKER: 'stacks-site' })).toMatch(/are both stacks-site/);
  });
});

describe('identityEnv', () => {
  it('sets all four names, an absent value as empty, the URL as its origin', () => {
    expect(identityEnv(ok({ ...ZONED, SITE_URL: 'https://books.example.com/' }))).toEqual({
      SITE_URL: 'https://books.example.com',
      STACKS_ZONE: 'example.com',
      STACKS_SITE_WORKER: 'stacks-site',
      STACKS_ASK_WORKER: 'stacks-ask',
    });
    expect(identityEnv(ok({}))).toEqual({
      SITE_URL: '',
      STACKS_ZONE: '',
      STACKS_SITE_WORKER: 'stacks-site',
      STACKS_ASK_WORKER: 'stacks-ask',
    });
  });

  it('round-trips: what a script hands cf reads back as the same identity', () => {
    const identity = ok({ ...ZONED, STACKS_ASK_WORKER: 'books-ask' });
    expect(identityFrom(identityEnv(identity))).toEqual(identity);
  });
});

/** A committed config's Worker, evaluated as `cf` evaluates it, with only `env` set of the four. */
async function committedWorker(
  pkg: 'site' | 'ask',
  env: IdentitySource,
): Promise<{ name: string; triggers: unknown[]; workersDev: boolean; env?: unknown }> {
  for (const name of IDENTITY_NAMES) vi.stubEnv(name, env[name]);
  vi.resetModules();
  try {
    const config = (
      pkg === 'site'
        ? await import('../../packages/site/cloudflare.config.ts')
        : await import('../../packages/ask/cloudflare.config.ts')
    ).default as { worker: (ctx: { isPreview: boolean; mode: undefined }) => unknown };
    return (await config.worker({ isPreview: false, mode: undefined })) as Awaited<
      ReturnType<typeof committedWorker>
    >;
  } finally {
    vi.unstubAllEnvs();
  }
}

describe('the committed configs read the deploy identity', () => {
  it('the site: the route with a zone and off workers.dev, else no route and on it', async () => {
    const zoned = await committedWorker('site', { ...ZONED, STACKS_SITE_WORKER: 'my-books' });
    expect(zoned).toMatchObject({
      name: 'my-books',
      triggers: [{ type: 'fetch', pattern: 'books.example.com/*', zone: 'example.com' }],
      workersDev: false,
    });
    expect(
      await committedWorker('site', { SITE_URL: 'https://stacks-site.someone.workers.dev' }),
    ).toMatchObject({ name: 'stacks-site', triggers: [], workersDev: true });
    // A bare `cf deploy` from packages/site, which reads no .env of ours.
    await expect(committedWorker('site', {})).rejects.toThrow(SITE_NEEDS_A_HOST);
    await expect(committedWorker('site', { STACKS_ZONE: 'example.com' })).rejects.toThrow(
      /SITE_URL is not/,
    );
    await expect(
      committedWorker('site', { SITE_URL: 'https://books.example.com' }),
    ).rejects.toThrow(/needs STACKS_ZONE/);
  });

  it('Ask: its two routes and SITE_ORIGIN on the host, and a refusal with no zone', async () => {
    const worker = await committedWorker('ask', ZONED);
    expect(worker).toMatchObject({
      name: 'stacks-ask',
      triggers: [
        { type: 'fetch', pattern: 'books.example.com/api/chat', zone: 'example.com' },
        { type: 'fetch', pattern: 'books.example.com/api/chat/health', zone: 'example.com' },
        { type: 'scheduled' },
      ],
      env: { SITE_ORIGIN: { value: 'https://books.example.com' } },
    });
    const renamed = await committedWorker('ask', { ...ZONED, STACKS_SITE_WORKER: 'my-books' });
    expect(renamed.env).toMatchObject({ SITE: { worker: 'my-books' } });
    await expect(committedWorker('ask', { SITE_URL: 'https://books.example.com' })).rejects.toThrow(
      ASK_NEEDS_A_ZONE,
    );
  });
});
