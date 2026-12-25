/**
 * The formats a book is owned in: the note's `formats` list.
 *
 * A closed set, because the list ships in a public build and a page draws it: a
 * typo is dropped here rather than published. `physical` is a printed book
 * whose binding nobody has said. It is not `binding`, which sets the shape on
 * the shelf and which this never touches (ADR-0273).
 */
export const FORMATS = [
  'physical',
  'hardback',
  'paperback',
  'audiobook',
  'kindle',
  'ebook',
] as const;

export type Format = (typeof FORMATS)[number];

function isFormat(value: string): value is Format {
  return (FORMATS as readonly string[]).includes(value);
}

/** One value or a list of them, in the note's order. `undefined` when none is known. */
export function readFormats(value: unknown): readonly Format[] | undefined {
  const known = (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter(isFormat);

  return known.length === 0 ? undefined : [...new Set(known)];
}
