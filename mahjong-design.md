# Mahjong — design

Hong Kong mahjong against three computer players, built to teach the game to someone who has never
played. Ninth game on the portal, on the same deployment, accounts and saves table as the others.

- **Package:** `packages/mahjong/`
- **Path:** `/mahjong/` (lobby), `/mahjong/learn` (lessons), `/mahjong/game/:id` (the table)
- **DB discriminator:** `games.game = 'mahjong'`; saves at `/api/play/mahjong`
- **Access:** an ordinary game (not opt-in): on for every account whose access was never set.
- **Harness:** `npm run drive:mahjong` (in `npm run check`); tour: `npm run tours -- mahjong`

---

## 1. Why these rules

Hong Kong (Cantonese) mahjong is the variant most often taught in the UK and the simplest to score:
a hand's value is a short list of patterns, each worth a number of faan, added up. The game plays it
close to a Hong Kong club, with three settings a learner can relax:

| Setting | Learner preset | Club preset | Notes |
|---|---|---|---|
| Opponents | Easy | Hard | Easy builds hands but makes loose discards; Hard defends late and plans for the minimum |
| Faan to win | 0 | 3 | 0 lets any complete hand win (a Chicken Hand); 3 is the club standard |
| Flowers and seasons | On | On | Off removes the eight bonus tiles |
| Length | East round | East round | Also Quick (four hands), East and South, Full (four rounds) |

Both presets name every setting, and the harness checks it, so a setting added later cannot leak
into a preset by omission (CLAUDE.md invariant 3).

### What is simplified, deliberately

- **No robbing the kong.** Adding a fourth tile to a pung cannot be claimed by a waiting player.
- **One winner per discard.** If two players can win on the same tile, the first after the
  discarder in turn order takes it (the Hong Kong "head bump").
- **No dead wall.** Replacements come from the back of the one wall; the hand is drawn when it is
  empty. After the last tile only a win can be claimed.
- **Payments are "half-spicy":** a self-drawn win is paid by all three; a discard win is paid in
  full by the discarder and half by the other two. Base points double per faan to 4, then flatten
  (`basePoints`, `scoring.ts`). Everyone starts on 1,000.
- **Dealer:** you deal first. The dealer keeps the deal on a win or a drawn hand; otherwise it passes
  to the right, and the round wind advances when it comes back to you.

## 2. The engine (`src/sim/`)

Pure, like the Tea Race, Niccolò Rising, House and Fireline engines: no `Math.random`, no clock. The
wall is shuffled from the seed and the hand number (`rng.ts`); `createdAt` is passed in. An illegal
action returns the same state object. The harness scans the folder for clocks and `Math.random`.

- `tiles.ts` — 144 tiles: id 0..143 (one per physical tile), kind 0..41 (what is printed on it).
  Hands hold ids so React can key them; every rule reads kinds.
- `hand.ts` — complete-hand tests (standard, Seven Pairs, Thirteen Orphans), every decomposition,
  shanten, waits, and the coach's grouping. Shanten combines four memoised per-suit tables rather
  than searching the whole hand: the first, whole-hand search made a computer turn take 30 ms, the
  tables about 0.6 ms.
- `scoring.ts` — the faan table (`FAAN_TABLE`, which the Learn page prints, and which the harness
  checks covers every name awarded), `scoreHand` (the best reading of the tiles), payments.
- `state.ts` — the reducer. Phases: `discard` (whose turn), `claim` (every other seat answers the
  discard; seats with no legal claim are passed automatically), `handEnd`, `gameOver`. Draws and
  bonus-tile replacements happen inside the reducer, so the only actions are DISCARD, KONG, TSUMO,
  CLAIM and NEXT_HAND.
- `ai.ts` — the computer players: shanten, then the number of unseen tiles that would improve the
  hand, then tile value; Hard adds defence against an opponent who looks close, and every level
  above Easy avoids opening a hand that could no longer reach the faan minimum. Easy's loose
  discards come from dice seeded by the seed and the action count.
- `coach.ts` — the advice: the Normal player's choice, explained in plain words.

### Saves

The client is authoritative (as in the other single-player games). It saves on the player's own
moves and at the end of each hand, not after every computer move: those are a pure function of the
state, so a reload replays exactly the same moves from the last save. Saving every move sent about
eighty writes a hand; this sends about twenty. A finished game is listed as `victory` (finished,
whoever topped the table).

## 3. Teaching

Three layers, from slowest to fastest:

1. **The lessons** (`pages/Learn.tsx`): seven short pages (the tiles, sets, the winning hand, a turn,
   claiming, scoring, playing well), each ending with something to try. Every answer is checked by
   the engine itself (`waitingKinds`, `shanten`, `scoreHand`), so a lesson cannot teach a rule the
   table does not play. Progress is kept in the browser.
2. **The guided hand** (`components/GuidedTour.tsx`): eight cards on the live table the first time a
   game opens (and from the header's Guided tour button): your tiles, the coach, your first discard
   (an action step, done when seat 0 has really let a tile go), the ponds and compass, the player on
   your left, where claims appear. The computer players wait while a read-only card is up. It
   follows the portal's tour conventions (`data-tour-step`, `data-tour-target`, `data-tour-manual`),
   and `scripts/tours/mahjong.cjs` drives it.
3. **The coach** (always on unless turned off): a suggested discard with the reason, how far the hand
   is from ready in words, the waits once ready, an explanation of every claim on offer with a
   verdict, and the full faan breakdown at the end of each hand. Learner aids at the table: a glow
   on the suggested tile, "Arrange my hand into groups" (sets, pair, partials, loose tiles laid out
   and labelled), and corner numbers on the tiles.

## 4. The look

Tiles are drawn in SVG (`components/Tile.tsx`): ivory faces on jade backs, seen slightly from above
so their thickness shows, with the traditional layouts for dots and bamboo, a jade sparrow for the
one of bamboo, and the system's CJK serif for characters, winds and dragons. No images, so they stay
sharp at any size. The table is jade felt in a lacquered frame. Colours are CSS variables, one block
per mode, in `styles.css`; the felt's solid colour is its gradient's lightest point so the contrast
check measures the worst case.

On phones the opponents shrink to compact panels, the hand wraps to two rows of tiles at least 40 px
wide, and the coach's headline appears on the table itself.

## 5. Build log

- **2026-12-19.** First version: engine, harness (about 430,000 assertions: hand reading, scoring,
  presets, purity, whole computer games over five configurations, illegal actions, replay and a
  mid-game JSON round trip), lobby, table, lessons, guided hand, coach, API, portal wiring (games
  list, play endpoint, build, check, rewrites, landing card, sign-in title, every game's portal bar),
  `test:api` coverage, `check:ui`, `check:loading` and the tour driver.
