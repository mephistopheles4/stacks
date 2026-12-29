// @vitest-environment happy-dom
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
  ROOM_GLOBES,
  type Ball,
  type RoomGlobe,
  globeFolder,
  loadGlobe,
  mountRoomGlobe,
  takeOut,
} from './room-globe.ts';
import type { RoomLights, SharesIndex } from './room-switch.ts';

const SIZE = 400;
const MIDDLE = SIZE / 2;
const SHARES = {
  rest: new THREE.Texture(),
  shares: { desk: new THREE.Texture() },
  night: { picture: new THREE.Texture(), scale: 3 },
};

let canvas: HTMLCanvasElement;
let camera: THREE.PerspectiveCamera;
let room: THREE.Group;
let globe: RoomGlobe;
let dress: ReturnType<typeof vi.fn<RoomLights['dress']>>;
let isFree: boolean;
let isStill: boolean;
let now: number;
/** What the room's camera would hear: every press and move that reaches the canvas. */
let heard: string[];

/** The ball and a ring round it, merged in one mesh as the bake leaves them. */
function sheet(): THREE.Mesh {
  const ball = new THREE.SphereGeometry(1, 32, 16);
  const ring = new THREE.TorusGeometry(1.2, 0.05, 8, 32);
  const positions = [ball, ring].flatMap((g) => [...g.getAttribute('position').array]);
  const shift = ball.getAttribute('position').count;
  const index = [...ball.getIndex()!.array, ...[...ring.getIndex()!.array].map((i) => i + shift)];
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setIndex(index);
  const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial());
  mesh.name = 'room_scans';
  return mesh;
}

const send = (type: string, x: number, pointerId = 1, y = MIDDLE): void => {
  const isPrimary = pointerId === 1;
  const event = { bubbles: true, clientX: x, clientY: y, pointerId, isPrimary, button: 0 };
  canvas.dispatchEvent(new PointerEvent(type, { ...event, pointerType: 'touch' }));
};

/** A drag of 40 px to the right in 100 ms, let go while it still moves. */
function drag(from: number, y = MIDDLE): void {
  send('pointerdown', from, 1, y);
  for (let i = 1; i <= 10; i += 1) {
    now += 10;
    send('pointermove', from + 4 * i, 1, y);
  }
  send('pointerup', from + 40, 1, y);
}

function mount(shares: Parameters<typeof mountRoomGlobe>[1]['shares']): RoomGlobe {
  return mountRoomGlobe(
    {
      group: room,
      scene: room,
      sheet: 'room_scans',
      lights: { dress },
      camera,
      canvas,
      free: () => isFree,
      still: () => isStill,
    },
    {
      ball: { centre: [0, 0, 0], radius: 1, axis: [0, 1, 0], zero: [0, 0, 1], stored: 0.4 },
      colour: new THREE.Texture(),
      light: new THREE.Texture(),
      shares,
    },
  );
}

beforeEach(() => {
  now = 1000;
  isFree = true;
  isStill = false;
  heard = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  document.body.replaceChildren();
  const page = document.createElement('div');
  canvas = document.createElement('canvas');
  page.append(canvas);
  document.body.append(page);
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, SIZE, SIZE);
  canvas.setPointerCapture = vi.fn();
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
    canvas.addEventListener(type, (event) => {
      heard.push(`${type} ${String((event as PointerEvent).pointerId)}`);
    });
  }
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 6);
  camera.updateMatrixWorld();
  room = new THREE.Group();
  room.add(sheet());
  dress = vi.fn<RoomLights['dress']>();
  globe = mount(SHARES);
  room.updateMatrixWorld(true);
});

describe('the baked ball', () => {
  it('leaves the room’s mesh, and the ring round it stays', () => {
    const mesh = sheet();
    const all = mesh.geometry.getIndex()!.count / 3;
    const ball = new THREE.SphereGeometry(1, 32, 16).getIndex()!.count / 3;
    expect(takeOut(mesh, new THREE.Vector3(), 1)).toBe(ball);
    expect(mesh.geometry.getIndex()!.count / 3).toBe(all - ball);
  });
});

describe('the light on the globe', () => {
  it('follows the room’s switches from pictures laid out like its still light', () => {
    const ball = room.getObjectByName('globe_live') as THREE.Mesh;
    expect(dress).toHaveBeenCalledExactlyOnceWith(ball.material, 'lightMap', SHARES);
  });

  it('lets go of those pictures with the globe', () => {
    const freed: string[] = [];
    SHARES.rest.addEventListener('dispose', () => freed.push('rest'));
    SHARES.shares.desk.addEventListener('dispose', () => freed.push('desk'));
    SHARES.night.picture.addEventListener('dispose', () => freed.push('night'));
    globe.dispose?.();
    expect(freed).toEqual(['rest', 'desk', 'night']);
  });

  it('lets go of them in a room that has no night light', () => {
    globe.dispose?.();
    room.clear();
    room.add(sheet());
    const rest = new THREE.Texture();
    const freed = vi.fn();
    rest.addEventListener('dispose', freed);
    mount({ rest, shares: {} }).dispose?.();
    expect(freed).toHaveBeenCalledOnce();
  });
});

describe('the globe’s pictures', () => {
  it.each([true, false])(
    'wrap round the ball in true colours, with a night light: %s',
    async (night) => {
      vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
      const come: THREE.Texture[] = [];
      const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(() => {
        const texture = new THREE.Texture<HTMLImageElement>();
        come.push(texture);
        return Promise.resolve(texture);
      });
      const { shares } = await loadGlobe('/g/', { shares: ['a'], night });
      load.mockRestore();
      vi.unstubAllGlobals();
      expect(shares.night !== undefined).toBe(night);
      expect(come).toHaveLength(night ? 5 : 4);
      // a spin slides the picture along its width: one that did not wrap would smear
      for (const { wrapS, colorSpace } of come) {
        expect([wrapS, colorSpace]).toEqual([THREE.RepeatWrapping, THREE.SRGBColorSpace]);
      }
    },
  );

  it('come back as what each switch gives, what stays, and the night light at its own strength', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ night: 3 }) }),
    );
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation((url) => {
      const texture = new THREE.Texture<HTMLImageElement>();
      texture.name = url;
      return Promise.resolve(texture);
    });
    const { colour, light, shares } = await loadGlobe('/g/', { shares: ['a', 'b'], night: true });
    load.mockRestore();
    vi.unstubAllGlobals();
    expect([colour.name, light.name]).toEqual(['/g/colour.webp', '/g/light.webp']);
    expect(shares).toMatchObject({
      rest: { name: '/g/light-rest.webp' },
      shares: { a: { name: '/g/light-a.webp' }, b: { name: '/g/light-b.webp' } },
      night: { picture: { name: '/g/light-night.webp' }, scale: 3 },
    });
  });
});

describe('a picture of the globe that does not load', () => {
  it('is named, for a browser says nothing of its own', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    const nothing = new Event('error') as unknown as Error;
    const load = vi
      .spyOn(THREE.TextureLoader.prototype, 'loadAsync')
      .mockImplementation((url) =>
        url.includes('light-tall') ? Promise.reject(nothing) : Promise.resolve(new THREE.Texture()),
      );
    await expect(loadGlobe('/globe/', { shares: ['desk', 'tall'], night: false })).rejects.toThrow(
      'light-tall.webp',
    );
    load.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe.each(Object.entries(ROOM_GLOBES))('the globe of the %s', (room, entry) => {
  const served = (path: string): string => `${import.meta.dirname}/../../public${path}`;
  const json = (path: string): unknown => JSON.parse(readFileSync(served(path), 'utf8'));

  it('has a picture for each light that falls on its sheet, and for no other', () => {
    const { sheet, shares, night } = entry!;
    // the room's own file says which sheet the named mesh is drawn from
    const folder = served(`/rooms/${room}/`);
    const glb = readFileSync(folder + readdirSync(folder).find((file) => file.endsWith('.glb'))!);
    const { nodes } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))) as {
      nodes: { name?: string; extras?: { lightmap?: string; baked?: string } }[];
    };
    const extras = nodes.find(({ name }) => name === sheet)?.extras;
    const drawn = extras?.lightmap ?? extras?.baked;
    const sheets = Object.entries(json(`/room-lights/${room}/index.json`) as SharesIndex);
    const files = sheets.find(([path]) => path === drawn)![1];
    expect([...shares].sort()).toEqual(Object.keys(files.shares).sort());
    expect(night).toBe(files.night !== undefined);
    expect((json(`${globeFolder(room)}ball.json`) as Ball).night).toBe(files.night?.scale);
    const pictures = ['colour', 'light', 'light-rest', ...shares.map((id) => `light-${id}`)];
    if (night) pictures.push('light-night');
    for (const picture of pictures)
      expect(existsSync(served(`${globeFolder(room)}${picture}.webp`)), picture).toBe(true);
  });
});

describe('a press on the globe', () => {
  it('turns it the way the hand goes, lets it spin on, and never reaches the room', () => {
    drag(MIDDLE);
    const at = globe.angle();
    expect(at).toBeGreaterThan(0);
    now += 1000;
    expect(globe.angle()).toBeGreaterThan(at);
    expect(heard).toEqual([]);
  });

  it('spins it when it is only a click', () => {
    send('pointerdown', MIDDLE);
    send('pointerup', MIDDLE);
    now += 1000;
    expect(globe.angle()).toBeGreaterThan(1);
  });

  it('never slows a spinning globe for a click, even one whose finger trembles', () => {
    drag(MIDDLE);
    now += 500;
    const speed = (): number => {
      const at = globe.angle();
      now += 1;
      return (globe.angle() - at) * 1000;
    };
    const before = speed();
    send('pointerdown', MIDDLE);
    now += 40;
    send('pointermove', MIDDLE - 3);
    now += 40;
    expect(speed()).toBeGreaterThan(before * 0.9);
    send('pointerup', MIDDLE - 3);
    expect(speed()).toBeGreaterThan(before);
  });

  it('follows the hand and stops with it for a visitor who asks for less motion', () => {
    isStill = true;
    drag(MIDDLE);
    const at = globe.angle();
    expect(at).toBeGreaterThan(0);
    now += 1000;
    expect(globe.angle()).toBe(at);
  });

  it('does not spin it when the browser takes the press away', () => {
    send('pointerdown', MIDDLE);
    send('pointercancel', MIDDLE);
    now += 1000;
    expect(globe.angle()).toBe(0);
    send('pointerdown', MIDDLE);
    for (let i = 1; i <= 10; i += 1) {
      now += 10;
      send('pointermove', MIDDLE + 4 * i);
    }
    send('pointercancel', MIDDLE + 40);
    const at = globe.angle();
    now += 1000;
    expect(globe.angle()).toBe(at);
  });

  it('moves the picture with the hand: a turn to the right slides it left along its width', () => {
    const { material } = room.getObjectByName('globe_live') as THREE.Mesh;
    const picture = (material as THREE.MeshBasicMaterial).map;
    drag(MIDDLE);
    globe.step?.(now);
    expect(globe.angle()).toBeGreaterThan(0);
    expect(picture?.offset.x).toBeCloseTo(-globe.angle() / (2 * Math.PI));
  });

  it('gives the first finger back to the room when a second comes down, for a pinch', () => {
    send('pointerdown', MIDDLE);
    send('pointerdown', MIDDLE + 90, 2);
    send('pointermove', MIDDLE - 10);
    send('pointerup', MIDDLE - 10);
    expect(heard).toEqual(['pointerdown 1', 'pointerdown 2', 'pointermove 1', 'pointerup 1']);
    expect(globe.angle()).toBe(0);
  });
});

describe('a press that is the room’s', () => {
  const reaches = (from: number, y?: number): void => {
    drag(from, y);
    expect(heard).toContain('pointerdown 1');
    expect(globe.angle()).toBe(0);
  };

  it('is one beside the globe', () => {
    reaches(10, 10);
  });

  it('is one on a thing that stands in front of it', () => {
    const book = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), new THREE.MeshBasicMaterial());
    book.position.z = 2;
    room.add(book);
    room.updateMatrixWorld(true);
    reaches(MIDDLE);
  });

  it.each([
    ['the right button', { button: 2 }],
    ['Shift, which pans', { shiftKey: true }],
    ['Ctrl, which pans', { ctrlKey: true }],
    ['Cmd, which pans', { metaKey: true }],
    ['a second finger, with the first beside the globe', { isPrimary: false, pointerId: 2 }],
  ])('is one with %s', (_what, how) => {
    const at = { bubbles: true, clientX: MIDDLE, clientY: MIDDLE, isPrimary: true, pointerId: 1 };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { ...at, button: 0, ...how }));
    expect(heard).toHaveLength(1);
  });

  it('is one on a button of the page that lies over the globe, and the button hears it', () => {
    const button = document.createElement('button');
    canvas.parentElement?.append(button);
    const pressed = vi.fn();
    button.addEventListener('pointerdown', pressed);
    const at = { clientX: MIDDLE, clientY: MIDDLE, isPrimary: true, pointerId: 1, button: 0 };
    button.dispatchEvent(new PointerEvent('pointerdown', { ...at, bubbles: true }));
    expect(pressed).toHaveBeenCalledOnce();
  });

  it('is any press while a book is in the hand', () => {
    isFree = false;
    reaches(MIDDLE);
  });

  it('is any press once the globe is gone', () => {
    globe.dispose?.();
    reaches(MIDDLE);
  });
});
