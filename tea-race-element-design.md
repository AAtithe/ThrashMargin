# The Tea Race: element design (the Command Deck design bible)

A full specification of every element of the Tea Race's Command Deck screen: what it is for, how it
is built, every state it can be in, its sizes, colours, type, motion, sound, input and accessibility,
the game state it reads, its edge cases and how far it is built. Written by the design channel
(agent E, session 2, 2026-12-20) beside `tea-race-command-deck-design.md` (the plan and to-do) and
`tea-race-design.md` (the rules and their history). Where this document and the plan disagree on
look, this document wins; where either disagrees with the rules document on rules, the rules win.

Original art only. The direction is a golden-age-of-sail Caribbean strategy game that stays turn
based but handles like a real-time strategy game, finished to the standard of Boreen (soft layered
illustration, small creatures moving landmark to landmark, a calm screen). No asset, layout or trade
dress is borrowed from any game.

---

## Contents

1. How to read this document
2. Global foundations
   - 2.1 Design principles
   - 2.2 Palette: every token, light and dark
   - 2.3 New tokens proposed
   - 2.4 Contrast register (computed)
   - 2.5 Captain colours (seat palette)
   - 2.6 Type scale
   - 2.7 Spacing and radius scale
   - 2.8 Elevation and shadow scale
   - 2.9 Iconography rules
   - 2.10 Illustration rules (line, light, region palettes)
   - 2.11 Motion principles and timing table
   - 2.12 Sound palette
   - 2.13 Accessibility baseline
3. The screen: layout at each breakpoint, and z-order
4. The chart
   - 4.1 The chart pane
   - 4.2 Sea and depth bands
   - 4.3 Swell (wave layer)
   - 4.4 Coasts and land relief
   - 4.5 Graticule and equator
   - 4.6 Lanes
   - 4.7 Distance labels
   - 4.8 Wind marks
   - 4.9 Piracy marks
   - 4.10 Storms and the weather layer
   - 4.11 Landmarks
   - 4.12 Ambient life
   - 4.13 Port forts
   - 4.14 Port labels and collision rules
   - 4.15 Port hover card
   - 4.16 Ship sprites
   - 4.17 The passage: hop, trail and splash
   - 4.18 Course plotting and waypoint flags
   - 4.19 Race marks and Admiralty pennants
   - 4.20 Floating money
   - 4.21 Chart pulses (rival actions)
   - 4.22 Compass rose and cartouche
   - 4.23 Zoom controls
   - 4.24 Keyboard pan and chart focus
5. The HUD
   - 5.1 Resource bar
   - 5.2 The bar's controls and the phone menu
   - 5.3 Stage counter (was the stage strip)
   - 5.4 News line and declaration banner
   - 5.5 Minimap
   - 5.6 Alert feed
   - 5.7 Ship card
   - 5.8 Command card
   - 5.9 End-turn seal
   - 5.10 Key sheet and the hotkey map
   - 5.11 Tooltips and titles
   - 5.12 Launchers and the panel shell
   - 5.13 The exchange panel
   - 5.14 Fleet and orders panel
   - 5.15 The port scene
   - 5.16 Hot-seat handover card
   - 5.17 Guided-tour card
   - 5.18 Event cards
   - 5.19 The Shipping Gazette
   - 5.20 Replay bar (rival turns)
   - 5.21 Victory and defeat scenes
   - 5.22 Lobby entry, loader and landing card
6. The art catalogue
   - 6.1 Ship classes: portraits and sprites
   - 6.2 Goods icons (all nineteen)
   - 6.3 Command icons
   - 6.4 Resource icons
   - 6.5 Captain banners
   - 6.6 Wax seal
   - 6.7 Coin burst
   - 6.8 Compass wind
   - 6.9 Vignettes, dice, tea chest, renown stars, hero
7. Phase 2 elements (presentation and input, no rules)
8. Phase 3 rule elements (each behind a toggle)
9. Verification map: which check proves which element
10. Inconsistencies and gaps register (ranked)

---

## 1. How to read this document

**Status key.** Every element ends with one of:

- **BUILT** (file path): in the committed code (`4dc6fe3`) and matching this design, or close.
- **PARTLY BUILT** (file path): exists, with the missing parts listed.
- **IN PROGRESS**: being built in the working tree by the round-3 agents at the time of writing
  (uncommitted files such as `map/labels.ts`, `map/Weather.tsx`, `map/ShipIntel.tsx`,
  `map/Pulse.tsx`, `hud/stage.ts`, `hud/standingOrders.ts`, `hud/useBoardEvents.ts`,
  `audio/sound.ts`). Judge them against this document when they land.
- **PLANNED** (phase 2 or phase 3): not started.

**Line numbers** are as read on 2026-12-20 while other agents were editing; prefer the named
function or constant, which is stable.

**Element template.** Each element is described under the same headings, in this order, and a
heading is left out only when it truly does not apply: Purpose, Anatomy, States, Sizes, Tokens,
Type, Motion, Sound, Interaction, Accessibility, Data, Edge cases, Status.

**Breakpoints.** Desktop 1440 by 900, laptop 1280 by 800, phone 375 by 812. The code's own
switches: `usePanelLayout` in `GameScreen.tsx` (sheet at 720px and below, one panel at a time at
1360px and below, narrower panels at 1100px and below) and the `@media (max-width: 720px), (pointer:
coarse)` rules in `styles.css`.

**Words.** "Token" is a CSS custom property in `src/styles.css`, handed out by `src/theme.ts`
(`UI.*`, `HUD.*`) or `src/components/map/tokens.ts` (`SEA`, `LANDC`, `KIT`). "Chart units" are the
SVG's own units (the sheet is `VB_WIDTH` 1600 by `VB_HEIGHT` 900, `sim/geography.ts`). `lift` is the
chart's enlargement factor that keeps marks legible when the chart is drawn small.

---

## 2. Global foundations

### 2.1 Design principles

1. **The chart is the game.** Everything else is a frame around it. The chart takes every pixel the
   HUD does not need; HUD cards float only where the chart is least informative (corners, the far
   left and right of the sheet) and fold away.
2. **Turn based, RTS grammar.** Select a unit, see its card, issue an order from a command card,
   press the one big button to end the turn. Hotkeys for everything a player does every turn. An
   alert feed that jumps the camera. A minimap. Floating numbers where money changes hands.
3. **Calm, not busy (the Boreen bar).** At rest the screen is still apart from slow ambient life.
   Motion is reserved for things that changed. No element animates in a loop unless it is ambient
   (sea, gulls, pennants) or is asking for the player's single next action (the breathing seal).
4. **Soft layered illustration, crisp information.** Painted things (water, land, clouds) are soft
   and baked; information (names, numbers, lanes, ships, rings) is vector and crisp at every zoom.
5. **One light, one line.** Light from the top left everywhere: land relief, ships' sails, forts,
   landmarks, buttons' lit top edges, the wax seal's sheen. One ink line weight for all chart
   illustration (section 2.10).
6. **Wood outside, parchment inside.** Carved wood and brass only on the outer rails (resource bar,
   command deck). Everything inside is a soft parchment card with a fine brass hairline.
7. **Two voices.** A book serif (`--tr-font-display`) for names and headings; a humanist sans
   (`--tr-font-ui`) for everything read at a glance, figures tabular. No third face, no monospace.
8. **Every colour is a token in both modes.** Light is a sunlit chart table; dark is the same table
   by lantern light, warmer and deeper, never merely inverted. No hex literal in a component.
9. **Two-tone marks on the sea.** Any coloured mark drawn on water (rings, flags, chevrons, pennants,
   storm cells) carries a dark keyline and a light face, so it clears 3:1 against at least one of
   its tones on every depth band in both modes (section 2.4 shows why one tone cannot).
10. **Information is never lost with the movement.** Under Motion: off or reduced motion every
    animation snaps to its end state, and anything that was only shown by moving (a pulse, a float)
    is shown still, or is said in the alert feed.
11. **The board is public.** Hover cards and intel cards only gather what is already public; nothing
    on screen leaks what the rules hide. (Fog of the sea, section 8.1, was REMOVED by owner decision,
    2026-12-21, so every ship is public again.)
12. **Presentation never touches the rules.** Phases 1 and 2 read state and dispatch the same legal
    actions the panels dispatch. `npm run drive` must report exactly what it reported before.

### 2.2 Palette: every token, light and dark

All values from `src/styles.css` (`:root` and `:root[data-theme="dark"]`). Roles say what the token
is for; anything used outside its role is listed in the gaps register.

#### 2.2.1 Portal chrome (`--ui-*`, shared vocabulary, Tea Race values)

| Token | Light | Dark | Role |
|---|---|---|---|
| `--ui-ground` | `#ece6d9` | `#0d1419` | Page ground behind everything; label halo on the chart |
| `--ui-panel` | `#f8f4eb` | `#141e25` | Older panel faces (to be replaced by `--tr-card` inside the HUD) |
| `--ui-panel-raised` | `#e6ddcb` | `#1b272f` | Older raised face; kit surface |
| `--ui-rule` | `#d4c9b3` | `#26343d` | Older hairlines |
| `--ui-rule-strong` | `#9d8f74` | `#4f626e` | Strong rules; scrollbar thumb |
| `--ui-text` | `#2a251e` | `#e6ddc9` | Body text on ground and panel; chart label ink |
| `--ui-text-soft` | `#5a5345` | `#93a3ad` | Secondary text |
| `--ui-text-faint` | `#645c4b` | `#80909a` | Tertiary text (still AA on panel) |
| `--ui-brass` | `#7d5412` | `#d09a4e` | Accent, focus outline, kit accent |
| `--ui-verdigris` | `#28665e` | `#6fb0a4` | The sea's accent in text (arrivals) |
| `--ui-ensign` | `#a8342f` | `#d0727b` | Red accent |
| `--ui-good` | `#376a2f` | `#7fb069` | Semantic good |
| `--ui-warn` | `#835a0e` | `#d9a441` | Semantic warning (awaiting orders) |
| `--ui-bad` | `#a8342f` | `#d0727b` | Semantic bad |
| `--ui-scrim` | `rgba(42,37,30,.45)` | `rgba(13,20,25,.78)` | Modal backdrop |
| `--ui-scrim-light` | `rgba(42,37,30,.18)` | `rgba(13,20,25,.35)` | Light backdrop (key sheet) |
| `--ui-cover` | `rgba(226,218,202,.97)` | `rgba(6,11,14,.92)` | Hot-seat cover, victory backdrop |
| `--ui-shadow` | `rgba(60,45,20,.22)` | `rgba(0,0,0,.55)` | Older drop shadow |
| `--ui-tint-verdigris` | `rgba(44,111,102,.08)` | `rgba(111,176,164,.07)` | Callout wash |
| `--ui-tint-warn` | `rgba(143,98,16,.09)` | `rgba(217,164,65,.09)` | Callout wash (declaration banner) |
| `--ui-tint-bad` | `rgba(168,52,47,.08)` | `rgba(194,96,106,.1)` | Callout wash |
| `--ui-tint-brass` | `rgba(139,94,23,.1)` | `rgba(208,154,78,.09)` | Callout wash (replay bar) |
| `--ui-bad-rule` | `rgba(168,52,47,.35)` | `rgba(208,114,123,.4)` | Rule round a bad callout |
| `--ui-hover` | `rgba(60,45,20,.07)` | `rgba(230,221,201,.07)` | Hover wash |
| `--ui-press` | `rgba(60,45,20,.14)` | `rgba(230,221,201,.14)` | Press wash |

The kit's `--kit-*` variables are all mapped onto these (`styles.css`, `:root`), so the dark block
needs none: `--kit-font` is `--tr-font-ui`, `--kit-radius` 8px, `--kit-accent` `--ui-brass`.

#### 2.2.2 The Command Deck (`--tr-*`)

| Token | Light | Dark | Role |
|---|---|---|---|
| `--tr-font-display` | Iowan Old Style, Charter, Palatino, Georgia, serif | same | Names, headings, the seal's words |
| `--tr-font-ui` | Seravek, Avenir Next, Segoe UI Variable, Inter, Noto Sans, system-ui | same | Controls, figures, labels |
| `--tr-sea-deep` | `#1d5878` | `#0a1c2b` | Open ocean; chart pane gradient edge; minimap water |
| `--tr-sea-mid` | `#2c86a6` | `#12394f` | Mid water; pane gradient centre |
| `--tr-sea-shallow` | `#5cc6c2` | `#1f6b74` | Shallows glow round every coast (baked) |
| `--tr-sea-foam` | `#eef8f1` | `#a8d2cc` | Surf line, wakes, swell, gulls, lanes, splash |
| `--tr-sand` | `#e9d39e` | `#8a744d` | Beach rim, sand wash on land, minimap land, deck crates |
| `--tr-jungle` | `#4d8038` | `#2f5a2e` | Land body |
| `--tr-jungle-dark` | `#2c5424` | `#19381c` | Land shade, relief dark |
| `--tr-wood` | `#8a5a32` | `#5a3a1f` | Rail wood (light stop), ship topsides, palm trunks |
| `--tr-wood-dark` | `#5c381b` | `#2e1a0b` | Rail wood (dark stop), fort outlines, route underlay |
| `--tr-wood-edge` | `#3a2210` | `#140a03` | Darkest edge; the chart's ink line; text on brass |
| `--tr-wood-grain` | `rgba(42,22,8,.16)` | `rgba(0,0,0,.28)` | Grain stripes on rails |
| `--tr-wood-shine` | `rgba(255,236,200,.22)` | `rgba(255,210,140,.14)` | Varnish highlight |
| `--tr-brass` | `#c8963a` | `#c9953f` | Brass fittings, counter rims, minimap frame |
| `--tr-brass-bright` | `#e8c574` | `#f0cc78` | Lit brass, course line, wind chevrons, commission glow |
| `--tr-rope` | `#c9a86a` | `#8f7448` | Fort stone, rope edging |
| `--tr-rope-dark` | `#8c6c38` | `#4f3d22` | Rope shade |
| `--tr-seal` | `#b3302a` | `#b83a2f` | Wax seal face, home flag, last course flag |
| `--tr-seal-dark` | `#6e1712` | `#6a1a13` | Seal shade and rim |
| `--tr-hud-panel` | `#f8f1e0` | `#231910` | HUD face (alias of card) |
| `--tr-hud-slot` | `#efe3c6` | `#170f08` | Sunk slots: counters, empty cargo, disabled buttons |
| `--tr-hud-text` | `#2b1c0e` | `#f2e3c4` | HUD text |
| `--tr-hud-text-soft` | `#5c4630` | `#c9b08a` | HUD secondary text, eyebrows |
| `--tr-hud-accent` | `#7a4b0c` | `#e8b860` | HUD accent text |
| `--tr-on-wood` | `#fff6e2` | `#f8eacb` | Text on wood buttons |
| `--tr-on-seal` | `#fff4dc` | `#fff1d6` | Text on the seal |
| `--tr-gain` | `#2c6527` | `#93c977` | Money in, gain pulse, float text |
| `--tr-loss` | `#a12d27` | `#ec8a7c` | Money out, loss pulse, pirate lanes |
| `--tr-select` | `#f2c94c` | `#ffd866` | Selection ring, focus outline in the HUD, minimap box |
| `--tr-select-glow` | `rgba(242,201,76,.45)` | `rgba(255,216,102,.4)` | Hover halo on command buttons |
| `--tr-gain-glow` | `rgba(44,101,39,.35)` | `rgba(147,201,119,.35)` | Gain pulse ring |
| `--tr-loss-glow` | `rgba(161,45,39,.35)` | `rgba(236,138,124,.35)` | Loss pulse ring |
| `--tr-float-halo` | `rgba(255,248,230,.92)` | `rgba(12,7,2,.88)` | Halo behind HTML float text |
| `--tr-hud-shadow` | `rgba(40,22,8,.35)` | `rgba(0,0,0,.6)` | Generic HUD shadow |
| `--tr-sky` | `#cde8ea` | `#1b2c3c` | Portrait sky (low) |
| `--tr-sky-high` | `#f4ead0` | `#3a2e22` | Portrait sky (high) |
| `--tr-sail` | `#fbf4e2` | `#dccdaa` | Sail canvas (lit) |
| `--tr-sail-shade` | `#ddcca6` | `#a6957a` | Sail canvas (lee) |
| `--tr-card` | `#f8f1e0` | `#231910` | Parchment card face |
| `--tr-card-raised` | `#fffaf0` | `#2c2016` | Raised card face, filled cargo slot |
| `--tr-hairline` | `#d3b97f` | `#6e5532` | Card hairline |
| `--tr-hairline-soft` | `rgba(160,120,50,.22)` | `rgba(240,204,120,.14)` | Inner hairline |
| `--tr-btn-top` | `#925f33` | `#704a28` | Lacquered button, top stop |
| `--tr-btn-bottom` | `#6f4420` | `#3b2311` | Lacquered button, bottom stop |
| `--tr-chip` | `#e9cf8f` | `#d9b56a` | Hotkey chip |
| `--tr-coin` | `#e3b44a` | `#f0c35a` | Coin face |
| `--tr-coin-dark` | `#9a6a12` | `#8a5d0e` | Coin rim, medallion rim |
| `--tr-specular` | `rgba(255,255,255,.55)` | `rgba(255,236,200,.22)` | Hard highlight |
| `--tr-specular-soft` | `rgba(255,255,255,.7)` | `rgba(255,230,180,.08)` | Soft inner highlight on cards |
| `--tr-shadow-contact` | `rgba(60,36,12,.18)` | `rgba(0,0,0,.45)` | Tight contact shadow |
| `--tr-shadow-ambient` | `rgba(60,36,12,.22)` | `rgba(0,0,0,.5)` | Wide ambient shadow |
| `--tr-bevel-dark` | `rgba(30,15,4,.35)` | `rgba(0,0,0,.45)` | Inner bevel, embossing |
| `--tr-seal-glow` | `rgba(200,52,42,.45)` | `rgba(255,120,90,.4)` | The seal's breathing glow |
| `--tr-quiet-rule` | `rgba(110,80,40,.28)` | `rgba(240,204,120,.2)` | Quiet rules, disabled borders |

#### 2.2.3 The chart's fixed palette (`CHART` in `theme.ts`): to be retired

`theme.ts` still exports `CHART_PALETTES` with two hex palettes and `CHART_STYLE = 'printed'`
(`theme.ts:92`), so the chart uses the light "printed" hex values in **both** modes for: wind foul
circles, the tea colour (race pennants, crates, renown stars), damage marks, storm-cloud and black-flag
fills (`labelHalo`), race marks and the compass cartouche's pennant. This breaks the rule that every
colour is a token in both modes and is why dark mode has pale boxes on the water. Section 2.3 gives the
replacement tokens; `CHART` should then be deleted (gaps register G-05).

### 2.3 New tokens proposed

Every value below is NEW. Contrast is computed (WCAG relative luminance) against the surface it sits
on; for marks on the sea the worst band it will meet is given. Add each to both blocks of
`styles.css`, hand it out through `theme.ts` or `map/tokens.ts`, and never append hex alpha.

| Token (NEW) | Light | Dark | Role | Contrast |
|---|---|---|---|---|
| `--tr-cloud-shadow` | `rgba(10,25,40,.16)` | `rgba(0,0,0,.30)` | Cloud shadows (`Ambient.tsx` runs on its fallback) | texture, n/a |
| `--tr-vignette` | `rgba(6,22,34,.32)` | `rgba(0,0,0,.55)` | Chart vignette (`Ambient.tsx` fallback) | texture, n/a |
| `--tr-select-edge` | `#3a2210` | `#0a0602` | Dark keyline under the selection ring and every two-tone sea mark | L 7.28 on shallow, 3.58 on mid; D face `--tr-select` 4.47 on shallow |
| `--tr-label-halo` | `rgba(248,241,224,.86)` | `rgba(10,16,22,.86)` | Halo behind chart names (replaces `--ui-ground` at 0.62) | L ink 12.2, D ink 14.2 |
| `--tr-tea` | `#f3c35a` | `#e0ae55` | Tea race pennant, tea crates, race marks (two-tone with `--tr-select-edge`) | D 6.0 on mid; L face 2.5, keyline 3.58 |
| `--tr-tea-ink` | `#7a4b0c` | `#e8b860` | Tea text on cards | L 6.57, D 9.41 on card |
| `--tr-damage` | `#b3261e` | `#ff8f80` | Damage cross, torn sail | L 6.0 on card; D 6.1 on mid |
| `--tr-storm` | `#eef2f4` | `#8fa0ad` | Storm cell face | L 3.68, D 4.52 on mid |
| `--tr-storm-ink` | `#3d4a57` | `#0b1620` | Storm cell keyline, rain | pair |
| `--tr-lightning` | `#fff6c8` | `#fff2b0` | Flash on severe cells | flash only |
| `--tr-pirate` | `#1e1410` | `#120a06` | Black flag field | L 4.36 on mid |
| `--tr-pirate-bone` | `#efe3c6` | `#efe3c6` | Skull and swords on the flag | 14.2 on field |
| `--tr-pirate-lane` | `#4a0f0b` | `#ff9a8a` | Piratical lane dashes (replaces `--tr-loss`, which reads 1.74 on light water) | L 3.71 on mid; D 5.94 on mid |
| `--tr-wind` | `#e8c574` | `#f0cc78` | Fair-wind chevron face (two-tone with keyline) | D 7.9; L face 2.5, keyline 3.58 |
| `--tr-calm` | `#a12d27` | `#ec8a7c` | Becalmed circle (replaces `CHART.windFoul`) | D 4.93 |
| `--tr-errand` | `#2f6fb8` | `#8fb6ea` | Admiralty dispatch pennant | L 3.49 on sand |
| `--tr-rival-ring` | `#fff6e2` | `#f2e3c4` | Hover ring on a rival's ship (own ships use `--tr-select`) | L 3.85, D 9.61 on mid |
| `--tr-fog` | `rgba(196,214,222,.55)` | `rgba(4,10,16,.62)` | Fog of the sea veil (phase 3; built as `--tr-sea-fog`, REMOVED with fog by owner decision, 2026-12-21) | texture |
| `--tr-relief-light` | `rgba(255,248,220,.35)` | `rgba(255,214,150,.16)` | North-west shore highlight in the bake (dark mode needs its own) | texture |
| `--tr-relief-shade` | `rgba(20,40,10,.30)` | `rgba(0,0,0,.50)` | South-east shore shade in the bake | texture |
| `--tr-land-shadow` | `rgba(10,30,40,.28)` | `rgba(0,0,0,.55)` | Land's drop shadow on the water in the bake | texture |
| `--tr-goods-ink` | `#2b1c0e` | `#1c130a` | Inner detail lines of goods glyphs, the same dark ink in both modes | D 13.9 on cotton, 2.5 to 3.7 on the dark fills (detail only) |
| `--tr-goods-rim` | `#2b1c0e` | `#e9d8b4` | Outer keyline of goods glyphs (light rim in dark mode) | D 11.3 on raised slot |
| `--tr-cap-ink-1` to `-6` | `#7f5310` `#2b675f` `#a0323b` `#4a5296` `#56601c` `#7e4672` | the seat colours themselves | Captain names as text (section 2.5) | L 5.8 to 6.4 on card; D 4.25 to 7.5 |
| `--tr-deck-h` | set by script | set by script | The command deck's height, for things that must clear it (already referenced by `.tr-event-stack`; not a colour) | n/a |

### 2.4 Contrast register (computed)

What the current tokens give, measured. AA text is 4.5:1 (3:1 for 18.66px bold or 24px); non-text
marks need 3:1 (WCAG 1.4.11).

| Pair | Light | Dark | Verdict |
|---|---|---|---|
| `--tr-hud-text` on `--tr-card` | 14.63 | 13.60 | pass |
| `--tr-hud-text-soft` on `--tr-card` / on `--tr-hud-slot` | 7.86 / 6.94 | 8.26 / 9.08 | pass |
| `--tr-hud-accent` on card | 6.57 | 9.41 | pass |
| `--tr-gain` / `--tr-loss` on card | 6.22 / 6.39 | 8.92 / 6.97 | pass |
| `--tr-on-wood` on `--tr-btn-top` / `-bottom` | 5.00 / 7.74 | 6.53 / 12.29 | pass |
| `--tr-on-seal` on `--tr-seal` / `--tr-seal-dark` | 5.70 / 10.71 | 5.10 / n.a. | pass |
| `--tr-wood-edge` on `--tr-brass` / on `--tr-chip` | 5.56 / 9.73 | 7.31 / n.a. | pass |
| `--ui-warn`, `--ui-verdigris`, `--ui-brass` on `--tr-card` (alert tones) | 5.43, 5.92, 5.92 | 7.67, 6.91, 6.91 | pass, but mixes vocabularies |
| `--tr-select` ring on `--tr-sea-mid` / on `--tr-sea-shallow` | **2.61 / 1.28** | 8.86 / 4.47 | **light fails**: the selection ring vanishes over shallows |
| `--tr-sea-foam` lane on `--tr-sea-mid` | 3.81 | 7.40 | pass |
| `--tr-loss` pirate lane on `--tr-sea-mid` | **1.74** | 4.93 | **light fails** |
| `--tr-brass-bright` wind chevron / course on `--tr-sea-mid` | **2.50** | 7.90 | light fails alone; the course has an underlay (2.49), the chevron has none |
| Chart label ink on `--ui-ground` halo | 12.22 | 13.75 | pass where the halo is whole; halo is drawn at 0.62 opacity |
| Chart label ink on `--tr-jungle` with no halo | 3.23 | 5.93 | light marginal for 12px text |
| Captain colours as text on `--ui-panel` (light) | **2.10 to 3.70** | 4.17 to 7.35 | **light fails** (victory title, handover title, captains table names) |
| Captain colours on light sea (`--tr-sea-mid`) | **1.02 to 1.80** | n.a. | colour alone never identifies a ship on light water; the pennant needs its keyline |
| Goods glyph outline (`--tr-hud-text`) on light goods fills in dark mode (cotton, sugar, ivory) | 12+ | **1.04 to 1.07** | **dark fails**: inner lines of light goods vanish |
| Goods fills against a light raised slot (cotton, ivory, sugar) | **1.17 to 1.30** | 11.7 to 13.0 | silhouette depends wholly on the outline; acceptable while the outline is dark |

### 2.5 Captain colours (seat palette)

`CAPTAIN_COLOURS` (`sim/rules.ts`) are hex values written into each captain's `colour` in the save,
so they cannot become tokens in the state without a migration, and must not: the sim is pure and
mode-blind. The design keeps them as identity colours and adds a presentation lookup.

| Seat | State hex | Name | Use as fill (dark mode, on chart) | Text ink, light (NEW `--tr-cap-ink-n`) | Text ink, dark |
|---|---|---|---|---|---|
| 1 | `#d9a05b` | Brass | as is | `#7f5310` (5.93 on card) | `#d9a05b` (7.50) |
| 2 | `#6fa8a0` | Verdigris | as is | `#2b675f` (5.81) | `#6fa8a0` (6.27 on panel) |
| 3 | `#c2606a` | Ensign red | as is | `#a0323b` (6.19) | `#c2606a` (4.25) |
| 4 | `#8d94c4` | Signal blue | as is | `#4a5296` (6.35) | `#8d94c4` (5.88) |
| 5 | `#a8b06a` | Olive | as is | `#56601c` (6.04) | `#a8b06a` (7.31 on panel) |
| 6 | `#c08fb4` | Heather | as is | `#7e4672` (6.20) | `#c08fb4` (6.30 on panel) |

Rules:
- **Fill uses** (pennants, hull band, minimap dots, alert dots, banners): the state hex, always with a
  `--tr-select-edge` keyline of at least 0.4 chart units or 1px.
- **Text uses** (a captain's name in a table, a title, the replay bar): `captainInk(colour)` returns
  `var(--tr-cap-ink-n)` by matching the hex to its seat index, else `--tr-hud-text`. Never colour a
  name with the raw hex.
- **Never colour alone.** Own ships also carry the selection ring and their ship name; rivals carry
  the captain's name. The house pennant adds shape: own captains a swallow-tail, rivals a plain
  triangle (PLANNED; today both are triangles).

### 2.6 Type scale

Two voices only. Sizes in rem at a 16px root; tabular lining figures everywhere numbers stand in a
column or count (body sets `font-variant-numeric: tabular-nums lining-nums`).

| Step | Voice | Size | Weight | Tracking | Used for |
|---|---|---|---|---|---|
| Display XL | display | 1.9rem | 600 | 0 | Victory and defeat titles |
| Display L | display | 1.3rem | 600 | 0 | Lobby title, scene headings, port scene name |
| Display M | display | 1.0 to 1.1rem | 600 | .005em | Ship name on the card, panel titles, voyage name in the bar, key sheet title |
| Display S | display | .95rem | 600 | 0 | Hover-card title, panel head, tour card title |
| Seal | display | 1.02rem | 700 | .02em | End-turn seal label (embossed) |
| Figure L | ui | 1.02rem | 650 | 0, tabular | Counter values |
| Body | ui | .8rem | 400 to 600 | 0 | Panel body, command labels |
| Body S | ui | .72 to .76rem | 400 | 0 | Alert lines, notes, hover rows |
| Reason | ui | .58 to .66rem | 500 | 0 | Disabled reasons on command buttons |
| Eyebrow | ui | .58 to .64rem | 600 to 700 | .12 to .14em, uppercase | Counter labels, section labels, plate text |
| Chart name | ui | 10.5 chart units x lift, min 12px on screen | 600 (700 home and commission ports) | .12em, uppercase | Port names |
| Chart small | ui | 9 chart units, capped at 1.3 lift | 600 to 700 | .04em | Ship names, distances, flag counts |
| Float | display | 15 chart units x lift | 700 | 0, tabular | Floating money on the chart |

Rules: never below 12px on screen for anything a player must read (the reason line on a phone's
compact command button is 0.58rem, 9.3px: see gaps register G-21). Numbers in the HUD are never
monospace. The wax seal's letter uses the display serif, not the slab stack it uses now (G-24).

### 2.7 Spacing and radius scale

| Token idea | Value | Use |
|---|---|---|
| space-1 | 4px | Gaps inside a command grid, between cargo slots |
| space-2 | 6px | Card inner gaps, hover-card rows |
| space-3 | 8 to 10px | Card padding (vertical), gaps between HUD groups |
| space-4 | 12px | Offset of floating cards from the chart edge; card padding (horizontal) |
| space-5 | 16px | Modal padding |
| space-6 | 24px | Scene padding |
| radius-chip | 4px | Hotkey chip |
| radius-control | 8 to 10px | Kit buttons (8), zoom buttons (10), command buttons (9) |
| radius-card | 12px | Every parchment card, panels, counters, tooltips |
| radius-sheet | 14px | Phone bottom sheet's top corners |
| radius-hero | 16px | End-turn seal |
| radius-rail | 0 | The rails themselves (full-bleed) |

Old radii of 2 and 3px survive in the event cards, news line, Gazette, handover card, tour card,
victory card, lobby rows and panel close buttons (G-10). The design value for all of them is 12px
(cards) or 8px (buttons).

### 2.8 Elevation and shadow scale

| Level | Name | Shadow | Use |
|---|---|---|---|
| 0 | Sunk | `inset 0 1px 3px --tr-shadow-contact` | Counters, empty slots, disabled buttons |
| 1 | Card | `inset 0 1px 0 --tr-specular-soft, 0 1px 2px --tr-shadow-contact, 0 16px 36px -12px --tr-shadow-ambient` | Every parchment card (`.tr-hud-frame`) |
| 2 | Button | `inset 0 1px 0 --tr-specular, inset 0 -2px 0 --tr-bevel-dark, 0 1px 1px contact, 0 5px 12px -4px ambient` | Command buttons |
| 3 | Rail | `0 0 0 1px --tr-wood-edge, 0 6px 22px -6px ambient` | Resource bar, command deck |
| 4 | Panel | `0 1px 2px contact, 0 18px 44px -12px ambient` | Exchange and fleet panels |
| 5 | Hero | `inset 0 -5px 12px bevel, 0 2px 2px contact, 0 12px 26px -8px ambient` | End-turn seal |
| 6 | Modal | Level 4 over `--ui-scrim` | Key sheet, handover, scenes, tour card |

On the chart, elevation is painted, not shadowed: ships cast a soft elliptical shadow on the water
(`#tr-ship-shadow`), landmarks a contact shadow, the land a baked drop shadow to the south-east.

### 2.9 Iconography rules

- **Grid:** 24 units, 2-unit safe margin, optical centre slightly above the geometric one.
- **HUD icons** (`Icon*` in `Art.tsx`, `hud/HudIcons.tsx`): 1.6 stroke in `currentColor`, round caps
  and joins, a soft wash of the same colour at 0.18 inside the shape (or `accent`, a token). Rendered
  at 18 to 20px in buttons, 18px in counters. Decorative inside a labelled button (`aria-hidden`).
- **Goods glyphs** (`GoodIcon`): the same grid, 1.3 stroke, filled with the good's own colour,
  detail lines in `--tr-goods-ink`, outer keyline in `--tr-goods-rim` (NEW; today both are
  `--tr-hud-text`, which fails in dark mode). Labelled with the good's name (`role="img"`).
- **Chart glyphs** (forts, flags, storm cells): drawn in chart units, ink in `--tr-wood-edge`, two-tone
  on water (principle 9).
- **No text characters as icons.** The crossed swords `\u2694` in the hover card and on active lanes,
  the news line's `⚑ ⊘ ▼ ▲ ✦` and the panels' `✕` close glyph depend on the system font and render
  differently on every platform (G-17). Each becomes a drawn glyph: Swords, Strike flag, Embargo
  ring, Glut arrow, Shortage arrow, Bounty star, Close.
- **Metaphor set** (one object per idea, used everywhere): money is a sovereign; shares a certificate
  with a seal; ships a two-sail clipper; the season a compass; roll two dice; cast off a bellied sail;
  load a crate rising; sell coins rolling; centre a sighting ring; next ship a sweeping arrow; the
  exchange a balance; the fleet a swallow-tail house flag; insure a shield with an anchor (NEW); crack
  on a sail with speed lines (NEW); repair a mallet and plank (NEW); jettison a crate over a rail
  (NEW); declare a seal on a scroll (NEW); buy a ship a slipway (NEW); a share a certificate (exists).

### 2.10 Illustration rules (line, light, region palettes)

**Line weight.** One ink line for everything drawn on the chart at sprite scale: **0.6 chart units**
in `--tr-wood-edge`, rising to 0.8 for masts and spars and 0.9 for flagpoles. Today ships use 0.6
(`ShipSprite.tsx` `LW`), landmarks 0.7 (`Landmarks.tsx` `LW`), forts 0.8 on walls and 0.6 on roofs
(`PortFort.tsx`), and each file claims to match the others (G-18). Set all three to the rule above.

**Light.** From the top left at about 45 degrees. Lit faces take the token's own colour; shaded faces
the `-dark` or `-shade` token at 0.8 to 0.85. Sails: the lee half is in `--tr-sail-shade`. Land: the
bake lights north-west shores and shades south-east ones. Buttons: lit top edge, bevel at the foot.

**Depth (three planes).** Far: sea, swell, baked shallows and land, landmarks. Middle: lanes, marks,
forts, ships, flags. Near: cloud shadows (parallax at 0.8 of the pan), vignette, paper grain. Nothing
in the near plane takes a pointer.

**Region palettes.** The chart covers the world's clipper routes; the Caribbean look is the house
style, and each region tints its land, landmarks and (phase 2) port scene within it. Tints are
applied in the bake as a soft wash over `--tr-jungle`, never as new hues in components.

| Region (`ports.json`) | Ports | Land wash | Landmark motif | Port scene motif |
|---|---|---|---|---|
| britain | Liverpool (home), London | cool green, grey stone | Lighthouse, clock tower | Brick warehouses, cranes, drizzle |
| europe | Hamburg, Lisbon, Alexandria | olive and terracotta | (PLANNED) Lisbon tower, Alexandria pharos stump | Tiled roofs, lateen sails |
| north_america | New York, New Orleans, San Francisco | temperate green | (PLANNED) a church spire, a paddle steamer | Clapboard sheds, cotton bales |
| caribbean | Havana | saturated jungle, white sand | Palms (PLANNED: a harbour fort) | Pastel colonnades, rum casks |
| south_america | Rio de Janeiro | deep jungle | (today the Table Mountain glyph; PLANNED a sugarloaf peak) | Coffee sacks, mountains |
| pacific_america | Valparaiso, Callao | dry ochre hills | (PLANNED) guano islets | Guano heaps, terraced houses |
| africa | Cape Town, Zanzibar | savannah gold, dark green coast | Table Mountain, palms | Dhows, ivory, spice sacks |
| indian_ocean | Mauritius, Bombay, Calcutta, Colombo | lush green | Domes, palms | Ghats, jute, indigo vats |
| east_indies | Singapore, Batavia | wet jungle | Palms | Godowns, spice boats |
| far_east | Hong Kong, Foochow, Shanghai, Yokohama | misty green | Pagodas | Tea hongs, junks, porcelain jars |
| australasia | Sydney, Melbourne | eucalyptus grey-green | (PLANNED) a wool shed | Wool bales, timber |

**Creatures.** Few, small and slow, as in the reference: gulls over busy quays, a whale blowing in
the open ocean, dolphins arcing, (PLANNED) a turtle in the Caribbean shallows and an albatross in the
Southern Ocean. Never more than one creature event on screen per 8 seconds per quarter of the pane.

### 2.11 Motion principles and timing table

- Every duration is multiplied by `--tm-motion` (1 full, 0.4 quick, 0 off), set on `<html
  data-motion>` by `lib/motion.ts`. JavaScript tweens use `paced(baseMs, pace)` and `useTween`.
- Ambient loops (swell, bob, flutter, gulls) keep their speed at quick pace and stop at off.
- Every animated chart element carries `tr-map-anim`, which stops dead under `data-motion="off"` and
  `prefers-reduced-motion`; one-off creatures and floats also carry `tr-map-life` or are not drawn.
- Easing names: **settle** `cubic-bezier(0.2,0.8,0.2,1)`; **spring** `cubic-bezier(0.34,1.56,0.64,1)`;
  **sail** `easeInOut` (`lib/motion.ts`); **linear** for marching dashes and drifts.
- Any playback can be skipped by a click or key (`useSkipOnInput`), and nothing holds a save.

| Motion | Base duration | Easing | Loop | Under Motion off / reduced motion | Where |
|---|---|---|---|---|---|
| Swell drift, layer A / B | 48s / 31s | linear | yes | still texture | `WaveLayer.tsx`, `MapStyles.tsx` |
| Cloud shadows drift | 240s | linear | yes | still texture | `Ambient.tsx` |
| Ship bob | 3.4s | ease-in-out | yes | still, level | `.tr-map-bob` |
| Pennant flutter | 1.5s | ease-in-out | yes | still | `.tr-map-flutter` |
| Contract glow pulse | 2.4s | ease-in-out | yes | steady ring at 0.7 | `.tr-map-pulse` |
| Course and selection ants | 1.4s / 3s | linear | yes | still dashes | `.tr-map-ants`, `.tr-select-ring` |
| Wake dashes | 0.9s | linear | yes | still dashes | `.tr-map-wake` |
| Gull orbit / flap | 11 to 17s / 0.7s | linear / ease-in-out | yes | not drawn | `Ambient.tsx` |
| Whale and spout | 22 to 37s cycle | ease | yes | not drawn | `Ambient.tsx` |
| Dolphins | 13 to 19s cycle | ease | yes | not drawn | `Ambient.tsx` |
| Passage (hop) | 380 to 950ms by length | sail | once | snaps; with motion off a 700ms straight glide is kept (see 4.17) | `ShipMarker` |
| Splash | 900ms (+120ms ring two) | ease-out | once | not drawn | `.tr-map-splash` |
| Floating money | 1700ms | ease-out | once | not drawn; the counter's pulse and the alert line carry it | `.tr-map-float` |
| Hover card enter | 160ms | ease-out | once | appears | `.tr-map-tip` |
| Card enter | 380ms | settle | once | appears | `.tr-card-enter` |
| Counter pulse gain / loss | 720ms | settle | once | none | `.tr-hud-pulse-*` |
| Counter value roll | 460ms | settle | once | none | `.tr-num-roll` |
| Coin burst | 900ms, staggered 0/40/80ms | settle | once | not drawn | `.tr-coin` |
| Cargo slot fill | 340ms | spring | once | appears | `.tr-hud-slot[data-filled] > svg` |
| Button hover lift / press | 160ms / 60ms | spring / ease | once | instant, no transform | `.tr-hud-btn` |
| Seal hover / press | 180ms / 70ms | spring | once | instant | `.tr-hud-primary` |
| Seal breathing | 2800ms | ease-in-out | yes | steady glow at 0.6 (PLANNED: today none) | `.tr-hud-primary--ready` |
| Panel slide | 250ms | ease | once | instant | `.tr-panel` |
| Chart jump (minimap, alert) | 600ms (PLANNED constant) | settle | once | instant | `MapView` `jumpTo` |
| Replay hold per step | ROLL 750ms, SAIL_TO 800ms, others per `HOLD` | n/a | sequence | nothing computed, result shown | `useAiReplay.ts` |
| Chart pulse (rival action) | about 1000ms | settle | once | still ring and mark held about 1.5s | `map/Pulse.tsx` (IN PROGRESS) |
| Storm cell drift / lightning | 9 to 14s / 120ms flash every 6 to 11s | ease-in-out / step | yes | still cell, no flash | `map/Weather.tsx` (IN PROGRESS) |
| Scene entrance (victory) | 900ms sequence | settle | once | final frame | PLANNED (5.21) |

Never: a flash faster than three per second (WCAG 2.3.1), parallax on the HUD, motion on text
being read, or a loop on a disabled control.

### 2.12 Sound palette

Off by default, its own toggle (`tea_race_sound`, `audio/SoundToggle.tsx`), separate from Motion.
All cues synthesised with WebAudio at play time (`audio/sound.ts`, IN PROGRESS): no files, no
network, nothing created before a user gesture, master gain 0.16.

| Cue | When | Character | Length | Gain (of master) | Never when |
|---|---|---|---|---|---|
| bell | Start of your turn (seal becomes Roll) | Ship's bell, two strokes, bright partials | 1.2s | 0.8 | Hot-seat handover is up (play after Ready) |
| creak | One of your ships casts off | Rigging under load: filtered noise sweep | 0.6s | 0.5 | Rival replay (use the pulse only) |
| coin | Money in: a delivery, a sale, a ransom refund | Three clinks, high | 0.35s | 0.6 | Money out |
| rumble | A storm hits any ship you can see | Low noise through a falling low-pass | 1.4s | 0.7 | More than once per replay step |
| cannon | Pirates engage any ship you can see | Distant thump and tail | 0.9s | 0.7 | More than once per replay step |
| PLANNED: quill | A letter or encounter arrives | Paper and quill scratch | 0.4s | 0.4 | |
| PLANNED: seal | End the turn | Wax press, soft thud | 0.25s | 0.5 | |
| PLANNED: fanfare | Tea race placing, victory | Four-note horn | 1.6s | 0.7 | |
| PLANNED: knell | Defeat, a lapsed declaration | Single low bell | 1.8s | 0.6 | |

Rules: at most two cues overlapping; a cue of the same kind within 250ms is dropped; sound never
carries information that is not also on screen; the toggle's label states its state ("Sound: off").

### 2.13 Accessibility baseline

- **Contrast:** text 4.5:1 (3:1 large), non-text marks 3:1, both modes, measured against every
  gradient stop beneath (`scripts/ui-check/audit.cjs` does this for HTML; chart SVG marks are not
  audited by it and are covered by section 2.4 and the two-tone rule).
- **Targets:** 40px minimum on phones and coarse pointers (the kit's rule and `styles.css` media
  block); 44px for command and zoom buttons everywhere.
- **Keyboard:** every action reachable without a pointer. Tab order: resource bar controls, chart
  (one stop; inside it arrows pan and Tab cycles ships, `data-hud-owns-tab`), alert feed items, minimap,
  ship card, command card (one group, arrows move inside, PLANNED: today each button is a Tab stop),
  end-turn seal. Panels, when open, take focus at their first control and return it on close.
- **Screen readers:** the chart region announces its keys; each port and ship gets a focusable proxy
  (PLANNED, 4.13 and 4.16) so a keyboard user can open the same cards a pointer can. Live regions:
  one polite region for the alert feed (new entries only, never the whole list), one for the replay
  bar, one assertive for a lost ship or a victory.
- **Motion:** section 2.11. **Sound:** section 2.12.
- **Disabled controls** always say why in visible text (`disabledReason`, `Command.reason`).
- **Hotkeys** never fire while typing, with a modifier held, over a dialog, or outside your turn for
  orders (`hud/useHotkeys.ts`).
- **Colour never alone:** shapes and words back every colour (2.5).

---

## 3. The screen: layout at each breakpoint, and z-order

### 3.1 Desktop, 1440 by 900

```
+------------------------------------------------------------------------------------------------+
| (T) Voyage name   [£ MONEY £600] [SHARES 0/10] [SHIPS 1/3] [SEASON Spring] [STAGE I/IV ====]  |  resource bar, 56px
|     ROUND 1 . You                                           [Motion] [Sound] [Dark] [Run][?][Lobby]
+---------+------------------------------------------------------------------------+-------------+
|[Exchange]                      [ replay bar / Gazette, centred, max 620 ]        [Fleet+orders]|
| 5 COMM. |                                                                        |  launcher   |
|+-------+|                                                                        |  or panel   |
||ALERTS ||                       THE LIVING CHART                                 |  370px      |
|| . ... ||          lanes, forts, ships, flags, weather, pulses                   |             |
|| . ... ||                                                                        |             |
|+-------+|                                                                        |             |
|  (rose) [cartouche]                                                   [+] [-] [fit]            |
+---------+---------------------+------------------------------------+---------------------------+
| MINIMAP | [portrait] Ship name | [R Roll ] [Cast off] [Load ] [Sell ] |   ( END THE TURN )       |  command deck
| 200x113 | CLIPPER . 8 PTS      | [C Ctr  ] [Tab Next] [E Exch] [F Flt] |   note, max 3 lines      |  about 128px
|         | in Liverpool [][][]  | (5 columns when wide: + Insure etc.) |                          |
+---------+---------------------+------------------------------------+---------------------------+
```

- Resource bar: full width, 56px, rail. Stats centred; controls right. The stage strip under it is
  folded into the Stage counter (5.3), giving the chart back about 30px.
- Chart: everything between the rails. Both panels may be open at once above 1360px.
- Alert feed: top left under the exchange launcher, 250px wide, max 45% of the chart's height.
- Command deck: rail, docked under the chart (the chart ends above it, so nothing needs an inset).

### 3.2 Laptop, 1280 by 800

Same as desktop with these changes: one panel at a time (`oneAtATime`, 1360 and below); the command
grid stays four columns; the cartouche hides when the uncovered chart is under 700 chart units wide;
the alert feed shows four items rather than six; the counters keep icons but the Season counter's
small "rds left" drops to the title. Panel widths 300 and 370 (280 and 340 at 1100 and below).

### 3.3 Phone, 375 by 812

```
+-------------------------------------+
|(T) RD 1 [£600] [0/10] [1/3] [Menu]  |  resource bar 52px; Stage and Season in the menu
+-------------------------------------+
|[Exchange]            [Fleet+orders] |  launchers, 40px
|                                     |
|          THE CHART (one ocean)      |
|                                     |
|  (rose)              [+] [-] [fit]  |  zoom in a row
+-------------------------------------+
|  bottom sheet, 58% when a panel is  |
|  open (exchange or fleet)           |
+-------------------------------------+
| note (2 lines max)                  |
| [img] [Cast off][ Load ][ Sell ][SEAL]| command deck one row, 52px buttons
+-------------------------------------+
```

- The minimap and alert feed open from the menu over the chart and close when a sheet opens.
- The seal's label on a phone is two words at most ("Roll", "End turn"); today "End the turn" wraps
  to three lines inside the seal (screenshot `e-l375-b`; G-12).
- Safe-area padding at the foot (`env(safe-area-inset-bottom)`).

### 3.4 Z-order of every layer

From the back. Values are the `zIndex` in the code today, with the design value where it differs.

| # | Layer | Today | Design | Notes |
|---|---|---|---|---|
| 1 | Page ground | auto | auto | `--ui-ground` |
| 2 | Chart pane gradient | auto | auto | `MapView` wrapper background |
| 3 | Swell (HTML) | auto | auto | `WaveLayer`, under the SVG |
| 4 | Chart SVG: sea bands, land, landmarks, sea life, lanes, marks, route, forts, labels, gulls, race marks, pennants, ships, floats | SVG paint order | see 4.14 | Labels must paint above ships (IN PROGRESS in `labels.ts`) |
| 5 | Compass rose, cartouche | SVG, pane-fixed | same | |
| 6 | Cloud shadows, vignette, grain | auto | auto | No pointer |
| 7 | Port hover card, ship intel card | 5 (in pane) | 5 | No pointer |
| 8 | Zoom controls | auto | 21 | |
| 9 | Gazette | 22 | 22 | |
| 10 | Alert feed | 23 | 23 | |
| 11 | Launchers | 24 | 24 | |
| 12 | Phone minimap | 25 | 25 | |
| 13 | Event card stack | 30 (fixed) | 30 | Clears the deck via `--tr-deck-h` |
| 14 | Replay bar | 33 | 33 | |
| 15 | Panels (exchange, fleet) | 40 | 40 | |
| 16 | Command deck | 41 | 41 | |
| 17 | Resource bar | 45 | 45 | |
| 18 | Victory / defeat scene | 50 | 50 | Should sit above the tour card's possible remnant |
| 19 | Handover cover | (in card file) | 55 | Above everything in play, below the menu |
| 20 | Phone menu sheet | 60 | 60 | |
| 21 | Tour scrim / card | 61 / 62 | 61 / 62 | |
| 22 | Key sheet | 70 | 70 | Opens over the tour card; Esc returns |
| 23 | Kit toasts (if any) | n/a | 80 | |

---

## 4. The chart

### 4.1 The chart pane

- **Purpose.** The board. Shows where every ship is, where she can go and what it is worth, and takes
  the clicks that choose a port or a ship.
- **Anatomy.** `div.tr-chart` (focusable region) containing: style block (`MapStyles`), swell layer,
  the SVG (world group transformed by pan and zoom, drawn once per visible world copy, then pane-fixed
  rose and cartouche), cloud shadows, vignette, grain, hover cards, zoom controls.
- **States.** Idle; dragging (cursor `grabbing`, hover cards hidden); jumping (animated pan to a
  point); focused (3px `--tr-select` inset outline); replaying rival turns (chart shows `view` from
  `useAiReplay`, not `state`); loading (the bake has not landed: vector fallback coasts for a few
  frames).
- **Sizes.** Fills the space between rails. Zoom 1 to 7 (`ZOOM_MIN`, `ZOOM_MAX`). Port names never
  below 12px on screen (`MIN_LABEL_PX`), marks enlarged by `lift` up to 1.8px per unit.
- **Tokens.** `--tr-sea-mid` to `--tr-sea-deep` radial gradient; focus `--tr-select`.
- **Motion.** Pan follows the pointer 1:1; wheel and pinch zoom about the pointer; jump 600ms settle.
- **Interaction.** Drag to pan (5px threshold, so taps still reach ports); pinch to zoom; wheel to
  zoom; click a port to set the target; click your ship to select it; a click that ends a drag is
  swallowed. Phase 2: drag with Shift (or a long press on touch) to box-select your ships (7.1).
- **Accessibility.** `role="region"`, label "World chart. With the chart focused, arrow keys or W A S D
  pan, plus and minus zoom, 0 fits." The SVG is `role="img"`. Ports and ships need focusable proxies
  (4.13, 4.16).
- **Data.** Props from `GameScreen`: `ships`, `captains`, `contracts`, `selectedShipId`, `plannedRoute`,
  `season` (from `seasonOf`), `showPiracy`, `viewerId`, `race`, `errandPorts`, `focusPort`, `inset`,
  `jumpTo`. Projection from `sim/geography.ts` (`PORT_POINTS`, `project`, `wrapPanX`, `wrapDx`).
- **Edge cases.** The date line: the world is drawn in copies and wrapping legs twice; a jump picks the
  copy nearest the pane's middle. Vertical pan is clamped so the sheet's edges never show.
- **Status.** BUILT (`components/MapView.tsx`).

### 4.2 Sea and depth bands

- **Purpose.** Reads as water with shallows round every coast, so land pops and the eye knows where
  ports sit.
- **Anatomy.** Pane gradient (mid to deep); baked "under" bitmap (wide mid-blue deepening, turquoise
  shallows glow feathering off every coast, the land's drop shadow to the south-east); one crisp surf
  line (`--tr-sea-foam` 1.1 at 0.85) with a faint wash (3.2 at 0.22).
- **States.** Baked; fallback (two vector strokes of `--tr-sea-shallow` at 14 and 6 units) until the
  bake lands; re-baked on a colour-scheme change.
- **Tokens.** `--tr-sea-deep`, `--tr-sea-mid`, `--tr-sea-shallow`, `--tr-sea-foam`, NEW
  `--tr-land-shadow`.
- **Design targets.** Three visible bands: shallows (within about 10 units of a coast), mid (open sea),
  deep (far ocean, south of 40 degrees and the central Pacific). Today the deep band is only the pane
  gradient's edge, so the Southern Ocean and the Pacific read the same as the Atlantic. Add a third,
  baked "deep" pass: distance from land over 60 units darkens towards `--tr-sea-deep`.
- **Dark mode.** The bands must keep their separation by lantern light: shallow `#1f6b74` against mid
  `#12394f` is a usable step, but the baked glow is drawn at the same alpha as light mode and reads
  flat. Raise the glow alpha by 1.4x in dark mode and add a faint warm rim on the surf line
  (`--tr-relief-light` at 0.5) so coasts catch the lamp (G-08).
- **Motion.** None (the swell is its own layer).
- **Data.** `CHART.land` from `sim/geography.ts`, baked by `map/bake.ts` (`useBakedChart`).
- **Status.** PARTLY BUILT (`map/LandLayer.tsx` `SeaBands`, `map/bake.ts`): missing the deep band and
  the dark-mode glow lift.

### 4.3 Swell (wave layer)

- **Purpose.** The sea is alive at rest. Calm texture, never a pattern that draws the eye.
- **Anatomy.** Two oversized HTML SVG layers with a foam squiggle pattern (96 by 60 tile, four short
  strokes), drifting by CSS transform; layer A at 0.15 opacity, B at 0.08 reversed and half a tile out
  of phase. Follows the pan exactly; grows with zoom up to 2.4x then stops.
- **Tokens.** `--tr-sea-foam`.
- **Motion.** 48s and 31s linear loops; still under Motion off and reduced motion.
- **Edge cases.** Must not repaint the chart: it lives outside the SVG on purpose.
- **Status.** BUILT (`map/WaveLayer.tsx`).

### 4.4 Coasts and land relief

- **Purpose.** Land reads as a place with height and light, so the chart looks illustrated rather than
  diagrammatic.
- **Anatomy.** Land body (`--tr-jungle`), a sand wash at 0.24, the baked relief bitmap (inland
  darkening to olive, north-west highlight, south-east shade), a wide sand rim (11 units at 0.35) and a
  crisp one (4.2 at 0.95) inside the coast, and one ink edge (0.6 at 0.55).
- **States.** Fallback until baked; re-baked on scheme change.
- **Tokens.** `--tr-jungle`, `--tr-jungle-dark`, `--tr-sand`, `--tr-wood-dark`; NEW `--tr-relief-light`,
  `--tr-relief-shade` (today the bake derives its highlight and shade from the land tokens, which in
  dark mode gives almost no relief).
- **Design targets.** Region washes (2.10) applied in the bake. Mountains: a few soft ridges baked as
  relief where the real ranges are (Andes, Himalaya foothills, Atlas, the Great Dividing Range),
  never vector peaks. Dark mode: relief contrast at least as strong as light mode's; the land's top
  left edges catch warm lamp light.
- **Status.** PARTLY BUILT (`map/LandLayer.tsx` `Land`, `map/bake.ts`): region washes, ridges and
  dark-mode relief tokens missing (G-08).

### 4.5 Graticule and equator

- **Purpose.** Sells "chart", gives scale. Quiet.
- **Anatomy.** Graticule lines in `--tr-sea-foam` 0.5 at 0.08; equator 0.8 dashed `2 7` at 0.18.
- **Design targets.** Add the tropics as finer dashes at 0.1, and degree figures at the pane's top
  edge in the cartouche style at 0.5 opacity, only when zoom is 2 or more.
- **Status.** BUILT (basic) (`map/LandLayer.tsx`); tropics and figures PLANNED.

### 4.6 Lanes

- **Purpose.** Shows where ships can sail. Quiet until relevant, so the chart is calm.
- **Anatomy.** One line per leg (`LEGS`, 49 legs), drawn from each end when it wraps the date line.
- **States.**

| State | Stroke | Width | Dash | Opacity |
|---|---|---|---|---|
| Quiet | `--tr-sea-foam` | 0.8 x lift | 4 6 | 0.28 |
| Quiet, piratical | NEW `--tr-pirate-lane` (today `--tr-loss`) | 0.8 x lift | 2 4 | 0.45 |
| Active (the selected ship's legs, the plotted course, the hovered port's legs) | `--tr-sea-foam` | 1.2 x lift | 4 6 | 0.85 |
| Active, piratical | `--tr-pirate-lane` | 1.2 x lift | 2 4 | 0.85 |
| PLANNED: reachable this turn (within `sailPoints` of the selected ship) | `--tr-sea-foam` | 1.4 x lift | solid | 0.9 |
| REMOVED (fog, owner decision 2026-12-21): fogged (phase 3) | `--tr-sea-foam` | 0.8 | 1 6 | 0.12 |

- **Tokens.** As above.
- **Motion.** None on lanes (the course has the ants).
- **Data.** `LEGS` (`sim/content.ts`), `activeLegs` in `MapView`, `piracyRating`.
- **Edge cases.** Light mode piratical lanes read 1.74:1 today (2.4); the new token reads 3.71.
- **Status.** BUILT (`MapView.tsx`, `drawnLegs` and `worldCopy`); reachable highlight PLANNED.

### 4.7 Distance labels

- **Purpose.** How many sail points a leg costs, where the player is deciding.
- **Anatomy.** Number at the leg's midpoint, 6 units above the line, `--tr-sea-foam` 9 units (capped at
  1.3 lift), bold, with a `--tr-sea-deep` stroke at 0.6 behind.
- **States.** Shown only on active legs; hidden otherwise.
- **Design targets.** Switch to turns where the ship's speed is known: "2 turns" beside the points in
  the hover state (the plan's open item "route flags in turns"); keep points on lanes, turns on flags.
  Two-tone: foam face with `--tr-select-edge` keyline instead of a deep-blue halo.
- **Accessibility.** The same figure is in the fleet panel and the port panel's route line.
- **Data.** `leg.distance` (`legs.json`), `routeTurns` / `expectedTurns` (`sim/weather.ts`).
- **Status.** BUILT (points); turns IN PROGRESS (round 3, agent A).

### 4.8 Wind marks

- **Purpose.** Which way each lane is fair this season, and how hard it blows: the route choice the
  weather rules are about.
- **Anatomy.** A chevron at the leg's midpoint pointing the fair way, sized `3 + strength x 0.9`;
  becalmed legs show a small open circle; `<title>` gives the band's phrase.
- **States.** Fair (chevron); becalmed (circle); no weather in this game (nothing drawn); dark/light.
- **Tokens.** NEW `--tr-wind` face with `--tr-select-edge` keyline (today `--tr-brass-bright` alone,
  2.5:1 on light water); NEW `--tr-calm` for the circle (today `CHART.windFoul`, a light-mode hex in
  both modes).
- **Design targets.** Stroke 1.5 face over a 2.6 keyline; chevron opacity 0.9 on active legs and 0.55 on
  quiet ones (today always 0.9, which makes quiet lanes busy).
- **Data.** `windFor(a, b, season)` (`sim/weather.ts`), `leg.fairWay`, `leg.strength`.
- **Status.** PARTLY BUILT (`MapView.tsx` `WindMark`): keyline, tokens and quiet opacity missing.

### 4.9 Piracy marks

- **Purpose.** Where pirates are, so arming, insuring and routing are decisions.
- **Anatomy.** A black flag two thirds along legs rated 2 or more; crossed swords (count = rating) under
  active piratical legs; piratical lanes dashed tighter (4.6).
- **Tokens.** NEW `--tr-pirate`, `--tr-pirate-bone` (today the flag's field is a hex and its skull
  `CHART.labelHalo`).
- **Design targets.** Replace the text swords `\u2694` with a drawn Swords glyph (2.9). Flag 7 by 5 units
  on a 9-unit staff, fluttering only when the leg is active. Rating 3 adds a second flag.
- **Data.** `leg.piracy` (`legs.json`, 15 legs rated), `piracyRating`, `piracyRatingForShip` (guns cut
  it), `routeRisk`.
- **Status.** PARTLY BUILT (`MapView.tsx` `BlackFlag`): tokens and glyph missing.

### 4.10 Storms and the weather layer

- **Purpose.** Which lanes are dangerous this season: storms cost time.
- **Anatomy (today).** A static cloud glyph a third of the way along any leg with `stormRating` 3 or
  more; heavier when 4.
- **Anatomy (design, IN PROGRESS in `map/Weather.tsx`).** A storm cell: soft dark cloud shadow on the
  water (baked radial in `<defs>`), the cell's face in NEW `--tr-storm` with `--tr-storm-ink` keyline,
  rain as 6 to 10 slanted streaks below it, drifting up and down its lane by a few units. Severe
  cells (rating 4+) flash once every 6 to 11 seconds with `--tr-lightning` for 120ms.
- **States.** None; moderate (3); severe (4+); ship caught (a storm entry in the log this turn: the cell
  over her passage brightens for one cycle, PLANNED); season change (cells fade out 400ms and new ones
  in); Motion off (cell still, rain as still streaks, no flash).
- **Sound.** rumble when a visible ship is caught (2.12).
- **Accessibility.** `<title>` "Storms likely on this leg this season". Flash obeys three-per-second.
- **Data.** `stormRating(a, b, season)`, `seasonOf(round)` (`sim/weather.ts`); caught ships from log
  entries of kind `storm`.
- **Status.** PARTLY BUILT (`MapView.tsx` `StormCloud`); animated layer IN PROGRESS
  (`map/Weather.tsx`).

### 4.11 Landmarks

- **Purpose.** Makes the chart a place. Each signature port gets one small illustration, the way the
  reference game marks its landmarks.
- **Anatomy.** A glyph about 16 units tall standing on dry land beside its port, clear of the port's
  name and of the north-east berth (placement solved once against the land shape, `placements()`),
  with a soft contact shadow. Scaled by `lift` capped for phones.

| Port | Glyph today | Design | Notes |
|---|---|---|---|
| Liverpool | Lighthouse (beam turns when motion allows) | keep | home port; add the Liver birds as two tiny finials (PLANNED) |
| London | Clock tower | keep | |
| Foochow | Pagoda | keep | tea port |
| Shanghai | Pagoda | give it a hong (merchant house) instead, so the two China tea ports differ | |
| Havana | Palms | add a harbour fort with a light (Caribbean signature) beside two palms | |
| Batavia | Palms | add a Dutch gable warehouse | |
| Colombo | Palms | keep palms, add a clock-lighthouse | |
| Zanzibar | Palms | add a dhow beached under the palms | |
| Cape Town | Table Mountain with its cloth of cloud | keep | |
| Rio de Janeiro | Table Mountain (reused) | a sugarloaf peak with a cable of cloud | today wrong landmark (G-26) |
| Bombay | Dome | keep | |
| Calcutta | Dome | add ghats steps to tell it from Bombay | |
| PLANNED Lisbon | none | Belem-style river tower | |
| PLANNED New York | none | church spire and a ferry | |
| PLANNED San Francisco | none | hills with a semaphore mast | |
| PLANNED Sydney | none | a wool shed and gums | |
| PLANNED Valparaiso | none | terraced hill houses | |
| PLANNED Alexandria | none | pharos stump and an obelisk | |

- **Tokens.** Ink `--tr-wood-edge`; stone `--tr-rope`; roofs `--tr-seal` or `--tr-jungle-dark` by
  region; canvas `--tr-sail`, `--tr-sail-shade`.
- **Line.** 0.6 (2.10; today 0.7).
- **Motion.** Lighthouse beam only. Nothing else moves.
- **Edge cases.** Must never sit on a port name (labels.ts must treat landmarks as obstacles too).
- **Status.** BUILT (twelve placements, six glyph kinds) (`map/Landmarks.tsx`); new glyphs PLANNED.

### 4.12 Ambient life

| Element | Anatomy | Where | Motion | Off | Status |
|---|---|---|---|---|---|
| Gulls | Pairs of foam chevrons with a faint ink shadow, orbiting 9 to 13 units over a quay, wings flapping | Home port first, then up to three busy quays (ships berthed) | orbit 11 to 17s, flap 0.7s | not drawn | BUILT (`Ambient.tsx` `Gulls`) |
| Whale | Dark back, flukes, foam ring; a spout every cycle | Four open-ocean spots (`WHALES`) | 22 to 37s cycle, visible about a quarter of it | not drawn | BUILT (`SeaLife`) |
| Dolphins | Pair arcing out of the water with a ripple | Three spots (`DOLPHINS`) | 13 to 19s cycle | not drawn | BUILT |
| Cloud shadows | Four large soft radial blobs repeating, HTML layer over the chart, parallax 0.8 | everywhere | 240s drift | still texture | BUILT, on fallback colour (`--tr-cloud-shadow` missing, G-07) |
| Vignette | Inset 140px shadow | pane edges | none | same | BUILT, on fallback (`--tr-vignette` missing) |
| Paper grain | 160px baked noise tile, multiply in light at 0.45, screen in dark at 0.18 | pane | none | same | BUILT (`Grain`) |
| PLANNED Turtle | Small shell paddling in shallows | Caribbean, Zanzibar | 20s cycle | not drawn | PLANNED |
| PLANNED Albatross | Long-winged glider crossing slowly | Southern Ocean | 40s pass | not drawn | PLANNED |
| PLANNED Fishing boats | Tiny lateen sails near busy ports | 2 to 3 ports | bob only | still | PLANNED |

Rules: creatures stay off lanes' midpoints (where distances and wind marks are), never cross a port
name, never appear during a rival replay pulse within 40 units of it, and are drawn under ships.

### 4.13 Port forts

- **Purpose.** Ports are the places a player clicks most; each is a small fort whose flag says what it
  means to you this turn.
- **Anatomy.** Quay apron (ellipse), curtain wall with crenels, gate, round tower with a red roof, a
  second tower on the home keep, flagpole and pennant (flies west of the pole, clear of the berth);
  an invisible hit circle at least 14px on screen (`r = max(10 x lift, 14 / scale)`).
- **States.**

| State | Flag | Ring / glow | Scale | Notes |
|---|---|---|---|---|
| Plain | `--tr-sea-foam` triangle | none | 1 | |
| Home (Liverpool) | `--tr-seal` swallow-tail | none | 1.2 | two towers |
| Commission (a face-up card names it) | `--tr-brass-bright` | brass ring r10, 2.2 wide, pulsing 2.4s | 1 | |
| PLANNED Commission landable now (your selected ship carries the good) | brass | ring solid, plus a small crate badge | 1 | |
| PLANNED Race port (tea race open, a China tea port or London) | NEW `--tr-tea` with keyline | tea-chest badge | 1 | today race ports get a separate square mark (4.19) |
| PLANNED Errand (you carry dispatches for it) | NEW `--tr-errand` | | 1 | today a separate pennant (4.19) |
| PLANNED Agent (you keep an agent here) | small brass "A" plaque on the wall | | 1 | `captain.agents` |
| PLANNED Struck (a strike shuts it) | flag at half mast, grey | crossed bar on the gate | 1 | `portStruck` |
| Hovered | as above | as above | 1.25 | hover card opens |
| PLANNED Focused (keyboard) | as above | 2px `--tr-select` ring over `--tr-select-edge` | 1.25 | hover card opens |
| PLANNED Target (the port being plotted to) | seal-red flag | brass ring solid | 1.15 | |
| Light / dark | same tokens | | | stone `--tr-rope` darkens in dark |

Priority when several apply: Target, Struck, Race, Commission landable, Commission, Errand, Home,
Plain; secondary meanings go to badges on the wall so nothing is lost.

- **Sizes.** About 15 by 20 units at lift 1. Hit area 14px minimum on desktop; on touch the 40px rule
  is met by the chart's port-picking tolerance: a tap within 20px of a port's point selects the
  nearest port (PLANNED; today the hit circle on a phone is about 28px).
- **Motion.** Pennant flutter (phase-offset per port so a coast does not flutter in step), commission
  pulse.
- **Sound.** none.
- **Interaction.** Hover opens the card; click sets the target (opens orders if you can act); keyboard:
  PLANNED each port is reachable from the chart with `[` and `]` (previous and next port by longitude)
  and Enter acts as click.
- **Accessibility.** PLANNED: a visually hidden list of port buttons inside the chart region (one per
  port, "Lisbon, Europe, commission: wine wanted"), each focusable, mirroring the forts, so a screen
  reader user can do everything a pointer can.
- **Data.** `PORTS`, `PORT_POINTS`, `contractPorts` (face-up `contracts` destinations), `race.ports`,
  `errandPorts`, `captain.agents`, `events` (strikes).
- **Status.** PARTLY BUILT (`map/PortFort.tsx`, three kinds only); keyboard ports IN PROGRESS (agent A).

### 4.14 Port labels and collision rules

- **Purpose.** Every port name readable at all times, never under a ship, never cut off.
- **Anatomy.** Uppercase name, `--tr-font-ui` 10.5 units x lift (12px minimum), tracking .12em, weight
  600 (700 for home and commission ports), ink `--ui-text` (to become `--tr-hud-text`), halo stroke
  2.6 x lift of NEW `--tr-label-halo` (today `--ui-ground` at 0.62).
- **Placement rules (design).**
  1. Start at the authored side (`labelSide`, offset `LABEL_OFFSET`).
  2. Obstacles: berthed ship sprites (fanned north-east of the quay), ships at sea, ship names, the
     landmark glyph, forts, the floating money's path, other names already placed, the pane edges
     minus 8px, and the uncovered-area edges (panels).
  3. Try sides in order authored, opposite, then the two perpendiculars, then the four diagonals;
     score each by the fraction of the name's box hidden; take the lowest; ties keep the authored side.
  4. If a ship's own name still overlaps a port name, fade the ship's name to 0.35 (the port name
     wins: ports do not move).
  5. Draw names above ships in the paint order.
  6. At a pane edge, a name that would be cut is flipped to the inner side; if no side fits, it is
     drawn clamped against the edge with its fort's edge indicator (a small chevron) so it is never
     truncated mid-word (today "BOURNE", "NGHAI", "CHOW", "SAN F" are cut: screenshots `e-l1440-b`,
     `e-hs-e`; G-03).
  7. Re-place on every change of ships, zoom, pan stop and panel open; never during a drag (keep the
     last placement while dragging, to avoid jitter).
- **States.** Default; commission or home (bold); target (seal-red underline, PLANNED); hovered (ink
  full, halo full); faded (0.5, only under fog of the sea for unvisited ports, phase 3;
  REMOVED with fog by owner decision, 2026-12-21).
- **Accessibility.** Names are `pointer-events: none` so they never eat a port's click.
- **Data.** `PORTS[].labelSide`, `nudge`; ship positions as above.
- **Status.** PARTLY BUILT (`MapView.tsx`: only "north steps west while a ship is berthed"); full rules
  IN PROGRESS (`map/labels.ts`).

### 4.15 Port hover card

- **Purpose.** Everything public about a port in one place while the pointer rests on it: the RTS
  hover card.
- **Anatomy (design).**

```
+-------------------------------------------+
| LISBON                       [fort glyph]  |  display S, region eyebrow under it
| EUROPE . home port                         |
|-------------------------------------------|
| SELLS    [wine] Wine £45                   |  goods icons 16px before each good
| WANTS    [tea][spices][cotton]... (names)  |
| COMMISSIONS  Wine for £180 (one landed)    |
| BERTHS   Cutty Sark (You), Serica (Taeping)|
| FAIR WINDS  London, Hamburg                |
| PIRATES  [swords x2] on the way out        |
| [ROUTE from Cutty Sark: 4 pts, ties up ]   |  PLANNED: the plotted cost when a ship is selected
+-------------------------------------------+
```

- **States.** Hover (160ms rise); keyboard focus (same card, anchored to the focused port, PLANNED);
  struck port (a red line "Shut by a strike until round 14", PLANNED); no season (no wind row); no
  piracy (no row); empty berths ("none taken").
- **Sizes.** 248px wide (260 at 1440); never off the uncovered pane (flips left/right, clamps top);
  on a phone the hover card is replaced by a tap-to-pin version above the bottom sheet (PLANNED).
- **Tokens.** Today `--ui-panel-raised`, 2px `--tr-brass` border, a wood outline, radius 4. Design:
  the standard card (`.tr-hud-card`: `--tr-card`, `--tr-hairline`, radius 12, elevation 1), labels as
  eyebrows in `--tr-hud-text-soft`, values `--tr-hud-text` (G-11).
- **Type.** Title display S; rows body S; labels eyebrow.
- **Accessibility.** `role="tooltip"`; it must be described by the focused port proxy
  (`aria-describedby`) once ports are focusable.
- **Data.** `PORT_BY_ID`, `GOOD_BY_ID`, face-up `contracts`, `ships` berthed, `windFor`,
  `piracyRating`, PLANNED `ladingPrice` for prices including agents, `events`.
- **Status.** PARTLY BUILT (`map/PortTooltip.tsx`): card style, goods icons, keyboard and phone
  missing.

### 4.16 Ship sprites

- **Purpose.** Units. Each ship shows whose she is, what class, what she carries, whether she is hurt,
  famous or racing, and whether she is selected.
- **Anatomy (`ShipSprite`).** Water shadow (stays on the water when she hops); selection: filled ellipse
  at 0.16, solid ring 1.4, marching outer ring 0.8; hover ring 1.0; wake (two dashed foam trails and a
  bow wave) while under way; hull (varnished topsides `--tr-wood`, dark bottom `--tr-wood-dark`, captain
  colour band along the sheer, varnish line); three masts of bellied square sail lit from the top left
  with lee halves in shade; jib; house pennant at the main truck; tea pennant at the fore truck on a
  race runner; crates on deck per filled slot; broken fore topgallant and torn sail when damaged.
  Overlays in `ShipMarker`: renown stars, damage cross, name with a small pennant, click target, a
  `<title>`.
- **Per class (design; today one clipper for all, G-09).**

| Class | Silhouette | Masts / rig | Hull | Deck | Notes |
|---|---|---|---|---|---|
| Clipper | Long, low, raked bow | 3 masts, full square rig, tall | slim, sheer rising forward | 3 crate spots | today's sprite |
| Barque | Fuller, blunter bow | 3 masts, square on fore and main, gaff mizzen | deeper, beamier | 4 crate spots | matches `ShipPortrait` barque |
| Indiaman | High stern with gallery | 3 masts, shorter, heavier | chequered gunport band | 3 crate spots | guns always shown |

- **Fittings and status overlays.** Guns: a gunport row on any armed ship (`fittings.guns`). Copper: a
  thin copper line at the waterline (`fittings.copper`). Insured: no mark on the chart (card only).
  Damaged: broken spar, torn sail in NEW `--tr-damage`, and a small cross. Renown: one star at smart
  (`RENOWN_SMART`), two at famous (`RENOWN_FAMOUS`), in NEW `--tr-tea` with keyline (today `CHART.tea`).
  Racing: the long tea pennant. Sullen crew: none on the chart.
- **States.**

| State | Treatment |
|---|---|
| Own, berthed | Fanned north-east of the quay by berth index (`berths`), name hidden on a crowded quay unless selected or hovered |
| Own, at sea | Name always shown below the hull; wake line from where she came on this leg |
| Own, selected | Two-tone ring: `--tr-select` face over a `--tr-select-edge` keyline (today face only: 1.28:1 over light shallows, G-04); marching outer ring |
| Own, hovered | Single ring 1.0 at 0.75 |
| Rival | Captain's name instead of the ship's; PLANNED plain-triangle pennant, swallow-tail for own |
| Rival, hovered | NEW `--tr-rival-ring` ring; opens the rival intel card (7.3) |
| Rival, under fog (phase 3) | REMOVED with fog (owner decision, 2026-12-21); was: not drawn, last seen ghost |
| Under way (replay or own passage) | hop and trail (4.17) |
| Dark / light | tokens as listed; captain band always keylined |

- **Sizes.** 30 units across at lift 1, capped at `MAX_PX_PER_UNIT` (about 54px on screen at high
  zoom). Click target 32 by 30 units (at least 40px on touch: PLANNED tolerance as for ports).
- **Type.** Name 9 units, weight 600 (700 selected), halo `--tr-label-halo`.
- **Motion.** Bob 3.4s, pennant flutter, wake dashes; all stop under off.
- **Sound.** creak when your ship casts off.
- **Interaction.** Click your ship: select. Click a rival: open intel (pinned) on touch, hover on
  desktop. Keyboard: Tab cycles your ships when the chart has focus; 1 to 3 select.
- **Accessibility.** `<title>` today says "of 3 slots full" whatever the class (`MapView.tsx`, ShipMarker
  title; a barque has 4: G-20). Design: "Cutty Sark, your clipper, 2 of 3 slots full (tea, silk), bound
  for London, 3 turns." PLANNED a focusable proxy per ship.
- **Data.** `Ship` fields: `ownerId`, `location`, `voyage` (via `shipPosition`, `destinationOf`), `hold`,
  `shipClass`, `fittings`, `damaged`, `renown`; `race.runners` (`raceLots`); `captains[].colour`.
- **Edge cases.** Four ships at the home port at the start: fan, hide names except the selected (today
  "Cutty Sark" sits over the stack and the ships stack over Liverpool's label; screenshots). A ship at
  sea over a port name: the port name wins (4.14 rule 4). Pacific crossings: no glide across the
  world.
- **Status.** PARTLY BUILT (`map/ShipSprite.tsx`, `MapView.tsx` `ShipMarker`): class silhouettes,
  fittings overlays, two-tone ring, tokens for tea and damage, per-class title, focus proxies missing.

### 4.17 The passage: hop, trail and splash

- **Purpose.** Movement reads as a voyage: she sails the route port by port rather than cutting across
  land, like a counter moved across a board.
- **Anatomy.** Path through the waypoints (`waypointsBetween`), eased with `easeInOut`; the sprite
  lifts up to 5 units mid-stretch (`hop`) while her shadow stays and shrinks; a trail of 13 foam
  segments fading behind; on arrival at a quay, a splash (two rings and four drops).
- **Duration.** `min(950, max(380, 260 + length x 1.2))` ms, paced.
- **States.** Full pace; quick (40%); off: the passage snaps, except that with Motion off the code
  keeps a 700ms straight CSS glide (`glide` in `ShipMarker`). Design decision: under Motion off
  nothing should glide; under prefers-reduced-motion the CSS rule already kills it. Remove the glide
  at off so the two agree (G-22).
- **Sound.** creak at the start of your own cast-off.
- **Interaction.** Any click or key skips (`useSkipOnInput`).
- **Edge cases.** A wrap across the date line with no waypoints: no animation. Several ships in one
  turn: they sail together (no queue), the replay steps them one action at a time.
- **Status.** BUILT (`MapView.tsx` `ShipMarker`).

### 4.18 Course plotting and waypoint flags

- **Purpose.** Shows the course the player is about to commit to: where, through which ports, at what
  cost.
- **Anatomy.** Underlay stroke `--tr-wood-dark` 6 x lift at 0.35; course line `--tr-brass-bright` 2.6 x
  lift, dashes 9 7, marching; a flag at each waypoint (pole 22 units, pennant brass, the last one seal
  red) with the running cost beside it.
- **States.** None; plotting (target chosen, route shown); out of reach this turn (flags beyond
  `sailPoints` drawn hollow, PLANNED); standing orders (a multi-port plan for a later turn: same flags,
  dashed underlay, numbered, PLANNED in 7.2, IN PROGRESS in `standingOrders.ts`); cancelled (Esc clears).
- **Design targets.** Flag text in turns ("1", "2 turns") as well as points; a hollow seal-red ring at the
  destination; flags must not cover port names (labels.ts treats flags as obstacles).
- **Tokens.** As above; flag text `--tr-hud-text` on `--tr-label-halo`.
- **Interaction.** Click a port: plot. Click it again or press Enter on the Cast off command: commit.
  Esc: clear. Shift-click a further port: append a leg (standing orders, phase 2).
- **Data.** `plannedRoute` (`planRoute` / `planFastestRoute`), `sailPoints[shipId]`, `routeTurns`.
- **Status.** BUILT (points); turns and hollow flags IN PROGRESS / PLANNED.

### 4.19 Race marks and Admiralty pennants

- **Race marks.** While the Great Tea Race is open, each China tea port gets a small square tea-chest
  mark and London a chequered finish flag. Design: fold these into the fort's state (4.13, Race port)
  and keep only the finish flag at London as a separate mark. Tokens NEW `--tr-tea`, keyline. Today
  drawn with `CHART.labelHalo` boxes (pale in dark mode). Data: `state.teaRace`, `TEA_RACE_PORTS`,
  `RACE_FINISH`. Status: PARTLY BUILT (`MapView.tsx` `RaceMarks`).
- **Admiralty pennant.** A blue pennant at each port the viewer carries dispatches for (errands).
  Design: the fort's Errand state plus a "by round N" figure on hover. Token NEW `--tr-errand`. Data:
  `captain.errands`. Status: PARTLY BUILT (`MapView.tsx` `AdmiraltyPennant`).

### 4.20 Floating money

- **Purpose.** Where money changes hands, the amount rises from the place it happened.
- **Anatomy.** "+£240" or "−£52" in the display serif 15 units x lift, bold, gain or loss token, with a
  halo stroke; rises 26 units and fades over 1700ms.
- **Placement (design).** Anchor: the ship whose action caused it (from the log entry's `data.ship` or
  the acting ship), else the port, else the captain's first ship (today always the captain's ship in
  port or first ship). Default above the masts; if that would collide with the ship's name, a port
  name or the pane top, step to the right of the ship; if several floats share an anchor, stack them
  16 units apart in arrival order and stagger 120ms (today two floats print on top of each other at the
  same spot: screenshot `e-hs-e`, G-02).
- **States.** Gain; loss; several at once; off-screen anchor (a small arrow at the pane edge, PLANNED,
  or nothing); Motion off: not drawn (the counter pulse, the coin burst's absence and the alert line
  carry the news).
- **Tokens.** `--tr-gain`, `--tr-loss`, halo `--tr-label-halo`.
- **Edge cases.** Two implementations exist: the chart's SVG text and the unused HTML `.tr-float-text` in
  `styles.css` (sans, not serif). Keep one: the SVG version, in the UI sans with tabular figures, to
  match the counters (G-23).
- **Data.** Cash deltas between renders (`prevCash` in `MapView`); design: read the new log entries
  instead (`useBoardEvents`, IN PROGRESS), which know the ship and port.
- **Status.** PARTLY BUILT (`MapView.tsx`, floats).

### 4.21 Chart pulses (rival actions)

- **Purpose.** During the rivals' replay the chart shows what each did where it happened.
- **Anatomy (IN PROGRESS, `map/Pulse.tsx`).** At the port: arrival ring and splash; coins for a sale;
  crates rising for a load; a flash for a storm; crossed swords for pirates. About one second.
- **States.** Per kind; Motion off: still ring and mark held about 1.5s then removed.
- **Tokens.** Ring `--tr-select` for own (never shown for own in replay), `--tr-rival-ring` for rivals;
  coins `--tr-coin`; storm `--tr-storm`; swords `--tr-pirate-bone` on `--tr-pirate`.
- **Sound.** coin (only for the viewer's own money), rumble, cannon (2.12).
- **Data.** New log entries per replay frame (`useBoardEvents`).
- **Status.** IN PROGRESS.

### 4.22 Compass rose and cartouche

- **Compass rose.** Pane-fixed, bottom left of the uncovered area: brass rose with a red north point
  and an N. Design: 48px at desktop, 36px on a phone; turns 2 degrees towards the season's prevailing
  wind over 2s when the season changes (PLANNED; still under off). Status: BUILT (`MapView.tsx`
  `CompassRose`).
- **Cartouche.** A parchment label "THE TEA RACE / A chart of the clipper routes, 1860s" beside the rose.
  Today its subtitle is about 7px and unreadable, and a red seal dot overlaps its corner (screenshots).
  Design: a scroll-ended cartouche, title in display 12px, subtitle 10px italic serif, the wax seal (6.6)
  at its right end clear of the text; hidden when the uncovered chart is under 700 units. Status:
  PARTLY BUILT (`MapView.tsx` `Cartouche`).

### 4.23 Zoom controls

- **Purpose.** Zoom without a wheel or pinch.
- **Anatomy.** Three 44px buttons stacked bottom right (a row on a phone): plus, minus, fit.
- **States.** Default, hover, pressed, focus, disabled at the zoom limits (PLANNED: today never
  disabled), dark/light.
- **Tokens (design).** The standard card button: `--tr-card` face, `--tr-hairline`, radius 10, elevation
  1, glyphs as drawn icons (Plus, Minus, Fit as four corner brackets) in `--tr-hud-text`. Today the
  inline styles use `--ui-panel-raised`, a 2px brass border and a wood outline, bridged by `!important`
  rules in `styles.css` (`.tr-zoom > button`) and the "fit" label is lowercase 0.6rem text (G-13).
- **Interaction.** `+`/`=` and `-` with the chart focused, `0` to fit.
- **Accessibility.** Labels "Zoom in (+)", "Zoom out (-)", "Fit the whole chart (0)".
- **Status.** PARTLY BUILT (`MapView.tsx` `zoomButton`), restyle IN PROGRESS (agent A).

### 4.24 Keyboard pan and chart focus

- Arrows or W A S D pan by a step proportional to the pane; `+`, `-`, `0` zoom; Tab cycles own ships
  while the chart (marked `data-hud-owns-tab`) has focus; `C` centres; PLANNED `[` and `]` step through
  ports, Enter opens the focused port's card and sets the target.
- Focus outline: 3px `--tr-select` inset (fallback colour in `MapStyles` is `#7fe3c4`, a teal unrelated
  to the token: G-19).
- Status: BUILT (pan, zoom), PLANNED (ports).

---

## 5. The HUD

### 5.1 Resource bar

- **Purpose.** The figures that decide every turn, always in view, with change made visible.
- **Anatomy.** Rail (`.tr-hud-rail`, carved wood ring masked to a 5px border, brass rivets at the
  corners, parchment face). Left: wax seal (6.6) with the company letter, the voyage name (display M),
  the round and the active captain (eyebrow, a colour dot). Centre: counters. Right: controls (5.2).

```
[(T)] Voyage name       [(£) MONEY  £1,240] [(cert) SHARES 3/10] [(ship) SHIPS 2/3] [(rose) SEASON Spring 4 rds] [STAGE II/IV ===o--]
      ROUND 12 . (o) You
```

- **The counters** (`.tr-hud-counter`: brass medallion with icon, eyebrow label, value Figure L):

| Counter | Value | Icon | Shown when | Pulses on | Title / popover | Data |
|---|---|---|---|---|---|---|
| Money | `money(captain.cash)`, counted up | Coin | always | change; coin burst on gain | PLANNED popover: cash, debt, arrears, wages due next round | `captain.cash`, `debt`, `arrears`, `wagesFor` |
| Shares | `shares/10` | Share | classic rules | change | "6 to declare; the bank holds N at £P" | `captain.shares`, `sharesRemaining`, `sharePriceFor` |
| Worth | `assetValue` | Share | voyage rules | change | "Cash, ships and cargo at standing prices" | `assetValue` |
| Ships | `n/3` | Ship | always | change | "n of at most 3 ships" | `MAX_SHIPS`, ships owned |
| Season | season name, rounds left or the selected ship's wind phrase | Compass wind (arrow from the wind's side) or plain compass | weather on | PLANNED on season change (today `value={0}`, never pulses: G-27) | Year, turn of season, legend for chevrons and swords | `seasonOf`, `roundsLeftInSeason`, `voyageYear`, `windForShip` |
| Stage | roman numeral and name, meter | none (PLANNED: a small era medal) | eras on | change | popover with the track and what the next stage brings (5.3) | `currentEra`, `hud/stage.ts` |
| PLANNED Declaration | "Claimed: 7 turns" in seal red | Seal | a declaration stands | each turn | who, what they must hold | `declaration` |
| PLANNED Tea race | "Race: 3rd year, 11 rds" | Tea chest | race open | open, placing | placings so far | `teaRace` |

- **States.** Your turn; a rival's turn (the bar always shows the viewer's own figures, never the
  active seat's; the round line names who is at the helm); hot-seat (the bar shows
  the active human); game over (counters hidden, the scene takes over); loading (the loader, never an
  empty bar).
- **Sizes.** 56px tall at 1440 and 1280; 52px on a phone with tight counters (no icons, labels kept),
  Season and Stage moved to the menu, the voyage name hidden, "RD 1".
- **Tokens.** Rail as 2.2.2; counter `--tr-hud-slot` face, `--tr-brass` rim, `--tr-hud-text` value,
  `--tr-hud-text-soft` label, medallion `--tr-brass` to `--tr-brass-bright`, ink `--tr-wood-edge`.
- **Motion.** Pulse 720ms, value roll 460ms, coin burst 900ms (money gains only).
- **Sound.** coin with the burst (if sound on).
- **Accessibility.** `<header aria-label="Resources">`. Each counter's label and value read as one
  ("Money, £1,240"). Changes are not announced from the bar (the alert feed carries them). Titles are
  supplementary; the popovers (PLANNED) must open on focus and click, not hover alone.
- **Edge cases.** Long voyage names clip with an ellipsis at 14rem; six captains: the round line shows
  only the active captain; a negative change while arrears are owed pulses loss even if cash rose
  net of nothing (fine).
- **Status.** BUILT (`hud/ResourceBar.tsx`); popovers, declaration and race counters PLANNED; Stage
  folding IN PROGRESS.

### 5.2 The bar's controls and the phone menu

- **Purpose.** Screen settings and exits, quiet and out of the way.
- **Desktop anatomy.** Kit quiet buttons, one size: Motion (cycles full, quick, off), Sound (on, off;
  IN PROGRESS), Theme (Dark mode / Light mode), Guided run (when a run can be planned), `?` (key
  sheet), Lobby.
- **Phone anatomy.** One `Menu` button (wood button, 40px) opening a sheet (card, elevation 6) with:
  Show the minimap, Show the alerts, Season and Stage read-outs (PLANNED), then the same controls.
- **States.** Closed; open (Esc or a click outside closes; choosing an item closes); focus returns to
  Menu on close (PLANNED: today focus is not managed).
- **Tokens.** Kit quiet buttons; sheet `.tr-hud-frame`.
- **Accessibility.** `aria-expanded`, `aria-haspopup`; the sheet should be `role="menu"` only if its
  items are `role="menuitem"` with arrow-key movement; today it is `role="menu"` with plain buttons.
  Design: make it a plain disclosure (`role` none, a labelled group) to avoid a false menu contract
  (G-28).
- **Status.** BUILT (`hud/ResourceBar.tsx`), Sound IN PROGRESS.

### 5.3 Stage counter (was the stage strip)

- **Purpose.** Where the game stands in its growth and what the next stage opens.
- **Anatomy.** Counter: "II Rough seas" with a thin brass meter under it (marks per stage, reached
  marks filled). Popover on click or focus: the track (dots per stage, today marked), each stage's
  name and rules (`RULE_LABELS`), and how to reach the next ("Reach level 3", or "From round 25").
- **States.** Calendar-driven; level-driven (careers on); final stage ("everything is in play").
- **Data.** `rampPlan`, `era`, `currentEra`, `nextEraOf`, `levelDriven`, `tableLevel` (`sim/eras.ts`);
  `hud/stage.ts`.
- **Gap fixed.** The old strip (`EraBanner`) repeated the counter's "Stage 1/4" and took 30px of chart
  (48px on a phone) (G-06).
- **Status.** IN PROGRESS (`hud/stage.ts`, `.tr-stage-*` in `styles.css`); `EraBanner.tsx` to retire.

### 5.4 News line and declaration banner

- **News line (`NewsBanner`).** The world events in force as one line under the bar: glyph, effect,
  rounds left. Design: move into the alert feed's header as "In force" chips (one per event, glyph and
  short effect, a ring of rounds left), so the chart keeps its height; each chip clicks through to the
  port or opens the market for the good. Glyphs drawn, not characters (2.9). Tokens: chips are
  `--tr-hud-slot` with `--tr-quiet-rule`; strike and embargo `--tr-loss` text, glut `--ui-warn`,
  shortage and bounty `--tr-gain`. Data: `events`, `newsLine`, `GLUT_FACTOR`, `SHORTAGE_FACTOR`,
  `BOUNTY_PER_UNIT`. Status: BUILT as a strip with radius 2 and text glyphs (`NewsBanner.tsx`); the chip
  form PLANNED.
- **Declaration banner.** "X has claimed the company. N of 12 turns left. At the close they must still
  hold 6 shares, £750 and a ship." Design: a seal-red counter in the resource bar (5.1) plus, on the
  turn of the claim and each of the last three turns, an event card. Today a plain tinted strip in old
  styles (`GameScreen.tsx`, `declarationBanner`). Data: `declaration`, `DECLARATION_TURNS`,
  `SHARE_MAJORITY`, `VICTORY_CASH`. Status: PARTLY BUILT.

### 5.5 Minimap

- **Purpose.** The whole world at a glance; jump the camera.
- **Anatomy.** 200 by 113px SVG: `--tr-sea-deep` water, `--tr-sand` land, brass port dots, a dot per ship
  in her captain's colour with a dark rim (own ships on top, the selected larger with a `--tr-select`
  rim), and the visible chart as a `--tr-select` box (split in two across the date line). Framed by a
  2px brass border, radius 3.
- **Design additions.** Card frame like the others (radius 8 inside the rail, hairline); the viewport
  box two-tone (face plus keyline) and 2px, with corner ticks; commission ports as brass rings;
  the plotted course as a thin brass line; storm cells as faint grey blots (weather on); under fog of
  the sea, unseen water darker and rival dots only where seen (REMOVED with fog, owner decision,
  2026-12-21). Phone: opened from the menu, 140 to 200px.
- **States.** Default; hover (crosshair, a ghost box where a click would land, PLANNED); focus
  (`--tr-select` outline); dragging the box (PLANNED: drag to pan continuously).
- **Interaction.** Click to jump; arrows nudge a tenth of the world; PLANNED Enter or Space centres on
  the selected ship (today the element is `role="button"` but neither key does anything: G-16).
- **Accessibility.** Label "Minimap: click to move the chart there". Design label adds "arrow keys move
  the view".
- **Data.** `ships` (`shipPoint`, `hud/geo.ts`), `captains`, `PORT_POINTS`, `ViewRect` from `onViewChange`.
- **Status.** BUILT (`hud/Minimap.tsx`); additions PLANNED.

### 5.6 Alert feed

- **Purpose.** What just changed, as an RTS lists "unit under attack": click to look.
- **Anatomy.** Card (elevation 1), header "ALERTS . ROUND n" with a fold button; up to six items, newest
  first, each a colour dot (the captain), the line in a tone, and (when the line names a port) a button
  that jumps the chart. Folded: a chip "Alerts (n)".
- **Every log kind.** `LogKind` in `sim/types.ts`. Tone is the text colour on `--tr-card`; "Feed"
  says whether it appears; "Jump" where a click goes; "Group" how repeats collapse (design).

| Kind | Feed | Tone | Glyph (design) | Jump | Group (design) |
|---|---|---|---|---|---|
| roll | no (noise) | n/a | dice | n/a | n/a |
| sail | yes | text | sail | destination port | one line per ship per turn |
| arrive | yes | `--ui-verdigris` | anchor | port | |
| storm | yes | `--tr-loss` | cloud | ship's position | |
| piracy | yes | `--tr-loss` | swords | ship | |
| insurance | payouts only | `--tr-gain` | shield | port | premiums never |
| fitting | yes | text | hammer | port | |
| season | yes | `--tr-hud-accent` | compass | none | |
| buy | yes | text | crate | port | **collapse: "Lightning loads 3 lots at Liverpool (cloth, cloth, tea)"** (today three near-identical lines, screenshot `e-hs-f`: G-14) |
| deliver | yes | `--tr-gain` | coins | port | |
| missed | yes | `--tr-loss` | broken seal | port | |
| ship | yes | `--ui-verdigris` | slipway | home port | |
| share | yes | `--ui-verdigris` | certificate | none (opens counting house, PLANNED) | collapse repeated buys |
| declare | yes | `--ui-warn` | seal | none | also a counter |
| lapse | yes | `--ui-warn` | broken seal | none | |
| victory | yes | `--ui-brass` | laurel | none | |
| contract | yes | text | card | destination | |
| event | yes | by event kind | event glyph | port or none | |
| wages | yes (own only) | `--tr-loss` | purse | none | one per round |
| stock | yes | text | ticker | none | collapse |
| agent | yes | text | plaque | port | |
| teaRace | yes | `--ui-brass` | tea chest | port | |
| encounter | yes | text | spyglass | ship | |
| crackOn | yes | text, loss if damaged | sail lines | ship | |
| repair | yes | text | mallet | port | |
| charter | yes | `--tr-gain` on reward | scroll | none | |
| renown | yes | `--ui-brass` | star | ship | |
| career | levels only | `--tr-hud-accent` | rank | none | |
| era | yes | `--tr-hud-accent` | medal | none | |
| letter | outcomes | text | envelope | port | |
| wager | outcomes | text | dice and coin | port | |

- **States.** Open; folded (chip); empty ("Quiet seas."); new items (a 1.2s brass flash on the left
  rule, IN PROGRESS `.tr-alert-new`); during replay (follows the replayed log); phone (from the menu,
  full width at the top, closes after a jump).
- **Sizes.** 250px wide; max 45% of the chart's height, scrolls; items min 32px tall, 40px on touch.
- **Tokens.** Card; item rule `--tr-quiet-rule` (today `--ui-rule`); tones as table (mixing `--ui-*`
  tones is acceptable only because 2.4 shows they pass on `--tr-card`; design moves them to `--tr-*`
  equivalents: `--tr-gain`, `--tr-loss`, `--tr-hud-accent`).
- **Type.** Body S; header eyebrow.
- **Interaction.** Click an item: jump the chart to its port (600ms); PLANNED also select the ship if it
  is yours. Fold button 40px on touch (today 26px, and the folded chip has `minHeight: 36`,
  `AlertFeed.tsx`: G-15).
- **Accessibility.** `aria-live="polite"` is on the whole list today, so a re-render during replay can
  re-announce it; design: a separate visually hidden live region that receives only new entries'
  text (IN PROGRESS `.tr-alert-live`).
- **Data.** `view.log` (`LogEntry.kind`, `text`, `data`, `seq`, `round`), `captains`. Port lookup is by
  name in the text (`portInText`, `hud/geo.ts`) because entries carry no port field (open item in the
  plan); design asks the sim nothing new: read `data.port` where the sim already writes it, else the
  text.
- **Status.** BUILT (`hud/AlertFeed.tsx`); grouping, glyphs, live region, targets PARTLY / IN PROGRESS.

### 5.7 Ship card

- **Purpose.** The selected unit: who she is, what she can do this turn, what she carries.
- **Anatomy.**

```
+------------------------------------------------+
| [portrait 64] Cutty Sark            [renown **]|  display M
|               CLIPPER . 8 PTS . (guns)(copper) |  eyebrow, fitting badges (PLANNED)
|               Tied up at Liverpool             |  body S, positionText
|               [tea][silk][  ]   insured (shield)| cargo slots 32px, insured badge (PLANNED)
|               damaged: repair £40 (PLANNED)     |
+------------------------------------------------+
```

- **States.** None selected ("No ship selected. Press Tab or choose one on the chart."); own berthed;
  own at sea ("2 of 7 pts to Lisbon", progress bar along the card's foot, PLANNED); rolled (points
  shown); not rolled; damaged; racing (tea pennant badge); sullen crew; a rival selected (PLANNED: the
  card shows the rival's ship read-only with an "intel" eyebrow, rather than staying on your ship);
  several selected (phase 2: a stack of up to three mini portraits with combined hold counts).
- **Cargo slot.** 32px square sunk slot; filled: raised face, brass rim, goods icon 24px, springs in
  340ms; hover title the good's name and what was paid (`lot.paid`), and freshness when deadlines are on
  (`freshness(turnsHeld)`), and "race tea" when it counts (PLANNED, today only the name).
- **Tokens.** Card; slots `--tr-hud-slot` / `--tr-card-raised`, rim `--tr-brass`, empty rim
  `--tr-quiet-rule`.
- **Accessibility.** The slot row is labelled "Hold: 2 of 3 slots"; each filled slot is an image with
  the good's name. PLANNED: the card is a `section` with a heading (the ship's name).
- **Data.** `Ship` (`name`, `shipClass` via `SHIP_CLASSES`, `slotsOf`, `hold`, `fittings`, `insured`,
  `damaged`, `renown`), `sailPoints`, `positionText`.
- **Status.** BUILT (core) (`hud/CommandDeck.tsx`); badges, progress, freshness, rival read-out PLANNED.

### 5.8 Command card

- **Purpose.** The orders for the selected ship, each with a hotkey and, when unavailable, the reason.
- **Anatomy.** A grid of lacquered wood buttons (`.tr-hud-btn`): icon above label, an engraved hotkey
  chip top left; disabled buttons become flat parchment tiles with the reason in visible text. Four
  columns today (eight commands); five when wide (IN PROGRESS `.tr-cmd-grid[data-wide]`).
- **Every command.** "Today" is what `GameScreen.tsx` builds in `commands`; "Design" adds the rest of
  the turn's per-ship actions so the card covers the turn without opening the fleet panel.

| Command | Hotkey | Today / design | Enabled when | Disabled reasons (in order) | Action | Sound |
|---|---|---|---|---|---|---|
| Roll | R | today | your turn, phase `roll` | "X is at the helm"; "The voyage is over"; "Rolled this turn"; "Not now" | `ROLL` | bell then dice (PLANNED dice rattle) |
| Cast off / Cast off: Port | Enter (PLANNED; today none) | today | rolled, ship berthed, a different reachable port targeted | the act reasons; "Choose a ship first"; "She is at sea"; "Choose a port on the chart"; "No sea route there" | today opens the fleet panel and clicks `#cast-off-button`; design: dispatch `SAIL_TO` directly, the panel only for routes with choices | creak |
| Load | L (PLANNED) | today | rolled, berthed, room in hold, port supplies something | "She is at sea"; "Her hold is full"; "Nothing to load here" | today reveals the first `load-cargo-*`; design: a goods picker popover over the card (icons, price, star for wanted goods) | crate thump (PLANNED) |
| Land / Sell | S (PLANNED) | today | berthed with cargo a card here wants, or quayside sales on | "She is at sea"; "Her hold is empty"; "No buyer for her cargo here" | `DELIVER` for the best card, or reveal the sale buttons | coin |
| Centre | C | today | a ship selected | "Choose a ship first" | jump the chart | none |
| Next ship | Tab | today | two or more ships | "No ships"; "Only one ship" | cycle selection | none |
| Exchange | E | today | always | none | toggle the exchange panel | page turn (PLANNED) |
| Fleet | F | today | always | none | toggle fleet and orders | none |
| Insure | I | design | rolled or not, berthed, insurance in play | "No underwriters in this game" (hazards off); "She is at sea" | `SET_INSURANCE` toggle, `aria-pressed` | quill |
| Crack on | K | design | at sea, rolled, `canCrackOn`, `pressSail` on | "Not in this game"; "Already driven this turn"; "Roll first" | `CRACK_ON` | creak, louder |
| Repair | P | design | damaged and berthed | "She is sound"; "She is at sea"; "Not enough money (£40)" | `REPAIR_SHIP` | mallet |
| Fit guns / copper | G | design (popover) | berthed, fitting not owned | "Fitted already"; "Not enough money" | `BUY_FITTING` | mallet |
| Jettison | J | design, behind a confirm | cargo aboard | "Her hold is empty" | `JETTISON` (confirm: "Over the side for nothing?") | splash |
| Buy a ship | B | design (counting house shortcut) | your turn, under three ships, enough money | "Three ships already"; "Not enough money (£250)" | `BUY_SHIP` (class picker when classes on) | bell |
| Declare | D | design | 6+ shares, no declaration standing | "You need 6 shares"; "A claim already stands" | `DECLARE` behind a confirm | seal |

  Layout at 1440: two rows of five (Roll, Cast off, Load, Sell, Insure / Centre, Next, Exchange, Fleet,
  More). "More" opens a popover with the rest (Crack on, Repair, Fit, Jettison, Buy ship, Declare), each
  with its hotkey. At 1280: two rows of four plus More. Phone: three buttons (Cast off, Load, Sell), the
  rest under the menu's "Orders" item (PLANNED).

- **States.** Default; hover (lift 1px, brighter, select glow); pressed (scale 0.97, inset); focus (2px
  `--tr-select` outline at 3px offset); disabled with reason; toggled (`aria-pressed`, brass rim, used by
  Insure and the panel toggles); loading (a request in flight never applies: the game is local first);
  a rival's turn (all orders disabled with "X is at the helm"); replay (disabled, "Watching the
  rivals").
- **Layout stability.** Today a disabled button hides its icon to fit the reason, so the grid's look
  jumps between states (`CommandButton`). Design: keep the icon, shrink it to 14px, and put the reason
  under the label in Reason type; button height fixed at 52px (G-25).
- **Tokens.** Wood `--tr-btn-top`/`--tr-btn-bottom`, text `--tr-on-wood`, chip `--tr-chip` with
  `--tr-wood-edge` text; disabled `--tr-hud-slot`, `--tr-quiet-rule`, `--tr-hud-text-soft`.
- **Type.** Label 0.8rem 600; reason 0.66rem (0.62 minimum on a phone, not 0.58).
- **Accessibility.** `role="group"` "Orders"; each button has `aria-keyshortcuts` and, when disabled,
  `aria-describedby` to its reason. PLANNED: roving tabindex (one Tab stop, arrows move) so the card is
  not eight Tab stops; disabled buttons stay focusable (`aria-disabled` rather than `disabled`) so a
  keyboard user can read why.
- **Data.** `phase`, `sailPoints`, `selectedShip`, `targetPort`, `planRoute`, `PORT_BY_ID[].supplies`,
  `contracts`, `hazards`, `canCrackOn`, `REPAIR_PRICE`/`repairPriceFor`, `FITTING_PRICES`,
  `SHIP_CLASSES`, `SHARE_MAJORITY`, `declaration`.
- **Status.** PARTLY BUILT (`hud/CommandDeck.tsx`, `GameScreen.tsx` `commands`): eight commands;
  direct dispatch, the design commands, More, roving focus and stable layout missing.

### 5.9 End-turn seal

- **Purpose.** The one big button: the turn's next step. It is also the guided tour's turn-bar target
  (`roll-button`, `end-turn-button` must keep their ids on exactly one element each).
- **Anatomy.** A wax seal in a brass bezel: radial seal-red face, 2px brass border, inner bright-brass
  ring, embossed label, a specular sheen under the text, a breathing glow behind when ready.
- **Every state.**

| State | Label (desktop / phone) | id | Look | Breath | Hotkey | Enabled |
|---|---|---|---|---|---|---|
| Must roll | "Take the wind: roll for her/the fleet" / "Roll" (today "Take the wind", wraps) | `roll-button` | seal | yes | R, Space | yes |
| Rolled, nothing pending | "End the turn" / "End turn" | `end-turn-button` | seal | yes | Space | yes |
| Rolled, ships awaiting orders or offers unanswered | "End the turn" | `end-turn-button` | seal | no | Space | yes; first press arms the confirm |
| Confirming | "End it anyway" plus a quiet "Wait, give her orders" / "Wait" | `end-turn-button` | seal, brass border brighter | no | Space again ends | yes |
| Rival's turn (computer) | "Taeping is taking their turn" (text, no button) | none | soft text | n/a | none | n/a |
| Replay running | "Watching the rivals: Skip" (PLANNED: today the seal shows Roll under the replay) | none | quiet | n/a | any key skips | skip only |
| Hot-seat handover | hidden under the cover | none | | | | |
| Game over | "X carried the company." | none | brass text | n/a | | |
| Disabled (never today) | as last label | | saturate 0.3, opacity 0.6 | no | | |

- **Sizes.** Min 96 by 56px; at 1440 it fills its column (about 300 by 56); on a phone at most 120px
  wide and two words, never wrapping to three lines.
- **Tokens.** `--tr-seal`, `--tr-seal-dark`, `--tr-brass`, `--tr-brass-bright`, `--tr-on-seal`,
  `--tr-seal-glow`, bevel and shadows.
- **Type.** Seal step (display 1.02rem 700, embossed).
- **Motion.** Hover lift 180ms spring, press 70ms, breath 2.8s; under Motion off the glow should stay
  at a steady 0.6 so "ready" is still shown (today it vanishes).
- **Sound.** bell at the start of your turn; PLANNED seal thud on End.
- **Accessibility.** `aria-keyshortcuts`; the confirm's warning is the deck note (`turnNote`) and should
  be linked with `aria-describedby`.
- **Data.** `phase`, `isHuman`, `canAct`, `mustRoll`, `shipsAwaitingOrders`, `offersAwaiting`,
  `letterAwaiting` (`sim/attention.ts`), `winnerId`.
- **Status.** BUILT (`GameScreen.tsx` primary, `.tr-hud-primary`); phone labels, replay state and
  still glow PLANNED.

### 5.10 Key sheet and the hotkey map

- **Key sheet.** Modal card (elevation 6 over `--ui-scrim-light`), title "Keys", a two-column table:
  engraved chip, meaning; a note; Close (focused on open). Esc, `?` or Close dismisses. Design: group the
  rows as Turn, Ships, View, Panels; rules between rows `--tr-quiet-rule` (today `--tr-wood-edge`,
  heavy). Status: BUILT (`hud/KeySheet.tsx`).
- **The full map (design).** Keys never fire while typing, with Ctrl/Cmd/Alt, over a dialog, or (orders)
  off your turn.

| Group | Key | Action | Status |
|---|---|---|---|
| Turn | R | Roll | BUILT |
| Turn | Space | Roll, or end the turn once rolled | BUILT |
| Turn | Enter | Cast off for the plotted course | PLANNED |
| Ships | Tab / Shift+Tab | Next / previous ship (chart or page focus only) | BUILT |
| Ships | 1 2 3 | Select ship | BUILT |
| Ships | Ctrl+1 to 3 | Save a group (phase 2; uses a modifier, so it must be exempted from the "no modifier" rule) | PLANNED |
| Ships | L / S / I / K / P / G / J | Load, Sell, Insure, Crack on, Repair, Fit, Jettison | PLANNED |
| View | C | Centre on the selected ship | BUILT |
| View | Arrows, W A S D | Pan (chart focused) | BUILT |
| View | + - 0 | Zoom, fit | BUILT |
| View | [ ] | Previous / next port | PLANNED |
| View | Home | Jump to the home port | PLANNED |
| Panels | E / F | Exchange / fleet | BUILT |
| Panels | M | Minimap (phone and desktop) | PLANNED |
| Panels | N | Alerts fold | PLANNED |
| Panels | Esc | Close panels, then clear the course | BUILT |
| Help | ? | Key sheet | BUILT |

### 5.11 Tooltips and titles

- Native `title` is supplementary only: phones never show it. Anything a player needs is visible text
  (disabled reasons) or a card that opens on click and focus as well as hover (port card, intel card,
  counter popovers).
- Hover delay 300ms for HTML tooltips; chart cards open at once (they are the point of hovering).
- One style: the standard card at elevation 1, max 260px, body S, a 6px arrow in `--tr-card` with the
  hairline (PLANNED for counter popovers; `.tr-stage-pop::before` is the first, IN PROGRESS).

### 5.12 Launchers and the panel shell

- **Launchers.** Two cards on the chart's top corners: "The exchange / 5 COMMISSIONS" and "Your fleet and
  orders / 1 AWAITING ORDERS" (warn tone). `.tr-launcher.tr-hud-card`, 40px minimum on touch. Hidden while
  their panel is open. Status: BUILT (`GameScreen.tsx` `launcher`).
- **Panel shell.** `.tr-panel`: card, radius 12, elevation 4, slides from its side in 250ms, hidden once
  out of sight so its controls cannot take focus; a bottom sheet (58%) on a phone. Head: title (display
  S) and a close button. Design: close button 40px, radius 8, a drawn Close glyph, card colours (today
  32px, radius 2, `--ui-rule`, a text `✕`: G-10, G-17); the head gets a thin brass rule under it; the body
  uses `--tr-card` sections (today the panel body is `--ui-ground` with older `--ui-panel` sections).
  Status: PARTLY BUILT.

### 5.13 The exchange panel

Order inside (today): Tea race (leads while running), Commissions or the voyage Market, Tea race (when
not running), Captains table, Port ledger.

| Section | Purpose | Anatomy (design) | Data | Status |
|---|---|---|---|---|
| Commissions (`ContractBoard`) | The five face-up cards: what pays and who is nearest | Five cards, each: goods icon 24px, good and reckoned price, "wanted at Port", sources (bold where cheapest), payouts 1st x4 and 2nd x2, "pays £180 next", fills as captain dots, distance to nearest seller for the reference ship, a clock ring when deadlines are on. Focusing a card draws its sources and destination on the chart. Card ids `contract-card-<id>` kept. | `contracts`, `payoutFor`, `nextRank`, `cheapestSources`, `CONTRACT_LIFE_ROUNDS`, `distanceBetween` | BUILT, old card style (left rule, radius 2) |
| Market (`MarketBoard`, voyage rules) | Live prices and spreads | Table of goods by port with drift arrows; best spreads first | `livePrice`, `sellsFor`, `bestSpreads`, `priceDrift` | BUILT, old style |
| Tea race (`TeaRacePanel`) | The year's race: open, placings, who carries race tea | Banner with tea chest, rounds left ring, runners list (ship, lots, distance to London), placings with purse | `teaRace`, `raceLots`, `TEA_RACE_PURSE`, `TEA_RACE_PREMIUM` | BUILT, old style |
| Captains table (`CaptainsTable`) | Standings | Rows: banner (6.5), name in `captainInk`, shares, cash, ships, worth; leader marked | `captains`, `assetValue` | BUILT; names in raw captain colour (G-01) |
| Port ledger (`PortLedger`) | Every port's goods at a glance | Rows by region; goods icons for sells and wants; click sets the target; ids `ledger-port-<id>` kept | `PORTS`, `ladingPrice` | BUILT, old style |

States for the panel: open, closed, phone sheet, a section empty (no race: hidden), rival's turn (read
only). Tokens: sections as `--tr-card` cards with `--tr-hairline`, headings display S, eyebrows.

### 5.14 Fleet and orders panel

Order inside (today, orders first): Fleet, Port panel (orders), Seamanship, Letters, Counting house,
Career, Charters, Rival fleets, Chronicle.

| Section | Purpose | Key elements and tour ids | Data | Status |
|---|---|---|---|---|
| Fleet (`FleetPanel`) | Your ships, pick one | Row per ship: profile, name, dice, points, state line ("awaiting orders" in warn), hold summary, renown stars; `ship-button-<id>` | `ships`, `sailPoints`, `dice`, `crackedOn` | BUILT, old style |
| Orders (`PortPanel`) | What to do at this quay | Load buttons per good (`load-cargo-<good>`, star when wanted), land buttons (`land-contract-<id>`), quayside sale, set a course (target, points, turns, legs, wind, pirates), `cast-off-button`, fittings, repair, sell ship, agent; becomes the port scene (5.15) | `PORT_BY_ID`, `ladingPrice`, `saleProceeds`, `planRoute`, `windFor`, `insurancePremium` | BUILT; scene IN PROGRESS (agent D) |
| Seamanship (`SeamanshipPanel`) | Crack on, encounters | Crack-on buttons per ship with risk; encounter cards (derelict, castaways, trader, pilot) with accept and decline | `canCrackOn`, `sparRisk`, `encounters` | BUILT |
| Letters (`LettersPanel`) | The sealed letter this turn | A letter card: wax seal, headline, body, accept and decline; errands list with rounds left | `letters`, `errands`, `wagers` | BUILT |
| Counting house (`CountingHouse`) | Shares, loans, exchange, agents, ships | Share buy/sell (`buy-share-button`), hostile bid, declare, loans, stocks, buy ship (class picker) | `sharePriceFor`, `hostileBidPrice`, `loanCeilingFor`, `COMPANIES`, `SHIP_CLASSES` | BUILT |
| Career (`CareerPanel`) | Level and skills | XP bar, level, skill tree by branch, learn buttons | `career.ts` | BUILT |
| Charters (`ChartersPanel`) | Owners' objectives | Two charter cards with progress bars and rewards | `charters`, `charterText` | BUILT |
| Rival fleets (`RivalFleets`) | Where every rival is | Per rival: banner, ships, holds as goods icons, destinations | `ships`, `captains` | BUILT |
| Chronicle (`ChronicleLog`) | The full log | Scrolling list keyed by `seq` | `log` | BUILT |

Design for the whole panel: each section a collapsible card with a summary line when collapsed
("Counting house: 3 shares, £0 debt"); remember collapse per section in localStorage; orders never
collapse.

### 5.15 The port scene

- **Purpose.** Arriving in port is an event: the orders panel opens on an illustrated quay, the way a
  strategy game opens a building's screen. Same controls, more place.
- **Anatomy.**

```
+--------------------------------------------------+
|  [ illustrated quay, 360 by 150, region motif ]  |  sky, water, warehouses, cranes, berthed ships
|   harbour master (figure)  "Wine is dear today"  |  one line of flavour from the state
|--------------------------------------------------|
| LISBON . EUROPE                  [agent plaque]  |
| WAREHOUSE  [wine x stacks]  £45                  |  stacks per supplied good, height by stock?
| WANTS      [tea][spices][cotton] ...             |  (no stock in the rules: height is decorative,
| COMMISSIONS here: Wine £180 (land 2 lots)  [Land]|   fixed per good, never implies a quantity)
| LOAD   [Cloth £52 *] [Wine £45]                  |  load-cargo-<good> ids kept
| SET A COURSE ...                    [Cast off]   |  cast-off-button kept
+--------------------------------------------------+
```

- **Scene layers.** Sky band (`--tr-sky` to `--tr-sky-high`); far hills in the region wash; buildings
  (region motif, 2.10); quay stones (`--tr-rope`); water with swell; berthed ships as side portraits in
  captain colours (yours nearest); warehouse stacks per supplied good using the goods glyphs at 20px in
  stacks of three; the harbour master (a small figure in a coat and hat, waving when a commission is
  landable).
- **States.** Your ship berthed (full scene); at sea (scene replaced by the passage line and a sea
  vignette); struck port (shutters down, a notice pinned); race port during the race (tea chests
  stacked high, bunting); home port (the house flag over the counting house); night (dark mode: lit
  windows, lantern glow on the quay); empty quay (no other ships).
- **Sizes.** 100% of the panel width, 150px tall at 370px wide; 110px on a phone sheet; hidden when the
  sheet is under 300px tall.
- **Motion.** Swell, a crane swinging once on arrival, flags. Off: still.
- **Sound.** gulls and a bell on arrival (PLANNED, quiet).
- **Accessibility.** The illustration is `aria-hidden`; the harbour master's line is text.
- **Data.** `PORT_BY_ID[id].region`, `supplies`, `demands`, berthed `ships`, `contracts`, `events`,
  `captain.agents`, `teaRace`.
- **Status.** IN PROGRESS (agent D, `PortPanel.tsx`, `port/`).

### 5.16 Hot-seat handover card

- **Purpose.** Stops the next player taking a turn without noticing the device changed hands.
- **Anatomy (design).** Full cover (`--ui-cover`) with the chart blurred under it; a scene card: the next
  captain's banner unfurling (6.5), their lead ship's portrait, "Round 12", "Pass to Captain Serica" in
  display L, a line of what awaits ("2 ships at sea, a letter in hand"), and Ready (the seal, `Enter`).
- **States.** Default; with a letter; with a declaration standing against them (a red line).
- **Tokens.** Card; title in `captainInk` (today the raw captain colour, 2.1:1 in light: G-01); radius 12
  (today 3).
- **Motion.** Banner unfurl 600ms; off: still.
- **Sound.** bell on Ready.
- **Accessibility.** `role="dialog"`, `aria-modal`, focus on Ready, Enter accepts.
- **Data.** `phase === 'handover'`, next `captain`, `ships`, `letters`.
- **Status.** PARTLY BUILT (`HandoverCard.tsx`).

### 5.17 Guided-tour card

- **Purpose.** Teaches a first voyage by ringing the real control and waiting for the real action.
- **Anatomy.** Spotlight ring round the target (`data-tour-target` names it), scrim with a hole, a card
  near the target: step count, title (display S), body, Next or "Do it on the board", Skip.
- **Design.** The standard card (radius 12, elevation 6), title display S, body Body, a brass eyebrow
  "STEP 3 OF 9", buttons kit primary and quiet. The ring: 2px `--tr-hud-accent` (6.57 on the card; the
  bright select yellow is 1.41 on parchment and must not be used for the ring over HUD cards) plus a 6px
  soft glow; over the chart use the two-tone ring (`--tr-select` over `--tr-select-edge`).
- **Constraints.** Keeps every tour id (`roll-button`, `cast-off-button`, `buy-share-button`,
  `ship-button-<id>`, `ledger-port-<id>`, `contract-card-<id>`, `load-cargo-<good>`, `land-contract-<id>`,
  `end-turn-button`); stays mounted through modals with `hidden`; scrolls a target into view before
  measuring; never targets a disabled control (CLAUDE.md, the five classes of tour bug).
- **States.** Step; waiting for action; done pause (`data-tour-done`); hidden (handover, replay);
  finished.
- **Status.** PARTLY BUILT (`GuidedTour.tsx`: radius 3, `--ui-panel-raised`); restyle IN PROGRESS
  (agent B). Verify with `npm run tours -- tea-race`.

### 5.18 Event cards

- **Purpose.** Notable events pop as cards so the game can be watched, not read.
- **Which.** `isNotable` (`EventCards.tsx`): storm, piracy, declare, lapse, victory, contract, event,
  insurance payouts, tea race, renown, era, wager outcomes, letter outcomes, career levels, charter
  rewards, crack-on and encounter damage. Those already on the Gazette's front page stand aside.
- **Anatomy (design).** A stack bottom left, above the deck (`--tr-deck-h`), max three visible; each card
  280px: vignette 48px (6.9), headline (display S), one line, a dismiss button 40px; auto-dismiss after
  6s at full pace (never under Motion off: they stay until dismissed or the turn ends).
- **Tokens.** Card; loss events get a `--tr-loss` left rule 3px, gains `--tr-gain`, news `--tr-hud-accent`
  (today radius 2, `--ui-panel-raised`: G-10).
- **Motion.** Enter 380ms settle from 12px below; leave 200ms fade.
- **Sound.** By kind (2.12).
- **Accessibility.** `aria-live="polite"` on the stack; dismiss labelled "Dismiss: <headline>".
- **Status.** PARTLY BUILT (`EventCards.tsx`; stack offset now via `--tr-deck-h`, IN PROGRESS).

### 5.19 The Shipping Gazette

- **Purpose.** At the top of your turn, what the rest of the table did, as a front page.
- **Anatomy.** A newspaper sheet centred on the chart (max 620px): masthead "THE SHIPPING GAZETTE",
  date line (round, season, year, "for you"), lead story with a vignette, news in brief in columns, a
  "Read the paper" fold.
- **Design.** Keep the newspaper idea (it is the game's own voice) but make it an object on the table:
  newsprint face `--tr-card-raised`, a deckle edge, a slight 0.6 degree rotation, the masthead in display
  caps with a rule, elevation 1; folds into a small rolled-paper chip at the top centre after reading.
- **States.** Fresh; folded; hidden during replay and under a phone sheet (kept mounted).
- **Status.** BUILT (`ShippingGazette.tsx`, old square style).

### 5.20 Replay bar (rival turns)

- **Purpose.** Narrates the rivals' turns step by step while the chart replays them.
- **Anatomy (design).** A card at the top centre: the captain's banner (6.5), name in `captainInk`, tumbling
  dice on a roll, the step's line (body), "4 / 18", a progress hairline along the foot, Skip (any key or
  click also skips).
- **Tokens.** Card with a 3px left rule in the captain's colour plus keyline (today square, `--ui-panel`
  with a brass tint: G-10).
- **Accessibility.** `role="status"`, `aria-live="polite"`, one line per step.
- **Data.** `useAiReplay` (`frame.text`, `index`, `count`, `frame.captainId`), `view.dice`.
- **Status.** PARTLY BUILT (`GameScreen.tsx` `replayBar`); narration polish IN PROGRESS (agent B).

### 5.21 Victory and defeat scenes

- **Purpose.** The end reads as the end of a race: who won, how, and where everyone finished.
- **Victory (design).** Full-screen scene over the chart: the winner's lead ship sailing into the home port
  at dawn (portrait at 240px), bunting, the company seal stamped on a share certificate; title "Serica
  carries the company" (display XL in `captainInk`); a line of how (shares, cash, ships; or worth in
  voyage rules); the standings table (banner, name, shares, worth, tea-race honours); buttons Back to the
  lobby (primary), Look at the chart (quiet, closes the scene to a read-only board).
- **Defeat (viewer did not win).** The same frame at dusk, the viewer's ship in the foreground at anchor,
  title "Serica carries the company", a gentler line ("You finished second, worth £2,140"), same table.
- **Failed declaration.** A scene of its own: the broken seal, "The claim failed: X held 5 shares at the
  close", then the highest-assets winner.
- **Tokens.** Scene card `--tr-card` over `--ui-cover`; title ink per 2.5; table rows `--tr-quiet-rule`.
- **Motion.** 900ms sequence: backdrop, ship sails in (600ms), seal stamps (spring), table rows stagger
  60ms. Off: final frame.
- **Sound.** fanfare (victory), knell (defeat).
- **Accessibility.** `role="dialog"` with the title as its label; focus on the primary button.
- **Data.** `winnerId`, `captains`, `assetValue`, `teaRaceWins`, `teaRaceSeconds`, `declaration`, `rules`.
- **Status.** PARTLY BUILT (`GameScreen.tsx` victory card: radius 3, raw captain colour title); scenes IN
  PROGRESS (agent B).

### 5.22 Lobby entry, loader and landing card

- **Lobby.** Sign-in gate untouched (CLAUDE.md invariant 1). Design: the hero (`Hero`, a clipper under
  full sail over the title) as a soft painted header in the chart's palette; preset cards (four, each
  with a small vignette and its blurb) instead of plain buttons; the switches in three groups (the world,
  money, the captain) behind a disclosure; saves list with `LoadingRows`; radius 12 cards (today radius 2).
  Status: BUILT (old style) (`pages/Lobby.tsx`).
- **Loader.** The shared `LoadingScreen` plus the CSS loader in `index.html`, its colours copied from the
  tokens; recolour when `--ui-ground` changes (`npm run check:loading`). Status: BUILT.
- **Landing card and email picture.** `landing/img/tea-race-light.webp`, `-dark.webp` and the email JPEG
  in `landing/img/email/` show the old screen; replace after the redesign settles (CLAUDE.md: replace one
  when a game's look changes). The landing page's own `--tr-a`, `--tr-b`, `--tr-tag` variables are a
  separate namespace in `landing/index.html`; keep them distinct from the game's `--tr-*`. Status: PLANNED.

---

## 6. The art catalogue

All art is inline SVG or CSS, original, drawn to the rules of 2.9 and 2.10, coloured only by tokens
(the goods' own fills from `goods.json` and the captains' colours from the state are the two allowed
data colours).

### 6.1 Ship classes: portraits and sprites

Three drawings of a ship exist today, by three hands, and they do not yet read as one set (G-29):
`ShipPortrait` (three-quarter view, the ship card), `ShipProfile` (side view, the fleet panel,
seamanship and handover card) and `ShipSprite` (the chart). Design: one rig definition per class
(`RIGS` in `Art.tsx`) drives all three; `ShipProfile` is redrawn from it in the portrait's style or
replaced by the portrait at small sizes.

| Class | `RIGS` today | Portrait (64 to 240px) | Sprite (chart, 30 units) | Profile (panels, 60 to 110px) | Distinguishing marks at every size |
|---|---|---|---|---|---|
| Clipper | masts 44/50/40, 4 tiers each, course 19, depth 13 | Tall raked rig, slim hull, sheer rising to the bow, turquoise sea, sky gradient | today's sprite | to match portrait | Height of rig; slimness |
| Barque | masts 38/41/33, tiers 3/3/0 (gaff mizzen), course 23, depth 16 | Broad short square sails, gaff mizzen, deep hull | PLANNED: gaff mizzen, fuller hull, four crates | to match | Gaff mizzen; bulk |
| Indiaman | masts 40/45/36, 3 tiers, course 21, raised stern, depth 15 | High stern gallery, chequered gunport band | PLANNED: high stern, gunport band | to match | Stern gallery; gunports |

Common anatomy: owner's colour as the band along the hull, the swallow-tail at the main truck and the
ensign at the stern; sails `--tr-sail` and `--tr-sail-shade`; hull `--tr-wood`, `--tr-wood-dark`; ink
`--tr-wood-edge`; sea `--tr-sea-shallow` to `--tr-sea-mid`; sky `--tr-sky` to `--tr-sky-high`.
Overlays at portrait size (PLANNED): copper sheathing line, guns run out, a patched sail when damaged,
renown stars on the pennant, tea pennant when racing, a lantern at night (dark mode). Status: portraits
BUILT (`Art.tsx` `ShipPortrait`), sprite one class only (`map/ShipSprite.tsx`), profile older style
(`Art.tsx` `ShipProfile`).

### 6.2 Goods icons (all nineteen)

24-unit glyphs (`GOOD_GLYPHS` in `Art.tsx`), fill from `goods.json`, outline today `--tr-hud-text`.
"Dark detail" is the contrast of today's outline against the fill in dark mode (detail lines vanish
below about 2); the design fixes all of them by drawing details in `--tr-goods-ink` and the silhouette
rim in `--tr-goods-rim` (2.3).

| Good | Base price | Fill | Glyph (today) | Dark detail today | Design note |
|---|---|---|---|---|---|
| Cloth | £45 | `#b8c4d4` | Folded bolt, two folds | 1.39 | keep; add a selvedge stripe |
| Tea | £60 | `#8fae72` | Tea chest with a painted leaf | 1.96 | keep; the race's mark, so the chest must match `TeaChest` (6.9) |
| Silk | £90 | `#d9a3c4` | Roll with a ribbon | 1.66 | keep |
| Spices | £55 | `#d08a4a` | Tied sack, grains spilled | 2.23 | keep |
| Cotton | £40 | `#e6e0d2` | Pressed bale, three straps | **1.04** | needs the dark ink most |
| Opium | £80 | `#7a6b8f` | Ball wrapped in leaves | 3.83 | keep (historical good; no glamour in the art) |
| Wool | £35 | `#c9bfa4` | Fleece | 1.44 | add two curl strokes inside |
| Coffee | £45 | `#7a5230` | One bean | 5.38 | in light mode the bean's crease (ink on fill) is 2.41: thicken to 1.6 |
| Sugar | £30 | `#e8ddc0` | Sugarloaf in its paper | **1.07** | needs the dark ink |
| Tobacco | £40 | `#9c7b44` | Two leaves tied | 3.11 | keep |
| Rum | £35 | `#a5642e` | Cask with hoops | 3.71 | keep |
| Timber | £25 | `#8a6a45` | Three log ends | 3.92 | keep |
| Hides | £30 | `#8d7358` | Stretched hide | 3.50 | add a stitch line |
| Ivory | £85 | `#efe8d8` | A tusk | **1.04** | needs the dark ink |
| Jute | £20 | `#b9a06a` | Coil of rope | 2.00 | keep |
| Indigo | £65 | `#5a6ea8` | Two dye cakes | 3.91 | keep |
| Guano | £20 | `#9a9a8c` | Heap and shovel | 2.25 | keep |
| Porcelain | £70 | `#a8c6d6` | Ginger jar with bands | 1.41 | add a blue motif in `--tr-goods-ink` at 0.6 |
| Wine | £45 | `#8e3b4a` | Bottle with a label | 5.76 | in light mode ink on fill 2.25: give the bottle a lighter shoulder highlight |

Sizes: 16px (hover card rows), 20px (warehouse stacks), 24px (cargo slots, commission cards), 32px
(port scene feature). Below 16px use a plain coloured crate with the initial (PLANNED). Accessibility:
`role="img"` labelled by the good's name. Unknown goods fall back to `CRATE`. Status: BUILT (`Art.tsx`
`GoodIcon`); dark-mode ink PLANNED (G-04 sibling, G-30).

### 6.3 Command icons

24-unit HUD icons (`HUD_ICONS`): Roll (two dice, one tumbled), Cast off (bellied sail over a swell),
Load (crate with an arrow up), Sell (coins with one rolling away), Centre (sighting ring on a ship), Next
ship (sweeping arrow), Exchange (balance), Fleet (swallow-tail flag). Design additions, same grid and
stroke: Insure (shield with an anchor), Crack on (sail with three speed lines), Repair (mallet over a
plank), Fit (cannon and a copper sheet split), Jettison (crate tipping over a rail), Buy ship (hull on a
slipway), Declare (seal on a scroll), More (three dots in a ring), Close (two crossed strokes), Plus,
Minus, Fit view (four corner brackets), Swords, Strike flag, Embargo ring, Glut arrow, Shortage arrow,
Bounty star, Sound on and off (a bell, struck through). Icons take `currentColor` so they follow the
button's text: `--tr-on-wood` on wood, `--tr-hud-text-soft` at 0.7 when disabled. Status: eight BUILT
(`Art.tsx`), more IN PROGRESS (`hud/HudIcons.tsx`), the rest PLANNED.

### 6.4 Resource icons

Coin (a sovereign with a pound sign), Share (certificate with seal and ribbon), Ship (small clipper under
two sails), Compass (ring and two-tone needle), plus `CompassWind` (6.8) for the Season counter. Drawn in
`--tr-wood-edge` on the brass medallion (5.56:1). PLANNED: Stage medal (an era medal with a roman
numeral), Debt (a purse with a cord), Race (tea chest). Status: BUILT (`Art.tsx`).

### 6.5 Captain banners

A swallow-tail flag on a short staff with a brass finial, the captain's colour as the field, a pale
stripe and a fold shadow (`CaptainBanner`, 28px). It is exported but used nowhere (G-31). Design uses:
the captains table rows, the replay bar, the handover card (unfurling), the victory standings, the alert
feed's dot on hover, and (scaled to 6 units) the house pennant on own ships' sprites. Keyline
`--tr-wood-edge` 0.9 always (2.5). Status: BUILT, unplaced.

### 6.6 Wax seal

Red wax with a poured, wobbling edge (fixed points, so every seal is the same seal), a darker embossed
ring, a dotted inner ring, a letter or a fouled anchor, and a soft highlight at the top left
(`WaxSeal`). Used in the resource bar (32px, 26 on a phone). Design: the letter in `--tr-font-display` 700
(today a slab stack "Superclarendon, Rockwell", a third voice: G-24); used also on the cartouche, the
letters panel, the declaration counter and the victory certificate. Tokens `--tr-seal`, `--tr-seal-dark`,
`--tr-on-seal`. Status: BUILT (`Art.tsx`).

### 6.7 Coin burst

Seven coins thrown up and out from a point in a fixed fan across the upper half circle, each spinning
and falling away over 900ms with a 0/40/80ms stagger (`CoinBurst`, `.tr-coin`). Remounted per gain.
Coins `--tr-coin` with a `--tr-brass-bright` highlight and `--tr-coin-dark` rim. Hidden under Motion off
and reduced motion. Design: on the chart, a three-coin version over a selling ship (in place of a second
float). Status: BUILT (`Art.tsx`, `styles.css`).

### 6.8 Compass wind

A small brass compass: rose with a red north point, short and long points, an arrow flying downwind
from the named direction (where the wind blows from), a still centre when calm (`CompassWind`). In the
Season counter at 24px. Design: the arrow's tail feathers in `--tr-hud-text`; on season change the arrow
swings to its new bearing over 600ms (still under off). Data: the selected ship's wind band
(`windForShip`) mapped to a bearing in `GameScreen.tsx`. Status: BUILT (`Art.tsx`).

### 6.9 Vignettes, dice, tea chest, renown stars, hero

| Piece | What | Where | Design | Status |
|---|---|---|---|---|
| Vignette (17 kinds: storm, piracy, insurance, contract, event, declare, lapse, victory, teaRace, derelict, castaways, trader, pilot, crackOn, spar, repair, deliver) | Small engraved scenes in one colour | Event cards, Gazette, seamanship, tour, tutorial | Redraw in the chart's soft two-tone style (fill plus ink) so they match the new art; keep one colour per tone (loss, gain, news) | BUILT (`Art.tsx` `Vignette`) |
| Die | One die face, pips in a tone, faint when spent | Fleet panel, replay bar | Ivory face `--tr-sail`, pips `--tr-wood-edge`, rounded 3; tumbling via `TumblingDice` | BUILT |
| Tea chest | The race's mark | Captains table, tea panel, fleet, end scene | Must match the Tea goods glyph's chest | BUILT |
| Renown stars | Two stars filled by level | Fleet panel; on the chart as one or two stars | On the chart use NEW `--tr-tea` with keyline | BUILT |
| Hero | A clipper under full sail | Lobby header | Redraw as a painted scene in the chart palette (5.22) | BUILT |

---

## 7. Phase 2 elements (presentation and input, no rules)

Common rules for every phase 2 element: no change under `src/sim/`; every order is a legal action the
panels already dispatch, issued by the player's own click or key (nothing plays on the player's behalf);
`npm run drive` output unchanged; client-side intent lives in localStorage keyed by game id; under Motion
off everything still works, only without movement.

### 7.1 Drag-select and group orders

- **Purpose.** RTS selection: grab several of your ships at once and give them one order.
- **Anatomy.** A selection box drawn while dragging with Shift held (mouse) or after a 400ms long press
  then drag (touch): 1.5px `--tr-select` dashed border over a `--tr-select-edge` keyline, fill
  `--tr-select-glow` at 0.25. On release, every own ship whose sprite centre is inside is selected; each
  wears the selection ring. Shift-click toggles one ship in or out. The ship card becomes a group card:
  up to three mini portraits (40px) with names, combined free slots ("4 slots free across 2 ships").
- **Group orders.** Only orders that make sense per ship apply to each: Roll (already fleet-wide), Centre
  (frames all), Load (opens a picker that loads the chosen good on each selected ship with room, as
  separate `BUY_CARGO` actions in ship order, stopping at the first refusal, which is shown), Insure
  (toggles each), Cast off (only when all lie at the same port and the course is legal for each: one
  `SAIL_TO` per ship). Anything else disables with "One ship at a time".
- **Groups.** Ctrl+1 to 3 saves the selection as a group; 1 to 3 recalls a group when one is saved, else
  selects the nth ship (today's meaning). Stored as `tea_race_groups_<game id>`.
- **States.** Idle; dragging (box); selected 1; selected many; a ship lost from the group (sold): dropped.
- **Accessibility.** Keyboard: with the chart focused, `A` adds the next ship to the selection (Shift+Tab
  keeps its meaning, previous ship); a polite announcement says "2 ships selected".
- **Edge cases.** Drag without Shift still pans; a drag over a panel does nothing; a group of rivals is
  impossible (rivals are never selected for orders).
- **Test.** A Playwright section in `scripts/ui-check` (or a tour step-free script) that box-selects two
  ships and loads both; `npm run drive` unchanged; tours unaffected (the tour never holds Shift).
- **Status.** PLANNED (deferred to round 4: needs the chart and the screen changed together).

### 7.2 Standing orders (queued routes)

- **Purpose.** Plot a voyage of several ports once; the ship follows it turn after turn with one press.
- **Anatomy.** Shift-click further ports while plotting to append legs; the course shows numbered flags
  (1, 2, 3) with a dashed underlay beyond this turn's reach. The ship card shows "Orders: Lisbon, then
  Alexandria, then Bombay" (`.tr-orders-line`) with a Cancel button. Each turn the ship lies at a port with
  orders, the command card pre-selects her next port and Cast off reads "Cast off: Alexandria (orders)".
- **Rules of the queue.** A port is struck off when she lies there; the plan is dropped when finished,
  when she changes hands, or on Cancel. Nothing is dispatched automatically.
- **States.** None; queued; next leg ready; blocked (struck port, no route: the line turns warn with the
  reason); finished.
- **Data.** `tea_race_orders_<game id>` as `{ [shipId]: PortId[] }`; `planRoute`, `location`.
- **Test.** Unit checks of `standingOrders.ts` in a small script; a UI check that the pre-selected
  target appears; `npm run drive` unchanged.
- **Status.** IN PROGRESS (`hud/standingOrders.ts`, `.tr-orders-line`, `.tr-plot-banner`).

### 7.3 Rival intel card

- **Purpose.** Inspect an enemy unit: what she carries, where she is bound, which commissions her hold
  could land, so the player can read a rival's plan.
- **Anatomy.**

```
+-----------------------------------------+
| [banner] Thermopylae . CAPT. SERICA      |
| BARQUE . 4 slots . guns                  |
| [tea][tea][silk][  ]                     |
| Bound for London . about 3 turns         |
| COULD LAND  Tea at London (1st: £240) !  |  warn tone when it beats your ships to a card
| RENOWN  smart (1 star)                   |
+-----------------------------------------+
```

- **States.** Hover (desktop), focus, pinned on tap (touch); under fog (phase 3): only what was last seen,
  with "seen 2 turns ago" (REMOVED with fog, owner decision, 2026-12-21).
- **Tokens.** Standard card; the "could land" line `--ui-warn` when a rival is nearer than any of yours.
- **Data.** Ship fields, `destinationOf`, `expectedTurns`, face-up `contracts`, `nextRank`, `payoutFor`.
- **Status.** IN PROGRESS (`map/ShipIntel.tsx`).

### 7.4 Port scenes

See 5.15. IN PROGRESS (agent D).

### 7.5 Sound

See 2.12. Toggle beside Motion and Theme; off by default; cues from `useBoardEvents`. IN PROGRESS
(`audio/sound.ts`, `audio/SoundToggle.tsx`). Test: a UI check that no AudioContext exists before a
gesture and that the toggle persists; nothing in `npm run drive`.

### 7.6 Animated weather layer

See 4.10. IN PROGRESS (`map/Weather.tsx`). Test: a screenshot pair at Motion full and off showing the
cell present in both; the ui-check flash audit (no more than three flashes a second).

### 7.7 Rival turns as RTS action

- **Purpose.** The rivals' turns play on the chart: ships sail, coins pop where they sell, the feed and
  the replay bar narrate.
- **Anatomy.** `useAiReplay` frames drive the chart (`view`), the passage animation (4.17), pulses (4.21),
  the alert feed (5.6) and the replay bar (5.20). Camera: follows the acting ship if it is off screen
  (smooth pan, 600ms), returns to where the player left it at the end (PLANNED).
- **States.** Playing; skipped; discarded (replay did not match the reducer's result: show the result).
- **Status.** BUILT (replay), pulses and narration IN PROGRESS, camera follow PLANNED.

### 7.8 Scenes

Victory and defeat (5.21), the handover (5.16), PLANNED: an era turn scene (a full-width card "The chart
opens: wind and weather, hulls to choose, quayside sales" with the era medal, 2.5s, dismissable) and a
tea race open and placing scene (a ribbon across the top of the chart with the purse). Status: victory and
defeat IN PROGRESS (`components/scenes/EndScene.tsx`), the others PLANNED.

---

## 8. Phase 3 rule elements (each behind a toggle)

### 8.0 What every phase 3 rule must do

1. **A field in `Hazards`** (`sim/types.ts`), optional, absent meaning off, so every existing save loads
   and plays exactly as before.
2. **Every preset states it** (`PRESETS` in `sim/rules.ts`). The harness (`testPresets` in
   `scripts/drive.ts`) already requires every key in every preset, `board` all false and `full` all true
   (invariant 3). So each new rule is **on in the full race**: it must therefore be **staged by the eras**
   (add it to a later `brings` list in `ERAS` and `LEVEL_ERAS`, `sim/eras.ts`) so the full race still
   starts on the plain board, and its balance in the full race must be measured.
3. **A row in the lobby's `SWITCHES`** (`pages/Lobby.tsx`) with group, name and blurb; a label in
   `RULE_LABELS` (`EraBanner.tsx`, moving to `hud/stage.ts`).
4. **Pure.** Dice from `rng.ts` against `rngSeed`; illegal actions return the same state object.
5. **The AI plays it** (`sim/ai.ts`) at every difficulty, or the rule is a free advantage to humans.
6. **A harness section** in `scripts/drive.ts` (refusals on frozen states, legal cases, invariants each
   turn, whole games to a winner over 20 seeds, byte-identical replay, a JSON round trip), plus a 150-seed
   comparison for balance (CLAUDE.md: win-rate comparisons need 150+ seeds).
7. **A design entry** in `tea-race-design.md` marked AUTHORED, with the measurements.
8. **UI** per the elements below, checked by `npm run check:ui` in both modes at 375 and 1440, and
   `npm run tours -- tea-race` (the guided run plays the board rules, so none of these may appear in a
   tour plan's game unless the plan says so).

#### Preset statements for all four

| Toggle (`Hazards` key) | board | merchant | highSeas | full | Staged into (era, level-driven / calendar) | Why |
|---|---|---|---|---|---|---|
| ~~`fog` (fog of the sea)~~ REMOVED by owner decision, 2026-12-21 | false | false | true | true | era 3 / round 13 | A danger-and-information rule: belongs to the high seas, keeps the merchant's game fully public |
| `contestedQuays` | false | true | false | true | era 4 / round 25 | An economic contest over space: the merchant's game |
| `privateers` (escorts and privateers) | false | false | true | true | era 3 / round 13, with piracy | Builds on piracy and guns: the high seas |
| `portUpgrades` | false | true | false | true | era 4 / round 25, with agents | Builds on agents: the merchant's game |

This keeps "the merchant's game has what the high seas does not, and the reverse" true (the harness
checks it) and adds two of the four to each middle game.

### 8.1 Fog of the sea (REMOVED by owner decision)

> REMOVED by the owner's decision, 2026-12-21: the rule, fog memory, the chart's veil and ghosts and the
> HUD's fog filters are gone (`tea-race-design.md`, build log). The section below is kept as the record.

- **Rule (AUTHORED).** You see a rival ship only within `FOG_SIGHT` sail points (proposed 6) of one of
  your ships, or at a port where you keep an agent, or at your home port. Elsewhere you see where she was
  last seen and when. Ports you have visited show their prices live; others show the prices at your last
  visit (or the base prices, never better than the truth).
- **State.** `Captain.visited?: PortId[]` (ports touched) and `Captain.sightings?: Record<ShipId, {
  round: number; location: PortId | null; legFrom?: PortId; legTo?: PortId; progress?: number }>`,
  updated at the end of every action for every captain (pure, deterministic). Sightings cannot be
  derived from the log instead, because the log is trimmed to `LOG_LIMIT`.
- **What it does not change.** Commissions stay face up (the cards are public in the board game);
  shares, cash and the log stay public; only positions and cargo of unseen ships, and remote prices,
  are hidden. The AI plays under the same fog (it reads `sightings`, not `ships`), or the rule is
  pointless.
- **Chart.** Unseen water under a veil (NEW `--tr-fog`, a soft noise texture, 0.55 light, 0.62 dark)
  everywhere beyond your sight circles; sight circles drawn as soft holes with a feathered 20-unit edge;
  rival ships outside drawn as a ghost at the last sighting (sprite at 0.35, no wake, a small "R7"
  round tag); visited ports bright, unvisited ports' labels at 0.5 and their hover card marked "as of
  round 7". Minimap mirrors it. Under Motion off: same, still.
- **HUD.** The intel card (7.3) shows last-seen data; the alert feed hides rival lines you could not have
  seen ("A rival sold in the east" at most, PLANNED tone); the replay (7.7) skips frames outside sight and
  the replay bar says "Taeping's turn: 3 moves unseen".
- **Hot-seat.** The handover cover becomes a real privacy screen (it is already opaque, `--ui-cover` at
  0.97); the chart must not render the previous player's view under it.
- **Setup.** Lobby switch "Fog of the sea: you see rivals only near your own ships and agents" in The
  world group.
- **Test.** Harness: a captain's view never contains an unseen ship's hold; the AI's decisions are the
  same given identical `sightings`; replay identity; 150-seed ladder comparing the high seas with and
  without fog (game length, AI win rate by profile). UI: fog veil contrast in both modes, the ghost
  sprite never mistaken for a live one (tag present). Tours: none.

### 8.2 Contested quays

- **Rule (AUTHORED).** Each port has berths (`PORT_BERTHS`: 3 at the great ports, London, Liverpool,
  Hong Kong, Shanghai, Bombay, Calcutta, New York; 2 elsewhere; the home port unlimited at the start of
  the game). A ship arriving at a full quay anchors in the roads: she cannot load or land until a berth
  frees, and berths at the start of her owner's next turn if one is free. She may instead bid
  (`BID_BERTH {shipId, amount}`) at least the harbour price (`BERTH_PRICE` rising with the number of
  ships waiting) to take the berth of the ship that has lain longest without trading; a ship that loaded
  or landed this turn or last cannot be displaced. The displaced ship goes to the roads. Bids are paid to
  the bank. Deterministic: ties go to seat order.
- **State.** `Ship.roads?: true` (at the port, not berthed), `Ship.lastTradedTurn?: number`.
- **Chart.** Berthed ships fan on the quay as now; ships in the roads sit 18 units offshore at anchor
  (sails furled, an anchor glyph, no bob); the fort shows "berths 2 of 2" as small berth pips under the
  wall (filled brass, empty hollow); a full quay's flag flies a red "full" pennant.
- **HUD.** Command card: "Bid for a berth (£35)" when in the roads, with the reason line "Quay full:
  Serica's Thermopylae has lain idle 3 turns"; the port scene shows the anchored ships in the bay;
  hover card row "Berths: 2 of 2 (1 waiting)".
- **Setup.** Lobby switch in the Money group: "Contested quays: ports have only so many berths; outbid a
  ship that lies idle".
- **Test.** Harness: berth count never exceeded; no displacement of a recently trading ship; bids
  conserve money (bank receives exactly the bid); refusals return the same object; whole games finish;
  150-seed merchant ladder with and without. UI: berth pips and anchored sprites at 375 and 1440.

### 8.3 Escorts and privateers

- **Rule (AUTHORED).** Two halves.
  - **Escort:** at cast-off, hire an escort for the passage (`HIRE_ESCORT {shipId}`, price by
    `routeRisk`, like insurance). An escorted ship meets pirates at `ESCORT_ENCOUNTER_FACTOR` (0.35) of
    the normal chance and any seizure becomes a fight the escort wins on 4+ on one die (from `rng.ts`).
    Does not stack with guns beyond a floor.
  - **Privateer:** a ship with guns may take a letter of marque (`TAKE_MARQUE {shipId}`, a fee, one per
    captain at a time). On her owner's turn, a privateer at sea on the same leg as a rival's laden ship
    within `RAID_REACH` (3) sail points may raise the flag (`RAID {shipId, targetId}`): a contested roll
    (attacker 2d6 plus guns and renown bonus against defender 2d6 plus guns, escort, renown); on a win she
    takes one lot (the defender's most valuable; insured lots are indemnified by the underwriters as for
    piracy); on a loss she is damaged. A raided captain can see who did it (public). Never in the faithful
    board.
- **State.** `Ship.escorted?: true` (cleared on arrival), `Ship.marque?: true`, log kinds `escort`,
  `raid` (new `LogKind`s, which the alert feed and event cards must learn).
- **Chart.** An escorted ship sails with a small sloop sprite a few units astern (in her owner's colour);
  a privateer flies a red swallow-tail above her house pennant; raid reach shown as a dashed red arc when
  the privateer is selected; a raid plays as two ships closing, smoke puffs (Motion off: a crossed-swords
  mark) and a crate flying across.
- **HUD.** Command card: Escort (at cast-off, price in the label), Letter of marque, Raid (enabled with a
  target in reach; reason lines "No laden rival within 3 points", "She needs guns"). Intel card: "Armed:
  privateer". Event card for every raid involving the viewer.
- **Sound.** cannon.
- **Setup.** Lobby switch in The world group, requires piracy (the lobby greys it out without piracy with
  the reason "Needs pirates").
- **Test.** Harness: raids only within reach; money and lots conserved (a lot moves or is indemnified,
  never duplicated); insurance interaction; the AI raids at a measured rate and does not raid itself into
  ruin; renown and guns bonuses bounded; 150-seed high-seas ladder with and without (watch the
  "pirates don't do anything" history in `EventCards.tsx`: raids must be visible). UI: the raid
  animation's flash rate, both modes.

### 8.4 Port upgrades

- **Relationship to agents.** Agents already exist (`hazards.agents`, `sim/agents.ts`: a permanent man at
  one quay, cheaper lading `AGENT_LADING_DISCOUNT`, a better sale `AGENT_SALE_UPLIFT`, early word, at most
  `MAX_AGENTS`). Port upgrades extend an agent into an establishment rather than adding a parallel system.
- **Rule (AUTHORED).** Three tiers at a port where you keep an agent: 1 Agent (as now); 2 Warehouse
  (`UPGRADE_WAREHOUSE`): store up to two lots ashore and load them later (lots keep their `paid` and
  `boughtOnTurn`, so freshness still runs); 3 Wharf (`UPGRADE_WHARF`): a private berth (immune to
  contested quays) and early word of commissions naming this port one round before they are dealt
  (shown only to you, which is the one deliberate exception to "the board is public" and must be stated
  in the rules doc). Prices rise per establishment owned. Requires `agents`.
- **State.** `Captain.establishments?: Record<PortId, 2 | 3>` (absent means agent only),
  `Captain.warehouse?: Record<PortId, CargoLot[]>`; actions `UPGRADE_PORT {port}`, `STORE_CARGO
  {shipId, good}`, `TAKE_CARGO {shipId, good}`.
- **Chart.** The fort gains your plaque (agent), a warehouse block beside the wall with stacked crates in
  your colour (warehouse) and a jetty with your pennant (wharf); visible to all.
- **HUD.** Port scene: your warehouse bay with its lots as goods icons and Store and Take buttons
  (`store-cargo-<good>`, `take-cargo-<good>` ids for a future tour); counting house: an "Establishments"
  table.
- **Setup.** Lobby switch in the Money group, requires agents.
- **Test.** Harness: stored lots conserved across store and take; warehouse cap; freshness runs ashore;
  early word never leaks to another captain's view; refusals; 150-seed merchant ladder. UI: warehouse
  stacks at 375 and 1440, both modes.

---

## 9. Verification map: which check proves which element

| Check | What it proves here | Elements |
|---|---|---|
| `npm run check` (typechecks, every suite) | Nothing visual; that no presentation change touched the rules | all |
| `npm run drive` (Tea Race harness, about 492,000 checks) | Output identical to the baseline for phases 1 and 2; new sections for phase 3 | 7 (unchanged), 8 (new sections) |
| `npm run tours -- tea-race` (32-run matrix; `--quick` in CI) | Every tour id survives, the ringed control is the real one, never disabled, scrolled into view | 5.8, 5.9, 5.12, 5.13, 5.14, 5.15, 5.17 |
| `npm run check:ui -- tea-race` (375 and 1440, light and dark) | HTML text contrast against every gradient stop, 40px phone targets, no sideways scroll, no page errors | 5.x (all HTML), not chart SVG marks |
| `npm run check:loading -- tea-race` | Loader timings and colours | 5.22 |
| Contrast table (section 2.4) recomputed when a token changes | Chart SVG marks, which `check:ui` does not audit | 4.x, 6.x |
| Screenshot set (PLANNED in the plan's build log): 1440 light and dark, 1280 light, 375 light and dark, before and after rolling, a replay frame, a hover card, the key sheet | The premium bar; collisions (labels, floats); dark-mode depth | 3, 4, 5 |
| A collision probe (PLANNED script) | Renders the chart at each breakpoint with the opening fleet at the home port and with ships at sea on every lane; fails when any port name's box is more than 10% covered or cut by the pane edge | 4.14, 4.16, 4.20 |
| A motion probe (PLANNED) | Loads with `tm_motion=off` and with reduced motion; asserts no element has a running animation and nothing that carries information is missing | 2.11, 4.x |

---

## 10. Inconsistencies and gaps register (ranked)

Ranked by how much each hurts the premium feel, worst first. "Where" gives file and line as read on
2026-12-20 (files were moving; the named function is the stable reference). "Owner" is the round-3 agent
whose files hold it, where one is working on it.

| Rank | ID | Gap | Where | Fix (section) | Owner / status |
|---|---|---|---|---|---|
| 1 | G-03 | Port names are covered by ships (four sprites stacked over Liverpool at the start; a ship at Lisbon sits over LONDON) and cut at the pane's edges ("BOURNE", "NGHAI", "CHOW", "SAN F") | `MapView.tsx` port labels (only "north steps west when berthed", about line 706); no edge rule | 4.14 placement rules | A, IN PROGRESS (`map/labels.ts`) |
| 2 | G-02 | Floating money prints several amounts on one spot ("-£150" over "-£52"), over the ship's name, and under the replay bar at the top of the pane | `MapView.tsx` floats (about line 794); anchor is always the captain's ship | 4.20 anchoring and stacking | A, IN PROGRESS |
| 3 | G-10 | Two eras of style on one screen: inside the new rails, the panel interiors, hover card, event cards, news line, Gazette, replay bar, handover card, victory card, tour card and lobby still use `--ui-panel` faces and radius 2 to 4 (21 `borderRadius: 2` in components and pages) | `EventCards.tsx` 212 to 247, `NewsBanner.tsx` 67 to 70, `ShippingGazette.tsx` 171 to 189, `HandoverCard.tsx` 58, `GameScreen.tsx` `replayBar`, `PanelHead`, `Lobby.tsx` 720 to 770, panel sections | 2.7, 2.8, 5.12 to 5.22: the standard card | B (tour, events, scenes, replay) IN PROGRESS; panels and lobby unowned |
| 4 | G-05 | The chart's fixed hex palette (`CHART`, `CHART_STYLE = 'printed'`) is used in both modes: pale boxes on dark water for race marks, black flags, storm cells and the cartouche pennant; tea, damage and calm colours are light-mode hexes. New code repeats it (`Weather.tsx` uses `CHART.windFoul`) | `theme.ts:92`; `MapView.tsx` 1265, 1498 to 1506, 1715 to 1755; `ShipSprite.tsx` 140, 168, 179; `map/Weather.tsx` 72 | 2.3 new tokens, delete `CHART` | A |
| 5 | G-08 | Dark mode has less depth than light: relief and shallows glow are baked with light-mode strengths, the land barely separates from the sea (jungle on mid sea 1.52), cloud shadows and the passage trail are faint | `map/bake.ts`, `map/LandLayer.tsx`, `Ambient.tsx` | 4.2, 4.4, `--tr-relief-*`, `--tr-land-shadow` | A, IN PROGRESS |
| 6 | G-09 | Every ship class is drawn as the same clipper on the chart; and three unrelated ship drawings exist (portrait, profile, sprite) (G-29) | `map/ShipSprite.tsx`; `Art.tsx` `ShipProfile`, `ShipPortrait` | 4.16, 6.1 one rig per class | unowned |
| 7 | G-14 | The alert feed is noisy: one line per lot loaded ("loads Cloth ... 1 of 3", "2 of 3", "3 of 3"), so the six slots fill with one rival's shopping | `hud/AlertFeed.tsx` (no grouping) | 5.6 grouping column | B |
| 8 | G-12 | On a phone the seal's label wraps to three lines ("End / the / turn", "Take / the / wind") and the compact command reasons are 9.3px (0.58rem) and truncated ("Choose a port on the..."), G-21 | `GameScreen.tsx` primary labels; `CommandDeck.tsx:84` | 5.9 phone labels; 2.6 minimum 12px; 5.8 | B |
| 9 | G-04 | In light mode the selection ring (`--tr-select`) is 1.28:1 over the shallows and 2.61:1 over mid water; piratical lanes (`--tr-loss`) 1.74:1; wind chevrons 2.5:1 with no keyline (G-38, G-39) | `ShipSprite.tsx` selection ellipses; `MapView.tsx` lanes and `WindMark` | Principle 9, `--tr-select-edge`, `--tr-pirate-lane`, `--tr-wind` | A |
| 10 | G-06 | The old stage strip under the bar repeats the Stage counter and costs 30px of chart (48px on a phone); the news line and declaration banner are further strips (G-45, G-46) | `EraBanner.tsx`; `GameScreen.tsx` (`EraBanner`, `NewsBanner`, `declarationBanner`) | 5.3, 5.4 | B, IN PROGRESS (stage); news and declaration unowned |
| 11 | G-33 | Cast off, Load and Sell on the command card open the fleet panel and click its buttons rather than acting; Insure, Crack on, Repair, Fit, Jettison, Buy ship and Declare are missing, so the panel is still needed every turn; Cast off, Load and Sell have no hotkeys (G-49) | `GameScreen.tsx` `commands` | 5.8 | B |
| 12 | G-30 | Goods icons lose their inner lines in dark mode: the outline is `--tr-hud-text` (light), 1.04:1 on cotton and ivory, 1.07 on sugar | `Art.tsx` `GoodIcon` (`glyph(fill, HUD.hudText)`) | 6.2, `--tr-goods-ink`, `--tr-goods-rim` | D (owns `Art.tsx`) |
| 13 | G-01 | Captain colours used raw as text: victory title, handover title, captains table names, replay text at 2.1 to 3.7:1 on light panels | `HandoverCard.tsx` title; `GameScreen.tsx` victory card (moving to `scenes/EndScene.tsx`); `CaptainsTable.tsx` | 2.5 `captainInk`, `--tr-cap-ink-n` | B (scenes), unowned (tables) |
| 14 | G-11 | The port hover card is its own style (radius 4, 2px brass border with a wood outline, `--ui-panel-raised`, uppercase data-font labels) and has no goods icons; not reachable from the keyboard or on touch (G-40) | `map/PortTooltip.tsx` | 4.15 | A, IN PROGRESS (keyboard) |
| 15 | G-37 | The cartouche's subtitle is about 7px and unreadable, and a red dot overlaps its corner | `MapView.tsx` `Cartouche` (about line 1801) | 4.22 | A |
| 16 | G-25 | Command buttons change shape between states: a disabled button drops its icon to fit the reason, so the grid's rhythm jumps as the turn moves on | `hud/CommandDeck.tsx` `CommandButton` | 5.8 layout stability | B |
| 17 | G-36 | During the rivals' replay the seal still offers "Take the wind: roll for her" under the replay bar, which reads as if the player could act | `GameScreen.tsx` primary | 5.9 replay state | B |
| 18 | G-13 | Zoom buttons are drawn inline in old styles and held in line by `!important` bridges; "fit" is a lowercase 0.6rem word | `MapView.tsx` `zoomButton`; `styles.css` `.tr-zoom > button` | 4.23 | A, IN PROGRESS |
| 19 | G-50 | Port forts know only home, commission and plain; race ports, errands, agents, strikes and the target port are separate marks or missing, and nothing shows a commission your ship can land now | `map/PortFort.tsx` | 4.13 | A |
| 20 | G-17 | Text characters as icons: crossed swords `\u2694`, the news line's `⚑ ⊘ ▼ ▲ ✦`, the `✕` close glyph; each renders differently by platform | `MapView.tsx:777`, `PortTooltip.tsx:84`, `NewsBanner.tsx` `LOOK`, `GameScreen.tsx` `PanelHead` | 2.9, 6.3 | A, B |
| 21 | G-24 | The wax seal's letter uses a slab stack (Superclarendon, Rockwell): a third type voice | `Art.tsx:903` | 6.6 | D |
| 22 | G-18 | Chart line weights differ (ships 0.6, landmarks 0.7, forts 0.8 and 0.6) while each file claims to match the others | `ShipSprite.tsx:18`, `Landmarks.tsx:17`, `PortFort.tsx` | 2.10 | A |
| 23 | G-07 | `--tr-cloud-shadow` and `--tr-vignette` are missing from both blocks of `styles.css`; the chart runs on fallbacks (and the cloud fallback differs between files: 0.16 and 0.2) | `map/Ambient.tsx` 127, 148 | 2.3 | B (owns `styles.css`), on the plan |
| 24 | G-47 | No deep-water band: the Southern Ocean and mid-Pacific read the same as the Atlantic | `map/bake.ts` | 4.2 | A |
| 25 | G-26 | Rio de Janeiro reuses the Table Mountain glyph; Shanghai and Foochow share a pagoda, Bombay and Calcutta a dome, four ports share palms | `map/Landmarks.tsx` `AT` | 4.11 | unowned |
| 26 | G-31 | `CaptainBanner` is drawn and exported but used nowhere; captains are shown as 7 to 9px dots | `Art.tsx`, `hud/HudArt.tsx` | 6.5 | unowned |
| 27 | G-20 | A ship's chart title always says "of 3 slots" (a barque has 4) | `MapView.tsx` ShipMarker `<title>` (about line 1258) | 4.16 | A |
| 28 | G-27 | The Season counter is given `value={0}`, so it never pulses when the season turns | `hud/ResourceBar.tsx:252` | 5.1 | B |
| 29 | G-22 | Under Motion off a moving ship still glides 700ms in a straight line (prefers-reduced-motion stops it, Motion off does not) | `MapView.tsx` `glide` (about line 1343) | 4.17 | A |
| 30 | G-43 | Under Motion off the seal loses its "ready" glow entirely, so readiness is shown only by motion | `styles.css` `.tr-hud-primary--ready` motion-off rule | 5.9, principle 10 | B |
| 31 | G-15 | Alert feed targets under 40px on touch: folded chip `minHeight: 36`, fold button 26px | `hud/AlertFeed.tsx` 134, 146 | 5.6 | B |
| 32 | G-16 | The minimap is `role="button"` but Enter and Space do nothing | `hud/Minimap.tsx` `onKey` | 5.5 | B |
| 33 | G-41 | The alert list itself is `aria-live`, so re-renders during a replay can re-announce it | `hud/AlertFeed.tsx` | 5.6 live region | B, IN PROGRESS |
| 34 | G-28 | The phone menu is `role="menu"` holding plain buttons (a menu contract without menu keys); focus is not returned to Menu on close | `hud/ResourceBar.tsx:278` | 5.2 | B |
| 35 | G-40 | Ports and ships are not focusable: a keyboard or screen-reader user cannot open a port card or pick a port on the chart (the ledger is the only route) | `MapView.tsx` | 4.13, 4.16, 2.13 | A, IN PROGRESS (ports) |
| 36 | G-19 | The select fallback colour is `#7fe3c4` (teal) where the token is gold | `map/tokens.ts:28`, `map/MapStyles.tsx` 65, 69 | match the token | A |
| 37 | G-23 | Two float-text implementations: the chart's (serif) and the unused `.tr-float-text` (sans) | `MapView.tsx`, `styles.css` | 4.20 keep one, sans tabular | A, B |
| 38 | G-35 | The Gazette is a flat newspaper box, not an object on the table | `ShippingGazette.tsx` | 5.19 | unowned |
| 39 | G-42 | Landing page and email pictures show the old screen | `landing/img/tea-race-*.webp`, `landing/img/email/` | 5.22 | after the redesign settles |
| 40 | G-44 | The event stack was lifted by a zero-size transformed wrapper in `GameScreen.tsx`; now moving to `--tr-deck-h` | `GameScreen.tsx`, `styles.css` `.tr-event-stack` | 5.18 | B, IN PROGRESS |

### 10.1 Top ten, in one line each

1. G-03: port names hidden under ships and cut at the chart's edges.
2. G-02: floating money stacks on itself and over ship names.
3. G-10: old flat, square surfaces inside the new wood-and-parchment frame.
4. G-05: the chart's light-mode hex palette leaks into dark mode (pale boxes on dark water).
5. G-08: dark mode is flatter than light (relief, shallows, clouds, trail).
6. G-09: one clipper sprite for every class; three unmatched ship drawings.
7. G-14: the alert feed fills with one line per lot loaded.
8. G-12: the phone seal wraps to three lines and phone reasons are 9px.
9. G-04: light-mode marks on water fail 3:1 (selection ring 1.28, pirate lanes 1.74, wind 2.5).
10. G-06: the stage strip (and news and declaration strips) repeat the bar and eat the chart's height.
