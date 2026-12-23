/**
 * One day of the world. Order matters and is fixed, so a game replays byte for byte:
 * history, chance, markets, movement and the road, routes, workshops, condotte, agents, the
 * rival houses, money, then the chapter.
 */
import { CITY, DIFFICULTY, END_DAY, GOOD_IDS, POWER_NAMES, UNIT, WORKSHOP, yearOf } from './content';
import { serveContracts, generateContracts, contractById, failContract } from './contracts';
import { expireMods, runChance, runHistory, atWar } from './history';
import { bestEdge, findPath, routeKey } from './map';
import { DRIFT, priceAt, spread } from './market';
import { buyInto, sellFrom } from './trade';
import { thinkHouses } from './ai';
import { checkChapter } from './chapters';
import { ledgerDay, recordRunning, recordTransfer, recordTrip, recordWorkshop } from './ledger';
import { runVariety } from './variety';
import { presetOf, settleGoal } from './modes';
import { armiesDay, escortFight, escortOf } from './armies';
import type { AiHouseId, GameState, GoodId, HouseId, Unit } from './types';
import { isPerson, personHouses, tell } from './world';
import { relation } from './seat';
import {
  activeBuilding, addCargo, adjustFavour, book, adjustStanding, cargoTotal, cityName, creditLimit, earn, ensureWarehouse,
  houseName, log, netWorth, roll, spend, troopCount, upkeep, warehouse, warehouseCap,
} from './world';
import type { Building } from './types';

/** A repaid loan raises standing by a point if it was at least this much, and only below the cap. */
export const LOAN_STANDING_MIN = 2000;
export const LOAN_STANDING_CAP = 60;
/** Net worth above which a house keeps a household (ai.ts charges the rivals the same way). */
export const HOUSEHOLD_FROM = 20000;

/**
 * A bank's daily income: deposits in proportion to its level and the city's wealth, a quarter more
 * or less with the house's standing. A level-one bank in a city of wealth five, at standing 50,
 * earns about an eighth of its cost a year; the dearer levels earn less on what they cost and are
 * bought for the lending and the credit they bring.
 */
export function bankIncome(s: GameState, b: Building): number {
  return b.level * CITY[b.city].wealth * (0.75 + s.houses[b.owner].standing / 200) * 0.18;
}

export function advanceDay(s: GameState): void {
  s.day += 1;
  runHistory(s);
  runChance(s);
  runVariety(s);
  expireMods(s);
  driftMarkets(s);
  moveUnits(s);
  runRoutes(s);
  // Armies (Story and Free play): captains, escorts riding with their trains (after the routes, so a
  // train that sets out today takes its company with it), patrols' hunts.
  if (presetOf(s).armies) armiesDay(s);
  runWorkshops(s);
  generateContracts(s);
  serveContracts(s);
  runAgents(s);
  thinkHouses(s);
  runFinance(s);
  checkChapter(s);
  if (s.day >= END_DAY && s.status === 'active') {
    s.status = 'ended';
    s.endReason = 'time';
    settleGoal(s);
    log(s, 'chapter', 'The first day of 1484. The ledger is closed: see how the house stands.', 'story');
  }
  ledgerDay(s);
}

function driftMarkets(s: GameState): void {
  for (const id in s.cities) {
    const c = s.cities[id];
    for (const g of GOOD_IDS) {
      const e = c.market[g];
      if (!e) continue;
      const noise = (roll(s) - 0.5) * 0.03 * e.eq;
      e.stock = Math.max(0, e.stock + (e.eq - e.stock) * DRIFT + noise);
    }
  }
}

/** Put a unit on the road to the first city of its path. */
export function startLeg(s: GameState, u: Unit): void {
  if (!u.at || u.path.length === 0) return;
  const nextCity = u.path[0];
  const leg = bestEdge(u.kind, u.at, nextCity);
  if (!leg) {
    u.path = [];
    return;
  }
  u.path = u.path.slice(1);
  u.from = u.at;
  u.to = nextCity;
  u.at = null;
  u.progress = 0;
  u.legDays = leg.days;
  u.passage = leg.passage;
  u.routeDone = false;
}

/** Order a unit to a city: from where it stands, or from the end of the leg it is on. */
export function orderMove(s: GameState, u: Unit, dest: string): boolean {
  const origin = u.at ?? u.to;
  if (!origin) return false;
  const p = findPath(s, u.owner, u.kind, origin, dest);
  if (!p) return false;
  u.path = p.path;
  if (u.at) startLeg(s, u);
  return true;
}

function patrolled(s: GameState, a: string, b: string): boolean {
  return s.units.some(u => u.kind === 'company' && u.task.kind === 'patrol' && (u.at === a || u.at === b) && troopCount(u.troops) > 0);
}

/** routes.json's dangers are authored on a scale where 0.01 is a bad road; this keeps a long voyage
 * to roughly a one-in-six chance of being attacked. */
export const DANGER_SCALE = 0.4;

export function legDanger(s: GameState, a: string, b: string, base: number): number {
  const extra = s.routeDanger[routeKey(a, b)];
  let d = base + (extra && extra.until > s.day ? extra.add : 0);
  if (patrolled(s, a, b)) d *= 0.3;
  return d * DANGER_SCALE * DIFFICULTY[s.difficulty].danger;
}

function moveUnits(s: GameState): void {
  const lost: string[] = [];
  for (const u of s.units) {
    if (!u.to || !u.from) continue;
    // Armies: an escort rides with its train (armies.ts syncEscorts), not on its own.
    if (u.task.kind === 'escort') continue;
    if (u.passage) {
      const fee = u.kind === 'company' ? troopCount(u.troops) * 0.25 : u.kind === 'agent' ? 1 : 3;
      spend(s, u.owner, fee, 'passage');
      if (isPerson(s, u.owner)) recordRunning(s, u, fee);
    }
    // Brigands and corsairs: only goods are worth taking.
    if (u.kind === 'mule' || u.kind === 'cog' || u.kind === 'galley') {
      const leg = bestEdge(u.kind, u.from, u.to);
      if (leg) {
        const danger = legDanger(s, u.from, u.to, leg.edge.route.danger);
        if (roll(s) < danger) {
          if (attacked(s, u, leg.edge.kind)) lost.push(u.id);
          if (lost.includes(u.id)) continue;
        }
      }
    }
    u.progress += 1;
    if (u.progress >= u.legDays) {
      u.at = u.to;
      u.from = null;
      u.to = null;
      u.progress = 0;
      u.legDays = 0;
      u.passage = false;
      const h = s.houses[u.owner];
      const first = !h.stats.visited.includes(u.at);
      if (first) h.stats.visited.push(u.at);
      if (isPerson(s, u.owner)) arrival(s, u, first);
      if (u.path.length) startLeg(s, u);
    }
  }
  if (lost.length) s.units = s.units.filter(u => !lost.includes(u.id));
}

/**
 * A player's unit reaching a city. Only the arrivals a person waits for go in the chronicle: the end
 * of a journey ordered by hand (not a trade route's stops, which would fill it), a company reaching
 * its condotta, and any unit's first sight of a city.
 */
function arrival(s: GameState, u: Unit, first: boolean): void {
  const at = u.at!;
  if (first) {
    tell(s, u.owner, 'arrival', `${u.name} reaches ${cityName(at)}: the first of your house to see it.`, 'good', at);
    return;
  }
  if (u.route || u.path.length) return;
  if (u.task.kind === 'contract') {
    const c = contractById(s, u.task.contractId);
    if (c && c.city === at) tell(s, u.owner, 'arrival', `${u.name} is on station at ${cityName(at)} for the condotta.`, 'info', at);
    return;
  }
  tell(s, u.owner, 'arrival', `${u.name} has reached ${cityName(at)}.`, 'info', at);
}

/** Returns true when the unit itself is lost. */
function attacked(s: GameState, u: Unit, kind: 'land' | 'sea'): boolean {
  const year = yearOf(s.day);
  const raid = (6 + roll(s) * 22) * (1 + (year - 1460) * 0.03);
  // Armies: a train under escort is the company's to defend (armies.ts).
  const esc = presetOf(s).armies ? escortOf(s, u) : undefined;
  if (esc && escortFight(s, esc, u, kind === 'sea', raid)) return false;
  const def = UNIT[u.kind].defence * (u.guards ? 3 : 1) * (0.5 + roll(s));
  const who = kind === 'sea' ? 'Corsairs' : 'Brigands';
  const where = `between ${cityName(u.from!)} and ${cityName(u.to!)}`;
  if (def >= raid) {
    tell(s, u.owner, 'raid', `${who} fell on ${u.name} ${where} and were beaten off.`, 'good', u.from!);
    return false;
  }
  const seized = roll(s) < (u.kind === 'galley' ? 0.03 : 0.08);
  if (seized) {
    tell(s, u.owner, 'raid', `${who} have taken ${u.name} ${where}, with everything aboard.`, 'bad', u.from!);
    if (u.task.kind === 'contract') {
      const c = contractById(s, u.task.contractId);
      if (c) failContract(s, c, u, 'the company was lost.');
    }
    return true;
  }
  const frac = 0.2 + roll(s) * 0.3;
  let taken = 0;
  for (const g of GOOD_IDS) {
    const have = u.cargo[g] ?? 0;
    const n = Math.floor(have * frac);
    if (n > 0) {
      addCargo(u.cargo, g, -n);
      taken += n;
    }
  }
  {
    tell(s, u.owner, 'raid', taken ? `${who} robbed ${u.name} ${where}: ${taken} loads gone.` : `${who} stopped ${u.name} ${where} but found nothing worth taking.`, taken ? 'bad' : 'warn', u.from!);
  }
  return false;
}

/** Trade routes: on reaching each stop, do its orders once and set out for the next. */
function runRoutes(s: GameState): void {
  for (const u of s.units) {
    const r = u.route;
    if (!r || !u.at || u.to || u.path.length || r.stops.length < 2) continue;
    const stop = r.stops[r.next % r.stops.length];
    if (u.at === stop.city) {
      doStop(s, u, stop);
      r.next = (r.next + 1) % r.stops.length;
      if (r.next === 0 && isPerson(s, u.owner)) recordTrip(s, u);
    }
    const target = r.stops[r.next % r.stops.length].city;
    if (u.at !== target && !orderMove(s, u, target)) {
      u.route = null;
      tell(s, u.owner, 'trade', `${u.name} cannot reach ${cityName(target)} and has left its route.`, 'warn', u.at ?? undefined);
    }
  }
}

export function doStop(s: GameState, u: Unit, stop: NonNullable<Unit['route']>['stops'][number]): void {
  const cap = UNIT[u.kind].capacity;
  const wh = warehouse(s, u.owner, stop.city);
  const whCap = warehouseCap(s, u.owner, stop.city);
  for (const g of stop.unload) {
    if (!whCap) break;
    const room = whCap - cargoTotal(ensureWarehouse(s, u.owner, stop.city).goods);
    const n = Math.min(u.cargo[g] ?? 0, Math.max(0, room));
    if (n > 0) {
      addCargo(u.cargo, g, -n);
      addCargo(ensureWarehouse(s, u.owner, stop.city).goods, g, n);
      recordTransfer(s, u.owner, stop.city, u.id, g, n, 'unload');
    }
  }
  for (const o of stop.sell) sellFrom(s, u.owner, stop.city, o.good, u.cargo[o.good] ?? 0, u.cargo, o.minPrice, u.id);
  for (const g of stop.load) {
    if (!wh) break;
    const n = Math.min(wh.goods[g] ?? 0, cap - cargoTotal(u.cargo));
    if (n > 0) {
      addCargo(wh.goods, g, -n);
      addCargo(u.cargo, g, n);
      recordTransfer(s, u.owner, stop.city, u.id, g, n, 'load');
    }
  }
  for (const o of stop.buy) {
    const room = cap - cargoTotal(u.cargo);
    const want = Math.max(0, o.qty - (u.cargo[o.good] ?? 0));
    if (room <= 0 || want <= 0) continue;
    // Never buy at a loss against today's price where the route sells it.
    const floor = sellingPrice(s, u, o.good, Math.min(want, room));
    const limit = floor === null ? o.maxPrice : o.maxPrice > 0 ? Math.min(o.maxPrice, floor) : floor;
    buyInto(s, u.owner, stop.city, o.good, want, u.cargo, room, limit, u.id);
  }
}

/** What a route's next selling stop would pay for `qty` of a good, less a margin; null if none sells it. */
export function sellingPrice(s: GameState, u: Unit, good: GoodId, qty: number): number | null {
  const r = u.route;
  if (!r) return null;
  for (let k = 1; k <= r.stops.length; k++) {
    const st = r.stops[(r.next + k) % r.stops.length];
    if (!st.sell.some(o => o.good === good)) continue;
    const e = s.cities[st.city].market[good];
    if (!e) return null;
    return Math.max(0.01, priceAt(e, e.stock + qty / 2) * (1 - spread(s, u.owner, st.city)) * 0.97);
  }
  return null;
}

function runWorkshops(s: GameState): void {
  for (const b of s.buildings) {
    if (b.kind !== 'workshop' || b.disabledUntil > s.day) continue;
    const wk = CITY[b.city].workshop;
    if (!wk) continue;
    const def = WORKSHOP[wk];
    if (def.opensWith && !s.fired.includes(def.opensWith)) continue;
    if (s.cities[b.city].plagueUntil > s.day) continue;
    if (b.owner === 'player' && wk === 'alumworks' && b.city === 'tolfa' && (s.favour.papacy ?? 0) < 10) continue;
    const w = ensureWarehouse(s, b.owner, b.city);
    const cap = warehouseCap(s, b.owner, b.city);
    for (let lvl = 0; lvl < b.level; lvl++) {
      const outQty = Object.values(def.outputs).reduce((a, n) => a + (n ?? 0), 0);
      if (cargoTotal(w.goods) + outQty > cap) break;
      const ins = Object.entries(def.inputs) as [keyof typeof def.inputs, number][];
      if (ins.some(([g, n]) => (w.goods[g] ?? 0) < n)) break;
      if (!isPerson(s, b.owner) && s.houses[b.owner].cash < def.running) break;
      for (const [g, n] of ins) addCargo(w.goods, g, -n);
      for (const [g, n] of Object.entries(def.outputs) as [keyof typeof def.outputs, number][]) {
        addCargo(w.goods, g, n);
        const st = s.houses[b.owner].stats.produced;
        st[g] = (st[g] ?? 0) + n;
      }
      spend(s, b.owner, def.running, 'workshops');
      recordWorkshop(s, b.owner, b.city, def.inputs, def.outputs, def.running);
    }
  }
}

function runAgents(s: GameState): void {
  const gone: string[] = [];
  for (const u of s.units) {
    if (u.kind !== 'agent' || u.task.kind !== 'mission') continue;
    const t = u.task;
    if (u.at !== t.city) {
      u.task = { kind: 'none' };
      continue;
    }
    if (t.mission === 'guard') continue;
    t.daysLeft -= 1;
    if (t.daysLeft > 0) continue;
    u.task = { kind: 'none' };
    const h = s.houses[u.owner];
    if (t.mission === 'court') {
      const power = s.cities[t.city].power;
      if (u.owner === 'player') {
        adjustFavour(s, power, 10);
        log(s, 'agent', `${u.name} has spent a season at court in ${cityName(t.city)}. ${POWER_NAMES[power] ?? power} thinks better of you.`, 'good', t.city);
      }
      h.stats.missionsDone += 1;
    } else if (t.mission === 'spy') {
      const target = s.houses[t.target as keyof typeof s.houses];
      if (!target) continue;
      if (roll(s) < 0.85) {
        relation(s, u.owner, t.target as HouseId).watchedUntil = s.day + 120;
        h.stats.missionsDone += 1;
        tell(s, u.owner, 'agent', `${u.name} has bought a clerk in ${target.name}'s counting house. You will see their books for four months.`, 'good', t.city);
      } else {
        tell(s, u.owner, 'agent', `${u.name} found nobody in ${target.name}'s service willing to talk.`, 'warn', t.city);
      }
    } else if (t.mission === 'sabotage') {
      const target = s.houses[t.target as keyof typeof s.houses];
      if (!target) continue;
      const theirs = s.buildings
        .filter(b => b.owner === t.target && b.city === t.city && b.disabledUntil <= s.day)
        .sort((a, b) => rank(b.kind) - rank(a.kind));
      const chance = 0.5 + (relation(s, u.owner, t.target as HouseId).watchedUntil > s.day ? 0.15 : 0);
      if (theirs.length && roll(s) < chance) {
        theirs[0].disabledUntil = s.day + 75;
        h.stats.sabotaged += 1;
        h.stats.missionsDone += 1;
        const r8 = relation(s, u.owner, t.target as HouseId);
        r8.regard = Math.max(0, r8.regard - 8);
        tell(s, u.owner, 'agent', `${u.name} arranged a fire in ${target.name}'s ${theirs[0].kind} at ${cityName(t.city)}. It will be idle for months.`, 'good', t.city);
      } else {
        const r12 = relation(s, u.owner, t.target as HouseId);
        r12.regard = Math.max(0, r12.regard - 12);
        if (roll(s) < 0.4) {
          gone.push(u.id);
          adjustStanding(s, u.owner, -2);
          tell(s, u.owner, 'agent', `${u.name} was taken by ${target.name}'s men at ${cityName(t.city)} and will not be coming back.`, 'bad', t.city);
        } else {
          tell(s, u.owner, 'agent', `${u.name} could not get near ${target.name}'s works at ${cityName(t.city)}, and was seen trying.`, 'warn', t.city);
        }
      }
    }
  }
  if (gone.length) s.units = s.units.filter(u => !gone.includes(u.id));
}

function rank(kind: string): number {
  return kind === 'workshop' ? 3 : kind === 'bank' ? 2 : kind === 'agency' ? 1 : 0;
}

function runFinance(s: GameState): void {
  // Upkeep.
  for (const u of s.units) {
    spend(s, u.owner, upkeep(u), u.kind === 'company' ? 'company keep' : 'upkeep');
    if (isPerson(s, u.owner) && UNIT[u.kind].capacity > 0) recordRunning(s, u, upkeep(u));
  }
  // Plague thins any company in a closed city.
  for (const u of s.units) {
    if (u.kind !== 'company' || !u.at || s.cities[u.at].plagueUntil <= s.day) continue;
    if (roll(s) < 0.2) for (const k of ['lance', 'crossbow', 'handgun'] as const) u.troops[k] = Math.max(0, u.troops[k] - (u.troops[k] > 10 ? 1 : 0));
  }
  // Barracks drill veterans.
  for (const u of s.units) {
    if (u.kind !== 'company' || !u.at) continue;
    const b = activeBuilding(s, u.owner, u.at, 'barracks');
    if (b && u.veterancy < 0.3 * b.level) u.veterancy = Math.min(0.3 * b.level, u.veterancy + 0.002 * b.level);
  }
  // Disband empty companies.
  s.units = s.units.filter(u => u.kind !== 'company' || troopCount(u.troops) > 0 || u.task.kind === 'contract');

  // Banks: deposits pay a steady income, more for a house of standing.
  for (const b of s.buildings) {
    if (b.kind !== 'bank' || b.disabledUntil > s.day) continue;
    earn(s, b.owner, bankIncome(s, b), 'banking');
  }
  // Agencies earn a little commission.
  for (const b of s.buildings) {
    if (b.kind !== 'agency' || b.disabledUntil > s.day) continue;
    earn(s, b.owner, 0.4 * b.level * CITY[b.city].wealth * 0.5, 'banking');
  }

  // Loans to princes: the player's, then online each other person's own (personal).
  if (!s.ruined?.includes('player')) s.loans = loansDue(s, 'player', s.loans, s.favour);
  if (s.personal) for (const id of s.people ?? []) {
    const own = s.personal[id];
    if (own && own.loans.length && !s.ruined?.includes(id)) own.loans = loansDue(s, id, own.loans, own.favour);
  }

  // The household, the Medici line and its reckoning: the player's house, and online every house a
  // person plays, in that order (personHouses), so a game without people runs exactly as before.
  for (const id of personHouses(s)) if (!s.ruined?.includes(id)) houseMoney(s, id);

  // Favour fades a little each month.
  if (s.day % 30 === 0) {
    for (const p in s.favour) s.favour[p] = Math.round(s.favour[p] * 0.97 * 10) / 10;
  }

  // AI houses that run dry sell a ship or a mule train.
  for (const id of ['stpol', 'doria', 'vatachino', 'medici'] as const) {
    const ai = s.houses[id];
    if (ai.cash >= -200) continue;
    const sell = s.units.find(u => u.owner === id && u.kind !== 'company' && u.kind !== 'agent');
    if (sell) {
      s.units = s.units.filter(u => u !== sell);
      earn(s, id, UNIT[sell.kind].cost * 0.5, 'fleet');
    } else {
      const company = s.units.find(u => u.owner === id && u.kind === 'company');
      if (company) {
        if (company.task.kind === 'contract') {
          const c = contractById(s, company.task.contractId);
          if (c) failContract(s, c, company, 'its house could not pay it.');
        }
        s.units = s.units.filter(u => u !== company);
      }
      ai.cash = Math.max(ai.cash, 0);
    }
  }
  void houseName;
}

/**
 * One house's money for the day (the player's, or online a house a person plays): the household every
 * week once it is worth 20,000, the Medici line's interest and automatic paydown, and a reckoning when the
 * debt has been over the line too long. The player's ruin ends the game; another person's breaks up only
 * their house (ruin).
 */
function houseMoney(s: GameState, id: HouseId): void {
  // The house's household: palaces, dowries, gifts. Every house pays it once it is worth 20,000; the
  // rivals in ai.ts at 6% a year, the player at the difficulty's rate.
  const h = s.houses[id];
  if (s.day % 7 === 0) {
    const worth = netWorth(s, id);
    // Free play adds the same share to every house's (MODE_PRESETS household); zero elsewhere.
    const extra = presetOf(s).household;
    const rate = extra ? DIFFICULTY[s.difficulty].overhead + extra : DIFFICULTY[s.difficulty].overhead;
    if (worth > HOUSEHOLD_FROM) spend(s, id, worth * rate * 7 / 365, 'household');
  }

  // The Medici credit line: interest, then a reckoning if the house is over its limit too long.
  if (h.debt > 0) {
    const interest = (h.debt * 0.1) / 365;
    h.debt += interest;
    book(s, id, 'interest', -interest);
  }
  if (h.cash > 0 && h.debt > 0 && h.cash > 2000) {
    // Spare cash pays down the debt automatically, keeping 2,000 in hand.
    const pay = Math.min(h.debt, h.cash - 2000);
    h.cash -= pay;
    h.debt -= pay;
  }
  if (s.day % 7 === 0) {
    const limit = creditLimit(s, id);
    if (h.debt > limit) {
      h.overLimitDays += 7;
      if (h.overLimitDays === 28 || h.overLimitDays === 56) {
        tell(s, id, 'debt', `Portinari writes: your debt to the Medici (${Math.round(h.debt)}) is over your credit (${limit}). Pay it down, or the bank will call it in.`, 'bad');
      }
      if (h.overLimitDays >= 91 && s.status === 'active') {
        // Against the computer the player's ruin ends the game, as it always has. Online (decided with
        // the owner, December 2026) it breaks up only that house, the player's included, and the others
        // play on.
        if (id === 'player' && !s.people?.length) {
          s.status = 'ended';
          s.endReason = 'bankrupt';
          log(s, 'debt', 'The Medici have called in your debt. The house is broken up to pay it.', 'bad');
        } else ruin(s, id);
      }
    } else h.overLimitDays = 0;
  }
}

/**
 * Online: the Medici break up a person's house (the player's too). Its units and buildings go, its goods
 * with them, and it plays no further part; its person is told. The others play on; when no person's house
 * is left standing, the game is over.
 */
function ruin(s: GameState, id: HouseId): void {
  tell(s, id, 'debt', 'The Medici have called in your debt. The house is broken up to pay it.', 'bad');
  s.units = s.units.filter(u => u.owner !== id);
  s.buildings = s.buildings.filter(b => b.owner !== id);
  s.warehouses = s.warehouses.filter(w => w.owner !== id);
  s.ruined = [...(s.ruined ?? []), id];
  for (const p of personHouses(s)) if (p !== id) tell(s, p, 'rival', `The Medici have broken up ${s.houses[id].name}.`, 'info');
  // Online, a house whose person left the table is out too (never set against the computer).
  if (personHouses(s).every(p => s.ruined!.includes(p) || !!s.left?.includes(p)) && s.status === 'active') {
    s.status = 'ended';
    s.endReason = 'bankrupt';
  }
}

/**
 * One house's loans to princes: those due are repaid with interest, or lost. Returns the loans still
 * out. The player's favour is `s.favour`; another person's is their own (`personal`).
 */
function loansDue(s: GameState, id: HouseId, loans: GameState['loans'], favour: Record<string, number>): GameState['loans'] {
  const due = loans.filter(l => l.due <= s.day);
  if (due.length) {
    loans = loans.filter(l => l.due > s.day);
    for (const l of due) {
      const risk = atWar(s, l.power) ? 0.18 : 0.05;
      if (roll(s) < risk) {
        bumpFavour(s, favour, l.power, -5);
        tell(s, id, 'debt', `${POWER_NAMES[l.power] ?? l.power} cannot repay the ${Math.round(l.amount)} ducats you lent at ${cityName(l.city)}. It is lost.`, 'bad', l.city);
      } else {
        const back = Math.round(l.amount * (1 + l.rate));
        earn(s, id, back, 'loans');
        s.houses[id].stats.loansRepaid += 1;
        // A prince's debt makes a house known, but only so far: past LOAN_STANDING_CAP standing is
        // won by service and the story, and a small loan earns none.
        if (l.amount >= LOAN_STANDING_MIN && s.houses[id].standing < LOAN_STANDING_CAP) adjustStanding(s, id, 1);
        bumpFavour(s, favour, l.power, 4);
        tell(s, id, 'debt', `${POWER_NAMES[l.power] ?? l.power} repays your loan with interest: ${back} ducats.`, 'good', l.city);
      }
    }
  }

  return loans;
}

/** adjustFavour on the player's favour, or the same rule on a person's own. */
function bumpFavour(s: GameState, favour: Record<string, number>, power: string, delta: number): void {
  if (favour === s.favour) return adjustFavour(s, power, delta);
  favour[power] = Math.max(-100, Math.min(100, (favour[power] ?? 0) + delta));
}
