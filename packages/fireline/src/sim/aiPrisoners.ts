/**
 * The computer and prisoners (fireline-heroes-design.md G0.5, F6; prisoners.ts).
 *
 * Its General held, the commander tries to get him back before it gives him up:
 * - its Commando, with heroes in play, is sent at the prison (`commandoRescue`, from the hero plan): the
 *   Commando's attack order on a prison holding his side's men is the rescue (rescueErrandStep);
 * - otherwise a raid: up to PRISON_RAID_SIZE armed ground units not in its wave attack the prison, every
 *   PRISON_RAID_EVERY while he is held (`prisonRaid`, from generalPlan);
 * - and only PRISON_AI_WAIT after he was taken does it train a replacement, which gives him up
 *   (`holdReplacement`).
 *
 * Deterministic: no draws.
 */
import { doAttack } from './commands';
import { dist } from './grid';
import { generalHeld, holdsOurs } from './prisoners';
import { PRISON_AI_WAIT, PRISON_RAID_EVERY, PRISON_RAID_MIN, PRISON_RAID_SIZE, UNITS, type Owner } from './rules';
import { maxHpOf } from './state';
import { unitSpecOf } from './specs';
import type { GameState, Unit } from './types';

/** A Commando of this side at work on the prison holding its General, or the prison's id when one should be. */
function prisonOf(s: GameState, owner: Owner): number | null {
  const p = generalHeld(s, owner);
  if (!p) return null;
  const b = s.buildings.find(x => x.id === p.prison);
  return b && b.hp > 0 && holdsOurs(s, b, owner) ? b.id : null;
}

/**
 * The hero plan's Commando, before his own errands: with his side's General held and his health above
 * half, he is sent at the prison (and kept on it). True when this took him.
 */
export function commandoRescue(s: GameState, owner: Owner, u: Unit): boolean {
  if (u.kind !== 'commando' || !u.hero || u.hp < maxHpOf(u) * 0.5) return false;
  const id = prisonOf(s, owner);
  if (id === null) return false;
  if (u.order.type !== 'attack' || u.order.target !== id) doAttack(s, owner, [u.id], id);
  return true;
}

/** True while a Commando of this side is on his way to free its General. */
const commandoOnIt = (s: GameState, owner: Owner, prison: number): boolean =>
  s.units.some(u => u.owner === owner && u.kind === 'commando' && u.hero && u.hp > 0 && u.order.type === 'attack' && u.order.target === prison);

/**
 * From generalPlan with no General standing: a raid on the prison holding him, unless a Commando is on it,
 * at most every PRISON_RAID_EVERY. `units` are the side's own; `waveIds` its wave's, left alone.
 */
export function prisonRaid(s: GameState, owner: Owner, units: Unit[], waveIds: number[]): void {
  const id = prisonOf(s, owner);
  const mem = s.ai[owner];
  if (id === null) {
    if (mem.rescueAt !== undefined) delete mem.rescueAt;
    return;
  }
  if (commandoOnIt(s, owner, id) || s.tick < (mem.rescueAt ?? 0)) return;
  const b = s.buildings.find(x => x.id === id)!;
  const inWave = new Set(waveIds);
  const free = units.filter(
    u =>
      u.hp > 0 &&
      !u.hero &&
      u.kind !== 'general' &&
      !inWave.has(u.id) &&
      (UNITS[u.kind].category === 'infantry' || UNITS[u.kind].category === 'vehicle') &&
      !!unitSpecOf(s, u).weapon &&
      (u.order.type === 'idle' || u.order.type === 'move'),
  );
  if (free.length < PRISON_RAID_MIN) return;
  free.sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y) || a.id - c.id);
  mem.rescueAt = s.tick + PRISON_RAID_EVERY;
  doAttack(
    s,
    owner,
    free.slice(0, PRISON_RAID_SIZE).map(u => u.id),
    id,
  );
}

/** True while the computer should not yet train a replacement: its General is held, taken less than PRISON_AI_WAIT ago. */
export function holdReplacement(s: GameState, owner: Owner): boolean {
  const p = generalHeld(s, owner);
  return !!p && s.tick < p.at + PRISON_AI_WAIT;
}
