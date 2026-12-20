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
- [ ] Route flags in turns rather than sail points (needs the ship's speed passed to the chart).
- [ ] Port hover card reachable from the keyboard (ports are not focusable yet).
- [ ] Ship name labels collide with port names at a crowded home port.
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

- [ ] Drag-select (box) your ships; shift-click adds to selection; group orders apply to each.
- [ ] Queue orders: plot a multi-port route and the ship follows it across turns (client-side
      intent, issued as the same legal actions each turn; nothing new in the sim).
- [ ] Rival intel on hover: their cargo, likely destination, the commissions they can land.
- [ ] Port screens as a scene: quay illustration, warehouse stacks per good, harbour master.
- [ ] Sound pack (bells, rigging, coins, storm), off by default, its own toggle.
- [ ] Animated weather layer: storm cells drifting, rain, lightning flashes on severe storms.
- [ ] Rival turns replayed as RTS action: their ships move, sell, and the feed narrates.
- [ ] Victory and defeat screens as full scenes.

### Phase 3: rules that make it play more like an RTS (each behind a toggle)

- [ ] Fog of the sea: you see rival ships only near your own ships and ports you have visited.
- [ ] Contested quays: two ships arriving at one port in a turn bid for the berth.
- [ ] Escorts and privateers: hire an armed escort, or arm a ship to raid a rival's cargo.
- [ ] Port upgrades: buy a warehouse or agent in a port for cheaper loading and early news.
- [ ] Each lands in `rules.ts` with every preset stating it, its own harness section in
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
- [ ] Ships at sea can still sit over a port name; port names clip at the chart's left and right edges.
- [ ] Floating money text and the ship name overlap at a crowded home port.
- [ ] Dark-mode relief is flatter than light; cloud shadows and the passage trail are faint.
- [ ] Add `--tr-cloud-shadow` and `--tr-vignette` to both blocks of `styles.css` (chart runs on fallbacks).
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
- [ ] Guided-tour card restyled to the new cards (`GuidedTour.tsx`; unowned this round).
- [ ] Fold the old stage strip into the resource bar (it duplicates the stage counter).
- [~] Remove the `!important` bridges in `styles.css` (header and launcher bridges gone; zoom buttons remain).
- [ ] Event cards: `.tr-event-stack` should clear the deck itself, then drop the lifting wrapper in `GameScreen.tsx`; the new position is unchecked.
- [ ] Log entries carry no port field, so the alert feed finds ports by name in the text.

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
