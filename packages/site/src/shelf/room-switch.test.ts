// @vitest-environment happy-dom
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type RoomLights, type SharesIndex, mountRoomLights, sharesShader } from './room-switch.ts';
import type { RoomSwitch } from './room-switches.ts';

const SWITCHES: readonly RoomSwitch[] = [
  { id: 'desk', label: 'Desk', flames: ['flame_0'], keeps: { lamp: 0.25 } },
  { id: 'stand', label: 'Stand', flames: ['flame_1', 'flame_2'] },
];
const INDEX: SharesIndex = {
  'bake/rug.webp': { rest: 'rug-rest', desk: 'rug-desk', stand: 'rug-stand' },
};
const SIDE = 400;

let canvas: HTMLCanvasElement;
let camera: THREE.PerspectiveCamera;
let group: THREE.Group;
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

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
/** Runs frames until every fade is over. */
const run = (lights: RoomLights, from: number): void => {
  for (const at of [0, 400, 800, 1200]) lights.step(from + at);
};
const screen = (x: number, y = 0): [number, number] => {
  const p = new THREE.Vector3(x, y, 0).project(camera);
  return [((p.x + 1) / 2) * SIDE, ((1 - p.y) / 2) * SIDE];
};
const lit = (name: string): unknown => group.getObjectByName(name)?.userData['lit'];

describe('a tap on a flame', () => {
  it('works its switch, whichever flame of a stand it is on', () => {
    const { desk, stand } = mount();
    expect(stand.hit(...screen(1))).toBeCloseTo(Math.hypot(1, 10));
    expect(stand.hit(...screen(3))).toBeCloseTo(Math.hypot(3, 10));
    expect(stand.hit(...screen(-3))).toBeUndefined();
    expect(desk.hit(...screen(-3))).toBeDefined();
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

describe('the shader', () => {
  it('finds both places three compiles it into', () => {
    const { lights } = mount();
    const shader = {
      uniforms: {},
      vertexShader: '',
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    rug.material.onBeforeCompile(shader as never, undefined as never);
    const { declare, apply } = sharesShader(SWITCHES.length);
    expect(shader.fragmentShader).toContain(declare);
    expect(shader.fragmentShader).toContain(apply);
    lights.dispose();
  });
});
