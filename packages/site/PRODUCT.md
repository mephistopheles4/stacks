# Product

<!-- impeccable:product-schema 1 -->

The Stacks site, for the [impeccable](https://github.com/pbakaus/impeccable) design skill. Nothing
in the build or the checks reads this file. What the whole project is lives in
[`AGENTS.md`](../../AGENTS.md) and [`docs/library-brief.md`](../../docs/library-brief.md); where they
and this file disagree, they win. How the site looks is in [`DESIGN.md`](DESIGN.md).

## Platform

web

## Users

First, friends the owner shares the link with. They open it out of curiosity, often on a phone and
for a few minutes, to look around someone's library and pick up a book. They have never seen the
page before and nobody is there to explain it.

Second, the owner, who sees their own reading there, at a desk or on a phone.

## Product Purpose

It turns a folder of book notes into a room with the books in it. A visitor looks around, takes a
book off the shelf, opens it, reads its details and what the owner wrote about it, and puts it back.
They can stand the bookcase in another room, and ask the library a question.

It works when a friend picks up a book without being told how, and stays to look at a second one.

## Positioning

The shelf is generated from the owner's own notes, never arranged by hand: adding a book to the
notes is what puts it on the shelf. It has no account, no feed and no database behind it.

## Operating Context

- A public link, `noindex`, opened on a phone, a tablet or a desktop.
- The 3D picture fills the window. The page's own controls sit over its edges.
- The picture behind a control can be any colour: it changes with the room and with where the
  visitor has turned.
- The rooms are a fixed list, one loaded at a time; picking another opens the page again.

## Capabilities and Constraints

- Astro with plain TypeScript and three.js. No interface framework, and no web font is loaded.
- A strict content security policy: styles come from the stylesheet, never from inline attributes.
- Text from a book note is set as text, never as markup.
- The *powered by Google* graphic and the Attribution link are on the page from the first load, at
  every size, and must not be its most prominent element.
- Every asset a room is baked from is credited by name, with its creator, licence and what was
  changed. Some licences require it, so no row may be cut or hidden.
- Words the project uses in a narrow sense, such as *room*, *shelved* and *Thoughts*, are in
  [`CONTEXT.md`](../../CONTEXT.md).

## Brand Commitments

- The name is `stacks`, in lower case, beside its four-bar mark.
- Notices are written in plain sentences and claim no more than is true.

## Evidence on Hand

- The rooms' credits: `rooms/<id>/credits.json` and `rooms/<id>/inputs.json`.
- An invented fixture library for screenshots: `fixtures/vault`, and `pnpm fixtures:50`.
- There are no visitor numbers, quotes or reviews to show. Do not invent any.

## Product Principles

1. **The room leads.** Controls stay small and quiet, and are always easy to find and tap.
2. **A stranger can use it.** Nothing on the page needs an explanation first.
3. **Say what is true.** A notice or a credit never claims more than the project can show.
4. **Private stays private.** Nothing on the page hints at a book or a note that was held back.

## Accessibility & Inclusion

WCAG 2.2 AA for every control and notice, with tap targets of 44 by 44 CSS pixels. Everything a
mouse can do to a control, a keyboard can do, with a focus ring that shows on any room. Motion
respects `prefers-reduced-motion`.
