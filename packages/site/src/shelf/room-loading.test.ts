import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSettler, loadFraction, pageCover, type PageCover } from './room-loading.ts';

const start = { glbLoaded: 0, glbTotal: 0, glbDone: false, texLoaded: 0, texTotal: 0 };

describe('loadFraction', () => {
  it('starts at nothing', () => {
    expect(loadFraction(start)).toBe(0);
  });

  it('reaches the whole only once the GLB and every texture are in', () => {
    const glbIn = { ...start, glbLoaded: 100, glbTotal: 100, glbDone: true };
    expect(loadFraction({ ...glbIn, texLoaded: 29, texTotal: 30 })).toBeLessThan(1);
    expect(loadFraction({ ...glbIn, texLoaded: 30, texTotal: 30 })).toBe(1);
  });

  it('counts the GLB by its bytes while it downloads', () => {
    const quarter = loadFraction({ ...start, glbLoaded: 25, glbTotal: 100 });
    const half = loadFraction({ ...start, glbLoaded: 50, glbTotal: 100 });
    expect(quarter).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(quarter);
  });

  it('holds still on a GLB of unknown size until it is in', () => {
    expect(loadFraction({ ...start, glbLoaded: 5_000_000 })).toBe(0);
    expect(loadFraction({ ...start, glbLoaded: 5_000_000, glbDone: true })).toBeGreaterThan(0);
  });

  it('holds at the GLB’s share until the textures are counted, never at whole', () => {
    expect(loadFraction({ ...start, glbLoaded: 10, glbTotal: 10, glbDone: true })).toBe(0.5);
  });

  it('never runs past the whole, whatever a server reports', () => {
    expect(
      loadFraction({ glbLoaded: 300, glbTotal: 100, glbDone: true, texLoaded: 40, texTotal: 30 }),
    ).toBe(1);
  });
});

describe('createSettler', () => {
  it('lifts only once the last texture is applied, never on a fetch', () => {
    const lifted = vi.fn();
    const settler = createSettler(lifted);
    settler.ask();
    settler.ask();
    settler.ask();
    settler.walked();
    settler.settle();
    settler.settle();
    expect(lifted).not.toHaveBeenCalled();
    settler.settle();
    expect(lifted).toHaveBeenCalledTimes(1);
  });

  it('waits for the walk to finish, however many textures have settled', () => {
    const lifted = vi.fn();
    const settler = createSettler(lifted);
    settler.ask();
    settler.settle();
    expect(lifted).not.toHaveBeenCalled();
    settler.walked();
    expect(lifted).toHaveBeenCalledTimes(1);
  });

  it('lifts for a room that asks for nothing', () => {
    const lifted = vi.fn();
    createSettler(lifted).walked();
    expect(lifted).toHaveBeenCalledTimes(1);
  });

  it('lifts once, though a late file settles again', () => {
    const lifted = vi.fn();
    const settler = createSettler(lifted);
    settler.ask();
    settler.walked();
    settler.settle();
    settler.settle();
    expect(lifted).toHaveBeenCalledTimes(1);
  });
});

/** An element that holds only what the cover touches. `on` is whether it is on the page. */
class Stub {
  style: Record<string, string> = {};
  textContent = '';
  on = true;
  constructor(readonly parts: Record<string, Stub> = {}) {}
  querySelector(selector: string): Stub | null {
    return this.parts[selector] ?? null;
  }
  addEventListener(): void {}
  remove(): void {
    this.on = false;
  }
  cloneNode(): Stub {
    const copy = new Stub(
      Object.fromEntries(Object.entries(this.parts).map(([k, part]) => [k, part.cloneNode()])),
    );
    copy.textContent = this.textContent;
    copy.on = false;
    return copy;
  }
}

function page(reduced = false): { cover: Stub; later: Stub[]; screen: PageCover } {
  const label = new Stub();
  label.textContent = 'Lighting the room…';
  const cover = new Stub({
    '[data-loading-label]': label,
    '[data-loading-bar]': new Stub(),
    '[data-loading-percent]': new Stub(),
  });
  const later: Stub[] = [];
  vi.stubGlobal('document', {
    body: {
      append: (el: Stub) => {
        el.on = true;
        later.push(el);
      },
    },
  });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  return { cover, later, screen: pageCover(cover as unknown as HTMLElement) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the screen under reduced motion', () => {
  it('lifts at once, with no fade, and takes the cover away', () => {
    const { cover, screen } = page(true);
    screen.show().done();
    expect(cover.on).toBe(false);
    expect(cover.style.transition).toBeUndefined();
  });

  it('fades otherwise, and takes the cover away only after the fade', () => {
    vi.useFakeTimers();
    const { cover, screen } = page();
    screen.show().done();
    expect(cover.style.transition).toContain('opacity');
    expect(cover.style.opacity).toBeUndefined();
    vi.advanceTimersByTime(1500);
    expect(cover.style.opacity).toBe('0');
    expect(cover.on).toBe(true);
    vi.advanceTimersByTime(3500);
    expect(cover.on).toBe(false);
  });
});

describe('the page’s own cover', () => {
  it('is handed to the first load, and not built beside it', () => {
    const { cover, later, screen } = page();
    screen.show().update({ ...start, glbLoaded: 50, glbTotal: 100 });
    expect(cover.parts['[data-loading-percent]']?.textContent).toBe('25%');
    expect(later).toEqual([]);
  });

  it('goes at once on a page that draws no room, and stays once a load has it', () => {
    const none = page();
    none.screen.lift();
    expect(none.cover.on).toBe(false);

    const loading = page();
    loading.screen.show();
    loading.screen.lift();
    expect(loading.cover.on).toBe(true);
  });

  it('no longer gives way by itself once a load or a slow list of books has it', () => {
    const loading = page();
    expect(loading.cover.style.animation).toBeUndefined();
    loading.screen.show();
    expect(loading.cover.style.animation).toBe('none');

    const slow = page();
    slow.screen.say('The list of books is taking a while.');
    expect(slow.cover.style.animation).toBe('none');
  });

  it('says that the list of books is slow, then has its own words back for the room', () => {
    const { cover, screen } = page();
    const label = cover.parts['[data-loading-label]'];
    screen.say('The list of books is taking a while.');
    expect(label?.textContent).toBe('The list of books is taking a while.');
    screen.show();
    expect(label?.textContent).toBe('Lighting the room…');
  });

  it('comes back whole for a later load, while the last one is still fading', () => {
    vi.useFakeTimers();
    const { later, screen } = page();
    screen.show().done();
    screen.show();
    vi.advanceTimersByTime(5000);
    expect(later.map((el) => el.on)).toEqual([true]);
    expect(later[0]?.parts['[data-loading-percent]']?.textContent).toBe('');
  });
});

describe('the markup', () => {
  const read = (path: string): string =>
    readFileSync(new URL(path, import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');

  it('is first in the page, so the logo and the attribution are never painted before it', () => {
    const body = read('../pages/index.astro').split('<body>')[1]?.trimStart();
    expect(body).toMatch(/^<Loading \/>/);
  });

  it('has every part the script looks for', () => {
    const markup = read('../components/Loading.astro');
    for (const part of ['screen', 'label', 'bar', 'percent']) {
      expect(markup).toContain(`data-loading-${part}`);
    }
  });

  it.each(['(scripting: none)', '(prefers-reduced-data: reduce)'])(
    'is not drawn at all under %s',
    (query) => {
      const style = read('../components/Loading.astro').replace(/\s+/g, ' ');
      expect(style).toContain(`@media ${query} { .loading { display: none; } }`);
    },
  );
});
