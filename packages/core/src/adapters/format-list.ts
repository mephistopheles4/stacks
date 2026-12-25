import { parse as parseYaml } from 'yaml';
import { readFormats, type Format } from '../formats.ts';

/**
 * Adding one item to a note's `formats` list, as text.
 *
 * Pure, and beside the adapter that calls it for the reason `thoughts-section.ts`
 * is: the rules are worth testing apart from the disk. The edit is one insertion,
 * so every byte already in the block survives. It is then parsed and compared
 * with what was asked for, which is what makes a list in a shape nobody listed
 * here a refusal rather than a broken note.
 */
export type FormatEdit =
  | { readonly kind: 'edited'; readonly block: string }
  | { readonly kind: 'present' }
  | { readonly kind: 'refused' };

const KEY = 'formats';

export function addFormatToBlock(block: string, format: Format, eol: string): FormatEdit {
  const before = parseBlock(block);
  if (before === undefined) return { kind: 'refused' };
  if (readFormats(before[KEY])?.includes(format) === true) return { kind: 'present' };

  const edited =
    KEY in before ? insertItem(block, format, eol) : `${block}${eol}${KEY}: [${format}]`;
  if (edited === undefined) return { kind: 'refused' };

  const items: readonly unknown[] = Array.isArray(before[KEY]) ? before[KEY] : [];
  const wanted = { ...before, [KEY]: [...items, format] };
  return JSON.stringify(sorted(parseBlock(edited))) === JSON.stringify(sorted(wanted))
    ? { kind: 'edited', block: edited }
    : { kind: 'refused' };
}

/** The item after the last one, or `undefined` for a list this does not write to. */
function insertItem(block: string, format: Format, eol: string): string | undefined {
  // `[a, b]` on one line, with nothing after it. A `#` would be a comment.
  const flow = /^formats:[ \t]*\[[^[\]{}#\r\n]*[^[\]{}#\s](?=[ \t]*\][ \t]*\r?$)/m.exec(block);
  // `- a` lines under the key.
  const list = /^formats:[ \t]*(?:\r?\n[ \t]*-[ \t]+[^\s#][^#\r\n]*)+(?=\r?$)/m.exec(block);

  if (flow !== null) return insertAt(block, flow, `, ${format}`);
  if (list === null) return undefined;
  const indent = /\n([ \t]*)-[^\n]*$/.exec(list[0])?.[1] ?? '';
  return insertAt(block, list, `${eol}${indent}- ${format}`);
}

function insertAt(block: string, after: RegExpExecArray, text: string): string {
  const end = after.index + after[0].length;
  return block.slice(0, end) + text + block.slice(end);
}

/** The keys of a block, or `undefined` when it is not YAML or repeats a key. */
function parseBlock(block: string): Record<string, unknown> | undefined {
  try {
    const data: unknown = parseYaml(block);
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function sorted(data: Record<string, unknown> | undefined): [string, unknown][] {
  return Object.entries(data ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
}
