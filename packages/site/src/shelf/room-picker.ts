import type { StoreLike } from './shadow-fallback.ts';
import {
  addressForRoom,
  isRoomId,
  remember,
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
  /** Opens an address. */
  readonly open: (search: string) => void;
}

export interface RoomPicker {
  dispose(): void;
}

const SELECT_ID = 'room-picker-select';

export function mountRoomPicker(options: PickerOptions): RoomPicker | undefined {
  const catalogue = options.catalogue ?? ROOMS;
  if (!showsPicker(catalogue)) return undefined;

  const wrap = document.createElement('div');
  wrap.className = 'room-picker';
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
  wrap.append(label, select);

  const onChange = (): void => {
    const picked = select.value;
    // An id that is not on the list is not a room: nothing is written and nothing is opened.
    if (!isRoomId(picked, catalogue)) return;
    remember(options.store, picked, catalogue);
    options.open(addressForRoom(options.search(), picked));
  };
  select.addEventListener('change', onChange);
  options.host.append(wrap);

  return {
    dispose: () => {
      select.removeEventListener('change', onChange);
      wrap.remove();
    },
  };
}
