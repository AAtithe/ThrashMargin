/**
 * Naval Command (round 12, setup.navalCommand; fireline-round12-naval.md section 2). The pure rules the
 * simulation and the client read for ships:
 *
 *  - The Dry Dock: the only line for capital ships (DOCK_KINDS), building them faster, mending ships
 *    beside it and restocking Minesweepers. Both it and the Coastal Gun stand on the shore.
 *  - Sea mines (`s.seaMines`), laid by Minesweepers, set off by enemy ships, seen by detectors and
 *    Minesweepers, cleared by enemy Minesweepers.
 *  - Damage control: a ship unhit for DC_QUIET_TICKS mends slowly at sea, up to DC_CAP of its health.
 *  - Survivors: a Landing Craft sunk near land sets its riders ashore, hurt (transport.ts survivors).
 *  - Wolf packs (a doctrine): Submarines reload faster and are given away by a shot for less time.
 *  - Fleet gunnery (the other): ships hit structures and units ashore harder, and see further.
 *  - Shore bombardment (support.ts and mission.ts doPower): shells on ground near one of your warships.
 *
 * Pure like the rest of src/sim/: no clock and no dice. Every function answers exactly as the game did
 * before round 12 without the toggle (1, false, 0, or nothing done), so battles without it replay as
 * before. Its state is its own (`s.seaMines`, `Unit.seaMines`, `Unit.struck`), apart from Armour
 * Command's land mines, so either toggle plays without the other.
 */
import { navalCommandOn } from './fortify';
import { dist, distToBuilding } from './grid';
import {
  BOMBARD_REACH,
  DC_CAP,
  DC_HP,
  DC_QUIET_TICKS,
  DC_TICKS,
  DETECTOR_RANGE,
  DOCK_KINDS,
  DOCK_MEND_HP,
  DOCK_MEND_RANGE,
  DOCK_MEND_TICKS,
  GUNNERY_SHORE,
  SEAMINE_CAP,
  SEAMINE_CLEAR_RANGE,
  SEAMINE_CLEAR_TICKS,
  SEAMINE_LOAD,
  SEAMINE_RESTOCK_RANGE,
  SEAMINE_SEEN_SWEEPER,
  SEAMINE_TRIGGER,
  STEALTH_REVEAL_TICKS,
  UNITS,
  WOLFPACK_RELOAD,
  WOLFPACK_REVEAL,
  type BuildingKind,
  type Owner,
  type UnitKind,
} from './rules';
import { isAlly, isEnemy } from './sides';
import type { GameState, Projectile, SeaMine, Unit } from './types';

export { navalCommandOn } from './fortify';

const has = (s: GameState, owner: Owner, id: string): boolean => {
  const ups = s.players[owner]?.upgrades;
  return !!ups && ups.length > 0 && (ups as string[]).includes(id);
};

/** True for a ship (any naval unit). The same test as naval.ts isShip, kept here so this file imports no game code. */
const ship = (u: Unit): boolean => UNITS[u.kind]?.category === 'naval';

/** With Naval Command, true for a kind built only at a Dry Dock (DOCK_KINDS). False without it. */
export const dockOnly = (s: GameState, kind: BuildingKind | UnitKind): boolean =>
  !!s.setup?.navalCommand && (DOCK_KINDS as readonly string[]).includes(kind) && navalCommandOn(s);

/** True for a structure that must stand on the shore: the Naval Yard always, the Dry Dock and Coastal Gun (Naval Command). */
export const onShore = (kind: BuildingKind): boolean => kind === 'shipyard' || kind === 'drydock' || kind === 'coastalgun';

// ---- Wolf packs and Fleet gunnery --------------------------------------------------------------

/** Wolf packs: a Submarine's reload multiplier (WOLFPACK_RELOAD with the doctrine; 1 otherwise). */
export const wolfpackReload = (s: GameState, u: Unit): number =>
  u.kind === 'submarine' && has(s, u.owner, 'wolfpacks') && navalCommandOn(s) ? WOLFPACK_RELOAD : 1;

/** How long a shot gives this unit away (sites.ts stealthSeen): STEALTH_REVEAL_TICKS, halved for a Wolf packs Submarine. */
export const revealTicks = (s: GameState, u: Unit): number =>
  s.setup?.navalCommand && u.kind === 'submarine' && has(s, u.owner, 'wolfpacks') && navalCommandOn(s) ? Math.round(STEALTH_REVEAL_TICKS * WOLFPACK_REVEAL) : STEALTH_REVEAL_TICKS;

/**
 * Fleet gunnery: what a ship's hit does to a structure or to a unit that is not a ship and not in the
 * air (tick.ts hurt). GUNNERY_SHORE with the doctrine and a ship shooter; 1 otherwise. Torpedoes and
 * sea mines touch ships alone and never come here with a shore target.
 */
export function gunneryMul(s: GameState, target: Unit | undefined, p: Projectile): number {
  if (!p.shooter || !has(s, p.owner, 'gunnery') || !navalCommandOn(s)) return 1;
  if (target && (ship(target) || UNITS[target.kind].category === 'air')) return 1;
  const from = s.units.find(v => v.id === p.shooter);
  return from && ship(from) ? GUNNERY_SHORE : 1;
}

/** Fleet gunnery: a ship of a side with it sees GUNNERY_SIGHT further (state.ts visibility). */
export const gunnerySight = (s: GameState, u: Unit): boolean => ship(u) && has(s, u.owner, 'gunnery') && navalCommandOn(s);

// ---- Damage control ----------------------------------------------------------------------------

/** After a hit (tick.ts hurt): a ship remembers the tick, for damage control. Only with the toggle. */
export function noteStruck(s: GameState, u: Unit): void {
  if (ship(u) && navalCommandOn(s)) u.struck = s.tick;
}

// ---- Sea mines ---------------------------------------------------------------------------------

/** Sea mines this Minesweeper carries (absent: a full load). 0 for anything that lays none. */
export const seaMinesLeft = (u: Unit): number => (UNITS[u.kind].sweeper ? (u.seaMines ?? SEAMINE_LOAD) : 0);

/** Whether side `by` sees this sea mine: its own and allies' always; an enemy's only with a detector or a Minesweeper close by. */
export function seaMineSeen(s: GameState, m: SeaMine, by: Owner): boolean {
  if (isAlly(s, m.owner, by)) return true;
  for (const e of s.units) {
    if (e.hp <= 0 || !isAlly(s, e.owner, by)) continue;
    const spec = UNITS[e.kind];
    const r = spec.detector ? DETECTOR_RANGE : spec.sweeper ? SEAMINE_SEEN_SWEEPER : 0;
    if (r && Math.abs(e.x - m.x) <= r && Math.abs(e.y - m.y) <= r && dist(e.x, e.y, m.x, m.y) <= r) return true;
  }
  return false;
}

const seaMineOnTile = (s: GameState, x: number, y: number): boolean =>
  !!s.seaMines && s.seaMines.some(m => Math.floor(m.x) === Math.floor(x) && Math.floor(m.y) === Math.floor(y));

/** Why these units cannot lay a sea mine now, or null if one of them can. */
export function laySeaMineProblem(s: GameState, owner: Owner, ids: number[]): string | null {
  if (!navalCommandOn(s)) return 'Not in this battle';
  if (!Array.isArray(ids)) return 'Choose a Minesweeper';
  const layers = s.units.filter(u => ids.includes(u.id) && u.owner === owner && u.hp > 0 && UNITS[u.kind].sweeper);
  if (!layers.length) return 'Choose a Minesweeper';
  if (!layers.some(u => seaMinesLeft(u) > 0)) return 'No mines left: restock at a Naval Yard or Dry Dock';
  const laid = (s.seaMines ?? []).filter(m => m.owner === owner).length;
  if (laid >= SEAMINE_CAP) return `${SEAMINE_CAP} sea mines are already down`;
  if (!layers.some(u => seaMinesLeft(u) > 0 && !seaMineOnTile(s, u.x, u.y))) return 'A mine is already there';
  return null;
}

/** Each of these Minesweepers with a mine lays one on its tile, up to SEAMINE_CAP in the water for the side. */
export function doLaySeaMine(s: GameState, owner: Owner, ids: number[]): void {
  for (const u of s.units) {
    if (!ids.includes(u.id) || u.owner !== owner || u.hp <= 0 || !UNITS[u.kind].sweeper || seaMinesLeft(u) <= 0) continue;
    if ((s.seaMines ?? []).filter(m => m.owner === owner).length >= SEAMINE_CAP) break;
    if (seaMineOnTile(s, u.x, u.y)) continue;
    s.seaMines = [...(s.seaMines ?? []), { id: s.nextId++, owner, x: Math.floor(u.x) + 0.5, y: Math.floor(u.y) + 0.5 }];
    u.seaMines = seaMinesLeft(u) - 1;
  }
}

// ---- Shore bombardment -------------------------------------------------------------------------

/** Shore bombardment: the side's armed warship nearest (x, y) within BOMBARD_REACH, or null (none in reach). */
export function bombardShip(s: GameState, owner: Owner, x: number, y: number): Unit | null {
  let best: Unit | null = null;
  let bestD = Infinity;
  for (const u of s.units) {
    if (u.owner !== owner || u.hp <= 0 || !ship(u) || !UNITS[u.kind].weapon) continue;
    const d = dist(u.x, u.y, x, y);
    if (d > BOMBARD_REACH) continue;
    if (!best || d < bestD) {
      best = u;
      bestD = d;
    }
  }
  return best;
}

// ---- The step ----------------------------------------------------------------------------------

export interface NavalHooks {
  /** A sea mine has gone off under this ship: the tick deals the damage (tick.ts hurt). */
  boom: (s: GameState, u: Unit, m: SeaMine) => void;
  log: (s: GameState, text: string, tone: 'good' | 'bad' | 'info') => void;
}

/**
 * One tick of Naval Command, after the units have moved and fired: sea mines go off and are cleared,
 * Dry Docks mend and restock, damage control patches ships up. A no-op without it.
 */
export function navalCommandStep(s: GameState, hooks: NavalHooks): void {
  if (!navalCommandOn(s)) return;
  if (s.seaMines) seaMinesStep(s, hooks);
  if (s.tick % DOCK_MEND_TICKS === 0) dockStep(s);
  if (s.tick % DC_TICKS === 0) damageControl(s);
}

function seaMinesStep(s: GameState, hooks: NavalHooks): void {
  const gone = new Set<number>();
  for (const m of s.seaMines!) {
    // Set off by the first enemy ship within SEAMINE_TRIGGER (in the units' order); never by a
    // Minesweeper, which has to come alongside one to clear it.
    for (const u of s.units) {
      if (u.hp <= 0 || !ship(u) || UNITS[u.kind].sweeper || !isEnemy(s, m.owner, u.owner)) continue;
      if (Math.abs(u.x - m.x) > SEAMINE_TRIGGER || Math.abs(u.y - m.y) > SEAMINE_TRIGGER || dist(u.x, u.y, m.x, m.y) > SEAMINE_TRIGGER) continue;
      hooks.boom(s, u, m);
      gone.add(m.id);
      s.effects.push({ id: s.nextId++, kind: 'boom', x: m.x, y: m.y, at: s.tick, size: 1, weapon: 'seamine' });
      if (u.owner === 0) hooks.log(s, 'A ship struck a sea mine.', 'bad');
      else if (m.owner === 0) hooks.log(s, 'An enemy ship struck one of our sea mines.', 'good');
      break;
    }
    if (gone.has(m.id)) continue;
    // Cleared by an enemy Minesweeper within SEAMINE_CLEAR_RANGE.
    const p = s.units.find(u => u.hp > 0 && UNITS[u.kind].sweeper && isEnemy(s, m.owner, u.owner) && dist(u.x, u.y, m.x, m.y) <= SEAMINE_CLEAR_RANGE);
    if (!p) {
      if (m.clear !== undefined) {
        delete m.clear;
        delete m.by;
      }
      continue;
    }
    if (m.by !== p.owner) {
      m.by = p.owner;
      m.clear = 0;
    }
    m.clear = (m.clear ?? 0) + 1;
    if (m.clear >= SEAMINE_CLEAR_TICKS) {
      gone.add(m.id);
      if (p.owner === 0) hooks.log(s, 'Enemy sea mine cleared.', 'good');
    }
  }
  if (gone.size) {
    const left = s.seaMines!.filter(m => !gone.has(m.id));
    if (left.length) s.seaMines = left;
    else delete s.seaMines;
  }
}

/** Dry Docks mend own ships beside them; Minesweepers beside a Dry Dock or a Naval Yard restock. */
function dockStep(s: GameState): void {
  let any = false;
  for (const b of s.buildings) if (b.hp > 0 && (b.kind === 'drydock' || b.kind === 'shipyard')) any = true;
  if (!any) return;
  for (const b of s.buildings) {
    if (b.hp <= 0 || (b.kind !== 'drydock' && b.kind !== 'shipyard')) continue;
    for (const u of s.units) {
      if (u.hp <= 0 || u.owner !== b.owner || !ship(u)) continue;
      const d = distToBuilding(u.x, u.y, b);
      if (b.kind === 'drydock' && d <= DOCK_MEND_RANGE) {
        const max = u.maxHp ?? UNITS[u.kind].hp;
        if (u.hp < max) u.hp = Math.min(max, u.hp + DOCK_MEND_HP);
      }
      if (UNITS[u.kind].sweeper && u.seaMines !== undefined && d <= SEAMINE_RESTOCK_RANGE) delete u.seaMines;
    }
  }
}

/** Ships unhit for DC_QUIET_TICKS mend DC_HP, up to DC_CAP of their health. Ships never hit carry no stamp and are counted quiet. */
function damageControl(s: GameState): void {
  for (const u of s.units) {
    if (u.hp <= 0 || !ship(u)) continue;
    if (u.struck !== undefined && s.tick - u.struck < DC_QUIET_TICKS) continue;
    const cap = Math.floor((u.maxHp ?? UNITS[u.kind].hp) * DC_CAP);
    if (u.hp < cap) u.hp = Math.min(cap, u.hp + DC_HP);
  }
}

// ---- Saves -------------------------------------------------------------------------------------

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const sideOk = (s: GameState, v: unknown): v is Owner => Number.isInteger(v) && (v as number) >= 0 && (v as number) < s.players.length;

/**
 * A save's Naval Command fields on the copy migrateState builds. Without the toggle its kinds, the
 * Dry Dock and Coastal Gun, their queue items, Shore bombardment, sea mines and ships' hit stamps are
 * dropped. With it each is kept only when well formed.
 */
export function migrateNavalCommand(s: GameState, newKinds: readonly string[]): void {
  const on = navalCommandOn(s);
  if (!on) {
    s.units = s.units.filter(u => !newKinds.includes(u.kind));
    s.buildings = s.buildings.filter(b => !newKinds.includes(b.kind));
    if (s.powers) for (const p of s.powers) if (p && 'bombard' in p) delete p.bombard;
    for (const p of s.players) {
      if (p?.queues && typeof p.queues === 'object')
        for (const cat of Object.keys(p.queues) as (keyof typeof p.queues)[]) if (Array.isArray(p.queues[cat])) p.queues[cat] = p.queues[cat].filter(it => !it || !newKinds.includes(it.kind));
    }
    delete s.seaMines;
  } else if (s.seaMines !== undefined) {
    const list = Array.isArray(s.seaMines)
      ? s.seaMines
          .filter(m => m && typeof m === 'object' && Number.isInteger(m.id) && sideOk(s, m.owner) && finite(m.x) && finite(m.y) && m.x >= 0 && m.y >= 0 && m.x < s.mapW && m.y < s.mapH)
          .map((m): SeaMine => (finite(m.clear) && m.clear >= 0 && m.clear < SEAMINE_CLEAR_TICKS && sideOk(s, m.by) ? { id: m.id, owner: m.owner, x: m.x, y: m.y, clear: Math.round(m.clear), by: m.by } : { id: m.id, owner: m.owner, x: m.x, y: m.y }))
      : [];
    if (list.length) s.seaMines = list;
    else delete s.seaMines;
  }
  for (const u of s.units) {
    const spec = UNITS[u.kind];
    if (!spec) continue;
    if (u.seaMines !== undefined && !(on && spec.sweeper && Number.isInteger(u.seaMines) && u.seaMines >= 0 && u.seaMines < SEAMINE_LOAD)) delete u.seaMines;
    if (u.struck !== undefined && !(on && spec.category === 'naval' && finite(u.struck) && u.struck <= s.tick)) delete u.struck;
  }
}
