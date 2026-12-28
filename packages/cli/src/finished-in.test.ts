import { describe, expect, it } from 'vitest';
import { finishedIn } from './finished-in.ts';

describe('finishedIn', () => {
  it('counts the books finished that year, and never one that was given up', () => {
    const books = [
      { status: 'read', finished: '2026-03-04' },
      { status: 'abandoned', finished: '2026-02-01' },
      { status: 'read', finished: '2025-12-31' },
      { status: 'read' },
    ] as const;
    expect(finishedIn(books, '2026')).toBe(1);
  });

  it('still counts a book finished that year and now being read again', () => {
    expect(finishedIn([{ status: 'reading', finished: '2026-01-10' }], '2026')).toBe(1);
  });
});
