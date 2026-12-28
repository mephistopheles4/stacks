# The room and the bookcase: the claims

What must stay true of the default page's room and bookcase, each with the test that holds it. The reasons are in [the design patterns](02-design-patterns.md). `%s` in a title stands for the case's own name.

## Which page is drawn

**C1.** The default page draws the room, `?shelf` draws the bookcase alone, and `?solo` wins over both. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "draws the room by default", "draws the bookcase alone for ?shelf, with or without a value", "leaves ?solo as it was, and ahead of ?shelf".

**C2.** A browser that reports `prefers-reduced-data: reduce` gets the bookcase alone. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "draws the bookcase alone for a visitor who asked for reduced data". That the page asks the browser is held by no test.

**C3.** A room id is one of the keys of `ROOMS` or it is ignored, and the default room loads. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "never lets an id that is not a room reach a path", "loads the default room for an id that is not on the list, wherever it came from".

**C4.** The room comes from `?room=`, then the `?debug` link, then the remembered pick, and a link with a diff and no room id opens the default room. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "takes a room on the list from ?room=, from the debug link, then from storage", "lets ?room= beat the debug link, and the debug link beat storage", "opens a debug link with a diff and no room id against the default room, not the remembered one".

**C5.** The room picker is built only when the list holds two or more rooms, and a pick still works when storage is blocked. Test: [`packages/site/src/shelf/room-picker.test.ts`](../../../packages/site/src/shelf/room-picker.test.ts), "builds nothing while the list holds one room", "offers both rooms of the list the page ships", "still opens the room when storage is blocked".

**C6.** Lighting and fog belong to the room: the debug link and the panel's reset treat them as differences from the room, and a change of room drops them. Test: [`packages/site/src/shelf/shelf-url.test.ts`](../../../packages/site/src/shelf/shelf-url.test.ts), "writes lighting and scene as differences from the room, not from the shelf" · [`packages/site/src/shelf/panel-model.test.ts`](../../../packages/site/src/shelf/panel-model.test.ts), "resets lighting and scene to the room, and every other group to the shelf" · [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "drops a room the debug link carries, and the lighting and scene that were that room's".

## Loading and failing

**C7.** The loading screen lifts when the last texture asked for is reported settled. Test: [`packages/site/src/shelf/room-loading.test.ts`](../../../packages/site/src/shelf/room-loading.test.ts), "lifts only once the last texture is applied, never on a fetch". A texture is reported when it is applied or has failed, and not when it is fetched. Test: [`packages/site/src/shelf/room-assets.test.ts`](../../../packages/site/src/shelf/room-assets.test.ts), "waits for the last texture to be on its piece", "does not wait for a texture that failed in both sets, and names it".

**C8.** A GLB that fails to fetch or parse, or a load that has not settled after 60 seconds, leaves the plain shelf and exactly one warning. Test: [`packages/site/src/shelf/room-load.test.ts`](../../../packages/site/src/shelf/room-load.test.ts), "draws the plain shelf, with one warning, when the GLB fails to fetch or parse", "counts a load that never settled as failed after 60 seconds, however far it got". So does a room with fewer than half of its textures on it. Test: [`packages/site/src/shelf/room-assets.test.ts`](../../../packages/site/src/shelf/room-assets.test.ts), "is a failed room when %i of 8 are on it", "is a room when half of them are" · [`packages/site/src/shelf/room-load.test.ts`](../../../packages/site/src/shelf/room-load.test.ts), "draws the plain shelf, with one warning, when the textures did not come".

**C9.** A room with no opening camera, no box or no ambient, key or fill light is refused; a room with no lamp puts the shelf's own lamp out. Test: [`packages/site/src/shelf/room-data.test.ts`](../../../packages/site/src/shelf/room-data.test.ts), "with no lamp, a room still reads: the lamp is optional", "puts the shelf’s own lamp out in a room that has none", and the cases of "readRoomData refuses a room that is missing what the page needs".

**C10.** After a lost context, a page with real-time shadows draws the plain shelf with painted shadows and does not load the room again. Held by no test. A room let go of, dressed or still loading, fetches nothing more and warns of nothing. Test: [`packages/site/src/shelf/room-assets.test.ts`](../../../packages/site/src/shelf/room-assets.test.ts), "fetches nothing more and warns of nothing, though every KTX2 file still coming then fails", "cancels the picture files already asked for", "asks for no picture when the load ended before its GLB was read" · [`packages/site/src/shelf/room-load.test.ts`](../../../packages/site/src/shelf/room-load.test.ts), "tells the source to stop when %s".

**C58.** A list of books that is slow is waited for, with a sentence that goes when it comes, and one that fails or cannot be read leaves a sentence and never an empty shelf. A 404 is an empty shelf. Test: [`packages/site/src/shelf/library-load.test.ts`](../../../packages/site/src/shelf/library-load.test.ts), "is waited for however long it takes, with a sentence once it is slow", "says so when %s", "says so when the network fails, also after it was slow", "is an empty shelf on a site built before any library was: a 404 is no failure". That the page puts the sentence up is held by no test.

## Textures and the worker

**C11.** KTX2 is the default set, and the first KTX2 failure moves the page load to WebP with one warning. Test: [`packages/site/src/shelf/room-codec.test.ts`](../../../packages/site/src/shelf/room-codec.test.ts), "is KTX2, the owner having flipped it", "drops KTX2 to WebP once and warns once, however many loads fail".

**C12.** The transcoder's worker starts from its own same-origin file, and the page fetches the wasm and posts it in. Test: [`packages/site/src/shelf/room-ktx2.test.ts`](../../../packages/site/src/shelf/room-ktx2.test.ts), "starts a plain Worker from the same-origin file and fetches the wasm from the same-origin constant", "starts each worker from the same-origin file and posts it the wasm, because it may fetch nothing".

**C13.** The `_headers` file grants `'unsafe-eval'` to the worker's path alone, and the page's policy never holds it. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "headers: the worker's policy is not exactly ADR-0163's", "headers: 'unsafe-eval' keyed on a wider path than the worker's", "headers: 'unsafe-eval' in a second block, even one that repeats the worker's policy", "headers: 'unsafe-eval' on the catch-all block", "csp: the page gains 'unsafe-eval', which belongs to the worker's response alone".

**C14.** The packed GLB is at most 5 MB, the GLB with either texture set at most 40 MB, and no served file is over 25 MiB. Test: [`gates/room-budget.test.ts`](../../../gates/room-budget.test.ts), "%s: the GLB, each texture set and every file are inside the caps".

## The room's camera

**C15.** The anchor is placed on entering a room, when the camera is framed anew or given back by a held book, at the start of a pan, and at the first turn after a move. A turn alone never moves it. Test: [`packages/site/src/shelf/room-orbit.test.ts`](../../../packages/site/src/shelf/room-orbit.test.ts), "the anchor is placed at the times ADR-0192 gives and at no other".

**C16.** The camera goes at most 50 units past any face of the room's box, and a turn at that limit slides along it. Test: [`packages/site/src/shelf/room-orbit.test.ts`](../../../packages/site/src/shelf/room-orbit.test.ts), "a pan toward the east and west faces stops 50 past them", "a pan up and down stops 50 past the ceiling and the floor", "a walk toward the ${name} face stops ${String(OUT)} units past it", "a turn that would leave the outer limit slides along it and is not pulled in toward the anchor".

**C17.** The camera stops in front of the main bookcase, whether it walks or pans there. Test: [`packages/site/src/shelf/room-orbit.test.ts`](../../../packages/site/src/shelf/room-orbit.test.ts), "a walk at it stops at its face, however many notches", "a pan at it stops at its face". That the page passes the main bookcase's box is held by no test.

**C18.** The keyboard moves the camera only in a room, and not while a book is held, a dialog is open or a field has the focus. Test: [`packages/site/src/shelf/room-orbit.test.ts`](../../../packages/site/src/shelf/room-orbit.test.ts), "each key, by its code, moves or turns the camera", "nothing moves while typing in an input, with Ctrl, Meta or Alt held, or after a blur", "off a room, a Space keydown is not taken and no key is held", "Space on a focused button, and any key with a dialog open or a book held, are not taken".

**C19.** Leaving a room puts back every `OrbitControls` field the room changed, and the far plane and the fog. Test: [`packages/site/src/shelf/room-orbit.test.ts`](../../../packages/site/src/shelf/room-orbit.test.ts), "after enter then leave each OrbitControls field the room changed is what it was" · [`packages/site/src/shelf/scene-mount.test.ts`](../../../packages/site/src/shelf/scene-mount.test.ts), "puts the far plane and the fog back after the camera stood 30 units outside it".

**C20.** The walls, the ceiling and the floor draw no face that looks out of the room, and no other mesh is cut. Test: [`packages/site/src/shelf/room-cutaway.test.ts`](../../../packages/site/src/shelf/room-cutaway.test.ts), "keeps the faces that look into the room and drops the ones that look out, on every wall, the ceiling and the floor", "a mesh under any other name, and one named room_floor_rug, is not cut".

## The books in the room

**C21.** At most four wishlist books lie on each floor stack, the same ones on every load, the rest are not drawn, and none stands on a bookcase. Test: [`packages/site/src/shelf/books.test.ts`](../../../packages/site/src/shelf/books.test.ts), "leaves wishlist books off the shelf — you do not own them" · [`packages/site/src/shelf/room-wishlist.test.ts`](../../../packages/site/src/shelf/room-wishlist.test.ts), "of eleven wishlist books four lie on each stack and three are not drawn", "the stacks are the same on every load, whatever order the library comes in".

**C22.** A baked stack base is never picked up, and it does not block a click: a book behind it in line is picked up. Held by no test.

**C23.** In a room the abandoned books leave the main bookcase; under `?shelf` they stay on it. Test: [`packages/site/src/shelf/room-abandoned.test.ts`](../../../packages/site/src/shelf/room-abandoned.test.ts), "in a room the abandoned books leave the main bookcase and every other one stays", "outside a room the main bookcase keeps them: `?shelf`, and the plain shelf a failure ends on".

**C24.** The abandoned bookcase holds two rows, all spine out, of the books given up most recently, and stops at the first that does not fit. Test: [`packages/site/src/shelf/room-abandoned.test.ts`](../../../packages/site/src/shelf/room-abandoned.test.ts), "of books that overflow two rows it keeps the most recent, and the rest are not drawn", "stops at the first book that does not fit, so no older book takes a newer one’s place", "every book is spine out, and a face_out book is no exception". The tests read the row count from `ABANDONED_ROWS`, so none fixes it at two.

**C25.** The abandoned bookcase and its books cast no shadow and do not read the shadow map. Held by no test.

**C26.** A book held in a room is lit by a key and a fill that travel with the camera, and the room's lights fade out of its pass. Held by no test.

**C27.** In a room the main bookcase never stands lower than the baked one its shadow came from. Test: [`packages/site/src/shelf/room-data.test.ts`](../../../packages/site/src/shelf/room-data.test.ts), "stands at the baked caster’s height, however small the library".

## The bookcase and its wood

**C28.** The planks and uprights are one mesh, and a member without its tint is refused instead of drawn alone. Test: [`packages/site/src/shelf/woodwork.test.ts`](../../../packages/site/src/shelf/woodwork.test.ts), "is one geometry holding every member, with no groups", "refuses a member without its tint, first or later, rather than falling back".

**C29.** The joined woodwork and the backboard are the only two draws that read the shadow map; no book part does. Test: [`packages/site/src/shelf/shadow-receivers.test.ts`](../../../packages/site/src/shelf/shadow-receivers.test.ts), "reads the map nowhere by default: all five materials of a hardback are shielded" (a hardback's parts). No test counts the two draws.

**C30.** No two faces of the bookcase share a plane where they overlap, at any row count. Test: [`gates/coplanar-faces.test.ts`](../../../gates/coplanar-faces.test.ts), "clears every pair at every row count", "insets the planks and the backboard, and leaves the uprights alone".

**C31.** The grain runs along a plank, up an upright and up the backboard, whichever way the sheet's figure was photographed. Test: [`packages/site/src/shelf/woodwork.test.ts`](../../../packages/site/src/shelf/woodwork.test.ts), "runs the grain along a plank's length, on the faces that show", "runs the grain up an upright's height, on the faces that show", "lands the grain vertical from either direction a sheet could measure".

**C32.** A sheet that fails to load leaves the flat colour; one that loads is drawn under white. Test: [`packages/site/src/shelf/woodwork.test.ts`](../../../packages/site/src/shelf/woodwork.test.ts), "leaves a failed load showing the flat colour and no map", "binds the map and switches to white when it decodes".

**C33.** Two members of one bookcase get different boards, and a new root moves them all, the backboard included. Test: [`packages/site/src/shelf/woodwork.test.ts`](../../../packages/site/src/shelf/woodwork.test.ts), "gives two members of one bookcase different boards", "moves the whole set when the root moves", "carries the root on every member", "carries the root on the backboard".

**C34.** A rebuild keeps the boards it had, because the root is drawn once per page load. Held by no test.

**C35.** An unknown species draws the default and is reported, and a species change is reported as waiting for a rebuild. Test: [`packages/site/src/shelf/woodwork.test.ts`](../../../packages/site/src/shelf/woodwork.test.ts), "refuses an unrecognised species out loud, and still renders something", "says a species change is waiting for a rebuild, naming both halves" · [`gates/woodwork-readback.test.ts`](../../../gates/woodwork-readback.test.ts), "calls `describeWoodwork` in `applyLive` and pushes both of its lists".

**C36.** A default page fetches one woodwork sheet and the backboard's, and no other species. Test: [`gates/one-sheet.test.ts`](../../../gates/one-sheet.test.ts), "resolves the default settings to one sheet, and names which", "keeps every non-default species out of what a default page fetches".

**C37.** After the graphics context is lost in a room other than the default, neither a reload nor a later visit opens that room again, and a link to it still does. Test: [`packages/site/src/shelf/room-mode.test.ts`](../../../packages/site/src/shelf/room-mode.test.ts), "is not opened again by a reload, nor by a bare address later", "leaves the address too when a book was in hand, whose entry lies over the page’s", "still opens from a link somebody follows on purpose". That `boot.ts` calls it on a loss is held by no test.

## The room picker

**C38.** Where the browser lets a script open the picker's list, no key changes the room while that list is shut: an arrow, Home, End, Page Up, Page Down or a letter opens the list instead, and a hidden line tells a screen reader that a pick opens the page again. A browser that will not open it keeps its own behaviour. In the open list the keys are the browser's: Chrome on Windows takes Escape after a move in the list as a pick. Test: [`packages/site/src/shelf/room-picker.test.ts`](../../../packages/site/src/shelf/room-picker.test.ts), "opens the list on %s, where the browser would have changed the room" · "leaves %s %j to the browser" · "leaves the arrow to the browser when the list will not open" · "says that a pick opens the page again, to a screen reader".

**C39.** Back returns to the room that was on screen, and the picker names it: a pick first writes the room on screen into an address that names none, and a page brought back from the browser's cache sets the picker again. Test: [`packages/site/src/shelf/room-picker.test.ts`](../../../packages/site/src/shelf/room-picker.test.ts), "writes the room on screen into an address that names none, so Back returns to it: %s" · "leaves an address that already names the room on screen as it is" · "names the room on screen again when Back brings the page out of the cache: %s". That `boot.ts` writes it with `replaceState` is held by no test.

**C40.** The picker goes away while a book is in the hand, and while the Ask panel is open in a window at most 68rem wide, where the panel would cover it. Held by no test: it is a rule of the stylesheet, and only a browser lays it out.

**C41.** The picker is a plate 44px high, with one ring round the whole of it on keyboard focus and 1rem text on a touch screen, and it covers no other control. Held by no test, for the reason in C40.

## The globe

**C42.** A press on the visible part of the globe turns the globe and not the room. A press beside it, on a thing in front of it, or with a book in the hand is the room's. Test: [`packages/site/src/shelf/room-globe.test.ts`](../../../packages/site/src/shelf/room-globe.test.ts), "turns it the way the hand goes, lets it spin on, and never reaches the room" and the cases of "a press that is the room’s".

**C43.** A second finger gives the first back to the room, so a pinch that starts on the globe moves the camera. Test: [`packages/site/src/shelf/room-globe.test.ts`](../../../packages/site/src/shelf/room-globe.test.ts), "gives the first finger back to the room when a second comes down, for a pinch".

**C44.** A globe that is let go keeps the hand's speed and slows down to rest, farther on after a harder flick. For a visitor who asks for less motion it stops where it is let go. Test: [`packages/site/src/shelf/globe-spin.test.ts`](../../../packages/site/src/shelf/globe-spin.test.ts), "spins on the way it was flicked, farther after a harder flick", "stays where it is let go for a visitor who asks for less motion".

**C45.** The light on the globe stays while the map turns, and so does the part of it that goes with a light put out. Held by no test. That the globe follows the room's switches is: [`packages/site/src/shelf/room-globe.test.ts`](../../../packages/site/src/shelf/room-globe.test.ts), "follows the room’s switches from pictures laid out like its still light" · [`packages/site/src/shelf/scene-mount.test.ts`](../../../packages/site/src/shelf/scene-mount.test.ts), "darkens the globe with the room’s switches".

**C46.** A click on a turning globe never slows it: it makes it faster, up to its top speed. A hand that rests on it stops it. Test: [`packages/site/src/shelf/globe-spin.test.ts`](../../../packages/site/src/shelf/globe-spin.test.ts), "never slows for a click while it turns: each one makes it faster, up to its top speed", "stops under a hand that rests on it, stays stopped when it lifts, and follows it" · [`packages/site/src/shelf/room-globe.test.ts`](../../../packages/site/src/shelf/room-globe.test.ts), "never slows a spinning globe for a click, even one whose finger trembles".

## The lights

**C47.** Every visitor to a room can click its lights: the page has a switch for each, the "Find a light" button, and a hint that names them. When the shelf is taken down, the lights go with it. Held by no test: that the button starts hidden in the page's markup, and that the hint keeps its words about lights when a book is put back. Test: [`packages/site/src/shelf/scene-mount.test.ts`](../../../packages/site/src/shelf/scene-mount.test.ts), "can be clicked by every visitor, and go with the shelf, the hint too".

**C48.** Every flame in a room's file belongs to exactly one switch. Test: [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "gives every flame of the %s exactly one switch".

**C49.** A tap within 22 px of a candle works its switch, also when something hides the flame and not the candle. Of one switch's candles the nearest to the tap that is in sight answers, of two lights the one nearer the tap, so a tap on a light's marker works that light, and otherwise of two things under the tap the one nearer the viewer. A tap through a wall does nothing, and a tap elsewhere is left to the books and the room. Test: [`packages/site/src/shelf/room-switch.test.ts`](../../../packages/site/src/shelf/room-switch.test.ts), "works its switch, whichever flame of a stand it is on", "where the marker shows works the light it names, with another close in front", "works by the candle when something hides its flame", "passes by a light out of sight to the next one within reach", "does nothing through a wall" · [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "leaves a tap more than 22 px from every flame to the room" · [`packages/site/src/shelf/room-clickables.test.ts`](../../../packages/site/src/shelf/room-clickables.test.ts), "goes to the nearest thing under it, and to no other", "goes to the light nearest the finger, and to the nearer one of two as close", "goes to a thing in front of a light, however near the finger the light is", "is left to the books where there is nothing, and while a book is in the hand".

**C50.** No light picture of the room is fetched before somebody is about to use a switch: the mouse is over a light, the keyboard is on one, "Find a light" is pressed, or a light is clicked. Each is fetched once. The room darkens when all are here, or after a second and a half with those that are; a late sheet fades in when its pictures land. A sheet with a picture that does not load stays as it was baked, with one warning that names every such picture, after the room's own warning if it had to go back to WebP. That the page loads the room's own picture format is held by no test. The globe has five small pictures of its own, which load with the globe. If one does not load, the globe does not turn and the warning names the picture. Test: [`packages/site/src/shelf/room-switch.test.ts`](../../../packages/site/src/shelf/room-switch.test.ts), "fetches nothing until the first use, and then each picture once", "fetches its pictures as soon as somebody is about to use it, and changes nothing yet", "holds the room for a second and a half at most, and then fades its own sheet in", "leaves its own sheet as it was baked, says so once, and holds back no other" · [`packages/site/src/shelf/room-clickables.test.ts`](../../../packages/site/src/shelf/room-clickables.test.ts), "hears of it from the mouse over it, the keyboard on it and the finder, and not from afar".

**C51.** A light that goes out takes its own share off the live lights on the books, and gives it back when it is lit again. Test: [`packages/site/src/shelf/room-switch.test.ts`](../../../packages/site/src/shelf/room-switch.test.ts), "puts its own flames out and dims the live lamp by its share, and brings both back" · [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "takes off what each switch gives, and only from the lights it feeds". That the shader takes the same share off the baked sheets is held by no test: only a browser draws it.

**C52.** With every candle out, the scriptorium's books keep the 78% of their light that a bake measured. Test: [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "keeps for each switch of the %s what its bake measured", "leaves the scriptorium books the light the bake measured with every candle out".

**C53.** Each light is a named switch for the keyboard, and the room turns to it on focus. "Find a light" goes round all of them. Both are off while a book is in the hand. Test: [`packages/site/src/shelf/room-clickables.test.ts`](../../../packages/site/src/shelf/room-clickables.test.ts), "is a switch that says on or off, or a plain button for a thing that is neither", "to a light off the screen when the keyboard reaches it, over some frames", "turns the room to each light in turn, and round again, past what is no light", "is off while a book is in the hand", "is there only with a light to find and no book in the hand".

**C54.** For a visitor who asks for less motion, a light changes and the room turns at once. Test: [`packages/site/src/shelf/room-switch.test.ts`](../../../packages/site/src/shelf/room-switch.test.ts), "fades, unless the visitor asked for less motion" · [`packages/site/src/shelf/room-clickables.test.ts`](../../../packages/site/src/shelf/room-clickables.test.ts), "at once for a visitor who asked for less motion".

**C55.** Every light picture served is in the room's build record and named by its index, in both formats, and counts towards the room's 40 MB. The index names every sheet of the room, and only switches the room has. Test: [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "names in the light index of the %s each of its sheets, and only its own switches" · [`gates/room-build-record.test.ts`](../../../gates/room-build-record.test.ts), "%s: every one is recorded, named by the index and served" · [`gates/room-budget.test.ts`](../../../gates/room-budget.test.ts), "adds the light pictures to both sets, and names one that is not served".

**C56.** With every light of the reading corner out, its books keep none of the room's own light, and with the lamp or the chandelier alone out they keep the 76% or 27% a bake measured. Test: [`packages/site/src/shelf/room-switches.test.ts`](../../../packages/site/src/shelf/room-switches.test.ts), "leaves the reading corner books what the bake measured, and nothing with every light out".

**C57.** A room's night light is dark while any light is lit and comes up once the last one is out. Test: [`packages/site/src/shelf/room-switch.test.ts`](../../../packages/site/src/shelf/room-switch.test.ts), "comes up only once every light is out", "takes its picture and its scale from the index". That the shader adds it after the cap, and that the page gives the reading corner its night light, is held by no test. That the books can be read by it is judged by eye.
