/**
 * Renown in Grand War (fireline-heroes-design.md §5 D5). A war begun with field Generals on keeps each
 * power's renown in `s.grand.renown` (startRenown, from startGrand); a war begun before this, or without
 * Generals, has none, and nothing here touches it, so older wars play on exactly as before.
 *
 * - Earned: RENOWN_STRUCTURE for an enemy structure destroyed, RENOWN_CITY for a city destroyed or a town
 *   taken, RENOWN_GENERAL for an enemy field General killed or taken prisoner (credit in tick.ts, the town
 *   capture in sites.ts, takePrisoner in prisoners.ts). Never above RENOWN_MAX.
 * - A Spy's assassination costs the assassin's side RENOWN_ASSASSIN and earns nothing.
 * - Feared: at RENOWN_FEAR, every weaker power (by strengthOf) fears the side ("They fear General Voss"):
 *   with diplomacy it wants war on it RENOWN_FEAR_WAR less and scores its ceasefires and trade pacts
 *   RENOWN_FEAR_TERMS higher (grandDiplomacy.ts, `fears`). Crossing the line either way is announced.
 *
 * Pure: no Math.random, no clock.
 */
import { grandOn } from './cities';
import { fieldGenerals } from './generals';
import { GENERAL_IDS, GENERALS, RENOWN_ASSASSIN, RENOWN_CITY, RENOWN_FEAR, RENOWN_GENERAL, RENOWN_MAX, RENOWN_STRUCTURE, SIDE_NAMES, type GeneralId, type Owner } from './rules';
import { isEnemy, sidesOf } from './sides';
import { isStructure, tell } from './state';
import type { Building, GameState, Unit } from './types';

/** Renown is kept in this war: a Grand War begun with field Generals on (its renown table present). */
export const renownOn = (s: GameState): boolean => Array.isArray(s.grand?.renown) && grandOn(s) && fieldGenerals(s);

/** At the start of a Grand War (startGrand): every power's renown at nothing, with field Generals on. */
export function startRenown(s: GameState): void {
  if (!grandOn(s) || !fieldGenerals(s) || !s.grand) return;
  s.grand = { ...s.grand, renown: s.players.map(() => 0) };
}

/** This side's renown (0 without it). */
export const renownOf = (s: GameState, o: Owner): number => s.grand?.renown?.[o] ?? 0;

/** The name a side's renown goes by: its doctrine General's, else "the General of the" side. */
export function generalName(s: GameState, o: Owner): string {
  const g = s.players[o]?.general;
  return typeof g === 'string' && (GENERAL_IDS as string[]).includes(g) ? GENERALS[g as GeneralId].name : `the General of the ${SIDE_NAMES[o]}`;
}

/** True when this side's renown is at the fear line. */
export const feared = (s: GameState, o: Owner): boolean => renownOn(s) && renownOf(s, o) >= RENOWN_FEAR;

const cap = (n: number): number => Math.max(0, Math.min(RENOWN_MAX, n));

/** Adds (or with a negative `n`, takes) renown, in place; crossing the fear line is announced to every side. */
export function gainRenown(s: GameState, o: Owner, n: number): void {
  if (!renownOn(s) || !s.players[o] || n === 0) return;
  const table = s.grand!.renown!;
  const before = table[o] ?? 0;
  const after = cap(before + n);
  if (after === before) return;
  s.grand = { ...s.grand!, renown: table.map((v, i) => (i === o ? after : v)) };
  const name = generalName(s, o);
  const Name = name[0].toUpperCase() + name.slice(1);
  if (before < RENOWN_FEAR && after >= RENOWN_FEAR) {
    for (const v of sidesOf(s)) {
      if (v === o) tell(s, v, `Our renown has reached ${RENOWN_FEAR}: weaker powers fear us and will sooner seek terms.`, 'good');
      else tell(s, v, `They fear ${name}: the ${SIDE_NAMES[o]}'s renown has reached ${RENOWN_FEAR}.`, 'info');
    }
  } else if (before >= RENOWN_FEAR && after < RENOWN_FEAR) {
    for (const v of sidesOf(s)) {
      if (v === o) tell(s, v, 'Our renown has fallen: the weaker powers fear us no longer.', 'bad');
      else tell(s, v, `${Name} is feared no longer.`, 'info');
    }
  }
}

/** True for a city's yard, standing or not (credit reads it on the tick it falls). */
export const cityYard = (b: Building): boolean => b.pop !== undefined && (b.kind === 'hq' || b.kind === 'fieldyard');

/**
 * credit's part (tick.ts), with a renown table: an enemy structure destroyed (a city's yard counts as a
 * city), an enemy field General killed, or, by a Spy, assassinated (a cost, never a gain).
 */
export function creditRenown(s: GameState, by: Owner, victim: Owner, killer: Unit | undefined, t: { unit?: Unit; building?: Building }): void {
  if (!renownOn(s) || by === victim || !isEnemy(s, by, victim)) return;
  if (t.unit) {
    if (t.unit.kind !== 'general') return;
    gainRenown(s, by, killer && killer.kind === 'spy' ? -RENOWN_ASSASSIN : RENOWN_GENERAL);
  } else if (t.building && isStructure(t.building)) gainRenown(s, by, cityYard(t.building) ? RENOWN_CITY : RENOWN_STRUCTURE);
}

/** migrateGrand's part: the table kept only in a Grand War with field Generals, a whole number in range for every side; otherwise dropped. */
export function migrateRenown(raw: unknown, s: GameState): number[] | undefined {
  if (!Array.isArray(raw) || !grandOn(s) || !fieldGenerals(s) || raw.length !== s.players.length) return undefined;
  if (!raw.every(v => Number.isInteger(v) && v >= 0 && v <= RENOWN_MAX)) return undefined;
  return raw.slice() as number[];
}
