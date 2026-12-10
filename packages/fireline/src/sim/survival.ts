/**
 * Survival (2026-12-10, `setup.survival`): a skirmish with no enemy base. The player builds as in any
 * battle; the enemy comes in waves from the map's edges, each larger and heavier than the last, without
 * end. The battle ends only when the player's last structure falls, and the score is how long the base
 * held and how many waves it broke.
 *
 * Pure: no Math.random, no clock. The waves draw from their own seed (`SurvivalState.seed`, from the
 * battle's seed text and a salt), never from the battle's own stream, so turning survival on changes
 * nothing about how anything else rolls. Absent `s.survival`: every function here is a no-op.
 *
 * Bounded: a wave is at most WAVE_MAX units and the enemy at most LIVE_MAX alive at once (a wave due
 * while the field is that full waits), so a very long run neither slows the page nor swells the save.
 */
import { buildingCentre, dist } from './grid';
import { placeUnits } from './mission';
import { next, seedFromString } from './rng';
import { TICKS_PER_SECOND, UNITS, type Owner, type UnitKind } from './rules';
import { isStructure } from './state';
import type { GameState, Unit } from './types';

export interface SurvivalState {
  /** The waves' own stream. */
  seed: number;
  /** Waves sent so far. */
  wave: number;
  /** The tick the next wave is due. */
  nextAt: number;
  /** Waves broken: every unit of the wave destroyed. */
  held: number;
  /** Ids of the units still alive from the oldest waves not yet broken, by wave: [wave, ids][]. */
  open: [number, number[]][];
  /** Enemy units destroyed in all. */
  kills: number;
  /** The tick the base fell, once it has. */
  endedAt?: number;
}

/** The enemy's seat: the waves are side 1's. */
export const HORDE: Owner = 1;
/** The first wave: three minutes in, time to stand up a refinery, a barracks and a few defenders. */
export const FIRST_WAVE_TICKS = 180 * TICKS_PER_SECOND;
/** The gap between waves, falling from 90 to 45 seconds as the waves go on. */
export const WAVE_GAP_START = 90 * TICKS_PER_SECOND;
export const WAVE_GAP_MIN = 45 * TICKS_PER_SECOND;
/** At most this many units in one wave, and this many alive at once. */
export const WAVE_MAX = 36;
export const LIVE_MAX = 90;
/** A wave due while the field is full is looked at again after this long. */
const FULL_RETRY = 10 * TICKS_PER_SECOND;
/** Idle wave units are sent at the base again this often. */
const RETARGET_TICKS = 5 * TICKS_PER_SECOND;
/** The player's reward for a broken wave: this much per wave number. */
export const HELD_REWARD = 150;
const SALT = 0x53555256; // "SURV"

/** How hard the waves come, by difficulty: their value against the base line. */
const DIFF_MUL: Record<string, number> = { easy: 0.7, normal: 1, hard: 1.35 };

/** Each kind's first wave, and its value in the wave's budget (about its price). */
const ROSTER: { kind: UnitKind; from: number; advanced?: boolean }[] = [
  { kind: 'rifleman', from: 1 },
  { kind: 'buggy', from: 1 },
  { kind: 'rocketeer', from: 3 },
  { kind: 'tank', from: 3 },
  { kind: 'grenadier', from: 5, advanced: true },
  { kind: 'artillery', from: 6 },
  { kind: 'flametank', from: 8, advanced: true },
  { kind: 'missilecarrier', from: 11, advanced: true },
  { kind: 'bastion', from: 14, advanced: true },
];

export const survivalOn = (s: GameState): boolean => !!s.survival;

/** Survival's opening state, for createInitialState. */
export function startSurvival(s: GameState): void {
  s.survival = { seed: (seedFromString(s.seedText) ^ SALT) >>> 0, wave: 0, nextAt: FIRST_WAVE_TICKS, held: 0, open: [], kills: 0 };
}

/** The gap after wave n. */
export function waveGap(n: number): number {
  return Math.max(WAVE_GAP_MIN, WAVE_GAP_START - (n - 1) * 3 * TICKS_PER_SECOND);
}

/** Wave n's budget in credits, by difficulty: grows a little faster than linearly. */
export function waveBudget(n: number, difficulty: string): number {
  return Math.round((300 + 280 * n * (1 + n / 14)) * (DIFF_MUL[difficulty] ?? 1));
}

/** The kinds open to wave n. */
export function rosterFor(n: number, advanced: boolean): UnitKind[] {
  return ROSTER.filter(r => n >= r.from && (advanced || !r.advanced)).map(r => r.kind);
}

/** Wave n's units, drawn from the survival stream: pure in (seed, n). Returns the kinds and the seed after. */
export function composeWave(seed: number, n: number, difficulty: string, advanced: boolean): { kinds: UnitKind[]; seed: number } {
  const roster = rosterFor(n, advanced);
  let budget = waveBudget(n, difficulty);
  const kinds: UnitKind[] = [];
  let r = seed;
  const cheapest = Math.min(...roster.map(k => UNITS[k].cost));
  while (budget >= cheapest && kinds.length < WAVE_MAX) {
    const d = next(r);
    r = d.seed;
    // Later kinds are likelier as the waves go on: weight by how long each has been open.
    const weights = roster.map(k => 1 + Math.max(0, n - ROSTER.find(x => x.kind === k)!.from) * 0.35);
    const total = weights.reduce((a, b) => a + b, 0);
    let x = d.value * total;
    let pick = roster[roster.length - 1];
    for (let i = 0; i < roster.length; i++) {
      x -= weights[i];
      if (x < 0) {
        pick = roster[i];
        break;
      }
    }
    if (UNITS[pick].cost > budget) pick = roster.filter(k => UNITS[k].cost <= budget).sort((a, b) => UNITS[b].cost - UNITS[a].cost)[0] ?? pick;
    if (UNITS[pick].cost > budget) break;
    budget -= UNITS[pick].cost;
    kinds.push(pick);
  }
  if (!kinds.length) kinds.push(roster[0]);
  return { kinds, seed: r };
}

/** Where the waves come in: the far start first, then by turns the corners and edge mid-points away from the player. */
export function entryPoints(s: GameState): { x: number; y: number }[] {
  const home = s.starts?.[0] ?? { x: 2, y: 2 };
  const W = s.mapW;
  const H = s.mapH;
  const m = 3;
  const all = [
    s.starts?.[1] ?? { x: W - m, y: H - m },
    { x: W - m, y: m },
    { x: m, y: H - m },
    { x: W / 2, y: m },
    { x: W / 2, y: H - m },
    { x: m, y: H / 2 },
    { x: W - m, y: H / 2 },
  ];
  const far = Math.max(W, H) * 0.45;
  return all.filter((p, i) => i === 0 || dist(p.x, p.y, home.x, home.y) >= far);
}

/** The player's structure nearest (x, y), or null when none stands. */
function nearestBase(s: GameState, x: number, y: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== 0 || b.hp <= 0 || !isStructure(b)) continue;
    const c = buildingCentre(b);
    const d = dist(x, y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function sendIn(s: GameState, units: Unit[]): void {
  for (const u of units) {
    const t = nearestBase(s, u.x, u.y);
    if (!t) return;
    u.order = UNITS[u.kind].weapon ? { type: 'attackMove', x: t.x, y: t.y } : { type: 'move', x: t.x, y: t.y };
  }
}

/** One tick of survival: waves due, idle wave units sent in, broken waves counted and paid. */
export function survivalStep(s: GameState, say: (s: GameState, text: string, tone: 'info' | 'good' | 'bad') => void): void {
  const sv = s.survival;
  if (!sv || s.winner !== null) return;
  const alive = new Map<number, Unit>();
  for (const u of s.units) if (u.owner === HORDE && u.hp > 0) alive.set(u.id, u);

  // Broken waves: every unit gone. Kills counted as they fall.
  let broken = 0;
  for (const entry of sv.open) {
    const before = entry[1].length;
    entry[1] = entry[1].filter(id => alive.has(id));
    sv.kills += before - entry[1].length;
  }
  while (sv.open.length && sv.open[0][1].length === 0) {
    const [n] = sv.open.shift()!;
    sv.held = Math.max(sv.held, n);
    s.players[0].credits += HELD_REWARD * n;
    broken = n;
  }
  if (broken) say(s, `Wave ${broken} broken. ${HELD_REWARD * broken} credits from the reserve.`, 'good');

  // The next wave.
  if (s.tick >= sv.nextAt) {
    if (alive.size >= LIVE_MAX) sv.nextAt = s.tick + FULL_RETRY;
    else {
      const n = sv.wave + 1;
      const c = composeWave(sv.seed, n, s.difficulty, s.setup?.tech === 'advanced');
      sv.seed = c.seed;
      const room = Math.max(1, LIVE_MAX - alive.size);
      const kinds = c.kinds.slice(0, room);
      const points = entryPoints(s);
      // From wave 6 a second entry, from wave 12 a third: the base must face more than one way.
      const lanes = n >= 12 ? 3 : n >= 6 ? 2 : 1;
      const d = next(sv.seed);
      sv.seed = d.seed;
      const first = Math.floor(d.value * points.length);
      const ids: number[] = [];
      for (let lane = 0; lane < lanes; lane++) {
        const p = points[(first + lane) % points.length];
        const share = kinds.filter((_, i) => i % lanes === lane);
        const placed = placeUnits(s, HORDE, share, p.x, p.y);
        sendIn(s, placed);
        for (const u of placed) ids.push(u.id);
      }
      sv.wave = n;
      sv.nextAt = s.tick + waveGap(n);
      if (ids.length) sv.open.push([n, ids]);
      say(s, lanes > 1 ? `Wave ${n}: ${ids.length} units, from ${lanes} directions.` : `Wave ${n}: ${ids.length} units inbound.`, 'bad');
    }
  }

  // Idle wave units go at the nearest structure again.
  if (s.tick % RETARGET_TICKS === 0) sendIn(s, [...alive.values()].filter(u => u.order.type === 'idle'));
}

/** The battle's end in survival: only a loss, when the player's last structure falls. True when it decided. */
export function survivalVictory(s: GameState, say: (s: GameState, text: string, tone: 'info' | 'good' | 'bad') => void): boolean {
  const sv = s.survival!;
  if (s.buildings.some(b => b.owner === 0 && b.hp > 0 && isStructure(b))) return true;
  s.winner = HORDE;
  sv.endedAt = s.tick;
  say(s, `The base has fallen. Held ${survivalTime(sv.endedAt)} and broke ${sv.held} wave${sv.held === 1 ? '' : 's'}.`, 'bad');
  return true;
}

/** A tick count as minutes and seconds ("12:05"). */
export function survivalTime(ticks: number): string {
  const sec = Math.floor(ticks / TICKS_PER_SECOND);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** The run's score: seconds held, plus a minute for every wave broken. */
export function survivalScore(s: GameState): number {
  const sv = s.survival;
  if (!sv) return 0;
  return Math.floor((sv.endedAt ?? s.tick) / TICKS_PER_SECOND) + sv.held * 60;
}
