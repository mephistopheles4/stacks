/**
 * Which notice, if any, a click opens (site-notices C2), as a decision with no DOM in it so it
 * can be tested and the glue stays thin.
 *
 * The links stay plain links: the `href` is the page's own address, and only a plain left-click
 * on one is taken. A modified or non-primary click is the browser's, as it was before the
 * modal existed.
 */

export type NoticeName = 'attribution' | 'privacy' | 'credits';

/**
 * The exact `href` attributes that name a notice. Read with `getAttribute`, never `.href`.
 *
 * The 3D credits (#621) are a third panel of the same modal, not a page of their own: their link
 * is the attribution page's `#credits` anchor, which is the button that opens them there, with
 * scripts on or off (`attribution.astro`).
 */
const NOTICE_HREFS: Readonly<Record<string, NoticeName>> = {
  '/attribution': 'attribution',
  '/privacy': 'privacy',
  '/attribution#credits': 'credits',
};

/**
 * The links `noticeFor` can answer for, as a selector: what the drawer counts as inside itself
 * (site-notices C10), so opening a notice from the shelf with the drawer open does not close
 * the drawer.
 */
export const NOTICE_LINK_SELECTOR =
  'a[href="/attribution"], a[href="/privacy"], a[href="/attribution#credits"]';

/** The parts of a click this decision reads. */
export interface ClickRead {
  readonly button: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly defaultPrevented: boolean;
}

/** A plain left-click that nothing has handled yet. */
function isPlain(click: ClickRead): boolean {
  if (click.defaultPrevented || click.button !== 0) return false;
  return !(click.ctrlKey || click.metaKey || click.shiftKey || click.altKey);
}

/**
 * The id of the room's heading that a plain left-click on a link inside the 3D credits goes to, or
 * `undefined` for any other link. The modal moves there itself, so the shelf's address and history
 * stay as they were (site-notices C11).
 */
export function creditsAnchor(href: string | null, click: ClickRead): string | undefined {
  if (href === null || !isPlain(click)) return undefined;
  return /^#credits-[a-z0-9-]+$/.test(href) ? href.slice(1) : undefined;
}

/** The notice a plain left-click on a link with this `href` attribute opens, or `undefined`. */
export function noticeFor(href: string | null, click: ClickRead): NoticeName | undefined {
  if (href === null || !isPlain(click)) return undefined;
  return Object.hasOwn(NOTICE_HREFS, href) ? NOTICE_HREFS[href] : undefined;
}
