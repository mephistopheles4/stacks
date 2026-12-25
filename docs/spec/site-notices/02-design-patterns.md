# Site notices design patterns

What the site owes its data providers, what it tells visitors about their data, and the
optional visit counter. What each rule promises, and the test behind it, is in the
[claims](04-claims.md).

<!-- toc -->

- [A notice has one text](#a-notice-has-one-text)
- [The links stay plain links](#the-links-stay-plain-links)
- [The modal owns keys and clicks while it is open](#the-modal-owns-keys-and-clicks-while-it-is-open)
- [Google's graphic is always on the shelf](#googles-graphic-is-always-on-the-shelf)
- [Analytics is one switch, read once](#analytics-is-one-switch-read-once)
- [One module sends, and it sends little](#one-module-sends-and-it-sends-little)

<!-- /toc -->

## A notice has one text

`AttributionNotice.astro`, `PrivacyNotice.astro` and `CreditsNotice.astro` each hold the only copy
of their text. The pages `/attribution` and `/privacy` use them, and so does the modal over the
shelf. The condition for the Plausible paragraph sits inside `PrivacyNotice.astro`, so the page and
the modal cannot tell a visitor two different things. Change a notice there and nowhere else.
[One modal](../../adr/0146-the-notices-open-in-one-modal-over-the-shelf.md)

The type is shared too. `NoticeBody.astro` sets size, colour and headings, and `NoticePage.astro`
keeps layout only. A text rule put in `NoticePage.astro` would change the page and not the modal.

## The links stay plain links

The modal is an addition to two real pages. Its one click listener takes a plain left click on an
exact `href`, and cancels the click only after the dialog has opened. If anything fails, the link
navigates. Inside the open modal it also takes a link to a room in the 3D credits, and moves focus
and the scroll to that room without touching the address. The Ask drawer's Privacy link also keeps `target="_blank"`, because going to another page
in the same tab would end the conversation, which lives in a page variable.
[One modal](../../adr/0146-the-notices-open-in-one-modal-over-the-shelf.md) ·
[What the page remembers](../../adr/0130-the-page-remembers-two-exchanges-and-sends-them-in-the-user-message.md)

A new notice is a panel in the same dialog: its name and `href` in `links.ts`, its ids in `open.ts`,
its place in the list in `modal.ts`, and its section in `Notices.astro`. The 3D credits were added
this way, with `/attribution#credits` as the address. They list every room in `ROOMS` under its name,
from the two files in its build folder that `room-credits.ts` names, and the attribution notice's
sentence about the rooms is made from the same list.

## The modal owns keys and clicks while it is open

The Ask drawer and the shelf each listen for keys on their own, so each asks `noticeIsOpen` before it
acts. Both also check `event.defaultPrevented`, because the modal may have closed itself before their
listener runs. Remove either check and one Escape can close the modal and the drawer together, or put
the held book back. `noticeIsOpen` reads the dialog itself, so there is no second copy of the state
([ADR-0146](../../adr/0146-the-notices-open-in-one-modal-over-the-shelf.md)).

The browser's Back button is left alone: opening a notice adds no history entry, so Back does what it
does without one. A reply that arrives in the drawer while a notice is open is not announced to a
screen reader, because the page behind a modal is inert; it is in the thread when the notice closes.

The modal changes nothing about how the shelf is drawn: no blur, no backdrop animation, no pause of
the frame loop. The shelf's drawing is close to what one phone survives
([shadow reader](../../adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)), so a visual
effect here is a risk no check before merge sees ([ADR-0244](../../adr/0244-the-hand-run-phone-check-is-retired.md)).

## Google's graphic is always on the shelf

Book data from Google shapes the spines whether or not a book is open, so the *powered by Google*
graphic is on the page from the first load, under no condition and with no separate phone layout. The
file is Google's own, unchanged, and served by this site; fetching it from Google would send every
visitor's address to Google. The graphic is one duty. A link from each Google book to its Google page
is the other, and neither replaces the other.
[Google's attribution](../../adr/0048-google-attribution-is-a-vendored-page-element.md)

A notice or the Ask drawer can cover the graphic for a while, and on a phone the drawer covers the
whole page. That is accepted, because the graphic is still on the page and one gesture brings it back.
Showing it only at certain times is not.

The graphic and the two links sit on one dark plate, the style the hint, the room picker and the Ask button
wear too,
so a room's colours never show behind the text. On a phone, 30rem wide or less, *View on GitHub* is
the mark alone, with its words kept for a screen reader, so the row stays clear of the Ask button. The
graphic is the same at every width.

Apple's two trademark lines are on `/attribution` because the mark on a book's page is the Apple logo.
Take the mark away and the first line goes with it. Open Library and O'Reilly are thanked by choice;
no term found asks for it. O'Reilly stays in the list because older notes still hold its data.
[Provider marks](../../adr/0050-provider-marks-are-redrawn-monotone.md) ·
[O'Reilly](../../adr/0147-oreilly-is-removed.md)

## Analytics is one switch, read once

`PUBLIC_PLAUSIBLE_DOMAIN` is read by `astro.config.mjs` from the process environment, and the site
gets a plain text constant, `__PLAUSIBLE_DOMAIN__`. The bundler drops the branch behind an empty
constant, which is how an off build holds no tracker at all. So site code reads the constant only in
`analytics/events.ts` and `analytics/on.ts`, and `switch.ts` never names it, because the config and
the deploy script load that file where the constant does not exist.
[Optional Plausible](../../adr/0139-optional-plausible-direct-to-plausible-io.md)

No gate reads the variable's value. `pnpm deploy:site` loads `.env` and then runs the gates, so a
gate that read it would judge a different site on each machine. Each caller passes the state it
built, and the builds made for a gate remove the variable first.

## One module sends, and it sends little

`analytics/events.ts` is the only file that starts the tracker or sends an event. Its name says
nothing about the vendor on purpose: an ad blocker that matched a shared file by name would stop the
shelf from starting, in an off build too. Its event names and its one property are typed, so a new
event is a change to this file, to the [goals list](../../commands.md#analytics) and to the words of
the privacy notice together.

Every option the module relies on is set by name, so a new default in the package changes nothing
here. `tracker.test.ts` runs the real package with only the network replaced, and fails if an update
sends a field nobody named.

The figures are not trusted data. Plausible takes events from anyone, so they can be forged, and
blockers hide some visits. The policy of an on build also lets code on the page reach any Plausible
account, which the owner accepted.
[What the on shape admits](../../adr/0139-optional-plausible-direct-to-plausible-io.md#what-the-on-shape-admits)

Cloudflare Web Analytics is separate. The zone adds its script to the page, no file here holds it, and
it is turned off in Cloudflare's dashboard. The policy names its origin, and the privacy notice names
it in every build. [The generated policy](../../adr/0065-the-csp-is-generated-not-written.md)
