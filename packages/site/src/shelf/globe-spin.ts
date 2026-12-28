/**
 * How the scriptorium's globe turns (STACKS-63): pushed, held, let go. No `three` and no DOM.
 *
 * A turning globe's angle is worked out from the time since it was let go and never added up frame by
 * frame, so a slow phone and a fast screen see the same turn end at the same place. Angles are in
 * radians about the globe's own axis, times in seconds.
 */

/** The speed one push adds. */
const PUSH = 5;
/** However hard it is flicked, or often it is pushed, it turns no faster. */
const FASTEST = 14;
/** The axle's drag: a part that grows with the speed, and a part that does not and brings it to rest. */
const DRAG = 0.45;
const RUB = 0.35;
/** For a visitor who asks for less motion: a push is a short turn, eased, in place of a spin. */
const STEP = Math.PI / 9;
const STEP_SECONDS = 0.5;
/** The hand's speed is read over this long before it lets go. A hand that stopped first lets go at rest. */
const FLICK_SECONDS = 0.1;

export interface Spin {
  /** Radians turned since the page opened. */
  angle(now: number): number;
  turning(now: number): boolean;
  /** A click: on in the way it already turns. `calm`: the visitor asked for less motion. */
  push(now: number, calm: boolean): void;
  /** The hand takes hold: it stops where it is. */
  hold(now: number): void;
  /** The hand moved it by this much. */
  drag(now: number, by: number): void;
  /** The hand lets go: it keeps the hand's speed, or stays where it is for a visitor who asks for less motion. */
  release(now: number, calm: boolean): void;
  /** The hold was a click: it goes on from the speed it had before the hand touched it. */
  tap(now: number, calm: boolean): void;
}

export function createSpin(): Spin {
  let from = 0;
  /** Which way it turns, 1 or -1, and how fast it set off. */
  let way = 1;
  let speed = 0;
  let since = 0;
  let stepping = false;
  /** The hand's last places, or nothing when no hand is on it. */
  let trail: { at: number; angle: number }[] | undefined;
  let before = { way: 1, speed: 0 };

  const rest = (): number => (stepping ? STEP_SECONDS : Math.log(1 + (speed * DRAG) / RUB) / DRAG);
  const spent = (now: number): number => Math.min(Math.max(0, now - since), rest());
  const angle = (now: number): number => {
    const t = spent(now);
    if (stepping) {
      const k = t / STEP_SECONDS;
      return from + way * STEP * k * k * (3 - 2 * k);
    }
    return from + (way * ((speed + RUB / DRAG) * (1 - Math.exp(-DRAG * t)) - RUB * t)) / DRAG;
  };
  const speedAt = (now: number): number =>
    stepping ? 0 : Math.max(0, (speed + RUB / DRAG) * Math.exp(-DRAG * spent(now)) - RUB / DRAG);
  const setOff = (now: number, next: { way: number; speed: number; stepping: boolean }): void => {
    from = angle(now);
    since = now;
    way = next.way;
    speed = Math.min(FASTEST, next.speed);
    stepping = next.stepping;
  };
  const push = (now: number, calm: boolean, was: { way: number; speed: number }): void => {
    trail = undefined;
    setOff(now, { way: was.way, speed: calm ? 0 : was.speed + PUSH, stepping: calm });
  };

  return {
    angle,
    turning: (now) => trail === undefined && now - since < rest(),
    push: (now, calm) => {
      push(now, calm, { way, speed: speedAt(now) });
    },
    hold: (now) => {
      before = { way, speed: speedAt(now) };
      setOff(now, { way, speed: 0, stepping: false });
      trail = [{ at: now, angle: from }];
    },
    drag: (now, by) => {
      if (trail === undefined) return;
      from += by;
      trail.push({ at: now, angle: from });
    },
    release: (now, calm) => {
      if (trail === undefined) return;
      const recent = trail.filter(({ at }) => now - at <= FLICK_SECONDS);
      trail = undefined;
      const first = recent[0];
      const last = recent.at(-1);
      if (calm || first === undefined || last === undefined || last.at <= first.at) return;
      const flick = (last.angle - first.angle) / (now - first.at);
      if (flick === 0) return;
      setOff(now, { way: Math.sign(flick), speed: Math.abs(flick), stepping: false });
    },
    tap: (now, calm) => {
      if (trail !== undefined) push(now, calm, before);
    },
  };
}

/** Past this part of the way to the ball's edge, the surface runs away from the hand: see `turnUnder`. */
const EDGE = 0.8;

/**
 * How far round the axis the surface under the hand is, from how far the hand stands to the side of the
 * axis, as a part of the circle the held place turns on. Up to `EDGE` the held place stays under the
 * hand. Beyond it a place on the ball would race round to the back for a hair's movement, and past 1
 * there is no ball under the hand at all, so the turn goes on at the speed it had at `EDGE`.
 */
export function turnUnder(side: number): number {
  const most = Math.asin(EDGE);
  if (Math.abs(side) <= EDGE) return Math.asin(side);
  return Math.sign(side) * (most + (Math.abs(side) - EDGE) / Math.cos(most));
}
