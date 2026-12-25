// @vitest-environment happy-dom
//
// The two decisions `modal.ts` keeps that nothing else reads: a click is only taken once the
// dialog is really open (site-notices C3), and a press that began in the text does not close
// the modal when it ends on the backdrop (C9). `// @vitest-environment` selects the DOM for
// this file alone.
//
// One mount for the whole file, because `mountNotices` adds its listeners to the document and
// a second mount would leave the first one's dialog answering the same clicks.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountNotices } from './modal.ts';

let dialog: HTMLDialogElement;
let link: HTMLAnchorElement;

/** An element with an id, optional text and its children: the site builds every node from text. */
function node(
  tag: string,
  id: string,
  text = '',
  children: readonly Node[] = [],
  attributes: Readonly<Record<string, string>> = {},
): HTMLElement {
  const element = document.createElement(tag);
  element.id = id;
  element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

beforeAll(() => {
  const heading = (id: string, text: string): HTMLElement =>
    node('h1', id, text, [], { tabindex: '-1' });
  link = node('a', 'shelf-link', 'Attribution', [], { href: '/attribution' }) as HTMLAnchorElement;
  dialog = node(
    'dialog',
    'notice-dialog',
    '',
    [
      node('div', 'sheet', '', [
        node('button', 'notice-close', '', [], { type: 'button', 'aria-label': 'Close' }),
        node('section', 'notice-attribution', '', [
          heading('notice-attribution-title', 'Attribution'),
          node('p', 'text', 'Text.'),
        ]),
        node('section', 'notice-privacy', '', [heading('notice-privacy-title', 'Privacy')], {
          hidden: '',
        }),
        node(
          'section',
          'notice-credits',
          '',
          [
            heading('notice-credits-title', '3D credits'),
            node('a', 'credits-jump', 'Hall', [], { href: '#credits-hall' }),
            node('h2', 'credits-hall', 'Hall', [], { tabindex: '-1' }),
            node('a', 'hall-asset', 'Desk', [], { href: 'https://example.org/desk' }),
            node('a', 'hall-rug', 'Rug', [], { href: 'https://example.org/rug' }),
            node('a', 'credits-back', 'Back to attribution', [], { href: '/attribution' }),
          ],
          { hidden: '' },
        ),
      ]),
    ],
    { 'aria-labelledby': 'notice-attribution-title' },
  ) as HTMLDialogElement;
  document.body.append(link, dialog);
  mountNotices(document, window);
});

beforeEach(() => {
  if (dialog.open) dialog.close();
});

/** A plain left-click on `target`, as the page receives it, and whether something cancelled it. */
function click(target: Element): boolean {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('mountNotices: a click is taken only once the dialog is open', () => {
  it('opens the dialog and cancels the click that opened it', () => {
    expect(click(link)).toBe(true);
    expect(dialog.open).toBe(true);
  });

  it('leaves the click to the browser when the dialog will not open, so the link navigates', () => {
    const refuse = vi.spyOn(dialog, 'showModal').mockImplementation(() => {
      throw new Error('a dialog that will not open');
    });
    try {
      expect(click(link)).toBe(false);
      expect(dialog.open).toBe(false);
    } finally {
      refuse.mockRestore();
    }
  });
});

describe('mountNotices: the 3D credits are a panel of this modal (#621)', () => {
  const creditsLink = (): HTMLAnchorElement =>
    node('a', 'credits-link', 'see the 3D credits', [], {
      href: '/attribution#credits',
    }) as HTMLAnchorElement;
  const shown = (id: string): boolean => !(document.getElementById(id) as HTMLElement).hidden;

  it('opens on the credits link from the attribution panel, then comes back by the way back link', () => {
    const inside = creditsLink();
    (document.getElementById('text') as HTMLElement).append(inside);
    click(link);
    expect(shown('notice-attribution')).toBe(true);
    expect(click(inside)).toBe(true);
    expect(dialog.open).toBe(true);
    expect(shown('notice-credits')).toBe(true);
    expect(shown('notice-attribution')).toBe(false);
    expect(dialog.getAttribute('aria-labelledby')).toBe('notice-credits-title');
    expect(click(document.getElementById('credits-back') as HTMLElement)).toBe(true);
    expect(shown('notice-attribution')).toBe(true);
    expect(shown('notice-credits')).toBe(false);
    inside.remove();
  });
});

describe('mountNotices: the links to a room inside the 3D credits', () => {
  const openCredits = (): void => {
    const inside = node('a', 'credits-link', 'see the 3D credits', [], {
      href: '/attribution#credits',
    });
    (document.getElementById('text') as HTMLElement).append(inside);
    click(link);
    click(inside);
    inside.remove();
  };
  const tab = (shiftKey: boolean): string | undefined => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true }));
    return document.activeElement?.id;
  };

  it('goes to the room, and adds nothing to the address or the history', () => {
    const hall = document.getElementById('credits-hall') as HTMLElement;
    const scroll = vi.spyOn(hall, 'scrollIntoView').mockImplementation(() => undefined);
    const entries = history.length;
    openCredits();
    expect(click(document.getElementById('credits-jump') as HTMLElement)).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(hall);
    expect(dialog.open).toBe(true);
    expect(location.hash).toBe('');
    expect(history.length).toBe(entries);
    scroll.mockRestore();
  });

  it.each([
    [false, 'hall-asset'],
    [true, 'credits-jump'],
  ])('goes on from the room it went to (Shift+Tab: %s)', (backwards, expected) => {
    openCredits();
    click(document.getElementById('credits-jump') as HTMLElement);
    expect(tab(backwards)).toBe(expected);
  });

  it('leaves a link to a room that is not there to the browser', () => {
    const stray = node('a', 'stray', 'Attic', [], { href: '#credits-attic' });
    (document.getElementById('text') as HTMLElement).append(stray);
    click(link);
    expect(click(stray)).toBe(false);
    stray.remove();
  });
});

describe('mountNotices: the backdrop closes the modal only for a press that began on it', () => {
  const press = (target: Element): void => {
    target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  };

  it('stays open when the press began in the text and the click lands on the dialog', () => {
    click(link);
    press(document.getElementById('text') as HTMLElement);
    click(dialog);
    expect(dialog.open).toBe(true);
  });

  it('closes when the press and the click are both on the backdrop', () => {
    click(link);
    press(dialog);
    click(dialog);
    expect(dialog.open).toBe(false);
  });
});
