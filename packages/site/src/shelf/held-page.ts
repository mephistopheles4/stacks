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
  /**
   * Lays both pages out for a phone's framing or a wide one, when the window
   * changes shape with the book in hand (STACKS-54). The line being read stays at
   * the top and focus stays on its control.
   */
  setNarrow(narrow: boolean): void;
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
  const closeFoot = closeFootButton();
  const thoughts = element('div', 'held-thoughts');
  // Empty until the fetch returns, and out of the accessibility tree while it is:
  // an empty labelled region would be read out as nothing.
  thoughts.hidden = true;

  const left = page(heightPx);
  const right = page(heightPx);
  // Focusable by script and never by Tab: where focus goes when a screen reader
  // opens the book, so the Thoughts are read next.
  right.tabIndex = -1;

  // Made once each and only moved after that, so a page laid out again keeps its
  // Thoughts and the control that had focus.
  const made = new Map<RightBlock, HTMLElement>([
    ['close', closeArrow],
    ['thoughts', thoughts],
    ['close-foot', closeFoot],
  ]);
  const nodeFor = (block: RightBlock): HTMLElement => {
    const node = made.get(block) ?? blockNode(block, model);
    made.set(block, node);
    return node;
  };

  let narrow = options.narrow;
  const layOut = (): void => {
    // A phone draws the page smaller, so its type and targets are laid out larger.
    const base = narrow ? 'held-page held-page-narrow' : 'held-page';
    left.className = `${base} held-page-left`;
    right.className = `${base} held-page-right`;
    left.replaceChildren(...leftPageBlocks(book, { narrow }).map(nodeFor));
    right.replaceChildren(...rightPageBlocks(book, { ...options, narrow }).map(nodeFor));
  };
  layOut();

  /** What a reader could be reading on the right page, in order: never the arrow, which floats. */
  const lines = (): HTMLElement[] =>
    ([...right.children] as HTMLElement[]).flatMap((node) =>
      node === thoughts ? ([...node.children] as HTMLElement[]) : node === closeArrow ? [] : [node],
    );

  /** Where the last turn left from and landed, so turning back returns there. */
  let turned: { readonly from: number; readonly landed: number } | undefined;

  const holds = (node: Node): boolean => left.contains(node) || right.contains(node);

  return {
    left,
    right,
    closeArrow,
    closeFoot,
    showThoughts(paragraphs, fade) {
      turned = undefined;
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
    setNarrow(next) {
      if (next === narrow) return;
      narrow = next;
      const at = document.activeElement;
      const top = right.scrollTop;
      // How far down the right page's foot must be for the focused control to show.
      const footOf = (node: HTMLElement): number =>
        node.offsetTop + node.offsetHeight - right.clientHeight;
      const focused =
        at instanceof HTMLElement && at !== right && at !== closeArrow && right.contains(at)
          ? at
          : undefined;
      const inView =
        focused !== undefined &&
        footOf(focused) <= top &&
        focused.offsetTop + focused.offsetHeight > top;
      const line =
        top > 0 ? lines().find((node) => node.offsetTop + node.offsetHeight > top) : undefined;
      const into = line === undefined ? 0 : (top - line.offsetTop) / line.offsetHeight;

      layOut();

      // Moving a node drops its focus, so the control that had it takes it back.
      if (at instanceof HTMLElement && at !== document.activeElement && holds(at)) {
        at.focus({ preventScroll: true });
      }
      // The same line at the top, or the page's top when that line has left the page.
      right.scrollTop =
        line !== undefined && lines().includes(line)
          ? line.offsetTop + Math.max(0, into) * line.offsetHeight
          : 0;
      // Turned back with no scroll in between: the exact place, which a shorter page could not hold.
      if (turned !== undefined && Math.abs(top - turned.landed) < 1) right.scrollTop = turned.from;
      // Larger type pushes the foot down: a focused control that showed still shows.
      if (inView) right.scrollTop = Math.max(right.scrollTop, footOf(focused));
      turned = { from: top, landed: right.scrollTop };
    },
    setScrollable(scrollable) {
      // A book in motion goes back to the top of its page, so there is no place to return to.
      if (!scrollable) turned = undefined;
      right.style.overflowY = scrollable ? 'auto' : 'hidden';
    },
  };
}

/** One of the card's own lines, or the title or author, as its element. */
function blockNode(block: RightBlock, model: ReturnType<typeof cardModel>): HTMLElement {
  switch (block) {
    case 'title':
      return text('h2', model.title, 'held-title');
    case 'author':
      return text('p', model.author ?? '', 'held-author');
    case 'links':
      return linksRow(model.links);
    case 'reading':
    case 'tags':
    case 'object':
    case 'formats':
    case 'subjects':
      return text('p', model[block] ?? '', block);
    case 'close':
    case 'thoughts':
    case 'close-foot':
      throw new Error(`${block} is made with the pages`);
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

function page(heightPx: number): HTMLElement {
  const node = document.createElement('div');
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
