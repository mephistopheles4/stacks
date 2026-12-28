import type { BookRecord } from '@stacks/core';

/**
 * How many books were finished in a year. An abandoned book's `finished` is the day it was given up,
 * so it is not counted. A book being read again is: it was finished that year, whatever it is now.
 */
export function finishedIn(
  books: readonly Pick<BookRecord, 'status' | 'finished'>[],
  year: string,
): number {
  return books.filter(
    (book) => book.status !== 'abandoned' && book.finished?.startsWith(year) === true,
  ).length;
}
