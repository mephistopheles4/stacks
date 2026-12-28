/**
 * The room's loading screen (#593, docs/spec/room/02-design-patterns.md, "How a
 * room loads, and how it fails"), as the prototype dressed it.
 *
 * The baked room is a GLB of about 3 MB and some 50 textures beside it,
 * and without a cover the visitor watches the bookcase float in the dark, then the room arrive
 * black and its surfaces pop in one by one as their textures land. The screen covers the page
 * until the last texture is in, and shows how far along it is.
 */

export interface LoadState {
  /** Bytes of the GLB read so far, and its size if the server said (0 when it did not). */
  readonly glbLoaded: number;
  readonly glbTotal: number;
  readonly glbDone: boolean;
  /** Textures in, and textures asked for: known only once the GLB is parsed. */
  readonly texLoaded: number;
  readonly texTotal: number;
}

/** How long the full bar holds, and how long the cover takes to dissolve into the room. */
const HOLD_MS = 350;
const FADE_MS = 1400;

/** The GLB's share of the bar: the rest is the textures, which arrive after it. */
const GLB_SHARE = 0.5;

/** How far along the room is, 0 to 1; whole only when the GLB and every texture are in. */
export function loadFraction(s: LoadState): number {
  const glb = s.glbDone ? 1 : s.glbTotal > 0 ? Math.min(s.glbLoaded / s.glbTotal, 0.99) : 0;
  if (!s.glbDone) return GLB_SHARE * glb;
  // `texTotal` is 0 until the GLB is parsed, so hold at the GLB's share: `done()` fills the bar.
  if (s.texTotal === 0) return GLB_SHARE;
  const tex = Math.min(s.texLoaded / s.texTotal, 1);
  return GLB_SHARE + (1 - GLB_SHARE) * tex;
}

export interface LoadingScreen {
  update(state: LoadState): void;
  /** Fades the screen out and removes it. */
  done(): void;
}

/** The page's one cover, from its first paint until a room's load takes it over. */
export interface PageCover {
  /** Hands the cover to a room's load. Each load after the first (a rebuild) gets a new one. */
  show(): LoadingScreen;
  /** Puts a sentence on the waiting cover in place of its own words, or puts those back. */
  say(message: string | undefined): void;
  /** Takes the cover away at once: no room is coming. Does nothing once a load has it. */
  lift(): void;
}

/**
 * Drives the cover that `components/Loading.astro` puts first in the page. It is in the HTML so that
 * it is painted before any script runs; built here, it came after the page's own logo. Styled through
 * the CSSOM, which the site's CSP allows where an inline `style` attribute would not.
 */
export function pageCover(first: HTMLElement): PageCover {
  // Copied before anything moves: a rebuilt shelf loads its room again, maybe while the last cover fades.
  const blank = first.cloneNode(true) as HTMLElement;
  const label = first.querySelector('[data-loading-label]');
  const words = label?.textContent ?? '';
  let taken = false;
  const say = (message: string | undefined): void => {
    if (taken) return;
    if (label !== null) label.textContent = message ?? words;
    first.style.animation = 'none';
  };
  return {
    show() {
      if (!taken) {
        say(undefined);
        taken = true;
        return drive(first);
      }
      const again = blank.cloneNode(true) as HTMLElement;
      document.body.append(again);
      return drive(again);
    },
    say,
    lift() {
      if (!taken) first.remove();
    },
  };
}

function drive(cover: HTMLElement): LoadingScreen {
  // The script has the page now, so the stylesheet's own time limit ends (Loading.astro).
  cover.style.animation = 'none';
  const bar = cover.querySelector<HTMLElement>('[data-loading-bar]');
  const percent = cover.querySelector<HTMLElement>('[data-loading-percent]');
  const draw = (fraction: number): void => {
    if (bar !== null) bar.style.transform = `scaleX(${fraction.toFixed(3)})`;
    if (percent !== null) percent.textContent = `${String(Math.round(fraction * 100))}%`;
  };

  let shown = 0;
  return {
    update(state) {
      // never backwards: the textures' count is learnt late and could pull the bar back
      shown = Math.max(shown, loadFraction(state));
      draw(shown);
    },
    done() {
      draw(1);
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        cover.remove();
        return;
      }
      // held a moment first: the room's first frames upload its textures and can stutter, and
      // the full bar is worth a beat; then a slow dissolve into the room
      cover.style.transition = `opacity ${FADE_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`;
      setTimeout(() => (cover.style.opacity = '0'), HOLD_MS);
      cover.addEventListener('transitionend', (e) => {
        // the bar's own transition bubbles up here too, and must not cut the fade short
        if (e.target === cover && e.propertyName === 'opacity') cover.remove();
      });
      setTimeout(() => cover.remove(), HOLD_MS + FADE_MS + 500); // a hidden tab never ends it
    },
  };
}

/**
 * The loading screen's own rule, apart from any DOM: it lifts when every texture
 * the walk asked for has been applied **and** the walk is done, never on a file's fetch. A texture
 * that failed still settles, so no failure holds the screen up. `ask` before a load starts, `settle`
 * when it ends either way, `walked` once the last has been asked for.
 */
export interface Settler {
  ask(): void;
  settle(): void;
  walked(): void;
  /** Textures applied or failed, and asked for: the bar's count. */
  readonly counts: () => { settled: number; asked: number };
}

export function createSettler(onSettled: () => void): Settler {
  let asked = 0;
  let settled = 0;
  let walkDone = false;
  let lifted = false;
  const check = (): void => {
    if (walkDone && !lifted && settled === asked) {
      lifted = true;
      onSettled();
    }
  };
  return {
    ask: () => {
      asked += 1;
    },
    settle: () => {
      settled += 1;
      check();
    },
    walked: () => {
      walkDone = true;
      check();
    },
    counts: () => ({ settled, asked }),
  };
}
