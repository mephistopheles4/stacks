// @vitest-environment happy-dom
//
// The visible picker (ADR-0180): a visitor chooses a room, the choice is remembered, and while
// a list holds one room nothing is built at all. Proved mostly with a test room that is only ever on
// a catalogue handed in here.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountRoomPicker } from './room-picker.ts';
import {
  addressForRoom,
  DEFAULT_ROOM_ID,
  ROOM_KEY,
  ROOMS,
  type Catalogue,
  type RoomId,
} from './room-mode.ts';

/** A list of one room, whatever the shipped list holds. */
const ONE_ROOM: Catalogue = { 'reading-corner': ROOMS['reading-corner'] };

const TEST_ROOMS: Catalogue = {
  ...ONE_ROOM,
  'test-room': { label: 'Test <b>room</b>', glb: 'test.glb', background: 0x101820 },
};

function memoryStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

let host: HTMLElement;
beforeEach(() => {
  document.body.replaceChildren();
  host = document.createElement('div');
  document.body.append(host);
});

describe('the picker', () => {
  it('builds nothing while the list holds one room', () => {
    const picker = mountRoomPicker({
      host,
      catalogue: ONE_ROOM,
      current: DEFAULT_ROOM_ID,
      store: memoryStore(),
      search: () => '',
      stay: vi.fn(),
      open: vi.fn(),
    });
    expect(picker).toBeUndefined();
    expect(host.childElementCount).toBe(0);
  });

  it('offers both rooms of the list the page ships', () => {
    mountRoomPicker({
      host,
      current: DEFAULT_ROOM_ID,
      store: memoryStore(),
      search: () => '',
      stay: vi.fn(),
      open: vi.fn(),
    });
    expect([...host.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'Reading corner',
      'Scriptorium',
    ]);
  });

  it('lists every room by its label, as text, with the current one chosen', () => {
    mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store: memoryStore(),
      search: () => '',
      stay: vi.fn(),
      open: vi.fn(),
    });
    const select = host.querySelector('select');
    expect(select).not.toBeNull();
    const options = [...(select?.options ?? [])];
    expect(options.map((o) => o.value)).toEqual(['reading-corner', 'test-room']);
    // a label is text: its markup is shown and never built
    expect(options.map((o) => o.textContent)).toEqual([
      ROOMS['reading-corner'].label,
      'Test <b>room</b>',
    ]);
    expect(host.querySelector('b')).toBeNull();
    expect(select?.value).toBe('reading-corner');
  });

  it('has a name a screen reader reads', () => {
    mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store: memoryStore(),
      search: () => '',
      stay: vi.fn(),
      open: vi.fn(),
    });
    const select = host.querySelector('select');
    const label = select?.id === undefined ? null : host.querySelector(`label[for="${select.id}"]`);
    expect(select?.id).not.toBe('');
    expect(label?.textContent).toBe('Room');
  });

  it('remembers a pick and opens the address that asks for it, keeping the rest', () => {
    const store = memoryStore();
    const open = vi.fn();
    mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store,
      search: () => '?debug&woodSeed=a',
      stay: vi.fn(),
      open,
    });
    const select = host.querySelector('select');
    if (select === null) throw new Error('no select');
    select.value = 'test-room';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.data.get(ROOM_KEY)).toBe('test-room');
    expect(open).toHaveBeenCalledExactlyOnceWith(
      addressForRoom('?debug&woodSeed=a', 'test-room' as RoomId),
    );
  });

  it('still opens the room when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const open = vi.fn();
    mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store: blocked,
      search: () => '',
      stay: vi.fn(),
      open,
    });
    const select = host.querySelector('select');
    if (select === null) throw new Error('no select');
    select.value = 'test-room';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(open).toHaveBeenCalledOnce();
  });

  it('does nothing for a value that is not on the list', () => {
    const store = memoryStore();
    const open = vi.fn();
    mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store,
      search: () => '',
      stay: vi.fn(),
      open,
    });
    const select = host.querySelector('select');
    if (select === null) throw new Error('no select');
    const rogue = document.createElement('option');
    rogue.value = '../../etc';
    select.append(rogue);
    select.value = '../../etc';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(open).not.toHaveBeenCalled();
    expect(store.data.size).toBe(0);
  });

  /** The picker over the test rooms, with what it was told to do. */
  function mounted(search = '', current: RoomId = DEFAULT_ROOM_ID) {
    const open = vi.fn();
    const stay = vi.fn();
    const picker = mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current,
      store: memoryStore(),
      search: () => search,
      stay,
      open,
    });
    const select = host.querySelector('select');
    if (select === null) throw new Error('no select');
    return { picker, select, open, stay };
  }

  /** Presses a key on the picker; true when the picker kept it from the browser. */
  function press(select: HTMLSelectElement, key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    select.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it.each([
    'ArrowDown',
    'ArrowUp',
    'ArrowLeft',
    'ArrowRight',
    'Home',
    'End',
    'PageDown',
    'PageUp',
    's',
  ])('opens the list on %s, where the browser would have changed the room', (key) => {
    const { select, open } = mounted();
    const showPicker = vi.fn();
    select.showPicker = showPicker;
    expect(press(select, key)).toBe(true);
    expect(showPicker).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ['Tab', {}],
    ['Enter', {}],
    [' ', {}],
    ['ArrowDown', { altKey: true }],
    ['r', { ctrlKey: true }],
    ['r', { metaKey: true }],
  ])('leaves %s %j to the browser', (key, init) => {
    const { select } = mounted();
    const showPicker = vi.fn();
    select.showPicker = showPicker;
    expect(press(select, key, init)).toBe(false);
    expect(showPicker).not.toHaveBeenCalled();
  });

  it('leaves the arrow to the browser when the list will not open', () => {
    const { select } = mounted();
    select.showPicker = () => {
      throw new Error('NotAllowedError');
    };
    expect(press(select, 'ArrowDown')).toBe(false);
  });

  it('says that a pick opens the page again, to a screen reader', () => {
    const { select } = mounted();
    const note = document.getElementById(select.getAttribute('aria-describedby') ?? '');
    expect(note?.textContent).not.toBe('');
    expect(note?.className).toBe('visually-hidden');
  });

  /** The room on screen and the other one: from both sides, so neither can be assumed. */
  const BOTH_WAYS = [
    ['reading-corner', 'test-room'],
    ['test-room', 'reading-corner'],
  ] as [RoomId, RoomId][];

  it.each(BOTH_WAYS)(
    'names the room on screen again when Back brings the page out of the cache: %s',
    (current, other) => {
      const { select, picker } = mounted('', current);
      const back = (persisted: boolean): void => {
        const event = new Event('pageshow');
        Object.defineProperty(event, 'persisted', { value: persisted });
        window.dispatchEvent(event);
      };
      select.value = other;
      back(false);
      expect(select.value).toBe(other);
      back(true);
      expect(select.value).toBe(current);
      picker?.dispose();
      select.value = other;
      back(true);
      expect(select.value).toBe(other);
    },
  );

  it.each(BOTH_WAYS)(
    'writes the room on screen into an address that names none, so Back returns to it: %s',
    (current, other) => {
      const { select, stay, open } = mounted('?debug', current);
      select.value = other;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      expect(stay).toHaveBeenCalledExactlyOnceWith(`?debug&room=${current}`);
      expect(stay.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0] ?? 0);
    },
  );

  it('leaves an address that already names the room on screen as it is', () => {
    const { select, stay, open } = mounted('?room=reading-corner');
    select.value = 'test-room';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(stay).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledOnce();
  });

  it('is taken out again by dispose', () => {
    const picker = mountRoomPicker({
      host,
      catalogue: TEST_ROOMS,
      current: DEFAULT_ROOM_ID,
      store: memoryStore(),
      search: () => '',
      stay: vi.fn(),
      open: vi.fn(),
    });
    picker?.dispose();
    expect(host.childElementCount).toBe(0);
  });
});
