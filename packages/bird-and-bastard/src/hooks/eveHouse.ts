/**
 * Bosworth by itself is begun from a house that is ready made (sim/eve.ts), and the server knows only how to begin a dale in 1345. So the row is
 * made first and the house put into it after, and between the two the row must never pass for a dale somebody began: its seed says whose house it is
 * waiting for and its name that it is not ready, and whoever opens it, on any device, gives it the house then. Nothing else in a save is read for this.
 */
import type { GameState } from '../sim/types';

const WAITING = 'house of 1484/';
export const NOT_READY = ' (not ready)';
/** The longest a seed and a name may be, on the server (api/_lib/saves.ts and sim/state.ts). */
const [SEED, NAME] = [64, 40];

/** What the row is asked for as, until it has its house. */
export const rowFor = (name: string, seed: string) => ({ name: name.slice(0, NAME - NOT_READY.length).trimEnd() + NOT_READY, seed: (WAITING + seed.trim()).slice(0, SEED) });
/** The seed as the house will be made with it, the same whether it is given now or later. */
export const seedOf = (seed: string): string => seed.trim().slice(0, SEED - WAITING.length);
/** A row that has not been given its house. */
export const waitsForHouse = (s: GameState): boolean => s.tick === 0 && s.seed.startsWith(WAITING);
export const notReady = (name: string): boolean => name.endsWith(NOT_READY);
export const HOUSE_LOST = 'The house of 1484 could not be fetched, so nothing was begun. Check your connection, and try again.';

/** The house itself. The file is fetched only now, and by nobody who has not asked for it. */
export async function houseFor(o: { id: string; name: string; seed: string; difficulty: GameState['setup']['difficulty']; open: boolean; createdAt: number }): Promise<GameState> {
  const eve = await import('../sim/eve');
  return eve.fromEve(await eve.loadEve(), o);
}
/** The house for a row that is waiting for one, by what the row says. */
export const houseOwed = (s: GameState): Promise<GameState> =>
  houseFor({ id: s.id, name: s.name.slice(0, notReady(s.name) ? -NOT_READY.length : undefined), seed: s.seed.slice(WAITING.length), difficulty: s.setup.difficulty, open: s.setup.open, createdAt: s.createdAt });
