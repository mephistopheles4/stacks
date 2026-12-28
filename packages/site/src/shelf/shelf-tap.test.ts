import { describe, expect, it } from 'vitest';
import { createBookDrag, type DragSurface } from './book-drag.ts';
import { createShelfTap } from './shelf-tap.ts';

type Kind = 'pointerdown' | 'pointermove' | 'pointerup';

/** The shelf's canvas, heard first by the taps and then by the held book's drag, as on the page. */
function shelf(closedBookInHand: boolean) {
  const heard = new Map<string, (event: PointerEvent) => void>();
  const surface = {
    addEventListener: (type: string, handler: (event: PointerEvent) => void) => {
      heard.set(type, handler);
    },
    removeEventListener: () => undefined,
    setPointerCapture: () => undefined,
  } as unknown as DragSurface;
  let turned = 0;
  const drag = createBookDrag({
    canTurn: () => closedBookInHand,
    turn: (dx) => {
      turned += dx;
    },
  });
  drag.listen(surface);
  const taps = createShelfTap();
  taps.refuseWhen((id) => drag.isAnother(id));
  const tapped: number[] = [];
  const send = (type: Kind, pointerId: number, clientX: number, button = 0): void => {
    const buttons = type === 'pointerup' ? 0 : 1;
    const event = { pointerId, clientX, clientY: 0, button, buttons } as PointerEvent;
    if (type === 'pointerdown') taps.down(event);
    else if (type === 'pointermove') taps.move(event);
    else if (taps.up(event)) tapped.push(pointerId);
    heard.get(type)?.(event);
  };
  return { send, tapped, turned: () => turned };
}

describe('a tap on the shelf', () => {
  it('is a press let go where it began, and a drag is none', () => {
    const s = shelf(false);
    s.send('pointerdown', 1, 100);
    s.send('pointerup', 1, 103);
    expect(s.tapped).toEqual([1]);
    s.send('pointerdown', 1, 100);
    s.send('pointermove', 1, 140);
    s.send('pointerup', 1, 100);
    expect(s.tapped).toEqual([1]);
  });

  it('is never a right or middle click', () => {
    const s = shelf(false);
    for (const button of [1, 2]) {
      s.send('pointerdown', 1, 100, button);
      s.send('pointerup', 1, 100, button);
    }
    expect(s.tapped).toEqual([]);
  });
});

describe('a second finger while the first is on a held book', () => {
  it('taps nothing while the first turns the book, and the turn goes on', () => {
    const s = shelf(true);
    s.send('pointerdown', 1, 100);
    s.send('pointermove', 1, 120);
    s.send('pointerdown', 2, 300);
    s.send('pointerup', 2, 300);
    s.send('pointermove', 1, 150);
    s.send('pointerup', 1, 150);
    expect(s.tapped).toEqual([]);
    expect(s.turned()).toBe(50);
  });

  it('taps nothing before the first has moved either', () => {
    const s = shelf(true);
    s.send('pointerdown', 1, 100);
    s.send('pointerdown', 2, 300);
    s.send('pointerup', 2, 300);
    expect(s.tapped).toEqual([]);
  });

  it('does not spoil the first one’s own tap', () => {
    const s = shelf(true);
    s.send('pointerdown', 1, 100);
    s.send('pointerdown', 2, 300);
    s.send('pointermove', 2, 340);
    s.send('pointerup', 2, 340);
    s.send('pointerup', 1, 100);
    expect(s.tapped).toEqual([1]);
  });

  it('taps nothing when it is let go after the first', () => {
    const s = shelf(true);
    s.send('pointerdown', 1, 100);
    s.send('pointermove', 1, 150);
    s.send('pointerdown', 2, 300);
    s.send('pointerup', 1, 150);
    s.send('pointerup', 2, 300);
    expect(s.tapped).toEqual([]);
  });

  it('taps again once the first is let go', () => {
    const s = shelf(true);
    s.send('pointerdown', 1, 100);
    s.send('pointermove', 1, 150);
    s.send('pointerup', 1, 150);
    s.send('pointerdown', 2, 300);
    s.send('pointerup', 2, 300);
    expect(s.tapped).toEqual([2]);
  });
});
