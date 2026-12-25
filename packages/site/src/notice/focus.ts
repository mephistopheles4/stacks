/**
 * Where Tab sends focus while a notice is open (site-notices C6), as a decision with no DOM in
 * it so it can be tested and the glue stays thin.
 *
 * A native modal dialog lets Tab leave for the browser's own chrome, which does not meet "focus
 * stays in the modal". The modal wraps it by hand: this says which control takes focus, or
 * `undefined` when the browser's own move is right.
 *
 * `count` is how many controls the modal holds, `index` is where focus is among them (`-1` when
 * it is on none, such as a heading that took focus after a panel swap). For that last case
 * `before` is how many controls stand before focus in the page, so Tab goes on from the heading
 * and a link to a room in the 3D credits is a way into that room.
 */
export function tabTarget(
  count: number,
  index: number,
  backwards: boolean,
  before = 0,
): number | undefined {
  if (count === 0) return undefined;
  if (index === -1) return (before + (backwards ? count - 1 : 0)) % count;
  if (!backwards && index === count - 1) return 0;
  if (backwards && index === 0) return count - 1;
  return undefined;
}
