/**
 * How a held book comes to stand in front of the room (STACKS-75).
 *
 * The held books are drawn after the room, against the depth it left. In its slot that is what hides a
 * book behind the upright and the neighbours. In the hand it is wrong: with the camera close, the held
 * place lies across a shelf board, and the board would cut the book.
 *
 * Neither can stop at one moment. A book slides out by less than its own depth, so a switch at the end
 * of the slide would uncover in one frame all that its neighbours still hide. So a book's depths are
 * squeezed towards the camera as it turns into the hand, which leaves its picture alone and moves only
 * what may stand in front of it. Once in the hand nothing may: the room's depth is cleared.
 */

/**
 * The turn's progress by which a book is over the room. Late, so that what hid it gives way over as many
 * frames as the turn has; short of 1, because the turn's ease crawls at its end.
 */
const OVER_AT = 0.9;

/** The nearest a book is squeezed before the depth is cleared, in near planes from the camera. */
const SQUEEZED_TO = 1.2;

/** A held book, as far as its depth goes. */
export interface HeldDepth {
  /** The turn's progress, 0 in the slot and 1 in the hand. */
  readonly turned: number;
  /** From the camera to the book, along the line of sight, in world units. */
  readonly distance: number;
}

/** What a draw needs of the renderer, and the draw itself. */
export interface DepthTarget<T> {
  /** WebGL's `depthRange`: 0..1 is the whole of it. */
  range(near: number, far: number): void;
  clearDepth(): void;
  /** Draws these books and no other. */
  draw(books: readonly T[]): void;
}

/** Whether a book is over everything in the room, wherever the camera is. */
function isOver(turned: number): boolean {
  return turned >= OVER_AT;
}

/**
 * The part of the depth range a book is drawn in: 1 is the room's own, so the room hides what stands
 * before the book; less puts the book in front of everything beyond a point ever nearer the camera.
 */
function depthShare({ turned, distance }: HeldDepth, near: number): number {
  const nearest = near * SQUEEZED_TO;
  if (turned <= 0 || distance <= nearest) return 1;
  const t = Math.min(1, turned / OVER_AT);
  const seemsAt = distance + (nearest - distance) * t;
  // A perspective depth is 1 - near / distance, but for the far plane, which is a thousand times off.
  return (1 - near / seemsAt) / (1 - near / distance);
}

/**
 * Draws the held books over the room already drawn: first each one still on its way, squeezed by its own
 * share, then, on a cleared depth, those in the hand together, so they hide each other and themselves.
 */
export function drawHeld<T extends HeldDepth>(
  books: readonly T[],
  near: number,
  target: DepthTarget<T>,
): void {
  for (const book of books.filter(({ turned }) => !isOver(turned))) {
    target.range(0, depthShare(book, near));
    target.draw([book]);
  }
  target.range(0, 1);
  const over = books.filter(({ turned }) => isOver(turned));
  if (over.length === 0) return;
  target.clearDepth();
  target.draw(over);
}
