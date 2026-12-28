import { describe, expect, it } from 'vitest';
import { reloadUnlessFinished, shelfFinished } from './page-return.ts';

/** A page that can be shown, and whether what it draws has all come. */
function page(finished: boolean) {
  const target = new EventTarget();
  const now = { finished, reloads: 0 };
  reloadUnlessFinished(
    target,
    () => now.finished,
    () => {
      now.reloads += 1;
    },
  );
  return {
    now,
    show: (persisted: boolean) =>
      target.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })),
  };
}

describe('coming back to a page the browser kept', () => {
  it('loads it again, once, when it never finished', () => {
    const p = page(false);
    p.show(true);
    expect(p.now.reloads).toBe(1);
  });

  it('leaves a page that had finished as it was', () => {
    const p = page(false);
    p.show(false);
    p.now.finished = true;
    p.show(true);
    expect(p.now.reloads).toBe(0);
  });

  it('never loads a page again that was just opened, so there is no loop', () => {
    const p = page(false);
    p.show(false);
    expect(p.now.reloads).toBe(0);
  });
});

describe('whether the shelf comes back as it was left', () => {
  const shelf = {
    room: 'dressed',
    roomFailed: false,
    graphicsFailed: false,
    bookInHand: false,
  } as const;

  it('is so for a room that came, and for a page that asked for none', () => {
    expect(shelfFinished(shelf)).toBe(true);
    expect(shelfFinished({ ...shelf, room: 'none' })).toBe(true);
  });

  const missing = [
    ['is loading', { ...shelf, room: 'loading' }],
    ['failed', { ...shelf, room: 'none', roomFailed: true }],
  ] as const;
  for (const [how, without] of missing) {
    it(`is not so while the room ${how}, unless a book is in the hand or the graphics failed`, () => {
      expect(shelfFinished(without)).toBe(false);
      expect(shelfFinished({ ...without, bookInHand: true })).toBe(true);
      expect(shelfFinished({ ...without, graphicsFailed: true })).toBe(true);
    });
  }
});
