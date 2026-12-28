import { describe, expect, it } from 'vitest';
import { createBookDrag, type DragSurface } from './book-drag.ts';

type Handler = (event: PointerEvent) => void;

/** A canvas that hears a pointer only while it is over it or captured, as a browser's does. */
function canvas() {
  const heard = new Map<string, Set<Handler>>();
  const captured: number[] = [];
  const surface = {
    addEventListener: (type: string, handler: Handler) => {
      heard.set(type, (heard.get(type) ?? new Set()).add(handler));
    },
    removeEventListener: (type: string, handler: Handler) => heard.get(type)?.delete(handler),
    setPointerCapture: (id: number) => captured.push(id),
  } as unknown as DragSurface;
  const send = (type: string, x: number, more: Partial<PointerEvent> = {}): void => {
    const event = { pointerId: 1, clientX: x, clientY: 0, buttons: 1, ...more } as PointerEvent;
    for (const handler of heard.get(type) ?? []) handler(event);
  };
  return { surface, captured, send };
}

function held() {
  const turns: [number, number][] = [];
  const book = { closed: true };
  const drag = createBookDrag({
    canTurn: () => book.closed,
    turn: (dx, dy) => turns.push([dx, dy]),
  });
  const on = canvas();
  drag.listen(on.surface);
  return { ...on, turns, book, drag };
}

describe('dragging a held book', () => {
  it('turns it by each move, and keeps hold of the pointer past the canvas’s edge', () => {
    const h = held();
    h.send('pointerdown', 100);
    h.send('pointermove', 120, { clientY: 5 });
    h.send('pointermove', 150, { clientY: 5 });
    expect(h.turns).toEqual([
      [20, 5],
      [30, 0],
    ]);
    expect(h.captured).toEqual([1]);
  });

  it('leaves a tap alone: no turn, and the pointer is not taken', () => {
    const h = held();
    h.send('pointerdown', 100);
    h.send('pointermove', 103);
    h.send('pointerup', 103, { buttons: 0 });
    expect(h.turns).toEqual([]);
    expect(h.captured).toEqual([]);
  });

  for (const [how, letGo] of [
    [
      'let go',
      (h: ReturnType<typeof held>) => {
        h.send('pointerup', 120, { buttons: 0 });
      },
    ],
    [
      'cancelled',
      (h: ReturnType<typeof held>) => {
        h.send('pointercancel', 120, { buttons: 0 });
      },
    ],
    [
      'the window loses focus',
      (h: ReturnType<typeof held>) => {
        h.drag.end();
      },
    ],
    [
      'the canvas is replaced',
      (h: ReturnType<typeof held>) => {
        h.drag.listen(h.surface);
      },
    ],
    [
      'let go where the canvas did not hear it',
      (h: ReturnType<typeof held>) => {
        h.send('pointermove', 125, { buttons: 0 });
      },
    ],
  ] as const) {
    it(`stops turning it once the pointer is ${how}, until the next press`, () => {
      const h = held();
      h.send('pointerdown', 100);
      h.send('pointermove', 120);
      letGo(h);
      h.send('pointermove', 200);
      expect(h.turns).toHaveLength(1);
      h.send('pointerdown', 200);
      h.send('pointermove', 210);
      expect(h.turns).toEqual([
        [20, 0],
        [10, 0],
      ]);
    });
  }

  it('follows the first finger only, and starts only on a book that turns', () => {
    const h = held();
    h.send('pointerdown', 100);
    h.send('pointerdown', 300, { pointerId: 2 });
    h.send('pointermove', 400, { pointerId: 2 });
    h.send('pointerup', 400, { pointerId: 2, buttons: 0 });
    h.send('pointermove', 110);
    h.send('pointerup', 110, { buttons: 0 });
    expect(h.turns).toEqual([[10, 0]]);

    h.book.closed = false;
    h.send('pointerdown', 100);
    h.send('pointermove', 200);
    expect(h.turns).toHaveLength(1);
  });

  it('hears nothing more from a canvas that was replaced', () => {
    const h = held();
    const next = canvas();
    h.drag.listen(next.surface);
    h.send('pointerdown', 100);
    h.send('pointermove', 200);
    expect(h.turns).toEqual([]);
    next.send('pointerdown', 100);
    next.send('pointermove', 200);
    expect(h.turns).toEqual([[100, 0]]);
  });
});
