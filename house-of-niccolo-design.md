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
`games` table with `game = 'house_niccolo'`). Its look is its own (§8a); it shares no simulation code
with the other Niccolò games.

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
| Bank | Income scaled by the city's wealth and your standing (a level-one bank in a city of wealth five, at standing 50, earns about an eighth of its cost a year); 600 more credit a level; lends to the prince. |
| Shipyard | Ships a fifth cheaper (more at higher levels) and galleys in that port. |
| Barracks | Every troop for hire here, veterans drill a little each day. |

Money: cash, plus a Medici credit line sized by net worth, banks and standing. Interest is ten in the
hundred a year. Cash above 2,000 pays the line down by itself. A house more than its limit in debt for
91 days running is bankrupt and the game ends. A house worth more than 20,000 keeps a household,
charged weekly: a share of its net worth a year set by the difficulty (§7).

Loans to princes are 500 ducats at least, for a year, at 8 per cent (18 at war). A repaid loan of 2,000
or more raises standing by a point, but only below 60: past that, standing is won by condotte and the
chapters.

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
net worth a year, which stops the richest from snowballing; the player pays the same household (§3,
§7).

## 6. Chapters

| # | Title | Year | Opens | Objectives |
|---|---|---|---|---|
| 1 | Niccolò Rising | 1460 | Flanders, Gaul, Italy | Bruges dyeworks to level 2; sell 80 cloth; complete a condotta; net worth 6,000 |
| 2 | The Spring of the Ram | 1461 | Aegean, Black Sea | Reach Trebizond; sell 100 silk in Italy; an agency in Florence; 14,000 |
| 3 | Race of Scorpions | 1464 | Levant | A condotta on Cyprus; the Kouklia sugar estate; sell 200 sugar; 26,000 |
| 4 | Scales of Gold | 1467 | Iberia, Africa | Reach Timbuktu; sell 60 gold; a bank; 42,000 |
| 5 | The Unicorn Hunt | 1470 | The North | Agencies in Edinburgh and Alexandria; four missions done or schemes foiled; repay a prince's loan; 100,000 |
| 6 | To Lie with Lions | 1473 | | 250 stockfish or furs sold; rout a rival company or two sabotages; standing 60; 220,000 |
| 7 | Caprice and Rondo | 1475 | | Three condotte this chapter; three workshops; a company of strength 400; 380,000 |
| 8 | Gemini | 1479 | | Five banks; standing 80; out-worth St Pol, Doria and the Vatachino; 650,000 |

Finishing a chapter pays its reward, opens the next regions and shows a card. All eight done is a win,
and the game plays on to 1484 for the final ledger, which ranks the five houses by net worth.

Every objective stays winnable. The Cypriot condotta counts any condotta the house has ever fulfilled
in Famagusta or Kouklia (`stats.servedIn`, since settled contracts leave the list after a year), and
while it is unmet the island always has a garrison on offer, so the end of the chapter's war cannot
strand it.

## 7. Difficulty

| | Starting cash | Credit | Rivals' cash | Schemes | Danger | Household |
|---|---|---|---|---|---|---|
| Apprentice | 2,400 | x1.4 | x0.75 | rarer (x1.6 interval) | x0.7 | 4% of net worth a year |
| Factor | 1,800 | x1 | x1 | x1 | x1 | 6% |
| Banker | 1,300 | x0.8 | x1.35 | more often (x0.7) | x1.3 | 7% |

The household is what makes difficulty bite: it grows with the house, so it sets how fast a fortune
compounds, where the other columns mostly touch the first years. The rivals pay 6% at every level.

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
- `src/components/MapView.tsx`: the painted terrain (`public/terrain.svg`, §8a) with routes, cities
  and units drawn over it. Wheel or pinch zooms, drag pans, right-click or Send to orders a move.
- `src/components/panels.tsx`: city (market, building, buying, hiring), unit (cargo, guards,
  warehouse transfers, trade route editor, company and agent orders), house (books by heading,
  credit, loans), condotte, chapter, rivals (with each rival's temperament under Varied fortunes).
- The player's tools over the sim's pure reads (`alerts.ts`, `ledger.ts`, `summary.ts`):
  `AlertsBar.tsx` (the strip over the map, most urgent first; each alert selects its unit or city or
  opens its page; new urgent ones are announced in a live region), `NewsPanel.tsx` (the News tab:
  the chronicle filtered by six groups of its kinds), `LedgerPanel.tsx` and `WorthChart.tsx` (the
  Ledger tab: profit by ship, train and warehouse for this year, last year or the whole game, by
  city, the balance sheet, and net worth against the rivals; the chart's colours are `--hn-chart-*`,
  the house colours by day and validated steps of them by night, with dashes as a second channel and
  a table as the text alternative), `Reports.tsx` (the pause screen, which is also the menu: this
  sitting's summary, Save a copy, Rename; "since you last played" from `hn_seen_<id>`; the final
  chronicle, reopenable from the menu), and `sound.ts` (four synthesised cues, rate-limited, after
  the first gesture, muted by `hn_sound`).
- Save a copy is the create path twice over, no new endpoint: POST founds a row, PUT writes the open
  game's state into it at version 0 under the new id and name. Rename edits the save's name and the
  player's house outside the reducer (`hooks/rename.ts`): a label, not a move.
- The lobby's "Varied fortunes" switch (off by default) is sent with the create call to `newGame`.
- The guided first session (`src/components/GuidedTour.tsx`), offered on the introduction card
  ("Show me the trade") and from the Menu, and remembered per save (`hn_tour_<id>`: done or skipped).
  Fifteen steps on the live game: the welcome card; open Bruges on the map; choose the train in
  "Deal from" and buy cloth into it; select the train; Send to, then the dearest market within four
  days (Calais on a fresh game; `planTour` works it out from the state, so a later start from the Menu
  teaches on whatever train is standing in a city); set the clock running; wait for the arrival and
  sell; plan a route in the route editor (add both cities, buy at one, sell at the other, set it);
  the Chapter tab and its objectives; the Ledger and the train's profit; the alerts bar; News; the
  closing card. The tour holds the clock (the screen keeps the speed at Pause) on every step except
  the one that asks for it and the journey; each step measures a change from a snapshot taken when
  it opened, or a counted click, never a state that already holds, and latches once met. The card
  names its ringed element by id (`data-tour-target`, with `data-tour-value` for a select,
  `data-tour-manual`, `data-tour-wait`, `data-tour-done`); the screen raises the phone's sheet for a
  panel control, lowers it and pans the map for a city or train, and the tour scrolls only the panel.
  It stays mounted under the modals (`hidden`). Driven in a browser by `scripts/tours/house-of-niccolo.cjs`.

## 8a. Visual design

Inspired by the warm, busy countryside of the classic settlement-building games, drawn from scratch
(no borrowed art, names or layouts).

- **The map** (`scripts/build-map.mjs`, deterministic with a seeded generator, writes
  `public/terrain.svg` and `src/content/map-lanes.json`). Coastlines are hand-written in real longitude
  and latitude and warped onto the 1600 x 1271 sheet by a fit to the 39 cities. The land is rasterised
  at 2 px to place biomes (meadow, Mediterranean, steppe, heath, tundra, desert, savanna), shallows and
  wave strokes, rivers, hills, snow-capped ranges, forests, fields and farmsteads. Every route's drawn
  lane is found by A* (sea lanes stay on water, roads avoid mountains), and units follow those lanes.
  The build fails if a port is off the coast, an inland city is in the sea, or a lane has no path.
  Dusk mode recolours the same SVG through a day-to-night colour table, so there is one art file.
- **Over the terrain** (`MapView.tsx`, colours in `src/map.css` as `--map-*`): settlements that grow
  over five wealth tiers from hamlet to walled city with towers and a cathedral, a quay and boat at
  ports, faded closed cities, the player's agency, bank and workshop as banners, names on ribbons that
  avoid each other, dirt-track roads and dotted sea lanes, crossed swords or a skull and bones on a red
  seal on dangerous ones (a brown seal on merely risky ones), a green haze for plague.
- **Units** (`UnitArt` in `MapView.tsx`) are drawn in the towns' hand: the thin warm ink line, flat
  shade on the right and underneath, a pale highlight on the left, a soft shadow on the ground or on the
  water. A cog (round hull, stern and fore castles, one square sail and a masthead pennant, rigging, a
  wake), a galley (long low hull with a ram and a house-coloured wale, a lateen sail, a fan of oars), a
  mule train (two laden mules with a drover leading), a company (three men in house-coloured coats and
  kettle hats with pikes, under a swallow-tail banner) and an agent (a cloaked rider, the house's
  colour on the saddle cloth and a badge on the cloak). The house's colour is always the largest
  thing on the sprite; house colours are shaded by translucent overlays (`--map-unit-shade`,
  `--map-unit-hi`), not per-house tokens. Units face their heading (the lane a few sheet units either
  side; a nearly north-south stretch uses the leg's overall direction, so a wavering lane does not flip
  them), and ships heel up to 7 degrees bow-up or bow-down. Below about 0.72 on-screen scale a unit is
  drawn as a bold silhouette (no rigging, planks, drover or rear ranks; land units a fifth larger). A
  land unit taking passage by sea rides in a plain boat. On the move, ships bob and their wakes run,
  legs step, oars sweep, and flags fly. The selection ring is gold on a dark edge; the selected
  unit's way ahead ends in an arrowhead at the destination's edge; the player's agency, bank and
  workshop fly from wooden poles with a gold finial, the flag's shade and device waving with it.
- **The interface** (`src/styles.css`, `src/components/icons.tsx`): carved oak bars and frames,
  parchment panels with a burnt edge and brass studs, a header of parchment plaques with icon
  medallions, ledger tabs, charter-on-a-scroll cards with a wax seal, ledger lines with dotted
  leaders, progress as gold bars in a trough, and an original icon set for every good, building,
  unit, troop and figure. Dark mode is the same room by candlelight, not an inversion.
- **Layout**: above 900px the game screen is a full-height flex column (100dvh) with no page scroll:
  the header stays on one row by shedding first the medallions' size, then the figure labels, then the
  speed buttons' words (all kept as accessible names), and the map row takes the rest. Below 900px it
  is still one 100dvh window with no page scroll: the portal's bar is one sideways-scrolling row, the
  header two (date and clock; the crest and the figures as one sideways strip), the map fills the rest,
  and the panel is a bottom sheet over it (`SheetHandle`, `GameScreen.tsx`) at three heights: peek
  (handle with the selection's name, and the tabs), half and full, dragged, tapped or arrowed between,
  its page scrolling inside it and hidden from Tab and screen readers while lowered. Snapping animates
  only with motion on. "Send to" lowers the sheet and its hint carries a Cancel button on touch.
- **Touch** (`MapView.tsx`): one finger pans, two pinch-zoom about their midpoint and pan; a tap
  selects; pointer capture only once a drag begins. A long press (500ms, cancelled past 8px) on a city
  or its name, with one of your units selected, sends it there, as a right-click does, with a ring on
  the city; the browser's callout and text selection are suppressed on the map.
- **House colours** are one palette: the map's `--map-house-*` hues, with darker `--hn-*-ink` variants
  where a house's colour is used as text. The player's crest is the player's blue.
- **Map drawing in two layers** (`MapView.tsx`): the still art (terrain, roads, danger marks, the
  selected train's path, town art, plague haze, selection ring) is a memoised, non-clickable SVG painted
  only on pan or zoom; a live SVG above takes every click and draws the units. The endless animations
  (city flags, path march) step about every 0.2s rather than every frame, and while the clock runs
  the side panel redraws at most every 600ms. This took Very fast on a four-times-throttled CPU from
  about 8 to 27 frames a second in a late game. The units' own life is not CSS animation at all: one
  beat (`useUnitBeat`) sets `data-b2`/`data-b4`/`data-b16` on the live map's group every 0.2s and
  map.css poses each part from them, because three hundred animated parts, even in steps(), cost
  three quarters of the frames (Chrome samples every running animation each frame). The beat stops,
  and every part stands still, with motion off or reduced. Rivals' units out of sight are not drawn
  (the player's always are: the tour and the panel find them by id).
- **Alerts** (`AlertsBar.tsx`, from `src/sim/alerts.ts`): urgent and warning alerts cannot be put away;
  info alerts can, per save (`hn_dismissed_<id>`), and return if their condition clears and comes back.
  The alarm and the spoken warning sound once per alert turning urgent. A failed save (storage full, a
  conflict from another tab, an expired sign-in) shows as a strip under the alerts until a save succeeds.
- **Header figures** shorten in place ("1.43M d", "Ch. 6") with the full figure in the tooltip and the
  accessible name, so the header never clips late-game numbers.

## 9. Testing

`npm run drive:house` (`scripts/drive.ts`): a source scan of `src/sim/` for clocks and dice; 34
refused actions checked to return the same object, and legal ones to return a new one without
mutating the input; four whole games on Factor played by the scripted player (`scripts/bot.ts`) with
invariants every ten days (no NaN, positions, holds within capacity, stocks, contracts and companies
in agreement, standing and favour in range, the save under 512 KB), each required to win every
chapter and end by time in 1484; an Apprentice and a Banker game to the end; byte-identical replay,
and a save reloaded mid-game carrying on identically; one day at a time equal to ten at a time; junk
saves; every city reachable once the map is open. About 8.8 million assertions in about 4 minutes;
`npm run check` runs `--quick` (two Factor games, Banker only, about 35 seconds).

**Balance: `npm run ladder:house`** (`scripts/ladder.ts`; not in `npm run check`). Whole games, 1460
to 1484 or bankruptcy, for three scripted players over many seeds (default 150) in child processes
across the cores: the harness's player (`default`, `scripts/bot.ts`), the **banker**
(`scripts/bot-banker.ts`: banks in the richest cities on the Medici line, loans to princes at peace,
agents at court and on guard, soldiering only where a chapter asks) and the **captain**
(`scripts/bot-captain.ts`: barracks, up to three companies under the best condotte, patrols,
armouries; trade kept modest). Both new players act only through `processAction` and share a kit of
the chapter work every plan does alike (the cloth train, Trebizond silk, the Kouklia sugar, the
Gambia gold run, Danzig furs). It reports per player and difficulty the win and bankruptcy rates,
the year each chapter fell (quartiles), the objectives still unmet at the last look before each
chapter fell (what held it up), and the final net worth against each rival. Flags: `--seeds`,
`--bot`, `--difficulty` (comma lists or `all`), `--quick` (12 seeds), `--jobs`, `--prefix`,
`--json FILE`. A game takes about 15 seconds; 150 seeds for all three players on one difficulty is
about 28 minutes on four cores, and the banker and captain on Apprentice and Banker about 40. Use it, at 150 seeds, for any change to the economy,
the chapters or the rivals.

`npm run tours -- house-of-niccolo` (`scripts/tours/house-of-niccolo.cjs`) plays the guided first
session in Chromium on a house founded through the lobby: desktop and phone (touch, 375 wide), light
and dark, started from the introduction card and from the Menu, hidden by the Menu mid-step (it must
come back on the same step), and skipped (remembered, and the clock let go). Each new step is left
alone for 1.5s and must not move; the ring must settle on its target, which must be on screen, clear of
the card, what a press there hits, and enabled; the screen must not have scrolled; the date must not
move on a held step, even when Normal and Space are pressed. At the end the save must show the cloth
bought into the train, the train in the city it was sent to, the sale, a route that buys at one city
and sells at the other, and the ledger's profit for the train. `--quick` (CI) runs desktop light and
the phone.

## 10. Deferred, and why

- **Balance: tuned once, against scripted players (2026-12-09).** The first ladder found every
  focused plan winning all eight chapters about 1468, banking strongest by far (3.2M at the end
  against the Medici's 1.0M) and difficulty worth about a year. The pass made six changes: the player
  keeps a household like the rivals (§3, at 4, 6 or 7 per cent by difficulty, §7); banks earn about
  an eighth of a level-one bank's cost a year rather than half or more, and add 600 credit a level
  (was 1,500); a repaid loan gives standing only if it was 2,000 or more and only below 60, and a
  loan is 500 at least; the net worth targets from chapter 5 are 100,000, 220,000, 380,000 and 650,000
  (were 80,000 to 400,000); the dyeworks makes four bales, not three, so it adds value at Bruges
  prices; and the Cypriot condotta can no longer be stranded (§6). The scripted players were fixed
  where they played badly: the default player raises its company of 400 when chapter 7 asks instead
  of on a yearly ramp, builds its first bank where a prince will license one and lends when its
  standing is short; the banker soldiers in chapter 8 while standing is under 80. After it (150
  seeds each, median year all eight chapters were won, win rate, final worth on that difficulty):

  | Player | Apprentice | Factor | Banker | Final worth (Factor) |
  |---|---|---|---|---|
  | default (`bot.ts`) | | 1479.4, 100% | | 839k |
  | banker | 1473.2, 100% | 1474.8, 100% | 1477.3, 100% | 1.02M |
  | captain | 1474.2, 100% | 1477.0, 100% | 1479.6, 100% | 941k |

  No bankruptcies in 1,050 games. The Medici finish about 825,000 on Factor (the default player is
  ahead of them in 57% of games, the banker and captain in 99%) and about 890,000 on Banker, where
  they out-worth the banker in 86% of games (837,000 against 893,000) and the captain in 94%. St Pol,
  Doria and the Vatachino finish at 265,000 to 470,000. What paces chapters now: silk for Italy in
  chapter 2, the Cypriot condotta in chapter 3, the gold for the captain in chapter 4, standing 60
  for the banker in chapter 6 (about four years), the company of 400 in chapter 7, and net worth.
  Still open: the banker finishes a year or two before the others and Apprentice moves it by only
  1.6 years, because its slowest chapter is paced by standing, which difficulty does not touch; and
  a human who plans well will be faster than any of these players.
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
- **2026-12-09.** Total visual redesign (§8a), built by two agents in parallel (map; interface and
  icons), integrated, then reviewed by a third. The Ptolemy sheet (`world.svg`) is gone.
- **2026-12-09.** The guided first session (§8, §9). Two bugs the browser driver caught that no
  typecheck would: the sale emptied the train's hold, which the step read as brigands and turned into
  a card to read (a met step is never read-only now); and `scrollIntoView` on a panel control scrolled
  the 100dvh screen itself, pushing the header off the top (only the panel scrolls now).
- **2026-12-09.** The balance pass (§3, §6, §7, §10), measured with the ladder at 150 seeds a player
  and difficulty: the player's household, weaker banks and bank credit, loan standing capped at 60
  for loans of 2,000 or more, higher net worth targets from chapter 5, a dyeworks that adds value, and
  the Cypriot condotta kept winnable (it read the contract list, which forgets settled contracts after
  a year, and the island's war could end with no contract left there). A focused plan now finishes the
  story between 1475 and 1480 on Factor instead of 1468. The faithful-game hashes were re-recorded.
- **2026-12-09.** The units redrawn in the map's painted hand (§8a): cog, galley, mule train, company
  and agent with shade, highlight, shadows, a large house-colour element, facing and heel from the
  lane, two levels of detail, and life (bob, wake, steps, oars, flags) from one 0.2s beat instead of
  per-part CSS animation; the selection ring, the path's new arrowhead, the city banners and the
  danger seals restyled to match. Very fast in a late game on a four-times-throttled CPU (default
  view, 3 runs each): about 33 to 39 frames a second; zoomed right out (all 93 units drawn), 32 to 37. The
  first draft, with CSS animations on every part, measured 8, which is why the beat exists.
