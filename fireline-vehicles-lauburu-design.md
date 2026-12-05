# Fireline ground vehicles: the Lauburu redesign

Estudio Lauburu's pitch for the client brief: "a much more detailed and modernist approach to the
vehicles and the look and feel, with Basque inspiration."

Implemented in `packages/fireline/src/game/art.ts` (the "Lauburu kit" section and the nineteen
ground vehicle functions) and `packages/fireline/src/theme.ts` (`TEAM`). Nothing else changed: the
sprite cache, its keys and its two layers, every exported signature, the damage states, recoil and
flashes, track animation, hauler cargo, missile reload rail, flame tank pilot light, railgun charge,
reactor glow, rotary spin and stealth look all behave exactly as before.

---

## 1. Concept

The fleet is drawn as a family of rational, well-made machines, the way the Basque industrial
cooperatives drew a washing machine or a lathe in the 1960s: honest volumes, visible joints, a
small and disciplined palette, and colour applied as a flat, confident field with a crisp edge.
The decoration is not grime or weathering. It is graphic: the livery of a racing trainera, the
ruled lines of a frontón, the chip-carved rosettes of an argizaiola, the flared strokes of
euskal letra, and the lauburu itself as the mark of the elite machines.

Two reading distances drive every decision:

- **Battle zoom (about 1 to 2 device pixels per unit):** a silhouette, a colour block, a lighter
  turret over a darker hull, a bright band that says which way the hull points, the side's mark.
- **Close zoom (2.5 device pixels per unit and up):** the engineering. Panel joints, bolt heads,
  grille slats, fan rosettes, smoke dischargers, numerals, glints.

The switch between the two is automatic and per sprite (section 5), so the battle view never
carries detail it cannot resolve.

---

## 2. References and the drawing rules they became

| Reference | What we took | The rule in code |
|---|---|---|
| The Gaur group, Basterretxea, Chillida's prints | Flat colour fields, hard edges, heavy interlocking planes | `facet()`: every armour body is a convex polygon with a bevel plane on each edge. The top plane is one flat field; each bevel is its own flat plane, toned by its own outward normal against the world light. No airbrushed gradients on armour. The Ace's chevrons are Chillida-weight forms, clipped to the deck. |
| Trainera livery (Getaria, Orio, Bermeo, Hondarribia) | A hull in the club's colour, a contrasting gunwale stripe, a big number at the bow, oar blades in club colour | `gunwale()`: a pinstripe down each flank in the side's `stripe` colour, closed by a band across the deck where the glacis begins. `numeral()`: the model number on the bow, set across the hull like a boat's. `gun()`: a band of the side's colour at every muzzle, edged in the stripe, the oar blade. |
| Frontón court lines | Evenly ruled lines, every fourth one marked | `courtLines()`: the Bastion's skirts, the Missile Carrier's bed, the Hauler's hopper ribs, the Base Truck's module edges, the Rotary Cannon's stern band. Replaces hazard striping on most vehicles. |
| Pelota | The ball and its continuous seam | The Flame Tank's turret is a pelota: a disc with one reversed-S seam across its crown in the side's stripe. Hatches are discs with a lit rim arc. |
| Argizaiola chip carving | Rosettes of wedges alternately catching and losing the light | `rosette()`: engine fans, the Bastion's twin fans, the Atomic Tank's reactor fins. Each wedge is lit or shaded by where it faces the light. |
| Euskal letra | Strokes with flared, wedge-shaped terminals; inline letterforms | `numeral()`: a ten-digit stroke font on a 1 x 1.6 grid, each open end finished with a wedge flare. `insignia()`: the side's mark with an inline of the side's dark cut into it. |
| Lauburu | Four comma heads turning about a point | `lauburu()`: built from three arcs per head (a half disc, a lobe added at the tip, a bite at the root). Gold on the Ace's bustle; the side's stripe colour on the Bastion's bustle, the Atomic Tank's turret and the Base Truck's roof panel. Reserved for the elite and the base, so it stays special. |
| Mondragón / Fagor product design | White enamel bodies, clean volumes, honest seams, the orange butane bottle of every Spanish kitchen | Logistics bodies (hopper, cargo box, yard module) are enamel (`LB.enamel`), with the side's colour on the cab. The Flame Tank carries two butane-orange bottles with a bone band and a valve. Seams and bolts are drawn, never hidden. |

Light from the top left stays the convention. Everything that turns (bevels, glacis plates, gun
tubes, track edges, tyre sidewalls, hatch rims, rosette wedges, missile bodies, turret shadows) is
lit from its own orientation in world space through `sun(ang, nx, ny)`, so a vehicle is correctly
lit at all 64 cached facings. Shadows fall down and to the right as a hard core with a soft halo
(`castShadow`), and turrets throw a world-offset shadow onto their hulls (`turretShadow`).

---

## 3. Palette

### The shared neutrals (`LB` in art.ts)

| Token | Hex | Use |
|---|---|---|
| bone | `#f0e8d4` | Stripes, numerals, missiles, bands (txuri, the white of Basque linen) |
| boneShade | `#c8bea6` | Shaded half of bone bodies |
| ink | `#15171a` | Recesses, wells, track belts, keylines |
| outline | `rgba(13,15,17,0.92)` | The 0.65-unit keyline round every body |
| graphite | `#373b3e` | Running gear, gun tubes |
| graphiteHi / graphiteLo | `#646b70` / `#1f2224` | Lit and shaded halves of tubes, grousers |
| steel | `#8b9297` | Rams, bright metal |
| glass / glassDeep | `#86c3d8` / `#1b313b` | Windscreens, sights |
| lamp / lampOff | `#fff3c8` / `#cfc29c` | Headlamps |
| butano | `#ee7b1e` | The Flame Tank's bottles |
| signal | `#e8b42a` | Spades, blades, crane booms: the only hazard colour left |
| mender | `#2f9e57` | The Repair Truck's cross |
| enamel | main `#d9d2c1`, dark `#7d786c`, light `#f7f2e6` | Fagor enamel bodies |
| gunmetal | main `#4a5157`, dark `#1f2326`, light `#8f989f` | Mantlets, the Ace, mounts |
| chassis | main `#52585c`, dark `#25292b`, light `#8c9499` | Truck beds, lockers |
| stealth (local) | main `#3c4348`, dark `#14171a`, light `#79838b` | The Stealth Tank's planes |

### The sides (`TEAM` in theme.ts)

| Side | main | dark | light | stripe | mark |
|---|---|---|---|---|---|
| Meridian Corps | `#3577da` | `#1a4285` | `#a2c8ff` | `#f0e8d4` bone | diamond |
| Ashen Combine | `#d2402f` | `#771b12` | `#ffae9c` | `#f0e8d4` bone | triangle |
| Verdant Front | `#2f9f5c` | `#164f2d` | `#a3e5bb` | `#f0e8d4` bone | disc |
| Ochre Legion | `#dd9d1c` | `#7a5208` | `#ffdb8c` | `#1b1a18` ink | square |

The moves from the previous values are small, so structures, aircraft, the minimap and the
campaign art keep their look: blue and red are a touch more saturated, the green leans a little
toward teal so it separates from the grass (a yellow green) and, for red-green colour-blind players,
from the Combine's red by lightness as well as by mark. `stripe` is new: the livery contrast. Bone on
the three saturated sides; ink on the Ochre Legion, whose yellow would swallow a pale stripe (the
yellow-and-black hull is a classic of the regattas).

---

## 4. The livery system

Every armoured vehicle wears the same five elements, in the same order of importance:

1. **The field.** The hull's top plane is the side's colour, held a shade below `main`
   (`HULL_LIFT`, -0.08). The turret's top plane sits a shade above it (`TURRET_LIFT`, +0.3). This
   is the order of planes, and at battle zoom it is what makes the turret read as a separate,
   independently aiming mass.
2. **The gunwale and bow band.** A 0.56-unit pinstripe down each flank, closed by a band across
   the deck at the foot of the glacis. At battle zoom the band is a bright bar across the front of
   the hull: the hull's heading reads at a glance, apart from the turret's.
3. **The badge.** `insignia()`: the side's mark in the stripe colour on an ink keyline, with an
   inline of the side's dark cut inside it. The inline is dropped when the badge would be under
   about 4 device pixels across, leaving a clean solid shape. The marks keep their meaning for
   colour-blind players: diamond, triangle, disc, square.
4. **The numeral.** A model number in flared-terminal strokes, set across the bow like a
   trainera's. Drawn only where it is at least 6 device pixels tall; otherwise omitted, never
   blurred. The numbers are a catalogue, the way a cooperative numbered its products: the tens
   digit is the family, the units count up.

   | Family | Vehicles |
   |---|---|
   | 1x light wheels | Buggy 12, Raider 14 (no room, unpainted), Outrider 16 (likewise) |
   | 2x line armour | Battle Tank 21, Flame Tank 23, Mechanised Infantry 25 |
   | 3x support fire | Artillery 31, Missile Carrier 33, Flak Track 35 |
   | 4x heavy | Bastion 41, Rotary Cannon 43 |
   | 5x tier three | Railgun Tank 51, Stealth Tank 53 |
   | 6x super-heavy | Atomic Tank 61 |
   | 7x logistics | Hauler 71 (its hopper is full, so unpainted), Supply Truck 73, Repair Truck 75, Base Truck 77 |
   | the Ace | 1, in gold |

5. **The oar blade.** A band of the side's colour, edged in the stripe, at the muzzle of every
   gun, rail, projector and rocket tube: the side's colour reaches the end of the weapon, so the
   aim reads in colour.

Logistics vehicles invert the proportion: the working body is enamel and the side's colour is the
cab (with its roof stripe and badge), plus a broad band round the Supply Truck's box. The Stealth
Tank keeps only the gunwale, in the side's own colour rather than the stripe, and a numeral tinted
into the hull: the livery at its quietest.

---

## 5. Two reading distances (level of detail)

`lod(ctx)` reads the device pixels per unit from the sprite canvas's own transform (the cache
draws each sprite at the screen's resolution), and `FINE = 2.5` divides the two distances.

- Below `FINE`: grilles are plain dark wells, small rosettes are a dark disc with a hub, hatches
  are a disc in the ring colour with a lit rim, badges lose their inline, numerals are omitted,
  and there are no hairlines, bolts, glints, dischargers or racks.
- At `FINE` and above: everything.
- The keyline round every body is 0.85 units at battle zoom and 0.65 close up, so silhouettes and
  the turret's edge hold after the screen scales the sprite down.

At the gallery's 1x (2 device pixels per unit) the battle view shows the coarse sprite; the
gallery's 2.2x close-up (4.4) and any zoom past about 1.25x on a high-density screen show the
fine one. Because the level is decided inside the cached draw, it costs nothing per frame.

---

## 6. Per-vehicle notes

- **Buggy (12).** A trainera-bowed wedge on four chevron-tread tyres with exposed suspension arms;
  an open tub with a graphite roll hoop, the driver's helmet in the stripe colour; a lit bonnet
  carrying the number; spare wheel on the tail with a hub of the side's colour. The pintle gun
  sits on a small post with a shield of the side's colour.
- **Raider (14).** A slim faceted bike, a racing stripe down its spine, bars across the steering
  head; the rider's helmet in the stripe colour with a band of the side's; the rocket tube carries
  the oar-blade band. Uncached, as before.
- **Outrider (16).** The bike plus a sidecar drawn as a trainera in miniature: pointed bow, bone
  gunwale inset round its edge. The gunner turns his gun independently, as before.
- **Battle Tank (21).** The reference. Eight-sided hull, lit glacis with the bow number, gunwale
  and band, stern engine deck with a rosette fan between two grilles, exhausts, tow eyes and spare
  links at close zoom, a dark turret race. Six-sided turret with an inner pinstripe, gunmetal
  mantlet, cupola, loader's hatch, sight, badge, smoke dischargers and bustle rack at close zoom.
- **Flame Tank (23).** Boxier hull; the bow is a slatted gunmetal heat shield instead of soot;
  two butane bottles on the stern with feed pipes to the ring. The turret is the pelota with its
  seam. The projector keeps its nozzle at 14 units so the live pilot light still sits on it.
- **Mechanised Infantry (25).** A pointed carrier with four troop hatches in a strict grid (each
  lid lit by facing) and a rear ramp edged in the stripe; a small forward-set autocannon turret.
  The dismounted squad still fans out live when it halts.
- **Artillery (31).** A low tracked chassis with a raised cab at the bow, lockers on the stern and
  a signal-yellow spade; the gun house is an open shield of the side's colour with the crew's
  dark well, breech and two crew inside; recuperators over and under the long tube.
- **Missile Carrier (33).** The chassis in the side's dark, its bed ruled in court lines, signal
  stabiliser jacks; cab with raked glass and badge. Two bone missiles with ink noses and fins and
  a band of the side's colour; the empty rail is a dark channel while it reloads.
- **Flak Track (35).** Half-track: rear tracks, front tyres, an open bed with ammunition boxes,
  cab at the bow. The mount is a drum of the side's colour with a gunmetal shield and a radar
  plate swinging behind; two thin barrels with flash hiders.
- **Ace (1).** A black trainera: gunmetal hull and turret, two Chillida-heavy chevrons of the
  side's colour edged in gold, gold rules on the skirts and round the deck, a gold 1 on the bow,
  the gold lauburu on the bustle, the pennant of the side's colour streaming behind. Twin guns.
- **Bastion (41).** The siege tank: skirts in the side's dark ruled like a frontón wall (a tick
  every cuadro, a long one every fourth); four applique plates each faceted on its own; a gunmetal
  dozer blade ruled in signal yellow; an engine deck with twin eight-wedge rosettes. A wide turret
  with twin guns, the lauburu in the stripe colour on its bustle, two whips.
- **Rotary Cannon (43).** A squat hull with ammunition drums either side of the ring and bone feed
  chutes; a court-lined stern band. The mantlet is a disc of the side's colour with an inner ring
  and the badge; the barrel bundle keeps the geometry the live spin and flash draw on.
- **Railgun Tank (51).** A long flat hull with a gunmetal capacitor bank of glass-blue cells; the
  twin rails are faceted gunmetal bars with three coils exactly where the live charge glow lands.
- **Stealth Tank (53).** The deck split along its ridges into five planes, each lit by its own lean,
  so the faceting is real rather than drawn on. The side's colour only as the gunwale and a strip on
  the sensor head. The live shimmer is unchanged.
- **Atomic Tank (61).** Four tracks (the inner pair showing at the waist), a pointed hull with the
  number on its glacis, the reactor as a ten-wedge rosette inside a signal ring (the live glow sits
  on its hub), grilles either side; a turret with twin guns and the lauburu.
- **Hauler (71).** An enamel hopper with court-ruled ribs; each ore crystal cut into a lit and a
  shaded plane; steel rams; cab with exhaust, beacon and badge.
- **Supply Truck (73).** Now its own vehicle: six wheels under a closed enamel cargo box with a
  broad band of the side's colour, stripe-edged, and the badge. It previously drew the Hauler and
  overlaid crates, and because it ignored the layer argument the cache stamped a second, unturned
  copy as its "turret"; it now draws nothing in the turret layer, which fixes that.
- **Repair Truck (75).** Gunmetal bed, an enamel tool locker, a signal crane folded forward on its
  turntable with the hook hanging, the mender's cross on an enamel panel on the cab roof.
- **Base Truck (77).** A long tracked carrier; the folded yard module in enamel with its edges ruled
  in ink court lines, a roof panel of the side's colour with the lauburu, a folded mast and beacon,
  outrigger feet at the corners.

---

## 7. Performance

Each layer is a few dozen fills: a hull is about 10 to 14 paths of facets plus tracks (about 6
paths a side, grousers batched into one path each), and the detail is batched where it can be
(court lines, grousers, bolts and hairlines are one path each). Colour mixing is memoised and
quantised to 1/40 steps, so the memo stays small. The only text is the stroke-drawn numerals,
inside cached sprites only, and they are skipped at battle zoom. No sprite half-size had to grow.

---

## 8. Proposal (not implemented): the same language for the chrome and the structures

**Structures.**
- The same `facet` construction for every building block: a flat roof field of the side's colour
  (or enamel for industrial buildings: refinery, power, foundry), bevel planes toned by the world
  light, an ink keyline.
- A gunwale on every roof edge and a bone band across the entrance side, so a building's front
  reads the way a hull's bow does.
- Hazard stripes replaced by frontón court lines on pads, aprons and loading bays; the Field Yard
  pad becomes a frontón floor with numbered cuadros.
- Rosettes for every ventilation fan; pelota discs for tanks and silos; butane orange for fuel.
- The lauburu reserved for the HQ roof and the Battle Command; the badge (`insignia`) replacing
  the current `emblem` everywhere, so units, structures and aircraft share one mark.
- Building numerals on the roof in the same flared-stroke font: the HQ as 1, production as the
  20s, defence as the 40s, matching the vehicle catalogue.

**UI chrome.**
- Panels as flat colour fields with crisp 1px keylines and no soft shadows; a single bevel line
  on raised panels, light on the top-left edges only.
- A display face built from the numeral grid (flared terminals) for headings, counters and the
  resource readout; body text unchanged.
- Each side's colour used as a trainera band: the scoreboard row is a band of the side's colour
  with a stripe-coloured pinstripe and the badge, never a tinted box.
- Buttons as pelota-court rectangles: ruled dividers at the court-line rhythm in toolbars and
  build menus, every fourth one marked, grouping items in fours.
- The minimap frame ruled like a frontón wall, cardinal ticks long and the rest short.
- The lauburu as the loading spinner (it turns about its centre at a slow, even rate, and stops
  when reduced motion is on).

---

## 9. Trade-offs and known weaknesses

- **Battle zoom is still small.** At 1 screen pixel per unit a tank is about 25 pixels long, and
  much of the craft only shows from about 1.25x. The coarse level keeps it clean, but the 1x
  view is a modest improvement on the previous art rather than a transformation: the gains there
  are the turret-over-hull order of planes, the bow band and the solid badges.
- **The Ochre Legion's ink stripe** is the boldest livery of the four, and at 1x its gunwale reads
  as darker lines than the bone stripes of the other sides do.
- **Gold on ochre.** The Ace's gold rules lose contrast on an Ochre Legion Ace; the gunmetal body
  carries the identity there.
- **The emblem is split.** Vehicles wear the new badge; structures and aircraft still use the
  original `emblem` (section 8 proposes unifying them). This was deliberate, to keep the change
  inside the vehicle scope.
- **Turrets still hide most of the hull's livery** on the tanks, as real turrets do; the gunwale
  and bow band show fore and aft of them, and the engine decks were moved to the stern so they
  stay visible.
- **Damage** reuses the existing scorch, broken-plate and spark drawing unchanged, so it is the one
  part of the vehicles not redrawn in the new language.
