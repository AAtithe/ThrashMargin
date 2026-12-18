/**
 * Long-game plans (2026-12-12, `setup.longPlans`). The owner wins at the hardest levels because the
 * computer plays one plan for the whole battle, and a player who can change theirs out-thinks one that
 * cannot. From PLAN_START on, each computer seat commits to one of four plans, kept hidden from the
 * player (no log line, no lobby text), and reviews it every PLAN_REVIEW ticks: a plan under which its
 * standing against its enemy has slipped by more than PLAN_SLIP is dropped for another it has not tried.
 *
 *  - Siege: artillery, missile carriers and Bastions, and every wave aimed at the defences first,
 *    to crack a turtle's line from out of its reach.
 *  - Strangle: fast units, bigger and more frequent raids, and every wave aimed at the economy:
 *    Refineries, Fuel Wells, Foundries, Farms, Depots and Quarters.
 *  - Skies: the air plan doubled, its research first, the bombers on the economy, and the waves
 *    at the production that would answer them.
 *  - Hammer: heavy armour, larger waves less often, and every wave at the Command Yard.
 *
 * The opening is still the character's (characters.ts, announced to the player); the plan is the
 * middle and late game's, and never announced. Which plan a seat opens with is drawn from the seed
 * text, weighted by what the commander remembers of this player (setup.foe, habits.ts), so the
 * same seed always meets the same plans and a replay is exact.
 *
 * Never in a mission or a War for the Planet battle; never with `setup.longPlans` off or absent, so
 * every battle set up before it plays exactly as before. Pure: no Math.random, no clock, no draw from
 * the battle's own stream (the picks come from the seed text, a salt and the count of switches).
 */
import { next, seedFromString } from './rng';
import { BUILDINGS, GAME_PACES, type BuildingKind, type DifficultySpec, type Owner, type UnitKind } from './rules';
import { isStructure, paceOf } from './state';
import { enemiesOf } from './sides';
import { buildingCentre } from './grid';
import { buildingSpecOf } from './specs';
import { teamArmyValue } from './aiStrength';
import type { Building, GameState } from './types';

export type PlanId = 'siege' | 'strangle' | 'skies' | 'hammer';
export const PLAN_IDS: PlanId[] = ['siege', 'strangle', 'skies', 'hammer'];

export interface PlanSpec {
  name: string;
  /** For the after-action review, once the battle is over: what the commander was doing. */
  line: string;
}

export const PLANS: Record<PlanId, PlanSpec> = {
  siege: { name: 'Siege', line: 'artillery and long guns, aimed at your defences first' },
  strangle: { name: 'Strangle', line: 'raids and waves at your Refineries, Fuel Wells, Farms and Depots' },
  skies: { name: 'Skies', line: 'an air war: Gunships and Bombers, their research first, bombs on your economy' },
  hammer: { name: 'Hammer', line: 'heavy armour in large waves, aimed at your Command Yard' },
};

/** When the plan takes over from the opening, at the quick pace (ten minutes); scaled by the pace's attack timing. */
export const PLAN_START = 6000;
/** How often a plan is reviewed (four minutes). */
export const PLAN_REVIEW = 2400;
/** A plan under which the standing (own value over the enemy's) fell below this share of where it began is dropped. */
export const PLAN_SLIP = 0.8;

/** Mixed into the seed for the picks ("PLAN"), so the battle's own stream is never touched. */
const PLAN_SALT = 0x504c414e;

/** Plans are in play: a skirmish set up with them, never a mission or a planet battle. */
export function plansOn(s: GameState): boolean {
  return !s.mission && !s.planet && s.setup?.longPlans === true;
}

/** The tick a seat's plan takes over, at this battle's pace. */
export function planStart(s: GameState): number {
  return Math.round(PLAN_START * GAME_PACES[paceOf(s)].attackMul);
}

/** The seat's plan now, or null (plans off, the opening not yet over, or side 0: the player's seat, whoever drives it). */
export function planOf(s: GameState, owner: Owner): PlanId | null {
  if (!plansOn(s)) return null;
  // Side 0 never plans, autopilot included: the ladder (ai-ladder.ts --plans) then pits a planning
  // commander against one that does not.
  if (owner === 0) return null;
  return s.ai[owner]?.plan?.id ?? null;
}

/** A side's standing: its army and structures by price. */
function worth(s: GameState, owner: Owner): number {
  let v = teamArmyValue(s, owner);
  for (const b of s.buildings) if (b.owner === owner && b.hp > 0 && isStructure(b)) v += buildingSpecOf(s, b).cost;
  return v;
}

/** Own standing over the strongest enemy's (1 is level). */
export function standing(s: GameState, owner: Owner): number {
  let foe = 0;
  for (const o of enemiesOf(s, owner)) foe = Math.max(foe, worth(s, o));
  return worth(s, owner) / Math.max(1, foe);
}

/**
 * The plan a seat draws: a walk from the seed text, the seat and the count of switches so far, over the
 * plans not yet tried, weighted by what the commander remembers of this player (planWeights).
 */
export function drawPlan(s: GameState, owner: Owner, tried: PlanId[], switches: number): PlanId {
  const open = PLAN_IDS.filter(p => !tried.includes(p));
  const pool = open.length ? open : PLAN_IDS.filter(p => p !== tried[tried.length - 1]);
  let r = (seedFromString(s.seedText) ^ PLAN_SALT ^ Math.imul(owner + 1, 0x9e3779b1) ^ Math.imul(switches + 1, 0x85ebca6b)) >>> 0;
  let v = 0;
  for (let i = 0; i < 3; i++) {
    const n = next(r);
    r = n.seed;
    v = n.value;
  }
  const w = planWeights(s);
  const total = pool.reduce((a, p) => a + w[p], 0);
  let roll = v * total;
  for (const p of pool) {
    roll -= w[p];
    if (roll < 0) return p;
  }
  return pool[pool.length - 1];
}

/**
 * How likely each plan is to be drawn. Even, unless the setup carries what the commander remembers of
 * this player (setup.foe): then the plans that beat their habits weigh more, and none ever goes to
 * nothing, so the player can never be sure which is coming.
 */
export function planWeights(s: GameState): Record<PlanId, number> {
  const w: Record<PlanId, number> = { siege: 1, strangle: 1, skies: 1, hammer: 1 };
  const foe = s.setup?.foe;
  if (!foe) return w;
  // A turtle (defences early and many) is cracked by a siege; a fast economy is starved; heavy ground
  // armies with little anti-air are hit from the sky; an army that never comes home is hammered at home.
  w.siege += 2 * clamp01(foe.turtle);
  w.strangle += 2 * clamp01(foe.greed);
  w.skies += 2 * clamp01(1 - foe.antiAir);
  w.hammer += 2 * clamp01(foe.aggression);
  return w;
}

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

/** Every decision: the plan taken up at the start, reviewed, and changed when it is failing. */
export function planStep(s: GameState, owner: Owner): void {
  if (!plansOn(s) || owner === 0) return;
  const mem = s.ai[owner];
  if (!mem || s.tick < planStart(s)) return;
  const now = standing(s, owner);
  const cur = mem.plan;
  if (!cur) {
    const id = drawPlan(s, owner, [], 0);
    mem.plan = { id, since: s.tick, base: now, tried: [id], switches: 0 };
    return;
  }
  if (s.tick - cur.since < PLAN_REVIEW) return;
  if (now < cur.base * PLAN_SLIP) {
    const switches = cur.switches + 1;
    const tried = cur.tried.length >= PLAN_IDS.length ? [cur.id] : cur.tried;
    const id = drawPlan(s, owner, tried, switches);
    mem.plan = { id, since: s.tick, base: now, tried: [...tried.filter(p => p !== id), id], switches };
  } else mem.plan = { ...cur, since: s.tick, base: now };
}

/**
 * For the after-action review, once the battle is over: the long-game plans a seat played, in the order
 * it took them up, or null when it never took one. Never shown while the battle runs.
 */
export function planStory(s: GameState, owner: Owner): string | null {
  const plan = owner === 0 ? undefined : s.ai[owner]?.plan;
  if (!plan) return null;
  const order = [...plan.tried.filter(p => p !== plan.id), plan.id];
  const parts = order.map(p => `${PLANS[p].name} (${PLANS[p].line})`);
  const changed = plan.switches > 0 ? `, changing plan ${plan.switches === 1 ? 'once' : `${plan.switches} times`} as its standing slipped` : '';
  return `Its long game: ${parts.join(', then ')}${changed}.`;
}

// ---- What each plan changes ------------------------------------------------------------------

/** The difficulty's numbers under the plan. No plan: `d` itself. */
export function planSpec(s: GameState, owner: Owner, d: DifficultySpec): DifficultySpec {
  const p = planOf(s, owner);
  const r = Math.round;
  switch (p) {
    case 'hammer':
      return { ...d, attackInterval: r(d.attackInterval * 1.25), firstWave: d.firstWave + 2, waveGrowth: d.waveGrowth + 1, waveCap: r(d.waveCap * 1.4) };
    case 'siege':
      return { ...d, attackInterval: r(d.attackInterval * 1.1), firstWave: d.firstWave + 1 };
    case 'strangle':
      return { ...d, attackInterval: r(d.attackInterval * 0.8), waveCap: Math.max(6, r(d.waveCap * 0.8)) };
    default:
      return d;
  }
}

/** The commander's tactics this file adjusts (a subset of ai.ts's Tactics). */
export interface PlanTactics {
  extraHaulers: number;
  raidSize: number;
  firstRaid: number;
  raidInterval: number;
  lateRefineries: number;
}

/** The tactics under the plan. No plan: `t` itself. */
export function planTactics<T extends PlanTactics>(s: GameState, owner: Owner, t: T): T {
  const p = planOf(s, owner);
  if (p === 'strangle') {
    const every = t.raidInterval > 0 ? t.raidInterval : 2400;
    return { ...t, raidSize: Math.max(4, t.raidSize + 3), firstRaid: Math.min(t.firstRaid || s.tick, s.tick), raidInterval: Math.round(every * 0.5) };
  }
  if (p === 'hammer') return { ...t, lateRefineries: t.lateRefineries + 1, extraHaulers: t.extraHaulers + 1 };
  return t;
}

/** How much each plan favours a kind, against the mix it is given (1: unchanged). */
const TASTE: Record<PlanId, Partial<Record<UnitKind, number>>> = {
  siege: { artillery: 3, missilecarrier: 2.5, bastion: 2, mortar: 2, rocketeer: 1.3, buggy: 0.4, raider: 0.5, flametank: 0.7 },
  strangle: { buggy: 2.5, raider: 2.5, flametank: 1.4, apc: 1.5, artillery: 0.5, bastion: 0.4, missilecarrier: 0.6 },
  skies: { rocketeer: 1.2, artillery: 0.7, bastion: 0.7 },
  hammer: { tank: 1.5, railtank: 3, rotarygun: 2.5, atomictank: 3, flametank: 1.2, buggy: 0.3, raider: 0.4, artillery: 0.7 },
};

/** Unit weights with the plan's taste applied. No plan: the same array. */
export function planMix(s: GameState, owner: Owner, choices: [UnitKind, number][]): [UnitKind, number][] {
  const p = planOf(s, owner);
  if (!p) return choices;
  const taste = TASTE[p];
  // Hammer brings the heavy vehicles into the mix before the late game does (aiTiers.ts LATE_HEAVY);
  // the commander still trains only those unlocked.
  const all: [UnitKind, number][] =
    p === 'hammer' && choices.some(([k]) => k === 'tank') ? [...choices, ...HAMMER_HEAVY.filter(([k]) => !choices.some(([c]) => c === k))] : choices;
  return all.map(([k, w]) => [k, w * (taste[k] ?? 1)]);
}

const HAMMER_HEAVY: [UnitKind, number][] = [
  ['railtank', 2],
  ['rotarygun', 2.5],
  ['atomictank', 1.5],
];

/** The air plan's numbers this file adjusts (a subset of aiAir.ts's AirTactics). */
export interface PlanAir {
  helipads: number;
  gunships: number;
  bombers: number;
  heavyBombers: number;
  bombEconomy?: boolean;
}

/** The air plan under Skies: twice the aircraft, the bombers on the economy. Otherwise `t` itself. */
export function planAir<T extends PlanAir>(s: GameState, owner: Owner, t: T): T {
  if (planOf(s, owner) !== 'skies') return t;
  return { ...t, helipads: t.helipads + 2, gunships: Math.max(2, t.gunships * 2), bombers: Math.max(2, t.bombers * 2), heavyBombers: t.heavyBombers + 1, bombEconomy: true };
}

/** Skies puts the air research first (aiAir.ts). */
export const planAirFirst = (s: GameState, owner: Owner): boolean => planOf(s, owner) === 'skies';

const DEFENCES = new Set<BuildingKind>((Object.keys(BUILDINGS) as BuildingKind[]).filter(k => !!BUILDINGS[k].weapon));
const ECONOMY = new Set<BuildingKind>(['refinery', 'fuelwell', 'foundry', 'farm', 'depot', 'quarters', 'munitions', 'power', /* Production chains */ 'plantation', 'synthrubber', 'kitchen', 'assembly']);
const PRODUCTION = new Set<BuildingKind>(['factory', 'barracks', 'airfield', 'helipad', 'shipyard', 'armourworks', 'protoworks']);

/**
 * Where a wave aims under the plan: the nearest of the structures the plan goes for, among the enemy's
 * (`enemy`, the side the wave is aimed at), else the target it was given. No plan: `target` itself.
 */
export function planTarget(s: GameState, owner: Owner, target: { x: number; y: number }, enemy: Building[], from: { x: number; y: number }): { x: number; y: number } {
  const p = planOf(s, owner);
  if (!p) return target;
  const want = (b: Building): boolean =>
    p === 'siege' ? DEFENCES.has(b.kind) : p === 'strangle' ? ECONOMY.has(b.kind) : p === 'skies' ? PRODUCTION.has(b.kind) : b.kind === 'hq' || b.kind === 'fieldyard';
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of enemy) {
    if (b.hp <= 0 || !want(b)) continue;
    const c = buildingCentre(b);
    const d = (c.x - from.x) ** 2 + (c.y - from.y) ** 2;
    if (d < bestD || (d === bestD && best && b.id < best.id)) {
      bestD = d;
      best = b;
    }
  }
  return best ? buildingCentre(best) : target;
}
