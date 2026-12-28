import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { until } from '../../../../gates/test-kit.ts';
import type { LoadedRoom } from './room-assets.ts';
import type { LoadState } from './room-loading.ts';
import type { RoomEntry, RoomId } from './room-mode.ts';

/**
 * A room's load from the first byte to the last texture, on a GLB made up here.
 *
 * three's own GLTFLoader, meshopt decoder and TextureLoader run. The network, the image element and
 * the KTX2 loader (`room-ktx2.test.ts` has its own spec) are stood in for, so a test says which file
 * is late, missing or broken.
 */

const ktx = vi.hoisted(() => ({
  asked: [] as string[],
  disposed: 0,
  /** The loading manager the page gave the KTX2 loader, whose files it fetches through. */
  manager: undefined as unknown,
  /** What a KTX2 file answers with. */
  answer: undefined as ((url: string) => Promise<unknown>) | undefined,
}));

vi.mock('./room-ktx2.ts', () => ({
  ktx2Textures: (manager: unknown) => ({
    load: (url: string) => {
      ktx.asked.push(url);
      ktx.manager = manager;
      return ktx.answer?.(url);
    },
    dispose: () => (ktx.disposed += 1),
  }),
}));

const { roomAssets } = await import('./room-assets.ts');

const ID = 'test-room' as RoomId;
const ENTRY: RoomEntry = { label: 'Test room', glb: 'test.glb', background: 0 };

interface Node {
  name: string;
  mesh?: number;
  children?: number[];
  translation?: number[];
  extras?: Record<string, unknown>;
}

const LIGHT = { colour: 'ffffff', intensity: 1 };
const DATA: Node[] = [
  {
    name: 'view_open',
    translation: [0, 3, 9],
    extras: { target: [0, 3, 2], span: 6, height: 4, aspect: 1.5 },
  },
  { name: 'bounds_min', translation: [-7, 0, -1] },
  { name: 'bounds_max', translation: [9, 10, 12] },
  { name: 'live_ambient', extras: LIGHT },
  { name: 'live_key', extras: LIGHT },
  { name: 'live_fill', extras: LIGHT },
  { name: 'slot_bookcase', translation: [1, 2, 3], extras: { caster_width: 4 } },
];
const PIECES: Node[] = [
  {
    name: 'wall',
    mesh: 0,
    extras: {
      albedo: 'tex/wall.webp',
      lightmap: 'light/wall.webp',
      tint: [0.5, 0.25, 0.125],
      light_scale: 4,
      pile: 'tex/grain.webp',
      pile_repeat: [3, 5],
    },
  },
  { name: 'desk', mesh: 0, extras: { baked: 'bake/sheet.webp' } },
  { name: 'scans', mesh: 0, extras: { baked: 'bake/sheet.webp' } },
  { name: 'bare', mesh: 0 },
  { name: 'flame_0', extras: { flame_h: 0.1 } },
];

/** A GLB of one triangle, drawn by every node that names mesh 0. The floor hangs under a dressed parent. */
function glb(pieces: Node[] = PIECES, data: Node[] = DATA): Uint8Array {
  const flat: Node[] = [...data, ...pieces];
  const roots = flat.map((_, i) => i);
  if (pieces === PIECES) {
    roots.push(flat.length);
    flat.push(
      {
        name: 'floor',
        children: [flat.length + 1],
        extras: { albedo: 'tex/floor.webp', lightmap: 'light/floor.webp' },
      },
      { name: 'floor_mesh', mesh: 0 },
    );
  }
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: roots }],
      nodes: flat,
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      buffers: [{ byteLength: 36 }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
      ],
    }),
  );
  const padded = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + padded + 8 + 36).fill(0x20, 20, 20 + padded);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  view.setUint32(20 + padded, 36, true);
  view.setUint32(24 + padded, 0x004e4942, true);
  new Float32Array(out.buffer.slice(0, 36)).fill(0);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => {
    view.setFloat32(28 + padded + i * 4, v, true);
  });
  return out;
}

/** WebP files asked for, and whether each arrives. */
const webp = { asked: [] as string[], arrives: (_url: string): boolean => true };

type Heard = Record<string, (this: unknown, event: unknown) => void>;

beforeEach(() => {
  ktx.asked.length = 0;
  ktx.disposed = 0;
  ktx.answer = (url) => Promise.resolve(named(url));
  webp.asked.length = 0;
  webp.arrives = () => true;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('document', {
    createElementNS: () => {
      const heard: Heard = {};
      return {
        addEventListener: (type: string, run: Heard[string]) => (heard[type] = run),
        removeEventListener: () => undefined,
        set src(url: string) {
          webp.asked.push(url);
          queueMicrotask(() => heard[webp.arrives(url) ? 'load' : 'error']?.call(this, {}));
        },
      };
    },
  });
  serve(glb());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function named(url: string): THREE.Texture {
  const texture = new THREE.Texture();
  texture.name = url;
  return texture;
}

/** Answers the GLB's fetch, in two pieces unless a response is handed in. */
function serve(bytes: Uint8Array, headers: Record<string, string> = {}): string[] {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 100));
        controller.enqueue(bytes.slice(100));
        controller.close();
      },
    });
    return Promise.resolve(new Response(body, { headers }));
  });
  return urls;
}

interface Loading {
  readonly room: Promise<LoadedRoom>;
  readonly warnings: string[];
  readonly reports: Partial<LoadState>[];
}

function load(search = '', over = new AbortController().signal): Loading {
  const warnings: string[] = [];
  const reports: Partial<LoadState>[] = [];
  const room = roomAssets({
    id: ID,
    entry: ENTRY,
    renderer: {} as THREE.WebGLRenderer,
    search,
    warn: (message) => warnings.push(message),
  }).prepare((state) => reports.push(state), over);
  return { room, warnings, reports };
}

type Dressed = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const piece = (room: LoadedRoom, name: string): Dressed =>
  room.group.getObjectByName(name) as Dressed;

describe('a room that loads', () => {
  it('puts each picture on the piece that names it, in the slot it is for', async () => {
    const urls = serve(glb());
    const { room: loading, warnings } = load();
    const room = await loading;
    await room.settled;

    expect(urls).toEqual(['/rooms/test-room/test.glb']);
    const wall = piece(room, 'wall').material;
    expect(wall.map?.name).toBe('/rooms/test-room/ktx-etc1s/tex/wall.ktx2');
    expect(wall.lightMap?.name).toBe('/rooms/test-room/ktx-etc1s/light/wall.ktx2');
    expect(wall.aoMap?.name).toBe('/rooms/test-room/ktx-etc1s/tex/grain.ktx2');
    const floor = piece(room, 'floor_mesh').material;
    expect(floor.map?.name).toBe('/rooms/test-room/ktx-etc1s/tex/floor.ktx2');
    expect(floor.lightMap?.name).toBe('/rooms/test-room/ktx-etc1s/light/floor.ktx2');
    expect(floor.aoMap).toBeNull();
    expect(piece(room, 'bare').material.map).toBeNull();
    expect(warnings).toEqual([]);
    expect(webp.asked).toEqual([]);
    expect(room.codec()).toBe('etc1s');
  });

  it('draws them the right way up, in the right colours, and tiled where they tile', async () => {
    const room = await load().room;
    await room.settled;

    const wall = piece(room, 'wall').material;
    expect(wall.map).toMatchObject({
      colorSpace: THREE.SRGBColorSpace,
      flipY: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });
    // The light lies on the second set of coordinates, and does not tile.
    expect(wall.lightMap).toMatchObject({ channel: 1, flipY: false });
    expect(wall.lightMap?.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(wall.aoMap).toMatchObject({
      colorSpace: THREE.NoColorSpace,
      wrapS: THREE.RepeatWrapping,
    });
    expect(wall.aoMap?.repeat.toArray()).toEqual([3, 5]);
    expect(piece(room, 'desk').material.map?.wrapS).toBe(THREE.ClampToEdgeWrapping);
  });

  it('keeps each piece’s tint and brightness, and a piece that names none stays as photographed', async () => {
    const room = await load().room;
    const wall = piece(room, 'wall').material;
    expect(wall.color.toArray()).toEqual([0.5, 0.25, 0.125]);
    expect(wall.lightMapIntensity).toBeCloseTo(4 * Math.PI, 9);
    const floor = piece(room, 'floor_mesh').material;
    expect(floor.color.toArray()).toEqual([1, 1, 1]);
    expect(floor.lightMapIntensity).toBeCloseTo(2 * Math.PI, 9);
  });

  it('is unlit: no piece casts or takes a live shadow', async () => {
    const room = await load().room;
    for (const name of ['wall', 'floor_mesh', 'desk', 'bare']) {
      const mesh = piece(room, name);
      expect(mesh.material).toBeInstanceOf(THREE.MeshBasicMaterial);
      expect([mesh.castShadow, mesh.receiveShadow]).toEqual([false, false]);
    }
  });

  it('loads a sheet two pieces share once, and puts it on both', async () => {
    const room = await load().room;
    await room.settled;
    expect(ktx.asked.filter((url) => url.endsWith('bake/sheet.ktx2'))).toHaveLength(1);
    expect(piece(room, 'desk').material.map).not.toBeNull();
    expect(piece(room, 'scans').material.map).toBe(piece(room, 'desk').material.map);
  });

  it('reads the room’s data off its empties, lights its candles and counts its draws', async () => {
    const room = await load().room;
    expect(room.data.view.position).toEqual([0, 3, 9]);
    expect(Object.keys(room.data.slots)).toEqual(['slot_bookcase']);
    expect(room.data.slots.slot_bookcase).toMatchObject({
      position: [1, 2, 3],
      extras: { caster_width: 4 },
    });
    expect(room.data.slots.slot_bookcase?.rotationY).toBeCloseTo(0, 9);
    expect(room.group.getObjectByName('flame_0_live')).toBeDefined();
    expect(room.draws).toBe(6); // five pieces and one flame
    expect(room.bytes).toBe(glb().length);
  });

  it('hands out one more picture from another folder, in the same texture set', async () => {
    const room = await load().room;
    await room.picture('/room-shares/test-room/', 'lamp.webp');
    expect(ktx.asked.at(-1)).toBe('/room-shares/test-room/ktx-etc1s/lamp.ktx2');
  });

  it('says how far it is: the bytes as they come, then the textures', async () => {
    const bytes = glb();
    serve(bytes, { 'content-length': String(bytes.length) });
    const { room, reports } = load();
    await (
      await room
    ).settled;
    expect(reports.slice(0, 3)).toEqual([
      { glbLoaded: 100, glbTotal: bytes.length },
      { glbLoaded: bytes.length, glbTotal: bytes.length },
      { glbDone: true },
    ]);
    expect(reports).toContainEqual({ texTotal: 7 });
    expect(reports.at(-1)).toEqual({ texLoaded: 7, texTotal: 7 });
  });
});

describe('when the loading screen may lift', () => {
  it('waits for the last texture to be on its piece', async () => {
    let arrive = (): void => undefined;
    ktx.answer = (url) =>
      url.endsWith('light/floor.ktx2')
        ? new Promise((resolve) => {
            arrive = () => {
              resolve(named(url));
            };
          })
        : Promise.resolve(named(url));
    const { room: loading, reports } = load();
    const room = await loading;
    let lifted = false;
    void room.settled.then(() => (lifted = true));

    await until(() => {
      expect(reports.at(-1)).toEqual({ texLoaded: 6, texTotal: 7 });
    });
    expect(lifted).toBe(false);
    arrive();
    await room.settled;
    const { material } = piece(room, 'floor_mesh');
    expect(material.lightMap).not.toBeNull();
    // It has been drawn without its pictures by now, so three has to be told to look again.
    expect(material.version).toBe(2);
  });

  it('does not wait for a texture that failed in both sets, and names it', async () => {
    ktx.answer = (url) =>
      url.endsWith('tex/floor.ktx2')
        ? Promise.reject(new Error('404'))
        : Promise.resolve(named(url));
    webp.arrives = () => false;
    const { room: loading, warnings } = load();
    const room = await loading;
    await room.settled;

    expect(webp.asked).toEqual(['/rooms/test-room/tex/floor.webp']);
    expect(warnings.at(-1)).toBe('room: the texture tex/floor.webp did not load');
    expect(piece(room, 'floor_mesh').material.map).toBeNull();
    expect(piece(room, 'wall').material.map).not.toBeNull();
  });
});

describe('a device that cannot read KTX2', () => {
  it('gets the whole room from the WebP set', async () => {
    ktx.answer = () => Promise.reject(new Error('the KTX2 worker failed'));
    const { room: loading, warnings } = load();
    const room = await loading;
    await room.settled;

    expect([...webp.asked].sort()).toEqual([
      '/rooms/test-room/bake/sheet.webp',
      '/rooms/test-room/light/floor.webp',
      '/rooms/test-room/light/wall.webp',
      '/rooms/test-room/tex/floor.webp',
      '/rooms/test-room/tex/grain.webp',
      '/rooms/test-room/tex/wall.webp',
    ]);
    expect(piece(room, 'wall').material.map).not.toBeNull();
    expect(warnings).toHaveLength(1);
    expect(room.codec()).toBe('webp');
  });

  it('starts no KTX2 loader when the address asks for WebP, and lets go of the room without one', async () => {
    const room = await load('?tex=webp').room;
    await room.settled;
    expect(ktx.asked).toEqual([]);
    expect(webp.asked).toContain('/rooms/test-room/tex/wall.webp');
    expect(() => {
      room.dispose();
    }).not.toThrow();
  });
});

describe('a room that cannot be drawn says so, so the page draws the plain shelf', () => {
  it('when the network fails', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(load().room).rejects.toThrow('the GLB did not load (Failed to fetch)');
  });

  it('when the file is not there', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('no', { status: 404 })));
    await expect(load().room).rejects.toThrow('the GLB did not load (HTTP 404)');
  });

  it('when the connection drops halfway', async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError('network error'));
      },
    });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));
    await expect(load().room).rejects.toThrow('network error');
  });

  it('when the file is broken', async () => {
    serve(new Uint8Array(200));
    await expect(load().room).rejects.toThrow('the GLB did not parse');
  });

  it('when it does not say where the camera opens', async () => {
    serve(
      glb(
        [],
        DATA.filter(({ name }) => name !== 'view_open'),
      ),
    );
    await expect(load().room).rejects.toThrow('view_open');
  });
});

describe('a room whose pictures did not come', () => {
  /** A room of eight textures, `count` of them arriving, each as WebP after its KTX2 failed. */
  const only = (count: number): Loading => {
    ktx.answer = () => Promise.reject(new Error('Failed to fetch'));
    let through = 0;
    webp.arrives = () => (through += 1) <= count;
    serve(
      glb(
        Array.from({ length: 4 }, (_, i) => ({
          name: `piece_${String(i)}`,
          mesh: 0,
          extras: { albedo: `tex/${String(i)}.webp`, lightmap: `light/${String(i)}.webp` },
        })),
      ),
    );
    return load();
  };

  it.each([0, 3])('is a failed room when %i of 8 are on it', async (count) => {
    const room = await only(count).room;
    await expect(room.settled).rejects.toThrow(`only ${String(count)} of its 8 textures loaded`);
  });

  it('is a room when half of them are', async () => {
    const room = await only(4).room;
    await expect(room.settled).resolves.toBeUndefined();
  });

  it('counts what is on it at the end: every KTX2 file replaced by its WebP is no loss', async () => {
    const room = await only(8).room;
    await expect(room.settled).resolves.toBeUndefined();
  });
});

describe('a browser that hands the file over whole', () => {
  it('still reads it', async () => {
    const bytes = glb();
    vi.stubGlobal('fetch', () =>
      Promise.resolve({
        ok: true,
        headers: new Headers(),
        body: null,
        arrayBuffer: () => Promise.resolve(bytes.buffer),
      }),
    );
    expect((await load().room).data.view.span).toBe(6);
  });
});

describe('a room the page lets go of', () => {
  it('leaves the scene and frees its shapes, its materials and its pictures', async () => {
    const room = await load().room;
    await room.settled;
    const scene = new THREE.Scene();
    scene.add(room.group);
    const wall = piece(room, 'wall');
    const freed: string[] = [];
    const parts = {
      shape: wall.geometry,
      material: wall.material,
      map: wall.material.map,
      light: wall.material.lightMap,
      grain: wall.material.aoMap,
      sheet: piece(room, 'desk').material.map,
      bare: piece(room, 'bare').material,
    };
    for (const [name, part] of Object.entries(parts)) {
      (part as THREE.Texture).addEventListener('dispose', () => freed.push(name));
    }

    room.dispose();

    expect(new Set(freed)).toEqual(new Set(Object.keys(parts)));
    expect(room.group.parent).toBeNull();
    expect(ktx.disposed).toBe(1);
  });

  it('fetches nothing more and warns of nothing, though every KTX2 file still coming then fails', async () => {
    const drop: ((error: Error) => void)[] = [];
    ktx.answer = () => new Promise((_resolve, reject) => drop.push(reject));
    const { room: loading, warnings } = load();
    const room = await loading;

    room.dispose();
    for (const reject of drop) reject(new Error('the KTX2 loader was disposed'));
    await room.settled;

    expect(drop).toHaveLength(6);
    expect(webp.asked).toEqual([]);
    expect(warnings).toEqual([]);
    await expect(room.picture('/room-shares/test-room/', 'lamp.webp')).rejects.toThrow('let go of');
    expect(ktx.asked).toHaveLength(6);
  });

  it('cancels the picture files already asked for', async () => {
    const signals: AbortSignal[] = [];
    const room = await load().room;
    vi.stubGlobal('fetch', (request: Request) => {
      signals.push(request.signal);
      return new Promise(() => undefined);
    });
    // As the KTX2 loader does: three's own file loader, on the manager the page gave it.
    const files = new THREE.FileLoader(ktx.manager as THREE.LoadingManager);
    void files.loadAsync('http://shelf.test/wall.ktx2');
    expect(signals.map((signal) => signal.aborted)).toEqual([false]);

    room.dispose();
    expect(signals.map((signal) => signal.aborted)).toEqual([true]);
  });

  it('asks for no picture when the load ended before its GLB was read', async () => {
    const over = new AbortController();
    const { room } = load('', over.signal);
    over.abort();
    await expect(room).rejects.toThrow();
    expect(ktx.asked).toEqual([]);
  });

  it('stops the GLB’s own download when the load ends', async () => {
    const over = new AbortController();
    let given: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
      given = init?.signal;
      return new Promise(() => undefined);
    });
    void load('', over.signal);
    over.abort();
    expect(given?.aborted).toBe(true);
  });
});
