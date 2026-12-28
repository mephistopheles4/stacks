import { boot } from './boot.ts';
import { pageCover } from './room-loading.ts';

/**
 * The page's one entry point: find the elements, hand them to `boot`.
 *
 * This lives in a `.ts` module rather than in `Shelf.astro`'s `<script>` because
 * logic in an `.astro` file is counted by nothing — every mutation scope and
 * every complexity population globs `*.ts` — so anything with a type belongs
 * here, where the counters can see it. ⚠️ **It is typechecked either way now**:
 * G50 (`astro-types`) checks `.astro` files inside `pnpm build`, so the reason is
 * coverage. G7 caps a script block at a handful of bootstrap statements for that reason, and
 * the card's five elements once put it over: the guard that was two
 * `instanceof` checks grew to seven, which is exactly the point where a
 * bootstrap turns into a program. Picking a book up took the card's three away.
 *
 * The element ids are the seam between the markup and the code. They are looked
 * up rather than passed in because the template owns the markup and this owns
 * the types, and a `.astro` file cannot hold the second.
 */
export function start(): void {
  const canvas = document.getElementById('shelf-canvas');
  const status = document.getElementById('pickup-status');
  const root = document.getElementById('held-controls');
  const putBack = document.getElementById('held-put-back');
  const open = document.getElementById('held-open');
  const hint = document.getElementById('shelf-hint');
  const cover = document.querySelector('[data-loading-screen]');

  if (
    !(canvas instanceof HTMLCanvasElement) ||
    !(status instanceof HTMLElement) ||
    !(root instanceof HTMLElement) ||
    !(putBack instanceof HTMLButtonElement) ||
    !(open instanceof HTMLButtonElement) ||
    !(hint instanceof HTMLElement) ||
    !(cover instanceof HTMLElement)
  ) {
    // Nothing to boot into. Silent rather than thrown: a missing element here
    // means the template changed, which is a build-time mistake, and throwing on
    // a page whose whole content is a WebGL scene would leave a blank screen
    // with a console message nobody opened. The cover goes, so what is there shows.
    cover?.remove();
    return;
  }

  void boot(canvas, {
    status,
    controls: { root, putBack, open, hint },
    cover: pageCover(cover),
  });
}
