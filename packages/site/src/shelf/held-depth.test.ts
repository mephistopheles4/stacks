import { describe, expect, it } from 'vitest';
import { drawHeld, type HeldDepth } from './held-depth.ts';

const NEAR = 0.1;
const FAR = 100;

interface Book extends HeldDepth {
  readonly name: string;
}

/**
 * One pixel of a screen, with the depth test WebGL makes: a thing is drawn where its window depth is
 * nearer than what is there. The room is drawn already, `roomAt` from the camera.
 */
function pixel(roomAt: number) {
  const windowDepth = (distance: number): number => (FAR / (FAR - NEAR)) * (1 - NEAR / distance);
  let range: readonly [near: number, far: number] = [0, 1];
  let depth = windowDepth(roomAt);
  let shown = 'room';
  return {
    target: {
      range: (near: number, far: number): void => {
        range = [near, far];
      },
      clearDepth: (): void => {
        depth = 1;
      },
      draw: (books: readonly Book[]): void => {
        for (const { name, distance } of books) {
          const at = range[0] + (range[1] - range[0]) * windowDepth(distance);
          if (at >= depth) continue;
          depth = at;
          shown = name;
        }
      },
    },
    shown: () => shown,
    range: () => range,
  };
}

function shows(roomAt: number, ...books: Book[]): string {
  const { target, shown } = pixel(roomAt);
  drawHeld(books, NEAR, target);
  return shown();
}

const book = (turned: number, distance = 1.2, name = 'book'): Book => ({ name, turned, distance });

describe('a held book against the room', () => {
  it('is hidden in its slot by what stands before it', () => {
    expect(shows(1.1, book(0))).toBe('room');
    expect(shows(1.3, book(0))).toBe('book');
  });

  it('is whole in the hand, whatever stands before it', () => {
    // down to a board the camera's near plane cuts
    for (const board of [1.1, 0.5, 0.11, NEAR]) expect(shows(board, book(1))).toBe('book');
  });

  it('comes past what hid it one thing at a time, the farthest first', () => {
    const passes = (roomAt: number): number => {
      for (let step = 0; step <= 100; step += 1) {
        if (shows(roomAt, book(step / 100)) === 'book') return step;
      }
      return Infinity;
    };
    const at = [1.1, 0.9, 0.6, 0.3].map(passes);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(new Set(at).size).toBe(at.length);
    // even the neighbour just before it still hides it as the turn begins
    expect(at[0]).toBeGreaterThan(2);
  });

  it('leaves the whole depth range to the next frame’s room', () => {
    const { target, range } = pixel(1.1);
    drawHeld([book(0.4)], NEAR, target);
    expect(range()).toEqual([0, 1]);
  });
});

describe('two books in the air', () => {
  it('is over a book still on its way back, whichever was picked up first', () => {
    const inHand = book(1, 1.2, 'in hand');
    const goingBack = book(0.5, 0.8, 'going back');
    expect(shows(2, inHand, goingBack)).toBe('in hand');
    expect(shows(2, goingBack, inHand)).toBe('in hand');
  });

  it('leaves the nearer of two books in the hand in front', () => {
    const near = book(1, 1, 'near');
    const far = book(0.95, 1.4, 'far');
    expect(shows(0.5, near, far)).toBe('near');
    expect(shows(0.5, far, near)).toBe('near');
  });
});
