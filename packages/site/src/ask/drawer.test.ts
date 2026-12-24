// @vitest-environment happy-dom
//
// What an answer does with each book it names (C55): one the shelf drew is a button that picks it
// up, and one it did not draw is its title as plain text.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { until } from '../../../../gates/test-kit.ts';
import { onCanPickUp, onPickUpRequest } from './bridge.ts';
import { mountAsk } from './drawer.ts';

vi.mock('./turnstile.ts', () => ({
  loadTurnstileScript: vi.fn(),
  createTokenSource: () => ({ prepare: vi.fn(), token: () => Promise.resolve('token') }),
}));

const book = (id: string, title: string) => ({ id, title, author: null, hasThoughts: false });
const REPLY = {
  mode: 'ai',
  answer: 'Two I gave up on.',
  books: [book('drawn', 'The Drawn Book'), book('undrawn', 'The <b>Undrawn</b> Book')],
  followUps: [],
};

let off: (() => void)[] = [];

beforeEach(() => {
  document.body.replaceChildren();
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(REPLY)));
});
afterEach(() => {
  for (const stop of off) stop();
  off = [];
  vi.unstubAllGlobals();
});

function add<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  document.body.append(element);
  return element;
}

/** Asks one question on a freshly mounted drawer and hands back the books under its answer. */
async function booksUnderAnswer(): Promise<Element[]> {
  const input = add('textarea');
  const form = add('form');
  const thread = add('div');
  mountAsk({
    launcher: add('button'),
    panel: add('section'),
    close: add('button'),
    form,
    input,
    send: add('button'),
    thread,
    quick: add('div'),
    live: add('p'),
    widget: add('div'),
    siteKey: 'key',
  });
  input.value = 'What did you give up on?';
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  await until(() => {
    expect(thread.querySelector('.ask-books')).not.toBeNull();
  });
  return [...(thread.querySelector('.ask-books')?.children ?? [])];
}

describe('the books under an answer (C55)', () => {
  it('makes a button of a book the shelf drew, and a click asks for it', async () => {
    const asked = vi.fn();
    off = [onCanPickUp(window, (id) => id === 'drawn'), onPickUpRequest(window, asked)];
    const [drawn] = await booksUnderAnswer();
    expect(drawn).toBeInstanceOf(HTMLButtonElement);
    expect(drawn?.textContent).toBe('The Drawn Book');
    (drawn as HTMLButtonElement).click();
    expect(asked).toHaveBeenCalledExactlyOnceWith('drawn');
  });

  it('shows a book the shelf did not draw as its title, in plain text', async () => {
    const asked = vi.fn();
    off = [onCanPickUp(window, (id) => id === 'drawn'), onPickUpRequest(window, asked)];
    const [, undrawn] = await booksUnderAnswer();
    expect(undrawn?.tagName).toBe('SPAN');
    expect(undrawn?.children).toHaveLength(0);
    expect(undrawn?.textContent).toBe('The <b>Undrawn</b> Book');
    (undrawn as HTMLElement).click();
    expect(asked).not.toHaveBeenCalled();
  });

  it('makes no button at all when no shelf answers', async () => {
    const books = await booksUnderAnswer();
    expect(books.map((element) => element.tagName)).toEqual(['SPAN', 'SPAN']);
  });
});
