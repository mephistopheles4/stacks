/**
 * What counts as a tap on the shelf's canvas: a press of the main button, a finger or a pen's tip
 * that is let go before it has travelled. How far a tap may travel is `book-turn.ts`'s.
 */
import { type Press, press } from './book-turn.ts';

/** What of a pointer's event a tap is judged by. */
export type TapEvent = Pick<PointerEvent, 'pointerId' | 'button' | 'clientX' | 'clientY'>;

export interface ShelfTap {
  down(event: TapEvent): void;
  move(event: TapEvent): void;
  /** Whether this release ends a tap. */
  up(event: TapEvent): boolean;
  /**
   * Asks `refuse` about every event from here on. A pointer it refuses is not there: it taps nothing,
   * and it leaves the press in flight alone.
   */
  refuseWhen(refuse: (pointerId: number) => boolean): void;
}

export function createShelfTap(): ShelfTap {
  let inFlight: Press | undefined;
  let refused: (pointerId: number) => boolean = () => false;

  return {
    down(event) {
      if (refused(event.pointerId)) return;
      inFlight = event.button === 0 ? press(event.clientX, event.clientY) : undefined;
    },
    move(event) {
      if (refused(event.pointerId)) return;
      inFlight?.move(event.clientX, event.clientY);
    },
    up(event) {
      if (refused(event.pointerId)) return false;
      const ended = inFlight;
      inFlight = undefined;
      ended?.move(event.clientX, event.clientY);
      return ended?.isTap() === true;
    },
    refuseWhen(refuse) {
      refused = refuse;
    },
  };
}
