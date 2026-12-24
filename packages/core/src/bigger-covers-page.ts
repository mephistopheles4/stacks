import type { CoverOffer } from './bigger-covers.ts';

/**
 * The page the owner compares covers on: a local file, no scripts, nothing
 * loaded from the internet. Every word on it is escaped, because the matched
 * title and author are a provider's text.
 */
export function comparisonPage(offers: readonly CoverOffer[]): string {
  const rows = offers.map((offer, index) => {
    const found = `${offer.foundTitle}${offer.foundAuthor === undefined ? '' : `, ${offer.foundAuthor}`}`;
    return `<section>
<h2>${String(index + 1)}. ${escapeHtml(offer.title)}</h2>
<div>
${figure(offer.oldImage, 'Now', offer.oldSize)}
${figure(offer.newImage, `New, from ${offer.source}`, offer.newSize)}
</div>
<p>${escapeHtml(offer.source)} calls it: ${escapeHtml(found)}</p>
</section>`;
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bigger covers</title>
<style>
:root { color-scheme: light dark; }
body { font: 1rem/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 60rem; padding: 0 1rem; }
section { border-top: 1px solid; padding: 1rem 0; }
div { display: flex; gap: 1rem; }
figure { flex: 1; margin: 0; }
img { max-height: 32rem; max-width: 100%; }
</style>
</head>
<body>
<h1>Bigger covers</h1>
<p>Check that each new cover is the right book and your edition of it. Nothing changes until you say yes in the terminal.</p>
${rows.join('\n')}
</body>
</html>
`;
}

function figure(
  image: string,
  label: string,
  size: { readonly width: number; readonly height: number },
): string {
  const caption = `${label}, ${String(size.width)} × ${String(size.height)}`;
  return `<figure><img src="${escapeHtml(image)}" alt="${escapeHtml(label)}"><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
