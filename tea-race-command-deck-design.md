# The Tea Race: the Command Deck redesign

Owner brief (2026-12-20): make the Tea Race far more interactive and make it look and feel like a
real-time strategy game while it stays turn based. Style direction: "Republic of Pirates meets
Boreen". Full visual suite.

## 0. Reading of the brief

- **Turn based stays.** No rule changes in phases 1 and 2. The sim (`src/sim/`) is pure and the
  harness (`npm run drive`) must report exactly what it reported before. Everything here is
  presentation and input until phase 3, and phase 3's rules go behind toggles that every preset
  states explicitly (invariant 3).
- **RTS feel means the grammar, not the clock.** Resource bar along the top, minimap, units you
  select on the map with a ring, a command card of actions for the selected unit, hotkeys for
  everything, an alert feed you can click to jump to, floating numbers where money changes hands,
  a living sea. The turn bar becomes the "end turn" control an RTS player expects.
- **Style.** Read as a golden-age-of-sail Caribbean strategy look: turquoise shallows into deep
  navy water, sand and jungle-green coasts, carved and varnished wood frames, brass fittings, rope
  edging, wax seals, hand-lettered names. "Boreen" is not a reference that could be pinned down;
  it is read as the weathered, hand-made, folk-painted texture to set against the pirate gloss.
  **All art is original** (inline SVG and CSS), inspired by the genre, copying no existing game's
  assets, layout or trade dress. Send a reference image to tighten the Boreen half.
- **Both modes.** Light mode is a sunlit chart table; dark mode is the same table by lantern light.
  Every colour is a token in both blocks of `styles.css`.
- **Reduced motion.** Every animation goes through `lib/motion.ts` (`usePace`, the Motion toggle)
  and stops under `prefers-reduced-motion` or Motion: off.

## 1. Constraints carried from CLAUDE.md

- Sign-in gate untouched (`pages/Lobby.tsx`). No guest path.
- Tour targets are element ids and must survive: `roll-button`, `cast-off-button`,
  `buy-share-button`, `ship-button-<id>`, `ledger-port-<id>`, `contract-card-<id>`,
  `load-cargo-<good>`, `land-contract-<id>`, plus whatever `turnBarTarget` returns.
  `npm run tours -- tea-race --quick` after any change to the game screen.
- `npm run check:ui` (375 and 1440, light and dark): no sideways scroll, WCAG AA text, 40px phone
  targets. `npm run check:loading` if `index.html` or the palette changes.
- Controls from the shared kit (`lib/Kit.tsx`). Never edit generated copies in `src/lib/`.
- Hooks before early returns. Load the page after adding one.

## 2. The screen, phase 1

```
+--------------------------------------------------------------------------------+
| [seal] Shot  R4  |  £1,240  |  3 sh  |  2/3 ships  |  NE monsoon  | menu      | resource bar
+----------+---------------------------------------------------------+-----------+
| alerts   |                                                         |  exchange |
| feed     |                 the living chart                        |  / fleet  |
| (click   |      ships as sprites, selection ring, course flags,    |  panels   |
|  to jump)|      wakes, gulls, port forts with flags                |  (as now) |
|          |                                                         |           |
+----------+---------------------------+-----------------------------+-----------+
| minimap  | selected ship: portrait,  | command card (3x3):         | END TURN  |
|          | class, hull, cargo slots  | Roll  Cast off  Load  Sell  | (roll /   |
|          | as goods icons, captain   | Insure  Hold  Centre  Next  |  done)    |
+----------+---------------------------+-----------------------------+-----------+
```

On a phone the bottom deck collapses to one row (portrait, three command buttons, end turn) and the
minimap and alert feed hide behind toggles.

## 3. To do

Status: [ ] open, [~] in progress, [x] done.

### Phase 1: the Command Deck (presentation only)

Visual identity (agent C)
- [x] New palette tokens, light and dark: sea-deep, sea-shallow, sea-foam, sand, jungle, wood,
      wood-dark, brass, rope, seal-red, parchment, ink. AA contrast checked on HUD text.
- [x] Carved wood and brass frame styles for HUD panels (CSS: gradients, inset borders, rivets).
- [x] Original ship portraits per class for the selection panel (SVG, captain colour on the flag).
- [x] Goods icons for all nineteen goods in `goods.json`, for cargo slots.
- [x] Captain banners and a wax-seal emblem for the resource bar.
- [ ] `index.html` CSS loader recoloured to the new tokens (not needed while `--ui-ground` is unchanged).

The living chart (agent A, `MapView.tsx` only)
- [x] Sea painted as depth bands (shallows ring every coast), drifting wave texture, foam on coasts.
- [x] Coasts painted sand to jungle; mountains and palms as light hand-drawn marks.
- [x] Ports as forts or towns with a fluttering flag; hover shows a tooltip card (prices, berths).
- [x] Ships as clipper sprites under sail, heeled to the wind, bobbing, with a wake when moving.
- [x] RTS selection: click a ship on the chart selects it (ring under the hull), hover highlight.
- [x] Course plotting shows flag waypoints and a dashed animated line, labelled in sail points.
- [x] Route flags in turns rather than sail points (needs the ship's speed passed to the chart).
- [x] Port hover card reachable from the keyboard (ports are not focusable yet).
- [x] Ship name labels collide with port names at a crowded home port.
- [x] Floating text where money moves: "+£240" at the port, red for pirates and storms.
- [x] Props for the HUD: `onShipClick`, `onViewChange` (visible chart rectangle) and `jumpTo`.
- [x] Keyboard pan (arrows, WASD) and zoom (+, -) when the chart has focus.

The HUD (agent B, `GameScreen.tsx` plus new components)
- [x] `ResourceBar`: money, shares, ships, round, season and wind, stage, with change pulses.
- [x] `Minimap`: whole world, every ship as a dot in captain colour, viewport box, click to jump.
- [x] `CommandDeck`: selected ship panel (portrait, class, cargo slots as icons) and a command card
      whose buttons call the same handlers the existing panels call; disabled reasons shown.
- [x] `AlertFeed`: the turn's events (arrivals, sales, storms, pirates, rivals landing) as clickable
      items that jump the chart.
- [x] End-turn button styled as the RTS primary action; still the tour's turn-bar target.
- [x] Hotkeys: R roll, Space end turn, Tab next ship, 1-3 select ship, C centre, E exchange,
      F fleet, Esc deselect, ? shows the key sheet. Never fire while typing in a field.
- [x] Existing panels, launchers and every tour id kept and working.

Verification (lead)
- [x] `npm run check` green (typechecks, drive unchanged).
- [x] `npm run tours -- tea-race --quick` green.
- [x] `npm run check:ui -- tea-race` green in both modes at 375 and 1440.
- [ ] Screenshots before and after in this document's build log.

### Phase 2: more to do between rolls (presentation and input, no rules)

- [x] Drag-select (box) your ships; shift-click adds to selection; group orders apply to each.
- [x] Queue orders: plot a multi-port route and the ship follows it across turns (client-side
      intent, issued as the same legal actions each turn; nothing new in the sim).
- [x] Rival intel on hover: their cargo, likely destination, the commissions they can land.
- [x] Port screens as a scene: quay illustration, warehouse stacks per good, harbour master (seven regional quays, `port/`).
- [x] Sound pack (bells, rigging, coins, storm), off by default, its own toggle.
- [x] Animated weather layer: storm cells drifting, rain, lightning flashes on severe storms.
- [x] Rival turns replayed as RTS action: their ships move, sell, and the feed narrates.
- [x] Victory and defeat screens as full scenes.

### Phase 3: rules that make it play more like an RTS (each behind a toggle)

- [x] ~~Fog of the sea: you see rival ships only near your own ships (6 sail points), at quays where
      you keep an agent, and at the home port (`sim/fog.ts`, `fog`; staged with the dangers; rules
      side built 2026-12-20, see `tea-race-design.md` session 20; chart veil and HUD hiding are the
      chart and HUD agents' part; last-seen ghosts and stale remote prices not yet built).~~
      REMOVED by the owner's decision, 2026-12-21 (`tea-race-design.md`, build log, "Fog of the sea
      removed"); git history before that change keeps it.
- [x] Contested quays: berths per port (3 great, 2 elsewhere, home unlimited); a ship at a full
      quay waits in the roads or bids the harbour price to put out the ship lain longest idle
      (`sim/quays.ts`, `contested`; merchant's game and full race, staged with the race; rules side
      built 2026-12-20, see `tea-race-design.md` session 21; berth pips, anchored sprites and the
      Bid command are the chart and HUD agents' part).
- [x] Escorts and privateers: hire an armed escort, or arm a ship to raid a rival's cargo.
- [x] Port upgrades: buy a warehouse or agent in a port for cheaper loading and early news.
- [x] Each lands in `rules.ts` with every preset stating it, its own harness section in
      `scripts/drive.ts`, and a design entry in `tea-race-design.md`.

## 4. Build log

### Session 1 (2026-12-20): brief, plan, phase 1 started

Plan written; phase 1 split across three agents with disjoint files (A: `MapView.tsx`; B:
`GameScreen.tsx` and new HUD components; C: `styles.css`, `Art.tsx`, `index.html`), the lead
integrating and verifying.

### Session 1, later: "more premium, like Boreen"

Owner review of the first integrated screen: right direction, not premium enough. Boreen is a
daily Irish trivia game whose polish is in its illustration: soft layered scenery, little animals
hopping landmark to landmark, a calm screen. That is the quality bar; no assets are borrowed.

Premium pass, added to phase 1:

The chart (agent A)
- [x] Soft painted coasts: feathered shallows glow, one crisp foam line, land shadow on the water.
- [x] Land with relief and light from the top left, paper grain, muted greens.
- [x] Illustrated landmarks at signature ports (lighthouse, pagoda, palms, Table Mountain, dome).
- [x] Lanes quiet by default; distances only on the selected ship's legs, the route and hover.
- [x] Refined labels; berthed ships no longer cover port names.
- [x] Ships at sea can still sit over a port name; port names clip at the chart's left and right edges.
- [x] Floating money text and the ship name overlap at a crowded home port.
- [x] Dark-mode relief is flatter than light; cloud shadows and the passage trail are faint.
- [x] Add `--tr-cloud-shadow` and `--tr-vignette` to both blocks of `styles.css` (chart runs on fallbacks).
- [x] Ambient life: gulls, a whale spout, dolphins, drifting cloud shadows (parallax).
- [x] Sailing as a hop: arc, fading trail, splash on arrival.
- [x] Crisper illustrated clipper with a water shadow; size capped at high zoom.

The chrome (agent C)
- [x] One display serif and one humanist sans with tabular figures; no monospace in the HUD.
- [x] Wood on the outer rails only; inner panels as soft parchment cards with layered shadows.
- [x] Command buttons with light, bevel, icon, engraved hotkey chip and a springy press.
- [x] Brass counters in the resource bar with icons; AA in both modes.
- [x] The end-turn seal as the hero control.
- [x] Coin burst, counter roll, card entrance; all under the motion rules.
- [x] A matching icon set for the command card and the resource bar.
- [x] Guided-tour card restyled to the new cards (`GuidedTour.tsx`; unowned this round).
- [x] Fold the old stage strip into the resource bar (it duplicates the stage counter).
- [x] Remove the `!important` bridges in `styles.css` (header and launcher bridges gone; zoom buttons remain).
- [x] Event cards: `.tr-event-stack` should clear the deck itself, then drop the lifting wrapper in `GameScreen.tsx`; the new position is unchecked.
- [x] Log entries carry no port field, so the alert feed finds ports by name in the text.

### Session 1, verification

- Harness: `npm run drive` (Tea Race) 492,067 checks passed, 0 failed, output identical to the
  baseline taken before any change. The rules did not move; `src/sim/` is untouched.
- Tours: `npm run tours -- tea-race`, the full 32-run matrix, 0 problems.
- UI: `npm run check:ui -- tea-race` 32/32 (375 and 1440, light and dark: contrast, tap targets,
  sideways scroll, page errors).
- Loading: `npm run check:loading -- tea-race` 27/27.
- Whole repo: `npm run check` passed (every typecheck and all fourteen suites, 0 failures).
- Screenshots: before is the plain parchment chart with floating panels; after is the Command Deck
  (resource bar, painted chart with landmarks, alert feed, minimap, ship card, command card, seal).

### Session 2 (2026-12-20): fix every open item, start phase 2, design bible

Owner: fix all of them and keep going; run a separate channel for a full, detailed design of each
game element.

Round 3, four agents, disjoint files:
- A, the chart (`MapView.tsx`, `map/`): port names under ships at sea and clipped at the edges, the
  money float over ship names, dark-mode depth, the zoom buttons' bridge, route flags in turns,
  keyboard port cards; phase 2 weather layer, rival intel card, chart pulses for rival turns.
- B, the screen (`GameScreen.tsx`, `hud/`, `GuidedTour.tsx` styling only, `styles.css`, `theme.ts`):
  the stage strip folded into the Stage counter, the tour card restyled, event cards clearing the
  deck, cloud and vignette tokens; phase 2 sound, narrated rival turns, standing orders, victory and
  defeat scenes.
- D, ports (`PortPanel.tsx`, `Art.tsx`, `port/`): illustrated harbour scenes by region, warehouse
  stacks, harbour master, berthed ships.
- E, design channel: `tea-race-element-design.md`, every element specified, with a gaps register.

Drag-select and group orders wait for the next round: they need the chart and the screen changed
together.

Round 3 results: A (chart) and B (screen) finished every item: port names clear of ships and
edges, floats stacked above berths, dark relief and lantern chrome, stage strip folded into the
Stage counter, tour card restyled, event cards clear the deck, turn flags, keyboard ports, storm
cells, rival intel card, chart pulses, sound, narrated rival turns, standing orders, end scenes.
E delivered `tea-race-element-design.md`: every element specified, 40-item gaps register.
Lead fixed the victory heading ("You carry the company") and widened the tour driver's match.
Open: the sim's own log line still reads "You carries the company" (rules code, left alone).

Round 4, from the gaps register: A closes the chart gaps (light palette in dark mode, mark
contrast, one sprite per class, hover card, fort states, landmarks, deep water) and adds the
marquee; B closes the HUD gaps (feed grouping, phone seal, a command card that acts, replay
state, accessibility items) and builds group orders; F restyles every old panel and the lobby
into the card language (G-10); D finishes port scenes, goods icon contrast, matched ship art.

Round 4 progress: D finished port scenes (seven regional quays, goods stacks, harbour master,
berthed ships), goods icons at 3:1 in both modes, one rig language for portrait and profile, the
wax seal in the display serif. Lead fixed verb agreement for plural goods in the harbour master's
lines. F restyled every old panel, the event cards, handover card, Gazette, news line and lobby
into the card language (G-10, G-01, G-31, G-35, G-17); the lobby's sign-in gate and access check
are unchanged (diff checked by the lead).
- [x] Captains table: confirm the LVL column is not clipped at 300px (an earlier shot showed it cut).
- [x] Lobby presets as picture cards; collapsible panel sections (design 5.14).
- [ ] Harbour scenes: dark-mode depth; the bubble covers Table Mountain at narrow widths; rivals
      at the quay.

### Session 2, round 4 results and verification

- A (chart): every colour a mode-aware token (no light hex on dark water); 3:1 keylines under the
  selection ring, pirate lanes and wind; one sprite per ship class; the port card as the standard
  card, on touch by press-and-hold; fort states (target, struck, race, land-now, commission,
  errand, agent); distinct landmarks; a deep-water band; one line weight; the marquee and group
  rings; labels clear of the zoom buttons and compass, widths measured.
- B (screen): grouped alert lines; phone seal never wraps; a command card that acts (Cast off,
  Load, Sell, Insure, Crack on, Repair, Buy a ship, More) with hotkeys O L S I K P B V; stable
  buttons; a waiting seal during rival turns; the accessibility items; news and declaration folded
  into an "In force" block; group selection and group orders.
- F (panels): every old panel, the event cards, handover card, Gazette and lobby in the card
  language; captain ink at AA; banners for captains; drawn icons for text glyphs.
- D (ports): harbour scenes; goods icons at 3:1 in both modes; matched ship art.

Lead integration fixes:
- `--tr-struck` token; struck ports passed to the chart.
- The tour driver's game-over match had been widened to "carry the company", which the Counting
  House also says ("To carry the company you need..."), so every run read as game over. Tightened
  to the exact headings.
- React warned on every chosen tile (the `border` shorthand with a `borderColor` override); the
  tile and goods chip now use longhands.
- Lost roll during the rivals' replay: the click skips the replay in the capture phase, the seal's
  label redraws at once, and a click aimed at the removed inner span never reached onClick. The
  seal's children are now transparent to the pointer.
- The restyled tour card is taller and, on a phone, came down over the end-turn seal; the card's
  placement now treats the command deck's top as the floor for targets above it.

Verification: `npx tsx scripts/drive.ts` 492,067 checks passed (identical to baseline); tours
(tea-race, 32 runs) 0 problems; check:ui tea-race 32/32; check:loading tea-race 27/27.

Still open:
- [x] Ctrl+1-3 saved groups; phone "More" lives in the Menu only.
- [x] Replay: the grouped line and the "now" narration can repeat each other.
- [x] Berthed ships can cover each other's names; on a phone the top ship name can sit under the
      fleet launcher (the chart has no top inset).
- [x] Rival ships still fly the swallow-tail (bible 4.16 asks for a plain triangle).
- [x] The sim's log reads "You carries the company" (rules code, untouched).
- [x] Retire `NewsBanner.tsx` and `EraBanner.tsx` (labels moved to `ruleLabels.ts`).
- [x] Landing page and email pictures still show the old screen (G-42).
- [x] Phase 3 rules, staged in the full race's later eras (design bible section 8).

### Session 2, round 5 results

- H: fog of the sea in the rules engine (`sim/fog.ts`), staged from era II in the high seas and full
  presets; AI reads rivals only through it; 138 new harness checks, existing 492,067 unchanged;
  fog lengthens full games by about 6 rounds over 150 seeds, win split within noise. Server keeps
  the toggle; `npm run test:api` 995 passed.
- A: sea-fog veil; unseen rivals not drawn; one name per crowded quay with a "+N" list; top inset;
  rivals fly a plain triangle.
- B: fog across the minimap, feed, chronicle, Gazette and replay; Fog chip; saved groups on
  Ctrl+Shift+1-3 (Ctrl+1-3 belongs to the browser); phone More sheet; replay no longer repeats.
- G: landing and email pictures replaced with the Command Deck.
- Lead: "You carry the company" in the sim's victory log; NewsBanner retired; the rival fleets
  panel says "out of sight" rather than "no ships" under fog.

Verification: drive 492,205 passed; tours 32 runs, 0 problems; check:ui 32/32; check:loading 27/27.

- [x] Ctrl+1-3 saved groups (as Ctrl+Shift+1-3); phone More.
- [x] Replay: grouped line and "now" narration no longer repeat.
- [x] Berthed ships covering each other's names; phone top inset.
- [x] Rival ships fly a plain triangle.
- [x] The sim's victory log grammar.
- [x] Landing and email pictures (G-42).
- [x] Phase 3: fog of the sea. (REMOVED by the owner's decision, 2026-12-21.)

Still open:
- [x] Ships at sea sailing close together still overlap each other's names (Cape Town and Bombay
      in the landing picture); retake the pictures once fixed.
- [x] Fog memory: last-seen ghosts, unvisited ports at half strength, "prices as of round N"
      (sim side built 2026-12-20: `Captain.sightings` / `visited`, readers `lastSightings` and
      `portMemory` in `sim/fog.ts`; see `tea-race-design.md` session 21). (REMOVED by the owner's
      decision, 2026-12-21.)
- [x] Fog: the rival intel card is not fog-aware on the HUD side; replay summarises unseen moves
      one by one rather than "3 moves unseen". (REMOVED with fog, 2026-12-21.)
- [x] Owner decision: fog sight of 6 sail points hides about 90% of rival ships at any moment.
      (Decided 2026-12-21: fog removed altogether.)
- [x] Phase 3: contested quays, escorts and privateers, port upgrades (extend `hazards.agents`).
- [x] Lobby presets as picture cards; collapsible panel sections.

### Session 2, round 6 results

- H: fog memory (`Captain.sightings`, `Captain.visited`; readers `lastSightings`, `portMemory`;
  the AI still plays on present sight); contested quays (`sim/quays.ts`, toggle `contested`; on in
  the merchant preset from turn one and the full race from stage 4, round 31). Harness 492,343,
  every earlier line unchanged; 150-seed balance per preset moves nothing beyond noise.
- A: names of ships at sea laid out clear of each other and every sprite; ghosts; unvisited ports
  faded; "prices as of round N"; contested badge; ships in the roads at anchor.
- B: unseen rival moves summarised in the replay; ghosts on the minimap; "Bid for a berth" (H);
  pickers focus their first choice.
- F: lobby presets as picture cards; collapsible panel sections that reopen for the tour; rival
  fleets "last seen" lines; panels respect ships in the roads.
- Lead: PortPanel refuses lading, landing and quayside sales in the roads; the tour card covers
  the deck before it covers its target; landing and email pictures retaken.

Verification: drive 492,343; test:api 995; tours 32 runs, 0 problems; check:ui 32/32;
check:loading 27/27.

Still open:
- [x] Owner decision: contested quays on in new merchant games from turn one (bible table).
- [x] Owner decision: fog sight of 6 sail points hides about 90% of rival ships. (Decided
      2026-12-21: fog removed altogether.)
- [x] Ship names at the very left or right edge of a phone chart can be cut.
- [x] Two ships at almost the same spot overlap as sprites (names are kept apart).
- [x] The quay tag covers roads and berths together.
- [x] AI: does not avoid full quays when planning; a ship that cannot afford a bid waits.
- [x] Phase 3: escorts and privateers.
- [x] Phase 3: port upgrades (extend `hazards.agents`).

### Session 2, rounds 7 and 8 results

- Escorts and privateers (H, session 22) with the player's side (B: Escort G, Letter of marque M,
  Raid X) and the chart's (A: escort sloop, marque ensign, raid reach, berth pips).
- AI quay sense: avoids full quays, gives up the roads after two turns.
- Port upgrades (H, session 23) with the player's side (B: Establishments, warehouse block,
  Store / Take on U, early word for the helm) .
- Stalled-game fix (H, session 24): the quay sense made an empty ship read her own full quay as
  full and shuttle between two sources; fixed in `bestRunForEmptyShip`; `testNoStalls` plays every
  preset to round 300; a 624-seed sweep per preset now always reaches a winner.
- Chart performance (A): five composited layers, static layers anchored and moved by transform,
  loops culled to the pane, outline morphs instead of transforms. 375px at 4x CPU: idle median
  50 -> 16.7ms, pans and zooms about halved. The seal's breath is opacity only.
- Lead: tour card covers the deck before the target; a target clipped by its panel is scrolled
  into view; possessives read "your" for a solo game's "You"; early word reads "wanted there next".

Verification at 2fedc17: drive 492,640; test:api 995; tours 32 runs, 0 problems; check:ui 32/32;
check:loading 27/27; npm run check all passed.

Open:
- [x] Owner decisions: contested quays and port upgrades on in new merchant games from turn one;
      port upgrades at round 31 (no round-25 era); wake and pennant flutter on the selected or
      hovered ship only (performance).
- [x] Safari does not animate CSS `d`: flags, blow, dolphins and gull wings stand still there.
- [x] Chart: warehouses and wharves not drawn yet (props listed by B); the harbour scene does not
      draw the warehouse.
- [x] The In force block grows tall with several rules in force; latest alerts fall below the fold.
- [x] Desktop: B with More closed anchors the buy picker off screen (older issue).
- [x] A captain with one ship, no shares, no cash and arrears has no exit (separate, measured
      change if wanted). (Session 25: a composition with her creditors, `COMPOUND`; tea-race-design.md.)
- [x] Hot-seat screenshots for early word. (The warehouse fog filter went with fog.)

### Session 3 (2026-12-21): fog of the sea removed by the owner's decision

The owner decided to remove fog of the sea entirely. The rule (`hazards.fog`, presets, stage, lobby
row, API key), fog memory (`Captain.sightings` / `visited`), `sim/fog.ts`, the chart's veil and
ghosts, unvisited ports' faded names and "prices as of round N", the HUD's fog filters (minimap,
alert feed, chronicle, Gazette, event cards, replay grouping, the Fog chip and In force line) and
RivalFleets' "out of sight" and "last seen" lines are gone; old saves drop the fields on load. The
chart has four composited layers now (the fog layer went). Contested quays, privateers and port
upgrades play exactly as they did in fog-off games. Details, and the harness's numbers before and
after, in `tea-race-design.md`'s build log. The Phase 3 and fog memory items above are marked
REMOVED rather than deleted, and the fog sight decision is off the open list.

### Owner decisions, 2026-12-21

- Fog of the sea: removed from the game (see the Session 3 entry above and tea-race-design.md).
- [x] Merchant game keeps contested quays and port upgrades from the first turn.
- [x] Port upgrades arrive in the full race at round 31 (era III); no round-25 stage is added.
- [x] Wake and pennant flutter animate on the selected or hovered ship only (performance on slow
      phones); every hull still bobs.

### Session 3, round 9 results

- H (session 25): composition with creditors for a broke captain, inside the wages and loans rules
  (board and high seas unchanged); drive.ts typechecks on its own. B: its counting-house button,
  confirmation, mortgage display, prompt and cards.
- A: Safari transform fallbacks for every outline morph; warehouse and wharf marks on forts, ships at
  their owner's jetty, port card rows; port names keep a gap from ships and tags.
- B: In force as a chip row with Explain; hotkey pickers anchored to something visible; the harbour
  scene draws her warehouse and jetty; early word confirmed helm-only in hot-seat.
- Lead: phone reasons break between words only.

Verification at 21742c4: drive 492,525; test:api 995; tours 32 runs, 0 problems; check:ui 32/32;
check:loading 27/27; npm run check all passed.

Genuinely open now:
- [x] Log entries carry no port field, so the alert feed finds ports by name in the text.
- [x] Harbour scenes: dark-mode depth; the bubble covers Table Mountain at narrow widths; rivals at
      the quay; a ship at the wharf beyond the three drawn loses its jetty.
- [x] Move RULE_LABELS and roman out of EraBanner.tsx and retire it.
- [x] Chart: a third wharf at one port can run along the coast; a very full port card can reach the
      bottom edge.
- [ ] Safari verified only by forcing the fallback in Chromium (no WebKit here).
- [ ] Owner decision: round-30 leader tie-break by worth (a measurement change: 8/20 to 10/20).

### Session 3, round 10

- H (session 26): every place-bound log entry carries `LogEntry.port`; reader `portOfLog` in
  `sim/logPort.ts` (falls back to names for old entries); largest save 86 KB.
- B: harbour scenes with night depth, a one-line bubble on narrow scenes with landmarks clear of it,
  rival ships at the quay, the wharf ship always drawn; EraBanner retired; the feed reads `portOfLog`.
- A: wharf plan per port (13 jetties on land before, 1 after, Alexandria's fourth); port cards
  measured and capped with an inner scroll; names that would slide far try other sides; dark forts
  in a new `--tr-fort-stone`.

Open after round 10:
- [x] Berthed ships at some quays sit on land (the berth fan always opens north-east; needs a
      per-port seaward direction through shipCentre, roads, wharves, labels and pennants).
- [x] Lanes are straight lines, so ships and lanes cross land (needs per-leg waypoints in the sim's
      geography).
- [x] Crowded names at the fit zoom: Hong Kong under Bombay beside the fleet panel;
      Shanghai/Yokohama and Bombay/Calcutta touch.
- [x] Phone harbour bubble's tail touches the harbour master's hand.
- [x] Move `--tr-fort-stone` from the chart defaults into styles.css.

### Session 3, round 11: ships on land

- G: display-only lane waypoints (`src/content/legPaths.json`), `legPath`, `pointOnLeg`,
  `polylineLength`, `LAND_RINGS` in `sim/geography.ts`; `testLaneGeometry` samples every lane
  against the land: 33 of 49 legs crossed land before, none now; rules output identical.
- A: a seaward direction per port (`seawardOf`) for berths, roads, wharves, tags, names and pennants:
  berthed hulls on land 71 of 104 -> 0 at normal zoom; lanes, ships at sea, passages, routes and the
  raid reach follow the curves (`map/paths.ts`); Bombay/Hong Kong names no longer touch.

Open after round 11:
- [x] Alexandria (port point inland) still puts roads and wharf ships on land; Calcutta's 3rd and 4th
      wharves; odd single test points at Hamburg and New Orleans. (G, round 12: Alexandria, Calcutta
      and New Orleans drawn on their water's edge by nudge; Hamburg's Elbe stays narrow.)
- [x] Names still touching at the fit zoom: Bombay/Calcutta, Shanghai/Yokohama, Liverpool/Hamburg.
- [x] The minimap places ships on straight legs (use `pointOnLeg` in `hud/geo.ts`).
- [x] About 70ms once on first chart render for the seaward search (could be deferred or precomputed).
      (G, round 12: `seawardBearing`/`seawardReach` from checked-in `content/seaward.json`; A to switch.)
- [x] Move `--tr-fort-stone` into styles.css; phone harbour bubble's tail touches the master's hand.

### Session 3, round 12

- G: Alexandria, Calcutta and New Orleans display points moved onto the water's edge (rules
  unchanged, proved by a source scan and a full output diff); seaward bearings precomputed
  (`seawardBearing`, `seawardReach`, `src/content/seaward.json`, `scripts/build_seaward.ts`);
  lane quay margin tightened from 14 to 6 units.
- A: port names no longer touch at any width (375: 17 -> 0 frames with a problem; 1440: 61 -> 2,
  both "adrift" not touching); lane distances avoid names and forts; first-render seaward cost
  70-90ms -> about 1ms (`map/berthFans.json`, built by `buildBerthFans.ts`); fort-stone and struck
  defaults dropped.
- B: minimap ships on the lanes; fort-stone in styles.css; the phone bubble clears the master's
  hand at every width; the money figure never truncates; header controls as one brass strip;
  minimap veil and bigger dots; empty hold slots as dashed outlines.

Open after round 12:
- [x] Greyed-out command tiles cram icon, label and a two-line reason: shorter reasons, the full one
      on hover or long press (as phones already do).
- [x] Roads and wharf hulls still ashore at Alexandria, Calcutta and Hamburg (narrow waters).
- [x] A harness check that berthFans.json is not stale (recompute searchSeaward in drive.ts).
- [x] Lisbon's short-leg distances can sit under a ship lying at Lisbon.
- [x] 320px: Shares and Ships labels ellipsise; 1024px: the stage name ellipsises.
- [ ] A stray pid file at /a12-before-vite.pid (filesystem root) needs removing by hand; the safety
      check refused it.

### Session 3, round 13

- B: greyed command tiles as muted lacquer with a one-line short reason (derived from the full
  reason, `hud/shortReason.ts`) and the full reason on hover, focus, tap or long press; struck ports
  say so; narrow-width resource bar (320 and 1024 clean).
- A: narrow waters: roads and wharves at Alexandria, Calcutta and Hamburg close up into open water
  (hulls ashore at lifts 1 and 1.25: 0 / 0 / 0); lane distances avoid ships, tags and marks;
  `berthFansFile()` exported.
- G: harness checks that seaward.json and berthFans.json are current (fails naming the builder).

Open after round 13:
- [x] Zoomed-in (lift 1.8) berths ashore at Alexandria and New Orleans (6); experiments reverted.
- [ ] Ship sprites overlap in the narrow bays (12 pairs at lift 1, mostly Alexandria).
- [x] Wharves can lie 64 to 96 units out (Hamburg's near Liverpool at the fit zoom): cap the distance
      and rethink the wharf plan.
- [x] A few button labels ellipsise at 1024 and 320 ("Plot voy…", "Close fl…", "Cast …").
- [x] Phone (under 420px) hides the ship portrait in the deck row.
- [x] A harness check that every reason has a short form (SHORT_REASONS is exported).
- [x] Owner decision: round-30 leader tie-break by worth.

### Session 3, round 14

- A: wharves capped at the quay's fourth-berth distance (56 to 64 units; longest jetty 95 -> 62),
  shared jetties in narrow waters, a per-port ship scale (down to 0.8) where a crowd cannot fit,
  zoomed-in berths ashore at Alexandria and New Orleans 6 -> 0.
- B: short labels per tile width chosen by measurement (no label truncates at 320 to 1440), a
  phone ship badge, `testShortReasons` (59 refusals, each with a short form of at most 11
  characters; it caught three).

Open after round 14:
- [x] Extreme crowds at Hamburg, Alexandria, Calcutta still overlap (14 pairs in the all-at-once
      worst case; worst overlap 527 -> 385).
- [x] Wharves ashore at lift 1.8: 33; jetties can run under berth ships at Lisbon and Valparaiso.
- [x] Phone More card: "Damaged", "Nothing", "No damage" overflow at 320.
- [x] Owner decision: round-30 leader tie-break by worth.

### Session 3, round 15

- A: crowded quays stack their overflow as one hull with a "+N" chip opening the ship list (0
  overlapping pairs at lifts 1 and 1.25 in all 41,600 combinations, was 19,316); zoomed-in roads and
  wharves slide to water only above lift 1.25 (ashore at 1.8: wharves 31 -> 0, roads 10 -> 0); jetties
  avoid berthed hulls (46 -> 5 short grazes; Lisbon and Valparaiso 0).
- B: every short reason fits every tile at 20 widths (50,400 measurements, 0 overflows); the
  round-30 leader tie-break compares worth (10/20, was 8/20 in seat order); the deck no longer draws
  orders under End the turn at 721 to 999px, with a Minimap button for that band.
- Lead: "your" mid-sentence in the bid log line.

Known and accepted:
- A rival stacked under the viewer's selected ship cannot be raised to the top (selected stays
  visible; her card still pins).
- Six zoomed-in places jump while zooming (Havana, Foochow: water round a spit); some ships graze land
  at in-between lifts at or below 1.25 (would require moving ships at normal zoom).
- A stray file at /a12-before-vite.pid (filesystem root) needs removing by hand.
