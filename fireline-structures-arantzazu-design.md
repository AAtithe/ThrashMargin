# Fireline structures: the Arantzazu kit

Status: a competing pitch, not adopted (2026-12-05). It was built for every structure and site and
judged side by side with the Baserri pitch (`fireline-structures-baserri-design.md`), which shipped:
Baserri's structures read as buildings at play scale and kept ownership on every piece, where this
kit's walls lost the side's colour and several 2x2s read as abstract panels. Its HQ, a large lauburu
on the side's field, was the strongest single piece in either pitch, and Baserri's HQ borrows the
idea. The code lives only in the pitch's own branch; the text below describes the pitch as built.

The structures redrawn to stand beside the Lauburu vehicles (`fireline-vehicles-lauburu-design.md`),
after twentieth-century Basque modernism. Code: `packages/fireline/src/game/art.ts`, the section
headed "Structures: the Arantzazu kit". Check it with
`node packages/fireline/scripts/vehicle-gallery.cjs --buildings --out <dir>/b.png` (five pages, every
structure and site in four sides, low power, two damage bands, rising, and at twice the size) and
`--tableau --zoom 1.4` (at play scale beside the armies).

## 1. Concept

The vehicles are faceted armour in the side's colour with bone, ink and graphite. A base of the same
family should not be a pile of military boxes: it should look like it was designed, by people with
a tradition of designing in stone, iron and concrete. The brief asked for Basque inspiration; we took
the modern movement rather than the farmhouse, because it is the part of that tradition that already
thinks in hard planes, deep shadows and bold single materials, which is what reads from straight
above at 32 pixels a tile.

The camera looks straight down with the light from the top left. So the roof is the reading surface,
and height is told by the shadow each mass throws, the way an architect's site plan does it. Every
structure is a composition of a few masses on a stepped platform, each mass in one material, one of
them in the side's colour.

## 2. References and the rules taken from them

| Reference | Drawing rule | Kit function |
|---|---|---|
| Pena Ganchegui, Peine del Viento and Plaza de la Trinidad plinths | Every structure stands on a stepped granite platform: one to three tiers, each a tread narrower and a shade lighter, its top paved in coursed slabs (cross joints only up close). | `plinth`, `tier`, `pavers`, `terrace` |
| Site plan convention | Every mass throws a hard shadow down and to the right, `0.72 * height` across and `height` down, with a soft edge; taller masses throw longer shadows, so a campanile reads as tall without any perspective. | `azShadow`, `discShadow`, `mass`, `drum` |
| Basilica of Arantzazu (Saenz de Oiza and Laorga) | Diamond-point stone: a grid of small pyramids, each face toned by the way it turns, so the cladding glitters toward the light. Used on towers, the HQ's flanking towers, defensive bases and Battlefield Command. | `diamonds` |
| Oteiza's frieze of apostles | A band of the stripe colour cut by a row of narrow voids, along a front. | `frieze` |
| Chillida's iron (the doors of Arantzazu, the Peine del Viento) | Heavy square-ended bars with a thrown shadow and a lit edge, for masts, gantries, cranes and pipework; the comb (a trunk opening into three tines) as a mast head. | `iron`, `comb` |
| Mondragon cooperative works | Board-marked concrete: boards in slightly different tones, and up close their joints and the rows of tie holes. | `boards` |
| Moneo's Kursaal | Ribbed translucent glass prisms turned a little off the grid, glowing from within while the building is powered. | `glassSkin`, `glassGlow`, `prism` |
| Euskalduna shipyard and the cor-ten of the Bilbao waterfront | Riveted plate in courses, each course weathering darker toward its lower seam. | `plates` |
| Bilbao metro canopies (Foster) | Small ribbed glass shells over stairs and loading bays. | inline in helipad, depot, hospital |
| The Alhondiga (Starck) | An atrium on columns, each in a different material. | Academy |
| Fronton courts | The court's outline and its cuadros, every fourth long, as floor marking on yards, aprons and the dock; numbered up close. | `frontonFloor` |
| Baserri and teja | Gabled roofs of terracotta tile, the plane toward the light lit, timber barge boards at the gables. Only on the farm and the neutral town. | `gable` |

## 3. Palette

The materials are `AZ` in art.ts (not `ART` in theme.ts: they are drawing tones, private to the
kit, the way the vehicles' `LB` is). Each is a Tone, so `facet` and `planeTone` light it like armour.

| Material | main | dark | light |
|---|---|---|---|
| granite (platforms, paving) | `#7e796f` | `#46423b` | `#b9b3a5` |
| concrete (board-marked masses) | `#b4b1a6` | `#6b6a63` | `#e4e1d6` |
| stone (diamond point) | `#cfc5ab` | `#776d59` | `#fbf4e1` |
| glass (Kursaal) | `#93aeae` | `#425a5b` | `#e6f0ec` |
| cor-ten | `#96502e` | `#4a2313` | `#d4844f` |
| iron (Chillida) | `#36322f` | `#121110` | `#7f7870` |
| turf (vault mounds, trees) | `#5f7541` | `#2f3e1d` | `#97ad69` |
| teja | `#a5583a` | `#55271a` | `#de8e66` |

Single tones: timber `#c49c63` (formwork, barge boards), glass light `rgb(255,204,124)` (additive),
water `#1f3d4b`, asphalt `#37393a`, yard floor `#2b3033`. From the vehicles' `LB`: bone, ink, outline,
graphite, signal yellow (`#e8b42a`, cranes and trolleys), butane orange (tanks, windsocks), mender
green, enamel (dishes, containers).

## 4. Livery on architecture

- **The side's colour is one confident field on a roof**, never a trim: the HQ's nave, the barracks'
  ranges, the factory's sawtooth slopes, the power station's transformer, a module, a barn. `field`
  draws it with standing seams up close, the stripe colour as a pinstripe just inside its edge, and a
  band of the stripe across the entrance edge. Every structure carries at least one field big enough
  to name the owner at 1x; the defensive towers carry it on their weapon instead, which is the
  vehicles' own turret language.
- **The stripe colour** is the pinstripe, the band over doors (munitions), the ring inside a drum
  (power, research, reactor), the H on the helipad, Oteiza's frieze and the lauburu itself.
- **The insignia** (the side's badge with its inline cut) sits on every roof, at a size that reads up
  close and is a coloured spot at 1x.
- **Catalogue numerals** like the fleet's, odd numbers from 1 (Command Yard) upward, drawn only at the
  close reading distance (`roofNumeral`).
- **The lauburu** is reserved for the two command buildings: the Command Yard (in a medallion on the
  nave) and Battlefield Command.
- Neutral sites have no side: their platform is banded in the holder's colour (grey while nobody
  holds it) and the flag on the pole is the holder's.

## 5. Per-structure notes

Core set (drawn first and to the highest standard):

- **Command Yard (1)**: the Sanctuary of Arantzazu. Three-step plinth; a nave in stone roofed in the
  side's colour under the lauburu medallion, Kursaal clerestories down both sides; two diamond-point
  towers flanking Chillida's iron doors with the badge on them; a campanile with an iron comb; a
  fronton yard with its board-marked wall, where an iron crane slews (live).
- **Factory (21)**: a sawtooth hall, six bays, each a glazed north light and a slope in the side's
  colour; the door open while it builds; annex of board-marked concrete; gantry with a signal trolley.
- **Power Plant (11)**: two drums with a ring of the side's colour and a turbine rosette; a
  transformer field with insulator studs and busbars; the cores glow and arc while powered.
- **Refinery (13)**: a cor-ten hall under a monitor roof of the side's colour, an ore silo, a
  chimney, a conveyor; an iron dock arm swings to the dock pad while unloading.
- **Barracks (23)**: a ring of ranges in the side's colour round an open court with a gate; roof
  lights; the flag in the court; the court lit while it trains.
- **Gun, Rocket and Flak towers (41, 43, 45)** and **Point Defence (87)**: an octagonal granite tier
  and a diamond-point drum, the weapon stamped from the vehicles' sprite cache by facing and recoil.
- **Sandbag Wall**: rebuilt as diamond-point ashlar, two staggered courses, capped on the south face
  in the side's colour and stripe; runs reach each joined neighbour (N 1, E 2, S 4, W 8).
- **Tech Centre (33)**: the Kursaal, two glass prisms off the grid on a podium of the side's colour.
- **Repair Bay (75)**: an apron ruled as a fronton, an iron turntable ringed in the side's colour,
  signal booms reaching toward `turret` while it mends, welding sparks.
- **Uplink (37)**: a house in the side's colour, an iron mast with two arms, a faceted dish slewing.
- **Helipad (29)**: an octagonal stone deck, asphalt disc, ring of the side's colour, the H in the
  stripe, a metro shell over the stair, chasing deck lights, butane windsock.
- **Research Lab (35)**: a board-marked bar with a glass clerestory, an observatory drum in the
  side's colour whose slit opens and glows while research runs.
- **Strike Command**: the silo in a concrete collar ruled in signal ticks, its doors Chillida's iron
  leaves in relief, opening with `open`; the missile rising with `ready`; launch glow and smoke.
- **Naval Yard (27)**: a stepped dry dock, keel blocks, a cor-ten hull with the side's band, a
  gantry crane in the side's colour with a trolley.

The rest:

- **Field Yard (55)**: a fronton floor with numbered cuadros, a module in the side's colour on iron
  outriggers, enamel and cor-ten containers, a tower crane in signal yellow slewing while it builds.
- **Proto Works (57)**: a board-marked hall under a great Kursaal lantern, a containment ring in the
  side's colour whose core segments chase while powered, a gantry with a trolley.
- **Fortress (59)**: an octagonal two-tier bastion in diamond-point stone, embrasures capped in the
  side's colour, the vehicles' faceted turret and heavy gun.
- **Academy (61)**: a stone college round a glass atrium on nine columns in five materials, Oteiza's
  frieze along the front, a flag over the gate.
- **Fuel Well (63)**: an iron nodding pump whose head's lift is told by its shadow, a butane tank on
  saddles, a pump house in the side's colour, crates and drums.
- **Foundry (65)**: a cor-ten casting hall under a monitor roof of the side's colour, the furnace
  glowing up through its vent and sparking while it pours, a stack banded in the side's colours,
  ingot stacks.
- **Depot (67)**: a shed in the side's colour, a metro canopy over the loading bay, crates and drums,
  a beacon mast.
- **Watchtower (69)**: an iron lookout on four tall legs (the long shadow says how tall), a cor-ten
  deck behind a rail of the side's colour, the gun on its pintle, a pennant.
- **Quarters (71)**: Pena Ganchegui's housing, three blocks stepping down, roofs of the side's colour,
  roof lights lit while powered, a tamarisk in the court.
- **Farm (73)**: a baserri: the broad teja roof, a barn in the side's colour, a silo, hay metas, crop
  strips with a gust passing over them while it works.
- **Bunker (93)**: a dome of board-marked concrete (the boards run round it), a ring of granite
  gabions, the side's band and badge, four slits that flash while its garrison fights.
- **Supply Cache**: crates under a tarpaulin of the side's colour lashed in the stripe colour,
  the mender's cross glowing while it resupplies.
- **Intelligence Centre (79)**: a block of blackened plate with the side's colour along its brow, a
  long rooflight whose three screens scroll while powered, a dish and an aerial.
- **Decoy**: an inflatable in the side's colour on guy ropes, breathing and swaying; drawn live
  whole, as it was before.
- **Munitions (83)**: two turf vaults with board-marked portals and iron doors under a band of the
  side's colour, shells racked on a ruled apron, a warning lamp that blinks while it works.
- **Training Centre (85)**: a classroom in the side's colour and a drill yard laid as a fronton, its
  board-marked wall down the west; a pelota struck against the wall while it trains.
- **Battlefield Command (89)**: a diamond-point hall roofed in the side's colour under the lauburu, a
  glass plotting room whose markers move and sweep while powered, a signal tower with an iron comb,
  masts and a dish.
- **Reactor (91)**: two cooling towers whose throats are ringed by their formwork's lifts, steam while
  powered; a containment drum in the side's colour inside a signal ring, ports pulsing; a turbine hall.

Neutral sites: **derrick** (enamel tank with a rosette, an iron nodding pump), **field hospital** (an
enamel pavilion with the mender's cross, a metro canopy, crates), **relay** (a board-marked hut, an
iron mast, the dish sweeping while held), **town** (baserriak with teja roofs round a plaza with its
fronton wall, fountain, tree and a church tower).

**Construction and damage.** A structure rising after placement is clipped as before and drawn
inside its formwork: timber shores and braces below the pour line, a bone line where the pour has
reached. Grand War building sites (`drawConstruction`) are the dug footprint with its first granite
course, the pegged line in the side's colour, a timber scaffold with iron couplers, and the crew in
signal-yellow hard hats. Damage is architectural: soot, then spalled concrete (a dark hole with the
far wall lit and the rebar across it), then cracks, with sparks and embers live in the worst holes;
each structure breaks one of four ways chosen from where it stands. The refinery's dock pad is a
granite apron ruled as a fronton court in signal yellow with iron bollards.

## 6. Caching and performance

Each structure function takes a pass: 0 the still part, 1 the live part. The still part is drawn
once per state into an offscreen canvas at the screen's resolution and stamped after
(`structureSprite`), keyed by kind, owner, low power, working, damage band (and the damage variant
when damaged) and, for walls, the joins; the resolution is the screen scale rounded up to the next
half, from 1 to 4. The still pass gets a pose with `t = 0`, turret 0 and no recent shot, and must not
read them. The cache has its own 16 million pixel budget and is cleared whole when that is passed.
Tower weapons go through the vehicles' sprite cache by facing (64) and recoil step. Sites cache their
still part by kind and holder.

Everything that moves is drawn per frame over the stamp: lamps, glass glow, smoke and steam, cranes,
dishes, the refinery arm, the pump jacks, the Strike Command's doors and missile, flags, the
farm's gust, the decoy. The rise clip, the formwork, the placement ghost's alpha and the own-decoy
dashed outline all act on the stamp and the live part together, so they behave as before.

`node packages/fireline/scripts/perf-render.cjs --size large` (128 tiles, minute 25, 239 units),
two runs each:

| | frame work median | p95 | p99 |
|---|---|---|---|
| Before (old structures, drawn whole every frame) | 1.70, 2.00 ms | 6.70, 7.30 ms | 12.30, 10.70 ms |
| After (Arantzazu, cached still part) | 1.50, 1.60 ms | 5.50, 6.00 ms | 9.60, 8.90 ms |

The new art draws far more per structure, but almost all of it is drawn once.

## 7. Honest weaknesses

- **The cache trades memory for time.** A base at several zoom levels holds a stamp per structure
  state per resolution; at the 16M pixel budget a very large base zoomed in and out repeatedly will
  clear and redraw the cache, which shows as one slow frame. A smarter eviction (least recently used)
  would fix that; it was not needed at the sizes measured.
- **Damage changes the stamp at band edges**, so a structure crossing from one band to the next
  redraws its still part once. That is a single frame's work for one structure.
- **The 1x1 structures carry little architecture.** At 32 pixels the towers, watchtower, supply
  cache and point defence are mostly their weapon or their tarpaulin; the platform language survives
  only as an octagon of stone.
- **Several 2x2 structures read alike at 1x**: a concrete mass with a field of the side's colour on a
  granite platform (depot, quarters, intelligence centre, training centre). Their secondary features
  (canopy, tree, dish, fronton wall) separate them up close and at the battle zoom, less so at the
  smallest zoom.
- **The fuel well and derrick pump jacks are small** and their nodding is told by a shadow that is
  only a few pixels long at 1x.
- **The decoy is plainly an inflatable** when drawn as itself. It is drawn as itself only once an
  enemy has seen through it; until then it is drawn as the structure it imitates, and its owner sees
  that imitation half transparent with a dashed outline, exactly as before.
- **Catalogue numerals are invented**, odd numbers roughly in build order (the towers, supply cache, decoy,
  Strike Command and walls carry none); they are decoration, not a
  reference anyone can look up.
- **The baserri roofs and teja tiles on the farm and town are the one place the kit leaves
  modernism**; they are there because a farm and a village should read as such, and they reuse the
  same shadow and lighting rules.
