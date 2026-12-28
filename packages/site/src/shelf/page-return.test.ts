import { describe, expect, it } from 'vitest';
import { reloadUnlessFinished } from './page-return.ts';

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
