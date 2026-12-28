/**
 * Captures the responses the lookup-recall gate replays.
 *
 *     pnpm tsx scripts/capture-lookup-recall.ts [--cache <dir>] [--only <url-prefix>]...
 *
 * **`--only` is the way to refresh the corpus**, and a bare run is not. G26
 * pins the ranking rule, not the providers' answers on one day (#395): a full
 * re-capture re-asks every provider, and the last one moved a Google answer far
 * enough to turn G26 red. When a change moves one provider's URLs, re-capture
 * that provider alone — `--only https://openlibrary.org/` — and every other
 * entry is replayed from the committed file and kept as it is. That is the
 * splice #393 did by hand for its five Open Library entries, done by the script.
 *
 * ⚠️ **Pass a fresh `--cache` folder when refreshing.** A selected URL goes
 * through the cache first, so against a warm one the "re-capture" splices in
 * whatever was cached on an earlier day.
 *
 * Sibling of `capture-api-fixtures.ts`, and a different shape for a reason.
 * That one pins a handful of URLs written out by hand. This one records whatever
 * `lookup()` *actually asks for* across a corpus of real titles — two providers,
 * a conditional fallback, a detail re-fetch and an artwork search, with every URL
 * derived at runtime. Listing them by hand would be transcribing a call graph,
 * and it would go stale the moment the call graph changed.
 *
 * Goes through the on-disk cache, so a re-run costs nothing for anything already
 * fetched and only reaches the network for genuinely new requests.
 *
 * What is captured is bibliographic fact — titles, authors, identifiers, page
 * counts. No cover binaries, no book text: a blurb is replaced by invented text
 * of the same shape as it arrives. The API key is stripped from every recorded
 * URL, and the gate's reader strips it the same way before matching.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadEnv } from '../packages/cli/src/env.ts';
import { createCachedHttpGet, lookup, type HttpGet } from '../packages/core/src/index.ts';
// The corpus lives with the gate that owns it: this script exists to feed that
// gate, so the list of books belongs there and is imported here, not copied.
import { RECALL_CORPUS } from '../gates/recall-corpus.ts';
import { parseOnly, selectByPrefix, spliceCapture } from './lib/recall-splice.ts';
import { REPO_ROOT } from './lib/repo-root.ts';
import { standInProse } from './lib/stand-in-text.ts';

const cacheFlag = process.argv.indexOf('--cache');
const cacheDir = resolve(
  cacheFlag < 0 ? join(REPO_ROOT, '.cache') : (process.argv[cacheFlag + 1] ?? ''),
);

// The same loader the CLI and the deploy use. Without it this script read only
// a real environment variable, so the invocation in its own header — with the
// key sitting in `.env` where every other command finds it — printed the
// warning below and recorded a corpus of quota errors.
loadEnv();

const key = process.env['GOOGLE_BOOKS_API_KEY'];
if (key === undefined || key.length === 0) {
  console.warn('warning: no GOOGLE_BOOKS_API_KEY — Google will 429 and the corpus will be wrong');
}

const only = parseOnly(process.argv);

const out = join(REPO_ROOT, 'fixtures', 'api');
const corpusPath = join(out, 'lookup-recall.json');
const cached = createCachedHttpGet(cacheDir);

// Swapped on the way in, so an entry replayed from the committed file, whose
// blurbs are already invented, is written back unchanged.
const live: HttpGet = async (url) => standInProse(await cached(url));

const runCorpus = async (get: HttpGet): Promise<void> => {
  for (const entry of RECALL_CORPUS) {
    await lookup(entry.term, get, key === undefined ? {} : { googleBooksKey: key });
  }
};

// With no `--only`, everything is selected and nothing is replayed: the full
// capture, which re-asks every provider.
const recorded = await spliceCapture({
  committed:
    only.length === 0
      ? {}
      : (JSON.parse(readFileSync(corpusPath, 'utf8')) as Record<string, unknown>),
  selected: selectByPrefix(only),
  live,
  run: runCorpus,
});

/**
 * Drops the bulky branches nothing parses — sale terms, snippets, access flags.
 *
 * Pruned by *removal* rather than by allowlist, so everything left but the
 * stand-in text is exactly as the provider sent it and a field the parser starts
 * reading tomorrow is still there — against 1–5 KB for every other fixture in the folder.
 *
 * **`description` used to be on this list and has come off it.** That was the
 * one entry the comment above was wrong about: the merge now takes descriptions,
 * so pruning them would leave the corpus
 * unable to say anything about a field the parser reads — the exact failure the
 * removal-not-allowlist rule was written to avoid. What is kept is the stand-in
 * text, never the provider's.
 */
const BULK = new Set(['searchInfo', 'accessInfo', 'saleInfo', 'layerInfo']);

function prune(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(prune);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([name]) => !BULK.has(name))
      .map(([name, child]) => [name, prune(child)]),
  );
}

mkdirSync(out, { recursive: true });
writeFileSync(corpusPath, `${JSON.stringify(prune(recorded), null, 1)}\n`, 'utf8');

console.log(`${Object.keys(recorded).length} responses from ${RECALL_CORPUS.length} lookups`);
