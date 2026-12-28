// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Clickable, type ClickableStage, mountClickables } from './room-clickables.ts';
import type { Vec3 } from './room-data.ts';

let canvas: HTMLCanvasElement;
let looking: Vec3;
let isFree: boolean;
let isStill: boolean;

const yaw = (p: Vec3): number => Math.atan2(p[0], p[2]);

/** A camera at the origin that looks along +z, and sees what is within 45 degrees of where it looks. */
function stage(): ClickableStage {
  return {
    canvas,
    project: (p) => {
      const off = yaw(p) - yaw(looking);
      return [off / (Math.PI / 4), 0, Math.abs(off) > Math.PI / 2 ? 2 : 0.5];
    },
    eye: () => [0, 0, 0],
    target: () => looking,
    lookAt: (t) => {
      looking = t;
    },
    free: () => isFree,
    still: () => isStill,
  };
}

const thing = (id: string, over: Partial<Clickable> = {}): Clickable => ({
  id,
  label: id,
  hit: () => undefined,
  act: vi.fn(),
  at: () => [0, 0, 5],
  ...over,
});

const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll('button')];

beforeEach(() => {
  document.body.replaceChildren();
  canvas = document.createElement('canvas');
  document.body.append(canvas);
  looking = [0, 0, 5];
  isFree = true;
  isStill = false;
});

describe('a tap', () => {
  it('goes to the nearest thing under it, and to no other', () => {
    const far = thing('far', { hit: () => ({ far: 9 }) });
    const near = thing('near', { hit: () => ({ far: 4 }) });
    const list = mountClickables(stage());
    [far, near].forEach(list.add);
    expect(list.tap(1, 1)).toBe(true);
    expect(near.act).toHaveBeenCalledOnce();
    expect(far.act).not.toHaveBeenCalled();
  });

  it('goes to the light nearest the finger, and to the nearer one of two as close', () => {
    const light = (id: string, far: number, off: (y: number) => number) =>
      thing(id, { hit: (_x, y) => ({ far, off: off(y) }), pressed: () => true });
    const behind = light('behind', 9, (y) => y);
    const front = light('front', 4, () => 10);
    const list = mountClickables(stage());
    [front, behind].forEach(list.add);
    list.tap(1, 3);
    expect(behind.act).toHaveBeenCalledOnce();
    expect(front.act).not.toHaveBeenCalled();
    list.tap(1, 10);
    expect(front.act).toHaveBeenCalledOnce();
  });

  it('goes to a thing in front of a light, however near the finger the light is', () => {
    const candle = thing('candle', { hit: () => ({ far: 9, off: 0 }), pressed: () => true });
    const globe = thing('globe', { hit: () => ({ far: 4 }) });
    const list = mountClickables(stage());
    [candle, globe].forEach(list.add);
    list.tap(1, 1);
    expect(globe.act).toHaveBeenCalledOnce();
    expect(candle.act).not.toHaveBeenCalled();
  });

  it('is left to the books where there is nothing, and while a book is in the hand', () => {
    const list = mountClickables(stage());
    const candle = thing('candle', { hit: (x) => (x === 1 ? { far: 4 } : undefined) });
    list.add(candle);
    expect(list.tap(2, 1)).toBe(false);
    isFree = false;
    expect(list.tap(1, 1)).toBe(false);
    expect(candle.act).not.toHaveBeenCalled();
  });
});

describe('a thing somebody is about to use', () => {
  it('hears of it from the mouse over it, the keyboard on it and the finder, and not from afar', () => {
    const finder = document.createElement('button');
    const list = mountClickables({ ...stage(), finder });
    const near = vi.fn();
    list.add(
      thing('candle', {
        hit: (x) => (x === 1 ? { far: 4 } : undefined),
        near,
        pressed: () => true,
      }),
    );
    const over = (x: number) =>
      canvas.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x }));
    over(2);
    expect(near).not.toHaveBeenCalled();
    over(1);
    expect(near).toHaveBeenCalledTimes(1);
    document.querySelector<HTMLButtonElement>('.room-clickable')?.focus();
    expect(near).toHaveBeenCalledTimes(2);
    finder.click();
    expect(near).toHaveBeenCalledTimes(3);
  });
});

describe('the cursor', () => {
  const move = (x: number) =>
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x }));

  it("is the thing's own over it, a pointer when it has none, and the room's elsewhere", () => {
    const list = mountClickables(stage());
    list.add(thing('globe', { hit: (x) => (x === 1 ? { far: 4 } : undefined), cursor: 'grab' }));
    list.add(thing('candle', { hit: (x) => (x === 2 ? { far: 4 } : undefined) }));
    move(1);
    expect(canvas.style.cursor).toBe('grab');
    move(2);
    expect(canvas.style.cursor).toBe('pointer');
    move(3);
    expect(canvas.style.cursor).toBe('');
  });
});

describe('the button', () => {
  it('is a switch that says on or off, or a plain button for a thing that is neither', () => {
    let lit = true;
    const list = mountClickables(stage());
    list.add(thing('candle', { pressed: () => lit, act: () => (lit = !lit) }));
    list.add(thing('globe'));
    list.step(0);
    const [candle, globe] = buttons();
    expect(candle?.getAttribute('role')).toBe('switch');
    expect(candle?.getAttribute('aria-checked')).toBe('true');
    candle?.click();
    list.step(16);
    expect(candle?.getAttribute('aria-checked')).toBe('false');
    expect(globe?.hasAttribute('role')).toBe(false);
    expect(globe?.hasAttribute('aria-checked')).toBe(false);
  });

  it('lies over its thing, whole on the screen, and stays put while the thing is behind', () => {
    Object.defineProperties(canvas, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
    let place: Vec3 = [0.5, 0.5, 0.5];
    const list = mountClickables({ ...stage(), project: () => place });
    list.add(thing('candle'));
    const lies = (at: Vec3): string | undefined => {
      place = at;
      list.step(0);
      return buttons()[0]?.style.transform;
    };
    // The button is 44 px wide and high, and its middle is on the thing.
    expect(lies([0.5, 0.5, 0.5])).toBe('translate(578px, 78px)');
    expect(lies([-0.5, -0.5, 0.5])).toBe('translate(178px, 278px)');
    expect(lies([0, 0, 2])).toBe('translate(178px, 278px)');
    expect(lies([3, -3, 0.5])).toBe('translate(756px, 356px)');
    expect(lies([-3, 3, 0.5])).toBe('translate(0px, 0px)');
  });

  it('is off while a book is in the hand', () => {
    const list = mountClickables(stage());
    list.add(thing('candle'));
    isFree = false;
    list.step(0);
    expect(buttons()[0]?.disabled).toBe(true);
    isFree = true;
    list.step(16);
    expect(buttons()[0]?.disabled).toBe(false);
  });

  it('does nothing in the frame a book is taken, before it is off', () => {
    const list = mountClickables(stage());
    const act = vi.fn();
    list.add(thing('candle', { act }));
    list.step(0);
    isFree = false;
    buttons()[0]?.click();
    expect(act).not.toHaveBeenCalled();
  });

  it('carries its label as text', () => {
    const list = mountClickables(stage());
    list.add(thing('x', { label: '<b>Desk</b>' }));
    expect(buttons()[0]?.getAttribute('aria-label')).toBe('<b>Desk</b>');
    expect(document.querySelector('b')).toBeNull();
  });
});

describe('the room turns', () => {
  it('to a light off the screen when the keyboard reaches it, over some frames', () => {
    const list = mountClickables(stage());
    list.add(thing('candle', { at: () => [5, 0, 0] }));
    buttons()[0]?.focus();
    list.step(1000);
    expect(looking[0]).toBeCloseTo(0);
    list.step(1300);
    expect(looking[0]).toBeGreaterThan(0.5);
    expect(looking[2]).toBeGreaterThan(0.5);
    list.step(1600);
    expect(looking[0]).toBeCloseTo(5);
    expect(looking[2]).toBeCloseTo(0);
  });

  it('at once for a visitor who asked for less motion', () => {
    isStill = true;
    const list = mountClickables(stage());
    list.add(thing('candle', { at: () => [5, 0, 0] }));
    list.turnTo('candle');
    list.step(1000);
    expect(looking[0]).toBeCloseTo(5);
  });

  it('not at all for a light already in view, nor with a book in the hand', () => {
    const list = mountClickables(stage());
    list.add(thing('seen', { at: () => [1, 0, 5] }));
    list.add(thing('unseen', { at: () => [5, 0, 0] }));
    list.turnTo('seen');
    list.step(0);
    list.step(9000);
    isFree = false;
    list.turnTo('unseen');
    isFree = true;
    list.step(9100);
    list.step(20000);
    expect(looking).toEqual([0, 0, 5]);
  });

  it('no further once the visitor takes hold of it', () => {
    const list = mountClickables(stage());
    list.add(thing('candle', { at: () => [5, 0, 0] }));
    list.turnTo('candle');
    list.step(0);
    list.step(300);
    const held = looking;
    // a thing that takes hold of its own press stops the event above the canvas
    canvas.parentElement?.addEventListener('pointerdown', (e) => e.stopPropagation(), true);
    canvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    list.step(600);
    expect(looking).toEqual(held);
  });
});

describe('the finder', () => {
  const mountWithFinder = () => {
    const finder = document.createElement('button');
    finder.hidden = true;
    return { finder, list: mountClickables({ ...stage(), finder }) };
  };

  it('turns the room to each light in turn, and round again, past what is no light', () => {
    isStill = true;
    const { finder, list } = mountWithFinder();
    const lit = { pressed: () => true };
    list.add(thing('ahead', { ...lit, at: () => [1, 0, 5] }));
    list.add(thing('globe', { at: () => [-5, 0, 0] }));
    list.add(thing('side', { ...lit, at: () => [5, 0, 0] }));
    const looks = [0, 1, 2].map((press) => {
      finder.click();
      list.step(press);
      return yaw(looking).toFixed(3);
    });
    // the first is in view already, a little off the middle, and is still turned to
    const [ahead, side] = [yaw([1, 0, 5]).toFixed(3), yaw([5, 0, 0]).toFixed(3)];
    expect(looks).toEqual([ahead, side, ahead]);
  });

  it('is there only with a light to find and no book in the hand', () => {
    const { finder, list } = mountWithFinder();
    list.add(thing('globe'));
    list.step(0);
    expect(finder.hidden).toBe(true);
    list.add(thing('candle', { pressed: () => true }));
    list.step(16);
    expect(finder.hidden).toBe(false);
    isFree = false;
    list.step(32);
    expect(finder.hidden).toBe(true);
    isFree = true;
    list.step(48);
    list.dispose();
    expect(finder.hidden).toBe(true);
  });
});

describe('dispose', () => {
  it('takes the buttons away and lets each thing go', () => {
    const gone = vi.fn();
    const list = mountClickables(stage());
    list.add(thing('candle', { dispose: gone }));
    list.dispose();
    expect(buttons()).toEqual([]);
    expect(gone).toHaveBeenCalledOnce();
  });
});
