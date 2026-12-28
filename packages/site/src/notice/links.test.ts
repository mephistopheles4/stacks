import { describe, expect, it } from 'vitest';
import { creditsAnchor, NOTICE_LINK_SELECTOR, noticeFor, type ClickRead } from './links.ts';

/** A plain left-click, which is what opens a notice (site-notices C2). */
const plain: ClickRead = {
  button: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};

describe('noticeFor: which notice a click opens', () => {
  it('opens the attribution notice for a plain click on /attribution', () => {
    expect(noticeFor('/attribution', plain)).toBe('attribution');
  });

  it('opens the privacy notice for a plain click on /privacy', () => {
    expect(noticeFor('/privacy', plain)).toBe('privacy');
  });

  it('opens the 3D credits for a plain click on the attribution page’s #credits link (#621)', () => {
    expect(noticeFor('/attribution#credits', plain)).toBe('credits');
    expect(noticeFor('/attribution#credits', { ...plain, ctrlKey: true })).toBeUndefined();
  });

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['the middle button', { button: 1 }],
    ['the right button', { button: 2 }],
    ['a click that something already handled', { defaultPrevented: true }],
  ] as const)('leaves %s to the browser', (_, change) => {
    expect(noticeFor('/attribution', { ...plain, ...change })).toBeUndefined();
    expect(noticeFor('/privacy', { ...plain, ...change })).toBeUndefined();
  });

  it.each([
    ['no href at all', null],
    ['the shelf', '/'],
    ['a trailing slash', '/attribution/'],
    ['a fragment', '/attribution#google'],
    ['a query', '/privacy?x=1'],
    ['another origin', 'https://example.com/attribution'],
    ['the absolute form of our own address', 'http://localhost/privacy'],
    ['another path', '/privacy-policy'],
    ['the case-changed path', '/Attribution'],
    ['a name every object inherits', 'constructor'],
  ])('is not a notice link: %s', (_, href) => {
    expect(noticeFor(href, plain)).toBeUndefined();
  });
});

describe('NOTICE_LINK_SELECTOR: the links the Ask drawer stays open for', () => {
  it('names every link that opens a notice, and no other', () => {
    const hrefs = [...NOTICE_LINK_SELECTOR.matchAll(/a\[href="([^"]*)"\]/g)].map(
      ([, href]) => href,
    );
    expect(hrefs.map((href) => noticeFor(href ?? null, plain)).sort()).toEqual([
      'attribution',
      'credits',
      'privacy',
    ]);
  });
});

describe('creditsAnchor: a link to one room inside the 3D credits', () => {
  it('names the heading a plain click goes to', () => {
    expect(creditsAnchor('#credits-reading-corner', plain)).toBe('credits-reading-corner');
  });

  it.each([null, '#', '#credits', '#credits-', '#other', '/attribution#credits-hall'])(
    'is not such a link: %s',
    (href) => {
      expect(creditsAnchor(href, plain)).toBeUndefined();
    },
  );

  it('leaves a modified click to the browser', () => {
    expect(creditsAnchor('#credits-hall', { ...plain, ctrlKey: true })).toBeUndefined();
  });
});
