import { beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
const track = vi.fn();

// One factory, registered once per test, that a test can break: registering a
// second doMock for the same module raced the first when the suite was busy,
// and the working one sometimes won.
let blocked = false;
const working = () => {
  if (blocked) throw new Error('blocked');
  return { init, track };
};

type Events = typeof import('./events.ts');
const prod = { hostname: 'stacks.aymandiab.com' } as Location;

async function load(): Promise<Events> {
  vi.resetModules();
  return import('./events.ts');
}

beforeEach(() => {
  init.mockReset();
  track.mockReset();
  blocked = false;
  vi.doMock('@plausible-analytics/tracker', working);
});

describe('scrubUrl', () => {
  it('keeps exactly the seven campaign parameters', async () => {
    const { scrubUrl } = await load();
    const kept = 'ref=a&source=b&utm_source=c&utm_medium=d&utm_campaign=e&utm_content=f&utm_term=g';
    expect(scrubUrl(`https://stacks.aymandiab.com/?${kept}`)).toBe(
      `https://stacks.aymandiab.com/?${kept}`,
    );
  });

  it('drops every other parameter and the fragment', async () => {
    const { scrubUrl } = await load();
    expect(
      scrubUrl(
        'https://stacks.aymandiab.com/privacy?debug={"a":1}&solo&woodSeed=x&utm_term=t&q=1#frag',
      ),
    ).toBe('https://stacks.aymandiab.com/privacy?utm_term=t');
  });

  it('leaves a bare path alone, and strips a query from a string that is not a URL', async () => {
    const { scrubUrl } = await load();
    expect(scrubUrl('https://stacks.aymandiab.com/')).toBe('https://stacks.aymandiab.com/');
    expect(scrubUrl('not a url?secret=1#x')).toBe('not a url');
  });
});

describe('startAnalytics', () => {
  it('never imports the tracker with the build literal empty', async () => {
    const { startAnalytics, startWith } = await load();
    startAnalytics(prod);
    // Nothing started, so a start now is the first, and init sees its domain.
    await startWith(prod, 'later.example');
    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0]?.[0]).toMatchObject({ domain: 'later.example' });
  });

  it('never imports the tracker with an empty domain', async () => {
    const { startWith } = await load();
    await startWith(prod, '');
    expect(init).not.toHaveBeenCalled();
  });

  it.each([
    'localhost',
    'stacks-abc.pages.dev',
    'stacks.aymandiab.com.evil.test',
    'x.stacks.aymandiab.com',
  ])('never imports the tracker on %s', async (hostname) => {
    const { startWith } = await load();
    await startWith({ hostname } as Location, 'stacks.aymandiab.com');
    expect(init).not.toHaveBeenCalled();
  });

  it('starts once on the production host with every option named', async () => {
    const { startWith } = await load();
    const first = startWith(prod, 'stacks.aymandiab.com');
    await startWith(prod, 'stacks.aymandiab.com');
    await first;
    expect(init).toHaveBeenCalledTimes(1);
    expect(init.mock.calls[0]?.[0]).toMatchObject({
      domain: 'stacks.aymandiab.com',
      autoCapturePageviews: true,
      bindToWindow: false,
      fileDownloads: false,
      hashBasedRouting: false,
      outboundLinks: false,
      formSubmissions: false,
      captureOnLocalhost: false,
      logging: false,
      endpoint: 'https://plausible.io/api/event',
    });
  });

  it('hands the tracker a transform that scrubs u and r', async () => {
    const { startWith } = await load();
    await startWith(prod, 'stacks.aymandiab.com');
    const config = init.mock.calls[0]?.[0] as {
      transformRequest: (p: object) => { u: string; r?: string | null };
    };
    const out = config.transformRequest({
      n: 'pageview',
      d: 'stacks.aymandiab.com',
      u: 'https://stacks.aymandiab.com/?solo&utm_source=x#h',
      r: 'https://news.example/a?token=1',
    });
    expect(out.u).toBe('https://stacks.aymandiab.com/?utm_source=x');
    expect(out.r).toBe('https://news.example/a');
    expect(config.transformRequest({ n: 'x', d: 'd', u: 'https://s/?a=1', r: null }).r).toBeNull();
  });

  it('survives a failed import: unstarted, events are no-ops, no unhandled rejection', async () => {
    blocked = true;
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const { startWith, trackBook, trackAsk } = await load();
    await startWith(prod, 'stacks.aymandiab.com');
    trackBook('Book Opened', 'dune-abc123');
    trackAsk('Ask Opened');
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});

describe('events', () => {
  it('drops events before the tracker is ready, but records the attempt', async () => {
    const { startWith, trackBook, attempted } = await load();
    trackBook('Book Picked Up', 'dune-abc123');
    expect(track).not.toHaveBeenCalled();
    expect(attempted()).toEqual([{ name: 'Book Picked Up', book: 'dune-abc123' }]);
    // Starting afterwards does not replay it: an event before the tracker is
    // ready is dropped, not queued.
    await startWith(prod, 'stacks.aymandiab.com');
    expect(track).not.toHaveBeenCalled();
  });

  it('sends a well-formed id as the only property, and drops a malformed one', async () => {
    const { startWith, trackBook, trackAsk, attempted } = await load();
    await startWith(prod, 'stacks.aymandiab.com');
    trackBook('Book Opened', 'dune-abc123');
    trackBook('Book Opened', 'Dune Title?!');
    trackAsk('Ask Opened');
    expect(track.mock.calls).toEqual([
      ['Book Opened', { props: { book: 'dune-abc123' } }],
      ['Book Opened', {}],
      ['Ask Opened', {}],
    ]);
    expect(attempted()).toEqual([
      { name: 'Book Opened', book: 'dune-abc123' },
      { name: 'Book Opened' },
      { name: 'Ask Opened' },
    ]);
  });
});
