import type { LibraryBook } from '@stacks/core';
import { cardModel, linksRow } from './card.ts';

/**
 * The held book's two pages: what replaced the card (ADR-0102).
 *
 * The card's content moves onto the open book. The left-hand page carries the
 * title and author, as #371 prototyped. The right-hand page carries the Thoughts
 * when the book has them, closed by a rule, then the card's own lines, so the
 * links stay reachable for every book. The rule belongs to the Thoughts' slot, so
 * a fetch that fails or has not landed leaves no rule over nothing; a book with none shows the card's lines alone
 * (#369's C). On a phone, which frames the right-hand page alone, the title and
 * author lead that page too.
 *
 * **Two controls close the book again** to the closed rest it landed on, where
 * it can be turned (#553): a back arrow named "Close the book" at the top left
 * of the page that carries the title — the left page, or the right one on a
 * phone, where it stays in view while the Thoughts scroll — and a book's
 * outline with the words "Close the book" at the foot of the right page, where
 * "Turn the book over" used to be. The page carries no put-back control: the
 * book arrives closed with its pages hidden, so the X that puts it back lives
 * in the header (#531, `index.astro`).
 *
 * **What goes where is a pure function** (`leftPageBlocks`, `rightPageBlocks`),
 * tested without a DOM; `buildPages` turns it into nodes and adds nothing.
 * **Every text node is set through `textContent`**; nothing here is built from
 * markup (#368, rule 8). Styles come from classes in `Shelf.astro`'s
 * stylesheet and from CSSOM, never from a `style` attribute, which the CSP
 * refuses.
 */

/** The class on the back arrow by the title, which `pickup.ts` listens for by delegation. */
export const CLOSE_BUTTON_CLASS = 'held-close';
/** The class on "Close the book" at the foot of the right page, the second way to close it. */
export const CLOSE_FOOT_CLASS = 'held-close-foot';

export type LeftBlock = 'close' | 'title' | 'author';
export type RightBlock =
  | 'close'
  | 'title'
  | 'author'
  | 'thoughts'
  | 'reading'
  | 'tags'
  | 'object'
  | 'formats'
  | 'subjects'
  | 'links'
  | 'close-foot';

/**
 * The left page: the close control by the title, then the title and author. On
 * a phone it is blank: only a strip of it is on screen, where a long line's last
 * letters would show, and the right page already says all three.
 */
export function leftPageBlocks(
  book: LibraryBook,
  options: { readonly narrow: boolean },
): LeftBlock[] {
  if (options.narrow) return [];
  return book.author === undefined ? ['close', 'title'] : ['close', 'title', 'author'];
}

export interface RightPageOptions {
  /** A phone's framing: the right-hand page alone fills the screen. */
  readonly narrow: boolean;
  /** Whether `library.json` says this book has a notes file. */
  readonly thoughts: boolean;
}

export function rightPageBlocks(book: LibraryBook, options: RightPageOptions): RightBlock[] {
  const model = cardModel(book);
  const blocks: (RightBlock | false)[] = [
    options.narrow && 'close',
    options.narrow && 'title',
    options.narrow && book.author !== undefined && 'author',
    options.thoughts && 'thoughts',
    'reading',
    model.tags !== undefined && 'tags',
    model.object !== undefined && 'object',
    model.formats !== undefined && 'formats',
    model.subjects !== undefined && 'subjects',
    'links',
    // Every book, covered or not: every open book can be closed (#418).
    'close-foot',
  ];
  return blocks.filter((block): block is RightBlock => block !== false);
}

/** How long Thoughts that arrive after the page has shown take to fade in. */
const THOUGHTS_FADE_MS = 400;

/** The width a page is laid out at, in CSS pixels, before `CSS3DRenderer` scales it. */
export const PAGE_PX = 460;

export interface HeldPages {
  readonly left: HTMLElement;
  readonly right: HTMLElement;
  /** The back arrow by the title: back to the closed rest (#553). */
  readonly closeArrow: HTMLButtonElement;
  /** "Close the book", at the foot of the right page: the same close. */
  readonly closeFoot: HTMLButtonElement;
  /**
   * Fills the Thoughts slot, when they arrive: plain text, one `<p>` each, and
   * the rule below them. `fade` for Thoughts that land once the page is
   * already showing, which fade in at rest rather than pop in.
   */
  showThoughts(paragraphs: readonly string[], fade: boolean): void;
  /** Long Thoughts scroll at rest only (#369): on while held, off in motion. */
  setScrollable(scrollable: boolean): void;
}

export interface PageSize {
  /** The page's width and height in world units, for its aspect. */
  readonly width: number;
  readonly height: number;
}

export function buildPages(
  book: LibraryBook,
  size: PageSize,
  options: RightPageOptions,
): HeldPages {
  const model = cardModel(book);
  const heightPx = (PAGE_PX * size.height) / size.width;

  const closeArrow = closeArrowButton();
  // A phone draws the page smaller, so its type and targets are laid out larger.
  const base = options.narrow ? 'held-page held-page-narrow' : 'held-page';
  const left = page(`${base} held-page-left`, heightPx);
  for (const block of leftPageBlocks(book, options)) {
    left.append(
      block === 'close'
        ? closeArrow
        : block === 'title'
          ? text('h2', model.title, 'held-title')
          : text('p', model.author ?? '', 'held-author'),
    );
  }

  const right = page(`${base} held-page-right`, heightPx);
  // Focusable by script and never by Tab: where focus goes when a screen reader
  // opens the book, so the Thoughts are read next.
  right.tabIndex = -1;
  const thoughts = element('div', 'held-thoughts');
  const closeFoot = closeFootButton();

  for (const block of rightPageBlocks(book, options)) {
    right.append(rightBlock(block, model, { thoughts, closeArrow, closeFoot }));
  }

  return {
    left,
    right,
    closeArrow,
    closeFoot,
    showThoughts(paragraphs, fade) {
      const label = text('p', 'Thoughts', 'held-label');
      thoughts.replaceChildren(
        label,
        ...paragraphs.map((paragraph) => text('p', paragraph)),
        document.createElement('hr'),
      );
      // A book whose flag promised Thoughts and whose fetch then failed keeps
      // the slot empty; one that delivered shows them above the rule.
      thoughts.hidden = false;
      // The Web Animations API rather than a CSS transition: a script-driven
      // animation is not a `style` the CSP has to admit.
      if (fade) thoughts.animate([{ opacity: 0 }, { opacity: 1 }], { duration: THOUGHTS_FADE_MS });
    },
    setScrollable(scrollable) {
      right.style.overflowY = scrollable ? 'auto' : 'hidden';
    },
  };
}

function rightBlock(
  block: RightBlock,
  model: ReturnType<typeof cardModel>,
  nodes: {
    readonly thoughts: HTMLElement;
    readonly closeArrow: HTMLButtonElement;
    readonly closeFoot: HTMLButtonElement;
  },
): HTMLElement {
  switch (block) {
    case 'title':
      return text('h2', model.title, 'held-title');
    case 'author':
      return text('p', model.author ?? '', 'held-author');
    case 'thoughts':
      // Empty until the fetch returns, and out of the accessibility tree while
      // it is: an empty labelled region would be read out as nothing.
      nodes.thoughts.hidden = true;
      return nodes.thoughts;
    case 'reading':
      return text('p', model.reading, 'reading');
    case 'tags':
      return text('p', model.tags ?? '', 'tags');
    case 'object':
      return text('p', model.object ?? '', 'object');
    case 'formats':
      return text('p', model.formats ?? '', 'formats');
    case 'subjects':
      return text('p', model.subjects ?? '', 'subjects');
    case 'links':
      return linksRow(model.links);
    case 'close':
      return nodes.closeArrow;
    case 'close-foot':
      return nodes.closeFoot;
  }
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The control by the title: a back arrow and nothing else, named "Close the
 * book" for a screen reader and on hover (#553, at the owner's word: the arrow
 * says enough).
 */
function closeArrowButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = CLOSE_BUTTON_CLASS;
  button.setAttribute('aria-label', 'Close the book');
  button.title = 'Close the book';
  button.append(icon(['M19 12H5', 'm11 6-6 6 6 6']));
  return button;
}

/**
 * The control at the foot of the right page: a closed book's outline and the
 * words "Close the book".
 */
function closeFootButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = CLOSE_FOOT_CLASS;
  // A book seen from the front: the board, and the spine's edge down its left.
  button.append(
    icon(['M6 3h12v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 3v18']),
    text('span', 'Close the book'),
  );
  return button;
}

/** A 24-unit line icon, built as elements and never parsed from markup (rule 8). */
function icon(paths: readonly string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of paths) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function page(className: string, heightPx: number): HTMLElement {
  const node = element('div', className);
  node.style.width = `${String(PAGE_PX)}px`;
  node.style.height = `${String(Math.round(heightPx))}px`;
  return node;
}

function text(tag: string, content: string, className?: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className !== undefined) node.className = className;
  return node;
}

function element(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

/** A same-origin path from the site root, the shape `library.json` writes without the slash. */
export function rooted(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}
