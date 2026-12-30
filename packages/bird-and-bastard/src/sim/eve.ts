/**
 * The two chapters that can be played by themselves. Bosworth by itself, from Lady Day 1484: the eighth chapter with a house to play it in. The house was grown from 1345 by the scripted player, by the rules
 * anybody plays by (scripts/eve.ts makes the file), and is kept packed. The file is fetched only when it is asked for.
 */

import { IN, OUT, openingSilver } from './manor';
import { ALONE } from './pielrules';
import { mapOf } from './maps';
import { seedFromString } from './rng';
import { migrateState } from './state';
import type { Difficulty, GameState } from './types';

export const loadEve = (): Promise<unknown> => import('../data/eve.json').then(m => m.default as unknown);
/** The same house a year and a half on, at Michaelmas 1485, having sent nobody to Bosworth: Piel, 1487 by itself (scripts/eve.ts makes it too). */
export const loadPiel = (): Promise<unknown> => import('../data/piel.json').then(m => m.default as unknown);
const MORE_PIEL: typeof MORE = { gentle: { silver: 4800, arms: 8 }, fair: { silver: 2400, arms: 4 }, hard: { silver: 0, arms: 0 } };
interface Kept { id: string; name: string; difficulty: Difficulty; open: boolean; seed: string; createdAt: number }
/** What is in the strongbox and the armoury over what the file has, by difficulty. */
const MORE: Record<Difficulty, { silver: number; arms: number }> = { gentle: { silver: 7200, arms: 12 }, fair: { silver: 4800, arms: 6 }, hard: { silver: 2400, arms: 0 } };

/** Households it asks for at Michaelmas 1485, by difficulty: more than the house comes to if it is left to itself, and no more than a year and a half of building will bring. */
const ASKS: Record<Difficulty, number> = { gentle: 158, fair: 158, hard: 159 };
/** The kept house as a game of its own. `raw` is what loadEve gives. */
export function fromEve(raw: unknown, o: Kept): GameState {
  const e = given(raw, o, MORE[o.difficulty]);
  return { ...e, saga: { ...e.saga!, marks: { ...e.saga!.marks, asks: ASKS[o.difficulty] } } };
}
/** The other, from what loadPiel gives. History there is as it was: the king is Henry. */
export function fromPiel(raw: unknown, o: Kept): GameState {
  const e = given(raw, { ...o, open: false }, MORE_PIEL[o.difficulty]);
  const c = e.saga!.coda!;
  return { ...e, saga: { ...e.saga!, coda: { ...c, then: { ...c.then, asks: ALONE[o.difficulty], 'Silver in the strongbox': e.silver, 'Arms in store, in loads': (c.then['Arms in store, in loads'] ?? 0) + MORE_PIEL[o.difficulty].arms } } } };
}
function given(raw: unknown, o: Kept, more: { silver: number; arms: number }): GameState {
  const s = migrateState(structuredClone(raw));
  const seed = o.seed.trim().slice(0, 64) || o.id;
  const of = (d: GameState, seat: number): GameState => {
    const setup = { ...d.setup, difficulty: o.difficulty, open: seat === 0 && o.open };
    const silver = d.silver + (seat ? 0 : more.silver);
    // The first day's silver is by difficulty, and the purse is made to agree with what there is.
    const sum = IN.reduce((n, k) => n + d.purse[k], 0) - OUT.reduce((n, k) => n + d.purse[k], 0);
    const by = silver - openingSilver({ setup }) - sum;
    const e: GameState = {
      ...d, seed, setup, silver, rng: seedFromString(`${seed}/eve/${seat}`), mapSum: mapOf({ seed, setup }).sum,
      purse: { ...d.purse, received: d.purse.received + by }, since: { ...d.since, silver: d.since.silver + silver - d.silver, purse: { ...d.since.purse, received: d.since.purse.received + by } },
    };
    if (!seat && more.arms) {
      e.buildings = e.buildings.map(b => (b.kind === 'hall' ? { ...b, stock: { ...b.stock, arms: b.stock.arms + more.arms } } : b));
      e.book = { ...e.book, arms: { ...e.book.arms, open: e.book.arms.open + more.arms } };
      e.since = { ...e.since, book: { ...e.since.book, arms: { ...e.since.book.arms, open: e.since.book.arms.open + more.arms } } };
    }
    return e;
  };
  const e = of(s, 0);
  return {
    ...e, id: o.id, name: o.name, createdAt: o.createdAt,
    realm: { ...e.realm!, houses: e.realm!.houses.map((h, i) => ({ ...h, dale: { ...of(h.dale, i + 1), createdAt: o.createdAt } })) },
    war: { ...e.war!, rng: seedFromString(`${seed}/eve/war`) }, family: { ...e.family!, rng: seedFromString(`${seed}/eve/family`) },
  };
}
