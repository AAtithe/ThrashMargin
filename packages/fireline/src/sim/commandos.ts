/**
 * The Commando hero (fireline-heroes-design.md §1).
 *
 * - C1, remote charges: told to attack an enemy structure (a right-click) with a satchel on him, he walks
 *   to it in the simulation (the hero errand, heroErrand.ts) and plants a charge in CHARGE_PLANT_TICKS
 *   standing beside it; any loss of health stops him. He carries COMMANDO_SATCHELS and gets one back
 *   every SATCHEL_REFILL_TICKS (his ability's cooldown, `abilityCd`, counts it down). His ability is
 *   Detonate: every charge of his within DETONATE_RANGE goes off on the next tick. One destroys a
 *   structure; a Command Yard loses CHARGE_HQ_SHARE of its full health to each, and CHARGE_HQ_CHARGES
 *   together destroy it. A charge is hidden from its structure's side until one of its team's units stands
 *   within CHARGE_SPOT_RANGE or a working Intelligence Centre covers it (chargeSeen); seen, infantry told
 *   to attack their own structure walk to it and defuse it in DEFUSE_TICKS, an Engineer at once, and the
 *   Engineer's sweep (engineers.ts) defuses through the same function (defuseCharge). When the Commando
 *   dies, or is more than DETONATE_RANGE from a charge, it is dead. A charge from a save before C1 (the
 *   old `chargeAt` fuse) is migrated to one that goes off at that tick (state.ts).
 * - C7, talents: Short fuse is the satchel refill x0.8 (the 'cooldown' effect); Extra satchel carries one
 *   more (the 'satchel' effect).
 * - The computer: its Commando plants two or three charges round its target and detonates as its wave
 *   arrives, when the wait runs long or when he is hurt (aiCommandoDetonate, used by aiHeroes.ts); every
 *   computer side sends a soldier, an Engineer first, to defuse a charge it has seen (aiDefuse, ai.ts).
 *
 * Heroes exist only in missions, planet battles and free play with heroes on, and `s.charges` only once
 * a charge is planted, so nothing here acts anywhere else. Everything reads only the state and the tick:
 * no clock, no dice.
 */
import { doAttack } from './commands';
import { buildingCentre, dist, distToBuilding } from './grid';
import { aiSpanReady, blowSpan, isBroken } from './bridges';
import { approach, type ErrandHooks } from './heroErrand';
import { abilityCooldown, hasTalent } from './mission';
import {
  CHARGE_HQ_CHARGES,
  CHARGE_HQ_SHARE,
  CHARGE_PLANT_TICKS,
  CHARGE_SPOT_RANGE,
  COMMANDO_SATCHELS,
  DEFUSE_REACH,
  DEFUSE_TICKS,
  DETONATE_RANGE,
  HERO_ABILITY,
  INTEL_SWEEP_RADIUS,
  UNITS,
  type Owner,
} from './rules';
import { isAlly, isEnemy, sidesOf } from './sides';
import { buildingSpecOf } from './specs';
import { maxHpOf, tell } from './state';
import { workingIntel } from './structures';
import type { Building, Charge, GameState, Unit } from './types';

/** The most satchels this Commando carries: COMMANDO_SATCHELS, one more with Extra satchel (C7). */
export const satchelsMax = (u: Unit): number => COMMANDO_SATCHELS + (hasTalent(u, 'satchel') ? 1 : 0);

/** The satchels this Commando carries now (absent: full). */
export const satchelsOf = (u: Unit): number => u.hero?.satchels ?? satchelsMax(u);

/** True when side `viewer` can see this charge: its own team's always, else by a unit or an Intelligence Centre in reach. */
export function chargeSeen(s: GameState, c: Charge, viewer: Owner): boolean {
  if (isAlly(s, viewer, c.side)) return true;
  for (const v of s.units) {
    if (v.hp <= 0 || !isAlly(s, v.owner, viewer) || UNITS[v.kind].category === 'air') continue;
    if (Math.abs(v.x - c.x) <= CHARGE_SPOT_RANGE && Math.abs(v.y - c.y) <= CHARGE_SPOT_RANGE && dist(v.x, v.y, c.x, c.y) <= CHARGE_SPOT_RANGE) return true;
  }
  for (const o of sidesOf(s)) {
    if (!isAlly(s, viewer, o)) continue;
    for (const i of workingIntel(s, o)) {
      const ic = buildingCentre(i);
      if (dist(ic.x, ic.y, c.x, c.y) <= INTEL_SWEEP_RADIUS) return true;
    }
  }
  return false;
}

/** The charges `viewer` can see (its own team's and the enemy's it has spotted), for the renderer. */
export const chargesSeenBy = (s: GameState, viewer: Owner): Charge[] => (s.charges ?? []).filter(c => chargeSeen(s, c, viewer));

/** This Commando's charges still waiting for Detonate. */
export const liveCharges = (s: GameState, u: Unit): Charge[] => (s.charges ?? []).filter(c => c.by === u.id && c.fire === undefined);

/** True when side `side` has charges enough on `b` to bring it down: one, or CHARGE_HQ_CHARGES on a Command Yard. */
export function chargedEnough(s: GameState, side: Owner, b: Building): boolean {
  const n = (s.charges ?? []).filter(c => c.b === b.id && isAlly(s, side, c.side)).length;
  return n >= (b.kind === 'hq' ? CHARGE_HQ_CHARGES : 1);
}

/**
 * Why the Commando cannot use his ability now, or null. No target: Detonate, which needs a charge of his
 * within DETONATE_RANGE. A target: planting there, which needs a satchel and his reach of an enemy structure.
 */
export function commandoProblem(s: GameState, u: Unit, target?: number): string | null {
  if (target === undefined) {
    if (!liveCharges(s, u).some(c => dist(u.x, u.y, c.x, c.y) <= DETONATE_RANGE)) return `No charge of his within ${DETONATE_RANGE} tiles`;
    return null;
  }
  if (u.hero?.active?.kind === 'plant') return 'Already planting';
  if (satchelsOf(u) <= 0) return 'No satchels left';
  const b = Number.isInteger(target) ? s.buildings.find(v => v.id === target && v.hp > 0) : undefined;
  if (!b || !isEnemy(s, u.owner, b.owner)) return 'Choose an enemy structure';
  if (distToBuilding(u.x, u.y, b) > HERO_ABILITY.commando.range) return 'Move closer first';
  return null;
}

/** Applies what commandoProblem has passed, in place: starts planting on `target`, or (none) detonates. */
export function doCommando(s: GameState, u: Unit, target?: number): void {
  const h = u.hero!;
  if (target === undefined) {
    const now = new Set(liveCharges(s, u).filter(c => dist(u.x, u.y, c.x, c.y) <= DETONATE_RANGE).map(c => c.id));
    s.charges = s.charges!.map(c => (now.has(c.id) ? { ...c, fire: s.tick + 1 } : c));
    tell(s, u.owner, now.size === 1 ? 'The Commando: one charge set off.' : `The Commando: ${now.size} charges set off.`, 'good');
    return;
  }
  h.active = { kind: 'plant', target, progress: 0, hp: u.hp };
  u.order = { type: 'idle' };
  u.engage = 0;
  u.path = [];
  u.pathGoal = -1;
  // His queued orders wait for the charge (shift-clicking three Generators plants all three).
}

/**
 * The Commando told to attack an enemy structure, this tick: with a satchel on him he walks to it and
 * plants a charge (the plant itself runs in commandoTick). Returns false otherwise (a unit, no satchel
 * left): he shoots, as before.
 */
export function commandoErrandStep(s: GameState, u: Unit, h: ErrandHooks): boolean {
  if (u.order.type !== 'attack' || !u.hero) return false;
  const target = u.order.target;
  const b = s.buildings.find(x => x.id === target);
  if (!b || b.hp <= 0 || !isEnemy(s, u.owner, b.owner) || satchelsOf(u) <= 0) return false;
  u.engage = 0;
  if (!approach(s, u, b, HERO_ABILITY.commando.range, h.go, h.done, 'The Commando cannot reach it.')) return true;
  h.stop();
  const why = h.use(b.id);
  if (why !== null) {
    tell(s, u.owner, `The Commando: ${why}.`, 'info');
    h.done();
  }
  return true;
}

/** One tick of the Commando's own business, in place (tick.ts, with the hero tick): a satchel back, and the plant. */
export function commandoTick(s: GameState, u: Unit): void {
  const h = u.hero!;
  // A satchel back each time the refill runs out, while he carries fewer than his most.
  if (h.satchels !== undefined && h.abilityCd === 0) {
    const n = h.satchels + 1;
    if (n >= satchelsMax(u)) delete h.satchels;
    else {
      h.satchels = n;
      h.abilityCd = abilityCooldown('commando', h.level, h.talents);
    }
  }
  const a = h.active;
  if (a?.kind !== 'plant') return;
  const b = s.buildings.find(x => x.id === a.target);
  const moved = u.order.type !== 'idle' || u.path.length > 0;
  const hurt = u.hp < a.hp;
  if (u.hp > a.hp) a.hp = u.hp;
  if (!b || b.hp <= 0 || !isEnemy(s, u.owner, b.owner) || moved || hurt || distToBuilding(u.x, u.y, b) > HERO_ABILITY.commando.range + 0.6) {
    delete h.active;
    tell(s, u.owner, hurt ? 'The Commando was hit: the charge is not set.' : 'The Commando stopped: the charge is not set.', 'bad');
    return;
  }
  const n = Math.round(a.progress * CHARGE_PLANT_TICKS) + 1;
  a.progress = Math.min(1, n / CHARGE_PLANT_TICKS);
  if (n < CHARGE_PLANT_TICKS) return;
  delete h.active;
  const left = spendSatchel(u);
  const spec = buildingSpecOf(s, b);
  // On the footprint, on his side of it: that is where the owner's troops must look.
  const x = Math.min(b.x + spec.w, Math.max(b.x, u.x));
  const y = Math.min(b.y + spec.h, Math.max(b.y, u.y));
  s.charges = [...(s.charges ?? []), { id: s.nextId++, b: b.id, side: u.owner, by: u.id, x, y, at: s.tick }];
  tell(s, u.owner, `Charge set on the enemy ${spec.name} (${left} satchel${left === 1 ? '' : 's'} left).`, 'good');
  // The next queued order, as when any order is done.
  const q = u.queue[0];
  if (q) {
    u.queue = u.queue.slice(1);
    u.order = { ...q };
    u.engage = q.type === 'attack' ? q.target : 0;
  }
}

/** One satchel spent, in place; the refill starts if it was not already running. Returns how many are left. */
export function spendSatchel(u: Unit): number {
  const h = u.hero!;
  const left = satchelsOf(u) - 1;
  if (h.satchels === undefined || h.abilityCd === 0) h.abilityCd = abilityCooldown('commando', h.level, h.talents);
  h.satchels = left;
  return left;
}

/** heroes:C2. The Commando's charge set on the bridge tile `k` stands on (bridges.ts), in place: a satchel spent. */
export function plantOnSpan(s: GameState, u: Unit, k: number): void {
  const left = spendSatchel(u);
  const x = (k % s.mapW) + 0.5;
  const y = Math.floor(k / s.mapW) + 0.5;
  s.charges = [...(s.charges ?? []), { id: s.nextId++, b: 0, span: k, side: u.owner, by: u.id, x, y, at: s.tick }];
  tell(s, u.owner, `Charge set on the bridge (${left} satchel${left === 1 ? '' : 's'} left).`, 'good');
}

/** What the charges step needs from tick.ts: the kill booked as any other, and the owner's alarm. */
export interface ChargeHooks {
  credit: (side: Owner, b: Building, commando: Unit | undefined) => void;
  alarm: (owner: Owner) => void;
  /** heroes:C2. A unit killed on a blown bridge, booked to side `side` (and the Commando while he stands). */
  kill: (side: Owner, v: Unit, commando: Unit | undefined) => void;
}

/**
 * The charges, once a tick (tick.ts): dead ones dropped (their structure gone or no longer an enemy's,
 * their Commando dead or out of range), then those set off going off together on each structure.
 */
export function chargesStep(s: GameState, hooks: ChargeHooks): void {
  const list = s.charges;
  if (!list?.length) return;
  const keep: Charge[] = [];
  const boom = new Map<number, Charge[]>();
  const dead = new Set<number>();
  const spans: Charge[] = [];
  for (const c of list) {
    // heroes:C2. A charge on a bridge: dead once the span is down, and goes off on its own below.
    if (c.span !== undefined) {
      if (isBroken(s, c.span)) continue;
      if (c.fire !== undefined) {
        if (s.tick >= c.fire) spans.push(c);
        else keep.push(c);
        continue;
      }
    } else {
      const b = s.buildings.find(x => x.id === c.b);
      if (!b || b.hp <= 0 || !isEnemy(s, c.side, b.owner)) continue;
    }
    if (c.fire !== undefined) {
      if (s.tick >= c.fire) boom.set(c.b, [...(boom.get(c.b) ?? []), c]);
      else keep.push(c);
      continue;
    }
    const k = s.units.find(v => v.id === c.by);
    if (!k || k.hp <= 0 || dist(k.x, k.y, c.x, c.y) > DETONATE_RANGE) {
      dead.add(c.by * 4 + c.side);
      continue;
    }
    keep.push(c);
  }
  if (keep.length === list.length) return;
  s.charges = keep;
  for (const key of dead) {
    const k = s.units.find(v => v.id === Math.floor(key / 4) && v.hp > 0);
    tell(s, (key % 4) as Owner, k ? 'The Commando went too far: a charge of his is dead.' : 'The Commando is down: his charges are dead.', 'bad');
  }
  for (const [id, cs] of boom) {
    const b = s.buildings.find(x => x.id === id)!;
    const spec = buildingSpecOf(s, b);
    const n = cs.length;
    // A Command Yard: CHARGE_HQ_SHARE of its full health each, and only the full set takes the last of it.
    const damage = b.kind !== 'hq' || n >= CHARGE_HQ_CHARGES ? b.hp : Math.min(b.hp - 1, Math.round(spec.hp * CHARGE_HQ_SHARE) * n);
    b.hp -= Math.max(0, damage);
    s.effects.push({ id: s.nextId++, kind: 'boom', x: b.x + spec.w / 2, y: b.y + spec.h / 2, at: s.tick, size: 2 });
    const commando = s.units.find(v => v.id === cs[0].by);
    if (b.hp <= 0) {
      b.hp = 0;
      hooks.credit(cs[0].side, b, commando);
    } else hooks.alarm(b.owner);
  }
  for (const c of spans) {
    const commando = s.units.find(v => v.id === c.by);
    blowSpan(s, c.span!, c.side, v => hooks.kill(c.side, v, commando));
  }
}

/**
 * Removes a charge, defused, in place: the structure's side hears who did it, and the planter's side
 * hears its charge is gone. The one way a charge is defused: by order (defuseErrandStep) or by the
 * Engineer's sweep (engineers.ts).
 */
export function defuseCharge(s: GameState, c: Charge, who: string, by?: Owner): void {
  s.charges = (s.charges ?? []).filter(x => x.id !== c.id);
  // heroes:C2. A charge on a bridge: the side that defused it and the planter's side hear.
  if (c.span !== undefined) {
    if (by !== undefined) tell(s, by, `${who} defused a demolition charge on a bridge.`, 'good');
    tell(s, c.side, 'Our charge on the bridge was defused.', 'bad');
    return;
  }
  const b = s.buildings.find(x => x.id === c.b);
  if (!b) return;
  const name = buildingSpecOf(s, b).name;
  tell(s, b.owner, `${who} defused a demolition charge on our ${name}.`, 'good');
  if (!isAlly(s, c.side, b.owner)) tell(s, c.side, `Our charge on the enemy ${name} was defused.`, 'bad');
}

/** The charges on `b` that side `owner` can see and must defuse (another team's), nearest `u` first. */
function hostileSeen(s: GameState, owner: Owner, b: Building, u?: Unit): Charge[] {
  const out = (s.charges ?? []).filter(c => c.b === b.id && !isAlly(s, c.side, owner) && chargeSeen(s, c, owner));
  if (u) out.sort((p, q) => dist(u.x, u.y, p.x, p.y) - dist(u.x, u.y, q.x, q.y) || p.id - q.id);
  return out;
}

/**
 * True when `u` takes an order to attack `target` as a defusing errand: a soldier (or a hero on foot)
 * told to attack a structure of his own team that carries a charge his side has seen.
 */
export function defuseFits(s: GameState, u: Unit, target: number): boolean {
  if (u.hp <= 0 || UNITS[u.kind].category !== 'infantry' || !s.charges?.length) return false;
  const b = s.buildings.find(x => x.id === target);
  return !!b && b.hp > 0 && isAlly(s, u.owner, b.owner) && hostileSeen(s, u.owner, b).length > 0;
}

/**
 * A unit told to attack `b`, a structure of his own team, this tick: he walks to the nearest charge on it
 * he can see and defuses it (an Engineer at once, anyone else after DEFUSE_TICKS beside it), then the
 * next. With none left the order ends, unless the Engineer hero has it to mend (false: his errand runs).
 */
export function defuseErrandStep(s: GameState, u: Unit, b: Building, h: ErrandHooks, mends: boolean): boolean {
  const c = hostileSeen(s, u.owner, b, u)[0];
  if (!c) {
    if (u.defuse !== undefined) delete u.defuse;
    if (mends) return false;
    h.done();
    return true;
  }
  u.engage = 0;
  if (dist(u.x, u.y, c.x, c.y) > DEFUSE_REACH) {
    if (u.defuse !== undefined) delete u.defuse;
    if (h.go(c.x, c.y) && dist(u.x, u.y, c.x, c.y) > DEFUSE_REACH) {
      tell(s, u.owner, 'They cannot reach the charge.', 'info');
      h.done();
    }
    return true;
  }
  h.stop();
  const engineer = u.kind === 'engineer';
  const n = (u.defuse ?? 0) + 1;
  if (!engineer && n < DEFUSE_TICKS) {
    u.defuse = n;
    return true;
  }
  delete u.defuse;
  defuseCharge(s, c, engineer ? 'The Engineer' : 'Our troops');
  return true;
}

/** The newest of his charges has waited this long: the computer's Commando sets them off. */
const AI_CHARGE_HOLD = 300;
/** His own wave this close to one of his charges: it has arrived. */
const AI_WAVE_NEAR = 10;
/** The most charges the computer's Commando sets before he waits to blow them. */
export const AI_CHARGES = 3;

/**
 * True when the computer's Commando should detonate now: he has charges within reach, and his side's wave
 * has reached one of them, or the newest has waited AI_CHARGE_HOLD, or he is hurt, or an enemy stands
 * close enough to be defusing one.
 */
export function aiCommandoDetonate(s: GameState, owner: Owner, u: Unit, wave: readonly number[]): boolean {
  const mine = liveCharges(s, u).filter(c => dist(u.x, u.y, c.x, c.y) <= DETONATE_RANGE);
  if (!mine.length || commandoProblem(s, u) !== null) return false;
  if (u.hp < maxHpOf(u) * 0.35) return true;
  // heroes:C2. A charge on a bridge: the moment an enemy is on it (or about to be).
  if (mine.some(c => c.span !== undefined && aiSpanReady(s, owner, c))) return true;
  // Charges on structures only: one on a bridge waits for the enemy however long it takes.
  const onStructures = mine.filter(c => c.span === undefined);
  if (!onStructures.length) return false;
  const newest = onStructures.reduce((m, c) => Math.max(m, c.at), 0);
  if (s.tick - newest >= AI_CHARGE_HOLD) return true;
  const ids = new Set(wave);
  for (const v of s.units) {
    if (v.hp <= 0) continue;
    if (ids.has(v.id) && v.owner === owner && mine.some(c => dist(v.x, v.y, c.x, c.y) <= AI_WAVE_NEAR)) return true;
    if (isEnemy(s, owner, v.owner) && v.defuse !== undefined && mine.some(c => dist(v.x, v.y, c.x, c.y) <= DEFUSE_REACH + 0.5)) return true;
  }
  return false;
}

/** How far the computer looks for a soldier to send to a charge. */
const AI_DEFUSE_RANGE = 18;

/**
 * The computer's answer to a charge it has seen on one of its structures (ai.ts, each decision): the
 * nearest Engineer or soldier not already on a wave goes to defuse it. A no-op without charges.
 */
export function aiDefuse(s: GameState, owner: Owner): void {
  if (!s.charges?.length) return;
  const mem = s.ai[owner];
  const wave = new Set(mem ? mem.waveIds : []);
  const done = new Set<number>();
  for (const c of s.charges) {
    if (done.has(c.b)) continue;
    const b = s.buildings.find(x => x.id === c.b);
    if (!b || b.hp <= 0 || b.owner !== owner || isAlly(s, c.side, owner) || !chargeSeen(s, c, owner)) continue;
    done.add(b.id);
    if (s.units.some(v => v.owner === owner && v.hp > 0 && v.order.type === 'attack' && v.order.target === b.id)) continue;
    let best: Unit | undefined;
    let bestD = Infinity;
    for (const v of s.units) {
      if (v.owner !== owner || v.hp <= 0 || UNITS[v.kind].category !== 'infantry' || wave.has(v.id) || v.kind === 'spy' || v.kind === 'commando') continue;
      if (v.hero && v.kind !== 'engineer') continue;
      if (v.hero?.active || v.order.type === 'harvest') continue;
      // An Engineer counts as nearer: he does it at once.
      const d = dist(v.x, v.y, c.x, c.y) * (v.kind === 'engineer' ? 0.5 : 1);
      if (d > AI_DEFUSE_RANGE || d > bestD || (d === bestD && best && v.id > best.id)) continue;
      best = v;
      bestD = d;
    }
    if (best) doAttack(s, owner, [best.id], b.id);
  }
}

/** What the Commando is doing, for the hero bar: planting, his satchels and charges. */
export function commandoStatus(s: GameState, u: Unit): string | null {
  if (u.kind !== 'commando' || !u.hero) return null;
  const n = satchelsOf(u);
  const set = liveCharges(s, u).length;
  return `${n} satchel${n === 1 ? '' : 's'}${set ? ` · ${set} set` : ''}`;
}
