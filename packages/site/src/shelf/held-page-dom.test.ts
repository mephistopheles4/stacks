// @vitest-environment happy-dom
//
// The held book's pages in a real DOM: what a visitor reads on them, where the links go, and what a
// screen reader is given. `held-page.test.ts` holds the layout, on a stand-in element.
import { describe, expect, it, vi } from 'vitest';
import type { LibraryBook } from '@stacks/core';
import { linksRow } from './card.ts';
import { buildPages, rooted } from './held-page.ts';
import { providerLinks } from './provider-links.ts';

const book = (fields: Partial<LibraryBook> = {}): LibraryBook => ({
  id: 'the-quiet-orchard-1k2j3h',
  title: 'The Quiet Orchard',
  status: 'read',
  tags: [],
  ...fields,
});

const pagesOf = (fields: Partial<LibraryBook>, thoughts = false) =>
  buildPages(book(fields), { width: 1, height: 1.5 }, { narrow: false, thoughts });

const linksOf = (fields: Partial<LibraryBook>): HTMLAnchorElement[] => [
  ...linksRow(providerLinks(book(fields))).querySelectorAll('a'),
];

const IDENTIFIED = { isbn: '9780000000002', googleVolumeId: 'madeUpVolum1', appleTrackId: '1000' };

describe('the lines a visitor reads', () => {
  it('says each fact on its own line, with the parts kept apart', () => {
    const { right } = pagesOf({
      finished: '2024-03-04',
      rating: 4,
      tags: ['gardens', 'quiet books'],
      publisher: 'Fieldfare & Daughters',
      published: '2019-03-05',
      formats: ['kindle', 'paperback'],
      subjects: 'Fiction; Health, Mind & Body',
    });

    const lines = [...right.children].map((node) => [node.className, node.textContent]);
    expect(lines).toEqual([
      ['reading', 'read · finished 2024-03-04 · ★★★★'],
      ['tags', 'gardens · quiet books'],
      ['object', 'Fieldfare & Daughters · 2019'],
      ['formats', 'Owned as Kindle · paperback'],
      ['subjects', 'Fiction · Health, Mind & Body'],
      ['card-links', 'Search Open Library'],
      ['held-close-foot', 'Close the book'],
    ]);
    expect([...right.children].slice(0, 5).map((node) => node.localName)).toEqual(
      Array.from({ length: 5 }, () => 'p'),
    );
  });

  it('puts the title and the author on the left page, as a heading and a line', () => {
    const { left } = pagesOf({ title: 'Тихий сад 🌿', author: 'Инес & Co "Марлоу"' });
    expect([...left.children].slice(1).map((node) => [node.localName, node.textContent])).toEqual([
      ['h2', 'Тихий сад 🌿'],
      ['p', 'Инес & Co "Марлоу"'],
    ]);
  });

  it('keeps the Thoughts out of the accessibility tree until they arrive', () => {
    const pages = pagesOf({ thoughts: true }, true);
    const slot = pages.right.querySelector<HTMLElement>('div.held-thoughts');
    expect(slot?.hidden).toBe(true);

    pages.showThoughts(['One.', 'Two.'], false);
    expect(slot?.hidden).toBe(false);
    expect([...(slot?.children ?? [])].map((node) => [node.localName, node.textContent])).toEqual([
      ['p', 'Thoughts'],
      ['p', 'One.'],
      ['p', 'Two.'],
      ['hr', ''],
    ]);
  });
});

describe('the links out', () => {
  it('opens each in a new tab that cannot reach back to this page', () => {
    for (const link of [...linksOf(IDENTIFIED), ...linksOf({})]) {
      expect(link.target).toBe('_blank');
      expect(link.rel.split(' ')).toEqual(expect.arrayContaining(['noopener', 'noreferrer']));
    }
  });

  it('draws a mark for each provider, named by the link and hidden itself', async () => {
    // A fresh module, whose marks are not parsed yet; then twice, because each is parsed once and
    // copied for every later book.
    vi.resetModules();
    const fresh = await import('./card.ts');
    const drawn = (): HTMLAnchorElement[] => [
      ...fresh.linksRow(providerLinks(book(IDENTIFIED))).querySelectorAll('a'),
    ];
    for (const links of [drawn(), drawn()]) {
      expect(links.map((link) => link.title)).toEqual([
        'Open Library',
        'Google Preview',
        'Apple Books',
      ]);
      for (const link of links) {
        expect([...link.childNodes].map((node) => (node as Element).localName)).toEqual(['svg']);
        const mark = link.querySelector('svg');
        expect(mark?.getAttribute('aria-hidden')).toBe('true');
        expect(mark?.getAttributeNames()).not.toContain('');
      }
      const shapes = links.map((link) => link.querySelector('path')?.getAttribute('d'));
      expect(new Set(shapes).size).toBe(3);
    }
  });

  it('names the search link by its own words', () => {
    const [link, ...more] = linksOf({});
    expect(more).toEqual([]);
    expect(link?.textContent).toBe('Search Open Library');
    expect(link?.querySelector('svg')).toBeNull();
  });
});

describe('the controls that close the book', () => {
  it('draws each icon, so the bare arrow is a control a visitor can see', () => {
    const { closeArrow, closeFoot } = pagesOf({});
    for (const button of [closeArrow, closeFoot]) {
      const icon = button.querySelector('svg');
      expect(icon?.namespaceURI).toBe('http://www.w3.org/2000/svg');
      expect(icon?.getAttribute('stroke')).toBe('currentColor');
      expect(icon?.getAttributeNames()).not.toContain('');
      const paths = [...(icon?.children ?? [])];
      expect(paths.map((path) => path.localName)).toEqual(['path', 'path']);
      for (const path of paths) expect(path.getAttribute('d')).toMatch(/^[Mm]\d/);
    }
    expect(closeFoot.querySelector('span')?.textContent).toBe('Close the book');
  });
});

describe('rooted', () => {
  it('reads a library path from the site root, and leaves a rooted one alone', () => {
    expect(rooted('held-covers/a.webp')).toBe('/held-covers/a.webp');
    expect(rooted('/held-covers/a.webp')).toBe('/held-covers/a.webp');
  });
});
