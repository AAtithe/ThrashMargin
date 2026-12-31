/**
 * Bosworth and Piel by themselves are each begun from a house that is ready made (sim/eve.ts), and the server knows only how to begin a dale in 1345. So the row is
 * made first and the house put into it after, and between the two the row must never pass for a dale somebody began: its seed says whose house it is
 * waiting for and its name that it is not ready, and whoever opens it, on any device, gives it the house then. Nothing else in a save is read for this.
 */
import type { GameState } from '../sim/types';

/** The houses there are: Bosworth's, and Piel's. */
export type Lone = 'eve' | 'piel';
const WAITING: Record<Lone, string> = { eve: 'house of 1484/', piel: 'house of 1485/' };
const LONES = Object.keys(WAITING) as Lone[];
const LONG = WAITING.eve.length;
export const NOT_READY = ' (not ready)';
/** The longest a seed and a name may be, on the server (api/_lib/saves.ts and sim/state.ts). */
const [SEED, NAME] = [64, 40];

/** What the row is asked for as, until it has its house. */
export const rowFor = (name: string, seed: string, lone: Lone) => ({ name: name.slice(0, NAME - NOT_READY.length).trimEnd() + NOT_READY, seed: (WAITING[lone] + seed.trim()).slice(0, SEED) });
/** The seed as the house will be made with it, the same whether it is given now or later. */
export const seedOf = (seed: string): string => seed.trim().slice(0, SEED - LONG);
/** A row that has not been given its house. */
const owed = (s: GameState): Lone | undefined => (s.tick === 0 ? LONES.find(k => s.seed.startsWith(WAITING[k])) : undefined);
export const waitsForHouse = (s: GameState): boolean => owed(s) !== undefined;
export const notReady = (name: string): boolean => name.endsWith(NOT_READY);
export const HOUSE_LOST = 'The house could not be fetched, so nothing was begun. Check your connection, and try again.';

/** The house itself. The file is fetched only now, and by nobody who has not asked for it. */
export async function houseFor(o: { id: string; name: string; seed: string; difficulty: GameState['setup']['difficulty']; open: boolean; createdAt: number }, lone: Lone): Promise<GameState> {
  const eve = await import('../sim/eve');
  return lone === 'piel' ? eve.fromPiel(await eve.loadPiel(), o) : eve.fromEve(await eve.loadEve(), o);
}
/** The house for a row that is waiting for one, by what the row says. */
export const houseOwed = (s: GameState): Promise<GameState> =>
  houseFor({ id: s.id, name: s.name.slice(0, notReady(s.name) ? -NOT_READY.length : undefined), seed: s.seed.slice(LONG), difficulty: s.setup.difficulty, open: s.setup.open, createdAt: s.createdAt }, owed(s)!);
