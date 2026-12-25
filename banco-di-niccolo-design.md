# BANCO DI NICCOLO
## Game design and build specification
### Personal project. Private use only. Never to be distributed, published, hosted publicly, or sold.

---

## 0. INSTRUCTIONS TO CLAUDE CODE

You are building a single-player strategy game adapting Dorothy Dunnett's House of Niccolo series (8 novels, 1460 to 1483). This is a private, non-commercial project for the owner's personal use. Character names, plot events, and story structure from the novels are used deliberately and knowingly.

Before writing any new code:

1. Audit the existing Thrash Margin codebase. Produce a report identifying:
   - The game loop / tick system and whether it is decoupled from Thrash Margin rules
   - The map representation (is it a node graph, grid, or region system)
   - The AI opponent framework and how decisions are evaluated
   - Save/load, settings, and UI shell code
   - Anything hard-coded to territory-control mechanics
2. Classify every module as REUSE (theme-agnostic), ADAPT (needs generalisation), or IGNORE (territory-specific).
3. If the simulation core and content are entangled, do not force reuse. Build this game as a sibling app in the same repo (monorepo layout below) sharing only the genuinely clean modules. Tell the owner which situation you found.

Proposed repo layout:

```
/packages
  /engine          shared: clock, event bus, save system, RNG, node-graph map, pathfinding
  /ui-kit          shared: panels, tables, tooltips, map renderer shell
  /thrash-margin   existing game
  /niccolo         this game
    /src
      /sim         economy, credit, information, characters
      /content     data files: cities, goods, characters, events, chapters
      /scenes      UI screens
```

Build in the same language and framework as Thrash Margin. If Thrash Margin is web-based (TypeScript/React or similar), stay there. All content lives in data files (JSON), never in code, so the owner can edit story events without touching logic.

Work through the build phases in Section 12 in order. Each phase must end with a playable state.

---

## 1. GAME OVERVIEW

Title: Banco di Niccolo
Genre: Single-player trading, banking and intelligence strategy with a scripted narrative campaign
Structure: 8 chapters, one per novel, playing 1460 to 1483
Player role: Nicholas (Claes vander Poele, later Nicholas de Fleury), from dyeworks apprentice in Bruges to head of an international bank
Session shape: Turn-based. One turn = one week. Roughly 40 to 80 turns per chapter.

Design pillars:

1. Money is mostly paper. Wealth lives in bills of exchange, loans, cargoes in transit and standing contracts, not in a gold counter. Cash-on-hand is a small, dangerous number.
2. Information is a commodity. Every fact has an age, a source and a reliability. The player who knows first, acts first.
3. Victories cost more than defeats. The scripted personal plot (the St Pol vendetta, the marriages, the parentage mystery) interrupts and wrecks commercial positions at fixed points, exactly as in the novels. The player cannot prevent these events, only position for them.
4. History is the deadline. Real events (fall of Trebizond 1461, Tolfa alum 1462, Cyprus war, death of Charles the Bold 1477) happen on schedule regardless of the player. Chapters are races against dates.

---

## 2. TIME AND CAMPAIGN STRUCTURE

- Clock: weekly turns, displayed as a real date (e.g. Week of 14 March 1460).
- Calendar drives everything: sailing seasons (Alpine passes close in winter, Atlantic convoys are seasonal), fair cycles (Geneva, Antwerp, Bruges), bill maturities, scripted events.
- Each chapter has: a start state, a set of commercial objectives (soft), a scripted narrative spine (hard, fires on date or trigger), and an exit event that transitions to the next chapter.
- Failure state: insolvency (unable to meet a matured obligation and no rescue option taken) or death of Nicholas. Chapter can be restarted.

---

## 3. THE MAP

Node graph, not territory. Reuse Thrash Margin's graph if its map is graph-shaped underneath.

Nodes (cities) minimum set, added progressively by chapter:

Bruges, Ghent, Antwerp, Calais, London, Edinburgh, Dean/Leith, Paris, Geneva, Lyon, Dijon, Milan, Genoa, Florence, Venice, Rome, Naples, Ancona, Ragusa, Constantinople (Pera), Trebizond, Modon, Rhodes, Chios, Famagusta, Nicosia, Kouklia, Alexandria, Cairo, Damietta, Sinai (St Catherine), Ceuta, Lagos (Portugal), Lisbon, Madeira, Arguim, The Gambia (river stations), Timbuktu, Reykjavik/Iceland stations, Danzig, Thorn, Cracow, Caffa, Tabriz.

Node data model:

```json
{
  "id": "bruges",
  "name": "Bruges",
  "region": "flanders",
  "power": "burgundy",
  "market": { "size": 5, "goods": {"dyes": {"base": 100}, "cloth": {"base": 80}} },
  "hasBranchSlot": true,
  "port": true
}
```

Edges: land or sea routes with distance in weeks, seasonal availability, and a risk profile (piracy, war, weather). Route risk is dynamic: war events raise it, escorts lower it.

---

## 4. TRADE SYSTEM

Goods (initial set): woad, madder, alum, kermes, cloth (Flemish), silk, wool (English/Scottish), sugar, wine, salt, spices, glass, paper, weapons/armour, horses, gold, ivory, malaguetta pepper, fish (stockfish), furs, slaves are present in the historical economy but are NOT tradeable by the player; scripted events reference the trade (Loppe/Umar storyline) without a market mechanic.

Price model per city per good:

```
price = base * scarcity * eventModifier * noise
```

- Scarcity drifts with simulated supply flows between nodes.
- Event modifiers come from the news system (war closes a route, a fleet arrives, Tolfa discovery collapses the value of Ottoman alum knowledge).
- Critical rule: the player sees the price a city had as of the newest information they hold about that city, not the live price. Acting on stale prices is the core risk.

> **Phase 3 implementation, confirmed 2026-07-19:** "simulated supply flows between nodes" is implemented as a small random weekly nudge (±0.08) to each city-good's scarcity, applied independently of the player's own trades (`applyBackgroundFlows` in `packages/niccolo/src/sim/market.ts`). This is what makes a stale report capable of being wrong — without it, nothing but the player's own buying and selling ever moved a price, so a report about a city the player hadn't traded in would always still be true on arrival. The magnitude is a placeholder pending a feel-check once Chapter 1's content pack (Phase 7) is in place.

Logistics:
- Ships (round ship, galley, caravel later) and land caravans. Capacity, speed, crew, escort.

> **Phase 20 implementation, confirmed 2026-08-09:** "escort" — the last word of that line, and unbuilt since the first draft — is now real, as part of Chapter 6's convoys (`sim/convoy.ts`). A convoy is several cargo-capable vessels formed up in one port that thereafter sail as one: dispatching any member sends them all, on the same route with the same queued plan, so an auto-continued journey can't split them at an intermediate stop. A hired escort costs 60f plus 4f a week and multiplies each member's weekly storm/piracy chance by 0.4 — §4's own "escorts lower it", not immunity — and lapses if its wages can't be met, exactly as the household's own do. Still unbuilt from this line: vessel *classes* (round ship vs. galley vs. caravel) and the speed differences between them, which belong with buying and selling ships (`freeplay-and-trading-design.md`, Part 4) rather than with convoying the hulls the player already has.
>
> **Phase 28 closed that last clause, 2026-08-23.** Classes are content (`content/vesselTypes.json`) with a speed multiplier applied in `dispatchVessel`, so this line is now built end to end. One consequence worth having recorded here rather than only in Part 4: **a convoy sails at its slowest member's pace**, because otherwise mixing a galley and a carrack would have them arrive on different weeks and quietly undo the only reason a convoy exists.
- Cargo in transit is capital at risk. Insurance is purchasable in Bruges/Venice/Genoa at a premium that reflects the insurer's information, not the player's.

> **Phase 11 implementation, confirmed 2026-07-22:** this paragraph was deferred by Phase 2/3's own implementation notes to "Phase 4" and then never actually built by any phase through Phase 10 — a genuine gap, not a deliberate simplification. Closed in `packages/niccolo/src/sim/insurance.ts`: `quoteInsurance` prices a policy from the route's own risk (sea costs more than land, seasonal routes more still) plus a surcharge for how stale — or altogether absent — the underwriting city's own knowledge of the destination is, read off the existing news/latency system rather than a second information model invented just for this (the literal reading of "a premium that reflects the insurer's information, not the player's"). `resolveVoyageRisk` gives every vessel under way with cargo a weekly chance of a storm/piracy loss (one vessel hit per week at most, mirroring `resolveHouseSabotage`'s own shape); an active policy pays out cash scaled to the fraction of coverage lost, an uninsured vessel just loses the goods. Bought via an optional `insure` flag on `DISPATCH_VESSEL` while docked at Bruges/Venice/or Genoa — folded into the existing dispatch flow in `GameScreen.tsx` rather than the separate Venture Planner screen §11 describes (see that section's own note).

---

## 5. CREDIT AND BANKING

This is the heart of the game. Model these instruments:

1. Bill of exchange: pay X in currency A at city P now, receive Y in currency B at city Q on date D. Interest is hidden in the exchange spread (usury doctrine). Bills are the main way to move money and to lend.
2. Deposit accounts: powers and merchants deposit with the bank at a fixed discretion payment. Deposits are cheap capital and a loyalty mechanic; a run is possible if reputation collapses.
3. Loans out: to princes (high margin, may default politically), to merchants (secured on cargo), to the player's own ventures.
4. Condotta contracts: Astorre's mercenary company is an asset. Contracts pay a retainer plus campaign bonuses, and can be sub-brokered.
5. Branch network: opening a branch (Bruges, Venice, Florence, Milan, Cyprus, Alexandria, Edinburgh...) requires a licensed manager character, capital, and local goodwill. Branches enable local bills, deposits, and better information.

Balance sheet UI is a first-class screen: assets (cash by branch and currency, bills receivable, cargoes at last-known value, loans out, property, the company itself), liabilities (bills payable, deposits, loans in), and a maturity ladder showing every obligation by week. The maturity ladder is the tension instrument: the player must always see the next 12 weeks of cash demands.

Currencies: Flemish groot, Venetian ducat, Florentine florin, écu, Scottish/English pounds, Ottoman/Mamluk coin. Exchange rates drift; branches quote spreads.

> **Phase 4 implementation, confirmed 2026-07-19:** the currency set is 5, not 6 — florin (home ledger + Florence), groot (Burgundy/Flanders), pound (England), écu (Savoy/France/Milan/Genoa), ducat (Venice) — grouped by the existing `City.power` field rather than arbitrarily, since the Chapter-1 map has no city yet that would use Scottish pounds or Ottoman/Mamluk coin. Cash stays a single florin balance; multi-currency exposure lives in the credit instruments (a bill denominated in a foreign currency), not in a multi-wallet cash system, so Phase 2/3's trade code is untouched. Exchange rates peg near 1 (simplified money-of-account values, not literal mint weights) and random-walk weekly with mean reversion toward par, mirroring the existing scarcity-drift pattern — real FX risk on a bill's eventual florin cost, confirmed live when a bill's settlement rate differed from its issue rate. "Branches quote spreads" is deferred with the branch network itself (see below).
>
> Bills of exchange can be written or accepted at any city on the map right now — no branch gating — since the branch network below is Phase 5+ content gated behind a manager character; Phase 5 tightens this once branches exist, rather than removing a workaround later. Deposits and loans out are abstracted (no named depositors/princes/merchants) for the same reason — those are Phase 5 (characters) / Phase 8 (AI houses) content; the mechanics (cheap deposit capital, safe merchant loans vs. risky prince loans with a real default chance) are real now, the flavour text attaches names later.
>
> Insolvency sequence: missed obligation triggers a protest, reputation damage, forced asset sales at haircuts, then rescue options (Medici support if relationship is strong, marriage capital, selling a branch) before game over.
>
> **Phase 4 implementation, confirmed 2026-07-19:** the rescue-option roster above (Medici support, marriage capital, branch sale) all depend on systems that don't exist until Phase 5 (characters, branches) or Phase 8 (AI houses). Rather than invent a stand-in rescue lever, Phase 4's insolvency is binary: a missed obligation forces a sale of any *docked* vessel's cargo at a 70% haircut (cargo under way is illiquid — it can't be reached in time), and if that still doesn't cover the shortfall, the campaign ends and can be restarted. This matches the design doc's own stated failure state and the scope discipline already established in Phase 3 (no invented stand-ins for content that isn't built yet). The real rescue options arrive naturally as reputation, Medici relations, marriage, and branches land in later phases.
>
> **Phase 7 implementation, confirmed 2026-07-19:** condotta contracts (item 4 above) are built as their own minimal instrument rather than faked as one-off event cash — `CondottaContract { retainerPerWeek, weeksRemaining }` on `GameState.condotta`, started by an event effect (Astorre's Naples condotta, Chapter 1's content pack) and resolved every `ADVANCE_WEEK` in `sim/condotta.ts`: pays the retainer, counts down, and on completion pays a lump-sum campaign bonus (4 weeks' retainer) and sets `condotta_naples_complete` for the wrap-up event to react to. No sub-brokering — that's the design doc's own "can be," not "is," and nothing in Chapter 1 needs it. Also added: a `medici_favor` flag (earned via a Chapter 1 event chain) shaves an extra 15% off a bill's spread specifically at Florence, in `writeBill` — the first case of a relationship actually touching credit terms, rather than being pure flavour text.

---

## 6. INFORMATION SYSTEM

Every remote fact reaches the player as a News Item:

```json
{
  "id": "n_1043",
  "subject": "trebizond",
  "content": "Ottoman fleet massing at Constantinople",
  "trueAsOf": "1461-05-02",
  "receivedOn": "1461-06-13",
  "source": "venetian_captain",
  "reliability": 0.7,
  "isTrue": true
}
```

- The world simulation runs on true state; the player interface renders only received news. Prices, wars, deaths, arrivals: all mediated.
- Couriers: the player builds a dispatch network (riders, pigeon posts on key legs, fast galleys). Investment shortens latency city by city. This is the Charetty courier business from Book 1 and remains the player's edge all game.

> **Phase 3 implementation, confirmed 2026-07-19:** report latency is shortest-path over *every* route from Bruges, land or sea — "fast galleys" above already implies correspondence rides sea legs too, not just land riders. This is deliberately broader than Phase 1's single dispatch-rider unit, which stays land-only for its own physical travel; the two are different things (a courier network sending letters vs. one vessel object moving on the map). Without sea legs counting, London would have no all-land path from Bruges at all (Calais–London is sea-only) and could never receive news. Courier investment (`INVEST_COURIER`) shaves one week off a city's latency per level, floored at 1 week — a report can never beat an actual courier's travel time.
- Agents: placed in cities or inside rival houses (Doria, Vatachino, St Pol interests). Agents raise reliability, surface secrets, and can plant false news. Counter-intelligence: rivals do the same to the player; some incoming news is planted.

> **Phase 8 implementation, confirmed 2026-07-20:** `Agent { name, placement, placedWeek }` on `GameState.agents`, placed via a new `PLACE_AGENT` action at an escalating cost (`25f × (agents held + 1)`, the same shape as courier investment's own escalating cost). `placement` is `{type:'city', cityId}` or `{type:'house', houseId}` — the two placements §6 itself names, not a third invented one. Each does one thing, reusing existing systems rather than a new mechanic apiece: a city agent shields that city's weekly report from ever being planted (see below); a house agent has a 15%/week chance of surfacing that house's one piece of insider knowledge as a Secret via the existing Phase 7 system (`sim/secrets.ts`'s `addSecret`), capped at one per house since each only holds one. "Can plant false news" — the player's own offensive use of an agent — is not wired: rival houses are reduced-fidelity background actors (see §10's note) with no news feed of their own to deceive, so there is nothing yet for that verb to act on; it stays deferred rather than inventing a rival intelligence-feed system Phase 12 doesn't ask this phase to build.
>
> **Phase 29 closed it, 2026-08-23 — §6 is now built end to end.** The blocker named above was
> precise and it turned out to be temporary: there was nothing to deceive because the reduced-fidelity
> houses have no news feed. Phase 27's free-play rivals *do* — `AiTrader.remembered` is a real
> per-city price cache they actually trade on — so the verb finally has a target and needed no new
> intelligence model invented for it. `AgentPlacement` gains `{ type: 'rival', traderId }`; an agent
> inside a rival's counting house has an 18%/week chance of getting a false price into its books,
> one city at a time, never the market it is standing in (the same rule `corruptNews` applies to the
> player's own home city).
>
> **The fairness property is the good part.** The plant is stamped with the current week so it is not
> refreshed away on the same tick — which means it lasts exactly as long as that rival's own
> `reportLagWeeks` and no longer. **A better-informed rival shakes off a lie sooner**, for precisely
> the same reason it is harder to beat. The difficulty dial does the work in a third place with no
> special case, and §3's information pillar finally cuts both ways instead of only inward.
>
> Counter-intelligence ("rivals do the same to the player; some incoming news is planted") is `corruptNews` in `sim/houses.ts`: every week, for every city not shielded by a player agent, each hostile house (St Pol, in Chapter 1) independently rolls a 12% chance to silently replace that city's freshly generated report with distorted prices (0.5×-1.8× the true figure) before it ever reaches `pendingNews`. The player has no way to tell — a planted report reads exactly like a true one, which is the entire point, and is why this is verified with a scripted driver forcing `Math.random` rather than by eye. Bruges is never targeted, matching news.ts's existing treatment of it as always-live, first-hand knowledge.
- Secrets: a special asset class. The alum secret (knowledge that papal Tolfa deposits will destroy the value of the Ottoman alum trade, and earlier, the concealed Cyprus/Phocea positions) is held knowledge with an explicit value and a set of buyers, uses and expiry conditions. Selling, exploiting, or sitting on a secret are all moves. Chapter scripts create 2 to 3 secrets each.

> **Phase 7 implementation, confirmed 2026-07-19:** `Secret { name, description, value, discoveredWeek, expiresWeek, used, expired }` on `GameState.secrets`, granted by an event choice's new `effects.secret` field (`sim/secrets.ts`'s `addSecret`). "A set of buyers" is abstracted into a single `USE_SECRET` action that exploits or sells for `value` florins in one move — there are no named buyers yet (that's Phase 8's AI houses), and Phase 4/5 already established the precedent of abstracting counterparties out until they exist. Expiry is real: a secret past `expiresWeek` and never used quietly flips to `expired` on the next `ADVANCE_WEEK` and becomes worthless, exactly as the design text asks. Chapter 1 ships 2 secrets, not 3 — the Phocea alum interest (modest, no urgency) and the Tolfa alum discovery (large, expires ~20 weeks after discovery since going public is what kills its value) — because those are the only two this section actually names for Chapter 1; "2 to 3" already permits 2, and Phase 4 set the precedent of not padding a set to a round number the design doc doesn't itself require.
- Ciphers: dispatches can be encrypted. Rival interception of unencrypted dispatches leaks player intentions to AI houses.

---

## 7. CHARACTERS AND HOUSEHOLD

Named characters are officers with skills, salary, loyalty, location and a personal arc. Core roster (join dates per chapter script):

- Marian de Charetty: owner, then wife, then the company's founding legacy. Chapter 1 anchor.
- Julius: notary. Legal, contracts, occasionally reckless.
- Tobias (Tobie) Beventini: physician. Crew health, plague response, insight into people.
- Father Godscalc: chaplain. Conscience mechanic: certain profitable actions (weapons to certain buyers, exploiting the vulnerable) cost Conscience, which affects Godscalc/Tobie loyalty and unlocks or locks story branches.
- Gregorio of Asti: lawyer, later Venice branch manager. Enables the bank's legal structures.
- Astorre (Syrus de Astariis): condottiere. The company of lances as an asset.
- Loppe (Lopez), later Umar: from Book 1 through the Timbuktu arc. Handled with the seriousness the novels give him; adviser and later scholar, with the Gambia chapter built around his story.
- Diniz Vasquez, Gelis van Borselen, Katelina van Borselen, Margot, Crackbene (shipmaster), John le Grant (engineer), Moriz, Govaerts, and chapter-specific cast (Pagano Doria, Zacco, Carlotta, Anselm Adorne and Kathi, Jordan de Ribérac, Simon de St Pol, Henry, Jodi, Kateřina/Contessina as needed).

Character data model:

```json
{
  "id": "julius",
  "name": "Julius",
  "role": "notary",
  "skills": {"law": 4, "trade": 2, "combat": 1, "intrigue": 2},
  "loyalty": 70,
  "location": "bruges",
  "status": "active",
  "arcFlags": []
}
```

Assignment loop: each turn, officers can be posted (manage branch, lead venture, negotiate, investigate). Story events check who is present; sending Tobie to Trebizond matters when plague hits.

> **Phase 21 implementation, confirmed 2026-08-15:** officers now also *advise* — `sim/advisors.ts`
> and the Counsel screen. Each speaks only in their own domain (Julius and Gregorio on the maturity
> ladder, Tobie on the fever zone, Astorre on sabotage and uninsured cargo, Crackbene on convoys and
> seasonal crossings, Kathi on stale reports, Gelis on unwatched rival houses, Marian on wages and on
> the best spread the player's own reports support), and only while `status: 'active'` — so a
> departed officer falls silent, which is a real consequence of Chapter 6 rather than a special case.
>
> Two rules make this trustworthy rather than a cheat. **Counsel never acts** — it is a pure
> read-only projection with no button on any row, the same discipline `sim/objectives.ts` uses.
> And **an advisor may only read what the player can read**: trade tips come from `knownPrices`,
> the reports that have actually arrived, never from live `scarcity`. An officer quoting the true
> current price would hand the player omniscience through the back door and quietly undo §6's whole
> information pillar — the same prohibition `sim/aiTrader.ts` places on its own opponent, applied to
> the player's own side.
>
> Prose is content (`content/advisors/officers.json`) per §0, and — per §13 — written in each
> officer's own voice in original words. The owner asked for excerpts from the novels; that is what
> §13 exists to forbid, so the effect was delivered through voice rather than quotation.

Deaths and departures are scripted where the novels script them and are not preventable. Marian, Katelina, Godscalc, Umar: the game does not allow the player to save them. This is pillar 3.

> **Phase 22 implementation, confirmed 2026-08-15:** **Marian de Charetty now dies, in Chapter 2, and
> the sentence above is finally true of every name in it.** She was the last of the four still alive —
> and the only one who is a real `Character` record that had never been scripted out at any point
> (Katelina and Umar were always narrative-only, since neither is on the roster). Her death sits where
> the novels put it: a letter that is already eleven weeks old reaches Trebizond, and six weeks later
> a second letter reports she is gone. Both choices depart her; the player decides only what is done
> with the will. The latency is doing narrative work here rather than commercial — §6's own
> information system is what makes "he could never have reached her in time" a mechanical fact rather
> than a line of prose.
>
> This forced a companion change to the counsel system (§7's advisor note): Marian owns the house's
> voice on wages and on a trade worth making, and losing that for six of the eight chapters would
> have punished the player for a death this section says they cannot prevent. Counsel now falls to a
> named successor — Gregorio, in his own words rather than hers.
>
> **Phase 20 implementation, confirmed 2026-08-09:** Godscalc's death (Chapter 6) is the **first time this sentence is enforced against an actual `Character` record.** Felix (Chapter 1), Katelina (Chapter 3) and Umar (Chapter 4) were all handled narrative-only, because none of them was ever on the roster — nothing needed to leave `GameState.characters` for their loss to land. Godscalc is a founding officer with a salary, a loyalty score and an assignment, so his death uses `EventEffects.characterDeparts` on a roster member for the first time (it had previously only ever scripted Diniz, a mid-campaign joiner). Both choices at the event kill him; the only thing the player decides is whether his last letter is kept, which is what adds a piece to the parentage dossier. **Marian's own death was the one remaining name on this list; it shipped in Phase 22 — see the note above.**

> **Phase 5 implementation, confirmed 2026-07-19:** the Chapter 1 roster is seeded at campaign start — Marian, Julius, Tobie, Godscalc, Gregorio, Astorre — rather than waiting on the join-date scripting this paragraph describes, since that scripting is Phase 6 (event engine) content that doesn't exist yet. All six are already with the company in the earliest chapters of Book 1; the chapter-script arrival/departure dates for characters who join later are deferred to Phase 6/7 rather than approximated now.
>
> The assignment loop (§7's "manage branch, lead venture, negotiate, investigate") is implemented against systems that already exist, not invented ones: `manage branch` is skipped entirely (no branch network yet — that's still gated behind a manager character per §5, itself Phase 8+ content); `lead venture` became **aboard** a vessel (a trade-skill discount on that vessel's buy/sell prices); `negotiate` became a law-skill discount on the credit spread/rate for bills, deposits, and loans written at that city; `investigate` became an intrigue-skill cut to that city's news latency, stacking with paid courier investment (Phase 3). One assignment at a time, no travel time to take it up — this is an abstraction the rest of the sim is already pitched at (bills can be written anywhere, prices are known instantly at the vessel's own location).
>
> **Loyalty and departure**, confirmed as a new mechanic distinct from the scripted deaths in the paragraph above: officers draw a weekly salary from cash, resolved alongside the maturity ladder each `ADVANCE_WEEK`. If total wages are affordable, everyone active gets paid in full and loyalty ticks up; if not, nobody is paid (there is no partial pay and no back-pay debt added to the ladder) and loyalty drops hard for everyone active. A character whose loyalty reaches zero leaves the company for good. This is *not* the scripted, unpreventable death/departure this section describes for Marian/Katelina/Godscalc/Umar — it's a new, generic consequence of neglecting the household, the Phase 5 equivalent of Phase 4's insolvency check. The scripted departures remain untouched and arrive with the event engine (Phase 6) and Chapter content packs (Phase 7+).
>
> **Conscience**, confirmed as a single 0–100 meter starting clean at 100 (§8's "certain profitable actions ... cost Conscience"): the only wired trigger in Phase 5 is writing a prince loan (§5's "high margin, may default politically" already frames it as ethically fraught, and it's the one existing mechanic that fits without inventing new tradeable goods or events ahead of schedule). Writing one costs 5 Conscience and 3 loyalty each for Godscalc and Tobie specifically, matching this section's own sentence almost verbatim ("affects Godscalc/Tobie loyalty") rather than a broader role-based rule. Weapons-to-bad-buyers and similar triggers from §8 arrive with the goods and events that make them real (Phase 6/7+).
>
> **Phase 7 implementation, confirmed 2026-07-19:** Simon de St Pol, Jordan de Ribérac, and Felix (Marian's son) all appear as Chapter 1 content — the vendetta's opening rounds and Felix's scripted death at the joust/war — but none is a `Character` record. They have no skills, salary, or assignment; the roster (Marian, Julius, Tobie, Godscalc, Gregorio, Astorre) is exactly the six seeded in Phase 5, unchanged. This matches how the roster itself was scoped (only the officers actually with the company this early) and avoids inventing loyalty/salary/assignment mechanics for characters the design doc frames as antagonists and casualties, not officers. Felix's death is consequently narrative-only — a flag and a Conscience/cash choice, not a departure from `GameState.characters` — since nothing in the roster needs to leave for it to land.

## 8. THE PERSONAL PLOT LAYER

Implemented as a scripted event system, data-driven:

```json
{
  "id": "ev_c1_014",
  "chapter": 1,
  "trigger": {"dateAfter": "1460-06-01", "location": "bruges", "flag": "met_simon"},
  "title": "The dog and the canal",
  "body": "...",
  "choices": [
    {"text": "Answer with a joke", "effects": {"flag": "simon_humiliated", "rep.stpol": -10}},
    {"text": "Stay silent", "effects": {"conscience": +1}}
  ]
}
```

Persistent tracks:

1. The St Pol vendetta. Simon de St Pol and Jordan de Ribérac as recurring antagonists. A Vendetta score rises with each exchange; certain thresholds fire ambushes, lawsuits, trade sabotage, and the scripted set pieces (the shipyard, Madeira, the African voyage collision, the Scotland confrontations, through to Gemini's resolution).
2. The parentage mystery. A hidden dossier the player assembles across all 8 chapters: documents, testimony, dates. UI is an evidence board. The resolution follows the novels' answer and fires in Chapter 8.
3. Marriages and family. Marian (Ch1), Katelina thread (Ch1 to 3), Gelis (Ch4 onward): the wager-marriage, the withheld child, Jodi. Gelis in Chapters 5 to 7 functions as the most capable rival intelligence operator in the game, run by the AI against the player's own bank, before the reconciliation arc.
4. The divining gift. Nicholas's dowsing/scrying from the novels is in: a limited-use ability (find water/ore, sense a person's direction) with a Conscience and health cost, unlocking specific story branches (Sinai, the mines, the search scenes).

> **Phase 19 implementation, confirmed 2026-07-30:** `sim/divining.ts` and a `USE_DIVINING` action, unlocked by a Chapter 5 event flag. Three scope decisions worth stating outright. **Each of the three uses above is tied to one city** — water at St Catherine's, ore at Edinburgh, a direction at Cairo — requiring a docked vessel there, so the gift answers a question about ground the player is standing on rather than being a free flag collected from Bruges on turn one. **"Health cost" is a four-week recovery cooldown plus a hard three-use campaign cap, not a second health meter**: Nicholas isn't a `Character` record (the player *is* him), so there's no health stat to spend, and Conscience is the only personal meter the sim has; a parallel 0-100 bar for one chapter's ability would be a larger mechanic than this line asks for and would immediately raise how it recovers, what else damages it, and why the Ledger doesn't show it. Time is a cost this game already prices in weeks. **And divining never gates a chapter's spine** — every use opens an *additional* branch and no main thread requires one, which is the Chapter 4 soft-lock lesson applied in advance to a limited-use ability a player could exhaust or simply never discover.
>
> **The parentage dossier** (track 2 above) is the Evidence Board's long track, and Chapter 5 contributes three pieces to it without answering anything — see §11's own note on screen 7 for the model. The `rep.*` example in this section's own JSON has been wired since Phase 8.

Chapter transitions replicate the novels' pattern: each chapter ends with a commercial triumph immediately taxed by a personal catastrophe, and the next chapter opens with the player rebuilding.

> **Phase 6 implementation, confirmed 2026-07-19:** the event data model above is built almost verbatim — `id`, `chapter`, `trigger` (`dateAfter`/`location`/`flag`, AND-combined), `title`, `body`, `choices[].{text, effects}` — as `ScriptedEvent` in `packages/niccolo/src/sim/types.ts`, with content authored as JSON (`packages/niccolo/src/content/events/chapter1.json`), never in code, per §0's own rule. Two scope points not spelled out above:
>
> Effects are limited to what already exists in the sim — `flag` (sets a flag permanently), `cash` (delta to the florin balance), `conscience` (delta, clamped 0-100) — not the `rep.stpol`-style house-reputation effect this section's own example shows. Reputation-with-a-house has no home to live in until AI houses exist (Phase 8); inventing a `rep` bag now would mean either a dead stat or a second, competing reputation system once Phase 8 lands. The 10 test events (`ev_c1_001` through `ev_c1_010`) exercise `flag` and `cash` and `conscience` and two deliberate flag-gated chains (`refused_shortcut` → `reputation_probity`, `dockside_tip` → `tip_paid_off`) to prove chaining works, not to narrate Chapter 1 itself — that's Phase 7's content pack.
>
> Triggers are evaluated once per `ADVANCE_WEEK` (and once at campaign start, for anything satisfiable at week 0), not the instant a flag is set. A choice made this week that satisfies another event's `flag` trigger surfaces that event on the *next* week's tick, not immediately — turns are weekly, so this reads as the natural grain rather than a same-tick chain reaction. A fired event never fires again; only one event is ever mid-decision at a time (a queue, oldest first), and while one is pending, `processAction` blocks every other action except `RESOLVE_EVENT` — mirroring the existing `insolvent` short-circuit in `sim/actions.ts` and matching pillar 3 (personal events interrupt commercial play, not run alongside it).
>
> **Phase 7 implementation, confirmed 2026-07-19:** three trigger fields were added to make Chapter 1's content actually work, all additive (existing events untouched): `flags` (an array, all must be set — the finale needs five independent threads resolved at once, and a single `flag` string can't express that); `flagAbsent` (a flag that must *not* be set — the mechanism for a pair of mutually exclusive outcomes, e.g. a shipment's success event and its deadline-miss event, each guarded against firing after the other already has); `cargoAtLeast` (some docked vessel at a city must be carrying at least a quantity of a good — the mechanism for a real delivery check, rather than trusting a flag that a location-only trigger can't verify). `EventEffects` gained the matching `flags` (set several at once) and two new asset-granting effects, `secret` and `condotta` (see §5 and §6 above) — both additive, no existing event touches either.

## 9. CHAPTER OUTLINES

Chapter 0: Claes begins. A short prologue before Niccolo Rising proper — added retroactively (Phase 12) once it became clear Chapter 1's own "0 capital and 3 friendships" line, below, had never actually been built. Claes starts with nothing (no ship, 0 capital, only the dispatch rider and 3 of the 6 officers) and earns his way into Chapter 1's existing start through a handful of scripted beats: a courier errand that teaches the map, a dye-job commission, two officers joining narratively. Ends with Marian formally naming him her factor — the moment that hands over the ship, a 40f stake, and the rest of the household, becoming Chapter 1's week 0 exactly as it already existed. Optional: a "Skip the prologue" choice at campaign creation drops straight into that same state directly.

> **Phase 12 implementation, confirmed 2026-07-23:** ships as 8 events in `packages/niccolo/src/content/events/chapter0.json`. Reuses Chapter 1's own map/characters entirely — no new cities, routes, or currencies. A new `EventEffects.grantVessel` (mirroring `joinCharacter`'s own idempotency) lets the finale hand over the cargo ship mid-campaign; `createInitialState`'s new `skipPrologue` option is what today's "start with everything" behaviour became, now opt-in rather than the only path. Full implementation notes recorded in `PROGRESS.md`'s own Phase 12 section, including two bugs a scripted driver and live-browser verification caught: an early version wrongly force-activated Chapter 2's own mid-campaign joiner (Diniz) on the skip-prologue path, and the companion guided-tour work (see Section 11's own note) initially targeted a courier-investment city that can never actually be invested in.

Chapter 1: Niccolo Rising (1460 to 1462). Start as apprentice with 0 capital and 3 friendships. Playable arcs: run dye jobs and pawnbroking for the Charetty widow, build the courier round (Bruges, Geneva, Milan), broker Astorre's Naples condotta, the cannon shipment, the ostrich errand as a light quest, the Medici relationship, discovery of the alum secret, marriage to Marian, first blood with Simon and Jordan, Felix's fate at the joust/war. Exit: partnership converted, company survives, personal cost paid.

> **Phase 7 implementation, confirmed 2026-07-19:** every named beat above ships as one of 32 events in `packages/niccolo/src/content/events/chapter1.json` (the 10 Phase 6 test events plus 22 new ones), spanning March 1460 to November 1461 — within the "25 to 40" range §9's own preamble sets, and within Chapter 1's 1460–1462 window without needing to reach its far edge. Two beats needed more than an event chain:
>
> **Naples** is added as a 13th city (§3 lists it as part of the fuller historical map) solely as the delivery point for the condotta and the cannon shipment — it has no `market`, since nothing trades there yet, and is reached by one new sea route from Genoa (2 weeks), mirroring how Genoese shipping actually served the south. Its `currency` is set to ducat as a placeholder (no credit instrument touches Naples this phase, so the exact peg doesn't matter yet) — the same kind of placeholder Phase 4 used when a city's precise currency wasn't yet load-bearing.
>
> **The cannon shipment** is Chapter 1's logistics set piece (the "1 extraction or logistics set piece" every chapter pack owes per this section's own preamble). It uses the real cargo system rather than a flavour-only event chain: accept the commission at Bruges, buy cannon at Milan (the one city selling them), sail it to Naples via Genoa, and be there with at least 6 units before a ~7-month deadline lapses — verified end-to-end via a scripted playthrough (see PROGRESS.md), including the negative case (arriving under-quantity does *not* trigger success) and the deadline-miss case (declining, or simply running out the clock, resolves the thread the other way without ever double-firing).
>
> **The chapter's exit** is a flag, not an actual transition into Chapter 2 — `chapter1_complete`, set by a finale event gated on five independent threads all being resolved (`married_marian`, `felix_lost`, `condotta_naples_resolved`, `cannon_shipment_resolved`, `stpol_first_blood`) and a floor date, mirroring how `insolvent` already freezes the campaign. Every thread is built to resolve regardless of which choices the player makes along the way (including a `simon_ignored` branch that was missing its own path to `stpol_grudge` until this phase added one) — the owner can reach and complete Chapter 1 unaided, which is what "ends in a playable state" requires; actually building Chapter 2 is Phase 9+'s job, not this one's.

Chapter 2: The Spring of the Ram (1461). The Florentine agency to Trebizond. Race Pagano Doria (AI house with its own ship, charm offensive and sabotage), the boy Diniz thread adapted, trade silk at the Trebizond market, navigate Emperor David's court, then the extraction under deadline: Mehmet's army arrives on the historical schedule; objective is people, capital and cargo out before the fall. Score is what survives.

> **Phase 9 implementation, confirmed 2026-07-22:** ships as 22 events in the new `packages/niccolo/src/content/events/chapter2.json` — inside §9's own "25 to 40" range's lower neighbourhood, and deliberately lighter than Chapter 1's 32, since this chapter is one location and one arc rather than Chapter 1's sprawl. This is the first phase to actually be a new chapter, so it's also the first to get its own `chapter2.json` per content type (cities, routes, characters, houses, events) rather than growing the `chapter1.json` files in place the way Phase 7/8 grew Naples/cannon/the AI houses — establishing the one-file-per-chapter convention the content folders' own naming already implied for Phase 10+. `sim/content.ts` concatenates both chapters' arrays into the single `CITIES`/`ROUTES`/`CHARACTERS`/`EVENTS`/`HOUSES` exports every other module already reads from, so no consumer needed to know two chapters exist.
>
> **`chapter1_complete` no longer freezes the campaign.** Phase 7 built it as a hard stop (mirroring `insolvent`) because nothing existed past it; Phase 9 lifts that freeze in `sim/actions.ts`'s `processAction` and moves the freeze to `chapter2_complete` instead, and Chapter 2's own opening event (`ev_c2_001`) triggers directly off the `chapter1_complete` flag — so a completed Chapter 1 campaign flows straight into Chapter 2 on its own clock, with no separate "start Chapter 2" action. `GameScreen.tsx`'s old full-screen Chapter 1 ending was replaced with a Chapter 2 ending in the same spot (`chapter2_complete`), and `useGameLocal`/the cloud API's `victory` status derivation moved with it.
>
> **Trebizond and Doria are additive, not a second simulation.** Trebizond ships as a 14th city (one good, silk, cheaper there than anywhere else on the map — the arbitrage the chapter's trade beat is built on) with its own currency, `asper` (`CurrencyId` gained a sixth member; `driftExchangeRates` and a new `withAllCurrencies` helper both backfill a currency missing from an *already-saved* Chapter 1 campaign's exchange rates, so a save from before this phase doesn't crash the Ledger panel — caught live in the browser against the one real pre-Phase-9 campaign on hand, not just in the scripted driver). Reached by one new sea route from Venice (6 weeks, seasonal — the Black Sea passage). Pagano Doria ships as a fourth `House` (hostile, seat Trebizond) using the same "reduced fidelity" model Phase 8 built — no second cargo hold or ledger — plus one new capability, `resolveHouseSabotage` in `sim/houses.ts`: any hostile house with cargo docked at its own home city has a weekly chance of costing the player part of one cargo good, generalised over "any hostile house" rather than special-cased to Doria by name, so a future chapter's own hostile house inherits it for free.
>
> **Diniz joins mid-campaign**, the first real use of the generic mid-campaign join Phase 5's roster notes flagged as deferred. A new `EventEffects.joinCharacter` activates a `status: 'pending'` character already in save data, or — for a campaign that predates Diniz in content entirely — adds him fresh from content, so the mechanism works for both a brand-new Chapter 2 campaign and an existing one. A matching `EventEffects.characterDeparts` scripts his loss on the extraction's failure branch, distinct from the generic loyalty-zero departure Phase 5 already has.
>
> **The extraction deadline is calendar-relative, not the historical 15 August 1461.** The engine's clock runs continuously across chapters with no per-chapter reset — Phase 7's own verified Chapter 1 playthrough already reached `chapter1_complete` at week 86, in-game November 1461, after the real fall of Trebizond would have happened. Pinning the failure trigger to the actual historical date would already be in the past for any normally-paced campaign the moment Chapter 2 unlocks. The deadline (`ev_c2_019`, `dateAfter: "1463-01-01"`) is chosen to sit safely after typical Chapter 1 completion instead, sacrificing exact historical accuracy for the mechanic actually being playable — recorded here rather than left as a silent deviation from "the historical schedule" in this section's own line.
>
> **Verification.** A scripted driver exercised both branches directly against `processAction`/`resolveEvent` (seeding past a freshly-created campaign's `chapter1_complete`, the same isolation-testing precedent Phase 7/8 used for anything impractical to click through by hand): the success path (reach Trebizond, buy silk, sail it and Diniz back to Venice ahead of the deadline) reached `chapter2_complete` with `trebizond_extraction_success` set and Diniz still active; the failure path (extraction objective opened, deadline forced past `1463-01-01` with nothing moved to safety) reached `chapter2_complete` with `trebizond_fallen` set and Diniz departed via `characterDeparts`; a legacy-save simulation (Diniz absent from `characters` entirely) confirmed `joinCharacter`'s content-fallback path adds him fresh; `resolveHouseSabotage` was exercised with `Math.random` forced to fixed values confirming it fires only for a hostile house's own home city and reduces cargo when it does. Live in the browser: the one pre-existing Chapter 1 campaign on hand loaded cleanly post-deploy (this is what caught the missing-currency Ledger crash before it reached production), Trebizond and Doria render correctly throughout the map, Household, Houses, and Ledger panels, and a fresh campaign's week-0 event resolves normally. `tsc --noEmit` and `vite build` both clean.

Chapter 3: Race of Scorpions (1462 to 1464). Cyprus. Choose or be forced between Zacco and Carlotta; sugar estates at Kouklia as the first production asset (plant, harvest, refine, ship); the Mamluk siege of Famagusta; Katelina's end there as scripted. Exit with a Cyprus branch and a scar.

> **Phase 10 implementation, confirmed 2026-07-22:** ships as 25 events in the new `packages/niccolo/src/content/events/chapter3.json` — at the low end of §9's "25 to 40" range, matching Chapter 2's own precedent of staying lean when a chapter is one location and one arc. Cyprus ships as two new cities (Famagusta, the port and siege backdrop; Kouklia, the estate, with no market of its own — Naples's Phase 7 precedent for a delivery-point city with nothing to trade) and its own currency, `bezant` (`CurrencyId`'s seventh member, pegged low to read as a kingdom already living on borrowed time). Reached by one new sea route from Venice (5 weeks) plus a short Famagusta-Kouklia land hop (2 weeks) — the same generic vessel abstraction already lets the one "ship" kind travel both, as Chapter 1's cannon shipment already relied on. No new House: Cyprus's antagonist is a historical siege, not a rival trading company, so (unlike Trebizond's Doria) this phase adds no house content at all, the same scope discipline every phase has used against inventing content a chapter doesn't call for.
>
> **The production asset** (design doc §12's own line for this phase) is `sim/estates.ts`: `Estate { cityId, goodId, stage, weeksInStage, stockpile }`, singular and Kouklia-only on this first outing, the same reduced-fidelity discipline Phase 7's condotta and Phase 8's houses used for theirs. `plant` is folded into `ESTABLISH_ESTATE` (25f, gated on a `kouklia_estate_available` flag an event sets); `growing` (8 weeks) and `refining` (3 weeks, yielding a 15-unit batch) both advance automatically every `ADVANCE_WEEK` via `resolveWeeklyEstate`; `ready` is the one stage that waits on a deliberate player action, `HARVEST_ESTATE`, so harvest reads as a choice rather than another silent tick; `ship` is `SHIP_ESTATE_GOODS`, loading the stockpile onto a docked vessel exactly like any cargo bought at a market, so refined sugar sells through the existing trade system (Famagusta's own market) rather than a second parallel one.
>
> **Choose or be forced** (design pillar 4, "history is the deadline") is built literally: `ev_c3_004` lets the player back Zacco, back Carlotta, or name neither; naming neither is the only path into `ev_c3_005`'s forced allegiance (Zacco, historically the victor) once a floor date passes. Backing Carlotta doesn't get overridden — an explicit choice is honoured — but `ev_c3_008` still charges the cost of having backed the losing side on the historical schedule, regardless of what the player believed when they chose it, the same lesson Trebizond's own extraction taught two chapters earlier.
>
> **Katelina's scripted end** follows Felix's Chapter 1 precedent exactly: narrative-only, not a `Character` record, so no new engine hook was needed (`characterDeparts` stays reserved for actual roster departures, as it already was for Diniz). Her loss, the siege's outcome, and the Cyprus branch together gate `chapter3_complete`, which lifts and replaces `chapter2_complete`'s hard freeze the same way Phase 9 moved it off `chapter1_complete` — each chapter's completion flag is a mid-campaign marker for the next one to trigger on until the true end of shipped content moves again.
>
> **Verification.** A scripted driver (seeding a fresh campaign past `chapter2_complete` directly, the same isolation-testing precedent every prior phase used) exercised three branches against `processAction`/`resolveEvent`: the success path (back a faction, establish and harvest the estate, ship sugar to Venice ahead of the siege) reached `chapter3_complete` with `famagusta_siege_survived` set; the failure path (back Carlotta, let the clock run past both the 1464 political deadline and the 1466 siege deadline with nothing shipped) reached `chapter3_complete` with `carlotta_cause_failed`, `famagusta_fallen`, and `katelina_lost` all set, `famagusta_siege_survived` absent; the neutral path confirmed `chose_neutral_cyprus` holds off any allegiance until the forced-hand deadline, then flips to `sided_zacco`/`zacco_forced`. Live in the browser: a fresh campaign's week-0 event still resolves normally with the estate panel correctly absent until offered; injecting `kouklia_estate_available` into a live save exercised `EstatePanel` end-to-end (establish → growing display → stockpile), and the widened Chapter 2 map already had room for Famagusta and Kouklia without a further `viewBox` change. `tsc --noEmit` and `vite build` both clean.

Chapter 4: Scales of Gold (1464 to 1468). Venice under debt pressure, then Lisbon, Madeira (the St Pol collision), and the Gambia voyage: river navigation, disease clock, Timbuktu, the gold and the learning, Umar's choice. Gelis wager and marriage closes the chapter with its trap.

Chapter 5: The Unicorn Hunt (1468 to 1471). Scotland (James III's court, the Boyd tangle), the hunt for the child, Egypt and Sinai, divining unlocked fully, the Vatachino emerge as the masked rival company (AI house whose backers are a mystery the intelligence system can unmask early or late).

> **Phase 19 implementation, confirmed 2026-07-30:** ships as 33 events in `packages/niccolo/src/content/events/chapter5.json` across 5 threads (Scotland/the Boyds, the hunt for the child, the Egyptian licence, the St Catherine's consignment, the Vatachino), plus 3 divining-bonus events — inside this section's own 25-40 range. Four new cities (`chapter5.json`): Edinburgh, Alexandria, Cairo, and St Catherine's (no market at all — the Naples/Kouklia precedent for a delivery point). Two new currencies close out §5's own list: `scots_pound` (deliberately *not* the existing English `pound`, pegged low for James III's debasement) and `dinar` (the strongest coin on the map, which is why Alexandria could dictate spice terms). Two new characters join mid-arc via the existing `joinCharacter` — Katelijne Sersanders at Edinburgh and John le Grant at Cairo. Two secrets, per this section's own "2 to 3": the Scottish chamberlain's forfeiture list, and next season's Mamluk spice rate.
>
> **The first chapter pack with no new goods file.** Scottish wool, Egyptian spices and sugar, and a Mamluk court market at Cairo paying the game's highest prices for Flemish cloth and Venetian glass are all existing goods in new markets — historically what those cities actually traded, and the only way to add four cities without opening four new dead ends (a Dijkstra sweep puts every good sold at a new city within 6 weeks of another market for it).
>
> **The set piece** is the St Catherine's consignment: buy Venetian glass at Venice and have the ship at the monastery still carrying at least 3 crates, then bring it back down to Cairo to close the account. Built deliberately to avoid the fragility of Chapter 4's own gold requirement — St Catherine's has no market, so there is nothing to sell the glass to early, and the last leg is land rather than a seasonal sea passage.
>
> **The hunt for the child does not end with the child.** Both branches set `child_withheld`; divining a direction at Cairo buys the boy's name and nothing else. That is pillar 3 and the novels' own answer, not an unfinished thread.
>
> **`EventTrigger.weeksAfterFlag`, a relative deadline, retires a compromise Chapters 2, 3 and 4 each recorded separately.** The clock runs continuously with no per-chapter reset, so an absolute `dateAfter` deadline is either already past when its chapter unlocks or absurdly far off — Chapter 4's own 1471 fallback is week 563. All three of Chapter 5's deadlines are relative to the week their own flag was set (a new optional `GameState.flagWeeks`), and the whole all-failure path closes in 72 weeks rather than never being reached at all.

Chapter 6: To Lie with Lions (1471 to 1473). The Iceland venture (stockfish, the volcano, the sea battle) as the great logistics set piece; the Nativity play in Scotland as a reputation set piece; the Burgundy trap tightens; ends with the catastrophe at Volterra-adjacent scale for the bank as scripted, and Godscalc's loss earlier honoured.

> **Phase 20 implementation, confirmed 2026-08-09:** ships as 30 events in `content/events/chapter6.json` across the five threads this line names. Two new cities — Reykjavik and Danzig (the latter already in §3's list, and the seat of the new hostile Hanse house) — plus two goods from §4's own unimplemented list, `stockfish` and `furs`. One new character, Crackbene.
>
> **"Mass logistics" (§12's system line for this chapter) is convoys, not shipyards.** Several vessels sail as one, share a hired escort, and satisfy a combined-hold delivery check no single hull could. Buying and selling ships, vessel classes and per-hull upkeep are a separate, separately-owned spec (`freeplay-and-trading-design.md`, Part 4) sequenced after warehousing; Chapter 6 grants its extra hulls through the existing `grantVessel` effect instead, so convoys layer on top of fleet growth whenever that lands rather than duplicating it. The escort is §4's own last unbuilt word — see that section's note.
>
> **Godscalc's death is the first scripted death of a roster `Character`.** Felix's and Katelina's were narrative-only because neither was a `Character` record; Godscalc is, so §7's "the game does not allow the player to save them" is enforced here for the first time through `characterDeparts` on a founding officer. Both choices kill him; only whether his last letter is kept differs, and keeping it adds a piece to Chapter 5's parentage dossier.
>
> **Historical anchors were checked, not guessed** (§13): the Anglo-Hanseatic War ran 1469-1474 (Treaty of Utrecht, 28 February 1474) and is why the fishery is contested; alum was found on Volterra's own commune land in 1470 and Florence sacked the town on 30 June-1 July 1472, which is the bank's scripted catastrophe and ties back to Chapter 1's alum secret; and Frederick III left Trier before dawn on 24 November 1473 without crowning Charles, which is the Burgundy trap closing. All three are carried in prose and gated on relative `weeksAfterFlag` deadlines rather than the literal dates, since the campaign clock is continuous.

Chapter 7: Caprice and Rondo (1474 to 1477). Exile winter in Danzig/Poland, the Caffa mission as the Black Sea closes, Persia and Uzum Hasan, the Ochoa gold thread, Jordan revelations, and the slow turn home. Charles the Bold dies on schedule January 1477 and the Burgundian financial world convulses: every player position in Flanders reprices.

> **Phase 24 implementation, confirmed 2026-08-22:** 27 events in `content/events/chapter7.json`. Caffa
> and Tabriz (both in §3's own list), four routes, `tanga` as an eleventh currency, Father Moriz as the
> joiner, no new goods. Two mechanics: **exile** (a flag-driven bar on the Flanders ports, enforced in
> `dispatchVessel` so it holds for auto-continued queued legs too — and the first time the courier
> network exists for defence rather than profit), and **the Burgundy repricing**, which is the whole
> reason cycling market events were built one phase earlier: `EventEffects.marketShock` installs a
> whole-city demand event at each Flanders port, so "every player position reprices" reuses that layer
> instead of a bespoke shock built twice.
>
> Historical spine checked, not guessed: the Ottomans took Caffa in **June 1475**; Uzun Hasan had
> already been beaten at Otlukbeli in 1473 and died 6 January 1478, having spent four years being
> promised Venetian galleys that never sailed; **Charles the Bold was killed outside Nancy on 5 January
> 1477**. All three carried in prose, all deadlines relative.

Chapter 8: Gemini (1477 to 1483). Scotland. The full parentage resolution from the assembled dossier, the St Pol endgame, family restored, the bank's final shape chosen by the player: Scottish landed house, Venetian bank, or dissolution into legacy. Epilogue screen prices the whole campaign: net worth, people kept, Conscience, secrets never sold.

> **Phase 25 implementation, confirmed 2026-08-22 — this completes the campaign.** 25 events, seven
> objectives, and deliberately **no new cities**: a finale resolves rather than expands. Spine: the
> Treaty of Fotheringhay (11 June 1482), the Lauder Bridge coup (22 July), Gloucester crossing, and
> Berwick castle surrendering 24 August and staying English.
>
> **The parentage resolution scales rather than gates.** `readParentage` returns a reading —
> `unproven` / `circumstantial` / `documented` / `incontestable` — and `advanceWeek` sets the matching
> flag, so the four dossier events are content branching on content. A threshold would have made the
> fourth piece and the eighth identical, and (before Phase 22 guaranteed a floor) would have let an
> uncooperative player reach the finale with nothing to resolve and a chapter that could not close.
> **The St Pol endgame branches on `vatachino_named`**: the Chapter 5 intelligence work is what buys
> the leverage to make Ribérac answer.
>
> **Three endings**, each with its own epilogue reading, and `chapter8_complete` renders the epilogue
> *in place of* the game screen — the first chapter flag that ends the campaign rather than moving a
> freeze forward. The epilogue prices net worth, Conscience, people kept, secrets sold and never sold,
> the dossier's confidence and weeks played. **The net-worth figure appearing here honours rather than
> reverses Phase 15's decision**: that phase rejected an *ambient* readout because a permanently
> visible number becomes a de facto score, and deferred the real figure to precisely this screen. A
> single reckoning after the campaign is over cannot be optimised against.
>
> **One compromise the epilogue makes visible.** The clock runs continuously with no per-chapter reset,
> so a briskly-played campaign can reach this ending well before 1477-83. Chapters 2, 3 and 4 each
> recorded that trade-off when they chose reachable deadlines over exact dates; the epilogue is simply
> the first screen to print the in-game date prominently, so the mismatch is now seeable. The
> alternative is padding every chapter with dead weeks, which is what Phase 19's relative deadlines
> exist to prevent.

Each chapter ships as a content pack: cities activated, goods, characters, 25 to 40 scripted events, 2 to 3 secrets, 1 extraction or logistics set piece, exit conditions.

---

## 10. AI OPPONENT HOUSES

Reuse or adapt Thrash Margin's AI evaluation framework. Houses: the Medici (mostly ally, sometimes rival), Doria interests, the Vatachino (hidden ownership), the St Pol/Ribérac trading interests, Anselm Adorne's house (rival-friend, the most humanly complicated), plus generic Venetian and Genoese houses. Each house runs the same systems as the player (trade, bills, agents) at reduced fidelity, plus scripted behaviours from chapter files.

> **Phase 8 implementation, confirmed 2026-07-20:** Section 12's own Phase 8 line scopes this to three houses, not the fuller roster above — "AI houses v1 (Medici, St Pol interests, one Genoese) plus agents and counter-intelligence." Doria, the Vatachino, and Adorne's house are Chapter 2/5/1(-adjacent) antagonists this content pack doesn't need yet (Doria is Chapter 2's rival, per §9; the Vatachino "emerge" in Chapter 5) — the same scope discipline every prior phase used (no invented content ahead of the chapter that actually calls for it). `House { name, homeCity, disposition, baselineRelation, insiderSecret }` is authored content (`content/houses/chapter1.json`): Medici (ally, seat Florence, baseline 65 — already has a mechanical relationship via the Phase 7 `medici_favor` bill discount), St Pol/Ribérac interests (hostile, seat Bruges, baseline 30 — the vendetta's commercial face), and a generic Genoese consortium (neutral, seat Genoa, baseline 50, per this section's own "generic... Genoese houses").
>
> "Each house runs the same systems as the player (trade, bills, agents) at reduced fidelity" is taken literally on the *reduced fidelity* half: a house is not a second player with its own cargo hold, ledger and character roster (nothing in Phase 12's own one-line scope for this phase asks for that much simulation, and building it would mean a second full sim loop parallel to the player's). What each house actually runs weekly (`resolveWeeklyHouses`/`applyHouseTradeFootprint` in `sim/houses.ts`): a small trade footprint at its own home city (a 2-unit nudge to that city's scarcity via the existing `adjustScarcity`, the same function the player's own `BUY_GOOD`/`SELL_GOOD` use, just attributed to a named actor instead of Phase 3's anonymous background flows), and a dynamic `houseRelations` standing (0-100, mirroring Conscience) that mean-reverts toward its baseline the same way exchange rates and scarcity already drift — except St Pol's own baseline drops once `stpol_first_blood` is set (Chapter 1's vendetta content, Phase 7), so relation keeps drifting, just toward a worse floor. "Bills" and "agents" run *by* a house aren't separately simulated — a house's only agent-equivalent behaviour is the counter-intelligence described in §6's note above, and a house never issues or holds a bill of its own since the player has no counterparty-facing bill ledger to see one against yet (the same abstraction precedent Phase 4/5 already set for uncounterpartied bills and loans).
>
> `EventEffects.rep` (`houseId -> relation delta`) is wired into `resolveEvent` — §8's own example JSON shows `"rep.stpol": -10`, deferred at Phase 6 and Phase 7 for lack of a house to hold a reputation with. It has a real home now but no Chapter 1 event uses it (Chapter 1's 32 events shipped in Phase 7, before this field existed); it's available to Phase 9+ chapter authors without needing another engine change.
>
> **Phase 19 implementation, confirmed 2026-07-30:** the Vatachino ship as a fifth house (hostile, seat Alexandria), and this section's own parenthetical for them — "hidden ownership" — is built as two content fields plus one engine pass, generic over houses rather than special-cased to the Vatachino by name: `House.hiddenBackers { track, revealedByFlag, text }` and `House.backerLeads[]`, with `sim/dossier.ts`'s `resolveUnmasking` setting the flag once the player holds 3 items on that house's Evidence Board track. §9's "the intelligence system can unmask early or late" is built as two genuinely different routes: the chapter's own events hand over two leads, and the third comes either from a paid Genoese notary late in the chapter or from an agent placed inside the company (a new `resolveWeeklyAgentEvidence` at 8%/week — deliberately below the existing insider-secret roll's 15%, since who owns a company is what a masked house guards hardest). Neither route is required to resolve the Vatachino thread; they only decide whether it resolves with names attached. Being a fifth house, the Vatachino inherit the existing weekly trade footprint, sabotage and news-planting for free — which does raise a non-shielded city's ambient planted-report chance from ~23% to ~32%, the real consequence of a new rival and the same one Chapter 2 accepted for Doria. Adorne's house is still unbuilt: he appears in Chapter 5 only through his niece, as a family connection rather than a rival company.

---

## 11. UI SCREENS

1. Map (node graph, routes, own assets, fog by information age)
2. Ledger (balance sheet, maturity ladder, currency positions)
3. Counting house (bills: write, accept, discount, protest)
4. Dispatches (news feed with age/reliability, courier network management)
5. Household (characters, assignments, loyalty)
6. Venture planner (compose an expedition: ship, cargo, crew, route, insurance)
7. Evidence board (parentage dossier, Vatachino unmasking, chapter secrets)
8. Event overlay (scripted scenes with choices)

> **Phase 11 note, confirmed 2026-07-22:** screen 3 (Counting house) has had no dedicated build since Phase 4 folded it into the Ledger screen — recorded in that phase's own note. Screen 6 (Venture planner) is still unbuilt as a dedicated screen; Phase 11 added insurance (the one part of its own description not covered elsewhere) directly into the existing dispatch flow in `GameScreen.tsx` instead of building a screen whose other components — ship, cargo, crew, route — already exist across the Map, Market, and Household panels. The same consolidation call Phase 4 made for screen 3. Screen 7 (Evidence board) remains Chapter 5+ content (the parentage dossier and Vatachino unmasking don't exist yet) and is out of scope under Section 14's current hold on Chapter 4+ work.
>
> **Correction, 2026-08-23:** that last clause is stale and was left to mislead a reader for four
> phases. The hold was lifted for Chapter 5 in Phase 19, and screen 7 shipped in that same phase
> (`components/EvidenceBoardPanel.tsx`, both tracks, read-only). Screens 3 and 6 remain deliberately
> consolidated rather than unbuilt, as the two notes above record. **Every screen in §11 is now
> either built or deliberately folded into another**, and Phase 25's epilogue added the one §11 did
> not describe.
>
> **Phase 19 note, confirmed 2026-07-30:** screen 7 (Evidence board) is built — `components/EvidenceBoardPanel.tsx` plus `sim/dossier.ts`, reached from its own "Dossier" rail section, which also carries the divining gift since both belong to §8's personal plot layer rather than to the commercial game (the Household screen is for officers who draw a salary, and Nicholas isn't one). Both of §8's tracks are there: the parentage dossier, shown deliberately without any progress indicator because its answer is Chapter 8's, and the Vatachino unmasking, which does have a threshold and shows progress toward it. "Chapter secrets" stay where they already are, in the existing Secrets panel — evidence and secrets are modelled as different things on purpose (a secret has a florin value and is spent by selling; evidence is never sold and only means anything in combination), so folding them into one screen would have meant either a sellable dossier or a zero-value secret the Secrets panel would then need to learn to hide. The board is read-only, the same discipline `ObjectivesPanel` uses. The rail tab only appears once the board has something on it — the same conditional inclusion the Estate tab already uses, and for the same reason: an always-present tab reading "nothing pinned here yet" for four chapters is worse than no tab.
>
> **Phase 12 note, confirmed 2026-07-23:** the interactive guided tour (`components/GuidedTour.tsx`, not itself a design-doc screen — a coach-mark overlay added post-Phase-11) grew from covering only the Map/Market trade loop to also spotlighting Household (assignments), Dispatches (courier investment), and the Ledger (writing a bill), and is now gated to run after Chapter 0 completes rather than at week 0, since Chapter 0 owns the player's literal first moves now. Insurance, Houses, and Secrets remain mentioned only narratively in its closing card, not forced through — the same "don't force a screen's every feature" restraint Phase 11's own note above already used for the Venture planner.

Aesthetic direction for later: manuscript and counting-house, ink on paper, red wax accents, no fantasy chrome. Read /mnt/skills/public/frontend-design/SKILL.md before building UI.

---

## 12. BUILD PHASES

Phase 0: Audit Thrash Margin, produce the REUSE/ADAPT/IGNORE report, set up monorepo, extract shared engine modules only if clean. Deliverable: report plus empty running niccolo app shell.

Phase 1: Clock, map graph with 12 Chapter-1 cities, movement of one ship and one courier, save/load. Playable: sail Bruges to Venice and watch weeks pass.

Phase 2: Trade core. Goods, local prices, buy/sell, cargo, price drift. Playable: profitable triangle run.

Phase 3: Information layer. News items, latency, stale prices, courier investment. This inverts Phase 2: hide live prices behind received news. Playable: lose money on stale information, then fix it with couriers.

Phase 4: Credit. Bills of exchange, maturity ladder, deposits, loans, insolvency sequence, multi-currency. Playable: leverage a venture and survive the ladder.

Phase 5: Characters and assignments. Roster, skills, postings, loyalty, Conscience.

Phase 6: Event engine. Data-driven triggers, choices, effects, flags. Author 10 test events.

Phase 7: Chapter 1 content pack complete: full Niccolo Rising arc, Bruges start to partnership end. First real playthrough.

Phase 8: AI houses v1 (Medici, St Pol interests, one Genoese) plus agents and counter-intelligence.

Phase 9 onward: one chapter content pack per phase, adding systems as chapters demand them (production assets in Ch3, expedition/disease clock in Ch4, evidence board full UI in Ch5, mass logistics in Ch6).

Rule for every phase: content in JSON, logic in code, and the owner must be able to open the game and play the new slice unaided.

> **Seeded dice, 2026-12-13:** `sim/` no longer calls `Math.random` (the first step of online play, `multiplayer-scope.md` §4.3). Every roll comes from a stream `processAction` opens on the new `GameState.rngSeed` (`sim/rng.ts`, mulberry32, as in The Tea Race), passed as `rand` to each function that rolls, and the stream's end position is the next state's seed; an action that rolls nothing leaves it alone. The three id makers (obligations, agents, market events) now draw from the same stream instead of module-level counters, so the engine keeps no state between calls. A new game's seed comes from its id unless one is given; a save from before the field takes one from its id on its first roll. No probability changed, only where the numbers come from, so a game plays the same but is now repeatable: `scripts/drive-replay.ts` (in `npm run drive`) scans the source for clocks, `Math.random` and module state, and plays campaign and free-play games twice from one seed, and from a JSON save resumed mid-way, requiring identical results. The tests that used to pin `Math.random` now pass a `rand`; the metering-beats-dumping check now holds on five seeds rather than one pinned roll. Earlier notes in this document that mention forcing `Math.random` describe how those features were verified at the time.

> **Refusals give the state back, 2026-12-17:** an illegal order (no such ship, not enough cash, a closed city) used to throw a plain `Error` that the save hooks caught to show its message. Each of the 104 now throws a `Refusal` (`sim/refusal.ts`), and `processAction` returns the state it was given, the same object, as every other game's engine does; `tryAction` returns the state and the reason together, and is what the two save hooks call, so the screen shows the same sentence as before and nothing is saved for a refused or empty order. Any other error is a bug and is still thrown. `scripts/drive-refusals.ts` (in `npm run drive`) refuses every order type on a deep-frozen state, checks the same object comes back with a reason and untouched dice, refuses values no screen sends (text, fractions, negatives, NaN, unknown ids and order types), and checks a broken state is thrown rather than passed off as a refusal; with the catch removed it fails 43 ways.

> **The week split into world and houses, 2026-12-19:** `advanceWeek` is now `advanceWeekForHouses([state])`, which advances any number of houses sharing one world in four stages (world calendar and rates; each house's dues; the shared market and the rivals; each house's voyages, intelligence and news), for online houses (`multiplayer-scope.md` §9). With one house the rolls come in the old order and every result is identical: `scripts/drive-golden.ts` checks fingerprints of five whole games recorded before the change. That fixture (`scripts/golden-banco.json`) now guards every change to the engine: a change meant to alter play re-records it with `--record`, deliberately, and says so in the commit. Buying still does not move a market, only selling (see `buyGood`); with several houses, each house's sales move its own copy during the week and are pooled at its close.

> **Online rules, 2026-12-19:** `sim/online.ts` holds Banco's online play (`multiplayer-scope.md` §9, phase 3 step 5): one free-play world, two to four houses, every house giving its week's orders through the single-player engine and ending its week, the week turning once the last is in. Each house sees only itself and, of the others, what free play shows of a rival. A house whose player leaves or runs out of time is kept by a steward who sells what its ships carry and brings them home. The goal is free play's, judged across houses and rivals together. Tested by `scripts/drive-online.ts`. Served since 2026-12-19 by `api/game/match.ts` (`/api/play/niccolo?op=...`, tested in `npm run test:api`), and played in the browser from the lobby's free-play Online choice: `/match/:id` (`pages/MatchRoute.tsx`), the game screen's `online` mode with "End my week" and `components/OnlineStrip.tsx`, driven by `hooks/useBancoMatch.ts`.

---

## 13. CONTENT AUTHORING NOTES FOR CLAUDE CODE

- Write all scripted event prose in original words. Summarise and dramatise the novels' incidents; never reproduce Dunnett's sentences. The owner holds the books; the game should evoke, not transcribe.
- Historical events (Trebizond 1461, Tolfa 1462, Famagusta siege, Charles the Bold's death January 1477, Scottish court politics) should be dated accurately; check dates during authoring rather than guessing.
- Tone: dry, precise, adult. Humour through understatement. No modern idiom in event text.
- Numbers should feel period-real: prices in groots and ducats, a dyeworks job worth tens, a condotta worth thousands, the Trebizond cargo worth a fortune.

## 14. SCOPE CONTROL

Chapters 1 to 3 are the game. Build those to full quality before any Chapter 4+ content. If only Chapter 1 ever exists at high polish, the project has succeeded. Do not scaffold all 8 chapters thinly.

> **Phase 11, confirmed 2026-07-22:** Phases 0-10 shipped Chapters 1-3 complete, at which point Section 12's own phase list (which implies Phase 11 continues into Chapter 4, "Scales of Gold") directly conflicts with this section. Flagged before starting; the owner confirmed this section governs — Phase 11 became a Chapters 1-3 quality pass (cargo insurance/voyage risk per §4, the map SVG height regression noted since Phase 7, the api tsconfig JSX noise noted since Phase 10) rather than Chapter 4 content. Chapter 4+ work stays paused until explicitly requested, regardless of what Section 12's phase numbering would otherwise suggest comes next.
>
> **Standing position as of Phase 25, 2026-08-22: the campaign is finished.** All eight chapters ship,
> Chapter 0's prologue included. Section 14's original worry — thin scaffolding across eight chapters
> instead of depth in three — did not materialise: each chapter shipped complete, with its own content
> pack, its own verification driver, and a system the design doc actually asked of it. What remains is
> systems work, not story: warehousing, free-play with AI rivals, and fleet growth. This section's
> discipline has done its job and no longer gates anything.
>
> **Standing position as of Phase 19, 2026-07-30:** the Phase 11 hold was lifted for Chapter 4 (Phase 13) and again for Chapter 5 (Phase 19), each time by the owner asking for that chapter by name. The rule this section establishes still holds in the form every chapter phase since has restated: **reaching a chapter is not authorization for the next one.** Chapters 6, 7 and 8 are unbuilt and stay unbuilt until asked for.

## Accounts — no guest path

**A signed-in account is required to play. There is no guest route and none is to be added back** —
one existed and was deliberately removed. The lobby's `if (!user)` check is *presentational* (it
reads `tm_user` from localStorage and can be satisfied from the browser console); the real boundary is
`getUser(req)` in the API's `_lib/auth.ts`, which verifies a Bearer JWT against `JWT_SECRET` and 401s
without one. Do not weaken either half for local development — set `tm_user` in the console instead.

See `CLAUDE.md` at the repo root, and §4a of `tea-race-design.md` for the full reasoning.

### 2026-12-25: A phone on its side

The header took 280 of a sideways phone's 390px, leaving a 110px strip of chart, and the default framing
put Antwerp under the "Objectives & counsel" button: the guided tour's step 4 asked for a tap that could
not land. On a screen 500px tall or less the header now packs as it does on an upright phone and the
portal bar drops its list of games while a campaign is open (about 200px of chart), and a city the tour
points at is brought clear of the buttons over the chart (`revealCityId`, `MapView.tsx`). Only the full
tour matrix plays this shape; it now runs every night.
