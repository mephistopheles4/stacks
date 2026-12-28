/**
 * A drag that turns the closed book in your hand: one pointer, from its press on the canvas until it
 * is let go, wherever that happens. How far a drag turns the book is `book-turn.ts`'s.
 */
import { type Press, press } from './book-turn.ts';

/** What the drag needs of the canvas. */
export type DragSurface = Pick<
  HTMLElement,
  'addEventListener' | 'removeEventListener' | 'setPointerCapture'
>;

export interface BookDrag {
  /** Reads drags off `surface` from here on, and off the one before it no more. */
  listen(surface: DragSurface): void;
  /** Ends the drag in flight, as when the window loses focus. */
  end(): void;
  /** Whether some other pointer than this one has hold of the book. */
  isAnother(pointerId: number): boolean;
}

export function createBookDrag(book: {
  /** Whether a press now may turn the book. */
  canTurn(): boolean;
  /** Turns it by a move of `dx`, `dy` CSS pixels. */
  turn(dx: number, dy: number): void;
}): BookDrag {
  let on: DragSurface | undefined;
  let dragging:
    | { readonly id: number; readonly press: Press; x: number; y: number; captured: boolean }
    | undefined;

  const end = (): void => {
    dragging = undefined;
  };
  const onDown = (event: PointerEvent): void => {
    if (dragging !== undefined || !book.canTurn()) return;
    const { pointerId: id, clientX: x, clientY: y } = event;
    dragging = { id, press: press(x, y), x, y, captured: false };
  };
  const onMove = (event: PointerEvent): void => {
    if (dragging?.id !== event.pointerId) return;
    // Let go where the canvas could not hear it, as over the browser's own menu.
    if (event.buttons === 0) {
      end();
      return;
    }
    dragging.press.move(event.clientX, event.clientY);
    // A press inside the tap's slop turns nothing: it may still be a click.
    if (dragging.press.isTap()) return;
    if (!dragging.captured) {
      // From here the canvas hears this pointer past its own edge, its release included.
      on?.setPointerCapture(event.pointerId);
      dragging.captured = true;
    }
    const dx = event.clientX - dragging.x;
    const dy = event.clientY - dragging.y;
    dragging.x = event.clientX;
    dragging.y = event.clientY;
    book.turn(dx, dy);
  };
  const onEnd = (event: PointerEvent): void => {
    if (dragging?.id === event.pointerId) end();
  };

  return {
    listen(surface) {
      on?.removeEventListener('pointerdown', onDown);
      on?.removeEventListener('pointermove', onMove);
      on?.removeEventListener('pointerup', onEnd);
      on?.removeEventListener('pointercancel', onEnd);
      end();
      on = surface;
      on.addEventListener('pointerdown', onDown);
      on.addEventListener('pointermove', onMove);
      on.addEventListener('pointerup', onEnd);
      on.addEventListener('pointercancel', onEnd);
    },
    end,
    isAnother: (pointerId) => dragging !== undefined && dragging.id !== pointerId,
  };
}
