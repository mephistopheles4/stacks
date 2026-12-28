# The room and the bookcase: how it works

How the default page draws a bookcase in a room, and the reasons a person changing it needs. What must stay true is in [the claims](04-claims.md). The page's query strings are in [the shelf's inspectors](../../shelf-inspectors.md).

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [Page mode and the room list](#page-mode-and-the-room-list)
- [A theme is a room](#a-theme-is-a-room)
- [How a room loads, and how it fails](#how-a-room-loads-and-how-it-fails)
- [The GLB carries the room's data](#the-glb-carries-the-rooms-data)
- [The room is unlit](#the-room-is-unlit)
- [The globe turns under a still light](#the-globe-turns-under-a-still-light)
- [A light goes out by its share](#a-light-goes-out-by-its-share)
- [Two texture sets and one worker](#two-texture-sets-and-one-worker)
- [The bake is committed with its record](#the-bake-is-committed-with-its-record)
- [The camera turns about an anchor](#the-camera-turns-about-an-anchor)
- [The room is a cutaway](#the-room-is-a-cutaway)
- [Floor stacks](#floor-stacks)
- [The abandoned bookcase](#the-abandoned-bookcase)
- [The bookcase is two meshes](#the-bookcase-is-two-meshes)
- [A sheet carries its own size and grain](#a-sheet-carries-its-own-size-and-grain)
- [No two boards alike](#no-two-boards-alike)
- [The species menu answers in words](#the-species-menu-answers-in-words)

<!-- END doctoc -->

## Page mode and the room list

[`room-mode.ts`](../../../packages/site/src/shelf/room-mode.ts) decides what the page draws before the scene is built: `?solo` wins, then `?shelf`, then a browser that asks for reduced data gets the bookcase alone, and everyone else gets the room. `DEFAULT_PAGE_MODE` is the one switch that takes the room off the landing page. A room id comes from the address, a debug link or storage, so it is looked up in `ROOMS` and never joined into a path.

[ADR-0164](../../adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md) · [ADR-0180](../../adr/0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md)

## A theme is a room

Adding a theme is one entry in `ROOMS`, one GLB folder under `public/rooms/`, its build folder under `packages/site/rooms/` and its credits in [`room-credits.ts`](../../../packages/site/src/notice/room-credits.ts), which does not typecheck without them. `ROOMS` holds two rooms, the reading corner (the default) and the scriptorium. [`room-picker.ts`](../../../packages/site/src/shelf/room-picker.ts) builds the picker from the list, and builds nothing for a list of one. A pick reloads the page at a new address instead of swapping the scene, and first writes the room on screen into an address that names none, so Back returns to it. Lighting and fog belong to the room, so the debug link records them as differences from that room and drops them when the room changes.

[ADR-0180](../../adr/0180-a-theme-is-a-room-and-the-visitor-picks-it-from-a-fixed-list.md) · [ADR-0262](../../adr/0262-the-scriptorium-is-the-second-room.md)

## How a room loads, and how it fails

The list of books comes before either. The page waits for it however long it takes, and says so after `SLOW_LIST_MS`, because a limit would shut out a visitor on a slow line at every reload. A list that fails or cannot be read is a sentence and no shelf. A 404 is an empty shelf: the site was built before `stacks build` ran.

The loading screen is in the page's own HTML, first in the body (`components/Loading.astro`), so it is painted before the page's logo and attribution and before any script has run. The stylesheet does not draw it without a script or for a visitor who asks for less data, and hides it after a minute if no script has taken it over. A page that draws no room takes it away as soon as its script runs.

The shelf mounts first and the room loads behind the loading screen. It lifts when every texture the room asked for is applied or has failed, not when the files have arrived. One failed texture is a warning. A GLB that fails to fetch, parse or carry its data, a room with fewer than half of its textures on it once KTX2 and WebP have both been tried, or a load that has not settled after `ROOM_STALL_MS`, is one failure: one warning, the room taken out, and the plain shelf with painted shadows. A load that ends without a room fetches nothing more. A lost context ends the same way on a page with real-time shadows, and the page does not load the room again. A page whose shadows were already painted keeps the sentence that asks for a reload, and the reload loads a room again. If that room was not the default one, the page also forgets the visitor's pick of it and takes it out of the address, so a reload or a later visit opens the default room (`forgetLostRoom`).

The plain shelf must be rebuilt in that case and not only uncovered. The main bookcase is laid out without the abandoned books as soon as a room is asked for, so the shelf that is left when the room fails would be missing them.

A visitor can also leave while the list or the room is loading. Safari ends the downloads as soon as the next page starts to load, and shows the kept page again on Back, with a load that failed. A kept page that never finished loading is therefore loaded again, once, by [`page-return.ts`](../../../packages/site/src/shelf/page-return.ts). It asks when the page is shown and not when it is left, because on an iPhone the load has failed before `pagehide` fires. A list or a room that failed for its own reasons gets another try the same way. The address is kept, and with it the room and its settings. A page with a book in the hand is left alone, and so is one with a conversation or an unsent question in Ask the library, because only the page holds them. A page whose graphics failed is left alone too: the reload would walk it back into the room.

[ADR-0164](../../adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md) · [ADR-0091](../../adr/0091-a-lost-context-falls-back-to-painted-shadows.md)

## The GLB carries the room's data

The opening camera, the room's box, the live lights and the slots are named empties in the GLB, read by [`room-data.ts`](../../../packages/site/src/shelf/room-data.ts). `rooms/<id>/room-data.json` is where they are written, and `add_room_data.mjs` puts them in the GLB, also as the last step of a bake. Change the JSON and run the script; a number typed into the page would be wrong for the next room. A room missing the camera, the box, the ambient, key or fill light, or `slot_abandoned` has failed. Nothing notices a missing `slot_bookcase` or `slot_wishlist_*`: the camera then has no bookcase to stop at, or that stack is not drawn. The camera's empty may also carry the lens, `fov`; without one the room opens at the page's own 40 degrees. The lamp is optional: without `live_lamp` the shelf's own lamp is put out. ADR-0164 counted the lamp as required, and the code no longer does.

The bookcase does not move to `slot_bookcase`. The room is built round the bookcase at the origin, and the slot says where the baked one stood. That baked bookcase has four rows, and its shadow is in the walls, so in a room the live one never stands lower than that.

[ADR-0164](../../adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)

## The room is unlit

Every room mesh is a `MeshBasicMaterial` with its light baked into its textures, apart from the candle flames, which have a shader of their own. It casts nothing and receives nothing, so the bookcase stays the only thing that reads the shadow map. The live lights are for the books and the bookcase.

The room is dark, so a book in the hand would be dark too. [`pickup.ts`](../../../packages/site/src/shelf/pickup.ts) fades the room's lights out of the held book's pass and fades in a key and a fill that travel with the camera. They are invisible outside a room, because every visible light is counted in every lit program.

[ADR-0088](../../adr/0088-one-program-samples-the-shadow-map-in-two-draws.md) · [ADR-0164](../../adr/0164-the-room-is-the-default-page-and-the-glb-carries-its-camera-and-lights.md)

## The globe turns under a still light

Each room's floor globe can be turned. Its light is baked, so the mesh itself must not turn: its bright side would go round with it. When the room has loaded, [`room-globe.ts`](../../../packages/site/src/shelf/room-globe.ts) takes the ball's triangles out of the baked mesh and draws a sphere there with two pictures, laid out by longitude and latitude about the globe's own axis. The colour slides round the axis, and the light stays. `ROOM_GLOBES` there says, for each room, which mesh holds the ball and which switches light it.

The scriptorium's bake has the light in the ball's colour. [`globe_lift.py`](../../../packages/site/rooms/scriptorium/globe_lift.py) reads both back out of the bake and [`globe_maps.py`](../../../packages/site/rooms/scriptorium/globe_maps.py) writes them, so a new bake of the `scans` sheet needs both run again. The room's lights darken the ball too: [`globe_shares.py`](../../../packages/site/rooms/scriptorium/globe_shares.py) reads each switch's share of the light off the `scans` pictures into the same layout, and the ball's material follows the switches through `dress` in [`room-switch.ts`](../../../packages/site/src/shelf/room-switch.ts). Run it again when those pictures change. The reading corner keeps the colour and the light in sheets of their own, so one script, [`globe_pictures.mjs`](../../../packages/site/rooms/reading-corner/globe_pictures.mjs), reads everything out of the served files, the night light's share too; run it again when a globe sheet or a globe share changes. Both rooms' pictures are served from `public/room-globe/`, since the room gates take every folder under `public/rooms/` for a whole baked room.

A press on the visible ball is taken before the canvas hears it, and is the globe's to its end. A second finger announces the first to the canvas again, because the camera counts only the fingers whose press it saw. [`globe-spin.ts`](../../../packages/site/src/shelf/globe-spin.ts) works the angle out from the time since the globe was let go, so it stops at the same place at any frame rate. A click on a turning globe makes it faster and never slows it, so a hand that comes down on it takes hold only once it moves, or has rested there for `CATCH_SECONDS`.

## A light goes out by its share

A visitor can put out the lights in a room. The light is baked into the sheets, so [`room-switch.ts`](../../../packages/site/src/shelf/room-switch.ts) gives each sheet a small picture of every switch's share of its light and one of the rest, and draws the sheet times (shares still lit) / (all shares). The pictures are fetched once somebody is about to use a switch. The room waits for them a second and a half at most; a sheet whose pictures come later fades in then, and one whose pictures fail stays as it was baked. [`room-switches.ts`](../../../packages/site/src/shelf/room-switches.ts) lists each room's switches, which flames each one works, and `keeps`, how much of the page's own lights on the books is left when it is out.

[`room-clickables.ts`](../../../packages/site/src/shelf/room-clickables.ts) is shared by everything in the room that can be clicked. It gives each thing a real button for the keyboard, and turns the room to it on focus. A tap goes to the nearest light in sight, and a candle counts as in sight when its flame is hidden but its wax is not.

To make the scriptorium's pictures: bake every sheet with every light on, with each switch out, and with all of them out ([`bake_switch.py`](../../../packages/site/rooms/scriptorium/bake_switch.py)), then run `light_shares.mjs`. Bake a sheet that is cut into slivers at the size it is served, or neighbours blend and a light seems to stay on. Then run `encode_ktx2.mjs <room> <ktx> lights` and `record_build.mjs <room> lights`, all in [`rooms/shared/`](../../../packages/site/rooms/shared/). Then run [`bake_books_light.py`](../../../packages/site/rooms/scriptorium/bake_books_light.py), and copy what each switch leaves into `lights.books.left` in `build.json` and into `keeps`. The commands that made the scriptorium's are under `lights` in its `build.json`. A new bake of a room needs all of it again, or the lights go out by the old bake's shares.

The reading corner's pictures are made another way, because its bake packs some sheets differently each time. [`save_scene.py`](../../../packages/site/rooms/reading-corner/save_scene.py) saves the built room before its own bake, [`bake_lights.py`](../../../packages/site/rooms/reading-corner/bake_lights.py) bakes each switch's light alone onto the layout of the served GLB, and [`light_shares.mjs`](../../../packages/site/rooms/reading-corner/light_shares.mjs) in the same folder makes the pictures. The encode and the record are the shared ones. The commands, with the step that unpacks the served GLB, are under `lights` in its [`build.json`](../../../packages/site/rooms/reading-corner/build.json). A table candle has pictures only for the ten sheets it visibly reaches. The room's served sheets are clipped where the reading lamp shines on them, so the shares there add up to more than 1, and the page counts them no higher.

With the big lights off, next to nothing is left in the reading corner, so a faint cool light comes up, as if from behind the visitor. `nightShare` in `room-switches.ts` sets how far up it is: as far as the last of the room's big lights is out, a big light being one whose `keeps` say it gives more than a twentieth of the room's light. So it is dark while the reading lamp or the chandelier is lit, and all the way up with only the candles and the desk lamp lit. It rises in step with the fade: when it waited for most of the light to go, the room dipped darker than it ended. Far from the reading lamp the room is therefore darker with that lamp alone lit than with every light out, so that its own warm look stays as it was baked. No light in the room's own bake stands for it. It has a picture for each sheet, `night` in the index, and an ambient light for the books, `ROOM_NIGHTS` in `room-switches.ts`. It is added after the shares are capped at 1, because it is bluer than anything the warm sheets hold. Two things on the desk need it corrected, by [`night_light.mjs`](../../../packages/site/rooms/reading-corner/night_light.mjs): the lamp's green glass gave back so much of it that the shade looked lit with its bulb out, and on the envelope's dark edges its blue was more than the picture can hold, which left yellow lines.

[ADR-0293](../../adr/0293-a-rooms-lights-go-out-by-shares-of-the-baked-light.md)

## Two texture sets and one worker

Each room ships its textures twice: KTX2 (ETC1S), which is the default because it takes far less GPU memory, and WebP, which every browser can draw. The reading corner's two sheets of green panelling are UASTC instead: they are nearly black in places, and ETC1S drew coloured blocks there. `FINE_SHEETS` in `encode_ktx2.mjs` names them. `DEFAULT_ROOM_CODEC` in [`room-codec.ts`](../../../packages/site/src/shelf/room-codec.ts) is the switch, and `?tex=webp` or `?tex=etc1s` picks one for a single load. The first KTX2 failure moves the whole page load to WebP and warns once.

A mesh's node names its texture in one of two ways: `albedo` and `lightmap`, a colour texture and a light texture apart, or `baked`, one texture with the light already in the colour. The reading corner uses both, the scriptorium only `baked`. Two nodes that name the same `baked` file share one texture.

The transcoder builds functions with `new Function`, which the page's policy refuses. So it runs in a worker served from its own file, under a policy that lets it evaluate code and reach nothing. Two things follow. The page fetches the wasm and posts the bytes in, because the worker may fetch nothing. And the worker must never start from a `blob:` URL, which would give it the page's policy and draw the room white. For the same reason no texture may be packed inside the GLB: three would load it through a `blob:` image. After a three upgrade, run `packages/site/rooms/basis/make_ktx2_worker.mjs` and commit what it writes.

[ADR-0163](../../adr/0163-wasm-is-allowed-on-the-page-and-eval-is-confined-to-the-ktx2-worker.md) · [ADR-0165](../../adr/0165-the-fixture-preview-and-the-tunnel-launcher-carry-a-fixture-build-only.md)

## The bake is committed with its record

The files under `public/rooms/<id>/` are baked by Blender on one machine and committed. `build.json` records the command, the tool versions and the hash of every input and served file; `inputs.json` names each input that lives outside git, with its page, licence and hash; `credits.json` adds what the credits modal says of each. To change a texture, rebake and refresh the record. The reading corner's served files are its bake 13, and its record's check from clean inputs covers bake 10 only. The scriptorium is baked in parts by [`bake_room.py`](../../../packages/site/rooms/scriptorium/bake_room.py), one Blender run a part, and joined by [`pack_room.py`](../../../packages/site/rooms/scriptorium/pack_room.py). G73 (`room-build-record`), G74 (`room-budget`) and G75 (`room-inputs`) hold the three, and none of them proves that the bake would make the same files again.

[ADR-0161](../../adr/0161-the-room-is-committed-baked-with-a-record-and-fetchable-inputs.md) · [ADR-0160](../../adr/0160-gltfpack-is-a-pinned-root-devdependency-run-through-node.md) · [ADR-0162](../../adr/0162-the-rooms-directory-is-allowed-on-its-sources-file.md)

## The camera turns about an anchor

In a room, `OrbitControls` turns and pans about a point on whatever is at the centre of the screen. [`room-orbit.ts`](../../../packages/site/src/shelf/room-orbit.ts) places that point on entering a room, when the camera is framed anew or given back by a held book, at the start of a pan, and at the first turn after a move. A turn alone never moves it, so a drag goes round what the visitor was looking at. The wheel and a pinch walk the camera instead of changing the distance to the anchor, because a distance that shrinks to nothing stops the zoom. A pan and a walk take their speed from how far away the thing ahead is. Keyboard walking has a fixed speed, `KEY_WALK`. Every step ends in `confineBoth` (a walk or a pan) or `confineTurn` (a turn), which keep the camera within the outer limit, 50 units past the room's box, and out of the bookcase.

Finding what is ahead is a raycast against the whole room. It runs once when a gesture starts and at most once per `PICK_EVERY_MS` during a pinch or a run of the wheel, through a tree built for large meshes in [`ray-bvh.ts`](../../../packages/site/src/shelf/ray-bvh.ts); without both, a phone drops to a few frames a second.

`leave()` puts back every `OrbitControls` field the room changed. A field added to `enter()` needs its line in `leave()`, or the plain shelf inherits it after a failed room.

[ADR-0192](../../adr/0192-the-room-turns-pans-and-zooms-with-orbitcontrols-about-an-anchor-at-the-centre-of-the-screen.md)

## The room is a cutaway

The camera may stand outside the room, and the near walls must not hide it. [`room-cutaway.ts`](../../../packages/site/src/shelf/room-cutaway.ts) drops the outward faces of the walls, the ceiling and the floor when the room loads, so each is drawn from inside only. The meshes are chosen by name through `CUTAWAY_NAMES`: a new room's shell must use those names, or its walls block the view. One-sided stonework that faces into the room must carry another name: it needs no cut, and the cut would take the parts of it that turn away from the room's centre, such as the near side of a window's recess. The name is read off the mesh's parent, since the packer names the node and not the mesh.

What hangs or stands on a wall goes away with it. A picture frame, a door and a clock have backs, so from outside they would hang in the air: a mesh whose extras name its walls as `on_walls` is hidden while the camera is outside that wall. The bake joins the frames of several walls into one mesh, so the page splits such a mesh when the room loads, each triangle going to the nearest of the walls it names. The panelling names its walls too, because the ledge of its rail showed from outside as a black line. `on_walls` in the reading corner's [`room-data.json`](../../../packages/site/rooms/reading-corner/room-data.json) is where the walls are written, and `add_room_data.mjs` puts them in the GLB. A room's own stonework goes the same way, with a third number on its wall: how far into the room that wall's pieces reach. The page then splits the mesh into its loose parts, as the stones were built, and each one within reach goes whole; a part in a corner goes with either wall, so nothing blinks as the camera passes the corner. A fourth word, `faces`, counts a sheet face by face, for the scriptorium's vault, whose edge is black where the ribs along the wall hid it from the bake. From inside, the whole mesh is drawn as the bake left it, and the parts stand in for it only from outside or above. The ribs across the middle of the vault belong to no wall and stay. From outside and above, the backs of the stones are seen, which the bake left black, so the parts take the tone of one lit place of the picture there: `unlit_tone` in `room-data.json` names the place, and has to be picked again after a bake. The rug before the door lies on the floor and stays, and so do the soft shadows baked there. No light reached the floor under their feet, so [`floor_under.mjs`](../../../packages/site/rooms/reading-corner/floor_under.mjs) fills those texels from the floor round them after a bake, before the encode; without it the feet were left as black holes.

Fog is measured from the room, so `fogOutside` pushes it and the far plane back by as far as the camera stands outside.

[ADR-0193](../../adr/0193-the-room-is-a-cutaway-the-camera-may-stand-outside-it-and-its-walls-are-drawn-from-the-inside.md) · [ADR-0178](../../adr/0178-the-room-is-closed-by-its-own-wall-pieces-and-the-camera-comes-in-at-the-box.md) · [ADR-0092](../../adr/0092-the-fog-range-is-measured-in-framing-distances.md)

## Floor stacks

Wishlist books lie on the room's floor stacks, on top of stack bases baked into the room. [`room-wishlist.ts`](../../../packages/site/src/shelf/room-wishlist.ts) deals them in turn, in title order, up to `STACK_CAP` on each. The rest are not drawn, and they stay in `library.json`. Each is a group of its own, so it can be picked up. The baked bases cannot, and they do not block a click on a book behind them. The plain shelf draws no wishlist book.

[ADR-0170](../../adr/0170-private-is-the-only-control-on-a-wishlist-book.md)

## The abandoned bookcase

`abandoned` is still a shelved status, and only the room moves those books: [`room-abandoned.ts`](../../../packages/site/src/shelf/room-abandoned.ts) takes them off the main bookcase and stands them in one of two rows at `slot_abandoned`. It is always two rows, because the things on its top are baked there. Every book is spine out, whatever `face_out` says. A room without `slot_abandoned` has failed. The case and its books neither cast shadows nor read the shadow map.

[ADR-0175](../../adr/0175-the-abandoned-books-leave-the-main-bookcase-for-one-of-their-own-in-the-room.md)

## The bookcase is two meshes

The planks and uprights are joined into one mesh and the backboard is the other, because each mesh that reads the shadow map is a draw that reads it. `joinWoodwork` throws when a member lacks an attribute the others have. Leaving the odd one out as a mesh of its own would render correctly and add a third reader.

The planks stop `PLANK_INSET` short of the uprights, and the backboard by twice that, so no two faces share a plane. [G51](../../gates.md) (`coplanar-faces`) reads each `BoxGeometry` call out of the text of `buildShelf` in [`scene.ts`](../../../packages/site/src/shelf/scene.ts), so a box must stay written inline there as the first argument of `veneered`.

[ADR-0088](../../adr/0088-one-program-samples-the-shadow-map-in-two-draws.md)

## A sheet carries its own size and grain

[`woodwork.ts`](../../../packages/site/src/shelf/woodwork.ts) lays a photographed veneer at its true size, with the grain along each member. A sheet states its world size, which way its figure runs and its mean colour; the code turns the coordinates from those, so a new sheet needs its three values measured and no new branch. The mean colour shows until the photograph decodes, and stays if it fails.

The fine ridges are a drawn normal map, since a scanned veneer carries no useful relief. At strength 0 no map is bound and none is drawn.

[ADR-0080](../../adr/0080-the-woodwork-is-rosewood-and-its-relief-is-drawn.md)

## No two boards alike

`varyMember` shifts, mirrors, scales, turns and tints each member's share of the sheet, from dice rolled on a random seed, the root, and the member's name. It writes into the geometry, so it must run after the coordinates are laid, and the joined mesh keeps it. The root is drawn once per page load and kept across a rebuild, so moving a slider does not reshuffle the boards. `?woodSeed` pins it. The abandoned bookcase uses a root of its own, or it would be the same boards again.

[ADR-0080](../../adr/0080-the-woodwork-is-rosewood-and-its-relief-is-drawn.md)

## The species menu answers in words

The species is a setting, and an unknown one draws the default and says so, as does one waiting for a rebuild: `describeWoodwork` returns what is in force and what was refused, and the debug panel shows both. A species change needs a rebuild because the coordinates are written into the geometry at that sheet's size. A visitor's page fetches only the default species and the backboard. Keep that backboard sheet off the menu: it is a constant.

[ADR-0081](../../adr/0081-the-woodwork-sheet-is-a-menu-and-the-shelf-says-what-it-resolved.md)
