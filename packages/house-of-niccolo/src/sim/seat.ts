/**
 * Seats for people other than the player (online, multiplayer-scope.md §4.6): entering a person's view
 * of the game and folding what happened there back, without touching the player's own records.
 *
 * The engine names one person, 'player'. To act for another person's house, the game is swapped so that
 * house is 'player' (`swapHouses`), and what the player alone has is replaced by that person's own copy
 * (`personal`: favour with the powers, loans, battles, and their relations with every house). Whatever
 * runs there (an order, a rival's scheme against them) then runs by the player's rules, and `leaveHouse`
 * swaps back, keeps the person's copy, and puts the player's records back as they were.
 *
 * No module-level state, no clock, no dice.
 */
import type { AiHouseId, Chronicle, GameState, HouseId, PersonalState, Relation } from './types';
import { CHRONICLE_CAP, isPerson } from './world';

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

const HOUSE_IDS: HouseId[] = ['player', 'stpol', 'doria', 'vatachino', 'medici'];

/** This person's own records; their relations default to what each house starts with towards anyone. */
export function personalOf(s: GameState, house: AiHouseId): PersonalState {
  return s.personal?.[house] ?? { favour: {}, loans: [], rel: {} };
}

/**
 * The relation that `observer`'s spies and a house's schemes read: the player's (and the computer's,
 * which never had its own) kept on the house itself, a person's in their own records. Created on first
 * use; call it only on a state being changed.
 */
export function relation(s: GameState, observer: HouseId, house: HouseId): Relation {
  if (observer === 'player' || !isPerson(s, observer) || !s.personal?.[observer as AiHouseId]) return s.houses[house];
  const own = s.personal[observer as AiHouseId]!;
  own.rel ??= {};
  return (own.rel[house] ??= { regard: s.houses[house].regard, watchedUntil: 0 });
}

/**
 * The game as the person playing `house` sees it, ready to be acted on: that house is 'player', the
 * player's house wears its id, the player's records are this person's, every house's regard and spies are
 * this person's, and the chronicle is this person's alone.
 */
export function enterHouse(s: GameState, house: AiHouseId): GameState {
  const v = swapHouses(s, 'player', house);
  const own = personalOf(s, house);
  v.favour = structuredClone(own.favour);
  v.loans = structuredClone(own.loans);
  if (own.battles || v.battles) v.battles = structuredClone(own.battles ?? []);
  // Their own accounts book (none on a game from before it was kept).
  v.ledger = (own.ledger ? structuredClone(own.ledger) : null) as GameState['ledger'];
  for (const x of HOUSE_IDS) {
    if (x === house) continue;
    const r = own.rel?.[x];
    const at = x === 'player' ? house : x;
    v.houses[at].regard = r ? r.regard : s.houses[x].regard;
    v.houses[at].watchedUntil = r ? r.watchedUntil : 0;
  }
  v.people = (['player', ...(s.people ?? [])] as HouseId[]).filter(h => h !== house).map(h => (h === 'player' ? house : h)) as AiHouseId[];
  v.chronicle = s.chronicle.filter(e => e.to === house).map(({ to: _to, ...e }) => e);
  delete v.personal;
  return v;
}

/**
 * Folds what happened in `house`'s view (`after`, entered from `s` with `told` chronicle entries) back
 * into the game: swapped back, the person's favour, loans, battles and relations kept as their own,
 * their new entries marked for them, and the player's records (favour, loans, ledger, battles, every
 * house's regard and spies) exactly as they were in `s`.
 */
export function leaveHouse(s: GameState, house: AiHouseId, after: GameState, told: number): GameState {
  const back = swapHouses({ ...after, chronicle: [], favour: {}, loans: [], battles: undefined, ledger: null }, 'player', house) as unknown as GameState;
  const rel: Partial<Record<HouseId, Relation>> = {};
  for (const x of HOUSE_IDS) {
    if (x === house) continue;
    rel[x] = { regard: back.houses[x].regard, watchedUntil: back.houses[x].watchedUntil };
  }
  for (const x of HOUSE_IDS) {
    back.houses[x].regard = s.houses[x].regard;
    back.houses[x].watchedUntil = s.houses[x].watchedUntil;
  }
  const said: Chronicle[] = after.chronicle.slice(0, after.chronicle.length - told).map(e => ({ ...e, to: house }));
  return {
    ...back,
    favour: s.favour,
    loans: s.loans,
    ledger: s.ledger,
    ...(s.battles ? { battles: s.battles } : {}),
    people: s.people,
    ...(s.ruined ? { ruined: back.ruined } : {}),
    chronicle: [...said, ...s.chronicle].slice(0, CHRONICLE_CAP),
    personal: {
      ...(s.personal ?? {}),
      [house]: { favour: after.favour, loans: after.loans, ...(after.battles ? { battles: after.battles } : {}), rel, ...(after.ledger ? { ledger: after.ledger } : {}) },
    },
  };
}
