import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryBook } from '@stacks/core';
import { buildPages, leftPageBlocks, rightPageBlocks } from './held-page.ts';

/**
 * Just enough of a DOM element to run `buildPages`, with no DOM library: the
 * suite runs in node and this repo adds no dependency for one test.
 *
 * **A markup write is recorded and parses nothing**, so a node filled through
 * `innerHTML` reads back as empty text and fails the assertions below — the
 * builder must reach the text through `textContent` or not at all (#426).
 */
class FakeElement {
  readonly children: FakeElement[] = [];
  readonly style: Record<string, string> = {};
  className = '';
  hidden = false;
  type = '';
  offsetTop = 0;
  offsetHeight = 0;
  clientHeight = 0;
  #text = '';
  #scrollTop = 0;
  /** How far a browser lets the node scroll. */
  scrollMax = Infinity;

  constructor(
    readonly tagName: string,
    private readonly markupWrites: string[],
  ) {}

  get scrollTop(): number {
    return this.#scrollTop;
  }

  set scrollTop(value: number) {
    this.#scrollTop = Math.min(value, this.scrollMax);
  }

  get textContent(): string {
    return this.#text + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value: string) {
    this.children.length = 0;
    this.#text = value;
  }

  set innerHTML(value: string) {
    this.markupWrites.push(value);
  }

  set outerHTML(value: string) {
    this.markupWrites.push(value);
  }

  insertAdjacentHTML(_where: string, value: string): void {
    this.markupWrites.push(value);
  }

  append(...nodes: (FakeElement | string)[]): void {
    for (const node of nodes) {
      if (typeof node === 'string') throw new Error(`a bare string was appended: ${node}`);
      this.children.push(node);
    }
  }

  /** Stands in for the browser's layout, which runs after the children change. */
  laidOut?: () => void;

  replaceChildren(...nodes: FakeElement[]): void {
    // A browser drops the focus of a node that is taken out, even to go back in.
    const page = document as unknown as { activeElement?: FakeElement | null };
    const at = page.activeElement;
    if (at && this.children.some((node) => node.contains(at))) page.activeElement = null;
    this.children.length = 0;
    this.append(...nodes);
    this.laidOut?.();
  }

  contains(node: FakeElement): boolean {
    return all(this).includes(node);
  }

  focus(): void {
    (document as unknown as { activeElement: FakeElement }).activeElement = this;
  }

  readonly attributes: Record<string, string> = {};

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
  }

  animate(): void {}
}

function all(node: FakeElement): FakeElement[] {
  return [node, ...node.children.flatMap(all)];
}

function byClass(root: FakeElement, className: string): FakeElement[] {
  return all(root).filter((node) => node.className.split(' ').includes(className));
}

const book = (patch: Partial<LibraryBook> = {}): LibraryBook => ({
  id: 'a-1',
  title: 'The Quiet Orchard',
  author: 'Ines Marlow',
  status: 'read',
  tags: [],
  ...patch,
});

describe('the left-hand page', () => {
  it('carries the close control by the title, then the title and the author (#371, #553)', () => {
    expect(leftPageBlocks(book(), { narrow: false })).toEqual(['close', 'title', 'author']);
  });

  it('drops the author line for a book with none', () => {
    expect(leftPageBlocks(book({ author: undefined }), { narrow: false })).toEqual([
      'close',
      'title',
    ]);
  });

  it('is blank on a phone, which shows a strip of it and says it all on the right', () => {
    expect(leftPageBlocks(book(), { narrow: true })).toEqual([]);
    expect(leftPageBlocks(book({ author: undefined }), { narrow: true })).toEqual([]);
  });
});

describe('the right-hand page', () => {
  it("is the card's lines and the foot control for a book with no Thoughts (#369's C)", () => {
    expect(rightPageBlocks(book(), { narrow: false, thoughts: false })).toEqual([
      'reading',
      'links',
      'close-foot',
    ]);
  });

  it("puts the Thoughts first, then the card's lines, so the links stay reachable", () => {
    // The rule below the Thoughts is part of their slot, so a fetch that fails or
    // has not landed leaves no rule standing over nothing.
    expect(rightPageBlocks(book(), { narrow: false, thoughts: true })).toEqual([
      'thoughts',
      'reading',
      'links',
      'close-foot',
    ]);
  });

  it('leads with the close control, the title and author on a phone, which frames this page alone', () => {
    expect(rightPageBlocks(book(), { narrow: true, thoughts: true })).toEqual([
      'close',
      'title',
      'author',
      'thoughts',
      'reading',
      'links',
      'close-foot',
    ]);
  });

  it('carries every optional line the card would, in the card order, and the foot control', () => {
    const full = book({
      tags: ['autumn'],
      publisher: 'Fieldfare Press',
      formats: ['paperback'],
      subjects: 'Fiction; Gardens',
      cover: 'covers/a.jpg',
    });

    expect(rightPageBlocks(full, { narrow: false, thoughts: false })).toEqual([
      'reading',
      'tags',
      'object',
      'formats',
      'subjects',
      'links',
      'close-foot',
    ]);
  });

  it('offers the foot control to a book with no cover too: every open book can be closed (#418)', () => {
    const bare = book({ cover: undefined });
    expect(rightPageBlocks(bare, { narrow: false, thoughts: false })).toContain('close-foot');
  });
});

describe('the pages as built', () => {
  // Markup-shaped on purpose: each would become an element, or run, if any
  // builder on the page took it as HTML.
  const TITLE = '<img src=x onerror="alert(1)"><b>Orchard</b>';
  const AUTHOR = '<script>alert(2)</script>';
  const THOUGHT = '<a href="javascript:alert(3)">read me</a>';

  let markupWrites: string[];

  beforeEach(() => {
    markupWrites = [];
    vi.stubGlobal('document', {
      createElement: (tag: string) => new FakeElement(tag, markupWrites),
      createElementNS: (_ns: string, tag: string) => new FakeElement(tag, markupWrites),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const build = (narrow: boolean) =>
    buildPages(
      book({ title: TITLE, author: AUTHOR, formats: ['ebook'] }),
      { width: 1, height: 1.5 },
      { narrow, thoughts: true },
    ) as unknown as {
      readonly left: FakeElement;
      readonly right: FakeElement;
      showThoughts(paragraphs: readonly string[], fade: boolean): void;
      setScrollable(scrollable: boolean): void;
      setNarrow(narrow: boolean): void;
    };

  it('lands a markup-shaped title and author as text, on the left-hand page', () => {
    const pages = build(false);

    const [title] = byClass(pages.left, 'held-title');
    const [author] = byClass(pages.left, 'held-author');
    expect(title?.tagName).toBe('h2');
    expect(title?.textContent).toBe(TITLE);
    expect(title?.children).toEqual([]);
    expect(author?.textContent).toBe(AUTHOR);
    expect(markupWrites).toEqual([]);
  });

  it('marks the right page a phone draws smaller, so the styles can lay it out larger', () => {
    const classes = (narrow: boolean): string[] => build(narrow).right.className.split(' ');
    expect(classes(true)).toContain('held-page-narrow');
    expect(classes(false)).not.toContain('held-page-narrow');
  });

  it('draws the formats line on the right-hand page', () => {
    const [line] = byClass(build(false).right, 'formats');
    expect(line?.textContent).toBe('Owned as ebook');
  });

  it('lands them as text on a phone too, where the right-hand page leads with them', () => {
    const pages = build(true);

    expect(byClass(pages.right, 'held-title').map((node) => node.textContent)).toEqual([TITLE]);
    expect(byClass(pages.right, 'held-author').map((node) => node.textContent)).toEqual([AUTHOR]);
    expect(markupWrites).toEqual([]);
  });

  it('puts one close control on the page with the title, a bare arrow named "Close the book", its icon built as elements', () => {
    for (const [narrow, home, away] of [
      [false, 'left', 'right'],
      [true, 'right', 'left'],
    ] as const) {
      const pages = build(narrow);
      const [close, ...more] = byClass(pages[home], 'held-close');
      expect(more).toEqual([]);
      expect(byClass(pages[away], 'held-close')).toEqual([]);
      expect(close?.tagName).toBe('button');
      expect(close?.attributes['aria-label']).toBe('Close the book');
      const [icon, ...words] = close?.children ?? [];
      expect(words).toEqual([]);
      expect(icon?.tagName).toBe('svg');
      expect(icon?.attributes['aria-hidden']).toBe('true');
      const [foot, ...feet] = byClass(pages.right, 'held-close-foot');
      expect(feet).toEqual([]);
      expect(foot?.tagName).toBe('button');
      expect(foot?.textContent).toBe('Close the book');
      expect(foot?.children[0]?.tagName).toBe('svg');
    }
    expect(markupWrites).toEqual([]);
  });

  it('lands Thoughts as text, one paragraph each, when they arrive', () => {
    const pages = build(false);
    pages.showThoughts([THOUGHT, 'A second, plain one.'], false);

    const [slot] = byClass(pages.right, 'held-thoughts');
    expect(slot?.hidden).toBe(false);
    const paragraphs = (slot?.children ?? []).filter((node) => node.tagName === 'p');
    expect(paragraphs.map((node) => node.textContent)).toEqual([
      'Thoughts',
      THOUGHT,
      'A second, plain one.',
    ]);
    expect(all(slot ?? new FakeElement('none', [])).some((node) => node.tagName === 'a')).toBe(
      false,
    );
    expect(markupWrites).toEqual([]);
  });

  it('scrolls the right-hand page at rest and holds it still in motion (#369)', () => {
    const pages = build(false);

    pages.setScrollable(true);
    expect(pages.right.style.overflowY).toBe('auto');
    pages.setScrollable(false);
    expect(pages.right.style.overflowY).toBe('hidden');
    // The left-hand page carries two lines and never scrolls.
    expect(pages.left.style.overflowY).toBeUndefined();
  });

  describe('when the window changes shape with the book open (STACKS-54)', () => {
    /**
     * Lays the right page's lines one under another, `height` px each. The arrow
     * is sticky, so it is wherever the page is scrolled to.
     */
    const place = (pages: ReturnType<typeof build>, height: number): void => {
      let top = 0;
      for (const node of pages.right.children) {
        if (node.className === 'held-close') {
          node.offsetTop = pages.right.scrollTop;
          node.offsetHeight = height;
          continue;
        }
        for (const line of node.className === 'held-thoughts' ? node.children : [node]) {
          line.offsetTop = top;
          line.offsetHeight = height;
          top += height;
        }
      }
    };

    /** A built book with Thoughts, its lines 100px high on a phone and 60px on a wide page. */
    const open = (narrow: boolean) => {
      const pages = build(narrow);
      pages.showThoughts([THOUGHT, 'A second, plain one.'], false);
      const layOut = (): void => {
        const phone = pages.right.className.split(' ').includes('held-page-narrow');
        place(pages, phone ? 100 : 60);
      };
      layOut();
      pages.right.laidOut = layOut;
      const line = (className: string): FakeElement => {
        const [node] = byClass(pages.right, className);
        if (node === undefined) throw new Error(`no ${className} on the right page`);
        return node;
      };
      return { pages, line };
    };

    beforeEach(() => {
      vi.stubGlobal('HTMLElement', FakeElement);
    });

    it('lays both pages out as if the book had been picked up in the new shape, and back', () => {
      const shape = ({ left, right }: ReturnType<typeof build>): unknown =>
        [left, right].map((page) => [
          page.className,
          page.children.map((node) => [node.className, node.textContent]),
        ]);

      const pages = build(true);
      pages.setNarrow(false);
      expect(shape(pages)).toEqual(shape(build(false)));
      pages.setNarrow(true);
      expect(shape(pages)).toEqual(shape(build(true)));
    });

    it('leaves the pages alone while the shape stays the same, since every frame asks', () => {
      const pages = build(true);
      const laidOut = vi.fn();
      pages.right.laidOut = laidOut;
      pages.setNarrow(true);
      expect(laidOut).not.toHaveBeenCalled();
    });

    it('keeps the line being read at the top of the page, and the place in it on turning back', () => {
      const { pages, line } = open(true);
      const second = line('held-thoughts').children[2];
      for (const reading of [second, line('reading')]) {
        const start = (reading?.offsetTop ?? 0) + 50;
        pages.right.scrollTop = start;
        pages.right.laidOut?.(); // The arrow sticks to the scrolled page.
        pages.setNarrow(false);
        expect(line('held-thoughts').hidden).toBe(false);
        expect(pages.right.scrollTop).toBe((reading?.offsetTop ?? 0) + 30);
        pages.setNarrow(true);
        expect(pages.right.scrollTop).toBe(start);
      }
    });

    it('returns to the same place from a page too short to hold it, until the reader scrolls', () => {
      for (const [scrolledTo, returns] of [
        [undefined, true],
        [10, false],
      ] as const) {
        const { pages } = open(true);
        const layOut = pages.right.laidOut;
        pages.right.scrollTop = 850;
        pages.right.laidOut = () => {
          layOut?.();
          pages.right.scrollMax = pages.right.className.includes('narrow') ? 850 : 40;
        };
        pages.setNarrow(false);
        expect(pages.right.scrollTop).toBe(40);
        if (scrolledTo !== undefined) pages.right.scrollTop = scrolledTo;
        pages.setNarrow(true);
        expect(pages.right.scrollTop === 850).toBe(returns);
      }
    });

    it('starts at the top when the title being read moves to the left page', () => {
      const { pages } = open(true);
      pages.right.scrollTop = 50;
      pages.setNarrow(false);
      expect(pages.right.scrollTop).toBe(0);
    });

    it('gives focus back to the control that had it, on either page', () => {
      for (const find of [
        (pages: ReturnType<typeof build>) => byClass(pages.right, 'held-close')[0],
        (pages: ReturnType<typeof build>) => all(pages.right).find((node) => node.tagName === 'a'),
      ]) {
        const { pages } = open(true);
        const control = find(pages);
        if (control === undefined) throw new Error('no control to focus');
        control.focus();
        pages.setNarrow(false);
        expect(pages.left.contains(control) || pages.right.contains(control)).toBe(true);
        expect(document.activeElement).toBe(control);
      }
    });

    it('keeps a focused control in view when the lines grow, and only one that was', () => {
      for (const [scrollTop, shows] of [
        [120, true],
        [0, false],
      ] as const) {
        const { pages, line } = open(false);
        const foot = line('held-close-foot');
        pages.right.clientHeight = foot.offsetTop + foot.offsetHeight - 120;
        foot.focus();
        pages.right.scrollTop = scrollTop;
        pages.setNarrow(true);
        const bottom = pages.right.scrollTop + pages.right.clientHeight;
        expect(foot.offsetTop + foot.offsetHeight <= bottom).toBe(shows);
      }
    });
  });
});
