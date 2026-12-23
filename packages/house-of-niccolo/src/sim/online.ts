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
import { log, personHouses } from './world';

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
  if (s.ruined?.includes(house) || s.left?.includes(house)) return s;
  if (house === 'player') return processAction(s, a);
  if (!s.people?.includes(house as AiHouseId)) return s;
  if (a.type === 'ADVANCE') return s;
  const v = enterHouse(s, house as AiHouseId);
  const n = processAction(v, a);
  if (n === v) return s;
  return leaveHouse(s, house as AiHouseId, n, v.chronicle.length);
}

/** The order a person's browser sends when they leave the table for good (lockstep.ts applies it). */
export const LEAVE_TABLE = 'LEAVE_TABLE' as const;

/**
 * A person leaves the table for good, on the day their order lands, in every browser alike. A rival house
 * goes back to the computer: it leaves `people`, so the rivals' turn thinks for it from today, with its units,
 * buildings and money as the person left them. The player's house, which the computer has never run, takes
 * no more orders; its trade routes run on. Either way the house is out (`left`): it cannot win, and when
 * every person's house is out or broken up the game is over. Everyone is told. A house not played by a
 * person, or already gone: the same object back.
 */
export function leaveTable(s: GameState, house: HouseId): GameState {
  // Only online: a game against the computer has no people list at all (an online one keeps it, even empty).
  if (s.people === undefined || !personHouses(s).includes(house) || s.left?.includes(house) || s.ruined?.includes(house) || s.status !== 'active') return s;
  const n = structuredClone(s);
  n.left = [...(n.left ?? []), house];
  const name = n.houses[house].name;
  if (house === 'player') {
    log(n, 'rival', `${name} takes no more orders: its merchant has left the table. Its trade routes run on.`, 'info');
  } else {
    n.people = (n.people ?? []).filter(h => h !== house);
    // The computer thinks for it from today, as for any rival.
    n.houses[house].nextThink = Math.min(n.houses[house].nextThink, n.day);
    log(n, 'rival', `${name} is run by the computer from today: its merchant has left the table.`, 'info');
  }
  if (personHouses(n).every(p => n.ruined?.includes(p) || n.left?.includes(p))) {
    n.status = 'ended';
    n.endReason = 'time';
  }
  return n;
}
