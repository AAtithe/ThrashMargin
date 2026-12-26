/**
 * The field General's rank and choices (fireline-heroes-design.md §4 F2) and morale (F3). Behind
 * `setup.generals` with the rest of the field General (fieldGenerals): without it no merit is earned,
 * no pick is accepted and no field below is ever written, so every other battle replays as before.
 *
 * Rank (F2). Merit is the price of every enemy unit killed by one of the side's units while it stands
 * inside its General's aura (`PlayerState.generalMerit`, counted in `credit`, tick.ts). At
 * GENERAL_RANK_MERIT (1500, 4500, 10000) he reaches ranks one to three, and at each the side picks one
 * of two talents through the `generalRank` action (`PlayerState.generalTalents`):
 *
 * - Rank one: Wide command (aura to GENERAL_WIDE_RANGE) or Iron will (he takes GENERAL_IRON_TAKEN).
 * - Rank two: Staff officers (orders every GENERAL_STAFF_CD) or Dig in (his units in his aura, not on
 *   the move, take GENERAL_DIG_TAKEN).
 * - Rank three: Inspiring (the aura at GENERAL_INSPIRING_DAMAGE and GENERAL_INSPIRING_RELOAD) or Old
 *   soldier (he mends GENERAL_OLD_HEAL every GENERAL_OLD_HEAL_TICKS, and kills in his aura count twice
 *   toward veterancy).
 *
 * Merit and talents are lost when he falls (`generalFalls`, generals.ts): a replacement starts again.
 *
 * Morale (F3). Inside his aura suppression wears off GENERAL_STEADY_DECAY times as fast (infantry.ts).
 * When he falls his ground units within GENERAL_WAVER_RANGE waver for GENERAL_WAVER_TICKS (`Unit.waver`,
 * set by generalFalls): the time between their shots times GENERAL_WAVER_RELOAD (tick.ts), and with
 * Infantry Command their infantry held pinned down (here). A Rally clears it (generalOrders.ts).
 *
 * Pure, like the rest of src/sim: no Math.random, no clock.
 */
import { fieldGenerals, generalHas, generalOf, inAura } from './generals';
import { holding } from './generalOrders';
import { infantryCommandOn } from './fortify';
import {
  GENERAL_DIG_TAKEN,
  GENERAL_IRON_TAKEN,
  GENERAL_OLD_HEAL,
  GENERAL_OLD_HEAL_TICKS,
  GENERAL_RANK_MERIT,
  GENERAL_TALENT_CHOICES,
  GENERAL_TALENT_NAMES,
  GENERAL_WAVER_RELOAD,
  SUPPRESS_AT,
  UNITS,
  type GeneralTalent,
  type Owner,
} from './rules';
import { isEnemy } from './sides';
import { unitSpecOf } from './specs';
import { maxHpOf, tell } from './state';
import type { GameState, Unit } from './types';

export const isGeneralTalent = (t: unknown): t is GeneralTalent => typeof t === 'string' && GENERAL_TALENT_CHOICES.some(pair => (pair as string[]).includes(t));

/** The rank this much merit has reached: 0 to GENERAL_RANK_MERIT.length. */
export function rankForMerit(merit: number): number {
  let r = 0;
  while (r < GENERAL_RANK_MERIT.length && merit >= GENERAL_RANK_MERIT[r]) r++;
  return r;
}

/** This side's General's rank now (0 without one standing or with Generals off). */
export function generalRankOf(s: GameState, owner: Owner): number {
  const p = s.players[owner];
  return p?.generalMerit ? rankForMerit(p.generalMerit) : 0;
}

/** The two talents waiting for this side's pick, or null when none waits. */
export function pendingPick(s: GameState, owner: Owner): [GeneralTalent, GeneralTalent] | null {
  if (!fieldGenerals(s) || !generalOf(s, owner)) return null;
  const done = s.players[owner].generalTalents?.length ?? 0;
  return generalRankOf(s, owner) > done ? GENERAL_TALENT_CHOICES[done] : null;
}

/** Why this side cannot pick this talent now, or null. */
export function rankPickProblem(s: GameState, owner: Owner, pick: unknown): string | null {
  if (!fieldGenerals(s) || s.winner !== null || !s.players[owner]) return 'Not in this battle';
  if (!isGeneralTalent(pick)) return 'No such choice';
  if (!generalOf(s, owner)) return 'No General in the field';
  const pair = pendingPick(s, owner);
  if (!pair) return 'No rank to choose for';
  if (!pair.includes(pick)) return 'Not offered at this rank';
  return null;
}

/** Takes the pick on a state already copied (rankPickProblem said null). */
export function doRankPick(s: GameState, owner: Owner, pick: GeneralTalent): void {
  const p = s.players[owner];
  // Replaced, never pushed into: players are copied shallowly.
  p.generalTalents = [...(p.generalTalents ?? []), pick];
  tell(s, owner, `Your General takes ${GENERAL_TALENT_NAMES[pick]} at rank ${p.generalTalents.length}.`, 'good');
}

/**
 * From `credit` (tick.ts) when a unit inside an aura kills: the victim's price goes to its side's
 * General's merit, and with Old soldier the killer counts one more kill toward its veterancy. A new rank
 * is announced to the side with its two choices.
 */
export function generalKill(s: GameState, killer: Unit, victim: Unit): void {
  if (!fieldGenerals(s) || !inAura(s, killer) || !isEnemy(s, killer.owner, victim.owner)) return;
  if (!generalOf(s, killer.owner)) return;
  const p = s.players[killer.owner];
  const before = rankForMerit(p.generalMerit ?? 0);
  p.generalMerit = (p.generalMerit ?? 0) + unitSpecOf(s, victim).cost;
  const after = rankForMerit(p.generalMerit);
  if (after > before) {
    const [a, b] = GENERAL_TALENT_CHOICES[after - 1];
    tell(s, killer.owner, `Your General reaches rank ${after}: choose ${GENERAL_TALENT_NAMES[a]} or ${GENERAL_TALENT_NAMES[b]}.`, 'good');
  }
  if (generalHas(s, killer.owner, 'old')) killer.kills++;
}

/**
 * The rank's and morale's share of the damage this unit takes (damageTakenMul, research.ts): Iron will
 * on the General, Dig in on his units in his aura not on the move. Called only for a unit with an aura
 * mark, which exists only with Generals on.
 */
export function generalTakenMul(s: GameState, u: Unit): number {
  if (!inAura(s, u)) return 1;
  let mul = 1;
  if (u.kind === 'general' && generalHas(s, u.owner, 'iron')) mul *= GENERAL_IRON_TAKEN;
  if (u.order.type !== 'move' && generalHas(s, u.owner, 'dig')) mul *= GENERAL_DIG_TAKEN;
  return mul;
}

/** True while this unit wavers. */
export const wavering = (s: GameState, u: Unit): boolean => u.waver !== undefined && u.waver > s.tick;

/** The time between shots of a wavering unit: GENERAL_WAVER_RELOAD times its cooldown (tick.ts). */
export const waverReload = (cooldown: number): number => Math.max(1, Math.round(cooldown * GENERAL_WAVER_RELOAD));

/**
 * Once a tick, from step (tick.ts), with Generals on: spent waver marks taken off, wavering infantry held
 * pinned down with Infantry Command (never under Hold the line, never a steady kind or a hero), and an
 * Old soldier mending.
 */
export function generalRankStep(s: GameState): void {
  if (!fieldGenerals(s)) return;
  const pin = infantryCommandOn(s);
  for (const u of s.units) {
    if (u.waver === undefined) continue;
    if (u.waver <= s.tick || u.hp <= 0) {
      delete u.waver;
      continue;
    }
    const spec = UNITS[u.kind];
    if (pin && spec.category === 'infantry' && !spec.steady && !u.hero && !(u.holdUntil !== undefined && holding(s, u)) && (u.suppress ?? 0) < SUPPRESS_AT) u.suppress = SUPPRESS_AT;
  }
  if (s.tick % GENERAL_OLD_HEAL_TICKS !== 0) return;
  for (const p of s.players) {
    if (!p.generalTalents || !p.generalTalents.includes('old')) continue;
    const g = generalOf(s, p.owner);
    if (!g) continue;
    const max = maxHpOf(g);
    if (g.hp < max) g.hp = Math.min(max, g.hp + Math.max(1, Math.round(max * GENERAL_OLD_HEAL)));
  }
}

/**
 * migrateState's part for rank and morale, on the copy it builds: malformed merit, talents that do not
 * follow the offer at each rank or outrun the merit, and malformed waver marks are dropped, and all of
 * them without Generals on. A state without any is left as it was.
 */
export function migrateGeneralRank(out: GameState): void {
  const on = fieldGenerals(out);
  const badMerit = (m: unknown) => m !== undefined && (!on || !Number.isFinite(m) || (m as number) < 0);
  const badTalents = (ts: unknown, merit: unknown): boolean => {
    if (ts === undefined) return false;
    if (!on || !Array.isArray(ts) || ts.length === 0) return true;
    const rank = Number.isFinite(merit) ? rankForMerit(merit as number) : 0;
    return ts.length > rank || ts.some((t, i) => !GENERAL_TALENT_CHOICES[i] || !(GENERAL_TALENT_CHOICES[i] as unknown[]).includes(t));
  };
  if (out.players.some(p => badMerit(p.generalMerit) || badTalents(p.generalTalents, p.generalMerit))) {
    out.players = out.players.map(p => {
      const mBad = badMerit(p.generalMerit);
      const tBad = badTalents(p.generalTalents, mBad ? undefined : p.generalMerit);
      if (!mBad && !tBad) return p;
      const c = { ...p };
      if (mBad) delete c.generalMerit;
      if (tBad) delete c.generalTalents;
      return c;
    });
  }
  const badWaver = (v: unknown) => v !== undefined && (!on || !Number.isInteger(v) || (v as number) < 0);
  if (out.units.some(u => badWaver(u.waver))) {
    out.units = out.units.map(u => {
      if (!badWaver(u.waver)) return u;
      const c = { ...u };
      delete c.waver;
      return c;
    });
  }
}
