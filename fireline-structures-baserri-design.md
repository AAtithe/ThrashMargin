# Fireline structures: the Baserri language

A redesign of every Fireline structure and neutral site, drawn by Baserri Lantegia. It follows the
Lauburu vehicles (`fireline-vehicles-lauburu-design.md`). The vehicles took their language from the
pelota court and the ikurriña. The structures take theirs from the farmhouse, the harbour and the
ironworks of the same coast. Everything lives in `packages/fireline/src/game/art.ts`. No signature,
pose field, footprint or sim rule changed, and `TEAM` is untouched.

## 1. Concept

The camera looks straight down with the light from the top left, so a structure is read by its
roof. The brief asked for "real detail", and detail at 64 px for a 2x2 is only worth having if it
stays inside one silhouette. So the system has a single rule set:

* **One roof per structure, in the side's colour.** The roof is the largest surface and the first
  thing seen, so ownership is read from it at any zoom. Neutral materials (stone, terracotta, iron,
  timber) frame it and never compete with it.
* **Planes, not gradients.** Every roof is built of flat planes. Each plane is toned by how squarely
  it faces the light (`slopeSun`, `roofTone`): lit planes move toward the tone's light value and
  shaded planes toward its dark. This keeps the faceted look of the vehicles.
* **Every structure stands on an ashlar plinth** with quoined corners (`plinth`) and a paved yard
  (`yard`: setts, flags, earth or court). The plinth is the building's footprint made visible and
  replaces the old concrete slab.

## 2. References and the drawing rule each became

| Reference | Rule in the kit |
|---|---|
| Baserri (caserío) | `gable` with an asymmetric ridge (`r` ≈ 0.42 to 0.5) in Roman tile, deep eave shadows (`eaveShadow`), tile ends along the eaves. Used by the HQ, Barracks, Quarters, Training Centre, the farm barn and the town. |
| Ashlar with quoins | `plinth`: dressed edge joints, pale quoin blocks at the corners, a lit lip on the north and west edges. Also used for emplacements (`emplacement`) and towers. |
| Hórreo | The farm's granary: a hip of tile over a timber box, its stone piers' caps peeking past the eaves. |
| Frontón | `cuadros`: court lines ruled every few pixels with every fourth one long. They replace hazard stripes on doors, pads and docks and mark the Barracks' court, the Academy's plaza and the Training Centre's yard. |
| Casa consistorial | The Command Academy: hip roof, stone belfry (espadaña) on the ridge, an arcade of piers along the front. |
| Gernika Assembly House | Battle Command: broad hip, glazed lantern over the plotting table, the oak before the door, the lauburu. |
| Getaria and Bermeo harbours | The Shipyard's basin and stone slip, bollards on the quay, the harbour office under a tiled gable. |
| Txakoli pergolas (parra) | The farm's vine rows on timber posts over furrowed earth. |
| Ferrería and the Bilbao furnaces | The Foundry's round stone furnace with iron bands and a glowing tap. The Refinery's kiln. |
| Euskalduna cranes and slipways | The Prototype Works' gantry, the Shipyard's gantry bridge, the HQ's lattice crane. All cranes are signal yellow or the side's colour. |
| Saw-tooth sheds | The Factory: `sawtooth`, five north-lit teeth in the side's colour. |
| Atalaya (watch tower) | The Uplink's and the Relay Station's round stone towers. |

## 3. Palette

Kept in a single `BS` object next to the kit. The vehicles' `LB` palette (bone, ink, outline,
graphite, signal, gunmetal) is reused wherever the structures meet the vehicles' language.

| Token | main | dark | light |
|---|---|---|---|
| stone | `#b3a78f` | `#6c6250` | `#ddd4bf` |
| quoin | `#e6ddc8` | | |
| setts | `#8c8578` | `#564f45` | `#b0a796` |
| flags | `#a39b88` | `#6b6455` | `#c9c1ad` |
| earth | `#7a6142` | `#4e3c27` | `#9f8662` |
| tile (terracotta) | `#b5603b` | `#6e321c` | `#e3946a` |
| slate (secondary roofs) | `#7d878d` | `#4a545a` | `#bcc5ca` |
| tile B, tile C (town only) | `#a4573a` / `#bf6c45` | `#5e2c18` / `#73381f` | `#d48a62` / `#e8a077` |
| render | `#ece5d3` | | |
| timber | `#5a4130` | `#2e2118` | `#8c6a4c` |
| iron | `#4d5459` | `#22272a` | `#8e979d` |
| copper | `#4f9a86` | `#2a5a4d` | `#9fd3c2` |
| glass | `#6f97a6` | `#26414b` | `#cfe7ef` |
| court | `#5d6a5c` | `#3b463b` | `#7f8c7d` |
| water / waterLight | `#356a80` / `#9ccbe0` | | |
| vine / vineLight | `#58833a` / `#93bd5e` | | |
| glow | `#ffd68a` | | |

No tokens were added to `ART` in `theme.ts`. The palette is private to the art file, like `LB`.

## 4. The livery on architecture

* **Field:** the side's colour is the main roof plane, toned per plane like any other material.
  Its ridge is drawn in the side's `stripe` colour, which is the architectural pinstripe.
* **Livery trim:** every roof in the side's colour (gable, hip, saw-tooth, vault, the Quarters'
  ring, the Field Yard's container, the Intelligence Centre's terrace) carries `liveryTrim`, an
  ink line with the stripe just inside the eaves, and a heavier ridge (1.8 px, hips 1.2 px). The
  frame is what parts a side's roof from terracotta at 1x, and it is what fixed red.
* **Secondary roofs are slate, never terracotta,** wherever a side's roof stands beside them (the
  HQ's lean-to, the Uplink's cone, the Research Lab's range, the Depot's shed, the hórreo, the
  Strike Command's charcoal store, the Helipad's hut, the Academy's tower). Terracotta is kept
  for neutral sites only, where there is no side roof to confuse it with.
* **Bands:** `band` draws an ink-edged stripe in the side's colour along an entrance or eave line,
  like the vehicles' gunwale. It marks where a building is entered.
* **Badge:** `roofBadge` places the side's insignia (inline cut, with a cast shadow) on a lit roof
  plane. Every structure carries one.
* **Prestige:** the lauburu appears only on the HQ and Battle Command (`roofLauburu`): large, in
  the stripe colour with an ink keyline, laid straight across a roof plane (radius 13 on the HQ's
  east plane, 9.5 on Battle Command's south plane). It was the rival pitch's strongest idea and is
  now the strongest ownership read in the set.
  Numerals follow the vehicle scheme: the Factory is 20 and the Prototype Works 50.
* **Accents:** walls run a kerb course of alternating side colour and stripe colour. The Fortress
  has merlons in the side's colour. The Bunker, Reactor and Helipad have a ring in the side's
  colour. Small things (Depot, Supply Cache, Fuel Well, Decoy) have a tarpaulin, tank or envelope
  in the side's colour.
* **Signal yellow** (`LB.signal`) is kept for machinery that moves (cranes, gantry trolleys,
  pump-jack beams, dock arms) and for court lines at loading edges. It never marks ownership.

## 5. Per-structure notes

**Core**

* **HQ (3x3):** the caserío. Asymmetric gable roof in the side's colour, slate lean-to annex,
  three dormers, the large lauburu across the east plane and the badge, a lattice mast with stays, the oak and a timber
  pallet. Live parts: chimney smoke, mast lamp, and a signal-yellow lattice crane slewing on its
  pivot.
* **Factory (3x3):** saw-tooth shed, numeral 20, gantry rails, a brick stack. Live parts: light
  spills from the door while it works, and the gantry and trolley traverse.
* **Power Plant:** a mill race and timber waterwheel under a hipped seam roof with a ridge lantern,
  and a fenced transformer yard. Live parts: ripples, turning paddles, arcing and the lantern glow.
* **Refinery:** a stone ore kiln with an iron band, a seam-roofed hall, conveyor rollers carrying
  ore, and a chute ruled in court lines. Live parts: the dock arm swings out while unloading
  (`working`) and the kiln glows.
* **Barracks:** a tiled caserío with a timber solana (balcony) over a frontón court. Live parts:
  the door glows while training, and the flag flies.
* **Turret, Rocket Turret, Flak Cannon:** a stone octagonal emplacement (static) under a faceted
  head in the side's colour, built with the vehicles' own `facet`, `gun`, `hatch` and `sight`.
  Aim and recoil are unchanged. The Rocket Turret shows an empty pair of tubes for two seconds
  after a salvo.
* **Wall:** stone coping blocks, phased per tile so that runs join seamlessly (joins N1 E2 S4 W8
  as before), and a kerb course of side colour and stripe colour. Three damage bands: whole,
  knocked about (blocks rotated and darkened) and breached (scorch and rubble).
* **Tech Centre:** a stone observatory drum with a glass gallery, an iron annex, and a slate
  wing in the side's colour. Live parts: the core pulses and the ring arcs turn.
* **Repair Bay:** an iron turntable with a ring in the side's colour on a court pad, and a hip
  booth. The arms still point along `turret`, with weld glow and sparks.
* **Uplink:** a stone atalaya with a terracotta cone roof and an equipment house. The dish turns.
* **Helipad:** a frontón apron. The frontis and left wall in pale ashlar, with the side's tin
  strip along the frontis; the court ruled in cuadros; the landing ring in the side's colour with
  the H in the stripe; a stone control hut under slate in the corner. Live parts: chasing lights,
  the hut's window and the windsock.
* **Research Lab:** a slate lab range in front of a stone drum carrying a dome in the side's
  colour, which turns with a glowing slit.
* **Strike Command:** a ferrería forge yard round the silo. The collar is a ring of 22 ashlar
  voussoirs, alternately pale and dark, with a ring in the side's colour at the pit's rim. The
  forge hall has a tiled gable in the side's colour and a square stone chimney that glows and
  smokes while powered. Also: a slate charcoal store, an anvil, a stone gauge blockhouse with
  quoins, and the mill race along the foot. Ready, open and launch work as before: the riveted
  doors slide by `open`, the voussoir lamps chase when ready, and the eight gauge cells fill with
  `ready`.
* **Shipyard:** a basin and stone slip with keel blocks and a hull carrying the side's band. The
  gantry bridge is in the side's colour and its trolley is signal yellow. The harbour office
  carries the badge.

**The rest**

* **Prototype Works:** a barrel-vaulted engine shop in the side's colour with arched ribs, numeral
  50, a court-ruled great door, a glowing reactor cupola and a gantry trolley.
* **Battle Command:** see section 2. The front line glows on the plotting table under the
  lantern's glazing bars.
* **Reactor Complex:** a blast furnace and cooling pond (Altos Hornos). An ashlar drum hooped in
  iron under a conical cap in the side's colour, framed in the stripe. Three hot-blast stoves with
  iron domes ringed in the side's colour on the bustle main. A stone cooling tower standing in a
  coped pond, ore bunkers and the skip incline. Live parts: the ten tuyeres glow green while
  powered, the tower steams, and the skip runs up and down the incline.
* **Fortress:** a Hondarribia bastion with real ashlar. Eight sloped talus faces, each lit by its
  own slope and coursed with staggered joints. Quoins run up every arris, a cordon goes round the
  top, and the parapet has four embrasures. A garita (sentry box) on each corner wears a cone in
  the side's colour. It carries the faceted great gun (`BASTION_TURRET` with a long `gun`), with
  aim and recoil unchanged.
* **Field Yard:** an open builder's yard, the only structure with no pitched roof. Two flat ribbed
  containers stand on outrigger feet, one in the side's colour (trimmed) and one in iron. Timber,
  ashlar blocks and a mortar box sit on the earth, inside court-ruled edges. A signal-yellow crane
  slews while it builds.
* **Command Academy:** the casa consistorial in a U. A hip roof over the main range, two
  pavilions coming forward at its ends, the arcade between them, and a square stone tower with a
  slate pyramid and its bell over the middle. Below it is the plaza ruled as a frontón. Its arcade
  windows light in turn while it trains, and its flag flies.
* **Fuel Well:** a pump jack, a fuel tank in the side's colour on stone saddles, and the pipe
  between.
* **Foundry:** a ferrería: a hall under sheet roofing in the side's colour, a stone blast furnace,
  ingots on the apron. The tap and furnace mouth glow and smoke while smelting.
* **Depot:** crates under an open terracotta shed, a pallet under a tarpaulin in the side's
  colour, and a lattice mast whose lamp is lit while linked.
* **Watchtower (1x1):** a plank platform with stone feet, a pennant in the side's colour, and a
  turning gun.
* **Quarters:** a courtyard house. One tiled roof in the side's colour runs round a square patio,
  falling outward to the eaves and inward to the patio, where the tree stands. The way in is an
  arch through the south range. It reads as a ring at 1x.
* **Point Defence (1x1):** a dressed stone block, a spinning radar bar, and a fast mount in the
  side's colour.
* **Bunker:** a stone pillbox dome inside a ring wall, with a ring in the side's colour. Its
  slits flash while the garrison fights.
* **Supply Cache (1x1):** crates under a tarpaulin in the side's colour, carrying a mending cross.
* **Intelligence Centre:** a blockhouse with a flat roof terrace in the side's colour behind a stone
  parapet. A great bone dish turns on a pier in the middle, with the aerial array in a corner and
  the screens under the front. The screens go dark when power is short.
* **Decoy:** an inflatable in the side's colour, pegged at the corners. Its sway is live.
* **Farm:** txakoli pergolas on furrowed earth, a tiled barn in the side's colour, an hórreo and a
  hay cart. The vines stir and fruit while it grows.
* **Munitions Works:** two powder magazines under grassed earth mounds, each with a stone portal
  banded in the side's colour, a ventilator cowl and a lightning rod. A narrow-gauge track runs
  along the front with a spur to each door. Shells sit on the apron by a court-ruled loading edge.
  A powder wagon in the side's colour runs the track while it works.
* **Training Centre:** an eskola in an L. Two tiled ranges meet at a valley and embrace the drill
  court in the open corner, which has a centre circle and timber bars.

**Neutral sites** keep their flag, the capture ring and the militia bar, all exactly as before. They
now stand on the same ashlar plinth and earth yard, inside a kerb ringed in the holder's colour.

* **Oil Derrick:** a riveted tank under a conical roof, a pump jack and drums.
* **Field Hospital:** an ospitalea (pilgrims' hospice) under a tiled gable with the green cross on
  a bone plate.
* **Relay Station:** a stone atalaya with a sweeping dish, and an equipment hut.
* **Town (3x3):** six caseríos under tiles of three firings round a flagged plaza with a fountain,
  and a church with its nave and square tower.

**The 2x2 plans, told apart by form.** Each reads at 32 px per tile from its plan:

* Quarters: a ring round a patio.
* Training Centre: an L round a court.
* Academy: a U with a tower.
* Field Yard: flat containers in an open yard.
* Intelligence Centre: a flat terrace with a dish.
* Barracks: a long gable over a court.
* Depot: a shed, a tarpaulin and crates.
* Decoy: a soft pillow.

**Construction.** `riseFooting` draws the footing round the whole plot (earth, and a stone course
with joints) before the rise clip. Over the risen part, `riseScaffold` draws:

* a timber walkway round the edge, with planks and poles every 8 px
* along the rising front, a course of ashlar blocks being set
* a block swinging on a gin pole's rope

The old yellow cage is gone.

**Damage.** `buildingDamage` keeps its thresholds and its hash-placed positions. In place of the
old holes it now draws:

* scorched stone
* `brokenRoof`: shards of tile thrown round a dark loft, with rafters and battens showing (one
  snapped short) and a lit broken edge
* cracks that step along the masonry joints
* below hp 0.25, `rubble`: dressed blocks fallen at the plinth

All of it is live and costs about what the old damage did. Walls keep their three cached damage
bands.

## 6. Caching

Each structure function takes a layer mask `L`. `ST` draws what never moves and `LV` draws what
does (`type StructureFn = (ctx, w, h, team, pose, L)`).

* `drawBuilding` stamps the `ST` layer, together with the ground shadow, from
  `structureSprite(ctx, key, w, h, draw)`. It then draws the `LV` layer live on top. With
  `setStructureCache(false)` both layers draw directly, as a reference path.
* **Key:** kind + owner + `L` if low power. Walls also add their joins and damage band. The static
  pose is fixed (t 0, rise 1, aim 0, not working, ready and open 0). Anything that depends on
  `t`, aim, `working`, `ready`, `open`, `sinceShot` or the exact hp is therefore in the live
  layer by construction.
* **Resolution:** like `sprite()`, the sprite is rendered at the canvas's current device scale,
  rounded up to half steps and clamped to 1 to 4. The key includes it. Each sprite is padded by
  10 px so eave shadows and overhangs are kept.
* **Budget:** 16 million pixels, LRU. A hit moves its entry to the back of the map, and the oldest
  entries are evicted until the new one fits.
* **Correctness:** the rise clip is set before the stamp, so it clips both layers. Ghosts and
  decoys work because the stamp is drawn with the caller's `globalAlpha`. `baseAlpha` is forced
  to 1 only while the sprite renders. Low power is part of the key. Damage is drawn live by
  `buildingDamage`, and the wall's three looks are three keys.
* Neutral sites use the same cache (`site:<kind>`). Their machinery does not depend on the holder,
  so the holder's ring, the flag, the moving parts and the lamps are live.

**Measured** with `node packages/fireline/scripts/perf-render.cjs --size large` (large map, minute
25, 239 units):

| | frame work median | p95 | p99 |
|---|---|---|---|
| Before (old art, no structure cache) | 1.80 ms | 7.80 ms | 13.60 ms |
| After, run 1 | 1.60 ms | 5.70 ms | 8.70 ms |
| After, run 2 | 1.50 ms | 5.80 ms | 9.10 ms |
| Finishing pass, run 1 | 1.70 ms | 6.30 ms | 9.30 ms |
| Finishing pass, run 2 | 1.70 ms | 5.90 ms | 8.20 ms |

The finishing pass costs about 0.1 to 0.2 ms of median against the first cut, from the richer
live damage and scaffold and the Reactor's skip. It stays under the old-art baseline at every
percentile. The new art draws several times more paths per structure than the old, but most of
them are stamped once. A frame therefore does less structure work than before, and the tail improved the
most. The first frame of a new zoom level pays to build each visible sprite once.

## 7. Weaknesses, plainly

* **Red is better but still the closest call.** The livery trim and the slate secondary roofs
  fixed it on every structure. But a town held by red still shows a red kerb round terracotta
  roofs, because sites keep terracotta and have no side roof.
* **The ochre side's trim is black.** Its stripe is near-black, so its livery trim and lauburu are
  ink on ochre. That reads strongly, but it is a different look from the cream frame the other
  three sides wear.
* **The Academy's pavilions read as crossed boxes at 1x.** They are small square hips. The U plan
  and the tower carry the identity; the pavilions themselves are noise at that size.
* **Fine detail is resolution-bound.** Tile courses, ashlar joints, rafters and planks appear only
  at 1.25 device pixels per unit or more, and some only at 2.5. On a 1x display at default zoom the
  roofs are planes with their trim, which is intended, but the gallery's 2x column flatters it.
* **Rising walls look odd.** Each wall tile gets its own scaffold ring, so a rising run reads as a
  row of little cages rather than one long scaffold.
* **Damage is not material-aware.** The broken roof throws terracotta shards and shows rafters
  even on an iron, glass or earth roof (the Factory's glazing, the Munitions mounds), and on a
  round stone drum.
* **Memory.** At a device scale of 4 a 3x3 sprite is 464 x 464 px. The 16M-pixel budget holds
  about 75 of them before evicting, enough for one screen but not for every kind of every side at
  every zoom. Rapid zooming rebuilds sprites, with a frame spike on the first frame at each new
  scale.
* **Sites do not show their holder on the roof.** Only the kerb ring and the flag do this, as
  before.
