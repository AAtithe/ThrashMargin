/**
 * Escorts and privateers. Pure. AUTHORED (design bible §8.3).
 *
 * With the `privateers` rule in force (and piracy, which it builds on):
 *
 *  - **Escort.** On the turn a ship casts off, her owner may hire an escort for the passage
 *    (`HIRE_ESCORT`), priced by the route's risk exactly as insurance is (`routeRisk`). An escorted
 *    ship meets pirates at `ESCORT_ENCOUNTER_FACTOR` of the normal chance, never below
 *    `ESCORT_GUNS_FLOOR` with guns as well, and a seizure becomes a fight her escort wins on 4 or
 *    more on one die (`resolvePiracy`, `sim/hazards.ts`). The escort parts when she ties up.
 *  - **Privateer.** An armed ship (guns, or a gunner's ship, which sails as if armed against pirates
 *    too) may take her owner's letter of marque at any quay (`TAKE_MARQUE`, `MARQUE_FEE`). A captain
 *    holds one letter at a time: taking it for another ship moves it. On her owner's turn, a
 *    privateer at sea may raise the flag (`RAID`) on a rival's laden ship on the same leg within
 *    `RAID_REACH` sail points that her owner can see (fog of the sea). A contested roll, 2d6 each:
 *    the privateer adds her guns and renown, the defender her guns, escort and renown; ties go to
 *    the defender. On a win the privateer takes the defender's most valuable lot (dearest paid, first
 *    in the hold on a tie) into her own hold, and an insured defender is paid what the lot cost by
 *    her underwriters, as for piracy. On a loss the privateer is damaged. Either way the raid takes
 *    the rest of her wind, and she raids at most once a turn. A damaged ship cannot raid, a ship with
 *    no room cannot take a prize, and the raid is public: the log names both ships.
 *
 * Nothing here changes a game without the rule: every reader is false, empty or null when it is
 * off, and the fields (`sailedTurn`, `escorted`, `marque`, `raidedTurn`) are only ever written
 * while it is on. Never in the faithful board.
 */
import { routeRisk } from './hazards';
import { visibleTo } from './fog';
import { careerOn, hasSkill } from './career';
import { seasonOf } from './weather';
import {
  ESCORT_FEE,
  MARQUE_FEE,
  RAID_ESCORT_BONUS,
  RAID_GUNS_BONUS,
  RAID_REACH,
  renownSpeed,
  slotsOf,
} from './rules';
import type { CargoLot, GameState, Ship } from './types';

/** True when escorts and privateers are in force now: the plan has them, their era has come, and piracy is in play. */
export const privateersOn = (state: GameState): boolean =>
  state.hazards?.privateers === true && state.hazards?.piracy === true;

/** Armed as the pirates reckon it: guns fitted, or a gunner's ship (career skill). */
export function isArmed(state: GameState, ship: Ship): boolean {
  if (ship.fittings?.guns) return true;
  if (!careerOn(state)) return false;
  return hasSkill(state.captains.find(c => c.id === ship.ownerId), 'gunner');
}

// ---------------------------------------------------------------------------
// Escorts
// ---------------------------------------------------------------------------

/** The route risk an escort is priced on: the rest of her passage, from the port she left. */
export function escortRisk(state: GameState, ship: Ship): number {
  const v = ship.voyage;
  if (!v || v.route.length === 0) return 0;
  return routeRisk(v.legFrom, v.route, seasonOf(state.round));
}

/** What an escort for her passage costs now. Zero for a ship not at sea. */
export function escortFee(state: GameState, ship: Ship): number {
  if (!ship.voyage) return 0;
  return Math.round(ESCORT_FEE.base + ESCORT_FEE.risk * escortRisk(state, ship));
}

/**
 * Why `shipId` cannot hire an escort now, in words for a disabled button, or null when she can (at
 * `escortFee`). Ownership and the turn phase are the reducer's business, not this.
 */
export function escortRefusal(state: GameState, shipId: string): string | null {
  if (!privateersOn(state)) return 'Escorts are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (ship.escorted) return 'She already has an escort';
  if (!ship.voyage) return 'An escort is hired as she casts off';
  if (ship.sailedTurn !== state.turn) return 'Escorts are hired only on the turn she clears port';
  const owner = state.captains.find(c => c.id === ship.ownerId);
  const fee = escortFee(state, ship);
  if (!owner || owner.cash < fee) return `An escort costs £${fee}`;
  return null;
}

// ---------------------------------------------------------------------------
// Letters of marque
// ---------------------------------------------------------------------------

/** The ship carrying this captain's letter of marque, if any. */
export function privateerOf(state: GameState, captainId: string): Ship | null {
  return state.ships.find(sh => sh.ownerId === captainId && sh.marque === true) ?? null;
}

/** Why `shipId` cannot take a letter of marque now, or null when she can (at `MARQUE_FEE`). */
export function marqueRefusal(state: GameState, shipId: string): string | null {
  if (!privateersOn(state)) return 'Privateers are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (ship.marque) return 'She already carries the letter';
  if (ship.location === null) return 'A letter of marque is taken at a quay';
  if (!isArmed(state, ship)) return 'She needs guns';
  const owner = state.captains.find(c => c.id === ship.ownerId);
  if (!owner || owner.cash < MARQUE_FEE) return `A letter of marque costs £${MARQUE_FEE}`;
  return null;
}

// ---------------------------------------------------------------------------
// Raids
// ---------------------------------------------------------------------------

/** Her leg as an unordered pair, and her position along it from the pair's first port. */
function onLeg(ship: Ship): { key: string; at: number } | null {
  const v = ship.voyage;
  if (ship.location !== null || !v || v.route.length === 0) return null;
  const a = v.legFrom;
  const b = v.route[0];
  const length = Math.max(0, v.legDistance);
  const made = Math.min(length, Math.max(0, length - v.legRemaining));
  return a < b ? { key: `${a}|${b}`, at: made } : { key: `${b}|${a}`, at: length - made };
}

/**
 * Sail points between two ships at sea on the same leg (either direction), or Infinity when they
 * are not both at sea on one leg. Symmetric.
 */
export function raidGap(a: Ship, b: Ship): number {
  const la = onLeg(a);
  const lb = onLeg(b);
  if (!la || !lb || la.key !== lb.key) return Infinity;
  return Math.abs(la.at - lb.at);
}

/**
 * The rival ships `shipId` could raise the flag on, on reach alone: at sea on her leg within
 * `RAID_REACH`, laden, not her owner's, and seen by her owner. Table order. Says nothing about
 * whether she herself may raid now (`raidRefusal`).
 */
export function raidTargets(state: GameState, shipId: string): Ship[] {
  if (!privateersOn(state)) return [];
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship || ship.location !== null) return [];
  const seen = visibleTo(state, ship.ownerId);
  return state.ships.filter(
    t =>
      t.ownerId !== ship.ownerId &&
      t.hold.length > 0 &&
      (seen === null || seen.has(t.id)) &&
      raidGap(ship, t) <= RAID_REACH,
  );
}

/** The two sides' bonuses on the contested roll. */
export function raidBonuses(state: GameState, attacker: Ship, defender: Ship): { attack: number; defence: number } {
  const renown = state.hazards?.renown === true;
  const attack = RAID_GUNS_BONUS + (renown ? renownSpeed(attacker.renown) : 0);
  const defence =
    (isArmed(state, defender) ? RAID_GUNS_BONUS : 0) +
    (defender.escorted ? RAID_ESCORT_BONUS : 0) +
    (renown ? renownSpeed(defender.renown) : 0);
  return { attack, defence };
}

/** The exact chance that 2d6 + `attack` beats 2d6 + `defence` (ties to the defender). */
export function raidChance(attack: number, defence: number): number {
  let wins = 0;
  for (let a1 = 1; a1 <= 6; a1++)
    for (let a2 = 1; a2 <= 6; a2++)
      for (let d1 = 1; d1 <= 6; d1++)
        for (let d2 = 1; d2 <= 6; d2++) if (a1 + a2 + attack > d1 + d2 + defence) wins++;
  return wins / 1296;
}

/** The lot a winning privateer takes: the dearest paid, the first in the hold on a tie. */
export function raidPrizeIndex(ship: Ship): number {
  let best = -1;
  for (let i = 0; i < ship.hold.length; i++) if (best < 0 || ship.hold[i].paid > ship.hold[best].paid) best = i;
  return best;
}

export const raidPrize = (ship: Ship): CargoLot | null => {
  const i = raidPrizeIndex(ship);
  return i < 0 ? null : ship.hold[i];
};

/** A raid as the command card shows it: both bonuses, the chance, and the lot at stake. */
export function raidOdds(
  state: GameState,
  shipId: string,
  targetId: string,
): { attack: number; defence: number; chance: number; prize: CargoLot | null } | null {
  const ship = state.ships.find(sh => sh.id === shipId);
  const target = state.ships.find(sh => sh.id === targetId);
  if (!ship || !target) return null;
  const { attack, defence } = raidBonuses(state, ship, target);
  return { attack, defence, chance: raidChance(attack, defence), prize: raidPrize(target) };
}

/**
 * Why `shipId` cannot raid now (any target, or `targetId` when given), in words for a disabled
 * button, or null when she can. Ownership and the turn phase are the reducer's business.
 */
export function raidRefusal(state: GameState, shipId: string, targetId?: string): string | null {
  if (!privateersOn(state)) return 'Privateers are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (!ship.marque) return 'She has no letter of marque';
  if (ship.location !== null) return 'She is in port';
  if (ship.damaged) return 'She is damaged: repair her first';
  if (ship.raidedTurn === state.turn) return 'She has raised the flag this turn';
  if (ship.hold.length >= slotsOf(ship.shipClass)) return 'No room in her hold for a prize';
  const targets = raidTargets(state, shipId);
  if (targetId === undefined) return targets.length > 0 ? null : `No laden rival within ${RAID_REACH} points`;
  if (!targets.some(t => t.id === targetId)) return `Not a laden rival within ${RAID_REACH} points`;
  return null;
}
