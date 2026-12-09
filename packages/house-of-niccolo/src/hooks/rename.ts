import type { GameState } from '../sim/types';

/** The most a house's name may be: the server's cleanName keeps 40 characters. */
export const NAME_MAX = 40;

/**
 * The same game under another name: the save's name and the player's house in it. Not an action:
 * a name is the save's label, not a move in the game, so it never goes through the reducer and a
 * replay is unchanged by it.
 */
export function renamed(s: GameState, raw: string): GameState {
  const name = raw.trim().slice(0, NAME_MAX) || s.name;
  return { ...s, name, houses: { ...s.houses, player: { ...s.houses.player, name } } };
}

/** A copy of the game as a new save: a new id and the save's own name; the house inside keeps its name. */
export function copied(s: GameState, id: string, raw: string): GameState {
  return { ...s, id, name: raw.trim().slice(0, NAME_MAX) || s.name };
}
