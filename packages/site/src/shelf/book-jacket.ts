import { bookCase, type CaseEntry } from './binding-case.ts';

/**
 * A hardback's paper jacket, and the cloth case that shrinks to make room for
 * it, as numbers.
 *
 * Pure and free of Three.js, like `binding-case.ts`, whose `bookCase` still says
 * how big the book is. The jacket is taken out of that size and never added to
 * it, so packing, placement, the painted shade and the page block do not move.
 *
 * In the book's own frame: spine at +Z, cover at +X, head at +Y.
 */

/** The paper's thickness. Larger than life, or it would not be seen. */
export const JACKET = 0.003;

/** How much cloth shows below the jacket. Larger than life for the same reason. */
export const FOOT = 0.011;

/** A box as its two corners: `[x0, x1, y0, y1, z0, z1]`. */
export type Extent = readonly [
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
];

/** The sizes the case's parts are built from. */
export interface CaseSize {
  readonly thickness: number;
  readonly depth: number;
  readonly board: number;
  readonly frontDepth: number;
}

export interface BookJacket {
  /** The case under the jacket, a sheet of paper smaller on each side it wraps. */
  readonly case: CaseSize;
  /** All that swings with the front board: its face, its turn round the fore-edge, and its edge at the spine. */
  readonly front: readonly Extent[];
  /** The spine, the back and the back's turn round the fore-edge. */
  readonly rest: readonly Extent[];
}

/** The jacket for one book, or `undefined` for a paperback, which has none. */
export function bookJacket(
  entry: CaseEntry,
  depth: number,
  headCap: number,
): BookJacket | undefined {
  if (entry.binding !== 'hardback') return undefined;

  const { board, cap, frontDepth } = bookCase(entry, depth, headCap);
  // Capitals are the book's outside; small letters are the case, one sheet in.
  const X = entry.thickness / 2;
  const Z = depth / 2;
  const x = X - JACKET;
  const z = Z - JACKET;
  const lo = -entry.height / 2 + FOOT;
  const hi = entry.height / 2 - cap;
  const flap = board + 2 * JACKET;
  // The face of the pages, where the front board hinges.
  const pages = X - board;

  return {
    // Board and joint are cut from the outer size first, so the inside of each
    // board still meets the page block. Left at full thickness, the front board
    // would cover the left-hand page, which lies 0.0004 above it (`open-spread.ts`).
    case: {
      thickness: 2 * x,
      depth: 2 * z,
      board: board - JACKET,
      frontDepth: frontDepth - JACKET,
    },
    front: [
      [x, X, lo, hi, -Z, Z],
      [X - flap, x, lo, hi, -Z, -z],
      // The spine's paper in front of the board's edge. Left with the spine, it
      // would stand up through the left-hand page of the open book.
      [pages, x, lo, hi, z, Z],
    ],
    rest: [
      [-X, -x, lo, hi, -Z, Z],
      [-x, -X + flap, lo, hi, -Z, -z],
      [-x, pages, lo, hi, z, Z],
    ],
  };
}
