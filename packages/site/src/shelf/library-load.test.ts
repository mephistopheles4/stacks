import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLibrary, SLOW_LIST_MS } from './library-load.ts';

const SLOW = 'The list of books is taking a while.';
const FAILED = 'The list of books did not load. Reload to try again.';
const BOOKS = [{ id: 'a', title: 'Invented' }];

/** Runs a load whose fetch the test answers, keeping what the page was told to say, in order. */
function loading() {
  const said: (string | undefined)[] = [];
  let answer!: (response: Response | Promise<Response>) => void;
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return new Promise<Response>((resolve) => (answer = resolve));
  });
  const books = loadLibrary((message) => said.push(message));
  return {
    said,
    asked,
    books,
    answer: (body: string, status = 200) => {
      answer(new Response(body, { status }));
    },
    fail: () => {
      answer(Promise.reject(new TypeError('Failed to fetch')));
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the list of books', () => {
  it('comes, and nothing is said', async () => {
    const h = loading();
    expect(h.asked).toEqual(['/library.json']);
    h.answer(JSON.stringify({ books: BOOKS }));
    await expect(h.books).resolves.toEqual(BOOKS);
    await vi.advanceTimersByTimeAsync(SLOW_LIST_MS * 2);
    expect(h.said).toEqual([]);
  });

  it('is waited for however long it takes, with a sentence once it is slow', async () => {
    const h = loading();
    await vi.advanceTimersByTimeAsync(SLOW_LIST_MS - 1);
    expect(h.said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.said).toEqual([SLOW]);

    await vi.advanceTimersByTimeAsync(SLOW_LIST_MS * 30);
    expect(h.said).toEqual([SLOW]);
    h.answer(JSON.stringify({ books: BOOKS }));
    await expect(h.books).resolves.toEqual(BOOKS);
    expect(h.said).toEqual([SLOW, undefined]); // the sentence goes
  });

  it('is an empty shelf on a site built before any library was: a 404 is no failure', async () => {
    const h = loading();
    h.answer('not found', 404);
    await expect(h.books).resolves.toEqual([]);
    expect(h.said).toEqual([]);
  });

  it.each([
    ['the server fails', JSON.stringify({ books: BOOKS }), 503],
    ['the file is cut off', '{"books":[{"id":"a"', 200],
    ['the file is no JSON', '<!doctype html>', 200],
    ['the file holds no list', '{"books":3}', 200],
    ['the file holds nothing', 'null', 200],
  ])('says so when %s', async (_, body, status) => {
    const h = loading();
    h.answer(body, status);
    await expect(h.books).resolves.toBeUndefined();
    expect(h.said).toEqual([FAILED]);
  });

  it('says so when the network fails, also after it was slow', async () => {
    const quick = loading();
    quick.fail();
    await expect(quick.books).resolves.toBeUndefined();
    expect(quick.said).toEqual([FAILED]);

    const slow = loading();
    await vi.advanceTimersByTimeAsync(SLOW_LIST_MS);
    slow.fail();
    await expect(slow.books).resolves.toBeUndefined();
    expect(slow.said).toEqual([SLOW, FAILED]);
  });
});
