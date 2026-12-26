/**
 * The doctrine Generals' signature powers (fireline-heroes-design.md §5, D1), behind
 * `setup.generalCommand`. A side fighting under a doctrine General (players[o].general) holds that
 * General's power (DOCTRINE_POWER) as a support power on the power bar, first ready after
 * DOCTRINE_FIRST_CHARGE and charging at DOCTRINE_DOWN_RATE while its field General is down.
 *
 * - Hale, Last Stand: for LAST_STAND_TICKS the side's units and structures on its own ground (within
 *   DOCTRINE_GROUND_RANGE of one of its structures) take LAST_STAND_TAKEN of the damage (tick.ts hurt).
 * - Voss, Iron Column: for IRON_COLUMN_TICKS the side's vehicles move IRON_COLUMN_SPEED times as fast
 *   (tick.ts, the vehicle speed of the tick) and mend as they go.
 * - Kade, Feint: FEINT_PHANTOMS phantom tanks (`s.phantoms`) march on the point along a path found
 *   once. They are not units: nothing fires at them, nothing counts them (victory, the review, the
 *   history and the armies never see them), and they fade on contact, at the point or after
 *   PHANTOM_TICKS. Near an enemy's structures they set off its alert (the hurt mark its commander and
 *   the screen read), unless an enemy Spy or working Intelligence Centre has them in reach: the same
 *   rule that unmasks a Spy (spies.ts spottedBy), and the one that sees through a Decoy's disguise.
 * - Ilse, Radar Jamming: the side owning the structure nearest the point has its radar and recon dark
 *   for JAMMING_TICKS, and its anti-air within the power's radius of the point reloads JAMMING_RELOAD
 *   times slower; a working Intelligence Centre halves both (JAMMING_INTEL_SHARE).
 *
 * Effects in force live in `s.doctrineFx`, phantoms in `s.phantoms`; both absent unless a power was
 * called, so a battle without the toggle never carries either and replays exactly as before.
 * Pure: no Math.random, no clock.
 */
import { buildingCentre, dist, distToBuilding, findPath, nearestPassable, occupancy, tileAt } from './grid';
import { baseCentre } from './mission';
import {
  DOCTRINE_DOWN_RATE,
  DOCTRINE_FIRST_CHARGE,
  DOCTRINE_GROUND_RANGE,
  DOCTRINE_POWER,
  DOCTRINE_POWERS,
  FEINT_SPAWN_DISTANCE,
  GENERAL_IDS,
  GENERALS,
  IRON_COLUMN_REPAIR_TICKS,
  IRON_COLUMN_SPEED,
  JAMMING_INTEL_SHARE,
  JAMMING_RELOAD,
  LAST_STAND_TAKEN,
  MORTAR_MEND,
  MORTAR_MEND_TICKS,
  PHANTOM_FADE_RANGE,
  POWERS,
  UNITS,
  hitsAir,
  AIRLIFT_GATHER,
  AMBUSH_DAMAGE,
  AMBUSH_SLOW,
  INDUSTRY_EXEMPT,
  type GeneralId,
  type Owner,
  type SupportPower,
} from './rules';
import { isAlly, isEnemy, sidesOf } from './sides';
import { spottedBy } from './spies';
import { buildingSpecOf, unitSpecOf } from './specs';
import { alarmTo, isStructure, maxHpOf, tell } from './state';
import { workingIntel } from './structures';
import { structureMaxHp } from './fortify';
import { airliftGap, airliftUnits, ambushRadius, ambushTicks } from './doctrineTalents';
import { exploredOf } from './state';
import { feintPhantoms, generalOpenings, ironColumnRepair, ironColumnTicks, jammingRadius, jammingTicks, lastStandTicks, migrateTalents, mortarMends, phantomAlertRange, phantomTicks, talentStep } from './doctrineTalents';
import { refreshDoctrinePerks } from './generals';
import { migratePlans, planRead, planStep } from './rivals';
import type { Building, GameState, Unit } from './types';

/** A signature power's effect in force. */
export interface DoctrineFx {
  kind: 'laststand' | 'ironcolumn' | 'jamming' | /* heroes:D6 */ 'ambush';
  /** The side that called it. */
  owner: Owner;
  until: number;
  /** Radar Jamming: the side jammed, the point and radius, and how many times slower its anti-air reloads there. */
  target?: Owner;
  x?: number;
  y?: number;
  r?: number;
  reload?: number;
  /** heroes:D6, the Ambush: a bit per enemy side that has seen it (its Spy or Intelligence Centre in reach of the point); those are not slowed. */
  known?: number;
}

/** One of the Feint's phantom tanks: a position, a heading and a path of tile waypoints walked in order. */
export interface Phantom {
  id: number;
  owner: Owner;
  x: number;
  y: number;
  fx: number;
  fy: number;
  /** Waypoints as tile indices (findPath's); never edited in place. */
  path: number[];
  /** The waypoint it is walking to. */
  at: number;
  until: number;
  /** heroes:D4. A bit per side that read the Feint in intercepted orders: that side sees through it. Absent: none. */
  named?: number;
}

const POWER_SET = new Set<SupportPower>(DOCTRINE_POWERS);
export const isDoctrinePower = (p: SupportPower): boolean => POWER_SET.has(p);

/** The doctrine Generals' command is in this battle: a skirmish set up with it (never a mission or a planet battle). */
export const doctrineOn = (s: GameState): boolean => !s.mission && !s.planet && s.setup?.generalCommand === true;

const isGeneralId = (g: unknown): g is GeneralId => typeof g === 'string' && (GENERAL_IDS as string[]).includes(g);

/** This side's signature power, or null (no doctrine, or the command off). */
export function signatureOf(s: GameState, owner: Owner): SupportPower | null {
  const g = s.players[owner]?.general;
  return doctrineOn(s) && isGeneralId(g) ? DOCTRINE_POWER[g] : null;
}

/** The General who owns this signature power. */
export const generalOfPower = (p: SupportPower): GeneralId | null => GENERAL_IDS.find(g => DOCTRINE_POWER[g] === p) ?? null;

/** At createInitialState, after the doctrines: each side's signature power, first ready after DOCTRINE_FIRST_CHARGE. */
export function grantDoctrinePowers(s: GameState): void {
  if (!doctrineOn(s)) return;
  // heroes:D3. Each computer General's opening line (doctrineTalents.ts).
  generalOpenings(s);
  if (!s.powers) return;
  for (const o of sidesOf(s)) {
    const p = signatureOf(s, o);
    if (p) s.powers[o] = { ...s.powers[o], [p]: DOCTRINE_FIRST_CHARGE };
  }
}

const has = (s: GameState, kind: DoctrineFx['kind'], owner: Owner): DoctrineFx | undefined =>
  s.doctrineFx?.find(e => e.kind === kind && e.owner === owner && e.until > s.tick);

/** Ticks left on a Last Stand / Iron Column this side called; 0 when none is in force. */
export const doctrineLeft = (s: GameState, kind: 'laststand' | 'ironcolumn', owner: Owner): number => Math.max(0, (has(s, kind, owner)?.until ?? s.tick) - s.tick);

/** Ticks this side's radar stays jammed; 0 when it is not. */
export function radarJammed(s: GameState, owner: Owner): number {
  let left = 0;
  if (s.doctrineFx) for (const e of s.doctrineFx) if (e.kind === 'jamming' && e.target === owner && e.until > s.tick) left = Math.max(left, e.until - s.tick);
  return left;
}

// ---- heroes:D6. Reyes's Ambush and Marlow's Airlift -----------------------------------------------

/** The Ambush's share of a shot from this unit: AMBUSH_DAMAGE for its side's infantry inside one of its side's ambushes, else exactly 1. */
export function ambushDamageMul(s: GameState, u: Unit): number {
  if (!s.doctrineFx || UNITS[u.kind].category !== 'infantry') return 1;
  for (const e of s.doctrineFx) if (e.kind === 'ambush' && e.owner === u.owner && e.until > s.tick && dist(u.x, u.y, e.x!, e.y!) <= e.r!) return AMBUSH_DAMAGE;
  return 1;
}

/** The Ambush's share of this unit's speed: AMBUSH_SLOW for an enemy ground unit inside an ambush its side has not seen, else exactly 1. */
export function ambushSpeedMul(s: GameState, u: Unit): number {
  if (!s.doctrineFx) return 1;
  for (const e of s.doctrineFx) {
    if (e.kind !== 'ambush' || e.until <= s.tick || !isEnemy(s, e.owner, u.owner) || ((e.known ?? 0) & (1 << u.owner)) !== 0) continue;
    if (dist(u.x, u.y, e.x!, e.y!) <= e.r!) return AMBUSH_SLOW;
  }
  return 1;
}

/** Whether side `viewer` knows of this ambush: its own team's, or one its Spy or Intelligence Centre has seen. */
export const ambushKnown = (s: GameState, e: DoctrineFx, viewer: Owner): boolean => isAlly(s, e.owner, viewer) || ((e.known ?? 0) & (1 << viewer)) !== 0;

/** The enemy sides whose Spy or working Intelligence Centre has this point in reach (the rule that unmasks a Spy). */
function seersOf(s: GameState, owner: Owner, x: number, y: number): number {
  let bits = 0;
  for (const o of sidesOf(s)) if (isEnemy(s, owner, o) && spottedBy(s, { x, y } as Unit, o)) bits |= 1 << o;
  return bits;
}

/** The troops an Airlift would fly: the side's ground fighters within AIRLIFT_GATHER of its base's middle, nearest first (never haulers, trucks, the General, a hero or a Spy), at most airliftUnits. */
export function airliftTroops(s: GameState, owner: Owner): Unit[] {
  const home = baseCentre(s, owner);
  const r = AIRLIFT_GATHER;
  const list = s.units.filter(u => {
    if (u.owner !== owner || u.hp <= 0 || u.hero || u.kind === 'general' || u.kind === 'spy' || u.posted !== undefined || u.order.type === 'harvest') return false;
    const spec = UNITS[u.kind];
    if ((spec.category !== 'infantry' && spec.category !== 'vehicle') || !spec.weapon || spec.deploysTo || INDUSTRY_EXEMPT.includes(u.kind)) return false;
    return dist(u.x, u.y, home.x, home.y) <= r;
  });
  list.sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y) || a.id - b.id);
  return list.slice(0, airliftUnits(s, owner));
}

/** On this side's own ground: within DOCTRINE_GROUND_RANGE of one of its standing structures (walls do not count). */
export function onOwnGround(s: GameState, owner: Owner, x: number, y: number): boolean {
  for (const b of s.buildings) if (b.owner === owner && b.hp > 0 && isStructure(b) && distToBuilding(x, y, b) <= DOCTRINE_GROUND_RANGE) return true;
  return false;
}

/** Last Stand's share of a hit on this unit (or, with none, a structure of `owner`): LAST_STAND_TAKEN on its side's own ground while it holds, else 1. */
export function doctrineTakenMul(s: GameState, owner: Owner, unit: Unit | undefined): number {
  if (!s.doctrineFx || !has(s, 'laststand', owner)) return 1;
  return !unit || onOwnGround(s, owner, unit.x, unit.y) ? LAST_STAND_TAKEN : 1;
}

/** Iron Column's speed for this side's vehicles: IRON_COLUMN_SPEED while it lasts, else exactly 1. */
export const columnSpeedMul = (s: GameState, owner: Owner): number => (s.doctrineFx && has(s, 'ironcolumn', owner) ? IRON_COLUMN_SPEED : 1);

/** Whether side `viewer` sees through this phantom: an allied Spy or working Intelligence Centre has it in reach. */
export function phantomSeenThrough(s: GameState, ph: Phantom, viewer: Owner): boolean {
  if (isAlly(s, ph.owner, viewer)) return true;
  // heroes:D4. A Feint read in intercepted orders is known for one (rivals.ts).
  if (ph.named !== undefined && (ph.named & (1 << viewer)) !== 0) return true;
  return spottedBy(s, { x: ph.x, y: ph.y } as Unit, viewer);
}

/** The side Radar Jamming at this point would jam: the enemy with the structure nearest it, or null. */
export function jammingTarget(s: GameState, owner: Owner, x: number, y: number): Owner | null {
  let best: Owner | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (b.hp <= 0 || !isStructure(b) || !isEnemy(s, owner, b.owner)) continue;
    const d = distToBuilding(x, y, b);
    if (d < bestD) {
      bestD = d;
      best = b.owner;
    }
  }
  return best;
}

/** Where the Feint's phantoms appear: FEINT_SPAWN_DISTANCE short of the point on the line from the side's base, or the base if nearer. */
export function feintSpawn(s: GameState, owner: Owner, x: number, y: number): { x: number; y: number } {
  const home = baseCentre(s, owner);
  const d = dist(home.x, home.y, x, y);
  if (d <= FEINT_SPAWN_DISTANCE) return home;
  return { x: x + ((home.x - x) / d) * FEINT_SPAWN_DISTANCE, y: y + ((home.y - y) / d) * FEINT_SPAWN_DISTANCE };
}

/**
 * powerProblem's part for this module (called only with the command on): a signature power is held
 * only by its own General's side, and Radar Jamming needs an enemy structure to aim at. Recon sweeps
 * are refused while the side's radar is jammed. Null when nothing here objects.
 */
export function doctrinePowerProblem(s: GameState, owner: Owner, power: SupportPower, x: number, y: number): string | null {
  if (power === 'recon' && radarJammed(s, owner) > 0) return 'Our radar is jammed: no recon until it clears';
  if (!isDoctrinePower(power)) return null;
  if (signatureOf(s, owner) !== power) return `${POWERS[power].name} is not available`;
  if (power === 'jamming' && jammingTarget(s, owner, x, y) === null) return 'No enemy radar to jam';
  if (power === 'feint') {
    const occ = occupancy(s);
    const from = feintSpawn(s, owner, x, y);
    if (nearestPassable(s, occ, from.x, from.y, 6) < 0 || nearestPassable(s, occ, x, y, 6) < 0) return 'Choose open ground for the Feint';
  }
  // heroes:D6. The Airlift lands on open ground the side has scouted (the computer sees the whole map), clear of enemy structures.
  if (power === 'airlift') {
    if (!airliftTroops(s, owner).length) return 'No troops at home to fly';
    const seen = exploredOf(s, owner);
    if (seen !== null && seen[Math.floor(y) * s.mapW + Math.floor(x)] !== '1') return 'The Airlift needs ground you have scouted';
    if (nearestPassable(s, occupancy(s), x, y, 3) < 0) return 'Choose open ground for the Airlift';
    const gap = airliftGap(s, owner);
    if (s.buildings.some(b => b.hp > 0 && isEnemy(s, owner, b.owner) && isStructure(b) && distToBuilding(x, y, b) <= gap)) return 'Too close to enemy structures for the Airlift';
  }
  return null;
}

/** Everyone but `owner` hears `enemy`; `owner` hears `own`. */
function announce(s: GameState, owner: Owner, own: string, enemy: string | null, ally: string | null = null): void {
  tell(s, owner, own, 'good');
  for (const o of sidesOf(s)) {
    if (o === owner) continue;
    const m = isEnemy(s, owner, o) ? enemy : ally;
    if (m) tell(s, o, m, isEnemy(s, owner, o) ? 'bad' : 'info');
  }
}

const secs = (ticks: number): number => Math.round(ticks / 10);

/** doPower's part for the signature powers, on a cloned state; the cooldown is already set. */
export function doDoctrinePower(s: GameState, owner: Owner, power: SupportPower, x: number, y: number): void {
  const g = generalOfPower(power);
  if (!g) return;
  // heroes:D4. Whatever it was committed to, the plan is spent now (rivals.ts); a Feint keeps who read it.
  const read = planRead(s, owner, power);
  if (s.players[owner].sigPlan) delete s.players[owner].sigPlan;
  const name = GENERALS[g].name;
  if (power === 'laststand') {
    const ticks = lastStandTicks(s, owner);
    s.doctrineFx = [...live(s), { kind: 'laststand', owner, until: s.tick + ticks }];
    announce(
      s,
      owner,
      `${name}: Last Stand! Our units and structures on our own ground take ${Math.round((1 - LAST_STAND_TAKEN) * 100)}% less damage for ${secs(ticks)} seconds.`,
      `${name} has called a Last Stand: the enemy is much harder to kill on its own ground for ${secs(ticks)} seconds.`,
      `${name} has called a Last Stand.`,
    );
    return;
  }
  if (power === 'ironcolumn') {
    const ticks = ironColumnTicks(s, owner);
    s.doctrineFx = [...live(s), { kind: 'ironcolumn', owner, until: s.tick + ticks }];
    announce(
      s,
      owner,
      `${name}: Iron Column! Our vehicles move ${Math.round((IRON_COLUMN_SPEED - 1) * 100)}% faster and repair as they go for ${secs(ticks)} seconds.`,
      `${name} has sent the Iron Column forward: enemy armour is faster and mending itself.`,
      `${name} has sent the Iron Column forward.`,
    );
    return;
  }
  if (power === 'feint') {
    launchFeint(s, owner, x, y, read);
    // The enemy hears nothing: the phantoms' approach is the whole point.
    announce(s, owner, `${name}: the Feint is on. ${feintPhantoms(s, owner)} phantom tanks march on the point; an enemy Spy or Intelligence Centre will see through them.`, null, `${name} has sent a Feint.`);
    return;
  }
  // heroes:D6. Marlow's Airlift: the troops are flown in at once, each to the open ground nearest his place round the point.
  if (power === 'airlift') {
    const troops = airliftTroops(s, owner);
    const occ = occupancy(s);
    const taken = new Set<number>();
    let flown = 0;
    for (const u of troops) {
      let k = -1;
      for (let r = 0; r < 6 && k < 0; r++) {
        const c = nearestPassable(s, occ, x + ((flown % 3) - 1) * (1 + r), y + (Math.floor(flown / 3) - 1) * (1 + r), 4);
        if (c >= 0 && !taken.has(c)) k = c;
      }
      if (k < 0) continue;
      taken.add(k);
      if (u.squad !== undefined) delete u.squad;
      u.x = (k % s.mapW) + 0.5;
      u.y = Math.floor(k / s.mapW) + 0.5;
      u.order = { type: 'idle' };
      u.queue = [];
      u.engage = 0;
      flown++;
    }
    s.effects.push({ id: s.nextId++, kind: 'captured', x, y, at: s.tick, size: 0 });
    announce(
      s,
      owner,
      `${name}: Airlift! ${flown} of our troops have been flown in.`,
      `${name} has flown troops in behind the lines.`,
      `${name} has flown troops in.`,
    );
    return;
  }
  // heroes:D6. Reyes's Ambush: unseen; the enemy hears nothing.
  if (power === 'ambush') {
    const ticks = ambushTicks(s, owner);
    const r = ambushRadius(s, owner);
    const known = seersOf(s, owner, x, y);
    s.doctrineFx = [...live(s), { kind: 'ambush', owner, until: s.tick + ticks, x, y, r, ...(known ? { known } : {}) }];
    announce(s, owner, `${name}: the Ambush is laid. For ${secs(ticks)} seconds our infantry within ${r} tiles of the point hit ${Math.round((AMBUSH_DAMAGE - 1) * 100)}% harder and the enemy there is slowed.`, null, `${name} has laid an ambush.`);
    for (const o of sidesOf(s)) if (known & (1 << o)) tell(s, o, `Our eyes have found an enemy ambush. It is marked on the map.`, 'info');
    return;
  }
  if (power === 'jamming') {
    const target = jammingTarget(s, owner, x, y);
    if (target === null) return;
    const share = workingIntel(s, target).length > 0 ? JAMMING_INTEL_SHARE : 1;
    const ticks = Math.max(1, Math.round(jammingTicks(s, owner) * share));
    const reload = 1 + (JAMMING_RELOAD - 1) * share;
    s.doctrineFx = [...live(s), { kind: 'jamming', owner, target, until: s.tick + ticks, x, y, r: jammingRadius(s, owner), reload }];
    tell(s, owner, `${name}: Radar Jamming on ${s.players[target]?.name ?? 'the enemy'}. Their radar and recon are dark for ${secs(ticks)} seconds${share < 1 ? ' (their Intelligence Centre halves it)' : ''}.`, 'good');
    tell(s, target, `${name} is jamming our radar: radar and recon dark for ${secs(ticks)} seconds, and our anti-air near the jamming reloads slowly${share < 1 ? '. Our Intelligence Centre halves it' : ''}.`, 'bad');
    for (const o of sidesOf(s)) if (o !== owner && o !== target && isAlly(s, owner, o)) tell(s, o, `${name} is jamming the enemy's radar.`, 'info');
  }
}

/** The effects still in force (expired ones are dropped whenever the list is rebuilt). */
const live = (s: GameState): DoctrineFx[] => (s.doctrineFx ?? []).filter(e => e.until > s.tick);

/** The phantoms in two ranks of four across the line of march, each with its own path to its own place at the point. */
function launchFeint(s: GameState, owner: Owner, x: number, y: number, named = 0): void {
  const occ = occupancy(s);
  const from = feintSpawn(s, owner, x, y);
  const d = dist(from.x, from.y, x, y) || 1;
  // Along the march (ax, ay) and across it (px, py).
  const ax = (x - from.x) / d;
  const ay = (y - from.y) / d;
  const px = -ay;
  const py = ax;
  const out: Phantom[] = [];
  const taken = new Set<number>();
  const count = feintPhantoms(s, owner);
  const life = phantomTicks(s, owner);
  for (let i = 0; i < count; i++) {
    const across = (i % 4) - 1.5;
    const back = Math.floor(i / 4);
    const ox = px * across * 1.4 - ax * back * 1.6;
    const oy = py * across * 1.4 - ay * back * 1.6;
    let start = nearestPassable(s, occ, from.x + ox, from.y + oy, 6);
    if (start < 0) continue;
    // Never two on one tile: the next free one round it.
    for (let r = 1; taken.has(start) && r < 4; r++) {
      const sx = (start % s.mapW) + r;
      const alt = nearestPassable(s, occ, sx, Math.floor(start / s.mapW), 3);
      if (alt >= 0 && !taken.has(alt)) start = alt;
    }
    taken.add(start);
    const goal = nearestPassable(s, occ, x + ox, y + oy, 6);
    const path = goal >= 0 ? findPath(s, occ, start, goal) : [];
    out.push({
      id: s.nextId++,
      owner,
      x: (start % s.mapW) + 0.5,
      y: Math.floor(start / s.mapW) + 0.5,
      fx: ax,
      fy: ay,
      path,
      at: 0,
      until: s.tick + life,
      ...(named ? { named } : {}),
    });
  }
  if (out.length) s.phantoms = [...(s.phantoms ?? []), ...out];
}

/** The period of an add-back that makes a countdown take `mul` times as long (as quickRearm does the other way, generals.ts). */
const slowPeriod = (mul: number): number => Math.max(1, Math.round(1 / (1 - 1 / mul)));

/**
 * Once a tick, from step (tick.ts), after the units and structures have updated: the signature powers'
 * charge while a field General is down, Iron Column's repairs, Jamming's slowed anti-air, and the
 * phantoms' march. Called only with the command on.
 */
export function doctrineStep(s: GameState): void {
  // heroes:D2 and D3. Milestones, talents taken, and the computer's General's lines (doctrineTalents.ts).
  talentStep(s, refreshDoctrinePerks);
  // heroes:D4. Committed plans read by an Intelligence Centre, and stale ones given up (rivals.ts).
  planStep(s);
  // Charging at DOCTRINE_DOWN_RATE while the field General is down: one tick of the countdown given back every so often.
  if (s.powers) {
    const period = slowPeriod(1 / DOCTRINE_DOWN_RATE);
    for (const o of sidesOf(s)) {
      if (s.players[o].generalLostAt === undefined) continue;
      const p = signatureOf(s, o);
      const side = s.powers[o];
      if (p && side && (side[p] ?? 0) > 0 && s.tick % period === 0) side[p] = side[p]! + 1;
    }
  }
  if (s.doctrineFx) {
    if (s.doctrineFx.some(e => e.until <= s.tick)) {
      const kept = live(s);
      if (kept.length) s.doctrineFx = kept;
      else delete s.doctrineFx;
    }
    for (const e of s.doctrineFx ?? []) {
      if (e.kind === 'ironcolumn' && s.tick % IRON_COLUMN_REPAIR_TICKS === 0) {
        for (const u of s.units) {
          if (u.owner !== e.owner || u.hp <= 0 || UNITS[u.kind].category !== 'vehicle') continue;
          const max = maxHpOf(u);
          if (u.hp < max) u.hp = Math.min(max, u.hp + Math.max(1, Math.round(max * ironColumnRepair(s, e.owner))));
        }
      }
      // heroes:D2. Hale's Mortar and stone: the side's structures mend while its Last Stand holds.
      if (e.kind === 'laststand' && s.tick % MORTAR_MEND_TICKS === 0 && mortarMends(s, e.owner)) {
        for (const b of s.buildings) {
          if (b.owner !== e.owner || b.hp <= 0 || !isStructure(b)) continue;
          const max = structureMaxHp(s, b);
          if (b.hp < max) b.hp = Math.min(max, b.hp + Math.max(1, Math.round(max * MORTAR_MEND)));
        }
      }
      if (e.kind === 'jamming' && e.target !== undefined && e.reload !== undefined && e.reload > 1) jamAntiAir(s, e);

    }
  }
  // heroes:D6. An enemy Spy or Intelligence Centre that comes in reach of an ambush finds it (checked every
  // second). Effects are replaced whole, never edited in place (cloneState copies the list only).
  if (s.doctrineFx && s.tick % 10 === 0 && s.doctrineFx.some(e => e.kind === 'ambush')) {
    s.doctrineFx = s.doctrineFx.map(e => {
      if (e.kind !== 'ambush') return e;
      const now = seersOf(s, e.owner, e.x!, e.y!) & ~(e.known ?? 0);
      if (!now) return e;
      for (const o of sidesOf(s)) if (now & (1 << o)) tell(s, o, 'Our eyes have found an enemy ambush. It is marked on the map.', 'info');
      return { ...e, known: (e.known ?? 0) | now };
    });
  }
  if (s.phantoms) marchPhantoms(s);
}

/** Jamming: the target's anti-air near the point reloads `reload` times slower (a tick of its countdown given back every so often). */
function jamAntiAir(s: GameState, e: DoctrineFx): void {
  const period = slowPeriod(e.reload!);
  const r = e.r ?? 0;
  for (const u of s.units) {
    if (u.owner !== e.target || u.hp <= 0 || u.cooldown <= 0) continue;
    const w = unitSpecOf(s, u).weapon;
    if (!w || w.canHitAir !== true || !hitsAir(w)) continue;
    if (dist(u.x, u.y, e.x!, e.y!) > r || (s.tick + u.id) % period !== 0) continue;
    u.cooldown++;
  }
  for (const b of s.buildings) {
    if (b.owner !== e.target || b.hp <= 0 || !(b.cooldown > 0)) continue;
    const w = buildingSpecOf(s, b).weapon;
    if (!w || !hitsAir(w)) continue;
    const c = buildingCentre(b);
    if (dist(c.x, c.y, e.x!, e.y!) > r || (s.tick + b.id) % period !== 0) continue;
    b.cooldown++;
  }
}

/** The phantoms march at a Battle Tank's pace; each fades on contact, at its place or when its time is up. Near an enemy's structures they set off its alert. */
function marchPhantoms(s: GameState): void {
  const speed = UNITS.tank.speed;
  const list = s.phantoms!.map(p => ({ ...p }));
  const kept: Phantom[] = [];
  for (const p of list) {
    if (p.until <= s.tick) continue;
    // Walk toward the next waypoint (a tile centre).
    let budget = speed;
    while (budget > 0 && p.at < p.path.length) {
      const k = p.path[p.at];
      const tx = (k % s.mapW) + 0.5;
      const ty = Math.floor(k / s.mapW) + 0.5;
      const d = dist(p.x, p.y, tx, ty);
      if (d <= budget) {
        p.x = tx;
        p.y = ty;
        p.at++;
        budget -= d;
      } else {
        p.fx = (tx - p.x) / d;
        p.fy = (ty - p.y) / d;
        p.x += p.fx * budget;
        p.y += p.fy * budget;
        budget = 0;
      }
    }
    if (p.at >= p.path.length) continue;
    if (contact(s, p)) continue;
    kept.push(p);
  }
  if (kept.length) s.phantoms = kept;
  else delete s.phantoms;
  if (!kept.length || s.tick % 10 !== 0) return;
  // The alert: each enemy side that does not see through a phantom near its structures is marked hurt there.
  for (const o of sidesOf(s)) {
    const p = kept.find(ph => isEnemy(s, ph.owner, o) && !phantomSeenThrough(s, ph, o) && s.buildings.some(b => b.owner === o && b.hp > 0 && isStructure(b) && distToBuilding(ph.x, ph.y, b) <= phantomAlertRange(s, ph.owner)));
    if (!p) continue;
    const mem = s.ai[o];
    if (mem) {
      mem.hurtTick = s.tick;
      mem.hurtX = p.x;
      mem.hurtY = p.y;
    }
    alarmTo(s, o, 'feint', 'Enemy armour closing on our base.', 300);
  }
}

/** An enemy unit on the ground or an enemy structure within PHANTOM_FADE_RANGE dispels a phantom. */
function contact(s: GameState, p: Phantom): boolean {
  const r = PHANTOM_FADE_RANGE;
  for (const u of s.units) {
    if (u.hp <= 0 || !isEnemy(s, p.owner, u.owner) || UNITS[u.kind].category === 'air') continue;
    if (Math.abs(u.x - p.x) <= r && Math.abs(u.y - p.y) <= r && dist(u.x, u.y, p.x, p.y) <= r) return true;
  }
  for (const b of s.buildings) if (b.hp > 0 && isEnemy(s, p.owner, b.owner) && distToBuilding(p.x, p.y, b) <= r) return true;
  return false;
}

/** The tile a phantom stands on (for the screen's fog test). */
export const phantomTile = (s: GameState, p: Phantom): number => tileAt(s, Math.floor(p.x), Math.floor(p.y));

/**
 * migrateState's part, on the copy it builds: without the command, the signature powers, effects and
 * phantoms are dropped; with it, a signature power held by a side that is not its General's is dropped,
 * and each effect and phantom is kept only when well formed.
 */
export function migrateDoctrine(out: GameState): void {
  // heroes:D2. The doctrine talents and the open offer (doctrineTalents.ts).
  migrateTalents(out);
  // heroes:D4. The computer's committed plans (rivals.ts).
  migratePlans(out);
  const n = out.players.length;
  const on = doctrineOn(out);
  if (out.powers) {
    const bad = (o: number, k: string) => POWER_SET.has(k as SupportPower) && (!on || signatureOf(out, o as Owner) !== k);
    if (out.powers.some((p, o) => p && Object.keys(p).some(k => bad(o, k)))) {
      out.powers = out.powers.map((p, o) => {
        if (!p) return p;
        const c = { ...p };
        for (const k of Object.keys(c)) if (bad(o, k)) delete c[k as SupportPower];
        return c;
      });
    }
    // A signature power's countdown must be a whole number of ticks.
    out.powers = out.powers.map(p => {
      if (!p || !Object.keys(p).some(k => POWER_SET.has(k as SupportPower) && !(Number.isInteger(p[k as SupportPower]) && p[k as SupportPower]! >= 0))) return p;
      const c = { ...p };
      for (const k of Object.keys(c)) if (POWER_SET.has(k as SupportPower) && !(Number.isInteger(c[k as SupportPower]) && c[k as SupportPower]! >= 0)) delete c[k as SupportPower];
      return c;
    });
  }
  const side = (v: unknown): v is Owner => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
  const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (out.doctrineFx !== undefined) {
    const ok = (e: unknown): e is DoctrineFx => {
      if (!e || typeof e !== 'object') return false;
      const f = e as DoctrineFx;
      if (!side(f.owner) || !Number.isInteger(f.until)) return false;
      if (f.kind === 'laststand' || f.kind === 'ironcolumn') return true;
      // heroes:D6. The Ambush: its point, radius and who has seen it.
      if (f.kind === 'ambush') return fin(f.x) && fin(f.y) && fin(f.r) && f.r >= 0 && (f.known === undefined || (Number.isInteger(f.known) && f.known >= 0 && f.known < 2 ** n));
      return f.kind === 'jamming' && side(f.target) && fin(f.x) && fin(f.y) && fin(f.r) && f.r >= 0 && fin(f.reload) && f.reload >= 1;
    };
    const kept = on && Array.isArray(out.doctrineFx)
      ? out.doctrineFx.filter(ok).map(e => {
          const f = e as DoctrineFx;
          if (f.kind === 'ambush') return { kind: f.kind, owner: f.owner, until: f.until, x: f.x, y: f.y, r: f.r, ...(f.known ? { known: f.known } : {}) };
          return f.kind === 'jamming'
            ? { kind: f.kind, owner: f.owner, until: f.until, target: f.target, x: f.x, y: f.y, r: f.r, reload: f.reload }
            : { kind: f.kind, owner: f.owner, until: f.until };
        })
      : [];
    if (kept.length) out.doctrineFx = kept;
    else delete out.doctrineFx;
  }
  if (out.phantoms !== undefined) {
    const total = out.mapW * out.mapH;
    const ok = (p: unknown): p is Phantom => {
      if (!p || typeof p !== 'object') return false;
      const f = p as Phantom;
      return (
        Number.isInteger(f.id) && side(f.owner) && fin(f.x) && fin(f.y) && f.x >= 0 && f.y >= 0 && f.x < out.mapW && f.y < out.mapH &&
        fin(f.fx) && fin(f.fy) && Array.isArray(f.path) && f.path.every(k => Number.isInteger(k) && k >= 0 && k < total) &&
        Number.isInteger(f.at) && f.at >= 0 && Number.isInteger(f.until)
      );
    };
    const kept = on && Array.isArray(out.phantoms)
      ? out.phantoms.filter(ok).map(p => ({
          id: p.id, owner: p.owner, x: p.x, y: p.y, fx: p.fx, fy: p.fy, path: p.path.slice(), at: p.at, until: p.until,
          // heroes:D4. Who read the Feint, a bit per side.
          ...(Number.isInteger(p.named) && (p.named as number) > 0 && (p.named as number) < 2 ** n ? { named: p.named } : {}),
        }))
      : [];
    if (kept.length) out.phantoms = kept;
    else delete out.phantoms;
  }
}
