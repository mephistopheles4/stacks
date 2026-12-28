import { isDeepStrictEqual } from 'node:util';
import { isMap, isNode, isScalar, parseDocument, type Node, type Pair } from 'yaml';
import type { FrontmatterChanges } from './vault-adapter.ts';

/**
 * Setting plain keys in a frontmatter block, as text.
 *
 * Pure, and beside the adapter that calls it, as `format-list.ts` is. The YAML
 * parser says where a value starts and ends, and only those characters move, so
 * a comment, a quoted key and a line ending all stay. The result is parsed again
 * and compared with what was asked for: a shape nobody thought of here becomes a
 * refusal, and the note stays as it was.
 */

interface Block {
  readonly pairs: readonly Pair<Node, Node | null>[];
  readonly data: Readonly<Record<string, unknown>>;
}

/** The keys that hold a value, readable or not, or `undefined` for a block that is not plain YAML. */
export function keysHoldingValues(block: string): ReadonlySet<string> | undefined {
  const parsed = parseBlock(block);
  if (parsed === undefined) return undefined;
  return new Set(
    Object.entries(parsed.data)
      .filter(([, value]) => value !== null && !(typeof value === 'string' && value.trim() === ''))
      .map(([key]) => key),
  );
}

/** The block with the changes made, or `undefined` when they cannot be made safely. */
export function editBlock(
  block: string,
  changes: FrontmatterChanges,
  eol: string,
): string | undefined {
  const before = parseBlock(block);
  if (before === undefined) return undefined;

  // A list or a map is never replaced by a plain value (ADR-0011).
  const plain = Object.entries(changes).filter(([key]) => !isCollection(before.data[key]));

  let edited = block;
  for (const [key, value] of plain) {
    const next = setKey(edited, key, value, eol);
    if (next === undefined) return undefined;
    edited = next;
  }

  // A removed key may stay as an empty line, for the comment beside it.
  const removed = new Set(plain.filter(([, value]) => value === undefined).map(([key]) => key));
  const without = (data: object): object =>
    Object.fromEntries(
      Object.entries(data).filter(
        ([key, value]) => !(removed.has(key) && (value ?? null) === null),
      ),
    );
  const wanted = without({ ...before.data, ...Object.fromEntries(plain) });
  const after = parseBlock(edited);
  return after !== undefined && isDeepStrictEqual(without(after.data), wanted) ? edited : undefined;
}

function setKey(
  block: string,
  key: string,
  value: FrontmatterChanges[string],
  eol: string,
): string | undefined {
  const pair = parseBlock(block)?.pairs.find((p) => isScalar(p.key) && p.key.value === key);
  if (pair === undefined) {
    return value === undefined ? block : `${block}${eol}${key}: ${serialise(value)}`;
  }

  const at = valueSpan(block, pair);
  if (at === undefined) return undefined;
  if (value !== undefined) {
    // Right after the colon when there is no value, so a comment stays behind it.
    const text = at.start === at.end ? ` ${serialise(value)}` : serialise(value);
    return block.slice(0, at.start) + text + block.slice(at.end);
  }

  const lineStart = block.lastIndexOf('\n', at.colon) + 1;
  const newline = block.indexOf('\n', at.end);
  if (block.slice(at.end, newline === -1 ? undefined : newline).includes('#')) {
    return block.slice(0, at.colon + 1) + block.slice(at.end);
  }
  return newline === -1
    ? block.slice(0, lineStart).replace(/\r?\n$/, '')
    : block.slice(0, lineStart) + block.slice(newline + 1);
}

/** Where a pair's colon and value are in the text. An empty value is the spot after the colon. */
function valueSpan(
  block: string,
  { key, value }: Pair<Node, Node | null>,
): { colon: number; start: number; end: number } | undefined {
  if (!key.range || !value?.range) return undefined;
  const colon = block.indexOf(':', key.range[1]);
  if (colon === -1) return undefined;

  const [start, end] = value.range;
  // A `>` or `|` value ends after its last line ending, which is not part of it.
  const length = block.slice(start, end).trimEnd().length;
  return length === 0
    ? { colon, start: colon + 1, end: colon + 1 }
    : { colon, start, end: start + length };
}

function parseBlock(block: string): Block | undefined {
  try {
    const document = parseDocument(block);
    const { contents } = document;
    if (document.errors.length > 0 || !isMap(contents)) return undefined;
    if (!contents.items.every(isPlainPair)) return undefined;
    return { pairs: contents.items, data: document.toJS() as Record<string, unknown> };
  } catch {
    return undefined;
  }
}

function isPlainPair(pair: Pair): pair is Pair<Node, Node | null> {
  return isNode(pair.key) && (pair.value === null || isNode(pair.value));
}

function isCollection(value: unknown): boolean {
  return typeof value === 'object' && value !== null;
}

/** Quotes only what YAML would otherwise misread. */
function serialise(value: string | number | boolean): string {
  if (typeof value !== 'string') return String(value);
  return /^[A-Za-z](?:[A-Za-z0-9 ._/-]*[A-Za-z0-9._/-])?$/.test(value) &&
    !/^(?:true|false|null|yes|no)$/i.test(value)
    ? value
    : JSON.stringify(value);
}
