/**
 * Air Command (round 9, setup.airCommand; fireline-round9-air.md section 2). The pure queries the
 * simulation and the client read: aircraft places (Helipads and Airfields), radar cover, the Jammer's
 * field and Air superiority, and the one step that runs each tick (radar warnings, and the Air strike's
 * fighters leaving the map). The aircraft rules themselves are in air.ts.
 *
 * Pure like the rest of src/sim/: no clock and no dice. Without Air Command no Airfield, Radar
 * Station, Jammer or Air superiority can exist, so every query here answers exactly as the game did
 * before round 9 (a Helipad's two places, no radar, no jamming, a multiplier of 1).
 */
import { buildingCentre, dist } from './grid';
import {
  AIRFIELD_SLOTS,
  AIR_SUPERIORITY_DAMAGE,
  AIR_SUPERIORITY_KINDS,
  HELIPAD_SLOTS,
  JAM_DAMAGE,
  JAM_RADIUS,
  RADAR_RANGE,
  RADAR_WARN_GAP,
  UNITS,
  type BuildingKind,
  type Owner,
  type UnitKind,
} from './rules';
import { airCommandOn } from './fortify';
import { isAlly, isEnemy } from './sides';
import { alarm, powerOf } from './state';
import type { Building, GameState, Unit } from './types';

export { airCommandOn } from './fortify';

/** True for a structure kind aircraft are based on: the Helipad, and Air Command's Airfield. */
export const isPadKind = (kind: BuildingKind): boolean => kind === 'helipad' || kind === 'airfield';

/** Aircraft places this structure serves: an Airfield four, a Helipad two. */
export const padSlotsOf = (b: Building): number => (b.kind === 'airfield' ? AIRFIELD_SLOTS : HELIPAD_SLOTS);

/** True when an aircraft of this kind may be based here: jets (the Strike Fighter, the Jammer) only on an Airfield. */
export const padFits = (b: Building, kind: UnitKind): boolean => b.kind === 'airfield' || !UNITS[kind].jet;

/** True for an aircraft flying the Air strike (it belongs to no pad, takes no orders and leaves after its pass). */
export const onSortie = (u: Unit): boolean => !!u.sortie;

/** True for a Jammer off its pad (parked on an Airfield it jams nothing). */
const jamming = (u: Unit): boolean => u.hp > 0 && !!UNITS[u.kind].jammer && u.order.type !== 'rearm';

/** True when (x, y) lies inside the field of a Jammer flown by an enemy of `owner`. */
export function jammedAt(s: GameState, owner: Owner, x: number, y: number): boolean {
  for (const j of s.units) {
    if (!jamming(j) || !isEnemy(s, owner, j.owner)) continue;
    if (Math.abs(j.x - x) <= JAM_RADIUS && Math.abs(j.y - y) <= JAM_RADIUS && dist(j.x, j.y, x, y) <= JAM_RADIUS) return true;
  }
  return false;
}

/**
 * What anti-air fired by `owner` from (sx, sy) does: JAM_DAMAGE inside an enemy Jammer's field, else 1.
 * The caller asks only for a shot at an aircraft with a weapon that reaches the air (tick.ts fire).
 */
export function jamMulAt(s: GameState, owner: Owner, sx: number, sy: number): number {
  if (!airCommandOn(s)) return 1;
  return jammedAt(s, owner, sx, sy) ? JAM_DAMAGE : 1;
}

/** A standing Radar Station of this side's team that works: powered, and not blinded by an enemy Jammer. */
function workingRadars(s: GameState, by: Owner): Building[] {
  const out: Building[] = [];
  const low = new Map<Owner, boolean>();
  for (const b of s.buildings) {
    if (b.kind !== 'radarstation' || b.hp <= 0 || !isAlly(s, b.owner, by)) continue;
    if (!low.has(b.owner)) low.set(b.owner, powerOf(s, b.owner).low);
    if (low.get(b.owner)) continue;
    const c = buildingCentre(b);
    if (jammedAt(s, b.owner, c.x, c.y)) continue;
    out.push(b);
  }
  return out;
}

/** True when (x, y) is inside the cover of a working Radar Station of `by`'s team. */
export function radarCovers(s: GameState, by: Owner, x: number, y: number): boolean {
  if (!airCommandOn(s)) return false;
  for (const b of workingRadars(s, by)) {
    const c = buildingCentre(b);
    if (dist(c.x, c.y, x, y) <= RADAR_RANGE) return true;
  }
  return false;
}

/**
 * True when `by`'s radar shows this enemy aircraft through the fog: inside the cover of a working
 * Radar Station of its team, not stealthy (a Shadow Bomber stays hidden) and not inside a Jammer's
 * field of its own side's team. Ground units are never shown by radar.
 */
export function radarSees(s: GameState, u: Unit, by: Owner): boolean {
  if (!airCommandOn(s) || u.hp <= 0 || UNITS[u.kind].category !== 'air' || !isEnemy(s, by, u.owner) || UNITS[u.kind].stealth) return false;
  if (jammedAt(s, by, u.x, u.y)) return false;
  return radarCovers(s, by, u.x, u.y);
}

/** The enemy aircraft `by`'s radar shows, nearest a point first (Interceptors scrambling under Air superiority). */
export function radarContacts(s: GameState, by: Owner): Unit[] {
  if (!airCommandOn(s)) return [];
  const radars = workingRadars(s, by);
  if (!radars.length) return [];
  const out: Unit[] = [];
  for (const u of s.units) {
    if (u.hp <= 0 || UNITS[u.kind].category !== 'air' || !isEnemy(s, by, u.owner) || UNITS[u.kind].stealth || UNITS[u.kind].untouchable) continue;
    if (!radars.some(b => {
      const c = buildingCentre(b);
      return dist(c.x, c.y, u.x, u.y) <= RADAR_RANGE;
    })) continue;
    if (jammedAt(s, by, u.x, u.y)) continue;
    out.push(u);
  }
  return out;
}

/** Air superiority: what this unit's weapons do (1 for any kind not listed, or a side without it). */
export function airSuperiorityMul(s: GameState, u: Unit): number {
  if (!AIR_SUPERIORITY_KINDS.includes(u.kind)) return 1;
  return s.players[u.owner]?.upgrades?.includes('airsuperiority') ? AIR_SUPERIORITY_DAMAGE : 1;
}

/**
 * One tick of Air Command, after every unit has moved: the Air strike's fighters that have left the
 * map are taken off it (no wreck, no loss counted), and side 0 is warned when its radar shows enemy
 * aircraft (every second, at most once every RADAR_WARN_GAP ticks). A no-op without Air Command.
 */
export function airCommandStep(s: GameState): void {
  if (!airCommandOn(s)) return;
  if (s.units.some(u => u.sortie && u.sortie[2] === 1)) s.units = s.units.filter(u => !(u.sortie && u.sortie[2] === 1));
  if (s.tick % 10 !== 0) return;
  if (s.alarms.radar !== undefined && s.tick - s.alarms.radar < RADAR_WARN_GAP) return;
  if (radarContacts(s, 0).length) alarm(s, 'radar', 'Radar: enemy aircraft inbound.', RADAR_WARN_GAP);
}
