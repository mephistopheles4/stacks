# Stacks — the language

A glossary, and only a glossary. Every term below is one this project uses in a
narrower sense than English does, and that **no gate pins down**.

**A term whose meaning a gate already holds is linked, never restated**
([ADR-0026](docs/adr/0026-constitution-is-gated-not-duplicated.md)): the
frontmatter keys belong to G8, the invariants to G19, the commands to G14,
`shelf_order` to G12, cover paths to G10. **Nothing below states a rule.** If an
entry here ever needs a "must", it belongs in [`AGENTS.md`](AGENTS.md) with a
gate.

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Language](#language)
  - [Books and the shelf](#books-and-the-shelf)
  - [The bookcase](#the-bookcase)
  - [Picking a book up](#picking-a-book-up)
  - [Building and publishing](#building-and-publishing)
  - [Checking](#checking)
  - [The tracker](#the-tracker)

<!-- END doctoc -->

## Language

### Books and the shelf

**Room**:
The baked scene round the bookcase on the default page, a committed GLB chosen by id from a fixed list; `?shelf` is the page without it ([ADR-0164](docs/adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)). A theme is a room ([ADR-0180](docs/adr/0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)).
*Avoid*: scene (that is the three.js object).

**Abandoned bookcase**:
In the room, the second bookcase the abandoned books stand on: two rows, spine out, the most recent kept ([ADR-0175](docs/adr/0175-the-abandoned-books-leave-the-main-bookcase-for-one-of-their-own-in-the-room.md)).

**Floor stack**:
A pile on the room's floor whose base is baked into the room and whose top holds up to four wishlist books ([room C21](docs/spec/room/04-claims.md)).

**Room slot**:
A named empty in a room's GLB that says where the page puts something. A book's slot is its place on the shelf ([ADR-0164](docs/adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)).

**Anchor**:
The point the room's camera turns about, picked at the centre of the screen ([ADR-0192](docs/adr/0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md)).
*Avoid*: pivot.

**Cutaway**:
The room drawn from the inside only, so the camera can stand outside it ([ADR-0193](docs/adr/0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md)).

**Vault**:
The folder of Obsidian notes that *is* the database. Defined by
[invariant 1](AGENTS.md); reached only through the **adapter**, by
[invariant 4](AGENTS.md).
*Avoid*: library (that is the built index), database, store.

**Shelved**:
A book in a status that puts it on the shelf. Wishlist books are not shelved —
they lie on the **floor stacks** in the room — and that is a different matter
from **private**, which is the only thing that keeps a book out of a public build.
*Avoid*: active, visible, owned.

**Private**:
Marked by its owner as not for publishing. It still appears on your own machine:
private means *not published*, never *hidden from you*.
*Avoid*: hidden, secret, draft.

**Pin**:
Placing a book on the shelf by hand rather than by date. Semantics are G12's.
*Avoid*: sort key, manual order, priority.

**Footprint**:
How much shelf a book eats along the row — a single number. A face-out book has
been turned side-on, so its footprint is its cover's width, not its own
thickness; row packing counts this.
*Avoid*: width (of what?), extent, the shape it stands on (that is **contact**).

**Contact**:
Where a book meets the plank, as a rectangle. Not its **footprint**:
a face-out book's contact is its cover's width by its own *thickness*: the same
slab as any other book, seen end-on. The painted shadow is drawn from these.
*Avoid*: footprint (the scalar), shadow (that is what is drawn from it), base.

**Cover shade**:
The painted shadow across a face-out cover: the band the plank above throws
across its top, the strip the right-hand upright throws down its side, and the
wedge a taller book beside it throws. One mesh over every cover, reading no
shadow map. It stands in for what a book stopped receiving when its programs
lost the shadow sampler
([ADR-0088](docs/adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)).
*Avoid*: recess shade (that is the ambient darkening across a whole **row**,
cast by nothing), band on its own (the backboard has one too), neighbour shadow
(the older plane down a cover's right-hand edge, not replaced).

**Lost-context record**:
The one small entry a device keeps after the shelf lost its WebGL context while
sampling the shadow map, so later loads start with painted shadows until it
expires (`FALLBACK_TTL_MS`). It records a failure this device showed, never a guess, and a
`?shadows=` in the URL goes around it
([ADR-0091](docs/adr/0091-a-lost-context-falls-back-to-painted-shadows.md)).
A program that will not link while sampling writes the same record (item 9); the record does not say which of the two it was.
*Avoid*: blocklist, device flag (nothing is decided by device), crash record
(that is the black box's), fallback on its own (that is what the page does
after a loss, in the page).

**Shadow reader**:
A compiled program that samples the real-time shadow map. The default page has
one, the bookcase
([ADR-0090](docs/adr/0090-real-time-shadows-are-the-default.md)). Decided when
the program is compiled, never by a mesh's flag.
*Avoid*: receiver on its own (`receiveShadow` is a uniform that leaves the
sampler compiled in; the `shadows.receivers` setting chooses readers, and does
it by compiling), caster (the other direction — every book still casts).

**Run**:
A group of touching books sharing one slump angle, because they are resting on
each other rather than each leaning independently. Broken by a year gap or by a
face-out book, either of which gives whatever follows something upright to lean
against. Giving every book its own angle is what produced wedge-shaped gaps —
neighbours a fraction of a degree apart, touching nowhere.
*Avoid*: group, cluster, stack (a stack is horizontal), streak.

**Binding**:
Hardback or paperback. The key belongs to G8 and its rules to
[`AGENTS.md`](AGENTS.md); what the word means *here* is that it names a book's
construction and nothing else — not its format, not how you read it. Absent means
**nobody has said**, which is a state and not a third value.
*Avoid*: format (that is the next entry), cover type, hardcover (no provider has ever called a book on this shelf one).

**Format**:
A way the owner has a book: in print, as an audiobook, on a Kindle. One book can
have several, listed on its one note, and it is still one spine. The key belongs
to G8 and its rules to [the vault contract](docs/vault-contract.md#formats). `hardback` and `paperback` are
values of both this and **Binding**: here they say what is owned, there they say
what shape to draw.
*Avoid*: edition (two editions are two ISBNs), type, binding.

**Square**:
The few millimetres by which a hardback's boards overhang the page block at head,
tail and fore-edge — why the top of a real book is mostly paper with a thin rim
of cover round it. A paperback has none; its cover is glued flush. The square and
the board thickness move **together**, because a case still 2.6mm thick that has
lost its rim reads as a modelling error rather than as a second format.
*Avoid*: overhang, margin, lip, bleed.

**Profile**:
A spine's cross-section, as `{ rise, roll }` in width units — how far the centre
stands proud of the chord, and how much of each half-width is spent turning into
the joint. **Shaded, never built**: it is one shared normal map per binding on
the flat plane that was already there, and real curved geometry was measured
against it as the same picture at 6.7× the triangles. A paperback's is not
`{ 0, 0 }` — perfect binding is a flat *face* with a hard turn at each edge.
*Avoid*: curve (that was `spineCurve`, superseded), round, `roundedBack` (struck),
`softHinge` (subsumed into `roll`).

**Head**:
The top edge of a book as it stands on a shelf, where the covering rolls over.
The one edge that **cannot be faked**: a shelf is seen from above, so the head
is a silhouette, and no normal map moves a silhouette. There is no *tail*
treatment: on the plain shelf the camera's lowest angle is 3.6° below level,
so no tail is in frame. In a room the camera can stand below the floor (polar
limit 0.9π); whether a plank hides a tail from below is unchecked.
*Avoid*: top, cap (the cap is the *geometry*; the head is the edge), spine top.

**Striation**:
The grain of a cut text block — leaves stacked along the thickness. A
**one-dimensional** pattern, which is the whole reason it costs nothing: one map
varying only in `u` is correct on all four faces of the page block that can show,
so it needs neither a material array nor per-face UVs.
*Avoid*: texture (says nothing), pages (that is the block), grain (that word is
taken by the *struck* roughness weave — see #68).

**Provenance**:
Which of the three providers in use a cover's *bytes* were downloaded from — a
separate question from which provider answered for the book's metadata. The two
differ: a book Open Library answered for can carry an Apple cover. Older covers may still say
`oreilly` ([ADR-0147](docs/adr/0147-oreilly-is-removed.md)). The rules are the
`cover_source` ones in [the vault contract](docs/vault-contract.md#cover_source).
*Avoid*: source (ambiguous — a record's `source` is the metadata provider).

**Candidate**:
A URL that might turn out to be a cover. A book has a list of them rather than
one, because whether a URL is a usable cover is only knowable by fetching it and
looking. Which candidate wins is G22's; the word just means "not yet decided".
*Avoid*: cover URL (that is the one that won), option, fallback.

**Spread**:
Publisher artwork carrying front, spine and back together. It arrives from the
same field a cover does and is not a cover — on a shelf it renders as a smear of
three faces — so the downloader judges by shape rather than by which field
supplied it.
*Avoid*: wide cover, **jacket** (that is the drawn paper on a hardback), bad image.

**Domain name / contract name**:
The same frontmatter key has two spellings, and which one is correct depends
entirely on which side of the adapter you are on. `spineColor` is the **domain
name**, used in `BookInput` and everywhere in `packages/core`; `spine_color` is
the **contract name**, the one in the note on disk and the one G8 pins. Creating
a note speaks domain names and the adapter translates; *updating* one speaks
contract names directly.
*Avoid*: treating them as a style difference.

**Removal**:
Setting a key to `undefined` when updating an existing note, which deletes it
from the file. Everywhere else in this codebase an absent value means "say
nothing" — that side is `keyIfPresent`, and G23 holds it — but here it means
"take it out". The one place where the ordinary `undefined`-is-absence reflex
writes to somebody's vault.
*Avoid*: unset, clear, blank, null.

### The bookcase

**Bookcase**:
The furniture the shelf renders: its **planks**, its **uprights** and its
**backboard**. Narrower than the English word — it covers the wooden members,
and not the dimensions, the row count, or the books standing in it.
*Avoid*: case (that is a hardback's binding case — see **Square**), unit.
**Older records call it the case**: several under `docs/adr/` use it and keep
their wording by design. **A live comment is not a record** — it describes the code as it is
now, so it follows this glossary.

**Plank**:
One horizontal board of the bookcase. A book's **contact** is where it meets
one.
*Avoid*: shelf (that is the whole bookcase, or one **row** of it), board (that
is a hardback's cover), slab.

**Upright**:
One of the two vertical sides of the bookcase.
*Avoid*: side, panel, post, stile.

**Backboard**:
The panel behind the books. The one member with a material of its own, and the
surface the painted backboard shades are drawn over.
*Avoid*: back, backing (that is its material, not the member), backdrop.

**Woodwork**:
The planks and uprights together — every member of the **bookcase** except the
**backboard**. Its veneer is the *woodwork sheet*; the backboard's is a constant
of its own. It is drawn as one mesh, so a member has no mesh of its own to find
([ADR-0088](docs/adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)).
*Avoid*: using it for the whole bookcase.

**Row**:
One level of the bookcase: the space between two **planks**, and the books
standing on the lower one. A **run** is a group of books inside one; the row is
the level itself.
*Avoid*: shelf. The code spends that word three ways — `rowsForBookcase` keeps
one empty shelf ahead (a row), `SHELF` names the furniture, and
`packages/site/src/shelf/` is the whole renderer. Say **row** or **bookcase**
where the difference matters.

**Jacket**:
The printed paper wrapped round a hardback's case: the cover, the spine, a plain
back, and a turn round the fore-edge at each side. Its front swings with the front
board. A paperback has none.
*Avoid*: dust cover, wrapper, **cover** (that is the picture on its front).

**Cloth**:
What a hardback's case is covered in, seen at the foot and in the rolled top of the
spine, where the **jacket** stops. Its colour is picked from the cover at build time, or by
the shelf from the book's own colour when the cover gives none, and is never in a
note ([ADR-0299](docs/adr/0299-a-hardbacks-cloth-is-worked-out-at-build-time.md)).
*Avoid*: binding (that is hardback or paperback), fabric.

### Picking a book up

**Pick up**:
What a click on a book does: it slides out of its **row**, comes to the camera
and turns, and stops **closed** and cover-on. The visitor opens it. It replaces
the card for every book ([ADR-0102](docs/adr/0102-pickup-replaces-the-card.md),
[ADR-0137](docs/adr/0137-a-picked-up-book-arrives-closed.md)). The verb names the
motion to the closed rest, not the opening.
*Avoid*: select (that is the raycaster's callback, which fires for empty space
too), open (that is what the visitor does next), zoom, focus.

**Held**:
The state of the one book that has been **picked up** and is at rest, square to
the camera, closed or open to its pages: whether it is open is a reading of its
own (`opened`). A book on its way there or back is moving, not held; one still
opening is held, and `closed()` is what says it is not yet at rest.
*Avoid*: selected, active, open (on its own), focused.

**Put back**:
The return of a **held** book to its slot, on the same path reversed, from
closed or from open. Escape, a click on empty space, the back button and the X
in the header all do it.
*Avoid*: close (that is open to closed rest, still held), dismiss, drop.

**Drop**:
Every book the pickup is moving, back in its slot at once with no motion, when
the WebGL context is lost and the shelf is rebuilt. It is not a **put back**:
nothing plays, which is why the code names it apart (`drop()`).
*Avoid*: put back (for this case), reset.

**Turning the closed book**:
The **held** book at its closed rest, turned in your hand by a drag on the
canvas or the arrow keys, in place of a flat picture of its cover. It is where
every pickup lands, and where the back arrow and "Close the book" return an
open book to. The code says `close()` for the way back and `turn` for the
pose (`held().turn`). There is no separate view any more
([ADR-0138](docs/adr/0138-the-closed-book-in-hand-turns-and-the-dialog-goes.md)). Not the public build's *inspector*,
and not `?solo`'s single-book *inspector*, which is a separate renderer.
*Avoid*: examining (retired with its dialog), inspect, inspection (both are
already the public build's and `?solo`'s), view the cover, zoom.

**Open spread**:
A **held** book's two pages at rest: the front board flat at 180° to the page
block, both pages in one plane square to the camera, meeting at the gutter. The
code shortens it to `spread` (`window.__shelf.spread()`, `SpreadReading`), and
there it never means a **spread**.
*Avoid*: spread (on its own, in prose), layout.

**Shelf tier**:
The cover copy every book uploads before the first frame, capped at
`MAX_COVER_EDGE`, 512 px
([ADR-0105](docs/adr/0105-a-cover-has-a-shelf-tier-and-a-held-tier.md)).
*Avoid*: thumbnail, small cover, low-res.

**Held tier**:
The larger cover copy one **held** book loads on pickup, capped at 1200 px, and
frees on **put back**.
*Avoid*: full-size, original (the vault keeps the original; this is a capped
copy), high-res.

**Held copy**:
The staged file of the **held tier**, in `held-covers/`. It exists only for a
book whose vault cover is larger than 512 px.
*Avoid*: full cover, large cover.

**Debug pane**:
The one Tweakpane `Pane` behind `?debug`, titled *Debug pane*: a shell
(`debug-pane.ts`) that holds the `Pane` and gives each instrument a folder of its
own, behind one dynamic import ([ADR-0119](docs/adr/0119-one-pane-for-every-debug-instrument.md)).
It starts collapsed at 700px wide or less. Its instruments, in order, are the page
mode buttons, the *pickup tuner*, the black box's readout and the *tuning panel*.
*Avoid*: panel on its own (the glossary gives that word to the backboard),
debug panel for the pane.

**Pickup tuner**:
The instrument in the *debug pane* that scrubs the pickup motion and shapes its
eases ([ADR-0104](docs/adr/0104-tweakpane-tunes-the-pickup-behind-debug.md)). It
edits `PICKUP_MOTION` live and exports it; it is never where the values live.
*Avoid*: panel on its own (the glossary gives that word to the backboard),
timeline editor.

**Tuning panel**:
The instrument in the *debug pane* that holds every setting the shelf has, live
(`tuning-panel.ts`, over the pure `panel-model.ts`). It is no longer a page of
its own, so *debug panel* is retired.
*Avoid*: panel on its own (the glossary gives that word to the backboard),
debug panel.

**Ask the library**:
The chat drawer on the shelf page and the Worker behind it at `/api/chat`. It
answers in the owner's first person from public build output only, and falls back
to plain results when AI is unavailable. A visitor never talks to a model directly
(its calls are held by G69, `one-ai-call`, in [`docs/gates.md`](docs/gates.md)).
*Avoid*: chatbot, assistant.

**Drawer**:
The Ask the library box on the shelf page: the launcher, the thread, the quick
questions and the text box. It is a *drawer* and never a *panel*, which the glossary
keeps for the backboard (`#ask-panel` and `createPanelMotion` are older names for it).
*Avoid*: panel, chat window.

**Pill**:
One of the book links under an answer, a one-line button that picks that book up. A book
the shelf did not draw is a plain title there, not a pill.
*Avoid*: book link, chip.

**Plain results**:
What a visitor gets when AI is off or fails: the same search the model's tool uses,
with no model. When it has nothing to search for, or a word matched nothing, it offers
the **top-rated offer**, the owner's highest-rated books that have Thoughts, at most 5.
*Avoid*: fallback on its own (it means two things).

**Line of counts**:
The last line of the system message, "Your library holds 61 books: 58 read, 3 reading."
The model answers a count from it, with no search.
*Avoid*: status line.

### Building and publishing

**Public build**:
A build that assumes an audience: private books are dropped, covers
are re-hosted same-origin, and no note body ships except as [invariant 2](AGENTS.md)
allows. The counterpart is a **local build**, which is for you, and it means
one of two things — say which:

- **a local publish**, `publish()` with `isPublic: false`: it keeps private
  books on the shelf, and stages covers and the same notes files
  a public build would. No command runs it today; G2 and the publisher's tests
  build both modes;
- **the local index**, the plain `stacks build`, which writes `library.json`
  and stages no files at all.

*Avoid*: production build, release, deploy (a deploy *uploads* a public build).

**Staging folder**:
Where `stacks build --public` puts what the site needs — `library.json`, covers,
the share image. It is an input to the site build.
*Avoid*: output, dist, assets.

**Built folder**:
What `astro build` assembles from the staging folder plus the site's own code.
It is the thing that gets uploaded, and it is **not** the staging folder — a
whole class of this project's bugs comes from treating them as one, so the two
have separate names on purpose.
*Avoid*: build output, bundle, the build (say which one).

**Origin**:
The address the shelf will be served from. A build needs to know it, because a
relative share-image URL renders as nothing in every preview scraper.
*Avoid*: host, domain, base URL, SITE_URL (that is the variable, not the idea).

**Canary**:
A phrase planted in fixture note bodies so that a check for note-body leakage can
distinguish "found nothing" from "looked nowhere".
*Avoid*: sentinel, marker, test string.

**Ship phrase**:
The canary's opposite: a phrase planted inside a fixture's **Thoughts section**
that a check requires to be *present* in the built notes, so "the split held"
cannot pass on a build that shipped no Thoughts at all.
*Avoid*: marker, presence canary (a canary is what must be absent).

**Thoughts section**:
The part of a note body under the heading `## Thoughts`, and the only body text
any build ships, as `notes/<id>.json`. Everything else in the body is the
**private remainder**, which never leaves the adapter. Locked as a heading by
[map #366](https://github.com/mephistopheles4/stacks/issues/366); the boundary
rules are in [its claims](docs/spec/picked-up-book/04-claims.md).
*Avoid*: public notes, public section (both suggest a key or a flag), notes
(that is `## Notes`, the heading under it).

**Withheld**:
Said of a **Thoughts section** the extractor refused to ship whole, for its
shape or because its note could not be read safely — [invariant 2](AGENTS.md),
[ADR-0106](docs/adr/0106-thoughts-ship-only-plain-prose.md) and the comments of
`packages/core/src/adapters/thoughts-section.ts` hold every reason. A withheld
section emits no file, so the page shows the book as if it had none; only the
build's warning says otherwise.
*Avoid*: skipped (that is a bad note, by invariant 3), stripped (that is what
happens to Markdown marks), redacted (nothing is partly shipped).

### Checking

**Gate**:
A named check that goes red when a rule breaks, and that is **scored** in
[`docs/gates.md`](docs/gates.md) — a numbered row carrying ✅, 🔴 or ⬜. A rule
with no gate is a comment. **Scored, not merely present in that file**: it also
carries things that are deliberately not gates, in its `## Trends` section.
*Avoid*: test, check, CI job.

**Trend**:
A number that reaches a person on a cadence and **never goes red — only its
absence does**. The other half of a binary taxonomy: a check is a gate when its
red has a named, reachable remedy *and* its verdict does not depend on how much
test code exists, and a trend otherwise
([ADR-0054](docs/adr/0054-a-check-is-a-gate-or-a-trend.md)). A trend takes **no
row number and no status**; it lives in `docs/gates.md`'s `## Trends` table,
naming what it measures, its cadence, its reader, and the gate that watches its
silence. ⚠️ The word covers the whole not-a-gate column, including things that do
not trend; if it grates, rename the column rather than splitting it.
*Avoid*: metric, report, dashboard, KPI.

**Rule**:
Overloaded on purpose, so say which. A **rule of the constitution** is a numbered
invariant in `AGENTS.md`. A **rule of the inspector** is one named member of
`PUBLIC_BUILD_RULES`, tagging a problem found in a built folder. They are related
only in that some inspector rules exist to enforce some articles.
*Avoid*: using it bare where the reader cannot tell which.

**Problem**:
Something wrong with a built folder, reported with the inspector rule that found
it. Reported, never thrown and never printed by the code that finds it — the
caller decides whether a problem is fatal.
*Avoid*: error, failure, violation.

**Observation**:
What an inspection saw when nothing was wrong — counts, totals, the URLs it
matched. Returned rather than logged, because an inspection that says nothing on
success reads exactly like one that never ran.
*Avoid*: log, output, info.

**Vacuous pass**:
A check that reports success because it examined nothing: an empty list every
predicate satisfies, a regex that stopped matching, a fixture that no longer
contains what the assertion looks for. The specific failure most of this repo's
gate design is arranged against.
*Avoid*: false positive, flaky, silent pass.

**Tighten**:
Move a ratchet bound toward *better* — a mutation floor rises, a complexity cap
falls. One word for two directions, because the two families move opposite ways.
A bound is **tightenable** when the evidence that armed it now says it could be
tighter.
*Avoid*: lower, raise (each means the opposite thing for the other family),
ratchet up.

**Survivor**:
A mutant the suite did not detect: `Survived` or `NoCoverage`, and nothing
else. The job summary and the survivor record use this one meaning, so they
agree on how many there are. A `Timeout` is detected and is not a survivor,
which is why one loop decrement flipping between the two moves a night's count
on unchanged code.
*Avoid*: live mutant, escaped mutant, undetected mutant.

**Content key**:
What says two survivors from different nights are the same mutant: its file, its
mutator, the source text it replaced and its replacement. Never its `id`, which
is the mutant's position in one run's count, and never its line, which moves
when anything above it is edited.
*Avoid*: mutant id, fingerprint.

**Collision**:
Two survivors in one night that share a content key, such as the same string
literal surviving on two lines of one file. A diff still counts both, so its
counts stay right. What a collision loses is which of those lines a survivor is
on.
*Avoid*: duplicate, clash.

**Survivor record**:
One night's survivors written down to outlive the 30-day report artifact. Every
survivor is kept, collisions included, and is read by content key rather than
by position. Durable in the sense of [ADR-0055](docs/adr/0055-ci-writes-a-durable-record.md),
never immutable.
*Avoid*: survivor list, mutation report, survivor log.

### The tracker

**Claim**:
An advisory signal that a session intends to work an issue — an assignee, read
together with how old the assignment is. It is not a lock and stops nothing:
every session here authenticates as the same account, so the tracker cannot tell
one holder from another. The rule that uses it is in [`AGENTS.md`](AGENTS.md);
why it is ungated is in
[`docs/gates.md`](docs/gates.md#not-gated-deliberately).
*Avoid*: lock, reservation, assignment (that is the mechanism, not the idea).
