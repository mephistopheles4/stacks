# Picked-up book claims

What is true of the picked-up book today, and the test that holds each claim.
[The design patterns](02-design-patterns.md) say why.

## Picking up and putting back

**C1.** A click on a book takes it off the shelf and pushes one history entry, with no change of address. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "plays the book out of the shelf and pushes one history entry with no address change". Only `pnpm check:devices` (C11) holds the unchanged address.

**C2.** A picked-up book stops closed, and opens only when it is asked to. Test: [`pickup-track.test.ts`](../../../packages/site/src/shelf/pickup-track.test.ts), "stops once at closed going forward, exactly, and reports it once" · "lands closed each time, however often it is caught, and never opens by itself".

**C3.** A click on the book in hand opens it when it is closed at rest, and does nothing when it is open. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "opens the book in hand when it is clicked" · "does nothing to an open book when it is clicked" · "opens only a book closed at rest".

**C4.** Escape, a click on empty space, the X and the Back button all put the book back through one step of history, and a double put-back still steps back once. Asked for while one book goes back and another waits, it leaves both on the shelf. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "goes through history, so Escape, empty space and the back button leave it as it was" · "steps back once for a double put-back, however fast the second arrives" · "puts the book back on a click on empty space, closed or open" · "puts the book back on the back button alone" · "during a swap keeps the second book on the shelf, once or twice", for Escape and for a tap on empty space. That Escape and the X call it is held by no test.

**C5.** A click on another book puts the first back and picks the second up on the same history entry, and the latest of several clicks wins. The hand never holds two: a book tapped while it goes back comes forward again, and one picked up since goes back. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "puts the first back, then picks the second up, keeping one history entry" · "takes the latest click when several land while the first goes back" · "never leaves two books in the hand, however often two are tapped in turn".

**C6.** Closing an open book returns it to the closed rest, still in hand, and a book closed this way opens again. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "runs the track back to the closed rest, where it is as a pickup lands it" · "opens again from the rest a close left it on".

**C7.** Under reduced motion every move is a cut. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "cuts to closed under reduced motion, then to open when opened, and straight back" · "cuts to the closed rest under reduced motion".

**C8.** A lost WebGL context puts every moving book back at once. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "puts every book in flight back when the context is lost, at once".

**C9.** A click that closed the Ask drawer leaves a held book alone, and picks one up when the hand is empty. Test: [`pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "ignores a click the drawer took while a book is in hand, whatever it was on" · "still picks up with an empty hand when the drawer took the click".

**C10.** Writing the shelf's settings to the address keeps the held book's history state. Test: [`shelf-url.test.ts`](../../../packages/site/src/shelf/shelf-url.test.ts), "passes the held book's history state through, so dialling never erases it".

**C11.** On a real phone a tap reaches the held state with the address unchanged, and the book held (60 seconds on the Pixel, ten on the iPhone) loses no context. A finger then scrolls the page of the book with the longest Thoughts. Check: `pnpm check:devices`, from the branch of a change to it and after merge, as G35 (`enhanced-card`) in [`gates.md`](../../gates.md). It has not been seen red on a real device.

## Turning and opening

**C12.** Pitch stops at 75 degrees either way, and one key press turns the book 15. Test: [`book-turn.test.ts`](../../../packages/site/src/shelf/book-turn.test.ts), "clamps pitch at ±75° so the book never flips over" · "clamps pitch to 75° and a key step to 15°" · "turn 15° a press: left and right for yaw, up and down for pitch".

**C13.** A press is a tap only when its farthest travel is under 6 CSS pixels. Test: [`book-turn.test.ts`](../../../packages/site/src/shelf/book-turn.test.ts), "is a tap when it moves less than 6 CSS px" · "is a drag at 8 px out and back, the wobble that must not both turn and open".

**C14.** Only a book closed at rest turns, and opening squares it first. Held by no test.

**C50.** A drag turns the book until the pointer is let go, on the canvas or off it, is cancelled, or the window loses focus. Test: [`book-drag.test.ts`](../../../packages/site/src/shelf/book-drag.test.ts), "turns it by each move, and keeps hold of the pointer past the canvas’s edge" · "stops turning it once the pointer is ${how}, until the next press".

**C51.** Only the main button, a finger or a pen's tip picks a book up or puts it back. Test: [`shelf-tap.test.ts`](../../../packages/site/src/shelf/shelf-tap.test.ts), "is never a right or middle click".

**C52.** While one pointer is down on a closed held book, no other counts as a tap: a second finger neither opens the book nor puts it back. Test: [`shelf-tap.test.ts`](../../../packages/site/src/shelf/shelf-tap.test.ts), "taps nothing while the first turns the book, and the turn goes on" · "taps nothing before the first has moved either" · "does not spoil the first one’s own tap" · "taps nothing when it is let go after the first" · "taps again once the first is let go".

**C53.** The room hides a book in its slot and never one in the hand, at any camera distance, and what hid the book gives way step by step as it turns. Two books in the air are judged each on its own. Test: [`held-depth.test.ts`](../../../packages/site/src/shelf/held-depth.test.ts), "is hidden in its slot by what stands before it" · "is whole in the hand, whatever stands before it" · "comes past what hid it one thing at a time, the farthest first" · "is over a book still on its way back, whichever was picked up first" · "leaves the nearer of two books in the hand in front". That the pickup draws through it is held by no test.

**C15.** The cover opens to 180 degrees, and the page text stays hidden until the cover has passed the fade angle. Test: [`pickup-motion.test.ts`](../../../packages/site/src/shelf/pickup-motion.test.ts), "opens the cover to 180° and no further" · "keeps the text hidden until the cover passes the fade angle (#369)". That the pickup applies that opacity is held by no test.

**C16.** The two open pages lie in one plane, are the same size and meet at the gutter. Test: [`open-spread.test.ts`](../../../packages/site/src/shelf/open-spread.test.ts), "lays both pages in one plane, facing the reader" · "makes the left page the page block's height and width" · "meets the two inner edges at the gutter, with no gap".

**C55.** The front of a hardback's jacket swings with its front board, and neither the board nor the jacket left behind covers the left page. Test: [`book-jacket.test.ts`](../../../packages/site/src/shelf/book-jacket.test.ts), "the front of the jacket swings with the front board" · "leaves the inside of the front board on the face of the pages, under the left page" · "leaves nothing standing over the pages once its front has swung away". That the pickup hangs each named part on the hinge is held by no test.

## The pages

**C17.** At rest both pages stand in the flat layer, and both go back to their slots before the book moves. Test: [`held-flat.test.ts`](../../../packages/site/src/shelf/held-flat.test.ts), "takes both pages out of their slots into the layer, left then right, and places each" · "puts both pages back in their slots, clears each transform, and sets the scroll to the top". That the page calls them at those moments is held by no test.

**C18.** A page that is off a flat rectangle stays in 3D and is tried again. Test: [`held-flat.test.ts`](../../../packages/site/src/shelf/held-flat.test.ts), "leaves the pages in their slots, and says so once, when a page stays off a flat rectangle" · "lets a refused move succeed once the page is square, as the shelf retries it each frame". The shelf's own retry is held by no test.

**C19.** The title, the author and the Thoughts land on the pages as text, never as markup. Test: [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "lands a markup-shaped title and author as text, on the left-hand page" · "lands Thoughts as text, one paragraph each, when they arrive".

**C20.** The right page scrolls at rest and is still in motion. Test: [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "scrolls the right-hand page at rest and holds it still in motion (#369)". That the pickup switches it at each rest is held by no test.

**C21.** On a narrow screen the right page leads with the close control, the title and the author. Test: [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "leads with the close control, the title and author on a phone, which frames this page alone". The left page is then blank. Test: the same file, "is blank on a phone, which shows a strip of it and says it all on the right".

**C44.** At rest the details read at 12.5px or more and every control on a page is 44px or more each way, for any book, at 1280x800 and at 390x844. The "Thoughts" label is smaller. A smaller window draws the pages smaller. That a phone's page is marked for its larger type is held by [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "marks the right page a phone draws smaller, so the styles can lay it out larger". That the pickup calls a narrow screen a phone, and the sizes on the screen, are held by no test.

**C45.** While a right page has more below, a shade lies along its foot, so a page that ends exactly between two lines still shows it goes on. It is gone at the end and on a page that fits. Held by no test.

**C46.** Text on the paper has a contrast of 4.5 to 1 or more, the "Thoughts" label included. Held by no test.

**C47.** A gap parts what the reader did with the book from what the book is, whichever lines are missing. Held by no test.

**C48.** Opening the book from its button moves focus to the right page, which the keyboard scrolls, and Tab then reaches every link and "Close the book", each with a ring. Held by no test.

**C49.** Turning a phone, or any change of the window between narrow and wide, lays both pages of a held book out for the new shape, with the line being read at the top and focus on the control that had it. Turning back with no scroll in between returns to the exact place. Inside a long paragraph the top line is about the same one, because the lines wrap anew. Test: [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "when the window changes shape with the book open (STACKS-54)". That the pickup asks for it when the window changes is held by no test.

**C22.** The reading line always leads with the status word, the object line goes when all five of its facts are absent, and an undeclared binding is never shown. Test: [`card.test.ts`](../../../packages/site/src/shelf/card.test.ts), "leads the reading line with the status word, even for `read`" · "drops the object line whole when all five facts are absent" · "never invents a binding for a book that declares none".

**C50.** A book being read shows the date it was started and never a finish date, and an abandoned book shows its date without the word "finished". Ask the library's search results say the same. Test: [`card.test.ts`](../../../packages/site/src/shelf/card.test.ts), "says when a book being read again was started, and never when it was last finished" · "dates an abandoned book without calling it finished"; [`prompt.test.ts`](../../../packages/ask/src/prompt.test.ts), "never tells the model that a book being read, or one given up, was finished".

**C43.** The formats owned show as one line in the order of the note, directly below the object line. A book with no list has no such line, and neither has a wishlist book. Test: [`card.test.ts`](../../../packages/site/src/shelf/card.test.ts), "names the formats owned, in the order of the note" · "is absent with no list, and on a wishlist book, which nobody owns yet"; [`held-page.test.ts`](../../../packages/site/src/shelf/held-page.test.ts), "carries every optional line the card would, in the card order, and the foot control".

**C23.** Every book has at least one link out, and marks never share a row with the text link. Test: [`provider-links.test.ts`](../../../packages/site/src/shelf/provider-links.test.ts), "gives a book with no identifier one text search link, at Open Library" · "never mixes marks and the fallback in one row".

**C24.** Focus never falls to `<body>` when the element holding it hides, and the X and the Open button show only in the states they act in. Held by no test.

**C25.** The held book wears its larger cover, and frees it on put-back. Held by no test.

## Fetching the Thoughts

**C26.** The page fetches a notes file only for a book marked `thoughts: true` whose id has the publisher's shape. Test: [`notes.test.ts`](../../../packages/site/src/shelf/notes.test.ts), "fetches nothing for a book with no Thoughts" · "refuses an id that is not slug-and-hash: %j" · "fetches nothing for a flagged book whose id is not the shape the build writes".

## What a section may ship

**C27.** The heading is `## Thoughts`, exact, case-sensitive and level 2. Only the text between it and the next heading of its level or above ships. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "N1: ships the section between `## Thoughts` and the next `##`, the canary under `## Notes`" · "N2: ends at a `#` heading" · [`thoughts-section.test.ts`](../../../packages/core/src/adapters/thoughts-section.test.ts), "is case-sensitive and level-exact: %s is not the section".

**C28.** A note with two `## Thoughts` headings ships neither. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "N6: withholds two `## Thoughts` headings, neither shipping".

**C42.** A section of any shape but plain prose is withheld whole. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "N32: withholds a nested list" · "N36: withholds a table: %s".

**C54.** A link ships its shown text alone: a wikilink its alias, or its note's name without the folder. A section holding an unclear link (a wikilink straight before an address or a defined name, or a link whose own text sits in square brackets) is withheld, and so is one holding an unclear heading, `##` straight before text. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "ships %s as %j" · "withholds a wikilink followed by %s" · "withholds two hashes straight before text: %j". The check before upload refuses such a heading too: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "N60 notes-shape: a notes file carrying %s".

**C29.** A section over 8,000 characters is withheld, and a body over 20,000 is withheld before it is parsed. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "withholds one over the cap" · "N71: withholds one over, before it is parsed". The test reads the 8,000 from the constant, so nothing fixes that number, and only the warning's reason shows the order.

**C30.** A withheld section warns by the note's path and never quotes it. Test: [`read-public-section.test.ts`](../../../packages/core/src/adapters/read-public-section.test.ts), "warns naming the note, and never quoting it, when a section is withheld".

**C31.** A parse that throws costs that book its Thoughts and nothing else. Test: [`thoughts-parser-throw.test.ts`](../../../packages/core/src/adapters/thoughts-parser-throw.test.ts), "writes no notes file for that book, finishes the others, and never prints the error".

**C32.** Under the parser's development build every section is withheld, and the parser's whole dependency set is held to committed versions. Test: [`micromark-build.test.ts`](../../../packages/core/src/adapters/micromark-build.test.ts), "withholds every section, and throws looking for `## Notes`, when the development build loads" · "resolves every package of the closure at the committed version, and no other".

**C33.** A provider's description is written as a block quote, and withholds the section it lands in when its heading is lost. Test: [`read-public-section.test.ts`](../../../packages/core/src/adapters/read-public-section.test.ts), "N86: quotes every line, an empty one as `>`, and the owner’s later Thoughts ship alone" · "N87: withholds as a quote when the heading is %s".

**C34.** An unquoted description whose `## About` line is deleted ships as Thoughts. This is the one known way past C33. The owner's old sections were quoted on 25 December 2026 and none was left plain, so the test stays for a plain description in another vault. Test: [`thoughts-named-cases.test.ts`](../../../packages/core/src/adapters/thoughts-named-cases.test.ts), "a plain blurb whose heading line is deleted: still ships, the one case left open".

## What a build stages

**C35.** A notes file is exactly `{ "paragraphs": [...] }`, named for the book's id, and only a book with a file is marked. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "writes { paragraphs } named for the book, and marks the book" · "marks no book whose note has no file".

**C36.** A private book never gets a notes file, and a wishlist book that is not private does. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "writes nothing for a private book, or for one marked private: yes" · "writes the Thoughts of a wishlist book that is not private, like any other".

**C37.** Two published books that share an id get no notes file. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "writes no file for an id two published books share, and says so".

**C38.** The notes folder is pruned to what this build wrote, and left alone where this tool has staged nothing. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "prunes a file the next build did not write" · "leaves a notes folder alone when no library.json says this tool stages there".

**C39.** Switched off, the notes stage and the held stage write nothing and still prune. Test: [`public-build.test.ts`](../../../gates/public-build.test.ts), "switched off, stages no notes file and no mark, and prunes what an earlier build left" · [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "switched off, stages no copy and names none, and prunes what an earlier build left".

**C40.** A held copy is re-encoded at 1200px or less with its metadata gone, and exists only for a cover over 512px. Test: [`publish.test.ts`](../../../packages/core/src/publish.test.ts), "stages a cover over the held cap at the cap, proportions kept, and names it" · "re-encodes a cover between the two caps at its own size, dropping EXIF and XMP" · "stages nothing for a cover the shelf cap already holds".

**C41.** A deploy is refused when a notes file has the wrong shape, belongs to no marked book, or carries a hidden mark. Test: [`public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "notes-shape: a notes file that is not the shape the page reads" · "orphan-note: a notes file no shipped book is named for" · "orphan-note: a file named for a listed book that does not carry the mark" · "notes-shape: a notes file carrying a comment marker".
