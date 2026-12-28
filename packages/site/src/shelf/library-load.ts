import type { Library, LibraryBook } from '@stacks/core';

/**
 * The list of books, fetched while the page runs and not imported.
 *
 * `library.json` is a build artifact, so a site built before `stacks build` has run answers 404 and
 * shows an empty shelf rather than failing to build at all. Any other way of not getting the list is
 * a failure, and the visitor is told: an empty bookcase with no sentence looks like a library with no
 * books in it.
 *
 * ⚠️ **A slow list is never cut off.** On a slow line a limit would fail at every reload, and the
 * visitor would never get in. After `SLOW_LIST_MS` the page says that it is waiting, and it waits on.
 */
export const SLOW_LIST_MS = 20_000;

export const SLOW_LIST_MESSAGE = 'The list of books is taking a while.';
export const LIST_FAILED_MESSAGE = 'The list of books did not load. Reload to try again.';

/**
 * The books, or `undefined` when the list could not be had, with the sentence for that left up.
 *
 * `say` puts a sentence up in place of the shelf, or takes it down when it is handed nothing.
 */
export async function loadLibrary(
  say: (message: string | undefined) => void,
): Promise<LibraryBook[] | undefined> {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    say(SLOW_LIST_MESSAGE);
  }, SLOW_LIST_MS);
  try {
    const books = await fetchBooks();
    if (slow) say(undefined);
    return books;
  } catch (error) {
    console.warn('the list of books did not load', error);
    say(LIST_FAILED_MESSAGE);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBooks(): Promise<LibraryBook[]> {
  const response = await fetch('/library.json');
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  // Only the shape is checked: nothing here validates a book, and the shelf reads a file this
  // repository's own build produced.
  const library = (await response.json()) as Partial<Library> | null;
  const books: unknown = library?.books;
  if (!Array.isArray(books)) throw new Error('library.json holds no list of books');
  return books as LibraryBook[];
}
