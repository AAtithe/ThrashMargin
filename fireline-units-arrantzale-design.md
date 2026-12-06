# Fireline units: the Arrantzale set

Status: a competing pitch, not adopted (2026-12-05). It was built for every aircraft, ship and
infantry kind and judged side by side with the Gaur pitch (`fireline-units-gaur-design.md`), which
shipped: at battle zoom Gaur's ships and aircraft carried the side's colour more strongly and
continued the Lauburu vehicle livery directly. Infantry was a near tie; Gaur's finishing pass borrows
this pitch's Spy cloak, Sapper axe and the General's lauburu txapela. The code lives only in the
pitch's own branch; the text below describes the pitch as built.

Aircraft, ships and infantry redrawn in the same world as the Lauburu vehicles and the Baserri
structures. Everything lives in `packages/fireline/src/game/art.ts` (the Arrantzale section at the
end of the file, plus the cache entry points near the top). No other file changed, and no exported
signature, `UnitPose` field, sprite key format for troopers or animation state changed.

## 1. Concept

Arrantzale is Basque for fisherman. The set takes the Bay of Biscay's working look: the Bermeo fleet's
painted hulls, the Euskalduna and Sestao yards' riveted plate, the mendi walker's canvas pack, the
txapela, the trainera crews' coloured oar blades, the aizkolari's axe. Each family is built from the
same rules the vehicles already use, so a destroyer, a Warhawk and a Rifleman sit together on one
board without one looking imported:

- **The side colour is a confident field**, never a tint: jackets and txapelas, hulls, wings and
  fuselages carry `TEAM[owner].main` over large areas.
- **`TEAM[owner].stripe` is for pinstripes and inlines only**: cap rails, funnel band edges, wingtip
  bands, turret inlines, coat hems, oar-blade stripes.
- **Faceted planes lit per facing.** Every surface is lit by its outward normal against the fixed
  sun (`sun`, `planeTone`), so a hull's lit flank changes as the ship turns, exactly like a tank.
- **Two reading distances.** At battle scale (about 2.5 device px per unit for machines, 5.2 per
  figure unit for infantry, `FINE` and `INF_FINE`) only silhouette, colour field and one signature
  shape draw. Rivets, planking, glazing bars, txertoa stalks, catalogue numerals and panel lines
  appear only when the camera zooms in.
- **Catalogue numerals**: ships carry bow registration numbers (211 to 219, odd, like a fleet
  register), aircraft carry 85 to 107 on the starboard wing, both through the vehicles' `numeral`.
- **The lauburu is for prestige only**: the General's txapela badge. Everyone else wears the badge
  with its inline cut.

## 2. References and rules taken from them

| Reference | Rule in the art |
|---|---|
| Bermeo and Ondarroa fishing fleet | Bold hull colour over a dark boot-topping, a white superstructure, registration numerals at the bow, rope fenders, life rings on the house sides |
| Euskalduna (Bilbao) and Sestao yards | Riveted strakes along the hull (fine only), funnel casing with a coloured band and a black cap |
| Traineras (Kontxa regatta) | The Landing Craft is a rowing boat: four oars a side in unison, blades in the club colour with a stripe |
| Mendi walking kit | Canvas pack with a lid, blanket roll, corduroy and mendi boots for every line trooper |
| Txapela | The signature head for every class except where the job demands a helmet (the Engineer's hard hat) or a sou'wester (the Sea Commando) |
| Aizkolari | The Sapper's axe, carried across the back, with a bright ground edge |
| Makila | The Spy's walking stick with a hidden blade; the General's makila of honour |
| Seaplane-era aluminium aircraft | Riveted skins, control-surface hinge lines, alu leading edges, yellow propeller tips, dark canopies with glazing bars |

## 3. Palette

The set's own constants (`AZ` in `art.ts`), beside the vehicles' `LB` and the side colours in
`TEAM` (unchanged). No new `ART` tokens were needed.

| Token | Hex | Use |
|---|---|---|
| felt / feltHi | `#1e2229` / `#4a525e` | Txapela felt (blue black so the sheen reads), its sheen |
| skin / skinShade | `#cf9f76` / `#9c7350` | Faces, hands |
| cord / cordHi | `#3b3a31` / `#5d5b4b` | Corduroy trousers |
| boot | `#17181a` | Mendi boots |
| canvas | `#7b6e4d` / `#463e29` / `#ad9f78` | Packs, sacks (main, dark, light) |
| manta / mantaShade | `#ddd2b8` / `#a99d82` | Blanket roll, Spy's cape lining edge |
| leather / leatherDark | `#6e4b2c` / `#3d2918` | Straps, apron, satchels |
| wood / woodDark | `#8c6239` / `#523720` | Rifle stocks, oar looms, axe haft, makila |
| brass | `#d8b04c` | Bandoliers, badges |
| grenade | `#56613f` | Grenades, rocket tube |
| oilskin | `#272c30` / `#0f1214` / `#66727a` | Sea Commando's tarred jacket |
| axe / axeEdge | `#9aa3a8` / `#eef2f3` | Axe head and ground edge |
| alu | `#b9c0c3` / `#6b7377` / `#eef2f3` | Aircraft aluminium |
| tip | `#e8b42a` | Propeller and rotor tips |
| canopy / canopyHi | `#20394a` / `#9fd4ea` | Glazing, glint |
| white | `#e9e4d8` / `#9d978a` / `#fffdf6` | Ship superstructure |
| deck | `#727a7c` / `#3e4446` / `#a3abad` | Steel decks |
| teak | `#9b7b52` / `#5f4629` / `#c9a979` | Planked decks |
| bootTop / antifoul | `#1b2124` / `#8e3326` | Boot-topping, the red below it |
| rope | `#c7b085` | Fenders, coils |
| ring | `#e8582f` | Life rings |
| foam | `#eef6f8` | Wakes, bow waves |

## 4. Livery per family

- **Infantry.** Jacket in the side colour (a lit and shaded rim on a flat field, keylined), the
  txapela in felt with a side-coloured or gold badge for heroes, pack in canvas. Class reads from the
  silhouette first (tube, cape, axe, bottles, gun), then the accessory colour.
- **Ships.** The whole flank above the boot-topping is the side colour, lit per side; the cap rail is
  the stripe; the superstructure is white; the bow carries a painted patch with the numeral across
  it. Turret houses are the side colour lifted a step (`TURRET_LIFT`) with a stripe inline.
- **Aircraft.** Fuselage and wings in the side colour, alu leading edges, stripe wingtip bands,
  roundel (side colour ring around the badge) on the port wing, numeral on the starboard wing when
  fine. The Shadow Bomber is the exception: four lit facets of near black with a low-visibility
  roundel, since stealth is its job.

## 5. Per-unit notes

### Infantry (all 12, cached by the unchanged trooper keys)

- **Rifleman**: mendi pack with blanket roll, rifle at the port, shouldered when firing.
- **Rocketeer**: olive tube on the right shoulder with a venturi bell and oar-blade band, two spare
  rockets on the pack frame, back-blast when firing.
- **Grenadier**: canvas zakuto sack, bandolier of pouches, the throwing arm raised when firing.
- **Medic**: bone satchel and bone txapela, both with the side's cross, armband. The heal pulse is
  unchanged.
- **Skyhunter**: battery pack, alu launcher with a sight unit, red seeker lit when firing, headset.
- **Sapper**: aizkolari axe across the back, satchel charge with a red band, white shirt collar and
  rolled sleeves; sets the charge when firing.
- **Sea Commando**: oilskin jacket, a side-coloured life-vest horseshoe (so ownership reads on a
  dark jacket), small sou'wester, fins, limpet mines, carbine.
- **Vanguard**: faceted gunmetal plate carrier, larger side-coloured txapela with gold badge,
  scoped rifle.
- **Spy (hero)**: three-plane lit kapa cape with a side-coloured lining, makila with hidden blade,
  pistol when firing. The cloak shimmer is unchanged.
- **Commando (hero)**: broad side jacket, harness, brass bandolier, heavy gun, side-dark txapela with
  gold badge.
- **Engineer (hero)**: butane and oxygen bottles, leather apron, hoses when fine, signal-yellow hard
  hat with welder's mask; the torch reaches further while repairing, and the weld spark is unchanged.
- **General**: drawn live at 1.8 scale, four-plane greatcoat skirt with a stripe hem, gold epaulettes
  and sash, makila of honour, side-dark txapela with the gold lauburu.

### Ships (all 5)

- **Gunboat (211)**: wheelhouse with the numeral on its roof, life rings, open twin-gun tub with a
  gunner.
- **Destroyer (217)**: steel deck, two gunhouses, superstructure with bridge glazing, banded funnel,
  ship's boats on davits, badge on the after deckhouse, sonar ping at the bow.
- **Battleship (219)**: citadel, tripod mast, banded funnel, secondary mounts, three triple
  gunhouses with rangefinder ears, badge on the quarterdeck.
- **Submarine (215)**: faceted black hull with a side-coloured bow band and a side-coloured sail
  with hydroplanes; anechoic grid when fine; bow and stern awash; torpedo bubble burst on firing.
  Submerged it relies on the renderer's existing alpha.
- **Landing Craft (213)**: a trainera: thwarts with a txapela soldier on each seat taken (from
  `pose.cargo`), court-ruled ramp, coxswain's house, four oars a side rowing in unison with
  splashes on the pull.
- Every ship has a moving wake (churn, bubbles, Kelvin cusps, transverse crests, bow wave) and a
  lapping ring at rest. Guns train with an arc limit, so after guns never point through the bridge.
  Damage bands are cached, smoke and fire are live.

### Aircraft (all 16)

Scout Drone (quad, battery lamps for ammo), Strike Drone (red warhead while loaded), Recon Plane
(twin booms, turning radar dome), Interceptor (delta, four missiles, afterburner), Strike Fighter
(pods, wingtip missiles), Kestrel (skids, bubble cabin), Gunship (stub wings, four-tube pods),
Warhawk (faceted body, tandem canopies), Jammer (wingtip pods, rings), Bomber (twin props, glazed
nose, bay of six), Firebrand (napalm canisters), Heavy Bomber (four props, bay of ten, turrets),
Shadow Bomber (lit facets), Stratos (contrails, designation ring), Pathfinder (V tail, fuel gauge),
Carrier (tandem rotors, bay of six seats from `pose.cargo`).

Stores shown are `round(cargo * stores)`, so a half-spent Gunship visibly carries half its rockets.
Rotors and propellers are pure functions of `pose.t`: tapered blades with yellow tips, trailing
ghosts for motion blur, hub caps in the side colour. Shadows come from each kind's own plan
polygons (`AirSpec.shadow`), with faint rotor discs.

## 6. Caching and measured performance

- Infantry: the trooper cache is unchanged in structure and keys; only the canvas half size of the
  hero-scale figures grew (30 against 22) to fit the cape and heavy gun.
- Ships: the hull and everything fixed to it are one stamp per kind, side, facing (64), damage band
  and seats. Each gunhouse is its own stamp per world facing (64) and recoil step, as vehicle turrets
  are. Wakes, oars, flashes, sonar and live damage draw each frame, each batched into a few paths.
- Aircraft: the body is one stamp per kind, side, facing, damage band and stores count; rotors,
  props, flames, radar and rings draw live.

`node packages/fireline/scripts/perf-render.cjs --size large` (large map, minute 25, 239 units),
original and new art interleaved in one session so machine load is shared:

| | frame work median | p95 | p99 |
|---|---|---|---|
| Original art (3 runs) | 1.70 / 1.80 / 2.00 ms | 6.40 / 7.00 / 8.10 ms | 10.8 / 11.6 / 14.9 ms |
| Arrantzale (3 runs) | 1.90 / 1.90 / 1.80 ms | 6.50 / 6.60 / 6.60 ms | 12.7 / 10.5 / 10.4 ms |

Within noise. Steady-state draw cost per unit, with warm caches: ships 60 to 100 us against
45 to 88 us before, most aircraft cheaper than before (Heavy Bomber 78 against 173 us), infantry the
same. A first draft drew the gunhouses live and cost 2 to 4.6 times the original per ship; stamping
them and batching the wake brought ships back into line.

## 7. Honest weaknesses

- **Cache misses are dearer.** A new infantry stamp costs about 190 us against about 125 us before,
  and ship and aircraft stamps (which did not exist before) cost 0.3 to 1.4 ms each. While the camera
  pans across many new facings, this shows in p95 frames; it did not show in the interleaved runs
  above, but a scene with dozens of ships turning at once would feel it.
- **Fine detail is a zoom-only reward.** At 1x on a 1x display the txertoa, rivets, planking and
  glazing bars do not draw; the 1x read rests on silhouette and colour, as it should, but the
  difference from the previous art at 1x is smaller than at 3x.
- **Numerals are partly hidden** on aircraft whose engines sit over the starboard wing (the Heavy
  Bomber's 105 reads as 5 at some facings).
- **The yellow side is loud on ships**: a whole hull in `TEAM[3].main` dominates a harbour scene more
  than the other three sides.
- **The Scout Drone's small rotors** read as a blur disc at 1x; they trail one ghost instead of four
  to keep the drone cheap.
- **Gunhouses step in 5.6 degree increments** (64 world facings), like vehicle turrets; a slow
  traverse is visibly stepped at high zoom.
- **The submarine's submerged look** is the renderer's alpha over the same art, not a distinct
  drawing.
- **Mobile SAM was not redrawn** in the Lauburu language (scope item 4); it keeps its current art.
- **Aircraft shadows are hand-built plan polygons**, not derived from the body; they match the
  silhouette closely but not exactly (wing stores and pods are omitted).
