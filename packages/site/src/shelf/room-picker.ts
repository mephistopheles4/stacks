import type { StoreLike } from './shadow-fallback.ts';
import {
  addressForRoom,
  isRoomId,
  remember,
  roomIdFrom,
  roomsListed,
  ROOMS,
  showsPicker,
  type Catalogue,
  type RoomId,
} from './room-mode.ts';

/**
 * The visible room picker (#606, ADR-0180): one labelled `<select>` over the page, so a visitor
 * can choose which room the bookcase stands in.
 *
 * **It builds nothing while the list holds one room** — the page then has no control at all, not a
 * hidden one — and every room's label is set as text, never as markup. A choice is remembered and
 * the page is opened again at the address that asks for it, as a mode switch is: a room is a
 * different page load, so the room that was not chosen is never fetched. What the store holds is the
 * id and nothing else, and it never leaves the browser. Its place and look are `Shelf.astro`'s.
 */

export interface PickerOptions {
  readonly host: HTMLElement;
  /** The list the picker offers; the page's own unless a test hands one in. */
  readonly catalogue?: Catalogue;
  /** The room this page is drawing. */
  readonly current: RoomId;
  /** `localStorage`, or nothing when the page may not have it. */
  readonly store: StoreLike | undefined;
  /** `location.search` now: the panel rewrites the address as it is dialled. */
  readonly search: () => string;
  /** Puts an address on the page's own history entry, without opening it. */
  readonly stay: (search: string) => void;
  /** Opens an address. */
  readonly open: (search: string) => void;
}

export interface RoomPicker {
  dispose(): void;
}

const SELECT_ID = 'room-picker-select';
const NOTE_ID = 'room-picker-note';

/** The keys that change a closed `<select>` in some browsers, beside the letters. */
const CHANGING_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

/** A key that would change the closed picker, and with it the page. Space and Enter open the list. */
function changesRoom(event: KeyboardEvent): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  return CHANGING_KEYS.has(event.key) || (event.key.length === 1 && event.key !== ' ');
}

export function mountRoomPicker(options: PickerOptions): RoomPicker | undefined {
  const catalogue = options.catalogue ?? ROOMS;
  if (!showsPicker(catalogue)) return undefined;

  const wrap = document.createElement('div');
  wrap.className = 'room-picker plate';
  const label = document.createElement('label');
  label.htmlFor = SELECT_ID;
  label.textContent = 'Room';
  const select = document.createElement('select');
  select.id = SELECT_ID;
  for (const { id, label: text } of roomsListed(catalogue)) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = text;
    select.append(option);
  }
  select.value = options.current;
  const note = document.createElement('span');
  note.id = NOTE_ID;
  note.className = 'visually-hidden';
  note.textContent = 'Picking a room opens the page again.';
  select.setAttribute('aria-describedby', NOTE_ID);
  wrap.append(label, select, note);

  const onChange = (): void => {
    const picked = select.value;
    // An id that is not on the list is not a room: nothing is written and nothing is opened.
    if (!isRoomId(picked, catalogue)) return;
    remember(options.store, picked, catalogue);
    const search = options.search();
    // An address that names no room would follow the pick just remembered, so Back would open the
    // new room again and not the one on screen.
    if (roomIdFrom(search, picked, catalogue) !== options.current) {
      options.stay(addressForRoom(search, options.current));
    }
    options.open(addressForRoom(search, picked));
  };
  // On Windows one arrow key on a closed `<select>` is a pick, and a pick is a page load. The list
  // is opened instead, so a room is only opened from the list (WCAG 3.2.2). A browser that will not
  // open it keeps its own behaviour.
  const onKey = (event: KeyboardEvent): void => {
    if (!changesRoom(event)) return;
    try {
      select.showPicker();
    } catch {
      return;
    }
    event.preventDefault();
  };
  // Back can bring this page out of the browser's cache as it was left, with the other room chosen.
  const onShow = (event: PageTransitionEvent): void => {
    if (event.persisted) select.value = options.current;
  };
  select.addEventListener('change', onChange);
  select.addEventListener('keydown', onKey);
  window.addEventListener('pageshow', onShow);
  options.host.append(wrap);

  return {
    dispose: () => {
      window.removeEventListener('pageshow', onShow);
      wrap.remove();
    },
  };
}
