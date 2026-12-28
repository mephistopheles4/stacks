import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addCandleFlames, flicker } from './room-flames.ts';

// a minute of frames at 60 fps
const frames = Array.from({ length: 3600 }, (_, i) => i / 60);

describe('flicker', () => {
  it('moves: the lean, the height and the glow all change over a minute', () => {
    const seen = frames.map((t) => flicker(t, 0));
    const spread = (pick: (f: (typeof seen)[number]) => number): number =>
      Math.max(...seen.map(pick)) - Math.min(...seen.map(pick));
    expect(spread((f) => f.sway)).toBeGreaterThan(0.1);
    expect(spread((f) => f.stretch)).toBeGreaterThan(0.1);
    expect(spread((f) => f.glow)).toBeGreaterThan(0.1);
  });

  it('stays a candle flame: never leans past a fifth of its height or doubles', () => {
    for (const seed of [0, 1, 2]) {
      for (const t of frames) {
        const f = flicker(t, seed);
        expect(Math.abs(f.sway)).toBeLessThan(0.2);
        expect(f.stretch).toBeGreaterThan(0.85);
        expect(f.stretch).toBeLessThan(1.25);
        expect(f.glow).toBeGreaterThan(0.75);
        expect(f.glow).toBeLessThan(1.2);
      }
    }
  });

  it('burns out of step: two candles do not lean together', () => {
    const a = frames.map((t) => flicker(t, 0).sway);
    const b = frames.map((t) => flicker(t, 1).sway);
    const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
    const [ma, mb] = [mean(a), mean(b)];
    const cov = mean(a.map((x, i) => (x - ma) * ((b[i] ?? 0) - mb)));
    const sd = (xs: number[], m: number): number => Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
    expect(Math.abs(cov / (sd(a, ma) * sd(b, mb)))).toBeLessThan(0.8);
  });
});

describe('a flame in the room', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** One candle, and what its flame is drawn with at `seconds`. */
  const candle = (reduced: boolean) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    const node = new THREE.Object3D();
    node.userData = { flame_h: 0.2, seed: 1 };
    addCandleFlames([node]);
    const flame = node.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const drawn = (seconds: number): unknown[] => {
      vi.spyOn(performance, 'now').mockReturnValue(seconds * 1000);
      (flame.onBeforeRender as () => void)();
      return Object.values(flame.material.uniforms).map(({ value }) => value as unknown);
    };
    return { node, drawn, height: () => flame.material.uniforms['uH']?.value as unknown };
  };

  it('goes out with its switch, and comes back at its own height', () => {
    const { node, drawn, height } = candle(false);
    drawn(1);
    expect(height()).toBe(0.2);
    node.userData['lit'] = 0;
    drawn(1);
    expect(height()).toBe(0);
    node.userData['lit'] = 1;
    drawn(1);
    expect(height()).toBe(0.2);
  });

  it('flickers, and stands still for a visitor who asks for less motion', () => {
    const moving = candle(false);
    expect(moving.drawn(1)).not.toEqual(moving.drawn(1.4));
    const still = candle(true);
    expect(still.drawn(1)).toEqual(still.drawn(1.4));
  });
});
