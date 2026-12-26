/**
 * The field General's orders (fireline-heroes-design.md §4 F1). Behind `setup.generals` with the rest
 * of the field General (fieldGenerals): without it no order is accepted and no field below is ever
 * written, so every other battle replays exactly as before.
 *
 * Three orders, one shared cooldown (GENERAL_ORDER_CD), each reaching the General's own ground units
 * within GENERAL_ORDER_RANGE of him, himself included:
 *
 * - Hold the line: for HOLD_TICKS, damage taken times HOLD_TAKEN, no suppression (any there is cleared
 *   and no hit adds more), HOLD_SPEED of the speed. `Unit.holdUntil`.
 * - Charge: for CHARGE_TICKS, CHARGE_SPEED times the speed, CHARGE_DAMAGE times the damage dealt and
 *   CHARGE_TAKEN times the damage taken. `Unit.chargeUntil`.
 * - Rally, at once: suppression cleared, infantry healed by RALLY_HEAL of their full health.
 *
 * A new Hold or Charge replaces whichever a unit was under. The order is kept on the side as
 * `PlayerState.fieldOrder` (which, when, where, and who saw it) and logged to every side that sees
 * the General at the moment it is given: the computer answers a Charge it saw (aiGeneralOrders.ts).
 * The readers (damage taken in research.ts, speed and damage dealt in tick.ts, suppression in
 * infantry.ts) look at the unit's own fields only, so they cost nothing where the fields are absent.
 *
 * Pure, like the rest of src/sim: no Math.random, no clock.
 */
import { fieldGenerals, generalHas, generalOf } from './generals';
import { postShut, radioReach } from './commandPost';
import {
  CHARGE_DAMAGE,
  CHARGE_SPEED,
  CHARGE_TAKEN,
  CHARGE_TICKS,
  GENERAL_ORDER_CD,
  GENERAL_ORDER_KINDS,
  GENERAL_ORDER_NAMES,
  GENERAL_ORDER_RANGE,
  GENERAL_STAFF_CD,
  HOLD_SPEED,
  HOLD_TAKEN,
  HOLD_TICKS,
  RALLY_HEAL,
  UNITS,
  type GeneralOrderKind,
  type Owner,
} from './rules';
import { isAlly, sidesOf } from './sides';
import { maxHpOf, tell, visibility } from './state';
import type { GameState, Unit } from './types';

export const isGeneralOrder = (k: unknown): k is GeneralOrderKind => typeof k === 'string' && (GENERAL_ORDER_KINDS as string[]).includes(k);

/** True while this unit is under Hold the line. */
export const holding = (s: GameState, u: Unit): boolean => u.holdUntil !== undefined && u.holdUntil > s.tick;
/** True while this unit is under Charge. */
export const charging = (s: GameState, u: Unit): boolean => u.chargeUntil !== undefined && u.chargeUntil > s.tick;

/** The field orders' share of the damage this unit takes: HOLD_TAKEN, CHARGE_TAKEN or 1. */
export function orderTakenMul(s: GameState, u: Unit): number {
  if (holding(s, u)) return HOLD_TAKEN;
  if (charging(s, u)) return CHARGE_TAKEN;
  return 1;
}

/** The field orders' share of this unit's speed: HOLD_SPEED, CHARGE_SPEED or 1. */
export function orderSpeedMul(s: GameState, u: Unit): number {
  if (holding(s, u)) return HOLD_SPEED;
  if (charging(s, u)) return CHARGE_SPEED;
  return 1;
}

/** The field orders' share of the damage this unit deals: CHARGE_DAMAGE or 1. */
export const orderDamageMul = (s: GameState, u: Unit): number => (charging(s, u) ? CHARGE_DAMAGE : 1);

/** heroes:F2. Ticks between this side's orders: GENERAL_STAFF_CD with Staff officers, GENERAL_ORDER_CD otherwise. */
export const orderCooldownOf = (s: GameState, owner: Owner): number => (generalHas(s, owner, 'staff') ? GENERAL_STAFF_CD : GENERAL_ORDER_CD);

/** Ticks until this side's General may give his next order; 0 when he may. */
export function generalOrderCooldown(s: GameState, owner: Owner): number {
  const last = s.players[owner]?.fieldOrder;
  return last ? Math.max(0, last.tick + orderCooldownOf(s, owner) - s.tick) : 0;
}

/** Why this side's General cannot give this order now, or null. */
export function generalOrderProblem(s: GameState, owner: Owner, kind: unknown): string | null {
  if (!fieldGenerals(s) || s.winner !== null) return 'Not in this battle';
  if (!isGeneralOrder(kind)) return 'No such order';
  if (!s.players[owner]) return 'Not in this battle';
  const g = generalOf(s, owner);
  if (!g) return 'No General in the field';
  // heroes:F5. Posted, his orders go out from the post, and not while it is shut (commandPost.ts).
  if (g.posted !== undefined) {
    const shut = postShut(s, owner);
    if (shut) return shut;
  }
  const wait = generalOrderCooldown(s, owner);
  if (wait > 0) return `Ready in ${Math.ceil(wait / 10)}s`;
  return null;
}

/** The General's own ground units within GENERAL_ORDER_RANGE of him, himself included. */
export function orderReach(s: GameState, owner: Owner, g: Unit): Unit[] {
  const r2 = GENERAL_ORDER_RANGE * GENERAL_ORDER_RANGE;
  const near = s.units.filter(u => u.owner === owner && u.hp > 0 && UNITS[u.kind].category !== 'air' && (u.x - g.x) ** 2 + (u.y - g.y) ** 2 <= r2);
  // heroes:F5. Posted, by radio too: every ground unit of his within GENERAL_RADIO_RANGE of a powered Uplink (commandPost.ts).
  if (g.posted === undefined) return near;
  const ids = new Set(near.map(u => u.id));
  return [...near, ...radioReach(s, owner).filter(u => !ids.has(u.id))];
}

/** Gives the order on a state already copied (generalOrderProblem said null). */
export function doGeneralOrder(s: GameState, owner: Owner, kind: GeneralOrderKind): void {
  const g = generalOf(s, owner)!;
  const reach = orderReach(s, owner, g);
  for (const u of reach) {
    if (kind === 'hold') {
      u.holdUntil = s.tick + HOLD_TICKS;
      if (u.chargeUntil !== undefined) delete u.chargeUntil;
      if (u.suppress !== undefined) delete u.suppress;
    } else if (kind === 'charge') {
      u.chargeUntil = s.tick + CHARGE_TICKS;
      if (u.holdUntil !== undefined) delete u.holdUntil;
    } else {
      if (u.suppress !== undefined) delete u.suppress;
      // heroes:F3. A Rally steadies units wavering since a General fell.
      if (u.waver !== undefined) delete u.waver;
      if (UNITS[u.kind].category === 'infantry') {
        const max = maxHpOf(u);
        u.hp = Math.min(max, u.hp + Math.round(max * RALLY_HEAL));
      }
    }
  }
  // Who saw it: the owner, and every other side (with its allies' sight) that sees the General's tile.
  let seen = 1 << owner;
  const k = Math.floor(g.y) * s.mapW + Math.floor(g.x);
  for (const o of sidesOf(s)) {
    if (o === owner) continue;
    let sees = visibility(s, o)[k] === 1;
    for (const a of sidesOf(s)) if (!sees && a !== o && a !== owner && isAlly(s, o, a)) sees = visibility(s, a)[k] === 1;
    if (sees) seen |= 1 << o;
  }
  s.players[owner].fieldOrder = { kind, tick: s.tick, x: g.x, y: g.y, seen };
  const name = GENERAL_ORDER_NAMES[kind];
  const n = reach.length - 1;
  tell(s, owner, `Your General orders: ${name}! (${n} unit${n === 1 ? '' : 's'} in reach)`, 'good');
  for (const o of sidesOf(s)) {
    if (o === owner || !(seen & (1 << o))) continue;
    tell(s, o, isAlly(s, o, owner) ? `An allied General orders: ${name}.` : `The enemy General orders: ${name}!`, isAlly(s, o, owner) ? 'info' : 'bad');
  }
}

/** True when side `viewer` saw this side's last order. */
export const sawOrder = (s: GameState, owner: Owner, viewer: Owner): boolean => {
  const f = s.players[owner]?.fieldOrder;
  return !!f && (f.seen & (1 << viewer)) !== 0;
};

/**
 * Once a tick, from step (tick.ts), with Generals on: Hold and Charge marks that have run out are
 * taken off, so a unit carries one only while it counts.
 */
export function generalOrdersStep(s: GameState): void {
  if (!fieldGenerals(s)) return;
  for (const u of s.units) {
    if (u.holdUntil !== undefined && u.holdUntil <= s.tick) delete u.holdUntil;
    if (u.chargeUntil !== undefined && u.chargeUntil <= s.tick) delete u.chargeUntil;
  }
}

/**
 * migrateState's part for field orders, on the copy it builds: a malformed or misplaced order or
 * mark is dropped, and all of them without Generals on. A state without any is left as it was.
 */
export function migrateGeneralOrders(out: GameState): void {
  const on = fieldGenerals(out);
  const tickOk = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
  const badOrder = (f: unknown): boolean => {
    if (f === undefined) return false;
    if (!on || !f || typeof f !== 'object') return true;
    const o = f as Record<string, unknown>;
    return (
      !isGeneralOrder(o.kind) ||
      !tickOk(o.tick) ||
      (o.tick as number) > out.tick ||
      !Number.isFinite(o.x) ||
      !Number.isFinite(o.y) ||
      !Number.isInteger(o.seen) ||
      (o.seen as number) < 0 ||
      (o.seen as number) >= 2 ** out.players.length
    );
  };
  if (out.players.some(p => badOrder(p.fieldOrder))) {
    out.players = out.players.map(p => {
      if (!badOrder(p.fieldOrder)) return p;
      const c = { ...p };
      delete c.fieldOrder;
      return c;
    });
  }
  const badMark = (v: unknown) => v !== undefined && (!on || !tickOk(v));
  if (out.units.some(u => badMark(u.holdUntil) || badMark(u.chargeUntil))) {
    out.units = out.units.map(u => {
      if (!badMark(u.holdUntil) && !badMark(u.chargeUntil)) return u;
      const c = { ...u };
      if (badMark(c.holdUntil)) delete c.holdUntil;
      if (badMark(c.chargeUntil)) delete c.chargeUntil;
      return c;
    });
  }
}
