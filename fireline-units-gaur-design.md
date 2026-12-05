# Fireline units: the Gaur pass (infantry, ships, aircraft)

A visual redesign of every figure, boat and aircraft Fireline draws with canvas paths in
`packages/fireline/src/game/art.ts`, plus the Mobile SAM brought into the vehicle language. It
extends the two shipped languages rather than inventing a third: the Lauburu vehicles
(`fireline-vehicles-lauburu-design.md`) and the Baserri structures
(`fireline-structures-baserri-design.md`). Nothing about the rules, the poses or the renderer's
calls changed; every exported signature is the same, and every state and animation still reads
from `UnitPose` alone.

## 1. Concept

Gaur means "today" in Basque. The vehicles took the lauburu and the court; the structures took the
farmhouse. The units take what moves on Basque water and in Basque squares today: the racing
trainera with its painted bands and huge hull numbers, the frontón's court lines, the txapela, the
argizaiola (the carved candle board, a rosette inside a frame) and the planar, cut-paper forms of
the Gaur group of sculptors and painters. The test is the one the brief set: a player at battle
zoom must tell whose a unit is, what it is, and what it is doing, in that order, at a glance.

## 2. References turned into drawing rules

| Reference | Rule |
|---|---|
| Gaur group planar sculpture | Bodies are faceted plates lit per facing (`gfacet`, `facet`), never gradients or soft shading. A flash is a cut four-point star (`cutFlash`), not a glow. |
| Trainera livery | One confident side-colour field per body; the side's `stripe` as the gunwale pinstripe; a band across the hull or fuselage; big catalogue numerals; "oar-blade" colour (a dark tip beyond a stripe band) at muzzles, wingtips and rotor tips. |
| Euskal letra | Numerals drawn with the existing `numeral` helper: aircraft in the 80s and 90s, ships in the 60s, the Mobile SAM 37 like the other vehicles. |
| Frontón | Court lines (`courtLines`) on decks, landing ramps, the jammer's canoe and the SAM's bed: wherever a flat working surface needs to read as one. |
| Argizaiola | Rotor hubs are a rosette in a ring; the side colour rings the blade tips. |
| Txapela | The shared head of the infantry family: a planar two-tone disc split across the light, with a keyline. Kind is told by what is worn on and around it (enamel for the medic, signal hard hat for the engineer, gold band for the vanguard, wide side-banded hat for the spy, the champion's large txapela for the General). |
| Lauburu | Reserved for prestige, as in the vehicles: the three heroes (spy, commando, engineer), the vanguard and the General carry a gold lauburu; nobody else does. |

## 3. Palette

New neutrals live in a local `GR` object beside the vehicles' `LB`; `TEAM` is untouched, and `ART`
in `theme.ts` needed no new tokens (the units draw only on the canvas, where CSS variables do not
reach, as with the vehicles).

| Token | Hex | Use |
|---|---|---|
| skin / skinShade | `#c99c74` / `#94694a` | hands and faces |
| beret | `#25272b`, dark `#0f1012`, light `#5d636a` | the txapela |
| canvas | `#6e6b57`, `#37352b`, `#a7a288` | packs, bedrolls, webbing |
| butano | `#ee7b1e`, `#8a3f08`, `#ffc07a` | demolition charges, the engineer's toolbox, firebomb chevrons |
| signal | `#e8b42a`, `#8a6412`, `#ffe48a` | hard hats, ramp court lines, SAM jacks |
| pelota | `#55613f` | grenades, seamed like a pelota |
| strap | `#3b2c1c` | belts and slings |
| wetsuit | `#2b3034`, `#121416`, `#66707a` | sea commando |
| hull | `#2f3539`, `#14181a`, `#6d777e` | boot-topping, submarine casing, stealth planes |
| brass | `#d9a640` | cartridges, bandoliers |
| flash / flashHot | `#fff1b8` / `#ffb04a` | muzzle and burner cuts |
| red | `#c23a2c` | seeker heads, warhead noses at close range |
| foam | `#e9f3f6` | wakes and white water |

Side colour comes only from `TEAM[owner]` (`main`, `dark`, `light`, `stripe`, `mark`).

## 4. Livery per family

**Infantry.** A pictogram family at one scale (1.6, the vanguard 1.9, heroes at `HERO_SCALE`):
chamfered faceted torso in the side colour with a `stripe` yoke down the shoulders, sleeves and
arms as keylined strokes, the txapela on top, the kind's kit around it. Stride is a pure function of
`pose.t` and only when moving; firing poses brace the boots and put a cut flash at the muzzle;
hurt adds a dressing. The close detail (strap buckles, faces, seams) only draws past `TFINE`, so the
far reading stays the badge shape: coloured body, dark head, a weapon pointing where it fires.

**Ships.** Trainera hulls: a side-colour deck field with a `stripe` gunwale pinstripe, a dark
boot-topping, a bow band, and the catalogue numeral on the deckhouse or sail. Superstructure is
bone enamel with ink glazing; funnels carry the side band and a stripe ring. Turrets are faceted
heads with barrels banded like oars. Wakes are gradient Kelvin wedges, stern white water and churn
chevrons, all from `pose.t` and `moving`.

**Aircraft.** Planforms are polygons (`PLANS`), mirrored so paired wings are exact, lit per facing.
Fuselage in the side colour with a split spine shade and a stripe band; control surfaces darker;
wingtips oar-bladed. Rotors are a faint disc, a side-colour tip ring, ghost blades and an
argizaiola hub; props and rotors turn with `pose.t` only. `drawAirShadow` fills the union of the
same planform polygons, so a shadow always matches its aircraft.

## 5. Per-unit notes

- **Rifleman**: the base figure; rifle with an oar band.
- **Rocketeer**: gunmetal tube with a bone warhead lozenge, gone while firing; backblast behind.
- **Grenadier**: pelota pack and bandolier of seamed grenades.
- **Medic**: enamel pack with a cross and an enamel beret; heal pulse kept.
- **Skyhunter**: enamel tube with sight box and IFF cross; seeker reads red when firing.
- **Sapper**: butano charge pack and a block charge in hand.
- **Sea commando**: wetsuit, a wide side-colour sash (the only place the side shows, so it is wide), bone tanks, fins, hood and mask.
- **Vanguard**: gunmetal chevron plastron with a stripe inline, dark txapela with a gold band, scoped rifle, gold lauburu.
- **Spy (hero)**: side-dark coat with a vent and stripe hem, side-colour cape, wide hat with side band and gold lauburu; cloak shimmer kept.
- **Commando (hero)**: broad torso, brass bandolier, heavy gun with oar band, slumped txapela with gold lauburu.
- **Engineer (hero)**: butano toolbox, stripe vest bands, signal hard hat with ridge and gold lauburu; weld spark kept at the torch tip.
- **General**: side-dark coat, gold epaulettes and aiguillette, bone gloves, the champion's large txapela with gold band and lauburu. Drawn live as before; auras unchanged.
- **Gunboat 62, Landing craft 64, Submarine 66, Destroyer 67, Battleship 69**: trainera bow on the warships; the landing craft has a blunt gunmetal ramp with signal court lines and a well whose six places fill with figure pictograms as `cargo` rises; the submarine has a side-colour casing along its spine, cross planes, a numbered sail and awash water at bow and stern when submerged; the battleship carries tiered citadel, two funnels and quarterdeck court lines.
- **Aircraft 81 to 99**: scout drone 81, strike drone 82, kestrel 83, gunship 84, warhawk 85, carrier 86, recon plane 90, interceptor 91, strike fighter 92, jammer 93, pathfinder 94, bomber 95, firebrand 96, heavy bomber 97, shadow bomber 98, stratos 99. The carrier's seats fill with figures from `cargo`; the recon plane's rotodome bar turns; the jammer's canoe carries court lines and emitter rings; the firebrand carries butano chevrons and bombs; the shadow bomber is four lit hull-grey planes whose only side colour is a leading-edge pinstripe; the stratos draws contrails.
- **Mobile SAM 37**: now a vehicle: six tyres, signal stabiliser jacks, faceted chassis, court-lined bed, cab with badge and numeral, and a faceted side-colour launcher box with a stripe inline and four tube mouths, the one just fired shown spent.

## 6. Performance

Static layers are cached through the existing `sprite` cache. The trooper cache keeps its structure
and its key exactly. Ships cache `ship{kind}{mark}/{facing}/{hurt}/{cargo}` and aircraft
`air{kind}{mark}/{facing}/{hurt}/{cargo}` with facing quantised to 64 steps; turrets, wakes,
rotors, props, flashes and live damage draw each frame in the same quantised frame so they sit
exactly on the cached body. Ships and aircraft key by `team.mark` because their draw functions
receive the team, not the owner.

`node packages/fireline/scripts/perf-render.cjs --size large` (239 units, minute 25), two runs each:

| | frame work median | p95 | p99 |
|---|---|---|---|
| Before, run 1 | 1.80 ms | 7.10 ms | 14.80 ms |
| Before, run 2 | 1.60 ms | 7.70 ms | 11.20 ms |
| After, run 1 | 1.60 ms | 5.90 ms | 9.20 ms |
| After, run 2 | 1.60 ms | 6.90 ms | 16.20 ms |

No meaningful change; the p99 swings by run on both sides.

## 7. Honest weaknesses

- At 1x the infantry are still about ten device pixels across. The family reads by colour, head and
  weapon; the kit that tells grenadier from rifleman, or sapper from engineer, needs zoom. Medic and
  skyhunter are the most legible because their kit is bone enamel.
- The sea commando shows its side only through the sash; against a dark side colour (side 3 at
  night lighting) it is the weakest owner read in the set.
- The scout and strike drones are small enough that the livery reduces to a coloured cross and a
  rotor ring; the rotor ring carries the side colour so they still read, but the numeral is lost.
- The shadow bomber is deliberately almost colourless. Its owner is the thin leading-edge pinstripe
  and the designation ring; that is right for a stealth aircraft and weak for a quick count.
- Ship wakes are drawn per frame on top of the cached hull; a fleet of many moving ships costs more
  than parked ones. The large-map benchmark does not stress this.
- The txapela as a universal head makes the family coherent and also makes every figure share a
  silhouette top; distinctions live on the shoulders and in the hands.
- Cached bodies are quantised to 64 facings, so a slowly turning aircraft steps by about 5.6
  degrees, as the vehicles already do.
