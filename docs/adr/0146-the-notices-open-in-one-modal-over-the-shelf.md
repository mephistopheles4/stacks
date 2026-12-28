# ADR-0146 — The attribution and privacy notices open in one modal over the shelf

**Date:** 2026-11-08
**Status:** accepted. The lead decided it, relayed under the owner's standing goal for the
issue (decisions 284, 298, 302 and 312, logged in the spec's section 11), and the owner settled
the type on 2026-11-08 ("18px at 7:1 or better stands"). Each can be overridden. The spec is
[notice-modals.md](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/notice-modals.md),
revision 3, [#536](https://github.com/mephistopheles4/stacks/issues/536); marks below such as N4 and R4
are that document's.

## Decision

The shelf's Attribution link and the Ask drawer's Privacy link open their notice in one native
`<dialog>`, `showModal()`, that holds each notice as a panel. The 3D credits are a third panel, opened
by a link to `/attribution#credits`. `/attribution` and `/privacy`
stay as pages, `noindex` and working with no script. The reason is the page variable: the Ask
chat's memory is a page variable ("not stored", D2 of the Ask spec,
[`ask-the-library.md`](https://github.com/mephistopheles4/stacks/blob/2681f61886d6702fafe78d2dbec9a699c4a21387/docs/spec/ask-the-library.md)), so leaving the page loses the conversation and a held book. A modal over the shelf
keeps both.

- **The text exists once**, in `AttributionNotice.astro`, `PrivacyNotice.astro` and
  `CreditsNotice.astro`, used by the two pages and the modal alike; `PrivacyNotice` carries the analytics paragraphs with it. The
  type is one component, `NoticeBody.astro`, at 1.125rem and a line-height of 1.6, 9.31:1 against
  the page, where the pages were 16px at 6.30:1.
- **The modal's copy is rendered into `index.html`**, not fetched when opened. A fetch is a
  request, can fail offline, and would parse markup from a response, which needs `innerHTML`.
  The cost is that the text sits in two documents, which the public-build `privacy` rule reads
  as it reads `/privacy` (the panel `notice-privacy`).
- **The links stay plain links.** A plain left-click on `/attribution` or `/privacy` opens the
  modal and `preventDefault` runs only after `showModal()` has succeeded; a modified or
  non-primary click is the browser's, as before, and a failure leaves the link to navigate.
- **The drawer's Privacy link keeps `target="_blank" rel="noopener"`** as its failure fallback,
  because a fallback that navigated in place would end the chat, which is the loss this exists
  to stop. With the dialog removed, the drawer link opens a new tab and the thread stays in the
  original one, and the shelf link navigates. That was checked once, by planting it, and no
  standing check holds it.
- **Keys and clicks behind it reach nothing.** The drawer's Escape listener and the shelf's whole
  keydown handler return when a notice is open or the key was already handled, and the drawer's
  outside-click rule ignores a press while one is open and counts a notice link as inside.
- **No change to rendering:** no blur, no animation on the backdrop, no pause of the render
  loop, no new light. Nothing checks this: the draw count with a notice open went with G61, and
  the phone run with the hand-run phone check
  ([ADR-0244](./0244-the-hand-run-phone-check-is-retired.md)).
- **Apple's credit line stays in both places**, shown once at a time, from the one source (the
  lead's decision 284). Apple asks for it "only once in your communication or website"; it is
  displayed once and sits in two documents. The owner can override. Fetching the notice instead
  of rendering it into the page would be a new design, not a revert of this one.

## What is not checked, on purpose

- **The closed book still opens no dialog**
  ([ADR-0138](./0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md)); a notice is a
  different thing. No check refuses another `<dialog>` on the page.
- **Three files in `packages/site/src/notice/` are excluded from mutation**, `modal.ts`,
  `start.ts` and `open.ts`, each with its own mechanism in `stryker.scopes.json`: the project's
  Vitest environment is `node`, which has no `<dialog>`, and `start.ts` is imported only by an
  `.astro` file. The choices of which click opens and where Tab goes live in `links.ts` and
  `focus.ts`, which are measured. Five decisions stay in `modal.ts`. Three are held by
  `modal.test.ts` under happy-dom, each shown red against a planted break: `preventDefault` waits
  for `showModal()` to succeed (N4), a press which began in the text does not close the modal (N9),
  and a link to a room in the 3D credits moves focus there and leaves the address alone. The same
  file holds the fourth, that the dialog's label follows the panel shown. The fifth, the focus
  restored on close, is held by nothing.

## Not decided here

The browser's Back button while a notice is open is not handled (spec residual R4): the modal
makes no history entry, and a Back leaves the shelf as it does with the drawer open. The Google
"powered by" graphic stays under the modal's backdrop while it is open (R6), accepted by the
lead; it is displayed on load and the modal is one gesture from dismissal.

## How this was decided

- **2026-12-28** — brought up to date (STACKS-67): the 3D credits joined as a third panel, and the
  checks the page cited went with the headless-browser gate and the hand-run phone check.
