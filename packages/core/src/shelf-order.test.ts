import { describe, expect, it } from 'vitest';
import { compareShelfPosition, SHELVED_STATUSES, type Positionable } from './shelf-order.ts';

const read = (title: string, over: Partial<Positionable> = {}): Positionable => ({
  title,
  status: 'read',
  ...over,
});
const reading = (title: string, started: string): Positionable => ({
  title,
  status: 'reading',
  started,
});

describe('compareShelfPosition', () => {
  // Each list is written in the order it belongs on the shelf.
  it.each<[string, Positionable[]]>([
    [
      'two books being read, the one started last first',
      [reading('B', '2026-05-02'), reading('A', '2026-03-01'), read('C', { shelfOrder: 1 })],
    ],
    [
      'numbered books, then the rest by date',
      [
        read('D', { shelfOrder: 1, finished: '2001-01-01' }),
        read('C', { shelfOrder: 2 }),
        read('B', { finished: '2026-05-01' }),
        read('A', { finished: '2025-05-01' }),
      ],
    ],
    [
      'two books with one number, by date',
      [
        read('B', { shelfOrder: 5, finished: '2026-05-01' }),
        read('A', { shelfOrder: 5, finished: '2025-05-01' }),
      ],
    ],
    [
      'the date it was finished, before the date it was started',
      [
        read('B', { started: '2020-01-01', finished: '2026-05-01' }),
        read('A', { started: '2025-01-01', finished: '2025-05-01' }),
      ],
    ],
    [
      'a book with only a start date among the finished ones, and undated books last',
      [
        read('D', { finished: '2026-05-01' }),
        read('C', { status: 'abandoned', started: '2026-02-01' }),
        read('B', { finished: '2025-05-01' }),
        read('A'),
      ],
    ],
    [
      'one date, by title',
      [
        read('A', { finished: '2026-05-01' }),
        read('B', { finished: '2026-05-01' }),
        read('C', { finished: '2026-05-01' }),
      ],
    ],
  ])('puts in order: %s', (_, shelf) => {
    // Asked about every pair both ways round: which way a sort asks is the browser's own choice.
    shelf.forEach((first, i) => {
      for (const later of shelf.slice(i + 1)) {
        expect(compareShelfPosition(first, later), `${first.title}, ${later.title}`).toBeLessThan(
          0,
        );
        expect(
          compareShelfPosition(later, first),
          `${later.title}, ${first.title}`,
        ).toBeGreaterThan(0);
      }
    });
  });
});

describe('SHELVED_STATUSES', () => {
  it('holds every status but the wishlist', () => {
    expect([...SHELVED_STATUSES].sort()).toEqual(['abandoned', 'read', 'reading']);
  });
});
