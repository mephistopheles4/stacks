import type { ToolCall, ToolDefinition, WireCall } from './ai.ts';
import type { CatalogueBook, LibrarySource } from './library.ts';
import {
  MAX_QUERY_CHARS,
  MAX_SEARCH_BOOKS,
  MAX_THOUGHT_BOOKS,
  MAX_THOUGHT_TOKENS,
} from './limits.ts';
import { catalogueLine, estimateTokens, plain } from './prompt.ts';
import { namesTitle, rankLibrary, topRated, usableTerms } from './search.ts';

/**
 * The two read-only tools the model has (ADR-0132). Both read public build output only,
 * and the Worker runs them: the model asks, the Worker answers, and every result goes
 * back as data.
 */
export const SEARCH_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'search_library',
    description:
      "Search the owner's library by title, author, subject or words in the owner's Thoughts. " +
      "Returns up to 6 books, with the owner's Thoughts for up to 3. Each book is marked as having Thoughts or not.",
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'A title or a few key words' } },
      required: ['query'],
    },
  },
};

export const LIST_TOOL: ToolDefinition = {
  type: 'function',
  function: {
    name: 'list_books',
    description:
      "List every book in the owner's library by title and rating, highest rated first, " +
      'marking the books that have Thoughts. Use it to browse, then search a title to read the Thoughts.',
    parameters: { type: 'object', properties: {} },
  },
};

export const TOOLS: readonly ToolDefinition[] = [SEARCH_TOOL, LIST_TOOL];

const TRY_OTHER = 'Try other words, or call list_books.';
export const NO_MATCH = `No books matched. ${TRY_OTHER}`;
export const NO_OTHER_MATCH = `No other books matched. ${TRY_OTHER}`;
export const NO_ROOM = 'No result could be returned.';

/**
 * What a search with a usable word and no match says before the top-rated books it offers instead
 * (owner, 2026-11-05). The rules tell the model to say nothing matched, and never that these cover
 * the subject.
 */
const NOT_ABOUT_THAT =
  'These are not about that subject, but they are my top-rated books. Try other words, or say nothing matched and offer these.';
export const MISS = `No books matched. ${NOT_ABOUT_THAT}`;
export const MISS_OTHER = `No other books matched. ${NOT_ABOUT_THAT}`;

/** The last line of a list: tool output, so the rules text does not carry it. */
export const LIST_INSTRUCTION = 'Search a title to read your Thoughts before recommending.';

/**
 * What a bad tool call gets back instead of failing the question: a short message naming the
 * right input and nothing of what was sent (docs/spec/ask-the-library/02-design-patterns.md,
 * "The model searches, and the Worker does not trust it"). The model may fix it with a call it
 * has left.
 */
export const BAD_ARGUMENTS =
  'search_library needs {"query": "a title or a few key words"}. Call it again with a query, or call list_books.';
export const UNKNOWN_TOOL =
  'No such tool. Use search_library with {"query": "a title or a few key words"}, or list_books with no input.';

/** What a result says when it shows fewer books than matched. */
export const showing = (shown: number, matched: number): string =>
  `Showing ${String(shown)} of ${String(matched)} matches. Search with more specific words to narrow this down.`;

/** What one question's tool calls share: the library, and the books already returned. */
export interface ToolSession {
  readonly catalogue: readonly CatalogueBook[];
  readonly source: LibrarySource;
  /** Books a search has returned. `list_books` adds none, so a title can still be searched. */
  readonly returned: Set<string>;
  /**
   * The books a search actually matched. The top-rated books a miss or an empty query offers are
   * in `returned` (so a second search skips them) but not here: they are an offer, not a match, and
   * only a match may give an answer a pill from memory.
   */
  readonly matched: Set<string>;
}

export interface ToolRun {
  readonly wire: WireCall;
  readonly content: string;
  /** True when the call was bad and `content` is the guidance for it, not a result. */
  readonly error?: true;
}

/** The query out of untrusted arguments: a string, one line, at most 200 characters; else none. */
function readQuery(args: unknown): string | undefined {
  let value: unknown = args;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  const query = (value as { query?: unknown } | null)?.query;
  if (typeof query !== 'string') return undefined;
  const clean = plain(query, MAX_QUERY_CHARS);
  return clean === '' ? undefined : clean;
}

const wireFor = (call: ToolCall, name: string, args: unknown): WireCall => ({
  id: call.id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
});

/**
 * Runs one tool call. `room` is how many estimated tokens the result may take so the
 * next call stays inside the input budget. An unknown tool or bad arguments do not fail
 * the question: they come back as a short message naming the right input, and the call
 * still counts against the model's two. The name and arguments the model sent are never
 * echoed, so what goes back to it is always one of this file's own sentences.
 */
export async function runTool(
  call: ToolCall,
  session: ToolSession,
  room: number,
): Promise<ToolRun> {
  if (call.name === 'list_books') {
    return { wire: wireFor(call, 'list_books', {}), content: listBooks(session.catalogue, room) };
  }
  if (call.name !== 'search_library') {
    return { wire: wireFor(call, 'unknown_tool', {}), content: UNKNOWN_TOOL, error: true };
  }
  const query = readQuery(call.arguments);
  if (query === undefined) {
    return { wire: wireFor(call, 'search_library', {}), content: BAD_ARGUMENTS, error: true };
  }
  return {
    wire: wireFor(call, 'search_library', { query }),
    content: await searchBooks(session, query, room),
  };
}

/** Every book, highest rated first then shelf order, with the Thoughts mark (C33). */
function listBooks(catalogue: readonly CatalogueBook[], room: number): string {
  const lines = catalogue
    .map((book, position) => ({ book, position }))
    .sort((a, b) => (b.book.rating ?? 0) - (a.book.rating ?? 0) || a.position - b.position)
    .map(({ book }) => {
      const rated =
        book.rating === undefined ? 'not rated' : `rated ${String(book.rating)} out of 5`;
      const mark = book.thoughts ? 'has written Thoughts' : 'no Thoughts written';
      return `"${plain(book.title)}": ${rated}; ${mark}.`;
    });
  const text = [...lines, LIST_INSTRUCTION].join('\n');
  return estimateTokens(text) > room ? NO_ROOM : text;
}

/**
 * A search result: up to 6 books as catalogue lines, each marked, then the owner's Thoughts
 * for up to 3 of them within 1,500 estimated tokens. Past `room`, Thoughts drop a whole
 * book at a time, from the last, and then the whole result.
 */
async function searchBooks(session: ToolSession, query: string, room: number): Promise<string> {
  const matches = await rankLibrary(session.catalogue, session.source, query, session.returned);
  let hits = matches.slice(0, MAX_SEARCH_BOOKS);
  // A query that names a book an earlier search already returned still matched it, though the
  // `exclude` leaves it out of this result.
  if (usableTerms(query).length > 0)
    for (const book of session.catalogue)
      if (session.returned.has(book.id) && namesTitle(book.title, query))
        session.matched.add(book.id);
  // A usable word that matched nothing: the top-rated books, said to be that (the `exclude` still
  // holds).
  const missed = hits.length === 0 && usableTerms(query).length > 0;
  if (missed) hits = await topRated(session.catalogue, session.source, session.returned);
  if (hits.length === 0) return session.returned.size > 0 ? NO_OTHER_MATCH : NO_MATCH;
  const shown = hits.map((h) => catalogueLine(h.book));
  if (missed) shown.unshift(session.returned.size > 0 ? MISS_OTHER : MISS);
  if (matches.length > hits.length) shown.push(showing(hits.length, matches.length));
  const lines = shown.join('\n');
  const base = estimateTokens(lines);
  if (base > room) return NO_ROOM;
  for (const h of hits) session.returned.add(h.book.id);
  if (!missed && usableTerms(query).length > 0)
    for (const h of hits) session.matched.add(h.book.id);

  const blocks: string[] = [];
  let used = 0;
  for (const h of hits.filter((x) => x.thoughts !== undefined).slice(0, MAX_THOUGHT_BOOKS)) {
    const block = `Your Thoughts on "${plain(h.book.title)}": ${(h.thoughts ?? []).join(' ')}`;
    const cost = estimateTokens(block);
    if (used + cost > MAX_THOUGHT_TOKENS || base + used + cost > room) break;
    blocks.push(block);
    used += cost;
  }
  return blocks.length > 0 ? `${lines}\n\n${blocks.join('\n\n')}` : lines;
}
