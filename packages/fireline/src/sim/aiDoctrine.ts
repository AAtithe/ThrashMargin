/**
 * The computer's doctrine General's signature power (fireline-heroes-design.md §5, D1; doctrine.ts):
 * `doctrinePlan`, called once per decision from the commander in ai.ts beside useStrikes. Does nothing
 * without the Generals' command or a doctrine. Deterministic: no draws.
 *
 * - Hale, Last Stand: when its base is under attack by AI_STAND_FOES or more armed enemies on its own ground.
 * - Voss, Iron Column: when an attacking wave with AI_COLUMN_VEHICLES or more vehicles is within
 *   AI_STRIKE_REACH of the enemy's structures, or when its base is attacked and as many of its vehicles
 *   are within AI_STRIKE_REACH of the fight (the column races to it).
 * - Kade, Feint: as a wave sets out, still far from the enemy, at the enemy structure farthest from
 *   the wave, so the enemy's alert pulls its defenders the wrong way.
 * - Ilse, Radar Jamming: as a wave closes on the enemy (or its aircraft are out), on the enemy's anti-air
 *   nearest the wave, else on its nearest structure.
 *
 * The counter is in the rules: a Feint that reaches the computer's base marks it hurt there (doctrine.ts),
 * so it sends its defenders to meet the phantoms, unless its own Spy or Intelligence Centre sees through
 * them; and a computer under Last Stand or Iron Column answers a pressed base with its own Last Stand.
 */
import { doctrineOn, onOwnGround, signatureOf } from './doctrine';
import { buildingCentre, dist } from './grid';
import { doPower, powerProblem } from './mission';
import { DOCTRINE_COMMIT_TICKS, DOCTRINE_COMMITTED, UNITS, hitsAir, type Owner } from './rules';
import { commitPlan } from './rivals';
import { isEnemy } from './sides';
import { buildingSpecOf, unitSpecOf } from './specs';
import { isStructure } from './state';
import type { Building, GameState, Unit } from './types';

interface Pt {
  x: number;
  y: number;
}

/** Last Stand: armed enemies on its own ground that make the computer call it. */
export const AI_STAND_FOES = 3;
/** Iron Column: vehicles in the wave that make it worth calling. */
export const AI_COLUMN_VEHICLES = 3;
/** Iron Column and Radar Jamming: the wave is within this many tiles of the enemy's nearest structure. */
export const AI_STRIKE_REACH = 22;
/** Feint: called while the wave is still at least this far from the enemy's nearest structure. */
export const AI_FEINT_FAR = 26;
/** Radar Jamming: anti-air within this many tiles of the wave is worth jamming first. */
export const AI_JAM_AA_REACH = 16;

const centreOf = (list: { x: number; y: number }[]): Pt => {
  let x = 0;
  let y = 0;
  for (const u of list) {
    x += u.x;
    y += u.y;
  }
  return { x: x / list.length, y: y / list.length };
};

function nearestStructure(list: Building[], at: Pt): { b: Building; d: number } | null {
  let best: { b: Building; d: number } | null = null;
  for (const b of list) {
    if (b.hp <= 0 || !isStructure(b)) continue;
    const c = buildingCentre(b);
    const d = dist(c.x, c.y, at.x, at.y);
    if (!best || d < best.d) best = { b, d };
  }
  return best;
}

/** The point the computer would call its signature power on now, or null to wait. Exported for the harness. */
export function doctrineAim(s: GameState, owner: Owner, home: Pt, enemy: Building[], foes: Unit[], wave: Unit[], threat: Pt | null): Pt | null {
  const p = signatureOf(s, owner);
  if (!p) return null;
  const out = wave.filter(u => u && u.hp > 0 && UNITS[u.kind].category !== 'air');
  const centre = out.length >= 3 ? centreOf(out) : null;
  const near = centre ? nearestStructure(enemy, centre) : null;
  if (p === 'laststand') {
    if (!threat) return null;
    let n = 0;
    for (const f of foes) {
      if (f.hp <= 0 || !unitSpecOf(s, f).weapon || UNITS[f.kind].category === 'air' || !isEnemy(s, owner, f.owner)) continue;
      if (onOwnGround(s, owner, f.x, f.y) && ++n >= AI_STAND_FOES) return home;
    }
    return null;
  }
  if (p === 'ironcolumn') {
    const vehicles = out.filter(u => UNITS[u.kind].category === 'vehicle').length;
    if (vehicles >= AI_COLUMN_VEHICLES && near && near.d <= AI_STRIKE_REACH) return home;
    if (!threat) return null;
    let n = 0;
    for (const u of s.units) if (u.owner === owner && u.hp > 0 && UNITS[u.kind].category === 'vehicle' && unitSpecOf(s, u).weapon && dist(u.x, u.y, threat.x, threat.y) <= AI_STRIKE_REACH && ++n >= AI_COLUMN_VEHICLES) return home;
    return null;
  }
  if (p === 'feint') {
    if (!centre || !near || near.d < AI_FEINT_FAR) return null;
    // The enemy structure farthest from where the wave will strike, near the enemy's own base.
    const anchor = buildingCentre(near.b);
    let best: Building | null = null;
    let bestD = -1;
    for (const b of enemy) {
      if (b.hp <= 0 || !isStructure(b)) continue;
      const c = buildingCentre(b);
      const d = dist(c.x, c.y, anchor.x, anchor.y);
      if (d > bestD && d < 30) {
        bestD = d;
        best = b;
      }
    }
    return best ? buildingCentre(best) : null;
  }
  if (p === 'jamming') {
    const air = s.units.some(u => u.owner === owner && u.hp > 0 && UNITS[u.kind].category === 'air' && u.order.type !== 'idle' && u.order.type !== 'rearm');
    const from = centre ?? (air ? home : null);
    if (!from || (centre && (!near || near.d > AI_STRIKE_REACH)) || (!centre && !air)) return null;
    // The enemy's anti-air nearest the wave, units and structures alike.
    let best: Pt | null = null;
    let bestD = AI_JAM_AA_REACH;
    for (const f of foes) {
      const w = unitSpecOf(s, f).weapon;
      if (f.hp <= 0 || !w || w.canHitAir !== true || !centre) continue;
      const d = dist(f.x, f.y, centre.x, centre.y);
      if (d < bestD) {
        bestD = d;
        best = { x: f.x, y: f.y };
      }
    }
    for (const b of enemy) {
      const w = b.hp > 0 ? buildingSpecOf(s, b).weapon : undefined;
      if (!w || !hitsAir(w) || !centre) continue;
      const c = buildingCentre(b);
      const d = dist(c.x, c.y, centre.x, centre.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best) return best;
    return near ? buildingCentre(near.b) : (nearestStructure(enemy, home) ? buildingCentre(nearestStructure(enemy, home)!.b) : null);
  }
  return null;
}

export function doctrinePlan(s: GameState, owner: Owner, home: Pt, enemy: Building[], foes: Unit[], wave: Unit[], threat: Pt | null): void {
  if (!doctrineOn(s)) return;
  const p = signatureOf(s, owner);
  if (!p) return;
  // heroes:D4. An aimed power is committed a minute ahead and called at its hour, where it was aimed
  // (rivals.ts): an enemy with a working Intelligence Centre reads it in the meantime.
  if (DOCTRINE_COMMITTED.includes(p)) {
    const left = s.powers?.[owner]?.[p];
    if (left === undefined) return;
    const plan = s.players[owner].sigPlan;
    if (plan) {
      if (left === 0 && s.tick >= plan.at && powerProblem(s, owner, p, plan.x, plan.y) === null) doPower(s, owner, p, plan.x, plan.y);
      return;
    }
    if (left > DOCTRINE_COMMIT_TICKS) return;
    const aim = doctrineAim(s, owner, home, enemy, foes, wave, threat);
    if (aim) commitPlan(s, owner, p, aim.x, aim.y);
    return;
  }
  if (s.powers?.[owner]?.[p] !== 0) return;
  const at = doctrineAim(s, owner, home, enemy, foes, wave, threat);
  if (at && powerProblem(s, owner, p, at.x, at.y) === null) doPower(s, owner, p, at.x, at.y);
}
