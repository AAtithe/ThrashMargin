# Rise of The Bird and The Bastard: second round of looks and layouts

Concepts only (2026-12-26). Nothing here is deployed and the game does not use it. Made after the first
round (`../bird-looks`) was turned down on both the look and the layout. Each picture pairs a new way of
drawing the dale with a new way of laying out the screen; the two halves can be mixed.

1. Morning in the valley: a 3D village in low sun; the dale fills the screen, panels float at the edges.
2. The board: the dale as a block cut out of the ground; build list at the left, chains of goods below.
3. Lantern light: a winter night; orders sit in a ring round the building, one sentence says what is wrong.
4. The open book: the reeve's ledger on the left page, a plan of the dale on the right, paths by load.
5. The Fireline look: the owner's favourite of the nine games. The ground is painted by Fireline's own
   `createTerrainPainter` from the dale's map; the buildings are new, drawn from above to match; the screen is
   Fireline's rail, console, radar and feed. Silver, stocks and homes are real; hands, progress and messages are not.
6. A medieval Fireline (the owner's direction, refined from 5): the same ground and layout, with standing walls,
   pitched roofs, cast shadows, relief, trees and people that stand up, and an oak and brass console. Still flat
   canvas, no 3D library. Many of the trees and rocks are dressing, not in the save.

The land, buildings, people and paths are from real saves. Stocks and household counts in 1 and 2 are read
from the save. The rest of the wording and figures (trend lines, alerts, advice) is written by hand to show the layout.

`source/` makes them: unzip the saves beside the scripts, copy the game's `src/game/art.js` in, put the two
fonts in `f/`, `npm install`, start Vite on port 5195 and run `node shot.cjs morning board lantern book fire fire3`
(it writes to a scratch folder named inside it). `main.js` holds the light and colour, `world.js` the models.
