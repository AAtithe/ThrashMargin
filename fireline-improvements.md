# Fireline — improvement plan

Written after the first playable build shipped (PR #12, live on the portal). Ordered by how much each item changes what
a player sees and feels in the first ten minutes. Each item names its owner workstream; the first
round is being built by five parallel agents, one per workstream, each owning its own files.

Status key: [ ] not started, [~] in progress, [x] done.

Round 1 (2026-11-08): all five workstreams built and integrated. Round 2 (campaign): built and integrated.
Round 3 (freeplay depth, 2026-11-09): built and integrated. Round 4: foundation in, three workstreams under way.

## A. Battlefield effects (renderer)

- [x] Persistent battle scars: tank tread marks on dirt and grass that fade over a minute; burnt-out
  vehicle wrecks that smoulder and fade; fallen infantry that fade.
- [x] Bigger, better explosions: shockwave ring, flying debris with gravity and bounce, a fireball
  that blooms then rolls into a rising smoke column, a brief light flash on the ground.
- [x] Muzzle light: each shot briefly lights the ground around the gun.
- [x] Living water: animated shimmer and moving foam along shorelines.
- [x] Atmosphere: a soft vignette, drifting cloud shadows across the map, dust from moving vehicles.
- [x] Structure destruction: a structure collapses into a rubble footprint that stays.
- [x] Order feedback: waypoint lines for selected units heading somewhere.

## B. Unit and structure art

- [x] Richer vehicles: panel lines, hatches, antennae, exhaust, turret detail, team decals.
- [x] Infantry that read at a glance: clearer silhouettes, firing pose, a muzzle on the weapon.
- [x] Structures with life: blinking lights, working machinery, smoke from chimneys, a hauler-dock
  arm on the refinery, a vehicle bay door that opens when a unit rolls out.
- [x] Damage states drawn on the structures themselves: scorch, holes, sparks below half health.
- [x] Richer terrain: cliff-like edges on rock, flowers and grass tufts, sand banks.

## C. Gameplay (simulation)

- [x] Veterancy: units promote at kill thresholds (more damage, faster fire, self-repair at elite),
  chevrons shown on the unit.
- [x] Waypoint queues: shift with an order appends instead of replacing.
- [x] Unit stances: aggressive (chase), guard (default), hold fire.
- [x] Infantry survivors run out of a destroyed or sold structure.
- [ ] The opponent using stances and waypoints itself.

## D. Computer opponent

- [x] Raids its opponent's haulers with fast units.
- [x] Pulls badly damaged units back to base to repair.
- [x] Picks targets by threat and value (artillery and haulers first, then turrets).
- [x] Rebuilds lost economy first (refinery, hauler) and replaces lost generators before power runs short.
- [x] Difficulty stays monotonic and measured: Hard beats Normal beats Easy over 150+ seeds.

## E. Interface

- [x] Build hotkeys (Q W E R T Y for the current tab's items) and shift-click to queue five.
- [x] Combat alerts: a ping on the minimap where something is attacked; Space jumps to the last alert.
- [x] Credits that count up and down rather than jump; low-funds and low-power warnings.
- [x] Group badges: a small number on units in a control group.
- [x] Unit and structure tooltips with real numbers (damage, range, speed, armour).
- [x] Stance and veterancy shown in the selection panel (with C).

## F. Campaign, Commander career and heroes (round 2)

Spec and code contract: `fireline-campaign-design.md`. Four builders in parallel, then the
mission AI once the round-1 opponent work lands.

- [x] Eight-mission campaign with briefings, objectives, bonus stars, debriefs and a theatre map.
- [x] Commander ranks (Lieutenant to General), skill points and a three-branch skill tree.
- [x] Four heroes who level up and carry over: Spy (stealth, infiltration), Commando (demolition),
  Engineer (capture, field repair), Ace (prototype tank, overdrive).
- [x] Support powers: recon sweep, artillery barrage, reinforcements.
- [x] Mission AI modes: defend, raid, passive.

## G. Freeplay depth (round 3)

- [x] Random generated maps: six types (classic, river, highlands, lakes, plains, canyon), point-symmetric.
- [x] Advanced tech: Tech Centre, Repair Bay, Sandbag Wall, Rocket Turret, Strike Command; Grenadier,
  Medic, Flame Tank, Missile Carrier, Bastion.
- [x] Skirmish powers from structures: recon (uplink), barrage (Tech Centre), missile (Strike Command).
- [x] Lobby setup (map, tech, credits, ore), validated on the server; saves list shows the map.
- [x] Both commanders build and use the new tech.

## H. Round 4 (contract: `fireline-round4-design.md`)

- [x] Foundation: 2, 3 or 4 sides on teams, map size per battle, side colours (two-sided play unchanged).
- [x] A. Air power and research: Helipad, Flak Cannon, Research Lab; Gunship, Bomber, Flak Track, Skyhunter; five upgrades.
  - [x] Aircraft fly straight over anything, carry ammunition and rearm at their Helipad (two per pad); a Bomber's run is a line of six bombs.
  - [x] Only bullets (at about a third) and anti-air reach the air; anti-air never fires at the ground; splash keeps to its own layer.
  - [x] Research: refining, plating, engines, calibration, air frames, paid in full, refunded on cancel, half speed on low power.
  - [x] The computer: a Lab and Helipads once its base stands, gunship and bomber strikes, research by difficulty, anti-air only against aircraft.
  - [x] Air tab, Research block, hotkeys B N D for the longer Structures list, aircraft art with shadows, rotor and contrails.
  - [ ] Aircraft are not mended anywhere (no pad repair); a damaged gunship stays damaged.
- [x] B. Bigger battles: 3 and 4 sides, free for all or teams, fair maps, several-enemy commanders.
  - [x] Seat fairness measured: 4 sides free for all within two standard errors over 120 seeds.
  - [x] Two against one balanced by the lone side's starting credits (48% for the pair over 60 seeds).
  - [ ] Side 3 is out first more often than the others in a free for all (38 of 120, against 30 expected). (2026-12-10, 240 seeds: the two top seats are weak, 17% and 20% against 30% and 33%, out first 75 and 73 times. Mostly positional; two tie-break fixes measured worse and were not kept. See the design log.)
  - [ ] The camera opens on side 0's base only; nothing yet points at where the allies are.
- [x] C. Campaign act two: missions 9 to 14, escort and timed objectives, a second theatre map.
  - [x] Objectives escort, destroyWithin and holdZone with reset; structure powers in a mission.
  - [x] Both acts on the campaign screen; act two's northern theatre.
  - [x] A no-base mission opens on the player's units (the opening camera looked only for a Command Yard).
  - [x] Air in missions 11, 12 and 14 (integration).

## I. Round 5 (contract: `fireline-round5-design.md`)

- [x] Contract and groundwork: one menu table, extra producers, map size and sites in the setup, neutral sites in the state, selection commands (no change in play).
- [x] A. The build window: the build lists in a pop-out tech tree, opened by a Build button or the backquote key.
  - Tiers worked out from `requires` alone, lines to every structure needed, ghosts for other lists' structures.
  - Draggable panel on a desktop (place remembered), full-screen sheet on phones; a Research tab once a Lab stands.
  - Production strip under the Build button; placing a structure steps the window aside and brings it back.
  - Both guided tours walk it; `scripts/tours/fireline-build-window.cjs` checks it, including a kind it has never seen.
- [x] B. Larger maps and long games: large and huge maps, ore that spreads back, the computer scaled for distance, performance at 160 tiles.
- [x] C. Engineering vehicles: Repair Truck, Forward Base Truck and Field Yard; the computer expands on large maps.
  - [x] The Repair Truck mends its side's ground vehicles beside it, free, and seeks the damaged when idle; Stay put and Roam set it.
  - [x] Deploy and Pack up from the selection panel (and F); the Field Yard builds within 6 tiles and works the Structures list.
  - [x] The computer saves for engineering (`engineeringFund`), fields Repair Trucks, and on large setups expands to a far ore field.
  - [ ] The expansion aims at ore fields only; aiming at D's neutral sites is the integrator's seam.
  - [ ] Measured on a 64-tile map with a large setup; rerun the computer's expansion on B's real large and huge maps.
- [x] D. Neutral sites and tier three: Oil Derricks, Field Hospitals, Comms Relays; Prototype Works, Fortress, Railgun Tank, Stealth Tank.
  - [x] Sites placed by the map's own symmetry, captured by infantry, never a target or a structure; a lobby switch.
  - [x] Stealth: unseen and untargetable beyond 2.5 tiles except for 3 seconds after firing, for the computer too.
  - [x] The computer takes sites with small infantry parties and turns to tier three after 25 minutes.
  - [ ] The minimap still draws an enemy Stealth Tank in sight (and an enemy Spy): one condition in B's units loop.
  - [ ] An attack order given straight to a unit on a hidden Stealth Tank fires once before it is dropped (the player cannot give one; the computer never does).
  - [ ] Sites in the map previews, a selected site's panel line, and placement measured on large and huge maps (integration).

## J. Round 6 (contract: `fireline-round6-design.md`)

- [x] A. Two armies: Meridian Corps (today's army) and Ashen Combine, an Army row per seat in the lobby.
  - [x] Ashen's overlay: lighter, faster, cheaper, shorter heavy guns; tuned to 53% over 150 seeds from each seat.
  - [x] Signature units: Meridian's Sapper, Ashen's Raider Bike; Ashen flies the Kestrel and the Firebrand (an incendiary patch).
  - [x] The computer plays either army; the build window, stat cards and How to play read the player's army.
  - [ ] Battlefield art carries no army tint (seat colours only); a tint would need art tokens the canvas can read.
  - [ ] Hard: Ashen against Meridian not yet measured over 150 seeds (only Normal).
- [x] B. Heroes in free play behind a setup option (Command Academy, one of each, revive after 90s at half price).
  - [x] The stat card and How to play's unit grids read the catalogue's hero cost and time (0); they should read `costFor` and `buildTicksFor` (integration, with A's per-army stat tip).
  - [x] The computer recruits heroes from about minute 13, and Hard advanced battles now end at about 22 minutes (D's formations): on Hard they rarely act before the end. Fixed in the computer: on Hard with heroes on it builds the Tech Centre in its turn, and its Engineer, Commando and Spy go with each wave. Both on Hard only; Normal and Easy play exactly as before. Over 40 Hard battles a hero now acts in 27 (20 before), 8.5 abilities a battle (2.6); Hard with heroes beats Normal 71.3% both ways round over 300 battles (66.0% before). See the build log (2026-11-12).
  - [ ] (2026-12-10: 3 of 750, down from 4 to 5 of 600.) With heroes on, about 1 battle in 120 runs to the cap (4 of 600 on the ladder before the fix above, 5 after): both sides broke with no haulers, or the ore gone and an army at home that never attacks. The end-game stall, not a hero fault, but it wants a look.
- [x] C. Generals. A doctrine General per seat (two per army, a perks bundle on
  that side alone) and, behind "Generals: On", a field General unit with a command aura.
  - [x] The link "a General leads a formation" waits for workstream D, at integration.
- [x] D. Formations and squads: line, column, wedge and box; a squad that keeps pace; the computer's waves in formation.
  - [x] `slotsFor` integer tables turned to eight facings without trigonometry; slots by role, then id (Medics inside a box).
  - [x] Squads: the leader paths, the others steer to their slot beside it every 8 ticks, everyone at the slowest member's pace.
  - [x] Formation row beside Stance (desktop and touch), the period key; control groups kept per battle in the browser, chips on touch.
  - [x] The computer's waves attack in a wedge and regroup in a box, advanced tech only.
  - [ ] Slot marks for a selected squad on the battlefield (renderer.ts has no D marker yet; the integrator's call).
  - [x] A touch Controls row for the formation buttons (the touch key table has no D marker).
- [x] Integration: the General leads its squad (tighter, nobody straggles; the computer's General leads its wave), build keys stable with every option on, stat cards at the battle's prices, the setup text names recruits only when on, the General's button in the bar row.
  - [x] On a phone, a wrapped bar row (heroes, powers, the General) rides over the message feed's lowest lines. (The feed and the row share one dock in flow, in skirmishes, missions and War for the Planet battles alike; the touch tour driver checks it on every phone it plays.)
  - [x] The row is too tall for a small phone in the console's current look (bars about 65px each). On the 320px iPhone SE upright with three heroes, a fallen one and a General it was about 240px on a 290px map, pushing the feed above the map; on the 375px SE the feed lay over the low-power banner. (Decided: a single Heroes button. On a phone the row is one 50px line, the Heroes button with its count and a dot, the powers with short names and the General's star, and the hero cards open in a drawer over the map; the banners and the feed take separate lanes in the dock. The touch guard checks it on five phones, both SEs included, in skirmishes, a four-hero mission and a War for the Planet battle.)
  - [x] On a phone upright, a mission's objectives panel (top right, 46% of the map) still lies over the battle feed's right-hand end until it is hidden. (On a phone the panel now heads the dock, in flow above the banners, the feed and the strip, and its rows scroll inside it when the map is short; the touch guard checks it on five phones, a targeting hint and the hero drawer included. See the design log, 2026-11-21.)
  - [x] At 320px the header's Menu button is clipped at the right edge, about 43px of it in a campaign mission ("Campaign" is longer than "Lobby"). The touch buttons' padding is inline in `GameScreen.tsx`, so it is not a stylesheet fix; was so before the Heroes button. (Measured 42px, and 16 to 17px in a skirmish or a War for the Planet battle; with the save warning showing the mission header also clipped on the 375px SE, the iPhone 13 and the Pixel 7. The header's touch sizing moved to the stylesheet, and below 480px the back button keeps its arrow and Pause its glyph, each a 40px square, with the words kept for screen readers; Menu keeps its word. The touch guard checks every header control on five phones, running, paused and not saving. See the design log, 2026-11-21.)
  - [x] On a phone, the objectives panel's Hide (57 by 17px) and each objective's Show (44 by 18px), and the hidden pill (26 or 28px tall), are under the 40px tap-target minimum; `check:ui` misses them because its game screen is a skirmish. (On a phone a row that can be shown is now one 40px button the panel's width, with "Show" kept as its cue; Hide fills the header's height, the pill is 40px tall, and the feed keeps its place on every phone. The touch guard checks every button in the panel and the pill on five phones, in a second mission with four showable objectives too, and that tapping one moves the view. See the design log, 2026-11-21.)
  - [x] On a tablet (touch, but not `layout.phone`) the objectives keep the desktop's 57 by 17px Hide and 44 by 18px Show. Out of scope for the phone fix; no check opens a mission on a tablet. (The finger sizing is now keyed on touch, not on the phone: on a tablet the panel keeps its desktop place, but Hide is 69 by 40px, a showable row is one 40px button and the pill is 40px tall. The check also found a targeting hint running under the panel, and under the pill upright, on every tablet; the banners now keep to the lane left of the panel and drop below the pill. The touch guard checks four tablets both ways up, in both missions. See the design log, 2026-11-21.)
  - [x] On a touch screen 1100px wide or more (the iPad Pro 11 and the Galaxy Tab S4 on their sides) the battle header shows its full desktop row, and only the back button and Pause are touch sized: the Controls button is 26 by 26px, Motion, the theme switch and Fullscreen 26px tall, and the full header check reports two pairs of buttons in that row overlapping. Found by the tablet check, which holds only the touch-sized buttons (back, Pause, Menu) for now. (The two overlapping pairs were the speed strip's shared 1px border, which is meant; the real faults were the four small buttons, the volume slider 16px tall and, in a skirmish on the Galaxy Tab S4, Fullscreen running 1px off the window. On touch the full row now ends in a Menu holding the display settings, the Controls button is a 40px square and the slider 40px tall; the Menu's display buttons are 40px tall on every touch screen. The touch guard checks every header control on all eight tablet views in both missions, a skirmish and a War for the Planet battle, running and paused, and the Menu. See the design log, 2026-11-21.)
  - [x] In the battle Menu on a phone or a tablet under 1100px wide, the volume slider is 110 by 16px, under the 40px tap-target minimum. It is the sheet's slider, not the header's; the header's is 40px tall on touch. (On touch the Menu carries `data-touch` like the header, and the slider there is 110 by 40px, the same row height as before. On every touch screen, Menu and header alike, the slider draws its own 6px track and a 24px thumb (the browser's was 16px at any height), with the fill following the volume; the header's touch slider is 72px wide so the bigger thumb keeps its travel. A mouse keeps the browser's slider, pixel for pixel. Nothing else in the Menu was under 40px. The touch guard opens the Menu on all five phones and all eight tablet views, fails on any button or slider under 40px either way, and checks that a tap, a drag and the arrow keys each change the stored volume. See the design log, 2026-11-22.)
  - [x] Ashen won 16 of 23 advanced battles with Heroes and Generals on (Normal, both seats): too few to read; wants a 150-seed ladder run with those options (the ladder now has `--heroes` and `--generals`). (2026-12-10, 150 seeds a match: Normal 42.3%, Hard 49.7%.)
  - [ ] Ashen at Normal with heroes and Generals: 42.3% (37 to 48%), a little weak.
  - [x] An Ashen side down to a Kestrel and a Repair Truck leaves the Kestrel parked, so the battle stalls to its cap against a side with structures alone (one battle in 24). (2026-12-10: a side down to aircraft strikes the softest structure.)

## Found along the way

- [x] Haulers freezing on the way home (path clipped a blocked corner, or was cut by a new structure).
- [x] Plains map: side 0 wins 42% of mirror games. (2026-12-10: 147 to 153 over 300 seeds; does not reproduce.)

- [x] Seat imbalance: side 1 won 78% of mirror games (structure fronts faced the enemy for side 1).
  Now 43% to 56% over 150 games.
- [ ] The last few points of that gap (fixed tie-break orders in formations and spawn searches).
- [ ] Side 1's refinery chute and factory door are drawn on the south face; its front is now north.
- [ ] A real-GPU frame-rate check of the round-1 effects (headless measurements only so far).

## 2026-12-10: reasons to come back, polish, the editor

- [x] Chosen commanders: a named commander per computer seat, with characters on.
- [x] Survival: waves from the edges, no enemy base, scored on time held and waves held.
- [x] Replays: every new battle records its orders; "Watch the replay" on the end card.
- [x] The daily challenge: one survival battle a day for everyone, scored on the server, top 20 in the lobby.
- [x] A distinct side palette for colour-blind players; rebindable single-letter commands.
- [x] Hero talents in the campaign: two tiers, one pick each.
- [x] The map editor: mirrored painting, checked against the generator's own rules, maps in the browser.
- [x] Online play: decided against on this deployment (`fireline-online-play-decision.md`).
- [x] Grand War: Hard plays sharper, not richer (60 Frontier wars: the player's seat won 28%, was 35%; eliminated 28%, was 17%).
- [ ] Grand War: Normal against Hard at 150 wars a row (nightly), and seat 3 won none of 43 decided wars.
- [ ] The desktop tour's step 9 (Infantry tab off screen) flaked once in CI.
- [ ] Asynchronous duels (a challenge inbox scored like the daily challenge), if wanted.
- [ ] Custom maps for three and four sides, and saved to the account rather than the browser.

## Later rounds

- Skirmish options: two computer opponents, map size.
- Touch controls (tap to select, tap-and-hold for orders).
- [x] Ambient music bed (2026-12-10: a generated bed, its filter following the fighting, its own level).
- A scripted "human player" in the harness so balance can be measured without hand play.
