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
| Txapela | The shared head of the infantry family: a planar two-tone disc split across the light, with a keyline. Kind is told by what is worn on and around it (enamel for the medic, signal hard hat for the engineer, a side-colour hood for the sea commando, gold band for the vanguard, wide side-banded hat for the spy, the champion's txapela with the lauburu cut into it for the General). |
| Aizkolari (wood-chopping) | The sapper carries the axe on his shoulder, its broad steel head the brightest thing on him. |
| Pelota | The grenade is the white leather ball with its dark seam, so the grenadier is the figure hung with white balls. |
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
| butano | `#ee7b1e`, `#8a3f08`, `#ffc07a` | demolition charges (the sapper's colour block), firebomb chevrons |
| signal | `#e8b42a`, `#8a6412`, `#ffe48a` | the engineer's hard hat and toolbox (his colour block), ramp court lines, SAM jacks |
| leather / pelota | `#f1ece0` / `#55613f` | grenades as white pelotas, and their seam |
| steel / haft | `#e3eaee` / `#b88a55` | the sapper's axe head and its ash haft |
| strap | `#3b2c1c` | belts and slings |
| wetsuit | `#2b3034`, `#121416`, `#66707a` | sea commando |
| hull | `#2f3539`, `#14181a`, `#6d777e` | boot-topping, submarine casing, stealth planes |
| brass | `#d9a640` | cartridges, bandoliers |
| flash / flashHot | `#fff1b8` / `#ffb04a` | muzzle and burner cuts |
| red | `#c23a2c` | seeker heads, warhead noses at close range |
| foam | `#e9f3f6` | wakes and white water |

Side colour comes only from `TEAM[owner]` (`main`, `dark`, `light`, `stripe`, `mark`).

## 4. Livery per family

**Infantry.** The rule at battle zoom (dpr 1, a figure about ten pixels across) is one silhouette
and one bold contrast mark per class, never detail: the rifleman's long diagonal rifle, the
rocketeer's dark tube with its bone warhead, the skyhunter's long bone tube, the grenadier's white
pelotas, the medic's white pack and green cross, the sapper's orange pack and bright axe head, the
engineer's yellow hat and toolbox, the spy's long cloak wedge, the commando's heavy gun, the sea
commando's side-colour hood, the vanguard's broad body and gold band, the General's gold lauburu
head. A pictogram family at one scale (1.6, the vanguard 1.9, heroes at `HERO_SCALE`):
chamfered faceted torso in the side colour with a `stripe` yoke down the shoulders, sleeves and
arms as keylined strokes, the txapela on top, the kind's kit around it. Stride is a pure function of
`pose.t` and only when moving; firing poses brace the boots and put a cut flash at the muzzle;
hurt adds a dressing. The close detail (strap buckles, faces, seams) only draws past `TFINE`, so the
far reading stays the badge shape: coloured body, dark head, a weapon pointing where it fires.

**Ships.** Trainera hulls: a side-colour deck field with a `stripe` gunwale pinstripe, a dark
boot-topping, a bow band, and the catalogue numeral on the deckhouse or sail. Superstructure is
bone enamel with ink glazing; funnels carry the side band and a stripe ring. Turrets are faceted
heads with barrels banded like oars. Wakes are cut like everything else: the Kelvin wedge and the stern's
white water in two flat stepped bands of foam, a bow wave, and churn chevrons, all from `pose.t`
and `moving`.

**Aircraft.** Planforms are polygons (`PLANS`), mirrored so paired wings are exact, lit per facing.
Fuselage in the side colour with a split spine shade and a stripe band; control surfaces darker;
wingtips oar-bladed. Rotors are a faint disc, a side-colour tip ring, ghost blades and an
argizaiola hub; props and rotors turn with `pose.t` only. `drawAirShadow` fills the union of the
same planform polygons, so a shadow always matches its aircraft.

## 5. Per-unit notes

- **Rifleman**: the base figure; rifle with an oar band.
- **Rocketeer**: gunmetal tube with a bone warhead lozenge, gone while firing; backblast behind.
- **Grenadier**: three white pelotas on the back, a leather bandolier swung across the chest with three more on it, and a pelota in the throwing hand.
- **Medic**: enamel pack with a cross and an enamel beret; heal pulse kept.
- **Skyhunter**: enamel tube with sight box and IFF cross; seeker reads red when firing.
- **Sapper**: butano charge pack and an aizkolari axe on the right shoulder whose bright steel head and white bit read at battle zoom; when he acts, the left hand sets an orange charge.
- **Sea commando**: wetsuit with a side-colour sash, bone tanks, fins, and the dive hood in the side's colour (larger than a txapela) with the mask's glass, so the side reads at battle zoom on all four sides.
- **Vanguard**: gunmetal chevron plastron with a stripe inline, dark txapela with a gold band, scoped rifle, gold lauburu.
- **Spy (hero)**: a long cloak in the side's colour, a wedge trailing far behind the shoulders to a point and swinging with the stride, split along its spine into a lit and a dark plane with a stripe hem; side-dark shoulders; wide hat with side band and gold lauburu; cloak shimmer kept.
- **Commando (hero)**: broad torso, brass bandolier, heavy gun with oar band, slumped txapela with gold lauburu.
- **Engineer (hero)**: the yellow block: a larger signal hard hat with a ridge and gold lauburu and a signal toolbox (no orange, which is the sapper's), stripe vest bands; weld spark kept at the torch tip.
- **General**: side-dark coat, gold epaulettes and aiguillette, bone gloves, the champion's large txapela with a gold band and a gold lauburu cut into it, filling the crown, drawn whole at every distance, so the head alone names the General. Drawn live as before; auras unchanged.
- **Gunboat 62, Landing craft 64, Submarine 66, Destroyer 67, Battleship 69**: trainera bow on the warships; the landing craft has a blunt gunmetal ramp with signal court lines and a well whose six places fill with figure pictograms as `cargo` rises; the submarine has a side-colour casing along its spine, cross planes, a numbered sail and awash water at bow and stern when submerged; the battleship carries tiered citadel, two funnels and quarterdeck court lines.
- **Aircraft 81 to 99**: scout drone 81, strike drone 82, kestrel 83, gunship 84, warhawk 85, carrier 86, recon plane 90, interceptor 91, strike fighter 92, jammer 93, pathfinder 94, bomber 95, firebrand 96, heavy bomber 97, shadow bomber 98, stratos 99. The scout drone's arms are filled in the side's colour with the stripe inline and each rotor has a solid guard ring in the side's colour, so at battle zoom it is a coloured X of rings; the strike drone's wings keep more of the side's colour (lighter trailing-edge shade). The carrier's seats fill with figures from `cargo`; the recon plane's rotodome bar turns; the jammer's canoe carries court lines and emitter rings; the firebrand carries butano chevrons and bombs; the shadow bomber is four lit hull-grey planes whose only side colour is a leading-edge pinstripe; the stratos draws contrails.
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

**Finishing pass.** Wakes were the one live cost that grows with a fleet. They are now flat stepped
bands with no gradient built per frame, both blades and the screw water sharing one path per band
and the four churn chevrons sharing two strokes: five paths per moving ship where there were three
gradients and eight paths, and the wedge stops at 0.85 of the hull's length behind the stern
instead of fading out to 1.05 over water it barely tinted. (Caching the still wake as a stamp was
tried first and measured no faster: a rotated stamp still costs its whole bounding box in fill.)
A browser bench of 120 ships of all five kinds, 120 frames per run, six alternating runs:

| | parked | moving, median | wake cost |
|---|---|---|---|
| Before (gradient wakes) | 8.4 ms | 14.4 ms | about 6.0 ms |
| After (flat bands) | 8.5 ms | 12.1 ms | about 3.7 ms |

`perf-render --size large`, before and after runs alternated (the large map has few moving ships,
so this checks for regression rather than showing the wake saving):

| | frame work median | p95 | p99 |
|---|---|---|---|
| Before, run 1 | 1.80 ms | 6.20 ms | 10.40 ms |
| After, run 1 | 1.70 ms | 5.90 ms | 9.30 ms |
| Before, run 2 | 1.90 ms | 7.00 ms | 12.30 ms |
| After, run 2 | 1.70 ms | 6.60 ms | 13.80 ms |
| Before, run 3 | 1.90 ms | 6.90 ms | 11.60 ms |
| After, run 3 | 1.90 ms | 8.10 ms | 13.20 ms |

No regression beyond run-to-run noise.

## 7. Honest weaknesses

- At dpr 1 the line infantry are about ten pixels across. Each class now has a silhouette or one
  contrast mark, but some reads are still weaker than others. The grenadier's white pelotas are a
  few bright pixels, not a shape, and his bandolier is mostly hidden under the head and arms. The
  rifleman and the vanguard are told apart by size and the gold band, which is subtle. The rocketeer
  and the skyhunter both carry a long tube and are told apart by its tone, dark or bone.
- The engineer's yellow block sits on side 3's own yellow-orange. It still reads through the
  keylines and the hat's ridge, but on that side it is the weakest class read.
- The sea commando now reads by its side-colour hood. It is still the smallest figure in the set.
- The drones read by side colour now. They are still too small at battle zoom to carry their
  numerals.
- The shadow bomber is deliberately almost colourless. Its owner is the thin leading-edge pinstripe
  and the designation ring; that is right for a stealth aircraft and weak for a quick count.
- Wakes are cheaper but still drawn per frame per moving ship, and their stepped bands end in a cut
  edge rather than a fade. That suits the planar language, but it is visible up close.
- The txapela as a universal head makes the family coherent and also makes every figure share a
  silhouette top; distinctions live on the shoulders, the back and in the hands.
- Cached bodies are quantised to 64 facings, so a slowly turning aircraft steps by about 5.6
  degrees, as the vehicles already do.
