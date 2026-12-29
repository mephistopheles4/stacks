import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORDER,
  FIELD_ORDER,
  MERGED_FIELDS,
  mergeFields,
} from '../packages/core/src/metadata/precedence.ts';
import type { BookMetadata, MetadataSource } from '../packages/core/src/metadata/types.ts';
import { SUBJECT_SEPARATOR } from '../packages/core/src/subjects.ts';
import { readRepoFile } from './repo.ts';

/**
 * G31 — the precedence table ↔ the merge, in both directions.
 *
 * **Precedence was gated by nothing.** The merge decides which provider wins
 * each field, and a change to that ordering is invisible: no test fails, no
 * count moves, and the vault fills up with a different provider's answers. The
 * table in `metadata/precedence.ts` is the code's half of a contract seam;
 * `docs/spec/metadata-merge/02-design-patterns.md` is the document's half, and this
 * row holds them to each other — red when the code prefers a provider the document never
 * names, **and** red when the document names an order the code does not
 * implement.
 *
 * The same idiom as G8: read both, compare, and refuse to let either move alone.
 *
 * It also runs `mergeFields`, because two tables can agree while the merge reads
 * neither. The fields and the orders it expects come from the document, never
 * from the code's own table, and the merged fields must be exactly the ones the
 * document gives.
 *
 * It also pins the **`; ` subjects separator**, which is a fact two packages
 * hold — core joins with it and the site splits on it — for the reason #91's
 * breakpoint is flagged: a value held in two places drifts, and this one drifts
 * silently into a genre nobody said.
 *
 * See docs/gates.md, row G31 (merge-precedence).
 */

const DOCUMENT = readRepoFile('docs/spec/metadata-merge/02-design-patterns.md');

/**
 * The document's precedence table, as `field → [providers]`.
 *
 * Read out of the Markdown table rows rather than from prose, because a table is
 * the one shape in that document with a machine-checkable meaning. Provider
 * names are matched by their display names, which is what a human reads.
 */
const PROVIDER_NAMES: Readonly<Record<string, MetadataSource>> = {
  'Open Library': 'open-library',
  Google: 'google-books',
  "O'Reilly": 'oreilly',
  Apple: 'apple-books',
};

/** Throws on a name it does not know, since dropping one would shorten the order in silence. */
function providersIn(text: string): readonly MetadataSource[] {
  return text.split('→').map((part) => {
    const name = part.replace(/`[^`]*`/g, '').trim();
    const source = PROVIDER_NAMES[name];
    if (source === undefined) throw new Error(`the document ranks an unknown provider: "${name}"`);
    return source;
  });
}

function documentedOrder(field: string): readonly MetadataSource[] | undefined {
  const row = new RegExp(`^\\| \`${field}\` \\| ([^|]+) \\|`, 'm').exec(DOCUMENT);
  return row?.[1] === undefined ? undefined : providersIn(row[1]);
}

function documentedDefaultOrder(): readonly MetadataSource[] {
  return providersIn(/\*\*Default order — ([^*]+)\.\*\*/.exec(DOCUMENT)?.[1] ?? '');
}

/** The fields the default order decides, then the ones with a row of their own. */
function documentedFields(): readonly string[] {
  const section = /^## Precedence is a table$([\s\S]*?)^## /m.exec(DOCUMENT)?.[1] ?? '';
  const byDefault =
    /\*\*Default order — [^*]+\*\*\s+It decides\s+([^.]+)\./.exec(section)?.[1] ?? '';

  return [...byDefault.matchAll(/`([^`]+)`/g), ...section.matchAll(/^\| `([^`]+)` \|/gm)].map(
    (match) => match[1] ?? '',
  );
}

/** A value no other provider holds, in the shape the field takes. */
function valueFrom(source: MetadataSource, field: string): string | readonly string[] {
  const value = `${field} from ${source}`;
  return field === 'subjects' ? [value] : value;
}

function recordFrom(source: MetadataSource, field: string): BookMetadata {
  return { title: 'A Book', source, [field]: valueFrom(source, field) };
}

describe('G31 — the precedence table ↔ the merge', () => {
  it('merges exactly the fields the document gives', () => {
    expect(
      [...MERGED_FIELDS].sort(),
      'the merged fields and the ones docs/spec/metadata-merge/02-design-patterns.md gives an ' +
        'order for are not the same list. One of them moved alone',
    ).toEqual([...documentedFields()].sort());
  });

  it('gives each field the value of the first provider the document ranks that has one', () => {
    for (const field of documentedFields()) {
      const order = documentedOrder(field) ?? documentedDefaultOrder();

      // Each pass drops the provider that won the one before.
      for (const [rank, winner] of order.entries()) {
        const records = order.slice(rank).map((source) => recordFrom(source, field));

        // Every provider takes a turn as the primary, holding its own value: a
        // primary with nothing to lose cannot show that the order overrules it.
        for (const primary of records) {
          // The primary goes in first, as in a lookup, so that the order the
          // records arrive in is not the order the document ranks them in.
          const contributors = new Map(
            [primary, ...records].map((record) => [record.source, record]),
          );

          expect(
            mergeFields(primary, contributors),
            `\`${field}\`: with ${primary.source} as the primary, the document ranks ${winner} ` +
              `first of ${records.map((record) => record.source).join(', ')}`,
          ).toMatchObject({ [field]: valueFrom(winner, field) });
        }
      }
    }
  });

  it('implements the order each exception row documents', () => {
    for (const [field, order] of Object.entries(FIELD_ORDER)) {
      const documented = documentedOrder(field);

      expect(
        documented,
        `docs/spec/metadata-merge/02-design-patterns.md has no precedence row for \`${field}\`, which the code ` +
          'treats as an exception to the default order',
      ).toBeDefined();

      expect(
        order,
        `\`${field}\`: the code prefers ${(order ?? []).join(' → ')} and the document says ` +
          `${(documented ?? []).join(' → ')}. One of them moved alone`,
      ).toEqual(documented);
    }
  });

  it('names the two exceptions that are mechanisms rather than orderings', () => {
    // `pages` re-asks Google for the volume it already chose; the cover queue is
    // assembled by the downloader. Both are exceptions to the default order and
    // neither is expressible as a ranking over gathered records — so the table
    // must *not* carry them, and the document must say why. Without this assertion
    // "deliberately absent" and "forgotten" look identical.
    expect(Object.keys(FIELD_ORDER)).not.toContain('pages');
    expect(Object.keys(FIELD_ORDER)).not.toContain('cover');
    expect(DOCUMENT).toMatch(/`pages` and `cover` are exceptions implemented as mechanisms/);
  });

  it('holds the default order to the one the document states', () => {
    const documented = documentedDefaultOrder();

    expect(documented, 'the document states no default provider order').toHaveLength(4);
    expect(DEFAULT_ORDER).toEqual(documented);
  });

  it('keeps the subjects separator out of the site’s hands and the document’s prose in step', () => {
    expect(SUBJECT_SEPARATOR).toBe('; ');
    // The comma is the failure, not a style preference: Apple's
    // "Health, Mind & Body" is in this repo's own G26 corpus.
    expect(DOCUMENT).toContain('Health, Mind & Body');
  });
});
