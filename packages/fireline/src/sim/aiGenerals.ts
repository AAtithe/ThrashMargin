/**
 * The computer's field General (fireline-round6-design.md, workstream C): `generalPlan`, called once
 * per decision from the commander in ai.ts. Does nothing unless Generals are on (fieldGenerals).
 *
 * - Recruits one once its first wave has gone, or after GENERAL_AI_AFTER ticks, saving for it in a
 *   fund in its memory (`generalFund`, the way aiEngineering.ts saves for an expansion).
 * - Keeps it with the main wave, a little behind the wave's centre on the side away from the enemy
 *   (behind the front rank, inside its aura's reach), and at the gathering point otherwise.
 * - Pulls it back home below GENERAL_RETREAT_BELOW of its health, and sends it out again only once
 *   it is back above GENERAL_RETURN_AT (a Medic or a Field Hospital may see to that).
 *
 * The wave, raid and retreat code in ai.ts leaves the General alone (keptBack). Deterministic: no
 * draws at all.
 */
import { stageDistance } from './aiScale';
import { canQueue, doFormationMove, doMove, doQueue } from './commands';
import { wellGuarded } from './bodyguard';
import { doPost, postOn, postProblem } from './commandPost';
import { distToBuilding } from './grid';
import { isDetected } from './spies';
import { isEnemy } from './sides';
import { squadById } from './formations';
import { fieldGenerals, generalOf, generalQueueable } from './generals';
import { fieldOrderPlan } from './aiGeneralOrders';
import { generalRankPlan } from './aiGeneralRank';
import { holdReplacement, prisonRaid } from './aiPrisoners';
import { dist, nearestPassable, occupancy } from './grid';
import {
  GENERAL_AI_BOX_EVERY,
  GENERAL_AI_BOX_GUARDS,
  GENERAL_AI_BOX_MEMORY,
  GENERAL_AI_BOX_REACH,
  GENERAL_GUARDS_FOIL,
  GENERAL_RETREAT_BELOW,
  GENERAL_RETURN_AT,
  UNITS,
  type Owner,
} from './rules';
import { costFor, hasBuilding, maxHpOf, unlocked, visibility } from './state';
import { unitSpecOf } from './specs';
import type { GameState, Unit } from './types';

interface Pt {
  x: number;
  y: number;
}

/** The computer waits this long for its first General unless its first wave goes sooner (8 minutes). */
export const GENERAL_AI_AFTER = 4800;
/** The share of its credits the computer puts by for its General at each decision until it can pay. */
export const GENERAL_AI_SAVE = 0.35;
/** How far behind the wave's centre the General keeps, in tiles. */
export const GENERAL_AI_BEHIND = 2.5;

const toward = (a: Pt, b: Pt, by: number): Pt => {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: a.x + ((b.x - a.x) / d) * by, y: a.y + ((b.y - a.y) / d) * by };
};

/** Where the computer's General should stand now, and whether it is pulling back. Exported for the harness. */
export function generalPost(s: GameState, owner: Owner, g: Unit, home: Pt, enemyHome: Pt): { at: Pt; back: boolean } {
  const mem = s.ai[owner];
  const share = g.hp / maxHpOf(g);
  const back = share < GENERAL_RETREAT_BELOW || (!!mem.generalBack && share < GENERAL_RETURN_AT);
  if (back) return { at: toward(home, enemyHome, 3), back };
  const alive = new Map(s.units.filter(u => u.owner === owner && u.hp > 0).map(u => [u.id, u]));
  const wave = (mem.waveIds ?? []).map(id => alive.get(id)).filter((u): u is Unit => !!u && UNITS[u.kind].category !== 'air');
  if (wave.length >= 2) {
    let x = 0;
    let y = 0;
    for (const u of wave) {
      x += u.x;
      y += u.y;
    }
    const centre = { x: x / wave.length, y: y / wave.length };
    // Out on the attack: behind the centre, away from the enemy. Gathering: at the centre.
    return { at: mem.wavePhase === 2 ? toward(centre, enemyHome, -GENERAL_AI_BEHIND) : centre, back };
  }
  return { at: toward(home, enemyHome, stageDistance(s)), back };
}

export function generalPlan(s: GameState, owner: Owner, home: Pt, enemyHome: Pt, units: Unit[]): void {
  if (!fieldGenerals(s)) return;
  // heroes:F2/F3. Its pick at a rank, a wavering wave pulled back, an enemy General in reach focused (aiGeneralRank.ts).
  generalRankPlan(s, owner, home, enemyHome, units);
  const mem = s.ai[owner];
  const g = units.find(u => u.kind === 'general' && u.hp > 0);
  if (!g) {
    if (mem.generalBack !== undefined) delete mem.generalBack;
    // heroes:F6. Held prisoner: a raid on the prison, unless its Commando is on it (aiPrisoners.ts).
    prisonRaid(s, owner, units, mem.waveIds ?? []);
    const p = s.players[owner];
    const due = mem.wave >= 1 || s.tick >= GENERAL_AI_AFTER;
    const queued = p.queues.infantry.some(q => q.kind === 'general');
    // Integration: never while the economy is broken (no refinery, or no hauler standing or queued).
    // The commander's raiseFunds cancels queued units to pay for a hauler; recruiting the General
    // again at once undid that every decision, and the infantry queue never moved (found in a
    // 100-minute battle with every option on).
    const broke =
      !hasBuilding(s, owner, 'refinery') || (!units.some(u => u.kind === 'hauler') && !p.queues.vehicle.some(q => q.kind === 'hauler'));
    // heroes:F6: and not while it still hopes to get its held General back (a replacement gives him up).
    if (!due || queued || broke || holdReplacement(s, owner) || !generalQueueable(s, owner) || !unlocked(s, owner, 'general')) {
      // Not wanted now (or already queued): any savings go back.
      if (mem.generalFund) {
        p.credits += mem.generalFund;
        delete mem.generalFund;
      }
      return;
    }
    // The commander spends whatever it holds on units, so the General is saved for: at each
    // decision a share of the credits goes into a fund in its memory until the price is there.
    const price = costFor(s, owner, 'general');
    const fund = mem.generalFund ?? 0;
    if (fund + p.credits < price) {
      const take = Math.floor(p.credits * GENERAL_AI_SAVE);
      p.credits -= take;
      mem.generalFund = fund + take;
      return;
    }
    p.credits += fund;
    delete mem.generalFund;
    if (canQueue(s, owner, 'infantry', 'general')) doQueue(s, owner, 'infantry', 'general');
    return;
  }
  const post = generalPost(s, owner, g, home, enemyHome);
  // heroes:F1. Its field orders: Hold, Charge or Rally when the moment comes (aiGeneralOrders.ts).
  fieldOrderPlan(s, owner, g, home);
  if (post.back) mem.generalBack = true;
  else if (mem.generalBack !== undefined) delete mem.generalBack;
  // heroes:F5. With the command post: posted at home while no attack is out, or while he recovers (commandPost.ts).
  if (postPlan(s, owner, g, post.back)) return;
  // heroes:F4. An enemy Spy seen lately: the General goes boxed by his guards (bodyguard.ts).
  noteSpies(s, owner);
  if (!post.back && boxGeneral(s, owner, g, post.at, units)) return;
  // Integration (section 7): leading its wave's squad, the General goes where the squad goes. Pulling
  // back still takes it out (a plain move of one member leaves the squad).
  if (!post.back && squadById(s, g.squad)) return;
  const far = post.back ? 2 : 3;
  if (dist(g.x, g.y, post.at.x, post.at.y) <= far) return;
  // Already on its way there: leave the path alone.
  if (g.order.type === 'move' && dist(g.order.x, g.order.y, post.at.x, post.at.y) <= 1.5) return;
  const occ = occupancy(s);
  const k = nearestPassable(s, occ, post.at.x, post.at.y, 6);
  if (k < 0) return;
  doMove(s, owner, [g.id], (k % s.mapW) + 0.5, Math.floor(k / s.mapW) + 0.5, false);
}

/** How near the wave's middle the General must be to lead it (tiles). */
export const GENERAL_AI_LEAD_WITHIN = 12;

/**
 * Integration (fireline-round6-design.md section 7): the General's id when it should lead this wave's
 * formation move (Generals on, standing, not pulling back, and near the wave), otherwise none. The
 * commander adds it to the ids of its formation moves, so the squad is formed with the General at
 * its head (squadLeader) and keeps tighter.
 */
export function generalLeads(s: GameState, owner: Owner, waveIds: number[]): number[] {
  if (!fieldGenerals(s) || s.ai[owner].generalBack) return [];
  const g = generalOf(s, owner);
  if (!g) return [];
  // heroes:F4. Boxed against a Spy, he keeps his guards and follows the wave in his box (boxGeneral).
  if (spyWary(s, owner) && wellGuarded(s, g)) return [];
  const ids = new Set(waveIds);
  const wave = s.units.filter(u => ids.has(u.id) && u.hp > 0 && UNITS[u.kind].category !== 'air');
  if (wave.length < 2) return [];
  let x = 0;
  let y = 0;
  for (const u of wave) {
    x += u.x;
    y += u.y;
  }
  return dist(g.x, g.y, x / wave.length, y / wave.length) <= GENERAL_AI_LEAD_WITHIN ? [g.id] : [];
}

// ---- heroes:F4. The bodyguard (fireline-heroes-design.md §4 F4) -------------------------------------

/** True while the computer remembers an enemy Spy seen within GENERAL_AI_BOX_MEMORY. */
export const spyWary = (s: GameState, owner: Owner): boolean => {
  const at = s.ai[owner]?.spySeenAt;
  return at !== undefined && s.tick - at <= GENERAL_AI_BOX_MEMORY;
};

/** Notes, in its memory, any enemy Spy the computer can see now: one whose cover is blown or that its Spy or Intelligence Centre has spotted, on a tile in its sight. */
export function noteSpies(s: GameState, owner: Owner): void {
  let vis: Uint8Array | null = null;
  for (const u of s.units) {
    if (u.kind !== 'spy' || u.hp <= 0 || !isEnemy(s, owner, u.owner) || !isDetected(s, u, owner)) continue;
    vis ??= visibility(s, owner);
    if (vis[Math.floor(u.y) * s.mapW + Math.floor(u.x)] !== 1) continue;
    s.ai[owner].spySeenAt = s.tick;
    return;
  }
}

/** Its armed ground units that could guard the General: within GENERAL_AI_BOX_REACH of him, no hero, no Spy, not at work; outside its wave first, nearest first. */
export function boxGuards(s: GameState, owner: Owner, g: Unit, units: Unit[]): Unit[] {
  const wave = new Set(s.ai[owner].waveIds ?? []);
  const r2 = GENERAL_AI_BOX_REACH * GENERAL_AI_BOX_REACH;
  const cands = units.filter(u => {
    if (u.hp <= 0 || u.id === g.id || u.hero || u.kind === 'spy' || u.kind === 'general') return false;
    const cat = UNITS[u.kind].category;
    if (cat === 'air' || cat === 'naval' || !unitSpecOf(s, u).weapon || u.order.type === 'harvest') return false;
    return (u.x - g.x) ** 2 + (u.y - g.y) ** 2 <= r2;
  });
  const d = (u: Unit) => (u.x - g.x) ** 2 + (u.y - g.y) ** 2;
  cands.sort((a, b) => Number(wave.has(a.id)) - Number(wave.has(b.id)) || d(a) - d(b) || a.id - b.id);
  return cands.slice(0, GENERAL_AI_BOX_GUARDS);
}

/**
 * While it remembers an enemy Spy, the computer boxes its General: a box formation of him and up to
 * GENERAL_AI_BOX_GUARDS of its armed ground units near him, sent to his post, so two or more stand within
 * GENERAL_GUARD_RANGE and a Spy's knife fails (bodyguard.ts). Already boxed, the box follows his post. At
 * most every GENERAL_AI_BOX_EVERY. True when it has taken charge of him this decision. Not on Easy.
 */
export function boxGeneral(s: GameState, owner: Owner, g: Unit, at: Pt, units: Unit[]): boolean {
  if (s.difficulty === 'easy' || !spyWary(s, owner)) return false;
  const mem = s.ai[owner];
  const ready = mem.boxAt === undefined || s.tick - mem.boxAt >= GENERAL_AI_BOX_EVERY;
  const occ = occupancy(s);
  const k = nearestPassable(s, occ, at.x, at.y, 6);
  const to = k < 0 ? { x: g.x, y: g.y } : { x: (k % s.mapW) + 0.5, y: Math.floor(k / s.mapW) + 0.5 };
  if (wellGuarded(s, g)) {
    const squad = squadById(s, g.squad);
    if (ready && squad && dist(g.x, g.y, to.x, to.y) > 6) {
      doFormationMove(s, owner, squad.members, to.x, to.y, false, 'box');
      mem.boxAt = s.tick;
    }
    return true;
  }
  if (!ready) return false;
  const guards = boxGuards(s, owner, g, units);
  if (guards.length < GENERAL_GUARDS_FOIL) return false;
  doFormationMove(s, owner, [g.id, ...guards.map(u => u.id)], to.x, to.y, false, 'box');
  mem.boxAt = s.tick;
  return true;
}

// ---- heroes:F5. The command post (fireline-heroes-design.md §4 F5) -----------------------------------

/**
 * With the command post on (not on Easy): the computer keeps its General posted in his nearest Command
 * Yard or Uplink while no attack of its is out, or while he recovers, walking him there first; once its
 * wave is on the attack (and he is well) it leaves him to generalPlan, whose move brings him out. True
 * when it has taken charge of him this decision.
 */
export function postPlan(s: GameState, owner: Owner, g: Unit, back: boolean): boolean {
  if (!postOn(s) || s.difficulty === 'easy') return false;
  const want = back || s.ai[owner].wavePhase !== 2;
  if (g.posted !== undefined) return want;
  if (!want) return false;
  let best: { id: number; x: number; y: number; d: number } | null = null;
  for (const b of s.buildings) {
    if (b.owner !== owner || b.hp <= 0 || (b.kind !== 'hq' && b.kind !== 'uplink')) continue;
    const d = distToBuilding(g.x, g.y, b);
    if (!best || d < best.d) best = { id: b.id, x: b.x, y: b.y, d };
  }
  if (!best) return false;
  if (postProblem(s, owner, best.id) === null) {
    doPost(s, owner, best.id);
    return true;
  }
  // Walk him to the structure's door: the nearest open ground beside it.
  if (g.order.type === 'move' && dist(g.order.x, g.order.y, best.x + 1, best.y + 1) <= 5) return true;
  const occ = occupancy(s);
  const k = nearestPassable(s, occ, best.x + 1, best.y + 1, 6);
  if (k < 0) return false;
  doMove(s, owner, [g.id], (k % s.mapW) + 0.5, Math.floor(k / s.mapW) + 0.5, false);
  return true;
}
