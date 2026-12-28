import type { Vec3 } from './room-data.ts';
import { aimAt, needsTurn } from './room-switches.ts';

/**
 * The things in a room a visitor can click, in one list (STACKS-59, STACKS-63): the candle switches
 * and whatever else a room adds. Each gives itself as a `Clickable`; this asks them before the books,
 * puts a real button over each for a keyboard and a screen reader, and turns the room to one that is
 * off the screen when the keyboard reaches it.
 *
 * No `three` here: the scene hands in how a point is projected and where the camera looks.
 */
export interface Hit {
  /** How far from the camera it is there. */
  readonly far: number;
  /** For a switch: how far the point is from the light itself, in the screen's pixels. */
  readonly off?: number;
}

export interface Clickable {
  readonly id: string;
  /** The button's name. Set as text, never as markup. */
  readonly label: string;
  /** Where it is at this screen point, or `undefined` when it is not there or is hidden. */
  readonly hit: (x: number, y: number) => Hit | undefined;
  /** What a tap, Enter or Space does. Never called while a book is in the hand. */
  readonly act: () => void;
  /** Called when somebody may be about to use it, and may be again: the mouse is over it, or it is turned to. */
  readonly near?: () => void;
  /** Its place in the room's coordinates: where the button lies and what the room turns to. */
  readonly at: () => Vec3;
  /** On or off, for a thing that is a switch. Left out, the button is a plain one. */
  readonly pressed?: () => boolean;
  /** The mouse's cursor over it: `pointer` when it does not say. */
  readonly cursor?: string;
  readonly step?: (now: number) => void;
  readonly dispose?: () => void;
}

export interface ClickableStage {
  readonly canvas: HTMLCanvasElement;
  /** A room point as three's `project` gives it: -1 to 1 across and up, z past 1 behind the camera. */
  readonly project: (point: Vec3) => Vec3;
  readonly eye: () => Vec3;
  /** Where the camera looks. */
  readonly target: () => Vec3;
  readonly lookAt: (target: Vec3) => void;
  /** False while a book is in the hand: a tap is the book's then, and the buttons are off. */
  readonly free: () => boolean;
  /**
   * The page's own button that turns the room to the next light: on an upright phone most of them are
   * outside the opening view. Shown while there is a switch to find and no book in the hand.
   */
  readonly finder?: HTMLButtonElement | undefined;
  /** The visitor asked for less motion. */
  readonly still: () => boolean;
}

export interface Clickables {
  readonly add: (thing: Clickable) => void;
  /** Gives the tap to the thing under it, and says whether there was one. */
  readonly tap: (x: number, y: number) => boolean;
  /** Turns the room to a thing, when it is off the screen. */
  readonly turnTo: (id: string) => void;
  readonly step: (now: number) => void;
  readonly dispose: () => void;
}

const TURN_MS = 600;
/** The button's side, in pixels: the least a target should be. */
const BUTTON_PX = 44;

export function mountClickables(stage: ClickableStage): Clickables {
  const { canvas, project, eye, target, lookAt, free, still, finder } = stage;
  const things: { thing: Clickable; button: HTMLButtonElement; placed: string }[] = [];
  /** A turn under way. `began` is set by the first frame that draws it. */
  let turn: { from: Vec3; to: Vec3; began: number | undefined } | undefined;
  let pressing = false;
  let cursor = '';

  /**
   * The thing under this point. A light can be tapped from beside it, so of two lights the one nearer the
   * finger is meant, also when the other stands in front of it. Otherwise the one nearer the camera is.
   */
  const under = (x: number, y: number): Clickable | undefined => {
    const met = things.flatMap(({ thing }) => {
      const hit = thing.hit(x, y);
      return hit === undefined ? [] : [{ thing, ...hit }];
    });
    const least = Math.min(...met.map(({ off }) => off ?? Infinity));
    return met
      .filter(({ off }) => off === undefined || off === least)
      .sort((a, b) => a.far - b.far)[0]?.thing;
  };

  const turnTowards = (thing: Clickable): void => {
    if (free()) turn = { from: target(), to: thing.at(), began: undefined };
  };
  const turnTo = (id: string): void => {
    const thing = things.find((entry) => entry.thing.id === id)?.thing;
    if (thing !== undefined && needsTurn(project(thing.at()))) turnTowards(thing);
  };

  let shown = -1;
  /** One light after another, round and round. It turns to one already in view too, or the press would do nothing. */
  const findNext = (): void => {
    const switches = things.filter(({ thing }) => thing.pressed !== undefined);
    if (switches.length === 0) return;
    shown = (shown + 1) % switches.length;
    const { thing } = switches[shown]!;
    thing.near?.();
    turnTowards(thing);
  };
  finder?.addEventListener('click', findNext);

  const point = (thing: Clickable | undefined): void => {
    const next = thing === undefined ? '' : (thing.cursor ?? 'pointer');
    if (next !== cursor) canvas.style.cursor = cursor = next;
  };
  const onDown = (event: Event): void => {
    if (event.target !== canvas) return;
    pressing = true;
    turn = undefined; // the visitor's own hand on the room ends a turn
  };
  const onUp = (): void => {
    pressing = false;
  };
  const onMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || pressing) return;
    const thing = free() ? under(event.clientX, event.clientY) : undefined;
    thing?.near?.();
    point(thing);
  };
  // On the document and before anything on the page: a thing that takes hold of its own press (the
  // globe) stops the event on its way down, and a turn has to end for that one too.
  const page = canvas.ownerDocument;
  page.addEventListener('pointerdown', onDown, true);
  page.addEventListener('pointerup', onUp, true);
  page.addEventListener('pointercancel', onUp, true);
  canvas.addEventListener('pointermove', onMove);

  return {
    add: (thing) => {
      // The button lets the pointer through (Shelf.astro), so a drag that starts on it turns the room.
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'room-clickable';
      button.setAttribute('aria-label', thing.label);
      if (thing.pressed !== undefined) button.setAttribute('role', 'switch');
      button.addEventListener('click', () => {
        if (free()) thing.act(); // the button goes off a frame after a book is taken
      });
      button.addEventListener('focus', () => {
        thing.near?.();
        turnTo(thing.id);
      });
      (canvas.parentElement ?? document.body).append(button);
      things.push({ thing, button, placed: '' });
    },
    tap: (x, y) => {
      if (!free()) return false;
      const thing = under(x, y);
      thing?.act();
      return thing !== undefined;
    },
    turnTo,
    step: (now) => {
      const active = free();
      if (!active) {
        turn = undefined;
        point(undefined);
      }
      if (turn !== undefined) {
        turn.began ??= now;
        const t = still() ? 1 : Math.min(1, (now - turn.began) / TURN_MS);
        lookAt(aimAt(eye(), turn.from, turn.to, t * t * (3 - 2 * t)));
        if (t === 1) turn = undefined;
      }
      if (finder !== undefined)
        finder.hidden = !active || !things.some(({ thing }) => thing.pressed !== undefined);
      const { clientWidth: width, clientHeight: height } = canvas;
      for (const entry of things) {
        const { thing, button } = entry;
        thing.step?.(now);
        button.disabled = !active;
        if (thing.pressed !== undefined)
          button.setAttribute('aria-checked', String(thing.pressed()));
        const [px, py, pz] = project(thing.at());
        if (pz > 1) continue; // behind the camera: the button keeps its last place
        const inside = (v: number, side: number): number =>
          Math.min(side - BUTTON_PX, Math.max(0, v - BUTTON_PX / 2));
        const x = inside(((px + 1) / 2) * width, width);
        const y = inside(((1 - py) / 2) * height, height);
        const placed = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
        if (placed !== entry.placed) button.style.transform = entry.placed = placed;
      }
    },
    dispose: () => {
      finder?.removeEventListener('click', findNext);
      if (finder !== undefined) finder.hidden = true;
      point(undefined);
      page.removeEventListener('pointerdown', onDown, true);
      page.removeEventListener('pointerup', onUp, true);
      page.removeEventListener('pointercancel', onUp, true);
      canvas.removeEventListener('pointermove', onMove);
      for (const { thing, button } of things.splice(0)) {
        thing.dispose?.();
        button.remove();
      }
    },
  };
}
