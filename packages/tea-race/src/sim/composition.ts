/**
 * The broke captain's exit: a composition with her creditors (session 25).
 *
 * AUTHORED. Standing costs (wages, loan interest) can leave a captain with one empty ship, no
 * shares, no cash, no credit and wage arrears. She cannot buy a lot, so cannot earn, so falls further
 * behind every round; she cannot sell her last hull (a fleet of none cannot trade or win) and has no
 * share to sell back. Session 13 gave every other position a way out; this one had none.
 *
 * A composition is what a Victorian trader in that hole actually did: his creditors, rather than
 * break him up for a few shillings, accepted terms and let him go on trading. Here her creditors
 * (the crew she owes, the bank, a patron) write off what she owes against her hull, and the bank
 * takes a mortgage on the hull for her yard value (`shipSalePrice`) and advances that sum in cash, so
 * she can fill a hold again. She ends owing exactly the mortgage, in hand exactly the mortgage, with
 * the same ship and nothing else: never worse off than before, and never better off than a captain
 * who sold a hull.
 *
 * Why this and not the alternatives (`tea-race-design.md`, session 25):
 *  - letting the distress sale fire with a laden ship at sea helps only a captain with two hulls,
 *    and the human with two hulls can already sell one; the stuck captain has one;
 *  - retiring from the table is an ending, not an exit, and session 13 ruled out eliminating a
 *    captain ("no bankruptcy in this game");
 *  - the composition keeps her at the table, playing, on the same rules as everyone else.
 *
 * It is only offered when nothing else can raise a penny: every refusal below names the move she
 * still has. Only with wages or loans in play, since those are what make the trap, so the 1988 board
 * never sees it; only in the classic game, since free play closes on a fixed round in any case; and
 * once a year, so a captain cannot live on her creditors' patience.
 *
 * Pure: reads the state only.
 */

import { GOODS, PORTS } from './content';
import { priceAt } from './pricing';
import { COMPOSITION_ROUNDS, LOAN_STEP, loanCeilingFor, shipSalePrice } from './rules';
import { holdingsValue } from './stocks';
import { storedLots } from './upgrades';
import type { GameState, ShipId } from './types';

/**
 * The cheapest lot on any quay. Below this a captain literally cannot trade. Measured across quays,
 * not off base prices, because a quay can price below the reckoning.
 */
export const CHEAPEST_LOT = Math.min(
  ...GOODS.flatMap(g => PORTS.filter(p => p.supplies.includes(g.id)).map(p => priceAt(p.id, g.id))),
);

const money = (n: number) => `£${n.toLocaleString('en-GB')}`;

/**
 * Why this captain may not compound with her creditors now, or null if she may. The screen shows the
 * reason beside a disabled button; the action handler refuses on any non-null answer.
 */
export function compoundRefusal(state: GameState, captainId: string): string | null {
  if (!state.hazards?.wages && !state.hazards?.loans) return 'Only with crew wages or loans in play.';
  if (state.rules === 'voyage') return 'Free play has no composition: the season closes on what each captain is worth.';
  if (state.phase !== 'act') return 'Only on your turn, once the dice are thrown.';
  const captain = state.captains.find(c => c.id === captainId);
  if (!captain) return 'No such captain.';
  if ((captain.arrears ?? 0) <= 0) return 'You owe your crew nothing, so there is nothing to compound.';
  if (captain.cash >= CHEAPEST_LOT) return `You still have ${money(captain.cash)} in hand, enough for a lot.`;
  if (captain.shares > 0) return 'Sell a share back to the bank first.';
  const ships = state.ships.filter(sh => sh.ownerId === captainId);
  if (ships.length === 0) return 'You have no hull to compound against.';
  if (ships.length > 1) return 'Sell a hull to the yard first: you have more than one.';
  if (ships[0].hold.length > 0) return 'Land, sell or jettison the cargo aboard first.';
  if (storedLots(state, captainId).length > 0) return 'Take on the lots in your warehouse first.';
  if (holdingsValue(captain.holdings, state.stockPrices) > 0) return 'Sell your holdings on the exchange first.';
  if (state.hazards?.loans && (captain.debt ?? 0) + LOAN_STEP <= loanCeilingFor(ships.length, captain.shares)) {
    return 'Borrow against your ship first.';
  }
  if (captain.compoundedRound !== undefined && state.round - captain.compoundedRound < COMPOSITION_ROUNDS) {
    return `Your creditors compounded with you in round ${captain.compoundedRound}; they will not again before round ${
      captain.compoundedRound + COMPOSITION_ROUNDS
    }.`;
  }
  return null;
}

export interface CompositionTerms {
  shipId: ShipId;
  /** What is written off, by creditor. */
  arrears: number;
  debt: number;
  patron: number;
  /** The three together. */
  written: number;
  /** The mortgage on her hull: owed to the bank as debt afterwards, and advanced to her in cash. */
  mortgage: number;
}

/** The terms a composition would give this captain now, for the screen's preview. Null if she has no hull. */
export function compositionTerms(state: GameState, captainId: string): CompositionTerms | null {
  const captain = state.captains.find(c => c.id === captainId);
  const ship = state.ships.find(sh => sh.ownerId === captainId);
  if (!captain || !ship) return null;
  const arrears = captain.arrears ?? 0;
  const debt = captain.debt ?? 0;
  const patron = captain.patron?.amount ?? 0;
  return { shipId: ship.id, arrears, debt, patron, written: arrears + debt + patron, mortgage: shipSalePrice(ship.shipClass) };
}
