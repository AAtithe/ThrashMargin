/**
 * Naval Command for the computer commander (round 12, setup.navalCommand; fireline-round12-naval.md
 * section 3). aiNaval.ts calls into here; every function answers exactly as the old commander did
 * without the toggle (the same list, false, null, nothing done), so without it, every older save,
 * every mission and every battle without a sea plays exactly as it did.
 *
 *  - For every difficulty (section 3.1, bugs rather than tuning): Submarines hunt only prey they can
 *    survive and otherwise hold the sea; the yard spot is looked for over the whole shore near home and
 *    the creep toward it goes further; idle warships take station on the sea between strikes; the
 *    Battleship comes before a replacement Submarine once the Tech Centre stands.
 *  - Hard and above (3.2): landings every strike interval rather than every other.
 * *  - Normal and harder (3.3): the line's research (Weapon calibration and Dry docks first), one Dry Dock, Frigates against enemy aircraft,
 *    Coastal Guns once enemy ships come near, one Minesweeper laying a field off the yard and clearing
 *    enemy mines near the shore, Cruisers on Hard, and Shore bombardment on the enemy's defences.
 *
 * Pure like the rest of src/sim/: no clock and no dice. No memory of its own: each choice is read off
 * the state it is given.
 */
import { isAir } from './air';
import { characterOf } from './characters';
import { doMove } from './commands';
import { buildingCentre, dist } from './grid';
import { doPower, powerProblem } from './mission';
import { doLaySeaMine, navalCommandOn, seaMineSeen, seaMinesLeft } from './navalcommand';
import { BOMBARD_REACH, BUILDINGS, DETECTOR_RANGE, SEAMINE_CAP, UNITS, hardPlay, type BuildingKind, type Difficulty, type Owner, type UnitKind, type UpgradeId } from './rules';
import { isEnemy } from './sides';
import { countBuildings } from './state';
import type { Building, GameState, Unit } from './types';

/** True when the commander plays Naval Command in this battle (the toggle, never a mission). */
export const navalAiOn = (s: GameState): boolean => !!s.setup?.navalCommand && navalCommandOn(s);
/** The difficulties that play the line itself (section 3.3). Easy keeps the old navy. */
const plays = (diff: Difficulty): boolean => diff === 'normal' || hardPlay(diff);
const has = (s: GameState, owner: Owner, id: UpgradeId): boolean => !!s.players[owner].upgrades?.includes(id);

// ---- Section 3.1: for every difficulty ----------------------------------------------------------

/** How far round its shore point the commander looks for a Naval Yard spot: 14 tiles as before, 22 with the toggle. */
export const yardReach = (s: GameState): number => (navalAiOn(s) ? 22 : 14);
/** Generators it may build toward the shore: 3 as before, 6 with the toggle. */
export const creepSteps = (s: GameState): number => (navalAiOn(s) ? 6 : 3);

/** A Submarine keeps this far from any enemy detector ship: a Destroyer sees it at DETECTOR_RANGE. */
export const SUB_SAFE = DETECTOR_RANGE;

/**
 * The prey a Submarine hunts with the toggle: the nearest enemy ship that is not a detector and lies
 * more than SUB_SAFE tiles from every enemy detector ship. Null for none (it holds the sea instead).
 */
export function subPrey(s: GameState, owner: Owner, sub: Unit, enemyShips: Unit[]): Unit | null {
  const hunters = s.units.filter(u => u.hp > 0 && isEnemy(s, owner, u.owner) && UNITS[u.kind].category === 'naval' && UNITS[u.kind].detector);
  let best: Unit | null = null;
  let bestD = Infinity;
  for (const f of enemyShips) {
    if (UNITS[f.kind].detector) continue;
    if (hunters.some(h => dist(h.x, h.y, f.x, f.y) <= SUB_SAFE)) continue;
    const d = dist(sub.x, sub.y, f.x, f.y);
    if (d < bestD || (d === bestD && best && f.id < best.id)) {
      best = f;
      bestD = d;
    }
  }
  return best;
}

/**
 * The fleet's station between strikes: the open water nearest the point halfway from its own shore to
 * the target's centre, looked for within 12 tiles of it. Null for none.
 */
export function seaStation(s: GameState, shore: { x: number; y: number }, target: Building | null): { x: number; y: number } | null {
  if (!target) return null;
  const c = buildingCentre(target);
  const mx = (shore.x + c.x) / 2;
  const my = (shore.y + c.y) / 2;
  let best: { x: number; y: number } | null = null;
  let bestD = 13;
  for (let y = Math.max(0, Math.floor(my) - 12); y <= Math.min(s.mapH - 1, Math.floor(my) + 12); y++)
    for (let x = Math.max(0, Math.floor(mx) - 12); x <= Math.min(s.mapW - 1, Math.floor(mx) + 12); x++) {
      if (s.tiles.charCodeAt(y * s.mapW + x) !== 119) continue;
      const d = dist(x + 0.5, y + 0.5, mx, my);
      if (d < bestD) {
        bestD = d;
        best = { x: x + 0.5, y: y + 0.5 };
      }
    }
  return best;
}

/** The ship plan with the toggle: once the Tech Centre stands the Battleship comes before the Submarine. */
export function navalOrder(s: GameState, owner: Owner, plan: [UnitKind, number][]): [UnitKind, number][] {
  if (!navalAiOn(s) || countBuildings(s, owner, 'techcentre') === 0) return plan;
  const sub = plan.findIndex(([k]) => k === 'submarine');
  const bs = plan.findIndex(([k]) => k === 'battleship');
  if (sub < 0 || bs < 0 || bs < sub) return plan;
  const out = plan.slice();
  const [b] = out.splice(bs, 1);
  out.splice(sub, 0, b);
  return out;
}

/** Ticks between landings: two strike intervals as before; one on Hard and above with the toggle. */
export const landingGap = (s: GameState, diff: Difficulty, strikeInterval: number): number => (navalAiOn(s) && hardPlay(diff) ? strikeInterval : 2 * strikeInterval);

// ---- Section 3.3: the line ----------------------------------------------------------------------

const LINE_IDS: UpgradeId[] = ['drydocks', 'navalstrike', 'wolfpacks', 'gunnery'];

/**
 * The research list with Naval Command's marks (Normal and harder, once a Naval Yard stands): Weapon
 * calibration (the Submarine's gate with the toggle) and Dry docks lead, Naval strike follows
 * Autoloaders, and on Hard its doctrine follows that (Fleet gunnery; Wolf packs for the Hunter
 * character, the one that leans on stealth). The list as given otherwise. Measured (naval probe, Long,
 * large, Hard): with Dry docks placed after Weapon calibration in the paced lists neither came before
 * the battles ended at 14 to 21 minutes, so no side built a Submarine, a Dry Dock or a Battleship.
 */
export function navalResearch(s: GameState, owner: Owner, diff: Difficulty, list: UpgradeId[]): UpgradeId[] {
  if (!navalAiOn(s) || !plays(diff) || countBuildings(s, owner, 'shipyard') === 0) return list;
  const out: UpgradeId[] = ['calibration', 'drydocks', ...list.filter(id => !LINE_IDS.includes(id) && id !== 'calibration')];
  const after = (anchor: UpgradeId, id: UpgradeId) => {
    const at = out.indexOf(anchor);
    if (at >= 0) out.splice(at + 1, 0, id);
    else out.push(id);
  };
  after('autoloaders', 'navalstrike');
  const chosen = s.players[owner].doctrines?.navalcommand as UpgradeId | undefined;
  const doctrine = chosen ?? (hardPlay(diff) ? (characterOf(s, owner) === 'hunter' ? 'wolfpacks' : 'gunnery') : null);
  if (doctrine) after('navalstrike', doctrine);
  return out;
}

/**
 * The structure the commander adds to its navy next, or null: one Dry Dock once Dry docks is done,
 * then up to two Coastal Guns while enemy ships are near its shore (`raided`). Normal and harder.
 */
export function navalStructure(s: GameState, owner: Owner, diff: Difficulty, raided: boolean): BuildingKind | null {
  if (!navalAiOn(s) || !plays(diff) || !has(s, owner, 'drydocks')) return null;
  if (countBuildings(s, owner, 'drydock') === 0) return 'drydock';
  if (raided && countBuildings(s, owner, 'coastalgun') < 2) return 'coastalgun';
  return null;
}

/**
 * The ships Naval Command adds to the plan (Normal and harder), after the old ones: a Frigate for every
 * two armed enemy aircraft in sight (one at most on Normal, two on Hard), one Minesweeper, and on Hard
 * one Cruiser. Nothing otherwise.
 */
export function navalExtras(s: GameState, owner: Owner, diff: Difficulty, foes: Unit[]): [UnitKind, number][] {
  if (!navalAiOn(s) || !plays(diff)) return [];
  const air = foes.filter(f => isAir(f) && isEnemy(s, owner, f.owner) && UNITS[f.kind].weapon).length;
  const out: [UnitKind, number][] = [];
  if (air) out.push(['frigate', Math.min(hardPlay(diff) ? 2 : 1, Math.ceil(air / 2))]);
  out.push(['minesweeper', 1]);
  if (hardPlay(diff)) out.push(['cruiser', 1]);
  return out;
}

/** True for a ship the old fleet logic leaves alone with the toggle (the Minesweeper: navalSweeper's). */
export const ownErrand = (s: GameState, u: Unit): boolean => navalAiOn(s) && !!UNITS[u.kind].sweeper;

/** The capital ships that shell the target from range on a strike: the Battleship, and with the toggle the Cruiser. */
export const isGunShip = (s: GameState, u: Unit): boolean => u.kind === 'battleship' || (u.kind === 'cruiser' && navalAiOn(s));

/** Tiles from the yard at which the Minesweeper lays its field. */
export const FIELD_FROM_YARD = 6;
/** A field of at most this many (under the side's SEAMINE_CAP). */
export const FIELD_SIZE = 6;
/** Enemy mines this near its shore are swept. */
export const SWEEP_NEAR = 16;

/**
 * The Minesweeper's errand, each decision: an enemy mine it can see near its shore first (it sails
 * alongside and the rules clear it); else, with mines aboard and fewer than FIELD_SIZE down, the next
 * open-water tile FIELD_FROM_YARD tiles off the yard toward the station, where it lays one; empty, it
 * goes home to restock.
 */
export function navalSweeper(s: GameState, owner: Owner, yard: Building, shore: { x: number; y: number }, station: { x: number; y: number } | null): void {
  if (!navalAiOn(s)) return;
  const yc = buildingCentre(yard);
  for (const u of s.units) {
    if (u.owner !== owner || u.hp <= 0 || !UNITS[u.kind].sweeper) continue;
    // Enemy mines near the shore.
    const theirs = (s.seaMines ?? []).filter(m => isEnemy(s, owner, m.owner) && dist(m.x, m.y, shore.x, shore.y) <= SWEEP_NEAR && seaMineSeen(s, m, owner));
    if (theirs.length) {
      const m = theirs.reduce((a, b) => (dist(u.x, u.y, a.x, a.y) <= dist(u.x, u.y, b.x, b.y) ? a : b));
      if (dist(u.x, u.y, m.x, m.y) > 0.8 && !(u.order.type === 'move' && u.order.x === m.x && u.order.y === m.y)) doMove(s, owner, [u.id], m.x, m.y, false);
      continue;
    }
    if (u.order.type !== 'idle') continue;
    const own = (s.seaMines ?? []).filter(m => m.owner === owner);
    if (seaMinesLeft(u) <= 0) {
      if (dist(u.x, u.y, yc.x, yc.y) > 3) doMove(s, owner, [u.id], yc.x, yc.y, false);
      continue;
    }
    if (own.length >= Math.min(FIELD_SIZE, SEAMINE_CAP)) continue;
    const spot = fieldSpot(s, yc, station ?? shore, own);
    if (!spot) continue;
    if (dist(u.x, u.y, spot.x, spot.y) < 0.8) doLaySeaMine(s, owner, [u.id]);
    else doMove(s, owner, [u.id], spot.x, spot.y, false);
  }
}

/** The open-water tile FIELD_FROM_YARD (give or take one) off the yard, nearest `toward`, with no mine of the side within two tiles. */
export function fieldSpot(s: GameState, yc: { x: number; y: number }, toward: { x: number; y: number }, own: { x: number; y: number }[]): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  const r = FIELD_FROM_YARD + 1;
  for (let y = Math.max(0, Math.floor(yc.y) - r); y <= Math.min(s.mapH - 1, Math.floor(yc.y) + r); y++)
    for (let x = Math.max(0, Math.floor(yc.x) - r); x <= Math.min(s.mapW - 1, Math.floor(yc.x) + r); x++) {
      if (s.tiles.charCodeAt(y * s.mapW + x) !== 119) continue;
      const px = x + 0.5;
      const py = y + 0.5;
      const d = dist(px, py, yc.x, yc.y);
      if (d < FIELD_FROM_YARD - 1 || d > FIELD_FROM_YARD + 1) continue;
      if (own.some(m => dist(m.x, m.y, px, py) < 2)) continue;
      const t = dist(px, py, toward.x, toward.y);
      if (t < bestD) {
        bestD = t;
        best = { x: px, y: py };
      }
    }
  return best;
}

/**
 * Shore bombardment (Normal and harder), when ready: on the enemy defence (a structure with a weapon)
 * nearest one of its warships and within BOMBARD_REACH of it; else on any enemy structure in reach.
 * True when it fired.
 */
export function navalBombard(s: GameState, owner: Owner, diff: Difficulty, enemy: Building[]): boolean {
  if (!navalAiOn(s) || !plays(diff) || s.powers?.[owner]?.bombard !== 0) return false;
  const ships = s.units.filter(u => u.owner === owner && u.hp > 0 && UNITS[u.kind].category === 'naval' && UNITS[u.kind].weapon);
  if (!ships.length) return false;
  let best: Building | null = null;
  let bestScore = Infinity;
  for (const b of enemy) {
    if (b.hp <= 0) continue;
    const c = buildingCentre(b);
    let near = Infinity;
    for (const u of ships) near = Math.min(near, dist(u.x, u.y, c.x, c.y));
    if (near > BOMBARD_REACH) continue;
    const score = near - (BUILDINGS[b.kind].weapon ? 100 : 0);
    if (score < bestScore || (score === bestScore && best && b.id < best.id)) {
      best = b;
      bestScore = score;
    }
  }
  if (!best) return false;
  const c = buildingCentre(best);
  if (powerProblem(s, owner, 'bombard', c.x, c.y) !== null) return false;
  doPower(s, owner, 'bombard', c.x, c.y);
  return true;
}
