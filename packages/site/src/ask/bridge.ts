/**
 * The seam between the shelf and the Ask the library drawer: three DOM events and
 * nothing else, so neither side imports the other's logic.
 *
 * - `stacks:held` goes from the shelf when a book is picked up, from any source.
 *   The drawer closes on it: a signal, not a timer.
 * - `stacks:pick-up` goes from the drawer when a visitor clicks a book's link.
 *   The shelf picks that book up by id.
 * - `stacks:can-pick-up` goes from the drawer as it shows an answer, once a book.
 *   The shelf cancels it for a book it has drawn, and that is the yes.
 */

/**
 * The launcher's id, which Ask.astro owns. The shelf reads it to tell when focus
 * was left on the launcher by a chat link, and moves it to Open (#531).
 */
export const LAUNCHER_ID = 'ask-launcher';

/** The conversation and the question being typed, which Ask.astro owns too. */
const THREAD_ID = 'ask-thread';
const INPUT_ID = 'ask-input';

/** Whether a reload would lose a visitor's conversation or an unsent question: only the page holds them. */
export function askInUse(page: Pick<Document, 'getElementById'>): boolean {
  const typed = (page.getElementById(INPUT_ID) as HTMLTextAreaElement | null)?.value ?? '';
  return (page.getElementById(THREAD_ID)?.childElementCount ?? 0) > 0 || typed.trim() !== '';
}

export const HELD_EVENT = 'stacks:held';
export const PICK_UP_EVENT = 'stacks:pick-up';
export const CAN_PICK_UP_EVENT = 'stacks:can-pick-up';

interface IdDetail {
  readonly id: string;
}

export function announceHeld(target: EventTarget, id: string): void {
  target.dispatchEvent(new CustomEvent<IdDetail>(HELD_EVENT, { detail: { id } }));
}

export function requestPickUp(target: EventTarget, id: string): void {
  target.dispatchEvent(new CustomEvent<IdDetail>(PICK_UP_EVENT, { detail: { id } }));
}

/** Whether the shelf has this book to pick up right now; false when no shelf answers. */
export function canPickUp(target: EventTarget, id: string): boolean {
  const event = new CustomEvent<IdDetail>(CAN_PICK_UP_EVENT, { detail: { id }, cancelable: true });
  return !target.dispatchEvent(event);
}

/** A handler that answers `true` cancels the event, which only `canPickUp` reads. */
function listen(target: EventTarget, name: string, handler: (id: string) => unknown): () => void {
  const listener = (event: Event): void => {
    const id = (event as CustomEvent<IdDetail | undefined>).detail?.id;
    if (typeof id === 'string' && handler(id) === true) event.preventDefault();
  };
  target.addEventListener(name, listener);
  return () => {
    target.removeEventListener(name, listener);
  };
}

export const onHeld = (target: EventTarget, handler: (id: string) => void): (() => void) =>
  listen(target, HELD_EVENT, handler);

export const onPickUpRequest = (target: EventTarget, handler: (id: string) => void): (() => void) =>
  listen(target, PICK_UP_EVENT, handler);

export const onCanPickUp = (target: EventTarget, answer: (id: string) => boolean): (() => void) =>
  listen(target, CAN_PICK_UP_EVENT, answer);
