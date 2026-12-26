/**
 * The computer and the field General's rank and morale (fireline-heroes-design.md §4 F2, F3), called
 * from generalPlan (aiGenerals.ts) once per decision. Nothing unless Generals are on.
 *
 * - Its pick at each rank follows its commander's character (RANK_PICKS); a side without one picks as
 *   Steady does.
 * - A wave out on the attack with AI_WAVER_SHARE or more of its members wavering is pulled back to the
 *   staging point, the way a broken wave is (ai.ts), and the next wave comes a little sooner.
 * - Its armed ground units with an enemy General in sight and within their weapon's reach plus
 *   AI_FOCUS_SLACK turn their fire on him (not on Easy).
 *
 * Its Spy going for a ranked General first is in aiHeroes.ts (preyFor). Deterministic: no draws.
 */
import { stageDistance } from './aiScale';
import { characterOf, type CharacterId } from './characters';
import { doAttack, doMove } from './commands';
import { fieldGenerals, generalOf } from './generals';
import { doRankPick, pendingPick, wavering } from './generalRank';
import { dist, nearestPassable, occupancy } from './grid';
import { GENERAL_WAVER_TICKS, UNITS, type GeneralTalent, type Owner } from './rules';
import { isEnemy, sidesOf } from './sides';
import { unitSpecOf } from './specs';
import { visibility } from './state';
import type { GameState, Unit } from './types';

interface Pt {
  x: number;
  y: number;
}

/** The computer's talent at each rank by its character: a Bulwark keeps its General alive and digs in, a Striker spreads and speeds its orders. */
export const RANK_PICKS: Record<CharacterId, [GeneralTalent, GeneralTalent, GeneralTalent]> = {
  steady: ['wide', 'staff', 'inspiring'],
  striker: ['wide', 'staff', 'inspiring'],
  bulwark: ['iron', 'dig', 'old'],
  hunter: ['iron', 'staff', 'inspiring'],
  builder: ['wide', 'dig', 'old'],
};

/** A wave is pulled back when at least this share of its members waver (and at least AI_WAVER_MIN). */
export const AI_WAVER_SHARE = 0.5;
export const AI_WAVER_MIN = 2;
/** Its units turn on an enemy General within their weapon's reach plus this many tiles. */
export const AI_FOCUS_SLACK = 3;

/** The talent this side's computer takes at the rank waiting, or null. Exported for the harness. */
export function rankPickChoice(s: GameState, owner: Owner): GeneralTalent | null {
  const pair = pendingPick(s, owner);
  if (!pair) return null;
  const rank = s.players[owner].generalTalents?.length ?? 0;
  const want = RANK_PICKS[characterOf(s, owner) ?? 'steady'][rank];
  return pair.includes(want) ? want : pair[0];
}

/** True when this side's wave out on the attack wavers enough to be pulled back. Exported for the harness. */
export function waveWavers(s: GameState, owner: Owner): boolean {
  const mem = s.ai[owner];
  if (!mem || mem.wavePhase !== 2) return false;
  const ids = new Set(mem.waveIds);
  let n = 0;
  let w = 0;
  for (const u of s.units) {
    if (!ids.has(u.id) || u.hp <= 0) continue;
    n++;
    if (wavering(s, u)) w++;
  }
  return w >= AI_WAVER_MIN && w >= n * AI_WAVER_SHARE;
}

/** The enemy General each of its units should turn on: unit id to General id. Exported for the harness. */
export function focusTargets(s: GameState, owner: Owner, units: Unit[]): Map<number, number> {
  const out = new Map<number, number>();
  const diff = owner === 0 && s.autopilotDifficulty ? s.autopilotDifficulty : s.difficulty;
  if (diff === 'easy') return out;
  const seen = visibility(s, owner);
  const marks: Unit[] = [];
  for (const o of sidesOf(s)) {
    if (o === owner || !isEnemy(s, owner, o)) continue;
    const g = generalOf(s, o);
    // heroes:F5: not one in his command post, out of the fight.
    if (g && g.posted === undefined && seen[Math.floor(g.y) * s.mapW + Math.floor(g.x)] === 1) marks.push(g);
  }
  if (!marks.length) return out;
  for (const u of units) {
    if (u.hp <= 0 || u.kind === 'general' || u.kind === 'spy' || UNITS[u.kind].category === 'air') continue;
    const w = unitSpecOf(s, u).weapon;
    if (!w) continue;
    let best: Unit | null = null;
    let bestD = w.range + AI_FOCUS_SLACK;
    for (const g of marks) {
      const d = dist(u.x, u.y, g.x, g.y);
      if (d <= bestD) {
        bestD = d;
        best = g;
      }
    }
    if (best && !(u.order.type === 'attack' && u.order.target === best.id)) out.set(u.id, best.id);
  }
  return out;
}

const toward = (a: Pt, b: Pt, by: number): Pt => {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: a.x + ((b.x - a.x) / d) * by, y: a.y + ((b.y - a.y) / d) * by };
};

export function generalRankPlan(s: GameState, owner: Owner, home: Pt, enemyHome: Pt, units: Unit[]): void {
  if (!fieldGenerals(s)) return;
  // Its pick at a rank.
  const pick = rankPickChoice(s, owner);
  if (pick) doRankPick(s, owner, pick);
  // A wavering wave comes back to the staging point and joins the next.
  const mem = s.ai[owner];
  if (waveWavers(s, owner)) {
    const at = toward(home, enemyHome, stageDistance(s));
    const k = nearestPassable(s, occupancy(s), at.x, at.y, 6);
    const ids = mem.waveIds.filter(id => units.some(u => u.id === id && u.hp > 0));
    if (k >= 0 && ids.length) doMove(s, owner, ids, (k % s.mapW) + 0.5, Math.floor(k / s.mapW) + 0.5, false);
    mem.waveIds = [];
    mem.wavePhase = 0;
    mem.nextAttack = Math.min(mem.nextAttack, s.tick + GENERAL_WAVER_TICKS * 2);
  }
  // An enemy General in reach draws its fire.
  const focus = focusTargets(s, owner, units);
  const byTarget = new Map<number, number[]>();
  for (const [u, g] of focus) byTarget.set(g, [...(byTarget.get(g) ?? []), u]);
  for (const [g, ids] of byTarget) doAttack(s, owner, ids, g);
}
