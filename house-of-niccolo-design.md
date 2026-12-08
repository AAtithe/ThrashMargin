# THE HOUSE OF NICCOLÒ
## Game design and build specification
### Personal project. Private use only. Never to be distributed, published, hosted publicly, or sold.

---

## 0. What this is

A real-time strategy game of trade, banking and the condotta, set in the world of Dorothy Dunnett's
House of Niccolò, 1460 to 1484. The player runs a merchant house from the Charetty dyeworks in Bruges
outward: mule trains and ships on trade routes, workshops, agencies and banks in up to 39 cities, a
mercenary company hired troop by troop and sold to princes under contract, and agents at court.
Four rival houses do the same, and two of them work against you.

It is the eighth portal game (`packages/house-of-niccolo`, served at `/house/`, saves in the shared
`games` table with `game = 'house_niccolo'`). It borrows the Niccolò games' palette and the map art
from `map/niccolo-map`, but none of their simulation code.

Length: one game runs from 1 January 1460 to 1 January 1484, 8,760 days. At Normal speed (a day a
second) that is about two and a half hours of play; Slow doubles it, Fast and Very fast cut it to
about 50 and 18 minutes. Pausing is free and frequent: most of the game is spent paused, reading a
market and setting routes.

## 1. Design pillars

1. **The map is the game.** Everything happens somewhere and takes days to reach. A good route is
   worth more than a good price.
2. **Automate, then govern.** Early on the player moves every train by hand. The trade route editor
   lets each ship or train run its own loop, so the late game is about choosing what to build and
   where to fight, not clicking cargo.
3. **History moves under you.** Trebizond falls in 1461, Tolfa alum is found in 1462, Negroponte falls
   in 1470, Burgundy dies at Nancy in 1477 and defaults on its loans. Sixteen historic wars hire on
   both sides. Prices, routes and contracts all answer to it.
4. **The novels as chapters.** Eight chapters after the eight books, each with four objectives and a
   reward, each opening more of the map: Flanders, Gaul and Italy at the start; the Aegean and the
   Black Sea; the Levant; Iberia and Africa; the North.
5. **Pure and replayable.** The simulation follows the portal's invariant 2: no `Math.random`, no
   clock, a seeded generator, illegal actions return the same state object.

## 2. The world

- **39 cities** (`src/content/cities.json`), placed by Ptolemaic longitude and latitude on the
  map sheet, each with a region, a ruling power, a port flag, wealth 1 to 5, troops for hire, a
  workshop speciality and a market of goods marked producer, consumer or trader.
- **66 routes** (`src/content/routes.json`), land or sea, with days and a base danger. Land units
  can take passage by sea at 1.5 times the days and a fee; sea units cannot walk. A city not yet open
  to the house can be passed through in transit but not traded in.
- **14 goods**: wool, cloth, alum, dyes, wine, salt, silk, spices, sugar, gold, furs, stockfish,
  glass, arms. Prices move with stock against an equilibrium (`market.ts`): buying lifts them,
  selling drops them, and they drift back 5 per cent a day. The dealing spread is 3.5 per cent, 2
  with your own agency in the city, worse with a prince who dislikes you.
- **Events**: plague (shuts a market and thins companies), fairs, gluts, corsairs and brigands on a
  route, harvests, arming before a war.

## 3. What the house owns

| Thing | What it does |
|---|---|
| Mule train | 24 bales, walks any road, cheap. Guards treble its defence at a daily cost. |
| Round ship | 90 bales, slow, a corsair's favourite. Takes guards. |
| Great galley | 45 bales, fast and hard to take. Built only in Venice, Genoa or at your own shipyard. |
| Agent | Court (favour), watch (see a rival's cargoes and schemes), sabotage (idle a rival's works), guard (foil schemes at a court). |
| Company | Lances, crossbowmen, handgunners (from 1466) and guns, hired in cities that offer them or at your barracks. Earns under contract, patrols to cut road danger. |
| Agency | Needed for everything else in a city. Warehouse, lower spread, commission income. |
| Workshop | The city's speciality, three levels: dyeworks, glassworks, armoury, alum works (after Tolfa), sugar estate, stockfish drying. |
| Bank | Income scaled by the city's wealth and your standing; raises your credit; lends to the prince. |
| Shipyard | Ships a fifth cheaper (more at higher levels) and galleys in that port. |
| Barracks | Every troop for hire here, veterans drill a little each day. |

Money: cash, plus a Medici credit line sized by net worth, banks and standing. Interest is ten in the
hundred a year. Cash above 2,000 pays the line down by itself. A house more than its limit in debt for
91 days running is bankrupt and the game ends.

## 4. Condotte

New offers every ten days: two per active war (one for each side) and a few garrisons. A contract
names a city, a minimum strength, a daily pay (scaled up to double by the company's strength), a
bonus, a deadline to arrive, and either days of service (garrison) or engagements to win (campaign).
Campaign engagements are fought against the war's strength, and against any rival company in the
enemy's pay in the same city. A company below a third of the strength it started with routs and the
contract fails, which costs favour with the employer.

## 5. The rivals

| House | Temper | Home |
|---|---|---|
| St Pol and Ribérac | Hostile | Bruges |
| Doria of Genoa | Hostile | Genoa |
| The Vatachino | Rival | Venice |
| The Medici bank | Friendly | Florence |

Each thinks once a week (`ai.ts`): plans routes for its ships and trains with the same pricing model
the player sees, sells workshop output, buys traders, agencies, workshops and banks within caps,
hires a company and takes contracts. Hostile houses scheme against the player on a timer: raid a
train, sabotage a workshop, dump goods where the player sells, slander at court. An agent guarding
the court or watching the house foils it. Each house pays a household overhead of 6 per cent of its
net worth a year, which stops the richest from snowballing.

## 6. Chapters

| # | Title | Year | Opens | Objectives |
|---|---|---|---|---|
| 1 | Niccolò Rising | 1460 | Flanders, Gaul, Italy | Bruges dyeworks to level 2; sell 80 cloth; complete a condotta; net worth 6,000 |
| 2 | The Spring of the Ram | 1461 | Aegean, Black Sea | Reach Trebizond; sell 100 silk in Italy; an agency in Florence; 14,000 |
| 3 | Race of Scorpions | 1464 | Levant | A condotta on Cyprus; the Kouklia sugar estate; sell 200 sugar; 26,000 |
| 4 | Scales of Gold | 1467 | Iberia, Africa | Reach Timbuktu; sell 60 gold; a bank; 42,000 |
| 5 | The Unicorn Hunt | 1470 | The North | Agencies in Edinburgh and Alexandria; four missions done or schemes foiled; repay a prince's loan; 80,000 |
| 6 | To Lie with Lions | 1473 | | 250 stockfish or furs sold; rout a rival company or two sabotages; standing 60; 150,000 |
| 7 | Caprice and Rondo | 1475 | | Three condotte this chapter; three workshops; a company of strength 400; 250,000 |
| 8 | Gemini | 1479 | | Five banks; standing 80; out-worth St Pol, Doria and the Vatachino; 400,000 |

Finishing a chapter pays its reward, opens the next regions and shows a card. All eight done is a win,
and the game plays on to 1484 for the final ledger, which ranks the five houses by net worth.

## 7. Difficulty

| | Starting cash | Credit | Rivals' cash | Schemes | Danger |
|---|---|---|---|---|---|
| Apprentice | 2,400 | x1.4 | x0.75 | rarer (x1.6 interval) | x0.7 |
| Factor | 1,800 | x1 | x1 | x1 | x1 |
| Banker | 1,300 | x0.8 | x1.35 | more often (x0.7) | x1.3 |

## 8. Architecture

- `src/sim/`: the pure reducer. `actions.ts` (`refusal` gives the sentence every disabled button
  shows; `processAction` clones and applies), `tick.ts` (one day: history, chance, drift, movement,
  routes, workshops, contracts, agents, the rivals, finance, chapters), `market.ts`, `trade.ts`,
  `map.ts` (Dijkstra over the route graph), `contracts.ts`, `history.ts`, `ai.ts`, `chapters.ts`,
  `state.ts`, `world.ts`.
- Time moves only by `ADVANCE {days}`. The client's clock sends it every quarter second with the
  whole days that have accumulated at the chosen speed, and interpolates units between days.
- Saves: orders save at once; the clock marks the save dirty and it is written every 15 seconds and
  when the page is hidden (`useGameCloud.ts`), as Fireline does. A full game's save is about 135 KB.
- `src/components/MapView.tsx`: the map sheet (`public/world.svg`, rendered from `map/niccolo-map`
  by `scripts/build-map.mjs`, with `positions.json` for the cities) with routes, cities and units
  drawn over it. Wheel or pinch zooms, drag pans, right-click or Send to orders a move.
- `src/components/panels.tsx`: city (market, building, buying, hiring), unit (cargo, guards,
  warehouse transfers, trade route editor, company and agent orders), house (books by heading,
  credit, loans), condotte, chapter, rivals, chronicle.

## 9. Testing

`npm run drive:house` (`scripts/drive.ts`): a source scan of `src/sim/` for clocks and dice; 34
refused actions checked to return the same object, and legal ones to return a new one without
mutating the input; four whole games on Factor played by the scripted player (`scripts/bot.ts`) with
invariants every ten days (no NaN, positions, holds within capacity, stocks, contracts and companies
in agreement, standing and favour in range, the save under 512 KB), each required to win every
chapter and end by time in 1484; an Apprentice and a Banker game to the end; byte-identical replay,
and a save reloaded mid-game carrying on identically; one day at a time equal to ten at a time; junk
saves; every city reachable once the map is open. About 2.5 million assertions in about 100 seconds;
`npm run check` runs `--quick` (two Factor games, Banker only, about 35 seconds).

## 10. Deferred, and why

- **No guided tour.** The game opens on an introduction card and the Chapter tab carries the
  objectives. A tour needs the `data-tour-target` hooks and a driver in `scripts/tours/` like the
  other games; `loading-check.cjs` marks the game `tour: false` until then.
- **Balance is measured with one scripted player.** It wins every chapter between 1477 and 1480 on
  Factor. A human who plans well will be faster; the late objectives (400,000 net worth, five banks)
  are the real test. Rivals finish between about 200,000 and 1,000,000 (the Medici richest).
- **Phones work but the game is built for a mouse.** The map takes the top of a phone screen and the
  panel follows; right-click has the Send to button as its touch equivalent.

## 11. Build log

- **2026-12-08.** First build: content (39 cities, 66 routes, 14 goods, 16 historic wars, nine
  scripted history events), the reducer and the daily tick, markets, trade routes, condotte, agents
  and schemes, the four rival houses, eight chapters, three difficulties; the map, the panels, the
  clock and the cloud save; the harness. Tuning found along the way: early bankruptcy from routes
  buying dearer than they sold (fixed with the route guard and a slippage model in route planning);
  piracy too punishing (danger scaled to 0.4, smaller losses); a Medici snowball (bank income 0.75,
  caps on banks, agencies and traders, the household overhead); transit through closed cities (the
  scripted player was stuck behind Lisbon in chapter 2).
