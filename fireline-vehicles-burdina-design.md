# Fireline ground vehicles: the Burdina redesign

Taller Burdina ("burdina" is iron in Basque). A redesign of the nineteen ground vehicles in
`packages/fireline/src/game/art.ts`, answering the brief "a much more detailed and modernist
approach to the vehicles and the look and feel, with Basque inspiration".

Status: a competing pitch, not adopted (2026-12-05). It was built for every ground vehicle and
judged side by side with the Lauburu pitch (`fireline-vehicles-lauburu-design.md`), which shipped:
at battle zoom Burdina's restrained palette made sides harder to tell apart at a glance. Kept for
its ideas, chiefly the artillery's open Oteiza box and the material palette for structures.
The text below describes the pitch as built. Structures, aircraft, ships,
infantry and the UI are untouched; section 9 proposes how the same language would reach them.

---

## 1. Concept: planar forged masses

Basque modernism is a sculpture of iron and stone, not of ornament. Chillida forged steel into
heavy arms that grip the rock (the Peine del Viento) and cut his masses with a few exact
incisions. Oteiza emptied his metaphysical boxes until the void was the structure. Around them,
Bilbao's blast furnaces, the Euskalduna yard and CAF's rolling stock built everything from plate,
weld and rivet. The vehicles are drawn as that kind of object: a small number of chamfered slabs,
each lit plane by plane from the top left, cut by a few precise voids, joined by visible welds and
rivet rows, in a restrained palette of weathered steel, iron oxide, slate and bone. The side's
colour is paint on that steel: one framed field, never the whole hull.

Every vehicle is built from the same kit of parts (section 4), so the army reads as one
engineered family, the way a railway's locomotives do.

## 2. References and the drawing rule each one became

| Reference | What it gives | Drawing rule in `art.ts` |
|---|---|---|
| Chillida, forged steel, the precise cut | Heavy mass, edges that are struck not rounded | Every hull, turret, cab and mantlet is a chamfered polygon (`plate`) drawn by `forgeSlab`: a bevel all round whose faces are each lit by how they turn to the world light, a top plane, a crisp dark keyline. No rounded rectangles on any vehicle body. |
| Chillida, Peine del Viento (arms gripping the rock) | Repeated forged blocks with the rock showing between | Track skirts are separate blocks with gaps (`skirts`), the moving track links visible between them and at the ends. |
| Chillida, Elogio del Horizonte | A heavy form with one sweeping plane | The upper glacis of every gun tank is its own plane (`glacis`), tinted by how it faces the light, carrying the banda. |
| Oteiza, Cajas metafisicas, "disocupacion del espacio" | The emptied volume, the void as structure | `cut` draws recesses with a shadowed near wall and a lit far wall: engine grilles, the Flak Track's bed, the Hauler's hopper. The Artillery's gun stands in an open forged box whose walls are the side's colour around a dark void. One rectangular void, the **hutsune**, is cut into the rear quarter of the campo on the turrets of the gun tanks and the Flak Track: the family signature. |
| Oteiza, chamfered cubes | Faceted solids | Turrets are cut cubes: six- and eight-sided plans whose roofs split into two planes at a groove (`slope`), so the roof reads as a crease, not a flat sticker. |
| Altos Hornos de Vizcaya, Euskalduna | Plate, weld, rivet, heat | Weld beads (`weld`: a raised, rippled seam lit on its near side), rivet rows (`rivets`: lit crown, cast shadow, two paths per row), panel grooves (`groove`: dark cut, lit far lip), oxide exhaust louvres darkened by heat (`exhaust`). |
| CAF rail engineering | Liveries as one disciplined band | The banda: one transverse band of the side's colour with bone hairlines either side, like the stripe on a train. |
| Orbea | Frames of tube | The Buggy's space frame and the bikes' diamond frames are forged tube (`tube`), lit along their length. |
| Weathered Corten and mine plant | Iron oxide as a material, not a decoration | The Hauler's hopper is Corten; fuel cylinders, exhaust louvres, the spade and the capacitor plates are oxide. Weathering (`weather`) lays a few deterministic oxide patches and pale scuffs on each plane. |

## 3. Palette

All vehicle colours outside the side's own are in `FORGE` at the top of the kit in `art.ts`.

| Token | Hex | Use |
|---|---|---|
| steel | `#7b7f7a` | Weathered steel: every hull and turret body |
| steelLight | `#aaaba1` | Polished steel: hydraulic rams |
| steelDark | `#4b4f4d` | Bustles, lockers, frames, cradles |
| skirt | `#5d615e` | Track skirt blocks (the default in `skirts`) |
| iron | `#383c3d` | Blackened iron: guns, mantlets, running gear, tube |
| slate | `#25292b` | Shallow voids: open compartments, the hutsune |
| void | `#121416` | Deep voids: grilles, gun bores, vision slits |
| oxide | `#8f4628` | Iron oxide: Corten hopper, fuel, louvres, spade |
| oxideLight | `#bb673b` | Lit oxide edges, coils |
| oxideDark | `#552a1a` | Shadowed oxide, ammunition boxes |
| bone | `#e4dcc8` | Markings: the marca, banda hairlines, warning chevrons, missiles |
| boneDim | `#b3aa94` | Unlit lamps, the Supply Truck's tarp |
| glass | `#6f8f99` | Vision blocks |
| rubber | `#1c1e1f` | Track belts and tyres |
| LIGHT_HI / LIGHT_LO | `#f7f2e7` / `#0b0d0f` | What a lit or shadowed plane is mixed toward |
| BLACKENED | `#4a4f53` | The Ace's blued steel |
| BRASS | `#d4ab4c` | The Ace's trim, the one warm metal in the family |

Hazard yellow is gone from the vehicles. Warnings (the Missile Carrier's jacks, the Bastion's
blade edge, the Repair Truck's crane, the Base Truck's module edge, the Rotary Cannon's tail) are
bone and iron chevrons (`warnStripe`). The amber beacons stay: they are lights, not paint.
The ore keeps `ART.ore`, and the Repair Truck's cross keeps `MEDIC_GREEN`: both are game
information.

### Lighting

Light comes from the top left of the screen whatever way a vehicle faces, as the file has always
required. Two helpers make that exact for flat planes: `facing(ang, nx, ny)` says how squarely a
face with local outward normal (nx, ny) turns to the light in a body rotated by `ang`, and
`toLight(ang)` gives the light's direction inside that body. Bevel faces, skirts, glacis plates,
roof slopes, gun cylinders, rivet shadows, weld highlights and the lit far wall of every void all
use them, so the shading of each plane is baked correctly into each of the 64 cached facings.

## 4. The kit

Every vehicle is drawn with these, which keeps the family consistent and the code short:

`plate` (chamfered plan), `forgeSlab` (lit bevelled slab), `campoFill` (the side's field),
`cut` and `hutsune` (voids), `groove`, `weld`, `rivets`, `slope` (a roof's second
plane), `hatch`, `prism` (vision block), `headlamp`, `screen` (windscreen), `whip` (antenna),
`exhaust`, `grille`, `trackRun`, `skirts`, `tyre`, `tube`, `helmet`, `forgedGun` (breech sleeve,
stepped taper, bore evacuator, slotted muzzle brake, shaded as a cylinder), `muzzleFlash`,
`turretShadow`, `castShadow`, `warnStripe`, `beacon`, `cab`, `banda`, `marca`, `weather`.

## 5. The livery system

The side's colour appears in exactly three ways:

1. **Campo** (field). The side's colour as one framed field on the vehicle's main roof: the turret
   roof on every turreted vehicle, the cab roof on trucks, the sidecar tub on the Outrider, the
   rider's back plate on the Raider, the walls of the Artillery's open box. It is always set inside
   a steel bevel, so it reads as paint on forged plate, and it is the largest area of colour on the
   vehicle. At battle zoom it is what identifies the side, the role of the old all-over paint.
2. **Banda** (band). One narrow transverse band across the hull, with a bone hairline either side:
   on the glacis of the gun tanks, across the deck of the support vehicles, on the launcher cradle,
   the cab of the Base Truck, the tarp of the Supply Truck. It keeps the side readable on the hull
   when the turret has turned away.
3. **Marca** (mark). The side's mark, `TEAM[owner].mark`, kept as it was (Meridian a diamond, the
   Combine an inverted triangle, the Verdant Front a disc, the Ochre Legion a square) and redrawn
   for vehicles as a bone stamp with a dark keyline, cut through by a slit in the side's dark
   colour (the Chillida incision). Bone on the campo has far more contrast than the old light-tint
   mark, so the shape reads without colour, for colour-blind players, at every zoom.

Everything else is material. The Stealth Tank is the deliberate exception: its side is two
hairlines and the marca, because being hard to see is its identity.

`TEAM` in `theme.ts` is unchanged. The livery takes `main`, `light` and `dark` as they are, and
those colours also drive structures, the minimap, the borders, the review screen and campaign art;
retuning them would have changed all of that for a gain the bone marca already delivers. `ART`
is unchanged too.

## 6. Two reading distances

* **Battle zoom (1x, 20 to 35 px).** Each vehicle is a mid-grey steel mass with a dark keyline and
  a soft cast shadow (strong against grass and dirt), one block of the side's colour on top, and
  its role in silhouette: the Artillery's long barrel over an open box, the Missile Carrier's two
  bone missiles, the Flak Track's twin thin guns, the Rotary Cannon's fat cluster, the Rail Tank's
  coil ladder, the Hauler's oxide hopper with gold ore, the Supply Truck's pale tarp, the Repair
  Truck's cross, the Ace's black hull with a brass chevron. The turret's own shadow on the hull and
  its separate outline keep it visibly aiming apart from the hull.
* **Close (2x to 3x).** The bevels resolve into lit and shadowed faces, the roof crease and the
  hutsune appear, and the plate logic becomes legible: weld beads, rivet rows, grooves, track links
  with lit edges and guide horns, slotted muzzle brakes, vision blocks with a glint, hatches with a
  lit rim and a hinge, oxide louvres, deterministic weathering.

## 7. Per-vehicle notes

* **Scout Buggy.** An open space frame: the floor pan is a void, the roll cage forged tube, the
  wedge nose the campo. Suspension arms reach out to four tread-block tyres. The pintle gun sits on
  a ring mount with its ammunition box.
* **Raider.** A diamond frame of tube between two tyres, an oxide exhaust running back, a small
  campo on the tank, and the rider whose armoured back plate is the campo, turning with the rocket
  tube.
* **Outrider.** Bike and sidecar; the sidecar is a forged boat-shaped tub (the campo) with the
  gunner's well cut into it. The gunner and his gun turn to the target.
* **Battle Tank.** The reference. Forged hull, glacis with the banda, four skirt blocks a side,
  engine deck grille and oxide louvres, weld beads round the fighting compartment, a six-sided cut
  turret with a two-plane roof, commander's hatch, the hutsune, vision blocks, stowage bustle,
  forged mantlet and gun.
* **Flame Tank.** Boxier hull sooted at the bow, two oxide fuel cylinders with bone bands piped to
  the turret ring, a low octagonal turret and a fat ribbed projector. The pilot light still
  flickers live at the nozzle.
* **Artillery.** A low hull with an armoured driver's cab and the banda, a folded oxide spade at the
  tail, and the gun in Oteiza's open box: three walls (the campo) round a dark void, open to the
  rear, the breech, the gunlayer and a ready rack inside, the long barrel with recuperators running
  out over the front wall.
* **Missile Carrier.** Six tyres, a ribbed bed, stabiliser jacks, bone and iron warning chevrons, a
  forged cab with the campo. The cradle carries two bone missiles with oxide bands; the second rail
  shows empty while reloading, and the launch still throws its back-blast.
* **Flak Track.** Half-track: tyres forward, a short track run behind. An armoured cab (campo) and
  an open bed with ammunition boxes. The octagonal mount (campo, hutsune, hatch) carries two long
  thin guns and the sweeping radar plate.
* **Ace.** The commander's tank in blackened steel with a brass inlay line round the deck, a long
  turret whose campo is split by a brass chevron, the spade in brass on the bustle, the brass ring
  round the cupola, twin long guns, and the pennant in the side's colour.
* **Bastion.** Half again a Battle Tank: five skirt blocks a side, bolted applique slabs on the deck,
  a forged dozer blade with a bone and iron edge, twin engine grilles, a wide eight-sided turret with
  two hatches, the hutsune and twin guns.
* **Railgun Tank.** A long hull with a capacitor bank of copper-oxide plates in a void, and a wedge
  turret with two forged rails, oxide coils between them and a muzzle yoke. The coils still glow live
  as it charges (`railCharge`, same positions).
* **Stealth Tank.** The family's forms with the contrast removed: a ridged, five-facet hull of
  near-black slate lit only faintly, faceted fenders, two hairlines of the side's colour, slate pods
  and a flat sensor head. The live ripple is unchanged.
* **Rotary Cannon.** Squat hull with oxide ammunition drums either side and a warning tail, an
  octagonal mount (campo, hutsune) and a forged six-barrel cluster with two clamps. The live spin and
  flash are unchanged.
* **Atomic Tank.** Four track runs, skirts, a long glacis with the banda, and the reactor: a forged
  drum in a square housing with a bone and iron warning ring, radial ribs, rivets, and the live green
  core. Twin long guns from an eight-sided turret.
* **Mechanised Infantry.** A carrier with four roof hatches for the squad, a ramp with its hinge at
  the back, the banda forward, and a small turret (campo) with an autocannon. The dismounted squad,
  drawn live when halted, is redrawn as soldiers with the side's colour on their shoulders and helmets.
* **Ore Hauler.** A Corten hopper whose sloping walls are a wide oxide bevel round a dark floor with
  ribs, the gold ore crystals lit on one facet, polished hydraulic rams, a forged cab with the campo,
  an oxide louvre and the amber beacon.
* **Supply Truck.** The Hauler's chassis under a bone canvas tarp with straps and the banda, oxide
  crates at the tail. It now turns with its hull: the old function ignored its layer and stamped a
  second, east-facing truck over the turret layer.
* **Repair Truck.** Two axles, a bed with a ribbed tool locker, a crane folded forward in bone and
  iron chevrons, the hook, a forged cab whose campo carries the green cross on a bone plate, the
  beacon.
* **Forward Base Truck.** A long tracked carrier with skirts, outrigger feet, the Field Yard module
  folded on its back in concrete edged with bone and iron, the campo as the module's roof panel with
  the marca, the folded mast and beacon, and a forged cab with the banda.

## 8. Constraints kept

* Every exported signature, the sprite cache structure (two layers, the same keys and sprite sizes)
  and every `VHALF`, `T3_HALF` and `HT_HALF` are unchanged; nothing needed more room.
* Animation is a pure function of `pose.t`; weathering uses the file's `hash`, never `Math.random`.
* Damage states, recoil, firing glows, track and tyre animation, the hauler's cargo, the reload
  rail, the pilot light, the railgun charge, the reactor glow, the rotary spin, the stealth ripple
  and the halted squad are all kept.
* Performance: a cache miss (one new facing) costs roughly twice what it did. Measured in Chromium,
  drawing both layers of all nineteen vehicles at 64 facings each took about 1.7 to 1.8 s against
  about 0.9 s before, so a two-layer miss averages about 1.4 ms (the Bastion and the Atomic Tank are
  the heaviest at about 2.5 ms). Cache hits cost exactly what they did. A typical layer is 60 to 80
  fills and strokes and six to ten gradients; nothing scales with the vehicle's size, and the
  weathering uses flat fills rather than gradients for that reason.

## 9. Proposal (not implemented): the same language for structures and the UI

**Structures.** Buildings already sit on slabs (`slab`, `block`), so the change is natural: replace
the soft concrete blocks with `forgeSlab` plinths lit face by face, give each building one campo
(its roof panel) and a banda on its door or apron, swap hazard yellow for bone and iron chevrons,
and give every structure one hutsune (a stair well, a vent, a court), the mark of the family.
`emblem` would become the vehicles' `marca` everywhere. The Foundry and the Refinery would carry
oxide, the HQ a bone plinth line, walls the rhythm of the Peine del Viento.

**UI chrome.** Panels as slate plates with a 1px chamfer at the corners rather than rounded radii;
section breaks as grooves (a dark line with a lit lip); the active state as a bone hairline banda
on the left edge of a row; the side's colour only as a campo square beside a player's name; buttons
as small forged slabs whose pressed state shifts the lit edge. Typography stays condensed and
industrial (the existing `FONT.display`). The palette tokens above would become CSS variables in
both light and dark blocks, with bone and slate swapping roles in light mode.

## 10. Trade-offs and known weaknesses

* At 1x the smallest units (Raider, Outrider) carry very little colour; the campo on a 15 px bike is
  a few pixels. They read as before by silhouette, and slightly less by colour than the old all-over
  paint.
* The vehicles are darker and greyer as a group than the old saturated hulls; that is the point of
  the restrained palette, but it reduces how loudly each side's army reads from far away. The campo
  and banda were sized to compensate, and the bone marca adds contrast the old mark lacked.
* `TEAM` was not retuned. The Combine's red and the Verdant Front's green are close in lightness for
  red-green colour-blind players, exactly as before; the marca carries the distinction.
* Cache misses are about twice as costly as before (section 8).
* Structures, aircraft, ships and infantry still use the older style, so until section 9 is done the
  vehicles are more detailed than the buildings beside them.
