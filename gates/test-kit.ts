/**
 * The one file a test may use to wait or to read a clock.
 *
 * G77 (`test-hygiene`) refuses a timer, a stopwatch, an elapsed-time bound
 * and a deadline of a test's own everywhere else, so a test that needs one
 * of those takes it from here. See "Wait for the event, not for a time" in
 * CONTRIBUTING.md for what to do instead, in order.
 */
import { vi } from 'vitest';

/**
 * The one deadline every wait shares. It only ends a hang, and it names what
 * the test waited for, so it is long on purpose: a slow machine waits longer
 * and still passes. It is under Vitest's `testTimeout`, so the wait fails
 * first and its message is the one a reader sees.
 */
export const HANG_MS = 90_000;

/**
 * Polls `check` until it returns without throwing, and answers its value.
 * Takes no time from the caller: a deadline of the test's own is the bound
 * that fails on a busy runner.
 */
export function until<T>(check: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(check, { timeout: HANG_MS, interval: 5 });
}

/** The cost of one call, averaged over as many calls as fit in 2 ms. */
function perCall(work: () => unknown): number {
  const start = performance.now();
  for (let calls = 1; ; calls += 1) {
    work();
    const elapsed = performance.now() - start;
    if (elapsed >= 2) return elapsed / calls;
  }
}

/**
 * How much dearer `large` is than `small`, for a test that some work grows
 * no faster than its input. A ratio and not a stopwatch, so a busy runner,
 * which slows both sides, does not move it much.
 *
 * Each side is its fastest of five samples, so a pause can only slow a sample
 * and never the minimum. The ratio is the lowest of up to three tries, and a
 * try below `bound` ends the loop: a linear ratio has a tail, and a worse
 * order of growth never comes near its bound.
 */
export function growthRatio(small: () => unknown, large: () => unknown, bound: number): number {
  const fastest = (work: () => unknown): number =>
    Math.min(...Array.from({ length: 5 }, () => perCall(work)));
  let ratio = Infinity;
  for (let attempt = 0; attempt < 3 && ratio >= bound; attempt += 1) {
    ratio = Math.min(ratio, fastest(large) / fastest(small));
  }
  return ratio;
}
