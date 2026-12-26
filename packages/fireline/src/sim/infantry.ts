/**
 * Infantry Command (round 10, setup.infantryCommand; fireline-round10-infantry.md section 2). The pure
 * rules the simulation and the client read for infantry:
 *
 *  - Cover: infantry on a walkable tile beside woods, rock or ruins (8-adjacent) takes COVER_TAKEN
 *    from direct fire (COVER_KINDS), never from splash, flame or bombs.
 *  - Digging in (Entrenching tools): infantry that has stood still DIG_TICKS (Hold the line:
 *    HOLD_DIG_TICKS) takes DIG_TAKEN (HOLD_DIG_TAKEN) from everything but flame. The stillness is
 *    `Unit.settled`, counted in the units step and cleared by any step it takes, as Mechanised
 *    Infantry's is. Cover and digging in multiply, floored at INFANTRY_TAKEN_FLOOR.
 *  - Suppression (`Unit.suppress`): bullet and artillery hits on infantry add points (a weapon team's
 *    own number, SUPPRESS_HIT otherwise), halved while dug in. From SUPPRESS_AT the soldier reloads
 *    SUPPRESS_RELOAD times slower and moves at SUPPRESS_SPEED. It wears off SUPPRESS_DECAY a tick
 *    (twice with Assault doctrine). Steady kinds (the Shock Trooper) and heroes are never suppressed.
 *  - Braced weapon teams fire only once settled; the Marksman's camouflage; the Rangers' drop.
 *
 * Pure like the rest of src/sim/: no clock and no dice. Every function answers exactly as the game did
 * before round 10 without the toggle (1, false, or nothing done), so battles without it replay as before.
 * The cover mask is a cache of a pure function of the map's tiles.
 */
// heroes:F1. The field General's orders.
import { holding } from './generalOrders';
import { infantryCommandOn } from './fortify';
import { isWalkable } from './map';
import {
  COVER_KINDS,
  COVER_TAKEN,
  COVER_TILES,
  DIG_TAKEN,
  DIG_TICKS,
  GENERAL_STEADY_DECAY,
  HOLD_DIG_TAKEN,
  HOLD_DIG_TICKS,
  INFANTRY_TAKEN_FLOOR,
  RANGERS,
  SETTLED_MAX,
  STEALTH_REVEAL_TICKS,
  SUPPRESS_AT,
  SUPPRESS_DECAY,
  SUPPRESS_HIT,
  SUPPRESS_KINDS,
  SUPPRESS_MAX,
  UNITS,
  type Owner,
  type UnitKind,
  type WeaponKind,
} from './rules';
import type { GameState, Unit } from './types';

export { infantryCommandOn } from './fortify';

const has = (s: GameState, owner: Owner, id: string): boolean => {
  const ups = s.players[owner]?.upgrades;
  return !!ups && ups.length > 0 && (ups as string[]).includes(id);
};

/** True for a foot soldier (heroes and the General included). */
export const isFoot = (u: Unit): boolean => UNITS[u.kind]?.category === 'infantry';

// ---- Cover --------------------------------------------------------------------------------------

/**
 * The cover mask of a map: 1 on every walkable tile with woods, rock or ruins among its eight
 * neighbours. A pure function of the tiles, cached by the tiles string (a few maps at most are ever
 * alive at once: a battle, and the copies a harness compares).
 */
const masks = new Map<string, { w: number; mask: Uint8Array }>();
function coverMask(s: GameState): Uint8Array {
  const hit = masks.get(s.tiles);
  if (hit && hit.w === s.mapW) return hit.mask;
  const w = s.mapW;
  const h = s.mapH;
  const t = s.tiles;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!isWalkable(t[y * w + x])) continue;
      let cover = 0;
      for (let dy = -1; dy <= 1 && !cover; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (COVER_TILES.includes(t[ny * w + nx])) {
            cover = 1;
            break;
          }
        }
      mask[y * w + x] = cover;
    }
  if (masks.size >= 8) masks.clear();
  masks.set(t, { w, mask });
  return mask;
}

/** True when a soldier standing at (x, y) has cover (a walkable tile beside woods, rock or ruins). False without Infantry Command. */
export function coverAt(s: GameState, x: number, y: number): boolean {
  if (!infantryCommandOn(s)) return false;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= s.mapW || ty >= s.mapH) return false;
  return coverMask(s)[ty * s.mapW + tx] === 1;
}

// ---- Digging in ---------------------------------------------------------------------------------

/** Ticks of stillness this side's infantry needs to dig in: Hold the line's, else DIG_TICKS. */
export const digTicksOf = (s: GameState, owner: Owner): number => (has(s, owner, 'holdline') ? HOLD_DIG_TICKS : DIG_TICKS);

/** True for infantry dug in: Infantry Command, Entrenching tools, and still for its side's dig time. */
export function dugIn(s: GameState, u: Unit): boolean {
  if (!isFoot(u) || u.settled === undefined || !infantryCommandOn(s) || !has(s, u.owner, 'entrenching')) return false;
  return u.settled >= digTicksOf(s, u.owner);
}

/**
 * The Marksman's camouflage: hidden from an enemy beyond STEALTH_DETECT_RANGE while it has stood
 * still its side's dig time (its own fieldcraft: no Entrenching tools needed) and has not fired for
 * STEALTH_REVEAL_TICKS. False for every other kind.
 */
export function camoHidden(s: GameState, u: Unit): boolean {
  if (!UNITS[u.kind].camo || !infantryCommandOn(s)) return false;
  if ((u.settled ?? 0) < digTicksOf(s, u.owner)) return false;
  return u.lastShot === undefined || s.tick - u.lastShot > STEALTH_REVEAL_TICKS;
}

/**
 * What this soldier takes from a hit of this kind: cover against direct fire (not splash), digging in
 * against everything but flame, the product floored at INFANTRY_TAKEN_FLOOR. 1 for anything else.
 */
export function infantryTakenMul(s: GameState, u: Unit, kind: WeaponKind, splash: boolean): number {
  if (!isFoot(u) || !infantryCommandOn(s)) return 1;
  let m = 1;
  if (!splash && COVER_KINDS.includes(kind) && coverAt(s, u.x, u.y)) m *= COVER_TAKEN;
  if (kind !== 'flame' && dugIn(s, u)) m *= has(s, u.owner, 'holdline') ? HOLD_DIG_TAKEN : DIG_TAKEN;
  return m === 1 ? 1 : Math.max(INFANTRY_TAKEN_FLOOR, m);
}

/** The units step: a soldier counts its stillness (a step clears it, tick.ts stepAlong). */
export function countStill(u: Unit): void {
  u.settled = Math.min(SETTLED_MAX, (u.settled ?? 0) + 1);
}

/** True while a braced weapon team is still setting up (its weapon holds fire). */
export const bracing = (u: Unit): boolean => {
  const b = UNITS[u.kind].braced;
  return !!b && (u.settled ?? 0) < b;
};

// ---- Suppression --------------------------------------------------------------------------------

/** True for a soldier pinned down (Unit.suppress at SUPPRESS_AT or more). */
export const suppressed = (u: Unit): boolean => (u.suppress ?? 0) >= SUPPRESS_AT;

/** True for a kind suppression never touches: the Shock Trooper, heroes and the General. */
const steady = (u: Unit): boolean => {
  const spec = UNITS[u.kind];
  return !!spec.steady || !!spec.hero || u.kind === 'general';
};

/**
 * A hit has landed on this soldier: bullets and artillery add suppression, the shooter's own number
 * (`points`, the weapon team's) or SUPPRESS_HIT, halved while dug in, to SUPPRESS_MAX. Nothing without
 * Infantry Command, on anything but infantry, or on a steady kind.
 */
export function suppressHit(s: GameState, u: Unit, kind: WeaponKind, points: number | undefined): void {
  if (u.hp <= 0 || !isFoot(u) || !SUPPRESS_KINDS.includes(kind) || steady(u) || !infantryCommandOn(s)) return;
  // heroes:F1. Under the field General's Hold the line, no hit pins him (generalOrders.ts).
  if (u.holdUntil !== undefined && holding(s, u)) return;
  let add = points ?? SUPPRESS_HIT;
  if (dugIn(s, u)) add = Math.ceil(add / 2);
  u.suppress = Math.min(SUPPRESS_MAX, (u.suppress ?? 0) + add);
}

/** One tick of Infantry Command: suppression wears off (twice as fast with Assault doctrine). A no-op without it. */
export function infantryStep(s: GameState): void {
  if (!infantryCommandOn(s)) return;
  for (const u of s.units) {
    if (u.suppress === undefined) continue;
    // heroes:F3. Steady inside a General's aura: it wears off GENERAL_STEADY_DECAY times as fast (the mark exists only with Generals on).
    const steadied = u.aura !== undefined && u.aura > s.tick ? GENERAL_STEADY_DECAY : 1;
    const left = u.suppress - (has(s, u.owner, 'assault') ? 2 * SUPPRESS_DECAY : SUPPRESS_DECAY) * steadied;
    if (left > 0) u.suppress = left;
    else delete u.suppress;
  }
}

// ---- The Rangers --------------------------------------------------------------------------------

/** Who drops with the Rangers for this side: RANGERS, with a Rifleman for any kind it has not researched. */
export function rangerKinds(s: GameState, owner: Owner): UnitKind[] {
  return RANGERS.map(k => {
    const gate = UNITS[k].research;
    return gate && !has(s, owner, gate) ? 'rifleman' : k;
  });
}

// ---- Saves --------------------------------------------------------------------------------------

/**
 * A save's Infantry Command fields on the copy migrateState builds: suppression kept on infantry only,
 * a whole number from 1 to SUPPRESS_MAX, and only with the toggle; an infantryman's stillness likewise
 * (0 to SETTLED_MAX). Without the toggle the School's kinds, the School and the Rangers are dropped.
 */
export function migrateInfantry(s: GameState, newKinds: readonly string[]): void {
  const on = infantryCommandOn(s);
  if (!on) {
    s.units = s.units.filter(u => !newKinds.includes(u.kind));
    s.buildings = s.buildings.filter(b => !newKinds.includes(b.kind));
    if (s.powers) for (const p of s.powers) if (p && 'rangers' in p) delete p.rangers;
    for (const p of s.players)
      if (p?.queues && typeof p.queues === 'object')
        for (const cat of Object.keys(p.queues) as (keyof typeof p.queues)[])
          if (Array.isArray(p.queues[cat])) p.queues[cat] = p.queues[cat].filter(it => !it || !newKinds.includes(it.kind));
  }
  for (const u of s.units) {
    if (u.suppress !== undefined) {
      const v = u.suppress as unknown;
      if (on && isFoot(u) && Number.isFinite(v) && (v as number) >= 1) u.suppress = Math.min(SUPPRESS_MAX, Math.round(v as number));
      else delete u.suppress;
    }
    if (u.settled !== undefined && isFoot(u)) {
      const v = u.settled as unknown;
      if (on && Number.isFinite(v) && (v as number) >= 0) u.settled = Math.min(SETTLED_MAX, Math.round(v as number));
      else delete u.settled;
    }
  }
  for (const p of s.projectiles) {
    if (p.suppress !== undefined && !(on && Number.isInteger(p.suppress) && p.suppress > 0 && p.suppress <= SUPPRESS_MAX)) delete p.suppress;
    if (p.burn !== undefined && !(on && p.burn === true)) delete p.burn;
  }
}
