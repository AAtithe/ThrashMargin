/**
 * The reducer. `processAction(state, action)` is the only way state ever changes.
 *
 * Two conventions the rest of the codebase leans on:
 *
 *  1. An illegal action returns the SAME object it was given (reference equality, not a copy).
 *     The AI loop uses that to detect a rejected move and stop rather than spin, and the UI uses
 *     it to leave React state untouched.
 *  2. Nothing here calls Math.random or reads a clock. Dice come from `rng.ts` against
 *     `state.rngSeed`; timestamps are passed in at creation.
 */
import { HOME_PORT, goodName, portName, portSupplies } from './content';
import { drawContract, faceUpKeys, isContractComplete, nextRank } from './contracts';
import { destinationOf, plotCourse, pointsToDestination, reorderAtSea, sail } from './movement';
import { roll2d6, rollDie } from './rng';
import { planFastestRoute, seasonOf, windForShip, resolveStorm } from './weather';
import { indemnityFor, insurancePremium, resolvePiracy, routeRisk } from './hazards';
import { ladingPrice, priceStanding, saleProceeds } from './pricing';
import { AGENT_PRICE, agentInstalledText, canPlaceAgent } from './agents';
import { applyTrade, isVoyageOver, livePrice, recoverPrices, sellsFor } from './voyage';
import {
  COMPANIES,
  companyForPort,
  holdingsValue,
  nextPrice,
  openingPrices,
  STOCK_IDS,
  type StockId,
} from './stocks';
import type { ShipClassId } from './rules';
import {
  drawEvent,
  expired,
  goodEmbargoed,
  landedValue,
  portStruck,
  remember,
  stillRunning,
} from './events';
import {
  canBuyOut,
  COPPER_SPEED_BONUS,
  DECLARATION_TURNS,
  FITTING_PRICES,
  LOG_LIMIT,
  MARQUE_FEE,
  MAX_SHIPS,
  CONTRACT_LIFE_ROUNDS,
  freshness,
  PAYOUT_MULTIPLIERS,
  canHostileBid,
  hostileBidPrice,
  LOAN_INTEREST_PER_ROUND,
  LOAN_STEP,
  loanCeilingFor,
  loanRateLabel,
  wagesFor,
  hostileBidProceeds,
  SHARE_MAJORITY,
  SHARE_RAID_MULTIPLIER,
  TOTAL_SHARES,
  shareBuybackFor,
  sharePriceFor,
  SHIP_NAMES,
  SHIP_CLASSES,
  DEFAULT_SHIP_CLASS,
  slotsOf,
  speedOf,
  VICTORY_CASH,
  DAMAGE_SPEED_PENALTY,
  REPAIR_PRICE,
  TEA_RACE_PREMIUM,
  TEA_RACE_PURSE,
  shipSalePrice,
  RENOWN_CAP,
  RENOWN_FOR,
  renownSpeed,
  renownTitle,
  charterReward,
} from './rules';
import { activeCaptain, isHotseat, shipsOf } from './state';
import { currentEra, hazardsForEra, levelDriven, scheduleFor } from './eras';
import { LETTER_TERMS, drawLetter, lettersOn, pairKey } from './letters';
import { advance, charterText, chartersOn, dealOpeningCharters, drawCharter, isComplete, type CharterEvent } from './charters';
import {
  SKILL_BY_ID,
  SKILL_EFFECT,
  XP_FOR,
  canLearn,
  careerOn,
  hasSkill,
  levelFor,
  repairPriceFor,
  xpEarned,
  type SkillId,
} from './career';
import {
  RACE_FINISH,
  canCrackOn,
  drawEncounter,
  isNewSeasonLading,
  newRace,
  openRace,
  raceLots,
  racePrize,
  raceOpensOn,
  sparRisk,
} from './seamanship';
import { nextAiAction } from './ai';
import { compoundRefusal, compositionTerms } from './composition';
import { berthPrice, berthTarget, berthsAt, berthedAt, contestedOn, mustAnchor } from './quays';
import {
  establishmentAt,
  storeRefusal,
  storedLots,
  takeRefusal,
  upgradePrice,
  upgradeRefusal,
  upgradeText,
  upgradesOn,
  upgradesOwned,
  wharfFree,
  WAREHOUSE_LOTS,
} from './upgrades';
import {
  escortFee,
  escortRefusal,
  escortRisk,
  marqueRefusal,
  privateerOf,
  privateersOn,
  raidBonuses,
  raidPrizeIndex,
  raidRefusal,
} from './privateers';
import type {
  Captain,
  ContractFill,
  Errand,
  GameAction,
  Wager,
  GameState,
  Letter,
  LogEntry,
  LogKind,
  PortId,
  Ship,
} from './types';


/**
 * A captain's name in the possessive. A solo game's human is called "You", and "You's" is not
 * English: she becomes "your" ("Your" at the start of a sentence).
 */
const possessive = (name: string, capital = false): string =>
  name === 'You' ? (capital ? 'Your' : 'your') : `${name}'s`;

const money = (n: number) => `£${n.toLocaleString('en-GB')}`;

function log(
  s: GameState,
  kind: LogKind,
  text: string,
  captainId: string | null = null,
  data?: Record<string, string | number>,
  port?: PortId | null,
): GameState {
  const entry: LogEntry = { seq: s.nextLogSeq, turn: s.turn, round: s.round, captainId, kind, text };
  // Log entries carry a port (round 10): the place the line is about, for the alert feed and the
  // chart. Written only when there is one, so a line about no place keeps its old shape.
  if (port) entry.port = port;
  if (data) entry.data = data;
  const next = [...s.log, entry];
  return {
    ...s,
    nextLogSeq: s.nextLogSeq + 1,
    log: next.length > LOG_LIMIT ? next.slice(next.length - LOG_LIMIT) : next,
  };
}

/**
 * Where a line about a ship happens: her quay, or at sea the port at the end of the leg she is on
 * (the port an encounter is met "off", and the nearest one ahead of her on the chart).
 */
const shipPort = (ship: Ship): PortId | null => ship.location ?? ship.voyage?.route[0] ?? null;

const replaceShip = (s: GameState, ship: Ship): GameState => ({
  ...s,
  ships: s.ships.map(x => (x.id === ship.id ? ship : x)),
});

const updateCaptain = (s: GameState, id: string, patch: Partial<Captain>): GameState => ({
  ...s,
  captains: s.captains.map(c => (c.id === id ? { ...c, ...patch } : c)),
});

/** The active captain's ship, or null if the id is unknown, not theirs, or the phase is wrong. */
function ownShip(s: GameState, shipId: string): Ship | null {
  if (s.phase !== 'act') return null;
  const ship = s.ships.find(x => x.id === shipId);
  if (!ship) return null;
  return ship.ownerId === activeCaptain(s).id ? ship : null;
}

// ---------------------------------------------------------------------------
// Contract replacement
// ---------------------------------------------------------------------------

/** Retires any spent card and deals its replacement, keeping the five distinct. */
function replenishContracts(state: GameState): GameState {
  let s = state;
  for (const contract of s.contracts) {
    if (!isContractComplete(contract)) continue;
    const drawn = drawContract(s.rngSeed, s.deck, s.nextContractSeq, faceUpKeys(s.contracts), s.round);
    s = {
      ...s,
      rngSeed: drawn.seed,
      deck: drawn.deck,
      nextContractSeq: drawn.seq,
      contracts: s.contracts.map(c => (c.id === contract.id ? drawn.contract : c)),
    };
    s = log(
      s,
      'contract',
      `New commission posted: ${portName(drawn.contract.destination)} wants ${goodName(
        drawn.contract.good,
      )} at ${money(drawn.contract.price)} a lot. Load it wherever you can get it.`,
      null,
      undefined,
      drawn.contract.destination,
    );
  }
  return s;
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------

/**
 * Everything a captain is worth: cash, ships at what they cost, shares at the bank's current band,
 * and whatever is in the holds. Used when a claim collapses and the game is decided on assets.
 */
export function assetValue(state: GameState, captain: Captain): number {
  const ships = state.ships.filter(sh => sh.ownerId === captain.id);
  const holds = ships.reduce(
    (sum, sh) => sum + sh.hold.reduce((n, lot) => n + lot.paid, 0),
    0,
  );
  return (
    captain.cash +
    ships.reduce((n, sh) => n + SHIP_CLASSES[sh.shipClass ?? DEFAULT_SHIP_CLASS].price, 0) +
    captain.shares * sharePriceFor(TOTAL_SHARES - captain.shares) +
    holds -
    // Net of what is owed. A failed declaration is settled on this figure, and a captain who has
    // borrowed their way to the top of the table has not actually got there.
    (captain.debt ?? 0) -
    (captain.arrears ?? 0) -
    (captain.patron?.amount ?? 0) +
    // Stakes lodged on open wagers are hers until the wager settles.
    (state.wagers ?? []).filter(w => w.a === captain.id || w.b === captain.id).reduce((n, w) => n + w.stake, 0) +
    holdingsValue(captain.holdings, state.stockPrices) +
    // Port upgrades: a lot ashore in her warehouse is hers exactly as one in a hold is.
    storedLots(state, captain.id).reduce((n, e) => n + e.lot.paid, 0)
  );
}

function resolveDeclaration(state: GameState): GameState {
  const d = state.declaration;
  if (!d) return state;
  const captain = state.captains.find(c => c.id === d.captainId);
  if (!captain) return { ...state, declaration: null };

  const ships = shipsOf(state, captain.id).length;
  const holdsMajority = captain.shares >= SHARE_MAJORITY;
  const holdsCash = captain.cash >= VICTORY_CASH;

  if (holdsMajority && holdsCash && ships >= 1) {
    let s: GameState = { ...state, declaration: null, winnerId: captain.id, phase: 'over' };
    return log(
      s,
      'victory',
      `${captain.name === 'You' ? 'You carry' : `${captain.name} carries`} the company: ${captain.shares} shares, ${money(
        captain.cash,
      )} in hand and ${ships} ship${ships === 1 ? '' : 's'} still afloat.`,
      captain.id,
    );
  }

  // A failed claim ends the game outright — the declarer loses, and the company goes to whoever
  // holds the most by value. Straight from the source, and it means nobody is ever locked out of
  // winning just because they lost the share race: out-trade the table and the collapse hands it to
  // you. It also removes the endgame drag, since a lapse used to restart the whole thing.
  const missing: string[] = [];
  if (!holdsMajority) missing.push(`only ${captain.shares} shares`);
  if (!holdsCash) missing.push(`only ${money(captain.cash)} in hand`);
  if (ships < 1) missing.push('no ship afloat');

  const ranked = state.captains
    .filter(c => c.id !== captain.id)
    .map(c => ({ c, worth: assetValue(state, c) }))
    .sort((a, b) => b.worth - a.worth);
  const heir = ranked[0];

  let s: GameState = { ...state, declaration: null, phase: 'over', winnerId: heir?.c.id ?? null };
  s = log(
    s,
    'lapse',
    `${possessive(captain.name, true)} claim collapses: ${missing.join(', ')}. The company is broken up.`,
    captain.id,
  );
  if (heir) {
    s = log(
      s,
      'victory',
      `${heir.c.name} is left holding the most by value (${money(
        heir.worth,
      )} in cash, ships and shares) and takes the company.`,
      heir.c.id,
    );
  }
  return s;
}

/**
 * Withdraws commissions that have been on the board too long and posts fresh ones.
 *
 * Expires a card whatever its state, including one that already has first money taken. Losing the
 * remaining second place to the clock is the sharpest version of the pressure this exists to create:
 * a run you were saving for later can simply stop being available.
 */
function expireContracts(state: GameState): GameState {
  if (!state.hazards?.deadlines) return state;

  let s = state;
  for (const contract of state.contracts) {
    const posted = contract.postedOn;
    if (posted === undefined) continue;
    if (s.round - posted < CONTRACT_LIFE_ROUNDS) continue;

    const drawn = drawContract(s.rngSeed, s.deck, s.nextContractSeq, faceUpKeys(s.contracts), s.round);
    s = {
      ...s,
      rngSeed: drawn.seed,
      deck: drawn.deck,
      nextContractSeq: drawn.seq,
      contracts: s.contracts.map(c => (c.id === contract.id ? drawn.contract : c)),
    };
    s = log(
      s,
      'contract',
      `The ${goodName(contract.good)} commission for ${portName(
        contract.destination,
      )} is withdrawn unfilled. ${portName(drawn.contract.destination)} wants ${goodName(
        drawn.contract.good,
      )} in its place.`,
      null,
      { expired: contract.id, good: contract.good },
      contract.destination,
    );
  }
  return s;
}

/**
 * Runs the world event deck for the round just starting: retires what has expired, then draws.
 *
 * No new event is drawn once a declaration is live. The endgame is a fixed countdown against a
 * fixed target and it took real work to make it resolve exactly once; a strike landing on the
 * declarer's home port mid-count would settle the game by dice instead of by play.
 *
 * Expiry, though, keeps running throughout — and it must. Gating the whole of this function on the
 * declaration was the first version, and it quietly froze the deck: anything in force at the moment
 * somebody declared stayed in force for the rest of the game, port closures included. The harness
 * caught it as "bounty in force has not expired". Retiring news is never the unfair half.
 */
function turnTheWorld(state: GameState): GameState {
  if (!state.hazards?.events) return state;
  if (state.phase === 'over') return state;

  let s = state;
  const active = s.events ?? [];
  const done = expired(active, s.round);
  const running = stillRunning(active, s.round);

  if (done.length > 0) {
    s = { ...s, events: running };
    for (const e of done) {
      s = log(s, 'event', `${e.headline}. The news is stale; trade returns to normal.`, null, {
        event: e.kind,
        ended: 1,
      }, e.port);
    }
  }

  if (s.declaration || s.winnerId) return s;

  const draw = drawEvent(s.rngSeed, s.round, running, s.nextEventSeq ?? 1, s.recentEvents ?? []);
  s = { ...s, rngSeed: draw.seed };
  if (!draw.event) return s;

  const e = draw.event;
  s = {
    ...s,
    events: [...(s.events ?? running), e],
    nextEventSeq: e.id + 1,
    recentEvents: remember(s.recentEvents ?? [], e.kind),
  };
  return log(s, 'event', `${e.headline}. ${e.detail}`, null, {
    event: e.kind,
    until: e.until,
    ...(e.port ? { port: e.port } : {}),
    ...(e.good ? { good: e.good } : {}),
  }, e.port);
}

/**
 * Moves the shipping exchange, then clears the round's trade tally.
 *
 * Prices are driven by what captains actually landed, so the market is a readable consequence of
 * play rather than a random walk: if you can see where the cards are sending everyone, you can see
 * which company is about to move.
 */
function settleExchange(state: GameState): GameState {
  if (!state.hazards?.stocks) return state;

  const prices = { ...(state.stockPrices ?? openingPrices()) };
  const volume = state.stockVolume ?? {};
  const moved: string[] = [];

  for (const id of STOCK_IDS) {
    const before = prices[id] ?? COMPANIES[id].base;
    const after = nextPrice(before, COMPANIES[id].base, volume[id] ?? 0);
    prices[id] = after;
    if (after !== before) moved.push(`${COMPANIES[id].name} ${after > before ? 'up' : 'down'} to ${money(after)}`);
  }

  let s: GameState = { ...state, stockPrices: prices, stockVolume: {} };
  if (moved.length > 0) s = log(s, 'stock', `On the exchange: ${moved.join(', ')}.`, null);
  return s;
}

/** Buy into one of the other companies at the price on the board. */
function doBuyStock(state: GameState, stock: StockId, lots = 1): GameState {
  if (state.phase !== 'act' || !state.hazards?.stocks) return state;
  if (!COMPANIES[stock] || lots < 1) return state;

  const captain = activeCaptain(state);
  const price = state.stockPrices?.[stock] ?? COMPANIES[stock].base;
  const cost = price * lots;
  if (captain.cash < cost) return state;

  const holdings = { ...(captain.holdings ?? {}) };
  holdings[stock] = (holdings[stock] ?? 0) + lots;
  const s = updateCaptain(state, captain.id, { cash: captain.cash - cost, holdings });
  return log(
    s,
    'stock',
    `${captain.name} buys ${lots} of ${COMPANIES[stock].name} at ${money(price)}, ${money(cost)} in all.`,
    captain.id,
    { stock, lots, price },
  );
}

/** Sell out of a company at the price on the board. No discount: this is a real market. */
function doSellStock(state: GameState, stock: StockId, lots = 1): GameState {
  if (state.phase !== 'act' || !state.hazards?.stocks) return state;
  const captain = activeCaptain(state);
  const held = captain.holdings?.[stock] ?? 0;
  const selling = Math.min(held, Math.max(1, lots));
  if (selling <= 0) return state;

  const price = state.stockPrices?.[stock] ?? COMPANIES[stock].base;
  const holdings = { ...(captain.holdings ?? {}) };
  holdings[stock] = held - selling;
  const s = updateCaptain(state, captain.id, {
    cash: captain.cash + price * selling,
    holdings,
  });
  return log(
    s,
    'stock',
    `${captain.name} sells ${selling} of ${COMPANIES[stock].name} at ${money(price)}, ${money(
      price * selling,
    )} in all.`,
    captain.id,
    { stock, lots: selling, price, sold: 1 },
  );
}

/**
 * Crew wages, victualling and interest, charged at the turn of every round.
 *
 * Deliberately not a bankruptcy system. A captain who cannot pay hands over what they have and the
 * remainder becomes arrears, which are then taken off the top of anything they earn. That is a real
 * constraint — a broke captain's next delivery is not their own money — without needing a way to
 * eliminate a player, which this game has no other use for and which would interact badly with a
 * share market that requires everyone to keep holding their shares.
 */
function chargeStandingCosts(state: GameState): GameState {
  const wagesOn = state.hazards?.wages ?? false;
  const loansOn = state.hazards?.loans ?? false;
  if (!wagesOn && !loansOn) return state;

  let s = state;
  for (const captain of state.captains) {
    const ships = s.ships.filter(sh => sh.ownerId === captain.id);
    const laden = ships.reduce((n, sh) => n + sh.hold.length, 0);

    const bosun = careerOn(state) && hasSkill(captain, 'bosun') ? SKILL_EFFECT.bosunWagesPerShip * ships.length : 0;
    const wages = wagesOn ? Math.max(0, wagesFor(ships.length, laden) - bosun) : 0;
    const debt = captain.debt ?? 0;
    const interest = loansOn && debt > 0 ? Math.ceil(debt * LOAN_INTEREST_PER_ROUND) : 0;
    const owed = wages + interest + (captain.arrears ?? 0);
    if (owed <= 0) continue;

    const current = s.captains.find(c => c.id === captain.id)!;
    const paid = Math.min(current.cash, owed);
    const short = owed - paid;
    s = updateCaptain(s, captain.id, {
      cash: current.cash - paid,
      ...(short > 0 || current.arrears ? { arrears: short } : {}),
    });

    s = log(
      s,
      'wages',
      short > 0
        ? `${captain.name} cannot meet the ${money(owed)} due: ${money(paid)} paid, ${money(
            short,
          )} left owing.`
        : `${captain.name} pays ${money(owed)} in wages${interest > 0 ? ' and interest' : ''}.`,
      captain.id,
      { wages, interest, paid, arrears: short },
    );
  }
  return s;
}

/** Install a permanent agent at a port. */
function doHireAgent(state: GameState, port: string): GameState {
  if (state.phase !== 'act' || !state.hazards?.agents) return state;
  const captain = activeCaptain(state);
  if (!canPlaceAgent(state, captain.id, port)) return state;

  const held = [...(captain.agents ?? []), port];
  const s = updateCaptain(state, captain.id, {
    cash: captain.cash - AGENT_PRICE,
    agents: held,
  });
  return log(s, 'agent', agentInstalledText(captain.name, port, held.length), captain.id, {
    port,
    price: AGENT_PRICE,
    agents: held.length,
  }, port);
}

/**
 * Port upgrades: grow her agent at a port into a warehouse, or a warehouse into a wharf
 * (`sim/upgrades.ts`). Paid to the bank. A new wharf takes in a ship of hers already waiting in
 * that port's roads at once: the berth is hers the moment it is built.
 */
function doUpgradePort(state: GameState, port: string): GameState {
  if (state.phase !== 'act' || !upgradesOn(state)) return state;
  const captain = activeCaptain(state);
  if (typeof port !== 'string' || upgradeRefusal(state, captain.id, port) !== null) return state;
  const tier = establishmentAt(state, captain.id, port);
  const price = upgradePrice(state, captain.id, port)!;
  const next = (tier + 1) as 2 | 3;
  let s = updateCaptain(state, captain.id, {
    cash: captain.cash - price,
    establishments: { ...(captain.establishments ?? {}), [port]: next },
  });
  s = log(s, 'agent', upgradeText(captain.name, port, next, price), captain.id, {
    port,
    tier: next,
    price,
    upgrades: upgradesOwned(s, captain.id),
  }, port);
  if (next === 3 && contestedOn(s) && wharfFree(s, captain.id, port)) {
    const waiting = shipsOf(s, captain.id).find(sh => sh.location === port && sh.roads);
    if (waiting) {
      const { roads: _r, roadsTurn: _w, ...rest } = waiting;
      s = replaceShip(s, { ...rest, berthedTurn: s.turn });
      s = log(s, 'arrive', `${waiting.name} warps in alongside the new wharf at ${portName(port)}.`, captain.id, {
        shipId: waiting.id,
        berthed: 1,
        wharf: 1,
        port,
      }, port);
      s = onArrival(s, waiting.id);
    }
  }
  return s;
}

/**
 * Port upgrades: a lot from the ship into her warehouse at the ship's quay. The first lot of that
 * good in her hold goes, unchanged (`paid`, `boughtOnTurn` and all, so freshness runs ashore).
 */
function doStoreCargo(state: GameState, shipId: string, good: string): GameState {
  if (!upgradesOn(state)) return state;
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null) return state;
  const port = ship.location;
  if (storeRefusal(state, shipId, good, portStruck(state, port)) !== null) return state;
  const captain = activeCaptain(state);
  const at = ship.hold.findIndex(l => l.good === good);
  const lot = ship.hold[at];
  const stored = [...(captain.warehouse?.[port] ?? []), lot];
  let s = replaceShip(state, { ...ship, hold: ship.hold.filter((_, i) => i !== at) });
  s = updateCaptain(s, captain.id, { warehouse: { ...(captain.warehouse ?? {}), [port]: stored } });
  return log(
    s,
    'warehouse',
    `${ship.name} puts ${goodName(good)} ashore in the warehouse at ${portName(port)}, ${stored.length} of ${WAREHOUSE_LOTS}.`,
    captain.id,
    { shipId: ship.id, good, port, paid: lot.paid, stored: 1, lots: stored.length },
    port,
  );
}

/** Port upgrades: a lot from her warehouse at the ship's quay into the hold, the first of that good. */
function doTakeCargo(state: GameState, shipId: string, good: string): GameState {
  if (!upgradesOn(state)) return state;
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null) return state;
  const port = ship.location;
  if (takeRefusal(state, shipId, good, portStruck(state, port)) !== null) return state;
  const captain = activeCaptain(state);
  const lots = captain.warehouse?.[port] ?? [];
  const at = lots.findIndex(l => l.good === good);
  const lot = lots[at];
  const left = lots.filter((_, i) => i !== at);
  const warehouse = { ...(captain.warehouse ?? {}) };
  if (left.length > 0) warehouse[port] = left;
  else delete warehouse[port];
  let s = replaceShip(state, { ...ship, hold: [...ship.hold, lot] });
  s = updateCaptain(s, captain.id, { warehouse });
  return log(
    s,
    'warehouse',
    `${ship.name} loads ${goodName(good)} from the warehouse at ${portName(port)}, ${ship.hold.length + 1} of ${slotsOf(ship.shipClass)} slots full.`,
    captain.id,
    { shipId: ship.id, good, port, paid: lot.paid, taken: 1, lots: left.length },
    port,
  );
}

/** Draw down another step against the fleet. */
function doTakeLoan(state: GameState): GameState {
  if (state.phase !== 'act' || !state.hazards?.loans) return state;
  const captain = activeCaptain(state);
  const debt = captain.debt ?? 0;
  const fleet = state.ships.filter(sh => sh.ownerId === captain.id).length;
  if (debt + LOAN_STEP > loanCeilingFor(fleet, captain.shares)) return state;

  let s = updateCaptain(state, captain.id, {
    cash: captain.cash + LOAN_STEP,
    debt: debt + LOAN_STEP,
  });
  return log(
    s,
    'wages',
    `${captain.name} draws ${money(LOAN_STEP)} against the fleet, leaving ${money(
      debt + LOAN_STEP,
    )} outstanding at ${loanRateLabel()} a round.`,
    captain.id,
    { borrowed: LOAN_STEP, debt: debt + LOAN_STEP },
  );
}

/**
 * Pay down as much of the debt as one step and the purse allow. With loans out of play the only
 * debt there can be is a composition's mortgage (`sim/composition.ts`), which may always be repaid.
 */
function doRepayLoan(state: GameState): GameState {
  if (state.phase !== 'act') return state;
  const captain = activeCaptain(state);
  if (!state.hazards?.loans && captain.compoundedRound === undefined) return state;
  const debt = captain.debt ?? 0;
  if (debt <= 0) return state;
  const paying = Math.min(debt, LOAN_STEP, captain.cash);
  if (paying <= 0) return state;

  const s = updateCaptain(state, captain.id, {
    cash: captain.cash - paying,
    debt: debt - paying,
  });
  return log(
    s,
    'wages',
    `${captain.name} pays ${money(paying)} off the debt, leaving ${money(debt - paying)} outstanding.`,
    captain.id,
    { repaid: paying, debt: debt - paying },
  );
}

/**
 * The close of a free-play voyage: no declaration, no majority, largest fortune takes it.
 *
 * Settled on `assetValue`, which already nets out debt and arrears and counts hulls, holds and any
 * exchange holdings — so a captain who borrowed their way to a big cash pile has not actually won.
 */
function reckonVoyage(state: GameState): GameState {
  const ranked = [...state.captains]
    .map(c => ({ c, worth: assetValue(state, c) }))
    .sort((a, b) => b.worth - a.worth || a.c.id.localeCompare(b.c.id));
  const winner = ranked[0];

  let s: GameState = { ...state, phase: 'over', winnerId: winner.c.id };
  s = log(
    s,
    'victory',
    `The season closes. ${winner.c.name} finishes worth ${money(winner.worth)} (` +
      `${ranked
        .slice(1)
        .map(r => `${r.c.name} ${money(r.worth)}`)
        .join(', ')}) and takes the honours.`,
    winner.c.id,
    { worth: winner.worth },
  );
  return s;
}

const RULE_NAMES: Partial<Record<keyof import('./types').Hazards, string>> = {
  weather: 'wind and weather',
  shipClasses: 'ship classes',
  quaysideSales: 'quayside sales',
  charters: "owners' charters",
  renown: 'ship renown',
  wages: 'crew wages',
  loans: 'loans',
  stocks: 'the shipping exchange',
  agents: 'port agents',
  piracy: 'pirates',
  encounters: 'encounters at sea',
  pressSail: 'cracking on',
  events: 'world events',
  letters: "the captain's letters",
  teaRace: 'the Great Tea Race',
  deadlines: 'commissions on a clock',
  hostileBids: 'hostile bids',
  contested: 'contested quays',
  privateers: 'escorts and privateers',
  portUpgrades: 'port upgrades',
};

/**
 * Eras: at the turn of the round, put in force whatever the new era brings from the game's plan.
 *
 * Commissions already face-up when the clock arrives are restamped to today. Without that they
 * would all carry their posting date from round one, and the first round of the era would withdraw
 * the entire board at once.
 */
function turnTheEra(state: GameState): GameState {
  const plan = state.rampPlan;
  if (!plan || state.phase === 'over') return state;
  const schedule = scheduleFor(plan, state.rules);
  const era = currentEra(state);
  if (era.era <= (state.era ?? 1)) return state;

  const hazards = hazardsForEra(plan, era.era, schedule);
  let s: GameState = { ...state, hazards, era: era.era };
  if (hazards.deadlines && !state.hazards?.deadlines) {
    s = { ...s, contracts: s.contracts.map(c => ({ ...c, postedOn: s.round })) };
  }
  // Charters arriving mid-game are dealt the moment they come into play.
  if (hazards.charters && !state.hazards?.charters) s = dealOpeningCharters(s);

  // A captain who levelled twice in one round arrives two stages on, and is told about both.
  const passed = schedule.filter(e => e.era > (state.era ?? 1) && e.era <= era.era);
  // Escorts and privateers ride on piracy: without it they never come into play, so are not announced.
  const arrived = passed
    .flatMap(e => e.brings)
    .filter(k => hazards[k] && !(k === 'privateers' && !hazards.piracy))
    .map(k => RULE_NAMES[k] ?? k);
  const byLevel = era.level !== undefined && levelDriven(plan, state.rules);
  return log(
    s,
    'era',
    `${byLevel ? `Level ${era.level}: ${era.name}` : `A new era: ${era.name}`}. ${
      arrived.length ? `${arrived[0].charAt(0).toUpperCase()}${arrived.join(', ').slice(1)} ${arrived.length === 1 ? 'comes' : 'come'} into play.` : era.blurb
    }`,
    null,
    { era: era.era, ...(byLevel ? { level: era.level! } : {}) },
  );
}

/** Moves to the next seat, handling the round roll-over and the declaration countdown. */
function advanceSeat(state: GameState): GameState {
  let s: GameState = {
    ...state,
    sailPoints: {},
    dice: {},
    // Only written when present, so a game with seamanship off keeps exactly the shape it had.
    ...(state.crackedOn ? { crackedOn: {} } : {}),
    ...(state.encounters ? { encounters: {} } : {}),
    // A letter not answered by the end of the turn is a letter declined.
    ...(state.letters ? { letters: {} } : {}),
    turn: state.turn + 1,
    phase: 'roll',
  };

  const nextIndex = (s.activeIndex + 1) % s.captains.length;
  s = { ...s, activeIndex: nextIndex };
  if (nextIndex === 0) {
    s = { ...s, round: s.round + 1 };
    s = turnTheEra(s);
    s = chargeStandingCosts(s);
    s = recoverPrices(s);
    s = settleExchange(s);
    if (isVoyageOver(s)) return reckonVoyage(s);
    s = expireContracts(s);
    s = turnTheWorld(s);
    s = turnTheTeaSeason(s);
    s = settleThePost(s);
  }

  // Every individual turn, not once per completed round — see DECLARATION_TURNS. Read as rounds it
  // made the endgame forty-eight turns long at a four-captain table.
  if (s.declaration) {
    const remaining = s.declaration.turnsRemaining - 1;
    s = { ...s, declaration: { ...s.declaration, turnsRemaining: remaining } };
    if (remaining <= 0) s = resolveDeclaration(s);
  }
  return s;
}

/**
 * Plays one computer captain's whole turn, then hands the seat on. Exported because an all-AI
 * table (scripts/drive.ts) drives turns explicitly rather than relying on END_TURN's auto-run,
 * which only fires when there is a human waiting.
 *
 * `observe` is called after every action the captain takes. A whole AI turn is otherwise atomic
 * from the outside, which hides anything that happens and reverses within it — notably a card
 * taking both its fills in one turn, so that it is retired before any per-turn check could see it.
 */
export function runAiTurn(
  state: GameState,
  observe?: (s: GameState, action: GameAction) => void,
): GameState {
  if (state.phase === 'over') return state;
  const roll: GameAction = { type: 'ROLL' };
  let s = processAction(state, roll);
  observe?.(s, roll);

  // Bounded: a mis-scoring AI that keeps proposing the same rejected move must not wedge the game.
  for (let guard = 0; guard < 40; guard++) {
    const action = nextAiAction(s);
    if (!action || action.type === 'END_TURN') break;
    const after = processAction(s, action);
    if (after === s) break; // rejected — stop rather than spin
    s = after;
    observe?.(s, action);
  }
  return advanceSeat(s);
}

function endTurn(state: GameState): GameState {
  let s = advanceSeat(state);
  const hasHuman = s.captains.some(c => c.kind === 'human');

  if (hasHuman) {
    let guard = 0;
    while (s.phase !== 'over' && activeCaptain(s).kind === 'ai' && guard++ < s.captains.length) {
      s = runAiTurn(s);
    }
  }

  if (s.phase !== 'over' && isHotseat(s)) s = { ...s, phase: 'handover' };
  return s;
}

// ---------------------------------------------------------------------------
// Individual actions
// ---------------------------------------------------------------------------

function doRoll(state: GameState): GameState {
  if (state.phase !== 'roll') return state;
  const captain = activeCaptain(state);
  const season = seasonOf(state.round);
  const weather = state.hazards?.weather ?? false;
  const piracy = state.hazards?.piracy ?? false;
  let s: GameState = { ...state, phase: 'act' };

  const sailPoints: Record<string, number> = {};
  const dice: Record<string, [number, number]> = {};
  let seed = s.rngSeed;

  for (const ship of shipsOf(s, captain.id)) {
    const r = roll2d6(seed);
    seed = r.seed;

    // Wind is applied to the leg the ship is on when she takes it, and to that whole roll. A ship
    // that crosses a waypoint mid-turn keeps the old leg's wind for the remainder — a deliberate
    // simplification, so the number shown is the number used.
    const wind = weather ? windForShip(ship, season) : null;
    const copper = ship.fittings?.copper ? COPPER_SPEED_BONUS : 0;
    // Her class rides on the same roll as wind and copper, rather than being a separate stat, so a
    // heavy hull is slow in exactly the way a foul wind is slow and the two simply add.
    const hull = state.hazards?.shipClasses ? speedOf(ship.shipClass) : 0;
    // A damaged ship pays for it on every roll until she is made good.
    const damage = ship.damaged ? DAMAGE_SPEED_PENALTY : 0;
    // A famous ship ships the best hands, and it shows on every roll.
    const crew = state.hazards?.renown ? renownSpeed(ship.renown) : 0;
    const nav = careerOn(state) && hasSkill(captain, 'navigator') ? SKILL_EFFECT.navigatorBonus : 0;
    // Crews refused their leave work the ship with a will to match, for one roll.
    const sullen = captain.sullen ? LETTER_TERMS.sullenPenalty : 0;
    sailPoints[ship.id] = Math.max(0, r.total + (wind?.modifier ?? 0) + copper + hull + crew + nav - damage - sullen);
    dice[ship.id] = r.dice;
  }
  s = { ...s, rngSeed: seed, sailPoints, dice };

  const rolls = Object.entries(dice)
    .map(([id, d]) => {
      const ship = s.ships.find(x => x.id === id);
      const total = s.sailPoints[id] ?? 0;
      const raw = d[0] + d[1];
      return `${ship?.name}: ${d[0]}+${d[1]}${total !== raw ? ` = ${total}` : ''}`;
    })
    .join(', ');
  s = log(s, 'roll', `${captain.name} takes the wind: ${rolls}.`, captain.id);
  if (captain.sullen) s = updateCaptain(s, captain.id, { sullen: undefined });
  // The post, at the top of the turn.
  s = deliverPost(s, captain.id);

  // Contested quays: a ship waiting in the roads takes a berth that has come free.
  s = berthFromRoads(s, captain.id);
  // A ship already lying in London with the new season's tea lands it now — she may have arrived
  // during a strike, or before the race opened.
  for (const ship of shipsOf(s, captain.id)) if (ship.location) s = onArrival(s, ship.id);

  // Ships already at sea have no decision to make; advance them now.
  for (const ship of shipsOf(s, captain.id)) {
    if (!ship.voyage) continue;

    if (weather) {
      const wind = windForShip(ship, season);
      if (wind && wind.modifier !== 0) {
        s = log(
          s,
          'sail',
          `${ship.name} is ${wind.modifier > 0 ? 'carried' : 'held'}: ${wind.label}, ${
            wind.modifier > 0 ? '+' : ''
          }${wind.modifier} points.`,
          captain.id,
          { shipId: ship.id, band: wind.band, modifier: wind.modifier },
          shipPort(ship),
        );
      }
    }

    const points = s.sailPoints[ship.id] ?? 0;
    const outcome = sail(ship, points);
    s = replaceShip(s, outcome.ship);
    // Tying up forfeits the rest of the roll — you cannot bank the wind and set off again.
    const left = outcome.arrivedAt ? 0 : points - outcome.spent;
    s = { ...s, sailPoints: { ...s.sailPoints, [ship.id]: left } };
    if (outcome.arrivedAt) {
      s = log(s, 'arrive', `${ship.name} ties up at ${portName(outcome.arrivedAt)}.`, captain.id, undefined, outcome.arrivedAt);
      s = arriveAtQuay(s, ship.id);
      s = onArrival(s, ship.id);
    } else if (outcome.spent > 0) {
      const dest = destinationOf(outcome.ship);
      s = log(
        s,
        'sail',
        `${ship.name} makes ${outcome.spent} points, ${pointsToDestination(
          outcome.ship,
        )} still to run to ${dest ? portName(dest) : 'her destination'}.`,
        captain.id,
        undefined,
        dest,
      );
    }

    // Hazards fall on ships still at sea after the run — a ship that reached port is safe in it.
    const afloat = s.ships.find(x => x.id === ship.id)!;
    if (weather && afloat.voyage) s = applyStorm(s, afloat, season, captain.id);
    const stillAfloat = s.ships.find(x => x.id === ship.id)!;
    if (piracy && stillAfloat.voyage) s = applyPiracy(s, stillAfloat, captain.id);

    // Last, something met at sea that asks for a decision.
    const underWay = s.ships.find(x => x.id === ship.id)!;
    if (s.hazards?.encounters && underWay.voyage) {
      const drawn = drawEncounter(s.rngSeed, underWay);
      s = { ...s, rngSeed: drawn.seed };
      if (drawn.encounter) {
        const e = drawn.encounter;
        s = { ...s, encounters: { ...(s.encounters ?? {}), [ship.id]: e } };
        s = log(s, 'encounter', `${e.headline}. ${e.detail}`, captain.id, { shipId: ship.id, kind: e.kind, offered: 1 }, shipPort(underWay));
      }
    }
  }
  return s;
}

/** Weather on a ship at sea. Costs time and nothing else — never a ship, never a cargo. */
function applyStorm(state: GameState, ship: Ship, season: ReturnType<typeof seasonOf>, captainId: string): GameState {
  const rolled = resolveStorm(state.rngSeed, ship, season);
  const eye = careerOn(state) && hasSkill(state.captains.find(c => c.id === captainId), 'weatherEye');
  const outcome = eye && rolled.setback > 0
    ? { ...rolled, setback: Math.max(1, Math.round(rolled.setback * SKILL_EFFECT.weatherEyeStorm)) }
    : rolled;
  let s: GameState = { ...state, rngSeed: outcome.seed };
  if (outcome.setback <= 0 || !ship.voyage) return s;
  s = gainXp(s, captainId, XP_FOR.weathered);

  s = replaceShip(s, {
    ...ship,
    voyage: { ...ship.voyage, legRemaining: ship.voyage.legRemaining + outcome.setback },
  });
  // Whatever was left of this turn's wind goes with it.
  s = { ...s, sailPoints: { ...s.sailPoints, [ship.id]: 0 } };
  return log(
    s,
    'storm',
    `${ship.name} is caught by heavy weather and driven back ${outcome.setback} points.${
      ship.fittings?.copper ? ' Her copper saved her the worst of it.' : ''
    }`,
    captainId,
    { shipId: ship.id, setback: outcome.setback },
    shipPort(ship),
  );
}

/** Pirates on a ship at sea, in waters that carry a rating. Ransom is the common outcome. */
function applyPiracy(state: GameState, ship: Ship, captainId: string): GameState {
  const captain = state.captains.find(c => c.id === captainId)!;
  // A gunner's ships all sail as if armed.
  const armed =
    careerOn(state) && hasSkill(captain, 'gunner') ? { ...ship, fittings: { ...(ship.fittings ?? {}), guns: true } } : ship;
  const outcome = resolvePiracy(state.rngSeed, armed, captain.cash);
  let s: GameState = { ...state, rngSeed: outcome.seed };
  if (outcome.kind === 'none') return s;
  s = gainXp(s, captainId, XP_FOR.weathered);

  const covered = ship.insured ? indemnityFor(outcome, ship) : 0;

  if (outcome.kind === 'beatenOff') {
    // Escorts and privateers: her escort fought them off. Nothing lost.
    return log(
      s,
      'escort',
      `Pirates try to take ${ship.name}, and her escort beats them off.`,
      captainId,
      { shipId: ship.id, beatenOff: 1 },
      shipPort(ship),
    );
  }

  if (outcome.kind === 'ransom') {
    s = updateCaptain(s, captainId, { cash: captain.cash - outcome.amount + covered });
    s = log(
      s,
      'piracy',
      `${ship.name} is boarded and ransomed for ${money(outcome.amount)}.${
        ship.fittings?.guns ? ' Her guns bought her off cheaply.' : ''
      }`,
      captainId,
      { shipId: ship.id, ransom: outcome.amount },
      shipPort(ship),
    );
  } else {
    // Pirates take the whole hold. With three slots that finally hurts, which is the point.
    const lost = ship.hold;
    s = replaceShip(s, { ...ship, hold: [] });
    if (covered > 0) s = updateCaptain(s, captainId, { cash: captain.cash + covered });
    s = log(
      s,
      'piracy',
      `${ship.name} is taken and stripped: ${
        lost.length ? lost.map(l => goodName(l.good)).join(', ') : 'her cargo'
      } gone.`,
      captainId,
      { shipId: ship.id, seized: lost.reduce((n, l) => n + l.paid, 0), units: lost.length },
      shipPort(ship),
    );
  }

  if (covered > 0) {
    s = log(
      s,
      'insurance',
      `The underwriters make ${money(covered)} good on ${ship.name}'s policy.`,
      captainId,
      { shipId: ship.id, indemnity: covered },
      shipPort(ship),
    );
  }
  return s;
}

// ---------------------------------------------------------------------------
// Seamanship — the Great Tea Race, cracking on, encounters. See sim/seamanship.ts.
// ---------------------------------------------------------------------------

/**
 * Opens this year's race on its round and closes last year's when its time is up. Deterministic —
 * the race is a fixed date in the calendar, never a draw — so it runs straight through a
 * declaration: everybody could see it coming.
 */
function turnTheTeaSeason(state: GameState): GameState {
  if (!state.hazards?.teaRace || state.rules !== 'classic' || state.phase === 'over') return state;
  let s = state;
  const race = s.teaRace;

  if (race && !race.closed && s.round > race.closesOn) {
    s = { ...s, teaRace: { ...race, closed: true } };
    s = log(
      s,
      'teaRace',
      race.placings.length === 0
        ? `The year ${race.year} tea race goes unclaimed. Nobody landed the new season's tea in London.`
        : `The tea race closes with only one ship home. Second money goes unclaimed.`,
      null,
      { closed: 1, year: race.year },
      RACE_FINISH,
    );
  }

  if (raceOpensOn(s.round)) {
    const fresh = newRace(s.round);
    s = { ...s, teaRace: fresh };
    s = log(
      s,
      'teaRace',
      `The new season's tea is coming down to Foochow, Shanghai and Hong Kong. The Great Tea Race is ` +
        `on: first ship to land it in London takes a ${money(TEA_RACE_PURSE[1])} purse and ` +
        `${TEA_RACE_PREMIUM[1]}x for every lot, second ${money(TEA_RACE_PURSE[2])} and ${TEA_RACE_PREMIUM[2]}x. Tea loaded at a China port from now counts.`,
      null,
      { opened: 1, year: fresh.year, closesOn: fresh.closesOn },
      RACE_FINISH,
    );
  }
  return s;
}

/**
 * Lands a ship's new-season tea if she is lying in London with the race still open. Called on every
 * arrival and at the top of her owner's roll, so a ship that arrives during a strike lands it the
 * moment the quay reopens.
 */
function landNewSeasonTea(state: GameState, shipId: string): GameState {
  const race = openRace(state);
  if (!race) return state;
  const ship = state.ships.find(x => x.id === shipId);
  if (!ship || ship.location !== RACE_FINISH) return state;
  if (portStruck(state, RACE_FINISH)) return state;
  const lots = raceLots(ship, race);
  const prize = racePrize(race, lots.length);
  if (!prize) return state;

  const captain = state.captains.find(c => c.id === ship.ownerId)!;
  const paid = prize.purse + prize.premium;
  let s = updateCaptain(state, captain.id, {
    cash: captain.cash + paid,
    ...(prize.rank === 1
      ? { teaRaceWins: (captain.teaRaceWins ?? 0) + 1 }
      : { teaRaceSeconds: (captain.teaRaceSeconds ?? 0) + 1 }),
  });
  s = replaceShip(s, { ...ship, hold: ship.hold.filter(lot => !lots.includes(lot)) });
  const placings = [
    ...race.placings,
    { captainId: captain.id, shipId: ship.id, shipName: ship.name, round: s.round, rank: prize.rank, paid, units: lots.length },
  ];
  const closed = placings.length >= 2;
  s = { ...s, teaRace: { ...race, placings, closed } };
  s = log(
    s,
    'teaRace',
    `${ship.name} ${prize.rank === 1 ? 'wins the Great Tea Race' : 'is second home in the tea race'}: ` +
      `${lots.length} lot${lots.length === 1 ? '' : 's'} of the new season landed in London for ` +
      `${money(prize.premium)}, and the ${money(prize.purse)} purse. ${money(paid)} in all.`,
    captain.id,
    { shipId: ship.id, rank: prize.rank, payout: paid, purse: prize.purse, units: lots.length, year: race.year },
    RACE_FINISH,
  );
  s = earnRenown(s, ship.id, prize.rank === 1 ? RENOWN_FOR.raceWin : RENOWN_FOR.raceSecond);
  s = gainXp(s, captain.id, prize.rank === 1 ? XP_FOR.raceWin : XP_FOR.raceSecond);
  s = charterEvent(s, captain.id, { kind: 'landed', port: RACE_FINISH, good: 'tea', units: lots.length, rank: null });
  return charterEvent(s, captain.id, { kind: 'racePlaced' });
}


// ---------------------------------------------------------------------------
// Owners' charters and ship renown. See sim/charters.ts and the foot of rules.ts.
// ---------------------------------------------------------------------------

/**
 * Advances a captain's charters by something that just happened, paying and replacing any that
 * complete. A completed charter is replaced at once, so a captain always holds the full hand.
 */
function charterEvent(state: GameState, captainId: string, e: CharterEvent): GameState {
  if (!chartersOn(state)) return state;
  const captain = state.captains.find(c => c.id === captainId);
  if (!captain?.charters?.length) return state;

  const advanced = captain.charters.map(c => advance(c, e));
  if (advanced.every((c, i) => c === captain.charters![i])) return state;

  let s = updateCaptain(state, captainId, { charters: advanced });
  for (const done of advanced.filter(isComplete)) {
    const now = s.captains.find(c => c.id === captainId)!;
    const remaining = (now.charters ?? []).filter(c => c.id !== done.id);
    const leader = Math.max(...s.captains.map(c => c.shares));
    const factor = careerOn(s) && hasSkill(now, 'factor') ? SKILL_EFFECT.factorBonus : 0;
    const paid = charterReward(done.reward, now.shares, leader) + factor;
    s = updateCaptain(s, captainId, {
      cash: now.cash + paid,
      chartersDone: (now.chartersDone ?? 0) + 1,
      charters: remaining,
    });
    s = log(
      s,
      'charter',
      `${now.name} completes a charter for the owners (${charterText(done).toLowerCase()}) and is paid ${money(paid)}${
        paid > done.reward ? `, sweetened by ${money(paid - done.reward)} to a captain behind on shares` : ''
      }.`,
      captainId,
      { charterId: done.id, kind: done.kind, reward: paid, base: done.reward, factor },
    );
    s = gainXp(s, captainId, XP_FOR.charter);
    // A replacement, of a kind she does not already hold.
    const after = s.captains.find(c => c.id === captainId)!;
    const drawn = drawCharter(s, after);
    s = { ...s, rngSeed: drawn.seed, nextCharterSeq: drawn.nextSeq };
    if (drawn.charter) {
      s = updateCaptain(s, captainId, { charters: [...(after.charters ?? []), drawn.charter] });
      s = log(s, 'charter', `The owners send ${now.name} a new charter: ${charterText(drawn.charter).toLowerCase()}, for ${money(drawn.charter.reward)}.`, captainId, {
        charterId: drawn.charter.id,
        kind: drawn.charter.kind,
        dealt: 1,
      });
    }
  }
  return s;
}

/** Adds renown to a ship, capped, and says so when she earns a new name for herself. */
function earnRenown(state: GameState, shipId: string, points: number): GameState {
  if (!state.hazards?.renown || points <= 0) return state;
  const ship = state.ships.find(x => x.id === shipId);
  if (!ship) return state;
  const before = ship.renown ?? 0;
  const after = Math.min(RENOWN_CAP, before + points);
  if (after === before) return state;
  let s = replaceShip(state, { ...ship, renown: after });
  const title = renownTitle(after);
  if (title && title !== renownTitle(before)) {
    s = log(
      s,
      'renown',
      `${ship.name} is spoken of in every port as ${title}. The best hands sign on with her, and she sails ${renownSpeed(after)} point${renownSpeed(after) === 1 ? '' : 's'} faster for it.`,
      ship.ownerId,
      { shipId: ship.id, renown: after },
    );
  }
  return s;
}

/**
 * Experience for a captain, with the comeback term, and a line in the log when it brings a level.
 */
function gainXp(state: GameState, captainId: string, base: number): GameState {
  if (!careerOn(state) || base <= 0) return state;
  const captain = state.captains.find(c => c.id === captainId);
  if (!captain) return state;
  const leader = Math.max(...state.captains.map(c => c.shares));
  const before = captain.xp ?? 0;
  const after = before + xpEarned(base, captain.shares, leader);
  let s = updateCaptain(state, captainId, { xp: after });
  const from = levelFor(before);
  const to = levelFor(after);
  if (to > from) {
    s = log(
      s,
      'career',
      `${captain.name} rises to level ${to}, with ${to - from === 1 ? 'a skill point' : `${to - from} skill points`} to spend.`,
      captainId,
      { level: to, xp: after },
    );
  }
  return s;
}

/** Learn a skill with a point earned. Any time in the captain's own turn. */
function doLearnSkill(state: GameState, skill: SkillId): GameState {
  if (!careerOn(state) || (state.phase !== 'act' && state.phase !== 'roll')) return state;
  const captain = activeCaptain(state);
  if (!canLearn(captain, skill)) return state;
  let s = updateCaptain(state, captain.id, { skills: [...(captain.skills ?? []), skill] });
  s = log(s, 'career', `${captain.name} learns ${SKILL_BY_ID[skill].name}: ${SKILL_BY_ID[skill].blurb}`, captain.id, {
    skill,
  });
  // A commodore's owners send a third charter at once.
  if (skill === 'commodore' && chartersOn(s)) {
    const now = s.captains.find(c => c.id === captain.id)!;
    const drawn = drawCharter(s, now);
    s = { ...s, rngSeed: drawn.seed, nextCharterSeq: drawn.nextSeq };
    if (drawn.charter) s = updateCaptain(s, captain.id, { charters: [...(now.charters ?? []), drawn.charter] });
  }
  return s;
}

// ---------------------------------------------------------------------------
// The captain's letters, errands, the patron and wagers. See sim/letters.ts.
// ---------------------------------------------------------------------------

/**
 * The place a letter is about, for its log lines: the dispatches' port, the shipwright's quay, or
 * the wagered card's destination. None for the letters about no place (leave, a patron).
 */
function letterPort(s: GameState, l: Letter): PortId | null {
  if (l.port) return l.port;
  if (l.shipId) {
    const ship = s.ships.find(x => x.id === l.shipId);
    return ship ? shipPort(ship) : null;
  }
  if (l.contractId) return s.contracts.find(c => c.id === l.contractId)?.destination ?? null;
  return null;
}

/** Hand the captain whose turn is starting a letter, perhaps. */
function deliverPost(state: GameState, captainId: string): GameState {
  if (!lettersOn(state) || state.letters?.[captainId]) return state;
  const captain = state.captains.find(c => c.id === captainId)!;
  const drawn = drawLetter(state, captain);
  let s: GameState = { ...state, rngSeed: drawn.seed };
  if (!drawn.letter) return s;
  const l = drawn.letter;
  s = { ...s, letters: { ...(s.letters ?? {}), [captainId]: l }, nextLetterSeq: l.id + 1 };
  return log(s, 'letter', `A letter for ${captain.name}: ${l.headline.toLowerCase()}.`, captainId, {
    letterId: l.id,
    kind: l.kind,
    offered: 1,
  }, letterPort(s, l));
}

/** Answer the letter in hand. A refusal that the terms cannot meet returns the state untouched. */
function doAnswerLetter(state: GameState, accept: boolean): GameState {
  if (state.phase !== 'act' || !lettersOn(state)) return state;
  const captain = activeCaptain(state);
  const l = state.letters?.[captain.id];
  if (!l) return state;
  const rest = { ...(state.letters ?? {}) };
  delete rest[captain.id];
  let s: GameState = { ...state, letters: rest };

  if (!accept) {
    if (l.kind === 'shoreLeave') {
      s = updateCaptain(s, captain.id, { sullen: true });
      return log(s, 'letter', `${captain.name} refuses the hands their leave. They will remember it on the next roll.`, captain.id, {
        kind: l.kind,
        declined: 1,
      });
    }
    return log(s, 'letter', `${captain.name} declines: ${l.headline.toLowerCase()}.`, captain.id, { kind: l.kind, declined: 1 }, letterPort(s, l));
  }

  switch (l.kind) {
    case 'dispatch': {
      const bond = l.cost ?? 0;
      if (captain.cash < bond || !l.port || l.byRound === undefined) return state;
      const errand: Errand = { id: l.id, port: l.port, byRound: l.byRound, reward: l.reward ?? 0, bond };
      s = updateCaptain(s, captain.id, { cash: captain.cash - bond, errands: [...(captain.errands ?? []), errand] });
      return log(
        s,
        'letter',
        `${captain.name} takes the Admiralty's dispatches for ${portName(l.port)}, due by round ${l.byRound}, and lodges a ${money(bond)} bond.`,
        captain.id,
        { kind: l.kind, accepted: 1, port: l.port },
        l.port,
      );
    }
    case 'shoreLeave': {
      const cost = l.cost ?? 0;
      if (captain.cash < cost) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash - cost });
      return log(s, 'letter', `${captain.name} grants the hands their leave: ${money(cost)}, and willing crews.`, captain.id, {
        kind: l.kind,
        accepted: 1,
      });
    }
    case 'shipwright': {
      const cost = l.cost ?? 0;
      const ship = s.ships.find(x => x.id === l.shipId);
      if (!ship || !ship.location || !l.fitting || ship.fittings?.[l.fitting] || captain.cash < cost) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash - cost });
      s = replaceShip(s, { ...ship, fittings: { ...(ship.fittings ?? {}), [l.fitting]: true } });
      return log(
        s,
        'fitting',
        `${ship.name} is ${l.fitting === 'copper' ? 'coppered' : 'armed'} at ${portName(ship.location)} on a shipwright's idle slip for ${money(cost)}.`,
        captain.id,
        { shipId: ship.id, fitting: l.fitting, price: cost, letter: 1 },
        ship.location,
      );
    }
    case 'patron': {
      if (captain.patron || l.cost === undefined || l.repay === undefined || l.byRound === undefined) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash + l.cost, patron: { amount: l.repay, byRound: l.byRound } });
      return log(
        s,
        'letter',
        `${captain.name} takes a patron's ${money(l.cost)}, ${money(l.repay)} to be repaid by round ${l.byRound}.`,
        captain.id,
        { kind: l.kind, accepted: 1, advance: l.cost },
      );
    }
    case 'wager': {
      const stake = l.stake ?? 0;
      const rival = s.captains.find(c => c.id === l.rivalId);
      const card = s.contracts.find(c => c.id === l.contractId);
      // Both stakes go into escrow at the exchange, so a wager never makes or destroys money.
      if (!rival || !card || card.fills.length > 0 || captain.cash < stake || rival.cash < stake) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash - stake });
      s = updateCaptain(s, rival.id, { cash: rival.cash - stake });
      const wager: Wager = { id: l.id, a: captain.id, b: rival.id, contractId: card.id, good: card.good, destination: card.destination, stake };
      s = { ...s, wagers: [...(s.wagers ?? []), wager] };
      return log(
        s,
        'wager',
        `${captain.name} matches ${possessive(rival.name)} ${money(stake)}: first of the two to land ${goodName(card.good)} at ${portName(card.destination)} takes both stakes.`,
        captain.id,
        { wagerId: wager.id, rivalId: rival.id, stake, opened: 1 },
        card.destination,
      );
    }
  }
}

/** Admiralty dispatches delivered by tying up at the port in time. */
function deliverDispatches(state: GameState, shipId: string): GameState {
  const ship = state.ships.find(x => x.id === shipId);
  if (!ship?.location) return state;
  const captain = state.captains.find(c => c.id === ship.ownerId);
  const due = captain?.errands?.find(e => e.port === ship.location && state.round <= e.byRound);
  if (!captain || !due) return state;
  let s = updateCaptain(state, captain.id, {
    cash: captain.cash + due.reward + due.bond,
    errands: (captain.errands ?? []).filter(e => e.id !== due.id),
  });
  s = log(
    s,
    'letter',
    `${ship.name} delivers the Admiralty's dispatches at ${portName(ship.location)}: ${money(due.reward)}, and the ${money(due.bond)} bond returned.`,
    captain.id,
    { kind: 'dispatch', delivered: 1, reward: due.reward },
    ship.location,
  );
  s = earnRenown(s, ship.id, LETTER_TERMS.dispatchRenown);
  return gainXp(s, captain.id, XP_FOR.charter);
}

/**
 * At the turn of the round: dispatches that ran out of time forfeit their bond, a patron whose day
 * has come takes what he is owed, and wagers on a card that has left the board are called off.
 */
function settleThePost(state: GameState): GameState {
  if (!lettersOn(state)) return state;
  let s = state;
  for (const captain of state.captains) {
    const now = s.captains.find(c => c.id === captain.id)!;
    const lapsed = (now.errands ?? []).filter(e => s.round > e.byRound);
    if (lapsed.length) {
      s = updateCaptain(s, now.id, { errands: (now.errands ?? []).filter(e => s.round <= e.byRound) });
      for (const e of lapsed) {
        s = log(s, 'letter', `${possessive(now.name, true)} dispatches for ${portName(e.port)} are overdue. The ${money(e.bond)} bond is forfeit.`, now.id, {
          kind: 'dispatch',
          failed: 1,
          bond: e.bond,
        }, e.port);
      }
    }
    s = collectPatron(s, now.id);
  }
  // A card can leave the board without either party landing it: withdrawn by the clock, or filled
  // out by others. Either way the bet is off and both stakes go back.
  for (const w of s.wagers ?? []) {
    if (!s.contracts.some(c => c.id === w.contractId)) s = callOffWager(s, w, 'the commission has left the board');
  }
  return s;
}

/** Take what a patron is owed once his day has passed, as far as the purse allows. */
function collectPatron(state: GameState, captainId: string): GameState {
  const captain = state.captains.find(c => c.id === captainId)!;
  const p = captain.patron;
  if (!p || state.round <= p.byRound || captain.cash <= 0) return state;
  const paid = Math.min(captain.cash, p.amount);
  const left = p.amount - paid;
  const s = updateCaptain(state, captainId, { cash: captain.cash - paid, patron: left > 0 ? { ...p, amount: left } : undefined });
  return log(
    s,
    'letter',
    left > 0
      ? `${possessive(captain.name, true)} patron takes ${money(paid)}; ${money(left)} is still owed, and comes off the next landing.`
      : `${captain.name} repays the patron in full: ${money(paid)}.`,
    captainId,
    { kind: 'patron', repaid: paid, owed: left },
  );
}

/** Both stakes back: the wager is off. */
function callOffWager(state: GameState, w: Wager, why: string): GameState {
  let s: GameState = { ...state, wagers: (state.wagers ?? []).filter(x => x.id !== w.id) };
  for (const id of [w.a, w.b]) {
    const c = s.captains.find(x => x.id === id)!;
    s = updateCaptain(s, id, { cash: c.cash + w.stake });
  }
  const a = s.captains.find(c => c.id === w.a)!;
  const b = s.captains.find(c => c.id === w.b)!;
  return log(s, 'wager', `The wager between ${a.name} and ${b.name} is off: ${why}. Both stakes go back.`, null, {
    wagerId: w.id,
    void: 1,
  });
}

/** A card has just been filled: settle every wager on it. */
function settleWagersOn(state: GameState, contractId: string, fillerId: string): GameState {
  let s = state;
  for (const w of state.wagers ?? []) {
    if (w.contractId !== contractId) continue;
    if (fillerId !== w.a && fillerId !== w.b) {
      s = callOffWager(s, w, 'somebody else landed it first');
      continue;
    }
    const loserId = fillerId === w.a ? w.b : w.a;
    s = { ...s, wagers: (s.wagers ?? []).filter(x => x.id !== w.id) };
    const winner = s.captains.find(c => c.id === fillerId)!;
    s = updateCaptain(s, fillerId, { cash: winner.cash + w.stake * 2 });
    const key = pairKey(fillerId, loserId);
    const record = { ...(s.rivalries?.[key] ?? {}) };
    record[fillerId] = (record[fillerId] ?? 0) + 1;
    s = { ...s, rivalries: { ...(s.rivalries ?? {}), [key]: record } };
    const loser = s.captains.find(c => c.id === loserId)!;
    s = log(
      s,
      'wager',
      `${winner.name} lands ${goodName(w.good)} at ${portName(w.destination)} ahead of ${loser.name} and takes the wager: ${money(w.stake * 2)}. ` +
        `Between them it stands ${record[fillerId]}–${record[loserId] ?? 0}.`,
      fillerId,
      { wagerId: w.id, won: w.stake * 2, loserId },
      w.destination,
    );
    s = gainXp(s, fillerId, XP_FOR.encounter);
  }
  return s;
}

/** Everything that happens the moment a ship ties up, wherever the arrival came from. */
function onArrival(state: GameState, shipId: string): GameState {
  // Contested quays: a ship in the roads lands nothing, the new season's tea included, until she
  // has a berth. Dispatches are a packet of letters, and go ashore by boat.
  if (state.ships.find(x => x.id === shipId)?.roads) return deliverDispatches(state, shipId);
  return deliverDispatches(landNewSeasonTea(state, shipId), shipId);
}

/** A ship without her quay fields, for when she sails: only touched when she has them. */
function clearQuay(ship: Ship): Ship {
  if (ship.roads === undefined && ship.berthedTurn === undefined && ship.roadsTurn === undefined) return ship;
  const { roads: _r, berthedTurn: _b, roadsTurn: _w, ...rest } = ship;
  return rest;
}

/**
 * Contested quays, on arrival: she takes a free berth, or anchors in the roads off a full quay.
 * Nothing at all without the rule, so a game without it keeps its exact shape.
 */
function arriveAtQuay(state: GameState, shipId: string): GameState {
  // Escorts and privateers: the escort parts and the passage is over when she ties up.
  const tied = state.ships.find(x => x.id === shipId);
  if (tied && (tied.escorted !== undefined || tied.sailedTurn !== undefined)) {
    const { escorted: _e, sailedTurn: _t, ...rest } = tied;
    state = replaceShip(state, rest);
  }
  if (!contestedOn(state)) return state;
  const ship = state.ships.find(x => x.id === shipId);
  if (!ship || ship.location === null) return state;
  const port = ship.location;
  // Port upgrades: a ship whose owner has a wharf here standing empty ties up at it, full quay or not.
  if (!mustAnchor(state, ship, port)) return replaceShip(state, { ...ship, berthedTurn: state.turn });
  const s = replaceShip(state, { ...clearQuay(ship), roads: true, roadsTurn: state.turn });
  const cap = berthsAt(port);
  return log(
    s,
    'arrive',
    `${ship.name} anchors in the roads off ${portName(port)}: all ${cap} berths are taken.`,
    ship.ownerId,
    { shipId: ship.id, roads: 1, port },
    port,
  );
}

/** Contested quays: at the top of her owner's turn, a ship waiting in the roads takes a free berth. */
function berthFromRoads(state: GameState, captainId: string): GameState {
  if (!contestedOn(state)) return state;
  let s = state;
  for (const ship of shipsOf(state, captainId)) {
    if (!ship.roads || ship.location === null) continue;
    const now = s.ships.find(x => x.id === ship.id)!;
    if (mustAnchor(s, now, ship.location)) continue;
    const { roads: _r, roadsTurn: _w, ...rest } = now;
    s = replaceShip(s, { ...rest, berthedTurn: s.turn });
    s = log(s, 'arrive', `A berth frees at ${portName(ship.location)} and ${ship.name} warps in alongside.`, captainId, {
      shipId: ship.id,
      berthed: 1,
      port: ship.location,
    }, ship.location);
  }
  return s;
}

/** Contested quays: she loaded or landed at her quay this turn. */
function markTraded(state: GameState, shipId: string): GameState {
  if (!contestedOn(state)) return state;
  const ship = state.ships.find(x => x.id === shipId);
  return ship ? replaceShip(state, { ...ship, lastTradedTurn: state.turn }) : state;
}

/**
 * Bid for a berth: from the roads, at least the harbour price, paid to the bank, to put out the ship
 * that has lain longest at the quay without trading (`sim/quays.ts`).
 */
function doBidBerth(state: GameState, shipId: string, amount: number): GameState {
  if (!contestedOn(state) || state.phase !== 'act') return state;
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null || !ship.roads) return state;
  if (typeof amount !== 'number' || !Number.isInteger(amount)) return state;
  const port = ship.location;
  const price = berthPrice(state, port);
  const captain = activeCaptain(state);
  if (amount < price || captain.cash < amount) return state;
  const target = berthTarget(state, shipId);
  if (!target) return state;

  let s = updateCaptain(state, captain.id, { cash: captain.cash - amount });
  s = replaceShip(s, { ...clearQuay(target), roads: true, roadsTurn: s.turn });
  const { roads: _r, roadsTurn: _w, ...rest } = ship;
  s = replaceShip(s, { ...rest, berthedTurn: s.turn });
  const rival = s.captains.find(c => c.id === target.ownerId);
  s = log(
    s,
    'arrive',
    `${ship.name} pays the harbour master ${money(amount)} for a berth at ${portName(port)}, and ` +
      `${rival ? `${possessive(rival.name, true)} ` : ''}${target.name} is warped out to the roads.`,
    captain.id,
    { shipId: ship.id, displaced: target.id, bid: amount, port, berths: berthedAt(s, port).length },
    port,
  );
  return onArrival(s, ship.id);
}

/** Pushes a ship back along her leg, never past its start. Shared by storms' kin: heaving to. */
function loseGround(state: GameState, ship: Ship, points: number): GameState {
  if (!ship.voyage) return state;
  const v = ship.voyage;
  return replaceShip(state, {
    ...ship,
    voyage: { ...v, legRemaining: Math.min(v.legDistance, v.legRemaining + points) },
  });
}

/** Runs a ship on by `points` now, logging and handling an arrival. */
function runOn(state: GameState, ship: Ship, points: number, captainId: string, why: string): GameState {
  const outcome = sail(ship, points);
  let s = replaceShip(state, outcome.ship);
  if (outcome.arrivedAt) {
    s = { ...s, sailPoints: { ...s.sailPoints, [ship.id]: 0 } };
    s = log(s, 'arrive', `${ship.name} ${why} and ties up at ${portName(outcome.arrivedAt)}.`, captainId, {
      shipId: ship.id,
    }, outcome.arrivedAt);
    return onArrival(arriveAtQuay(s, ship.id), ship.id);
  }
  const dest = destinationOf(outcome.ship);
  return log(
    s,
    'sail',
    `${ship.name} ${why}: ${outcome.spent} points made good, ${pointsToDestination(outcome.ship)} still to run to ${
      dest ? portName(dest) : 'her destination'
    }.`,
    captainId,
    { shipId: ship.id },
    dest,
  );
}

/**
 * Crack on: one extra die for a ship, once a turn. At sea she runs it straight away; in port it is
 * added to the wind she has yet to sail on. A throw at or under her spar risk and she carries
 * something away instead — nothing gained, and slower until repaired.
 */
function doCrackOn(state: GameState, shipId: string): GameState {
  const ship = ownShip(state, shipId);
  if (!ship || !canCrackOn(state, ship)) return state;

  const captain = activeCaptain(state);
  const driver = careerOn(state) && hasSkill(activeCaptain(state), 'driver');
  const risk = sparRisk(ship, state.hazards?.weather ?? false, driver);
  const extra = driver ? SKILL_EFFECT.driverBonus : 0;
  const die = rollDie(state.rngSeed);
  let s: GameState = { ...state, rngSeed: die.seed, crackedOn: { ...(state.crackedOn ?? {}), [ship.id]: die.value } };

  if (die.value <= risk) {
    s = replaceShip(s, { ...ship, damaged: true });
    return log(
      s,
      'crackOn',
      `${ship.name} is driven too hard and carries away her fore-topmast (threw a ${die.value}). ` +
        `She makes nothing more this turn and sails ${DAMAGE_SPEED_PENALTY} points slower until repaired.`,
      captain.id,
      { shipId: ship.id, die: die.value, damaged: 1 },
      shipPort(ship),
    );
  }

  if (!ship.voyage) {
    s = { ...s, sailPoints: { ...s.sailPoints, [ship.id]: (s.sailPoints[ship.id] ?? 0) + die.value + extra } };
    return log(
      s,
      'crackOn',
      `${ship.name} crowds on every stitch for the passage out (threw a ${die.value}): ${s.sailPoints[ship.id]} points to sail.`,
      captain.id,
      { shipId: ship.id, die: die.value },
      ship.location,
    );
  }
  s = log(s, 'crackOn', `${ship.name} cracks on (threw a ${die.value}).`, captain.id, {
    shipId: ship.id,
    die: die.value,
  }, shipPort(ship));
  return runOn(s, ship, die.value + extra, captain.id, 'cracks on');
}

/** Make good a damaged ship at the quay. */
function doRepairShip(state: GameState, shipId: string): GameState {
  const ship = ownShip(state, shipId);
  if (!ship || !ship.damaged || ship.location === null || ship.roads) return state;
  if (portStruck(state, ship.location)) return state;
  const captain = activeCaptain(state);
  const price = careerOn(state) ? repairPriceFor(captain, REPAIR_PRICE) : REPAIR_PRICE;
  if (captain.cash < price) return state;
  let s = updateCaptain(state, captain.id, { cash: captain.cash - price });
  s = replaceShip(s, { ...ship, damaged: false });
  return log(
    s,
    'repair',
    `${ship.name} is made good at ${portName(ship.location)} : new spars and her seams paid, ${money(price)}.`,
    captain.id,
    { shipId: ship.id, price },
    ship.location,
  );
}

/** Take up, or pass by, what a ship met at sea this turn. */
function doResolveEncounter(state: GameState, shipId: string, accept: boolean): GameState {
  const ship = ownShip(state, shipId);
  const enc = state.encounters?.[shipId];
  if (!ship || !enc) return state;
  const captain = activeCaptain(state);
  const rest = { ...(state.encounters ?? {}) };
  delete rest[shipId];
  let s: GameState = { ...state, encounters: rest };

  if (!accept) {
    return log(s, 'encounter', `${ship.name} holds her course and leaves it astern.`, captain.id, {
      shipId: ship.id,
      kind: enc.kind,
      declined: 1,
    }, shipPort(ship));
  }
  // Re-ordered back into port since? Every kind needs her at sea.
  if (!ship.voyage) return state;
  // Experience for taking it up. Kept only when the answer goes through: every refusal below
  // returns the untouched `state`, not `s`.
  s = gainXp(s, captain.id, XP_FOR.encounter);
  const roomy = ship.hold.length < slotsOf(ship.shipClass);
  const from = ship.voyage.legFrom;

  switch (enc.kind) {
    case 'derelict': {
      if (!roomy || !enc.good) return state;
      s = loseGround(s, ship, enc.points ?? 0);
      const after = s.ships.find(x => x.id === ship.id)!;
      s = replaceShip(s, {
        ...after,
        hold: [...after.hold, { good: enc.good, paid: 0, boughtAt: from, boughtOnTurn: s.turn, atSea: 'derelict' }],
      });
      return log(
        s,
        'encounter',
        `${ship.name} heaves to and boards the derelict: a lot of ${goodName(enc.good)} swung across for nothing, ${enc.points} points lost.`,
        captain.id,
        { shipId: ship.id, kind: enc.kind, good: enc.good },
        shipPort(ship),
      );
    }
    case 'castaways': {
      const reward = enc.reward ?? 0;
      s = loseGround(s, ship, enc.points ?? 0);
      s = updateCaptain(s, captain.id, { cash: captain.cash + reward });
      return log(
        s,
        'encounter',
        `${ship.name} stands in and takes the castaways off. Their owners pay ${money(reward)}; ${enc.points} points lost.`,
        captain.id,
        { shipId: ship.id, kind: enc.kind, reward },
        shipPort(ship),
      );
    }
    case 'trader': {
      const price = enc.price ?? 0;
      if (!roomy || !enc.good || captain.cash < price) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash - price });
      s = replaceShip(s, {
        ...ship,
        hold: [...ship.hold, { good: enc.good, paid: price, boughtAt: from, boughtOnTurn: s.turn, atSea: 'trader' }],
      });
      return log(
        s,
        'encounter',
        `${ship.name} takes a lot of ${goodName(enc.good)} off the country ship for ${money(price)}.`,
        captain.id,
        { shipId: ship.id, kind: enc.kind, good: enc.good, price },
        shipPort(ship),
      );
    }
    case 'pilot': {
      const price = enc.price ?? 0;
      if (captain.cash < price) return state;
      s = updateCaptain(s, captain.id, { cash: captain.cash - price });
      const die = rollDie(s.rngSeed);
      s = { ...s, rngSeed: die.seed };
      if (die.value === 1) {
        s = replaceShip(s, { ...ship, damaged: true });
        return log(
          s,
          'encounter',
          `The pilot puts ${ship.name} on a reef. She is warped off with her hull strained: ${money(price)} for nothing, and slower until repaired.`,
          captain.id,
          { shipId: ship.id, kind: enc.kind, price, damaged: 1 },
          shipPort(ship),
        );
      }
      s = log(s, 'encounter', `${ship.name} takes the pilot for ${money(price)}.`, captain.id, {
        shipId: ship.id,
        kind: enc.kind,
        price,
      }, shipPort(ship));
      return runOn(s, ship, enc.points ?? 0, captain.id, 'threads the inshore passage');
    }
  }
}

function doSailTo(
  state: GameState,
  shipId: string,
  destination: string,
  via?: string[],
): GameState {
  const ship = ownShip(state, shipId);
  if (!ship) return state;

  // At sea: she may only be re-ordered to one end of the leg she is on.
  if (ship.location === null) {
    const turned = reorderAtSea(ship, destination);
    if (!turned) return state;
    const captain = activeCaptain(state);
    const putAbout = destination === ship.voyage!.legFrom;
    const s = replaceShip(state, turned);
    return log(
      s,
      'sail',
      putAbout
        ? `${ship.name} puts about and runs back for ${portName(destination)}.`
        : `${ship.name} is re-ordered to hold at ${portName(destination)}.`,
      captain.id,
      { shipId: ship.id, reordered: destination },
      destination,
    );
  }

  if (ship.location === destination) return state;

  // No explicit path: plan the one a captain would actually want — fastest for the season when
  // there is weather to reckon with, shortest when there is not.
  let path = via;
  if (!path && state.hazards?.weather) {
    path = planFastestRoute(
      ship.location,
      destination,
      seasonOf(state.round),
      ship.fittings?.copper,
    )?.path;
  }

  // Leaving her quay (or the roads) gives up her place there.
  const plotted = plotCourse(clearQuay(ship), destination, path);
  if (!plotted) return state;

  const captain = activeCaptain(state);
  const points = state.sailPoints[ship.id] ?? 0;

  // A standing policy is charged per voyage, at cast-off, priced from this course's real risk and
  // the cargo actually aboard.
  //
  // If the premium cannot be met the **cover lapses** and she sails uninsured, told plainly. The
  // first version refused the voyage instead, reasoning that sailing uninsured while believing
  // yourself covered is worse — true, but it imprisons the ship. The harness found a captain with a
  // winning six shares, two lots of opium aboard, orders for Shanghai and £1 in hand: every cast-off
  // was rejected for an unpaid premium, so she never sailed, never sold the cargo, never reached the
  // £750, and could not be raided. Four hundred rounds tied up at Bombay. An unpayable bill must
  // never be able to hold a ship alongside, and a lapsed policy is what really happens.
  let s: GameState = state;
  // Escorts and privateers: an escort may be hired on the turn she clears port, and only then.
  let hull = privateersOn(state) ? { ...plotted, sailedTurn: state.turn } : plotted;
  if (ship.insured && state.hazards?.piracy) {
    const risk = routeRisk(ship.location, plotted.voyage!.route, seasonOf(state.round));
    const premium = insurancePremium(ship.hold.reduce((n, l) => n + l.paid, 0), risk);
    // A light passage costs nothing and is covered for nothing, so there is no bill to write about.
    if (premium <= 0) {
      // fall through: no charge, no entry, and the policy simply does not bite this voyage.
    } else if (captain.cash < premium) {
      hull = { ...hull, insured: false };
      s = log(
        s,
        'insurance',
        `${ship.name}'s policy lapses. The ${money(premium)} premium could not be met. She sails uncovered.`,
        captain.id,
        { shipId: ship.id, premium, lapsed: 1 },
        ship.location,
      );
    } else {
      s = updateCaptain(s, captain.id, { cash: captain.cash - premium });
      s = log(
        s,
        'insurance',
        `${ship.name}'s policy is endorsed for the passage, at a premium of ${money(premium)}.`,
        captain.id,
        { shipId: ship.id, premium, risk: Math.round(risk * 100) },
        ship.location,
      );
    }
  }

  const outcome = sail(hull, points);
  s = replaceShip(s, outcome.ship);
  // Tying up forfeits the rest of the roll — see doRoll.
  const left = outcome.arrivedAt ? 0 : points - outcome.spent;
  s = { ...s, sailPoints: { ...s.sailPoints, [ship.id]: left } };

  if (outcome.arrivedAt) {
    s = log(
      s,
      'arrive',
      `${ship.name} runs to ${portName(outcome.arrivedAt)} and ties up.`,
      captain.id,
      undefined,
      outcome.arrivedAt,
    );
    s = arriveAtQuay(s, ship.id);
    s = onArrival(s, ship.id);
  } else {
    s = log(
      s,
      'sail',
      `${ship.name} clears ${portName(ship.location)} for ${portName(destination)}${
        outcome.passed.length ? ` by way of ${outcome.passed.map(portName).join(', ')}` : ''
      }.`,
      captain.id,
      undefined,
      ship.location,
    );
  }
  return s;
}

function doBuyCargo(state: GameState, shipId: string, good: string): GameState {
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null || ship.roads) return state;
  if (ship.hold.length >= slotsOf(ship.shipClass)) return state;
  if (!portSupplies(ship.location, good)) return state;
  // A struck port loads nothing and an embargoed good loads nowhere. Cargo already aboard is
  // untouched by both — only lading is stopped, so nobody is ever left holding an unlandable hold.
  if (portStruck(state, ship.location)) return state;
  if (goodEmbargoed(state, good)) return state;

  const captain = activeCaptain(state);
  // The quay's price, not the card's — see sim/pricing.ts for why those are different numbers, less
  // whatever this captain's own agent here can knock off it.
  const price =
    state.rules === 'voyage'
      ? livePrice(state, ship.location, good)
      : ladingPrice(state, activeCaptain(state).id, ship.location, good);
  if (price <= 0 || captain.cash < price) return state;

  const standing = priceStanding(ship.location, good);
  let s = updateCaptain(state, captain.id, { cash: captain.cash - price });
  // In free play the market notices. Buying here lifts this port's price for this good.
  s = applyTrade(s, ship.location, good, 1, 'bought');
  s = replaceShip(s, {
    ...ship,
    hold: [
      ...ship.hold,
      {
        good,
        paid: price,
        boughtAt: ship.location,
        boughtOnTurn: s.turn,
        ...(isNewSeasonLading(state, ship.location, good) ? { season: openRace(state)!.year } : {}),
      },
    ],
  });
  s = markTraded(s, ship.id);
  return log(
    s,
    'buy',
    `${ship.name} loads ${goodName(good)} at ${portName(ship.location)} for ${money(price)}${
      standing === 'level' ? '' : standing === 'cheap' ? ' (under the reckoning)' : ' (over the reckoning)'
    }, ${ship.hold.length + 1} of ${slotsOf(ship.shipClass)} slots full.`,
    captain.id,
    undefined,
    ship.location,
  );
}

function doDeliver(state: GameState, shipId: string, contractId: string): GameState {
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null || ship.roads || ship.hold.length === 0) return state;

  const contract = state.contracts.find(c => c.id === contractId);
  if (!contract) return state;
  if (contract.destination !== ship.location) return state;
  if (portStruck(state, ship.location)) return state;

  // Every matching slot goes ashore at once, and is paid per unit. This is the source's own
  // "fill all three slots with identical goods to maximise a single delivery payout".
  const landed = ship.hold.filter(lot => lot.good === contract.good);
  if (landed.length === 0) return state;

  const rank = nextRank(contract);
  if (rank === null) return state;

  const captain = activeCaptain(state);
  // Priced through the event table, so a glut, a shortage or an Admiralty bounty is felt here and
  // the AI can score a plan with the identical call.
  //
  // Reckoned on the **card's** price per unit, never on what the captain happened to pay for it.
  // Paying from `lot.paid` would mean the cheapest quay earned the least, so the correct play would
  // be to always buy at the dearest one — see sim/pricing.ts.
  const plain = landed.length * contract.price * PAYOUT_MULTIPLIERS[rank];
  // Each lot is paid on its own freshness, so a hull used as a warehouse earns less than one used
  // as a ship. Per lot rather than per delivery: three lots loaded at different times have
  // genuinely different ages.
  const spoils = state.hazards?.deadlines ?? false;
  const payout = landed.reduce((sum, lot) => {
    const full = landedValue(state, lot.good, contract.price, PAYOUT_MULTIPLIERS[rank]);
    return sum + (spoils ? Math.round(full * freshness(state.turn - lot.boughtOnTurn)) : full);
  }, 0);
  const fill: ContractFill = { captainId: captain.id, rank, paid: payout, onTurn: state.turn };

  let s = updateCaptain(state, captain.id, { cash: captain.cash + payout });
  // Trade landed here passes through whichever company works these waters, and lifts its price at
  // the turn of the round.
  if (s.hazards?.stocks) {
    const company = companyForPort(ship.location);
    if (company) {
      s = {
        ...s,
        stockVolume: { ...(s.stockVolume ?? {}), [company]: (s.stockVolume?.[company] ?? 0) + landed.length },
      };
    }
  }
  s = replaceShip(s, { ...ship, hold: ship.hold.filter(lot => lot.good !== contract.good) });
  s = markTraded(s, ship.id);
  s = {
    ...s,
    contracts: s.contracts.map(c => (c.id === contract.id ? { ...c, fills: [...c.fills, fill] } : c)),
  };
  s = log(
    s,
    'deliver',
    `${ship.name} lands ${landed.length} of ${goodName(contract.good)} at ${portName(
      contract.destination,
    )}: ${rank === 1 ? 'first home' : 'second home'}, ${PAYOUT_MULTIPLIERS[rank]}x, ${money(payout)}.`,
    captain.id,
    {
      contractId: contract.id,
      good: contract.good,
      rank,
      payout,
      /**
       * What the card would have paid with no news in force. The driver audits the multiplier off
       * this rather than off a hard-coded 4x, because a glut is *meant* to break that constant —
       * so the invariant worth checking is "payout equals plain except where the news says
       * otherwise", not "payout equals plain".
       */
      plain,
      units: landed.length,
      purchasePrice: landed.reduce((sum, lot) => sum + lot.paid, 0),
      /** Lots taken aboard at sea, whose price is not a quay's. The driver's price-band audit skips them. */
      seaLots: landed.filter(lot => lot.atSea).length,
      /** Profit after what the quays actually charged — the number the sourcing decision moves. */
      margin: payout - landed.reduce((sum, lot) => sum + lot.paid, 0),
      cardPrice: contract.price,
    },
    contract.destination,
  );
  s = settleWagersOn(s, contract.id, captain.id);
  // A patron whose day has passed takes what he is still owed off the top of the landing.
  {
    const now = s.captains.find(c => c.id === captain.id)!;
    if (now.patron && s.round > now.patron.byRound) s = collectPatron(s, captain.id);
  }
  if (rank === 1) s = earnRenown(s, ship.id, RENOWN_FOR.firstHome);
  s = gainXp(s, captain.id, XP_FOR.lotLanded * landed.length + (rank === 1 ? XP_FOR.firstHome : 0));
  // Paid on its own line rather than folded into the delivery, so the card's payout stays exactly
  // what the card says and the harness can audit it as it always has.
  if (rank === 1 && careerOn(s) && hasSkill(captain, 'merchantPrince')) {
    const bonus = SKILL_EFFECT.merchantPrincePerLot * landed.length;
    const now = s.captains.find(c => c.id === captain.id)!;
    s = updateCaptain(s, captain.id, { cash: now.cash + bonus });
    s = log(s, 'career', `The merchants of ${portName(contract.destination)} pay ${captain.name} ${money(bonus)} over the card for a merchant prince's cargo.`, captain.id, { bonus }, contract.destination);
  }
  s = charterEvent(s, captain.id, { kind: 'landed', port: contract.destination, good: contract.good, units: landed.length, rank });
  return replenishContracts(s);
}

/**
 * Over the side, recovering nothing. The source is explicit that dumping forfeits the whole purchase
 * price to the bank — which is what gives the "speculation bottleneck" teeth. An earlier authored
 * rule gave half back at a port that wanted the goods, and made guessing wrong almost free.
 */
/**
 * Sell a lot off the ship at the quay she lies at.
 *
 * The published rule is that cargo you cannot place goes over the side and the whole purchase is
 * forfeit, and `doJettison` still does exactly that. This is the toggleable mercy: you take a real
 * loss rather than a total one, and where you take it matters, because a port that deals in the good
 * pays nearly twice what one that does not will offer.
 */
function doSellCargo(state: GameState, shipId: string, good: string): GameState {
  // Free play has no commissions, so selling to a port IS the trade rather than a consolation for a
  // bad buy — and a port that genuinely wants the good pays the going rate, not a distress price.
  if (state.rules !== 'voyage' && !state.hazards?.quaysideSales) return state;
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null || ship.roads || ship.hold.length === 0) return state;
  // A shut port buys nothing, for the same reason it lades nothing.
  if (portStruck(state, ship.location)) return state;

  const sold = ship.hold.filter(l => l.good === good);
  if (sold.length === 0) return state;
  const kept = ship.hold.filter(l => l.good !== good);

  const captain = activeCaptain(state);
  const voyageRate = state.rules === 'voyage' ? sellsFor(state, ship.location, good) : null;
  const unit = voyageRate ?? saleProceeds(state, captain.id, ship.location, good);
  const takings = unit * sold.length;
  const paid = sold.reduce((sum, l) => sum + l.paid, 0);

  let s = updateCaptain(state, captain.id, { cash: captain.cash + takings });
  s = replaceShip(s, { ...ship, hold: kept });
  s = markTraded(s, ship.id);
  // Landing cargo here depresses this port's price for it — the reason a rival getting there first
  // actually costs you something.
  s = applyTrade(s, ship.location, good, sold.length, 'sold');
  return log(
    s,
    'missed',
    voyageRate !== null
      ? `${ship.name} lands ${sold.length} ${goodName(good)} at ${portName(ship.location)} for ${money(
          takings,
        )}, ${takings >= paid ? `${money(takings - paid)} clear` : `${money(paid - takings)} down`}.`
      : `${ship.name} sells ${sold.length} ${goodName(good)} on the quay at ${portName(
          ship.location,
        )} for ${money(takings)}, ${money(paid - takings)} down on what she paid.`,
    captain.id,
    { shipId: ship.id, units: sold.length, takings, recovered: takings, forfeited: paid - takings },
    ship.location,
  );
}

function doJettison(state: GameState, shipId: string, good?: string): GameState {
  const ship = ownShip(state, shipId);
  if (!ship || ship.hold.length === 0) return state;

  const dumped = good ? ship.hold.filter(l => l.good === good) : ship.hold;
  if (dumped.length === 0) return state;
  const kept = good ? ship.hold.filter(l => l.good !== good) : [];

  const captain = activeCaptain(state);
  const lost = dumped.reduce((sum, l) => sum + l.paid, 0);
  const s = replaceShip(state, { ...ship, hold: kept });
  return log(
    s,
    'missed',
    `${ship.name} puts ${dumped.length} ${
      good ? goodName(good) : 'lot' + (dumped.length === 1 ? '' : 's')
    } over the side: ${money(lost)} lost outright, ${slotsOf(ship.shipClass) - kept.length} slot${
      slotsOf(ship.shipClass) - kept.length === 1 ? '' : 's'
    } clear.`,
    captain.id,
    { shipId: ship.id, units: dumped.length, forfeited: lost },
    shipPort(ship),
  );
}

/**
 * Sell a docked hull back to the yard. Whatever she carries goes with her. The money pays off any
 * arrears first, exactly as earnings do at the turn of the round, so a captain in the hole cannot
 * sell a ship and spend the proceeds while still owing her crew.
 */
function doSellShip(state: GameState, shipId: string): GameState {
  if (!state.hazards?.wages && !state.hazards?.loans) return state;
  const ship = ownShip(state, shipId);
  if (!ship || ship.location === null) return state;
  const captain = activeCaptain(state);
  if (shipsOf(state, captain.id).length <= 1) return state;

  const price = shipSalePrice(ship.shipClass);
  const arrears = captain.arrears ?? 0;
  const settled = Math.min(arrears, price);
  const strip = <T,>(r: Record<string, T> | undefined) => {
    if (!r || !(ship.id in r)) return r;
    const out = { ...r };
    delete out[ship.id];
    return out;
  };
  let s: GameState = {
    ...state,
    ships: state.ships.filter(x => x.id !== ship.id),
    sailPoints: strip(state.sailPoints) ?? {},
    dice: strip(state.dice) ?? {},
    ...(state.crackedOn ? { crackedOn: strip(state.crackedOn) } : {}),
    ...(state.encounters ? { encounters: strip(state.encounters) } : {}),
  };
  s = updateCaptain(s, captain.id, {
    cash: captain.cash + price - settled,
    ...(arrears > 0 ? { arrears: arrears - settled } : {}),
  });
  return log(
    s,
    'ship',
    `${captain.name} sells ${ship.name} to the yard at ${portName(ship.location)} for ${money(price)}` +
      `${ship.hold.length ? `, ${ship.hold.length} lot${ship.hold.length === 1 ? '' : 's'} aboard going with her` : ''}` +
      `${settled > 0 ? ` (${money(settled)} of it straight to the crew owed)` : ''}.`,
    captain.id,
    { shipId: ship.id, sold: price, arrearsPaid: settled },
    ship.location,
  );
}

/**
 * Compound with her creditors (session 25, `sim/composition.ts`): everything she owes, crew, bank and
 * patron, is written off against her last hull; the bank takes a mortgage on the hull for her yard
 * value and advances that sum in cash. Offered only when nothing else can raise money.
 */
function doCompound(state: GameState): GameState {
  const captain = activeCaptain(state);
  if (compoundRefusal(state, captain.id) !== null) return state;
  const t = compositionTerms(state, captain.id);
  if (!t) return state;
  const ship = state.ships.find(sh => sh.id === t.shipId)!;
  let s = updateCaptain(state, captain.id, {
    cash: captain.cash + t.mortgage,
    arrears: 0,
    debt: t.mortgage,
    ...(captain.patron ? { patron: undefined } : {}),
    compoundedRound: state.round,
  });
  const owed = [
    t.arrears > 0 ? `${money(t.arrears)} to the crew` : '',
    t.debt > 0 ? `${money(t.debt)} to the bank` : '',
    t.patron > 0 ? `${money(t.patron)} to a patron` : '',
  ].filter(Boolean);
  s = log(
    s,
    'wages',
    `${possessive(captain.name, true)} creditors accept a composition: ${money(t.written)} owed (${owed.join(', ')}) ` +
      `is written off against ${ship.name}, and the bank takes a mortgage on her for ${money(t.mortgage)}, ` +
      `advanced to trade with.`,
    captain.id,
    { composition: 1, shipId: ship.id, arrears: t.arrears, debt: t.debt, patron: t.patron, written: t.written, mortgage: t.mortgage },
  );
  return s;
}

function doBuyShip(state: GameState, requested?: ShipClassId): GameState {
  if (state.phase !== 'act') return state;
  const captain = activeCaptain(state);
  const owned = shipsOf(state, captain.id);
  if (owned.length >= MAX_SHIPS) return state;

  // With classes off there is only ever the clipper, whatever was asked for — so a UI that offers
  // the choice cannot smuggle a barque into a faithful game.
  const classes = state.hazards?.shipClasses ?? false;
  const chosen = classes ? (requested ?? DEFAULT_SHIP_CLASS) : DEFAULT_SHIP_CLASS;
  const hull = SHIP_CLASSES[chosen];
  if (!hull) return state;
  if (captain.cash < hull.price) return state;

  const ship: Ship = {
    id: `s${state.nextShipSeq}`,
    ownerId: captain.id,
    name: SHIP_NAMES[(state.nextShipSeq - 1) % SHIP_NAMES.length],
    // She is bought from the yard at home and fits out there, wherever her owner happens to be.
    location: HOME_PORT,
    voyage: null,
    hold: [],
    ...(classes ? { shipClass: chosen } : {}),
    ...(hull.fittings ? { fittings: { ...hull.fittings } } : {}),
  };

  let s: GameState = {
    ...state,
    ships: [...state.ships, ship],
    nextShipSeq: state.nextShipSeq + 1,
  };
  s = updateCaptain(s, captain.id, { cash: captain.cash - hull.price });
  s = log(
    s,
    'ship',
    `${captain.name} buys ${ship.name}, ${classes ? `a ${hull.name.toLowerCase()}, ` : ''}for ${money(
      hull.price,
    )} (${hull.slots} slots${hull.fittings?.guns ? ', guns aboard' : ''}). She fits out at ${portName(
      HOME_PORT,
    )}.`,
    captain.id,
    undefined,
    HOME_PORT,
  );
  return charterEvent(s, captain.id, { kind: 'fleet', ships: owned.length + 1 });
}

function doBuyShare(state: GameState): GameState {
  if (state.phase !== 'act') return state;
  const captain = activeCaptain(state);

  if (state.sharesRemaining > 0) {
    const price = sharePriceFor(state.sharesRemaining);
    if (captain.cash < price) return state;
    let s: GameState = { ...state, sharesRemaining: state.sharesRemaining - 1 };
    s = updateCaptain(s, captain.id, { cash: captain.cash - price, shares: captain.shares + 1 });
    return log(
      s,
      'share',
      `${captain.name} takes up a share for ${money(price)}: ${captain.shares + 1} held, ${
        s.sharesRemaining
      } left with the bank at ${money(sharePriceFor(s.sharesRemaining))}.`,
      captain.id,
      { price, held: captain.shares + 1, remaining: s.sharesRemaining },
    );
  }

  // Bank empty: a forced buy-out. Normally only of a captain holding no more than you — but during
  // the countdown that restriction lifts entirely, which is the source's sabotage window.
  const sabotage = state.declaration !== null;
  const seller = state.captains
    .filter(c => c.id !== captain.id && c.shares > 0 && canBuyOut(captain.shares, c.shares, sabotage))
    // In the sabotage window you go for the leader; otherwise you absorb the smallest partner.
    .sort((a, b) =>
      sabotage
        ? b.shares - a.shares || state.captains.indexOf(a) - state.captains.indexOf(b)
        : a.shares - b.shares || state.captains.indexOf(a) - state.captains.indexOf(b),
    )[0];
  if (!seller) return state;

  const price = sharePriceFor(0) * SHARE_RAID_MULTIPLIER;
  if (captain.cash < price) return state;

  let s = updateCaptain(state, captain.id, {
    cash: captain.cash - price,
    shares: captain.shares + 1,
  });
  s = updateCaptain(s, seller.id, { cash: seller.cash + price, shares: seller.shares - 1 });
  return log(
    s,
    'share',
    sabotage
      ? `${captain.name} buys a share out from under ${seller.name} for ${money(price)}: ${
          captain.shares + 1
        } against ${seller.shares - 1}.`
      : `${captain.name} buys a share off ${seller.name} on the exchange for ${money(price)}: ${
          captain.shares + 1
        } against ${seller.shares - 1}.`,
    captain.id,
  );
}

/**
 * Buy a share off a named captain at a premium, whatever your own holding.
 *
 * The comeback move. Everything about it is deliberately expensive: it costs twice the bank's top
 * price to begin with, that price rises for *everyone* each time anyone uses it, and nearly a third
 * of what is paid vanishes in brokerage rather than reaching the seller. Those three together are
 * what let it break the `canBuyOut` shareholding rule without breaking the game's termination —
 * see `hostileBidPrice` in rules.ts for the argument.
 */
function doHostileBid(state: GameState, targetId: string): GameState {
  if (state.phase !== 'act') return state;
  if (!state.hazards?.hostileBids) return state;

  const buyer = activeCaptain(state);
  if (targetId === buyer.id) return state;
  const seller = state.captains.find(c => c.id === targetId);
  if (!seller) return state;

  const made = state.hostileBids ?? 0;
  if (!canHostileBid(buyer.shares, buyer.cash, seller.shares, made)) return state;

  const price = hostileBidPrice(made, buyer.shares);
  const proceeds = hostileBidProceeds(price);

  let s: GameState = { ...state, hostileBids: made + 1 };
  s = updateCaptain(s, buyer.id, { cash: buyer.cash - price, shares: buyer.shares + 1 });
  s = updateCaptain(s, seller.id, { cash: seller.cash + proceeds, shares: seller.shares - 1 });

  return log(
    s,
    'share',
    `${buyer.name} bids ${money(price)} at the exchange and takes a share off ${seller.name}: ` +
      `${buyer.shares + 1} against ${seller.shares - 1}. ${money(price - proceeds)} goes in ` +
      `brokerage, and her next such bid will cost ${money(hostileBidPrice(made + 1, buyer.shares + 1))}.`,
    buyer.id,
    { target: seller.id, price, proceeds, hostileBid: made + 1 },
  );
}

function doSellShare(state: GameState): GameState {
  if (state.phase !== 'act') return state;
  const captain = activeCaptain(state);
  if (captain.shares <= 0) return state;

  const proceeds = shareBuybackFor(state.sharesRemaining);
  let s: GameState = { ...state, sharesRemaining: state.sharesRemaining + 1 };
  s = updateCaptain(s, captain.id, {
    cash: captain.cash + proceeds,
    shares: captain.shares - 1,
  });
  return log(
    s,
    'share',
    `${captain.name} surrenders a share to the bank for ${money(proceeds)}, leaving ${
      captain.shares - 1
    } held. A poor price, but it buys a cargo.`,
    captain.id,
  );
}

function doBuyFitting(state: GameState, shipId: string, fitting: 'guns' | 'copper'): GameState {
  const ship = ownShip(state, shipId);
  // Fitted out in port, like anything else done to a ship.
  if (!ship || ship.location === null || ship.roads) return state;
  if (ship.fittings?.[fitting]) return state;

  const captain = activeCaptain(state);
  const price = FITTING_PRICES[fitting];
  if (captain.cash < price) return state;

  let s = updateCaptain(state, captain.id, { cash: captain.cash - price });
  s = replaceShip(s, { ...ship, fittings: { ...ship.fittings, [fitting]: true } });
  return log(
    s,
    'fitting',
    fitting === 'guns'
      ? `${ship.name} is armed at ${portName(ship.location)} for ${money(price)}.`
      : `${ship.name} is coppered at ${portName(ship.location)} for ${money(price)}: a point faster, and easier on heavy weather.`,
    captain.id,
    { shipId: ship.id, fitting, price },
    ship.location,
  );
}

function doSetInsurance(state: GameState, shipId: string, insured: boolean): GameState {
  const ship = ownShip(state, shipId);
  if (!ship) return state;
  if ((ship.insured ?? false) === insured) return state;

  const captain = activeCaptain(state);
  const s = replaceShip(state, { ...ship, insured });
  return log(
    s,
    'insurance',
    insured
      ? `${ship.name} is entered on an open policy: every voyage covered, premium taken at cast-off.`
      : `${ship.name}'s policy is closed. She sails at her owner's risk.`,
    captain.id,
    { shipId: ship.id },
  );
}

// ---------------------------------------------------------------------------
// Escorts and privateers — see sim/privateers.ts.
// ---------------------------------------------------------------------------

/** An escort for the passage, on the turn she cleared port, priced by the route's risk. */
function doHireEscort(state: GameState, shipId: string): GameState {
  if (!privateersOn(state)) return state;
  const ship = ownShip(state, shipId);
  if (!ship || escortRefusal(state, shipId) !== null) return state;
  const captain = activeCaptain(state);
  const fee = escortFee(state, ship);
  let s = updateCaptain(state, captain.id, { cash: captain.cash - fee });
  s = replaceShip(s, { ...ship, escorted: true });
  return log(
    s,
    'escort',
    `${ship.name} takes an escort for the passage, at ${money(fee)}.`,
    captain.id,
    { shipId: ship.id, fee, risk: Math.round(escortRisk(state, ship) * 100) },
    shipPort(ship),
  );
}

/** A letter of marque for an armed ship, at a quay. Moves the captain's letter if another ship had it. */
function doTakeMarque(state: GameState, shipId: string): GameState {
  if (!privateersOn(state)) return state;
  const ship = ownShip(state, shipId);
  if (!ship || marqueRefusal(state, shipId) !== null) return state;
  const captain = activeCaptain(state);
  let s = updateCaptain(state, captain.id, { cash: captain.cash - MARQUE_FEE });
  const old = privateerOf(s, captain.id);
  if (old) {
    const { marque: _m, ...rest } = old;
    s = replaceShip(s, rest);
  }
  s = replaceShip(s, { ...s.ships.find(x => x.id === ship.id)!, marque: true });
  return log(
    s,
    'fitting',
    `${ship.name} takes out a letter of marque at ${portName(ship.location!)} for ${money(MARQUE_FEE)}${
      old ? `; ${old.name} gives hers up` : ''
    }. She may raise the flag on a laden rival.`,
    captain.id,
    { shipId: ship.id, fitting: 'marque', price: MARQUE_FEE, ...(old ? { from: old.id } : {}) },
    ship.location,
  );
}

/**
 * A privateer raises the flag on a rival's laden ship on her leg: 2d6 and her bonuses against 2d6
 * and the defender's, ties to the defender. A win takes the defender's dearest lot (indemnified to
 * an insured defender by her underwriters); a loss damages the privateer. Public.
 */
function doRaid(state: GameState, shipId: string, targetId: string): GameState {
  if (!privateersOn(state)) return state;
  const ship = ownShip(state, shipId);
  if (!ship || typeof targetId !== 'string' || raidRefusal(state, shipId, targetId) !== null) return state;
  const target = state.ships.find(x => x.id === targetId)!;
  const captain = activeCaptain(state);
  const defender = state.captains.find(c => c.id === target.ownerId)!;
  const { attack, defence } = raidBonuses(state, ship, target);
  const a = roll2d6(state.rngSeed);
  const d = roll2d6(a.seed);
  const won = a.total + attack > d.total + defence;
  let s: GameState = { ...state, rngSeed: d.seed, sailPoints: { ...state.sailPoints, [ship.id]: 0 } };
  const facts = {
    shipId: ship.id,
    targetId: target.id,
    attackerId: captain.id,
    defenderId: defender.id,
    attack: a.total + attack,
    defence: d.total + defence,
    won: won ? 1 : 0,
  };
  if (!won) {
    s = replaceShip(s, { ...ship, raidedTurn: s.turn, damaged: true });
    return log(
      s,
      'raid',
      `${ship.name} raises the flag on ${possessive(defender.name)} ${target.name} and is beaten off, damaged ` +
        `(${a.total + attack} against ${d.total + defence}).`,
      captain.id,
      facts,
      shipPort(target),
    );
  }
  const i = raidPrizeIndex(target);
  const lot = target.hold[i];
  s = replaceShip(s, { ...target, hold: target.hold.filter((_, k) => k !== i) });
  s = replaceShip(s, { ...ship, raidedTurn: s.turn, hold: [...ship.hold, lot] });
  const covered = target.insured ? lot.paid : 0;
  s = log(
    s,
    'raid',
    `${ship.name} raises the flag on ${possessive(defender.name)} ${target.name} and takes her ${goodName(lot.good)} ` +
      `(${a.total + attack} against ${d.total + defence}).`,
    captain.id,
    { ...facts, good: lot.good, paid: lot.paid, ...(covered > 0 ? { indemnity: covered } : {}) },
    shipPort(target),
  );
  if (covered > 0) {
    s = updateCaptain(s, defender.id, { cash: defender.cash + covered });
    s = log(
      s,
      'insurance',
      `The underwriters make ${money(covered)} good on ${target.name}'s policy.`,
      defender.id,
      { shipId: target.id, indemnity: covered },
      shipPort(target),
    );
  }
  return s;
}

function doDeclare(state: GameState): GameState {
  // Free play has nothing to declare — it runs to the season's close and settles on worth.
  if (state.rules === 'voyage') return state;
  if (state.phase !== 'act' || state.declaration) return state;
  const captain = activeCaptain(state);
  if (captain.shares < SHARE_MAJORITY) return state;

  const s: GameState = {
    ...state,
    declaration: {
      captainId: captain.id,
      declaredOnRound: state.round,
      turnsRemaining: DECLARATION_TURNS,
    },
  };
  return log(
    s,
    'declare',
    `${captain.name} declares a majority with ${captain.shares} of the ten. The company is wound up in ${DECLARATION_TURNS} turns; ${money(
      VICTORY_CASH,
    )} and a ship must still be in hand.`,
    captain.id,
  );
}

// ---------------------------------------------------------------------------

export function processAction(state: GameState, action: GameAction): GameState {
  return reduce(state, action);
}

function reduce(state: GameState, action: GameAction): GameState {
  if (state.phase === 'over') return state;

  if (action.type === 'ACKNOWLEDGE_HANDOVER') {
    return state.phase === 'handover' ? { ...state, phase: 'roll' } : state;
  }
  if (state.phase === 'handover') return state;

  switch (action.type) {
    case 'ROLL':
      return doRoll(state);
    case 'SAIL_TO':
      return doSailTo(state, action.shipId, action.destination, action.via);
    case 'BUY_CARGO':
      return doBuyCargo(state, action.shipId, action.good);
    case 'DELIVER':
      return doDeliver(state, action.shipId, action.contractId);
    case 'SELL_CARGO':
      return doSellCargo(state, action.shipId, action.good);
    case 'JETTISON':
      return doJettison(state, action.shipId, action.good);
    case 'BUY_SHIP':
      return doBuyShip(state, action.shipClass);
    case 'SELL_SHIP':
      return doSellShip(state, action.shipId);
    case 'COMPOUND':
      return doCompound(state);
    case 'BUY_FITTING':
      return doBuyFitting(state, action.shipId, action.fitting as 'guns' | 'copper');
    case 'SET_INSURANCE':
      return doSetInsurance(state, action.shipId, action.insured);
    case 'BUY_STOCK':
      return doBuyStock(state, action.stock, action.lots);
    case 'SELL_STOCK':
      return doSellStock(state, action.stock, action.lots);
    case 'HIRE_AGENT':
      return doHireAgent(state, action.port);
    case 'TAKE_LOAN':
      return doTakeLoan(state);
    case 'REPAY_LOAN':
      return doRepayLoan(state);
    case 'BUY_SHARE':
      return doBuyShare(state);
    case 'SELL_SHARE':
      return doSellShare(state);
    case 'HOSTILE_BID':
      return doHostileBid(state, action.targetId);
    case 'BID_BERTH':
      return doBidBerth(state, action.shipId, action.amount);
    case 'HIRE_ESCORT':
      return doHireEscort(state, action.shipId);
    case 'TAKE_MARQUE':
      return doTakeMarque(state, action.shipId);
    case 'RAID':
      return doRaid(state, action.shipId, action.targetId);
    case 'UPGRADE_PORT':
      return doUpgradePort(state, action.port);
    case 'STORE_CARGO':
      return doStoreCargo(state, action.shipId, action.good);
    case 'TAKE_CARGO':
      return doTakeCargo(state, action.shipId, action.good);
    case 'DECLARE':
      return doDeclare(state);
    case 'CRACK_ON':
      return doCrackOn(state, action.shipId);
    case 'REPAIR_SHIP':
      return doRepairShip(state, action.shipId);
    case 'RESOLVE_ENCOUNTER':
      return doResolveEncounter(state, action.shipId, action.accept);
    case 'LEARN_SKILL':
      return doLearnSkill(state, action.skill);
    case 'ANSWER_LETTER':
      return doAnswerLetter(state, action.accept);
    case 'END_TURN':
      // Rolling is not optional — ending a turn without it would silently skip the wind.
      return state.phase === 'act' ? endTurn(state) : state;
    default:
      return state;
  }
}
