import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from './env.ts';
import { sourceFor } from './index.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the library source', () => {
  it('reads library.json through the SITE binding, never the global fetch', async () => {
    // A global fetch to the site's own host skips the site Worker's route and reaches the
    // empty DNS origin, so after the move off Pages every question failed (STACKS-13).
    const globalFetch = vi.fn(() => Promise.reject(new Error('global fetch')));
    vi.stubGlobal('fetch', globalFetch);
    const site = vi.fn((_input: string) => Promise.resolve(new Response('', { status: 503 })));
    const env = {
      SITE_ORIGIN: 'https://books.example.com',
      SITE: { fetch: site },
    } as unknown as Env;

    await sourceFor(env)
      .catalogue()
      .catch(() => undefined);

    expect(site).toHaveBeenCalledWith('https://books.example.com/library.json', expect.anything());
    expect(globalFetch).not.toHaveBeenCalled();
  });
});
