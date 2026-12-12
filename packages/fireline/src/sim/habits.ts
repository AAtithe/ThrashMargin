/**
 * What the commander remembers of a player between battles (2026-12-12, fireline-design.md).
 *
 * When a skirmish ends, the player's habits in it are measured from the finished battle (habitsOf) and
 * stored beside the save as `habits` (useSaves.ts, `stored`). The saves list carries them back
 * (api/game/index.ts reads `state->'habits'`), and the lobby folds the last few into one FoeProfile
 * (foeFromHabits) and passes it to the next battle as `setup.foe`. aiPlans.ts weights its draw by it:
 * a turtle meets more sieges, a greedy economy more raids, a ground army with no anti-air more bombers
 * and a player who never comes home more hammers at their Command Yard. Every plan stays possible.
 *
 * Each habit is a number from 0 to 1:
 *  - turtle: defences built early, and their share of what the player had standing at the end.
 *  - greed: the player's income through the middle game against the strongest enemy's.
 *  - antiAir: dedicated anti-air (flak, missiles at aircraft) as a share of the player's fighting value.
 *  - aggression: how early the player first destroyed an enemy structure, and how much of their value
 *    was army rather than buildings.
 *
 * Pure: a finished state in, numbers out. Nothing in a battle reads it.
 */
import { BUILDINGS, TICKS_PER_SECOND, type BuildingKind, type FoeProfile, type Weapon } from './rules';
import { decodeHistory } from './history';
import { buildingSpecOf, unitSpecOf } from './specs';
import { enemiesOf } from './sides';
import type { GameState } from './types';

export interface Habits {
  v: 1;
  turtle: number;
  greed: number;
  antiAir: number;
  aggression: number;
}

/** How many finished battles the lobby folds into the commander's memory. */
export const HABIT_BATTLES = 6;

const MIN = 60 * TICKS_PER_SECOND;
/** A battle shorter than this says too little about the player to remember. */
const SHORTEST = 6 * MIN;

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const round2 = (x: number): number => Math.round(clamp01(x) * 100) / 100;

/** A weapon built to bring down aircraft: it reaches the air and not the ground, or is flak or an air missile. */
const dedicatedAntiAir = (w: Weapon | undefined): boolean =>
  !!w && w.canHitAir === true && (w.canHitGround === false || w.kind === 'flak' || w.kind === 'aamissile');

/** The player's habits in a finished skirmish, or null when there is nothing honest to measure. */
export function habitsOf(s: GameState): Habits | null {
  if (s.winner === null || s.mission || s.planet || s.autopilot || !s.history || s.tick < SHORTEST) return null;
  const h = decodeHistory(s.history, s);
  if (!h || !h.sides[0]) return null;
  const me = h.sides[0];
  const foes = enemiesOf(s, 0);
  if (!foes.length) return null;

  // Turtle: the first defence's time, and defences' share of the structures standing at the end.
  let firstDefence = Infinity;
  for (const e of h.events) {
    if (e.side !== 0 || e.kind !== 'built') continue;
    const spec = BUILDINGS[e.what as BuildingKind];
    if (spec?.weapon && !spec.wall) {
      firstDefence = e.tick;
      break;
    }
  }
  let defences = 0, structures = 0;
  for (const b of s.buildings) {
    if (b.owner !== 0 || b.hp <= 0 || BUILDINGS[b.kind].wall) continue;
    const spec = buildingSpecOf(s, b);
    structures += spec.cost;
    if (spec.weapon) defences += spec.cost;
  }
  const early = firstDefence <= 6 * MIN ? 1 : firstDefence <= 10 * MIN ? 0.5 : 0;
  const turtle = 0.5 * early + 0.5 * clamp01(defences / Math.max(1, structures) / 0.3);

  // Greed: income from minute 5 to minute 20 (or the end), against the strongest enemy's.
  const from = h.ticks.findIndex(t => t > 5 * MIN);
  const to = h.ticks.findIndex(t => t > 20 * MIN);
  const span = (inc: number[]): number => inc.slice(from < 0 ? 0 : from, to < 0 ? inc.length : to).reduce((a, x) => a + x, 0);
  const mine = span(me.income);
  const theirs = Math.max(1, ...foes.map(o => (h.sides[o] ? span(h.sides[o].income) : 0)));
  const greed = clamp01((mine / theirs - 0.8) / 0.7);

  // Anti-air: dedicated anti-air as a share of fighting value, units and defences, at the end.
  let aa = 0, fighting = 0;
  for (const u of s.units) {
    if (u.owner !== 0 || u.hp <= 0) continue;
    const spec = unitSpecOf(s, u);
    if (!spec.weapon) continue;
    fighting += spec.cost;
    if (dedicatedAntiAir(spec.weapon)) aa += spec.cost;
  }
  for (const b of s.buildings) {
    if (b.owner !== 0 || b.hp <= 0) continue;
    const spec = buildingSpecOf(s, b);
    if (!spec.weapon) continue;
    fighting += spec.cost;
    if (dedicatedAntiAir(spec.weapon)) aa += spec.cost;
  }
  const antiAir = clamp01(aa / Math.max(1, fighting) / 0.15);

  // Aggression: the first enemy structure destroyed, and the army's share of the player's value.
  const kills = me.killed[4];
  const first = kills.findIndex(k => k > 0);
  const firstKill = first < 0 ? Infinity : h.ticks[first];
  const soon = firstKill === Infinity ? 0 : clamp01(1 - (firstKill - 6 * MIN) / (14 * MIN));
  const army = me.army.reduce((a, x) => a + x, 0), built = me.structures.reduce((a, x) => a + x, 0);
  const share = army / Math.max(1, army + built);
  const aggression = 0.6 * soon + 0.4 * clamp01((share - 0.3) / 0.4);

  return { v: 1, turtle: round2(turtle), greed: round2(greed), antiAir: round2(antiAir), aggression: round2(aggression) };
}

/** Habits as stored or sent by the server: kept only when well formed, else null. */
export function normaliseHabits(raw: unknown): Habits | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1) return null;
  const n = (k: string): number | null => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? round2(o[k] as number) : null);
  const turtle = n('turtle'), greed = n('greed'), antiAir = n('antiAir'), aggression = n('aggression');
  if (turtle === null || greed === null || antiAir === null || aggression === null) return null;
  return { v: 1, turtle, greed, antiAir, aggression };
}

/** The last few battles' habits (newest first) folded into what the commander remembers; null with none. */
export function foeFromHabits(list: readonly unknown[]): FoeProfile | null {
  const hs = list.map(normaliseHabits).filter((x): x is Habits => x !== null).slice(0, HABIT_BATTLES);
  if (!hs.length) return null;
  // Newer battles count more: the player is changing, and the commander should notice.
  let w = 0;
  const sum = { turtle: 0, greed: 0, antiAir: 0, aggression: 0 };
  hs.forEach((x, i) => {
    const k = 1 / (1 + 0.5 * i);
    w += k;
    sum.turtle += k * x.turtle;
    sum.greed += k * x.greed;
    sum.antiAir += k * x.antiAir;
    sum.aggression += k * x.aggression;
  });
  return { battles: hs.length, turtle: round2(sum.turtle / w), greed: round2(sum.greed / w), antiAir: round2(sum.antiAir / w), aggression: round2(sum.aggression / w) };
}
