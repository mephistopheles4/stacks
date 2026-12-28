import { describe, expect, it } from 'vitest';
import { createSpin, turnUnder } from './globe-spin.ts';

/** Held at `start` and moved by `by` every 10 ms, `steps` times; the time after the last move. */
function flick(spin: ReturnType<typeof createSpin>, start: number, by: number, steps = 10): number {
  spin.hold(start);
  for (let i = 1; i <= steps; i += 1) spin.drag(start + i / 100, by);
  return start + steps / 100;
}

describe('a pushed globe', () => {
  it('stands still until it is pushed', () => {
    const spin = createSpin();
    expect(spin.angle(100)).toBe(0);
    expect(spin.turning(100)).toBe(false);
  });

  it('turns, slows down and stops by itself', () => {
    const spin = createSpin();
    spin.push(10, false);
    const turned = [10, 11, 12].map((t) => spin.angle(t + 1) - spin.angle(t));
    expect(turned[0]).toBeGreaterThan(turned[1]!);
    expect(turned[1]).toBeGreaterThan(turned[2]!);
    expect(spin.turning(12)).toBe(true);
    expect(spin.turning(20)).toBe(false);
    expect(spin.angle(20)).toBe(spin.angle(60));
  });

  it('goes faster, without a jump, when it is pushed again while it turns', () => {
    const spin = createSpin();
    spin.push(0, false);
    const before = spin.angle(1);
    spin.push(1, false);
    expect(spin.angle(1)).toBeCloseTo(before);
    expect(spin.angle(2) - spin.angle(1)).toBeGreaterThan(before);
  });

  it('makes one short turn for a visitor who asks for less motion', () => {
    const spin = createSpin();
    spin.push(0, true);
    expect(spin.angle(60)).toBeGreaterThan(0);
    expect(spin.angle(60)).toBeLessThan(Math.PI / 4);
  });
});

describe('a globe in the hand', () => {
  it('stops when it is taken hold of, and follows the hand', () => {
    const spin = createSpin();
    spin.push(0, false);
    const at = spin.angle(1);
    spin.hold(1);
    expect(spin.angle(3)).toBeCloseTo(at);
    spin.drag(3, -0.5);
    expect(spin.angle(4)).toBeCloseTo(at - 0.5);
  });

  it('spins on the way it was flicked, farther after a harder flick', () => {
    const [soft, hard] = [createSpin(), createSpin()];
    const end = flick(soft, 0, -0.02);
    flick(hard, 0, -0.06);
    const [a, b] = [soft.angle(end), hard.angle(end)];
    soft.release(end, false);
    hard.release(end, false);
    expect(soft.angle(60) - a).toBeLessThan(0);
    expect(hard.angle(60) - b).toBeLessThan(soft.angle(60) - a);
  });

  it('stays where it is put when the hand stops before it lets go', () => {
    const spin = createSpin();
    const end = flick(spin, 0, 0.06);
    const at = spin.angle(end);
    spin.release(end + 0.5, false);
    expect(spin.angle(60)).toBeCloseTo(at);
  });

  it('stays where it is let go for a visitor who asks for less motion', () => {
    const spin = createSpin();
    const end = flick(spin, 0, 0.06);
    const at = spin.angle(end);
    spin.release(end, true);
    expect(spin.angle(60)).toBeCloseTo(at);
  });

  it('goes faster when it is only clicked while it turns, as a push does', () => {
    const [clicked, pushed] = [createSpin(), createSpin()];
    for (const spin of [clicked, pushed]) spin.push(0, false);
    clicked.hold(1);
    clicked.tap(1, false);
    pushed.push(1, false);
    expect(clicked.angle(60)).toBeCloseTo(pushed.angle(60));
  });
});

describe('the place under the hand', () => {
  it('stays there over the middle of the ball', () => {
    expect(Math.sin(turnUnder(0.5))).toBeCloseTo(0.5);
    expect(turnUnder(-0.5)).toBeCloseTo(-turnUnder(0.5));
  });

  it('goes on evenly when the hand leaves the ball', () => {
    const step = (s: number): number => turnUnder(s + 0.1) - turnUnder(s);
    expect(step(0.9)).toBeCloseTo(step(3));
    expect(turnUnder(0.801) - turnUnder(0.799)).toBeLessThan(0.01);
  });
});
