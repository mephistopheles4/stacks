---
name: Stacks
description: Quiet walnut controls at the edges of a lit 3D room full of books.
colors:
  room-dark: "#1a1613"
  walnut-plate: "#1f1610"
  walnut-raised: "#2c2017"
  walnut-edge: "#4a3323"
  walnut-edge-raised: "#58402d"
  cream: "#f2e8dc"
  parchment: "#c9b8a4"
  linen: "#e0d2c0"
  link-linen: "#e8dccd"
  dust: "#a89684"
  brass: "#d3a35f"
  brass-light: "#e8c88f"
  paper: "#ece2cf"
  book-ink: "#2b2520"
  book-ink-dim: "#5d5347"
typography:
  wordmark:
    fontFamily: "'IBM Plex Mono', ui-monospace, 'Cascadia Mono', 'Segoe UI Mono', 'Roboto Mono', monospace"
    fontSize: "clamp(1.5rem, 4vw, 2.25rem)"
    fontWeight: 500
    letterSpacing: "-0.02em"
  credits-room:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.3
  notice-heading:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  notice-body:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.6
  control:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "0.875rem"
  control-small:
    fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: "0.75rem"
  answer:
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif"
    fontSize: "1rem"
    lineHeight: 1.5
  book-page:
    fontFamily: "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif"
    fontSize: "18px"
    lineHeight: 1.55
rounded:
  plate: "22px"
  box: "14px"
  bubble: "12px"
  suggestion: "10px"
  page-button: "6px"
spacing:
  edge: "clamp(1rem, 4vw, 2.5rem)"
  tap: "44px"
components:
  plate:
    backgroundColor: "{colors.walnut-plate}"
    rounded: "{rounded.plate}"
    height: "44px"
  ask-button:
    backgroundColor: "{colors.walnut-plate}"
    textColor: "{colors.cream}"
    typography: "{typography.control}"
    rounded: "{rounded.plate}"
    height: "44px"
    padding: "0 1rem"
  ask-button-hover:
    textColor: "{colors.brass}"
  room-picker:
    backgroundColor: "{colors.walnut-plate}"
    textColor: "{colors.cream}"
    typography: "{typography.control}"
    rounded: "{rounded.plate}"
    height: "44px"
  room-picker-hover:
    textColor: "{colors.brass}"
  attribution-link:
    textColor: "{colors.dust}"
    typography: "{typography.control-small}"
    height: "44px"
  attribution-link-hover:
    textColor: "{colors.cream}"
---

# Design System: Stacks

Written from the code as it is, for the [impeccable](https://github.com/pbakaus/impeccable) design
skill. The code wins where the two disagree. `.impeccable/design.json` repeats parts of this file for
the skill's own tools: change both together. Who the site is for is in [`PRODUCT.md`](PRODUCT.md).

## Overview

**Creative North Star: "The lit room"**

The page is a dark house with one lit room in it. The room and its books hold all the light and all
the colour; everything the page adds is dark walnut at the edges, the shade of furniture nobody
looks at until they need it. A visitor should remember the books and the room, and should never have
to hunt for a control.

The text of a notice is the one place where words lead. It is set large, in one column, on the same
dark ground, with the room out of the way.

**Key Characteristics:**

- One full-window 3D picture, with controls only at its corners and bottom edge.
- Warm browns and cream, never pure black, white or grey, except where another company's mark
  requires it.
- One accent, brass, for the Ask feature and for a control that is being pointed at.
- System fonts only.

## Colors

Browns taken from wood and lamplight, with cream for what matters and a dusty tan for what does not.

### Primary

- **Brass** (#d3a35f): the Ask panel's title and book links, and a control's edge and text on hover.
- **Light brass** (#e8c88f): the one filled button, Send.

### Neutral

- **Room dark** (#1a1613): the page behind everything, and the notice pages.
- **Walnut plate** (#1f1610): the backing of the controls over the picture, and the Ask panel. A held
  book's own two controls sit on room dark, part see-through.
- **Raised walnut** (#2c2017): a surface on top of the panel, such as a question or the text box.
- **Walnut edge** (#4a3323) and **raised walnut edge** (#58402d): the one-pixel line round each.
- **Cream** (#f2e8dc): text a visitor acts on or reads first.
- **Parchment** (#c9b8a4), **linen** (#e0d2c0) and **link linen** (#e8dccd): a notice's body, its
  headings and its links.
- **Dust** (#a89684): labels, hints and quiet links.
- **Paper** (#ece2cf), **book ink** (#2b2520) and **dim book ink** (#5d5347): the pages of a book in
  the visitor's hand, and nowhere else.

### Named Rules

**The Plate Rule.** Text over the 3D picture sits on a dark backing, a walnut plate for anything new.
The picture can be any colour behind it. The `stacks` wordmark is the one exception.

**The Two Worlds Rule.** Paper and ink belong to the book. Walnut and cream belong to the page. A
control never borrows the book's colours, nor a book page the walnut.

## Typography

- **Wordmark:** IBM Plex Mono where the visitor has it, else their own monospace. It is for the name
  and for a notice's title.
- **Controls and notices:** the visitor's system sans.
- **Answers and book pages:** an old-style serif from the visitor's own machine, because those are read
  like a book.

### Hierarchy

- **Notice title** (500, `clamp(1.5rem, 4vw, 2.25rem)`, 1.25): one per notice, in the wordmark's face.
- **Room name** (600, 1.375rem, 1.3, cream): a room in the 3D credits, above its two sections.
- **Notice heading** (600, 1.125rem, 1.4): the sections of a notice.
- **Notice body** (400, 1.125rem, 1.6, at most 65 characters a line).
- **Control** (400, 0.875rem) and **small control** (400, 0.75rem): what sits on a plate.

## Layout

The picture fills the window and does not scroll. The name is at the top left, a held book's controls
at the top right, the attribution links at the bottom left and the Ask button at the bottom right,
each `clamp(1rem, 4vw, 2.5rem)` from the edges, or `clamp(0.75rem, 3vw, 1.5rem)` for a held book's. The room picker is centred at the bottom: in the same
row from 52rem wide, in a row of its own above the others below that. It goes away while a book is in
hand, and while the Ask panel is open in a window at most 68rem wide.

The Ask panel is at most 27rem wide, against the right edge. A notice is one column of at most 40rem.

## Elevation & Depth

There are no shadows in the page's own controls. Depth comes from the picture behind them, a
one-pixel walnut edge, and one lighter step of walnut for a surface on top of another.

## Shapes

Controls over the picture are full pills: 22px corners on a 44px height. Inside the Ask panel the
corners tighten with the size of the thing: 14px for the text box, 12px for a question, 10px for a
suggestion. A button on a book's page has 6px corners. Icon buttons are circles.

## Components

### Plates

Quiet and solid: `#1f1610` with a one-pixel `#4a3323` edge, a pill 44px high. The class is `.plate`,
in `src/pages/index.astro`.

### Ask button

An icon and words. Cream on a plate; edge and text turn brass on hover
and keyboard focus.

### Room picker

A native `select` on a plate: "Room" in dust, the room's name in cream, edge and name brass on hover.
The focus ring goes round the whole plate. Where the browser allows it, a key opens the list and does
not change the room by itself, since a pick opens the page again. Its text is 1rem on a touch screen, so iOS does not zoom.

### Attribution links

Dust-coloured text, 0.75rem, on one plate with Google's graphic. They turn cream on hover and focus.
The graphic keeps Google's own colours at 80%.

### Notices

A dialog over the shelf, and a page of the same text at `/attribution` and `/privacy`. Links are
underlined. The close button stays in the top right corner while the text scrolls. Closing puts focus
back on the link that opened it.

### The held book

The signature piece: a real page of paper, placed in the 3D scene, with its own ink, serif and
buttons. It arrives closed and the visitor opens it.

A page is laid out 460px wide and drawn smaller, so its sizes are larger than what shows: 18px for
reading, 18px for details and 63px for a target, and 22px, 20px and 73px on a phone. Judge them on
the screen, where details should be 12.5px or more and a target 44px, for the tallest book too. Secondary ink is `#5d5347`. A mark
is a round target whose edge shows when it is pointed at. A link in words is underlined.

## Do's and Don'ts

### Do:

- **Do** put anything new over the picture on a `.plate`, 44px high.
- **Do** keep every new tap target at least 44 by 44 pixels. The Ask panel's close and send buttons
  are 36.
- **Do** give every control a visible keyboard focus: a 2px ring, 2px away, cream (#f2e8dc) on
  walnut and book ink (#2b2520) on a book's page. Two rings differ: a thing to click in the room and
  the "Find a light" button have a 3px ring in lamp yellow (#ffd9a0), 2px away, and the first also has
  a dark band behind it, because it lies on the picture.
- **Do** keep body text at 4.5:1 contrast or more against its plate, and a notice's at 7:1.
- **Do** add no motion that is not switched off by `prefers-reduced-motion`.

### Don't:

- **Don't** set text straight on the 3D picture.
- **Don't** use brass for decoration; it means "ask", or "you are pointing at this".
- **Don't** recolour, crop or outshine Google's graphic, or recolour GitHub's mark.
- **Don't** load a web font, or anything from another site. Cloudflare's check in the Ask panel is the
  one exception.
- **Don't** give the page's controls a shadow, a blur or a gradient.
