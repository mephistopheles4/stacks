import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { download, looksLikeImage } from './cache-cover.ts';

/**
 * G18 — hostile bytes from a metadata provider.
 *
 * `download` fetches a URL that came out of a third-party API response and
 * hands the result to `sharp`, a native decoder. Until this existed there was
 * no timeout, no size limit and no check that the bytes were an image at all:
 * `arrayBuffer()` buffered whatever arrived, however much of it arrived, and
 * passed it straight in. SECURITY.md listed that as a known gap.
 *
 * Every case here is a way the response can be wrong while still being a
 * perfectly ordinary HTTP 200 — which is the only interesting kind, since a
 * 404 was already handled.
 *
 * No test makes a live call: `fetch` is stubbed, and each stub is the shape of
 * a real answer rather than a convenient one.
 */

const URL_UNDER_TEST = 'https://covers.example.test/the-tidal-engine.jpg';
const BOOK = 'The Tidal Engine';

/** A response with a body stream, as `fetch` actually returns one. */
function respondWith(
  body: Uint8Array | ReadableStream<Uint8Array>,
  headers: Record<string, string> = {},
  status = 200,
): Response {
  const stream =
    body instanceof ReadableStream
      ? body
      : new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(body);
            controller.close();
          },
        });

  return new Response(stream, { status, headers });
}

function stubFetch(response: Response | (() => Promise<Response>)): void {
  vi.stubGlobal('fetch', vi.fn(typeof response === 'function' ? response : async () => response));
}

/** A real cover: big enough to clear the placeholder floor, and truly a JPEG. */
async function realCover(): Promise<Buffer> {
  return await sharp({
    create: { width: 400, height: 600, channels: 3, background: '#2f6d7a' },
  })
    .jpeg()
    .toBuffer();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('G18 — download refuses what it should not decode', () => {
  it('accepts an ordinary cover', async () => {
    const cover = await realCover();
    stubFetch(respondWith(cover, { 'content-type': 'image/jpeg' }));

    const bytes = await download(URL_UNDER_TEST, BOOK);

    // Without this the whole suite could pass by refusing everything.
    expect(bytes).toBeDefined();
    expect(bytes?.length).toBe(cover.length);
  });

  it('accepts a cover whose server sent no content-type at all', async () => {
    // Some CDNs omit it. The magic-byte check is what decides, so an absent
    // header must not cost a legitimate cover.
    stubFetch(respondWith(await realCover()));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeDefined();
  });

  it('refuses an error page served with HTTP 200', async () => {
    const html = Buffer.from(`<!doctype html><title>Not found</title>${'x'.repeat(2000)}`);
    stubFetch(respondWith(html, { 'content-type': 'text/html; charset=utf-8' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('refuses a response that calls itself a page, whatever its bytes are', async () => {
    stubFetch(respondWith(await realCover(), { 'content-type': 'text/html' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('refuses non-image bytes even when the header claims an image', async () => {
    // The header is the server's claim; the bytes are the thing sharp parses.
    const html = Buffer.from(`<!doctype html><title>Nope</title>${'x'.repeat(2000)}`);
    stubFetch(respondWith(html, { 'content-type': 'image/jpeg' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('refuses an SVG, which sharp would otherwise happily rasterise', async () => {
    // Not an image but a document, with its own parser and its own rules about
    // external references. It is the reason the check is an allowlist.
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600">${'<!-- pad -->'.repeat(200)}</svg>`,
    );
    stubFetch(respondWith(svg, { 'content-type': 'image/svg+xml' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('refuses a declared length over the cap without reading the body', async () => {
    let bodyWasRead = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          bodyWasRead = true;
          controller.close();
        },
      },
      // A default stream pulls once the moment it is constructed, to fill a
      // queue of one — which would make this flag measure the test's own
      // scaffolding rather than `download`. At zero, nothing is pulled until
      // something actually reads.
      { highWaterMark: 0 },
    );
    stubFetch(
      respondWith(stream, {
        'content-type': 'image/jpeg',
        'content-length': String(64 * 1024 * 1024),
      }),
    );

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
    expect(bodyWasRead, 'body should not be transferred once the header disqualifies it').toBe(
      false,
    );
  });

  it('stops a response that runs past the cap while claiming to be small', async () => {
    // Content-Length is a claim: absent under chunked encoding, and free to
    // lie. The stream is what makes the cap a limit rather than a request.
    const megabyte = new Uint8Array(1024 * 1024);
    megabyte.set([0xff, 0xd8, 0xff]); // a plausible JPEG opening, so only size decides
    let chunksServed = 0;

    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksServed += 1;
        controller.enqueue(megabyte);
      },
    });
    stubFetch(respondWith(endless, { 'content-type': 'image/jpeg', 'content-length': '4096' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
    // Bounded, and bounded near the cap rather than at some accidental point.
    expect(chunksServed).toBeLessThanOrEqual(25);
    expect(chunksServed).toBeGreaterThan(15);
  });

  it('gives up on a socket that opens and then says nothing', async () => {
    vi.useFakeTimers();
    stubFetch(
      async (...args: unknown[]) =>
        await new Promise<Response>((_resolve, reject) => {
          const init = args[1] as { signal: AbortSignal };
          init.signal.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );

    const pending = download(URL_UNDER_TEST, BOOK);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(await pending).toBeUndefined();
  });

  it('still refuses the tiny placeholder Open Library serves for "no cover"', async () => {
    const tiny = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500)]);
    stubFetch(respondWith(tiny, { 'content-type': 'image/jpeg' }));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('refuses a non-2xx response', async () => {
    stubFetch(respondWith(await realCover(), { 'content-type': 'image/jpeg' }, 404));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
  });

  it('passes an abort signal to fetch, so the timeout is wired to the request', async () => {
    const cover = await realCover();
    stubFetch(respondWith(cover, { 'content-type': 'image/jpeg' }));

    await download(URL_UNDER_TEST, BOOK);

    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});

/**
 * G18 — a cover comes only over `https:`, from the address its provider named.
 *
 * Each refusal is checked three ways: nothing is decoded, the warning names the
 * book and the host, and the warning never carries the full URL, whose path or
 * query can hold an id or a key. Each stub would serve a real cover if asked,
 * so a removed check turns its test red rather than failing for another reason.
 */
describe('G18 — download fetches a cover only over https, from the named host', () => {
  const SECRET_PATH = '/b/id/private-token-123-L.jpg';

  /** Answers each URL from the table; anything else is a real cover. */
  function serveRoutes(routes: Readonly<Record<string, Response>>, cover: Buffer): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) => routes[url] ?? respondWith(cover, { 'content-type': 'image/jpeg' }),
      ),
    );
  }

  function redirectTo(location: string, status = 302): Response {
    return new Response(null, { status, headers: { location } });
  }

  function warned(): string {
    return vi
      .mocked(console.warn)
      .mock.calls.map((call) => call.map(String).join(' '))
      .join('\n');
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses an http: URL before sending anything', async () => {
    serveRoutes({}, await realCover());

    expect(await download(`http://covers.example.test${SECRET_PATH}`, BOOK)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(warned()).toContain(BOOK);
    expect(warned()).toContain('covers.example.test');
    expect(warned()).not.toContain(SECRET_PATH);
  });

  it('refuses a URL that does not parse', async () => {
    serveRoutes({}, await realCover());

    expect(await download('not a url at all', BOOK)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(warned()).toContain(BOOK);
  });

  it('never lets fetch follow a redirect on its own', async () => {
    serveRoutes({}, await realCover());

    await download(URL_UNDER_TEST, BOOK);

    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(init?.redirect).toBe('manual');
  });

  it('refuses a redirect to a host the provider did not name', async () => {
    serveRoutes(
      { [URL_UNDER_TEST]: redirectTo(`https://elsewhere.example.test${SECRET_PATH}`) },
      await realCover(),
    );

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(warned()).toContain(BOOK);
    expect(warned()).toContain('covers.example.test');
    expect(warned()).toContain('elsewhere.example.test');
    expect(warned()).not.toContain(SECRET_PATH);
  });

  it('refuses a redirect to http:, even on an allowed host', async () => {
    serveRoutes(
      { [URL_UNDER_TEST]: redirectTo(`http://archive.org${SECRET_PATH}`) },
      await realCover(),
    );

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(warned()).toContain('archive.org');
    expect(warned()).not.toContain(SECRET_PATH);
  });

  it("follows Open Library's redirect to archive.org over https", async () => {
    // The one measured redirect a real cover takes. Without this the suite could
    // pass by refusing every redirect, and Open Library's covers with it.
    const start = 'https://covers.openlibrary.org/b/id/1-L.jpg';
    const cover = await realCover();
    serveRoutes(
      {
        [start]: redirectTo('https://archive.org/download/m_covers/1-L.jpg'),
        'https://archive.org/download/m_covers/1-L.jpg': redirectTo(
          'https://ia800100.us.archive.org/view/1-L.jpg',
        ),
      },
      cover,
    );

    const bytes = await download(start, BOOK);

    expect(bytes?.length).toBe(cover.length);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(console.warn).not.toHaveBeenCalled();
    // Every hop, and not the first alone: `fetch` checks no host of its own.
    for (const [, init] of vi.mocked(fetch).mock.calls) {
      expect(init?.redirect).toBe('manual');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('gives up on a redirect loop', async () => {
    serveRoutes({ [URL_UNDER_TEST]: redirectTo(URL_UNDER_TEST) }, await realCover());
    // A fresh 302 each time: a Response body can be read only once.
    vi.mocked(fetch).mockImplementation(async () => redirectTo(URL_UNDER_TEST));

    expect(await download(URL_UNDER_TEST, BOOK)).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(warned()).toContain(BOOK);
  });
});

describe('looksLikeImage', () => {
  it('recognises the three formats a cover arrives as', async () => {
    const base = sharp({
      create: { width: 40, height: 60, channels: 3, background: '#804020' },
    });

    expect(looksLikeImage(await base.clone().jpeg().toBuffer())).toBe(true);
    expect(looksLikeImage(await base.clone().png().toBuffer())).toBe(true);
    expect(looksLikeImage(await base.clone().webp().toBuffer())).toBe(true);
  });

  it('refuses anything shorter than a signature', async () => {
    expect(looksLikeImage(Buffer.from([0xff, 0xd8, 0xff]))).toBe(false);
    expect(looksLikeImage(Buffer.alloc(0))).toBe(false);
  });

  it.each([
    ['its second byte', [0xff, 0x00, 0xff]],
    ['its first byte', [0x00, 0xd8, 0xff]],
    ['its third byte', [0xff, 0xd8, 0x00]],
  ])('refuses a JPEG signature with %s wrong', (_, start) => {
    expect(looksLikeImage(Buffer.concat([Buffer.from(start), Buffer.alloc(20)]))).toBe(false);
  });

  it('refuses WebP’s name outside a RIFF container', () => {
    expect(looksLikeImage(Buffer.from('JUNK\0\0\0\0WEBPVP8 ', 'latin1'))).toBe(false);
  });

  it('refuses a RIFF container that is not WebP', async () => {
    // A .wav is RIFF too; only the second tag separates them.
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')]);

    expect(looksLikeImage(wav)).toBe(false);
  });
});
