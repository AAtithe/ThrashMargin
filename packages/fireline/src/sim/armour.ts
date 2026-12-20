/**
 * Armour Command (round 11, setup.armourCommand; fireline-round11-vehicles.md section 2). The pure
 * rules the simulation and the client read for vehicles:
 *
 *  - Facing armour: a ground vehicle hit by direct fire (ARC_KINDS, never splash) takes ARC_FRONT in
 *    its front arc and ARC_REAR in its rear; the sides take it all. Hull-down (a doctrine) takes less
 *    in the front arc once still HULLDOWN_TICKS; Side skirts (a module) take less in the side and rear
 *    arcs; Breakthrough (the other doctrine) hits harder there. A vehicle with a target and no move
 *    order turns its hull toward it (HULL_TURN radians a tick).
 *  - The Tank Destroyer: a fixed gun that fires only within FIXED_GUN_COS of its hull, and an ambush
 *    (unseen beyond AMBUSH_RANGE once still AMBUSH_TICKS, until it fires).
 *  - Mines (`s.mines`), laid by Pioneers, set off by enemy vehicles, seen by detectors and Pioneers.
 *  - Wrecks (`s.wrecks`) of costly vehicles, recovered by Pioneers for credits.
 *  - The Armour Works: the only line for the heaviest vehicles (HEAVY_WORKS_KINDS), mending vehicles
 *    beside it and restocking Pioneers.
 *  - The Smoke screen (`s.smokes`): nothing inside it is seen by an enemy beyond SMOKE_SEEN.
 *
 * Pure like the rest of src/sim/: no clock and no dice. Every function answers exactly as the game did
 * before round 11 without the toggle (1, false, 0, or nothing done), so battles without it replay as
 * before.
 */
import { payRepairParts } from './chains';
import { armourCommandOn } from './fortify';
import { dist, distToBuilding } from './grid';
import {
  AMBUSH_RANGE,
  AMBUSH_TICKS,
  APC_BAIL_HP,
  ARC_FRONT,
  ARC_FRONT_COS,
  ARC_KINDS,
  ARC_REAR,
  ARC_REAR_COS,
  BREAKTHROUGH_DAMAGE,
  BREAKTHROUGH_SPEED,
  DETECTOR_RANGE,
  FIXED_GUN_COS,
  HEAVY_WORKS_KINDS,
  HULL_TURN,
  HULLDOWN_TAKEN,
  HULLDOWN_TICKS,
  MINE_CAP,
  MINE_CLEAR_RANGE,
  MINE_CLEAR_TICKS,
  MINE_LOAD,
  MINE_RESTOCK_RANGE,
  MINE_SEEN_PIONEER,
  MINE_TRIGGER,
  REVERSE_RANGE,
  REVERSE_TICKS,
  SKIRTS_TAKEN,
  SMOKE_SEEN,
  STEALTH_REVEAL_TICKS,
  UNITS,
  VEHICLE_STILL_MAX,
  WORKS_MEND_HP,
  WORKS_MEND_RANGE,
  WORKS_MEND_TICKS,
  WRECK_ENEMY_SHARE,
  WRECK_MIN_COST,
  WRECK_OWN_SHARE,
  WRECK_RANGE,
  WRECK_RECOVER_TICKS,
  WRECK_TICKS,
  canHide,
  type BuildingKind,
  type Owner,
  type UnitKind,
} from './rules';
import { isAlly, isEnemy } from './sides';
import type { GameState, Mine, Projectile, Unit, Wreck } from './types';

export { armourCommandOn } from './fortify';

const has = (s: GameState, owner: Owner, id: string): boolean => {
  const ups = s.players[owner]?.upgrades;
  return !!ups && ups.length > 0 && (ups as string[]).includes(id);
};

/** True for a ground vehicle (never an aircraft or a ship). */
export const isVehicle = (u: Unit): boolean => UNITS[u.kind]?.category === 'vehicle';

/** With Armour Command, true for a kind built only at an Armour Works (HEAVY_WORKS_KINDS). False without it. */
export const worksOnly = (s: GameState, kind: BuildingKind | UnitKind): boolean =>
  !!s.setup?.armourCommand && (HEAVY_WORKS_KINDS as readonly string[]).includes(kind) && armourCommandOn(s);

// ---- Facing armour ------------------------------------------------------------------------------

export type Arc = 'front' | 'side' | 'rear';

/** Which arc of this unit's hull a shot from (x, y) strikes. */
export function arcOf(u: Unit, x: number, y: number): Arc {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) return 'front';
  const c = (u.fx * dx + u.fy * dy) / d;
  return c >= ARC_FRONT_COS ? 'front' : c <= ARC_REAR_COS ? 'rear' : 'side';
}

/** The units step: a ground vehicle counts its stillness (a step clears it, tick.ts stepAlong). */
export function countVehicleStill(u: Unit): void {
  u.settled = Math.min(VEHICLE_STILL_MAX, (u.settled ?? 0) + 1);
}

/** True for a vehicle hull-down: its side has the Hull-down doctrine and it has stood still HULLDOWN_TICKS. */
export const hullDown = (s: GameState, u: Unit): boolean =>
  (u.settled ?? 0) >= HULLDOWN_TICKS && isVehicle(u) && !UNITS[u.kind].dismount && has(s, u.owner, 'hulldown') && armourCommandOn(s);

/**
 * What this vehicle takes from this hit: the arc it strikes, Hull-down in front, Side skirts on the
 * side and rear, and the shooter's Breakthrough on the side and rear. 1 for anything else: splash,
 * indirect fire, flame, a target that is not a ground vehicle, or a battle without Armour Command.
 */
export function armourTakenMul(s: GameState, u: Unit, p: Projectile): number {
  if (p.splash > 0 || !ARC_KINDS.includes(p.weapon) || !isVehicle(u) || !armourCommandOn(s)) return 1;
  const arc = arcOf(u, p.fromX, p.fromY);
  if (arc === 'front') return hullDown(s, u) ? ARC_FRONT * HULLDOWN_TAKEN : ARC_FRONT;
  let m = arc === 'rear' ? ARC_REAR : 1;
  if (u.modules && u.modules.includes('skirts')) m *= SKIRTS_TAKEN;
  if (p.shooter && has(s, p.owner, 'breakthrough')) {
    const from = s.units.find(v => v.id === p.shooter);
    if (from && isVehicle(from)) m *= BREAKTHROUGH_DAMAGE;
  }
  return m;
}

// ---- The reverse ---------------------------------------------------------------------------------

/**
 * After a hit (tick.ts hurt): an armed ground vehicle struck by direct fire remembers where it came
 * from for REVERSE_TICKS. Splash, indirect fire, flame and mines leave no memory, as they read no arc.
 */
export function noteThreat(s: GameState, u: Unit, p: Projectile): void {
  if (p.splash > 0 || !ARC_KINDS.includes(p.weapon) || !isVehicle(u) || !UNITS[u.kind].weapon || !armourCommandOn(s)) return;
  u.threat = [p.fromX, p.fromY, s.tick + REVERSE_TICKS];
}

/**
 * The reverse (tick.ts stepAlong, a step of (dx, dy), d long): true when this vehicle, on a move order,
 * steps away from a threat it remembers (within the rear arc's angle of straight away) and is within
 * REVERSE_RANGE of it. It then backs off with its front held to the threat, at REVERSE_SPEED. A lapsed
 * memory is dropped here. Only units carrying `threat` come here, and only Armour Command sets it.
 */
export function backingOff(s: GameState, u: Unit, dx: number, dy: number, d: number): boolean {
  const t = u.threat!;
  if (t[2] <= s.tick) {
    delete u.threat;
    return false;
  }
  if (u.order.type !== 'move' || d < 0.0001) return false;
  const tx = t[0] - u.x;
  const ty = t[1] - u.y;
  const td = Math.sqrt(tx * tx + ty * ty);
  if (td < 0.0001 || td > REVERSE_RANGE) return false;
  return (dx * tx + dy * ty) / (d * td) <= ARC_REAR_COS;
}

const TURN_COS = Math.cos(HULL_TURN);
const TURN_SIN = Math.sin(HULL_TURN);

/** Turns this vehicle's hull toward (x, y) by at most HULL_TURN radians. */
export function turnHull(u: Unit, x: number, y: number): void {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) return;
  const wx = dx / d;
  const wy = dy / d;
  const c = u.fx * wx + u.fy * wy;
  if (c >= TURN_COS) {
    u.fx = wx;
    u.fy = wy;
    return;
  }
  // Turn the short way round: the sign of the cross product says which.
  const sn = u.fx * wy - u.fy * wx >= 0 ? TURN_SIN : -TURN_SIN;
  const fx = u.fx * TURN_COS - u.fy * sn;
  const fy = u.fx * sn + u.fy * TURN_COS;
  const n = Math.sqrt(fx * fx + fy * fy) || 1;
  u.fx = fx / n;
  u.fy = fy / n;
}

/** The Tank Destroyer's fixed gun: true when (x, y) lies within FIXED_GUN_COS of its hull. */
export function gunOnTarget(u: Unit, x: number, y: number): boolean {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) return true;
  return (u.fx * dx + u.fy * dy) / d >= FIXED_GUN_COS;
}

/** Breakthrough: a vehicle of a side with it moves BREAKTHROUGH_SPEED on an attack-move. 1 otherwise. */
export const breakthroughSpeed = (s: GameState, u: Unit): number =>
  u.order.type === 'attackMove' && isVehicle(u) && has(s, u.owner, 'breakthrough') && armourCommandOn(s) ? BREAKTHROUGH_SPEED : 1;

// ---- Ambush and smoke ---------------------------------------------------------------------------

/** The Tank Destroyer's ambush: still AMBUSH_TICKS and quiet for STEALTH_REVEAL_TICKS. False for every other kind. */
export function ambushHidden(s: GameState, u: Unit): boolean {
  if (!UNITS[u.kind].ambush || (u.settled ?? 0) < AMBUSH_TICKS || !armourCommandOn(s)) return false;
  return u.lastShot === undefined || s.tick - u.lastShot > STEALTH_REVEAL_TICKS;
}

/** True when (x, y) lies inside a Smoke screen. False without one. */
export function smokeAt(s: GameState, x: number, y: number): boolean {
  if (!s.smokes || !s.smokes.length) return false;
  for (const m of s.smokes) if (s.tick < m[3] && Math.abs(m[0] - x) <= m[2] && Math.abs(m[1] - y) <= m[2] && dist(m[0], m[1], x, y) <= m[2]) return true;
  return false;
}

/**
 * The range within which an enemy sees this unit for Armour Command's reasons (an ambush, or smoke),
 * or 0 when they give it no cover. stealthSeen (sites.ts) takes the smaller of this and the kind's own.
 */
export function armourHideRange(s: GameState, u: Unit): number {
  if (!armourCommandOn(s)) return 0;
  let r = ambushHidden(s, u) ? AMBUSH_RANGE : 0;
  if (s.smokes && UNITS[u.kind].category !== 'air' && smokeAt(s, u.x, u.y)) r = r ? Math.min(r, SMOKE_SEEN) : SMOKE_SEEN;
  return r;
}

/**
 * True for a unit enemies may lose sight of: a kind that hides (canHide), or anything on the ground
 * inside a Smoke screen. The targeting checks ask seenBy only for these. Without smoke, canHide alone.
 */
export const veiled = (s: GameState, u: Unit): boolean =>
  canHide(u.kind) || (s.smokes !== undefined && s.smokes.length > 0 && UNITS[u.kind].category !== 'air' && smokeAt(s, u.x, u.y));

// ---- Mines --------------------------------------------------------------------------------------

/** Mines this Pioneer carries (absent: a full load). 0 for anything that lays none. */
export const minesLeft = (u: Unit): number => (UNITS[u.kind].minelayer ? (u.mines ?? MINE_LOAD) : 0);

/** Whether side `by` sees this mine: its own side's and allies' always; an enemy's only with a detector or a Pioneer close by. */
export function mineSeen(s: GameState, m: Mine, by: Owner): boolean {
  if (isAlly(s, m.owner, by)) return true;
  for (const e of s.units) {
    if (e.hp <= 0 || !isAlly(s, e.owner, by)) continue;
    const spec = UNITS[e.kind];
    const r = spec.detector ? DETECTOR_RANGE : spec.minelayer ? MINE_SEEN_PIONEER : 0;
    if (r && Math.abs(e.x - m.x) <= r && Math.abs(e.y - m.y) <= r && dist(e.x, e.y, m.x, m.y) <= r) return true;
  }
  return false;
}

/** Why these units cannot lay a mine now, or null if one of them can. */
export function layMineProblem(s: GameState, owner: Owner, ids: number[]): string | null {
  if (!armourCommandOn(s)) return 'Not in this battle';
  if (!Array.isArray(ids)) return 'Choose a Pioneer';
  const layers = s.units.filter(u => ids.includes(u.id) && u.owner === owner && u.hp > 0 && UNITS[u.kind].minelayer);
  if (!layers.length) return 'Choose a Pioneer';
  if (!layers.some(u => minesLeft(u) > 0)) return 'No mines left: restock at an Armour Works or Repair Bay';
  const laid = (s.mines ?? []).filter(m => m.owner === owner).length;
  if (laid >= MINE_CAP) return `${MINE_CAP} mines are already down`;
  if (!layers.some(u => minesLeft(u) > 0 && !mineOnTile(s, u.x, u.y))) return 'A mine is already there';
  return null;
}

const mineOnTile = (s: GameState, x: number, y: number): boolean =>
  !!s.mines && s.mines.some(m => Math.floor(m.x) === Math.floor(x) && Math.floor(m.y) === Math.floor(y));

/** Each of these Pioneers with a mine lays one on its tile, up to MINE_CAP on the ground for the side. */
export function doLayMine(s: GameState, owner: Owner, ids: number[]): void {
  for (const u of s.units) {
    if (!ids.includes(u.id) || u.owner !== owner || u.hp <= 0 || !UNITS[u.kind].minelayer || minesLeft(u) <= 0) continue;
    if ((s.mines ?? []).filter(m => m.owner === owner).length >= MINE_CAP) break;
    if (mineOnTile(s, u.x, u.y)) continue;
    s.mines = [...(s.mines ?? []), { id: s.nextId++, owner, x: Math.floor(u.x) + 0.5, y: Math.floor(u.y) + 0.5 }];
    u.mines = minesLeft(u) - 1;
  }
}

// ---- The step -----------------------------------------------------------------------------------

export interface ArmourHooks {
  /** A mine has gone off under this vehicle: the tick deals the damage (tick.ts hurt). */
  boom: (s: GameState, u: Unit, m: Mine) => void;
  log: (s: GameState, text: string, tone: 'good' | 'bad' | 'info') => void;
}

/**
 * One tick of Armour Command, after the units have moved and fired: mines go off and are cleared,
 * wrecks are recovered and rust away, the Armour Works mend and restock, smoke thins. A no-op without it.
 */
export function armourStep(s: GameState, hooks: ArmourHooks): void {
  if (!armourCommandOn(s)) return;
  if (s.mines) minesStep(s, hooks);
  if (s.wrecks) wrecksStep(s, hooks);
  if (s.tick % WORKS_MEND_TICKS === 0) worksStep(s);
  if (s.smokes) {
    const left = s.smokes.filter(m => s.tick < m[3]);
    if (left.length !== s.smokes.length) {
      if (left.length) s.smokes = left;
      else delete s.smokes;
    }
  }
}

function minesStep(s: GameState, hooks: ArmourHooks): void {
  const gone = new Set<number>();
  for (const m of s.mines!) {
    // Set off by the first enemy ground vehicle within MINE_TRIGGER (in the units' order). Never by a
    // Pioneer, which finds them by probing: it has to stand on one to clear it.
    for (const u of s.units) {
      if (u.hp <= 0 || !isVehicle(u) || UNITS[u.kind].minelayer || !isEnemy(s, m.owner, u.owner)) continue;
      if (Math.abs(u.x - m.x) > MINE_TRIGGER || Math.abs(u.y - m.y) > MINE_TRIGGER || dist(u.x, u.y, m.x, m.y) > MINE_TRIGGER) continue;
      hooks.boom(s, u, m);
      gone.add(m.id);
      s.effects.push({ id: s.nextId++, kind: 'boom', x: m.x, y: m.y, at: s.tick, size: 1, weapon: 'mine' });
      if (u.owner === 0) hooks.log(s, 'A vehicle struck a mine.', 'bad');
      else if (m.owner === 0) hooks.log(s, 'An enemy vehicle struck one of our mines.', 'good');
      break;
    }
    if (gone.has(m.id)) continue;
    // Cleared by an enemy Pioneer that sees it and stands within MINE_CLEAR_RANGE.
    const p = s.units.find(u => u.hp > 0 && UNITS[u.kind].minelayer && isEnemy(s, m.owner, u.owner) && dist(u.x, u.y, m.x, m.y) <= MINE_CLEAR_RANGE);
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
    if (m.clear >= MINE_CLEAR_TICKS) {
      gone.add(m.id);
      if (p.owner === 0) hooks.log(s, 'Enemy mine cleared.', 'good');
    }
  }
  if (gone.size) {
    const left = s.mines!.filter(m => !gone.has(m.id));
    if (left.length) s.mines = left;
    else delete s.mines;
  }
}

/** A vehicle destroyed: one that cost WRECK_MIN_COST or more leaves a wreck (removeDead, tick.ts). */
export function noteWreck(s: GameState, u: Unit): void {
  if (!isVehicle(u) || UNITS[u.kind].cost < WRECK_MIN_COST || u.deserted || !armourCommandOn(s)) return;
  s.wrecks = [...(s.wrecks ?? []), { id: s.nextId++, kind: u.kind, owner: u.owner, x: u.x, y: u.y, until: s.tick + WRECK_TICKS }];
}

function wrecksStep(s: GameState, hooks: ArmourHooks): void {
  const gone = new Set<number>();
  for (const w of s.wrecks!) {
    if (s.tick >= w.until) {
      gone.add(w.id);
      continue;
    }
    // Worked by the first Pioneer within WRECK_RANGE (in the units' order); progress is that side's.
    const p = s.units.find(u => u.hp > 0 && UNITS[u.kind].minelayer && Math.abs(u.x - w.x) <= WRECK_RANGE && Math.abs(u.y - w.y) <= WRECK_RANGE && dist(u.x, u.y, w.x, w.y) <= WRECK_RANGE);
    if (!p) continue;
    if (w.by !== p.owner) {
      w.by = p.owner;
      w.work = 0;
    }
    w.work = (w.work ?? 0) + 1;
    if (w.work >= WRECK_RECOVER_TICKS) {
      gone.add(w.id);
      const own = isAlly(s, p.owner, w.owner);
      const pay = Math.round(UNITS[w.kind].cost * (own ? WRECK_OWN_SHARE : WRECK_ENEMY_SHARE));
      s.players[p.owner].credits += pay;
      if (p.owner === 0) hooks.log(s, `Wreck recovered: ${pay} credits.`, 'good');
    }
  }
  if (gone.size) {
    const left = s.wrecks!.filter(w => !gone.has(w.id));
    if (left.length) s.wrecks = left;
    else delete s.wrecks;
  }
}

/** The Armour Works mend own vehicles beside them; Pioneers beside a Works or a Repair Bay restock. */
function worksStep(s: GameState): void {
  let any = false;
  for (const b of s.buildings) if (b.hp > 0 && (b.kind === 'armourworks' || b.kind === 'repairbay')) any = true;
  if (!any) return;
  for (const b of s.buildings) {
    if (b.hp <= 0 || (b.kind !== 'armourworks' && b.kind !== 'repairbay')) continue;
    for (const u of s.units) {
      if (u.hp <= 0 || u.owner !== b.owner || !isVehicle(u)) continue;
      const d = distToBuilding(u.x, u.y, b);
      if (b.kind === 'armourworks' && d <= WORKS_MEND_RANGE) {
        const max = u.maxHp ?? UNITS[u.kind].hp;
        // Production chains: the mend is paid in parts; none in store, no mend (chains.ts).
        if (u.hp < max && payRepairParts(s, u, Math.min(WORKS_MEND_HP, max - u.hp), max)) u.hp = Math.min(max, u.hp + WORKS_MEND_HP);
      }
      if (UNITS[u.kind].minelayer && u.mines !== undefined && d <= MINE_RESTOCK_RANGE) delete u.mines;
    }
  }
}

// ---- The APC ------------------------------------------------------------------------------------

/** The share of its health each passenger keeps bailing out of a destroyed APC. */
export const bailHp = (hp: number): number => Math.max(1, Math.round(hp * APC_BAIL_HP));

// ---- Saves --------------------------------------------------------------------------------------

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const sideOk = (s: GameState, v: unknown): v is Owner => Number.isInteger(v) && (v as number) >= 0 && (v as number) < s.players.length;

/**
 * A save's Armour Command fields on the copy migrateState builds. Without the toggle its kinds, the
 * Works, their queue items, the Smoke screen, Side skirts, mines, wrecks, smoke and vehicles'
 * stillness are dropped. With it each is kept only when well formed.
 */
export function migrateArmour(s: GameState, newKinds: readonly string[]): void {
  const on = armourCommandOn(s);
  if (!on) {
    s.units = s.units.filter(u => !newKinds.includes(u.kind));
    s.buildings = s.buildings.filter(b => !newKinds.includes(b.kind));
    if (s.powers) for (const p of s.powers) if (p && 'smoke' in p) delete p.smoke;
    for (const p of s.players) {
      if (p?.queues && typeof p.queues === 'object')
        for (const cat of Object.keys(p.queues) as (keyof typeof p.queues)[])
          if (Array.isArray(p.queues[cat])) p.queues[cat] = p.queues[cat].map(it => (it && Array.isArray(it.modules) && it.modules.includes('skirts') ? stripSkirts(it) : it)).filter(it => !it || !newKinds.includes(it.kind));
      if (p?.loadouts && typeof p.loadouts === 'object')
        for (const k of Object.keys(p.loadouts) as UnitKind[]) {
          const l = p.loadouts[k];
          if (Array.isArray(l) && l.includes('skirts')) p.loadouts[k] = l.filter(m => m !== 'skirts');
        }
    }
    delete s.mines;
    delete s.wrecks;
    delete s.smokes;
  } else {
    if (s.mines !== undefined) {
      const list = Array.isArray(s.mines)
        ? s.mines.filter(m => m && typeof m === 'object' && Number.isInteger(m.id) && sideOk(s, m.owner) && finite(m.x) && finite(m.y) && m.x >= 0 && m.y >= 0 && m.x < s.mapW && m.y < s.mapH)
            .map((m): Mine => (finite(m.clear) && m.clear >= 0 && m.clear < MINE_CLEAR_TICKS && sideOk(s, m.by) ? { id: m.id, owner: m.owner, x: m.x, y: m.y, clear: Math.round(m.clear), by: m.by } : { id: m.id, owner: m.owner, x: m.x, y: m.y }))
        : [];
      if (list.length) s.mines = list;
      else delete s.mines;
    }
    if (s.wrecks !== undefined) {
      const list = Array.isArray(s.wrecks)
        ? s.wrecks.filter(w => w && typeof w === 'object' && Number.isInteger(w.id) && typeof w.kind === 'string' && UNITS[w.kind as UnitKind]?.category === 'vehicle' && sideOk(s, w.owner) && finite(w.x) && finite(w.y) && finite(w.until) && w.until > s.tick)
            .map((w): Wreck => {
              const base: Wreck = { id: w.id, kind: w.kind, owner: w.owner, x: w.x, y: w.y, until: Math.min(Math.round(w.until), s.tick + WRECK_TICKS) };
              return finite(w.work) && w.work >= 0 && w.work < WRECK_RECOVER_TICKS && sideOk(s, w.by) ? { ...base, work: Math.round(w.work), by: w.by } : base;
            })
        : [];
      if (list.length) s.wrecks = list;
      else delete s.wrecks;
    }
    if (s.smokes !== undefined) {
      const list = Array.isArray(s.smokes)
        ? s.smokes.filter(m => Array.isArray(m) && m.length === 5 && m.every(finite) && m[2] > 0 && m[2] <= 6 && m[3] > s.tick && sideOk(s, m[4])).map(m => m.slice() as [number, number, number, number, number])
        : [];
      if (list.length) s.smokes = list;
      else delete s.smokes;
    }
  }
  for (const u of s.units) {
    const spec = UNITS[u.kind];
    if (!spec) continue;
    // A Pioneer's mines: a whole number from 0 to MINE_LOAD (absent: a full load).
    if (u.mines !== undefined && !(on && spec.minelayer && Number.isInteger(u.mines) && u.mines >= 0 && u.mines < MINE_LOAD)) delete u.mines;
    // A ground vehicle's stillness (Mechanised Infantry keeps high tiers' own).
    if (spec.category === 'vehicle' && !spec.dismount && u.settled !== undefined) {
      const v = u.settled as unknown;
      if (on && finite(v) && v >= 0) u.settled = Math.min(VEHICLE_STILL_MAX, Math.round(v));
      else delete u.settled;
    }
    // A vehicle's memory of its last direct-fire hit: [x, y, until], lapsing within REVERSE_TICKS.
    // A lapsed memory is kept: the battle drops it at the vehicle's next step (backingOff), and a unit
    // standing still carries it until then, so dropping it here made a save differ from its battle.
    if (u.threat !== undefined) {
      const t = u.threat as unknown;
      if (on && spec.category === 'vehicle' && spec.weapon && Array.isArray(t) && t.length === 3 && t.every(finite) && t[2] <= s.tick + REVERSE_TICKS)
        u.threat = [t[0], t[1], t[2]];
      else delete u.threat;
    }
    // Side skirts only with the toggle (MODULES.skirts is unlocked only by its line).
    if (!on && u.modules && u.modules.includes('skirts')) {
      const mods = u.modules.filter(m => m !== 'skirts');
      if (mods.length) u.modules = mods;
      else delete u.modules;
    }
    // An APC's passengers: infantry that may ride, up to its room.
    if (spec.category === 'vehicle' && spec.carries && u.carried !== undefined) {
      const ok = Array.isArray(u.carried)
        ? u.carried.filter(r => r && typeof r === 'object' && UNITS[r.kind]?.category === 'infantry' && !UNITS[r.kind].hero && r.kind !== 'general' && finite(r.hp) && r.hp > 0 && Number.isInteger(r.id)).slice(0, spec.carries)
        : [];
      if (ok.length) u.carried = ok.map(r => ({ ...r, order: { type: 'idle' }, path: [], queue: [], engage: 0 }));
      else delete u.carried;
      if (u.drop !== undefined && (u.drop !== true || !u.carried)) delete u.drop;
    }
  }
}

function stripSkirts<T extends { modules?: unknown }>(it: T): T {
  const mods = (it.modules as string[]).filter(m => m !== 'skirts');
  const out = { ...it } as T & { modules?: string[] };
  if (mods.length) out.modules = mods;
  else delete out.modules;
  return out as T;
}
