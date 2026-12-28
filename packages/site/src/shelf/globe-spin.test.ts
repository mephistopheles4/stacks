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
  it('stops under a hand that rests on it, stays stopped when it lifts, and follows it', () => {
    const spin = createSpin();
    spin.push(0, false);
    spin.hold(1);
    const at = spin.angle(2);
    expect(spin.angle(3)).toBe(at);
    spin.drag(3, -0.5);
    expect(spin.angle(4)).toBeCloseTo(at - 0.5);
    spin.tap(4, false);
    expect(spin.angle(60)).toBeCloseTo(at - 0.5);
  });

  it('is grabbed at once by a hand that moves while it turns', () => {
    const spin = createSpin();
    spin.push(0, false);
    spin.hold(1);
    const at = spin.angle(1.05);
    spin.drag(1.05, 0);
    expect(spin.angle(1.2)).toBeCloseTo(at);
  });

  it('spins from rest however long the click took', () => {
    const spin = createSpin();
    spin.hold(0);
    spin.tap(2, false);
    expect(spin.angle(60)).toBeGreaterThan(1);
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

  it('can still be spun after a hand that held it and did not turn it', () => {
    const spin = createSpin();
    spin.release(flick(spin, 0, 0), false);
    spin.push(1, false);
    expect(spin.angle(60)).toBeGreaterThan(1);
  });

  it('stays where it is let go for a visitor who asks for less motion', () => {
    const spin = createSpin();
    const end = flick(spin, 0, 0.06);
    const at = spin.angle(end);
    spin.release(end, true);
    expect(spin.angle(60)).toBeCloseTo(at);
  });

  it('never slows for a click while it turns: each one makes it faster, up to its top speed', () => {
    const [clicked, left] = [createSpin(), createSpin()];
    for (const spin of [clicked, left]) spin.push(0, false);
    const speed = (at: number): number => (clicked.angle(at + 0.001) - clicked.angle(at)) / 0.001;
    let last = 0;
    for (const at of [1, 1.5, 2, 2.5, 3]) {
      const before = speed(at);
      clicked.hold(at);
      if (at === 1) {
        // the finger is down for a tenth of a second, and the globe turns as if it were not
        for (const t of [1.02, 1.05, 1.1]) expect(clicked.angle(t)).toBeCloseTo(left.angle(t));
      }
      clicked.tap(at + 0.1, false);
      last = speed(at + 0.1);
      expect(last).toBeGreaterThan(before);
    }
    expect(last).toBeLessThanOrEqual(14);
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
