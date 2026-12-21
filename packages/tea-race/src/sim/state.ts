/**
 * Game setup. `createInitialState` is the only place a game is born — the lobby, the API's POST
 * handler and scripts/drive.ts all go through it, so a cloud campaign and a headless one are the
 * same object.
 */
import { HOME_PORT } from './content';
import { dealOpeningCharters } from './charters';
import { hazardsForEra, scheduleFor } from './eras';
import { dealOpeningContracts, shuffledDeck } from './contracts';
import { seedFromString } from './rng';
import {
  CAPTAIN_COLOURS,
  CAPTAIN_NAMES,
  MAX_CAPTAINS,
  MIN_CAPTAINS,
  SHIP_NAMES,
  STARTING_CASH,
  TOTAL_SHARES,
} from './rules';
import type { AiProfile, Captain, GameState, Hazards, Ship } from './types';
import { DEFAULT_DIFFICULTY } from './rules';
import type { Difficulty } from './rules';

export interface NewGameOptions {
  /** Seat names for the human captains. One entry per human; empty means a pure AI game. */
  humanNames?: string[];
  /** How many computer captains to add after the humans. */
  aiCount?: number;
  /** A memorable seed string. Omitted means the game id is used, which is already unique. */
  seed?: string;
  /** ms epoch. Passed in rather than read here so the sim never touches a clock. */
  createdAt?: number;
  /**
   * Which hazards to play with. Defaults to both on for a new game; a save written before hazards
   * existed has no field at all, which reads as off and keeps the pure 1988 rules.
   */
  hazards?: Hazards;
  /** 'classic' is the 1988 board; 'voyage' is free play on a living market. */
  rules?: 'classic' | 'voyage';
  /** How well the computer captains play. Defaults to 'steady'. */
  difficulty?: Difficulty;
}

/** Profiles are handed out in rotation so a three-rival game always sees all three temperaments. */
const AI_PROFILES: AiProfile[] = ['racer', 'speculator', 'financier'];

export function createInitialState(id: string, name: string, opts: NewGameOptions = {}): GameState {
  const humanNames = (opts.humanNames ?? ['You']).filter(n => n.trim().length > 0);
  const requestedAi = Math.max(0, opts.aiCount ?? 3);

  const total = Math.min(MAX_CAPTAINS, Math.max(MIN_CAPTAINS, humanNames.length + requestedAi));
  const humans = Math.min(humanNames.length, total);
  const ais = total - humans;

  const captains: Captain[] = [];
  for (let i = 0; i < humans; i++) {
    captains.push({
      id: `p${i + 1}`,
      name: humanNames[i].trim(),
      kind: 'human',
      colour: CAPTAIN_COLOURS[i % CAPTAIN_COLOURS.length],
      cash: STARTING_CASH,
      shares: 0,
    });
  }
  for (let i = 0; i < ais; i++) {
    const seat = humans + i;
    captains.push({
      id: `p${seat + 1}`,
      name: `Capt. ${CAPTAIN_NAMES[seat % CAPTAIN_NAMES.length]}`,
      kind: 'ai',
      colour: CAPTAIN_COLOURS[seat % CAPTAIN_COLOURS.length],
      cash: STARTING_CASH,
      shares: 0,
      aiProfile: AI_PROFILES[i % AI_PROFILES.length],
    });
  }

  const ships: Ship[] = captains.map((c, i) => ({
    id: `s${i + 1}`,
    ownerId: c.id,
    name: SHIP_NAMES[i % SHIP_NAMES.length],
    location: HOME_PORT,
    voyage: null,
    hold: [],
  }));

  const seed0 = seedFromString(opts.seed?.trim() || id);
  const shuffled = shuffledDeck(seed0);
  // Free play has no commission deck at all: you trade on the spread between ports. The deck is
  // still *shuffled* so the rng stream is identical either way and a seed means the same thing in
  // both modes; it is simply never dealt from.
  const rules = opts.rules ?? 'classic';
  const dealt =
    rules === 'voyage'
      ? { seed: shuffled.seed, deck: [] as string[], seq: 1, contracts: [] }
      : dealOpeningContracts(shuffled.seed, shuffled.deck, 1);

  const planned: Hazards = opts.hazards ?? {
    weather: true,
    piracy: true,
    events: true,
    hostileBids: true,
    quaysideSales: true,
    wages: true,
    loans: true,
    deadlines: true,
    shipClasses: true,
    stocks: true,
    agents: true,
    teaRace: true,
    pressSail: true,
    encounters: true,
    charters: true,
    renown: true,
    career: true,
    ramp: true,
    letters: true,
  };

  return dealOpeningCharters({
    id,
    name: name.trim() || 'Voyage',
    rules,
    // With eras on, the plan is kept whole and only the first era's rules are put in force.
    ...(planned.ramp
      ? { rampPlan: planned, hazards: hazardsForEra(planned, 1, scheduleFor(planned, rules)), era: 1 }
      : { hazards: planned }),
    difficulty: opts.difficulty ?? DEFAULT_DIFFICULTY,
    createdAt: opts.createdAt ?? 0,
    rngSeed: dealt.seed,

    round: 1,
    turn: 0,
    activeIndex: 0,
    phase: 'roll',

    captains,
    ships,

    contracts: dealt.contracts,
    deck: dealt.deck,
    nextContractSeq: dealt.seq,
    nextShipSeq: ships.length + 1,
    nextLogSeq: 1,

    sharesRemaining: TOTAL_SHARES,
    declaration: null,
    winnerId: null,

    sailPoints: {},
    dice: {},

    log: [
      {
        seq: 0,
        turn: 0,
        round: 1,
        captainId: null,
        kind: 'contract',
        text: `${captains.length} captains lie at ${
          HOME_PORT === 'liverpool' ? 'Liverpool' : HOME_PORT
        }. Five commissions are posted on the exchange.`,
        port: HOME_PORT,
      },
    ],
  });
}

/**
 * Brings an older save up to the current shape.
 *
 * The only breaking change so far is single-cargo to three-slot holds. A save from before that
 * carries `cargo: CargoLot | null`, which migrates cleanly to a one-slot hold — discarding those
 * saves would have been the lazy option and would have thrown away real games.
 *
 * Fog of the sea was removed by the owner's decision (2026-12-21). A save written while it existed
 * may carry `fog` in its rules and plan, and each captain's fog memory (`sightings`, `visited`);
 * all of it is dropped here, so the game loads and plays on with every ship in view. A save without
 * them comes back with exactly the fields it had.
 */
export function migrateState(raw: unknown): GameState | null {
  const s = raw as (GameState & { ships?: (Ship & { cargo?: unknown })[] }) | null;
  if (!s || typeof s !== 'object' || !Array.isArray(s.ships)) return null;
  return {
    ...s,
    ...withoutFog(s),
    ships: s.ships.map(ship => {
      if (Array.isArray(ship.hold)) return ship;
      const legacy = (ship as { cargo?: GameState['ships'][number]['hold'][number] | null }).cargo;
      const { cargo: _dropped, ...rest } = ship as Ship & { cargo?: unknown };
      return { ...rest, hold: legacy ? [legacy] : [] };
    }),
  };
}

/** Rules and plan without the retired `fog` switch, captains without fog memory; only what carried them. */
function withoutFog(s: GameState): Partial<GameState> {
  const out: Partial<GameState> = {};
  const strip = (h: Hazards | undefined): Hazards | undefined => {
    if (!h || typeof h !== 'object' || !('fog' in h)) return h;
    const { fog: _fog, ...rest } = h as Hazards & { fog?: unknown };
    return rest;
  };
  if (s.hazards && 'fog' in s.hazards) out.hazards = strip(s.hazards);
  if (s.rampPlan && 'fog' in s.rampPlan) out.rampPlan = strip(s.rampPlan);
  if (Array.isArray(s.captains) && s.captains.some(c => c && ('sightings' in c || 'visited' in c))) {
    out.captains = s.captains.map(c => {
      if (!c || !('sightings' in c || 'visited' in c)) return c;
      const { sightings: _s, visited: _v, ...rest } = c as Captain & { sightings?: unknown; visited?: unknown };
      return rest;
    });
  }
  return out;
}

/** True when at least two seats are human, which is the only case needing a handover card. */
export const isHotseat = (s: GameState): boolean =>
  s.captains.filter(c => c.kind === 'human').length > 1;

export const captainById = (s: GameState, id: string): Captain | undefined =>
  s.captains.find(c => c.id === id);

export const activeCaptain = (s: GameState): Captain => s.captains[s.activeIndex];

export const shipsOf = (s: GameState, captainId: string): Ship[] =>
  s.ships.filter(sh => sh.ownerId === captainId);
