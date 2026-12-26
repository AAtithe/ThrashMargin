/**
 * The computer's field orders (fireline-heroes-design.md §4 F1): `fieldOrderPlan`, called from
 * generalPlan (aiGenerals.ts) once per decision while its General stands. Does nothing unless Generals
 * are on, on Easy, or while the order cooldown runs. In this order of need:
 *
 * 1. Answers a Charge it saw (`PlayerState.fieldOrder.seen`) given near its General with Hold the line.
 * 2. Holds when outnumbered at home: enemies near a General standing near its own base outnumber his
 *    units by AI_ORDER_OUTNUMBERED.
 * 3. Rallies a battered wave: AI_ORDER_MIN or more infantry in reach pinned down, or, with enemies
 *    near, its infantry in reach below AI_RALLY_BELOW of their health between them.
 * 4. Charges in a staged attack: its wave out on the attack (wavePhase 2), away from home, in contact
 *    with the enemy, and AI_ORDER_MIN units in reach.
 *
 * Deterministic: no draws at all.
 */
import { dist } from './grid';
import { doGeneralOrder, generalOrderProblem, orderReach } from './generalOrders';
import { fieldGenerals } from './generals';
import { suppressed } from './infantry';
import { CHARGE_TICKS, GENERAL_ORDER_RANGE, UNITS, type GeneralOrderKind, type Owner } from './rules';
import { isEnemy, sidesOf } from './sides';
import { maxHpOf } from './state';
import type { GameState, Unit } from './types';

interface Pt {
  x: number;
  y: number;
}

/** The fewest of its own units (besides the General) in reach before the computer gives an order. */
export const AI_ORDER_MIN = 3;
/** A seen Charge given within this many tiles of its General is answered with Hold the line. */
export const AI_ANSWER_RANGE = 14;
/** "At home": the General within this many tiles of the base. */
export const AI_HOME_RANGE = 14;
/** Enemies counted within this many tiles of the General. */
export const AI_FOE_RANGE = GENERAL_ORDER_RANGE + 4;
/** Outnumbered: enemies near at least this many times its own units in reach (and at least AI_ORDER_MIN + 1). */
export const AI_ORDER_OUTNUMBERED = 1.25;
/** A wave is battered when its infantry in reach hold less than this share of their health between them. */
export const AI_RALLY_BELOW = 0.55;
/** Contact for a Charge: at least this many enemies within AI_FOE_RANGE. */
export const AI_CHARGE_CONTACT = 2;

/** What the computer's General would order now, and why; null for nothing. Exported for the harness. */
export function fieldOrderChoice(s: GameState, owner: Owner, g: Unit, home: Pt): { kind: GeneralOrderKind; why: string } | null {
  if (!fieldGenerals(s)) return null;
  const diff = owner === 0 && s.autopilotDifficulty ? s.autopilotDifficulty : s.difficulty;
  if (diff === 'easy') return null;
  if (generalOrderProblem(s, owner, 'hold') !== null) return null;
  const reach = orderReach(s, owner, g).filter(u => u.id !== g.id);
  if (reach.length < AI_ORDER_MIN) return null;
  // 1. A Charge it saw, still running, given near its General.
  for (const o of sidesOf(s)) {
    if (o === owner || !isEnemy(s, owner, o)) continue;
    const f = s.players[o]?.fieldOrder;
    if (f && f.kind === 'charge' && s.tick - f.tick < CHARGE_TICKS && f.seen & (1 << owner) && dist(f.x, f.y, g.x, g.y) <= AI_ANSWER_RANGE)
      return { kind: 'hold', why: 'answer' };
  }
  let foes = 0;
  const r2 = AI_FOE_RANGE * AI_FOE_RANGE;
  for (const u of s.units) if (u.hp > 0 && UNITS[u.kind].category !== 'air' && (u.x - g.x) ** 2 + (u.y - g.y) ** 2 <= r2 && isEnemy(s, owner, u.owner)) foes++;
  const atHome = dist(g.x, g.y, home.x, home.y) <= AI_HOME_RANGE;
  // 2. Outnumbered at home.
  if (atHome && foes >= AI_ORDER_MIN + 1 && foes >= (reach.length + 1) * AI_ORDER_OUTNUMBERED) return { kind: 'hold', why: 'home' };
  // 3. A battered wave: pinned down, or worn out.
  const foot = reach.filter(u => UNITS[u.kind].category === 'infantry');
  if (foot.length >= AI_ORDER_MIN) {
    const pinned = foot.filter(u => u.suppress !== undefined && suppressed(u)).length;
    let hp = 0;
    let max = 0;
    for (const u of foot) {
      hp += u.hp;
      max += maxHpOf(u);
    }
    if (pinned >= AI_ORDER_MIN || (foes > 0 && hp < max * AI_RALLY_BELOW)) return { kind: 'rally', why: pinned >= AI_ORDER_MIN ? 'pinned' : 'worn' };
  }
  // 4. A staged attack in contact.
  const mem = s.ai[owner];
  if (mem && mem.wavePhase === 2 && !mem.generalBack && !atHome && foes >= AI_CHARGE_CONTACT && reach.length >= AI_ORDER_MIN + 1) return { kind: 'charge', why: 'attack' };
  return null;
}

/** Gives the order fieldOrderChoice picks, if any. */
export function fieldOrderPlan(s: GameState, owner: Owner, g: Unit, home: Pt): void {
  const c = fieldOrderChoice(s, owner, g, home);
  if (c) doGeneralOrder(s, owner, c.kind);
}
