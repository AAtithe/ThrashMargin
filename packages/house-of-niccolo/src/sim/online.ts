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
import { CHRONICLE_CAP } from './world';
import type { AiHouseId, GameAction, GameState, HouseId, PersonalState } from './types';

/** A deep copy with the houses `a` and `b` swapped wherever a value or a key is exactly one of them. */
export function swapHouses<T>(v: T, a: HouseId, b: HouseId): T {
  if (a === b) return structuredClone(v);
  const walk = (x: unknown): unknown => {
    if (typeof x === 'string') return x === a ? b : x === b ? a : x;
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(x)) out[k === a ? b : k === b ? a : k] = walk(val);
      return out;
    }
    return x;
  };
  return walk(v) as T;
}

/** This house's own favour, loans and battles: a person's from `personal`, empty until they have any. */
export function personalOf(s: GameState, house: AiHouseId): PersonalState {
  return s.personal?.[house] ?? { favour: {}, loans: [] };
}

/**
 * The game as the person playing `house` sees it: that house is 'player', the player's house wears its
 * name, and the player's own records are replaced by this person's. The chronicle shows only this
 * person's entries. The player (`house` 'player') sees the game itself, less other people's entries.
 */
export function houseView(s: GameState, house: HouseId): GameState {
  if (house === 'player') return s.chronicle.some(e => e.to) ? { ...s, chronicle: s.chronicle.filter(e => !e.to) } : s;
  const v = swapHouses(s, 'player', house);
  const own = personalOf(s, house as AiHouseId);
  v.favour = structuredClone(own.favour);
  v.loans = structuredClone(own.loans);
  if (own.battles || v.battles) v.battles = structuredClone(own.battles ?? []);
  v.ledger = null as unknown as GameState['ledger'];
  // In the swapped game the player's house wears this house's id, and this house is 'player'.
  v.people = (['player', ...(s.people ?? [])] as HouseId[]).filter(h => h !== house).map(h => (h === 'player' ? house : h)) as AiHouseId[];
  v.chronicle = s.chronicle.filter(e => e.to === house).map(({ to: _to, ...e }) => e);
  delete v.personal;
  return v;
}

/**
 * An order for one house: the player's as always, or another house a person plays, applied to that
 * house's view and swapped back. Its chronicle entries are marked for that house, and its favour, loans
 * and battles kept in `personal`. Any other house, or a ruined one, is refused: the same object back.
 */
export function processActionFor(s: GameState, house: HouseId, a: GameAction): GameState {
  if (house === 'player') return processAction(s, a);
  if (!s.people?.includes(house as AiHouseId) || s.ruined?.includes(house as AiHouseId)) return s;
  // Nobody but the shared clock moves the days.
  if (a.type === 'ADVANCE') return s;
  const v = houseView(s, house);
  const n = processAction(v, a);
  if (n === v) return s;
  const back = swapHouses({ ...n, chronicle: [], favour: {}, loans: [], battles: undefined, ledger: null }, 'player', house) as unknown as GameState;
  const said = n.chronicle.slice(0, n.chronicle.length - v.chronicle.length).map(e => ({ ...e, to: house }));
  return {
    ...back,
    favour: s.favour,
    loans: s.loans,
    ledger: s.ledger,
    ...(s.battles ? { battles: s.battles } : {}),
    people: s.people,
    chronicle: [...said, ...s.chronicle].slice(0, CHRONICLE_CAP),
    personal: { ...(s.personal ?? {}), [house]: { favour: n.favour, loans: n.loans, ...(n.battles ? { battles: n.battles } : {}) } },
  };
}
