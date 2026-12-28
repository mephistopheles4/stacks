import { describe, expect, it } from 'vitest';
import { COVER_SOURCES, coverSourceFor } from '../covers/cover-source.ts';
// `isHost` was written out here first and is now shared: six files had grown
// their own copy, which is the shape a helper is supposed to prevent.
import { CAPTURED_ISBN, fixtureHttpGet, isHost, readApiFixture } from '../test-support.ts';
import type { HttpGet } from './http.ts';
import { lookup, lookupByIsbn, searchByTitle, type BookMetadata } from './index.ts';
import { lookupByIsbn as openLibraryIsbn } from './open-library.ts';

/**
 * Every response here is a **real** captured one (`fixtures/api/`, refreshed by
 * `scripts/capture-api-fixtures.ts`). No test makes a live call — the fixture
 * reader throws on an unmapped URL, so a stray network reach fails loudly
 * rather than quietly passing down the not-found path.
 */

const GOOGLE_BOOKS = 'www.googleapis.com';
const OREILLY = 'learning.oreilly.com';
const APPLE = 'itunes.apple.com';

const openLibraryHit = fixtureHttpGet({
  '/api/books': 'open-library-isbn-hit.json',
  '/search.json': 'open-library-search-hit.json',
});

const openLibraryMiss = fixtureHttpGet({
  '/api/books': 'open-library-isbn-miss.json',
  '/search.json': 'open-library-search-miss.json',
  'googleapis.com': 'google-books-quota-exceeded.json',
});

describe('ISBN hit', () => {
  it('resolves a real ISBN through Open Library', async () => {
    const result = await lookupByIsbn(CAPTURED_ISBN, openLibraryHit);

    expect(result).toBeDefined();
    expect(result?.title).toBe('Thinking in systems : a primer');
    expect(result?.author).toBe('Donella H. Meadows, Diana Wright');
    expect(result?.isbn).toBe(CAPTURED_ISBN);
    expect(result?.pages).toBe(240);
    expect(result?.coverUrl).toMatch(/^https:\/\/covers\.openlibrary\.org\//);
    expect(result?.source).toBe('open-library');
  });

  it('accepts a hyphenated ISBN', async () => {
    const result = await lookupByIsbn('978-1-60358-055-7', openLibraryHit);
    expect(result?.isbn).toBe(CAPTURED_ISBN);
  });

  /**
   * The URL, pinned as a literal. The fixture readers above match on the
   * substring `/api/books`, which the bare path Open Library now answers 404 to
   * contains as well — so nothing else in this suite could tell the two apart,
   * and every lookup silently fell through to Google. See ADR-0093.
   */
  it('asks the /api/books.json path, not the bare one that answers 404', async () => {
    const asked: string[] = [];
    const recording: HttpGet = async (url) => {
      asked.push(url);
      return openLibraryHit(url);
    };

    await openLibraryIsbn('978-1-60358-055-7', recording);

    expect(asked).toEqual([
      'https://openlibrary.org/api/books.json?bibkeys=ISBN:9781603580557&jscmd=data',
    ]);
  });
});

describe('fuzzy title search', () => {
  it('finds a book from a partial title and ranks the best match first', async () => {
    const results = await searchByTitle('thinking in systems', openLibraryHit);

    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.title.toLowerCase()).toContain('thinking in systems');
    expect(results[0]?.author).toBe('Donella H. Meadows');
  });

  /**
   * **This used to read "prefers a 13-digit ISBN out of the pile"**, and the
   * pile was the bug: a work's `isbn` list jumbles every edition in every
   * language, and its first 13-digit entry was a Turkish one for *Thinking, Fast
   * and Slow*. The ISBN now comes from the one edition the search projects, and
   * the 13-digit preference survives only *within* that edition, where the 10
   * and the 13 name the same book. See ADR-0094.
   */
  it('takes the ISBN of the one edition the search projects, 13 digits first', async () => {
    const results = await searchByTitle('thinking in systems', openLibraryHit);
    expect(results[0]?.isbn).toBe(CAPTURED_ISBN);
  });

  it('routes a non-ISBN term to search rather than ISBN lookup', async () => {
    // If `lookup` tried the ISBN endpoint here it would throw: no fixture is
    // mapped for /api/books in this reader. Google and Apple *are* mapped —
    // both are asked about every book now — so an unmapped `/api/books` still
    // isolates the one route this test is about.
    const searchOnly = fixtureHttpGet({
      '/search.json': 'open-library-search-hit.json',
      'googleapis.com': 'google-books-quota-exceeded.json',
      'itunes.apple.com': 'apple-search-near-miss.json',
    });
    const results = await lookup('thinking in systems', searchOnly);
    expect(results.length).toBeGreaterThan(0);
  });
});

describe("O'Reilly is not a provider (#450)", () => {
  /**
   * A recording reader, so a request to O'Reilly shows up in `seen` instead of
   * throwing on an unmapped URL the way `fixtureHttpGet` does.
   */
  function recording(answer: (url: string) => unknown): { get: HttpGet; seen: string[] } {
    const seen: string[] = [];
    const get: HttpGet = async (url) => {
      seen.push(url);
      return answer(url);
    };
    return { get, seen };
  }

  /** O'Reilly's search site and API host, which no lookup may ask (ADR-0147). */
  const asked = (seen: readonly string[]): boolean =>
    seen.some((url) => isHost(url, OREILLY) || isHost(url, 'api.oreilly.com'));

  it('is not asked for an ISBN every provider misses', async () => {
    const { get, seen } = recording(() => undefined);

    expect(await lookup(CAPTURED_ISBN, get)).toEqual([]);
    expect(seen.length).toBeGreaterThan(0);
    expect(asked(seen)).toBe(false);
  });

  it('is not asked for a title every provider misses', async () => {
    const { get, seen } = recording(() => undefined);

    expect(await lookup('Learning AI-Native Software Engineering', get)).toEqual([]);
    expect(seen.length).toBeGreaterThan(0);
    expect(asked(seen)).toBe(false);
  });

  it('is not asked to lend a cover to an Open Library hit that has none', async () => {
    // The path `borrowOReillyCover` took: Open Library knows the ISBN, holds no
    // art for it, and Google has nothing either.
    const hit = readApiFixture('open-library-isbn-hit.json') as Record<
      string,
      Record<string, unknown>
    >;
    const withoutCover = Object.fromEntries(
      Object.entries(hit).map(([key, { cover: _removed, ...book }]) => [key, book]),
    );
    const { get, seen } = recording((url) => {
      if (url.includes('/api/books')) return withoutCover;
      return isHost(url, GOOGLE_BOOKS)
        ? readApiFixture('google-books-quota-exceeded.json')
        : undefined;
    });

    const [best] = await lookup(CAPTURED_ISBN, get);

    expect(best?.source).toBe('open-library');
    expect(best?.coverUrl).toBeUndefined();
    expect(asked(seen)).toBe(false);
  });

  it('is not asked after Open Library has already found the book by title', async () => {
    const { get, seen } = recording((url) =>
      url.includes('/search.json') ? readApiFixture('open-library-search-hit.json') : undefined,
    );

    await searchByTitle('thinking in systems', get);
    expect(asked(seen)).toBe(false);
  });

  it("still names the bytes of an O'Reilly cover already in a vault", () => {
    // `cover_source: oreilly` stays in the contract as provenance for notes
    // written before the provider was removed; nothing writes it any more.
    expect(coverSourceFor('https://learning.oreilly.com/covers/urn:orm:book:123/1200w/')).toBe(
      'oreilly',
    );
    expect(COVER_SOURCES).toContain('oreilly');
  });
});

describe('two records of one book in one response', () => {
  /**
   * Open Library answers "12 Rules for Life" with the authored record *and* an
   * empty twin carrying only a title and a Penguin ISBN. Ranking preferred the
   * empty one — 2.0 against 1.914 — because scoring title and author as one
   * string made the author's tokens read as padding against a title-only query.
   *
   * Google and Apple are mapped so a regression fails on the assertion below
   * rather than on an unmapped URL: the losing path gap-fills, and a thrown
   * "no fixture mapped" would hide *which* record won.
   */
  const sparseSibling = fixtureHttpGet({
    '/search.json': 'open-library-search-sparse-sibling.json',
    'googleapis.com': 'google-books-quota-exceeded.json',
    'itunes.apple.com': '',
  });

  it('does not prefer a record for lacking an author', async () => {
    const [best] = await lookup('12 Rules for Life', sparseSibling);

    expect(best?.author).toBe('Jordan B. Peterson');
    expect(best?.pages).toBe(480);
  });

  it('still keeps the summaries out', async () => {
    // Three of the five captured docs are study guides. Preferring completeness
    // must not become preferring whichever derivative is best documented.
    const results = await lookup('12 Rules for Life', sparseSibling);
    expect(results.every((book) => !/summary/i.test(book.title))).toBe(true);
  });
});

describe('API miss', () => {
  it('treats Open Library’s empty-object miss as not-found, not as a hit', async () => {
    // The captured miss is `{}` with HTTP 200 — anything keying off status
    // would call this a success and return nothing useful.
    const result = await lookupByIsbn('9790000000001', openLibraryMiss);
    expect(result).toBeUndefined();
  });

  it('returns no results for a search that matches nothing', async () => {
    expect(await searchByTitle('zzzqqqxx no such book anywhere', openLibraryMiss)).toEqual([]);
  });

  it('degrades to not-found when the Google Books fallback is out of quota', async () => {
    // Captured for real: an unauthenticated request 429s against a *shared*
    // consumer project. That must read as a miss, never as a crash.
    expect(await lookupByIsbn('9790000000001', openLibraryMiss)).toBeUndefined();
    expect(await lookup('zzzqqqxx no such book anywhere', openLibraryMiss)).toEqual([]);
  });

  it('keeps the ISBN that was asked for when only Google answers and names none', async () => {
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? { items: [{ id: 'tidal', volumeInfo: { title: 'The Tidal Engine' } }] }
        : await openLibraryMiss(url);

    expect((await lookupByIsbn('978-1-60358-055-7', get))?.isbn).toBe(CAPTURED_ISBN);
  });

  it('appends the Google Books key only when there is one', async () => {
    const seen: string[] = [];
    const spy = async (url: string): Promise<undefined> => {
      seen.push(url);
      return undefined;
    };

    await searchByTitle('anything', spy);
    expect(seen.some((url) => url.includes('key='))).toBe(false);

    seen.length = 0;
    await searchByTitle('anything', spy, { googleBooksKey: 'abc 123' });
    const google = seen.find((url) => isHost(url, GOOGLE_BOOKS));
    expect(google).toContain('key=abc%20123');
  });

  it('borrows a cover from the fallback when the primary has none', async () => {
    // Open Library often knows a book and has no art for it. Before this, the
    // chain stopped at the first provider and the book got a blank spine even
    // though Google had the cover.
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? {
            items: [
              {
                volumeInfo: {
                  title: 'Thinking in systems',
                  subtitle: 'a primer',
                  authors: ['Donella H. Meadows'],
                  pageCount: 240,
                  imageLinks: { thumbnail: 'http://books.google.com/x?zoom=1&edge=curl' },
                },
              },
            ],
          }
        : { docs: [{ title: 'Thinking in Systems', author_name: ['Donella H. Meadows'] }] };

    const [result] = await lookup('thinking in systems', get);
    expect(result?.source).toBe('open-library');
    expect(result?.title).toBe('Thinking in Systems'); // primary's own fields kept
    expect(result?.coverUrl).toBe('https://books.google.com/x?zoom=1'); // gap filled
    expect(result?.pages).toBe(240);
  });

  it('replaces a guessed cover with a confirmed one', async () => {
    // Open Library search returns no cover id for some books, so the URL is
    // synthesised from the ISBN — and that endpoint answers with a placeholder
    // as readily as with art. Treating it as a real cover made the record look
    // complete, so the fallback was never asked and the book got nothing.
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? {
            items: [
              {
                volumeInfo: {
                  title: 'AI Snake Oil',
                  authors: ['Arvind Narayanan'],
                  industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780691249148' }],
                  imageLinks: { thumbnail: 'http://books.google.com/real-cover' },
                },
              },
            ],
          }
        : {
            docs: [
              {
                title: 'AI Snake Oil',
                author_name: ['Arvind Narayanan'],
                number_of_pages_median: 384,
                // The ISBN lives on the one projected edition now, in the
                // reading language — a work-level `isbn` is never read (ADR-0094).
                // Without it there is no ISBN, so no guessed cover to replace.
                editions: { docs: [{ language: ['eng'], isbn: ['9780691249148'] }] },
              },
            ],
          };

    const [result] = await lookup('ai snake oil', get);
    expect(result?.coverUrl).toBe('https://books.google.com/real-cover');
    expect(result?.coverIsSpeculative).toBe(false);
  });

  it('keeps the guessed cover when the fallback has nothing better', async () => {
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? { items: [] }
        : {
            docs: [
              {
                title: 'Obscure Book',
                author_name: ['A N Other'],
                // On the projected edition, for the reason given in the test above.
                editions: { docs: [{ language: ['eng'], isbn: ['9781000000016'] }] },
              },
            ],
          };

    const [result] = await lookup('obscure book', get);
    expect(result?.coverUrl).toContain('covers.openlibrary.org/b/isbn/');
    expect(result?.coverIsSpeculative).toBe(true);
  });

  it('refuses a cover from a book that is not the same book', async () => {
    // A cover borrowed from the wrong edition is worse than no cover at all.
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? {
            items: [
              {
                volumeInfo: {
                  title: 'An Entirely Different Book',
                  authors: ['Someone Else'],
                  imageLinks: { thumbnail: 'http://books.google.com/wrong' },
                },
              },
            ],
          }
        : { docs: [{ title: 'Thinking in Systems', author_name: ['Donella H. Meadows'] }] };

    const [result] = await lookup('thinking in systems', get);
    expect(result?.coverUrl).toBeUndefined();
  });

  /**
   * **This assertion is the reverse of what it used to be, deliberately.**
   *
   * It read *"does not go looking when the primary result is already complete"*
   * and asserted Google was never asked. That was a real saving and it bought a
   * defect: which providers a book records as contributors would depend on
   * whether *another* provider's answer happened to be thin. Two books with
   * identical inputs would carry different provenance, invisibly, and a book
   * whose Open Library record was complete could never acquire a
   * `google_volume_id` — which is also the id that discharges Google's
   * per-result attribution obligation.
   *
   * So both are asked for every book. The cache makes the repeat free after the
   * first run, and a failure is never cached, so a provider that was down is
   * re-asked next time. See docs/spec/metadata-merge/04-claims.md, C5.
   */
  it('asks Google and Apple even when the primary record has no gaps', async () => {
    const seen: string[] = [];
    const get: HttpGet = async (url) => {
      seen.push(url);
      return isHost(url, APPLE)
        ? readApiFixture('apple-search-near-miss.json')
        : readApiFixture('open-library-isbn-hit.json');
    };

    await lookup(CAPTURED_ISBN, get);

    expect(seen.some((url) => isHost(url, GOOGLE_BOOKS))).toBe(true);
    expect(seen.some((url) => isHost(url, APPLE))).toBe(true);
    // Kept from before the removal; the new block above is the real guard.
    expect(seen.some((url) => isHost(url, OREILLY))).toBe(false);
  });

  it('survives a reader that fails outright', async () => {
    const broken = async (): Promise<undefined> => undefined;
    expect(await lookupByIsbn(CAPTURED_ISBN, broken)).toBeUndefined();
    expect(await searchByTitle('anything', broken)).toEqual([]);
  });
});

/**
 * A title search takes **one** edition's ISBN, in the reading language.
 *
 * `lookup('Thinking, Fast and Slow')` returned `9789754345315` — Varlık
 * Yayınları, Turkish — because Open Library's search answers with a *work*, and
 * a work's `isbn` list jumbles 36 editions in 8 languages. Its first 13-digit
 * entry was Turkish, and so were the `publisher`, `published`, cover and OLID
 * read beside it, each from a different edition. See ADR-0094.
 */
describe('a title search takes one edition, in the reading language', () => {
  const KAHNEMAN = 'Thinking, Fast and Slow';
  const TURKISH_ISBN = '9789754345315';

  interface SearchBody {
    readonly docs: readonly Record<string, unknown>[];
  }

  /** The captured Kahneman response, its first work changed by `edit`. */
  function openLibraryAnswering(
    edit: (work: Record<string, unknown>) => Record<string, unknown> = (work) => work,
  ): HttpGet {
    const body = readApiFixture('open-library-search-language.json') as SearchBody;
    const [first = {}, ...rest] = body.docs;
    const edited = { ...body, docs: [edit({ ...first }), ...rest] };
    return async (url) => (url.includes('/search.json') ? edited : undefined);
  }

  it('takes the ISBN, OLID, publisher, date and cover of the English edition', async () => {
    const [best] = await searchByTitle(KAHNEMAN, openLibraryAnswering());

    expect(best?.title).toBe('Thinking, fast and slow');
    expect(best?.isbn).not.toBe(TURKISH_ISBN);
    expect(best?.isbn).toBe('9780385676519');
    expect(best?.openLibraryOlid).toBe('OL36689110M');
    expect(best?.publisher).toBe('Doubleday Canada');
    expect(best?.published).toBe('2011');
    expect(best?.coverUrl).toBe('https://covers.openlibrary.org/b/id/15129456-L.jpg');
  });

  it('keeps the work-level facts no edition carries', async () => {
    // The projection has no author, no page count and no subjects, so those
    // still come from the work — and so does the title every ranking reads.
    const [best] = await searchByTitle(KAHNEMAN, openLibraryAnswering());

    expect(best?.author).toBe('Daniel Kahneman');
    expect(best?.pages).toBe(528);
    expect(best?.subjects).toContain('Intuition');
  });

  /** What a work with no usable edition must come back without. */
  function expectNoEditionFields(best: BookMetadata | undefined): void {
    expect(best?.title).toBe('Thinking, fast and slow');
    expect(best?.isbn).toBeUndefined();
    expect(best?.openLibraryOlid).toBeUndefined();
    expect(best?.publisher).toBeUndefined();
    expect(best?.published).toBeUndefined();
    // Not the work's `cover_i` either — that is some edition's art, in some
    // language — and no by-ISBN guess, since there is no ISBN to guess from.
    expect(best?.coverUrl).toBeUndefined();
  }

  it('takes no ISBN at all when the work carries no edition', async () => {
    // Falling back to the work's list would reinstate the bug on this path.
    const [best] = await searchByTitle(
      KAHNEMAN,
      openLibraryAnswering(({ editions: _dropped, ...work }) => work),
    );
    expectNoEditionFields(best);
  });

  it('takes no ISBN when the edition that came back is in another language', async () => {
    // The query clause is the filter and this is the check: anything that gets
    // past the clause — an unbalanced quote turns it into literal text — fails
    // closed here instead of being trusted.
    const [best] = await searchByTitle(
      KAHNEMAN,
      openLibraryAnswering((work) => ({
        ...work,
        editions: { docs: [{ ...editionOf(work), language: ['pol'] }] },
      })),
    );
    expectNoEditionFields(best);
  });

  function editionOf(work: Record<string, unknown>): Record<string, unknown> {
    const editions = work['editions'] as { docs: Record<string, unknown>[] };
    return editions.docs[0] ?? {};
  }

  it('asks Open Library for editions in the reading language', async () => {
    const asked: string[] = [];
    await searchByTitle(KAHNEMAN, async (url) => {
      asked.push(url);
      return undefined;
    });

    const url = new URL(asked.find((each) => isHost(each, 'openlibrary.org')) ?? 'about:blank');
    expect(url.searchParams.get('q')).toBe('Thinking, Fast and Slow language:eng');
    expect(url.searchParams.get('fields')?.split(',')).toEqual(
      expect.arrayContaining(['key', 'language', 'editions']),
    );
  });

  it('lowercases a bare OR, AND or NOT, which Open Library answers with a 500', async () => {
    // Measured: `Sapiens OR Homo language:eng` is HTTP 500, twice, and a 500
    // is retried three times and never cached — so every run would re-ask.
    const asked: string[] = [];
    const recording: HttpGet = async (url) => {
      asked.push(url);
      return undefined;
    };

    await searchByTitle('Sapiens OR Homo AND Deus NOT ORACLE', recording);

    const url = new URL(asked.find((each) => isHost(each, 'openlibrary.org')) ?? 'about:blank');
    expect(url.searchParams.get('q')).toBe('Sapiens or Homo and Deus not ORACLE language:eng');
  });
});

/**
 * Google's title search, on the same rule.
 *
 * Its volumes carry a `language`, and a volume in another language is refused
 * whole — not a primary, not a contributor — so no translation's ISBN, pages,
 * cover, publisher or description can reach a note. `langRestrict` would have
 * done it in the URL and moved every cached response with it. See ADR-0094 and
 * ADR-0113.
 */
describe("Google's title search refuses a volume in another language", () => {
  interface VolumesBody {
    readonly items: readonly { readonly volumeInfo: Record<string, unknown> }[];
  }

  /** *Hızlı ve Yavaş Düşünme*, as captured, with its `language` set to `language`. */
  function googleAnswering(language: string | undefined): HttpGet {
    const body = readApiFixture('google-books-volume-foreign.json') as VolumesBody;
    const [volume] = body.items;
    const { language: _captured, ...info } = volume?.volumeInfo ?? {};
    const answer = {
      ...body,
      items: [{ ...volume, volumeInfo: language === undefined ? info : { ...info, language } }],
    };

    // Open Library knows nothing, so Google's title search is the primary.
    const primary = fixtureHttpGet({
      '/search.json': 'open-library-search-miss.json',
      'itunes.apple.com': '',
    });
    return async (url) => (isHost(url, GOOGLE_BOOKS) ? answer : await primary(url));
  }

  const TURKISH_ISBN = '9789754345315';

  it('refuses the volume when it is not in the reading language', async () => {
    // Open Library misses, so a whole refusal leaves nothing.
    expect(await lookup('Thinking, Fast and Slow', googleAnswering('tr'))).toEqual([]);
  });

  it('refuses a same-titled translation as a contributor to another primary', async () => {
    // Open Library knows the book but carries no ISBN, so `fillGaps` asks
    // Google by title — and an invented Italian volume with the same title and
    // author answers. Before #396 it filled pages, cover and the merged fields.
    const hit = readApiFixture('open-library-search-hit.json') as {
      docs: Record<string, unknown>[];
    };
    const withoutIsbns = {
      ...hit,
      docs: hit.docs.map(({ isbn: _work, editions, ...doc }) => {
        const inner = editions as { docs: Record<string, unknown>[] };
        return { ...doc, editions: { ...inner, docs: inner.docs.map(({ isbn: _e, ...e }) => e) } };
      }),
    };
    const rest = fixtureHttpGet({
      'googleapis.com': 'google-books-volume-translation.json',
      [APPLE]: '',
    });
    const get: HttpGet = async (url) =>
      url.includes('/search.json') ? withoutIsbns : await rest(url);

    const [best] = await lookup('Thinking in systems', get);

    expect(best?.source).toBe('open-library');
    expect(best?.volumeId).toBeUndefined();
    // Google leads `published` and `subjects`, so these are where a kept
    // contributor would show.
    expect(best?.published).toBe('2008');
    expect(best?.subjects ?? []).not.toContain('Invented Category');
  });

  it('survives a malformed item while refusing by language', async () => {
    const malformed = { kind: 'books#volumes', items: [null, 'volume', {}] };
    const rest = fixtureHttpGet({
      '/search.json': 'open-library-search-miss.json',
      [APPLE]: '',
    });
    const get: HttpGet = async (url) => (isHost(url, GOOGLE_BOOKS) ? malformed : await rest(url));

    expect(await lookup('Thinking, Fast and Slow', get)).toEqual([]);
  });

  it('keeps the ISBN of a volume in the reading language', async () => {
    const [best] = await lookup('Thinking, Fast and Slow', googleAnswering('en'));
    expect(best?.isbn).toBe(TURKISH_ISBN);
  });

  it('compares the primary subtag only', async () => {
    const [best] = await lookup('Thinking, Fast and Slow', googleAnswering('EN-GB'));
    expect(best?.isbn).toBe(TURKISH_ISBN);
  });

  it('keeps the ISBN of a volume that reports no language', async () => {
    // Unknown is not a mismatch, and dropping it would cost dedup on every
    // such volume.
    const [best] = await lookup('Thinking, Fast and Slow', googleAnswering(undefined));
    expect(best?.isbn).toBe(TURKISH_ISBN);
  });

  describe('with a reading language other than English', () => {
    it('keeps the ISBN of a volume in that language', async () => {
      const [best] = await lookup('Hızlı ve Yavaş Düşünme', googleAnswering('tr'), {
        language: 'tr',
      });
      expect(best?.isbn).toBe(TURKISH_ISBN);
    });

    it('refuses an English volume', async () => {
      const results = await lookup('Hızlı ve Yavaş Düşünme', googleAnswering('en'), {
        language: 'tr',
      });
      expect(results).toEqual([]);
    });
  });
});

/**
 * Which provider's value a lookup ends up with. Every book, answer and address
 * here is invented.
 */
describe('a lookup keeps the better value it holds', () => {
  const ISBN = '9781000000016';
  const OL_COVER = 'https://covers.openlibrary.org/b/id/7-L.jpg';
  const GUESSED_COVER = `https://covers.openlibrary.org/b/isbn/${ISBN}-L.jpg`;
  const GOOGLE_COVER = 'https://books.google.com/x?zoom=1';
  const APPLE_COVER = 'https://is1.mzstatic.com/a/1200x1200bb.jpg';

  interface Answers {
    /** Open Library's one search hit, beyond its title. */
    readonly work?: object;
    readonly edition?: object;
    /** Google's volume for an ISBN question, and for a title question. */
    readonly byIsbn?: object;
    readonly byTitle?: object;
    readonly apple?: object;
  }

  const volumes = (info: object | undefined): unknown =>
    info === undefined ? { items: [] } : { items: [{ id: 'invented0001', volumeInfo: info }] };

  const answering =
    ({ work, edition, byIsbn, byTitle, apple }: Answers): HttpGet =>
    async (url) => {
      if (isHost(url, GOOGLE_BOOKS)) return volumes(url.includes('isbn:') ? byIsbn : byTitle);
      if (isHost(url, APPLE)) return { results: apple === undefined ? [] : [apple] };
      return {
        docs: [
          {
            title: 'Harbour Lights Along the Coast',
            author_name: ['Mara Vell'],
            ...work,
            ...(edition === undefined
              ? {}
              : { editions: { docs: [{ language: ['eng'], ...edition }] } }),
          },
        ],
      };
    };

  const find = async (answers: Answers): Promise<BookMetadata | undefined> =>
    (await lookup('Harbour Lights Along the Coast Mara Vell', answering(answers)))[0];

  const google = {
    title: 'Harbour Lights Along the Coast',
    authors: ['Mara Vell', 'Tom Oake'],
    pageCount: 99,
    publisher: 'Riverbend Press',
    publishedDate: '2019-04-02',
    categories: ['Travel', 'Sailing'],
    description: 'Invented words.',
    imageLinks: { thumbnail: GOOGLE_COVER },
  };
  const apple = {
    trackName: 'Harbour Lights Along the Coast',
    artistName: 'Mara Vell',
    artworkUrl100: 'https://is1.mzstatic.com/a/100x100bb.jpg',
  };

  it('keeps Open Library’s own author, pages, cover and publisher over Google’s', async () => {
    const found = await find({
      work: { number_of_pages_median: 240 },
      edition: { isbn: [ISBN], cover_i: 7, publisher: ['Small Press'], publish_date: ['2019'] },
      byIsbn: google,
    });

    expect(found).toMatchObject({
      author: 'Mara Vell',
      pages: 240,
      coverUrl: OL_COVER,
      publisher: 'Small Press',
      // The three the table gives to Google.
      published: '2019-04-02',
      subjects: ['Travel', 'Sailing'],
      description: 'Invented words.',
      volumeId: 'invented0001',
    });
    expect(found?.coverUrlLarge).toBeUndefined();
  });

  it('keeps what it has when Google knows the book and nothing else', async () => {
    const found = await find({
      work: { number_of_pages_median: 240 },
      edition: { isbn: [ISBN] },
      byIsbn: { title: google.title },
    });

    expect(found).toMatchObject({ author: 'Mara Vell', pages: 240, coverUrl: GUESSED_COVER });
    expect(found?.coverIsSpeculative).toBe(true);
  });

  it('takes a missing author from Google, every name of it', async () => {
    const found = await find({
      work: { author_name: undefined },
      edition: { isbn: [ISBN] },
      byIsbn: google,
    });

    expect(found?.author).toBe('Mara Vell, Tom Oake');
  });

  it('asks Google by ISBN when there is one, and never takes a title’s answer for it', async () => {
    const found = await find({
      edition: { isbn: [ISBN] },
      byIsbn: google,
      byTitle: { title: 'Another Book Entirely', authors: ['Tom Oake'], pageCount: 12 },
    });

    expect(found?.pages).toBe(99);
  });

  it('refuses a book of the same title by someone else', async () => {
    const found = await find({ byTitle: { ...google, authors: ['Tom Oake'] } });

    expect(found?.pages).toBeUndefined();
    expect(found?.volumeId).toBeUndefined();
  });

  it.each([
    { cover: 'none at all', answers: {} },
    { cover: 'a guessed one', answers: { edition: { isbn: [ISBN] } } },
    { cover: 'Google’s', answers: { byTitle: { ...google, authors: ['Mara Vell'] } } },
  ])('puts Apple’s picture first when the cover in hand is $cover', async ({ answers }) => {
    expect((await find({ ...answers, apple }))?.coverUrlLarge).toBe(APPLE_COVER);
  });

  it('puts Apple’s picture first for a book only Google knows', async () => {
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS)
        ? volumes({ ...google, imageLinks: { thumbnail: 'https://books.google.com/x' } })
        : isHost(url, APPLE)
          ? { results: [apple] }
          : { docs: [] };

    const [found] = await lookup('Harbour Lights Along the Coast', get);
    expect(found?.source).toBe('google-books');
    expect(found?.coverUrlLarge).toBe(APPLE_COVER);
  });

  it('leaves a real Open Library cover in front of Apple’s', async () => {
    const found = await find({ edition: { isbn: [ISBN], cover_i: 7 }, apple });

    expect(found?.coverUrl).toBe(OL_COVER);
    expect(found?.coverUrlLarge).toBeUndefined();
  });

  it('keeps Google’s larger picture when Apple has the book and no picture', async () => {
    const found = await find({
      byTitle: { ...google, authors: ['Mara Vell'] },
      apple: { ...apple, artworkUrl100: undefined },
    });

    expect(found?.coverUrlLarge).toBe('https://books.google.com/x?zoom=4');
  });

  it('lets an empty list or a blank name lose to a provider that has one', async () => {
    const work = { subject: ['harbours'] };
    const edition = { isbn: [ISBN], publisher: ['  '] };

    // Nothing but Apple's catch-all genre, and no categories from Google.
    const headings = await find({
      work,
      edition,
      byIsbn: { ...google, categories: [] },
      apple: { ...apple, genres: ['Books'] },
    });
    expect(headings?.subjects).toEqual(['harbours']);
    expect(headings?.publisher).toBe('Riverbend Press');

    const described = await find({
      edition,
      byIsbn: { ...google, description: '<p> </p>' },
      apple: { ...apple, description: 'Apple’s invented words.' },
    });
    expect(described?.description).toBe('Apple’s invented words.');
  });

  it.each([
    ['author', { author_name: ['Mara Vell'] }],
    ['pages', { number_of_pages_median: 240 }],
    ['isbn', { editions: { docs: [{ language: ['eng'], isbn: [ISBN] }] } }],
    ['coverUrl', { editions: { docs: [{ language: ['eng'], cover_i: 7 }] } }],
  ] as const)('takes the record that has the %s when two match equally', async (field, extra) => {
    const bare = { title: 'Harbour Lights Along the Coast' };
    const fuller = { ...bare, ...extra };

    for (const docs of [
      [bare, fuller],
      [fuller, bare],
    ]) {
      const get: HttpGet = async (url) =>
        isHost(url, GOOGLE_BOOKS) || isHost(url, APPLE) ? {} : { docs };
      const [found] = await lookup(bare.title, get);
      expect(found?.[field]).toBeDefined();
    }
  });
});

describe('two Google volumes that match equally', () => {
  it('takes the one that names an ISBN, whichever comes first', async () => {
    const bare = { volumeInfo: { title: 'Harbour Lights Along the Coast' } };
    const named = {
      volumeInfo: {
        ...bare.volumeInfo,
        industryIdentifiers: [{ type: 'ISBN_13', identifier: '9781000000016' }],
      },
    };

    for (const items of [
      [bare, named],
      [named, bare],
    ]) {
      const get: HttpGet = async (url) => (isHost(url, GOOGLE_BOOKS) ? { items } : {});
      const [found] = await lookup(bare.volumeInfo.title, get);
      expect(found?.isbn).toBe('9781000000016');
    }
  });
});

describe('an answer that is not a book', () => {
  const ISBN = '9781000000016';
  const openLibrary =
    (entry: object): HttpGet =>
    async (url) =>
      isHost(url, GOOGLE_BOOKS) ? undefined : { [`ISBN:${ISBN}`]: entry };
  const googleOnly =
    (info: object): HttpGet =>
    async (url) =>
      isHost(url, GOOGLE_BOOKS) ? { items: [{ id: 'invented0001', volumeInfo: info }] } : {};

  it('is not made of a record with no title', async () => {
    expect(await lookupByIsbn(ISBN, openLibrary({ number_of_pages: 240 }))).toBeUndefined();
    expect(await lookupByIsbn(ISBN, googleOnly({ pageCount: 240 }))).toBeUndefined();
  });

  it('is not made of an unrelated search hit', async () => {
    const get: HttpGet = async (url) =>
      isHost(url, GOOGLE_BOOKS) ? undefined : { docs: [{ title: 'Compilers for the Impatient' }] };
    expect(await searchByTitle('harbour lights', get)).toEqual([]);
  });

  it('is not asked for with an ISBN that holds no digits', async () => {
    const seen: string[] = [];
    await lookupByIsbn('n/a', async (url) => {
      seen.push(url);
      return undefined;
    });
    expect(seen).toEqual([]);
  });

  it('gives no author rather than an empty or half-empty one', async () => {
    const title = 'Harbour Lights';
    const nameless = await lookupByIsbn(ISBN, openLibrary({ title, authors: [] }));
    expect(nameless?.author).toBeUndefined();
    const half = await lookupByIsbn(
      ISBN,
      openLibrary({ title, authors: [{ key: '/authors/OL1A' }, { name: 'Mara Vell' }] }),
    );
    expect(half?.author).toBe('Mara Vell');
    expect((await lookupByIsbn(ISBN, googleOnly({ title, authors: [] })))?.author).toBeUndefined();
  });

  it('keeps the ISBN-13 a volume names when it was asked for by its ISBN-10', async () => {
    const found = await lookupByIsbn(
      '100000001X',
      googleOnly({
        title: 'Harbour Lights',
        industryIdentifiers: [
          { type: 'ISBN_10', identifier: '100000001X' },
          { type: 'ISBN_13', identifier: ISBN },
        ],
      }),
    );
    expect(found?.isbn).toBe(ISBN);
  });

  describe('when Google answers an ISBN with another book', () => {
    const another = {
      title: 'Another Book Entirely',
      authors: ['Tom Oake'],
      pageCount: 99,
      publisher: 'Riverbend Press',
      industryIdentifiers: [{ type: 'ISBN_13', identifier: '9781000000023' }],
      imageLinks: { thumbnail: 'https://books.google.com/x?zoom=1' },
    };

    it('gives no book, by the ISBN or by a search for its digits', async () => {
      expect(await lookupByIsbn(ISBN, googleOnly(another))).toBeUndefined();
      expect(await lookup(ISBN, googleOnly(another))).toEqual([]);
    });

    it('gives no book when a search for its digits finds one that names no ISBN', async () => {
      const unnamed = { ...another, industryIdentifiers: undefined };
      const get: HttpGet = async (url) =>
        url.includes('isbn:') ? {} : await googleOnly(unnamed)(url);
      expect(await lookup(ISBN, get)).toEqual([]);
    });

    it('takes nothing from it for the book Open Library has', async () => {
      const get: HttpGet = async (url) =>
        await (
          isHost(url, GOOGLE_BOOKS) ? googleOnly(another) : openLibrary({ title: 'Harbour Lights' })
        )(url);
      const [found] = await lookup(ISBN, get);

      expect(found?.title).toBe('Harbour Lights');
      expect(found?.pages).toBeUndefined();
      expect(found?.publisher).toBeUndefined();
      expect(found?.volumeId).toBeUndefined();
      expect(found?.coverUrl).toBeUndefined();
    });

    it('finds by its digits a book that names the ISBN', async () => {
      const right = {
        ...another,
        industryIdentifiers: [{ type: 'ISBN_10', identifier: '100000001X' }],
      };
      const get: HttpGet = async (url) =>
        await googleOnly(url.includes('isbn:') ? another : right)(url);
      expect((await lookup(ISBN, get))[0]?.isbn).toBe('100000001X');
    });
  });

  it('takes the largest cover Open Library names', async () => {
    const sizes = { small: 'https://a.test/S', medium: 'https://a.test/M' };
    const cover = async (named: object): Promise<string | undefined> =>
      (await lookupByIsbn(ISBN, openLibrary({ title: 'Harbour Lights', cover: named })))?.coverUrl;

    expect(await cover({ ...sizes, large: 'https://a.test/L' })).toBe('https://a.test/L');
    expect(await cover(sizes)).toBe('https://a.test/M');
  });
});
