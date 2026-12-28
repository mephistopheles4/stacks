# Site notices claims

Browser behaviour that only the retired headless check read is marked "Held by no test"
([ADR-0171](../../adr/0171-the-smoke-gate-is-replaced-by-a-three-device-browserstack-check-after-merge.md)).

## The pages and the modal

**C1.** `/attribution` and `/privacy` are real pages that carry `noindex`, and in a build with analytics off neither holds a module script. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "csp: an off build whose notice page holds a module script". G20 (public-build-artifact) reads `noindex` on every built page; its test, "robots: the shelf would be searchable", plants the defect on the shelf page only. That both pages are built is held by no test.

**C2.** A plain left click on a link whose `href` is exactly `/attribution`, `/privacy` or `/attribution#credits` opens that notice over the shelf; a modified click, another button, a click already handled and any other address are left to the browser. Test: [`packages/site/src/notice/links.test.ts`](../../../packages/site/src/notice/links.test.ts), "opens the attribution notice for a plain click on /attribution" · "opens the privacy notice for a plain click on /privacy" · "opens the 3D credits for a plain click on the attribution page’s #credits link (#621)" · "leaves %s to the browser" · "is not a notice link: %s".

**C3.** The click is cancelled only once the dialog is open, so a dialog that will not open leaves the link to navigate. Test: [`packages/site/src/notice/modal.test.ts`](../../../packages/site/src/notice/modal.test.ts), "opens the dialog and cancels the click that opened it" · "leaves the click to the browser when the dialog will not open, so the link navigates".

**C4.** The Ask drawer's Privacy link keeps `target="_blank" rel="noopener"`, so when the modal cannot open, the page opens in a new tab and the conversation stays. Held by no test.

**C5.** A notice link inside the open modal swaps the panel, and the dialog's accessible name follows the panel shown. Test: [`packages/site/src/notice/modal.test.ts`](../../../packages/site/src/notice/modal.test.ts), "opens on the credits link from the attribution panel, then comes back by the way back link". Focus moves to the new panel's heading; held by no test.

**C6.** Tab and Shift+Tab wrap inside the modal, and focus that is on none of its controls is pulled to one. Test: [`packages/site/src/notice/focus.test.ts`](../../../packages/site/src/notice/focus.test.ts), "wraps Tab on the last control to the first" · "wraps Shift+Tab on the first control to the last" · "pulls focus in when it is on none of the controls, and before them all". The focus move itself is held by no test.

**C7.** Focus starts on the close button and goes back to the link that opened the modal, however the modal was closed. Held by no test.

**C8.** While a notice is open, Escape closes the notice alone, and no other key reaches the Ask drawer or a held book. Held by no test.

**C9.** A press on the backdrop closes the modal, and a press that began in the text does not. Test: [`packages/site/src/notice/modal.test.ts`](../../../packages/site/src/notice/modal.test.ts), "closes when the press and the click are both on the backdrop" · "stays open when the press began in the text and the click lands on the dialog".

**C10.** A press while a notice is open never closes the Ask drawer, and neither does a click on a notice link. Held by no test.

**C11.** Opening or closing a notice makes no request, no history entry and no analytics event. Held by no test.

**C12.** Notice text is 1.125rem, about 9:1 against its background, and the dialog is never taller than the window and scrolls inside itself. Held by no test.

**C13.** Retired with the hand-run phone check ([ADR-0244](../../adr/0244-the-hand-run-phone-check-is-retired.md)). No check asks whether the shelf survives on a phone with a notice open.

## What the notices say

**C14.** `/privacy` names Cloudflare Web Analytics in every build, and names Plausible in a build with analytics on and in no other. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "privacy: the page names Cloudflare in every build and Plausible only when on" · "privacy: a page that omits the Cloudflare paragraph" · "privacy: an off build whose page names Plausible" · "privacy: an on build whose page omits Plausible".

**C15.** The modal's privacy panel is held to the same rule by itself, so words elsewhere on the shelf page cannot satisfy it. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "privacy: a panel that omits the Plausible paragraph while the page names it elsewhere" · "privacy: a page that holds the modal with no privacy panel".

**C16.** In an on build the privacy notice says that Plausible counts page views, source, time on the page, scroll depth, country, device, and the three actions in C29, that it records which book and never a question, and that it sets no cookies and keeps only a daily hash of the address and browser. Held by no test beyond the name in C14. The last part is Plausible's own statement, which nothing here can check.

**C17.** The privacy notice says the picked room is kept in the browser's local storage and stays on the device; what is stored is a room id under one key. The notice does not name one other item kept on the device: after a lost graphics context, `shadow-fallback.ts` stores a time and the graphics card's name. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "writes the id under one key, and reads it back when it is on the list" · "refuses to remember what is not a room". The sentence is held by no test.

**C18.** Every asset a listed room is baked from has a row in the 3D credits under that room's name, or the build stops. Test: [`packages/site/src/notice/credits.test.ts`](../../../packages/site/src/notice/credits.test.ts), "refuses an input with no entry, naming its page", "stops the build on a listed room with no credits" · G75 (room-inputs), [`gates/room-inputs.test.ts`](../../../gates/room-inputs.test.ts), "on an input whose page has no credits.json entry".

## Attribution

**C19.** The *powered by Google* graphic and the Attribution link are on the shelf page from the first load, at every window size, under no condition. Held by no test.

**C20.** The graphic is a file in this repository, so showing it sends nothing to Google. Test: [`gates/repo-hygiene.test.ts`](../../../gates/repo-hygiene.test.ts), "tracks every allowlisted brand file", which holds only that the file is committed. G20 (`public-build-artifact`) pins `img-src` to this site, which is what stops a copy being fetched from Google, and no case plants that defect. That the file is unchanged from Google's, and that the live site serves it, are held by no test.

**C21.** The page of a held book links to Google Books when the book has a `google_volume_id`, and a book whose only id is O'Reilly's gets no provider mark. Test: [`packages/site/src/shelf/provider-links.test.ts`](../../../packages/site/src/shelf/provider-links.test.ts), "ranks them in the merge’s own provider order" · "never renders O’Reilly, however completely the note records it". The test holds that a Google link is there; its address is held by no test.

**C22.** The attribution notice carries Apple's two trademark lines, for the Apple logo and for Apple Books, from one source. Held by no test.

## The analytics switch

**C23.** An unset, empty or blank `PUBLIC_PLAUSIBLE_DOMAIN` is off. Any value of lower-case letters, digits, dots and hyphens is on, ⚠️ `false` and `off` included. Anything else stops the build with a message that names the variable and never the value. Test: [`packages/site/src/analytics/switch.test.ts`](../../../packages/site/src/analytics/switch.test.ts), "is off for %j" · "is on with the trimmed domain" · "throws on %j, naming the variable and never the value".

**C24.** An off build names `plausible.io` in no text file and allows it in no policy; an on build adds that one origin to `connect-src` and changes nothing else. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "csp: an off build holding plausible.io in any file" · "csp: an on-shape page inspected as off — an origin nobody turned on" · "csp: an off-shape page inspected as on — the origin is missing" · "csp: the on shape with anything more than plausible.io is refused".

**C25.** A build made for a gate is always off, whatever the shell or `.env` holds. Test: [`scripts/lib/analytics-gate.test.ts`](../../../scripts/lib/analytics-gate.test.ts), "removes the switch from a parent that holds it, and keeps the rest" · "holds check-public-build.ts to it on every build it starts". The device check's fixture build does the same; held by no test.

**C26.** `pnpm deploy:site` prints which state it builds and proceeds in either, and after the upload it fails when the live shelf page answers with this build's stamp and its `connect-src` is not the one it built. A site it cannot reach is a warning. Test for reading and comparing the policy: [`scripts/lib/edge-probe.test.ts`](../../../scripts/lib/edge-probe.test.ts), "reads connect-src and leaves the hashes out" · "matches the built shape in any order, and never a missing or different one". The printed line and the failure itself are held by no test, and the live notice pages are not read.

## What analytics sends

**C27.** The tracker starts only when the page's host is exactly `stacks.aymandiab.com`, so a local page, a preview and a copy of the site send nothing to Plausible. Test: [`packages/site/src/analytics/events.test.ts`](../../../packages/site/src/analytics/events.test.ts), "never imports the tracker with the build literal empty" · "never imports the tracker on %s" · [`scripts/lib/analytics-gate.test.ts`](../../../scripts/lib/analytics-gate.test.ts), "is the one host the Ask widget is registered for".

**C28.** A started tracker sends page views, time and scroll depth on the page, and the three events in C29. A click on a link out and the address change of a pickup send nothing, and nothing is put on `window` for other script to call. Test: [`packages/site/src/analytics/tracker.test.ts`](../../../packages/site/src/analytics/tracker.test.ts), "scrubs u and r on every request and sends nothing for an outbound click".

**C29.** `Book Picked Up` is asked for once each time a book is picked up off the shelf, from a click or a chat link alike, when it first comes to rest in the hand. Closing it again, or catching it before it is back on the shelf, does not ask again. `Book Opened` is asked for once each time a book comes to rest open, and `Ask Opened` once each time the drawer goes from shut to open. Test for the first: [`packages/site/src/shelf/pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "counting a pick-up", which holds when a pick-up is counted and not that `pickup.ts` sends the event for it. The other two are held by no test. [`scripts/lib/analytics-gate.ts`](../../../scripts/lib/analytics-gate.ts) still holds a tested judge for a browser run, which nothing calls.

**C30.** The only property an event carries is `book`, the book's public id, on the two book events; a value that is not shaped like an id is dropped. No note text, question, answer or setting is sent. Test: [`packages/site/src/analytics/events.test.ts`](../../../packages/site/src/analytics/events.test.ts), "sends a well-formed id as the only property, and drops a malformed one" · [`packages/site/src/analytics/tracker.test.ts`](../../../packages/site/src/analytics/tracker.test.ts), "scrubs u and r on every request and sends nothing for an outbound click".

**C31.** Every page address and referrer sent keeps only `ref`, `source` and the five `utm_` parameters, and no fragment. Test: [`packages/site/src/analytics/events.test.ts`](../../../packages/site/src/analytics/events.test.ts), "keeps exactly the seven campaign parameters" · "drops every other parameter and the fragment" · [`packages/site/src/analytics/tracker.test.ts`](../../../packages/site/src/analytics/tracker.test.ts), "scrubs u and r on every request and sends nothing for an outbound click".

**C32.** The path is sent whole, and the site Worker serves the shelf at every unknown path, so whatever a visitor types after the host reaches Plausible in an on build. The owner accepted this. Held by no test.

**C33.** An event asked for before the tracker is ready is dropped and never sent later, and a blocked or failed download of the tracker leaves every event doing nothing. Test: [`packages/site/src/analytics/events.test.ts`](../../../packages/site/src/analytics/events.test.ts), "drops events before the tracker is ready, but records the attempt" · "survives a failed import: unstarted, events are no-ops, no unhandled rejection".

**C34.** `window.__shelf.attempted()` lists the first 200 events asked for, sent or not, in memory only, and nothing sends that list. Test: [`packages/site/src/analytics/events.test.ts`](../../../packages/site/src/analytics/events.test.ts), "drops events before the tracker is ready, but records the attempt". The limit of 200 is held by no test.

**C35.** `_headers` sets `Referrer-Policy: no-referrer` on every path, so no request carries the page's address in its `Referer` header. In an on build, Plausible gets the address in the event itself (C31, C32). Held by no test.

## The 3D credits

**C36.** A link to a room in the 3D credits moves focus and the scroll to that room's heading, Tab goes on from there, and in the shelf's modal neither the address nor the history changes. On `/attribution` it is a plain link to a fragment. Test: [`packages/site/src/notice/modal.test.ts`](../../../packages/site/src/notice/modal.test.ts), "goes to the room, and adds nothing to the address or the history" · "goes on from the room it went to (Shift+Tab: %s)" · "leaves a link to a room that is not there to the browser" · [`packages/site/src/notice/focus.test.ts`](../../../packages/site/src/notice/focus.test.ts), "goes on from where a heading stands, to the control after it or the one before" · [`packages/site/src/notice/links.test.ts`](../../../packages/site/src/notice/links.test.ts), "names the heading a plain click goes to" · "is not such a link: %s". That the page's own headings carry those ids and can take focus, and the links on `/attribution`, are held by no test.

**C37.** A row says "by" for whoever made the work, and "from" for a museum or library whose picture of a work was used, which `credits.json` marks with `collection`. Test: [`packages/site/src/notice/credits.test.ts`](../../../packages/site/src/notice/credits.test.ts), "makes one row of the creator, link, licence and note" · "says "from" for a museum that holds a work it did not make". That every such row carries the mark is held by no test.

**C38.** The close button stays in the sheet's corner while a notice scrolls, in the modal and in the popover on `/attribution`, and the title, a room's name and its two parts stand in that order of size. Held by no test: only a browser lays them out.
