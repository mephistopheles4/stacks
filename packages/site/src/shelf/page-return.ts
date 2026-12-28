import type { RoomState } from './scene.ts';

/**
 * Back to a page that never finished loading.
 *
 * A browser can keep the page a visitor leaves and show it again on Back, as it was. Safari ends the
 * downloads under way as soon as the next page starts to load, so a page left while the list of books
 * or the room was loading is kept with a load that failed: no books, or the plain shelf and no room.
 * That page is loaded again instead. One that had finished comes back as it was left.
 *
 * ⚠️ **Asked when the page is shown again, never on `pagehide`**: on an iPhone the load has failed
 * before `pagehide` fires, and nothing tells that failure from any other. So a load that failed for
 * its own reasons gets another try here too. There is no loop: a page loaded again is a new one, which
 * nobody has come back to.
 */
export function reloadUnlessFinished(
  page: Pick<Window, 'addEventListener'>,
  finished: () => boolean,
  reload: () => void,
): void {
  page.addEventListener('pageshow', (event) => {
    if (event.persisted && !finished()) reload();
  });
}

/** What a page whose list of books has come knows about itself. */
export interface ShelfState {
  readonly room: RoomState | undefined;
  readonly roomFailed: boolean;
  /** The graphics context was lost, or a program would not link. */
  readonly graphicsFailed: boolean;
  readonly bookInHand: boolean;
}

/**
 * Whether the shelf comes back as it was left: its room came or none was asked for, or a reload would
 * take the book out of the visitor's hand, or it would walk a device whose graphics failed back into
 * the room (ADR-0091).
 */
export function shelfFinished(shelf: ShelfState): boolean {
  if (shelf.bookInHand || shelf.graphicsFailed) return true;
  return !shelf.roomFailed && shelf.room !== 'loading';
}
