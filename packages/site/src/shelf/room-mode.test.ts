import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addressFor,
  addressForRoom,
  DEFAULT_PAGE_MODE,
  DEFAULT_ROOM_ID,
  forgetLostRoom,
  isRoomId,
  pageMode,
  readRemembered,
  remember,
  roomFolder,
  roomEntry,
  roomGlbUrl,
  roomIdFrom,
  ROOM_KEY,
  ROOMS,
  roomsListed,
  showsPicker,
  startingRoom,
  type Catalogue,
  type RoomId,
} from './room-mode.ts';

/** A list of one room, whatever the shipped list holds. */
const ONE_ROOM: Catalogue = { 'reading-corner': ROOMS['reading-corner'] };

/** A second room that exists only here: the themes machinery is proved with it, and it never ships. */
const TEST_ROOMS: Catalogue = {
  ...ONE_ROOM,
  'test-room': { label: 'Test room', glb: 'test.glb', background: 0x101820 },
};

/** A store that remembers what it is told and counts every write, for "writes nothing". */
function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: string[] = [];
  return {
    writes,
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes.push(key);
      data.set(key, value);
    },
    removeItem: (key: string) => {
      writes.push(key);
      data.delete(key);
    },
  };
}

describe('pageMode', () => {
  it('draws the room by default', () => {
    expect(DEFAULT_PAGE_MODE).toBe('room');
    expect(pageMode('', false)).toBe('room');
    expect(pageMode('?debug', false)).toBe('room');
  });

  it('draws the bookcase alone for ?shelf, with or without a value', () => {
    expect(pageMode('?shelf', false)).toBe('shelf');
    expect(pageMode('?shelf=1&debug', false)).toBe('shelf');
  });

  it('leaves ?solo as it was, and ahead of ?shelf', () => {
    expect(pageMode('?solo', false)).toBe('solo');
    expect(pageMode('?solo=3', false)).toBe('solo');
    expect(pageMode('?solo&shelf', false)).toBe('solo');
    // a malformed ?solo was never a mode: the page it would have shown is the shelf's or the room's
    expect(pageMode('?solo=x', false)).toBe('room');
  });

  it('draws the bookcase alone for a visitor who asked for reduced data', () => {
    expect(pageMode('', true)).toBe('shelf');
    expect(pageMode('?room=reading-corner', true)).toBe('shelf');
  });
});

describe('the room id', () => {
  it('is the default when absent, empty or unknown', () => {
    expect(roomIdFrom('')).toBe(DEFAULT_ROOM_ID);
    expect(roomIdFrom('?room')).toBe(DEFAULT_ROOM_ID);
    expect(roomIdFrom('?room=')).toBe(DEFAULT_ROOM_ID);
    expect(roomIdFrom('?room=attic')).toBe(DEFAULT_ROOM_ID);
  });

  it('is the room asked for when it is on the list', () => {
    expect(roomIdFrom('?room=reading-corner')).toBe('reading-corner');
  });

  it('never lets an id that is not a room reach a path', () => {
    for (const asked of [
      '../../etc',
      'reading-corner/../x',
      'constructor',
      '__proto__',
      'toString',
    ]) {
      expect(isRoomId(asked)).toBe(false);
      expect(roomIdFrom(`?room=${encodeURIComponent(asked)}`)).toBe(DEFAULT_ROOM_ID);
    }
  });

  it('serves a room from its own folder under /rooms/', () => {
    expect(roomFolder(DEFAULT_ROOM_ID)).toBe('/rooms/reading-corner/');
  });
});

describe('addressFor (the debug panel)', () => {
  it('changes the mode and keeps the rest of the address', () => {
    expect(addressFor('?debug&woodSeed=a', 'shelf')).toBe('?debug&woodSeed=a&shelf');
    expect(addressFor('?debug&shelf', 'room')).toBe('?debug');
    expect(addressFor('?shelf', 'solo')).toBe('?solo');
    expect(addressFor('?solo=2&debug', 'room')).toBe('?debug');
  });

  it('writes the room mode as the bare address when nothing else is asked', () => {
    expect(addressFor('?shelf', 'room')).toBe('?');
  });

  it('drops a ?room it was handed, so the mode alone decides', () => {
    expect(addressFor('?room=reading-corner&debug', 'shelf')).toBe('?debug&shelf');
  });
});

describe('the room list and the picker', () => {
  it('lists every room by id and label, in the catalogue order', () => {
    expect(roomsListed(TEST_ROOMS).map((r) => [r.id, r.label])).toEqual([
      ['reading-corner', ROOMS['reading-corner'].label],
      ['test-room', 'Test room'],
    ]);
  });

  it('shows no picker while the list holds one room, and one once it holds two', () => {
    expect(showsPicker(ONE_ROOM)).toBe(false);
    expect(showsPicker(TEST_ROOMS)).toBe(true);
  });

  it('ships the default room, and every room listed is in public/rooms with its GLB', () => {
    expect(isRoomId(DEFAULT_ROOM_ID)).toBe(true);
    for (const [id, entry] of Object.entries(ROOMS)) {
      expect(existsSync(new URL(`../../public/rooms/${id}/${entry.glb}`, import.meta.url))).toBe(
        true,
      );
    }
  });
});

describe('which room a page loads', () => {
  it('takes a room on the list from ?room=, from the debug link, then from storage', () => {
    expect(roomIdFrom('?room=test-room', undefined, TEST_ROOMS)).toBe('test-room');
    expect(roomIdFrom('?debug=%7B%22room%22%3A%22test-room%22%7D', undefined, TEST_ROOMS)).toBe(
      'test-room',
    );
    expect(roomIdFrom('', 'test-room', TEST_ROOMS)).toBe('test-room');
  });

  it('lets ?room= beat the debug link, and the debug link beat storage', () => {
    const link = '?debug=%7B%22room%22%3A%22test-room%22%7D';
    expect(roomIdFrom(`${link}&room=reading-corner`, 'test-room', TEST_ROOMS)).toBe(
      'reading-corner',
    );
    expect(roomIdFrom(link, 'reading-corner', TEST_ROOMS)).toBe('test-room');
  });

  it('opens a debug link with a diff and no room id against the default room, not the remembered one', () => {
    const link = `?debug=${encodeURIComponent('{"lighting":{"key":{"intensity":2}}}')}`;
    expect(roomIdFrom(link, 'test-room', TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(roomIdFrom('?debug', 'test-room', TEST_ROOMS)).toBe('test-room');
  });

  it('loads the default room for an id that is not on the list, wherever it came from', () => {
    for (const bad of ['attic', '', '../../etc', 'constructor', '__proto__', 'toString']) {
      expect(roomIdFrom(`?room=${encodeURIComponent(bad)}`, 'test-room', TEST_ROOMS)).toBe(
        DEFAULT_ROOM_ID,
      );
      expect(roomIdFrom('', bad, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
      const link = `?debug=${encodeURIComponent(JSON.stringify({ room: bad }))}`;
      expect(roomIdFrom(link, 'test-room', TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    }
  });

  it('reads a room that is not a string in a debug link as no room', () => {
    for (const value of [1, null, ['test-room'], { id: 'test-room' }, true]) {
      const link = `?debug=${encodeURIComponent(JSON.stringify({ room: value }))}`;
      expect(roomIdFrom(link, undefined, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    }
  });

  it('serves only the chosen room: its GLB under its own folder', () => {
    const id = roomIdFrom('?room=test-room', undefined, TEST_ROOMS);
    expect(roomFolder(id)).toBe('/rooms/test-room/');
    expect(roomGlbUrl(id, roomEntry(id, TEST_ROOMS))).toBe('/rooms/test-room/test.glb');
  });
});

describe('the remembered room', () => {
  it('writes the id under one key, and reads it back when it is on the list', () => {
    const store = memoryStore();
    remember(store, 'test-room', TEST_ROOMS);
    expect(store.writes).toEqual([ROOM_KEY]);
    expect(readRemembered(store, TEST_ROOMS)).toBe('test-room');
  });

  it('reads an id that is not on the list as nothing, and writes nothing', () => {
    const store = memoryStore({ [ROOM_KEY]: '../../etc' });
    expect(readRemembered(store, TEST_ROOMS)).toBeUndefined();
    expect(roomIdFrom('', readRemembered(store, TEST_ROOMS), TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(store.writes).toEqual([]);
  });

  it('survives a store that is missing or that throws, and loads the default room', () => {
    expect(readRemembered(undefined, TEST_ROOMS)).toBeUndefined();
    expect(() => {
      remember(undefined, 'test-room', TEST_ROOMS);
    }).not.toThrow();
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(readRemembered(blocked, TEST_ROOMS)).toBeUndefined();
    expect(() => {
      remember(blocked, 'test-room', TEST_ROOMS);
    }).not.toThrow();
  });

  it('refuses to remember what is not a room', () => {
    const store = memoryStore();
    remember(store, 'attic', TEST_ROOMS);
    expect(store.writes).toEqual([]);
  });
});

describe('addressForRoom (the picker and the debug pane)', () => {
  const TEST = 'test-room' as RoomId;
  it('asks for the room by ?room= and keeps the rest of the address', () => {
    expect(addressForRoom('?debug&woodSeed=a', TEST)).toBe('?debug&woodSeed=a&room=test-room');
    expect(addressForRoom('?room=reading-corner', TEST)).toBe('?room=test-room');
  });

  it("drops a room the debug link carries, and the lighting and scene that were that room's", () => {
    const json = JSON.stringify({
      room: 'reading-corner',
      lighting: { a: 1 },
      scene: {},
      books: { b: 2 },
    });
    const address = addressForRoom(`?debug=${encodeURIComponent(json)}`, TEST);
    const debug = new URLSearchParams(address).get('debug');
    expect(JSON.parse(debug ?? '')).toEqual({ books: { b: 2 } });
    expect(new URLSearchParams(address).get('room')).toBe('test-room');
  });

  it('drops the shelf and solo page modes, which would hide the room asked for', () => {
    const address = addressForRoom('?debug&shelf&solo=b1', TEST);
    expect(address).toBe('?debug&room=test-room');
    expect(pageMode(address, false)).toBe('room');
  });

  it('reads the last non-empty debug value, as the link reader does', () => {
    const json = encodeURIComponent('{"books":{"b":2},"room":"x"}');
    const address = addressForRoom(`?debug=${json}&debug`, TEST);
    expect(JSON.parse(new URLSearchParams(address).get('debug') ?? '')).toEqual({
      books: { b: 2 },
    });
  });

  it('leaves a bare ?debug bare when the link held only the room', () => {
    const address = addressForRoom(`?debug=${encodeURIComponent('{"room":"x"}')}`, TEST);
    expect(address).toBe('?debug&room=test-room');
  });
});

describe('the room a page opens with', () => {
  it('keeps a pick across a reload: the bare address reads it back', () => {
    const store = memoryStore();
    remember(store, 'test-room', TEST_ROOMS);
    expect(startingRoom('', store, TEST_ROOMS)).toBe('test-room');
    expect(startingRoom('?debug', store, TEST_ROOMS)).toBe('test-room');
  });

  it('writes nothing to a store, whatever the address or the stored value says', () => {
    const store = memoryStore({ [ROOM_KEY]: 'attic' });
    expect(startingRoom('?room=attic', store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(startingRoom('?room=test-room', store, TEST_ROOMS)).toBe('test-room');
    expect(startingRoom('', store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(store.writes).toEqual([]);
  });

  it('is the default room with no store, and with one that throws', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(startingRoom('', undefined, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(startingRoom('', blocked, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
  });
});

describe('a room that lost its graphics context', () => {
  const TEST = 'test-room' as RoomId;
  /**
   * What the page does on a loss, and the search it is left with. A held book is an entry of its own
   * over the page's, and dropping it goes back one entry after the loss was handled.
   */
  const lose = (
    id: RoomId,
    search: string,
    store = memoryStore({ [ROOM_KEY]: id }),
    held = false,
  ) => {
    const entries: { search: string; state?: unknown }[] = [{ search }];
    if (held) entries.push({ search, state: 'a held book' });
    const top = (): (typeof entries)[number] => entries.at(-1) ?? { search: '' };
    const returns: (() => void)[] = [];
    forgetLostRoom({
      id,
      store,
      page: {
        location: {
          get search() {
            return top().search;
          },
          hash: '#here',
        },
        history: {
          get state() {
            return top().state;
          },
          replaceState: (state, _, url) => {
            expect(url).toMatch(/#here$/);
            entries[entries.length - 1] = { search: url.replace('#here', ''), state };
          },
        },
        addEventListener: (type, run) => {
          if (type === 'popstate') returns.push(run);
        },
      },
    });
    const state = top().state;
    if (held) {
      entries.pop();
      for (const run of returns) run();
    }
    return { left: top().search, state, store };
  };

  it('is not opened again by a reload, nor by a bare address later', () => {
    const { left, store } = lose(TEST, '?room=test-room');
    expect(startingRoom(left, store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
    expect(startingRoom('', store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
  });

  it('leaves the address too when a book was in hand, whose entry lies over the page’s', () => {
    const { left, state, store } = lose(TEST, '?room=test-room', undefined, true);
    // the put-back reads the held entry's own state
    expect(state).toBe('a held book');
    expect(startingRoom(left, store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
  });

  it('still opens from a link somebody follows on purpose', () => {
    const { store } = lose(TEST, '?room=test-room');
    expect(startingRoom('?room=test-room', store, TEST_ROOMS)).toBe(TEST);
  });

  it('goes from a debug link too, and the rest of the address stays', () => {
    const debug = encodeURIComponent('{"room":"test-room","lighting":{"a":1},"books":{"b":2}}');
    const { left, store } = lose(TEST, `?woodSeed=a&debug=${debug}`);
    const params = new URLSearchParams(left);
    expect(params.get('woodSeed')).toBe('a');
    expect(JSON.parse(params.get('debug') ?? '')).toEqual({ books: { b: 2 } });
    expect(startingRoom(left, store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
  });

  it.each(['null', '3', '[1]', '{'])('goes too when the debug link holds only %s', (value) => {
    const { left, store } = lose(TEST, `?room=test-room&debug=${encodeURIComponent(value)}`);
    expect(startingRoom(left, store, TEST_ROOMS)).toBe(DEFAULT_ROOM_ID);
  });

  it('leaves the address and the store alone when it was the default room', () => {
    const { left, store } = lose(DEFAULT_ROOM_ID, '?room=reading-corner&debug');
    expect(left).toBe('?room=reading-corner&debug');
    expect(store.writes).toEqual([]);
  });

  it('keeps a pick of some other room', () => {
    const store = memoryStore({ [ROOM_KEY]: DEFAULT_ROOM_ID });
    lose(TEST, '?room=test-room', store);
    expect(store.data.get(ROOM_KEY)).toBe(DEFAULT_ROOM_ID);
  });

  it('still cleans the address when storage is blocked', () => {
    const blocked = {
      ...memoryStore(),
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(lose(TEST, '?room=test-room', blocked).left).toBe('?');
  });
});
