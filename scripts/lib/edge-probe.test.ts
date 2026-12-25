/**
 * Asking the live origin what it is serving — the shared half of surfaces B
 * and D.
 *
 * An ordinary unit test, not a gate. It is also the first in-process oracle
 * this check has ever had: the probe lived inside `scripts/deploy.ts`, whose
 * only oracle drives it as a child process, so no test could ever watch it
 * decide *refused* rather than *stale*. That distinction is the one
 * [ADR-0027](../../docs/adr/0027-deploy-check-reports-refusal.md) exists for.
 *
 * ⚠️ **`fetch` is stubbed, never called.** G21 replaces the global with one
 * that records and refuses; `vi.stubGlobal` is its documented escape hatch, and
 * nothing here reaches the network or the filesystem.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  connectSrcMatches,
  connectSrcOf,
  coverPaths,
  describeStaleCover,
  probeBuild,
  probeCovers,
  stampMeta,
  stampOf,
} from './edge-probe.ts';

const ORIGIN = 'https://stacks.example';
const STAMP = 'a1b2c3d4e5f6';

/**
 * A page as the origin would serve it, stamped or not.
 *
 * Built with `stampMeta` rather than by hand: the writer and the reader are two
 * halves of one contract, and a fixture that spells the tag itself would keep
 * passing while a deploy stamped something this could no longer find.
 */
function page(stamp?: string): string {
  const meta = stamp === undefined ? '' : stampMeta(stamp);
  return `<!doctype html><html><head>${meta}</head><body></body></html>`;
}

function ok(body: string): Response {
  return { ok: true, status: 200, text: async () => body } as unknown as Response;
}

function refusal(status: number): Response {
  return { ok: false, status, text: async () => 'just a moment…' } as unknown as Response;
}

/** Answers each call from the list, then repeats the last one forever. */
function answering(responses: readonly (Response | Error)[]): typeof fetch {
  let at = -1;
  return vi.fn(async () => {
    at = Math.min(at + 1, responses.length - 1);
    const next = responses[at];
    if (next instanceof Error) throw next;
    return next as Response;
  });
}

const QUICK = { attempts: 3, waitMs: 0 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('connectSrcOf', () => {
  const policy = (content: string): string =>
    `<meta http-equiv="content-security-policy" content="${content}">`;

  it('reads connect-src and leaves the hashes out', () => {
    expect(
      connectSrcOf(
        policy("default-src 'none'; connect-src 'self' https://plausible.io 'sha256-abc';"),
      ),
    ).toEqual(["'self'", 'https://plausible.io']);
  });

  it('is undefined when the page has no policy or no connect-src', () => {
    expect(connectSrcOf(page(STAMP))).toBeUndefined();
    expect(connectSrcOf(policy("default-src 'none';"))).toBeUndefined();
  });

  it('matches the built shape in any order, and never a missing or different one', () => {
    const on = ["'self'", 'https://plausible.io'];
    expect(connectSrcMatches(['https://plausible.io', "'self'"], on)).toBe(true);
    expect(connectSrcMatches(["'self'"], on)).toBe(false);
    expect(connectSrcMatches(on, ["'self'"])).toBe(false);
    expect(connectSrcMatches(["'self'", 'https://other.example'], on)).toBe(false);
    expect(connectSrcMatches(undefined, ["'self'"])).toBe(false);
  });

  it('rides along on a current answer, and only there', async () => {
    const live = `<html><head>${stampMeta(STAMP)}${policy("connect-src 'self' https://plausible.io;")}</head></html>`;
    vi.stubGlobal('fetch', answering([ok(live)]));
    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({
      kind: 'current',
      serving: STAMP,
      connectSrc: ["'self'", 'https://plausible.io'],
    });
  });
});

describe('stampOf', () => {
  it('reads the build a page says it is', () => {
    expect(stampOf(page(STAMP))).toBe(STAMP);
  });

  it('says nothing about a page that says nothing', () => {
    expect(stampOf(page())).toBeUndefined();
  });

  it('reads back exactly what the deploy writes', () => {
    // The round trip, held by a test rather than by two functions sitting near
    // each other. A stamp that cannot be read back makes the live check blind
    // and says so nowhere.
    expect(stampOf(`<head>${stampMeta('0123456789ab')}</head>`)).toBe('0123456789ab');
  });
});

describe('describeStaleCover', () => {
  it('names the cover, what is served, and what was built', () => {
    // One line, two readers: a deploy prints purge advice around it and a sync
    // does not. The finding itself has to say the same thing in both.
    expect(describeStaleCover({ cover: 'covers/x.png', served: 0, built: 619 })).toBe(
      'covers/x.png: serving 0B, built 619B',
    );
  });

  it('says the images differ when their sizes do not', () => {
    expect(describeStaleCover({ cover: 'covers/x.png', served: 619, built: 619 })).toBe(
      'covers/x.png: serving a different image of the same size, 619B',
    );
  });
});

describe('probeBuild', () => {
  it('reports current the moment the origin agrees', async () => {
    const fetcher = answering([ok(page(STAMP))]);
    vi.stubGlobal('fetch', fetcher);

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'current', serving: STAMP });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('waits out the edge before calling a different build stale', async () => {
    // A deploy is not live the instant `cf` returns. Reporting on the
    // first look would cry wolf on every deploy, which is the fastest way to
    // make a check ignored.
    vi.stubGlobal('fetch', answering([ok(page('9f9f9f9f9f9f')), ok(page(STAMP))]));

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'current', serving: STAMP });
  });

  it('reports stale when it never agrees', async () => {
    vi.stubGlobal('fetch', answering([ok(page('9f9f9f9f9f9f'))]));

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({
      kind: 'stale',
      serving: '9f9f9f9f9f9f',
    });
  });

  it('reports stale with no build name when the page carries no stamp', async () => {
    vi.stubGlobal('fetch', answering([ok(page())]));

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'stale', serving: undefined });
  });

  it('reports refused only after every retry, never on the first', async () => {
    // Watched through the owner allowing "definitely automated" traffic,
    // identical requests disagreed — 403 about one time in six for a few
    // minutes. A single refusal is not evidence of a standing one.
    const fetcher = answering([refusal(403)]);
    vi.stubGlobal('fetch', fetcher);

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'refused', status: 403 });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('takes a later answer over an earlier refusal', async () => {
    vi.stubGlobal('fetch', answering([refusal(403), ok(page(STAMP))]));

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'current', serving: STAMP });
  });

  it('reports unreachable at once when the request cannot be made', async () => {
    // Not a refusal: nothing answered at all. Retrying a DNS failure six more
    // times only delays the same nothing.
    const fetcher = answering([new TypeError('fetch failed')]);
    vi.stubGlobal('fetch', fetcher);

    expect(await probeBuild(ORIGIN, STAMP, QUICK)).toEqual({ kind: 'unreachable' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('tells the caller about each retry, so a long wait is not a silent one', async () => {
    const said: string[] = [];
    vi.stubGlobal('fetch', answering([refusal(403)]));

    await probeBuild(ORIGIN, STAMP, { ...QUICK, onRetry: (message) => said.push(message) });

    expect(said).toHaveLength(2);
    expect(said[0]).toContain('403');
  });
});

describe('coverPaths', () => {
  it('names the shelf cover and the held copy, and nothing for a book without one', () => {
    expect(
      coverPaths([
        { cover: 'covers/a.jpg', heldCover: 'held-covers/a.jpg' },
        { cover: 'covers/b.jpg' },
        {},
      ]),
    ).toEqual(['covers/a.jpg', 'held-covers/a.jpg', 'covers/b.jpg']);
  });
});

describe('probeCovers', () => {
  const COVER = 'covers/one.jpg';
  const JPEG = { 'content-type': 'image/jpeg' };

  function bytes(text: string): Uint8Array {
    return new TextEncoder().encode(text);
  }

  /** The live site's shape: a `HEAD` is answered with a type, no length and no body. */
  function serving(answers: Record<string, () => Response>): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        init?.signal?.throwIfAborted();
        const answer = answers[String(url).slice(`${ORIGIN}/`.length)];
        if (answer === undefined) throw new TypeError('fetch failed');
        const { status, headers, body } = answer();
        return new Response(init?.method === 'HEAD' ? null : body, { status, headers });
      }),
    );
  }

  /** A body that starts and then breaks, as a dropped connection leaves it. */
  function cutOff(): Response {
    const body = new ReadableStream({
      pull: (controller) => controller.error(new TypeError('terminated')),
    });
    return new Response(body, { headers: JPEG });
  }

  it('compares a cover served with no content-length, and names each one that differs', async () => {
    // Every cover, not a sample: most are byte-identical between builds, so a
    // sample of five is very likely to land entirely on files that match
    // either way and report a clean site that is not.
    serving({
      [COVER]: () => new Response('same', { headers: JPEG }),
      'covers/two.jpg': () => new Response('old art', { headers: JPEG }),
    });

    expect(
      await probeCovers(
        ORIGIN,
        new Map([
          [COVER, bytes('same')],
          ['covers/two.jpg', bytes('new')],
        ]),
      ),
    ).toEqual({
      kind: 'checked',
      checked: 2,
      stale: [{ cover: 'covers/two.jpg', served: 7, built: 3 }],
      uncomparable: [],
    });
  });

  it('calls a different image of the same size stale', async () => {
    serving({ [COVER]: () => new Response('aaaa', { headers: JPEG }) });

    expect(await probeCovers(ORIGIN, new Map([[COVER, bytes('bbbb')]]))).toEqual({
      kind: 'checked',
      checked: 1,
      stale: [{ cover: COVER, served: 4, built: 4 }],
      uncomparable: [],
    });
  });

  it('counts an answer that is not an image as uncomparable, never as stale', async () => {
    // The site answers a path it does not have with the shelf's page and a 200.
    // Calling that stale sends you to purge a cache that holds nothing wrong.
    serving({
      [COVER]: () => new Response(page(STAMP), { headers: { 'content-type': 'text/html' } }),
    });

    expect(await probeCovers(ORIGIN, new Map([[COVER, bytes('art')]]))).toEqual({
      kind: 'checked',
      checked: 1,
      stale: [],
      uncomparable: [COVER],
    });
  });

  it('reports a refusal of any cover rather than reading it as a byte mismatch', async () => {
    serving({
      [COVER]: () => new Response('just a moment…', { status: 403 }),
      'covers/two.jpg': () => new Response('art', { headers: JPEG }),
    });

    expect(
      await probeCovers(
        ORIGIN,
        new Map([
          [COVER, bytes('art')],
          ['covers/two.jpg', bytes('art')],
        ]),
      ),
    ).toEqual({
      kind: 'refused',
      status: 403,
    });
  });

  it('asks once more for a cover whose download breaks', async () => {
    let asked = 0;
    serving({
      [COVER]: () => ((asked += 1) === 1 ? cutOff() : new Response('old', { headers: JPEG })),
    });

    expect(await probeCovers(ORIGIN, new Map([[COVER, bytes('art')]]))).toEqual({
      kind: 'checked',
      checked: 1,
      stale: [{ cover: COVER, served: 3, built: 3 }],
      uncomparable: [],
    });
  });

  it('reports unreachable when any cover breaks twice', async () => {
    serving({
      [COVER]: cutOff,
      'covers/two.jpg': () => new Response('art', { headers: JPEG }),
    });

    expect(
      await probeCovers(
        ORIGIN,
        new Map([
          [COVER, bytes('art')],
          ['covers/two.jpg', bytes('art')],
        ]),
      ),
    ).toEqual({ kind: 'unreachable' });
  });

  it('gives up on a download that takes too long', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    serving({ [COVER]: () => new Response('art', { headers: JPEG }) });

    expect(await probeCovers(ORIGIN, new Map([[COVER, bytes('art')]]))).toEqual({
      kind: 'unreachable',
    });
  });

  it('checks nothing when there is nothing to check', async () => {
    serving({});

    expect(await probeCovers(ORIGIN, new Map())).toEqual({
      kind: 'checked',
      checked: 0,
      stale: [],
      uncomparable: [],
    });
  });
});
