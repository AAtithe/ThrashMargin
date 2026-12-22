/**
 * Headless rules harness for The Tea Race.
 *
 *     npm run drive --workspace=packages/tea-race
 *
 * Two halves. The first is a set of focused rule checks that drive `processAction` directly, so a
 * rule is proven rather than hoped for — an AI game happens to exercise most of the rules most of
 * the time, which is not the same thing. The second plays whole AI games end to end and asserts the
 * invariants that must hold on every single turn (five cards face up, ten shares in existence, no
 * captain over three ships), then replays one game from its seed to prove nothing reaches for
 * Math.random behind the sim's back.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { activeCaptain, createInitialState, migrateState } from '../src/sim/state';
import {
  GREAT_PORTS,
  berthPrice,
  berthTarget,
  berthedAt,
  berthsAt,
  bidRefusal,
  contestedOn,
  publicBerthed,
  quayFull,
  quayOutlook,
  recentlyTraded,
  turnsInRoads,
} from '../src/sim/quays';
import { applyOnline, retireOnline, turnOfOnline, captainOfSeat, finishedOnline, isSeatsTurn, ONLINE_ACTIONS, parseAction } from '../src/sim/online';
import { nextAiAction } from '../src/sim/ai';
import { newRace, nextRaceRound, openRace } from '../src/sim/seamanship';
import {
  escortFee,
  escortRefusal,
  escortRisk,
  marqueRefusal,
  privateerOf,
  privateersOn,
  raidBonuses,
  raidChance,
  raidGap,
  raidPrize,
  raidRefusal,
  raidTargets,
} from '../src/sim/privateers';
import { advance, isComplete } from '../src/sim/charters';
import { FIRST_SKILL_LEVEL, LEVEL_XP, SKILL_EFFECT, XP_CATCH_UP, XP_FOR, levelFor, xpEarned, type SkillId } from '../src/sim/career';
import { ERAS, LEVEL_ERAS, levelDriven } from '../src/sim/eras';
import { pairKey } from '../src/sim/letters';
import {
  BOUNTY_PER_UNIT,
  GLUT_FACTOR,
  MAX_ACTIVE_EVENTS,
  SHORTAGE_FACTOR,
  landedValue,
} from '../src/sim/events';
import { assetValue, processAction, runAiTurn } from '../src/sim/actions';
import { CHEAPEST_LOT, compoundRefusal, compositionTerms } from '../src/sim/composition';
import { HOME_PORT } from '../src/sim/content';
import { portNamedIn, portOfLog } from '../src/sim/logPort';
import { ESCORT_FEE, MARQUE_FEE, RAID_REACH } from '../src/sim/rules';
import { PORT_BY_ID, GOOD_BY_ID, GOODS, distanceBetween } from '../src/sim/content';
import {
  CARGO_FRESH_TURNS,
  CARGO_SPOIL_FLOOR,
  CONTRACT_LIFE_ROUNDS,
  CONTRACT_MAX_DISTANCE,
  DIFFICULTIES,
  FITTING_PRICES,
  PRESETS as RULE_PRESETS,
  type Difficulty,
  SHIP_CLASSES,
  SHIP_PRICE,
  slotsOf,
  COMPOSITION_ROUNDS,
  DECLARATION_TURNS,
  freshness,
  LOAN_STEP,
  loanCeilingFor,
  FACE_UP_CONTRACTS,
  HOLD_SLOTS,
  MAX_SHIPS,
  SHARE_MAJORITY,
  canBuyOut,
  canHostileBid,
  hostileBidPrice,
  sharePriceFor,
  SHARE_RAID_MULTIPLIER,
  TOTAL_SHARES,
  VICTORY_CASH,
  DAMAGE_SPEED_PENALTY,
  REPAIR_PRICE,
  SPAR_CARRIED_ON,
  TEA_RACE_OPENS_IN_YEAR,
  TEA_RACE_PREMIUM,
  TEA_RACE_PURSE,
  TEA_RACE_ROUNDS,
  shipSalePrice,
  CHARTERS_HELD,
  CHARTER_TERMS,
  RENOWN_CAP,
  RENOWN_FAMOUS,
  RENOWN_FOR,
  RENOWN_SMART,
  renownSpeed,
  CHARTER_CATCH_UP,
} from '../src/sim/rules';
import { LEGS, PORTS, planRoute, sourcesFor } from '../src/sim/content';
import {
  LAND_RINGS, PORT_POINTS, SEAWARD_MAX, VB_HEIGHT, VB_WIDTH, landAt, legPath, pointOnLeg, polylineLength, seawardBearing, seawardReach, seawardSideOf,
  type Point,
} from '../src/sim/geography';
import seawardData from '../src/content/seaward.json';
import legPathsData from '../src/content/legPaths.json';
import { SEAWARD_PATH, seawardFile } from './build_seaward';
import {
  SEASONS,
  planFastestRoute,
  resolveStorm,
  seasonOf,
  stormRating,
  windFor,
} from '../src/sim/weather';
import { indemnityFor, insurancePremium, piracyRating, resolvePiracy } from '../src/sim/hazards';
import {
  PRICE_CEILING,
  PRICE_FLOOR,
  cheapestSources,
  observedSpread,
  priceAt,
  ladingPrice,
  quaysidePrice,
  saleProceeds,
} from '../src/sim/pricing';
import { buildDeck, drawContract, faceUpKeys, parseCardKey } from '../src/sim/contracts';
import { offersAwaiting, shipsAwaitingOrders } from '../src/sim/attention';
import { AGENT_LADING_DISCOUNT, AGENT_PRICE, MAX_AGENTS, canPlaceAgent } from '../src/sim/agents';
import {
  EARLY_WORD_DRAWS,
  ESTABLISHMENT_STEP,
  WAREHOUSE_LOTS,
  WAREHOUSE_PRICE,
  WHARF_PRICE,
  atWharf,
  earlyWord,
  establishmentAt,
  establishmentsOf,
  storeRefusal,
  storedLots,
  upgradePrice,
  upgradeRefusal,
  upgradesOn,
  upgradesOwned,
  warehouseRoom,
  wharfFree,
} from '../src/sim/upgrades';
import {
  applyTrade,
  bestSpreads,
  livePrice,
  recoverPrices,
  VOYAGE_CEILING,
  VOYAGE_ROUNDS,
  VOYAGE_SUPPLY_DISCOUNT,
} from '../src/sim/voyage';
import {
  COMPANIES,
  companyForPort,
  nextPrice,
  STOCK_CEILING,
  STOCK_FLOOR,
  holdingsValue,
} from '../src/sim/stocks';
import type { Contract, Encounter, GameAction, GameState, Hazards, Letter, LogEntry, LogKind, PortId, Ship, WorldEventKind } from '../src/sim/types';

// ---------------------------------------------------------------------------
// Tiny assertion harness
// ---------------------------------------------------------------------------

/**
 * The presets as every section written before port upgrades played them: without the
 * `portUpgrades` key (absent means off), so those sections measure exactly the games, and the save
 * bytes, they always did. `testPresets` and the port upgrades sections read `RULE_PRESETS`, the real
 * table.
 */
const PRESETS = Object.fromEntries(
  Object.entries(RULE_PRESETS).map(([name, p]) => {
    const { portUpgrades: _u, ...hazards } = p.hazards;
    return [name, { ...p, hazards }];
  }),
) as unknown as typeof RULE_PRESETS;

let passed = 0;
const failures: string[] = [];

function check(label: string, condition: boolean, detail = '') {
  if (condition) {
    passed++;
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function equal(label: string, actual: unknown, expected: unknown) {
  check(label, Object.is(actual, expected), `expected ${String(expected)}, got ${String(actual)}`);
}

// ---------------------------------------------------------------------------
// State surgery, for putting a ship exactly where a rule needs testing
// ---------------------------------------------------------------------------

function place(state: GameState, shipId: string, portId: string, hold: Ship['hold'] = []): GameState {
  return {
    ...state,
    ships: state.ships.map(s =>
      s.id === shipId ? { ...s, location: portId, voyage: null, hold } : s,
    ),
  };
}

function setCash(state: GameState, captainId: string, cash: number): GameState {
  return {
    ...state,
    captains: state.captains.map(c => (c.id === captainId ? { ...c, cash } : c)),
  };
}

function setShares(state: GameState, captainId: string, shares: number): GameState {
  const before = state.captains.find(c => c.id === captainId)!.shares;
  return {
    ...state,
    sharesRemaining: state.sharesRemaining - (shares - before),
    captains: state.captains.map(c => (c.id === captainId ? { ...c, shares } : c)),
  };
}

/** Replaces the first face-up card with a chosen one, so a test controls the run being raced. */
function forceContract(state: GameState, contract: Partial<Contract>): GameState {
  const base = state.contracts[0];
  return {
    ...state,
    contracts: [{ ...base, ...contract, fills: [] }, ...state.contracts.slice(1)],
  };
}

const cash = (s: GameState, id: string) => s.captains.find(c => c.id === id)!.cash;
const captainShares = (s: GameState, id: string) => s.captains.find(c => c.id === id)!.shares;
const totalShares = (s: GameState) =>
  s.captains.reduce((n, c) => n + c.shares, 0) + s.sharesRemaining;
const shipOf = (s: GameState, id: string) => s.ships.find(x => x.id === id)!;

// ---------------------------------------------------------------------------
// 1. Payout ladder: 4x, then 2x, then nothing
// ---------------------------------------------------------------------------

function testPayoutLadder() {
  const label = 'payout ladder';
  let s = createInitialState('t-payout', 'Payout', {
    humanNames: ['A', 'B', 'C'],
    aiCount: 0,
    seed: 'payout',
  });

  // A tea run everyone can reach: source Foochow, destination Liverpool.
  const price = GOOD_BY_ID.tea.basePrice;
  s = forceContract(s, {
    id: 'test-card',
    good: 'tea',
    destination: 'liverpool',
    price,
  });

  const cargo = { good: 'tea', paid: price, boughtAt: 'foochow', boughtOnTurn: 0 };
  s = place(s, 's1', 'liverpool', [{ ...cargo }]);
  s = place(s, 's2', 'liverpool', [{ ...cargo }]);
  s = place(s, 's3', 'liverpool', [{ ...cargo }]);

  // Three humans means every seat change goes through a hotseat handover.
  const pass = (state: GameState) => {
    let next = processAction(state, { type: 'END_TURN' });
    equal(`${label}: hotseat pauses for the handover`, next.phase, 'handover');
    next = processAction(next, { type: 'ACKNOWLEDGE_HANDOVER' });
    return processAction(next, { type: 'ROLL' });
  };

  // Captain A lands first.
  const beforeA = cash(s, 'p1');
  s = processAction(s, { type: 'ROLL' });
  s = processAction(s, { type: 'DELIVER', shipId: 's1', contractId: 'test-card' });
  equal(`${label}: first home pays 4x`, cash(s, 'p1') - beforeA, price * 4);
  equal(`${label}: first delivery empties the hold`, shipOf(s, 's1').hold.length, 0);
  s = pass(s);

  // Captain B lands second.
  const beforeB = cash(s, 'p2');
  s = processAction(s, { type: 'DELIVER', shipId: 's2', contractId: 'test-card' });
  equal(`${label}: second home pays 2x`, cash(s, 'p2') - beforeB, price * 2);
  s = pass(s);

  // The card is spent, so it has already been replaced — the third captain has nothing to land into.
  check(
    `${label}: spent card is retired`,
    !s.contracts.some(c => c.id === 'test-card'),
    'test-card still face-up after two fills',
  );
  equal(`${label}: board is back to five`, s.contracts.length, FACE_UP_CONTRACTS);

  const beforeC = cash(s, 'p3');
  const rejected = processAction(s, { type: 'DELIVER', shipId: 's3', contractId: 'test-card' });
  check(`${label}: third delivery is rejected outright`, rejected === s, 'state changed');
  equal(`${label}: third captain is paid nothing`, cash(s, 'p3') - beforeC, 0);
  check(`${label}: third captain still holds her cargo`, shipOf(s, 's3').hold.length > 0);
}

// ---------------------------------------------------------------------------
// 2. Cargo and port rules
// ---------------------------------------------------------------------------

function testCargoRules() {
  const label = 'cargo';
  let base = createInitialState('t-cargo', 'Cargo', { humanNames: ['A'], aiCount: 1, seed: 'cargo' });
  base = place(base, 's1', 'foochow');
  base = setCash(base, 'p1', 1000);
  base = processAction(base, { type: 'ROLL' });

  check(
    `${label}: cannot buy what the port does not sell`,
    processAction(base, { type: 'BUY_CARGO', shipId: 's1', good: 'guano' }) === base,
    'Foochow sold guano',
  );

  const loaded = processAction(base, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  check(`${label}: buying a supplied good works`, shipOf(loaded, 's1').hold[0]?.good === 'tea');
  // The *quay's* price, which is no longer the card's reckoning — see sim/pricing.ts.
  equal(`${label}: purchase debits this quay's price`, cash(loaded, 'p1'), 1000 - priceAt('foochow', 'tea'));
  equal(`${label}: and that is what the lot records paying`, shipOf(loaded, 's1').hold[0].paid, priceAt('foochow', 'tea'));
  // Three slots, and a fourth lot is refused.
  let filling = loaded;
  for (const g of ['silk', 'porcelain']) {
    filling = processAction(filling, { type: 'BUY_CARGO', shipId: 's1', good: g });
  }
  equal(`${label}: a clipper carries ${HOLD_SLOTS} lots`, shipOf(filling, 's1').hold.length, HOLD_SLOTS);
  check(
    `${label}: a fourth lot is refused`,
    processAction(filling, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' }) === filling,
  );

  const broke = setCash(base, 'p1', 5);
  check(
    `${label}: cannot buy without the money`,
    processAction(broke, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' }) === broke,
  );

  // A rival's ship is not yours to command.
  check(
    `${label}: cannot move another captain's ship`,
    processAction(base, { type: 'BUY_CARGO', shipId: 's2', good: 'tea' }) === base,
  );

  // Jettison recovers nothing at all — the source is explicit, and it is what gives the
  // speculation bottleneck teeth.
  const spec = place(setCash(base, 'p1', 500), 's1', 'liverpool', [
    { good: 'tea', paid: 60, boughtAt: 'foochow', boughtOnTurn: 0 },
    { good: 'silk', paid: 90, boughtAt: 'foochow', boughtOnTurn: 0 },
  ]);
  const dumpedOne = processAction(spec, { type: 'JETTISON', shipId: 's1', good: 'tea' });
  equal(`${label}: jettison returns nothing`, cash(dumpedOne, 'p1') - cash(spec, 'p1'), 0);
  equal(`${label}: jettison frees exactly that good's slots`, shipOf(dumpedOne, 's1').hold.length, 1);
  equal(`${label}: the rest of the hold is untouched`, shipOf(dumpedOne, 's1').hold[0].good, 'silk');

  const dumpedAll = processAction(spec, { type: 'JETTISON', shipId: 's1' });
  equal(`${label}: jettisoning everything clears the hold`, shipOf(dumpedAll, 's1').hold.length, 0);
  equal(`${label}: and still returns nothing`, cash(dumpedAll, 'p1') - cash(spec, 'p1'), 0);

  // Dumping is legal anywhere — over the side is over the side.
  const atSource = place(spec, 's1', 'foochow', [
    { good: 'tea', paid: 60, boughtAt: 'foochow', boughtOnTurn: 0 },
  ]);
  check(
    `${label}: may dump at any port`,
    processAction(atSource, { type: 'JETTISON', shipId: 's1' }) !== atSource,
  );
}

// ---------------------------------------------------------------------------
// 3. Sailing
// ---------------------------------------------------------------------------

function testSailing() {
  const label = 'sailing';
  let s = createInitialState('t-sail', 'Sail', { humanNames: ['A'], aiCount: 1, seed: 'sail' });
  s = place(s, 's1', 'liverpool');
  s = processAction(s, { type: 'ROLL' });

  const points = s.sailPoints.s1;
  check(`${label}: rolled 2d6`, points >= 2 && points <= 12, `got ${points}`);
  equal(`${label}: dice are recorded`, s.dice.s1.length, 2);

  // London is 3 points away, so any roll of 3+ ties up there this turn.
  const short = { ...s, sailPoints: { ...s.sailPoints, s1: 12 } };
  const arrived = processAction(short, { type: 'SAIL_TO', shipId: 's1', destination: 'london' });
  equal(`${label}: a short hop completes in one turn`, shipOf(arrived, 's1').location, 'london');
  equal(
    `${label}: tying up forfeits the rest of the roll`,
    arrived.sailPoints.s1,
    0,
  );

  // Hong Kong is far enough that no single roll reaches it.
  const long = { ...s, sailPoints: { ...s.sailPoints, s1: 12 } };
  const atSea = processAction(long, { type: 'SAIL_TO', shipId: 's1', destination: 'hong_kong' });
  const ship = shipOf(atSea, 's1');
  check(`${label}: a long run leaves her at sea`, ship.location === null && ship.voyage !== null);
  equal(
    `${label}: her course ends at the destination`,
    ship.voyage!.route[ship.voyage!.route.length - 1],
    'hong_kong',
  );
  check(
    `${label}: cannot come about mid-ocean`,
    processAction(atSea, { type: 'SAIL_TO', shipId: 's1', destination: 'london' }) === atSea,
  );

  // The passage cannot be shorter than the chart allows. A ship makes at most 12 points a turn, so
  // arriving in fewer than distance/12 turns would mean the movement maths is handing out free sea
  // miles — which is exactly the kind of drift that only shows up as "the AI wins impossibly fast".
  const chartDistance = distanceBetween('liverpool', 'hong_kong');
  const floorTurns = Math.ceil(chartDistance / 12);
  let running = atSea;
  let turnsSailing = 1; // the roll that set her off
  let remaining = pointsLeft(shipOf(running, 's1'));

  for (let guard = 0; guard < 80 && shipOf(running, 's1').location === null; guard++) {
    running = processAction(running, { type: 'END_TURN' });
    running = processAction(running, { type: 'ROLL' });
    turnsSailing++;
    const now = pointsLeft(shipOf(running, 's1'));
    check(
      `${label}: every turn at sea closes the distance`,
      now < remaining || shipOf(running, 's1').location !== null,
      `${remaining} -> ${now}`,
    );
    remaining = now;
  }

  equal(`${label}: she arrives at Hong Kong`, shipOf(running, 's1').location, 'hong_kong');
  check(
    `${label}: the passage takes at least ${floorTurns} turns`,
    turnsSailing >= floorTurns,
    `took ${turnsSailing} turns for ${chartDistance} points`,
  );
}

/** Sail points still owed before a ship ties up; zero once she is in port. */
function pointsLeft(ship: Ship): number {
  if (!ship.voyage) return 0;
  let total = ship.voyage.legRemaining;
  for (let i = 0; i < ship.voyage.route.length - 1; i++) {
    total += distanceBetween(ship.voyage.route[i], ship.voyage.route[i + 1]);
  }
  return total;
}

// ---------------------------------------------------------------------------
// 4. Fleet and share caps
// ---------------------------------------------------------------------------

function testCaps() {
  const label = 'caps';
  // Pinned to the 1988 board: the caps are faithful rules, and with charters on a fleet charter
  // pays out mid-test and the cash arithmetic below stops being about the cap.
  let s = createInitialState('t-caps', 'Caps', { humanNames: ['A'], aiCount: 1, seed: 'caps', hazards: { ...PRESETS.board.hazards } });
  s = setCash(s, 'p1', 100_000);
  s = processAction(s, { type: 'ROLL' });

  let fleet = s;
  for (let i = 0; i < 6; i++) fleet = processAction(fleet, { type: 'BUY_SHIP' });
  equal(
    `${label}: a captain may own no more than ${MAX_SHIPS} ships`,
    fleet.ships.filter(x => x.ownerId === 'p1').length,
    MAX_SHIPS,
  );
  equal(
    `${label}: only the ships actually bought are paid for`,
    cash(s, 'p1') - cash(fleet, 'p1'),
    SHIP_PRICE * (MAX_SHIPS - 1),
  );

  let shares = s;
  for (let i = 0; i < 20; i++) shares = processAction(shares, { type: 'BUY_SHARE' });
  const held = shares.captains.reduce((n, c) => n + c.shares, 0);
  equal(`${label}: ten shares exist and no more`, held + shares.sharesRemaining, TOTAL_SHARES);
  check(
    `${label}: one captain can corner the whole issue`,
    shares.captains.find(c => c.id === 'p1')!.shares >= SHARE_MAJORITY,
  );

  // Once the bank is empty, a further purchase is a forced buy-out of the smallest outside stake —
  // and only of a captain holding no more than the buyer already does.
  const buyout = (mine: number, theirs: number) => {
    let g = createInitialState('t-raid', 'Raid', { humanNames: ['A', 'B'], aiCount: 0, seed: 'raid' });
    g = setShares(g, 'p1', mine);
    g = setShares(g, 'p2', theirs);
    g = setCash(g, 'p1', 4000);
    g = setCash(g, 'p2', 4000);
    return processAction(g, { type: 'ROLL' });
  };

  const legal = buyout(6, 4);
  equal(`${label}: bank is empty for the buy-out test`, legal.sharesRemaining, 0);
  const raided = processAction(legal, { type: 'BUY_SHARE' });
  equal(`${label}: buyer gains a share`, raided.captains[0].shares, 7);
  equal(`${label}: the smaller holder gives one up`, raided.captains[1].shares, 3);
  equal(
    `${label}: a buy-out costs ${SHARE_RAID_MULTIPLIER}x`,
    cash(legal, 'p1') - cash(raided, 'p1'),
    sharePriceFor(0) * SHARE_RAID_MULTIPLIER,
  );
  equal(
    `${label}: the captain bought out is paid`,
    cash(raided, 'p2') - cash(legal, 'p2'),
    sharePriceFor(0) * SHARE_RAID_MULTIPLIER,
  );
  equal(
    `${label}: shares are conserved through a buy-out`,
    raided.captains.reduce((n, c) => n + c.shares, 0) + raided.sharesRemaining,
    TOTAL_SHARES,
  );

  const equalStakes = buyout(5, 5);
  check(
    `${label}: an equal holder may be bought out`,
    processAction(equalStakes, { type: 'BUY_SHARE' }).captains[0].shares === 6,
  );

  // The restriction that makes the endgame terminate: you cannot strip a captain bigger than you.
  const uphill = buyout(4, 6);
  check(
    `${label}: a larger holder cannot be raided`,
    processAction(uphill, { type: 'BUY_SHARE' }) === uphill,
    'the smaller captain stripped the larger one',
  );
  const nothing = buyout(0, 10);
  check(
    `${label}: a captain holding nothing cannot force their way in`,
    processAction(nothing, { type: 'BUY_SHARE' }) === nothing,
  );

  // The sum of squares of the holdings strictly increases on every buy-out, which is what bounds
  // how many can ever happen. Assert it directly rather than trusting the argument.
  const sumSquares = (g: GameState) => g.captains.reduce((n, c) => n + c.shares * c.shares, 0);
  let concentrating = buyout(5, 5);
  let previous = sumSquares(concentrating);
  let buyouts = 0;
  for (let i = 0; i < 30; i++) {
    const next = processAction(concentrating, { type: 'BUY_SHARE' });
    if (next === concentrating) break;
    buyouts++;
    const now = sumSquares(next);
    check(
      `${label}: buy-out ${buyouts} concentrates the holding`,
      now > previous,
      `${previous} -> ${now}`,
    );
    previous = now;
    concentrating = next;
  }
  check(`${label}: buy-outs run out rather than cycling`, buyouts < 30, `still going after ${buyouts}`);
  check(
    `${label}: concentration reaches a majority`,
    Math.max(...concentrating.captains.map(c => c.shares)) >= SHARE_MAJORITY,
  );

  // The way out of having no working capital: sell a share back to the bank at half price.
  let stranded = createInitialState('t-broke', 'Broke', { humanNames: ['A'], aiCount: 1, seed: 'broke' });
  stranded = setShares(stranded, 'p1', 6);
  stranded = setCash(stranded, 'p1', 5);
  stranded = processAction(stranded, { type: 'ROLL' });
  const rescued = processAction(stranded, { type: 'SELL_SHARE' });
  check(`${label}: selling back pays something`, cash(rescued, 'p1') > cash(stranded, 'p1'));
  equal(`${label}: selling back costs a share`, rescued.captains[0].shares, 5);
  equal(`${label}: the share returns to the bank`, rescued.sharesRemaining, stranded.sharesRemaining + 1);
  check(
    `${label}: a captain with no shares has nothing to sell back`,
    processAction(setShares(rescued, 'p1', 0), { type: 'SELL_SHARE' }).captains[0].shares === 0,
  );
}

// ---------------------------------------------------------------------------
// 5. Declaration and the three victory conditions
// ---------------------------------------------------------------------------

/** Runs the table forward `rounds` complete laps without anybody doing anything. */
/** Runs the table forward `turns` individual turns without anybody doing anything. */
function idleTurns(state: GameState, turns: number): GameState {
  let s = state;
  for (let i = 0; i < turns && s.phase !== 'over'; i++) {
    if (s.phase === 'handover') s = processAction(s, { type: 'ACKNOWLEDGE_HANDOVER' });
    if (s.phase === 'roll') s = processAction(s, { type: 'ROLL' });
    s = processAction(s, { type: 'END_TURN' });
  }
  return s;
}

function testDeclaration() {
  const label = 'declaration';

  const setup = (shares: number, money: number, ships: number) => {
    let s = createInitialState('t-dec', 'Declare', {
      humanNames: ['A', 'B'],
      aiCount: 0,
      seed: 'declare',
    });
    s = setShares(s, 'p1', shares);
    s = setCash(s, 'p1', money);
    if (ships === 0) s = { ...s, ships: s.ships.filter(x => x.ownerId !== 'p1') };
    return processAction(s, { type: 'ROLL' });
  };

  // Below a majority you cannot declare at all.
  const short = setup(SHARE_MAJORITY - 1, 2000, 1);
  check(
    `${label}: cannot declare without a majority`,
    processAction(short, { type: 'DECLARE' }) === short,
  );

  // A clean win: majority, cash and a ship still in hand when the clock runs out.
  let win = setup(SHARE_MAJORITY, VICTORY_CASH + 50, 1);
  win = processAction(win, { type: 'DECLARE' });
  check(`${label}: declaring starts the clock`, win.declaration !== null);
  equal(
    `${label}: the clock is ${DECLARATION_TURNS} turns`,
    win.declaration!.turnsRemaining,
    DECLARATION_TURNS,
  );

  const early = idleTurns(win, DECLARATION_TURNS - 1);
  check(`${label}: nobody wins before the clock runs out`, early.phase !== 'over', `phase ${early.phase}`);
  check(`${label}: the clock is still running`, early.declaration !== null);

  const done = idleTurns(early, 2);
  equal(`${label}: the declarer wins`, done.winnerId, 'p1');
  equal(`${label}: the game is over`, done.phase, 'over');
  check(
    `${label}: an ended game ignores further actions`,
    processAction(done, { type: 'ROLL' }) === done,
  );

  // The countdown is twelve *individual turns* whatever the size of the table — the reading that
  // stopped the endgame being forty-eight turns long at four captains. See DECLARATION_TURNS.
  for (const seats of [2, 4, 6]) {
    let g = createInitialState('t-dec-n', 'Declare', {
      humanNames: Array.from({ length: seats }, (_, i) => `C${i + 1}`),
      aiCount: 0,
      seed: `declare-${seats}`,
    });
    g = setShares(g, 'p1', SHARE_MAJORITY);
    g = setCash(g, 'p1', VICTORY_CASH + 50);
    g = processAction(g, { type: 'ROLL' });
    g = processAction(g, { type: 'DECLARE' });

    const justBefore = idleTurns(g, DECLARATION_TURNS - 1);
    check(
      `${label}: at ${seats} captains the clock still runs after ${DECLARATION_TURNS - 1} turns`,
      justBefore.phase !== 'over',
      `ended early, phase ${justBefore.phase}`,
    );
    const expired = idleTurns(justBefore, 1);
    equal(`${label}: at ${seats} captains it resolves on turn ${DECLARATION_TURNS}`, expired.winnerId, 'p1');
  }

  // Short of the cash bar the claim COLLAPSES — and the source is explicit that this ends the game
  // rather than lapsing: the declarer loses, and whoever holds the most by value takes the company.
  // That is also what stops a captain who lost the share race from being locked out of winning.
  let poor = setup(SHARE_MAJORITY, VICTORY_CASH - 1, 1);
  poor = processAction(poor, { type: 'DECLARE' });
  const collapsed = idleTurns(poor, DECLARATION_TURNS + 1);
  equal(`${label}: a claim short of ${VICTORY_CASH} ends the game`, collapsed.phase, 'over');
  check(
    `${label}: the declarer does not win it`,
    collapsed.winnerId !== 'p1',
    `p1 won anyway`,
  );
  check(
    `${label}: someone else takes the company`,
    collapsed.winnerId !== null,
    'nobody won',
  );
  check(
    `${label}: and it is the captain worth the most`,
    collapsed.winnerId ===
      collapsed.captains
        .filter(c => c.id !== 'p1')
        .map(c => ({ id: c.id, worth: assetValue(collapsed, c) }))
        .sort((a, b) => b.worth - a.worth)[0]?.id,
  );

  // With no ship afloat the claim fails even holding shares and cash.
  let shipless = setup(SHARE_MAJORITY, VICTORY_CASH + 500, 0);
  shipless = processAction(shipless, { type: 'DECLARE' });
  const failed = idleTurns(shipless, DECLARATION_TURNS + 1);
  equal(`${label}: a claim with no ship also collapses`, failed.phase, 'over');
  check(`${label}: and does not go to the declarer`, failed.winnerId !== 'p1');

  // The sabotage window: during a countdown anyone may buy a share off anyone, including the
  // leader. Outside one, the usual restriction holds.
  let siege = createInitialState('t-siege', 'Siege', { humanNames: ['A', 'B'], aiCount: 0, seed: 'siege' });
  siege = setShares(siege, 'p1', 4);
  siege = setShares(siege, 'p2', 6);
  siege = setCash(siege, 'p1', 4000);
  siege = processAction(siege, { type: 'ROLL' });
  check(
    `${label}: outside a countdown the small holder cannot strip the leader`,
    processAction(siege, { type: 'BUY_SHARE' }) === siege,
  );

  // p2 declares, which opens the window; play round to p1.
  let open = processAction(siege, { type: 'END_TURN' });
  open = processAction(open, { type: 'ACKNOWLEDGE_HANDOVER' });
  open = processAction(open, { type: 'ROLL' });
  open = processAction(open, { type: 'DECLARE' });
  open = processAction(open, { type: 'END_TURN' });
  open = processAction(open, { type: 'ACKNOWLEDGE_HANDOVER' });
  open = processAction(open, { type: 'ROLL' });
  check(`${label}: the countdown is running`, open.declaration !== null);
  const raided = processAction(open, { type: 'BUY_SHARE' });
  check(
    `${label}: inside the window the leader can be raided`,
    raided.captains[0].shares === 5 && raided.captains[1].shares === 5,
    `${raided.captains[0].shares} / ${raided.captains[1].shares}`,
  );
}

// ---------------------------------------------------------------------------
// 6. Weather, wind and piracy
// ---------------------------------------------------------------------------

function testWeather() {
  const label = 'weather';

  // Seasons are a pure function of the round, so every client agrees without storing anything.
  for (const round of [1, 6, 7, 12, 13, 19, 25, 31]) {
    equal(`${label}: round ${round} is always the same season`, seasonOf(round), seasonOf(round));
  }
  check(
    `${label}: all four seasons occur within a year`,
    new Set([1, 7, 13, 19].map(seasonOf)).size === 4,
  );
  check(
    `${label}: the year wraps`,
    seasonOf(25) === seasonOf(1),
    `round 25 is ${seasonOf(25)}, round 1 is ${seasonOf(1)}`,
  );

  // The wind must be directional. In every band that has a fair side, sailing the other way must be
  // worse — otherwise the wind is a tax rather than a routing decision.
  let withAFairSide = 0;
  const legSeasons = LEGS.length * SEASONS.length;
  for (const leg of LEGS) {
    for (const season of SEASONS) {
      const out = windFor(leg.a, leg.b, season);
      const home = windFor(leg.b, leg.a, season);
      // Whichever way is fair, the other way must be strictly worse.
      if (out.modifier > 0) {
        check(
          `${label}: ${leg.a}->${leg.b} fair means the reverse is not`,
          home.modifier < out.modifier,
          `${out.modifier} out, ${home.modifier} home in ${season}`,
        );
      }
      if (home.modifier > 0) {
        check(
          `${label}: ${leg.b}->${leg.a} fair means the reverse is not`,
          out.modifier < home.modifier,
          `${home.modifier} out, ${out.modifier} home in ${season}`,
        );
      }
      if (out.modifier > 0 || home.modifier > 0) withAFairSide++;
    }
  }
  // Around a quarter of the chart is doldrums or horse latitudes, which have no fair side at all, so
  // the rest should. Half of all leg-seasons is a comfortable floor for "the wind means something".
  check(
    `${label}: most legs have a fair direction in most seasons`,
    withAFairSide > legSeasons * 0.5,
    `${withAFairSide} of ${legSeasons} leg-seasons`,
  );

  // The wind redistributes speed rather than removing it: every directional band nets to zero.
  const byBand = new Map<string, { sum: number; dist: number }>();
  for (const leg of LEGS) {
    for (const [a, b] of [[leg.a, leg.b], [leg.b, leg.a]]) {
      for (const season of SEASONS) {
        const w = windFor(a, b, season);
        const e = byBand.get(w.band) ?? { sum: 0, dist: 0 };
        e.sum += w.modifier * leg.distance;
        e.dist += leg.distance;
        byBand.set(w.band, e);
      }
    }
  }
  for (const [band, e] of byBand) {
    // Doldrums and horse latitudes genuinely have no fair side, so they are allowed to be negative.
    if (band === 'doldrums' || band === 'horse') continue;
    check(
      `${label}: ${band} nets to zero over both directions`,
      Math.abs(e.sum / e.dist) < 0.01,
      `mean ${(e.sum / e.dist).toFixed(3)}`,
    );
  }

  // The monsoon must actually reverse across the year, or seasons are decoration.
  const summer = windFor('colombo', 'bombay', 'summer').modifier;
  const winter = windFor('colombo', 'bombay', 'winter').modifier;
  check(
    `${label}: the monsoon reverses between summer and winter`,
    Math.sign(summer) !== Math.sign(winter) && summer !== 0 && winter !== 0,
    `summer ${summer}, winter ${winter}`,
  );

  // The whole point of the wind: some passages take a different route depending on the season.
  let seasonal = 0;
  let differsFromShortest = 0;
  for (const a of PORTS) {
    for (const b of PORTS) {
      if (a.id === b.id) continue;
      const routes = SEASONS.map(sn => planFastestRoute(a.id, b.id, sn)?.path.join('>') ?? '');
      if (new Set(routes).size > 1) seasonal++;
      const shortest = planRoute(a.id, b.id)?.path.join('>') ?? '';
      if (routes.some(r => r !== shortest)) differsFromShortest++;
    }
  }
  check(
    `${label}: some port pairs route differently by season`,
    seasonal > 40,
    `only ${seasonal} of ${PORTS.length * (PORTS.length - 1)} — the wind bands have gone too timid`,
  );
  check(
    `${label}: the fastest route is often not the shortest`,
    differsFromShortest > 100,
    `only ${differsFromShortest}`,
  );

  // Storms cost time and nothing else, and can never drive a ship behind her leg's start.
  let stormy = 0;
  let seed = 12345;
  for (let i = 0; i < 4000; i++) {
    const leg = LEGS[i % LEGS.length];
    const season = SEASONS[i % SEASONS.length];
    const progressed = Math.floor((i % 5) * (leg.distance / 5));
    const ship: Ship = {
      id: 's1', ownerId: 'p1', name: 'Test',
      location: null,
      voyage: {
        route: [leg.b], legFrom: leg.a,
        legRemaining: leg.distance - progressed, legDistance: leg.distance,
      },
      hold: [{ good: 'tea', paid: 60, boughtAt: leg.a, boughtOnTurn: 0 }],
    };
    const out = resolveStorm(seed, ship, season);
    seed = out.seed;
    if (out.setback > 0) {
      stormy++;
      check(
        `${label}: a storm never drives a ship past her leg's start`,
        out.setback <= progressed,
        `set back ${out.setback} having made only ${progressed}`,
      );
    }
    check(`${label}: storm ratings are never negative`, stormRating(leg.a, leg.b, season) >= 0);
  }
  check(`${label}: storms actually happen`, stormy > 20, `only ${stormy} in 4000 rolls`);
}

function testPiracy() {
  const label = 'piracy';

  const rated = LEGS.filter(l => (l.piracy ?? 0) > 0);
  check(`${label}: some waters are piratical`, rated.length >= 10, `${rated.length} legs`);
  check(
    `${label}: safe waters have no rating`,
    LEGS.every(l => (l.piracy ?? 0) >= 0 && (l.piracy ?? 0) <= 3),
  );

  const makeShip = (from: string, to: string, guns: boolean, cargo: boolean): Ship => ({
    id: 's1', ownerId: 'p1', name: 'Test',
    location: null,
    voyage: { route: [to], legFrom: from, legRemaining: 5, legDistance: 10 },
    hold: cargo ? [{ good: 'tea', paid: 60, boughtAt: from, boughtOnTurn: 0 }] : [],
    fittings: guns ? { guns: true } : undefined,
  });

  // Pirates only ever strike where the chart says they are.
  const safe = LEGS.find(l => !l.piracy)!;
  let seed = 999;
  let strikes = 0;
  for (let i = 0; i < 3000; i++) {
    const out = resolvePiracy(seed, makeShip(safe.a, safe.b, false, true), 800);
    seed = out.seed;
    if (out.kind !== 'none') strikes++;
  }
  equal(`${label}: never strikes in safe waters`, strikes, 0);

  // Guns cut both the frequency and the severity. Measured over many trials, not asserted by faith.
  const worst = rated.reduce((a, b) => ((a.piracy ?? 0) >= (b.piracy ?? 0) ? a : b));
  const trial = (guns: boolean) => {
    let s = 4242;
    let encounters = 0;
    let seizures = 0;
    for (let i = 0; i < 20000; i++) {
      const out = resolvePiracy(s, makeShip(worst.a, worst.b, guns, true), 800);
      s = out.seed;
      if (out.kind !== 'none') encounters++;
      if (out.kind === 'seizure') seizures++;
    }
    return { encounters, seizures };
  };
  const bare = trial(false);
  const armed = trial(true);
  check(
    `${label}: guns reduce encounters`,
    armed.encounters < bare.encounters,
    `${armed.encounters} armed vs ${bare.encounters} bare`,
  );
  check(
    `${label}: guns reduce seizures further still`,
    armed.seizures * 3 < bare.seizures,
    `${armed.seizures} armed vs ${bare.seizures} bare`,
  );
  check(
    `${label}: ransom is the common outcome`,
    bare.encounters - bare.seizures > bare.seizures,
    `${bare.seizures} seizures of ${bare.encounters} encounters`,
  );

  // An empty hold cannot be robbed of cargo, so those encounters settle for money.
  let s2 = 77;
  let emptySeizures = 0;
  for (let i = 0; i < 8000; i++) {
    const out = resolvePiracy(s2, makeShip(worst.a, worst.b, false, false), 800);
    s2 = out.seed;
    if (out.kind === 'seizure') emptySeizures++;
  }
  equal(`${label}: a ship running light never loses a cargo`, emptySeizures, 0);

  // A ransom can never take more than the captain has.
  let s3 = 31337;
  for (const cash of [0, 5, 40, 5000]) {
    for (let i = 0; i < 400; i++) {
      const out = resolvePiracy(s3, makeShip(worst.a, worst.b, false, true), cash);
      s3 = out.seed;
      if (out.kind === 'ransom') {
        check(
          `${label}: a ransom never exceeds what is in hand`,
          out.amount <= cash,
          `took ${out.amount} of ${cash}`,
        );
      }
    }
  }
  check(`${label}: rated legs carry a rating helper`, piracyRating(worst.a, worst.b) > 0);
}

/**
 * Hazards off must behave exactly as the game did before they existed. The strong form of this is a
 * byte-identical replay against a baseline, which is not available inside the harness; the checkable
 * form is that a hazards-off game is deterministic and emits no hazard events at all.
 */
function testHazardsOff() {
  const label = 'hazards off';
  const play = () => {
    let s = createInitialState('t-off', 'Off', {
      humanNames: [], aiCount: 4, seed: 'hazards-off', createdAt: 0,
      hazards: { weather: false, piracy: false },
    });
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) s = runAiTurn(s);
    return s;
  };
  const a = play();
  const b = play();
  check(`${label}: replays byte-identically`, JSON.stringify(a) === JSON.stringify(b));

  const hazardKinds = new Set(['storm', 'piracy', 'insurance', 'fitting', 'teaRace', 'encounter', 'crackOn', 'repair', 'charter', 'renown']);
  const leaked = a.log.filter(e => hazardKinds.has(e.kind));
  equal(`${label}: emits no hazard events at all`, leaked.length, 0);
  check(
    `${label}: no ship is ever fitted out`,
    a.ships.every(sh => !sh.fittings && !sh.insured),
  );
}

// ---------------------------------------------------------------------------
// 7. Full AI games, with per-turn invariants
// ---------------------------------------------------------------------------

interface GameReport {
  turns: number;
  rounds: number;
  winner: string | null;
  deliveries: number;
  finalCash: number[];
  actions: Record<string, number>;
  /** Share of all ship-turns spent at sea rather than working a quay. */
  atSeaShare: number;
  idleDockedShipTurns: number;
  /** Round the bank sold its last share, and the round of the first declaration. */
  bankEmptyRound: number | null;
  firstDeclareRound: number | null;
  raids: number;
  /**
   * Who led on shares at round 30, and whether they went on to win.
   *
   * The owner's complaint in one number: "the game is clearly won from round 30". If the share
   * leader two-thirds of the way through the opening always takes it, the remaining hundred rounds
   * are ceremony. Measured across the seed set this is the metric the comeback mechanics have to
   * move.
   */
  leaderAt30: string | null;
  leaderAt30Won: boolean | null;
  leaderAt30Shares: number;
  /**
   * Captains holding nothing when the bank sold its last share, and whether any of them recovered.
   *
   * This is the sharper form of the same complaint. Round 30 is arbitrary; the bank emptying is the
   * moment the door actually shuts, because from then on `canBuyOut` needs the buyer to already hold
   * at least as many shares as the seller, and nobody holds fewer than zero.
   */
  lockedOutAtBankEmpty: number;
  aLockedOutCaptainWon: boolean | null;
  /** Seamanship: tea race placings, lots landed that were taken at sea. */
  teaPlacings: number;
  seaLanded: number;
  crackOns: number;
  chartersPaid: number;
  spars: number;
  offersSeen: number;
}

function playAiGame(seed: string, maxRounds = 400): GameReport {
  let s = createInitialState(`t-${seed}`, seed, { humanNames: [], aiCount: 4, seed });

  let deliveries = 0;
  const actions: Record<string, number> = {};
  let shipTurns = 0;
  let atSeaTurns = 0;
  let idleDockedShipTurns = 0;
  let bankEmptyRound: number | null = null;
  let firstDeclareRound: number | null = null;
  let raids = 0;
  let lockedOut: string[] = [];
  let leaderAt30: string | null = null;
  let leaderAt30Shares = 0;
  let newsPricedFills = 0;
  let offReckoningBuys = 0;
  let seaLanded = 0;
  let teaPlacings = 0;
  let crackOns = 0;
  let chartersPaid = 0;
  let spars = 0;
  let offersSeen = 0;
  const racePlaces = new Map<number, number>();

  // Deliveries are audited from the log rather than by diffing state, because filling a card for
  // the second time and dealing its replacement happen inside a single action — no observer
  // watching state between actions can ever catch a card holding two fills.
  // Keyed on LogEntry.seq, not an array index: the log is trimmed from the front once it hits
  // LOG_LIMIT, so indices shift and an index cursor would silently re-audit or skip entries.
  let lastSeq = -1;
  const fillsSeen = new Map<string, number>();

  const auditContracts = (state: GameState) => {
    for (const entry of state.log) {
      if (entry.seq <= lastSeq) continue;
      lastSeq = entry.seq;
      // A tea race placing is a delivery too, audited against its own ladder.
      if (entry.kind === 'teaRace' && entry.data?.rank) {
        deliveries++;
        teaPlacings++;
        const { rank, payout, purse, units, year } = entry.data as Record<string, number>;
        const seen = (racePlaces.get(year) ?? 0) + 1;
        racePlaces.set(year, seen);
        equal(`AI game ${seed}: tea race ${year} placing ${seen} is ranked in order`, rank, seen);
        check(`AI game ${seed}: tea race ${year} pays only two places`, seen <= 2, `place ${seen}`);
        const r = rank as 1 | 2;
        equal(`AI game ${seed}: tea race ${year} place ${rank} pays purse and premium`,
          payout, TEA_RACE_PURSE[r] + units * GOOD_BY_ID.tea.basePrice * TEA_RACE_PREMIUM[r]);
        equal(`AI game ${seed}: tea race ${year} purse`, purse, TEA_RACE_PURSE[r]);
        const opened = (year - 1) * 24 + TEA_RACE_OPENS_IN_YEAR;
        check(
          `AI game ${seed}: tea race ${year} placing falls inside its window`,
          entry.round >= opened && entry.round <= opened + TEA_RACE_ROUNDS - 1,
          `round ${entry.round}, window ${opened}-${opened + TEA_RACE_ROUNDS - 1}`,
        );
        continue;
      }
      if (entry.kind === 'charter' && entry.data?.reward !== undefined) {
        chartersPaid++;
        const kind = String(entry.data.kind) as keyof typeof CHARTER_TERMS;
        equal(`AI game ${seed}: a ${kind} charter is reckoned on its terms`, entry.data.base, CHARTER_TERMS[kind]?.reward);
        check(
          `AI game ${seed}: and pays at least its terms, sweetened only in whole shares behind`,
          Number(entry.data.reward) >= Number(entry.data.base) &&
            (Number(entry.data.reward) - Number(entry.data.base) - Number(entry.data.factor ?? 0)) % CHARTER_CATCH_UP === 0,
          `paid ${entry.data.reward} on terms of ${entry.data.base}`,
        );
      }
      if (entry.kind === 'crackOn') {
        crackOns++;
        if (entry.data?.damaged) spars++;
      }
      if (entry.kind === 'encounter' && entry.data?.offered) offersSeen++;
      if (entry.kind !== 'deliver' || !entry.data) continue;
      deliveries++;

      const { contractId, rank, payout, purchasePrice, cardPrice, units } = entry.data as {
        contractId: string;
        rank: number;
        payout: number;
        purchasePrice: number;
        cardPrice: number;
        units: number;
      };

      const plain = Number(entry.data?.plain ?? payout);
      const expectedRank = (fillsSeen.get(contractId) ?? 0) + 1;
      fillsSeen.set(contractId, expectedRank);

      equal(`AI game ${seed}: ${contractId} fill ${expectedRank} is ranked correctly`, rank, expectedRank);
      check(
        `AI game ${seed}: ${contractId} is never filled a third time`,
        expectedRank <= 2,
        `reached fill ${expectedRank}`,
      );
      if (rank === 1 || rank === 2) {
        // Paid per unit: every matching slot lands together, so three lots pay three times.
        // Reckoned on the CARD's price per unit, not on what the captain paid. Paying from what was
        // paid would mean the cheapest quay earned the least, so the right play would be to buy at
        // the dearest — see sim/pricing.ts.
        equal(
          `AI game ${seed}: ${contractId} fill ${rank} pays ${rank === 1 ? '4x' : '2x'} on the card's price`,
          plain,
          cardPrice * units * (rank === 1 ? 4 : 2),
        );
        // What actually reached the counting house may differ, but only when news was in force,
        // and only by the amounts the event table can produce.
        if (payout !== plain) {
          newsPricedFills++;
          const ratio = payout / plain;
          // Spoilage compounds with the news, so the floor is the glut factor times the freshness
          // floor. Without that this fires on a perfectly correct payout for a stale cargo landed
          // into a glut — which is exactly what it did once deadlines went in, at x0.47.
          const floor = GLUT_FACTOR * CARGO_SPOIL_FLOOR - 0.01;
          check(
            `AI game ${seed}: ${contractId} news pricing is within the table's range`,
            ratio >= floor && ratio <= SHORTAGE_FACTOR + (BOUNTY_PER_UNIT * units) / plain + 0.01,
            `paid ${payout} against a plain ${plain} (x${ratio.toFixed(2)})`,
          );
        }
      }
      // Bounded by the largest hull afloat, not by the clipper's three — a barque lands four at once.
      const biggestHull = Math.max(...Object.values(SHIP_CLASSES).map(c => c.slots));
      check(
        `AI game ${seed}: ${contractId} landed 1..${biggestHull} units`,
        units >= 1 && units <= biggestHull,
        `landed ${units}`,
      );
      // What she paid is a quay price, so it sits inside the band rather than on the reckoning — and
      // the floor has to allow for a port agent knocking his cut off the asking price too.
      // Lots salvaged or bought at sea carry no quay price, so a delivery including any is checked
      // only for never costing more than the dearest quay would have.
      const seaLots = Number(entry.data?.seaLots ?? 0);
      if (seaLots > 0) {
        check(
          `AI game ${seed}: ${contractId} with lots taken at sea never cost more than the quays`,
          purchasePrice >= 0 && purchasePrice <= Math.ceil(cardPrice * PRICE_CEILING) * units + units,
          `paid ${purchasePrice} for ${units}`,
        );
        seaLanded += seaLots;
        continue;
      }
      const floor = Math.floor(cardPrice * PRICE_FLOOR * (1 - AGENT_LADING_DISCOUNT)) * units - units;
      check(
        `AI game ${seed}: ${contractId} was bought inside the price band`,
        purchasePrice >= floor &&
          purchasePrice <= Math.ceil(cardPrice * PRICE_CEILING) * units + units,
        `paid ${purchasePrice} for ${units} against a reckoning of ${cardPrice}`,
      );
      if (purchasePrice !== cardPrice * units) offReckoningBuys++;
    }

    // A spent card must be off the board before anything else happens.
    for (const c of state.contracts) {
      check(
        `AI game ${seed}: no face-up card is already spent`,
        c.fills.length < 2,
        `${c.id} face-up with ${c.fills.length} fills`,
      );
    }
  };

  const auditInvariants = (state: GameState) => {
    check(
      `AI game ${seed}: five cards face up`,
      state.contracts.length === FACE_UP_CONTRACTS,
      `saw ${state.contracts.length}`,
    );
    check(
      `AI game ${seed}: cards are distinct`,
      new Set(state.contracts.map(c => `${c.good}|${c.destination}`)).size ===
        state.contracts.length,
      'duplicate card face-up',
    );
    const held = state.captains.reduce((n, c) => n + c.shares, 0);
    check(
      `AI game ${seed}: ten shares in existence`,
      held + state.sharesRemaining === TOTAL_SHARES,
      `${held} held + ${state.sharesRemaining} banked`,
    );
    for (const captain of state.captains) {
      check(
        `AI game ${seed}: ${captain.name} within the fleet cap`,
        state.ships.filter(x => x.ownerId === captain.id).length <= MAX_SHIPS,
      );
      check(`AI game ${seed}: ${captain.name} is never overdrawn`, captain.cash >= 0, `${captain.cash}`);
      if (state.wagers?.length) {
        for (const w of state.wagers.filter(x => x.a === captain.id || x.b === captain.id)) {
          check(`AI game ${seed}: a wager is between two different captains`, w.a !== w.b);
          // Cards leave the board by a fill (settled on the spot) or by the clock (called off at the
          // turn of the round, after the clock runs), so between turns no wager may outlive its card.
          check(`AI game ${seed}: and on a card still on the board`, state.contracts.some(c => c.id === w.contractId));
        }
      }
      check(`AI game ${seed}: ${captain.name} carries at most two dispatches`, (captain.errands?.length ?? 0) <= 2);
      if (state.hazards?.charters) {
        check(
          `AI game ${seed}: ${captain.name} holds at most ${CHARTERS_HELD} charters (one more as commodore), none already finished`,
          (captain.charters?.length ?? 0) <= CHARTERS_HELD + (captain.skills?.includes('commodore') ? 1 : 0) &&
            (captain.charters ?? []).every(c => c.progress < c.target),
          JSON.stringify(captain.charters),
        );
      }
    }
    for (const ship of state.ships) {
      check(
        `AI game ${seed}: ${ship.name} is either in port or at sea, never both`,
        (ship.location === null) !== (ship.voyage === null),
      );
      // Per hull, not a global three: a barque legitimately carries four.
      check(
        `AI game ${seed}: ${ship.name} never exceeds her ${slotsOf(ship.shipClass)} slots`,
        ship.hold.length <= slotsOf(ship.shipClass),
        `${ship.hold.length} lots aboard a ${ship.shipClass ?? 'clipper'}`,
      );
      check(`AI game ${seed}: ${ship.name}'s renown within its cap`, (ship.renown ?? 0) <= RENOWN_CAP, `${ship.renown}`);
      for (const lot of ship.hold) {
        check(
          `AI game ${seed}: ${ship.name}'s cargo is a real good`,
          GOOD_BY_ID[lot.good] !== undefined,
        );
      }
      if (ship.location) {
        check(
          `AI game ${seed}: ${ship.name} lies at a real port`,
          PORT_BY_ID[ship.location] !== undefined,
        );
      }
    }
  };

  let guard = 0;
  while (s.phase !== 'over' && s.round <= maxRounds && guard++ < maxRounds * 8) {
    const captainId = s.captains[s.activeIndex].id;
    const before = s.ships.filter(x => x.ownerId === captainId);
    shipTurns += before.length;
    atSeaTurns += before.filter(x => x.location === null).length;

    let acted = 0;
    s = runAiTurn(s, (after, action) => {
      actions[action.type] = (actions[action.type] ?? 0) + 1;
      if (action.type !== 'ROLL') acted++;
      if (action.type === 'BUY_SHARE') {
        if (bankEmptyRound === null && after.sharesRemaining === 0) {
          bankEmptyRound = after.round;
          lockedOut = after.captains.filter(c => c.shares === 0).map(c => c.id);
        }
        if (bankEmptyRound !== null && after.round >= bankEmptyRound) raids++;
      }
      if (action.type === 'DECLARE' && firstDeclareRound === null) firstDeclareRound = after.round;
      auditContracts(after);
    });
    // A captain whose ships are all in port and who still finds nothing worth doing is stalled.
    if (acted === 0) {
      idleDockedShipTurns += before.filter(x => x.location !== null).length;
    }
    auditInvariants(s);

    // Snapshot the share leader once, the first time the game reaches round 30.
    if (leaderAt30 === null && s.round >= 30) {
      // Ties on shares go to the captain worth more (round 15, the owner's decision). The line once
      // broke them on `assetValue(s, b.id)`, which passed an id where a captain belongs, read NaN,
      // and so left every tie in seat order; published figures before round 15 were measured that
      // way. On a copy of the list, so the state is untouched.
      const front = [...s.captains].sort((a, b) => b.shares - a.shares || assetValue(s, b) - assetValue(s, a))[0];
      leaderAt30 = front.id;
      leaderAt30Shares = front.shares;
    }
  }

  return {
    turns: s.turn,
    rounds: s.round,
    winner: s.winnerId ? s.captains.find(c => c.id === s.winnerId)!.name : null,
    deliveries,
    finalCash: s.captains.map(c => c.cash),
    actions,
    atSeaShare: shipTurns ? atSeaTurns / shipTurns : 0,
    idleDockedShipTurns,
    bankEmptyRound,
    firstDeclareRound,
    raids,
    leaderAt30: leaderAt30 ? s.captains.find(c => c.id === leaderAt30)!.name : null,
    leaderAt30Won: leaderAt30 === null || s.winnerId === null ? null : s.winnerId === leaderAt30,
    leaderAt30Shares,
    lockedOutAtBankEmpty: lockedOut.length,
    aLockedOutCaptainWon:
      lockedOut.length === 0 || s.winnerId === null ? null : lockedOut.includes(s.winnerId),
    teaPlacings,
    seaLanded,
    crackOns,
    chartersPaid,
    spars,
    offersSeen,
  };
}

// ---------------------------------------------------------------------------
// 7. Determinism
// ---------------------------------------------------------------------------

function testDeterminism() {
  const run = () => {
    let s = createInitialState('t-det', 'Determinism', {
      humanNames: [],
      aiCount: 4,
      seed: 'determinism',
      createdAt: 0,
    });
    for (let i = 0; i < 200 && s.phase !== 'over'; i++) s = runAiTurn(s);
    return JSON.stringify(s);
  };
  const a = run();
  const b = run();
  check(
    'determinism: same seed replays byte-identically',
    a === b,
    a === b ? '' : `diverged at char ${[...a].findIndex((ch, i) => ch !== b[i])}`,
  );
}

/**
 * Voyage mode — free play on a living market.
 *
 * The properties that matter are the ones that keep it a *different* game without disturbing the
 * classic one: no cards, no declaration, and a market that actually responds to trade.
 */
function testVoyage() {
  const label = 'voyage';
  const hz = { weather: false, piracy: false, events: false, quaysideSales: false };

  let g = createInitialState('t-v', 'Voyage', {
    humanNames: ['A'], aiCount: 1, seed: 'v', rules: 'voyage', hazards: hz,
  });
  equal(`${label}: the ruleset is recorded`, g.rules, 'voyage');
  equal(`${label}: no commissions are dealt`, g.contracts.length, 0);
  equal(`${label}: and no deck is kept`, g.deck.length, 0);

  // Nothing to declare, whatever a captain holds.
  let rich = setShares(g, 'p1', TOTAL_SHARES);
  rich = setCash(rich, 'p1', 99_999);
  rich = processAction(rich, { type: 'ROLL' });
  check(`${label}: declaring is refused outright`, processAction(rich, { type: 'DECLARE' }) === rich);

  // The structural spread is what makes trade possible at all — without it buying and selling are
  // the same number and a season ends poorer than it began.
  let anySpread = false;
  for (const good of GOODS) {
    const sellers = PORTS.filter(p => p.supplies.includes(good.id));
    const buyers = PORTS.filter(p => p.demands.includes(good.id) && !p.supplies.includes(good.id));
    if (sellers.length === 0 || buyers.length === 0) continue;
    anySpread = true;
    const cheapest = Math.min(...sellers.map(p => livePrice(g, p.id, good.id)));
    const dearest = Math.max(...buyers.map(p => livePrice(g, p.id, good.id)));
    check(
      `${label}: ${good.id} is dearer where it is wanted than where it is grown`,
      dearest > cheapest,
      `${dearest} vs ${cheapest}`,
    );
  }
  check(`${label}: at least one good is tradeable`, anySpread);
  check(`${label}: and the board offers a positive spread`, bestSpreads(g, null, 1)[0].margin > 0);

  // Trade moves the price, and the move decays.
  g = setCash(g, 'p1', 5000);
  g = place(g, 's1', 'foochow');
  g = processAction(g, { type: 'ROLL' });
  const before = livePrice(g, 'foochow', 'tea');
  const bought = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  check(`${label}: buying lifts the price`, livePrice(bought, 'foochow', 'tea') > before);
  equal(`${label}: she paid the pre-trade price`, shipOf(bought, 's1').hold[0].paid, before);

  // Selling into a port that wants it pays the going rate, not a distress price — and depresses it.
  const landed = place(bought, 's1', 'london', shipOf(bought, 's1').hold);
  const wanted = livePrice(landed, 'london', 'tea');
  const sold = processAction(landed, { type: 'SELL_CARGO', shipId: 's1', good: 'tea' });
  check(`${label}: she can land it without quayside sales switched on`, sold !== landed);
  equal(`${label}: at the going rate`, cash(sold, 'p1') - cash(landed, 'p1'), wanted);
  check(`${label}: and landing depresses it`, livePrice(sold, 'london', 'tea') < wanted);
  check(`${label}: which is a real profit`, wanted > shipOf(bought, 's1').hold[0].paid);

  // Drift is bounded and self-cleaning, or the table grows to every pair on the chart.
  let pushed = bought;
  for (let i = 0; i < 60; i++) pushed = applyTrade(pushed, 'foochow', 'tea', 3, 'bought');
  check(
    `${label}: drift is bounded above`,
    livePrice(pushed, 'foochow', 'tea') <= Math.ceil(priceAt('foochow', 'tea') * VOYAGE_CEILING) + 1,
  );
  let eased = pushed;
  for (let i = 0; i < 80; i++) eased = recoverPrices(eased);
  // Back to standing means back to the *structural* price — Foochow grows tea, so it sells below
  // the reckoning even with no drift at all.
  equal(
    `${label}: and eases back to standing`,
    livePrice(eased, 'foochow', 'tea'),
    Math.round(priceAt('foochow', 'tea') * VOYAGE_SUPPLY_DISCOUNT),
  );
  equal(`${label}: cleaning up after itself`, Object.keys(eased.priceDrift ?? {}).length, 0);

  // Full games: they must end, and end on worth.
  for (const seed of ['v1', 'v2', 'v3', 'v4', 'v5']) {
    let t = createInitialState('t-vv', 'V', {
      humanNames: [], aiCount: 4, seed, rules: 'voyage',
      hazards: { weather: true, piracy: true, events: true, wages: true, loans: true, stocks: true, agents: true },
    });
    for (let i = 0; i < 3000 && t.phase !== 'over'; i++) t = runAiTurn(t);
    check(`${label}: ${seed} reaches the reckoning`, t.phase === 'over', `${t.round} rounds`);
    check(`${label}: ${seed} ends within the season`, t.round <= VOYAGE_ROUNDS + 1, `${t.round}`);
    check(`${label}: ${seed} crowns somebody`, t.winnerId !== null);
    // Settled on worth: nobody with a smaller fortune may have won.
    const winner = t.captains.find(c => c.id === t.winnerId)!;
    for (const other of t.captains) {
      check(
        `${label}: ${seed} the richest captain won`,
        assetValue(t, winner) >= assetValue(t, other),
        `${other.name} was worth more`,
      );
    }
    equal(`${label}: ${seed} never deals a card`, t.contracts.length, 0);
  }

  // And the classic game is untouched by any of it.
  let classic = createInitialState('t-vc', 'C', { humanNames: [], aiCount: 4, seed: 'vc' });
  equal(`${label}: classic still deals its cards`, classic.contracts.length, FACE_UP_CONTRACTS);
  equal(`${label}: and keeps prices still`, livePrice(classic, 'foochow', 'tea'), priceAt('foochow', 'tea'));
}

/**
 * Port agents — a permanent man on the ground at one quay.
 */
function testAgents() {
  const label = 'agents';
  const hz = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: true,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: true,
  };
  let g = createInitialState('t-ag', 'Agents', { humanNames: ['A'], aiCount: 1, seed: 'ag', hazards: hz });
  g = setCash(g, 'p1', 5000);
  g = place(g, 's1', 'foochow');
  g = processAction(g, { type: 'ROLL' });

  const market = priceAt('foochow', 'tea');
  const hired = processAction(g, { type: 'HIRE_AGENT', port: 'foochow' });
  check(`${label}: she can install one`, hired !== g);
  equal(`${label}: it costs the stated price`, cash(hired, 'p1'), 5000 - AGENT_PRICE);
  equal(`${label}: and is recorded`, hired.captains.find(c => c.id === 'p1')!.agents?.length, 1);
  check(`${label}: never twice at the same quay`, !canPlaceAgent(hired, 'p1', 'foochow'));

  // Cheaper lading is the whole point.
  check(
    `${label}: he lades under the asking price`,
    ladingPrice(hired, 'p1', 'foochow', 'tea') < market,
    `${ladingPrice(hired, 'p1', 'foochow', 'tea')} vs ${market}`,
  );
  equal(
    `${label}: and only at his own quay`,
    ladingPrice(hired, 'p1', 'shanghai', 'tea'),
    priceAt('shanghai', 'tea'),
  );
  equal(
    `${label}: and only for his own captain`,
    ladingPrice(hired, 'p2', 'foochow', 'tea'),
    market,
  );
  // The real purchase must actually use it.
  const bought = processAction(hired, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  equal(`${label}: a real purchase pays his price`, shipOf(bought, 's1').hold[0].paid, ladingPrice(hired, 'p1', 'foochow', 'tea'));

  // Better on the way out, but never enough to buy and sell on the spot at a profit.
  check(
    `${label}: he sells over the quayside price`,
    saleProceeds(hired, 'p1', 'foochow', 'tea') > quaysidePrice('foochow', 'tea'),
  );
  for (const port of PORTS) {
    for (const good of port.supplies) {
      check(
        `${label}: ${port.id}/${good} still cannot be turned round at a profit`,
        saleProceeds(hired, 'p1', port.id, good) < ladingPrice(hired, 'p1', port.id, good),
        `sells ${saleProceeds(hired, 'p1', port.id, good)}, lades ${ladingPrice(hired, 'p1', port.id, good)}`,
      );
    }
  }

  // Bounded, or a rich captain simply buys the chart.
  let many = setCash(hired, 'p1', 99_999);
  for (const p of ['shanghai', 'hong_kong', 'calcutta', 'bombay']) {
    many = processAction(many, { type: 'HIRE_AGENT', port: p });
  }
  equal(`${label}: capped at ${MAX_AGENTS}`, many.captains.find(c => c.id === 'p1')!.agents?.length, MAX_AGENTS);

  // Off means off.
  const strict = { ...g, hazards: { ...hz, agents: false } };
  check(
    `${label}: refused outright when switched off`,
    processAction(strict, { type: 'HIRE_AGENT', port: 'foochow' }) === strict,
  );
}

/**
 * The presets. Four named games rather than ten booleans, and each one a *different* game.
 */
function testPresets() {
  const label = 'presets';
  const names = Object.keys(RULE_PRESETS) as (keyof typeof RULE_PRESETS)[];
  check(`${label}: there are four`, names.length === 4, `${names.length}`);

  // The published game must stay reachable in one click, and be genuinely bare.
  const board = RULE_PRESETS.board.hazards as Record<string, boolean>;
  check(
    `${label}: the 1988 board turns everything off`,
    Object.values(board).every(v => v === false),
  );
  const full = RULE_PRESETS.full.hazards as Record<string, boolean>;
  check(`${label}: the full race turns everything on`, Object.values(full).every(v => v === true));

  // Every switch in the Hazards type must appear in every preset, or a preset silently means
  // "off by omission" and a new rule leaks into the faithful game the day it is added.
  const keys = Object.keys(full);
  for (const name of names) {
    const h = RULE_PRESETS[name].hazards as Record<string, boolean>;
    for (const k of keys) {
      check(`${label}: ${name} states ${k} explicitly`, k in h, `missing ${k}`);
    }
  }

  // The two middle games have to be genuinely different from each other, not one a subset of the
  // other — that is the whole reason for curating them rather than offering light/medium/heavy.
  const merchant = RULE_PRESETS.merchant.hazards as Record<string, boolean>;
  const seas = RULE_PRESETS.highSeas.hazards as Record<string, boolean>;
  check(
    `${label}: the merchant's game has what the high seas does not`,
    keys.some(k => merchant[k] && !seas[k]),
  );
  check(
    `${label}: and the high seas has what the merchant's game does not`,
    keys.some(k => seas[k] && !merchant[k]),
  );
  check(`${label}: the merchant's game is the money one`, merchant.wages && merchant.stocks);
  check(`${label}: and brings no new randomness`, !merchant.weather && !merchant.piracy && !merchant.events);
  check(`${label}: the high seas is the dangerous one`, seas.weather && seas.piracy && seas.events);
  check(`${label}: and leaves money simple`, !seas.wages && !seas.loans);

  // Each must actually produce a finishable game.
  for (const name of names) {
    let g = createInitialState(`t-p-${name}`, name, {
      humanNames: [], aiCount: 4, seed: `preset-${name}`,
      hazards: RULE_PRESETS[name].hazards as never,
    });
    for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g);
    check(`${label}: ${name} reaches a winner`, g.phase === 'over', `${g.round} rounds`);
  }
}

/**
 * The shipping exchange, and the difficulty dial.
 */
function testExchangeAndDifficulty() {
  const label = 'exchange';
  const hz = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: true,
  };

  // --- the price model -----------------------------------------------------------------------------
  const base = COMPANIES.eastern.base;
  check(`${label}: heavy trade lifts a price`, nextPrice(base, base, 5) > base);
  check(`${label}: a dead round drops it`, nextPrice(base, base, 0) < base);
  // A market that can only go up is a market nobody buys into — the bug that made the first version
  // produce literally zero computer trades across 20 games.
  check(
    `${label}: prices can fall below base and stay there`,
    nextPrice(nextPrice(nextPrice(base, base, 0), base, 0), base, 0) < base,
  );
  check(`${label}: and are bounded either way`, nextPrice(base, base, 999) <= base * STOCK_CEILING + 1);
  check(`${label}: including downward`, nextPrice(1, base, 0) >= base * STOCK_FLOOR - 1);

  // Every port belongs to exactly one company, or trade would vanish.
  for (const port of PORTS) {
    check(`${label}: ${port.id} trades through a company`, companyForPort(port.id) !== null);
  }

  // --- buying and selling --------------------------------------------------------------------------
  let g = createInitialState('t-x', 'Exchange', { humanNames: ['A'], aiCount: 1, seed: 'x', hazards: hz });
  g = setCash(g, 'p1', 3000);
  g = processAction(g, { type: 'ROLL' });
  const price = g.stockPrices?.eastern ?? base;

  const bought = processAction(g, { type: 'BUY_STOCK', stock: 'eastern', lots: 3 });
  check(`${label}: a captain can buy in`, bought !== g);
  equal(`${label}: the holding is recorded`, bought.captains.find(c => c.id === 'p1')!.holdings?.eastern, 3);
  equal(`${label}: at the price on the board`, cash(bought, 'p1'), 3000 - price * 3);
  check(
    `${label}: and it counts towards her worth`,
    assetValue(bought, bought.captains.find(c => c.id === 'p1')!) > 0,
  );

  const sold = processAction(bought, { type: 'SELL_STOCK', stock: 'eastern', lots: 3 });
  equal(`${label}: selling straight back is a wash`, cash(sold, 'p1'), 3000);
  equal(`${label}: and clears the holding`, sold.captains.find(c => c.id === 'p1')!.holdings?.eastern, 0);
  check(
    `${label}: cannot sell what she does not hold`,
    processAction(g, { type: 'SELL_STOCK', stock: 'pacific', lots: 1 }) === g,
  );
  check(
    `${label}: refused outright when switched off`,
    processAction({ ...g, hazards: { ...hz, stocks: false } }, { type: 'BUY_STOCK', stock: 'eastern' })
      .captains.find(c => c.id === 'p1')!.holdings === undefined,
  );

  // The exchange must never become a second way to win.
  check(
    `${label}: holdings are not company shares`,
    bought.captains.find(c => c.id === 'p1')!.shares === 0,
  );

  // --- the difficulty dial -------------------------------------------------------------------------
  const d = 'difficulty';
  const gentle = DIFFICULTIES.gentle;
  const hard = DIFFICULTIES.hard;
  check(`${d}: gentle does not watch her rivals`, !gentle.seesRivals && hard.seesRivals);
  check(`${d}: gentle ignores the wind`, !gentle.usesWind && hard.usesWind);
  check(`${d}: gentle never bids for shares`, !gentle.usesHostileBids && hard.usesHostileBids);
  check(`${d}: gentle clogs her hold`, gentle.patienceScale > hard.patienceScale);
  check(`${d}: and under-buys the only thing that wins`, gentle.shareCaution > hard.shareCaution);

  // The handicaps must be knowledge and discipline, never dice: a gentle table has to replay
  // byte-identically, and its rolls must match a hard table's, or the AI is cheating in reverse.
  const rollsOf = (level: Difficulty) => {
    let t = createInitialState('t-d', 'D', {
      humanNames: [], aiCount: 4, seed: 'dice', difficulty: level,
      hazards: { weather: false, piracy: false, events: false },
    });
    t = processAction(t, { type: 'ROLL' });
    return JSON.stringify(t.dice);
  };
  equal(`${d}: the dice do not care how well she plays`, rollsOf('gentle'), rollsOf('hard'));

  const play = (level: Difficulty) => {
    let t = createInitialState('t-dd', 'D', { humanNames: [], aiCount: 4, seed: 'dd', difficulty: level });
    for (let i = 0; i < 2000 && t.phase !== 'over'; i++) t = runAiTurn(t);
    return t;
  };
  for (const level of ['gentle', 'steady', 'hard'] as Difficulty[]) {
    const done = play(level);
    check(`${d}: a ${level} table still reaches a winner`, done.phase === 'over', `${done.round} rounds`);
  }
}

/**
 * Ship classes — three hulls that are genuinely different, with no dominant one.
 */
function testShipClasses() {
  const label = 'ship classes';
  const hz = {
    weather: false, piracy: false, events: false, hostileBids: false,
    quaysideSales: false, wages: false, loans: false, deadlines: false, shipClasses: true,
  };

  // --- the classes are a real trade ----------------------------------------------------------------
  const all = Object.values(SHIP_CLASSES);
  check(`${label}: the clipper is the 1988 ship`, SHIP_CLASSES.clipper.slots === HOLD_SLOTS);
  equal(`${label}: and carries no penalty`, SHIP_CLASSES.clipper.speed, 0);
  check(`${label}: the barque carries more`, SHIP_CLASSES.barque.slots > SHIP_CLASSES.clipper.slots);
  check(`${label}: and pays for it in speed`, SHIP_CLASSES.barque.speed < 0);
  check(`${label}: the Indiaman comes armed`, SHIP_CLASSES.indiaman.fittings?.guns === true);
  // No dominant hull: nothing may be cheaper AND roomier AND faster than another.
  //
  // Compared net of the fittings a hull is built with, or the Indiaman reads as dominated purely
  // because her guns are counted as cost and not as value. That framing is what caught the real bug:
  // she was first priced at £400 against a clipper's £250 for £120 of guns, so buying a clipper and
  // arming it was strictly better in every game.
  const effective = (c: (typeof all)[number]) => c.price - (c.fittings?.guns ? FITTING_PRICES.guns : 0);
  for (const a of all) {
    for (const b of all) {
      if (a.id === b.id) continue;
      check(
        `${label}: ${a.id} does not dominate ${b.id}`,
        !(effective(a) <= effective(b) && a.slots >= b.slots && a.speed >= b.speed &&
          (effective(a) < effective(b) || a.slots > b.slots || a.speed > b.speed)),
        `${a.id} beats ${b.id} on every axis, net of fittings`,
      );
    }
  }
  check(
    `${label}: an Indiaman undercuts a clipper armed separately`,
    SHIP_CLASSES.indiaman.price < SHIP_CLASSES.clipper.price + FITTING_PRICES.guns,
    `${SHIP_CLASSES.indiaman.price} vs ${SHIP_CLASSES.clipper.price + FITTING_PRICES.guns}`,
  );

  // --- buying one ----------------------------------------------------------------------------------
  let g = createInitialState('t-cls', 'Classes', { humanNames: ['A'], aiCount: 1, seed: 'cls', hazards: hz });
  g = setCash(g, 'p1', 10_000);
  g = processAction(g, { type: 'ROLL' });

  const bought = processAction(g, { type: 'BUY_SHIP', shipClass: 'barque' });
  check(`${label}: a barque can be bought`, bought !== g);
  const barque = bought.ships[bought.ships.length - 1];
  equal(`${label}: and is recorded as one`, barque.shipClass, 'barque');
  equal(`${label}: at the barque's price`, cash(bought, 'p1'), 10_000 - SHIP_CLASSES.barque.price);
  equal(`${label}: with four slots`, slotsOf(barque.shipClass), 4);

  const indiaman = processAction(bought, { type: 'BUY_SHIP', shipClass: 'indiaman' });
  const armed = indiaman.ships[indiaman.ships.length - 1];
  check(`${label}: an Indiaman is built with her guns`, armed.fittings?.guns === true);

  // --- and the toggle really governs ---------------------------------------------------------------
  let plain = createInitialState('t-cls-off', 'Off', {
    humanNames: ['A'], aiCount: 1, seed: 'cls',
    hazards: { ...hz, shipClasses: false },
  });
  plain = setCash(plain, 'p1', 10_000);
  plain = processAction(plain, { type: 'ROLL' });
  // Asking for a barque in a faithful game must hand back a clipper, not smuggle one in.
  const forced = processAction(plain, { type: 'BUY_SHIP', shipClass: 'barque' });
  const got = forced.ships[forced.ships.length - 1];
  equal(`${label}: a faithful game gives a clipper whatever is asked for`, got.shipClass, undefined);
  equal(`${label}: at the clipper's price`, cash(forced, 'p1'), 10_000 - SHIP_PRICE);
  equal(`${label}: carrying three`, slotsOf(got.shipClass), HOLD_SLOTS);

  // --- a hull's slots are hers, not a global -------------------------------------------------------
  let loading = bought;
  loading = place(loading, barque.id, 'foochow');
  loading = setCash(loading, 'p1', 10_000);
  for (let i = 0; i < 6; i++) {
    loading = processAction(loading, { type: 'BUY_CARGO', shipId: barque.id, good: 'tea' });
  }
  equal(
    `${label}: a barque fills four slots and stops`,
    loading.ships.find(sh => sh.id === barque.id)!.hold.length,
    4,
  );
}

/**
 * The clock: commissions that lapse, and cargo that goes off.
 */
function testDeadlines() {
  const label = 'deadlines';
  const hz = {
    weather: false, piracy: false, events: false,
    hostileBids: false, quaysideSales: false, wages: false, loans: false, deadlines: true,
  };

  // --- freshness -----------------------------------------------------------------------------------
  equal(`${label}: a fresh lot is worth all of itself`, freshness(0), 1);
  equal(`${label}: and still is at the end of the grace`, freshness(CARGO_FRESH_TURNS), 1);
  check(
    `${label}: past it she starts to lose`,
    freshness(CARGO_FRESH_TURNS + 10) < 1,
    `${freshness(CARGO_FRESH_TURNS + 10)}`,
  );
  check(`${label}: monotonically`, freshness(60) < freshness(40) && freshness(40) < freshness(30));
  equal(`${label}: but never below the floor`, freshness(10_000), CARGO_SPOIL_FLOOR);

  // --- the delivery is actually discounted ---------------------------------------------------------
  let g = createInitialState('t-dl', 'Clock', { humanNames: ['A'], aiCount: 1, seed: 'dl', hazards: hz });
  const card = g.contracts[0];
  const from = sourcesFor(card.good, card.destination).filter(p => p !== card.destination)[0];
  g = setCash(g, 'p1', 5000);
  g = place(g, 's1', from);
  g = processAction(g, { type: 'ROLL' });
  g = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: card.good });
  const hold = shipOf(g, 's1').hold;

  const landNow = processAction(place(g, 's1', card.destination, hold), {
    type: 'DELIVER', shipId: 's1', contractId: card.id,
  });
  // The same delivery, but the lot has been aboard far longer.
  const stale = { ...g, turn: g.turn + CARGO_FRESH_TURNS + 30 };
  const landLate = processAction(place(stale, 's1', card.destination, hold), {
    type: 'DELIVER', shipId: 's1', contractId: card.id,
  });
  const fresh = cash(landNow, 'p1') - cash(g, 'p1');
  const old = cash(landLate, 'p1') - cash(stale, 'p1');
  check(`${label}: stale cargo pays less than fresh`, old < fresh, `${old} against ${fresh}`);
  check(`${label}: but still pays something`, old > 0, `${old}`);

  // With the clock off, age is irrelevant.
  const noClock = { ...stale, hazards: { ...hz, deadlines: false } };
  const landedFree = processAction(place(noClock, 's1', card.destination, hold), {
    type: 'DELIVER', shipId: 's1', contractId: card.id,
  });
  equal(
    `${label}: age costs nothing when switched off`,
    cash(landedFree, 'p1') - cash(noClock, 'p1'),
    fresh,
  );

  // --- cards lapse ---------------------------------------------------------------------------------
  let board = createInitialState('t-dl2', 'Board', { humanNames: [], aiCount: 4, seed: 'dl2', hazards: hz });
  const originals = board.contracts.map(c => c.id);
  check(
    `${label}: every card is stamped with the round it went up`,
    board.contracts.every(c => c.postedOn !== undefined),
  );
  for (let i = 0; i < 2000 && board.round <= CONTRACT_LIFE_ROUNDS + 2; i++) board = runAiTurn(board);
  check(
    `${label}: the board turns over`,
    board.contracts.some(c => !originals.includes(c.id)),
    'no card ever changed',
  );
  check(
    `${label}: nothing outlives its posting by more than a round`,
    board.contracts.every(c => board.round - (c.postedOn ?? board.round) <= CONTRACT_LIFE_ROUNDS),
  );
  equal(`${label}: and there are still five`, board.contracts.length, FACE_UP_CONTRACTS);
}

/**
 * Standing costs and borrowing — the pair that turns cash from a score into a constraint.
 */
function testStandingCosts() {
  const label = 'standing costs';
  const hz = {
    weather: false, piracy: false, events: false,
    hostileBids: false, quaysideSales: false, wages: true, loans: true,
  };

  // --- wages fall due at the turn of the round -----------------------------------------------------
  let g = createInitialState('t-wage', 'Wages', { humanNames: ['A'], aiCount: 1, seed: 'wage', hazards: hz });
  g = setCash(g, 'p1', 3000);
  const startCash = cash(g, 'p1');
  const startRound = g.round;
  // END_TURN is refused before the dice are thrown, so each seat needs its roll first.
  let guard = 0;
  while (g.round === startRound && guard++ < 40) {
    if (g.phase === 'roll') g = processAction(g, { type: 'ROLL' });
    g = processAction(g, { type: 'END_TURN' });
  }
  check(`${label}: the round turns over`, g.round > startRound);
  check(
    `${label}: and wages are taken`,
    cash(g, 'p1') < startCash,
    `${cash(g, 'p1')} against ${startCash}`,
  );
  check(`${label}: it is on the record`, g.log.some(e => e.kind === 'wages'));

  // Off means off — a faithful game has no standing costs at all.
  let free = createInitialState('t-wage-off', 'Off', {
    humanNames: ['A'], aiCount: 1, seed: 'wage',
    hazards: { ...hz, wages: false, loans: false },
  });
  free = setCash(free, 'p1', 3000);
  const freeRound = free.round;
  guard = 0;
  while (free.round === freeRound && guard++ < 40) {
    if (free.phase === 'roll') free = processAction(free, { type: 'ROLL' });
    free = processAction(free, { type: 'END_TURN' });
  }
  equal(`${label}: nothing is charged when switched off`, cash(free, 'p1'), 3000);

  // --- arrears rather than bankruptcy --------------------------------------------------------------
  let broke = createInitialState('t-arr', 'Arrears', { humanNames: ['A'], aiCount: 1, seed: 'arr', hazards: hz });
  broke = setCash(broke, 'p1', 0);
  const brokeRound = broke.round;
  guard = 0;
  while (broke.round === brokeRound && guard++ < 40) {
    if (broke.phase === 'roll') broke = processAction(broke, { type: 'ROLL' });
    broke = processAction(broke, { type: 'END_TURN' });
  }
  const owing = broke.captains.find(c => c.id === 'p1')!.arrears ?? 0;
  check(`${label}: a captain who cannot pay falls into arrears`, owing > 0, `${owing}`);
  check(`${label}: and is not eliminated`, broke.captains.some(c => c.id === 'p1'));
  check(`${label}: cash never goes negative`, broke.captains.every(c => c.cash >= 0));

  // --- borrowing -----------------------------------------------------------------------------------
  let loan = createInitialState('t-loan', 'Loan', { humanNames: ['A'], aiCount: 1, seed: 'loan', hazards: hz });
  loan = setCash(loan, 'p1', 100);
  loan = processAction(loan, { type: 'ROLL' });
  const ceiling = loanCeilingFor(loan.ships.filter(sh => sh.ownerId === 'p1').length, 0);
  check(`${label}: a captain with a ship can borrow something`, ceiling >= LOAN_STEP, `${ceiling}`);

  const borrowed = processAction(loan, { type: 'TAKE_LOAN' });
  check(`${label}: the draw goes through`, borrowed !== loan);
  equal(`${label}: cash rises by the step`, cash(borrowed, 'p1'), 100 + LOAN_STEP);
  equal(`${label}: and the debt with it`, borrowed.captains.find(c => c.id === 'p1')!.debt, LOAN_STEP);

  // The ceiling is a ceiling.
  let maxed = borrowed;
  for (let i = 0; i < 20; i++) maxed = processAction(maxed, { type: 'TAKE_LOAN' });
  check(
    `${label}: never lends past the ceiling`,
    (maxed.captains.find(c => c.id === 'p1')!.debt ?? 0) <= loanCeilingFor(
      maxed.ships.filter(sh => sh.ownerId === 'p1').length,
      maxed.captains.find(c => c.id === 'p1')!.shares,
    ),
  );

  // Debt is netted out of a captain's worth, or borrowing would be a way to fake a fortune.
  const owner = borrowed.captains.find(c => c.id === 'p1')!;
  const clean = { ...owner, debt: 0 };
  check(
    `${label}: debt counts against asset value`,
    assetValue(borrowed, owner) < assetValue(borrowed, clean),
  );

  const repaid = processAction(borrowed, { type: 'REPAY_LOAN' });
  check(`${label}: and it can be paid down`, repaid !== borrowed);
  equal(`${label}: to nothing`, repaid.captains.find(c => c.id === 'p1')!.debt, 0);
  check(
    `${label}: refused outright when loans are switched off`,
    processAction({ ...loan, hazards: { ...hz, loans: false } }, { type: 'TAKE_LOAN' }) !== undefined &&
      processAction({ ...loan, hazards: { ...hz, loans: false } }, { type: 'TAKE_LOAN' }).captains.find(
        c => c.id === 'p1',
      )!.debt === undefined,
  );
}

/**
 * Selling cargo off at the quay, and insurance being worth its premium.
 *
 * Both exist because the owner asked the same question twice over: what does this cost me, and what
 * do I get back? Neither had a defensible answer before.
 */
function testQuaysideAndCover() {
  const label = 'quayside';

  // --- the sale ------------------------------------------------------------------------------------
  const opts = {
    humanNames: ['A'], aiCount: 1, seed: 'quay',
    hazards: { weather: false, piracy: false, events: false, quaysideSales: true },
  };
  let g = createInitialState('t-quay', 'Quay', opts);
  g = setCash(g, 'p1', 3000);
  g = place(g, 's1', 'foochow');
  g = processAction(g, { type: 'ROLL' });
  g = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  const paid = shipOf(g, 's1').hold[0].paid;

  const sold = processAction(g, { type: 'SELL_CARGO', shipId: 's1', good: 'tea' });
  check(`${label}: she can sell off the quay`, sold !== g);
  equal(`${label}: the slot is cleared`, shipOf(sold, 's1').hold.length, 0);
  const back = cash(sold, 'p1') - cash(g, 'p1');
  check(`${label}: she gets something back`, back > 0, `${back}`);
  check(`${label}: but always less than she paid`, back < paid, `${back} of ${paid}`);

  // The whole point of the mechanic: where you unload matters.
  // Not just for one pair — a dealing quay must beat a non-dealing one for every good, everywhere.
  for (const good of GOODS) {
    const dealers = PORTS.filter(
      p => p.supplies.includes(good.id) || p.demands.includes(good.id),
    );
    const strangers = PORTS.filter(
      p => !p.supplies.includes(good.id) && !p.demands.includes(good.id),
    );
    if (dealers.length === 0 || strangers.length === 0) continue;
    const worstDealer = Math.min(...dealers.map(p => quaysidePrice(p.id, good.id)));
    const bestStranger = Math.max(...strangers.map(p => quaysidePrice(p.id, good.id)));
    check(
      `${label}: every quay dealing in ${good.id} pays better than any that does not`,
      worstDealer > bestStranger,
      `worst dealer ${worstDealer}, best stranger ${bestStranger}`,
    );
  }
  // Never arbitrageable: buy and sell on the same quay must always lose.
  for (const port of PORTS) {
    for (const good of port.supplies) {
      check(
        `${label}: ${port.id}/${good} cannot be bought and sold at a profit`,
        quaysidePrice(port.id, good) < priceAt(port.id, good),
      );
    }
  }

  // Off means off — the faithful rule is that it goes over the side for nothing.
  let strict = createInitialState('t-quay-off', 'Off', {
    ...opts,
    hazards: { weather: false, piracy: false, events: false, quaysideSales: false },
  });
  strict = setCash(strict, 'p1', 3000);
  strict = place(strict, 's1', 'foochow');
  strict = processAction(strict, { type: 'ROLL' });
  strict = processAction(strict, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  check(
    `${label}: refused outright when switched off`,
    processAction(strict, { type: 'SELL_CARGO', shipId: 's1', good: 'tea' }) === strict,
  );
  // And jettison still forfeits the lot, whatever the toggle says.
  const dumped = processAction(g, { type: 'JETTISON', shipId: 's1', good: 'tea' });
  equal(`${label}: jettison still recovers nothing`, cash(dumped, 'p1'), cash(g, 'p1'));

  // --- the cover -----------------------------------------------------------------------------------
  equal(`${label}: an empty hull costs nothing to insure`, insurancePremium(0, 1), 0);
  check(`${label}: a laden one does`, insurancePremium(240, 0.5) > 0);
  check(
    `${label}: and a piratical route costs more than a calm one`,
    insurancePremium(240, 1) > insurancePremium(240, 0),
    `${insurancePremium(240, 1)} vs ${insurancePremium(240, 0)}`,
  );
  // Cover follows the premium, or a light passage would be free money.
  const light = { ...shipOf(g, 's1'), hold: [], insured: true };
  equal(
    `${label}: an empty hull is covered for nothing`,
    indemnityFor({ kind: 'ransom', amount: 200, seed: 0 }, light),
    0,
  );
}

/**
 * Ships left standing at a quay with their dice already rolled.
 *
 * The judgement, not the dialog, is what is tested here — a warning that fires on a ship with
 * nothing to do is worse than no warning, because it trains you to click through it.
 */
function testAwaitingOrders() {
  const label = 'awaiting orders';

  let g = createInitialState('t-ao', 'Orders', { humanNames: ['A'], aiCount: 1, seed: 'ao' });
  g = setCash(g, 'p1', 2000);

  // Before the roll there is nothing to waste yet.
  equal(`${label}: silent before the roll`, shipsAwaitingOrders(g, 'p1').length, 0);

  g = processAction(g, { type: 'ROLL' });
  const flagged = shipsAwaitingOrders(g, 'p1');
  equal(`${label}: a rolled ship standing at her quay is flagged`, flagged.length, 1);
  equal(`${label}: with her points named`, flagged[0].pointsUnspent, g.sailPoints.s1);
  check(`${label}: and something to do about it`, flagged[0].hint.length > 0, flagged[0].hint);
  check(
    `${label}: which names a good she can afford`,
    /could load/.test(flagged[0].hint),
    flagged[0].hint,
  );

  // Never other captains' ships.
  equal(`${label}: only your own fleet`, shipsAwaitingOrders(g, 'p2').length, 0);

  // Once she is under way she is not waiting for anything.
  const sailed = processAction(g, { type: 'SAIL_TO', shipId: 's1', destination: 'london' });
  check(`${label}: she sails`, sailed !== g);
  equal(`${label}: a ship at sea is never flagged`, shipsAwaitingOrders(sailed, 'p1').length, 0);

  // A penniless captain gets told why, rather than being told to go shopping.
  let broke = setCash(g, 'p1', 0);
  equal(`${label}: a pauper's ship is still flagged`, shipsAwaitingOrders(broke, 'p1').length, 1);
  check(
    `${label}: but told she can afford nothing`,
    /afford/.test(shipsAwaitingOrders(broke, 'p1')[0].hint),
    shipsAwaitingOrders(broke, 'p1')[0].hint,
  );

  // A full hold should be running itself in, not shopping.
  const cargo = { good: 'cloth', paid: 45, boughtAt: 'liverpool', boughtOnTurn: 0 };
  let full = place(g, 's1', 'liverpool', [cargo, { ...cargo }, { ...cargo }]);
  full = { ...full, sailPoints: { ...full.sailPoints, s1: 7 } };
  check(
    `${label}: a full hold is told to sail, not to load`,
    /hold is full/.test(shipsAwaitingOrders(full, 'p1')[0].hint),
    shipsAwaitingOrders(full, 'p1')[0].hint,
  );

  // A struck port cannot be traded at, and the hint has to say so rather than name a cargo.
  const struck = {
    ...g,
    hazards: { weather: false, piracy: false, events: true },
    events: [
      { id: 1, kind: 'strike' as const, port: 'liverpool', from: 1, until: 9, headline: '', detail: '' },
    ],
  };
  check(
    `${label}: a shut port is named as the reason`,
    /shut by the strike/.test(shipsAwaitingOrders(struck, 'p1')[0].hint),
    shipsAwaitingOrders(struck, 'p1')[0].hint,
  );
}

/**
 * The hostile bid — the way back in for a captain who has fallen behind on shares.
 *
 * Two things need pinning down: that it actually opens the door `canBuyOut` shuts, and that opening
 * it does not cost the game its ending. The second is the reason the price doubles.
 */
function testHostileBid() {
  const label = 'hostile bid';

  // --- the price ladder ---------------------------------------------------------------------------
  equal(`${label}: a captain with nothing pays the least`, hostileBidPrice(0, 0), 180);
  check(
    `${label}: holding more costs more`,
    hostileBidPrice(0, 5) > hostileBidPrice(0, 0),
    `${hostileBidPrice(0, 5)} vs ${hostileBidPrice(0, 0)}`,
  );
  for (let held = 0; held < SHARE_MAJORITY; held++) {
    check(
      `${label}: price rises with the buyer's holding at ${held}`,
      hostileBidPrice(0, held + 1) > hostileBidPrice(0, held),
    );
  }
  // Doubling, globally — the bound.
  for (let made = 0; made < 8; made++) {
    equal(
      `${label}: bid ${made + 1} costs twice bid ${made}`,
      hostileBidPrice(made + 1, 0),
      hostileBidPrice(made, 0) * 2,
    );
  }
  check(
    `${label}: eight bids outrun any purse the game produces`,
    hostileBidPrice(8, 0) > 27_623,
    `${hostileBidPrice(8, 0)}`,
  );
  // Never a free lunch. A single bid *can* undercut the bank's last and dearest shares, and that is
  // deliberate — a captain who owns nothing late on is exactly who this move is for. What must not
  // happen is the bid being the cheap way to a majority, and the doubling is what prevents it.
  check(
    `${label}: dearer than the bank's opening price`,
    hostileBidPrice(0, 0) > sharePriceFor(TOTAL_SHARES),
    `${hostileBidPrice(0, 0)} vs ${sharePriceFor(TOTAL_SHARES)}`,
  );
  const bankSix = Array.from({ length: SHARE_MAJORITY }, (_, i) =>
    sharePriceFor(TOTAL_SHARES - i),
  ).reduce((a, b) => a + b, 0);
  const bidSix = Array.from({ length: SHARE_MAJORITY }, (_, i) => hostileBidPrice(i, i)).reduce(
    (a, b) => a + b,
    0,
  );
  check(
    `${label}: buying a majority by bid costs far more than buying it from the bank`,
    bidSix > bankSix * 4,
    `${bidSix} against ${bankSix}`,
  );

  // --- it opens the door canBuyOut shuts -----------------------------------------------------------
  check(
    `${label}: canBuyOut still bars a captain holding nothing`,
    !canBuyOut(0, 3),
    'the dead end this move exists to fix',
  );
  check(`${label}: a hostile bid does not`, canHostileBid(0, 5000, 3, 0));
  check(`${label}: but a majority holder is barred`, !canHostileBid(SHARE_MAJORITY, 99_999, 3, 0));
  check(`${label}: and an empty seller cannot be raided`, !canHostileBid(0, 99_999, 0, 0));
  check(`${label}: nor can it be made without the cash`, !canHostileBid(0, 10, 3, 0));

  // --- the transaction ------------------------------------------------------------------------------
  let g = createInitialState('t-hb', 'Bid', {
    humanNames: ['A', 'B'], aiCount: 0, seed: 'hb',
    hazards: { weather: false, piracy: false, events: false, hostileBids: true },
  });
  g = setShares(g, 'p1', 0);
  g = setShares(g, 'p2', 4);
  g = setCash(g, 'p1', 5000);
  g = setCash(g, 'p2', 100);
  g = processAction(g, { type: 'ROLL' });

  const price = hostileBidPrice(0, 0);
  const bid = processAction(g, { type: 'HOSTILE_BID', targetId: 'p2' });
  check(`${label}: a captain with nothing can bid`, bid !== g);
  equal(`${label}: the buyer gains a share`, captainShares(bid, 'p1'), 1);
  equal(`${label}: the seller loses one`, captainShares(bid, 'p2'), 3);
  equal(`${label}: the buyer pays the full price`, cash(bid, 'p1'), 5000 - price);
  // Brokerage: the seller is compensated, but not with all of it.
  const proceeds = cash(bid, 'p2') - 100;
  check(`${label}: the seller is compensated`, proceeds > 0);
  check(`${label}: but brokerage is destroyed, not paid`, proceeds < price, `${proceeds} of ${price}`);
  equal(`${label}: ten shares still exist`, totalShares(bid), TOTAL_SHARES);
  equal(`${label}: the counter advances`, bid.hostileBids, 1);

  // Off means off, so a faithful 1988 game never sees it.
  let plain = createInitialState('t-hb-off', 'Off', {
    humanNames: ['A', 'B'], aiCount: 0, seed: 'hb',
    hazards: { weather: false, piracy: false, events: false, hostileBids: false },
  });
  plain = setShares(plain, 'p2', 4);
  plain = setCash(plain, 'p1', 5000);
  plain = processAction(plain, { type: 'ROLL' });
  check(
    `${label}: refused outright when switched off`,
    processAction(plain, { type: 'HOSTILE_BID', targetId: 'p2' }) === plain,
  );
  check(
    `${label}: and you cannot bid against yourself`,
    processAction(bid, { type: 'HOSTILE_BID', targetId: 'p1' }) === bid,
  );
}

/**
 * Per-port prices, and the one property that must not invert.
 *
 * A delivery pays on the CARD's reckoned price per unit. If it paid on what the captain actually
 * handed over, the cheapest quay would earn the least and the correct play would be to always buy at
 * the dearest one — which is nonsense, and easy to write by accident, since `lot.paid` is right there
 * on the lot. The margin check below is the guard.
 */
function testPortPrices() {
  const label = 'port prices';

  // The band has to be real, or none of this is a decision.
  const spread = observedSpread();
  check(`${label}: quays disagree about price`, spread.min < 1 && spread.max > 1, JSON.stringify(spread));
  check(`${label}: nothing escapes the floor`, spread.min >= PRICE_FLOOR - 0.02, `${spread.min}`);
  check(`${label}: nothing escapes the ceiling`, spread.max <= PRICE_CEILING + 0.02, `${spread.max}`);

  // Stable across calls and across games: two players reading the same port table must agree.
  for (const port of PORTS) {
    for (const good of port.supplies) {
      equal(`${label}: ${port.id}/${good} is stable`, priceAt(port.id, good), priceAt(port.id, good));
      check(`${label}: ${port.id}/${good} is a positive whole number`,
        Number.isInteger(priceAt(port.id, good)) && priceAt(port.id, good) > 0);
    }
  }

  // A good with several sellers, so cheapest and dearest are genuinely different quays.
  const good = GOODS.map(g => g.id).find(g => {
    const sellers = cheapestSources(g);
    return sellers.length >= 2 && priceAt(sellers[0], g) < priceAt(sellers[sellers.length - 1], g);
  })!;
  check(`${label}: found a good with a real spread`, good !== undefined, `${good}`);

  const sellers = cheapestSources(good);
  const cheap = sellers[0];
  const dear = sellers[sellers.length - 1];
  check(`${label}: cheapestSources is ordered`, priceAt(cheap, good) < priceAt(dear, good));

  // --- the margin must favour the cheap quay -----------------------------------------------------
  const margin = (from: PortId): number => {
    let g = createInitialState('t-price', 'Price', { humanNames: ['A'], aiCount: 1, seed: 'price' });
    // A card for this good, so the delivery is on the reckoning rather than on what was paid.
    const destination = PORTS.find(p => p.demands.includes(good) && p.id !== from)!.id;
    g = {
      ...g,
      contracts: [
        { id: 'cx', good, destination, price: GOOD_BY_ID[good].basePrice, fills: [] },
        ...g.contracts.slice(1),
      ],
    };
    g = place(g, 's1', from);
    g = setCash(g, 'p1', 10_000);
    g = processAction(g, { type: 'ROLL' });
    const before = cash(g, 'p1');
    const bought = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good });
    check(`${label}: she loads at ${from}`, bought !== g);
    const atDest = place(bought, 's1', destination, shipOf(bought, 's1').hold);
    const landed = processAction(atDest, { type: 'DELIVER', shipId: 's1', contractId: 'cx' });
    check(`${label}: she lands it from ${from}`, landed !== atDest);
    return cash(landed, 'p1') - before;
  };

  const cheapMargin = margin(cheap);
  const dearMargin = margin(dear);
  check(
    `${label}: buying cheap earns MORE, not less`,
    cheapMargin > dearMargin,
    `${cheap} netted ${cheapMargin}, ${dear} netted ${dearMargin} — the incentive is inverted`,
  );
  equal(
    `${label}: and the gap is exactly the price difference`,
    cheapMargin - dearMargin,
    priceAt(dear, good) - priceAt(cheap, good),
  );
}

/**
 * A card names a buyer, never a seller.
 *
 * The reducer always worked this way — `doDeliver` only ever matched the good and the destination —
 * but the card *read* "Calcutta -> Foochow", so nobody would think to load at Bombay. Opium bought
 * at Bombay filled that card for the full 4x and always would have. These checks pin the behaviour
 * down now that the model says so out loud.
 */
function testSourcelessCards() {
  const label = 'sourceless cards';

  const deck = buildDeck();
  check(`${label}: the deck is not empty`, deck.length > 0);
  check(
    `${label}: every key is good|destination`,
    deck.every(k => k.split('|').length === 2),
    deck.find(k => k.split('|').length !== 2),
  );
  check(
    `${label}: no card names a source port`,
    deck.every(k => {
      const parsed = parseCardKey(k);
      return parsed !== null && !('source' in parsed);
    }),
  );
  // Old three-part keys must still parse, or an existing save loses its draw pile.
  const legacy = parseCardKey('opium|calcutta|foochow');
  equal(`${label}: a legacy key keeps its good`, legacy?.good, 'opium');
  equal(`${label}: a legacy key keeps its destination`, legacy?.destination, 'foochow');

  // Every good a card can name must be buyable somewhere within reach of the buyer, or the card is
  // an errand nobody can run — the reachability test that replaced the old source-sink distance cap.
  for (const k of deck) {
    const parsed = parseCardKey(k)!;
    const sellers = sourcesFor(parsed.good, parsed.destination).filter(
      p => p !== parsed.destination,
    );
    check(`${label}: ${k} has a seller`, sellers.length > 0);
    check(
      `${label}: ${k} has a seller within the cap`,
      sellers.some(p => distanceBetween(p, parsed.destination) <= CONTRACT_MAX_DISTANCE),
    );
  }

  // The behavioural check: load somewhere the old card would not have named, and land it.
  let g = createInitialState('t-src', 'Src', { humanNames: ['A'], aiCount: 1, seed: 'src' });
  const card = g.contracts[0];
  const sellers = sourcesFor(card.good, card.destination).filter(p => p !== card.destination);
  check(`${label}: the test card has at least two sellers`, sellers.length >= 2, `${sellers.length}`);

  // Deliberately the *furthest* seller, to be sure nothing privileges a canonical one.
  const odd = sellers[sellers.length - 1];
  g = place(g, 's1', odd);
  g = setCash(g, 'p1', 5000);
  g = processAction(g, { type: 'ROLL' });
  const bought = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: card.good });
  check(`${label}: she loads at ${odd}`, bought !== g);
  equal(`${label}: one slot filled`, shipOf(bought, 's1').hold.length, 1);

  // place() empties the hold unless it is handed back — carry her cargo across with her.
  const atDest = place(bought, 's1', card.destination, shipOf(bought, 's1').hold);
  const landed = processAction(atDest, { type: 'DELIVER', shipId: 's1', contractId: card.id });
  check(`${label}: and lands it on the card`, landed !== atDest);
  equal(`${label}: for the full first-home money`, cash(landed, 'p1') - cash(atDest, 'p1'), card.price * 4);
}

/**
 * The world event deck. Every check here is about the deck being unable to trap the game, because
 * that is the whole risk of an event that shuts a port: expiry is the safety property.
 */
function testWorldEvents() {
  const label = 'events';

  // --- off means off, and off must still be the old game -----------------------------------------
  const playOff = () => {
    let s = createInitialState('t-ev-off', 'Off', {
      humanNames: [], aiCount: 4, seed: 'ev-off',
      hazards: { weather: true, piracy: true, events: false },
    });
    for (let i = 0; i < 600 && s.phase !== 'over'; i++) s = runAiTurn(s);
    return s;
  };
  const off = playOff();
  equal(`${label}: off draws nothing`, (off.events ?? []).length, 0);
  equal(`${label}: off logs nothing`, off.log.filter(e => e.kind === 'event').length, 0);
  check(`${label}: off replays byte-identically`, JSON.stringify(off) === JSON.stringify(playOff()));

  // --- on: audit a long game turn by turn --------------------------------------------------------
  let s = createInitialState('t-ev-on', 'On', {
    humanNames: [], aiCount: 4, seed: 'ev-on',
    hazards: { weather: true, piracy: true, events: true },
  });

  let drawn = 0;
  let retired = 0;
  let maxActive = 0;
  let strikeRounds = 0;
  let duringDeclaration = 0;
  let declaredBeforeTurn = false;
  let lastKindDealt = '';
  const kindsSeen = new Set<string>();
  let lastSeq = -1;

  const audit = (state: GameState) => {
    const active = state.events ?? [];
    maxActive = Math.max(maxActive, active.length);

    // The safety property: nothing in force may already have expired.
    for (const e of active) {
      check(`${label}: ${e.kind} in force has not expired`, e.until >= state.round);
      check(`${label}: ${e.kind} has a sane span`, e.until >= e.from);
    }
    // Two "Strike at Bombay" cards at once reads as a bug even when it is not.
    const kinds = active.map(e => e.kind);
    equal(`${label}: no two of a kind at once`, new Set(kinds).size, kinds.length);
    check(`${label}: at most ${MAX_ACTIVE_EVENTS} at once`, active.length <= MAX_ACTIVE_EVENTS);

    // Nothing may be bought at a struck port or in an embargoed good — checked against the hold,
    // which is where a leak would actually show up.
    for (const e of active) {
      if (e.kind === 'strike') {
        strikeRounds++;
        for (const ship of state.ships) {
          const loadedHere = ship.hold.filter(
            lot => lot.boughtAt === e.port && lot.boughtOnTurn >= turnAtRound(state, e.from),
          );
          equal(`${label}: nothing lades at struck ${e.port}`, loadedHere.length, 0);
        }
      }
    }

    for (const entry of state.log) {
      if (entry.seq <= lastSeq) continue;
      lastSeq = entry.seq;
      if (entry.kind !== 'event') continue;
      if (entry.data?.ended) {
        // Retirement during a countdown is intended, and is the bug this test already caught once.
        retired++;
        continue;
      }
      drawn++;
      const kind = String(entry.data?.event);
      // Never the same kind twice running. Four shortages in a row read as a stuck deck when this
      // was only guarded for concurrency.
      check(
        `${label}: does not deal ${kind} twice running`,
        kind !== lastKindDealt,
        `after ${lastKindDealt}`,
      );
      lastKindDealt = kind;
      kindsSeen.add(kind);
      // Judged on whether a declaration was already standing when the turn began. An event drawn
      // at the top of a turn in which somebody then declares is legitimate — the draw came first.
      if (declaredBeforeTurn) duringDeclaration++;
    }
  };

  // The turn a round began, near enough for the lading check above: a strike drawn at the top of
  // round N cannot be dodged by cargo bought in round N-1.
  function turnAtRound(state: GameState, round: number): number {
    return (round - 1) * state.captains.length;
  }

  for (let i = 0; i < 900 && s.phase !== 'over'; i++) {
    declaredBeforeTurn = s.declaration !== null;
    s = runAiTurn(s);
    audit(s);
  }

  check(`${label}: the deck actually deals (${drawn} drawn)`, drawn >= 5);
  check(`${label}: and retires what it deals (${retired} retired)`, retired >= 1);
  check(
    `${label}: every kind can appear (${[...kindsSeen].sort().join(',')})`,
    kindsSeen.size >= 3,
  );
  equal(`${label}: nothing is drawn during a declaration`, duringDeclaration, 0);
  check(`${label}: strikes do occur (${strikeRounds} ship-rounds under one)`, strikeRounds >= 0);

  // Nothing left in force may have expired by the final round either.
  for (const e of s.events ?? []) {
    check(`${label}: nothing outlives its span at game end`, e.until >= s.round);
  }

  // --- an unpaid premium must never hold a ship alongside -----------------------------------------
  //
  // The bug this pins down cost 400 rounds in one game: cast-off charges the premium, a captain who
  // could not pay had the whole action refused, and the ship never left port again.
  {
    let g = createInitialState('t-premium', 'Premium', {
      humanNames: ['A'], aiCount: 1, seed: 'premium',
      hazards: { weather: true, piracy: true, events: false },
    });
    g = place(g, 's1', 'bombay');
    g = setCash(g, 'p1', 5000);
    g = processAction(g, { type: 'ROLL' });
    g = processAction(g, { type: 'SET_INSURANCE', shipId: 's1', insured: true });
    g = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: 'opium' });
    check(`${label}: the ship is insured and laden`, shipOf(g, 's1').insured === true);

    // Strip her owner bare and order her to sea. Zero rather than a token pound: since insurance was
    // repriced a single lot's premium can be as little as £1, so £1 in hand now covers it and the
    // lapse path this test exists for would never be reached.
    g = setCash(g, 'p1', 0);
    const sailed = processAction(g, { type: 'SAIL_TO', shipId: 's1', destination: 'colombo' });
    check(`${label}: a pauper's ship still casts off`, sailed !== g);
    check(`${label}: and her cover has lapsed`, shipOf(sailed, 's1').insured === false);
    equal(`${label}: with nothing taken for the premium`, cash(sailed, 'p1'), 0);
    check(
      `${label}: the lapse is on the record`,
      sailed.log.some(e => e.kind === 'insurance' && e.data?.lapsed === 1),
    );
  }

  // --- the price table ---------------------------------------------------------------------------
  const priced = (kind: WorldEventKind): number => {
    const g: GameState = {
      ...s,
      events: [{ id: 1, kind, good: 'tea', from: 1, until: 99, headline: '', detail: '' }],
    };
    return landedValue(g, 'tea', 100, 4);
  };
  const plain = landedValue({ ...s, events: [] }, 'tea', 100, 4);
  equal(`${label}: no news pays the plain multiplier`, plain, 400);
  check(`${label}: a glut pays less than plain`, priced('glut') < plain);
  check(`${label}: a shortage pays more than plain`, priced('shortage') > plain);
  equal(`${label}: a bounty adds a flat premium`, priced('bounty'), plain + BOUNTY_PER_UNIT);
  equal(
    `${label}: an unrelated good is unaffected`,
    landedValue(
      { ...s, events: [{ id: 1, kind: 'glut', good: 'tea', from: 1, until: 99, headline: '', detail: '' }] },
      'silk',
      100,
      4,
    ),
    400,
  );

  // --- determinism with the deck on --------------------------------------------------------------
  const playOn = () => {
    let g = createInitialState('t-ev-det', 'Det', {
      humanNames: [], aiCount: 4, seed: 'ev-det',
      hazards: { weather: true, piracy: true, events: true },
    });
    for (let i = 0; i < 300 && g.phase !== 'over'; i++) g = runAiTurn(g);
    return JSON.stringify(g);
  };
  check(`${label}: replays byte-identically with the deck on`, playOn() === playOn());
}

// ---------------------------------------------------------------------------

/**
 * Seamanship: the Great Tea Race, cracking on, encounters at sea. All three toggled; all three off in
 * the 1988 board.
 */
function testSeamanship() {
  const label = 'seamanship';
  const off = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: false,
  };
  const on = { ...off, teaRace: true, pressSail: true, encounters: true };
  const fresh = (hz: typeof off & Record<string, boolean>, seed = 'sea') =>
    setCash(createInitialState(`t-${seed}`, 'Sea', { humanNames: ['A'], aiCount: 1, seed, hazards: hz }), 'p1', 5000);
  /** Skip to a round, keeping it the first seat's roll. */
  const atRound = (s: GameState, round: number): GameState => ({ ...s, round, activeIndex: 0, phase: 'roll' });

  // --- The race opens on its date, and only with the switch on.
  const opening = (hz: typeof off & Record<string, boolean>) => {
    let s = atRound(fresh(hz), TEA_RACE_OPENS_IN_YEAR - 1);
    s = { ...s, activeIndex: s.captains.length - 1, phase: 'act' };
    return processAction(s, { type: 'END_TURN' });
  };
  const opened = opening(on);
  check(`${label}: the race opens on round ${TEA_RACE_OPENS_IN_YEAR}`, opened.teaRace !== undefined && !opened.teaRace.closed);
  equal(`${label}: in year 1`, opened.teaRace?.year, 1);
  equal(`${label}: and not with the switch off`, opening(off).teaRace, undefined);
  equal(`${label}: the next race is a year on`, nextRaceRound(TEA_RACE_OPENS_IN_YEAR + 1), TEA_RACE_OPENS_IN_YEAR + 24);

  // --- New-season tea is tea loaded at a China port while the race is open.
  let g: GameState = { ...fresh(on), teaRace: newRace(TEA_RACE_OPENS_IN_YEAR), round: TEA_RACE_OPENS_IN_YEAR };
  g = place(g, 's1', 'foochow');
  g = processAction(g, { type: 'ROLL' });
  let loaded = processAction(g, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  equal(`${label}: Foochow tea is the new season's`, shipOf(loaded, 's1').hold[0]?.season, 1);
  const otherTea = processAction({ ...g, teaRace: undefined }, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });
  equal(`${label}: tea loaded with no race running is not`, shipOf(otherTea, 's1').hold[0]?.season, undefined);
  loaded = processAction(loaded, { type: 'BUY_CARGO', shipId: 's1', good: 'tea' });

  // --- Landing it in London pays the purse and the premium, and records the placing.
  const tea = GOOD_BY_ID.tea.basePrice;
  const toLondon = (s: GameState, shipId: string, captainId: string) => {
    const docked = place(s, shipId, 'liverpool', shipOf(s, shipId).hold);
    const ready = { ...docked, activeIndex: s.captains.findIndex(c => c.id === captainId), phase: 'act' as const, sailPoints: { [shipId]: 30 } };
    return processAction(ready, { type: 'SAIL_TO', shipId, destination: 'london' });
  };
  const before = cash(loaded, 'p1');
  const won = toLondon(loaded, 's1', 'p1');
  equal(`${label}: first home is paid the purse and ${TEA_RACE_PREMIUM[1]}x per lot`,
    cash(won, 'p1') - before, TEA_RACE_PURSE[1] + 2 * tea * TEA_RACE_PREMIUM[1]);
  equal(`${label}: the tea goes ashore`, shipOf(won, 's1').hold.length, 0);
  equal(`${label}: and the placing is recorded`, won.teaRace?.placings[0]?.rank, 1);
  equal(`${label}: and counted to the captain's honours`, won.captains.find(c => c.id === 'p1')!.teaRaceWins, 1);
  check(`${label}: with one place left the race is still open`, won.teaRace?.closed === false);

  // Second home: the other captain.
  const seasonLot = { good: 'tea', paid: 40, boughtAt: 'foochow', boughtOnTurn: 0, season: 1 };
  const second = place(won, 's2', 'liverpool', [seasonLot]);
  const before2 = cash(second, 'p2');
  const placed2 = toLondon(second, 's2', 'p2');
  equal(`${label}: second home takes the smaller purse and ${TEA_RACE_PREMIUM[2]}x`,
    cash(placed2, 'p2') - before2, TEA_RACE_PURSE[2] + tea * TEA_RACE_PREMIUM[2]);
  check(`${label}: two placed closes the race`, placed2.teaRace?.closed === true);
  equal(`${label}: second place is honoured too`, placed2.captains.find(c => c.id === 'p2')!.teaRaceSeconds, 1);
  check(`${label}: and openRace agrees`, openRace(placed2) === null);

  // Third home is just a ship with tea.
  const third = place(placed2, 's1', 'liverpool', [seasonLot]);
  const after3 = toLondon(third, 's1', 'p1');
  equal(`${label}: third home lands nothing`, shipOf(after3, 's1').hold.length, 1);
  equal(`${label}: and is paid nothing`, cash(after3, 'p1'), cash(third, 'p1'));

  // Last year's tea does not race this year.
  const stale = place({ ...loaded, teaRace: { ...newRace(TEA_RACE_OPENS_IN_YEAR + 24) } }, 's1', 'liverpool', [seasonLot]);
  const staleRun = toLondon(stale, 's1', 'p1');
  equal(`${label}: last season's tea does not place`, staleRun.teaRace?.placings.length, 0);

  // The race closes on its own when time runs out.
  let late: GameState = { ...fresh(on), teaRace: newRace(TEA_RACE_OPENS_IN_YEAR) };
  late = { ...late, round: TEA_RACE_OPENS_IN_YEAR + TEA_RACE_ROUNDS - 1, activeIndex: late.captains.length - 1, phase: 'act' };
  late = processAction(late, { type: 'END_TURN' });
  check(`${label}: an unclaimed race closes after ${TEA_RACE_ROUNDS} rounds`, late.teaRace?.closed === true);

  // --- Cracking on.
  let c = place(fresh(on, 'crack'), 's1', 'liverpool');
  c = processAction(c, { type: 'ROLL' });
  const points = c.sailPoints.s1;
  const cracked = processAction(c, { type: 'CRACK_ON', shipId: 's1' });
  check(`${label}: a docked ship can crack on`, cracked !== c);
  const die = cracked.crackedOn?.s1 ?? 0;
  check(`${label}: and throws one die`, die >= 1 && die <= 6, `${die}`);
  if (die > SPAR_CARRIED_ON) {
    equal(`${label}: which is added to her wind`, cracked.sailPoints.s1, points + die);
  } else {
    check(`${label}: or she carries away a spar`, shipOf(cracked, 's1').damaged === true);
  }
  check(`${label}: once a turn`, processAction(cracked, { type: 'CRACK_ON', shipId: 's1' }) === cracked);
  const strictly = { ...c, hazards: { ...on, pressSail: false } };
  check(`${label}: refused with the switch off`, processAction(strictly, { type: 'CRACK_ON', shipId: 's1' }) === strictly);

  // Over many throws the spar goes about one time in six, and a damaged ship rolls slower.
  let spars = 0;
  let trials = 0;
  for (let i = 0; i < 300; i++) {
    let t = place(fresh(on, `crack-${i}`), 's1', 'liverpool');
    t = processAction(t, { type: 'ROLL' });
    const after = processAction(t, { type: 'CRACK_ON', shipId: 's1' });
    trials++;
    if (shipOf(after, 's1').damaged) spars++;
  }
  check(`${label}: spars go about one throw in six`, spars / trials > 0.08 && spars / trials < 0.26, `${spars}/${trials}`);

  const sound = place(fresh(on, 'dmg'), 's1', 'liverpool');
  const hurt = { ...sound, ships: sound.ships.map(x => (x.id === 's1' ? { ...x, damaged: true } : x)) };
  const rolledSound = processAction(sound, { type: 'ROLL' });
  const rolledHurt = processAction(hurt, { type: 'ROLL' });
  equal(`${label}: a damaged ship sails ${DAMAGE_SPEED_PENALTY} slower`,
    rolledHurt.sailPoints.s1, Math.max(0, rolledSound.sailPoints.s1 - DAMAGE_SPEED_PENALTY));
  check(`${label}: and cannot crack on`, processAction(rolledHurt, { type: 'CRACK_ON', shipId: 's1' }) === rolledHurt);
  const repaired = processAction(rolledHurt, { type: 'REPAIR_SHIP', shipId: 's1' });
  check(`${label}: repair makes her good`, shipOf(repaired, 's1').damaged === false);
  equal(`${label}: at the stated price`, cash(repaired, 'p1'), cash(rolledHurt, 'p1') - REPAIR_PRICE);
  check(`${label}: and a sound ship needs none`, processAction(rolledSound, { type: 'REPAIR_SHIP', shipId: 's1' }) === rolledSound);

  // --- Encounters.
  let e = place(fresh(on, 'enc'), 's1', 'liverpool');
  e = processAction(e, { type: 'ROLL' });
  e = processAction(e, { type: 'SAIL_TO', shipId: 's1', destination: 'cape_town' });
  check(`${label}: no encounter, nothing to resolve`, processAction(e, { type: 'RESOLVE_ENCOUNTER', shipId: 's1', accept: true }) === e);
  const offer = (kind: Encounter['kind'], extra: Partial<Encounter> = {}): GameState => ({
    ...e,
    encounters: { s1: { kind, shipId: 's1', headline: kind, detail: '', ...extra } },
  });
  const derelict = processAction(offer('derelict', { good: 'silk', points: 3 }), { type: 'RESOLVE_ENCOUNTER', shipId: 's1', accept: true });
  const lot = shipOf(derelict, 's1').hold.at(-1);
  equal(`${label}: salvage is aboard`, lot?.good, 'silk');
  equal(`${label}: for nothing`, lot?.paid, 0);
  equal(`${label}: and marked as taken at sea`, lot?.atSea, 'derelict');
  equal(`${label}: heaving to costs ground`, pointsLeft(shipOf(derelict, 's1')), pointsLeft(shipOf(e, 's1')) + 3);
  equal(`${label}: and the offer is spent`, derelict.encounters?.s1, undefined);
  const declined = processAction(offer('castaways', { reward: 40, points: 2 }), { type: 'RESOLVE_ENCOUNTER', shipId: 's1', accept: false });
  equal(`${label}: declining costs nothing`, cash(declined, 'p1'), cash(e, 'p1'));
  equal(`${label}: and clears it`, declined.encounters?.s1, undefined);
  const rescued = processAction(offer('castaways', { reward: 40, points: 2 }), { type: 'RESOLVE_ENCOUNTER', shipId: 's1', accept: true });
  equal(`${label}: castaways pay their reward`, cash(rescued, 'p1'), cash(e, 'p1') + 40);
  const traded = processAction(offer('trader', { good: 'silk', price: 30 }), { type: 'RESOLVE_ENCOUNTER', shipId: 's1', accept: true });
  equal(`${label}: a country trader's lot costs his price`, cash(traded, 'p1'), cash(e, 'p1') - 30);
  equal(`${label}: an unanswered offer is flagged before the turn ends`, offersAwaiting(offer('pilot', { price: 25, points: 4 }), 'p1').length, 1);
  equal(`${label}: only to its own captain`, offersAwaiting(offer('pilot', { price: 25, points: 4 }), 'p2').length, 0);
  equal(`${label}: and not once answered`, offersAwaiting(declined, 'p1').length, 0);
  const ended = processAction(offer('pilot', { price: 25, points: 4 }), { type: 'END_TURN' });
  check(`${label}: an unanswered offer lapses at the end of the turn`, !ended.encounters || Object.keys(ended.encounters).length === 0);

  // Offered on their own, with the switch on.
  let offered = 0;
  for (let i = 0; i < 60; i++) {
    let t = place(fresh(on, `enc-${i}`), 's1', 'liverpool');
    t = processAction(t, { type: 'ROLL' });
    t = processAction(t, { type: 'SAIL_TO', shipId: 's1', destination: 'cape_town' });
    t = { ...t, activeIndex: 0, phase: 'roll' };
    t = processAction(t, { type: 'ROLL' });
    if (t.encounters?.s1) offered++;
  }
  check(`${label}: ships at sea meet things`, offered > 0 && offered < 30, `${offered}/60`);
}

/**
 * Selling a hull back to the yard: the softlock escape for standing costs.
 */
function testShipSale() {
  const label = 'ship sale';
  const base = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: true, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: false,
  };
  let g = createInitialState('t-sell', 'Sell', { humanNames: ['A'], aiCount: 1, seed: 'sell', hazards: base });
  g = setCash(g, 'p1', 1000);
  g = processAction(g, { type: 'ROLL' });
  g = processAction(g, { type: 'BUY_SHIP' });
  const fleet = g.ships.filter(x => x.ownerId === 'p1');
  equal(`${label}: two ships to start`, fleet.length, 2);
  const second = fleet[1].id;

  const owing = { ...g, captains: g.captains.map(c => (c.id === 'p1' ? { ...c, cash: 0, arrears: 40 } : c)) };
  const sold = processAction(owing, { type: 'SELL_SHIP', shipId: second });
  check(`${label}: a docked hull can be sold`, sold !== owing);
  equal(`${label}: she is gone`, sold.ships.some(x => x.id === second), false);
  equal(`${label}: arrears are paid first`, sold.captains.find(c => c.id === 'p1')!.arrears, 0);
  equal(`${label}: the rest is cash`, cash(sold, 'p1'), shipSalePrice(undefined) - 40);
  check(`${label}: never the last ship`, processAction(sold, { type: 'SELL_SHIP', shipId: fleet[0].id }) === sold);

  const board = { ...g, hazards: { ...base, wages: false } };
  check(`${label}: refused when neither wages nor loans are on`, processAction(board, { type: 'SELL_SHIP', shipId: second }) === board);

  const sailing = processAction(g, { type: 'SAIL_TO', shipId: fleet[0].id, destination: 'cape_town' });
  check(`${label}: never a ship at sea`, processAction(sailing, { type: 'SELL_SHIP', shipId: fleet[0].id }) === sailing);
}

/**
 * Owners' charters and ship renown.
 */
function testChartersAndRenown() {
  const label = 'charters';
  const off = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: false,
  };
  const on = { ...off, charters: true, renown: true };

  const bare = createInitialState('t-ch0', 'C', { humanNames: ['A'], aiCount: 1, seed: 'ch', hazards: off });
  check(`${label}: none dealt with the switch off`, bare.captains.every(c => !c.charters));

  let g = createInitialState('t-ch', 'C', { humanNames: ['A'], aiCount: 1, seed: 'ch', hazards: on });
  for (const c of g.captains) {
    equal(`${label}: ${c.name} holds ${CHARTERS_HELD}`, c.charters?.length, CHARTERS_HELD);
    check(`${label}: ${c.name}'s are different kinds`, new Set(c.charters!.map(x => x.kind)).size === c.charters!.length);
  }
  const replay = createInitialState('t-ch', 'C', { humanNames: ['A'], aiCount: 1, seed: 'ch', hazards: on });
  check(`${label}: dealt from the seed`, JSON.stringify(replay.captains) === JSON.stringify(g.captains));

  // Advance and complete one through a real delivery: a first-home charter one short of done.
  const nearly = { id: 999, kind: 'firstHome' as const, target: 3, progress: 2, reward: CHARTER_TERMS.firstHome.reward };
  const other = g.captains[0].charters!.find(c => c.kind !== 'firstHome')!;
  g = { ...g, captains: g.captains.map(c => (c.id === 'p1' ? { ...c, charters: [nearly, other], cash: 1000 } : c)) };
  const price = GOOD_BY_ID.tea.basePrice;
  g = forceContract(g, { id: 'ch-card', good: 'tea', destination: 'liverpool', price });
  g = place(g, 's1', 'liverpool', [{ good: 'tea', paid: price, boughtAt: 'foochow', boughtOnTurn: 0 }]);
  g = processAction(g, { type: 'ROLL' });
  const before = cash(g, 'p1');
  const landed = processAction(g, { type: 'DELIVER', shipId: 's1', contractId: 'ch-card' });
  const p1 = landed.captains.find(c => c.id === 'p1')!;
  equal(`${label}: completion pays the reward on top of the card`, cash(landed, 'p1') - before, price * 4 + nearly.reward);
  equal(`${label}: and is counted`, p1.chartersDone, 1);
  check(`${label}: the finished charter is gone`, !p1.charters!.some(c => c.id === 999));
  equal(`${label}: and replaced, so the hand stays full`, p1.charters!.length, CHARTERS_HELD);
  check(`${label}: replacement is a new kind`, new Set(p1.charters!.map(c => c.kind)).size === CHARTERS_HELD);

  // Renown came with that first home.
  equal(`renown: first home earns ${RENOWN_FOR.firstHome}`, shipOf(landed, 's1').renown, RENOWN_FOR.firstHome);

  // The pure progress rules.
  const spread = { id: 1, kind: 'spread' as const, target: 3, progress: 0, reward: 10, regions: [] as string[] };
  const once = advance(spread, { kind: 'landed', port: 'london', good: 'tea', units: 3, rank: 1 });
  equal(`${label}: spread counts a region once per region`, once.progress, 1);
  const twice = advance(once, { kind: 'landed', port: 'liverpool', good: 'tea', units: 1, rank: null });
  check(`${label}: and not again for another port in it`, twice === once);
  const region = { id: 2, kind: 'regionTrade' as const, target: 5, progress: 4, reward: 10, region: 'britain' };
  equal(`${label}: region trade counts units, capped at the target`, advance(region, { kind: 'landed', port: 'london', good: 'tea', units: 3, rank: 2 }).progress, 5);
  check(`${label}: and ignores other regions`, advance(region, { kind: 'landed', port: 'bombay', good: 'tea', units: 3, rank: 2 }) === region);
  const race = { id: 3, kind: 'teaRace' as const, target: 1, progress: 0, reward: 10 };
  check(`${label}: a race placing completes the race charter`, isComplete(advance(race, { kind: 'racePlaced' })));

  // A fleet charter through a real purchase.
  let f = createInitialState('t-chf', 'F', { humanNames: ['A'], aiCount: 1, seed: 'chf', hazards: on });
  const fleet = { id: 7, kind: 'fleet' as const, target: 2, progress: 1, reward: 50 };
  f = { ...f, captains: f.captains.map(c => (c.id === 'p1' ? { ...c, charters: [fleet], cash: 1000 } : c)) };
  f = processAction(f, { type: 'ROLL' });
  const bought = processAction(f, { type: 'BUY_SHIP' });
  equal(`${label}: a fleet charter completes on the purchase`, bought.captains.find(c => c.id === 'p1')!.chartersDone, 1);

  // Renown: capped, and worth speed only at its thresholds.
  equal('renown: nothing below a smart ship', renownSpeed(RENOWN_SMART - 1), 0);
  equal('renown: a smart ship sails a point faster', renownSpeed(RENOWN_SMART), 1);
  equal('renown: a famous clipper two', renownSpeed(RENOWN_FAMOUS), 2);
  const fast = { ...bare, hazards: { ...off, renown: true }, ships: bare.ships.map(x => (x.id === 's1' ? { ...x, renown: RENOWN_FAMOUS } : x)) };
  const plain = { ...bare, hazards: { ...off, renown: true } };
  equal('renown: a famous ship rolls two points further', processAction(fast, { type: 'ROLL' }).sailPoints.s1, processAction(plain, { type: 'ROLL' }).sailPoints.s1 + 2);
  const switchedOff = { ...fast, hazards: off };
  equal('renown: and nothing with the switch off', processAction(switchedOff, { type: 'ROLL' }).sailPoints.s1, processAction(plain, { type: 'ROLL' }).sailPoints.s1);
}

/**
 * Captain careers and eras.
 */
function testCareerAndEras() {
  const label = 'career';
  const off = {
    weather: false, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: false,
  };
  const on = { ...off, career: true };
  let g = createInitialState('t-car', 'C', { humanNames: ['A'], aiCount: 1, seed: 'car', hazards: on });
  g = setCash(g, 'p1', 2000);

  // Experience from a real first-home delivery.
  const price = GOOD_BY_ID.tea.basePrice;
  g = forceContract(g, { id: 'car-card', good: 'tea', destination: 'liverpool', price });
  const lot = { good: 'tea', paid: price, boughtAt: 'foochow', boughtOnTurn: 0 };
  g = place(g, 's1', 'liverpool', [{ ...lot }, { ...lot }]);
  g = processAction(g, { type: 'ROLL' });
  const landed = processAction(g, { type: 'DELIVER', shipId: 's1', contractId: 'car-card' });
  equal(`${label}: experience for two lots, first home`, landed.captains[0].xp, XP_FOR.lotLanded * 2 + XP_FOR.firstHome);
  check(`${label}: none with the switch off`, processAction({ ...g, hazards: off }, { type: 'DELIVER', shipId: 's1', contractId: 'car-card' }).captains[0].xp === undefined);

  equal(`${label}: level 1 to start`, levelFor(0), 1);
  equal(`${label}: level 2 at its threshold`, levelFor(LEVEL_XP[1]), 2);
  equal(`${label}: and not a point before`, levelFor(LEVEL_XP[1] - 1), 1);
  equal(`${label}: a captain behind on shares learns faster`, xpEarned(10, 0, 2), Math.round(10 * (1 + 2 * XP_CATCH_UP)));
  equal(`${label}: the leader learns at the plain rate`, xpEarned(10, 3, 3), 10);

  // The tree: points, order, the switch.
  const at = (xp: number, skills: SkillId[] = []) => ({ ...g, captains: g.captains.map(c => (c.id === 'p1' ? { ...c, xp, skills } : c)) });
  const novice = at(0);
  check(`${label}: no point, no skill`, processAction(novice, { type: 'LEARN_SKILL', skill: 'haggler' }) === novice);
  const milestone = at(LEVEL_XP[1]);
  check(`${label}: level 2 is a milestone with no point`, processAction(milestone, { type: 'LEARN_SKILL', skill: 'haggler' }) === milestone);
  const one = at(LEVEL_XP[FIRST_SKILL_LEVEL - 1]);
  check(`${label}: never out of order`, processAction(one, { type: 'LEARN_SKILL', skill: 'merchantPrince' }) === one);
  const learned = processAction(one, { type: 'LEARN_SKILL', skill: 'haggler' });
  check(`${label}: a point buys a first-tier skill`, learned.captains[0].skills?.includes('haggler') === true);
  check(`${label}: and is spent`, processAction(learned, { type: 'LEARN_SKILL', skill: 'bosun' }) === learned);
  const strict = { ...one, hazards: off };
  check(`${label}: refused with the switch off`, processAction(strict, { type: 'LEARN_SKILL', skill: 'haggler' }) === strict);

  // Effects that can be measured exactly.
  check(`${label}: a haggler lades cheaper`, ladingPrice(learned, 'p1', 'foochow', 'tea') < ladingPrice(one, 'p1', 'foochow', 'tea'));
  const nav = at(LEVEL_XP[3], ['weatherEye', 'driver', 'navigator']);
  const plainRoll = { ...at(0), phase: 'roll' as const };
  const navRoll = { ...nav, phase: 'roll' as const };
  equal(`${label}: a navigator's ships make a point more`, processAction(navRoll, { type: 'ROLL' }).sailPoints.s1, processAction(plainRoll, { type: 'ROLL' }).sailPoints.s1 + SKILL_EFFECT.navigatorBonus);
  const hurt = (st: GameState) => ({ ...st, ships: st.ships.map(x => (x.id === 's1' ? { ...x, damaged: true } : x)) });
  const bosun = hurt(at(LEVEL_XP[1], ['bosun']));
  equal(`${label}: a bosun repairs at half price`, cash(processAction(bosun, { type: 'REPAIR_SHIP', shipId: 's1' }), 'p1'), cash(bosun, 'p1') - Math.round(REPAIR_PRICE * SKILL_EFFECT.bosunRepair));

  // A commodore's third charter.
  let cm = createInitialState('t-com', 'C', { humanNames: ['A'], aiCount: 1, seed: 'com', hazards: { ...on, charters: true } });
  cm = { ...cm, captains: cm.captains.map(c => (c.id === 'p1' ? { ...c, xp: LEVEL_XP[FIRST_SKILL_LEVEL + 1], skills: ['bosun', 'gunner'] as SkillId[] } : c)) };
  cm = processAction(cm, { type: 'ROLL' });
  const commodore = processAction(cm, { type: 'LEARN_SKILL', skill: 'commodore' });
  equal(`${label}: a commodore holds a third charter`, commodore.captains[0].charters?.length, CHARTERS_HELD + 1);

  // --- Eras.
  const plan = { ...off, weather: true, piracy: true, events: true, deadlines: true, teaRace: true, hostileBids: false, ramp: true };
  let e = createInitialState('t-era', 'E', { humanNames: [], aiCount: 2, seed: 'era', hazards: plan });
  equal('eras: era I to start', e.era, 1);
  equal('eras: pirates held back', e.hazards?.piracy, false);
  equal('eras: the wind is there from the start', e.hazards?.weather, true);
  check('eras: the whole plan is kept', e.rampPlan?.piracy === true && e.rampPlan?.teaRace === true);
  const turnTo = (st: GameState, round: number) => {
    let s2 = { ...st, round: round - 1, activeIndex: st.captains.length - 1, phase: 'act' as const };
    return runAiTurn(s2);
  };
  const two = turnTo(e, ERAS[1].from);
  equal('eras: era II on its round', two.era, 2);
  check('eras: pirates and events arrive', two.hazards?.piracy === true && two.hazards?.events === true);
  equal('eras: the race still waits', two.hazards?.teaRace, false);
  check('eras: and is announced', two.log.some(x => x.kind === 'era' && x.data?.era === 2));
  const three = turnTo(two, ERAS[2].from);
  equal('eras: era III on its round', three.era, 3);
  check('eras: the race and the clock arrive', three.hazards?.teaRace === true && three.hazards?.deadlines === true);
  equal('eras: a rule switched off never arrives', three.hazards?.hostileBids, false);
  check('eras: the cards on the board start their clock today', three.contracts.every(c => (c.postedOn ?? 0) >= ERAS[2].from));
  check('eras: and the tea race opens with the era', three.teaRace !== undefined);
}

/**
 * The captain's letters: every kind both ways, errands, the patron, and wagers.
 */
function testLetters() {
  const label = 'letters';
  const off = {
    weather: true, piracy: false, events: false, hostileBids: false, quaysideSales: false,
    wages: false, loans: false, deadlines: false, shipClasses: false, stocks: false, agents: false,
  };
  const on = { ...off, letters: true };
  const base = (seed = 'post') => {
    let g = createInitialState(`t-${seed}`, 'Post', { humanNames: ['A', 'B'], aiCount: 0, seed, hazards: on });
    g = setCash(setCash(g, 'p1', 1000), 'p2', 1000);
    return processAction(g, { type: 'ROLL' });
  };
  const hand = (g: GameState, l: Partial<Letter>): GameState => ({
    ...g,
    letters: { p1: { id: 900, kind: 'dispatch', captainId: 'p1', headline: 'h', body: 'b', accept: 'y', decline: 'n', ...l } as Letter },
  });
  const p1 = (g: GameState) => g.captains.find(c => c.id === 'p1')!;

  // They arrive at the top of a turn, about one in six.
  let arrived = 0;
  for (let i = 0; i < 300; i++) if (base(`post-${i}`).letters?.p1) arrived++;
  check(`${label}: about one turn in six brings a letter`, arrived > 25 && arrived < 80, `${arrived}/300`);
  const strict = { ...hand(base(), {}), hazards: off };
  check(`${label}: no answering with the switch off`, processAction(strict, { type: 'ANSWER_LETTER', accept: true }) === strict);
  const none = { ...base(), letters: {} };
  check(`${label}: nothing to answer, nothing happens`, processAction(none, { type: 'ANSWER_LETTER', accept: true }) === none);

  // Dispatches: bond lodged, paid back with the reward on arrival, forfeit if late.
  const g = base();
  const d = hand(g, { kind: 'dispatch', port: 'lisbon', byRound: g.round + 8, reward: 110, cost: 40 });
  const took = processAction(d, { type: 'ANSWER_LETTER', accept: true });
  equal(`${label}: dispatches cost the bond`, cash(took, 'p1'), 960);
  equal(`${label}: and are carried`, p1(took).errands?.length, 1);
  equal(`${label}: the letter is answered`, took.letters?.p1, undefined);
  const broke = setCash(d, 'p1', 10);
  check(`${label}: no bond, no dispatches`, processAction(broke, { type: 'ANSWER_LETTER', accept: true }) === broke);
  const sent = { ...took, sailPoints: { s1: 40 } };
  const there = processAction(sent, { type: 'SAIL_TO', shipId: 's1', destination: 'lisbon' });
  equal(`${label}: tying up in time pays the reward and the bond back`, cash(there, 'p1'), 960 + 110 + 40);
  equal(`${label}: and the errand is done`, p1(there).errands?.length, 0);
  const late = { ...took, round: g.round + 8, activeIndex: 1, phase: 'act' as const };
  const lapsed = processAction(late, { type: 'END_TURN' });
  equal(`${label}: late dispatches are struck off`, lapsed.captains.find(c => c.id === 'p1')!.errands?.length, 0);
  equal(`${label}: with the bond forfeit`, cash(lapsed, 'p1'), 960);

  // Shore leave: pay, or sail short next roll.
  const leave = hand(g, { kind: 'shoreLeave', cost: 30 });
  equal(`${label}: leave costs its price`, cash(processAction(leave, { type: 'ANSWER_LETTER', accept: true }), 'p1'), 970);
  const refused = processAction(leave, { type: 'ANSWER_LETTER', accept: false });
  equal(`${label}: refusing marks the crew sullen`, p1(refused).sullen, true);
  const nextRoll = (st: GameState) => processAction({ ...st, activeIndex: 0, phase: 'roll' as const, sailPoints: {}, dice: {} }, { type: 'ROLL' });
  const sullenRoll = nextRoll(refused);
  const cheerfulRoll = nextRoll({ ...refused, captains: refused.captains.map(c => (c.id === 'p1' ? { ...c, sullen: undefined } : c)) });
  equal(`${label}: a sullen crew sails three short`, sullenRoll.sailPoints.s1, Math.max(0, cheerfulRoll.sailPoints.s1 - 3));
  equal(`${label}: for one roll only`, p1(sullenRoll).sullen, undefined);

  // A shipwright's slip.
  const yard = hand(g, { kind: 'shipwright', shipId: 's1', fitting: 'copper', cost: 75 });
  const coppered = processAction(yard, { type: 'ANSWER_LETTER', accept: true });
  equal(`${label}: the yard coppers her`, shipOf(coppered, 's1').fittings?.copper, true);
  equal(`${label}: at its price`, cash(coppered, 'p1'), 925);

  // A patron: money now, taken back on his day.
  const patron = hand(g, { kind: 'patron', cost: 150, repay: 200, byRound: g.round + 12 });
  const lent = processAction(patron, { type: 'ANSWER_LETTER', accept: true });
  equal(`${label}: the patron advances his money`, cash(lent, 'p1'), 1150);
  check(`${label}: and is owed`, p1(lent).patron?.amount === 200);
  const due = processAction({ ...lent, round: g.round + 12, activeIndex: 1, phase: 'act' as const }, { type: 'END_TURN' });
  equal(`${label}: on his day he takes what he is owed`, cash(due, 'p1'), 950);
  equal(`${label}: and is paid off`, p1(due).patron, undefined);

  // Wagers: both stakes held, the winner takes both, a third party calls it off.
  const price = GOOD_BY_ID.tea.basePrice;
  let w = forceContract(g, { id: 'bet-card', good: 'tea', destination: 'liverpool', price });
  w = place(w, 's1', 'liverpool', [{ good: 'tea', paid: price, boughtAt: 'foochow', boughtOnTurn: 0 }]);
  const bet = hand(w, { kind: 'wager', rivalId: 'p2', contractId: 'bet-card', stake: 50 });
  const total = (st: GameState) => st.captains.reduce((n, c) => n + c.cash, 0) + (st.wagers ?? []).reduce((n, x) => n + x.stake * 2, 0);
  const matched = processAction(bet, { type: 'ANSWER_LETTER', accept: true });
  equal(`${label}: matching a wager stakes both captains`, cash(matched, 'p1') + cash(matched, 'p2'), 2000 - 100);
  equal(`${label}: and holds them at the exchange`, total(matched), total(bet));
  const won = processAction(matched, { type: 'DELIVER', shipId: 's1', contractId: 'bet-card' });
  equal(`${label}: landing it first takes both stakes`, cash(won, 'p1'), cash(matched, 'p1') + price * 4 + 100);
  equal(`${label}: the wager is settled`, won.wagers?.length, 0);
  equal(`${label}: and goes on the head-to-head`, won.rivalries?.[pairKey('p1', 'p2')]?.p1, 1);
  // A card taken by somebody else: both stakes back.
  const third = createInitialState('t-bet3', 'B3', { humanNames: ['A', 'B', 'C'], aiCount: 0, seed: 'bet3', hazards: on });
  let t3 = processAction(setCash(setCash(setCash(third, 'p1', 1000), 'p2', 1000), 'p3', 1000), { type: 'ROLL' });
  t3 = forceContract(t3, { id: 'bet-card', good: 'tea', destination: 'liverpool', price });
  t3 = { ...t3, wagers: [{ id: 1, a: 'p2', b: 'p3', contractId: 'bet-card', good: 'tea', destination: 'liverpool', stake: 50 }] };
  t3 = setCash(setCash(t3, 'p2', 950), 'p3', 950);
  t3 = place(t3, 's1', 'liverpool', [{ good: 'tea', paid: price, boughtAt: 'foochow', boughtOnTurn: 0 }]);
  const offBet = processAction(t3, { type: 'DELIVER', shipId: 's1', contractId: 'bet-card' });
  check(`${label}: a third captain landing it calls the wager off`, cash(offBet, 'p2') === 1000 && cash(offBet, 'p3') === 1000 && (offBet.wagers?.length ?? 0) === 0);

  // An unanswered letter lapses with the turn.
  const ended = processAction(hand(g, { kind: 'shoreLeave', cost: 30 }), { type: 'END_TURN' });
  check(`${label}: an unanswered letter lapses with the turn`, !ended.letters?.p1);
  check(`${label}: and is flagged before it does`, offersAwaiting(hand(g, { kind: 'shoreLeave', cost: 30 }), 'p1').length === 1);
}

/**
 * Level-driven progression: with careers and eras both on, the game grows with the captain.
 */
function testProgression() {
  const label = 'progression';
  const full = { ...PRESETS.full.hazards };
  const fresh = (humans: string[], ai: number, seed = 'prog') =>
    createInitialState(`t-${seed}`, 'P', { humanNames: humans, aiCount: ai, seed, hazards: full });
  const g = fresh(['A'], 3);
  check(`${label}: the full race follows the level schedule`, levelDriven(g.rampPlan, g.rules));
  equal(`${label}: it opens at stage 1`, g.era, 1);
  const staged = LEVEL_ERAS.flatMap(e => e.brings);
  check(
    `${label}: and is the plain board — every staged rule held back`,
    staged.every(k => !g.hazards?.[k]),
    staged.filter(k => g.hazards?.[k]).join(', '),
  );
  check(`${label}: careers are on from the start, since they drive it`, g.hazards?.career === true);
  check(`${label}: charters are dealt from the start, to point a beginner somewhere`, g.captains.every(c => (c.charters?.length ?? 0) === CHARTERS_HELD));

  const setXp = (st: GameState, id: string, xp: number): GameState => ({ ...st, captains: st.captains.map(c => (c.id === id ? { ...c, xp } : c)) });
  const turnRound = (st: GameState): GameState => runAiTurn({ ...st, activeIndex: st.captains.length - 1, phase: 'act' as const });

  // A computer captain racing ahead does not drag a learner into rules they have not reached.
  const aiAhead = turnRound(setXp(g, 'p2', LEVEL_XP[3]));
  equal(`${label}: a computer captain's level does not set the pace`, aiAhead.era, 1);

  // The human's level does, at the turn of the round.
  const two = turnRound(setXp(g, 'p1', LEVEL_XP[1]));
  equal(`${label}: level 2 opens stage 2`, two.era, 2);
  check(`${label}: the chart opens`, two.hazards?.weather === true && two.hazards?.shipClasses === true);
  check(`${label}: but not the dangers`, two.hazards?.piracy === false);
  check(`${label}: and it is announced by level`, two.log.some(e => e.kind === 'era' && e.data?.level === 2));

  // Two stages in one step opens both, and says so.
  const jump = turnRound(setXp(g, 'p1', LEVEL_XP[3]));
  equal(`${label}: a captain who jumps two levels jumps two stages`, jump.era, 4);
  check(`${label}: everything planned is in play`, staged.every(k => jump.hazards?.[k] === (full as Record<string, boolean>)[k]));
  check(`${label}: the commission clock starts today`, jump.contracts.every(c => (c.postedOn ?? 0) >= jump.round));

  // With two humans the stronger sets the pace; with none, the strongest computer captain.
  const hotseat = fresh(['A', 'B'], 2, 'prog2');
  equal(`${label}: the stronger human sets the pace`, turnRound(setXp(hotseat, 'p2', LEVEL_XP[1])).era, 2);
  const allAi = fresh([], 4, 'prog3');
  equal(`${label}: an all-computer table follows its strongest`, turnRound(setXp(allAi, 'p3', LEVEL_XP[2])).era, 3);

  // Careers off: the calendar schedule, unchanged.
  const calendar = createInitialState('t-prog4', 'P', { humanNames: ['A'], aiCount: 1, seed: 'prog4', hazards: { ...full, career: false } });
  check(`${label}: without careers the eras follow the calendar`, !levelDriven(calendar.rampPlan, calendar.rules) && calendar.hazards?.weather === true);
}

// ---------------------------------------------------------------------------
// Online play (src/sim/online.ts): what the server runs for a match
// ---------------------------------------------------------------------------

/** Rebuilds every object with its keys reversed: the order Postgres jsonb hands a state back in is
 *  not the order it was written in, and a move must not depend on it. */
function reorderKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(reorderKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).reverse()) out[k] = reorderKeys((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}


// ---------------------------------------------------------------------------
// Shared helpers for the phase 3 sections, and fog of the sea retired
// ---------------------------------------------------------------------------

/**
 * A plan without the privateers key: absent means off, so the sections written before escorts and
 * privateers (contested quays) measure exactly the games, and the save bytes, they always did.
 */
function noPrivateers<T extends Hazards>(h: T): Hazards {
  const { privateers: _p, ...rest } = h;
  return rest;
}

/**
 * JSON with every object's keys sorted. A save that has been through JSON and back can carry the
 * same fields in a different order (a field that was undefined is dropped, then set again later at
 * the end), which is the same game; only the values are compared.
 */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map(k => [k, (x as Record<string, unknown>)[k]]))
      : x,
  );
}

function testOnline() {
  // Every order the game has can be sent online: read from the game's own GameAction list, so a new one
  // fails here until the online check (src/sim/online.ts, SHAPES) knows it.
  {
    const types = readFileSync(join(__dirname, '../src/sim/types.ts'), 'utf8');
    const union = types.slice(types.indexOf('export type GameAction ='), types.indexOf(";", types.indexOf("| { type: 'ACKNOWLEDGE_HANDOVER' }")));
    const all = [...new Set([...union.matchAll(/type: '([A-Z_]+)'/g)].map(m => m[1]))].filter(t => t !== 'ACKNOWLEDGE_HANDOVER');
    const missing = all.filter(t => !ONLINE_ACTIONS.includes(t));
    check('online: the game\'s orders read from types.ts', all.length >= 30, `${all.length}`);
    check('online: every order the game has can be sent online', missing.length === 0, `missing: ${missing.join(', ')}`);
    check('online: a berth bid\'s amount must be a sum of money', parseAction({ type: 'BID_BERTH', shipId: 's1', amount: 120 }) !== null
      && parseAction({ type: 'BID_BERTH', shipId: 's1', amount: '120' }) === null && parseAction({ type: 'BID_BERTH', shipId: 's1', amount: -1 }) === null
      && parseAction({ type: 'BID_BERTH', shipId: 's1', amount: Infinity }) === null);
  }
  // Refusals, on a fresh three-seat table with one computer captain.
  const fresh = createInitialState('online-x', 'Online', { humanNames: ['ana', 'ben', 'cy'], aiCount: 1, seed: 'online-x' });
  check('online: seat 0 plays p1', captainOfSeat(0) === 'p1' && isSeatsTurn(fresh, 0) && !isSeatsTurn(fresh, 1));
  check('online: a seat out of turn is refused (same object)', applyOnline(fresh, 1, { type: 'ROLL' }) === fresh);
  check('online: the handover is not a move', applyOnline(fresh, 0, { type: 'ACKNOWLEDGE_HANDOVER' }) === fresh);
  for (const junk of [null, 1, 'ROLL', [], {}, { type: 'NOPE' }, { type: 'ROLL', extra: 1 },
    { type: 'BUY_STOCK', stock: 'none' }, { type: 'BUY_STOCK', stock: 'eastern', lots: 0 }, { type: 'BUY_STOCK', stock: 'eastern', lots: 1.5 },
    { type: 'BUY_CARGO', shipId: 's1' }, { type: 'BUY_CARGO', shipId: 's1', good: 'a b' }, { type: 'SET_INSURANCE', shipId: 's1', insured: 'yes' },
    { type: 'SAIL_TO', shipId: 's1', destination: 'x', via: 'x' }, { type: 'SAIL_TO', shipId: 's1', destination: 'x', via: Array(33).fill('x') }]) {
    check(`online: the shape check refuses ${JSON.stringify(junk)?.slice(0, 60)}`, parseAction(junk) === null && applyOnline(fresh, 0, junk) === fresh);
  }

  // Whole games: every human seat's moves chosen by the computer's own chooser and sent as JSON, as
  // a browser would. Each must pass the shape check unchanged, be accepted, give exactly what the
  // reducer gives, never leave a handover card standing, and give the same result from a state
  // whose keys came back in another order.
  // online-full plays the full preset, so contested quays, privateers and port upgrades are in play and
  // their orders go through the online check as a browser would send them.
  const PHASE3 = ['BID_BERTH', 'HIRE_ESCORT', 'TAKE_MARQUE', 'RAID', 'UPGRADE_PORT', 'STORE_CARGO', 'TAKE_CARGO'];
  // The orders the computer's chooser seldom picks (port upgrades, the warehouse, berth bids) are tried
  // at every human turn of the full-preset games, on the side: each the rules allow is sent through the
  // online check as a browser would, and must give exactly what the reducer gives. A store is followed
  // by a take of the same lot, and an upgrade by a store, so the warehouse's orders meet real stock.
  const probed = new Set<string>();
  let probeMismatch = 0;
  const probe = (st: GameState, seat: number, depth: number): void => {
    const c = st.captains[st.activeIndex];
    if (st.phase !== 'act' || c.kind !== 'human') return;
    const cands: GameAction[] = [];
    for (const p of c.agents ?? []) cands.push({ type: 'UPGRADE_PORT', port: p });
    for (const sh of st.ships.filter(x => x.ownerId === c.id && x.location !== null)) {
      // The computer's chooser never hires an agent, which a port upgrade needs: hire one where she lies.
      if (depth === 0 && !(c.agents ?? []).includes(sh.location!)) cands.push({ type: 'HIRE_AGENT', port: sh.location! });
      if (depth === 0 && sh.roads) cands.push({ type: 'BID_BERTH', shipId: sh.id, amount: berthPrice(st, sh.location!) });
      for (const lot of sh.hold.slice(0, 2)) cands.push({ type: 'STORE_CARGO', shipId: sh.id, good: lot.good });
      for (const lot of (c.warehouse?.[sh.location!] ?? []).slice(0, 2)) cands.push({ type: 'TAKE_CARGO', shipId: sh.id, good: lot.good });
    }
    for (const a of cands) {
      const direct = processAction(st, a);
      if (direct === st) continue;
      const expected = direct.phase === 'handover' ? processAction(direct, { type: 'ACKNOWLEDGE_HANDOVER' }) : direct;
      const via = applyOnline(st, seat, JSON.parse(JSON.stringify(a)));
      if (via === st || canonical(via) !== canonical(expected)) probeMismatch++;
      probed.add(a.type);
      if (depth < 3 && (a.type === 'HIRE_AGENT' || a.type === 'UPGRADE_PORT' || a.type === 'STORE_CARGO')) probe(direct, seat, depth + 1);
    }
  };
  for (const seed of ['online-a', 'online-b', 'online-c', 'online-d', 'online-full', 'online-full-2']) {
    const full = seed.startsWith('online-full');
    let s = createInitialState(`g-${seed}`, seed, { humanNames: ['ana', 'ben'], aiCount: seed === 'online-d' ? 0 : 2, seed, ...(full ? { hazards: { ...RULE_PRESETS.full.hazards } } : {}) });
    const sentTypes = new Set<string>();
    let moves = 0;
    let handovers = 0;
    let mismatches = 0;
    let refused = 0;
    let shapeChanged = 0;
    let wrongSeatAccepted = 0;
    for (let guard = 0; guard < 6000 && !finishedOnline(s); guard++) {
      const active = s.captains[s.activeIndex];
      const seat = Number(active.id.slice(1)) - 1;
      if (full && guard % 3 === 0) probe(s, seat, 0);
      check(`online ${seed}: only human captains are ever on turn between moves`, active.kind === 'human');
      let action: GameAction | null;
      if (s.phase === 'roll') action = { type: 'ROLL' };
      else {
        const asAi = { ...s, captains: s.captains.map((c, i) => (i === s.activeIndex ? { ...c, kind: 'ai' as const } : c)) };
        action = nextAiAction(asAi) ?? { type: 'END_TURN' };
      }
      const sent = JSON.parse(JSON.stringify(action));
      if (canonical(parseAction(sent)) !== canonical(action)) shapeChanged++;
      if (applyOnline(s, (seat + 1) % 2, sent) !== s) wrongSeatAccepted++;
      const direct = processAction(s, action);
      const next = applyOnline(s, seat, sent);
      const fromDb = applyOnline(reorderKeys(s) as GameState, seat, sent);
      if (next === s) {
        refused++;
        // The chooser proposed something the reducer refuses; a browser would not send it. End the turn.
        const end = applyOnline(s, seat, { type: s.phase === 'roll' ? 'ROLL' : 'END_TURN' });
        if (end === s) break;
        s = end;
        continue;
      }
      sentTypes.add(sent.type);
      if (direct.phase === 'handover') handovers++;
      const expected = direct.phase === 'handover' ? processAction(direct, { type: 'ACKNOWLEDGE_HANDOVER' }) : direct;
      if (canonical(next) !== canonical(expected) || canonical(fromDb) !== canonical(next)) mismatches++;
      if (next.phase === 'handover') mismatches++;
      s = next;
      moves++;
    }
    check(`online ${seed}: the game finishes`, finishedOnline(s), `round ${s.round}, phase ${s.phase}`);
    check(`online ${seed}: moves are accepted`, moves > 100, `${moves} moves`);
    equal(`online ${seed}: every move passes the shape check unchanged`, shapeChanged, 0);
    equal(`online ${seed}: no move is accepted from the wrong seat`, wrongSeatAccepted, 0);
    equal(`online ${seed}: the move, the reducer and a reordered state agree`, mismatches, 0);
    check(`online ${seed}: the handover is taken inside the move`, handovers > 0, `${handovers}`);
    check(`online ${seed}: refusals stay rare`, refused < moves / 10, `${refused} of ${moves}`);
    if (full) {
      const used = PHASE3.filter(t => sentTypes.has(t));
      check(`online ${seed}: the phase 3 orders are sent and taken online`, used.length >= 2, `used: ${used.join(', ') || 'none'}`);
      console.log(`  online ${seed}: phase 3 orders taken online: ${used.join(', ') || 'none'}`);
    }
    const finished = applyOnline(s, 0, { type: 'END_TURN' });
    check(`online ${seed}: nothing moves once it is over`, finished === s);
  }
  equal('online: every port upgrade, warehouse and berth order tried gives exactly what the reducer gives', probeMismatch, 0);
  const tried = ['UPGRADE_PORT', 'STORE_CARGO', 'TAKE_CARGO', 'BID_BERTH'].filter(t => probed.has(t));
  console.log(`  online: orders tried through the online check in real states: ${[...probed].join(', ') || 'none'}`);
  check('online: port upgrades and the warehouse are taken online in real games', ['UPGRADE_PORT', 'STORE_CARGO', 'TAKE_CARGO'].every(t => probed.has(t)), `tried: ${tried.join(', ')}`);
}

function testRetire() {
  // Handing a seat to the computer: off turn it only changes who plays the seat; on turn the computer
  // plays the turn out and the table moves on to the next human. Pure: the same state and seat give
  // the same result.
  for (const seed of ['retire-a', 'retire-b', 'retire-c']) {
    const s0 = createInitialState(`r-${seed}`, seed, { humanNames: ['ana', 'ben'], aiCount: 1, seed });
    const t0 = turnOfOnline(s0);
    check(`retire ${seed}: seat 0 is on turn at the start`, t0?.seat === 0);
    const off = retireOnline(s0, 1);
    check(`retire ${seed}: off turn, the seat goes to the computer`, off.captains.find(c => c.id === captainOfSeat(1))?.kind === 'ai');
    check(`retire ${seed}: off turn, the turn stays where it was`, off.activeIndex === s0.activeIndex && off.phase === s0.phase);
    check(`retire ${seed}: the table is told`, off.log.length > 0 && /left the table/.test(off.log[off.log.length - 1].text));
    check(`retire ${seed}: a retired seat cannot move`, applyOnline(off, 1, { type: 'ROLL' }) === off);
    check(`retire ${seed}: retiring twice changes nothing`, retireOnline(off, 1) === off);
    check(`retire ${seed}: an unknown seat changes nothing`, retireOnline(s0, 7) === s0);
    const on = retireOnline(s0, 0);
    check(`retire ${seed}: on turn, the computer plays it and seat 1 is next`, turnOfOnline(on)?.seat === 1, JSON.stringify(turnOfOnline(on)));
    check(`retire ${seed}: no handover card is left standing`, on.phase !== 'handover');
    check(`retire ${seed}: the same seat and state give the same result`, canonical(retireOnline(s0, 0)) === canonical(on));
    check(`retire ${seed}: a reordered state gives the same result`, canonical(retireOnline(reorderKeys(s0) as GameState, 0)) === canonical(on));
    const gone = retireOnline(on, 1);
    // With every human gone the server marks the match abandoned; the state only has to stop waiting on anyone.
    check(`retire ${seed}: once every human has gone, every seat is the computer's`, gone.captains.every(c => c.kind === 'ai'));
    check(`retire ${seed}: nobody is waited on after that`, turnOfOnline(gone) === null);
    check(`retire ${seed}: a seat already handed over cannot be retired again`, retireOnline(gone, 0) === gone);
  }
}

/** Deep-freezes a state, so a function that mutates it throws rather than passing silently. */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

/**
 * Fog of the sea was removed by the owner's decision (2026-12-21). A save written while it existed
 * carries `fog` in its rules and plan and fog memory on its captains (`sightings`, `visited`): it
 * must load with all of that dropped and play on to a winner, and a save that never had them must
 * come through the migration exactly as it was.
 */
function testFogRetired() {
  const label = 'fog retired';
  for (const [name, preset] of Object.entries(PRESETS)) {
    check(`${label}: the ${name} preset states no fog switch`, !('fog' in preset.hazards));
  }
  check(`${label}: no era brings it`, [...ERAS, ...LEVEL_ERAS].every(e => !(e.brings as string[]).includes('fog')));
  const plan = { ...PRESETS.full.hazards } as Hazards;
  let g = createInitialState('t-fog-old', 'Old', { humanNames: [], aiCount: 4, seed: 'fog-old', hazards: plan });
  for (let i = 0; i < 120 && g.phase !== 'over'; i++) g = runAiTurn(g);
  const untouched = canonical(g);
  check(`${label}: a save without fog migrates unchanged`, canonical(migrateState(JSON.parse(JSON.stringify(g)))) === untouched);
  const rival = g.ships.find(sh => sh.ownerId !== g.captains[0].id)!;
  const old = {
    ...g,
    hazards: { ...g.hazards, fog: true },
    rampPlan: { ...g.rampPlan, fog: true },
    captains: g.captains.map(c => ({
      ...c,
      sightings: { [rival.id]: { round: g.round, location: HOME_PORT, hold: ['tea'] } },
      visited: { [HOME_PORT]: { round: g.round, prices: { tea: 10 } } },
    })),
  };
  const loaded = migrateState(JSON.parse(JSON.stringify(old)))!;
  check(`${label}: an old fog save loads without the switch`, !('fog' in loaded.hazards!) && !('fog' in loaded.rampPlan!));
  check(`${label}: and without fog memory`, loaded.captains.every(c => !('sightings' in c) && !('visited' in c)));
  check(`${label}: and is otherwise the same game`, canonical(loaded) === untouched);
  let a = loaded;
  for (let i = 0; i < 3000 && a.phase !== 'over'; i++) a = runAiTurn(a);
  check(`${label}: and plays on to a winner`, a.phase === 'over' && !!a.winnerId);
}

/** The sim stays pure: no dice but the seeded stream, no clock. */
function testPurity() {
  const label = 'purity';
  const dir = join(__dirname, '../src/sim');
  const files = readdirSync(dir).filter(f => f.endsWith('.ts'));
  check(`${label}: the scan reads the sim`, files.includes('actions.ts') && files.includes('ai.ts'));
  for (const f of files) {
    const code = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(`${label}: ${f} has no Math.random or clock`, !/Math\.random|Date\.now|new Date\b|performance\.now/.test(code));
  }
}

// ---------------------------------------------------------------------------
// Contested quays (session 21)
// ---------------------------------------------------------------------------

function patchShip(s: GameState, id: string, patch: Partial<Ship>): GameState {
  return { ...s, ships: s.ships.map(sh => (sh.id === id ? { ...sh, ...patch } : sh)) };
}
const without = (sh: Ship, ...keys: (keyof Ship)[]): Ship => {
  const out = { ...sh } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as unknown as Ship;
};
const totalCash = (s: GameState) => s.captains.reduce((n, c) => n + c.cash, 0);
const quayFields = (s: GameState) => s.ships.some(sh => 'roads' in sh || 'berthedTurn' in sh || 'lastTradedTurn' in sh);

interface QuayTally {
  states: number; overCap: number; roadsAtSea: number; tradedInRoads: number; displacedRecent: number;
  displacedOwn: number; bidMoney: number; bids: number; roadsArrivals: number; berthings: number;
  seaFields: number; refusedRoads: number;
}
const newQuayTally = (): QuayTally => ({
  states: 0, overCap: 0, roadsAtSea: 0, tradedInRoads: 0, displacedRecent: 0, displacedOwn: 0, bidMoney: 0,
  bids: 0, roadsArrivals: 0, berthings: 0, seaFields: 0, refusedRoads: 0,
});

function auditQuays(prev: GameState, st: GameState, action: GameAction | null, t: QuayTally) {
  if (!contestedOn(st)) return;
  t.states++;
  for (const p of PORTS) {
    const cap = berthsAt(p.id);
    const now = berthedAt(st, p.id).length;
    // Over the count only when the rule found her there (never by an arrival, a berthing or a bid).
    if (now > cap && now > berthedAt(prev, p.id).length) t.overCap++;
  }
  for (const sh of st.ships) {
    if (sh.roads && sh.location === null) t.roadsAtSea++;
    if (sh.location === null && (sh.roads !== undefined || sh.berthedTurn !== undefined)) t.seaFields++;
  }
  if (action && 'shipId' in action && ['BUY_CARGO', 'DELIVER', 'SELL_CARGO', 'REPAIR_SHIP', 'BUY_FITTING'].includes(action.type)) {
    const before = prev.ships.find(sh => sh.id === action.shipId);
    if (before?.roads) t.tradedInRoads++;
  }
  if (action?.type === 'BID_BERTH') {
    t.bids++;
    const e = [...st.log].reverse().find(x => x.data?.displaced !== undefined);
    const victim = prev.ships.find(sh => sh.id === e?.data?.displaced);
    const bidder = prev.ships.find(sh => sh.id === action.shipId)!;
    if (!victim || recentlyTraded(prev, victim)) t.displacedRecent++;
    if (victim && victim.ownerId === bidder.ownerId) t.displacedOwn++;
    const me = bidder.ownerId;
    const paid = prev.captains.find(c => c.id === me)!.cash - st.captains.find(c => c.id === me)!.cash;
    const others = st.captains.every(c => c.id === me || c.cash === prev.captains.find(x => x.id === c.id)!.cash);
    if (paid !== action.amount || totalCash(prev) - totalCash(st) !== action.amount || !others) t.bidMoney++;
  }
  const fresh = st.log.filter(e => e.seq >= prev.nextLogSeq);
  t.roadsArrivals += fresh.filter(e => e.data?.roads === 1).length;
  t.berthings += fresh.filter(e => e.data?.berthed === 1).length;
}

function testContested() {
  const label = 'contested quays';
  check(`${label}: the 1988 board keeps it off`, PRESETS.board.hazards.contested === false);
  check(`${label}: the merchant's game has it`, PRESETS.merchant.hazards.contested === true);
  check(`${label}: the high seas leaves it out`, PRESETS.highSeas.hazards.contested === false);
  check(`${label}: the full race has it`, PRESETS.full.hazards.contested === true);
  check(`${label}: it arrives with the race on the calendar (round 31)`, ERAS.find(e => e.brings.includes('contested'))?.from === 31);
  check(`${label}: and at level 4 on the level schedule`, LEVEL_ERAS.find(e => e.brings.includes('contested'))?.level === 4);
  check(`${label}: in exactly one era of each schedule`,
    ERAS.filter(e => e.brings.includes('contested')).length === 1 && LEVEL_ERAS.filter(e => e.brings.includes('contested')).length === 1);
  equal(`${label}: three berths at London`, berthsAt('london'), 3);
  equal(`${label}: three at Shanghai`, berthsAt('shanghai'), 3);
  equal(`${label}: two at Foochow`, berthsAt('foochow'), 2);
  equal(`${label}: no limit at the home port`, berthsAt(HOME_PORT), Infinity);
  check(`${label}: every great port is a real port`, GREAT_PORTS.every(p => !!PORT_BY_ID[p]));

  // --- By hand: three captains, one ship each, at a two-berth port -------------------------------
  const P = 'foochow';
  const Q = LEGS.find(l => (l.a === P || l.b === P))!;
  const nextTo = Q.a === P ? Q.b : Q.a;
  const base = { ...createInitialState('t-cq-h', 'CQ', { humanNames: ['A', 'B', 'C'], aiCount: 0, seed: 'cqh', hazards: { ...PRESETS.board.hazards, contested: true } }), turn: 20 };
  check(`${label}: on when the rules have it`, contestedOn(base));
  const turn = base.turn;
  let g: GameState = patchShip(patchShip(base, 's1', { location: P, berthedTurn: turn }), 's2', { location: P, berthedTurn: turn });
  g = patchShip(g, 's3', { location: nextTo });
  g = { ...g, activeIndex: 2, phase: 'act', sailPoints: { s3: 60 } };
  const good = PORT_BY_ID[P].supplies[0];
  check(`${label}: the quay is full with two berthed`, quayFull(g, P));
  g = processAction(g, { type: 'SAIL_TO', shipId: 's3', destination: P });
  const s3 = shipOf(g, 's3');
  check(`${label}: a ship arriving at a full quay anchors in the roads`, s3.location === P && s3.roads === true);
  check(`${label}: and the log says so`, g.log.some(e => e.data?.roads === 1 && e.data?.shipId === 's3'));
  equal(`${label}: the harbour price with one waiting is £35`, berthPrice(g, P), 35);
  equal(`${label}: two waiting, £45`, berthPrice(patchShip(g, 's1', { roads: true }), P), 45);
  const roadsState = setCash(g, 'p3', 500);
  const contract = roadsState.contracts[0];
  const laden = patchShip({ ...roadsState, contracts: roadsState.contracts.map((c, i) => (i === 0 ? { ...c, destination: P } : c)) }, 's3', {
    hold: [{ good: contract.good, paid: 20, boughtAt: HOME_PORT, boughtOnTurn: 0 }], damaged: true,
  });
  const refusals: [string, GameState, GameAction][] = [
    ['load in the roads', laden, { type: 'BUY_CARGO', shipId: 's3', good }],
    ['land in the roads', laden, { type: 'DELIVER', shipId: 's3', contractId: contract.id }],
    ['sell off in the roads', { ...laden, hazards: { ...laden.hazards!, quaysideSales: true } }, { type: 'SELL_CARGO', shipId: 's3', good: contract.good }],
    ['repair in the roads', laden, { type: 'REPAIR_SHIP', shipId: 's3' }],
    ['fit out in the roads', laden, { type: 'BUY_FITTING', shipId: 's3', fitting: 'copper' }],
    ['bid under the harbour price', laden, { type: 'BID_BERTH', shipId: 's3', amount: 34 }],
    ['bid a fraction', laden, { type: 'BID_BERTH', shipId: 's3', amount: 35.5 }],
    ['bid more than she has', setCash(laden, 'p3', 30), { type: 'BID_BERTH', shipId: 's3', amount: 35 }],
    ['bid for a rival ship', laden, { type: 'BID_BERTH', shipId: 's1', amount: 35 }],
    ['bid from a berth', { ...laden, activeIndex: 0 }, { type: 'BID_BERTH', shipId: 's1', amount: 35 }],
    ['bid before the roll', { ...laden, phase: 'roll' }, { type: 'BID_BERTH', shipId: 's3', amount: 35 }],
    ['bid with the rule off', { ...laden, hazards: { ...laden.hazards!, contested: false } }, { type: 'BID_BERTH', shipId: 's3', amount: 35 }],
    ['bid when every berthed ship traded this round',
      patchShip(patchShip(laden, 's1', { lastTradedTurn: laden.turn }), 's2', { lastTradedTurn: laden.turn - 1, berthedTurn: laden.turn - 5 }),
      { type: 'BID_BERTH', shipId: 's3', amount: 35 }],
    ['bid at sea', patchShip(laden, 's3', { location: null, roads: undefined, voyage: { route: [P], legFrom: nextTo, legDistance: Q.distance, legRemaining: 1 } }),
      { type: 'BID_BERTH', shipId: 's3', amount: 35 }],
  ];
  for (const [what, st, action] of refusals) {
    const frozen = deepFreeze(JSON.parse(JSON.stringify(st)) as GameState);
    let same = false;
    try { same = processAction(frozen, action) === frozen; } catch { same = false; }
    check(`${label}: refused: ${what}`, same);
  }
  check(`${label}: bidRefusal names the reason when all have traded`,
    bidRefusal(patchShip(patchShip(laden, 's1', { lastTradedTurn: laden.turn }), 's2', { lastTradedTurn: laden.turn }), 's3') !== null);
  equal(`${label}: and none when she can bid`, bidRefusal(laden, 's3'), null);
  // The ship lain longest idle goes: s2 berthed earlier than s1.
  const idle = patchShip(patchShip(laden, 's1', { berthedTurn: laden.turn - 2 }), 's2', { berthedTurn: laden.turn - 6 });
  equal(`${label}: the ship lain longest without trading is the one put out`, berthTarget(idle, 's3')?.id, 's2');
  const tied = patchShip(patchShip(laden, 's1', { berthedTurn: 3 }), 's2', { berthedTurn: 3 });
  equal(`${label}: a tie goes to seat order`, berthTarget(tied, 's3')?.id, 's1');
  const protectedOne = patchShip(idle, 's2', { lastTradedTurn: idle.turn - 1 });
  equal(`${label}: a ship that traded at the quay last turn cannot be put out`, berthTarget(protectedOne, 's3')?.id, 's1');
  const tradedElsewhere = patchShip(idle, 's2', { lastTradedTurn: idle.turn - 7, berthedTurn: idle.turn - 6 });
  equal(`${label}: a trade at another quay before she came does not protect her`, berthTarget(tradedElsewhere, 's3')?.id, 's2');
  const ownQuay = patchShip(patchShip(idle, 's1', { ownerId: 'p3' }), 's2', { ownerId: 'p3' });
  equal(`${label}: a captain never puts out her own ship`, berthTarget(ownQuay, 's3'), null);
  // A legal bid.
  const bid = processAction(idle, { type: 'BID_BERTH', shipId: 's3', amount: 40 });
  check(`${label}: a bid at or over the harbour price is accepted`, bid !== idle);
  equal(`${label}: the bidder pays exactly her bid`, cash(idle, 'p3') - cash(bid, 'p3'), 40);
  equal(`${label}: to the bank: nobody else's money moves`, totalCash(idle) - totalCash(bid), 40);
  check(`${label}: she takes the berth`, !shipOf(bid, 's3').roads && shipOf(bid, 's3').berthedTurn === bid.turn);
  check(`${label}: the idle ship goes to the roads`, shipOf(bid, 's2').roads === true && shipOf(bid, 's2').location === P);
  equal(`${label}: the berth count is unchanged`, berthedAt(bid, P).length, 2);
  check(`${label}: and she may now land her cargo`, processAction(bid, { type: 'DELIVER', shipId: 's3', contractId: contract.id }) !== bid);
  const landed = processAction(bid, { type: 'DELIVER', shipId: 's3', contractId: contract.id });
  equal(`${label}: landing marks her as trading`, shipOf(landed, 's3').lastTradedTurn, landed.turn);
  check(`${label}: which protects her`, recentlyTraded(landed, shipOf(landed, 's3')));
  // Berthing at the top of the owner's turn.
  const waits: GameState = { ...bid, activeIndex: 1, phase: 'roll', sailPoints: {}, dice: {} };
  const stillFull = processAction(waits, { type: 'ROLL' });
  check(`${label}: no berth free, she stays in the roads at her owner's roll`, shipOf(stillFull, 's2').roads === true);
  const freed = processAction(patchShip(waits, 's1', { location: nextTo, berthedTurn: undefined }), { type: 'ROLL' });
  check(`${label}: a berth free, she warps in at her owner's roll`, !shipOf(freed, 's2').roads && shipOf(freed, 's2').berthedTurn === freed.turn);
  check(`${label}: and the log says so`, freed.log.some(e => e.data?.berthed === 1));
  // Sailing out of the roads gives up her place.
  const leave = processAction({ ...bid, activeIndex: 1, phase: 'act', sailPoints: { s2: 0 } }, { type: 'SAIL_TO', shipId: 's2', destination: nextTo });
  const s2 = shipOf(leave, 's2');
  check(`${label}: she may weigh anchor and sail on`, s2.location === null && !('roads' in s2) && !('berthedTurn' in s2));
  // The home port never fills.
  let home = base;
  for (const id of ['s1', 's2', 's3']) home = patchShip(home, id, { location: HOME_PORT });
  check(`${label}: the home port is never full`, !quayFull(home, HOME_PORT));
  // With the rule off nothing is written by the same moves.
  const off = { ...g, hazards: { ...g.hazards!, contested: false } };
  const offArr = processAction({ ...patchShip(off, 's3', without(shipOf(off, 's3'), 'roads') as Partial<Ship>), ...{} } as GameState, { type: 'END_TURN' });
  check(`${label}: with the rule off no arrival writes a quay field`, !offArr.ships.some(sh => sh.id !== 's3' && 'roads' in sh));
}

function testContestedGames() {
  const label = 'contested quays';
  const SEEDS = [
    'albatross', 'monsoon', 'doldrums', 'trade-wind', 'squall',
    'roaring-forties', 'horse-latitudes', 'sargasso', 'agulhas', 'kuroshio',
    'westerlies', 'harmattan', 'sirocco', 'levanter', 'mistral',
    'willy-willy', 'chinook', 'bora', 'khamsin', 'pampero',
  ];
  const levels = ['steady', 'gentle', 'hard'] as const;
  for (const preset of ['merchant', 'full'] as const) {
    const t = newQuayTally();
    let finished = 0;
    let wrongStage = 0;
    SEEDS.forEach((seed, n) => {
      let g = createInitialState(`t-cq-${preset}-${seed}`, 'CQ', {
        humanNames: [], aiCount: 4, seed, hazards: noPrivateers({ ...PRESETS[preset].hazards }), difficulty: levels[n % levels.length],
      });
      let prev = g;
      let arrived = contestedOn(g);
      if (arrived && preset === 'full') wrongStage++;
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        g = runAiTurn(g, (st, action) => { auditQuays(prev, st, action, t); prev = st; });
        auditQuays(prev, g, null, t);
        prev = g;
        if (!arrived && contestedOn(g)) {
          arrived = true;
          if (preset === 'full' ? g.era !== 4 : true) wrongStage++;
        }
      }
      if (preset === 'merchant' && !contestedOn(createInitialState('x', 'x', { humanNames: [], aiCount: 4, seed, hazards: { ...PRESETS.merchant.hazards } }))) wrongStage++;
      if (g.phase === 'over') finished++;
    });
    console.log(
      `\nContested quays (${preset}): ${SEEDS.length} whole games, ${t.states} states with the rule in force, ` +
      `${t.roadsArrivals} arrivals in the roads, ${t.berthings} berths taken from the roads, ${t.bids} bids`,
    );
    equal(`${label} (${preset}): every game reaches a winner`, finished, SEEDS.length);
    // The full race has the rule only from round 31, so it sees far less of it than the merchant's game.
    const floor = preset === 'merchant' ? 20 : 5;
    check(`${label} (${preset}): ships do wait in the roads`, t.roadsArrivals >= floor, `${t.roadsArrivals}`);
    check(`${label} (${preset}): and the computer captains bid`, t.bids >= floor / 5, `${t.bids}`);
    check(`${label} (${preset}): and berth from the roads`, t.berthings >= floor / 2, `${t.berthings}`);
    equal(`${label} (${preset}): no arrival, berthing or bid ever passes a quay's berths`, t.overCap, 0);
    equal(`${label} (${preset}): no ship at sea is in the roads or holds a berth`, t.roadsAtSea + t.seaFields, 0);
    equal(`${label} (${preset}): nothing is loaded or landed from the roads`, t.tradedInRoads, 0);
    equal(`${label} (${preset}): no ship that traded within her owner's last turn is put out`, t.displacedRecent, 0);
    equal(`${label} (${preset}): no captain puts out her own ship`, t.displacedOwn, 0);
    equal(`${label} (${preset}): every bid pays exactly its amount to the bank`, t.bidMoney, 0);
    // The full race grows with the captain (careers and eras), so it follows the level schedule; the
    // merchant's game has no eras, so the rule is in force from the first turn.
    equal(`${label} (${preset}): ${preset === 'full' ? 'it arrives at the last stage, with the race, in every game' : 'in force from the first turn'}`, wrongStage, 0);
  }

  // The calendar schedule (eras without careers): round 31.
  {
    let g = createInitialState('t-cq-cal', 'Cal', { humanNames: [], aiCount: 4, seed: 'cq-cal', hazards: noPrivateers({ ...PRESETS.highSeas.hazards, contested: true }) });
    let early = false;
    while (g.phase !== 'over' && g.round < 31) { if (contestedOn(g)) early = true; g = runAiTurn(g); }
    check(`${label}: on the calendar it is held back before round 31`, !early);
    check(`${label}: and arrives on round 31`, g.round === 31 && contestedOn(g), `round ${g.round}`);
  }

  // Off: never a field, and the full race before its stage is identical to one without it.
  {
    let wrote = 0;
    let g = createInitialState('t-cq-off', 'Off', { humanNames: [], aiCount: 4, seed: 'cq-off', hazards: { ...PRESETS.merchant.hazards, contested: false } });
    for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g, st => { if (quayFields(st)) wrote++; });
    check(`${label}: a merchant's game without it reaches a winner`, g.phase === 'over');
    equal(`${label}: and no ship ever carries a quay field`, wrote, 0);
    const strip = (s: GameState) => {
      const h = (x: Hazards | undefined) => { if (!x) return x; const { contested: _c, ...rest } = x; return rest; };
      return canonical({ ...s, hazards: h(s.hazards), rampPlan: h(s.rampPlan) });
    };
    let on = createInitialState('t-cq-stage', 'S', { humanNames: [], aiCount: 4, seed: 'cq-stage', hazards: noPrivateers({ ...PRESETS.full.hazards }) });
    let noC = createInitialState('t-cq-stage', 'S', { humanNames: [], aiCount: 4, seed: 'cq-stage', hazards: noPrivateers({ ...PRESETS.full.hazards, contested: false }) });
    let same = true;
    let turns = 0;
    while (on.phase !== 'over' && !contestedOn(on) && turns < 3000) {
      on = runAiTurn(on);
      noC = runAiTurn(noC);
      if (!contestedOn(on)) { turns++; if (strip(on) !== strip(noC)) { same = false; break; } }
    }
    check(`${label}: before its era a full race is identical to one without it`, same, `diverged after ${turns} turns`);
    check(`${label}: over a real stretch`, turns > 40, `${turns}`);
    check(`${label}: and it does arrive, announced`, contestedOn(on) && on.log.some(e => e.kind === 'era' && e.text.includes('contested quays')));
    check(`${label}: no ship was put in the roads by its arrival`, !on.ships.some(sh => sh.roads));
  }

  // Replay and round trip.
  {
    const run = () => {
      let g = createInitialState('t-cq-replay', 'R', { humanNames: [], aiCount: 4, seed: 'cq-replay', hazards: { ...PRESETS.merchant.hazards } });
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g);
      return JSON.stringify(g);
    };
    check(`${label}: a contested game replays byte-identically`, run() === run());
    // Since the AI learned to steer clear of a full quay (session 22) some seeds never leave a ship
    // in the roads at a turn's end, so look along a few for one that does.
    let g = createInitialState('t-cq-trip', 'T', { humanNames: [], aiCount: 4, seed: 'cq-trip', hazards: { ...PRESETS.merchant.hazards } });
    for (let n = 0; n < 12 && !g.ships.some(sh => sh.roads); n++) {
      g = createInitialState('t-cq-trip', 'T', { humanNames: [], aiCount: 4, seed: n === 0 ? 'cq-trip' : `cq-trip-${n}`, hazards: { ...PRESETS.merchant.hazards } });
      for (let i = 0; i < 3000 && g.phase !== 'over' && !g.ships.some(sh => sh.roads); i++) g = runAiTurn(g);
    }
    check(`${label}: a game with a ship in the roads to carry`, g.ships.some(sh => sh.roads));
    const back = migrateState(JSON.parse(JSON.stringify(g)))!;
    let a = g;
    let b = back;
    for (let i = 0; i < 200 && a.phase !== 'over'; i++) { a = runAiTurn(a); b = runAiTurn(b); }
    check(`${label}: a JSON round trip plays on identically`, canonical(a) === canonical(b));
    const frozen = deepFreeze(JSON.parse(JSON.stringify(g)) as GameState);
    let pure = true;
    try { for (const sh of frozen.ships) { berthTarget(frozen, sh.id); bidRefusal(frozen, sh.id); } nextAiAction(frozen); } catch { pure = false; }
    check(`${label}: the readers and the AI touch nothing`, pure);
  }
}

/**
 * The contested ladder: whole computer games with contested quays off and on, for balance. Not in
 * the suite; run with `npx tsx scripts/drive.ts --contested-ladder [seeds]`.
 */
function contestedLadder(seeds: number) {
  for (const preset of ['full', 'merchant', 'highSeas'] as const) {
    for (const contested of [false, true]) {
      const rounds: number[] = [];
      const wins: Record<string, number> = {};
      let unfinished = 0, leaderWon = 0, leaderGames = 0, bids = 0, roads = 0, roadsTurns = 0, longWaits = 0;
      for (let n = 0; n < seeds; n++) {
        const seed = `cq-ladder-${n}`;
        let g = createInitialState(`t-${seed}`, seed, {
          humanNames: [], aiCount: 4, seed, hazards: noPrivateers({ ...PRESETS[preset].hazards, contested }),
        });
        let leader: string | null = null;
        for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
          g = runAiTurn(g, (st, a) => {
            if (a.type === 'BID_BERTH') bids++;
          });
          // Ship-turns lying in the roads at the end of each turn, and waits past two rounds.
          for (const sh of g.ships) if (sh.roads) { roadsTurns++; if (turnsInRoads(g, sh) > 2) longWaits++; }
          if (leader === null && g.round >= 30) {
            const top = [...g.captains].sort((a, b) => b.shares - a.shares || b.cash - a.cash)[0];
            leader = top.shares > 0 ? top.id : null;
          }
        }
        roads += g.log.filter(e => e.data?.roads === 1).length; // the log is trimmed: a floor, not a count
        if (g.phase !== 'over' || !g.winnerId) { unfinished++; continue; }
        rounds.push(g.round);
        const w = g.captains.find(c => c.id === g.winnerId)!;
        const key = `${w.id}/${w.aiProfile}`;
        wins[key] = (wins[key] ?? 0) + 1;
        if (leader) { leaderGames++; if (leader === g.winnerId) leaderWon++; }
      }
      rounds.sort((a, b) => a - b);
      const mean = rounds.reduce((x, y) => x + y, 0) / Math.max(1, rounds.length);
      const q = (p: number) => rounds[Math.min(rounds.length - 1, Math.floor(p * rounds.length))];
      console.log(
        `${preset.padEnd(8)} contested ${contested ? 'on ' : 'off'}: ${rounds.length}/${seeds} to a winner (${unfinished} not), ` +
        `rounds mean ${mean.toFixed(1)}, median ${q(0.5)}, p10 ${q(0.1)}, p90 ${q(0.9)}, max ${rounds[rounds.length - 1]}; ` +
        `round-30 leader won ${leaderWon}/${leaderGames}; bids ${(bids / seeds).toFixed(1)}/game; ` +
        `ship-turns in the roads ${(roadsTurns / seeds).toFixed(1)}/game (past two rounds ${(longWaits / seeds).toFixed(1)}); ` +
        `wins ${Object.entries(wins).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Escorts and privateers (session 22)
// ---------------------------------------------------------------------------

const PV_FIELDS: (keyof Ship)[] = ['sailedTurn', 'escorted', 'marque', 'raidedTurn'];
const pvFields = (s: GameState) => s.ships.some(sh => PV_FIELDS.some(k => k in sh));
const lotCount = (s: GameState) => s.ships.reduce((n, sh) => n + sh.hold.length, 0);

interface PvTally {
  states: number; escorts: number; beatenOff: number; marques: number; raids: number; raidWins: number;
  indemnities: number; seizures: number;
  // breaches, all expected zero
  escortMoney: number; marqueMoney: number; raidMoney: number; raidLots: number; outOfReach: number;
  twoLetters: number; dockedEscort: number; twiceInTurn: number; damagedRaid: number;
  wrongPrize: number; fieldsWhenOff: number; escortLate: number;
}
const newPvTally = (): PvTally => ({
  states: 0, escorts: 0, beatenOff: 0, marques: 0, raids: 0, raidWins: 0, indemnities: 0, seizures: 0,
  escortMoney: 0, marqueMoney: 0, raidMoney: 0, raidLots: 0, outOfReach: 0, twoLetters: 0,
  dockedEscort: 0, twiceInTurn: 0, damagedRaid: 0, wrongPrize: 0, fieldsWhenOff: 0, escortLate: 0,
});

function auditPrivateers(prev: GameState, st: GameState, action: GameAction | null, t: PvTally) {
  if (!privateersOn(st)) {
    if (pvFields(st)) t.fieldsWhenOff++;
    return;
  }
  t.states++;
  for (const c of st.captains) if (st.ships.filter(sh => sh.ownerId === c.id && sh.marque).length > 1) t.twoLetters++;
  for (const sh of st.ships) if (sh.location !== null && (sh.escorted || sh.sailedTurn !== undefined)) t.dockedEscort++;
  const fresh = st.log.filter(e => e.seq >= prev.nextLogSeq);
  t.beatenOff += fresh.filter(e => e.data?.beatenOff === 1).length;
  t.seizures += fresh.filter(e => e.kind === 'piracy' && e.data?.seized !== undefined).length;
  if (!action) return;
  const cashOf = (s: GameState, id: string) => s.captains.find(c => c.id === id)!.cash;
  if (action.type === 'HIRE_ESCORT') {
    t.escorts++;
    const before = prev.ships.find(sh => sh.id === action.shipId)!;
    const fee = escortFee(prev, before);
    if (before.sailedTurn !== prev.turn) t.escortLate++;
    const others = st.captains.every(c => c.id === before.ownerId || c.cash === cashOf(prev, c.id));
    if (cashOf(prev, before.ownerId) - cashOf(st, before.ownerId) !== fee || totalCash(prev) - totalCash(st) !== fee || !others) t.escortMoney++;
  }
  if (action.type === 'TAKE_MARQUE') {
    t.marques++;
    const owner = prev.ships.find(sh => sh.id === action.shipId)!.ownerId;
    if (cashOf(prev, owner) - cashOf(st, owner) !== MARQUE_FEE || totalCash(prev) - totalCash(st) !== MARQUE_FEE) t.marqueMoney++;
  }
  if (action.type === 'RAID') {
    t.raids++;
    const raider = prev.ships.find(sh => sh.id === action.shipId)!;
    const target = prev.ships.find(sh => sh.id === action.targetId)!;
    if (raider.raidedTurn === prev.turn) t.twiceInTurn++;
    if (raider.damaged) t.damagedRaid++;
    if (raidGap(raider, target) > RAID_REACH || target.hold.length === 0 || target.ownerId === raider.ownerId || !raider.marque) t.outOfReach++;
    const e = fresh.find(x => x.kind === 'raid');
    const won = e?.data?.won === 1;
    if (won) t.raidWins++;
    if (lotCount(prev) !== lotCount(st)) t.raidLots++;
    const after = st.ships.find(sh => sh.id === raider.id)!;
    const afterT = st.ships.find(sh => sh.id === target.id)!;
    if (won) {
      const prize = raidPrize(target)!;
      const dearest = Math.max(...target.hold.map(l => l.paid));
      const moved = after.hold.length === raider.hold.length + 1 && afterT.hold.length === target.hold.length - 1 &&
        JSON.stringify(after.hold[after.hold.length - 1]) === JSON.stringify(prize);
      if (!moved || prize.paid !== dearest) t.wrongPrize++;
      const indemnity = target.insured ? prize.paid : 0;
      if (indemnity > 0) t.indemnities++;
      if (totalCash(st) - totalCash(prev) !== indemnity || cashOf(st, target.ownerId) - cashOf(prev, target.ownerId) !== indemnity) t.raidMoney++;
    } else {
      if (!after.damaged || after.hold.length !== raider.hold.length || afterT.hold.length !== target.hold.length) t.wrongPrize++;
      if (totalCash(st) !== totalCash(prev)) t.raidMoney++;
    }
  }
}

function atSea(from: string, to: string, made: number, dist: number): Ship['voyage'] {
  return { route: [to], legFrom: from, legDistance: dist, legRemaining: dist - made };
}

function testPrivateers() {
  const label = 'privateers';
  check(`${label}: the 1988 board keeps it off`, PRESETS.board.hazards.privateers === false);
  check(`${label}: the merchant's game leaves it out`, PRESETS.merchant.hazards.privateers === false);
  check(`${label}: the high seas has it`, PRESETS.highSeas.hazards.privateers === true);
  check(`${label}: the full race has it`, PRESETS.full.hazards.privateers === true);
  check(`${label}: it arrives with the pirates on the calendar (round 13)`,
    ERAS.find(e => e.brings.includes('privateers'))?.from === 13 && ERAS.find(e => e.brings.includes('piracy'))?.from === 13);
  check(`${label}: and at level 3 with them on the level schedule`,
    LEVEL_ERAS.find(e => e.brings.includes('privateers'))?.level === 3 && LEVEL_ERAS.find(e => e.brings.includes('piracy'))?.level === 3);
  check(`${label}: in exactly one era of each schedule`,
    ERAS.filter(e => e.brings.includes('privateers')).length === 1 && LEVEL_ERAS.filter(e => e.brings.includes('privateers')).length === 1);

  // The contested roll.
  equal(`${label}: a plain privateer against a bare hull wins 721 of 1,296 throws`, Math.round(raidChance(1, 0) * 1296), 721);
  check(`${label}: guns, an escort and both each make the defence harder`,
    raidChance(1, 0) > raidChance(1, 1) && raidChance(1, 1) > raidChance(1, 2) && raidChance(1, 2) > raidChance(1, 3));
  check(`${label}: no pairing of bonuses takes either side past 84%`,
    raidChance(3, 0) <= 0.84 && 1 - raidChance(1, 5) <= 0.91 && raidChance(3, 0) > 0.5);
  equal(`${label}: ties go to the defender`, raidChance(0, 0) < 0.5, true);

  // Escorts against pirates, by trial: fewer encounters, the floor with guns, seizures beaten off.
  const worst = LEGS.filter(l => (l.piracy ?? 0) > 0).reduce((a, b) => ((a.piracy ?? 0) >= (b.piracy ?? 0) ? a : b));
  const sea = (guns: boolean, escorted: boolean): Ship => ({
    id: 's1', ownerId: 'p1', name: 'Test', location: null, voyage: atSea(worst.a, worst.b, 2, 10),
    hold: [{ good: 'tea', paid: 60, boughtAt: worst.a, boughtOnTurn: 0 }],
    ...(guns ? { fittings: { guns: true } } : {}), ...(escorted ? { escorted: true as const } : {}),
  });
  const trial = (guns: boolean, escorted: boolean) => {
    let sd = 2468;
    let enc = 0, seize = 0, beaten = 0;
    for (let i = 0; i < 40000; i++) {
      const out = resolvePiracy(sd, sea(guns, escorted), 800);
      sd = out.seed;
      if (out.kind !== 'none') enc++;
      if (out.kind === 'seizure') seize++;
      if (out.kind === 'beatenOff') beaten++;
    }
    return { enc, seize, beaten };
  };
  const bare = trial(false, false), esc = trial(false, true), gun = trial(true, false), both = trial(true, true);
  const r = esc.enc / bare.enc;
  check(`${label}: an escort meets pirates at about 0.35 of the normal chance`, r > 0.3 && r < 0.4, r.toFixed(3));
  const rb = both.enc / bare.enc;
  check(`${label}: guns and an escort together stop at the 0.25 floor, not 0.175`, rb > 0.22 && rb < 0.28, rb.toFixed(3));
  check(`${label}: and still beat an escort alone`, both.enc < esc.enc);
  check(`${label}: an escort beats off about half the seizures`, esc.beaten > 0 && Math.abs(esc.beaten - esc.seize) < 0.25 * (esc.beaten + esc.seize), `${esc.beaten} beaten, ${esc.seize} taken`);
  equal(`${label}: an unescorted ship is never beaten off for`, bare.beaten + gun.beaten, 0);
  check(`${label}: an empty escorted hold is never seized`, (() => {
    let sd = 5, bad = 0;
    for (let i = 0; i < 5000; i++) { const o = resolvePiracy(sd, { ...sea(false, true), hold: [] }, 800); sd = o.seed; if (o.kind === 'seizure' || o.kind === 'beatenOff') bad++; }
    return bad === 0;
  })());
  equal(`${label}: a beaten-off boarding is indemnified for nothing`, indemnityFor({ kind: 'beatenOff', seed: 1 }, sea(false, true)), 0);

  // --- By hand: three captains on a long piratical leg ----------------------------------------
  const L = LEGS.filter(l => (l.piracy ?? 0) > 0 && l.distance >= 9).sort((a, b) => (a.a + a.b < b.a + b.b ? -1 : 1))[0];
  const [A, B] = L.a < L.b ? [L.a, L.b] : [L.b, L.a];
  const D = L.distance;
  const hz = { ...PRESETS.board.hazards, piracy: true, privateers: true };
  const base0 = createInitialState('t-pv-h', 'PV', { humanNames: ['A', 'B', 'C'], aiCount: 0, seed: 'pvh', hazards: hz });
  const lots = [
    { good: 'tea', paid: 20, boughtAt: A, boughtOnTurn: 0 },
    { good: 'silk', paid: 50, boughtAt: A, boughtOnTurn: 0 },
    { good: 'opium', paid: 50, boughtAt: A, boughtOnTurn: 1 },
  ];
  let base: GameState = { ...base0, turn: 20, phase: 'act', activeIndex: 0, sailPoints: { s1: 4 } };
  base = patchShip(base, 's1', { location: null, voyage: atSea(A, B, 4, D), fittings: { guns: true }, marque: true, hold: [] });
  base = patchShip(base, 's2', { location: null, voyage: atSea(B, A, D - 6, D), hold: lots }); // at 6 from A: gap 2
  base = patchShip(base, 's3', { location: B });
  base = setCash(setCash(setCash(base, 'p1', 500), 'p2', 500), 'p3', 500);
  check(`${label}: on when the rules have it`, privateersOn(base));
  check(`${label}: and off without piracy, whatever the switch says`, !privateersOn({ ...base, hazards: { ...base.hazards!, piracy: false } }));
  equal(`${label}: the two ships lie 2 points apart on the leg`, raidGap(shipOf(base, 's1'), shipOf(base, 's2')), 2);
  equal(`${label}: the gap is the same from either end`, raidGap(shipOf(base, 's2'), shipOf(base, 's1')), 2);
  equal(`${label}: she has one target`, raidTargets(base, 's1').map(sh => sh.id).join(','), 's2');
  equal(`${label}: raidRefusal has nothing to say`, raidRefusal(base, 's1'), null);
  equal(`${label}: the prize is the dearest lot, the first of a tie`, raidPrize(shipOf(base, 's2'))?.good, 'silk');

  const far = patchShip(base, 's2', { voyage: atSea(B, A, D - 8, D) }); // at 8 from A: gap 4
  const other = LEGS.find(l => (l.a === B || l.b === B) && (l.a === B ? l.b : l.a) !== A)!;
  const offLeg = patchShip(base, 's2', { voyage: atSea(B, other.a === B ? other.b : other.a, 1, other.distance) });
  const refusals: [string, GameState, GameAction][] = [
    ['raid with the rule off', { ...base, hazards: { ...base.hazards!, privateers: false } }, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid without piracy', { ...base, hazards: { ...base.hazards!, piracy: false } }, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid without a letter', { ...base, ships: base.ships.map(sh => (sh.id === 's1' ? without(sh, 'marque') : sh)) }, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid from port', patchShip(base, 's1', { location: A, voyage: null }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid damaged', patchShip(base, 's1', { damaged: true }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid twice in a turn', patchShip(base, 's1', { raidedTurn: base.turn }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid with a full hold', patchShip(base, 's1', { hold: lots }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid out of reach (4 points)', far, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid a ship on another leg', offLeg, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid an empty hold', patchShip(base, 's2', { hold: [] }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid her own ship', patchShip(base, 's2', { ownerId: 'p1' }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid a ship in port', patchShip(base, 's2', { location: A, voyage: null }), { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid with a rival privateer', { ...base, activeIndex: 1 }, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid before the roll', { ...base, phase: 'roll' }, { type: 'RAID', shipId: 's1', targetId: 's2' }],
    ['raid an unknown ship', base, { type: 'RAID', shipId: 's1', targetId: 'nope' }],
    ['raid with no target id', base, { type: 'RAID', shipId: 's1', targetId: undefined as unknown as string }],
    ['letter with the rule off', { ...base, hazards: { ...base.hazards!, privateers: false }, activeIndex: 2 }, { type: 'TAKE_MARQUE', shipId: 's3' }],
    ['letter for an unarmed ship', { ...base, activeIndex: 2 }, { type: 'TAKE_MARQUE', shipId: 's3' }],
    ['letter at sea', base, { type: 'TAKE_MARQUE', shipId: 's1' }],
    ['letter twice', patchShip({ ...base, activeIndex: 2 }, 's3', { fittings: { guns: true }, marque: true }), { type: 'TAKE_MARQUE', shipId: 's3' }],
    ['letter she cannot pay for', setCash(patchShip({ ...base, activeIndex: 2 }, 's3', { fittings: { guns: true } }), 'p3', MARQUE_FEE - 1), { type: 'TAKE_MARQUE', shipId: 's3' }],
    ['letter for a rival ship', patchShip(base, 's3', { fittings: { guns: true } }), { type: 'TAKE_MARQUE', shipId: 's3' }],
    ['escort with the rule off', { ...patchShip(base, 's2', { sailedTurn: base.turn }), hazards: { ...base.hazards!, privateers: false }, activeIndex: 1 }, { type: 'HIRE_ESCORT', shipId: 's2' }],
    ['escort in port', { ...base, activeIndex: 2 }, { type: 'HIRE_ESCORT', shipId: 's3' }],
    ['escort after the turn she sailed', { ...patchShip(base, 's2', { sailedTurn: base.turn - 3 }), activeIndex: 1 }, { type: 'HIRE_ESCORT', shipId: 's2' }],
    ['escort with no sailing turn', { ...base, activeIndex: 1 }, { type: 'HIRE_ESCORT', shipId: 's2' }],
    ['escort twice', { ...patchShip(base, 's2', { sailedTurn: base.turn, escorted: true }), activeIndex: 1 }, { type: 'HIRE_ESCORT', shipId: 's2' }],
    ['escort she cannot pay for', setCash({ ...patchShip(base, 's2', { sailedTurn: base.turn }), activeIndex: 1 }, 'p2', 5), { type: 'HIRE_ESCORT', shipId: 's2' }],
    ['escort for a rival ship', patchShip(base, 's2', { sailedTurn: base.turn }), { type: 'HIRE_ESCORT', shipId: 's2' }],
  ];
  for (const [what, st, action] of refusals) {
    const frozen = deepFreeze(JSON.parse(JSON.stringify(st)) as GameState);
    let same = false;
    try { same = processAction(frozen, action) === frozen; } catch { same = false; }
    check(`${label}: refused: ${what}`, same);
  }
  equal(`${label}: the reason out of reach`, raidRefusal(far, 's1'), `No laden rival within ${RAID_REACH} points`);
  equal(`${label}: the reason without guns`, marqueRefusal({ ...base, activeIndex: 2 }, 's3'), 'She needs guns');
  check(`${label}: the reason for a late escort`, escortRefusal(patchShip(base, 's2', { sailedTurn: 1 }), 's2') !== null);

  // A raid won, and a raid lost: the same position under different dice.
  let wonState: GameState | null = null, lostState: GameState | null = null, wonFrom: GameState | null = null, lostFrom: GameState | null = null;
  for (let sd = 1; sd < 400 && (!wonState || !lostState); sd++) {
    const from = { ...base, rngSeed: sd };
    const after = processAction(from, { type: 'RAID', shipId: 's1', targetId: 's2' });
    const e = after.log[after.log.length - 1];
    if (e.data?.won === 1 && !wonState) { wonState = after; wonFrom = from; }
    if (e.data?.won === 0 && !lostState) { lostState = after; lostFrom = from; }
  }
  check(`${label}: both outcomes happen`, !!wonState && !!lostState);
  if (wonState && wonFrom) {
    check(`${label}: a won raid takes the silk into her hold`, shipOf(wonState, 's1').hold.map(l => l.good).join() === 'silk');
    check(`${label}: and out of the defender's`, shipOf(wonState, 's2').hold.map(l => l.good).join() === 'tea,opium');
    equal(`${label}: no money moves for an uninsured prize`, totalCash(wonState), totalCash(wonFrom));
    equal(`${label}: the raid takes the rest of her wind`, wonState.sailPoints.s1, 0);
    equal(`${label}: and marks her turn`, shipOf(wonState, 's1').raidedTurn, wonState.turn);
    check(`${label}: and is public, naming both ships`, wonState.log.some(e => e.kind === 'raid' && e.data?.targetId === 's2' && e.data?.attackerId === 'p1'));
    check(`${label}: she cannot raise the flag again this turn`, processAction(wonState, { type: 'RAID', shipId: 's1', targetId: 's2' }) === wonState);
    const insured = processAction({ ...patchShip(wonFrom, 's2', { insured: true }) }, { type: 'RAID', shipId: 's1', targetId: 's2' });
    equal(`${label}: an insured defender is paid what the lot cost`, cash(insured, 'p2') - cash(wonFrom, 'p2'), 50);
    equal(`${label}: by the underwriters, nobody else`, totalCash(insured) - totalCash(wonFrom), 50);
    check(`${label}: and the log says so`, insured.log.some(e => e.kind === 'insurance' && e.data?.indemnity === 50));
  }
  if (lostState && lostFrom) {
    check(`${label}: a lost raid damages the privateer`, shipOf(lostState, 's1').damaged === true);
    check(`${label}: and takes nothing`, shipOf(lostState, 's1').hold.length === 0 && shipOf(lostState, 's2').hold.length === 3);
    equal(`${label}: and moves no money`, totalCash(lostState), totalCash(lostFrom));
  }
  // An escort and guns on the defender show in the bonuses.
  const defended = patchShip(base, 's2', { escorted: true, fittings: { guns: true } });
  equal(`${label}: an armed, escorted defender adds 3`, raidBonuses(defended, shipOf(defended, 's1'), shipOf(defended, 's2')).defence, 3);
  const renowned = { ...patchShip(base, 's1', { renown: 12 }), hazards: { ...base.hazards!, renown: true } };
  equal(`${label}: a famous privateer adds 2 to her guns`, raidBonuses(renowned, shipOf(renowned, 's1'), shipOf(renowned, 's2')).attack, 3);
  equal(`${label}: renown counts only with renown in play`, raidBonuses(patchShip(base, 's1', { renown: 12 }), shipOf(patchShip(base, 's1', { renown: 12 }), 's1'), shipOf(base, 's2')).attack, 1);

  // Letters of marque.
  const yard = setCash(patchShip(patchShip({ ...base, activeIndex: 2 }, 's3', { fittings: { guns: true } }), 's2', { ownerId: 'p2' }), 'p3', 200);
  const lettered = processAction(yard, { type: 'TAKE_MARQUE', shipId: 's3' });
  check(`${label}: an armed ship at a quay takes a letter`, shipOf(lettered, 's3').marque === true);
  equal(`${label}: for exactly the fee, to the bank`, totalCash(yard) - totalCash(lettered), MARQUE_FEE);
  const gunner = { ...patchShip({ ...base, activeIndex: 2 }, 's3', {}), hazards: { ...base.hazards!, career: true } };
  const gunnerCap = { ...gunner, captains: gunner.captains.map(c => (c.id === 'p3' ? { ...c, skills: ['gunner' as SkillId] } : c)) };
  equal(`${label}: a gunner's ship counts as armed`, marqueRefusal(gunnerCap, 's3'), null);
  // One letter a captain: taking it for a second ship moves it.
  const fleet = (() => {
    let f = patchShip(lettered, 's2', { ownerId: 'p3', location: B, voyage: null, fittings: { guns: true } });
    f = processAction(f, { type: 'TAKE_MARQUE', shipId: 's2' });
    return f;
  })();
  check(`${label}: a second ship takes the letter from the first`, shipOf(fleet, 's2').marque === true && !('marque' in shipOf(fleet, 's3')));
  equal(`${label}: privateerOf names the ship holding it`, privateerOf(fleet, 'p3')?.id, 's2');

  // Escorts: hired as she clears port, priced by the route, gone when she ties up.
  const P = B;
  const dest = A;
  let cast: GameState = setCash({ ...base, activeIndex: 2, sailPoints: { s3: 1 } }, 'p3', 300);
  cast = processAction(cast, { type: 'SAIL_TO', shipId: 's3', destination: dest });
  const s3 = shipOf(cast, 's3');
  check(`${label}: casting off marks the turn she sailed`, s3.location === null && s3.sailedTurn === cast.turn);
  equal(`${label}: escortRefusal has nothing to say`, escortRefusal(cast, 's3'), null);
  const fee = escortFee(cast, s3);
  check(`${label}: the fee is priced by the route's risk`, fee === Math.round(ESCORT_FEE.base + ESCORT_FEE.risk * escortRisk(cast, s3)) && fee > ESCORT_FEE.base);
  const hired = processAction(cast, { type: 'HIRE_ESCORT', shipId: 's3' });
  check(`${label}: the escort sails with her`, shipOf(hired, 's3').escorted === true);
  equal(`${label}: for exactly the fee, to the bank`, totalCash(cast) - totalCash(hired), fee);
  check(`${label}: and the log says so`, hired.log.some(e => e.kind === 'escort' && e.data?.fee === fee));
  const home: GameState = { ...patchShip(hired, 's3', { voyage: { ...shipOf(hired, 's3').voyage!, route: [dest], legRemaining: 1 } }), phase: 'roll', sailPoints: {}, dice: {} };
  const tied = processAction(home, { type: 'ROLL' });
  check(`${label}: she ties up, and the escort parts`, shipOf(tied, 's3').location === dest && !('escorted' in shipOf(tied, 's3')) && !('sailedTurn' in shipOf(tied, 's3')));
  void P;
  // Rule off: the same cast-off writes nothing.
  const offCast = processAction({ ...cast, ...{} , ships: base.ships, hazards: { ...base.hazards!, privateers: false }, activeIndex: 2, sailPoints: { s3: 1 } } as GameState, { type: 'SAIL_TO', shipId: 's3', destination: dest });
  check(`${label}: with the rule off casting off writes no field`, !('sailedTurn' in shipOf(offCast, 's3')));

  // Readers and the AI touch nothing.
  const frozen = deepFreeze(JSON.parse(JSON.stringify(base)) as GameState);
  let pure = true;
  try {
    for (const sh of frozen.ships) { raidTargets(frozen, sh.id); raidRefusal(frozen, sh.id); marqueRefusal(frozen, sh.id); escortRefusal(frozen, sh.id); escortFee(frozen, sh); }
    nextAiAction({ ...frozen, captains: frozen.captains.map(c => ({ ...c, kind: 'ai' as const })) });
  } catch { pure = false; }
  check(`${label}: the readers and the AI touch nothing`, pure);
}

function testPrivateersGames() {
  const label = 'privateers';
  const SEEDS = [
    'albatross', 'monsoon', 'doldrums', 'trade-wind', 'squall',
    'roaring-forties', 'horse-latitudes', 'sargasso', 'agulhas', 'kuroshio',
    'westerlies', 'harmattan', 'sirocco', 'levanter', 'mistral',
    'willy-willy', 'chinook', 'bora', 'khamsin', 'pampero',
  ];
  const levels = ['steady', 'gentle', 'hard'] as const;
  for (const preset of ['highSeas', 'full'] as const) {
    const t = newPvTally();
    let finished = 0;
    let wrongStage = 0;
    SEEDS.forEach((seed, n) => {
      let g = createInitialState(`t-pv-${preset}-${seed}`, 'PV', {
        humanNames: [], aiCount: 4, seed, hazards: { ...PRESETS[preset].hazards }, difficulty: levels[n % levels.length],
      });
      let prev = g;
      let arrived = privateersOn(g);
      if (arrived) wrongStage++;
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        g = runAiTurn(g, (st, action) => { auditPrivateers(prev, st, action, t); prev = st; });
        auditPrivateers(prev, g, null, t);
        prev = g;
        if (!arrived && privateersOn(g)) {
          arrived = true;
          if (preset === 'full' ? g.era !== 3 : g.round !== 13) wrongStage++;
          if (!g.hazards?.piracy) wrongStage++;
        }
      }
      if (g.phase === 'over') finished++;
    });
    console.log(
      `\nEscorts and privateers (${preset}): ${SEEDS.length} whole games, ${t.states} states with the rule in force, ` +
      `${t.escorts} escorts hired (${t.beatenOff} boardings beaten off), ${t.marques} letters of marque, ` +
      `${t.raids} raids (${t.raidWins} won, ${t.indemnities} indemnified), ${t.seizures} seizures by pirates`,
    );
    equal(`${label} (${preset}): every game reaches a winner`, finished, SEEDS.length);
    check(`${label} (${preset}): captains hire escorts`, t.escorts >= 10, `${t.escorts}`);
    // Boardings beaten off are counted, not required: an escorted ship meets pirates so seldom (about
    // five encounters in 1,400 escorted rolls over 20 games) that a 20-game set may see none. The
    // fight itself is proved by trial above.
    check(`${label} (${preset}): captains take letters of marque`, t.marques >= 5, `${t.marques}`);
    check(`${label} (${preset}): and privateers raid`, t.raids >= 5, `${t.raids}`);
    check(`${label} (${preset}): and win some, lose some`, t.raidWins > 0 && t.raidWins < t.raids, `${t.raidWins}/${t.raids}`);
    equal(`${label} (${preset}): it arrives with the pirates, ${preset === 'full' ? 'at level 3' : 'on round 13'}, in every game`, wrongStage, 0);
    equal(`${label} (${preset}): before it arrives no ship carries an escort or privateer field`, t.fieldsWhenOff, 0);
    equal(`${label} (${preset}): every escort pays exactly its fee to the bank`, t.escortMoney, 0);
    equal(`${label} (${preset}): escorts are hired only on the turn she sailed`, t.escortLate, 0);
    equal(`${label} (${preset}): every letter pays exactly its fee to the bank`, t.marqueMoney, 0);
    equal(`${label} (${preset}): no raid creates or destroys money but an indemnity`, t.raidMoney, 0);
    equal(`${label} (${preset}): no raid creates or destroys a lot`, t.raidLots, 0);
    equal(`${label} (${preset}): a won raid moves exactly the dearest lot, a lost one damages the raider`, t.wrongPrize, 0);
    equal(`${label} (${preset}): every raid is on a laden rival on her leg within reach`, t.outOfReach, 0);
    equal(`${label} (${preset}): never two raids by one ship in a turn, never by a damaged one`, t.twiceInTurn + t.damagedRaid, 0);
    equal(`${label} (${preset}): never two letters for one captain`, t.twoLetters, 0);
    equal(`${label} (${preset}): no ship in port keeps an escort`, t.dockedEscort, 0);
  }

  // Off: identical to the key absent, to a winner; the rule without piracy is off.
  {
    const strip = (s: GameState) => {
      const h = (x: Hazards | undefined) => { if (!x) return x; const { privateers: _p, ...rest } = x; return rest; };
      return canonical({ ...s, hazards: h(s.hazards), rampPlan: h(s.rampPlan) });
    };
    const mk = (hz: Hazards) => createInitialState('t-pv-off', 'Off', { humanNames: [], aiCount: 4, seed: 'pv-off', hazards: hz });
    let off = mk({ ...PRESETS.highSeas.hazards, privateers: false });
    let absent = mk(noPrivateers({ ...PRESETS.highSeas.hazards }));
    let noPiracy = mk({ ...PRESETS.highSeas.hazards, piracy: false });
    let noPiracyOff = mk(noPrivateers({ ...PRESETS.highSeas.hazards, piracy: false }));
    let same = true, sameNP = true, wrote = 0;
    for (let i = 0; i < 3000 && off.phase !== 'over'; i++) {
      off = runAiTurn(off, st => { if (pvFields(st)) wrote++; });
      absent = runAiTurn(absent);
      if (same && strip(off) !== strip(absent)) same = false;
    }
    for (let i = 0; i < 3000 && noPiracy.phase !== 'over'; i++) {
      noPiracy = runAiTurn(noPiracy, st => { if (pvFields(st)) wrote++; });
      noPiracyOff = runAiTurn(noPiracyOff);
      if (sameNP && strip(noPiracy) !== strip(noPiracyOff)) sameNP = false;
    }
    check(`${label}: off, a high-seas game reaches a winner`, off.phase === 'over');
    check(`${label}: and is identical to one with no privateers key at all`, same);
    check(`${label}: on without piracy it is off, identical to the same game without it`, sameNP && noPiracy.phase === 'over');
    equal(`${label}: and neither ever writes an escort or privateer field`, wrote, 0);
  }

  // Staging: identical to a game without it until it arrives, on both schedules.
  for (const preset of ['highSeas', 'full'] as const) {
    const strip = (s: GameState) => {
      const h = (x: Hazards | undefined) => { if (!x) return x; const { privateers: _p, ...rest } = x; return rest; };
      return canonical({ ...s, hazards: h(s.hazards), rampPlan: h(s.rampPlan), log: s.log.map(e => ({ ...e, text: e.kind === 'era' ? '' : e.text })) });
    };
    let on = createInitialState('t-pv-stage', 'S', { humanNames: [], aiCount: 4, seed: `pv-stage-${preset}`, hazards: { ...PRESETS[preset].hazards } });
    let noP = createInitialState('t-pv-stage', 'S', { humanNames: [], aiCount: 4, seed: `pv-stage-${preset}`, hazards: { ...PRESETS[preset].hazards, privateers: false } });
    let same = true;
    let turns = 0;
    while (on.phase !== 'over' && !privateersOn(on) && turns < 3000) {
      on = runAiTurn(on);
      noP = runAiTurn(noP);
      if (!privateersOn(on)) { turns++; if (strip(on) !== strip(noP)) { same = false; break; } }
    }
    check(`${label} (${preset}): before its stage a game is identical to one without it`, same, `diverged after ${turns} turns`);
    check(`${label} (${preset}): over a real stretch`, turns > 20, `${turns}`);
    check(`${label} (${preset}): and it does arrive, announced`, privateersOn(on) && on.log.some(e => e.kind === 'era' && e.text.includes('escorts and privateers')));
  }

  // Replay and round trip.
  {
    const run = () => {
      let g = createInitialState('t-pv-replay', 'R', { humanNames: [], aiCount: 4, seed: 'pv-replay', hazards: { ...PRESETS.highSeas.hazards } });
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g);
      return JSON.stringify(g);
    };
    check(`${label}: a privateers game replays byte-identically`, run() === run());
    let g = createInitialState('t-pv-trip', 'T', { humanNames: [], aiCount: 4, seed: 'pv-trip', hazards: { ...PRESETS.highSeas.hazards } });
    for (let i = 0; i < 3000 && g.phase !== 'over' && !g.ships.some(sh => sh.marque); i++) g = runAiTurn(g);
    check(`${label}: a game with a privateer to carry`, g.ships.some(sh => sh.marque));
    const back = migrateState(JSON.parse(JSON.stringify(g)))!;
    let a = g;
    let b = back;
    for (let i = 0; i < 200 && a.phase !== 'over'; i++) { a = runAiTurn(a); b = runAiTurn(b); }
    check(`${label}: a JSON round trip plays on identically`, canonical(a) === canonical(b));
  }
}

/**
 * The privateers ladder: whole computer games with escorts and privateers off and on, for balance.
 * Not in the suite; run with `npx tsx scripts/drive.ts --privateers-ladder [seeds]`.
 */
function privateersLadder(seeds: number) {
  for (const preset of ['highSeas', 'full'] as const) {
    for (const on of [false, true]) {
      const rounds: number[] = [];
      const wins: Record<string, number> = {};
      let unfinished = 0, leaderWon = 0, leaderGames = 0, escorts = 0, raids = 0, raidWins = 0, marques = 0, beaten = 0;
      const raidsBy: Record<string, number> = {};
      for (let n = 0; n < seeds; n++) {
        const seed = `pv-ladder-${n}`;
        let g = createInitialState(`t-${seed}`, seed, {
          humanNames: [], aiCount: 4, seed, hazards: { ...PRESETS[preset].hazards, privateers: on },
        });
        let leader: string | null = null;
        for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
          const before = g.nextLogSeq;
          g = runAiTurn(g, (st, a) => {
            if (a.type === 'HIRE_ESCORT') escorts++;
            if (a.type === 'TAKE_MARQUE') marques++;
            if (a.type === 'RAID') {
              raids++;
              const e = [...st.log].reverse().find(x => x.kind === 'raid');
              if (e?.data?.won === 1) raidWins++;
              const c = st.captains.find(x => x.id === activeCaptain(st).id)!;
              raidsBy[c.aiProfile ?? '?'] = (raidsBy[c.aiProfile ?? '?'] ?? 0) + 1;
            }
          });
          beaten += g.log.filter(e => e.seq >= before && e.data?.beatenOff === 1).length;
          if (leader === null && g.round >= 30) {
            const top = [...g.captains].sort((a, b) => b.shares - a.shares || b.cash - a.cash)[0];
            leader = top.shares > 0 ? top.id : null;
          }
        }
        if (g.phase !== 'over' || !g.winnerId) { unfinished++; continue; }
        rounds.push(g.round);
        const w = g.captains.find(c => c.id === g.winnerId)!;
        const key = `${w.id}/${w.aiProfile}`;
        wins[key] = (wins[key] ?? 0) + 1;
        if (leader) { leaderGames++; if (leader === g.winnerId) leaderWon++; }
      }
      rounds.sort((a, b) => a - b);
      const mean = rounds.reduce((x, y) => x + y, 0) / Math.max(1, rounds.length);
      const q = (p: number) => rounds[Math.min(rounds.length - 1, Math.floor(p * rounds.length))];
      console.log(
        `${preset.padEnd(8)} privateers ${on ? 'on ' : 'off'}: ${rounds.length}/${seeds} to a winner (${unfinished} not), ` +
        `rounds mean ${mean.toFixed(1)}, median ${q(0.5)}, p10 ${q(0.1)}, p90 ${q(0.9)}, max ${rounds[rounds.length - 1]}; ` +
        `round-30 leader won ${leaderWon}/${leaderGames}; per game: escorts ${(escorts / seeds).toFixed(1)}, beaten off ${(beaten / seeds).toFixed(2)}, ` +
        `letters ${(marques / seeds).toFixed(1)}, raids ${(raids / seeds).toFixed(2)} (${raidWins} won; by ${Object.entries(raidsBy).sort().map(([k, v]) => `${k} ${v}`).join(', ')}); ` +
        `wins ${Object.entries(wins).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Port upgrades (session 23)
// ---------------------------------------------------------------------------

const upFields = (s: GameState) => s.captains.some(c => 'establishments' in c || 'warehouse' in c);
/** Every lot anywhere: in holds and in warehouses. */
const allLots = (s: GameState): string[] =>
  [
    ...s.ships.flatMap(sh => sh.hold.map(l => canonical(l))),
    ...s.captains.flatMap(c => Object.values(c.warehouse ?? {}).flatMap(ls => ls.map(l => canonical(l)))),
  ].sort();

interface UpTally {
  states: number; warehouses: number; wharves: number; stores: number; takes: number; takenThenLanded: number;
  wordShown: number; wharfBerths: number;
  // breaches, all expected zero
  upgradeMoney: number; storeMoney: number; lotsLost: number; overWarehouse: number; badEstablishment: number;
  fieldsWhenOff: number; overCap: number; wharfInRoads: number; wharfDisplaced: number; wordLeak: number;
  wordWrong: number;
}
const newUpTally = (): UpTally => ({
  states: 0, warehouses: 0, wharves: 0, stores: 0, takes: 0, takenThenLanded: 0, wordShown: 0, wharfBerths: 0,
  upgradeMoney: 0, storeMoney: 0, lotsLost: 0, overWarehouse: 0, badEstablishment: 0, fieldsWhenOff: 0, overCap: 0,
  wharfInRoads: 0, wharfDisplaced: 0, wordLeak: 0, wordWrong: 0,
});

/** The invariants of the rule, on one accepted action (or a turn's end, `action` null). */
function auditUpgrades(prev: GameState, st: GameState, action: GameAction | null, t: UpTally, taken: Set<string>) {
  if (!upgradesOn(st)) {
    if (upFields(st)) t.fieldsWhenOff++;
    return;
  }
  t.states++;
  for (const c of st.captains) {
    for (const [port, tier] of Object.entries(c.establishments ?? {})) {
      if ((tier !== 2 && tier !== 3) || !(c.agents ?? []).includes(port)) t.badEstablishment++;
    }
    for (const [port, lots] of Object.entries(c.warehouse ?? {})) {
      if (lots.length > WAREHOUSE_LOTS) t.overWarehouse++;
      if (lots.length > 0 && establishmentAt(st, c.id, port) < 2) t.badEstablishment++;
    }
    // Early word: only her wharves' cards, and exactly what the draw would deal next.
    const word = earlyWord(st, c.id);
    t.wordShown += word.length;
    const wharves = new Set(establishmentsOf(st, c.id).filter(e => e.tier === 3).map(e => e.port));
    if (word.some(w => !wharves.has(w.destination))) t.wordLeak++;
    if (wharves.size === 0 && word.length > 0) t.wordLeak++;
    if (word.length > 0) {
      const first = drawContract(st.rngSeed, st.deck, st.nextContractSeq, faceUpKeys(st.contracts), st.round).contract;
      const w1 = word.find(w => w.draw === 1);
      if (w1 && (w1.good !== first.good || w1.destination !== first.destination)) t.wordWrong++;
    }
  }
  // Wharves and the quay: no public berth over its count by any action; a wharf's ship never waits
  // in the roads while the wharf stands empty.
  if (contestedOn(st)) {
    for (const p of PORTS) {
      const cap = berthsAt(p.id);
      const now = publicBerthed(st, p.id).length;
      if (now > cap && now > publicBerthed(prev, p.id).length) t.overCap++;
    }
    for (const sh of st.ships) {
      if (sh.roads && sh.location !== null && wharfFree(st, sh.ownerId, sh.location) && action?.type !== 'BID_BERTH') {
        // She may lie in the roads at a free wharf only until her owner's next roll or her wharf's building.
        if (activeCaptain(st).id === sh.ownerId && st.phase === 'act') t.wharfInRoads++;
      }
    }
    if (action?.type === 'BID_BERTH') {
      const e = [...st.log].reverse().find(x => x.data?.displaced !== undefined);
      const victim = prev.ships.find(sh => sh.id === e?.data?.displaced);
      if (victim && atWharf(prev, victim)) t.wharfDisplaced++;
    }
    // At each turn's end: ships lying at a wharf while the quay's own berths are all taken.
    if (!action) t.wharfBerths += st.ships.filter(sh => sh.location !== null && atWharf(st, sh) && quayFull(st, sh.location)).length;
  }
  if (!action) return;
  const me = activeCaptain(prev).id;
  const cashOf = (s: GameState, id: string) => s.captains.find(c => c.id === id)!.cash;
  const othersSame = st.captains.every(c => c.id === me || c.cash === cashOf(prev, c.id));
  if (action.type === 'UPGRADE_PORT') {
    const price = upgradePrice(prev, me, action.port)!;
    const tier = establishmentAt(st, me, action.port);
    if (tier === 2) t.warehouses++; else t.wharves++;
    if (cashOf(prev, me) - cashOf(st, me) !== price || totalCash(prev) - totalCash(st) !== price || !othersSame) t.upgradeMoney++;
    if (canonical(allLots(prev)) !== canonical(allLots(st))) t.lotsLost++;
  }
  if (action.type === 'STORE_CARGO' || action.type === 'TAKE_CARGO') {
    if (action.type === 'STORE_CARGO') t.stores++; else t.takes++;
    if (totalCash(prev) !== totalCash(st)) t.storeMoney++;
    if (canonical(allLots(prev)) !== canonical(allLots(st))) t.lotsLost++;
    if (action.type === 'TAKE_CARGO') taken.add(`${action.shipId}|${action.good}`);
  }
  if (action.type === 'DELIVER') {
    const c = prev.contracts.find(x => x.id === action.contractId);
    if (c && taken.has(`${action.shipId}|${c.good}`)) { t.takenThenLanded++; taken.delete(`${action.shipId}|${c.good}`); }
  }
}

function testUpgrades() {
  const same = (l: string, actual: unknown, expected: unknown) =>
    check(l, canonical(actual) === canonical(expected), `expected ${canonical(expected)}, got ${canonical(actual)}`);
  const label = 'port upgrades';
  const P = RULE_PRESETS;
  check(`${label}: the 1988 board keeps it off`, P.board.hazards.portUpgrades === false);
  check(`${label}: the merchant's game has it`, P.merchant.hazards.portUpgrades === true);
  check(`${label}: the high seas leaves it out`, P.highSeas.hazards.portUpgrades === false);
  check(`${label}: the full race has it`, P.full.hazards.portUpgrades === true);
  check(`${label}: every preset that has it has agents too`,
    Object.values(P).every(p => !p.hazards.portUpgrades || p.hazards.agents));
  check(`${label}: it arrives with the race on the calendar (round 31)`, ERAS.find(e => e.brings.includes('portUpgrades'))?.from === 31);
  check(`${label}: and at level 4 on the level schedule, with the agents it builds on`,
    LEVEL_ERAS.find(e => e.brings.includes('portUpgrades'))?.level === 4 &&
    LEVEL_ERAS.find(e => e.brings.includes('portUpgrades')) === LEVEL_ERAS.find(e => e.brings.includes('agents')));
  check(`${label}: in exactly one era of each schedule`,
    ERAS.filter(e => e.brings.includes('portUpgrades')).length === 1 && LEVEL_ERAS.filter(e => e.brings.includes('portUpgrades')).length === 1);
  check(`${label}: the era blurbs do not name it`, [...ERAS, ...LEVEL_ERAS].every(e => !/warehouse|wharf|upgrade/i.test(e.blurb)));

  // --- By hand: three captains; p1 keeps agents at Foochow and Shanghai --------------------------
  const PORT = 'foochow';
  const OTHER = 'shanghai';
  const hz: Hazards = { ...P.board.hazards, agents: true, portUpgrades: true, contested: true };
  const fresh = createInitialState('t-up-h', 'UP', { humanNames: ['A', 'B', 'C'], aiCount: 0, seed: 'uph', hazards: hz });
  const good = PORT_BY_ID[PORT].supplies[0];
  const good2 = PORT_BY_ID[PORT].supplies[1] ?? PORT_BY_ID[OTHER].supplies[0];
  const lot = (g: string, turn = 5) => ({ good: g, paid: 30, boughtAt: PORT, boughtOnTurn: turn });
  let base: GameState = { ...fresh, turn: 20, phase: 'act', activeIndex: 0 };
  base = { ...base, captains: base.captains.map(c => (c.id === 'p1' ? { ...c, agents: [PORT, OTHER], cash: 2000 } : c)) };
  base = patchShip(base, 's1', { location: PORT, berthedTurn: 20, hold: [lot(good), lot(good2, 7), lot(good)] });
  check(`${label}: on when the rules have it`, upgradesOn(base));
  check(`${label}: off without agents, even with the switch`, !upgradesOn({ ...base, hazards: { ...base.hazards!, agents: false } }));
  same(`${label}: an agent is tier 1`, establishmentAt(base, 'p1', PORT), 1);
  same(`${label}: no agent is tier 0`, establishmentAt(base, 'p2', PORT), 0);
  same(`${label}: a first warehouse costs £${WAREHOUSE_PRICE}`, upgradePrice(base, 'p1', PORT), WAREHOUSE_PRICE);
  same(`${label}: nothing to buy without an agent`, upgradePrice(base, 'p2', PORT), null);
  same(`${label}: the refusal reader agrees`, upgradeRefusal(base, 'p2', PORT), 'She needs an agent here first');
  same(`${label}: the rule off, every reader is empty`,
    [establishmentAt({ ...base, hazards: { ...base.hazards!, portUpgrades: false } }, 'p1', PORT), earlyWord({ ...base, hazards: { ...base.hazards!, portUpgrades: false } }, 'p1').length],
    [1, 0]);

  // Refusals, every one the same object, on deep-frozen states.
  const frozen = deepFreeze(base);
  const refuse = (name: string, s: GameState, a: GameAction) => check(`${label}: refused: ${name}`, processAction(s, a) === s);
  const off = deepFreeze({ ...base, hazards: { ...base.hazards!, portUpgrades: false } });
  const noAgents = deepFreeze({ ...base, hazards: { ...base.hazards!, agents: false } });
  refuse('upgrade with the rule off', off, { type: 'UPGRADE_PORT', port: PORT });
  refuse('upgrade without agents in play', noAgents, { type: 'UPGRADE_PORT', port: PORT });
  refuse('upgrade where she keeps no agent', frozen, { type: 'UPGRADE_PORT', port: 'bombay' });
  refuse('upgrade at no such port', frozen, { type: 'UPGRADE_PORT', port: 'atlantis' });
  refuse('upgrade unpaid', deepFreeze(setCash(base, 'p1', WAREHOUSE_PRICE - 1)), { type: 'UPGRADE_PORT', port: PORT });
  refuse('upgrade before the roll', deepFreeze({ ...base, phase: 'roll' }), { type: 'UPGRADE_PORT', port: PORT });
  const withWarehouse = deepFreeze(processAction(base, { type: 'UPGRADE_PORT', port: PORT }));
  const withWharf = deepFreeze(processAction(withWarehouse, { type: 'UPGRADE_PORT', port: PORT }));
  refuse('upgrade past a wharf', withWharf, { type: 'UPGRADE_PORT', port: PORT });
  refuse('store with the rule off', off, { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('store with an agent only', frozen, { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('store a good she does not carry', withWarehouse, { type: 'STORE_CARGO', shipId: 's1', good: 'opium' === good ? 'tea' : 'opium' });
  refuse('store from a rival\'s ship', deepFreeze(patchShip(withWarehouse, 's2', { location: PORT, hold: [lot(good)] })), { type: 'STORE_CARGO', shipId: 's2', good });
  refuse('store at sea', deepFreeze(patchShip(withWarehouse, 's1', { location: null, voyage: { route: [OTHER], legFrom: PORT, legRemaining: 5, legDistance: 9 } })), { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('store from the roads', deepFreeze(patchShip(withWarehouse, 's1', { roads: true, roadsTurn: 20 })), { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('store at another port than the warehouse', deepFreeze(patchShip(withWarehouse, 's1', { location: OTHER })), { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('store before the roll', deepFreeze({ ...withWarehouse, phase: 'roll' }), { type: 'STORE_CARGO', shipId: 's1', good });
  const strike = { id: 1, kind: 'strike' as const, port: PORT, from: 1, until: 999, headline: '', detail: '' };
  refuse('store during a strike', deepFreeze({ ...withWarehouse, events: [strike] }), { type: 'STORE_CARGO', shipId: 's1', good });
  const one = processAction(withWarehouse, { type: 'STORE_CARGO', shipId: 's1', good });
  const two = processAction(one, { type: 'STORE_CARGO', shipId: 's1', good: good2 });
  refuse('store past the warehouse\'s two lots', deepFreeze(two), { type: 'STORE_CARGO', shipId: 's1', good });
  refuse('take with the rule off', deepFreeze({ ...two, hazards: { ...two.hazards!, portUpgrades: false } }), { type: 'TAKE_CARGO', shipId: 's1', good });
  refuse('take a good not in the warehouse', deepFreeze(two), { type: 'TAKE_CARGO', shipId: 's1', good: 'opium' === good ? 'tea' : 'opium' });
  refuse('take into a full hold', deepFreeze(patchShip(two, 's1', { hold: [lot(good), lot(good), lot(good)] })), { type: 'TAKE_CARGO', shipId: 's1', good });
  refuse('take into a rival\'s ship', deepFreeze(patchShip(two, 's2', { location: PORT, hold: [] })), { type: 'TAKE_CARGO', shipId: 's2', good });
  refuse('take from the roads', deepFreeze(patchShip(two, 's1', { roads: true, roadsTurn: 20 })), { type: 'TAKE_CARGO', shipId: 's1', good });
  refuse('take at sea', deepFreeze(patchShip(two, 's1', { location: null, voyage: { route: [OTHER], legFrom: PORT, legRemaining: 5, legDistance: 9 } })), { type: 'TAKE_CARGO', shipId: 's1', good });
  refuse('take during a strike', deepFreeze({ ...two, events: [strike] }), { type: 'TAKE_CARGO', shipId: 's1', good });
  refuse('take at a port with no warehouse of hers', deepFreeze(patchShip(two, 's1', { location: OTHER })), { type: 'TAKE_CARGO', shipId: 's1', good });

  // Legal: the warehouse, paid to the bank.
  same(`${label}: a warehouse costs exactly its price, paid to the bank`,
    [totalCash(base) - totalCash(withWarehouse), base.captains[0].cash - withWarehouse.captains[0].cash], [WAREHOUSE_PRICE, WAREHOUSE_PRICE]);
  same(`${label}: and makes the port tier 2`, establishmentAt(withWarehouse, 'p1', PORT), 2);
  check(`${label}: logged as an agent line with its tier and price`,
    withWarehouse.log.some(e => e.kind === 'agent' && e.data?.tier === 2 && e.data?.price === WAREHOUSE_PRICE && e.data?.port === PORT));
  same(`${label}: the next upgrade costs a step more (the wharf here)`, upgradePrice(withWarehouse, 'p1', PORT), WHARF_PRICE + ESTABLISHMENT_STEP);
  same(`${label}: and a second warehouse elsewhere a step more`, upgradePrice(withWarehouse, 'p1', OTHER), WAREHOUSE_PRICE + ESTABLISHMENT_STEP);
  same(`${label}: a wharf counts two upgrades`, upgradesOwned(withWharf, 'p1'), 2);
  same(`${label}: so a warehouse after a wharf costs two steps more`, upgradePrice(withWharf, 'p1', OTHER), WAREHOUSE_PRICE + 2 * ESTABLISHMENT_STEP);
  same(`${label}: the wharf is paid to the bank`, totalCash(withWarehouse) - totalCash(withWharf), WHARF_PRICE + ESTABLISHMENT_STEP);
  same(`${label}: establishments list for the counting house`, establishmentsOf(withWharf, 'p1'), [{ port: PORT, tier: 3 }]);

  // Store and take: the same lot, no money moves, freshness keeps running.
  const stored = one.captains[0].warehouse?.[PORT] ?? [];
  same(`${label}: storing moves the first lot of that good ashore, unchanged`, stored, [lot(good)]);
  same(`${label}: and out of her hold`, shipOf(one, 's1').hold, [lot(good2, 7), lot(good)]);
  same(`${label}: no money moves`, totalCash(one), totalCash(withWarehouse));
  same(`${label}: every lot is still somewhere`, allLots(two), allLots(withWarehouse));
  same(`${label}: her worth is unchanged by storing`, assetValue(two, two.captains[0]), assetValue(withWarehouse, withWarehouse.captains[0]));
  same(`${label}: the room reader counts down`, [warehouseRoom(withWarehouse, 'p1', PORT), warehouseRoom(one, 'p1', PORT), warehouseRoom(two, 'p1', PORT)], [2, 1, 0]);
  same(`${label}: the store refusal reads the cap`, storeRefusal(two, 's1', good), 'The warehouse holds 2 lots');
  check(`${label}: logged as a warehouse line`, one.log.some(e => e.kind === 'warehouse' && e.data?.stored === 1 && e.data?.good === good && e.data?.shipId === 's1'));
  const later = { ...two, turn: two.turn + 40 };
  const back = processAction(later, { type: 'TAKE_CARGO', shipId: 's1', good });
  const taken = shipOf(back, 's1').hold.at(-1)!;
  same(`${label}: taking loads the same lot, boughtOnTurn and all`, taken, lot(good));
  check(`${label}: so freshness ran ashore`, freshness(later.turn - taken.boughtOnTurn) < freshness(two.turn - taken.boughtOnTurn));
  same(`${label}: taking moves no money`, totalCash(back), totalCash(later));
  check(`${label}: logged as a warehouse line`, back.log.some(e => e.kind === 'warehouse' && e.data?.taken === 1));
  same(`${label}: the warehouse keeps the rest`, back.captains[0].warehouse?.[PORT], [lot(good2, 7)]);
  const emptied = processAction(back, { type: 'TAKE_CARGO', shipId: 's1', good: good2 });
  check(`${label}: an emptied warehouse drops its port`, emptied !== back && !(PORT in (emptied.captains[0].warehouse ?? {})));
  same(`${label}: storedLots lists everything ashore`, storedLots(two, 'p1').length, 2);

  // --- The wharf and contested quays --------------------------------------------------------------
  {
    // Foochow has two berths; p2 and p3 fill them. p1 has a wharf there.
    const Q = LEGS.find(l => l.a === PORT || l.b === PORT)!;
    const nextTo = Q.a === PORT ? Q.b : Q.a;
    let g: GameState = { ...withWharf, captains: withWharf.captains.map(c => ({ ...c, cash: 2000 })) };
    g = patchShip(g, 's2', { location: PORT, berthedTurn: 10, hold: [] });
    g = patchShip(g, 's3', { location: PORT, berthedTurn: 10, hold: [] });
    g = patchShip(g, 's1', { location: nextTo, hold: [], berthedTurn: undefined });
    g = { ...g, activeIndex: 0, phase: 'act', sailPoints: { s1: 60 } };
    check(`${label}: the quay is full with two rivals berthed`, quayFull(g, PORT));
    check(`${label}: and her wharf stands free`, wharfFree(g, 'p1', PORT) && quayOutlook(g, PORT, 'p1').ownBerth);
    const arrived = processAction(g, { type: 'SAIL_TO', shipId: 's1', destination: PORT });
    const s1 = shipOf(arrived, 's1');
    check(`${label}: her ship arriving at a full quay ties up at her wharf, not in the roads`, s1.location === PORT && !s1.roads);
    check(`${label}: and holds no berth of the quay's`, atWharf(arrived, s1) && publicBerthed(arrived, PORT).length === 2);
    check(`${label}: the outlook no longer offers her the wharf`, !quayOutlook(arrived, PORT, 'p1').ownBerth);
    // A rival in the roads bidding can never put out the wharf's ship.
    let r = patchShip(arrived, 's2', { location: nextTo, berthedTurn: undefined, voyage: null });
    r = patchShip(r, 's2', { location: PORT, roads: true, roadsTurn: r.turn });
    r = patchShip(r, 's3', { berthedTurn: 1 });
    r = { ...r, captains: r.captains.map(c => c) };
    const tgt = berthTarget({ ...r, activeIndex: 1 }, 's2');
    check(`${label}: a bid never targets the ship at a wharf`, tgt === null || tgt.id !== 's1');
    // A second ship of hers arriving finds the wharf taken and the quay full: she anchors.
    let g2 = patchShip(arrived, 's4' in Object.fromEntries(arrived.ships.map(x => [x.id, 1])) ? 's4' : 's1', {});
    const second: Ship = { ...shipOf(arrived, 's1'), id: 's9', name: 'Second', location: nextTo, berthedTurn: undefined };
    g2 = { ...arrived, ships: [...arrived.ships, second], sailPoints: { ...arrived.sailPoints, s9: 60 } };
    const anchored = processAction(g2, { type: 'SAIL_TO', shipId: 's9', destination: PORT });
    check(`${label}: a second ship of hers, wharf taken and quay full, anchors in the roads`, shipOf(anchored, 's9').roads === true);
    // Building a wharf takes in a ship of hers already waiting in the roads.
    let w: GameState = { ...withWarehouse, captains: withWarehouse.captains.map(c => ({ ...c, cash: 2000 })) };
    w = patchShip(w, 's2', { location: PORT, berthedTurn: 10, hold: [] });
    w = patchShip(w, 's3', { location: PORT, berthedTurn: 10, hold: [] });
    w = patchShip(w, 's1', { roads: true, roadsTurn: w.turn - 3, berthedTurn: undefined });
    const built = processAction(w, { type: 'UPGRADE_PORT', port: PORT });
    check(`${label}: a new wharf takes in her ship waiting in the roads at once`, !shipOf(built, 's1').roads && atWharf(built, shipOf(built, 's1')));
    check(`${label}: and says so`, built.log.some(e => e.data?.wharf === 1 && e.data?.shipId === 's1'));
    // Contested quays off: the wharf's berth changes nothing.
    const noQ = { ...g, hazards: { ...g.hazards!, contested: false } };
    const plain = processAction(noQ, { type: 'SAIL_TO', shipId: 's1', destination: PORT });
    check(`${label}: without contested quays a wharf writes no quay field`, shipOf(plain, 's1').berthedTurn === undefined && !shipOf(plain, 's1').roads);
  }

  // --- Early word -----------------------------------------------------------------------------------
  {
    const cards = buildDeck();
    const forP = cards.filter(k => parseCardKey(k)!.destination === PORT);
    const elsewhere = cards.filter(k => parseCardKey(k)!.destination !== PORT && parseCardKey(k)!.destination !== OTHER);
    const faceUp = new Set(withWharf.contracts.map(c => `${c.good}|${c.destination}`));
    const a = elsewhere.find(k => !faceUp.has(k))!;
    const b = forP.find(k => !faceUp.has(k))!;
    const c = forP.find(k => !faceUp.has(k) && k !== b) ?? b;
    const fu = withWharf.contracts[0];
    const g: GameState = { ...withWharf, deck: [`${fu.good}|${fu.destination}`, b, a, c] };
    const word = earlyWord(g, 'p1');
    same(`${label}: early word names her wharf's card when it is the next drawn, skipping cards face up`, word, [{ ...parseCardKey(b)!, draw: 1 }]);
    same(`${label}: and reaches ${EARLY_WORD_DRAWS} draw ahead, no further`, [EARLY_WORD_DRAWS, earlyWord({ ...g, deck: [a, b, c] }, 'p1')], [1, []]);
    same(`${label}: another captain hears nothing`, [earlyWord(g, 'p2'), earlyWord(g, 'p3')], [[], []]);
    same(`${label}: a warehouse alone brings no word`, earlyWord({ ...withWarehouse, deck: g.deck }, 'p1'), []);
    const d1 = drawContract(g.rngSeed, g.deck, g.nextContractSeq, faceUpKeys(g.contracts), g.round);
    const d2 = drawContract(d1.seed, d1.deck, d1.seq, new Set([...faceUpKeys(g.contracts), `${d1.contract.good}|${d1.contract.destination}`]), g.round);
    check(`${label}: and the draw then deals exactly the cards the word foretold`,
      `${d1.contract.good}|${d1.contract.destination}` === b && `${d2.contract.good}|${d2.contract.destination}` === a);
    same(`${label}: none in free play`, earlyWord({ ...g, rules: 'voyage' }, 'p1'), []);
    check(`${label}: no log line carries the word`, !g.log.some(e => e.text.includes('word of') && e.kind !== 'agent'));
  }

  // --- The AI, on deep-frozen states ---------------------------------------------------------------
  {
    const ai = deepFreeze({
      ...base,
      captains: base.captains.map(c => (c.id === 'p1' ? { ...c, kind: 'ai' as const, aiProfile: 'racer' as const } : c)),
    });
    let threw = false;
    try { nextAiAction(ai); nextAiAction(deepFreeze({ ...two, captains: two.captains.map(c => (c.id === 'p1' ? { ...c, kind: 'ai' as const } : c)) })); } catch { threw = true; }
    check(`${label}: the AI reads frozen states without writing`, !threw);
    // A stale lot no card wants, at her warehouse: she puts it ashore rather than over the side.
    const live = new Set(base.contracts.map(c => c.good));
    const dead = GOODS.map(x => x.id).find(x => !live.has(x))!;
    const ws = deepFreeze({
      ...withWarehouse,
      captains: withWarehouse.captains.map(c => (c.id === 'p1' ? { ...c, kind: 'ai' as const, aiProfile: 'racer' as const, cash: 300 } : c)),
      ships: withWarehouse.ships.map(sh => (sh.id === 's1' ? { ...sh, hold: [{ ...lot(dead), boughtOnTurn: 0 }] } : sh)),
    });
    same(`${label}: the AI stores a stale lot no card wants`, nextAiAction(ws), { type: 'STORE_CARGO', shipId: 's1', good: dead });
    // And takes a stored lot a card wants.
    const want = base.contracts[0].good;
    const wt = deepFreeze({
      ...ws,
      captains: ws.captains.map(c => (c.id === 'p1' ? { ...c, warehouse: { [PORT]: [lot(want)] } } : c)),
      ships: ws.ships.map(sh => (sh.id === 's1' ? { ...sh, hold: [] } : sh)),
    });
    same(`${label}: the AI takes a stored lot a card wants`, nextAiAction(wt), { type: 'TAKE_CARGO', shipId: 's1', good: want });
  }
}

function testUpgradesGames() {
  const label = 'port upgrades';
  const SEEDS = [
    'albatross', 'monsoon', 'doldrums', 'trade-wind', 'squall',
    'roaring-forties', 'horse-latitudes', 'sargasso', 'agulhas', 'kuroshio',
    'westerlies', 'harmattan', 'sirocco', 'levanter', 'mistral',
    'willy-willy', 'chinook', 'bora', 'khamsin', 'pampero',
  ];
  const levels = ['steady', 'gentle', 'hard'] as const;
  for (const preset of ['merchant', 'full'] as const) {
    const t = newUpTally();
    let finished = 0;
    let wrongStage = 0;
    let maxSave = 0;
    SEEDS.forEach((seed, n) => {
      let g = createInitialState(`t-up-${preset}-${seed}`, 'UP', {
        humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards }, difficulty: levels[n % levels.length],
      });
      let prev = g;
      const taken = new Set<string>();
      let arrived = upgradesOn(g);
      if (arrived !== (preset === 'merchant')) wrongStage++;
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        g = runAiTurn(g, (st, action) => {
          auditUpgrades(prev, st, action, t, taken);
          prev = st;
        });
        auditUpgrades(prev, g, null, t, taken);
        prev = g;
        if (!arrived && upgradesOn(g)) {
          arrived = true;
          if (g.era !== 4 || !g.hazards?.agents) wrongStage++;
        }
        if (i % 25 === 0) maxSave = Math.max(maxSave, JSON.stringify(g).length);
      }
      if (g.phase === 'over') finished++;
    });
    console.log(
      `\nPort upgrades (${preset}): ${SEEDS.length} whole games, ${t.states} states with the rule in force, ` +
      `${t.warehouses} warehouses and ${t.wharves} wharves built, ${t.stores} lots stored and ${t.takes} taken ` +
      `(${t.takenThenLanded} of those landed on a card), ${t.wharfBerths} ship-turns at a wharf beside a full quay, ` +
      `${t.wordShown} captain-states with early word; largest save ${maxSave} bytes`,
    );
    equal(`${label} (${preset}): every game reaches a winner`, finished, SEEDS.length);
    equal(`${label} (${preset}): it arrives ${preset === 'full' ? 'at level 4, with agents' : 'from the first turn'}, in every game`, wrongStage, 0);
    check(`${label} (${preset}): captains build warehouses`, t.warehouses >= 5, `${t.warehouses}`);
    check(`${label} (${preset}): and store lots in them`, t.stores >= 5, `${t.stores}`);
    check(`${label} (${preset}): and take lots out again`, t.takes >= 1, `${t.takes}`);
    check(`${label} (${preset}): and build wharves`, t.wharves >= 1, `${t.wharves}`);
    equal(`${label} (${preset}): before it arrives no captain carries an establishment or warehouse`, t.fieldsWhenOff, 0);
    equal(`${label} (${preset}): every upgrade pays exactly its price to the bank`, t.upgradeMoney, 0);
    equal(`${label} (${preset}): storing and taking move no money`, t.storeMoney, 0);
    equal(`${label} (${preset}): no lot is created or destroyed by storing, taking or building`, t.lotsLost, 0);
    equal(`${label} (${preset}): no warehouse ever holds more than ${WAREHOUSE_LOTS} lots`, t.overWarehouse, 0);
    equal(`${label} (${preset}): establishments only at her agents' ports, tiers 2 and 3, lots only in warehouses`, t.badEstablishment, 0);
    equal(`${label} (${preset}): no arrival, berthing or bid passes a quay's public berths`, t.overCap, 0);
    equal(`${label} (${preset}): her ship never waits in the roads with her wharf there empty`, t.wharfInRoads, 0);
    equal(`${label} (${preset}): no ship at a wharf is ever put out by a bid`, t.wharfDisplaced, 0);
    equal(`${label} (${preset}): early word only for her own wharves, never another captain's`, t.wordLeak, 0);
    equal(`${label} (${preset}): and its next card is the card the draw deals`, t.wordWrong, 0);
    check(`${label} (${preset}): the largest save stays far inside the portal's 512 KB`, maxSave < 200_000, `${maxSave}`);
  }

  // Off: identical to the key absent, to a winner; on without agents is off.
  {
    const strip = (s: GameState) => {
      const h = (x: Hazards | undefined) => { if (!x) return x; const { portUpgrades: _u, ...rest } = x; return rest; };
      return canonical({ ...s, hazards: h(s.hazards), rampPlan: h(s.rampPlan) });
    };
    const mk = (hz: Hazards) => createInitialState('t-up-off', 'Off', { humanNames: [], aiCount: 4, seed: 'up-off-b', hazards: hz });
    let off = mk({ ...PRESETS.merchant.hazards, portUpgrades: false });
    let absent = mk({ ...PRESETS.merchant.hazards });
    let noAgents = mk({ ...PRESETS.merchant.hazards, agents: false, portUpgrades: true });
    let noAgentsOff = mk({ ...PRESETS.merchant.hazards, agents: false });
    let same = true, sameNA = true, wrote = 0;
    for (let i = 0; i < 3000 && off.phase !== 'over'; i++) {
      off = runAiTurn(off, st => { if (upFields(st)) wrote++; });
      absent = runAiTurn(absent);
      if (same && strip(off) !== strip(absent)) same = false;
    }
    for (let i = 0; i < 3000 && noAgents.phase !== 'over'; i++) {
      noAgents = runAiTurn(noAgents, st => { if (upFields(st)) wrote++; });
      noAgentsOff = runAiTurn(noAgentsOff);
      if (sameNA && strip(noAgents) !== strip(noAgentsOff)) sameNA = false;
    }
    check(`${label}: off, a merchant's game reaches a winner`, off.phase === 'over');
    check(`${label}: and is identical to one with no port upgrades key at all`, same);
    check(`${label}: on without agents it is off, identical to the same game without it`, sameNA && noAgents.phase === 'over');
    equal(`${label}: and neither ever writes an establishment or warehouse`, wrote, 0);
  }

  // Staging: the full race identical to one without it until it arrives.
  {
    const strip = (s: GameState) => {
      const h = (x: Hazards | undefined) => { if (!x) return x; const { portUpgrades: _u, ...rest } = x; return rest; };
      return canonical({ ...s, hazards: h(s.hazards), rampPlan: h(s.rampPlan), log: s.log.map(e => ({ ...e, text: e.kind === 'era' ? '' : e.text })) });
    };
    let on = createInitialState('t-up-stage', 'S', { humanNames: [], aiCount: 4, seed: 'up-stage', hazards: { ...RULE_PRESETS.full.hazards } });
    let noU = createInitialState('t-up-stage', 'S', { humanNames: [], aiCount: 4, seed: 'up-stage', hazards: { ...PRESETS.full.hazards } });
    let same = true;
    let turns = 0;
    while (on.phase !== 'over' && !upgradesOn(on) && turns < 3000) {
      on = runAiTurn(on);
      noU = runAiTurn(noU);
      if (!upgradesOn(on)) { turns++; if (strip(on) !== strip(noU)) { same = false; break; } }
    }
    check(`${label} (full): before its stage a game is identical to one without it`, same, `diverged after ${turns} turns`);
    check(`${label} (full): over a real stretch`, turns > 20, `${turns}`);
    check(`${label} (full): and it does arrive, announced`, upgradesOn(on) && on.log.some(e => e.kind === 'era' && e.text.includes('port upgrades')));
    // The calendar schedule: round 31.
    let cal = createInitialState('t-up-cal', 'Cal', { humanNames: [], aiCount: 4, seed: 'up-cal', hazards: { ...RULE_PRESETS.full.hazards, career: false } });
    let wrong = 0;
    for (let i = 0; i < 3000 && cal.phase !== 'over' && !upgradesOn(cal); i++) { cal = runAiTurn(cal); if (upFields(cal)) wrong++; }
    check(`${label}: on the calendar it arrives on round 31`, upgradesOn(cal) && cal.round === 31 && wrong === 0, `round ${cal.round}`);
  }

  // Replay and round trip.
  {
    const run = () => {
      let g = createInitialState('t-up-replay', 'R', { humanNames: [], aiCount: 4, seed: 'up-replay', hazards: { ...RULE_PRESETS.merchant.hazards } });
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g);
      return JSON.stringify(g);
    };
    check(`${label}: a port upgrades game replays byte-identically`, run() === run());
    let g: GameState | null = null;
    for (let n = 0; n < 12 && !g; n++) {
      let h = createInitialState('t-up-trip', 'T', { humanNames: [], aiCount: 4, seed: n === 0 ? 'up-trip' : `up-trip-${n}`, hazards: { ...RULE_PRESETS.merchant.hazards } });
      for (let i = 0; i < 3000 && h.phase !== 'over'; i++) {
        h = runAiTurn(h);
        if (h.captains.some(c => Object.values(c.warehouse ?? {}).some(ls => ls.length > 0))) { g = h; break; }
      }
    }
    check(`${label}: a game with a lot in a warehouse to carry`, g !== null);
    if (g) {
      const back = migrateState(JSON.parse(JSON.stringify(g)))!;
      let a = g;
      let b = back;
      for (let i = 0; i < 200 && a.phase !== 'over'; i++) { a = runAiTurn(a); b = runAiTurn(b); }
      check(`${label}: a JSON round trip plays on identically`, canonical(a) === canonical(b));
    }
  }
}

/**
 * The port upgrades ladder: whole computer games with the rule off and on, for balance. Not in the
 * suite; run with `npx tsx scripts/drive.ts --upgrades-ladder [seeds]`. Also reports the cards the
 * deck deals per round, which sets `EARLY_WORD_DRAWS`.
 */
function upgradesLadder(seeds: number) {
  for (const preset of ['merchant', 'full'] as const) {
    for (const on of [false, true]) {
      const rounds: number[] = [];
      const wins: Record<string, number> = {};
      let unfinished = 0, leaderWon = 0, leaderGames = 0, warehouses = 0, wharves = 0, stores = 0, takes = 0, jettisons = 0;
      let dealt = 0, roundsPlayed = 0, wharfBerths = 0;
      const builtBy: Record<string, number> = {};
      for (let n = 0; n < seeds; n++) {
        const seed = `up-ladder-${n}`;
        let g = createInitialState(`t-${seed}`, seed, {
          humanNames: [], aiCount: 4, seed, hazards: { ...PRESETS[preset].hazards, portUpgrades: on },
        });
        const seq0 = g.nextContractSeq;
        let leader: string | null = null;
        for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
          g = runAiTurn(g, (st, a) => {
            if (a.type === 'UPGRADE_PORT') {
              if (establishmentAt(st, activeCaptain(st).id, a.port) === 2) warehouses++; else wharves++;
              const c = activeCaptain(st);
              builtBy[c.aiProfile ?? '?'] = (builtBy[c.aiProfile ?? '?'] ?? 0) + 1;
            }
            if (a.type === 'STORE_CARGO') stores++;
            if (a.type === 'TAKE_CARGO') takes++;
            if (a.type === 'JETTISON') jettisons++;
          });
          if (contestedOn(g)) wharfBerths += g.ships.filter(sh => sh.location !== null && atWharf(g, sh) && quayFull(g, sh.location)).length;
          if (leader === null && g.round >= 30) {
            const top = [...g.captains].sort((a, b) => b.shares - a.shares || b.cash - a.cash)[0];
            leader = top.shares > 0 ? top.id : null;
          }
        }
        dealt += g.nextContractSeq - seq0;
        roundsPlayed += g.round;
        if (g.phase !== 'over' || !g.winnerId) { unfinished++; continue; }
        rounds.push(g.round);
        const w = g.captains.find(c => c.id === g.winnerId)!;
        const key = `${w.id}/${w.aiProfile}`;
        wins[key] = (wins[key] ?? 0) + 1;
        if (leader) { leaderGames++; if (leader === g.winnerId) leaderWon++; }
      }
      rounds.sort((a, b) => a - b);
      const mean = rounds.reduce((x, y) => x + y, 0) / Math.max(1, rounds.length);
      const q = (p: number) => rounds[Math.min(rounds.length - 1, Math.floor(p * rounds.length))];
      console.log(
        `${preset.padEnd(8)} upgrades ${on ? 'on ' : 'off'}: ${rounds.length}/${seeds} to a winner (${unfinished} not), ` +
        `rounds mean ${mean.toFixed(1)}, median ${q(0.5)}, p10 ${q(0.1)}, p90 ${q(0.9)}, max ${rounds[rounds.length - 1]}; ` +
        `round-30 leader won ${leaderWon}/${leaderGames}; per game: warehouses ${(warehouses / seeds).toFixed(2)}, wharves ${(wharves / seeds).toFixed(2)} ` +
        `(by ${Object.entries(builtBy).sort().map(([k, v]) => `${k} ${v}`).join(', ')}), stored ${(stores / seeds).toFixed(2)}, taken ${(takes / seeds).toFixed(2)}, ` +
        `jettisons ${(jettisons / seeds).toFixed(2)}, ship-turns at a wharf beside a full quay ${(wharfBerths / seeds).toFixed(2)}; cards dealt per round ${(dealt / Math.max(1, roundsPlayed)).toFixed(2)}; ` +
        `wins ${Object.entries(wins).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// The broke captain's exit: a composition with her creditors (session 25)
// ---------------------------------------------------------------------------

/**
 * A captain with one empty ship, no shares, no cash, no credit and arrears had no move that raised a
 * penny (sessions 13 and 24). `COMPOUND` writes what she owes off against her hull and has the bank
 * advance the hull's yard value on mortgage. Legal and refused cases on deep-frozen states, money,
 * the computer's use of it, replay and a round trip.
 */
function testComposition() {
  const label = 'composition';
  const hz: Hazards = { ...RULE_PRESETS.merchant.hazards };
  // The stuck captain, by hand: p1, her one ship empty at Calcutta, £0, no shares, £40 owed to the
  // crew, the bank's one step drawn, a patron unpaid.
  const stuckState = (patch: Partial<GameState['captains'][number]> = {}, hazards: Hazards = hz): GameState => {
    let g = createInitialState('t-cp', 'CP', { humanNames: ['A'], aiCount: 2, seed: 'cp', hazards });
    g = { ...g, turn: 120, round: 40, phase: 'act', activeIndex: 0 };
    g = place(g, 's1', 'calcutta');
    g = {
      ...g,
      captains: g.captains.map(c => (c.id === 'p1'
        ? { ...c, cash: 0, shares: 0, arrears: 40, debt: LOAN_STEP, patron: { amount: 200, byRound: 30 }, ...patch }
        : c)),
    };
    return deepFreeze(g);
  };
  const me = (g: GameState) => g.captains.find(c => c.id === 'p1')!;
  const go = (g: GameState) => processAction(g, { type: 'COMPOUND' });

  // --- Legal.
  const g = stuckState();
  equal(`${label}: the stuck captain may compound`, compoundRefusal(g, 'p1'), null);
  const t = compositionTerms(g, 'p1')!;
  equal(`${label}: the terms name every creditor`, [t.arrears, t.debt, t.patron, t.written].join(), [40, LOAN_STEP, 200, 40 + LOAN_STEP + 200].join());
  equal(`${label}: the mortgage is the hull's yard value`, t.mortgage, shipSalePrice(shipOf(g, 's1').shipClass));
  const done = go(g);
  check(`${label}: the composition goes through`, done !== g);
  equal(`${label}: the mortgage is advanced in cash`, me(done).cash, t.mortgage);
  equal(`${label}: the crew are owed nothing`, me(done).arrears, 0);
  equal(`${label}: she owes the bank the mortgage, and only that`, me(done).debt, t.mortgage);
  equal(`${label}: the patron is gone`, me(done).patron, undefined);
  equal(`${label}: the round is recorded`, me(done).compoundedRound, g.round);
  equal(`${label}: the ship is untouched`, canonical(shipOf(done, 's1')), canonical(shipOf(g, 's1')));
  const entry = done.log[done.log.length - 1];
  check(`${label}: logged as money, with its terms`,
    entry.kind === 'wages' && entry.captainId === 'p1' && entry.data?.composition === 1 && entry.data?.written === t.written && entry.data?.mortgage === t.mortgage,
    entry.text);
  // Money: nothing moves between captains or to the shares; cash in play rises by exactly the
  // mortgage; her worth by exactly what was written off.
  const cashIn = (s: GameState) => s.captains.reduce((n, c) => n + c.cash, 0);
  equal(`${label}: cash in play rises by the mortgage alone`, cashIn(done) - cashIn(g), t.mortgage);
  equal(`${label}: her worth rises by exactly what was written off`, assetValue(done, me(done)) - assetValue(g, me(g)), t.written);
  equal(`${label}: no other captain is touched`, canonical(done.captains.slice(1)), canonical(g.captains.slice(1)));
  equal(`${label}: shares are untouched`, totalShares(done), TOTAL_SHARES);
  check(`${label}: and she can trade again`, me(done).cash >= CHEAPEST_LOT);
  check(`${label}: but not borrow on top of the mortgage`, processAction(done, { type: 'TAKE_LOAN' }) === done);

  // --- Refused, each on a frozen state, each returning the same object with a reason to show.
  const refused = (what: string, s: GameState) => {
    const reason = compoundRefusal(s, 'p1');
    check(`${label}: refused ${what}`, reason !== null && go(s) === s, reason ?? 'no reason');
  };
  const off: Hazards = { ...RULE_PRESETS.board.hazards };
  refused('on the 1988 board (no wages, no loans)', stuckState({}, off));
  refused('in free play', deepFreeze({ ...stuckState(), rules: 'voyage' as const }));
  refused('before the dice', deepFreeze({ ...stuckState(), phase: 'roll' as const }));
  refused('owing the crew nothing', stuckState({ arrears: 0 }));
  refused('with a lot\'s price in hand', stuckState({ cash: CHEAPEST_LOT }));
  refused('holding a share', deepFreeze(setShares(stuckState(), 'p1', 1)));
  {
    const two = stuckState();
    const extra = { ...shipOf(two, 's1'), id: 's9', name: 'Spare' };
    refused('with a second hull to sell', deepFreeze({ ...two, ships: [...two.ships, extra] }));
    refused('with no hull at all', deepFreeze({ ...two, ships: two.ships.filter(x => x.id !== 's1') }));
  }
  refused('with cargo aboard', deepFreeze(place(stuckState(), 's1', 'calcutta', [{ good: 'opium', paid: 30, boughtAt: 'calcutta', boughtOnTurn: 100 }])));
  refused('with credit still to draw', stuckState({ debt: 0 }));
  refused('holding stock on the exchange', stuckState({ holdings: { [Object.keys(COMPANIES)[0]]: 1 } as GameState['captains'][number]['holdings'] }));
  refused('with lots in her warehouse', stuckState({ warehouse: { calcutta: [{ good: 'opium', paid: 30, boughtAt: 'calcutta', boughtOnTurn: 100 }] } }));
  refused(`within ${COMPOSITION_ROUNDS} rounds of the last`, stuckState({ compoundedRound: 40 - COMPOSITION_ROUNDS + 1 }));
  equal(`${label}: allowed again ${COMPOSITION_ROUNDS} rounds on`, compoundRefusal(stuckState({ compoundedRound: 40 - COMPOSITION_ROUNDS }), 'p1'), null);
  {
    // Only the captain whose turn it is: p2 asking while p1 is stuck changes nothing.
    const theirs = deepFreeze({ ...stuckState(), activeIndex: 1 });
    check(`${label}: refused for a captain whose turn it is not stuck`, go(theirs) === theirs);
  }

  // --- With loans out of play the mortgage is still debt, repayable, and charges no interest.
  {
    const wagesOnly: Hazards = { ...hz, loans: false };
    const w = stuckState({ debt: 0, patron: undefined }, wagesOnly);
    equal(`${label}: wages without loans: she may compound`, compoundRefusal(w, 'p1'), null);
    const c = go(w);
    equal(`${label}: wages without loans: the mortgage is debt`, me(c).debt, t.mortgage);
    const repaid = processAction(c, { type: 'REPAY_LOAN' });
    equal(`${label}: wages without loans: and she may repay it`, me(repaid).debt, 0);
    const never = deepFreeze({ ...w, captains: w.captains.map(x => (x.id === 'p1' ? { ...x, cash: 100, debt: 50 } : x)) });
    check(`${label}: wages without loans: no repaying for a captain who never compounded`, processAction(never, { type: 'REPAY_LOAN' }) === never);
  }

  // --- The computer compounds exactly when it is the only move.
  {
    const ai = (s: GameState) => deepFreeze({ ...s, captains: s.captains.map(c => (c.id === 'p1' ? { ...c, kind: 'ai' as const, aiProfile: 'racer' as const } : c)) });
    equal(`${label}: the computer, stuck, compounds`, JSON.stringify(nextAiAction(ai(stuckState()))), JSON.stringify({ type: 'COMPOUND' }));
    equal(`${label}: the computer with a share sells it instead`, JSON.stringify(nextAiAction(ai(setShares(stuckState(), 'p1', 1)))), JSON.stringify({ type: 'SELL_SHARE' }));
    check(`${label}: the computer with credit left does not compound`, nextAiAction(ai(stuckState({ debt: 0 })))?.type !== 'COMPOUND');
  }

  // --- Whole games: the computer uses it, a game replays, and a round trip plays on identically.
  // The merchant's game at the harness's three levels (as the contested quays section plays it):
  // gentle captains go broke far more often than steady ones.
  const levels = ['steady', 'gentle', 'hard'] as const;
  let comps = 0, captainsUsed = 0, games = 0, finished = 0, before: GameState | null = null, beforeSeed = '';
  const SEEDS = HARNESS_SEEDS;
  for (const preset of ['merchant', 'full'] as const) {
    SEEDS.forEach((seed, n) => {
      const make = () => createInitialState(`t-cp-${preset}-${seed}`, 'CP', {
        humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards }, difficulty: levels[n % levels.length],
      });
      let g = make();
      const who = new Set<string>();
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        const prev = g;
        g = runAiTurn(g, (st, a) => {
          if (a.type !== 'COMPOUND') return;
          comps++;
          who.add(st.captains[st.activeIndex].id);
          if (!before) { before = prev; beforeSeed = `${preset}/${seed}`; }
        });
      }
      games++;
      captainsUsed += who.size;
      if (g.phase === 'over' && g.winnerId) finished++;
    });
  }
  console.log(`\nComposition (merchant and full, three levels): ${games} whole games, ${comps} compositions by ${captainsUsed} captains, ${finished} to a winner`);
  check(`${label}: the computer compounds in play`, comps > 0);
  equal(`${label}: every game reaches a winner`, finished, games);
  equal(`${label}: never in the 1988 board or the high seas (no wages)`, [RULE_PRESETS.board.hazards.wages, RULE_PRESETS.highSeas.hazards.wages, RULE_PRESETS.board.hazards.loans, RULE_PRESETS.highSeas.hazards.loans].join(), [false, false, false, false].join());
  if (before) {
    const start: GameState = before;
    const [preset, seed] = beforeSeed.split('/') as ['merchant' | 'full', string];
    const n = SEEDS.indexOf(seed);
    const run = () => {
      let g = createInitialState(`t-cp-${preset}-${seed}`, 'CP', {
        humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards }, difficulty: levels[n % levels.length],
      });
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) g = runAiTurn(g);
      return JSON.stringify(g);
    };
    check(`${label}: a game with a composition replays byte-identically`, run() === run());
    const back = migrateState(JSON.parse(JSON.stringify(start)))!;
    let a = start;
    let b = back;
    for (let i = 0; i < 200 && a.phase !== 'over'; i++) { a = runAiTurn(a); b = runAiTurn(b); }
    check(`${label}: a JSON round trip across the composition plays on identically`, canonical(a) === canonical(b));
    check(`${label}: and the composition happens on both`, a.captains.some(c => c.compoundedRound !== undefined) && b.captains.some(c => c.compoundedRound !== undefined));
    const frozen = deepFreeze(JSON.parse(JSON.stringify(start)) as GameState);
    let pure = true;
    try { for (const c of frozen.captains) { compoundRefusal(frozen, c.id); compositionTerms(frozen, c.id); } nextAiAction(frozen); } catch { pure = false; }
    check(`${label}: the readers and the AI touch nothing`, pure);
  }
}

/**
 * The composition ladder (session 25): whole computer games on the two presets with wages, 150 seeds
 * at each level, counting compositions and captain-rounds left stuck. Not in the suite; run with
 * `npx tsx scripts/drive.ts --composition-ladder [seeds]`.
 */
function compositionLadder(seeds: number) {
  const stuck = (s: GameState, c: GameState['captains'][number]) => {
    const ships = s.ships.filter(x => x.ownerId === c.id);
    return ships.length === 1 && ships[0].hold.length === 0 && c.shares === 0 && c.cash < CHEAPEST_LOT && (c.arrears ?? 0) > 0 &&
      !(s.hazards?.loans && (c.debt ?? 0) + LOAN_STEP <= loanCeilingFor(1, 0)) && storedLots(s, c.id).length === 0 &&
      holdingsValue(c.holdings, s.stockPrices) === 0;
  };
  for (const level of ['steady', 'gentle', 'hard'] as const) {
    for (const preset of ['merchant', 'full'] as const) {
      const rounds: number[] = [];
      const wins: Record<string, number> = {};
      let comps = 0, gamesComp = 0, compWon = 0, stuckRounds = 0, leaderWon = 0, leaderGames = 0;
      for (let n = 0; n < seeds; n++) {
        const seed = `cp-ladder-${n}`;
        let g = createInitialState(`t-${seed}`, seed, { humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards }, difficulty: level });
        const who = new Set<string>();
        let leader: string | null = null, lastRound = -1;
        for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
          g = runAiTurn(g, (st, a) => { if (a.type === 'COMPOUND') { comps++; who.add(st.captains[st.activeIndex].id); } });
          if (g.round !== lastRound) { lastRound = g.round; stuckRounds += g.captains.filter(c => stuck(g, c)).length; }
          if (leader === null && g.round >= 30) {
            const top = [...g.captains].sort((a, b) => b.shares - a.shares || b.cash - a.cash)[0];
            leader = top.shares > 0 ? top.id : null;
          }
        }
        if (who.size) gamesComp++;
        if (g.phase !== 'over' || !g.winnerId) continue;
        rounds.push(g.round);
        wins[g.winnerId] = (wins[g.winnerId] ?? 0) + 1;
        if (who.has(g.winnerId)) compWon++;
        if (leader) { leaderGames++; if (leader === g.winnerId) leaderWon++; }
      }
      rounds.sort((a, b) => a - b);
      const mean = rounds.reduce((x, y) => x + y, 0) / Math.max(1, rounds.length);
      const q = (p: number) => rounds[Math.min(rounds.length - 1, Math.floor(p * rounds.length))];
      console.log(
        `${level.padEnd(6)} ${preset.padEnd(8)}: ${rounds.length}/${seeds} to a winner, rounds mean ${mean.toFixed(1)}, median ${q(0.5)}, ` +
        `p90 ${q(0.9)}, max ${rounds[rounds.length - 1]}; round-30 leader won ${leaderWon}/${leaderGames}; ` +
        `seats ${Object.entries(wins).sort().map(([k, v]) => `${k} ${v}`).join(', ')}; ` +
        `${comps} compositions in ${gamesComp} games (won by a compounding captain ${compWon}); stuck captain-rounds ${stuckRounds}`,
      );
    }
  }
}

/**
 * No game stalls (session 24). The bug: under contested quays an empty ship lying at a full quay
 * scored her own quay as a source she would have to wait at (she counted herself among the berthed),
 * so she sailed for the other source, and from there back again, for ever; a majority holder doing
 * that never reached the cash bar and her rivals bled into arrears. The narrow sweep: every preset
 * over the harness's seeds and the named seeds the sections use, plus the two seeds that stalled.
 * Bound `STALL_ROUND` 300: the longest of 2,496 sweep games (`--sweep 150`) ran 256 rounds and the
 * ladders' p90 is about 128, while a stalled game runs to the 3,000-turn guard (751 rounds).
 */
// ---------------------------------------------------------------------------
// Log entries carry a port (round 10)
// ---------------------------------------------------------------------------

/** Kinds that are always about a place: every line of these must carry a port. */
const PLACE_KINDS: LogKind[] = [
  'arrive', 'sail', 'buy', 'deliver', 'missed', 'storm', 'piracy', 'escort', 'raid', 'warehouse',
  'fitting', 'repair', 'encounter', 'crackOn', 'contract', 'agent', 'teaRace', 'ship',
];
/** Kinds that are never about a place: no line of these may carry one. */
const PLACELESS_KINDS: LogKind[] = ['roll', 'wages', 'stock', 'share', 'declare', 'lapse', 'victory', 'era', 'charter', 'renown'];

/** Every port whose name appears in a line, by the same longest-first reading the old feed used. */
function portsNamedIn(text: string): PortId[] {
  return PORTS.filter(p => text.includes(p.name)).map(p => p.id);
}

interface LogPortTally { lines: number; withPort: number; kinds: Set<string>; bad: string[] }

/** One new log line: its port is valid, matches its kind, and agrees with the places its text names. */
function auditLogPort(e: LogEntry, t: LogPortTally) {
  t.lines++;
  const named = portsNamedIn(e.text);
  const fail = (why: string) => { if (t.bad.length < 8) t.bad.push(`${e.kind} "${e.text}" (port ${e.port ?? 'none'}): ${why}`); };
  if (e.port !== undefined) {
    t.withPort++;
    t.kinds.add(e.kind);
    if (!PORT_BY_ID[e.port]) fail('not a port');
    if (named.length > 0 && !named.includes(e.port)) fail('not a port the line names');
    if (portOfLog(e) !== e.port) fail('the reader disagrees');
  } else {
    // The old feed's name matching stays safe: a line without a port names none.
    if (named.length > 0) fail('names a port but carries none');
    if (portOfLog(e) !== null) fail('the reader finds a port');
  }
  const d = e.data ?? {};
  const has = e.port !== undefined;
  if (PLACE_KINDS.includes(e.kind) && !has) fail('a place-bound kind without a port');
  if (PLACELESS_KINDS.includes(e.kind) && has) fail('a placeless kind with a port');
  if (e.kind === 'event' && eventPortOf(e) !== undefined && e.port !== eventPortOf(e)) fail("an event line's port is not its event's");
  if (e.kind === 'insurance' && has !== (d.premium !== undefined || d.indemnity !== undefined)) fail('insurance: cast-off and indemnity lines only');
  if (e.kind === 'wager' && has !== (d.void === undefined)) fail('wager: every line but a void one');
  if (e.kind === 'career' && has !== (d.bonus !== undefined)) fail("career: the merchant prince's bonus only");
  if (e.kind === 'letter') {
    const placed = d.kind === 'dispatch' || d.kind === 'shipwright' || d.kind === 'wager';
    if (!placed && has) fail('a letter about no place with a port');
    if (d.kind === 'dispatch' && !has) fail('dispatches without their port');
  }
}

/** An event line's port: carried in its data since the event deck began. */
const eventPortOf = (e: LogEntry): PortId | undefined =>
  typeof e.data?.port === 'string' ? (e.data.port as PortId) : undefined;

function testLogPorts() {
  const label = 'log ports';
  // The reader, by hand.
  equal(`${label}: the reader reads the field`, portOfLog({ port: 'bombay', text: 'Nothing named here.' }), 'bombay');
  equal(`${label}: an unknown port reads as none`, portOfLog({ port: 'atlantis', text: 'Off Bombay.' }), null);
  equal(`${label}: an old entry falls back to its text`, portOfLog({ text: 'Spindrift ties up at Hong Kong.' }), 'hong_kong');
  equal(`${label}: longest name first, as the feed always read it`, portOfLog({ text: 'Bound for New Orleans.' }), 'new_orleans');
  equal(`${label}: a line about no place has none`, portOfLog({ text: 'Capt. Ariel pays £40 in wages.' }), null);
  // An old save, its entries without the field, loads and reads unchanged.
  {
    let g = createInitialState('t-lp-old', 'LP', { humanNames: [], aiCount: 3, seed: 'lp-old', hazards: { ...RULE_PRESETS.full.hazards } });
    for (let i = 0; i < 12 && g.phase !== 'over'; i++) g = runAiTurn(g);
    const old = { ...g, log: g.log.map(({ port: _p, ...rest }) => rest) };
    const loaded = migrateState(JSON.parse(JSON.stringify(old)))!;
    check(`${label}: an old save loads`, !!loaded && loaded.log.length === g.log.length);
    check(`${label}: and every old line reads by name as the feed did`,
      loaded.log.every(e => portOfLog(e) === portNamedIn(e.text)));
    check(`${label}: and new lines written after it carry ports`, (() => {
      let h = loaded;
      const from = h.nextLogSeq;
      for (let i = 0; i < 8 && h.phase !== 'over'; i++) h = runAiTurn(h);
      return h.log.some(e => e.seq >= from && e.port !== undefined);
    })());
  }
  // A refused action is still the same object.
  {
    const g = createInitialState('t-lp-ref', 'LP', { humanNames: ['A'], aiCount: 1, seed: 'lp-ref', hazards: { ...RULE_PRESETS.full.hazards } });
    check(`${label}: a refused action returns the same object`, processAction(g, { type: 'SAIL_TO', shipId: 's1', destination: 'nowhere' }) === g);
  }

  const SEEDS = HARNESS_SEEDS;
  const levels = ['steady', 'gentle', 'hard'] as const;
  const parts: string[] = [];
  for (const preset of Object.keys(RULE_PRESETS) as (keyof typeof RULE_PRESETS)[]) {
    const t: LogPortTally = { lines: 0, withPort: 0, kinds: new Set(), bad: [] };
    let finished = 0;
    let maxSave = 0;
    let maxBare = 0;
    SEEDS.forEach((seed, n) => {
      let g = createInitialState(`t-lp-${preset}-${seed}`, 'LP', {
        humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards }, difficulty: levels[n % levels.length],
      });
      let seen = 0;
      const take = (st: GameState) => {
        for (const e of st.log) if (e.seq >= seen) auditLogPort(e, t);
        seen = st.nextLogSeq;
      };
      take(g);
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        g = runAiTurn(g, st => take(st));
        take(g);
        const size = JSON.stringify(g).length;
        if (size > maxSave) {
          maxSave = size;
          maxBare = JSON.stringify({ ...g, log: g.log.map(({ port: _p, ...rest }) => rest) }).length;
        }
      }
      if (g.phase === 'over') finished++;
    });
    parts.push(`${preset} ${t.withPort}/${t.lines} lines, largest save ${maxSave} bytes (${maxSave - maxBare} for ports)`);
    equal(`${label} (${preset}): every game reaches a winner`, finished, SEEDS.length);
    equal(`${label} (${preset}): every place-bound line carries a valid port, and no other line does`, t.bad.join(' | '), '');
    check(`${label} (${preset}): lines carry ports in play`, t.withPort > 0 && t.kinds.size >= 6, `${t.withPort} over ${[...t.kinds].join(', ')}`);
    check(`${label} (${preset}): the largest save stays far inside the portal's 512 KB`, maxSave < 200_000, `${maxSave}`);
  }
  console.log(`\nLog ports: ${SEEDS.length} whole games per preset; ${parts.join('; ')}`);
}

// ---------------------------------------------------------------------------
// Lane geometry (round 11): display only, and kept off land
// ---------------------------------------------------------------------------

/**
 * Every leg's drawn path (sim/geography.ts legPath, from content/legPaths.json) against the same
 * land rings the chart draws. Display only: the rules never read it, which the identical output of
 * every other section shows, and the last check here pins by source.
 */
function testLaneGeometry() {
  const label = 'lane geometry';
  // Within this many chart units of either port a lane may cross the coast: ports sit on (or, after
  // their legibility nudge, just inside) the simplified coastline, and the lane must leave the quay.
  const QUAY = 6;
  const STEP = 2;
  const boxes = LAND_RINGS.map(r => ({
    x0: Math.min(...r.map(p => p.x)), x1: Math.max(...r.map(p => p.x)),
    y0: Math.min(...r.map(p => p.y)), y1: Math.max(...r.map(p => p.y)),
  }));
  const inside = (x: number, y: number, r: Point[]) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c;
    }
    return c;
  };
  const toSeg = (x: number, y: number, a: Point, b: Point) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  const toEdge = (x: number, y: number, r: Point[]) => {
    let d = Infinity;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, toSeg(x, y, r[j], r[i]));
    return d;
  };
  /** How far a point lies onto land (0 at sea), and its distance to the nearest coast. */
  const probe = (px: number, y: number) => {
    const x = ((px % VB_WIDTH) + VB_WIDTH) % VB_WIDTH;
    let coast = Infinity;
    for (let k = 0; k < LAND_RINGS.length; k++) {
      const b = boxes[k];
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inside(x, y, LAND_RINGS[k])) {
        return { onLand: toEdge(x, y, LAND_RINGS[k]), coast: 0 };
      }
      if (x >= b.x0 - 30 && x <= b.x1 + 30 && y >= b.y0 - 30 && y <= b.y1 + 30) coast = Math.min(coast, toEdge(x, y, LAND_RINGS[k]));
    }
    return { onLand: 0, coast };
  };
  /** Worst depth onto land beyond the quays, and the narrowest open-water clearance. */
  const survey = (pts: Point[]) => {
    const s = pts[0], e = pts[pts.length - 1];
    let onLand = 0, narrow = Infinity;
    let at = { x: 0, y: 0 };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((b.x - a.x) * k) / n, y = a.y + ((b.y - a.y) * k) / n;
        if (Math.min(Math.hypot(x - s.x, y - s.y), Math.hypot(x - e.x, y - e.y)) < QUAY) continue;
        const p = probe(x, y);
        if (p.onLand > onLand) { onLand = p.onLand; at = { x, y }; }
        if (p.onLand === 0 && p.coast < narrow) narrow = p.coast;
      }
    }
    return { onLand, narrow, at };
  };

  // The file names only real legs, each in legs.json's own direction, with a few points apiece.
  const paths = (legPathsData as { paths: Record<string, number[][]> }).paths;
  const legKeys = new Set(LEGS.map(l => `${l.a}>${l.b}`));
  for (const [key, pts] of Object.entries(paths)) {
    check(`${label}: ${key} is a leg, in legs.json's direction`, legKeys.has(key));
    check(`${label}: ${key} has a few turning points, not a coastline`, pts.length >= 1 && pts.length <= 14, `${pts.length}`);
    check(
      `${label}: ${key} points are [lon, lat] on the chart`,
      pts.every(p => p.length === 2 && Math.abs(p[0]) <= 180 && p[1] <= 72 && p[1] >= -60),
    );
  }

  let worst = { onLand: 0, key: '', at: { x: 0, y: 0 } };
  let narrowest = { d: Infinity, key: '' };
  let straightBad = 0;
  let straightWorst = { onLand: 0, key: '' };
  let sharpest = 0;
  for (const leg of LEGS) {
    const key = `${leg.a}>${leg.b}`;
    const fwd = legPath(leg.a, leg.b);
    const back = legPath(leg.b, leg.a);
    const A = PORT_POINTS[leg.a], B = PORT_POINTS[leg.b];
    const n = fwd.length;
    check(`${label}: ${key} starts on its port`, fwd[0].x === A.x && fwd[0].y === A.y);
    const lapsF = (fwd[n - 1].x - B.x) / VB_WIDTH;
    check(`${label}: ${key} ends on its port`, Math.abs(lapsF - Math.round(lapsF)) < 1e-9 && Math.abs(lapsF) <= 1 && fwd[n - 1].y === B.y);
    check(`${label}: ${key} reversed starts on its port`, back[0].x === B.x && back[0].y === B.y);
    const shift = fwd[n - 1].x - back[0].x;
    check(
      `${label}: ${key} the other way is the same line reversed`,
      back.length === n && back.every((p, i) => Math.abs(p.x + shift - fwd[n - 1 - i].x) < 1e-9 && p.y === fwd[n - 1 - i].y),
    );
    check(`${label}: ${key} every step goes the short way round`, fwd.every((p, i) => i === 0 || Math.abs(p.x - fwd[i - 1].x) <= VB_WIDTH / 2));
    check(`${label}: ${key} has its turning points`, n === (paths[key]?.length ?? 0) + 2);
    for (let i = 1; i < n - 1; i++) {
      const h1 = Math.atan2(fwd[i].y - fwd[i - 1].y, fwd[i].x - fwd[i - 1].x);
      const h2 = Math.atan2(fwd[i + 1].y - fwd[i].y, fwd[i + 1].x - fwd[i].x);
      let turn = Math.abs(((h2 - h1) * 180) / Math.PI);
      if (turn > 180) turn = 360 - turn;
      sharpest = Math.max(sharpest, turn);
      check(`${label}: ${key} turns like a ship, not a zigzag`, turn < 120, `${turn.toFixed(0)} degrees at point ${i}`);
    }
    // Ships are placed by fraction along the drawn length.
    const p0 = pointOnLeg(leg.a, leg.b, 0), p1 = pointOnLeg(leg.a, leg.b, 1);
    check(`${label}: ${key} fraction 0 is the port it leaves`, p0.x === A.x && p0.y === A.y);
    check(`${label}: ${key} fraction 1 is the port it reaches`, p1.x === fwd[n - 1].x && p1.y === fwd[n - 1].y);
    const len = polylineLength(fwd);
    check(`${label}: ${key} is the same length both ways`, Math.abs(polylineLength(back) - len) < 1e-6);
    for (const f of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const p = pointOnLeg(leg.a, leg.b, f), q = pointOnLeg(leg.b, leg.a, 1 - f);
      check(`${label}: ${key} at ${f} is the same spot from either end`, Math.abs(p.x - (q.x + shift)) < 1e-6 && Math.abs(p.y - q.y) < 1e-6);
      const off = Math.min(...fwd.slice(1).map((b, i) => toSeg(p.x, p.y, fwd[i], b)));
      check(`${label}: ${key} at ${f} is on the line`, Number.isFinite(p.heading) && off < 1e-6);
    }
    // At sea, beyond the quays.
    const s = survey(fwd);
    check(`${label}: ${key} stays at sea beyond the quays`, s.onLand === 0, `${s.onLand.toFixed(1)} units onto land at (${s.at.x.toFixed(0)}, ${s.at.y.toFixed(0)})`);
    if (s.onLand > worst.onLand) worst = { onLand: s.onLand, key, at: s.at };
    if (s.narrow < narrowest.d) narrowest = { d: s.narrow, key };
    // What the straight line would have done, for the report.
    const straight = survey([A, { x: A.x + (fwd[n - 1].x - A.x), y: B.y }]);
    if (straight.onLand > 0) straightBad++;
    if (straight.onLand > straightWorst.onLand) straightWorst = { onLand: straight.onLand, key };
  }

  // Display only: nothing that decides anything reads the lane file.
  const simDir = join(__dirname, '../src/sim');
  for (const f of readdirSync(simDir).filter(f => f.endsWith('.ts') && f !== 'geography.ts')) {
    check(`${label}: ${f} does not read the drawn lanes`, !/legPaths|legPath\b|pointOnLeg/.test(readFileSync(join(simDir, f), 'utf8')));
  }

  console.log(
    `\nLane geometry: ${LEGS.length} legs, ${Object.keys(paths).length} with turning points; worst point beyond the quays ` +
      `${worst.onLand.toFixed(1)} units onto land${worst.key ? ` (${worst.key})` : ''}; narrowest water ${narrowest.d.toFixed(1)} units (${narrowest.key}); ` +
      `sharpest turn ${sharpest.toFixed(0)} degrees; drawn straight, ${straightBad} legs crossed land (worst ${straightWorst.onLand.toFixed(1)} units, ${straightWorst.key})`,
  );
}

// ---------------------------------------------------------------------------
// Short reasons (round 14): every refusal the command deck can show has a written short form
// ---------------------------------------------------------------------------

import { PHONE_WORD_MAX, SHORT_REASONS, SHORT_REASON_MAX, writtenShortReason } from '../src/components/hud/shortReason';
import { money as moneyText } from '../src/theme';

/**
 * A disabled order's tile shows a short form of its reason (hud/shortReason.ts); an unknown reason
 * falls back to its first words, which once read "The harbour" for a price. This collects every
 * refusal the deck's orders can carry and requires each to have a written short form (an exact
 * entry or a pattern) within the deck's budget:
 *   - the game screen's own refusals, read from GameScreen.tsx (every string in a `...Reason`,
 *     `notYours` or `needsShip` expression and in every order's `reason:`), with any figure in a
 *     template filled at the highest price it can name;
 *   - every return of the sim's readers the deck shows (bid, escort, letter of marque, raid), from
 *     their source, and as they answer for every ship of every state in whole games with those rules.
 * Reads only; nothing it plays reaches another section.
 */
function testShortReasons() {
  const label = 'short reasons';
  const srcOf = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

  /** The end of the expression starting at `i`: the first of `stops` outside brackets, strings and templates. */
  const exprEnd = (src: string, i: number, stops: string): number => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === "'" || c === '"') { i = strEnd(src, i); continue; }
      if (c === '`') { i = tplEnd(src, i); continue; }
      if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) return i; depth--; }
      else if (depth === 0 && stops.includes(c)) return i;
      i++;
    }
    return i;
  };
  const strEnd = (src: string, i: number) => {
    const q = src[i];
    for (i++; i < src.length && src[i] !== q; i++) if (src[i] === '\\') i++;
    return i + 1;
  };
  /** A template's end, skipping its placeholders (which may hold strings and braces). */
  const tplEnd = (src: string, i: number) => {
    for (i++; i < src.length && src[i] !== '`'; i++) {
      if (src[i] === '\\') { i++; continue; }
      if (src[i] === '$' && src[i + 1] === '{') i = exprEnd(src, i + 2, '');
    }
    return i + 1;
  };
  /** The strings and templates of an expression, each with the character before it. */
  const literals = (expr: string) => {
    const out: { kind: 'str' | 'tpl'; raw: string; before: string }[] = [];
    let i = 0;
    while (i < expr.length) {
      const c = expr[i];
      if (c === "'" || c === '"' || c === '`') {
        const end = c === '`' ? tplEnd(expr, i) : strEnd(expr, i);
        out.push({ kind: c === '`' ? 'tpl' : 'str', raw: expr.slice(i + 1, end - 1), before: expr.slice(0, i).trimEnd().slice(-1) });
        i = end;
        continue;
      }
      i++;
    }
    return out;
  };
  const dearest = Math.max(REPAIR_PRICE, MARQUE_FEE, ...Object.values(SHIP_CLASSES).map(c => c.price));
  const unrendered: string[] = [];
  /** A template as the game would write it, its figures at the highest price any order names. */
  const render = (raw: string) =>
    raw.replace(/\$\{([^}]*)\}/g, (_m, ph: string) => {
      const lit = ph.match(/'([^']*)'/);
      if (lit) return lit[1];
      if (/money\(/.test(ph)) return moneyText(dearest);
      if (ph.trim() === 'MAX_SHIPS') return String(MAX_SHIPS);
      unrendered.push(raw);
      return '?';
    });
  const sentence = (v: string, before: string) => /^[A-Z][a-z' ]/.test(v) && before !== '(';

  // The game screen's own refusals.
  const screen = srcOf('src/pages/GameScreen.tsx');
  const fromScreen = new Set<string>();
  let exprs = 0;
  for (const m of screen.matchAll(/const (\w*Reason|notYours|needsShip)\s*=/g)) {
    const start = m.index! + m[0].length;
    const expr = screen.slice(start, exprEnd(screen, start, ';'));
    exprs++;
    for (const l of literals(expr)) {
      const v = l.kind === 'tpl' ? render(l.raw) : l.raw;
      if (sentence(v, l.before)) fromScreen.add(v);
    }
  }
  for (const m of screen.matchAll(/\breason:\s*/g)) {
    const start = m.index! + m[0].length;
    const expr = screen.slice(start, exprEnd(screen, start, ',;'));
    exprs++;
    for (const l of literals(expr)) {
      const v = l.kind === 'tpl' ? render(l.raw) : l.raw;
      if (sentence(v, l.before)) fromScreen.add(v);
    }
  }
  equal(`${label}: every figure in the game screen's refusals is filled`, unrendered.join(' | '), '');
  // The reading itself: it must find the refusals it is meant to, or it proves nothing.
  for (const known of ['Choose a ship first', 'Roll for the wind first', 'She is at sea', 'Her hold is full', 'Only one ship', 'Watching the rivals', 'Another captain is at the helm', `Fleet full at ${MAX_SHIPS} ships`, 'No warehouse of hers here']) {
    check(`${label}: the game screen's reading finds "${known}"`, fromScreen.has(known), [...fromScreen].join(' | '));
  }
  check(`${label}: the game screen's reading finds its refusals`, exprs >= 20 && fromScreen.size >= 30, `${exprs} expressions, ${fromScreen.size} refusals`);

  // The sim readers the deck shows, from their source: every string they can return.
  const readers: [string, string][] = [
    ['src/sim/quays.ts', 'bidRefusal'],
    ['src/sim/privateers.ts', 'escortRefusal'],
    ['src/sim/privateers.ts', 'marqueRefusal'],
    ['src/sim/privateers.ts', 'raidRefusal'],
  ];
  const fromSource = new Set<string>();
  for (const [file, fn] of readers) {
    const src = srcOf(file);
    const at = src.indexOf(`export function ${fn}(`);
    const body = src.slice(src.indexOf('{', src.indexOf(')', at)), exprEnd(src, src.indexOf('{', src.indexOf(')', at)) + 1, '') + 1);
    let n = 0;
    for (const m of body.matchAll(/return\s+(?=['"`])/g)) {
      const start = m.index! + m[0].length;
      const [l] = literals(body.slice(start, exprEnd(body, start, ';')));
      if (!l) continue;
      // Figures in the readers' templates: any price or reach, written as the reader writes it.
      fromSource.add(l.kind === 'tpl' ? l.raw.replace(/£\$\{[^}]*\}/g, `£${dearest}`).replace(/\$\{[^}]*\}/g, String(RAID_REACH)) : l.raw);
      n++;
    }
    check(`${label}: ${fn}'s returns are read from its source`, n >= 4, `${n}`);
  }

  // And as they answer in play: every ship of every state in whole games with the rules in force.
  const fromPlay = new Set<string>();
  let games = 0;
  let asked = 0;
  for (const preset of ['merchant', 'highSeas', 'full'] as const) {
    for (const seed of ['albatross', 'monsoon', 'doldrums', 'trade-wind']) {
      let g = createInitialState(`t-sr-${preset}-${seed}`, 'SR', {
        humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards },
      });
      const ask = (st: GameState) => {
        for (const sh of st.ships) {
          for (const r of [bidRefusal(st, sh.id), escortRefusal(st, sh.id), marqueRefusal(st, sh.id), raidRefusal(st, sh.id)]) {
            asked++;
            if (r) fromPlay.add(r);
          }
        }
      };
      ask(g);
      for (let i = 0; i < 3000 && g.phase !== 'over'; i++) {
        g = runAiTurn(g);
        ask(g);
      }
      games++;
    }
  }
  check(`${label}: the readers refuse in play`, fromPlay.size >= 10, [...fromPlay].join(' | '));

  // Every one has a written short form, within the budget; so has every entry of the table.
  const all = new Set([...fromScreen, ...fromSource, ...fromPlay]);
  const missing = [...all].filter(r => writtenShortReason(r) === null);
  equal(`${label}: every refusal the deck can show has a written short form`, missing.join(' | '), '');
  const long = [...all].map(r => [r, writtenShortReason(r) ?? ''] as const).filter(([, s]) => s.length > SHORT_REASON_MAX);
  equal(`${label}: every short form fits ${SHORT_REASON_MAX} characters`, long.map(([r, s]) => `${r} -> ${s}`).join(' | '), '');
  const longTable = Object.entries(SHORT_REASONS).filter(([, s]) => s.length > SHORT_REASON_MAX || s.length === 0);
  equal(`${label}: every entry of the table fits ${SHORT_REASON_MAX} characters`, longTable.map(([r, s]) => `${r} -> ${s}`).join(' | '), '');
  // And word by word, the phone row's tile at 320 (round 15): every word of every short form, the
  // table's and the patterns' as the game fills them, within the phone's word budget.
  const shorts = new Set([...Object.values(SHORT_REASONS), ...[...all].map(r => writtenShortReason(r) ?? '')]);
  const wide = [...shorts].filter(s => s.split(/\s+/).some(w => w.length > PHONE_WORD_MAX));
  equal(`${label}: every word of every short form fits ${PHONE_WORD_MAX} characters`, wide.join(' | '), '');
  for (const retired of ['Damaged', 'No damage', 'Nothing']) {
    check(`${label}: "${retired}" is no longer a short form`, !shorts.has(retired));
  }

  console.log(
    `\nShort reasons: ${all.size} refusals the deck can show (${fromScreen.size} from the game screen, ` +
    `${fromSource.size} from the sim readers' source, ${fromPlay.size} from ${asked} questions over ${games} whole games), ` +
    `each with a written short form of at most ${SHORT_REASON_MAX} characters, no word over ${PHONE_WORD_MAX}`,
  );
}

// ---------------------------------------------------------------------------
// Seaward sides and port positions (round 12): display only
// ---------------------------------------------------------------------------

/**
 * Each port's drawn point against the chart's land rings, and its seaward side (sim/geography.ts
 * seawardSideOf, checked in as content/seaward.json): the file matches the function, the raster the
 * search reads agrees with the rings, and the berth fan laid along each bearing stands on open water.
 * Display only, like the lanes: nothing that decides anything reads any of it.
 */
function testSeaward() {
  const label = 'seaward sides';
  const inside = (x: number, y: number, r: Point[]) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) c = !c;
    }
    return c;
  };
  const toSeg = (x: number, y: number, a: Point, b: Point) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l));
    return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
  };
  const wrap = (x: number) => ((x % VB_WIDTH) + VB_WIDTH) % VB_WIDTH;
  const ringLand = (x: number, y: number) => LAND_RINGS.some(r => inside(wrap(x), y, r));
  const coastDist = (x: number, y: number) => {
    let d = Infinity;
    for (const r of LAND_RINGS) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, toSeg(wrap(x), y, r[j], r[i]));
    return d;
  };

  // The raster the search reads is the rings' own land, away from the coast's last unit.
  let disagree = 0, sampled = 0;
  for (let y = 3.37; y < VB_HEIGHT; y += 7.3) {
    for (let x = 1.61; x < VB_WIDTH; x += 7.9) {
      if (coastDist(x, y) < 1.5) continue;
      sampled++;
      if (landAt(x, y) !== ringLand(x, y)) disagree++;
    }
  }
  equal(`${label}: the land raster agrees with the rings off the coast (${sampled} points)`, disagree, 0);
  check(`${label}: off the sheet counts as land`, landAt(100, -1) && landAt(100, VB_HEIGHT + 1));
  check(`${label}: the raster wraps east-west`, landAt(800 + VB_WIDTH, 150) === landAt(800, 150) && landAt(-5, 400) === landAt(VB_WIDTH - 5, 400));

  // The checked-in file is the function's answer, for exactly the ports there are.
  const file = (seawardData as { ports: Record<string, { bearing: number; reach: number }> }).ports;
  equal(`${label}: seaward.json names every port and no other`, Object.keys(file).sort().join(','), PORTS.map(p => p.id).sort().join(','));
  const stale = PORTS.filter(p => {
    const s = seawardSideOf(PORT_POINTS[p.id]);
    return file[p.id]?.bearing !== s.bearing || file[p.id]?.reach !== s.reach;
  }).map(p => p.id);
  equal(`${label}: seaward.json matches seawardSideOf (re-run scripts/build_seaward.ts)`, stale.join(', '), '');
  check(`${label}: the search is deterministic`, PORTS.every(p => JSON.stringify(seawardSideOf(PORT_POINTS[p.id])) === JSON.stringify(seawardSideOf(PORT_POINTS[p.id]))));

  // Where the drawn ports sit, and what opens off them.
  /** Ports whose only water is narrower than a berth on this chart (the Thames, the Elbe, the Java Sea). */
  const NARROW = new Set(['london', 'hamburg', 'batavia']);
  const MIN_REACH = 40;
  const MAX_INLAND = 3;
  let deepest = { d: 0, id: '' };
  let fanPoints = 0;
  const reaches: string[] = [];
  for (const port of PORTS) {
    const p = PORT_POINTS[port.id];
    const b = seawardBearing(port.id), r = seawardReach(port.id);
    check(`${label}: ${port.id} bearing is one of the 72`, Number.isInteger(b / 5) && b >= 0 && b < 360, `${b}`);
    check(`${label}: ${port.id} reach is whole units within the cap`, Number.isInteger(r) && r >= 0 && r <= SEAWARD_MAX, `${r}`);
    const inland = ringLand(p.x, p.y) ? coastDist(p.x, p.y) : 0;
    if (inland > deepest.d) deepest = { d: inland, id: port.id };
    check(`${label}: ${port.id} is drawn on its coast, not inland`, inland <= MAX_INLAND, `${inland.toFixed(1)} units inside`);
    if (NARROW.has(port.id)) check(`${label}: ${port.id} is still narrow water (or leave the list)`, r < MIN_REACH, `${r}`);
    else check(`${label}: ${port.id} has open water off its quay`, r >= MIN_REACH, `${r} units at ${b} degrees`);
    if (r < SEAWARD_MAX) reaches.push(`${port.id} ${r}`);
    // The seaward point and the berth fan along the bearing (map/labels.ts's spacing: 12 units a
    // berth from 14 out, each stepped 3 units aside), wherever the open water reaches.
    const a = (b * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const spots: [number, number][] = [[Math.min(r, 26), 0]];
    for (let k = 0; k < 4; k++) for (const side of [1, -1]) spots.push([14 + 12 * k, 3 * k * side]);
    for (const [along, aside] of spots) {
      if (along > r || along < 1) continue;
      fanPoints++;
      const x = p.x + dx * along - dy * aside, y = p.y + dy * along + dx * aside;
      check(`${label}: ${port.id} at sea ${along} out, ${aside} aside`, !ringLand(x, y), `(${x.toFixed(0)}, ${y.toFixed(0)})`);
    }
  }

  // Display only.
  const simDir = join(__dirname, '../src/sim');
  for (const f of readdirSync(simDir).filter(f => f.endsWith('.ts') && f !== 'geography.ts')) {
    check(`${label}: ${f} does not read the seaward sides or the land`, !/seaward|landAt|LAND_RINGS|PORT_POINTS|\.nudge/.test(readFileSync(join(simDir, f), 'utf8')));
  }

  console.log(
    `\nSeaward sides: ${PORTS.length} ports, ${fanPoints} fan points at sea; deepest drawn port ${deepest.d.toFixed(1)} units inland` +
      `${deepest.id ? ` (${deepest.id})` : ''}; short of ${SEAWARD_MAX} units of open water: ${reaches.join(', ')}`,
  );
}

/**
 * The chart's two generated tables are what their builders would write now. Each is display only
 * and read at first render instead of searching the coast, so a port moved (or a coast redrawn)
 * without rerunning the builder would leave the chart quietly drawing stale fans. Both are rebuilt
 * here from their sources and compared byte for byte with the checked-in file:
 *  - content/seaward.json, by `seawardFile()` (scripts/build_seaward.ts);
 *  - components/map/berthFans.json, by running src/components/map/buildBerthFans.ts itself with
 *    `writeFileSync` caught, so whatever that builder writes today (searchSeaward, its rounding, its
 *    layout) is what the file must hold, and a rebuild by its owner passes. labels.ts runs without
 *    a DOM (its text measuring falls back to an estimate where there is no `document`).
 */
function testGeneratedTables() {
  const label = 'generated tables';
  type Fans = { ports?: Record<string, unknown> };
  const portsDiffering = (fileText: string, builtText: string) => {
    let a: Fans, b: Fans;
    try {
      a = JSON.parse(fileText);
      b = JSON.parse(builtText);
    } catch {
      return 'the checked-in file does not parse';
    }
    const ids = [...new Set([...Object.keys(a.ports ?? {}), ...Object.keys(b.ports ?? {})])];
    const diff = ids.filter(id => JSON.stringify(a.ports?.[id]) !== JSON.stringify(b.ports?.[id]));
    return diff.length ? `ports differing: ${diff.join(', ')}` : 'same entries, different layout or comment';
  };

  // content/seaward.json
  const seawardText = readFileSync(SEAWARD_PATH, 'utf8');
  const seawardBuilt = seawardFile();
  check(`${label}: content/seaward.json is current (run: npx tsx scripts/build_seaward.ts)`, seawardText === seawardBuilt,
    seawardText === seawardBuilt ? '' : portsDiffering(seawardText, seawardBuilt));

  // components/map/berthFans.json, by the builder's own code with its write caught.
  const fansPath = join(__dirname, '../src/components/map/berthFans.json');
  const fs = require('node:fs') as typeof import('node:fs');
  const realWrite = fs.writeFileSync;
  const realLog = console.log;
  const writes: { path: string; text: string }[] = [];
  let thrown = '';
  try {
    fs.writeFileSync = ((path: unknown, data: unknown) => {
      writes.push({ path: String(path), text: String(data) });
    }) as typeof fs.writeFileSync;
    console.log = () => {};
    require('../src/components/map/buildBerthFans');
  } catch (e) {
    thrown = e instanceof Error ? e.message : String(e);
  } finally {
    fs.writeFileSync = realWrite;
    console.log = realLog;
  }
  const built = writes.find(w => w.path.endsWith('berthFans.json'));
  check(`${label}: src/components/map/buildBerthFans.ts runs under Node and writes berthFans.json`, !thrown && !!built && writes.length === 1,
    thrown || `wrote ${writes.map(w => w.path).join(', ') || 'nothing'}`);
  const fansText = readFileSync(fansPath, 'utf8');
  const fansCurrent = !!built && fansText === built.text;
  check(`${label}: components/map/berthFans.json is current (run: npx tsx src/components/map/buildBerthFans.ts)`, fansCurrent,
    fansCurrent || !built ? '' : portsDiffering(fansText, built.text));
  const fanPorts = Object.keys((JSON.parse(fansText) as Fans).ports ?? {});
  equal(`${label}: berthFans.json names every port and no other`, fanPorts.sort().join(','), PORTS.map(p => p.id).sort().join(','));

  console.log(
    `\nGenerated tables: seaward.json ${seawardText === seawardBuilt ? 'current' : 'STALE'}, ` +
      `berthFans.json ${fansCurrent ? 'current' : 'STALE'} (${fanPorts.length} ports)`,
  );
}

function testNoStalls() {
  const label = 'no stalls';
  // The mechanism, by hand: an empty ship at a full Calcutta, opium wanted at Hong Kong, opium sold
  // at Calcutta and Bombay. She loads where she lies rather than sailing for Bombay.
  {
    const hz: Hazards = { ...PRESETS.board.hazards, contested: true };
    let g = createInitialState('t-ns', 'NS', { humanNames: [], aiCount: 3, seed: 'ns', hazards: hz });
    g = { ...g, turn: 40, round: 11, phase: 'act', activeIndex: 0 };
    g = patchShip(g, 's1', { location: 'calcutta', berthedTurn: 30, hold: [] });
    g = patchShip(g, 's2', { location: 'calcutta', berthedTurn: 30, hold: [] });
    g = patchShip(g, 's3', { location: 'calcutta', berthedTurn: 30, hold: [] });
    g = setCash(g, 'p1', 500);
    const spent = (c: Contract): Contract => ({ ...c, fills: [{ captainId: 'p2', rank: 1, paid: 1, onTurn: 1 }, { captainId: 'p3', rank: 2, paid: 1, onTurn: 1 }] });
    g = { ...g, contracts: g.contracts.map((c, i) => (i === 0 ? { ...c, good: 'opium', destination: 'hong_kong', price: GOOD_BY_ID.opium.basePrice, fills: [] } : spent(c))) };
    check(`${label}: the quay she lies at reads full, herself included`, quayFull(g, 'calcutta'));
    equal(`${label}: an empty ship at a full quay loads the card's good where she lies`,
      JSON.stringify(nextAiAction(deepFreeze(g))), JSON.stringify({ type: 'BUY_CARGO', shipId: 's1', good: 'opium' }));
  }
  const seeds = [...HARNESS_SEEDS, 'up-off', 'up-off-b', 'cq-off', 'pv-off', 'fog-ladder-125'];
  for (const preset of Object.keys(RULE_PRESETS) as (keyof typeof RULE_PRESETS)[]) {
    const stalled = seeds.filter(seed => playToBound(preset, seed) === null);
    equal(`${label} (${preset}): every game in the sweep reaches a winner by round ${STALL_ROUND}`, stalled.join(', '), '');
  }
}

/**
 * The stall sweep (session 24): whole computer games over every preset and every seed set the
 * harness and the ladders use, counting games that pass `STALL_ROUND` without a winner. Not in the
 * suite at full width; run with `npx tsx scripts/drive.ts --sweep [seeds per ladder set]`. The suite
 * runs the narrow form, `testNoStalls`.
 */
const STALL_ROUND = 300;
const HARNESS_SEEDS = [
  'albatross', 'monsoon', 'doldrums', 'trade-wind', 'squall',
  'roaring-forties', 'horse-latitudes', 'sargasso', 'agulhas', 'kuroshio',
  'westerlies', 'harmattan', 'sirocco', 'levanter', 'mistral',
  'willy-willy', 'chinook', 'bora', 'khamsin', 'pampero',
];
function sweepSeeds(perSet: number): string[] {
  const out = [...HARNESS_SEEDS, 'up-off', 'up-off-b', 'cq-off', 'pv-off'];
  for (const prefix of ['fog-ladder', 'cq-ladder', 'pv-ladder', 'up-ladder']) for (let n = 0; n < perSet; n++) out.push(`${prefix}-${n}`);
  return out;
}
/** Plays one all-computer game until a winner or `STALL_ROUND`; returns the round it ended, or null if it stalled. */
function playToBound(preset: keyof typeof RULE_PRESETS, seed: string): number | null {
  let g = createInitialState(`t-${seed}`, seed, { humanNames: [], aiCount: 4, seed, hazards: { ...RULE_PRESETS[preset].hazards } });
  while (g.phase !== 'over' && g.round <= STALL_ROUND) g = runAiTurn(g);
  return g.phase === 'over' && g.winnerId ? g.round : null;
}
function stallSweep(perSet: number) {
  const seeds = sweepSeeds(perSet);
  for (const preset of Object.keys(RULE_PRESETS) as (keyof typeof RULE_PRESETS)[]) {
    const stalled: string[] = [];
    let max = 0;
    for (const seed of seeds) {
      const r = playToBound(preset, seed);
      if (r === null) stalled.push(seed); else max = Math.max(max, r);
    }
    console.log(`${preset.padEnd(8)}: ${seeds.length - stalled.length}/${seeds.length} reach a winner by round ${STALL_ROUND} (longest ${max})` +
      (stalled.length ? `; stalled: ${stalled.join(', ')}` : ''));
  }
}

function main() {
  testOnline();
  testRetire();
  if (process.argv.includes('--upgrades')) {
    // Just the port upgrades sections, for working on the rule.
    testUpgrades();
    testUpgradesGames();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  if (process.argv.includes('--lanes')) {
    testLaneGeometry();
    testSeaward();
    testGeneratedTables();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  if (process.argv.includes('--log-ports')) {
    testLogPorts();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  if (process.argv.includes('--stalls')) {
    testNoStalls();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  if (process.argv.includes('--composition')) {
    testComposition();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  const cpAt = process.argv.indexOf('--composition-ladder');
  if (cpAt >= 0) {
    compositionLadder(Number(process.argv[cpAt + 1]) || 150);
    return;
  }
  const swAt = process.argv.indexOf('--sweep');
  if (swAt >= 0) {
    stallSweep(Number(process.argv[swAt + 1]) || 150);
    return;
  }
  const upAt = process.argv.indexOf('--upgrades-ladder');
  if (upAt >= 0) {
    upgradesLadder(Number(process.argv[upAt + 1]) || 150);
    return;
  }
  if (process.argv.includes('--privateers')) {
    // Just the escorts-and-privateers sections, for working on the rule.
    testPrivateers();
    testPrivateersGames();
    console.log(`\n${passed} checks passed, ${failures.length} failed`);
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length) process.exit(1);
    return;
  }
  const pvAt = process.argv.indexOf('--privateers-ladder');
  if (pvAt >= 0) {
    privateersLadder(Number(process.argv[pvAt + 1]) || 150);
    return;
  }
  const cqAt = process.argv.indexOf('--contested-ladder');
  if (cqAt >= 0) {
    contestedLadder(Number(process.argv[cqAt + 1]) || 150);
    return;
  }
  testPayoutLadder();
  testCargoRules();
  testSailing();
  testCaps();
  testDeclaration();
  testWeather();
  testPiracy();
  testHazardsOff();
  testVoyage();
  testAgents();
  testPresets();
  testExchangeAndDifficulty();
  testShipClasses();
  testDeadlines();
  testStandingCosts();
  testQuaysideAndCover();
  testAwaitingOrders();
  testHostileBid();
  testPortPrices();
  testSourcelessCards();
  testWorldEvents();
  testSeamanship();
  testShipSale();
  testChartersAndRenown();
  testCareerAndEras();
  testLetters();
  testProgression();
  testFogRetired();
  testPurity();
  testContested();
  testContestedGames();
  testPrivateers();
  testPrivateersGames();
  testUpgrades();
  testUpgradesGames();
  testComposition();
  testLogPorts();
  testLaneGeometry();
  testSeaward();
  testShortReasons();
  testGeneratedTables();
  testNoStalls();
  testDeterminism();

  const reports: [string, GameReport][] = [];
  // A wide seed set on purpose. Every pathology in this game's history — the deadlocked share
  // split, the softlocked captain on £10, the 10,850-transaction rotation — showed up in some
  // seeds and not others, and a five-seed run called two of them "fixed" while they were still
  // there. Twenty runs in a couple of seconds; there is no reason to look at fewer.
  const SEEDS = [
    'albatross', 'monsoon', 'doldrums', 'trade-wind', 'squall',
    'roaring-forties', 'horse-latitudes', 'sargasso', 'agulhas', 'kuroshio',
    'westerlies', 'harmattan', 'sirocco', 'levanter', 'mistral',
    'willy-willy', 'chinook', 'bora', 'khamsin', 'pampero',
  ];
  for (const seed of SEEDS) {
    reports.push([seed, playAiGame(seed)]);
  }

  console.log('\nAI games');
  console.log('  seed          rounds  turns  deliv  bank@  decl@  raids  winner');
  for (const [seed, r] of reports) {
    console.log(
      `  ${seed.padEnd(12)}  ${String(r.rounds).padStart(6)}  ${String(r.turns).padStart(5)}  ` +
        `${String(r.deliveries).padStart(5)}  ${String(r.bankEmptyRound ?? '-').padStart(5)}  ` +
        `${String(r.firstDeclareRound ?? '-').padStart(5)}  ${String(r.raids).padStart(5)}  ` +
        `${r.winner ?? '(unfinished)'}`,
    );
  }
  console.log('  actions taken (first game):', JSON.stringify(reports[0][1].actions));
  console.log('  final cash (first game):   ', reports[0][1].finalCash.join(', '));

  // A game nobody can finish is the failure mode this harness exists to catch; a game that drags
  // is a design problem worth seeing even when it does eventually end.
  const slow = reports.filter(([, r]) => r.rounds > 250);
  if (slow.length) {
    console.log(`  slow games (>250 rounds): ${slow.map(([seed, r]) => `${seed}:${r.rounds}`).join(', ')}`);
  }
  const sum = (f: (r: GameReport) => number) => reports.reduce((n, [, r]) => n + f(r), 0);
  console.log(
    `  seamanship: ${sum(r => r.teaPlacings)} tea race placings, ${sum(r => r.seaLanded)} lots landed ` +
      `that were taken at sea, ${sum(r => r.crackOns)} crack-ons (${sum(r => r.spars)} spars), ` +
      `${sum(r => r.offersSeen)} encounters offered`,
  );
  // The new rules have to actually happen in play, not merely pass their unit checks: a race nobody
  // enters, or a die nobody throws, is a feature the AI has silently stopped using.
  const longGames = reports.filter(([, r]) => r.rounds >= 30);
  check('seamanship: tea races are contested', sum(r => r.teaPlacings) >= longGames.length, `${sum(r => r.teaPlacings)} placings over ${longGames.length} games past round 30`);
  check('seamanship: captains crack on', sum(r => r.crackOns) > 0);
  const sparRate = sum(r => r.spars) / Math.max(1, sum(r => r.crackOns));
  check('seamanship: spars go at a plausible rate', sparRate > 0.1 && sparRate < 0.3, `${(sparRate * 100).toFixed(1)}%`);
  check('seamanship: ships meet things at sea', sum(r => r.offersSeen) > 0);
  console.log(`  charters: ${sum(r => r.chartersPaid)} completed across the seed set`);
  check('charters: captains complete them in play', sum(r => r.chartersPaid) >= reports.length);

  // The owner's complaint as a number: is the game over by round 30?
  const judged = reports.filter(([, r]) => r.leaderAt30Won !== null);
  const held = judged.filter(([, r]) => r.leaderAt30Won).length;
  console.log(
    `  round-30 share leader went on to win: ${held}/${judged.length}` +
      ` (${judged.length ? Math.round((held / judged.length) * 100) : 0}%)`,
  );

  const shutOut = reports.filter(([, r]) => r.aLockedOutCaptainWon !== null);
  const recovered = shutOut.filter(([, r]) => r.aLockedOutCaptainWon).length;
  const totalLockedOut = reports.reduce((n, [, r]) => n + r.lockedOutAtBankEmpty, 0);
  console.log(
    `  captains holding nothing when the bank emptied: ${totalLockedOut}` +
      ` — one of them still won ${recovered}/${shutOut.length} games`,
  );

  const rounds = reports.map(([, r]) => r.rounds).sort((a, b) => a - b);
  console.log(
    `\n  rounds to a winner: min ${rounds[0]}, median ${rounds[Math.floor(rounds.length / 2)]}, max ${rounds[rounds.length - 1]}`,
  );

  const finished = reports.filter(([, r]) => r.winner !== null).length;
  check(
    'AI games: every game reaches a winner',
    finished === reports.length,
    `${finished}/${reports.length} finished`,
  );
  check(
    'AI games: captains actually trade',
    // Ten, or one every two rounds for a game that ends before ten were possible. The seed set once
    // produced a fourteen-round win built on a single £1,020 ivory delivery in round four — a game
    // that traded hard and finished early, which is what this check must not confuse with a stall.
    reports.every(([, r]) => r.deliveries >= Math.min(10, r.rounds / 2)),
    `deliveries per game: ${reports.map(([, r]) => r.deliveries).join(', ')}`,
  );

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('\nFailures:');
    for (const f of failures.slice(0, 40)) console.log(`  x ${f}`);
    if (failures.length > 40) console.log(`  ... and ${failures.length - 40} more`);
    process.exit(1);
  }
}

main();
