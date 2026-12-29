// @vitest-environment happy-dom
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type RoomLights, type SharesIndex, mountRoomLights, sharesShader } from './room-switch.ts';
import { mountClickables } from './room-clickables.ts';
import type { RoomSwitch } from './room-switches.ts';

const SWITCHES: readonly RoomSwitch[] = [
  { id: 'desk', label: 'Desk', flames: ['flame_0'], keeps: { lamp: 0.25 } },
  { id: 'stand', label: 'Stand', flames: ['flame_1', 'flame_2'] },
];
const INDEX: SharesIndex = {
  'bake/rug.webp': { rest: 'rug-rest', shares: { desk: 'rug-desk', stand: 'rug-stand' } },
};
const SIDE = 400;

let canvas: HTMLCanvasElement;
let camera: THREE.PerspectiveCamera;
let group: THREE.Group;
let scene: THREE.Scene;
let rug: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
let lamp: THREE.PointLight;
let still: boolean;

function flame(name: string, x: number): THREE.Object3D {
  const node = new THREE.Object3D();
  node.name = name;
  node.position.set(x, 0, 0);
  return node;
}

beforeEach(() => {
  canvas = document.createElement('canvas');
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, SIDE, SIDE);
  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  group = new THREE.Group();
  scene = new THREE.Scene();
  scene.add(group);
  rug = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
  rug.position.y = -4;
  rug.userData['baked'] = 'bake/rug.webp';
  group.add(rug, flame('flame_0', -3), flame('flame_1', 1), flame('flame_2', 3));
  group.updateMatrixWorld(true);
  lamp = new THREE.PointLight(0xffffff, 8);
  still = false;
});

function mount(over: Partial<Parameters<typeof mountRoomLights>[0]> = {}) {
  const loadPicture = vi.fn((_file: string) => Promise.resolve(new THREE.Texture()));
  const warn = vi.fn();
  const other = { light: new THREE.AmbientLight(), full: () => 1 };
  const lights = mountRoomLights({
    switches: SWITCHES,
    group,
    scene,
    camera,
    canvas,
    live: { ambient: other, key: other, fill: other, lamp: { light: lamp, full: () => 8 } },
    loadIndex: () => Promise.resolve(INDEX),
    loadPicture,
    still: () => still,
    warn,
    ...over,
  });
  return { lights, loadPicture, warn, desk: lights.clickables[0]!, stand: lights.clickables[1]! };
}

/** Lets the loads finish: every stand-in here resolves at once, so what is left is promise turns. */
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};
/** Runs frames until every fade is over. */
const run = (lights: RoomLights, from: number): void => {
  for (const at of [0, 400, 800, 1200]) lights.step(from + at);
};
const screen = (x: number, y = 0): [number, number] => {
  const p = new THREE.Vector3(x, y, 0).project(camera);
  return [((p.x + 1) / 2) * SIDE, ((1 - p.y) / 2) * SIDE];
};
/** The rug's shader, as the page's code hands it to three. */
const compiled = () => {
  const shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string } = {
    uniforms: {},
    fragmentShader: THREE.ShaderLib.basic.fragmentShader,
  };
  rug.material.onBeforeCompile(shader as never, undefined as never);
  return shader;
};
const lit = (name: string): unknown => group.getObjectByName(name)?.userData['lit'];

describe('a tap on a flame', () => {
  it('works its switch, whichever flame of a stand it is on', () => {
    const { desk, stand } = mount();
    expect(stand.hit(...screen(1))?.far).toBeCloseTo(Math.hypot(1, 10));
    expect(stand.hit(...screen(3))?.far).toBeCloseTo(Math.hypot(3, 10));
    expect(stand.hit(...screen(-3))).toBeUndefined();
    expect(desk.hit(...screen(-3))).toBeDefined();
  });

  it('where the marker shows works the light it names, with another close in front', () => {
    group.getObjectByName('flame_0')!.position.set(0, 0, 0);
    group.getObjectByName('flame_1')!.position.set(0, -0.38, 2);
    group.updateMatrixWorld(true);
    const { lights } = mount();
    const list = mountClickables({
      canvas,
      project: (p) => new THREE.Vector3(...p).project(camera).toArray(),
      eye: () => [0, 0, 10],
      target: () => [0, 0, 0],
      lookAt: vi.fn(),
      free: () => true,
      still: () => true,
    });
    lights.clickables.forEach(list.add);
    list.tap(...screen(0));
    expect(lights.clickables.map(({ pressed }) => pressed?.())).toEqual([false, true]);
  });

  it('does nothing through a wall', () => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    wall.position.set(-1.5, 0, 5);
    group.add(wall);
    group.updateMatrixWorld(true);
    const { desk, stand } = mount();
    expect(desk.hit(...screen(-3))).toBeUndefined();
    expect(stand.hit(...screen(1))).toBeDefined();
  });

  it('reaches a light past what is not drawn, and past a live thing of the room', () => {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    door.position.set(-1.5, 0, 5);
    door.visible = false; // gone with its wall, for a visitor outside it
    const globe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    globe.position.set(0.5, 0, 5);
    globe.name = 'globe_live';
    group.add(door, globe);
    group.updateMatrixWorld(true);
    const { desk, stand } = mount();
    expect(desk.hit(...screen(-3))).toBeDefined();
    expect(stand.hit(...screen(1))).toBeDefined();
  });

  it('does nothing for a light behind the visitor', () => {
    group.getObjectByName('flame_0')!.position.set(-3, 0, 20);
    group.updateMatrixWorld(true);
    // Where the projection puts it: mirrored, on a part of the screen that shows something else.
    const p = new THREE.Vector3(-3, 0, 20).project(camera);
    const at = [((p.x + 1) / 2) * SIDE, ((1 - p.y) / 2) * SIDE] as const;
    expect(at[0]).toBeGreaterThan(0);
    expect(at[0]).toBeLessThan(SIDE);
    expect(mount().desk.hit(...at)).toBeUndefined();
  });

  it('works by the candle when something hides its flame', () => {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.2), new THREE.MeshBasicMaterial());
    beam.position.set(-1.5, 0.05, 5);
    group.add(beam);
    group.updateMatrixWorld(true);
    expect(mount().desk.hit(...screen(-3, -0.2))).toBeDefined();
  });

  it('passes by a light out of sight to the next one within reach', () => {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 9), new THREE.MeshBasicMaterial());
    wall.position.set(0, 0, 1);
    group.add(wall);
    group.updateMatrixWorld(true);
    const spots = [
      { foot: [0, 2, 0], tip: [0, 3, 0], radius: 60 },
      { foot: [0.8, 2, 0], tip: [0.8, 3, 0], radius: 60 },
    ] as const;
    const [entry] = mount({ switches: [{ id: 's', label: 'S', flames: [], spots }] }).lights
      .clickables;
    expect(entry?.hit(...screen(0.1, 2.5))).toBeDefined();
  });

  it('can be on a place with no flame', () => {
    const shade: RoomSwitch = {
      id: 'shade',
      label: 'Shade',
      flames: [],
      spots: [{ foot: [0, 2, 0], tip: [0, 3, 0], radius: 40 }],
    };
    const [entry] = mount({ switches: [shade] }).lights.clickables;
    expect(entry?.hit(...screen(0.5, 2.5))).toBeDefined();
    expect(entry?.hit(...screen(0, -2))).toBeUndefined();
  });
});

describe('a big thing', () => {
  it('is not hidden by its own surface, as far in front as it says', () => {
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    shade.position.set(0, 2.5, 1);
    group.add(shade);
    group.updateMatrixWorld(true);
    const spot = { foot: [0, 2, 0], tip: [0, 3, 0] } as const;
    const seen = (depth: object): unknown =>
      mount({
        switches: [{ id: 's', label: 'S', flames: [], spots: [{ ...spot, ...depth }] }],
      }).lights.clickables[0]?.hit(...screen(0, 2.5));
    expect(seen({})).toBeUndefined();
    expect(seen({ depth: 1.5 })).toBeDefined();
  });
});

describe('a switch', () => {
  it('fetches nothing until the first use, and then each picture once', async () => {
    const loadIndex = vi.fn(() => Promise.resolve(INDEX));
    const { lights, desk, stand, loadPicture } = mount({ loadIndex });
    run(lights, 0);
    expect(loadIndex).not.toHaveBeenCalled();
    desk.act();
    await settle();
    stand.act();
    desk.act();
    await settle();
    expect(loadIndex).toHaveBeenCalledOnce();
    expect(loadPicture.mock.calls.flat().sort()).toEqual(['rug-desk', 'rug-rest', 'rug-stand']);
  });

  it('fetches its pictures as soon as somebody is about to use it, and changes nothing yet', async () => {
    const { lights, desk, loadPicture } = mount();
    desk.near?.();
    await settle();
    run(lights, 0);
    expect(loadPicture).toHaveBeenCalledTimes(3);
    expect(desk.pressed?.()).toBe(true);
    expect(lamp.intensity).toBe(8);
  });

  it('puts its own flames out and dims the live lamp by its share, and brings both back', async () => {
    const { lights, desk } = mount();
    desk.act();
    await settle();
    run(lights, 0);
    expect(desk.pressed?.()).toBe(false);
    expect([lit('flame_0'), lit('flame_1'), lit('flame_2')]).toEqual([0, 1, 1]);
    expect(lamp.intensity).toBeCloseTo(2);
    desk.act();
    run(lights, 5000);
    expect(desk.pressed?.()).toBe(true);
    expect(lit('flame_0')).toBe(1);
    expect(lamp.intensity).toBeCloseTo(8);
  });

  it('puts every flame of a stand out', async () => {
    const { lights, stand } = mount();
    stand.act();
    await settle();
    run(lights, 0);
    expect([lit('flame_0'), lit('flame_1'), lit('flame_2')]).toEqual([1, 0, 0]);
  });

  it('fades, unless the visitor asked for less motion', async () => {
    const { lights, desk } = mount();
    desk.act();
    await settle();
    lights.step(0);
    lights.step(350);
    expect(lamp.intensity).toBeGreaterThan(2.5);
    expect(lamp.intensity).toBeLessThan(7.5);
    still = true;
    lights.step(366);
    expect(lamp.intensity).toBeCloseTo(2);
  });

  it('puts the flame out and leaves the room lit when a picture does not load', async () => {
    const { lights, desk, warn } = mount({
      loadPicture: (file) =>
        file === 'rug-desk'
          ? Promise.reject(new Error('404'))
          : Promise.resolve(new THREE.Texture()),
    });
    desk.act();
    await settle();
    run(lights, 0);
    expect(warn).toHaveBeenCalledOnce();
    expect(lit('flame_0')).toBe(0);
    expect(lamp.intensity).toBe(8);
  });
});

describe('a slow or missing picture', () => {
  /** Two sheets, of which the vault's own pictures come when the test says. */
  const twoSheets = () => {
    const vault = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    vault.userData['baked'] = 'bake/vault.webp';
    group.add(vault);
    let come = (_texture: THREE.Texture): void => {};
    let fail = (_error: unknown): void => {};
    const late = new Promise<THREE.Texture>((resolve, reject) => {
      come = resolve;
      fail = reject;
    });
    const made = mount({
      loadIndex: () =>
        Promise.resolve({ ...INDEX, 'bake/vault.webp': { rest: 'vault-rest', shares: {} } }),
      loadPicture: (file) => (file === 'vault-rest' ? late : Promise.resolve(new THREE.Texture())),
    });
    const here = (sheet: string) => made.lights.sheet(`bake/${sheet}.webp`)?.here.value;
    return { ...made, come: () => come(new THREE.Texture()), fail, here };
  };

  it('holds the room for a second and a half at most, and then fades its own sheet in', async () => {
    const { lights, desk, come, here } = twoSheets();
    desk.act();
    lights.step(0);
    await settle();
    lights.step(1400);
    expect(lamp.intensity).toBe(8);
    run(lights, 1600);
    expect(lamp.intensity).toBeCloseTo(2);
    expect([here('rug'), here('vault')]).toEqual([1, 0]);
    come();
    await settle();
    lights.step(3000);
    lights.step(3350);
    expect(here('vault')).toBeGreaterThan(0.1);
    expect(here('vault')).toBeLessThan(0.9);
    lights.step(4000);
    expect(here('vault')).toBe(1);
  });

  it('leaves its own sheet as it was baked, says so once, and holds back no other', async () => {
    const { lights, desk, fail, here, warn } = twoSheets();
    desk.act();
    fail(new Event('error')); // what a browser gives for a picture, and it says nothing of its own
    await settle();
    run(lights, 0);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain('vault-rest');
    expect([here('rug'), here('vault')]).toEqual([1, 0]);
    expect(lamp.intensity).toBeCloseTo(2);
  });

  it('frees a picture that comes after the room has gone', async () => {
    const texture = new THREE.Texture();
    const freed = vi.spyOn(texture, 'dispose');
    const { lights, desk } = mount({ loadPicture: () => Promise.resolve(texture) });
    desk.act();
    lights.dispose();
    await settle();
    expect(freed).toHaveBeenCalled();
  });
});

describe('the night light', () => {
  const night = { colour: 0x8899ff, intensity: 0.5 };
  const switches: readonly RoomSwitch[] = [
    { id: 'desk', label: 'Desk', flames: ['flame_0'], keeps: { ambient: 0.1 } },
    { id: 'stand', label: 'Stand', flames: ['flame_1', 'flame_2'], keeps: { ambient: 0.98 } },
  ];
  const onBooks = () => scene.children.find((c) => c instanceof THREE.AmbientLight);

  it('comes up on the books and the sheets alike as the big light fades', async () => {
    const { lights, desk } = mount({ night, switches });
    const onSheets = compiled().uniforms['uNight'];
    const share = () => [onBooks()!.intensity / night.intensity, onSheets?.value as number];
    desk.act();
    await settle();
    lights.step(0);
    expect(share()).toEqual([0, 0]);
    lights.step(350);
    for (const up of share()) expect(up).toBeCloseTo(0.5);
    run(lights, 400);
    expect(share()).toEqual([1, 1]);
    desk.act();
    run(lights, 5000);
    expect(share()).toEqual([0, 0]);
    lights.dispose();
    expect(onBooks()).toBeUndefined();
  });

  it('is on the layer a held book is drawn on, like the room’s other lights', () => {
    mount({ night });
    expect(onBooks()?.layers.isEnabled(1)).toBe(true);
  });

  it('takes its picture and its scale from the index', async () => {
    const index: SharesIndex = {
      'bake/rug.webp': { rest: 'r', shares: {}, night: { picture: 'n', scale: 3 } },
    };
    const pictures = { n: new THREE.Texture(), r: new THREE.Texture() };
    const { lights, desk } = mount({
      night,
      loadIndex: () => Promise.resolve(index),
      loadPicture: (file) => Promise.resolve(pictures[file as 'n' | 'r']),
    });
    const { uniforms } = compiled();
    desk.act();
    await settle();
    lights.step(0);
    expect(uniforms['uNightShare']?.value).toBe(pictures.n);
    expect(uniforms['uRest']?.value).toBe(pictures.r);
    expect(uniforms['uNightScale']?.value).toBe(3);
  });
});

describe('the index', () => {
  const use = async (index: SharesIndex) => {
    const made = mount({ loadIndex: () => Promise.resolve(index) });
    made.desk.act();
    await settle();
    run(made.lights, 0);
    return made;
  };

  it('may leave out a switch that gives a sheet nothing', async () => {
    const { warn, loadPicture } = await use({
      'bake/rug.webp': { rest: 'r', shares: { desk: 'd' } },
    });
    expect(warn).not.toHaveBeenCalled();
    expect(loadPicture).toHaveBeenCalledTimes(2);
    expect(lamp.intensity).toBeCloseTo(2);
  });

  it.each([
    ['a sheet it does not name', {}],
    [
      'a share for a switch the room has not',
      { 'bake/rug.webp': { rest: 'r', shares: { x: 'x' } } },
    ],
  ])('leaves the room lit, and says so, on %s', async (_what, index) => {
    const { warn } = await use(index);
    expect(warn).toHaveBeenCalledOnce();
    expect(lamp.intensity).toBe(8);
  });

  it('names a piece by its light sheet, ahead of its colour', () => {
    rug.userData['lightmap'] = 'light/rug.webp';
    const { lights } = mount();
    expect(lights.sheet('light/rug.webp')).toBeDefined();
    expect(lights.sheet('bake/rug.webp')).toBeUndefined();
  });
});

describe('the shader', () => {
  it('finds both places three compiles it into', () => {
    const { lights } = mount();
    const shader = compiled();
    const { declare, apply } = sharesShader(SWITCHES.length, 'map');
    expect(shader.fragmentShader).toContain(declare);
    expect(shader.fragmentShader).toContain(apply);
    lights.dispose();
  });

  it('gives a mesh of its own the same switches, with each share in the switch’s place', () => {
    const { lights } = mount();
    const [rest, stand, picture] = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()];
    const material = new THREE.MeshBasicMaterial();
    const night = { picture, scale: 3 };
    lights.dress(material, 'lightMap', { rest, shares: { stand }, night });
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '',
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain(sharesShader(SWITCHES.length, 'lightMap').apply);
    expect(shader.uniforms['uOut']).toBe(lights.outs);
    expect(shader.uniforms['uAnyOut']).toBe(lights.anyOut);
    expect(shader.uniforms['uRest']?.value).toBe(rest);
    expect(shader.uniforms['uShare1']?.value).toBe(stand);
    expect(shader.uniforms['uNightShare']?.value).toBe(picture);
    expect(shader.uniforms['uNightScale']?.value).toBe(3);
    expect(shader.uniforms['uHere']?.value).toBe(1); // its pictures are here from the start
    expect(shader.uniforms['uShare0']?.value).not.toBe(stand); // a switch with no picture gives nothing
    lights.dispose();
  });

  it('dresses a mesh in a room that has no night light', () => {
    const { lights } = mount();
    const material = new THREE.MeshBasicMaterial();
    lights.dress(material, 'lightMap', { rest: new THREE.Texture(), shares: {} });
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '',
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms['uNightScale']?.value).toBe(0);
    lights.dispose();
  });
});
