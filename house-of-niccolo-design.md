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
contract fails, which costs favour with the employer. In Story and Free play the armies rules (§4a)
turn engagements into reported battles and add stances, captains, escorts and hunts.

## 4a. Armies (Story and Free play)

The owner's note was "Armies should be more fun". The audit (2026-12-10) found five reasons they
were not. Battles could not be seen: a campaign was a coin flip each day that added an "engagement"
and a few casualties, with no chronicle entry until the contract ended, and nothing on the map. Once
a company took a contract the only choices were to abandon it or not. A company's progress was a bare
veterancy percentage, with no captain, rank or record (`battlesWon` counted only routs of rival
companies). Companies did almost nothing for trade: a patrol quietly cut a road's danger, while
brigands robbed mule trains with no army answer. And nothing in a war was worth remembering.

The armies rules (`src/sim/armies.ts`, preset key `armies`: off in Classic, on in Story and Free
play) answer each of these, and the answers work together:

- **Battles are reported.** Every fight one of the player's companies is in becomes a `Battle`
  (`GameState.battles`, newest first, the last 30): both sides with their strength, men and losses,
  the odds, the stance, veterancy gained, plunder or bounty, standing, and the contract's progress.
  A chronicle entry (kind `contract`) carries its id. The map draws it for four days where it was
  fought (two banners, the beaten one leaning, crossed swords and dust; a city battle stands to the
  town's left, a road battle mid-road), a report card opens over the map for the newest one not yet
  seen (it does not hold the clock), and the News shows each report under its entry.
- **Campaigns are fought as battles.** A company on station meets the enemy about one day in five and
  a half (`BATTLE_CHANCE` 0.18), rather than a skirmish every other day. A battle won counts three
  engagements (`BATTLE_WORTH`), four for an aggressive company; casualties are 1.2% on a win and 4.5%
  on a loss. Over a contract the pay, the losses, the veterancy and the days to finish come out about
  as before. Clashes with a rival's company in the enemy's pay are battles too, and so are sorties
  against a garrison (about once in 45 days on station; a lost sortie costs six days of service).
- **Stance.** Each company is aggressive, steady (the default) or defensive (`STANCE` order). The
  stance sets strength in the field (×1.2, ×1, ×0.85), on a garrison's walls (×1.05, ×1, ×1.3),
  losses (×1.4, ×1, ×0.6), plunder (×1.6, ×1, ×0.6), and when the captain declines a battle (never,
  odds under 3 in 10, odds under 45 in 100). A battle declined costs a few men and 2 favour with the
  employer. After three declined in a row (`WITHDRAW_LIMIT`) the employer ends the contract, without
  the rout. Stance can change under contract.
- **Captains, ranks and records.** Every company has a named captain with one trait: bold (a tenth
  stronger), wary (a quarter fewer losses, and no favour lost for declining), shrewd (double
  plunder), drillmaster (half again the veterancy) or hunter (×1.6 against brigands and hunts twice
  as often). Astorre leads the house's first company and is bold. A rank follows veterancy: Raw,
  Blooded (0.1), Seasoned (0.25), Veteran (0.45), Famed (0.7), shown as 0 to 4 chevrons. A record
  counts battles won, lost and declined, condotte, brigand bands beaten, and plunder. The rivals'
  companies get captains too, and are named for their houses ("The Doria company").
- **Escorts and hunts.** A company can escort one of the house's mule trains in the same city
  (`ESCORT`, ended by `ESCORT` with no train, a move or a patrol; one escort a train; not under
  contract). It rides with the train and pays the train's passage when it takes ship. Brigands who
  fall on the train meet a band half again as big, and fight the company: if it wins the train loses
  nothing and the company takes the band's purse; if it loses the train is robbed as before. A
  patrolling company now and then (1 day in 25, 1 in 12 for a hunter) hunts the worst band on the
  roads out of its city: a bounty from the prince, 1 favour, and that road is quieter for 90 days (a
  negative `routeDanger` entry, or an active surge removed).
- **Condotte read as missions.** The Condotte page shows each contract as a card (employer, enemy,
  pay, bonus, progress, the day to be there by) with buttons to show the company or the city; the map
  flies a pennant at a city where one of the house's companies serves. A campaign won by its
  `swiftBy` day (set when it is taken: travel plus three days per engagement needed) pays its bonus
  and two fifths more (`SWIFT_BONUS`).

Classic is untouched: every one of these is a no-op or never called there, and draws no dice, so the
`IDENTITY` hashes did not move; a Classic save carries no `battles`, captain, stance or record. The
Company panel's new sections, the battle report and the map layer are in their own files
(`ArmyPanel.tsx`, `BattleReport.tsx`, `ArmyMapLayer.tsx`) and render nothing outside armies.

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

## 6a. Three ways to play

One engine, three modes, chosen when the house is founded (`options.mode`, `src/sim/modes.ts`):

| Mode | Chapters | Systems | Map | Ends |
|---|---|---|---|---|
| **Story** (the lobby's default, `DEFAULT_MODE`) | The eight, with Story's objectives | One opens a chapter (below) | Opens by chapter, as Classic | 1484 or bankruptcy; won with all eight chapters |
| **Classic** | The eight, as §6 | All open from 1460 | Opens by chapter | As Story |
| **Free play** | None, and no chapter cards | All open from 1460 | All open from 1460 | 1484 or bankruptcy; won by the chosen goal |

**Classic** is the game exactly as it was before modes: with `mode: 'classic'` it replays byte for
byte (the `IDENTITY` hashes in `scripts/drive.ts` did not move), and every save from before modes
migrates to it.

**Story** is for a new player: it starts simple and opens one system per chapter, so the player
meets one idea at a time. Every order for a system not yet open is refused, the same object
returned, with the chapter it opens in ("Banks open in chapter 4, Scales of Gold."). Each opening
writes a chronicle entry (kind `chapter`, in the highlights) and the UI shows the system's teaching
text on a card. The house starts without Astorre's company (he is away south) and without the
Burgundian winter quarters; when companies open in chapter 3 his company comes back to Bruges, as
it was in 1460 (eight lances, twenty crossbows). Until the credit line opens the house spends its
cash only (the purse, and a route's buying, leave the line out), though upkeep beyond the cash
still draws on the Medici and that debt may always be repaid. Rivals and history behave as in
Classic, except that the hostile houses do not scheme against the player until agents open: the
house could not answer them before.

| System (`SystemId`) | Opens | What it covers | Orders it gates |
|---|---|---|---|
| `trade` Trade | Ch. 1, Niccolò Rising | Buying and selling, mule trains and ships, trade routes, agencies, the Bruges dyeworks (enlarging it) | (always open) |
| `works` Workshops and shipyards | Ch. 2, The Spring of the Ram | A workshop in any city with a craft; shipyards | BUILD workshop (a new one), BUILD shipyard (a new one) |
| `credit` The Medici credit line | Ch. 2 | Borrowing and repaying; spending on the line | BORROW, REPAY (unless the house is in debt) |
| `arms` Companies and condotte | Ch. 3, Race of Scorpions | Hiring, condotte, patrols, barracks | RECRUIT, TAKE_CONTRACT, PATROL, BUILD barracks |
| `banking` Banks and loans to princes | Ch. 4, Scales of Gold | Banks and lending | BUILD bank, LEND |
| `agents` Agents and missions | Ch. 5, The Unicorn Hunt | Agents, missions; the rivals start scheming | BUY_UNIT agent, MISSION |

Chapters 6 to 8 have everything at full strength. Enlarging works the house already owns is never
gated (`systemFor`), so the dyeworks can go to level 2 in the first chapter.

Story's objectives (`STORY_OBJECTIVES`, `src/sim/chapters.ts`) keep each chapter's title, regions,
reward and spirit and use only what is open by then (each objective names the systems it needs and
the harness checks they are open by its chapter). They differ from Classic's in the first two
chapters; from the third on they are Classic's, whose every system is open in Story by the chapter
that asks for it (Timbuktu in chapter 4 is reached by a train, since agents open in chapter 5):

| # | Story objectives |
|---|---|
| 1 | Bruges dyeworks to level 2; sell 80 cloth; **run a trade route once round**; net worth 6,000 |
| 2 | Reach Trebizond; sell 100 silk in Italy; **a cloth workshop in Florence**; 14,000 |
| 3 to 8 | As Classic (§6) |

Story has its own words for the first chapter (no company in it), the second's ending, and the
fifth's opening (the hostile houses start hunting the house there, not before) (`chapterText`).
While companies are shut, a war's news and the war-near alert leave out "both sides are hiring".

**Free play** opens every system and every region on day one and has no chapter objectives or
cards. The player chooses how it ends (`options.goal`): `{ kind: 'richest' }`, the richest of the
five houses by net worth on 1 January 1484 (settled on the last day), or `{ kind: 'target', worth }`,
a net worth reached (the lobby offers 250,000, 500,000 and 1,000,000, `GOAL_TARGETS`; any figure from
50,000 to 10 million is accepted): the game is won the day it is reached, chronicled once, and
plays on to 1484. Varied fortunes are on by default and can be turned off; the difficulty is chosen
as in the others. Free play's world is dearer: every house, the player's and the four rivals', pays
7.5 points of its net worth a year on top of its household (`MODE_PRESETS.free.household`, §7).
With every system open on the first day, a fortune otherwise compounded so fast that 500,000 was
a mid-game milestone (a good plan reached it about 1476 and finished near 860,000); paid by all five
houses alike, it slows every fortune and leaves the race between them about as it was (§10). Bankruptcy still ends it, the goal unmet. `objectives(s)` gives the goal as one
objective, so the panel that shows a chapter's can show it; `summarySince` reports chapter title
'Free play' and the goal; `finalReport` has no chapters and the goal with whether it was met.
`chapter.won` and `chapter.wonDay` mean "the goal was met" in free play. (A choice of home city was
considered and left out: the starting stock, the dyeworks and every scripted player are built round
Bruges.)

State: `options.mode` (`'classic' | 'story' | 'free'`), `options.goal` (null outside free play), and,
in Story only, `story: { open: SystemId[] }`, the systems open in the order they opened. A classic
save carries only the two option fields more than before.

The UI reads (all pure): `MODES`, `MODE_INFO`, `DEFAULT_MODE`, `MODE_PRESETS`, `GOAL_TARGETS`,
`SYSTEMS`/`SYSTEM` (id, name, blurb, chapter, teach, locked, orders), `SYSTEM_IDS`, `systemsOpen(s)`,
`systemOpen(s, id)`, `unlockChapter(id)`, `systemsOpenedAt(chapter)` (for the chapter card),
`systemFor(s, action)`, `lockedReason(s, action)` (also given by `refusal`), `chapterText(s, i)`,
`goalStatus(s)`, `goalText(goal)`, `placeOf(s)`, `cleanGoal(mode, goal)`, `modeOf(s)`. The create
call: `newGame(id, name, { ..., variety, mode, goal })`; the hooks' `createGame(name, seed,
difficulty, variety, { mode, goal })` and the API's POST body `{ mode, goal }` (a client that names no
mode gets classic, the game it knows).

## 7. Difficulty

| | Starting cash | Credit | Rivals' cash | Schemes | Danger | Household |
|---|---|---|---|---|---|---|
| Apprentice | 2,400 | x1.4 | x0.75 | rarer (x1.6 interval) | x0.7 | 4% of net worth a year |
| Factor | 1,800 | x1 | x1 | x1 | x1 | 6% |
| Banker | 1,300 | x0.8 | x1.35 | more often (x0.7) | x1.3 | 7% |

The household is what makes difficulty bite: it grows with the house, so it sets how fast a fortune
compounds, where the other columns mostly touch the first years. The rivals pay 6% at every level. In
free play every house pays 7.5 points more (below), so the player 11.5, 13.5 or 14.5% and the
rivals 13.5%.

Each mode's preset (`MODE_PRESETS`, `src/sim/modes.ts`) states every toggle, so a rule added later
cannot leak into a mode by omission (the harness asserts every mode names every key):

| | Varied fortunes (default) | Goal (default) | Objectives | Systems by chapter | Map by chapter | Starts with the company | Household on top (`household`, every house) | Armies (`armies`, §4a) |
|---|---|---|---|---|---|---|---|---|
| Classic | off | none | Classic's | no | yes | yes | none | off |
| Story | off | none | Story's | yes | yes | no (it comes in ch. 3) | none | on |
| Free play | on | richest | none | no | no | yes | 7.5% of net worth a year | on |

Difficulty applies the same way in every mode. Varied fortunes and free play's goal are the
player's choice; the rest is what the mode is.

## 8. Architecture

- `src/sim/`: the pure reducer. `actions.ts` (`refusal` gives the sentence every disabled button
  shows; `processAction` clones and applies), `modes.ts` (the three ways to play, §6a), `tick.ts` (one day: history, chance, drift, movement,
  routes, workshops, contracts, agents, the rivals, finance, chapters), `market.ts`, `trade.ts`,
  `map.ts` (Dijkstra over the route graph), `contracts.ts`, `history.ts`, `ai.ts`, `chapters.ts`,
  `state.ts`, `world.ts`.
- Time moves only by `ADVANCE {days}`. The client's clock sends it every quarter second with the
  whole days that have accumulated at the chosen speed, and interpolates units between days.
- Saves: orders save at once; the clock marks the save dirty and it is written every 15 seconds and
  when the page is hidden (`useGameCloud.ts`), as Fireline does. A full game's save is about 135 KB.
- `src/components/MapView.tsx`: the painted terrain (`public/terrain.svg`, §8a) with routes, cities
  and units drawn over it. Wheel or pinch zooms, drag pans; click selects, right-click orders a move
  (with a hover preview), and Send to stays as the fallback (§8a, *Controls*).
- `src/components/panels.tsx`: city (market, building, buying, hiring), unit (cargo, guards,
  warehouse transfers, trade route editor, company and agent orders), house (books by heading,
  credit, loans), condotte, chapter, rivals (with each rival's temperament under Varied fortunes).
  The trading parts of the city and unit pages are `src/components/TradePanel.tsx` (below, *Trading*).
- **Trading** (`TradePanel.tsx` over the pure reads of `src/sim/trades.ts` and the cost record in
  `ledger.ts`). The game is about trade, so an opportunity is seen and taken in two or three presses,
  and every sale says whether it paid:
  - *The market* (a city's page). "Deal from" chooses a train or ship standing there first (the
    warehouse is the other choice), with what it carries of its capacity, its room and what the house
    can spend over a bar. The lot is stepped (fewer, more) or set to Fill: as many as fit, can be paid
    for and are on the market; each Buy button names its count and its accessible name and tooltip the
    cost, and the purchase is confirmed in a line under the bar. The table is sorted by opportunity:
    each good's buy and sell price here, its stock and what the hold has of it, a "your works" tag on
    what the house's workshops make, and its best market (`marketRows`): the open city where a load
    bought here earns most a day on the road once the road's keep (and any sea passage) is paid, with
    what it pays a load over the price here and how many days off it is. Every market's price is
    public in this game (there is no stale price to show), so all of it is today's.
  - *Best loads* (`tradeIdeas`, `ideasForUnit`): for the train or ship dealt from, with room in its
    hold, the three loads that earn most a day from here (one per good, at least a ducat a day): the
    good, the city, the days, what the load costs here, fetches there and costs on the road, and the
    profit. One press ("Buy 24 and send to Calais") sends BUY and MOVE, the existing orders.
  - *Sell here.* A unit standing in a market with goods it can sell there gets a card above the table
    with what they fetch here against what they cost, where they would fetch more, and one press to
    sell it all.
  - *The hold* (a unit's page): each good aboard with what it cost a load, what it fetches where the
    unit stands (with the profit), and the best market for it after the road (or what it fetches where
    it is bound), with Sell here and Send to; an empty hold standing in a city shows the best loads.
  - *Make this a trade route.* After a run by hand, the unit's page offers the same round trip as a
    route (`routeFromSale`): buy a full hold where the goods were bought, sell them where they were sold,
    and carry back the good that pays the way home (`returnLoad`), if one does, with the loop's days and
    profit at today's prices. The route editor shows the same estimate (`routeEstimate`) for the route
    or the draft: each good bought and where it is sold, bought, sold, the road, profit a loop and a day.
  - *Did it pay.* Each sale by hand (off a route) toasts "The Bruges road sold 24 cloth in Calais for
    673 d: profit 125 d" (`useSaleNews`); a route's sales are not toasted, or a busy house would toast
    every few seconds. The Ledger tab lists the latest twelve sales with what each fetched, cost and
    made, and the idle-train alert says what the cargo fetches where it stands against what it cost.
  - *The cost record* (`ledger.basis`, `ledger.sales`): what the goods of each kind in each of the
    player's holds cost (by the ledger's route key: a unit's id or `wh:<city>`) and where they were
    bought; a load or unload carries its share across, goods with no price (made by the works, or
    aboard before the record began) count at their transfer value as the ledger's lines do, a hold that
    brigands thinned keeps the cost of what is left, and records of units gone are dropped monthly.
    The latest 30 sales are kept. Bookkeeping only: nothing the simulation decides reads it, it lives in
    the ledger (which the `IDENTITY` hashes leave out), and every rule and dice roll is as it was.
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
- The lobby (`pages/Lobby.tsx`) founds a house with a choice of three cards, a radio group: Story
  (marked Recommended and chosen by default, `DEFAULT_MODE`), Free play and Classic, named from
  `MODE_INFO` with the mode's blurb beneath. Free play shows its goal (a select: the richest house by
  1484, 250,000, 500,000 or 1,000,000, or a figure of one's own, checked against `GOAL_MIN`..`GOAL_MAX`
  with the reason shown and Begin disabled until it fits). Every mode has the difficulty and the
  "Varied fortunes" switch, which takes the mode's default when the mode is chosen (on in free play,
  off in the others) until the player sets the switch, which a later change of mode then leaves alone.
  The cards and the difficulties are radio groups with a roving tabindex: arrows, Home and End move the
  choice. All of it goes to `createGame(..., { mode, goal })`. The saves list names each
  save's mode (and free play's target): the local index records `mode` and `goal` on every write, and
  the server's list reads them from the save itself (`state->'options'`, as it already reads the name);
  a save from before modes has none and lists as Classic, which is what `migrateState` makes it.
- **Story in the game.** A control for a shut system is never offered as if it worked: the Condotte
  tab is not shown until companies open; hiring, condotte offered in a city and buying an agent are not
  shown; the House tab has no credit line or "can spend" until credit opens (the line still shows,
  Repay only, if upkeep ran up a debt); a building whose system opens with the next chapter is shown
  disabled with the engine's reason as visible text ("Banks open in chapter 4, Scales of Gold."), and
  one further off is not shown (`lockState`, `panels.tsx`). Enlarging works the house owns is never
  locked. The Chapter tab names what the next chapter opens ("Opens next chapter: ...", with its blurb)
  and what is open now; the chapter card lists the systems the new chapter opens (`systemsOpenedAt`) and
  uses `chapterText` throughout. When a system opens, a teaching card on the charter scroll
  (`components/ModeCards.tsx`) gives its name, blurb and `teach` text, announced in a polite live region,
  with "Show me" (the page and control it is about, scrolled to inside the panel and lit for a moment:
  Florence's cloth workshop, or its agency's Build button while the house has none there, the credit
  line, the company's condotte, a bank, an agent; the map pans to the city, into the part a phone's
  raised sheet leaves in sight) and "Carry on". It
  waits behind the other cards, stays mounted under them, holds the clock while up, and after Show me
  the next lesson waits five seconds so the control shown is seen. Shown once per system per save in
  this browser (`hn_taught_<id>`); a save first opened here mid-game teaches only what its current
  chapter opened.
- **Story's words follow what is open.** The Rivals tab says St Pol and Doria will not move against
  the house until agents open (and the Medici's line says when they lend), the first chapter's
  dyeworks objective says what it eats, and the lobby's lines follow the chosen mode.
- **Free play in the game.** The header's chapter plaque is the goal: the share of the target reached
  (Met once it is), or the house's place among the five for the richest goal, with the figures in its
  tooltip and accessible name. The Chapter tab is the Goal tab: the goal, its bar (`objectives`, which
  give the goal; first place before 1 January 1484 is `provisional: 'leading'`, shown as "leading" and
  not ticked, since only the last day settles it), worth against the target, the house's place, and the five houses by worth. No chapter
  cards. When a target is met a card says so, with Play on (`hn_goal_<id>`, once). The final chronicle
  gives the goal and whether it was met in place of the chapters, and "since you last played" and the
  pause screen's summary show the goal in place of a chapter.
- The Menu names the way to play, the difficulty, Varied fortunes and free play's goal. The
  introduction card follows the mode: `chapterText(s, 0)` in Story (no company: Astorre is away south)
  and Classic, `freeIntro(goal)` in free play.
- The guided first session (`src/components/GuidedTour.tsx`), offered on the introduction card
  ("Show me the trade") and from the Menu, and remembered per save (`hn_tour_<id>`: done or skipped).
  Fifteen steps on the live game: the welcome card; open Bruges on the map; buy cloth into the
  train (choosing it in "Deal from" first only where it is not already named: it is, from the start); select the train; Send to, then the dearest market within four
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
  It stays mounted under the modals (`hidden`). It is the same in all three ways to play: every step is
  in Story's first-chapter systems (trade), so a new Story house takes it unchanged; in free play the
  two chapter steps speak of the Goal tab, and the closing card's advice follows the mode. Driven in a
  browser by `scripts/tours/house-of-niccolo.cjs`.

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
  It also writes the ground under every 4-unit cell (`ground` in `map-lanes.json`: sea, land or lake,
  run-length coded by row, about 7 KB), so the map can stand a crowd's units on dry land and its ships
  on open water.
  Dusk mode recolours the same SVG through a day-to-night colour table, so there is one art file.
- **Over the terrain** (`MapView.tsx`, colours in `src/map.css` as `--map-*`): settlements that grow
  over five wealth tiers from hamlet to walled city with towers and a cathedral, a quay and boat at
  ports, faded closed cities, the player's agency, bank and workshop as banners, names on ribbons that
  avoid each other, dirt-track roads and dotted sea lanes, crossed swords or a skull and bones on a red
  seal on dangerous ones (a brown seal on merely risky ones), a green haze for plague.
- **Units** (`UnitArt` in `MapView.tsx`) are drawn in the towns' hand: the thin warm ink line, flat
  shade on the right and underneath, a pale highlight on the left, a soft shadow on the ground or on the
  water. Ships are drawn at about seven tenths of the trains' size (`SHIP_SCALE`), so a cog no longer
  stands taller than a walled town, and units stop shrinking at a sprite scale of 0.7
  (`UNIT_MIN_SCALE`) where the towns go on to 0.4; zoomed out, each silhouette stands on a disc of its
  house's colour, so whose it is can still be told. Units standing in a town are laid out round it as
  a crowd (below). Town names are drawn over every unit. A cog (round hull, stern and fore castles, one square sail and a masthead pennant, rigging, a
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
- **Crowds** (`layoutCrowds` in `MapView.tsx`). A busy town late in the game (Bruges, Venice, Milan)
  can have a dozen units of five houses standing in it; drawn on fixed fans round it they piled on each
  other, on the houses and on the name, and could not be picked. Now:
  - *A few show, the rest fold.* Each town draws at most five units round it (eight from a sprite
    scale of 1.9, zoomed in), and zoomed out far enough that a rival's unit would be a silhouette on a
    disc, none of the rivals'. A single unit more than the cap shows rather than fold. The player's
    units and the selected unit always show: the guided tour rings and clicks them on the map by
    `hn-unit-<id>`, and the screen pans to them. The rest fold into one stack per town: a
    small parchment badge (`--map-stack-*`) with a pip in each house's colour and a count ("+4" beside
    shown units, "4" when none show), laid out first so it sits nearest the town. A click, a tap, Enter
    or Space opens its list (`.hn-stack-list`, an HTML card over the map beside the badge, a dialog):
    everyone in the town, the drawn and the folded alike, each with its name, kind, house and hold
    (goods carried, "hold empty", or a company's strength); picking one selects it, which draws it.
    Escape returns focus to the badge (and is kept from the pause screen); a click elsewhere closes
    it. The badge is a `role="button"` with an accessible name that counts the folded units by house;
    on a touch screen its hit area is 40 pixels square, under the units so it never takes their taps.
    While choosing where to send a unit the badge stands for its town, as a unit standing there does,
    and a right-click on it sends the selected unit there.
  - *No overlaps.* Each shown unit takes the nearest free slot on 16 rings of 24 directions round the
    town, in screen pixels so the spacing holds at every zoom, the sides and above preferred (the name
    goes below). A slot is free when the unit's feet (a ship's waterline) are on its own ground at its
    middle and both ends, from the build's ground map, so no train stands in a harbour and no ship on
    the bank of a narrow one such as London's, and its drawn box (`ART_BOX` by kind, times its size)
    touches no other unit or stack, no town's houses or click ring, no town's gates (where each road
    and lane leaves it) and no name's place. Names are placed twice (`placeNames`): once without the
    view, for the crowds to keep clear of, and once for the screen, round the crowds. A player's unit
    that finds no free slot takes the nearest one on its ground; a rival's folds. A town where a unit
    that should show finds no room is laid out again with its stack first.
  - *Roads.* A unit on the road is drawn from the edge of one town to the edge of the next (`drawnT`:
    the town's drawn radius and half a unit, at most 0.36 of the lane each end), not from centre to
    centre, so departures no longer pile on the houses; the selected unit's way ahead starts where it
    is drawn. Each keeps 3 pixels to its own right, so two passing do not merge, and units on one road
    within 22 sprite units of each other are spread 7 across it and 12 along it, stably by id and never
    back over a town, so a convoy reads as several units.
  - *Cost.* The crowd is laid out only when who stands where, the zoom or the selection changes (about
    0.8ms for the busiest test save on a desktop core), never per frame; the convoy pass per frame is a
    sort of the units on each road. Rivals' stacks out of view are not drawn, as their units are not.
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
- **Controls** (RTS-style, `MapView.tsx` and `GameScreen.tsx`; the list the player sees is
  `components/Shortcuts.tsx`). *Mouse:* a click selects a unit, a town, or a town's stack (its list's
  rows select the unit). With one of the house's units selected, a right-click on a town sends it there
  at once through the sim's own `MOVE`; a right-click on a unit standing in a town (anyone's: a rival
  company to march on, a ship to sail to) stands for that town; on the town the unit already stands in,
  the town's page opens instead (its market and warehouse, the obvious thing to do there); on a unit on
  the road or on open ground it says, beside the pointer, to right-click a town. There is no attack
  order in the sim, so a company is sent to a rival's town, not at the rival. While one of yours is
  selected the mouse over a town (or its name, stack or a unit in it) previews the order: a dashed line
  along the roads it would take (`--map-preview`, over a dark edge) and a tag over the town with the
  days ("Calais · 3 days", the rest of a leg under way included), and a crosshair; where the sim would
  refuse (`refusal`: a town not yet open, no way by land or sea, already there), the tag gives the
  sim's sentence with a red edge (`--map-preview-no`) and the cursor is not-allowed. An order that goes
  rings the town (the long press's ring, now for every way of ordering) and is announced politely
  ("The Bruges road sets out for Calais, 3 days."); one refused shows the sim's reason in a toast beside
  the pointer (`.hn-toast.is-near`), never a silent no. Shift+right-click waypoints are not offered: the
  sim's `MOVE` has one destination (multi-stop is the trade route, in its editor). *Touch:* tapping one
  of the house's units arms it: a bar over the map says "Tap a city to send *X* there" with Cancel, and
  the next tap on a town sends it (another of your units is selected instead; open ground cancels);
  the long press still works; Send to on the unit's page stays for screen readers and the guided tour,
  which does not arm on a tap so its Send to step teaches as written. *Keyboard* (never while typing in
  a field, never with Ctrl, Cmd or Alt, and with a card or the Menu up only that card's Escape): P or
  Space pause and resume at the last speed; 1 to 5 the speeds, + and − one faster or slower; . and ,
  the next or previous of the house's units, selected and brought to the middle (Tab is left to focus
  moving: taking it would trap keyboard users); C or Home bring the selection (or the home agency) to
  the middle; arrows (only when the focus is the page or the map, so a select's or the worth chart's
  arrows stay theirs) and W A S D pan; E and Q (or ] and [) zoom; I, B, K, G, R, N, L open Selected,
  House (the books), Condotte (once open), Chapter or Goal, Rivals, News and Ledger; M the Menu; F full
  screen; ? or H the shortcuts sheet (a charter like the other cards: a dialog that takes the focus,
  Escape or Close, the clock held while it is up; also from the Menu's Controls, returning to the Menu).
  Escape steps back one thing at a time: stop choosing where to send, close a town's list, deselect,
  then open the Menu. The speed buttons, tabs and Menu carry their keys in `title` and
  `aria-keyshortcuts`, and from 1700 pixels wide with a mouse the speed buttons show their number.
- **Full screen** (the Fullscreen API on the game screen's root, `.hn-screen`): a button by the Menu
  ("Full screen" / "Leave full screen", `aria-pressed`), the F key, and the Menu's Controls. It is not
  rendered where `document.fullscreenEnabled` is false (an iPhone's Safari), rather than shown dead.
  The state follows `fullscreenchange`, so leaving by the browser's own Escape un-presses the button,
  and an Escape arriving just after leaving is ignored so it does not also deselect or open the Menu.
  In full screen the portal's bar is hidden and the map takes the room (its size, view and culling
  follow its ResizeObserver); the guided tour's card, otherwise portalled into `<body>`, is portalled
  into the full-screen element, which is all the browser draws. To fit the button the header sheds a
  little sooner: the Menu's word below 1480 pixels, and between 901 and 1040 the date in its short form
  with closer gaps; nothing scrolls sideways at any width.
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
  accessible name, so the header never clips late-game numbers. On a phone the chapter (or free play's
  goal) leads the sideways strip, so it is never off the screen's edge behind the Menu button.
- **Alerts include a stopped workshop**: one of the house's with too little of an input in its
  warehouse for a day's work warns and names what it lacks ("Your dyeworks at Bruges has stopped: it
  needs wool in the warehouse there."), in every mode (alerts are read from the state, not kept in it).
- **Objective tips** (`components/InfoTip.tsx`, words in `src/sim/chapters.ts` and `modes.ts`). Every
  objective of every chapter, in Classic and Story, and free play's goal, has a small "i" button
  beside its line. Its tip says in a sentence or two what the objective means and how it is done:
  which panel and button, which city, and what it needs first (what a workshop eats, that every
  other building needs an agency, where a condotta is taken, how a loan to a prince is made and
  repaid, what raises standing, what strength is made of). The words sit beside each objective's
  definition (`ObjDef.tip`, passed through `objectives()`), are static and are not state, so no
  save or replay changes; each claim was checked against `src/sim/` and the panels' own labels, and
  Story's first chapters have tips of their own that name nothing not yet open (no Medici line in the
  first chapter). Story's line of advice under the first chapter's dyeworks stays as it was. The
  button opens its tip on hover, on keyboard focus and on a tap or click, which pins it; a second
  press, a press anywhere else, Escape (kept from the pause screen) or tabbing away closes it, and
  only one is open at a time. It is a `kit-btn` (40-pixel target on phones, drawn no larger), with
  `aria-expanded`, `aria-controls` and `aria-describedby` on the bubble, which is always in the page
  and hidden while shut. The bubble lies in the flow under the objective's line at the objective's
  width, so it cannot clip on a 375-pixel screen, scroll the page sideways or cover another
  objective's button (an overlay did, in the first build); a hover peek never replaces a pinned tip,
  and a press on another tip's button switches there on its click, so nothing moves under the
  pointer between press and release. The pointer can cross from the button to the bubble (a peek
  closes 200ms after it leaves both). Nothing animates. The pattern would suit the shared UI kit
  (`shared/portal/client/Kit.tsx`) if another game wants it; it stays in this package for now.

## 9. Testing

`npm run drive:house` (`scripts/drive.ts`): a source scan of `src/sim/` for clocks and dice; 34
refused actions checked to return the same object, and legal ones to return a new one without
mutating the input; four whole games on Factor played by the scripted player (`scripts/bot.ts`) with
invariants every ten days (no NaN, positions, holds within capacity, stocks, contracts and companies
in agreement, standing and favour in range, the save under 512 KB), each required to win every
chapter and end by time in 1484; an Apprentice and a Banker game to the end; byte-identical replay,
and a save reloaded mid-game carrying on identically; one day at a time equal to ten at a time; junk
saves; every city reachable once the map is open; the trade reads (`trades.ts`: pure on a
deep-frozen state, an idea's cost equal to the buy it makes, a run by hand sold against what it cost
and turned into a route that can be set) and the cost record (transfers, a robbed hold, the cap). The modes (§6a): every mode's preset states every
toggle; every locked order in Story is refused, the same object returned, with its chapter named,
and opens (with its chronicle entry) at its chapter and stays open; Story's objectives each need
only what is open by then; three whole Story games played by the scripted player wrapped for Story
(`scripts/bot-modes.ts`: a workshop in Florence, a train to Timbuktu, the dyeworks fed from a thin
purse before credit, a worn-down company walked to recruits) win all eight chapters with
no scheme before agents; a whole Free play game for each goal to 1484 (the player shown the chapter
its year would be), with every region and system open from day one and no chapter card; replay,
a JSON round trip and one day equal to ten for Story and Free play; a pre-mode save migrating to
classic and playing on identically. The armies (§4a): off in Classic, where `STANCE` and `ESCORT`
are refused and no whole game carries a battle, captain or stance; every refusal of the two orders
returns the same object and each legal one changes the state without touching its input; captains
for every company, Astorre's return in Story; campaigns fought as battles whose progress, records and
reports agree; a defensive company against a hopeless enemy declines three times and the contract
ends with its men kept, an aggressive one is cut to pieces; the swift bonus; clashes and sorties;
escorted trains under brigands, an escort left without its train, patrols' hunts quietening a road
for 90 days; replay and a JSON round trip with stance and escort orders; a whole Story game's battles
well formed (every report checked: ids, order, sides, odds, losses, plunder, place, its chronicle
link). About 14.7 million assertions in about 6 minutes on this
machine; `npm run check` runs `--quick` (two Factor games, Banker only, and Story to every system
open with Free play five years per goal).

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
`--bot`, `--difficulty`, `--mode classic|story|free` (comma lists or `all`; default classic, each
player wrapped for the mode by `scripts/bot-modes.ts`), `--goal richest|N` (free play's; for free play
it reports how often the goal was met and when, the final place, and from the same games how often
and when each of the lobby's targets was first reached at the end of a turn: a target goal changes
nothing before it is met, so one run to the richest goal measures all three), `--quick` (12 seeds), `--jobs`,
`--prefix`, `--json FILE`. A game takes about 15 seconds; 150 seeds for all three players on one difficulty is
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
and sells at the other, and the ledger's profit for the train. Houses are founded in the lobby's default, Story; the full
matrix adds Classic (desktop, clean dice) and Free play (a phone, and from the Menu), each checked to
be in its mode, free play's to speak of its goal rather than chapters. The pinned seeds give the same
first road in all three modes. `--quick` (CI) runs desktop light and the phone, in Story.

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
- **Balance of Story and Free play: measured against the same scripted players (2026-12-10).**
  150 seeds a player, mode and difficulty (`npm run ladder:house -- --mode story|free`), each
  player wrapped for the mode by `scripts/bot-modes.ts`. 3,150 games, none bankrupt.

  *Story* (median year each chapter fell, and the year all eight were won; every game won):

  | Player, difficulty | Ch. 1 | Ch. 2 | Ch. 3 | Ch. 4 | Ch. 5 | Ch. 6 | Ch. 7 | All eight | Final worth |
  |---|---|---|---|---|---|---|---|---|---|
  | default, Factor | 1460.4 | 1462.7 | 1463.5 | 1464.1 | 1466.9 | 1470.1 | 1473.2 | 1479.7 | 829k |
  | banker, Apprentice | 1460.1 | 1460.8 | 1461.6 | 1462.8 | 1465.9 | 1469.0 | 1470.1 | 1473.2 | 1.33M |
  | banker, Factor | 1460.2 | 1460.8 | 1461.6 | 1462.5 | 1465.6 | 1470.0 | 1470.9 | 1474.9 | 1.02M |
  | banker, Banker | 1460.2 | 1460.9 | 1461.7 | 1462.4 | 1465.6 | 1471.0 | 1471.9 | 1477.2 | 830k |
  | captain, Apprentice | 1460.2 | 1460.8 | 1461.6 | 1462.0 | 1463.2 | 1466.2 | 1468.8 | 1473.8 | 1.25M |
  | captain, Factor | 1460.2 | 1460.8 | 1461.6 | 1462.1 | 1463.4 | 1466.8 | 1470.1 | 1476.7 | 947k |
  | captain, Banker | 1460.2 | 1460.9 | 1461.6 | 1462.1 | 1463.6 | 1467.2 | 1471.3 | 1479.2 | 796k |

  Story finishes where Classic does (Factor: default 1479.7 against 1479.4, banker 1474.9 against
  1474.8, captain 1476.7 against 1477.0): its first two chapters are quicker, not slower, because the
  dyeworks, a route and works in Florence ask less than a condotta and an agency, and from the third
  chapter it is Classic. The first chapter falls in 50 to 150 days (at most 260 in 1,050 games, a captain
  whose only train brigands took with everything aboard), held up by the dyeworks' enlargement: 2,800 against a start of 1,800 with no credit, which the plans earn
  by trade in 50 to 150 days, two or three minutes of the clock at Normal. The second chapter's medians
  are 1460.8 to 1462.7 (silk for Italy holds it), the third is held by the Cypriot condotta (Astorre's
  company is back only in that chapter), and no chapter stalled. The default player's Medici are
  level with it (ahead in 53% of games, as in Classic); on Banker the Medici out-worth the banker in
  85% of games and the captain in 91%. Nothing was changed in Story's rules. Two holes in the scripted
  players' play of Story were fixed in the wrapper (`scripts/bot-modes.ts`): with no credit they fed
  the dyeworks only with 1,500 in hand, so a house that spent down to a few hundred enlarging it sat
  with the works idle (one default game in 150 took five years over chapter 1, a captain on Banker a
  year and a half); and Astorre's company, back small in chapter 3, could be worn down below every
  offer at Kouklia, where nothing is for hire, and stay there (one default game never finished chapter
  3). The wrapper now feeds the dyeworks a small batch and walks such a company to a city that hires
  lances. Neither is a trap for a person, who can buy a single bale or march the company.

  *Free play* (one run to the richest goal measures the target goals too, §9; met rate, and the median
  year it was met):

  | Player, difficulty | Richest | 250,000 | 500,000 | 1,000,000 | Final worth | The Medici |
  |---|---|---|---|---|---|---|
  | default, Factor | 40% | 100% (1474.8) | 31% (1483.1) | 0% | 478k | 485k |
  | banker, Apprentice | 100% | 100% (1470.2) | 100% (1476.8) | 0% | 679k | 448k |
  | banker, Factor | 81% | 100% (1471.6) | 91% (1478.7) | 0% | 548k | 484k |
  | banker, Banker | 10% | 100% (1473.0) | 25% (1479.8) | 0% | 451k | 513k |
  | captain, Apprentice | 100% | 100% (1470.1) | 100% (1478.7) | 0% | 648k | 321k |
  | captain, Factor | 100% | 100% (1471.2) | 79% (1482.2) | 0% | 525k | 353k |
  | captain, Banker | 90% | 100% (1473.1) | 5% (1482.4) | 0% | 443k | 373k |

  The first measurement, before free play's dearer world, found 500,000 met in every game by every
  plan (the banker about 1475.7, finishing at 864,000; the default player 1478.7) and a million in 3%
  of the banker's: 500,000 was a mid-game milestone. Free play now charges every house 7.5 points more
  household (`MODE_PRESETS.free.household`, §7), found by probes at 2.5, 6 and 9 points; final worths
  fell by about a third for the player and the rivals alike, and the race for richest stayed about where
  it was (the banker 79% before, 81% after; the default player 29% and 40%). The captain wins the
  richest goal so easily because its companies keep beating the Medici's (they finish at 320,000 to
  375,000 against it, 450,000 to 515,000 against the other plans). A run with the 500,000 goal itself
  (banker, Factor, 150 seeds) met it in 91% of games (median 1478.7), exactly
  the games the richest run read as reaching it (150 of 150 agree).
  Still open: a million is out of every scripted plan's reach (0% in 1,050 games), so it is a goal for a
  human who plays better than they do; and the scripted players' fortunes spread narrowly (the
  quartiles are within 5% of the median), so a target's met rate swings from nothing to everything
  over a small change in the economy, where a human's will not.
- **Balance of the armies in Story (2026-12-10).** The armies rules (§4a) were calibrated so a
  contract's expected progress, losses and veterancy match the old daily skirmish, then measured with
  the ladder: 150 seeds a player, Story, Factor (`npm run ladder:house -- --mode story --difficulty
  factor`). 450 games, every one won, none bankrupt:

  | Player | All eight won (median) | Before the armies | Ch. 3 (the Cypriot condotta) | Ch. 7 (company of 400) | Final worth | Before |
  |---|---|---|---|---|---|---|
  | default | 1478.9 | 1479.7 | 1463.5 | 1472.9 | 872k | 829k |
  | banker | 1474.8 | 1474.9 | 1461.6 | 1470.9 | 1.02M | 1.02M |
  | captain | 1475.8 | 1476.7 | 1461.6 | 1469.5 | 1.02M | 947k |

  Every chapter is still won by every plan, and no chapter's median moved by more than a year. The
  plans that soldier finish a little sooner and richer (the captain about a year and 70,000 ducats,
  the default player 40,000), from plunder and the swift bonus; the banker, which soldiers only where
  a chapter asks, is unchanged. The Medici finish about 830,000 as before, and the default player is
  ahead of them in 72% of games (53% before). The scripted players never set a stance or escort a train
  (the captain's patrols do hunt, as they patrol already), so these figures are about the floor of
  what the new rules give a player who uses them; the scripts were not changed.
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
- **2026-12-10.** Three ways to play on one engine (§6a, §7, §9): `options.mode` and `options.goal`
  beside `options.variety`, `src/sim/modes.ts`, and Story's `story.open`. Classic is the game as it
  was, its `IDENTITY` hashes unmoved, and every older save migrates to it. Story opens trade, then
  works and credit, companies, banks and agents across the first five chapters, refuses a shut
  system's orders with the chapter that opens it, brings Astorre's company back in chapter 3, keeps
  the rivals' schemes until agents open, and has its own first two chapters' objectives (a trade
  route once round for the condotta; a workshop in Florence for the agency). Free play opens the map
  and every system on day one, has no chapters, and ends by the richest house or a chosen net worth.
  The scripted players are wrapped for each mode (`scripts/bot-modes.ts`) rather than changed, so
  Classic's games are as they were; the ladder takes `--mode` and `--goal`. First measurements (two
  seeds each, Factor, not a balance claim): the default player wins Story by 1479 and the banker by
  1475, as in Classic; free play to 500,000 is met about 1475 to 1477 by both, and the richest goal
  is a close race with the Medici. The UI (lobby choice, unlock cards, locked buttons' reasons, free
  play's goal in the header and reports) is built on this next.
- **2026-12-10.** The screens for the three ways to play (§8): the lobby's three cards with Story
  first and free play's goal; Story's locked controls (hidden, or disabled with the engine's reason
  when they open next chapter), the Condotte tab and the credit line kept back until they open, the
  "opens next chapter" note, and a teaching card with Show me for each system as it opens; free play's
  goal in the header, the Goal tab, a card when a target is met, and the goal in the final chronicle;
  the mode in the Menu and in the saves list (the server's list reads it from each save; `npm run
  test:api` covers it). The guided tour runs in all three, and its driver founds a Story house by
  default, with Classic and Free play runs in the full matrix. Checked in Chromium at 1440, 1280 and
  375 (touch), light and dark: a Story house into chapters 2 and 3 from scripted saves (the teaching
  cards, Show me, Astorre's return and the Condotte tab), a free play house to a 50,000 target met on
  the clock, and the final chronicle of a free play game. Nothing in `src/sim/` changed.
- **2026-12-10.** Review fixes for the three ways to play. A workshop of the house's that has run out
  of an input now raises a warning naming what it needs (the Bruges dyeworks ran dry about day 15 and
  nothing said so, stalling Story's first objective, which now also says what the dyeworks eats).
  Free play's richest goal reads "leading", not met, until 1 January 1484 settles it; the final
  chronicle gives "814,714 d; richest rival 717,650 d". Story's words follow what is open: the Rivals
  tab before agents (and the Medici's line before credit), war news and the war-near alert without
  hiring while companies are shut (Story only, so Classic's chronicle and its `IDENTITY` hashes are
  unchanged), the fifth chapter's opening; the lobby's lines follow the mode, its Varied fortunes
  switch keeps the player's own setting across modes, and both of its radio groups take the arrow
  keys. Florence's workshop is the cloth workshop everywhere. Show me for workshops rings the agency's
  Build button while the house has no agency there, and pans the map to the city above a phone's
  raised sheet. On phones the chapter or goal plaque leads the header strip. The map: ships drawn
  smaller, units held at a larger least size when zoomed out with a disc of the house's colour under
  each, docked ships out along their port's sea lanes, town names over the units. Very fast in a
  late game on a four-times-throttled CPU (dev server, interleaved runs, on a machine shared with a
  ladder run, so noisy): default view about 22 frames a second before and after; zoomed right out
  about 15 before and 13 after.
- **2026-12-10.** The modes' balance (§6a, §7, §9, §10), measured with the ladder at 150 seeds a
  player, mode and difficulty (3,150 games, none bankrupt). Story needed no rule change: every plan
  wins all eight chapters, finishing where Classic does (Factor 1474.9 to 1479.7), with chapters 1 and 2
  at medians 1460.1 to 1460.4 and 1460.8 to 1462.7; the dyeworks' enlargement (2,800 against 1,800 cash
  and no credit) is earned by trade in 50 to 150 days. The scripted players' Story wrapper was fixed
  where it played Story badly (a dyeworks left idle on a thin purse, a worn-down company stranded on
  Cyprus). Free play reached 500,000 in every game by every plan, about 1476, so free play now charges
  every house 7.5 points more household (`MODE_PRESETS` gains `household`, zero in Classic and Story;
  `ai.ts` and `tick.ts` add it only when it is not zero, so Classic's `IDENTITY` hashes did not move):
  500,000 is met by the banker in 91% of games on Factor and the captain in 79%, 250,000 in all, a
  million in none, and the richest goal by the banker in 81% (10% on Banker). The ladder now records
  when a free play game first reached each of the lobby's targets.
- **2026-12-10.** Crowds on the map (§8a, *Crowds*). Late in a game a busy town drew a dozen units on
  fixed fans over each other, the houses and the name. Now each town shows at most five (eight zoomed
  in, none of the rivals' zoomed right out), the player's and the selected unit always, on collision-free
  rings on their own ground (land units on land, ships on water, from a new `ground` mask in
  `map-lanes.json` that replaces the `landward` table; `terrain.svg` is byte-identical), clear of the
  names, the houses and the gates; the rest fold into a stack badge whose list (a dialog, keyboard and
  screen reader, 40-pixel targets on phones) selects any of them. Road units are drawn edge to edge and
  spread across and along a shared road. Measured with Playwright on a late Classic game built by the
  scripted players (the busiest day after 1474, extra units stood in Milan, Bruges, Venice, Genoa and
  London), counting pairs of unit boxes that overlap by more than a fifth round those five towns:
  1440x900 default 99 before, 39 after (unit on unit in a town 26 to 0), zoomed in 72 to 35, out 179 to
  48; 375x812 default 160 to 44, in 99 to 37, out 934 to 240 (the whole of Europe on a phone; in towns
  263 to 0). What is left is units passing on the roads and sea lanes. Units drawn on a town's houses:
  12 to 5. The unchanged save: 49 to 33 at 1440 default, 292 to 230 on a phone zoomed out. Very fast on
  a four-times-throttled CPU, built bundles, six interleaved runs each: default view 48.3 frames a
  second before and 48.4 after, zoomed out 46.8 and 46.9. Nothing in `src/sim/` changed.
- **2026-12-10.** Tips on the objectives (§8a, *Objective tips*). Every objective in Classic and Story
  (all 32 lines of each) and free play's goal now has an "i" button whose tip explains what it asks
  and how to do it, checked against the simulation and the panels' labels. `ObjDef` gains an optional
  `tip`, passed through `objectives()` as `Objective.tip`; free play's come from `GOAL_TIPS` in
  `modes.ts`. Static words, not state: the harness's `IDENTITY` hashes did not move. Story's first two
  chapters have tips of their own (no Medici line in the first; Florence's cloth workshop in the
  second); from the third on Story shares Classic's, each of which names only what that chapter has
  open. The control opens on hover, focus and tap, closes on Escape, a press elsewhere or a second
  press, one at a time, with its bubble in the flow under the line. Checked with Playwright at 375 and
  1440 in light and dark (hover, the pointer crossing into the bubble, click to pin, switching between
  tips, Escape not opening the pause screen, keyboard focus, tap and tap outside, 40-pixel targets, no
  sideways scroll), and with the UI check's audit run with a tip open in all three modes at both widths
  and both themes. Nothing in `src/sim/` changed but the words.
- **2026-12-10.** Trading made to flow (§8, *Trading*). The owner: "trading doesn't also flow easily or make
  sense, given that the whole point of the game". An audit as a new player on a fresh Story house
  found that nothing said where a good fetched more (each of 39 cities had to be opened and its price
  remembered), "Deal from" started on the warehouse, so a first Buy went into the warehouse and not the
  train, the Buy button gave neither its count nor its cost, no sale said whether it paid (the Ledger
  showed the train's running total, keep and all), arrival said only "has reached Calais", and a route
  took eleven presses in an editor of selects. The shortest run from an opened game to a set route,
  knowing the answer beforehand (Calais), was 25 presses (open the market, compare one city, choose the
  train, buy ten, select the train, Send to, the city, the clock, the alert, open the market, sell, the
  Ledger, back, the train, then eleven for the route) and bought ten loads, not a full hold. Now it is
  six (the city, "Buy 24 and send to Calais", the clock, the arrival alert, "Sell 24 here", "Make this a
  trade route"), with the profit toasted at the sale and the route carrying wool home as well (about
  116 d a loop against 27 for cloth alone). New pure reads in `src/sim/trades.ts`; the cost of each
  hold and the latest sales in the ledger (`basis`, `sales`), written beside each player deal and
  transfer; no rule changed and the `IDENTITY` hashes did not move. The harness gains a section on
  the reads and the cost record (purity on a frozen state, the idea's cost equal to the buy's, a run's
  sale set against its cost, transfers, a robbed hold, the cap). The guided tour is unchanged: it
  already accepts "Deal from" naming the train, which it now does from the start.
- **2026-12-10.** RTS controls and full screen (§8a, *Controls* and *Full screen*), from the owner's
  "there need to be keyboard shortcuts like P" and "click then Send doesn't make sense in an RTS: click
  and right-click". Right-click already sent a unit but gave no sign of it; now a hover previews the
  road and days (or the sim's refusal), an order rings the town and is announced, a refusal is said
  beside the pointer, a right-click on a unit in a town stands for the town and on the unit's own town
  opens it, and on a phone a tap on one of your units then a tap on a town sends it (a bar with Cancel).
  Every order still goes through `MOVE` and `refusal`; nothing in `src/sim/` changed and `IDENTITY` did
  not move. Keyboard shortcuts with a sheet (? or H, and the Menu), and full screen (F, a header button,
  the Menu). Checked in Chromium by a throwaway Playwright script (89 checks: a train selected by a
  click and sent by a right-click to Calais and found bound there in the save, a refusal for a closed
  town with its reason beside it and the save untouched, every shortcut, a field's typing triggering
  none, Escape's steps, full screen in and out by key, button and the browser, the map growing to fill
  it with no sideways scroll, and the phone's tap-tap flow at 375); the guided tour runs unchanged.

- **2026-12-10.** Armies (§4a, §7, §9, §10), after the owner's "Armies should be more fun". A new
  preset key, `armies` (off in Classic, on in Story and Free play), and `src/sim/armies.ts`: campaigns
  fought as reported battles (`GameState.battles`, a chronicle link, a mark on the map for four days,
  a report card over the map and a strip in the News); a stance per company (`STANCE`: aggressive,
  steady, defensive) setting strength, walls, losses, plunder and when the captain declines a battle,
  three declined in a row ending the contract; a named captain with a trait, a rank in chevrons from
  veterancy, and a record; sorties against garrisons; escorts for mule trains (`ESCORT`) that fight the
  brigands in the drovers' place; patrols that hunt the worst band on their roads for a bounty and a
  quieter road for 90 days; condotte shown as mission cards with a pennant on the map, and two fifths
  more bonus for a campaign won by its `swiftBy` day. The rivals' companies, under armies only, are
  named for their houses (the old name came from the first word of the house's name: "St's company",
  "The's company"; Classic keeps it, as its hashes include it). One ordering change in the day, under
  armies only: the escorts are synced after the routes run, so a train that sets out today takes its
  company with it (the harness caught a company a day behind its train). Classic's `IDENTITY` hashes
  did not move. The harness gains five armies sections (14.68 million assertions in all). New UI files:
  `ArmyPanel.tsx`, `BattleReport.tsx`, `ArmyMapLayer.tsx`; small edits to the map, the panels, the
  News and the game screen; new colour tokens in both modes. Left for later: buying upgrades for a
  company in cities (pikes, better crossbows), and teaching the scripted players stances and escorts.
- **2026-12-21.** Online, step 1: a free-play game can seat people in rival houses (`people`). The
  computer stands aside for them, an order for their house is applied through a swap with 'player'
  (`src/sim/online.ts`), their favour, loans and battles are their own (`personal`), and the money rules
  (debt, credit line, household, interest, ruin, loans) apply to each. The faithful game's `IDENTITY`
  hashes are unchanged. See `multiplayer-scope.md` §9, phase 6 step 1.
- **2026-12-21.** Online, step 2: each person keeps their own relations with every house (regard, spies;
  `personal.rel`), the agents' missions use the sender's, and a rival's scheme in a game with people
  falls on one of them by the dice and runs in their view (`src/sim/seat.ts`), never touching the
  player's records. `IDENTITY` unchanged. See `multiplayer-scope.md` §9, phase 6 step 2.
- **2026-12-21.** Online, step 3: the shared day clock. Orders are stamped with the day they take
  effect and applied in one order by every browser (`src/sim/lockstep.ts`); nobody's order moves the
  clock. The relay runs it at the House's pace, the slowest pace any player asks for, with three pauses of
  up to a minute each. See `multiplayer-scope.md` §9, phase 6 step 3.
- **2026-12-21.** Online, step 4: on the portal. The server keeps a small record of a game between two to
  four people (`src/sim/onlineMatch.ts`) and hands out tickets to the relay at the House's pace; every
  browser opens the same free-play game from it. At the first day of 1484 the person's house worth the
  most has won. See `multiplayer-scope.md` §9, phase 6 step 4.
- **2026-12-21.** Online, step 5: save points. The portal keeps a game's state once every player still in
  has sent the same fingerprint for it (checked with the game's own `stateHash`), and a fresh relay room
  starts from it, so a game can be played over several sittings. See `multiplayer-scope.md` §9, phase 6
  step 5.
- **2026-12-21.** Online, step 6: each person keeps their own accounts book (`ledgerOf`), written by the
  same rules as the player's, and reads their own alerts through their view. `IDENTITY` unchanged. See
  `multiplayer-scope.md` §9, phase 6 step 6.
- **2026-12-21.** Online, step 7 (decided with the owner): online, the player's ruin breaks up only the
  player's house and the others play on; against the computer it still ends the game. `IDENTITY`
  unchanged.
- **2026-12-21.** Online, step 8: the screens. Online fortunes in the lobby (open a table of two to four,
  join by code, reopen); `/online/:id` (`src/pages/OnlineHouse.tsx`) runs the ordinary game screen from the
  seat's own view (`GameScreen`'s `online` prop): orders go to the relay through `src/online/houseLink.ts`,
  the speed buttons ask the shared clock for a pace (Slow, Normal, Fast two days a second, Very fast four,
  the relay's limit) or a pause, cards never stop it, the Menu offers pauses left and leaving the table,
  the Goal tab shows the table's rule and standings, a bar above the map shows the table, orders on their
  way and the connection. Save points every 28 days. **Found and fixed:** a game whose keys come back in
  Postgres's order plays differently from the next day (the rules walk object keys); every browser now puts
  its game into one order at each save point (`canonical`, `lockstep.ts`). Faithful game unchanged.
- **2026-12-21.** Online: leaving the table (`leaveTable`). A rival house a person leaves goes back to the
  computer; the player's house takes no more orders and its routes run on; neither can win. Travels as an
  order through lockstep (`LEAVE_TABLE`), never through the reducer. `IDENTITY` unchanged.
- **2026-12-22.** Online: close-out (the owner's rule). Someone away five minutes while the others wait is
  closed out by the relay, which gives their `LEAVE_TABLE` for them, so their house is handed on as if they
  had left. The table plays on. See `multiplayer-scope.md`.
