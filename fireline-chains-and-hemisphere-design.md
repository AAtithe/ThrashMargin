# Fireline: larger skirmish maps and deeper production chains

Status: proposal, 2026-12-18. Nothing here is built yet. Two independent workstreams, each behind its
own setting, each able to ship without the other.

---

## 1. Where we are today

Map sizes (`MAP_SIZE_TILES`, `rules.ts`), width and height in tiles for two, three and four sides:

| Size | 2 sides | 3 sides | 4 sides |
|---|---|---|---|
| Standard | 64 | 80 | 96 |
| Large | 96 | 112 | 128 |
| Huge | 128 | 144 | 160 |
| Vast | 256 | 288 | 320 |
| Continental | 384 | 416 | 448 |

`MAP_TILES_MAX` is 448, so Continental with four sides is the ceiling. The Expanse doubles the width of
the three smaller sizes only, because vast and Continental already sit at that ceiling.

The economy already runs to six goods when every toggle is on: credits (ore through a Refinery), power,
fuel (Fuel Well), alloys (Foundry: credits and fuel), food (Farm) and munitions (Munitions Works: alloys
and fuel). On top sit crews, army upkeep, seasons and spoilage, supply lines and trade convoys. So the
chain is two steps deep at most: ore to credits to alloys to munitions. Nothing combines two
independently sourced raw materials, and nothing turns food into anything.

---

## 2. Larger maps: a sixth size, Hemisphere

### What actually limits the size

The 448 ceiling is not arbitrary. Each of these grows with the map's area, and Hemisphere has to stay
inside every one of them:

1. The 512 KB save limit (`shared/portal/server/saves.ts`). Continental already keeps the ground as the
   seed (`pack.ts`), so tiles cost almost nothing. Units and structures are the cost: the Grand War
   build log measured a four-sided Continental save at about 200 KB after ten minutes, 83 KB of it
   units. A larger map invites larger armies, so the risk is the army, not the ground.
2. Tick time. Per-tile passes (fog every 10 ticks, ore spreading back every 300) scale with area. The
   Grand War target is a p99 tick under 40 ms at 700 units, measured at 30 ms on Continental.
3. Route finding. `pathExpandLimitFor` lets one search expand 60% of the map. At 640 by 640 that is
   about 245,000 tiles per search, which is too many. Long routes already go over regions first
   (`regions.ts`), so the cap should become a fixed ceiling and the regions should carry the long walks.
4. The browser. Ground is painted in chunks within a 96 MB budget (`terrainStore.ts`), so that scales.
   Fog and the minimap are whole-map textures and do not.
5. The computer commanders. Scouting, expansion and attack radii were tuned up to Continental
   (`aiScale.ts`). On a bigger map the failure is a commander that never finds its enemy.

### Proposal

Add `'hemisphere'` to `MAP_SIZES` at 512, 544 and 576 tiles (two, three and four sides): about 1.65
times Continental's ground with four sides, rather than jumping straight to 640. Raise `MAP_TILES_MAX`
to 576 and no further until the measurements below say otherwise.

Build it in four steps, each with its own pass mark:

| Step | Work | Pass mark |
|---|---|---|
| H0 Measure | Run `save-size.ts`, `perf-crowd.ts` and `perf-render.cjs` on a four-sided 576 map generated from Continental's rules | Numbers recorded in this doc before any code changes |
| H1 Engine | New size in `rules.ts`, generators accept it (`maps.ts`), `pathExpandLimitFor` capped, fog stepped by region on packed maps, ore field limits for the size | `drive-continental.ts` gains a Hemisphere section; every pinned hash in `drive-size.ts` unchanged |
| H2 Commanders | `aiScale.ts` radii and scouting for the size; a ceiling on army size per side tied to upkeep, so the save cannot outgrow 512 KB | Four-sided save under 400 KB at 90 minutes in `grand-ladder.ts`; p99 tick under 40 ms at 700 units |
| H3 Screen | Fog and minimap textures downsampled above Continental; lobby blurb; Grand War "epic" can choose it | `terrain-check.cjs`, `check:ui` and a manual 30-minute desktop game |

Hemisphere is offered on desktop only, as Continental effectively is now. Standard to Continental stay
byte-identical: nothing in this workstream may move a hash for an existing size.

A cheaper alternative if H0 says the square is too expensive: a Theatre shape, 2:1 wide (for example
896 by 448). `GameState` already carries `mapW` and `mapH` separately, so the state allows it, but every
generator assumes a square and the symmetric brushes would need rework. It is a bigger job than it
looks, which is why it is the fallback, not the plan.

---

## 3. Deeper production chains: `setup.chains`

### The principle

More steps alone do not make a better economy. A chain earns its place only if it creates a decision:
where to build, what to protect, what to give up when one input runs short. Every good below either
needs land the enemy can contest, combines two inputs from different places, or offers a slower
fallback that is a real trade-off.

### The new goods and structures

| Structure | Takes | Makes | The decision it creates |
|---|---|---|---|
| Rubber Plantation | Grass or forest tiles inside your territory; slower in the lean season | Rubber | Land: it competes with Farms for the same ground and is raided like one |
| Synthetic Rubber Plant | Fuel | Rubber, at about a third of the plantation's rate per crew | The fallback: a side short of land pays in fuel instead, which upkeep also wants |
| Kitchen | Food and a little fuel | Rations, two for every food | Efficiency against fragility: rations feed twice as far, but lose the Kitchen and the army goes back to raw food at half value |
| Assembly Plant | Alloys and rubber | Parts | The join point: the first structure that needs two raw chains working at once |

(The Factory already exists and trains vehicles, so the new parts building is the Assembly Plant.)

The full chain with the setting on:

```
ore ──Refinery──> credits ─┐
ore ──Fuel Well─> fuel ────┼─Foundry──> alloys ─┬─Munitions Works──> munitions
                           │                    └─Assembly Plant─┐
land ─Plantation─> rubber ─┼────────────────────────────────────>├─> parts
fuel ─Synthetic Plant─> rubber (slow)                            │
land ─Farm──────> food ────Kitchen (with fuel)──> rations        │
```

### What uses the new goods

- Soldiers are trained and fed with rations instead of food. Quarters still eat raw food, so food has
  two calls on it and the Kitchen decides the split.
- Vehicles and aircraft are paid partly in parts (tyres, tracks, seals), taken from the alloy share so
  their total price stays the same. Ships pay a smaller share.
- Repairing a vehicle at a Repair Bay costs parts in proportion to the damage. This is the change that
  makes rubber matter in a long war rather than only at build time.
- Upkeep (when on): armed vehicles burn a part every few minutes as well as fuel.

### How it fits the existing code

- A new `chains.ts` in `src/sim/`, like `industry.ts` and `production.ts`: pure, no clock, no dice,
  cycles on the tick count offset by building id.
- `chainsOn(s)` requires `productionOn(s)`. Off, every reader returns exactly what it does today, so
  every existing replay and every `IDENTITY` hash is unchanged. Every preset states `chains: false`
  explicitly (invariant 3).
- New player fields `rubber`, `rations`, `parts`, absent when off, so old saves load untouched.
- Crews go in `CREW` and `CREW_ORDER`; the Plantation, Kitchen and Assembly Plant go in `PRODUCERS`
  (`supply.ts`), so a cut-off one needs a Supply Truck like a cut-off Refinery.
- Era tree: `rubber`, `rations` and `parts` join the production mods, read through `eraMul`, so
  `setup.eras` can add a path such as mechanised logistics.
- Grand War trade convoys can carry rubber and parts, which gives a side short of land a diplomatic
  answer, not only a military one.

### The computer commander

This is where the work is. The commander's failure mode in every past economy round has been
starving: it builds the army before the chain that feeds it. `aiEconomy.ts` needs a chain planner that
works backwards from the army it wants (parts needed per minute, therefore rubber and alloys, therefore
plantations and foundries), and `aiSites.ts` needs to value plantation ground. Measured with
`ladder:fire` over 150 seeds per difficulty, with and without the setting.

### The screen

Nine goods will not fit in the current resource bar on a phone. Show the four the side is using most,
with the rest behind a tap; add an Economy panel that shows each good's rate in and out per minute and
which structure is short of what. A chain the player cannot read is a chain that feels like bad luck.

### Build order

| Phase | Work | Pass mark |
|---|---|---|
| C1 | Rubber, the Plantation and the Synthetic Plant; rubber stock and store | `drive-chains.ts`: production, store limits, crews, a cut-off plantation, refusals returning the same object |
| C2 | Kitchen and rations; soldiers switch from food to rations | Upkeep and seasons sections rerun with chains on; off-hash unchanged |
| C3 | Assembly Plant, parts, part-paid prices and parts for repairs | Price totals equal with and without chains for every unit kind |
| C4 | Commander's chain planner | `ladder:fire -- --chains`: no difficulty starves in more than 5% of games; win rates monotonic across difficulties |
| C5 | Economy panel, resource bar, tour step, lobby toggle | `check:ui`, `check:loading`, `npm run tours -- fireline` |

---

## 4. Order of work

Chains first. It is self-contained, it adds play to every map size including the ones most people
use, and it does not need the H0 measurements. Hemisphere is the bigger engineering risk and should
start with H0 only, so the decision to go beyond 448 tiles is made on numbers rather than on hope.
