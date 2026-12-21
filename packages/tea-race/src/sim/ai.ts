/**
 * Computer captains.
 *
 * Deliberately "reduced fidelity", the same modelling level Niccolo's AI houses use: the AI plays
 * the real rules through the real reducer, but reasons with a single greedy score rather than any
 * lookahead. It is an opponent to race, not a solver.
 *
 * The engine calls `nextAiAction` repeatedly and applies whatever comes back until it returns null
 * or the reducer rejects a move (see the reference-equality convention in actions.ts). Everything
 * here is therefore a pure function of the current state — no memory between calls, which means
 * every proposal must make progress or the loop would just re-propose it. The guard in
 * `runAiTurn` bounds that, but relying on the guard would show up as a captain who wastes turns.
 */
import {
  distanceBetween,
  HOME_PORT,
  portSupplies,
  sourcesFor,
  GOODS,
  GOOD_BY_ID,
  PORTS,
  PORT_BY_ID,
} from './content';
import { payoutFor } from './contracts';
import { goodEmbargoed, landedValue, portStruck } from './events';
import {
  canBuyOut,
  FITTING_PRICES,
  MAX_SHIPS,
  LOAN_INTEREST_PER_ROUND,
  LOAN_STEP,
  loanCeilingFor,
  CONTRACT_LIFE_ROUNDS,
  freshness,
  difficultyProfile,
  SHARE_MAJORITY,
  canHostileBid,
  wagesFor,
  hostileBidPrice,
  SHARE_RAID_MULTIPLIER,
  SHIP_CLASSES,
  slotsOf,
  VICTORY_CASH,
  sharePriceFor,
  REPAIR_PRICE,
  SHIP_PRICE,
  ESCORT_ENCOUNTER_FACTOR,
  ESCORT_GUNS_FLOOR,
  GUNS_ENCOUNTER_REDUCTION,
  GUNS_SEIZURE_TO_RANSOM,
  MARQUE_FEE,
  PIRACY_CHANCE_PER_RATING,
  PIRACY_RANSOM_SHARE,
  RANSOM_BOUNDS,
  RANSOM_CASH_SHARE,
  shipSalePrice,
} from './rules';
import { activeCaptain, shipsOf } from './state';
import { seasonOf, turnsBetween } from './weather';
import { piracyRating } from './hazards';
import { priceAt, quaysidePrice } from './pricing';
import { COMPANIES, STOCK_IDS } from './stocks';
import { bestSpreads, buyersFor, livePrice } from './voyage';
import { AGENT_PRICE, canPlaceAgent } from './agents';
import { RACE_FINISH, canCrackOn, openRace, raceLots } from './seamanship';
import { charterValue } from './charters';
import { canLearn, careerOn, type SkillId } from './career';
import { lettersOn, reachFor } from './letters';
import { pointsToDestination } from './movement';
import { visibleTo } from './fog';
import { berthPrice, berthTarget, contestedOn, quayOutlook, turnsInRoads } from './quays';
import { establishmentAt, upgradePrice, upgradeRefusal, upgradesOn, warehouseAt, warehouseRoom } from './upgrades';
import {
  escortFee,
  escortRefusal,
  isArmed,
  marqueRefusal,
  privateerOf,
  privateersOn,
  raidOdds,
  raidRefusal,
  raidTargets,
} from './privateers';
import type { AiProfile, Captain, CargoLot, Contract, Encounter, GameAction, GameState, PortId, Ship } from './types';
import type { ShipClassId } from './rules';

/** This captain's playing strength: her own level if she has one, else the table's. */
function levelOf(s: GameState, captainId: string) {
  const captain = s.captains.find(c => c.id === captainId);
  return difficultyProfile(captain?.aiLevel ?? s.difficulty);
}

/** Average of 2d6 — used to turn sail points into an estimate of turns. */
const POINTS_PER_TURN = 7;

/**
 * Cash a computer captain will never spend on shares or ships, whatever its temperament.
 *
 * Without a hard floor the harness produced a captain sitting on a winning majority of six shares
 * and £10 — too little to buy the cheapest lot on any quay, so no way to ever earn the £750 the
 * win also requires. She sailed in circles for 370 rounds. SELL_SHARE now exists as the way back
 * out of that hole, but not falling in beats climbing out: this is roughly two mid-value lots.
 */
const TRADING_FLOAT = 130;

interface Temperament {
  /** Cash kept back rather than spent on shares. */
  shareReserve: number;
  /** Cash kept back rather than spent on a new ship. */
  shipReserve: number;
  /** Below this score, an empty ship will load something on spec rather than chase a contract. */
  speculateBelow: number;
  /** Turns a lot may sit unwanted before it goes over the side. Dumping recovers nothing. */
  patience: number;
}

const TEMPERAMENTS: Record<AiProfile, Temperament> = {
  // Chases the cards. Buys ships early, shares late.
  racer: { shareReserve: 260, shipReserve: 140, speculateBelow: 0, patience: 10 },
  // Will load a valuable good with no card against it and wait for one to turn up.
  speculator: { shareReserve: 220, shipReserve: 260, speculateBelow: 26, patience: 6 },
  // Treats the ships as a means to shares.
  financier: { shareReserve: 60, shipReserve: 420, speculateBelow: 0, patience: 8 },
};

const temperamentOf = (c: Captain): Temperament => TEMPERAMENTS[c.aiProfile ?? 'racer'];

/**
 * Which skills each temperament reaches for, in order. A racer wants speed, a speculator margin, a
 * financier a cheaper, safer fleet. Each list holds every skill, so no captain ever banks a point
 * for want of something on her list; `canLearn` enforces the tree's order.
 */
const SKILL_ORDER: Record<AiProfile, SkillId[]> = {
  racer: ['weatherEye', 'driver', 'navigator', 'bosun', 'gunner', 'commodore', 'haggler', 'factor', 'merchantPrince'],
  speculator: ['haggler', 'factor', 'merchantPrince', 'weatherEye', 'driver', 'navigator', 'bosun', 'gunner', 'commodore'],
  financier: ['bosun', 'haggler', 'gunner', 'factor', 'commodore', 'merchantPrince', 'weatherEye', 'driver', 'navigator'],
};

const turnsFor = (points: number) => Math.max(1, points / POINTS_PER_TURN);

/**
 * How long a passage really takes, wind included. Without this the AI keeps scoring runs by raw
 * distance and so keeps choosing the geometrically shortest one — the exact failure the wind-aware
 * pathfinder exists to prevent, just relocated into the opponent's head.
 */
function passageTurns(
  s: GameState,
  from: string,
  to: string,
  fallbackDistance: number,
  usesWind = true,
): number {
  // A captain who does not read the wind chart simply reckons on the shortest line, and is wrong
  // about how long half the passages in the year will actually take.
  if (!usesWind) return Math.max(1, Math.round(fallbackDistance / POINTS_PER_TURN));
  if (!s.hazards?.weather) return turnsFor(fallbackDistance);
  const turns = turnsBetween(from, to, seasonOf(s.round));
  return Number.isFinite(turns) ? Math.max(0.5, turns) : turnsFor(fallbackDistance);
}

/** Expected fraction of a cargo's value lost to pirates on a passage. Used to discount a run. */
function piracyDrag(s: GameState, from: string, to: string): number {
  if (!s.hazards?.piracy) return 0;
  // Cheap proxy: the worst rating on the direct leg, if there is one. The AI is reduced-fidelity by
  // design and does not path-integrate risk.
  return Math.min(0.3, piracyRating(from, to) * 0.04);
}

/**
 * AUTHORED — contested quays, the AI's sense of a full quay (session 22). A quay she can see is full
 * now costs a run `QUAY_WAIT_TURNS` turns, plus one for every rival ship already waiting in its
 * roads, but only when she would get there within `QUAY_LOOKAHEAD` turns: further off, the picture
 * will have changed by the time she arrives, so it is no reason to choose another run.
 */
const QUAY_WAIT_TURNS = 1;
const QUAY_LOOKAHEAD = 3;

/** Turns a full quay is likely to cost a ship of `owner` arriving there in `turnsAway` turns. */
function quayDelay(s: GameState, port: string, owner: string, turnsAway: number): number {
  if (!contestedOn(s) || turnsAway > QUAY_LOOKAHEAD) return 0;
  // Reading the quay is reading rivals, a knowledge handicap like the others: the gentle captains go blind.
  if (!levelOf(s, owner).seesRivals) return 0;
  const q = quayOutlook(s, port, owner);
  // Port upgrades: her own wharf there, standing empty, means no wait whatever the quay.
  if (q.ownBerth) return 0;
  return q.full ? QUAY_WAIT_TURNS + q.rivalsWaiting : 0;
}

/** The id of the Great Tea Race when the AI reasons about it as if it were a card. */
const RACE_ID = 'tea-race';

/**
 * The Great Tea Race, dressed as a card so the AI's one scoring routine can weigh it against the
 * five on the board. Tea, wanted at London, reckoned at tea's price — first home's purse and 3x
 * premium land within a few pounds of what a 4x card would pay, which is close enough for a greedy
 * opponent. Never dealt to the board: only the AI ever sees it.
 */
function raceCard(s: GameState): Contract | null {
  const race = openRace(s);
  if (!race) return null;
  return {
    id: RACE_ID,
    good: 'tea',
    destination: RACE_FINISH,
    price: GOOD_BY_ID.tea?.basePrice ?? 60,
    fills: race.placings.map(p => ({ captainId: p.captainId, rank: p.rank, paid: p.paid, onTurn: 0 })),
  };
}

const liveContracts = (s: GameState): Contract[] => {
  const live = s.contracts.filter(c => c.fills.length < 2);
  const race = raceCard(s);
  return race ? [...live, race] : live;
};

/** Does this lot answer this card? For the race, only this year's new-season tea does. */
function answers(s: GameState, lot: CargoLot, contract: Contract): boolean {
  if (lot.good !== contract.good) return false;
  if (contract.id !== RACE_ID) return true;
  const race = openRace(s);
  return race !== null && lot.season === race.year;
}

/** The cheapest lot on any quay. Below this a captain literally cannot trade. */
// The cheapest lot obtainable anywhere on the chart. Measured across quays, not off base prices,
// because a quay can price below the reckoning and this figure gates the softlock escape.
const CHEAPEST_LOT = Math.min(
  ...GOODS.flatMap(g => PORTS.filter(p => p.supplies.includes(g.id)).map(p => priceAt(p.id, g.id))),
);

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

interface Run {
  contract: Contract;
  /**
   * The port she means to load at. Chosen, not read off the card — cards name the buyer only, so
   * picking the supplier is now part of the decision and part of what the AI has to be good at.
   * Null for a ship already carrying the good, who needs no source.
   */
  source: PortId | null;
  /** Profit per turn, the only number the AI actually ranks on. */
  score: number;
}

/**
 * How many rival ships are already carrying this card's good and are closer to its destination.
 *
 * Without this the AI chases races it has visibly lost, buys the cargo anyway, arrives to find the
 * card spent, and dumps the lot at half price. The harness measured that directly: before this
 * check, computer captains dumped cargo more often than they landed it (185 SELL_LOCAL against 132
 * DELIVER in a single game). Only the first two ships home are paid, so a run with two rivals
 * already ahead is worth nothing and should not be started.
 */
function rivalsAhead(s: GameState, contract: Contract, mine: string, myDistance: number): number {
  let ahead = 0;
  // Fog of the sea: only the rivals she can see. A ship out of sight is not counted at all, neither
  // as ahead nor as behind: she plays the fog exactly as a human at the chart does.
  const seen = visibleTo(s, mine);
  for (const ship of s.ships) {
    if (ship.ownerId === mine) continue;
    if (seen && !seen.has(ship.id)) continue;
    if (!ship.hold.some(lot => lot.good === contract.good)) continue;
    const from = ship.location ?? ship.voyage?.route[ship.voyage.route.length - 1];
    if (!from) continue;
    if (distanceBetween(from, contract.destination) < myDistance) ahead++;
  }
  return ahead;
}

/** For an empty ship at `from`: sail to the card's source, load, run it in. */
function bestRunForEmptyShip(s: GameState, from: string, owner: string, avoid?: string): Run | null {
  const skill = levelOf(s, owner);
  let best: Run | null = null;
  for (const contract of liveContracts(s)) {
    // An embargo stops her lading the good anywhere, so the card is out whatever the route.
    if (goodEmbargoed(s, contract.good)) continue;

    // Priced through the same call the reducer will use, so a glut genuinely deters her and an
    // Admiralty bounty genuinely tempts her across an ocean.
    const multiplierIfFirst = 4;

    // The card names no source, so every port that stocks the good is a candidate and the whole
    // out-and-back has to be costed for each. This is the work the old code got for free by being
    // told where to load — and getting it right is what makes an off-card sourcing decision, the
    // thing the owner remembered from the board game, actually pay off.
    for (const source of sourcesFor(contract.good, from)) {
      if (source === contract.destination || source === avoid) continue;
      // Shut today means she cannot load there today; another supplier probably serves.
      if (portStruck(s, source)) continue;

      const toSource = distanceBetween(from, source);
      const toDest = distanceBetween(source, contract.destination);
      if (!isFinite(toSource) || !isFinite(toDest)) continue;

      // Rivals already loaded and closer will take the paid places before this ship even loads.
      const contested = skill.seesRivals ? rivalsAhead(s, contract, owner, toSource + toDest) : 0;
      const takenPlaces = contract.fills.length + contested;
      if (2 - takenPlaces <= 0) continue;

      // If one paid place is already gone, the realistic outcome is second money, not first.
      const multiplier = takenPlaces === 0 ? multiplierIfFirst : 2;
      // Paid at this quay's price, landed at the card's reckoning: the margin is the whole reason to
      // sail past a nearer supplier for a cheaper one, so it has to be in the score.
      const cost = priceAt(source, contract.good);
      // Plus whatever this run is worth to her owners' charters — the private reason to prefer one
      // card over another that pays the same, which is what pulls the table's plans apart.
      const charter = charterValue(
        s.captains.find(c => c.id === owner),
        contract.destination,
        contract.good,
        1,
        multiplier === 4,
      );
      // Dispatches due at either end of the run ride along for nothing.
      const me = s.captains.find(c => c.id === owner);
      const errands = errandValue(me, source) + errandValue(me, contract.destination);
      const profit = landedValue(s, contract.good, contract.price, multiplier) - cost + charter + errands;

      const outbound = passageTurns(s, from, source, toSource, skill.usesWind);
      const homeward = passageTurns(s, source, contract.destination, toDest, skill.usesWind);
      // Contested quays: a quay she can see is full, and will reach soon, costs her a wait. Never
      // the quay she lies at: she already holds a berth there, and counting her own ship as one that
      // fills it sent an empty ship between two good sources for ever (session 24: at the full quay
      // she preferred the other, and at the other she preferred this one, back and forth).
      const turns =
        outbound + homeward +
        (source === from ? 0 : quayDelay(s, source, owner, outbound)) +
        quayDelay(s, contract.destination, owner, outbound + homeward);
      const drag = piracyDrag(s, source, contract.destination);
      const score = (profit * (1 - drag)) / Math.max(0.5, turns);
      if (!best || score > best.score) best = { contract, source, score };
    }
  }
  return best;
}

/** For a loaded ship at `from`: the card her hold can still fill, ranked by payout per turn. */
function bestRunForLoadedShip(s: GameState, ship: Ship, avoid?: string): Run | null {
  if (ship.hold.length === 0 || !ship.location) return null;
  const skill = levelOf(s, ship.ownerId);
  let best: Run | null = null;
  for (const contract of liveContracts(s)) {
    if (!ship.hold.some(lot => answers(s, lot, contract))) continue;
    if (contract.destination === avoid) continue;
    const distance = distanceBetween(ship.location, contract.destination);
    if (!isFinite(distance)) continue;

    // The lot is already paid for, so even second money is worth sailing for — but not if the
    // paid places will all be gone by the time she gets there.
    const contested = skill.seesRivals ? rivalsAhead(s, contract, ship.ownerId, distance) : 0;
    if (contract.fills.length + contested >= 2) continue;

    // Hoisted above the payout, because what a lot is worth on arrival depends on how old it will be
    // when it gets there, not how old it is now.
    const passage = passageTurns(s, ship.location, contract.destination, distance, skill.usesWind);
    // Contested quays: a full quay close ahead costs her a wait. Never her own quay: she is there.
    const turns =
      contract.destination === ship.location ? passage : passage + quayDelay(s, contract.destination, ship.ownerId, passage);

    // No point steering for a card that will be off the board before she raises the harbour.
    if (s.hazards?.deadlines && contract.postedOn !== undefined) {
      const roundsLeft = CONTRACT_LIFE_ROUNDS - (s.round - contract.postedOn);
      if (turns / Math.max(1, s.captains.length) > roundsLeft) continue;
    }
    // Nor for a race that will have closed. Turns here are the ship's own, one per round.
    if (contract.id === RACE_ID) {
      const race = openRace(s);
      if (!race || turns > race.closesOn - s.round + 1) continue;
    }

    const drag = piracyDrag(s, ship.location, contract.destination);
    // Every matching slot lands together and is paid per unit, so three lots are worth three times
    // the trip. That is what makes filling the hull with one good the right move.
    const units = ship.hold.filter(lot => answers(s, lot, contract));
    const multiplier = payoutFor(contract) / contract.price;
    // Landed on the card's reckoning per unit, not on what was paid for the lot — the reducer pays
    // that way and the AI must score it that way or it will chase the wrong cards. Discounted for
    // how long each lot has been aboard, for the same reason.
    const spoils = s.hazards?.deadlines ?? false;
    const gross = units.reduce((n, lot) => {
      const full = landedValue(s, lot.good, contract.price, multiplier);
      return n + (spoils ? full * freshness(s.turn + turns - lot.boughtOnTurn) : full);
    }, 0);
    const charter = charterValue(
      s.captains.find(c => c.id === ship.ownerId),
      contract.destination,
      contract.good,
      units.length,
      multiplier === 4,
    );
    const errands = errandValue(s.captains.find(c => c.id === ship.ownerId), contract.destination);
    const score = ((gross + charter + errands) * (1 - drag)) / Math.max(0.5, turns);
    if (!best || score > best.score) best = { contract, source: null, score };
  }
  return best;
}

/** The most valuable thing this port sells within the given budget, for a speculative load. */
function bestSpeculativeLoad(s: GameState, budget: number, portId: string): string | null {
  const port = PORT_BY_ID[portId];
  if (!port) return null;
  if (portStruck(s, portId)) return null;
  // Ranked on the reckoned value she could land, less what this quay charges — a lot going cheap
  // here is a better gamble than an expensive one, which the old "dearest affordable" rule had
  // exactly backwards once quays stopped agreeing on price.
  let best: string | null = null;
  let bestEdge = -Infinity;
  for (const good of port.supplies) {
    if (goodEmbargoed(s, good)) continue;
    const price = priceAt(portId, good);
    if (price > budget) continue;
    const reckoning = GOOD_BY_ID[good]?.basePrice ?? 0;
    // Weighted by the reckoning so she still favours valuable cargo over merely underpriced tat.
    const edge = reckoning - price + reckoning * 0.5;
    if (edge > bestEdge) {
      best = good;
      bestEdge = edge;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Seamanship
// ---------------------------------------------------------------------------

/** Is this ship carrying tea in a race that is still open? Racing ships do not stop for anything. */
function isRacing(s: GameState, ship: Ship): boolean {
  const race = openRace(s);
  return race !== null && raceLots(ship, race).length > 0;
}

/** Is some face-up card still paying for this good? */
const cardWants = (s: GameState, good: string): boolean =>
  s.contracts.some(c => c.good === good && c.fills.length < 2);

/** Whether to take up what the sea has offered. Simple rules of thumb, never a lookahead. */
function wantsEncounter(s: GameState, ship: Ship, enc: Encounter, spendable: number): boolean {
  const racing = isRacing(s, ship);
  switch (enc.kind) {
    case 'derelict':
      // Free cargo for three points — but only cargo somebody might pay for, and never at the cost of
      // the race. Junk in the hold is a slot gone and a wage bill.
      return !racing && !!enc.good && (cardWants(s, enc.good) || (GOOD_BY_ID[enc.good]?.basePrice ?? 0) >= 50);
    case 'castaways':
      return !racing;
    case 'trader': {
      if (!enc.good || enc.price === undefined) return false;
      if (spendable - enc.price < TRADING_FLOAT) return false;
      return cardWants(s, enc.good);
    }
    case 'pilot':
      return ship.hold.length > 0 && enc.price !== undefined && spendable - enc.price >= TRADING_FLOAT;
  }
}

/**
 * Answer the sea, make good a damaged hull, drive the ships worth driving.
 *
 * Every encounter is answered one way or the other, so the AI loop always makes progress. Cracking
 * on is for laden ships only — an empty hull racing to a supplier gains little from a spar's risk —
 * and only by a captain who fits out; the gentle ones sail as they are told.
 */
function seamanshipAction(s: GameState, captain: Captain, ships: Ship[], spendable: number): GameAction | null {
  for (const ship of ships) {
    const enc = s.encounters?.[ship.id];
    if (enc) return { type: 'RESOLVE_ENCOUNTER', shipId: ship.id, accept: wantsEncounter(s, ship, enc, spendable) };
  }
  for (const ship of ships) {
    if (!ship.damaged || !ship.location || ship.roads || portStruck(s, ship.location)) continue;
    if (spendable >= REPAIR_PRICE + TRADING_FLOAT / 2) return { type: 'REPAIR_SHIP', shipId: ship.id };
  }
  if (!s.hazards?.pressSail || !levelOf(s, captain.id).fitsOut) return null;
  for (const ship of ships) {
    if (!ship.voyage || ship.hold.length === 0 || !canCrackOn(s, ship)) continue;
    // Only when it can decide something: one die could bring her in this turn, or she is in the race.
    // Driving every laden ship every turn was measured and loses money — about one throw in six
    // costs a £40 repair and a slower ship, for three and a half points on a passage of thirty.
    const close = pointsToDestination(ship) <= 6;
    if (close || isRacing(s, ship)) {
      return { type: 'CRACK_ON', shipId: ship.id };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// The post
// ---------------------------------------------------------------------------

/**
 * Answer the letter in hand. Every letter is answered one way or the other, so the AI loop always
 * makes progress. Rules of thumb, never a lookahead, and each one a judgement a human could make
 * from the same letter.
 */
function letterAction(s: GameState, captain: Captain, spendable: number): GameAction | null {
  const l = s.letters?.[captain.id];
  if (!l || !lettersOn(s)) return null;
  const keep = TRADING_FLOAT;
  switch (l.kind) {
    case 'dispatch': {
      // Only if one of her ships can plainly make it in time, reckoning seven points a round.
      const reach = Math.min(
        ...shipsOf(s, captain.id).map(sh => {
          const at = sh.location ?? sh.voyage?.route[sh.voyage.route.length - 1];
          return at ? distanceBetween(at, l.port!) + (sh.voyage ? sh.voyage.legRemaining : 0) : Infinity;
        }),
      );
      const rounds = (l.byRound ?? 0) - s.round;
      // Half the window in hand. A looser rule took eight a game and failed nearly half, forfeiting
      // the bond each time — the wind and the other cards keep a ship from going straight there.
      return { type: 'ANSWER_LETTER', accept: reach / POINTS_PER_TURN <= rounds / 2 && spendable - (l.cost ?? 0) >= keep };
    }
    case 'shoreLeave':
      return { type: 'ANSWER_LETTER', accept: spendable - (l.cost ?? 0) >= keep };
    case 'shipwright':
      return { type: 'ANSWER_LETTER', accept: levelOf(s, captain.id).fitsOut && spendable - (l.cost ?? 0) >= keep * 1.5 };
    case 'patron': {
      // A third again to borrow: worth it only to a captain short of the money to trade, never to a
      // racer, and never once she holds a majority and needs the cash bar.
      const wants = captain.aiProfile !== 'racer' && captain.shares < SHARE_MAJORITY && captain.cash < TRADING_FLOAT * 2;
      return { type: 'ANSWER_LETTER', accept: wants };
    }
    case 'wager': {
      const card = s.contracts.find(c => c.id === l.contractId);
      if (!card || !l.rivalId) return { type: 'ANSWER_LETTER', accept: false };
      const mine = reachFor(s, captain.id, card.good, card.destination);
      // Under fog she judges the rival by the ships she can see; with none in sight she will not bet
      // blind. With the fog off `seen` is null and this is exactly the old reckoning.
      const seen = visibleTo(s, captain.id);
      const theirs = reachFor(s, l.rivalId, card.good, card.destination, seen);
      if (seen && !Number.isFinite(theirs)) return { type: 'ANSWER_LETTER', accept: false };
      // Only a bet she expects to win, and can afford to lose.
      return { type: 'ANSWER_LETTER', accept: mine < theirs * 0.8 && spendable - (l.stake ?? 0) >= keep };
    }
  }
}

/** Admiralty dispatches she has taken: worth steering for, so they are worth something to a run. */
function errandValue(captain: Captain | undefined, port: string): number {
  return (captain?.errands ?? []).filter(e => e.port === port).reduce((n, e) => n + e.reward + e.bond, 0);
}

// ---------------------------------------------------------------------------
// Investment
// ---------------------------------------------------------------------------

/**
 * The rival holding the most shares. The target for a hostile bid, because taking one from the
 * leader is a two-share swing — you gain one and they lose one — and breaking up the leading block
 * is the whole reason a trailing captain would pay that price.
 */
function biggestRival(s: GameState, captain: Captain): Captain | null {
  let best: Captain | null = null;
  for (const c of s.captains) {
    if (c.id === captain.id) continue;
    if (!best || c.shares > best.shares) best = c;
  }
  return best && best.shares > 0 ? best : null;
}

/**
 * Bid for a share at the exchange, whatever this captain's own holding.
 *
 * Reached only when the ordinary routes are shut — the bank is empty and the buy-out rule will not
 * let this captain in — so it stays the expensive last resort it is meant to be. Gated on being
 * *behind*: a captain already level with or ahead of the field has cheaper ways to concentrate, and
 * letting the leader use it would turn a comeback mechanic into a runaway one.
 */
function hostileBidAction(s: GameState, captain: Captain): GameAction | null {
  if (!s.hazards?.hostileBids) return null;
  if (!levelOf(s, captain.id).usesHostileBids) return null;
  if (captain.shares >= SHARE_MAJORITY) return null;
  // The bank is always cheaper while it has any left.
  if (s.sharesRemaining > 0) return null;

  const target = biggestRival(s, captain);
  if (!target || target.shares <= captain.shares) return null;

  const made = s.hostileBids ?? 0;
  if (!canHostileBid(captain.shares, captain.cash, target.shares, made)) return null;

  // What she must still hold afterwards. One share short of a majority she is buying the game
  // outright, so she has to keep the declaration money too — a bid that wins the shares and loses
  // the cash bar has bought nothing.
  const oneShort = captain.shares === SHARE_MAJORITY - 1;
  const floor = oneShort ? VICTORY_CASH + TRADING_FLOAT : TRADING_FLOAT * 3;
  if (captain.cash - hostileBidPrice(made, captain.shares) < floor) return null;

  return { type: 'HOSTILE_BID', targetId: target.id };
}

/**
 * Trade the shipping exchange: buy what is cheap against its base, sell what has run up.
 *
 * Deliberately a plain mean-reversion rule rather than anything cleverer. The market moves off trade
 * the captains themselves generate, so a smarter AI would be trading against its own influence and
 * the prices would stop being readable. This keeps the exchange something a human can out-think,
 * which is the point of adding it — and, being mean-reverting, it does provide a floor and a ceiling
 * of demand so prices are not purely one captain's plaything.
 */
function stockAction(s: GameState, captain: Captain): GameAction | null {
  if (!s.hazards?.stocks) return null;
  if (!levelOf(s, captain.id).usesStocks) return null;

  for (const id of STOCK_IDS) {
    const base = COMPANIES[id].base;
    const price = s.stockPrices?.[id] ?? base;
    const held = captain.holdings?.[id] ?? 0;

    // Take a profit once a holding has run above where it was bought.
    if (held > 0 && price > base * 1.15) return { type: 'SELL_STOCK', stock: id, lots: held };

    // Buy in when it is cheap and the money is genuinely spare — never at the cost of trading, and
    // never out of the declaration money once a majority is within reach.
    const closeToWinning = captain.shares >= SHARE_MAJORITY - 1;
    const keepBack = closeToWinning ? Math.max(VICTORY_CASH, TRADING_FLOAT * 5) : TRADING_FLOAT * 3;
    const spare = captain.cash - keepBack;
    if (price < base * 0.95 && spare >= price * 2 && held < 8) {
      return { type: 'BUY_STOCK', stock: id, lots: 2 };
    }
  }
  return null;
}

/**
 * Borrow when the purse will not cover the running costs.
 *
 * Only when genuinely squeezed — with wages running, a captain who lets cash reach zero starts
 * accruing arrears that come off the top of everything they earn afterwards, which is a far worse
 * position than paying interest on a loan taken in time.
 */
function loanAction(s: GameState, captain: Captain): GameAction | null {
  if (!s.hazards?.loans) return null;
  const ships = shipsOf(s, captain.id);
  const laden = ships.reduce((n, sh) => n + sh.hold.length, 0);
  const nextBill =
    (s.hazards?.wages ? wagesFor(ships.length, laden) : 0) +
    Math.ceil((captain.debt ?? 0) * LOAN_INTEREST_PER_ROUND) +
    (captain.arrears ?? 0);

  // Squeezed means: cannot cover the coming bill and still trade.
  if (captain.cash >= nextBill + TRADING_FLOAT) return null;
  // Never more than a hull's price per hull. Without this cap she borrowed to pay the interest on
  // what she had already borrowed: one captain carried £2,000 against a single ship, whose interest
  // alone was more than that ship could earn, and the table never finished.
  if ((captain.debt ?? 0) + LOAN_STEP > ships.length * SHIP_PRICE) return null;
  if ((captain.debt ?? 0) + LOAN_STEP > loanCeilingFor(ships.length, captain.shares)) return null;
  return { type: 'TAKE_LOAN' };
}

function investmentAction(s: GameState, captain: Captain): GameAction | null {
  const temperament = temperamentOf(captain);
  const skill = levelOf(s, captain.id);
  const ships = shipsOf(s, captain.id);
  const bankHasShares = s.sharesRemaining > 0;
  const sharePrice = bankHasShares
    ? sharePriceFor(s.sharesRemaining)
    : sharePriceFor(0) * SHARE_RAID_MULTIPLIER;

  // Already declared: the only job left is to be holding the cash and the shares when the clock
  // runs out. Buying anything that drops cash below the bar would lose the game it just claimed.
  if (s.declaration?.captainId === captain.id) {
    const spare = captain.cash - Math.max(VICTORY_CASH, TRADING_FLOAT);
    if (spare >= sharePrice && (bankHasShares || canRaid(s, captain))) return { type: 'BUY_SHARE' };
    return null;
  }

  /**
   * A majority already in hand: stop buying shares and save for the cash bar.
   *
   * Shares beyond six do nothing — the win needs a majority, not a maximum — and buying them is
   * actively self-defeating, because the same cash is the other half of the victory condition. The
   * harness found a game that ran to 401 rounds without an ending because of precisely this: a
   * captain held a majority for 1,170 consecutive turns and was cash-ready on none of them, since
   * every time she clawed back up to £370 she spent £240 on a seventh share. Her rivals ended on
   * £5,947 and £5,029 while she sat on £620 and could never declare.
   */
  if (captain.shares >= SHARE_MAJORITY) return null;

  // One share short of a majority is always worth taking, at any price it can afford.
  const oneShort = captain.shares === SHARE_MAJORITY - 1;
  if (
    oneShort &&
    captain.cash - sharePrice >= TRADING_FLOAT * skill.shareCaution &&
    (bankHasShares || canRaid(s, captain))
  ) {
    return { type: 'BUY_SHARE' };
  }

  if (captain.cash - sharePrice >= Math.max(TRADING_FLOAT, temperament.shareReserve) * skill.shareCaution) {
    if (bankHasShares) return { type: 'BUY_SHARE' };

    // Bank empty: buy out a smaller stake. Deliberately NOT gated on already being close to a
    // majority — that guard looks prudent and is fatal. The harness produced a board of 6/2/2/0
    // where the leader was too poor to buy and nobody else was "close enough" to be allowed to,
    // so the shares never moved again. Concentration has to be able to start from a standing
    // start; the price and the cash floor are what keep it from becoming a habit.
    if (canRaid(s, captain) && captain.cash - sharePrice >= VICTORY_CASH * 0.6) {
      return { type: 'BUY_SHARE' };
    }
  }

  // The exchange, before hulls and shares: it is the cheapest thing to be right about.
  const trade = stockAction(s, captain);
  if (trade) return trade;

  // Debt costs interest every round, so clear it whenever the money is genuinely spare. Ahead of
  // the share market on purpose: a captain servicing a loan out of a shrinking purse is losing.
  if (s.hazards?.loans && (captain.debt ?? 0) > 0) {
    const spare = captain.cash - Math.max(VICTORY_CASH, TRADING_FLOAT * 4);
    if (spare >= LOAN_STEP) return { type: 'REPAY_LOAN' };
  }

  // Every ordinary route shut and still behind: bid at the exchange.
  const bid = hostileBidAction(s, captain);
  if (bid) return bid;

  /*
   * An agent, at a quay she is standing on.
   *
   * Deliberately only where a ship of hers is actually docked: an agent is a relationship, and
   * "somewhere I keep going" is a far better rule of thumb than any static ranking of ports. It also
   * means a computer captain's agents end up spread along the routes she really sails, which is what
   * makes them legible to a human watching her.
   */
  if (s.hazards?.agents && skill.fitsOut) {
    const here = ships.find(sh => sh.location !== null)?.location ?? null;
    if (
      here &&
      (PORT_BY_ID[here]?.supplies.length ?? 0) >= 2 &&
      captain.cash - AGENT_PRICE >= Math.max(VICTORY_CASH * 0.5, TRADING_FLOAT * 3) &&
      canPlaceAgent(s, captain.id, here)
    ) {
      return { type: 'HIRE_AGENT', port: here };
    }
  }

  // A cautious captain buys her shares first and her hulls after; an incautious one does the
  // reverse, and with wages running that is how she loses.
  if (
    ships.length < MAX_SHIPS &&
    (skill.overbuysHulls || captain.shares < SHARE_MAJORITY - 1)
  ) {
    // Which hull, when there is a choice. Not a fixed preference: a captain already running two
    // fast hulls wants capacity, one with none wants speed, and the Indiaman is only worth her
    // premium where there are actually pirates to meet.
    const wantsClasses = s.hazards?.shipClasses ?? false;
    const slots = ships.reduce((n, sh) => n + slotsOf(sh.shipClass), 0);
    const preference: ShipClassId[] = !wantsClasses
      ? ['clipper']
      : s.hazards?.piracy && ships.length >= 1
        ? ['indiaman', 'barque', 'clipper']
        : slots >= 6
          ? ['clipper', 'barque']
          : ['barque', 'clipper'];

    for (const id of preference) {
      const hull = SHIP_CLASSES[id];
      const reserve = skill.overbuysHulls ? TRADING_FLOAT : Math.max(TRADING_FLOAT, temperament.shipReserve);
      if (captain.cash - hull.price >= reserve) {
        return { type: 'BUY_SHIP', shipClass: id };
      }
    }
  }

  const upgrade = upgradeAction(s, captain, ships);
  if (upgrade) return upgrade;

  return null;
}

/**
 * Port upgrades: grow an agent into a warehouse, and a warehouse into a wharf, at a quay one of her
 * ships is lying at (the same rule of thumb as the agent himself: build where she actually trades).
 * After her hulls, from a real surplus, like the agent. A wharf only while contested quays are in
 * force: its berth is the half of it she plays (she does not read early word; see session 23), so
 * without the quays it would be money spent on nothing. Never once she holds a majority, when the
 * cash bar is the only thing left to build.
 */
function upgradeAction(s: GameState, captain: Captain, ships: Ship[]): GameAction | null {
  if (!upgradesOn(s) || !levelOf(s, captain.id).fitsOut || captain.shares >= SHARE_MAJORITY) return null;
  for (const ship of ships) {
    const here = ship.location;
    if (here === null || ship.roads) continue;
    const tier = establishmentAt(s, captain.id, here);
    if (tier !== 1 && !(tier === 2 && contestedOn(s))) continue;
    const price = upgradePrice(s, captain.id, here);
    if (price === null || upgradeRefusal(s, captain.id, here) !== null) continue;
    if (captain.cash - price >= Math.max(VICTORY_CASH * 0.5, TRADING_FLOAT * 3)) return { type: 'UPGRADE_PORT', port: here };
  }
  return null;
}

/**
 * Port upgrades, the warehouse. Take a stored lot aboard when a live card (or the tea race) wants it
 * and she has a slot; put one ashore when no card wants it and it has sat aboard past her patience,
 * which beats the sea (the published rule forfeits all of it) and frees the slot for a card's cargo.
 * The two tests are each other's opposite, so she never stores and takes the same lot in one state.
 * She reads only her own warehouse and the public board, so it is fair under fog.
 */
function warehouseAction(s: GameState, captain: Captain, docked: Ship[]): GameAction | null {
  if (!upgradesOn(s)) return null;
  const live = liveContracts(s);
  const temperament = temperamentOf(captain);
  const skill = levelOf(s, captain.id);
  for (const ship of docked) {
    const here = ship.location!;
    if (establishmentAt(s, captain.id, here) < 2 || portStruck(s, here)) continue;
    if (ship.hold.length < slotsOf(ship.shipClass)) {
      const wanted = warehouseAt(s, captain.id, here).find(lot => live.some(c => answers(s, lot, c)));
      if (wanted) return { type: 'TAKE_CARGO', shipId: ship.id, good: wanted.good };
    }
    if (warehouseRoom(s, captain.id, here) > 0) {
      const stale = ship.hold.find(
        lot => !live.some(c => answers(s, lot, c)) && s.turn - lot.boughtOnTurn >= temperament.patience * skill.patienceScale,
      );
      if (stale) return { type: 'STORE_CARGO', shipId: ship.id, good: stale.good };
    }
  }
  return null;
}

/** Mirrors the reducer's own test — proposing a buy-out it will reject just wastes the AI's turn. */
const canRaid = (s: GameState, captain: Captain): boolean =>
  s.captains.some(c => c.id !== captain.id && c.shares > 0 && canBuyOut(captain.shares, c.shares));

// ---------------------------------------------------------------------------

/**
 * A computer captain in free play.
 *
 * Classic mode's whole brain is "which of the five cards pays best per turn", and in free play there
 * are no cards, so none of it applies — exactly as §7 of the design document predicted. This is the
 * replacement, and it is deliberately simple: find the best margin per turn between a port that
 * sells and a port that buys, go and do it.
 *
 * It reasons only from `bestSpreads`, which is the same function the player's own panel is drawn
 * from. That is a rule worth keeping: a human should never lose to information they could not have
 * looked up.
 */
function voyageAction(s: GameState, captain: Captain): GameAction | null {
  // The sea makes the same offers in free play, and a captain who ignored them would be handing the
  // human a free edge. Same rules of thumb as the classic game.
  const seaman = seamanshipAction(s, captain, shipsOf(s, captain.id), captain.cash);
  if (seaman) return seaman;
  const escort = escortAction(s, captain, shipsOf(s, captain.id), captain.cash);
  if (escort) return escort;
  const raid = raidAction(s, captain, shipsOf(s, captain.id));
  if (raid) return raid;

  // A ship in the roads (contested quays) cannot trade; she waits for a berth.
  const ships = shipsOf(s, captain.id).filter(sh => sh.location !== null && !sh.roads);
  const skill = levelOf(s, captain.id);

  for (const ship of ships) {
    const at = ship.location!;

    // Carrying something: take it to whoever pays best, allowing for the passage.
    if (ship.hold.length > 0) {
      const good = ship.hold[0].good;

      // Top up first. Three slots of one good is three times the voyage for one passage, and the
      // first cut of this bought a single lot and sailed — leaving two thirds of every hull empty
      // and two thirds of the profit on the quay.
      if (ship.hold.length < slotsOf(ship.shipClass) && PORT_BY_ID[at]?.supplies.includes(good)) {
        const cost = livePrice(s, at, good);
        const best = buyersFor(s, good)[0];
        if (best && best.price > cost && captain.cash - cost >= TRADING_FLOAT) {
          return { type: 'BUY_CARGO', shipId: ship.id, good };
        }
      }

      const buyers = buyersFor(s, good);
      let best: { port: string; score: number; price: number } | null = null;
      for (const buyer of buyers) {
        const turns = passageTurns(s, at, buyer.port, distanceBetween(at, buyer.port), skill.usesWind);
        const score = (buyer.price * ship.hold.filter(l => l.good === good).length) / Math.max(1, turns);
        if (!best || score > best.score) best = { port: buyer.port, score, price: buyer.price };
      }
      if (best?.port === at) return { type: 'SELL_CARGO', shipId: ship.id, good };
      if (best) return { type: 'SAIL_TO', shipId: ship.id, destination: best.port };
      // Nobody on the chart wants it — cut the loss rather than carry it for ever.
      return { type: 'JETTISON', shipId: ship.id, good };
    }

    // Empty: the best round trip she can start from here or reach.
    const here = bestSpreads(s, at, 3).filter(sp => sp.margin > 0);
    if (here.length > 0 && ship.hold.length < slotsOf(ship.shipClass)) {
      const pick = here[0];
      if (captain.cash - pick.buy >= TRADING_FLOAT) {
        return { type: 'BUY_CARGO', shipId: ship.id, good: pick.good };
      }
    }

    // Nothing worth lading here: go where the margin is, scored per turn so she does not cross the
    // world for a shilling.
    let target: { port: string; score: number } | null = null;
    for (const sp of bestSpreads(s, null, 12)) {
      if (sp.margin <= 0 || sp.from === at) continue;
      const turns = passageTurns(s, at, sp.from, distanceBetween(at, sp.from), skill.usesWind);
      const score = sp.margin / Math.max(1, turns);
      if (!target || score > target.score) target = { port: sp.from, score };
    }
    if (target) return { type: 'SAIL_TO', shipId: ship.id, destination: target.port };
  }

  // Nothing to sail: put the money to work exactly as she would in a classic game.
  return investmentAction(s, captain);
}

/**
 * Contested quays: what a computer captain does with a ship waiting in the roads. She bids the
 * harbour price when she has a commission to land here, or the source of her best run is here and
 * she can pay for the berth and the lot; otherwise a laden ship with a buyer elsewhere and an empty
 * one with a source elsewhere sail on; failing all that she waits for a berth to free. Reads only
 * the quay (public) and her own hold, so it plays as fair under fog as anything else.
 */
function berthAction(s: GameState, captain: Captain, ships: Ship[], spendable: number): GameAction | null {
  if (!contestedOn(s)) return null;
  for (const ship of ships) {
    if (!ship.roads || ship.location === null) continue;
    const port = ship.location;
    const price = berthPrice(s, port);
    const canBid = berthTarget(s, ship.id) !== null && spendable >= price && !portStruck(s, port);
    const landing = s.contracts.some(
      c => c.destination === port && c.fills.length < 2 && ship.hold.some(lot => lot.good === c.good),
    );
    if (canBid && landing) return { type: 'BID_BERTH', shipId: ship.id, amount: price };
    if (ship.hold.length > 0) {
      const run = bestRunForLoadedShip(s, ship);
      if (run && run.contract.destination !== port) return { type: 'SAIL_TO', shipId: ship.id, destination: run.contract.destination };
    }
    if (ship.hold.length < slotsOf(ship.shipClass)) {
      const hunt = bestRunForEmptyShip(s, port, captain.id);
      if (hunt?.source === port) {
        if (canBid && portSupplies(port, hunt.contract.good) && !goodEmbargoed(s, hunt.contract.good) &&
            spendable >= price + priceAt(port, hunt.contract.good)) {
          return { type: 'BID_BERTH', shipId: ship.id, amount: price };
        }
      } else if (ship.hold.length === 0 && hunt?.source) {
        return { type: 'SAIL_TO', shipId: ship.id, destination: hunt.source };
      }
    }
    // Session 22: a ship that has not bought a berth (she cannot afford one, or there is none to
    // take, or it is not worth it) does not wait for ever. After `ROADS_PATIENCE` of her owner's
    // turns she sails on: to her next best run elsewhere, else to the nearest quay she can see has
    // room (the home port, which never fills, failing all else).
    if (turnsInRoads(s, ship) >= ROADS_PATIENCE) {
      const elsewhere =
        ship.hold.length > 0
          ? bestRunForLoadedShip(s, ship, port)?.contract.destination
          : bestRunForEmptyShip(s, port, captain.id, port)?.source;
      if (elsewhere && elsewhere !== port) return { type: 'SAIL_TO', shipId: ship.id, destination: elsewhere };
      const room = PORTS.map(p => p.id)
        .filter(id => id !== port && !quayOutlook(s, id, captain.id).full && isFinite(distanceBetween(port, id)))
        .sort((a, b) => distanceBetween(port, a) - distanceBetween(port, b) || (a < b ? -1 : 1))[0];
      return { type: 'SAIL_TO', shipId: ship.id, destination: room ?? HOME_PORT };
    }
  }
  return null;
}

/** AUTHORED — owner's turns a ship that cannot buy a berth waits in the roads before sailing on. */
const ROADS_PATIENCE = 2;

// ---------------------------------------------------------------------------
// Escorts and privateers (session 22)
// ---------------------------------------------------------------------------

/**
 * What pirates are expected to cost this ship over the rest of her passage, with or without an
 * escort: the same chances `resolvePiracy` rolls, a roll per turn spent on each piratical leg. Only
 * what she would lose herself: an insured hold's losses come back from the underwriters.
 */
function expectedPiracyLoss(s: GameState, ship: Ship, cash: number, escorted: boolean): number {
  const v = ship.voyage;
  if (!v || ship.insured) return 0;
  const armed = isArmed(s, ship);
  const guns = armed ? GUNS_ENCOUNTER_REDUCTION : 1;
  const factor = escorted ? Math.max(ESCORT_GUNS_FLOOR, guns * ESCORT_ENCOUNTER_FACTOR) : guns;
  let encounters = 0;
  let cursor = v.legFrom;
  v.route.forEach((step, i) => {
    const length = i === 0 ? v.legRemaining : distanceBetween(cursor, step);
    encounters += piracyRating(cursor, step) * PIRACY_CHANCE_PER_RATING * factor * (length / POINTS_PER_TURN);
    cursor = step;
  });
  const hold = ship.hold.reduce((n, l) => n + l.paid, 0);
  let seize = hold > 0 ? 1 - PIRACY_RANSOM_SHARE : 0;
  if (armed) seize *= 1 - GUNS_SEIZURE_TO_RANSOM;
  if (escorted) seize *= 0.5; // the escort wins the fight on 4+
  const ransom = Math.min(cash, Math.max(RANSOM_BOUNDS.min, Math.min(RANSOM_BOUNDS.max, Math.round(cash * RANSOM_CASH_SHARE))));
  return encounters * (seize * hold + (1 - seize) * ransom);
}

/**
 * Hire an escort for a ship that has just cast off, when what it saves her in expected losses to
 * pirates (and to a rival privateer, when she can see one) is worth its fee and she can
 * pay it and keep her trading float. Only captains who fit out (the gentle ones do not).
 */
function escortAction(s: GameState, captain: Captain, ships: Ship[], spendable: number): GameAction | null {
  if (!privateersOn(s) || !levelOf(s, captain.id).fitsOut) return null;
  // Only the privateers she can see: under fog a letter on a ship out of sight is not hers to know.
  const seen = visibleTo(s, captain.id);
  const rivalLetters = s.ships.some(sh => sh.ownerId !== captain.id && sh.marque && (seen === null || seen.has(sh.id)));
  for (const ship of ships) {
    if (escortRefusal(s, ship.id) !== null || ship.hold.length === 0) continue;
    const fee = escortFee(s, ship);
    if (spendable - fee < TRADING_FLOAT) continue;
    const saving =
      expectedPiracyLoss(s, ship, captain.cash, false) - expectedPiracyLoss(s, ship, captain.cash, true) +
      (rivalLetters ? 0.1 * ship.hold.reduce((n, l) => Math.max(n, l.paid), 0) : 0);
    if (saving >= fee) return { type: 'HIRE_ESCORT', shipId: ship.id };
  }
  return null;
}

/**
 * Raise the flag when it pays: the chance of the prize (worth twice what it cost when a card still
 * wants it, half otherwise, plus half again for taking it off a rival) against the repair and the
 * slower passages a beating costs. Never with a ship racing for the tea, never once she has declared.
 * Reads only rivals she can see (`raidTargets` goes through the fog).
 */
function raidAction(s: GameState, captain: Captain, ships: Ship[]): GameAction | null {
  if (!privateersOn(s) || s.declaration?.captainId === captain.id) return null;
  for (const ship of ships) {
    if (!ship.marque || raidRefusal(s, ship.id) !== null || isRacing(s, ship)) continue;
    let best: { id: string; value: number } | null = null;
    for (const target of raidTargets(s, ship.id)) {
      const odds = raidOdds(s, ship.id, target.id);
      if (!odds?.prize) continue;
      const worth = odds.prize.paid * ((cardWants(s, odds.prize.good) ? 2 : 0.5) + 0.5);
      const value = odds.chance * worth - (1 - odds.chance) * (REPAIR_PRICE + RAID_DAMAGE_COST);
      if (value > 0 && (!best || value > best.value)) best = { id: target.id, value };
    }
    if (best) return { type: 'RAID', shipId: ship.id, targetId: best.id };
  }
  return null;
}

/** AUTHORED — what the AI reckons a damaged hull costs beyond the repair: two points a roll until mended. */
const RAID_DAMAGE_COST = 20;

/**
 * Take a letter of marque for an armed ship lying at a quay, when the captain is still building
 * (not closing out on a majority), has a real surplus, and is a racer or a speculator: a financier
 * treats her ships as a means to shares and leaves the sea to others. One letter, never moved.
 */
function marqueAction(s: GameState, captain: Captain, docked: Ship[], spendable: number): GameAction | null {
  if (!privateersOn(s) || !levelOf(s, captain.id).fitsOut) return null;
  if (captain.aiProfile === 'financier' || captain.shares >= SHARE_MAJORITY || privateerOf(s, captain.id)) return null;
  if (spendable - TRADING_FLOAT - 60 < MARQUE_FEE) return null;
  const ship = docked.find(sh => marqueRefusal(s, sh.id) === null && sh.hold.length < slotsOf(sh.shipClass));
  return ship ? { type: 'TAKE_MARQUE', shipId: ship.id } : null;
}

export function nextAiAction(s: GameState): GameAction | null {
  if (s.phase !== 'act') return null;
  const captain = activeCaptain(s);
  if (captain.kind !== 'ai') return null;
  // How well this table's computer captains play. See DIFFICULTIES in rules.ts — every handicap
  // is knowledge or discipline, never dice.
  const skill = levelOf(s, captain.id);

  // Free play is a different game and shares none of the card reasoning below. This guard has to sit
  // here in nextAiAction and nowhere else: it first went into investmentAction, which voyageAction
  // itself falls back to, and the two called each other until the stack gave out.
  if (s.rules === 'voyage') return voyageAction(s, captain);

  // A skill point is never worth sitting on: spend it the moment she has it, down the branch that
  // suits her temperament, taking the next skill she can actually learn.
  if (careerOn(s)) {
    const pick = SKILL_ORDER[captain.aiProfile ?? 'racer'].find(id => canLearn(captain, id));
    if (pick) return { type: 'LEARN_SKILL', skill: pick };
  }

  // Winning beats everything else on the board — but only claim it holding the cash the claim
  // actually requires.
  //
  // This was `VICTORY_CASH * 0.4`, on the theory that a captain could trade the rest up before the
  // clock ran out. In practice they could not, and the harness showed *five* declare-and-lapse
  // cycles in a single 91-round game. Every one of them puts the countdown banner back on screen at
  // full, which is what "the game keeps counting down and never finishes" looks like from the
  // outside. A claim should be the end of the game, not a recurring event.
  if (captain.shares >= SHARE_MAJORITY && !s.declaration && captain.cash >= VICTORY_CASH) {
    return { type: 'DECLARE' };
  }

  const temperament = temperamentOf(captain);
  const ships = shipsOf(s, captain.id);
  // At a berth. A ship in the roads off a full quay (contested quays) cannot load or land, so every
  // quay decision below skips her; `berthAction` decides for her instead.
  const docked = ships.filter(sh => sh.location !== null && !sh.roads);

  /**
   * Once this captain has declared, the cash bar is the win condition and must be protected. The
   * investment path already guards it, but buying cargo did not — which is why the harness still
   * saw claims lapse "only £725 in hand", losing a won game for the sake of one more lot.
   */
  const declarer = s.declaration?.captainId === captain.id;
  const spendable = declarer ? Math.max(0, captain.cash - VICTORY_CASH) : captain.cash;

  // 0. The post, then seamanship: answer the sea, repair, crack on.
  const post = letterAction(s, captain, spendable);
  if (post) return post;
  const seaman = seamanshipAction(s, captain, ships, spendable);
  if (seaman) return seaman;

  // 0b. Contested quays: ships waiting in the roads bid, sail on, or wait.
  const berth = berthAction(s, captain, ships, spendable);
  if (berth) return berth;

  // 0c. Escorts and privateers: an escort for a ship just cleared, a raid within reach.
  const escort = escortAction(s, captain, ships, spendable);
  if (escort) return escort;
  const raid = raidAction(s, captain, ships);
  if (raid) return raid;

  // 1. Land anything that can be landed this instant.
  for (const ship of docked) {
    if (ship.hold.length === 0) continue;
    const here = s.contracts.find(
      c =>
        c.destination === ship.location &&
        ship.hold.some(lot => lot.good === c.good) &&
        c.fills.length < 2,
    );
    if (here) return { type: 'DELIVER', shipId: ship.id, contractId: here.id };
  }

  // 1a. Port upgrades: the warehouse, before anyone is loaded or ordered to sea.
  const stores = warehouseAction(s, captain, docked);
  if (stores) return stores;

  // 2. Fit out and insure, before anyone is ordered to sea.
  //
  // Two postures, and the difference matters. A captain still building is buying protection for a
  // long campaign, so fittings are worth a real outlay. A captain already holding a majority is
  // waiting on one number — the cash bar — and every pound of variance between here and there is
  // what stops them declaring. The harness found a game that never finished for exactly that
  // reason: a leader on six shares ransomed back below £750 again and again. For them, insurance is
  // the point (it converts variance into a small known cost) and fittings are just money leaving.
  const closingOut = captain.shares >= SHARE_MAJORITY;

  if (s.hazards?.piracy) {
    for (const ship of docked) {
      const holdValue = ship.hold.reduce((n, lot) => n + lot.paid, 0);
      const worthInsuring = closingOut ? holdValue > 0 : holdValue >= 90;
      if (worthInsuring && !ship.insured) {
        if (skill.fitsOut) return { type: 'SET_INSURANCE', shipId: ship.id, insured: true };
      }
      // Deliberately never closed again. A policy only costs anything at cast-off, and an empty
      // hold pays the minimum premium, so churning it open and shut saves almost nothing and
      // produced 800-odd log lines of noise across a handful of games.
    }
  }

  // 2a. A letter of marque for an armed ship.
  const marque = marqueAction(s, captain, docked, spendable);
  if (marque) return marque;

  if (!closingOut) {
    // Fittings are a real outlay, so they wait for a real surplus. Buying copper on every ship the
    // moment it was affordable diverted the money that buys shares and stretched the game.
    const surplus = spendable - TRADING_FLOAT - 60;
    for (const ship of docked) {
      if (s.hazards?.weather && !ship.fittings?.copper && surplus >= FITTING_PRICES.copper) {
        if (skill.fitsOut) return { type: 'BUY_FITTING', shipId: ship.id, fitting: 'copper' };
      }
      if (
        s.hazards?.piracy &&
        !ship.fittings?.guns &&
        ship.hold.reduce((n, lot) => n + lot.paid, 0) >= 90 &&
        surplus >= FITTING_PRICES.guns
      ) {
        if (skill.fitsOut) return { type: 'BUY_FITTING', shipId: ship.id, fitting: 'guns' };
      }
    }
  }

  // 2b. Dispatches about to run out of time: the nearest ship in port goes, unless one is already
  //     bound there. Without this a ship only carried them when she had nothing better to do, and
  //     captains forfeited the bond on nearly half the dispatches they took.
  for (const e of captain.errands ?? []) {
    if (ships.some(sh => sh.voyage && sh.voyage.route[sh.voyage.route.length - 1] === e.port)) continue;
    const nearest = [...docked]
      .filter(sh => sh.location !== e.port)
      .sort((a, b) => distanceBetween(a.location!, e.port) - distanceBetween(b.location!, e.port))[0];
    if (!nearest) continue;
    const roundsLeft = e.byRound - s.round;
    if (distanceBetween(nearest.location!, e.port) / POINTS_PER_TURN >= roundsLeft - 2) {
      return { type: 'SAIL_TO', shipId: nearest.id, destination: e.port };
    }
  }

  // 3. Loaded ships still in port. Top up the hold first if there is a good reason to, then sail.
  for (const ship of docked) {
    if (ship.hold.length === 0) continue;
    const run = bestRunForLoadedShip(s, ship);

    // Filling spare slots with more of what she is already carrying multiplies the same voyage.
    if (run && ship.hold.length < slotsOf(ship.shipClass) && portSupplies(ship.location!, run.contract.good)) {
      const price = priceAt(ship.location!, run.contract.good);
      if (spendable >= price) {
        return { type: 'BUY_CARGO', shipId: ship.id, good: run.contract.good };
      }
    }
    if (run) return { type: 'SAIL_TO', shipId: ship.id, destination: run.contract.destination };

    // Nothing face-up wants any of it. Dumping now recovers nothing at all, so hold considerably
    // longer than when a half-price sale was available — the hull is only worth clearing once the
    // cargo is genuinely dead weight blocking better work.
    const oldest = Math.max(...ship.hold.map(lot => s.turn - lot.boughtOnTurn));
    if (oldest >= temperament.patience * 2 * skill.patienceScale && ship.hold.length >= slotsOf(ship.shipClass)) {
      // Sell it if the quay will take it — anything beats nothing, and she is standing right there.
      // Sell the single worst lot rather than the lot, so a hull is cleared a slot at a time and one
      // dud does not cost her the two lots that were fine.
      if (s.hazards?.quaysideSales && ship.location && !portStruck(s, ship.location)) {
        const worst = [...ship.hold].sort(
          (a, b) =>
            quaysidePrice(ship.location!, a.good) - a.paid - (quaysidePrice(ship.location!, b.good) - b.paid),
        )[0];
        // Only where the quay deals in it; hawking cargo at a port with no buyer is barely better
        // than the sea, and holding on for a port that wants it is usually the better play.
        if (worst && quaysidePrice(ship.location, worst.good) >= worst.paid * 0.5) {
          return { type: 'SELL_CARGO', shipId: ship.id, good: worst.good };
        }
      }
      return { type: 'JETTISON', shipId: ship.id };
    }

    // Spare slots and nothing aboard worth steering for: find work for the empty ones, exactly as
    // an empty ship would. Without this a hull holding one unwanted lot sat in port for the rest of
    // the game — neither empty enough to go hunting nor full enough to clear. Salvage and country
    // traders made that common enough to stall whole tables into wage arrears.
    if (!run && ship.hold.length < slotsOf(ship.shipClass)) {
      const hunt = bestRunForEmptyShip(s, ship.location!, captain.id);
      if (hunt?.source === ship.location) {
        if (spendable >= priceAt(ship.location!, hunt.contract.good)) {
          return { type: 'BUY_CARGO', shipId: ship.id, good: hunt.contract.good };
        }
      } else if (hunt?.source) {
        return { type: 'SAIL_TO', shipId: ship.id, destination: hunt.source };
      }
    }
  }

  // 3b. Raise money before the bill falls due, rather than sliding into arrears.
  const loan = loanAction(s, captain);
  if (loan) return loan;

  // 4. Too poor to buy the cheapest lot anywhere and holding shares? Cash one in.
  //
  //    This is the softlock escape, and it has to come *before* the sailing below, which is the
  //    mistake the first version made. Sitting at step 4b it was unreachable: a captain with ships
  //    always finds some card worth steering for, returns SAIL_TO, and never falls through to here.
  //    The harness found her holding a winning six shares on £1 — no cargo, nothing affordable on
  //    any quay, and unraidable, because a forced buy-out needs the buyer to hold at least as many
  //    shares as the seller and she held the most. Four hundred rounds of sailing to ports where she
  //    could not buy anything. A majority you can never turn into the £750 the win also needs is
  //    worth nothing, so sell one and trade back up.
  if (captain.shares > 0 && captain.cash < CHEAPEST_LOT && !ships.some(sh => sh.hold.length > 0)) {
    return { type: 'SELL_SHARE' };
  }

  // 4b. In arrears with nothing in hand and nothing under way: raise money from the fleet itself.
  //
  //     With wages on, a captain who cannot buy a lot cannot earn, and falls further behind every
  //     round. The harness found whole tables in that hole for three hundred rounds. A hull sold at a
  //     loss is better than a fleet that never sails again; failing that, a share.
  const owing = (captain.arrears ?? 0) > 0;
  const underWay = ships.some(sh => sh.voyage && sh.hold.length > 0);
  if (owing && captain.cash < CHEAPEST_LOT && !underWay) {
    if (ships.length > 1) {
      const sale = [...docked].sort(
        (a, b) =>
          a.hold.reduce((n, l) => n + l.paid, 0) - b.hold.reduce((n, l) => n + l.paid, 0) ||
          shipSalePrice(a.shipClass) - shipSalePrice(b.shipClass),
      )[0];
      if (sale) return { type: 'SELL_SHIP', shipId: sale.id };
    } else if (captain.shares > 0) {
      return { type: 'SELL_SHARE' };
    }
  }

  // 4a. Empty ships in port: load here if this is the source, otherwise sail for one.
  for (const ship of docked) {
    if (ship.hold.length > 0) continue;
    const run = bestRunForEmptyShip(s, ship.location!, captain.id);

    if (run && run.source === ship.location) {
      if (spendable >= run.contract.price) {
        return { type: 'BUY_CARGO', shipId: ship.id, good: run.contract.good };
      }
    }

    if (run?.source && (run.score >= temperament.speculateBelow || temperament.speculateBelow === 0)) {
      if (run.source !== ship.location) {
        return { type: 'SAIL_TO', shipId: ship.id, destination: run.source };
      }
    }

    // Speculators will load the best thing on the quay when no card is worth chasing.
    if (temperament.speculateBelow > 0 && (!run || run.score < temperament.speculateBelow)) {
      const good = bestSpeculativeLoad(s, spendable, ship.location!);
      if (good && portSupplies(ship.location!, good) && !goodEmbargoed(s, good)) {
        return { type: 'BUY_CARGO', shipId: ship.id, good };
      }
    }

    // Dispatches outstanding and nothing better to do: carry them.
    const errand = (captain.errands ?? []).find(e => e.port !== ship.location && s.round <= e.byRound);
    if (errand && (!run || run.score < errand.reward / 4)) return { type: 'SAIL_TO', shipId: ship.id, destination: errand.port };

    // Nothing to load and nothing worth chasing — go where the cards generally are.
    if (run?.source) return { type: 'SAIL_TO', shipId: ship.id, destination: run.source };
  }

  // 5. Put the money to work.
  return investmentAction(s, captain);
}


