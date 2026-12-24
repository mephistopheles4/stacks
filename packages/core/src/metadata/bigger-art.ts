import { isProbablySameBook, isValidIsbn, normaliseIsbn } from '../identity.ts';
import * as appleBooks from './apple-books.ts';
import * as googleBooks from './google-books.ts';
import type { HttpGet } from './http.ts';
import { checkedReadingLanguage, DEFAULT_READING_LANGUAGE } from './language.ts';
import type { MetadataOptions } from './index.ts';
import type { BookMetadata } from './types.ts';

/** One provider's large art for a book, and what that provider calls the book. */
export interface ArtOffer {
  readonly url: string;
  readonly title: string;
  readonly author?: string;
}

export interface ArtSearch {
  readonly offers: readonly ArtOffer[];
  /** False when a provider gave no usable reply, so "nothing found" is not yet true. */
  readonly allAnswered: boolean;
}

/**
 * Large art for one book, from every provider that can have some.
 *
 * Not `lookup`: that keeps Open Library's cover when it has a real one and never
 * takes the others' art, and Open Library's largest is 500px. So Apple and
 * Google are asked directly, and Open Library is not asked at all.
 */
export async function findLargeArt(
  book: { readonly title: string; readonly author?: string; readonly isbn?: string },
  get: HttpGet,
  options: MetadataOptions = {},
): Promise<ArtSearch> {
  let allAnswered = true;
  const asked: HttpGet = async (url) => {
    const reply = await get(url);
    if (reply === undefined) allAnswered = false;
    return reply;
  };

  const records = [
    await appleBooks.findRecord(book.title, book.author, asked),
    await googleRecord(book, asked, options),
  ];

  const offers = records.flatMap((record) =>
    record?.coverUrlLarge === undefined
      ? []
      : [
          {
            url: record.coverUrlLarge,
            title: record.title,
            ...(record.author === undefined ? {} : { author: record.author }),
          },
        ],
  );
  return { offers, allAnswered };
}

async function googleRecord(
  book: { readonly title: string; readonly author?: string; readonly isbn?: string },
  get: HttpGet,
  options: MetadataOptions,
): Promise<BookMetadata | undefined> {
  const wanted = `${book.title} ${book.author ?? ''}`.trim();
  const isSame = (found: BookMetadata): boolean =>
    isProbablySameBook(wanted, `${found.title} ${found.author ?? ''}`);

  if (book.isbn !== undefined && isValidIsbn(book.isbn)) {
    const found = await googleBooks.volumeByIsbn(book.isbn, get, options.googleBooksKey);
    // A volume that names another ISBN, or none, has to pass on its title instead.
    return found !== undefined && (found.isbn === normaliseIsbn(book.isbn) || isSame(found))
      ? found
      : undefined;
  }

  const language = checkedReadingLanguage(options.language ?? DEFAULT_READING_LANGUAGE);
  const found = await googleBooks.searchByTitle(wanted, get, language, options.googleBooksKey);
  return found.find((record) => record.coverUrlLarge !== undefined && isSame(record));
}
