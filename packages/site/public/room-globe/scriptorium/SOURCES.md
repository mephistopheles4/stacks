# Where the scriptorium's globe pictures come from (STACKS-63)

`colour.webp`, `light.webp` and `ball.json` are read back out of the scriptorium's own bake, so that
its globe can turn: the globe's plain colour, the light that falls on it, and where it stands. No new
bake made them. The scripts are `globe_lift.py` and `globe_maps.py` in
`packages/site/rooms/scriptorium/`.

The five `light-*.webp` pictures say how much of that light each of the room's switches gives, and
how much stays when all are out. `globe_shares.py` reads them off the `scans` pictures in
[`room-lights/scriptorium/`](../../room-lights/scriptorium/).

| Title | Author | Link | Licence | Changed |
| --- | --- | --- | --- | --- |
| Celestial globe | Virtual Museums of Małopolska | <https://sketchfab.com/3d-models/celestial-globe-341fa8a777e94883841409438756f747> | CC0 | laid out by longitude and latitude; the bands behind the rings filled in from the map beside them |

The room's own list is [`SOURCES.md`](../../rooms/scriptorium/SOURCES.md).
