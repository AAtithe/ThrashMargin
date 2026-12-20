/**
 * The House of Niccolò online (multiplayer-scope.md §4.6): people in the rival houses' seats.
 *
 * The engine was written for one person, 'player': about forty of its order rules name that house. Rather
 * than teach each one a seat, an order for another house a person plays is applied to the game with that
 * house and 'player' swapped (`swapHouses`), and swapped back. Every order rule then serves every seat,
 * as Fireline's seatView lets one screen serve both sides.
 *
 * What the player alone has (favour with the powers, loans to princes, battle reports) is the player's;
 * each other person keeps their own in `s.personal`, swapped in while their order is applied, so nothing
 * a person does reaches the player's books. The ledger (the accounts book) and the story are the player's
 * alone for now: another person's orders run with no ledger.
 *
 * Pure: no clock, no dice. An illegal order returns the same object.
 */
import { processAction } from './actions';
import { enterHouse, leaveHouse, personalOf, swapHouses } from './seat';
import type { AiHouseId, GameAction, GameState, HouseId } from './types';

export { personalOf, swapHouses };

/**
 * The game as the person playing `house` sees it (seat.ts, enterHouse). The player (`house` 'player')
 * sees the game itself, less other people's entries.
 */
export function houseView(s: GameState, house: HouseId): GameState {
  if (house === 'player') return s.chronicle.some(e => e.to) ? { ...s, chronicle: s.chronicle.filter(e => !e.to) } : s;
  return enterHouse(s, house as AiHouseId);
}

/**
 * An order for one house: the player's as always, or another house a person plays, applied to that
 * house's view and folded back (seat.ts). Any other house, a ruined one, or the clock: refused, the
 * same object back.
 */
export function processActionFor(s: GameState, house: HouseId, a: GameAction): GameState {
  if (s.ruined?.includes(house)) return s;
  if (house === 'player') return processAction(s, a);
  if (!s.people?.includes(house as AiHouseId)) return s;
  if (a.type === 'ADVANCE') return s;
  const v = enterHouse(s, house as AiHouseId);
  const n = processAction(v, a);
  if (n === v) return s;
  return leaveHouse(s, house as AiHouseId, n, v.chronicle.length);
}
