import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { until } from '../../../../gates/test-kit.ts';
import { FOV } from './framing.ts';
import { DEFAULT_ROOM_ID, ROOMS } from './room-mode.ts';
import { DEFAULT_SETTINGS } from './shelf-settings.ts';

/**
 * A mount that throws halfway lets go of what it made.
 *
 * `mountShelf` runs in node here with one stand-in — the renderer, since there
 * is no WebGL — and everything else real: the scene, the woodwork, the orbit
 * controls and the picker. A `ResizeObserver` that throws on construction
 * stops it late, after every listener but its own is on the canvas, so the
 * canvas's own listener count says whether anything was left behind. What this
 * cannot see is GPU memory; the renderer's `dispose` being called is the part
 * of that the page owns.
 */

const three = vi.hoisted(() => ({
  renderers: [] as { disposed: boolean }[],
  cameras: [] as {
    fov: number;
    far: number;
    near: number;
    position: { set(...at: number[]): void };
  }[],
  fogs: [] as { near: number; far: number }[],
  refuse: false,
}));

/** What a mount's room load is handed, when a test stages one (#637). */
const staged = vi.hoisted(() => ({ room: undefined as (() => unknown) | undefined }));

vi.mock('./room-assets.ts', () => ({
  roomAssets: () => ({ prepare: () => Promise.resolve(staged.room?.()) }),
}));

/** The folders a globe's pictures were asked for from. They never arrive. */
const globes = vi.hoisted(() => ({
  asked: [] as string[],
  entry: undefined as unknown,
  /** What `loadGlobe` answers with: nothing yet, unless a test says otherwise. */
  found: undefined as Promise<unknown> | undefined,
  lights: undefined as unknown,
  sheet: undefined as string | undefined,
}));

vi.mock('./room-globe.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./room-globe.ts')>()),
  loadGlobe: (folder: string, entry: unknown) => {
    globes.asked.push(folder);
    globes.entry = entry;
    return globes.found ?? new Promise(() => {});
  },
  mountRoomGlobe: ({ lights, sheet }: { lights?: unknown; sheet: string }) => {
    globes.lights = lights;
    globes.sheet = sheet;
    return {};
  },
}));

/** The loading screen a room's load is handed. */
const screen = () => ({ update: () => {}, done: () => {} });

/** The room's list of things to click, stood in for: what the scene mounts, and what it lets go. */
const clicks = vi.hoisted(() => ({
  mounted: 0,
  added: 0,
  disposed: 0,
  finder: undefined as unknown,
}));

vi.mock('./room-clickables.ts', () => ({
  mountClickables: ({ finder }: { finder?: unknown }) => {
    clicks.mounted += 1;
    clicks.finder = finder;
    return {
      add: () => (clicks.added += 1),
      tap: () => false,
      turnTo: () => {},
      step: () => {},
      dispose: () => (clicks.disposed += 1),
    };
  },
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();

  class WebGLRenderer {
    readonly domElement: unknown;
    readonly shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false };
    readonly debug: { checkShaderErrors: boolean; onShaderError: unknown } = {
      checkShaderErrors: true,
      onShaderError: null,
    };
    readonly info = { autoReset: true, reset: (): void => {} };
    readonly capabilities = { getMaxAnisotropy: (): number => 1 };
    toneMapping = 0;
    toneMappingExposure = 1;
    disposed = false;

    constructor(parameters: { canvas: unknown }) {
      if (three.refuse) throw new Error('THREE.WebGLRenderer: Error creating WebGL context.');
      this.domElement = parameters.canvas;
      three.renderers.push(this);
    }

    setPixelRatio(): void {}

    // what a mount that goes on to draw its first frame asks of it
    render(): void {}

    setSize(): void {}

    getContext(): undefined {
      return undefined;
    }

    dispose(): void {
      this.disposed = true;
    }
  }

  class PerspectiveCamera extends actual.PerspectiveCamera {
    constructor(...parameters: ConstructorParameters<typeof actual.PerspectiveCamera>) {
      super(...parameters);
      three.cameras.push(this);
    }
  }

  class Fog extends actual.Fog {
    constructor(...parameters: ConstructorParameters<typeof actual.Fog>) {
      super(...parameters);
      three.fogs.push(this);
    }
  }

  return { ...actual, WebGLRenderer, PerspectiveCamera, Fog };
});

const { mountShelf } = await import('./scene.ts');
const { ContextRefused } = await import('./shelf-notice.ts');

/** The error the stand-in `ResizeObserver` throws, late in the mount. */
const LATE = new Error('staged: the mount throws after every other part is made');

interface Listening {
  readonly canvas: HTMLCanvasElement;
  /** Listeners still attached to the canvas, the document it sits in and the window the room's keys use. */
  live(): string[];
}

function listeningCanvas(): Listening {
  const listeners = new Map<string, Set<unknown>>();
  const target = (where: string): object => ({
    addEventListener: (type: string, listener: unknown): void => {
      const key = `${where} ${type}`;
      listeners.set(key, (listeners.get(key) ?? new Set()).add(listener));
    },
    removeEventListener: (type: string, listener: unknown): void => {
      listeners.get(`${where} ${type}`)?.delete(listener);
    },
  });
  const root = target('document');
  // the room's keys listen on the window (#637): record them like the canvas's, in place of the plain stub
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    location: { search: '' },
    ...target('window'),
  });
  const canvas = {
    ...target('canvas'),
    style: {},
    clientWidth: 0,
    clientHeight: 0,
    ownerDocument: root,
    getRootNode: () => root,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
  };
  return {
    canvas: canvas as unknown as HTMLCanvasElement,
    live: () => [...listeners].filter(([, set]) => set.size > 0).map(([key]) => key),
  };
}

beforeEach(() => {
  three.renderers.length = 0;
  three.cameras.length = 0;
  three.fogs.length = 0;
  staged.room = undefined;
  globes.asked.length = 0;
  globes.found = undefined;
  globes.lights = undefined;
  globes.sheet = undefined;
  three.refuse = false;
  // the room's keys listen on the window (#637)
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    location: { search: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  // The painted textures ask for a 2D canvas, and each does without one; an
  // image a loader asks for never arrives.
  const element = (): object => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('document', { createElement: element, createElementNS: element });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor() {
        throw LATE;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a mount that throws', () => {
  it('rethrows the original error', () => {
    const { canvas } = listeningCanvas();
    let thrown: unknown;
    try {
      mountShelf(canvas);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBe(LATE);
  });

  it('disposes the renderer it made', () => {
    const { canvas } = listeningCanvas();
    expect(() => mountShelf(canvas)).toThrow(LATE);

    expect(three.renderers).toHaveLength(1);
    expect(three.renderers[0]?.disposed).toBe(true);
  });

  it('leaves no listener on the canvas: not the controls’, the picker’s or its own', () => {
    // The picker left behind would still answer clicks, for a scene nobody sees.
    const page = listeningCanvas();
    expect(() => mountShelf(page.canvas)).toThrow(LATE);

    expect(page.live()).toEqual([]);
  });
});

describe('a mount that succeeds, and is disposed', () => {
  it('leaves no listener on the canvas: not the controls’, the walk’s or the picker’s', () => {
    // The walk's wheel and pointer listeners (#626) are attached at mount and used to be let go only on a throw.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const page = listeningCanvas();
    const shelf = mountShelf(page.canvas);
    expect(page.live().some((key) => key.endsWith(' wheel'))).toBe(true);
    expect(page.live()).toEqual(
      expect.arrayContaining(['window keydown', 'window keyup', 'window blur']),
    );

    shelf.dispose();

    expect(page.live()).toEqual([]);
  });
});

describe('a mount asked for a room that throws', () => {
  it('starts no room: nothing is fetched, no screen is raised, and no listener is left', () => {
    const fetched: unknown[] = [];
    vi.stubGlobal('fetch', (url: unknown) => {
      fetched.push(url);
      return Promise.reject(new Error('no network here'));
    });
    const raised = vi.fn(screen);
    const page = listeningCanvas();
    expect(() =>
      mountShelf(page.canvas, [], {
        room: { id: DEFAULT_ROOM_ID, entry: ROOMS['reading-corner'], screen: raised },
      }),
    ).toThrow(LATE);

    expect(raised).not.toHaveBeenCalled();
    expect(fetched).toEqual([]);
    expect(page.live()).toEqual([]);
  });
});

describe('a context the browser refused', () => {
  it('is thrown as `ContextRefused`, with three’s error as its cause', () => {
    three.refuse = true;
    const { canvas } = listeningCanvas();
    let thrown: unknown;
    try {
      mountShelf(canvas);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ContextRefused);
    expect((thrown as Error).cause).toBeInstanceOf(Error);
    expect(((thrown as Error).cause as Error).message).toContain('Error creating WebGL context');
  });
});

describe('a room taken down (#637)', () => {
  it('puts the far plane and the fog back after the camera stood 30 units outside it', async () => {
    const THREE = await import('three');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    let drawFrame: (() => void) | undefined;
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
      drawFrame = callback;
      return 0;
    });
    const bounds = { min: [-7.4, 0.5, -0.2] as const, max: [9.4, 10.5, 12.452] as const };
    const seen = { far: 0, near: 0, fogNear: 0, fogFar: 0, outside: 0 };
    const disposed = vi.fn();
    // `ready` reads the lights after the room's orbit is entered: stand the camera outside, draw
    // a frame, and fail, so the room is taken down with the camera still out there
    staged.room = () => ({
      group: new THREE.Group(),
      settled: Promise.resolve(),
      dispose: disposed,
      draws: 0,
      bytes: 0,
      codec: () => '',
      data: {
        view: { position: [0, 0, 0], target: [0, 0, 1] },
        bounds,
        slots: {},
        get lights(): never {
          const camera = three.cameras[0]!;
          camera.position.set(bounds.max[0] + 30, 5, 5);
          drawFrame?.();
          const box = new THREE.Box3(
            new THREE.Vector3(...bounds.min),
            new THREE.Vector3(...bounds.max),
          );
          seen.outside = box.distanceToPoint(camera.position as never);
          Object.assign(seen, {
            far: camera.far,
            fogNear: three.fogs[0]!.near,
            fogFar: three.fogs[0]!.far,
          });
          throw new Error('staged: the room fails after the camera stood outside it');
        },
      },
    });
    const page = listeningCanvas();
    // a fog that reaches far, so that standing outside the room pushes the far plane past 100
    const settings = {
      ...DEFAULT_SETTINGS,
      scene: { ...DEFAULT_SETTINGS.scene, fog: { ...DEFAULT_SETTINGS.scene.fog, far: 20 } },
    };
    const shelf = mountShelf(page.canvas, [], {
      settings,
      room: { id: DEFAULT_ROOM_ID, entry: ROOMS['reading-corner'], screen },
    });
    expect(shelf.room.id).toBe(DEFAULT_ROOM_ID);
    const camera = three.cameras[0]!;
    const fog = three.fogs[0]!;
    const plain = { near: fog.near, far: fog.far };
    expect(camera.far).toBe(100);

    await until(() => {
      expect(disposed).toHaveBeenCalled();
    });

    // outside, the plane and the fog had moved out by the distance outside; taken down, they are back
    expect(seen.outside).toBeGreaterThan(25);
    expect(seen.far).toBeGreaterThan(100);
    expect(seen.fogNear).toBeCloseTo(plain.near + seen.outside, 6);
    expect(seen.fogFar).toBeCloseTo(plain.far + seen.outside, 6);
    expect(camera.far).toBe(100);
    expect({ near: fog.near, far: fog.far }).toEqual(plain);
    shelf.dispose();
  });

  it('takes the wishlist books off the floor stacks when it fails after they were laid (#603)', async () => {
    const THREE = await import('three');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const light = { position: [0, 0, 0], ofHeight: 1, colour: 0xffffff, intensity: 1 };
    const laid = { stacked: 0, parts: 0, inScene: false };
    let group: InstanceType<typeof THREE.Group> | undefined;
    const disposed = vi.fn();
    staged.room = () => ({
      group: new THREE.Group(),
      settled: Promise.resolve(),
      dispose: disposed,
      draws: 0,
      bytes: 0,
      codec: () => '',
      data: {
        view: { position: [0, 3, 9], target: [0, 3, 2], span: 6, height: 4, aspect: 1.5 },
        bounds: { min: [-7, 0.5, -0.2], max: [9, 10, 12] },
        slots: {
          slot_wishlist_0: { position: [-2.9, 0, 2], rotationY: 0, extras: {} },
          // read once the stacks are laid: no slot is a room that fails there
          get slot_abandoned(): undefined {
            if (group === undefined && shelf.stacked > 0) {
              group = shelf.stage.books[0]!.group;
              laid.stacked = shelf.stacked;
              laid.parts = shelf.stage.lookup.size;
              laid.inScene = group.parent === shelf.stage.scene;
            }
            return undefined;
          },
        },
        lights: { ambient: light, key: light, fill: light },
      },
    });
    const book = { id: 'w', title: 'Wanted', status: 'wishlist', tags: [] } as const;
    const shelf = mountShelf(listeningCanvas().canvas, [book], {
      settings: DEFAULT_SETTINGS,
      room: { id: DEFAULT_ROOM_ID, entry: ROOMS['reading-corner'], screen },
    });

    await until(() => {
      expect(disposed).toHaveBeenCalled();
    });

    expect(laid.stacked).toBe(1);
    expect(laid.parts).toBeGreaterThan(0);
    expect(laid.inScene).toBe(true);
    expect(shelf.stacked).toBe(0);
    expect(shelf.stage.books).toHaveLength(0);
    expect(shelf.stage.lookup.size).toBe(0);
    expect(group?.parent).toBeNull();
    shelf.dispose();
  });
});

describe('a room with a lens of its own (ADR-0262)', () => {
  it.each([
    { named: 47, lens: 47 },
    { named: FOV, lens: FOV },
  ])('draws a room that asks for $named degrees through $lens', async ({ named, lens }) => {
    const THREE = await import('three');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const light = { position: [0, 0, 0], ofHeight: 1, colour: 0xffffff, intensity: 1 };
    staged.room = () => ({
      group: new THREE.Group(),
      settled: Promise.resolve(),
      dispose: () => {},
      draws: 0,
      bytes: 0,
      codec: () => '',
      data: {
        view: {
          position: [0, 3, 9],
          target: [0, 3, 2],
          span: 6,
          height: 4,
          aspect: 1.5,
          fov: named,
        },
        bounds: { min: [-7, 0.5, -0.2], max: [9, 10, 12] },
        slots: { slot_abandoned: { position: [6, 0, 2], rotationY: 0, extras: {} } },
        lights: { ambient: light, key: light, fill: light },
      },
    });
    const page = listeningCanvas();
    Object.assign(window, { matchMedia: () => ({ matches: false }) });
    Object.assign(document, { querySelector: () => null, getElementById: () => null });
    const onDressed = vi.fn();
    const shelf = mountShelf(page.canvas, [], {
      settings: DEFAULT_SETTINGS,
      room: { id: DEFAULT_ROOM_ID, entry: ROOMS['reading-corner'], screen, onDressed },
    });
    const camera = three.cameras[0]!;
    expect(camera.fov).toBe(FOV);

    await until(() => {
      expect(onDressed).toHaveBeenCalled();
    });

    expect(camera.fov).toBe(lens);
    shelf.dispose();
  });
});

describe('the lights of a room (STACKS-59)', () => {
  const OLD_HINT = 'Drag to look around · click a book';

  /** Mounts the default room, and gives the hint's line and the shelf once it is dressed. */
  async function dressed() {
    Object.assign(clicks, { mounted: 0, added: 0, disposed: 0, finder: undefined });
    const THREE = await import('three');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const light = { position: [0, 0, 0], ofHeight: 1, colour: 0xffffff, intensity: 1 };
    staged.room = () => ({
      group: new THREE.Group(),
      settled: Promise.resolve(),
      dispose: () => {},
      draws: 0,
      bytes: 0,
      codec: () => '',
      picture: () => Promise.resolve(new THREE.Texture()),
      data: {
        view: { position: [0, 3, 9], target: [0, 3, 2], span: 6, height: 4, aspect: 1.5 },
        bounds: { min: [-7, 0.5, -0.2], max: [9, 10, 12] },
        slots: { slot_abandoned: { position: [6, 0, 2], rotationY: 0, extras: {} } },
        lights: { ambient: light, key: light, fill: light },
      },
    });
    const page = listeningCanvas();
    Object.assign(window, {
      matchMedia: () => ({ matches: false }),
    });
    const hint = { textContent: OLD_HINT };
    const findLight = { id: 'find-light' };
    Object.assign(document, {
      getElementById: (id: string) => (id === 'shelf-hint' ? hint : null),
      querySelector: (selector: string) => (selector === '#find-light' ? findLight : null),
    });
    const onDressed = vi.fn();
    const shelf = mountShelf(page.canvas, [], {
      settings: DEFAULT_SETTINGS,
      room: { id: DEFAULT_ROOM_ID, entry: ROOMS['reading-corner'], screen, onDressed },
    });
    await until(() => {
      expect(onDressed).toHaveBeenCalled();
    });
    return { shelf, hint, findLight };
  }

  it('can be clicked by every visitor, and go with the shelf, the hint too', async () => {
    const { shelf, hint, findLight } = await dressed();
    expect(clicks.mounted).toBe(1);
    expect(clicks.finder).toBe(findLight);
    expect(clicks.added).toBeGreaterThan(0);
    expect(hint.textContent).toBe('Drag to look around · click a book or a light');
    shelf.dispose();
    expect(clicks.disposed).toBe(1);
    expect(hint.textContent).toBe(OLD_HINT);
  });
});

describe('what a visitor is served to take hold of (STACKS-63)', () => {
  /** A mounted room whose textures land when `dress` is called. */
  async function mountRoom(id: keyof typeof ROOMS) {
    const THREE = await import('three');
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    const light = { position: [0, 0, 0], ofHeight: 1, colour: 0xffffff, intensity: 1 };
    let land = (): void => {};
    const settled = new Promise<void>((resolve) => {
      land = resolve;
    });
    const prepared = vi.fn(() => ({
      group: new THREE.Group(),
      settled,
      dispose: () => {},
      draws: 0,
      bytes: 0,
      codec: () => '',
      data: {
        view: { position: [0, 3, 9], target: [0, 3, 2], span: 6, height: 4, aspect: 1.5 },
        bounds: { min: [-7, 0.5, -0.2], max: [9, 10, 12] },
        slots: { slot_abandoned: { position: [6, 0, 2], rotationY: 0, extras: {} } },
        lights: { ambient: light, key: light, fill: light },
      },
    }));
    staged.room = prepared;
    const fetched = vi.fn(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetched);
    const page = listeningCanvas();
    Object.assign(window, { matchMedia: () => ({ matches: false }) });
    Object.assign(document, { querySelector: () => null, getElementById: () => null });
    const onDressed = vi.fn();
    const shelf = mountShelf(page.canvas, [], {
      settings: DEFAULT_SETTINGS,
      room: { id: id as typeof DEFAULT_ROOM_ID, entry: ROOMS[id], screen, onDressed },
    });
    await until(() => {
      expect(prepared).toHaveBeenCalled();
    });
    const dress = async (): Promise<void> => {
      land();
      await until(() => {
        expect(onDressed).toHaveBeenCalled();
      });
    };
    return { shelf, fetched, dress };
  }

  it('asks for the globe’s pictures only once the room is up, and the room does not wait for them', async () => {
    const { shelf, dress } = await mountRoom('scriptorium');
    expect(globes.asked).toEqual([]);
    await dress(); // with the pictures still on their way
    expect(globes.asked).toEqual(['/room-globe/scriptorium/']);
    shelf.dispose();
  });

  it('darkens the globe with the room’s switches', async () => {
    globes.found = Promise.resolve({});
    const { shelf, dress } = await mountRoom('scriptorium');
    await dress();
    expect(globes.entry).toMatchObject({ shares: ['desk', 'stand', 'tall', 'wall'] });
    await until(() => {
      expect(globes.lights).toHaveProperty('dress');
    });
    expect(globes.sheet).toBe('room_scans');
    shelf.dispose();
  });

  it('asks for the reading corner’s own globe, and for no light picture of the room', async () => {
    globes.found = Promise.resolve({});
    const { shelf, fetched, dress } = await mountRoom('reading-corner');
    await dress();
    expect(globes.asked).toEqual(['/room-globe/reading-corner/']);
    await until(() => {
      expect(globes.sheet).toBe('room_globe');
    });
    expect(fetched).not.toHaveBeenCalled();
    shelf.dispose();
  });
});
