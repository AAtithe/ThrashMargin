/**
 * The field General's bodyguard (fireline-heroes-design.md §4 F4), behind `setup.generals` with the
 * rest of the field General (fieldGenerals).
 *
 * - Guards: the members of the General's own squad (formations.ts) standing within GENERAL_GUARD_RANGE
 *   of him, on the ground and alive. Nothing is stored: who guards him is read from where his squad
 *   stands, so a box formation (the Medics inside, guns all round) is the natural way to guard him.
 * - Every hit on him (tick.ts hurt, after every multiplier) is shared: his guards take
 *   GENERAL_GUARD_SHARE of it between them, split evenly, and he takes the rest. A guard killed so is a
 *   kill for the shooter's side as any other.
 * - With GENERAL_GUARDS_FOIL guards or more round him a Spy's assassination fails (spies.ts
 *   assassinate): the Spy's Infiltrate is spent and his cover blown, and the General lives.
 *
 * A General outside a squad has no guards, and a unit that is not a General never does, so a battle
 * without Generals never reaches past the first test. Pure: no Math.random, no clock.
 */
import { fieldGenerals } from './generals';
import { GENERAL_GUARD_RANGE, GENERAL_GUARD_SHARE, GENERAL_GUARDS_FOIL, UNITS } from './rules';
import type { GameState, Unit } from './types';

/** The General's guards: members of his own squad within GENERAL_GUARD_RANGE of him, alive and on the ground. Empty for anyone else. */
export function guardsOf(s: GameState, g: Unit): Unit[] {
  if (g.kind !== 'general' || g.squad === undefined || !fieldGenerals(s)) return [];
  const r = GENERAL_GUARD_RANGE;
  const out: Unit[] = [];
  for (const u of s.units) {
    if (u.squad !== g.squad || u.id === g.id || u.owner !== g.owner || u.hp <= 0) continue;
    const cat = UNITS[u.kind].category;
    if (cat === 'air' || cat === 'naval') continue;
    const dx = u.x - g.x;
    const dy = u.y - g.y;
    if (dx * dx + dy * dy <= r * r) out.push(u);
  }
  return out;
}

/** True when this General has GENERAL_GUARDS_FOIL guards or more round him: no Spy gets to him. */
export const wellGuarded = (s: GameState, g: Unit): boolean => g.kind === 'general' && guardsOf(s, g).length >= GENERAL_GUARDS_FOIL;

/**
 * A hit of `amount` on the General shared with his guards: what he keeps, and each guard's share
 * (GENERAL_GUARD_SHARE of the hit between them, evenly, the odd points to the first in the list).
 * With no guards, he keeps it all and the list is empty.
 */
export function guardSplit(s: GameState, g: Unit, amount: number): { kept: number; shares: [Unit, number][] } {
  const guards = guardsOf(s, g);
  if (!guards.length) return { kept: amount, shares: [] };
  const theirs = Math.floor(amount * GENERAL_GUARD_SHARE);
  if (theirs <= 0) return { kept: amount, shares: [] };
  const each = Math.floor(theirs / guards.length);
  let odd = theirs - each * guards.length;
  const shares: [Unit, number][] = [];
  for (const u of guards) {
    const n = each + (odd > 0 ? 1 : 0);
    if (odd > 0) odd--;
    if (n > 0) shares.push([u, n]);
  }
  return { kept: amount - theirs, shares };
}
