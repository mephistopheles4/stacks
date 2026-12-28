import { describe, expect, it } from 'vitest';
import type { CoverOffer } from './bigger-covers.ts';
import { comparisonPage } from './bigger-covers-page.ts';

const offer = (over: Partial<CoverOffer>): CoverOffer => ({
  title: 'The Tidal Engine',
  sourcePath: 'Library/The Tidal Engine.md',
  cover: 'the-tidal-engine.jpg',
  source: 'apple-books',
  foundTitle: 'The Tidal Engine',
  oldImage: '1-old.jpeg',
  newImage: '1-new.jpeg',
  oldSize: { width: 200, height: 300 },
  newSize: { width: 800, height: 1200 },
  oldHash: '',
  newBytes: Buffer.alloc(0),
  ...over,
});

const sections = (html: string): string[] => html.split('<section>').slice(1);

describe('comparisonPage', () => {
  it('numbers each book as the terminal asks about it, over its own two pictures', () => {
    const [first, second] = sections(
      comparisonPage([
        offer({}),
        offer({ title: 'Salt', oldImage: '2-old.png', newImage: '2-new.png' }),
      ]),
    );

    expect(first).toContain('<h2>1. The Tidal Engine</h2>');
    expect(second).toContain('<h2>2. Salt</h2>');
    expect(second).toMatch(/src="2-old\.png".*\n.*src="2-new\.png"/);
  });

  it('says which picture is the old one, who has the new one, and how big each is', () => {
    const [section] = sections(comparisonPage([offer({})]));

    expect(section).toMatch(/1-old\.jpeg.*<figcaption>Now, 200 × 300</);
    expect(section).toMatch(/1-new\.jpeg.*<figcaption>New, from apple-books, 800 × 1200</);
  });

  it("gives the provider's own words for the book, whole and never as markup", () => {
    const found = (over: Partial<CoverOffer>): string | undefined =>
      /calls it: (.*)<\/p>/.exec(comparisonPage([offer(over)]))?.[1];

    expect(found({ foundTitle: 'Salt' })).toBe('Salt');
    expect(found({ foundTitle: `Salt & "Sea" <i>'s`, foundAuthor: 'M. Voss' })).toBe(
      'Salt &amp; &quot;Sea&quot; &lt;i&gt;&#39;s, M. Voss',
    );
  });
});
