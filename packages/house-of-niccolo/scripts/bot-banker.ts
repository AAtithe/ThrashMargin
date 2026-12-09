/**
 * The banker: a scripted player who builds a house of credit rather than a house of arms. It trades
 * to get started, then puts its money (and the Medici's) into agencies and banks in the richest
 * cities, lends to princes at peace for their favour and the standing a repaid loan brings, keeps
 * agents at court and on guard, and soldiers only when a chapter asks for it.
 *
 * Like scripts/bot.ts it acts only through processAction, and has the same shape, (state, log) =>
 * state, so scripts/ladder.ts can swap it in. The first half of this file is a kit of chapter work
 * that scripts/bot-captain.ts shares: the objectives that are the same whatever the plan (reach
 * Trebizond, the silk, the sugar, the gold, the furs) done the way a person would do them.
 */
import { buildCost, canRecruit, processAction, purse, refusal } from '../src/sim/actions';
import { planRoute } from '../src/sim/ai';
import { CITY, TROOP, UNIT, WORKSHOP, yearOf } from '../src/sim/content';
import { activeWars, atWar, warYearScale } from '../src/sim/history';
import { cityOpen, findPath } from '../src/sim/map';
import type { BuildingKind, Contract, GameAction, GameState, GoodId, RouteStop, TradeRoute, TroopKind, Unit } from '../src/sim/types';
import { building, cargoTotal, creditLimit, netWorth, strength, upkeep, warehouse } from '../src/sim/world';
import type { BotLog } from './bot';

export type { BotLog };
export type Bot = (s: GameState, log: BotLog) => GameState;

// ---------------------------------------------------------------------------------------------
// The kit.

export function act(s: GameState, a: GameAction, log: BotLog): GameState {
  log.tried++;
  const next = processAction(s, a);
  if (next !== s) log.accepted++;
  return next;
}

export const traders = (s: GameState) => s.units.filter(u => u.owner === 'player' && (u.kind === 'mule' || u.kind === 'cog' || u.kind === 'galley'));
export const mine = (s: GameState, kind: Unit['kind']) => s.units.filter(u => u.owner === 'player' && u.kind === kind);
export const unit = (s: GameState, id: string | undefined) => (id ? s.units.find(u => u.id === id) : undefined);
export const ch = (s: GameState) => s.chapter.index;
export const visited = (s: GameState, c: string) => s.houses.player.stats.visited.includes(c);
export const sold = (s: GameState, g: GoodId) => s.houses.player.stats.sold[g] ?? 0;

/** What the house may spend on something new: cash, and the credit line down to a margin. */
export function spendable(s: GameState, creditUse: number): number {
  const h = s.houses.player;
  return h.cash + Math.max(0, creditLimit(s) * creditUse - h.debt);
}

export function stop(city: string, o: Partial<RouteStop> = {}): RouteStop {
  return { city, buy: o.buy ?? [], sell: o.sell ?? [], load: o.load ?? [], unload: o.unload ?? [] };
}

/** True when the unit already runs a route through exactly these cities. */
export function onRoute(u: Unit, cities: string[]): boolean {
  return !!u.route && u.route.stops.length === cities.length && u.route.stops.every((st, i) => st.city === cities[i]);
}

export function setRoute(s: GameState, u: Unit, stops: RouteStop[], log: BotLog): GameState {
  const route: TradeRoute = { next: 0, stops };
  if (refusal(s, { type: 'SET_ROUTE', unitId: u.id, route })) return s;
  return act(s, { type: 'SET_ROUTE', unitId: u.id, route }, log);
}

/** Build (or open the agency first), if `budget` says the house can find the money. */
export function tryBuild(s: GameState, city: string, kind: BuildingKind, log: BotLog, budget: (cost: number) => boolean): GameState {
  if (!cityOpen(s, 'player', city)) return s;
  if (kind !== 'agency' && !building(s, 'player', city, 'agency')) s = tryBuild(s, city, 'agency', log, budget);
  if (kind !== 'agency' && !building(s, 'player', city, 'agency')) return s;
  if (building(s, 'player', city, kind)) return s;
  const cost = buildCost(s, city, kind);
  if (cost === null || !budget(cost)) return s;
  return act(s, { type: 'BUILD', city, kind }, log);
}

export function upgrade(s: GameState, city: string, kind: BuildingKind, log: BotLog, budget: (cost: number) => boolean): GameState {
  const b = building(s, 'player', city, kind);
  if (!b) return s;
  const cost = buildCost(s, city, kind);
  if (cost === null || !budget(cost)) return s;
  return act(s, { type: 'BUILD', city, kind }, log);
}

/** Send a unit somewhere unless it is there or already bound there. */
export function sendTo(s: GameState, u: Unit, city: string, log: BotLog): GameState {
  if (u.at === city && !u.path.length) return s;
  if (!u.at && u.to === city && !u.path.length) return s;
  if (u.path.length && u.path[u.path.length - 1] === city) return s;
  return act(s, { type: 'MOVE', unitId: u.id, to: city }, log);
}

/** Sell everything of a good in a warehouse at its own market. */
export function sellStore(s: GameState, city: string, good: GoodId, log: BotLog, keep = 0): GameState {
  const n = (warehouse(s, 'player', city)?.goods[good] ?? 0) - keep;
  if (n <= 0) return s;
  return act(s, { type: 'SELL', unitId: null, city, good, qty: n }, log);
}

/** Top a workshop's warehouse up with its inputs, enough for `days` of work at its level. */
export function feedWorkshop(s: GameState, city: string, days: number, log: BotLog, budget: (cost: number) => boolean): GameState {
  const b = building(s, 'player', city, 'workshop');
  const wk = CITY[city].workshop;
  if (!b || !wk) return s;
  for (const [g, n] of Object.entries(WORKSHOP[wk].inputs) as [GoodId, number][]) {
    const want = n * b.level * days;
    const have = warehouse(s, 'player', city)?.goods[g] ?? 0;
    if (have >= want || !budget(25 * (want - have))) continue;
    const e = s.cities[city].market[g];
    const qty = Math.min(want - have, Math.floor(e?.stock ?? 0) - 1);
    if (qty > 0) s = act(s, { type: 'BUY', unitId: null, city, good: g, qty }, log);
  }
  return s;
}

/** Give each idle ship and train the best loop it can find among open cities. */
export function planIdle(s: GameState, log: BotLog, skip: Set<string>): GameState {
  for (const u of traders(s)) {
    if (skip.has(u.id) || u.route || !u.at || u.to || u.path.length) continue;
    const scratch = structuredClone(s);
    const su = scratch.units.find(x => x.id === u.id)!;
    if (planRoute(scratch, su, c => cityOpen(s, 'player', c)) && su.route) s = setRoute(s, u, su.route.stops, log);
  }
  return s;
}

/** Drop one free route every couple of months so the loops follow the prices. */
export function refreshRoutes(s: GameState, log: BotLog, skip: Set<string>): GameState {
  const free = traders(s).filter(u => u.route && !skip.has(u.id));
  if (free.length > 1 && s.day % 60 < 10) {
    const u = free[Math.floor(s.day / 10) % free.length];
    s = act(s, { type: 'SET_ROUTE', unitId: u.id, route: null }, log);
  }
  return s;
}

/** The nearest unit of a kind, standing somewhere, to a city. */
function nearest(s: GameState, units: Unit[], city: string): Unit | undefined {
  let best: Unit | undefined;
  let bestDays = Infinity;
  for (const u of units) {
    const at = u.at ?? u.to;
    if (!at) continue;
    const p = findPath(s, 'player', u.kind, at, city);
    if (p && p.days < bestDays) { best = u; bestDays = p.days; }
  }
  return best;
}

/** Ships and trains the kit has given dedicated work (Trebizond silk, gold, furs, the cloth train). */
export interface KitMemo {
  cloth?: string;
  silk?: string;
  gold?: string;
  furs?: string;
  sugar?: string;
  scout?: string;
}

/** Which units the kit has claimed, so the strategy leaves their routes alone. */
export function claimed(m: KitMemo): Set<string> {
  return new Set(Object.values(m).filter((x): x is string => !!x));
}

function claim(s: GameState, m: KitMemo, key: keyof KitMemo, pick: () => Unit | undefined): Unit | undefined {
  const have = unit(s, m[key]);
  if (have) return have;
  const u = pick();
  m[key] = u?.id;
  return u;
}

const memoOf = new WeakMap<BotLog, KitMemo>();
export function memo(log: BotLog): KitMemo {
  let m = memoOf.get(log);
  if (!m) { m = {}; memoOf.set(log, m); }
  return m;
}

/**
 * The chapter work both strategies do alike. `budget` is the strategy's own sense of what it can
 * spend; `buyShip` lets the kit buy a round ship for a dedicated run when there is none spare.
 */
export function chapterKit(s: GameState, log: BotLog, budget: (cost: number) => boolean): GameState {
  const m = memo(log);
  const c = ch(s);
  const free = () => traders(s).filter(u => !claimed(m).has(u.id));
  const freeCog = () => free().find(u => u.kind === 'cog' && u.at) ?? free().find(u => u.kind === 'galley' && u.at);
  const buyCog = (city: string): Unit | undefined => {
    if (!budget(UNIT.cog.cost + 400)) return undefined;
    if (refusal(s, { type: 'BUY_UNIT', city, kind: 'cog' })) return undefined;
    const before = new Set(s.units.map(u => u.id));
    s = act(s, { type: 'BUY_UNIT', city, kind: 'cog' }, log);
    return s.units.find(u => !before.has(u.id));
  };

  // Chapter 1: the first train carries the dyeworks' cloth to Cologne and brings back wine; the
  // dyeworks is fed from the Bruges market and enlarged.
  const cloth = claim(s, m, 'cloth', () => traders(s).find(u => u.kind === 'mule'));
  if (cloth && !onRoute(cloth, ['bruges', 'cologne'])) {
    s = setRoute(s, cloth, [
      stop('bruges', { sell: [{ good: 'wine', minPrice: 0 }], load: ['cloth'] }),
      stop('cologne', { buy: [{ good: 'wine', qty: 10, maxPrice: 16 }], sell: [{ good: 'cloth', minPrice: 0 }] }),
    ], log);
  }
  const dye = building(s, 'player', 'bruges', 'workshop');
  if (dye && dye.level < 2) s = upgrade(s, 'bruges', 'workshop', log, budget);
  s = feedWorkshop(s, 'bruges', 10, log, budget);
  // Cloth piling up faster than one train can carry goes at the Bruges market.
  s = sellStore(s, 'bruges', 'cloth', log, 60);

  // Chapter 2: Florence, Trebizond and silk for Italy.
  if (c >= 1) {
    s = tryBuild(s, 'florence', 'agency', log, budget);
    if (soldInItaly(s, 'silk') < 100 || !visited(s, 'trebizond')) {
      const silk = claim(s, m, 'silk', () => freeCog() ?? buyCog('bruges'));
      if (silk && !onRoute(silk, ['trebizond', 'venice'])) {
        s = setRoute(s, silk, [
          stop('trebizond', { buy: [{ good: 'silk', qty: 90, maxPrice: 0 }], sell: [{ good: 'cloth', minPrice: 0 }] }),
          stop('venice', { buy: [{ good: 'cloth', qty: 40, maxPrice: 0 }], sell: [{ good: 'silk', minPrice: 0 }] }),
        ], log);
      }
    } else m.silk = undefined;
  }

  // Chapter 3: the Kouklia sugar estate, its sugar, and (strategy's own) a Cypriot condotta.
  if (c >= 2) {
    s = tryBuild(s, 'kouklia', 'workshop', log, budget);
    s = sellStore(s, 'kouklia', 'sugar', log);
  }

  // Chapter 4: Timbuktu, and a gold run from the Gambia to Lisbon with salt the other way.
  if (c >= 3) {
    if (!visited(s, 'timbuktu')) {
      const scout = claim(s, m, 'scout', () => mine(s, 'agent').find(a => a.task.kind === 'none') ?? undefined);
      if (scout) s = sendTo(s, scout, 'timbuktu', log);
      else if (budget(UNIT.agent.cost + 200) && !refusal(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' })) {
        s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
      }
    } else if (m.scout) m.scout = undefined;
    if (sold(s, 'gold') < 60) {
      const gold = claim(s, m, 'gold', () => freeCog() ?? buyCog('lisbon') ?? buyCog('bruges'));
      if (gold && !onRoute(gold, ['gambia', 'lisbon'])) {
        s = setRoute(s, gold, [
          stop('gambia', { buy: [{ good: 'gold', qty: 40, maxPrice: 0 }], sell: [{ good: 'salt', minPrice: 0 }] }),
          stop('lisbon', { buy: [{ good: 'salt', qty: 50, maxPrice: 0 }], sell: [{ good: 'gold', minPrice: 0 }] }),
        ], log);
      }
    } else if (m.gold) {
      const g = unit(s, m.gold);
      if (g) s = act(s, { type: 'SET_ROUTE', unitId: g.id, route: null }, log);
      m.gold = undefined;
    }
  }

  // Chapter 5: agencies in Edinburgh and Alexandria (missions and the loan are the strategy's).
  if (c >= 4) {
    s = tryBuild(s, 'edinburgh', 'agency', log, budget);
    s = tryBuild(s, 'alexandria', 'agency', log, budget);
  }

  // Chapter 6: furs from Danzig for Bruges cloth.
  if (c >= 5 && sold(s, 'furs') + sold(s, 'stockfish') < 250) {
    const furs = claim(s, m, 'furs', () => freeCog() ?? buyCog('bruges'));
    if (furs && !onRoute(furs, ['bruges', 'danzig'])) {
      s = setRoute(s, furs, [
        stop('bruges', { buy: [{ good: 'cloth', qty: 50, maxPrice: 0 }], sell: [{ good: 'furs', minPrice: 0 }] }),
        stop('danzig', { buy: [{ good: 'furs', qty: 90, maxPrice: 0 }], sell: [{ good: 'cloth', minPrice: 0 }] }),
      ], log);
    }
  } else if (m.furs && c >= 5) {
    const f = unit(s, m.furs);
    if (f) s = act(s, { type: 'SET_ROUTE', unitId: f.id, route: null }, log);
    m.furs = undefined;
  }
  return s;
}

export function soldInItaly(s: GameState, g: GoodId): number {
  return s.houses.player.stats.soldIn.italy?.[g] ?? 0;
}

// --- companies and condotte, shared too: each strategy decides how big and how many.

/** Hire into a company where it stands until it reaches `target` or the budget runs out. */
export function recruit(s: GameState, u: Unit, target: number, log: BotLog, budget: (cost: number) => boolean, prefer: TroopKind[] = ['lance', 'handgun', 'crossbow']): GameState {
  let guard = 0;
  let cur: Unit | undefined = u;
  while (cur && cur.at && strength(cur) < target && guard++ < 12) {
    const city = cur.at;
    const kinds = prefer.filter(k => canRecruit(s, city, k));
    if (!kinds.length) break;
    const k = kinds[0];
    const need = Math.ceil((target - strength(cur)) / (TROOP[k].power * (1 + 0.5 * cur.veterancy)));
    const qty = Math.max(1, Math.min(40, need));
    if (!budget(TROOP[k].cost * qty)) break;
    const next = act(s, { type: 'RECRUIT', city, troop: k, qty, unitId: cur.id }, log);
    if (next === s) break;
    s = next;
    cur = unit(s, cur.id);
  }
  return s;
}

/** Raise a new company in a city (as many of the first troop for hire there as `target` needs). */
export function raise(s: GameState, city: string, target: number, log: BotLog, budget: (cost: number) => boolean): { s: GameState; u?: Unit } {
  const kinds = (['lance', 'handgun', 'crossbow'] as TroopKind[]).filter(k => canRecruit(s, city, k));
  if (!kinds.length) return { s };
  const k = kinds[0];
  const qty = Math.max(5, Math.min(60, Math.ceil(target / TROOP[k].power)));
  if (!budget(TROOP[k].cost * qty)) return { s };
  const before = new Set(s.units.map(u => u.id));
  s = act(s, { type: 'RECRUIT', city, troop: k, qty }, log);
  const u = s.units.find(x => !before.has(x.id) && x.kind === 'company');
  if (u) s = recruit(s, u, target, log, budget);
  return { s, u: u ? unit(s, u.id) : undefined };
}

/** What a contract is worth to this company per day, after keep, or -Infinity if out of reach. */
export function contractValue(s: GameState, c: Contract, u: Unit): number {
  if (refusal(s, { type: 'TAKE_CONTRACT', contractId: c.id, unitId: u.id })) return -Infinity;
  const origin = u.at ?? u.to;
  const p = origin ? findPath(s, 'player', 'company', origin, c.city) : null;
  if (!p) return -Infinity;
  const mineS = strength(u);
  const pay = c.pay * Math.min(2, Math.max(1, mineS / c.minStrength));
  let serve = c.needed;
  if (c.kind === 'campaign') {
    const war = s.wars.find(w => w.id === c.warId);
    if (!war) return -Infinity;
    const enemy = war.strength * warYearScale(s) * 0.8;
    const pwin = mineS / (mineS + enemy * 0.85);
    if (pwin < 0.4) return -Infinity;
    serve = c.needed / (0.5 * pwin);
    // A war that ends first pays only part of the bonus.
    const left = war.end - (s.day + p.days);
    if (left < serve) return (pay * Math.max(0, left) + c.bonus * Math.max(0, left) / serve - upkeep(u) * (p.days + Math.max(0, left))) / (p.days + Math.max(1, left));
  }
  const days = p.days + serve;
  return (pay * serve + c.bonus - upkeep(u) * days) / days;
}

/** Put a company to the best contract on offer, if any is worth more than `floor` a day. */
export function takeBest(s: GameState, u: Unit, log: BotLog, floor: number, prefer?: (c: Contract) => boolean): GameState {
  let best: Contract | undefined;
  let bestV = -Infinity;
  for (const c of s.contracts) {
    if (c.status !== 'open') continue;
    let v = contractValue(s, c, u);
    if (v === -Infinity) continue;
    if (prefer?.(c)) v += 1e6;
    if (v > bestV) { bestV = v; best = c; }
  }
  if (!best || bestV < floor) return s;
  return act(s, { type: 'TAKE_CONTRACT', contractId: best.id, unitId: u.id }, log);
}

export const cyprus = (c: Contract) => c.city === 'famagusta' || c.city === 'kouklia';

/** Days since the chapter began. */
export const chapterDays = (s: GameState) => s.day - s.chapter.began;

/** Run agents: `plan` decides each idle one's mission. */
export function idleAgents(s: GameState): Unit[] {
  return mine(s, 'agent').filter(a => a.at && !a.path.length && (a.task.kind === 'none'));
}

/** Rival houses with something in a city, best target first (St Pol and Doria are hostile). */
export function rivalTargetAt(s: GameState, city: string): 'stpol' | 'doria' | 'vatachino' | undefined {
  return (['stpol', 'doria', 'vatachino'] as const).find(t => s.buildings.some(b => b.owner === t && b.city === city && b.disabledUntil <= s.day));
}

/** A city where a hostile house has works, nearest Bruges first. */
export function sabotageCity(s: GameState): string | undefined {
  const cities = ['bruges', 'genoa', 'venice', 'florence', 'antwerp', 'london', 'milan', 'cologne'];
  return cities.find(c => cityOpen(s, 'player', c) && rivalTargetAt(s, c));
}

export { atWar, activeWars, cargoTotal, netWorth, purse, yearOf };

// ---------------------------------------------------------------------------------------------
// The banker's plan.

/** Cities for banks, richest first among those open; ties to the nearer. */
const BANK_CITIES = ['bruges', 'venice', 'florence', 'milan', 'genoa', 'london', 'paris', 'rome', 'naples', 'antwerp', 'lyon',
  'constantinople', 'alexandria', 'cairo', 'seville', 'lisbon', 'danzig', 'tabriz'];

interface BankerMemo {
  companyNeeded: boolean;
}
const bankerMemo = new WeakMap<BotLog, BankerMemo>();

export function bankerTurn(s: GameState, log: BotLog): GameState {
  if (s.status !== 'active') return s;
  if (s.chapter.pendingCard !== null) s = act(s, { type: 'READ_CHAPTER' }, log);
  let bm = bankerMemo.get(log);
  if (!bm) { bm = { companyNeeded: true }; bankerMemo.set(log, bm); }
  const h = () => s.houses.player;
  const year = yearOf(s.day);
  const c = ch(s);
  const m = memo(log);

  // How deep into the Medici line the banker will go: further once its banks back it.
  const banks = () => s.buildings.filter(b => b.owner === 'player' && b.kind === 'bank');
  const creditUse = () => (banks().length ? 0.7 : 0.45);
  const budget = (cost: number) => spendable(s, creditUse()) - 300 >= cost;
  const cashBudget = (cost: number) => h().cash - 500 >= cost;

  // The kit's chapter work, with the banker's purse.
  s = chapterKit(s, log, budget);
  const skip = claimed(m);

  // Trade: every idle ship and train on the best loop it can find; the fleet grows with the house.
  s = planIdle(s, log, skip);
  s = refreshRoutes(s, log, skip);
  const fleetWant = 2 + Math.floor((year - 1460) * 0.9);
  if (traders(s).length < fleetWant) {
    const kind = spendable(s, creditUse()) > 5000 ? 'cog' : 'mule';
    const city = kind === 'cog' ? 'bruges' : 'bruges';
    if (budget(UNIT[kind].cost + 1500)) s = act(s, { type: 'BUY_UNIT', city, kind }, log);
  }
  for (const u of traders(s)) if (u.kind !== 'galley' && !u.guards && h().cash > 3000 && c >= 1) s = act(s, { type: 'GUARDS', unitId: u.id, on: true }, log);

  // Agencies along the routes: a lower spread where the house deals most.
  if (c >= 1) {
    const calls: Record<string, number> = {};
    for (const u of traders(s)) for (const st of u.route?.stops ?? []) calls[st.city] = (calls[st.city] ?? 0) + 1;
    const want = Object.entries(calls).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([x]) => x);
    const city = want.find(x => !building(s, 'player', x, 'agency') && cityOpen(s, 'player', x));
    if (city) s = tryBuild(s, city, 'agency', log, cost => budget(cost + 2000));
  }

  // Banks: from the second chapter, one at a time in the richest open city, on credit if need be.
  // A bank at wealth five pays for itself in under two years and raises the line by 1,500.
  if (c >= 1 && s.houses.player.overLimitDays === 0) {
    const debtOk = h().debt < creditLimit(s) * 0.55;
    const target = BANK_CITIES.find(x => cityOpen(s, 'player', x) && !building(s, 'player', x, 'bank'));
    const bankBudget = (cost: number) => debtOk && budget(cost + 1500);
    if (target) s = tryBuild(s, target, 'bank', log, bankBudget);
    // Once there are five, enlarge the richest.
    if (banks().length >= 5) {
      const b = banks().filter(x => x.level < 3).sort((a, b2) => a.level - b2.level || CITY[b2.city].wealth - CITY[a.city].wealth)[0];
      if (b) s = upgrade(s, b.city, 'bank', log, cost => debtOk && budget(cost + 4000));
    }
  }

  // Lend to princes at peace, in tranches, for their favour and the standing a repaid loan brings.
  // Money is borrowed to lend only for the chapter that asks for a repaid loan.
  for (const b of banks()) {
    if (b.disabledUntil > s.day) continue;
    const power = s.cities[b.city].power;
    if (atWar(s, power)) continue;
    const out = s.loans.filter(l => l.city === b.city).reduce((n, l) => n + l.amount, 0);
    const room = b.level * 6000 - out;
    const tranche = Math.min(room, 1500 + 500 * b.level);
    if (tranche < 500) continue;
    if (h().cash >= tranche + 800 && h().debt < creditLimit(s) * 0.4) {
      s = act(s, { type: 'LEND', city: b.city, amount: tranche }, log);
    } else if (c === 4 && s.houses.player.stats.loansRepaid === 0 && !s.loans.length) {
      const amt = 1000;
      if (!refusal(s, { type: 'BORROW', amount: amt }) && h().debt + amt < creditLimit(s) * 0.7) {
        s = act(s, { type: 'BORROW', amount: amt }, log);
        s = act(s, { type: 'LEND', city: b.city, amount: amt }, log);
      }
    }
  }

  // Agents: one guards Bruges against schemes from the third chapter; more at court from the fifth,
  // where the banker's favour and standing are made. Two sabotages in chapter 6 by spying first.
  if (c >= 2 && mine(s, 'agent').filter(a => a.id !== m.scout).length < (c >= 4 ? 3 : 1) && cashBudget(UNIT.agent.cost + 400)) {
    s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
  }
  const agents = mine(s, 'agent').filter(a => a.id !== m.scout);
  const guard = agents[0];
  if (guard && guard.at === 'bruges' && guard.task.kind === 'none' && !guard.path.length) {
    s = act(s, { type: 'MISSION', unitId: guard.id, mission: 'guard', target: '' }, log);
  } else if (guard && guard.at !== 'bruges' && !guard.path.length && guard.task.kind === 'none') s = sendTo(s, guard, 'bruges', log);
  const needSabotage = c === 5 && s.houses.player.stats.battlesWon === 0 && s.houses.player.stats.sabotaged < 2;
  for (const a of agents.slice(1)) {
    const u = unit(s, a.id);
    if (!u || !u.at || u.path.length || u.task.kind !== 'none') continue;
    if (needSabotage) {
      const city = sabotageCity(s);
      if (city && u.at !== city) { s = sendTo(s, u, city, log); continue; }
      const t = city ? rivalTargetAt(s, city) : undefined;
      if (t) {
        const mission = s.houses[t].watchedUntil > s.day ? 'sabotage' : 'spy';
        if (!refusal(s, { type: 'MISSION', unitId: u.id, mission, target: t })) { s = act(s, { type: 'MISSION', unitId: u.id, mission, target: t }, log); continue; }
      }
    }
    // Court where the banker has a bank (or its home) and the favour is lowest.
    const courts = banks().map(b => b.city).concat(['bruges']);
    const where = courts.sort((x, y) => (s.favour[s.cities[x].power] ?? 0) - (s.favour[s.cities[y].power] ?? 0))[0];
    if (u.at !== where) { s = sendTo(s, u, where, log); continue; }
    if (h().cash > 600) s = act(s, { type: 'MISSION', unitId: u.id, mission: 'court', target: '' }, log);
  }

  // The seventh chapter wants three workshops: the banker adds the one that needs no inputs, the
  // Venice glassworks.
  if (c >= 6) s = tryBuild(s, 'venice', 'workshop', log, budget);
  s = sellStore(s, 'venice', 'glass', log);

  // Soldiering, only as the chapters demand: Astorre's winter quarters in the first chapter, a
  // Cypriot condotta in the third, three condotte and a company of 400 in the seventh.
  s = bankerCompany(s, log, budget, bm);

  // Never sit over the credit line: sell a spare empty ship or train.
  if (h().debt > creditLimit(s) * 0.92) {
    for (const u of traders(s)) {
      if (skip.has(u.id) || cargoTotal(u.cargo) > 0 || traders(s).length <= 2) continue;
      if (h().debt <= creditLimit(s) * 0.92) break;
      s = act(s, { type: 'DISBAND', unitId: u.id }, log);
    }
  }
  if (h().debt > 0 && h().cash > 2500) s = act(s, { type: 'REPAY', amount: Math.floor(Math.min(h().debt, h().cash - 1500)) }, log);
  return s;
}

function bankerCompany(s: GameState, log: BotLog, budget: (cost: number) => boolean, bm: BankerMemo): GameState {
  const c = ch(s);
  const companies = mine(s, 'company');
  const cyprusDone = ['famagusta', 'kouklia'].some(x => s.houses.player.stats.servedIn.includes(x));
  // The last chapter wants standing 80, which past 60 only service and the story give: the banker
  // soldiers on while it is short.
  const ch7Need = c === 6 || (c === 7 && s.houses.player.standing < 80);
  const need = c === 0 ? s.houses.player.stats.contractsDone < 1 : c === 2 ? !cyprusDone : ch7Need;
  bm.companyNeeded = need;

  if (!need) {
    // Pay off any company not under contract: the banker does not keep men idle.
    for (const u of companies) if (u.task.kind !== 'contract') s = act(s, { type: 'DISBAND', unitId: u.id }, log);
    return s;
  }
  let u: Unit | undefined = companies.find(x => x.task.kind === 'contract') ?? companies[0];
  if (c === 2) {
    // Raise in Cyprus itself: Famagusta hires crossbowmen.
    if (!u && cityOpen(s, 'player', 'famagusta')) {
      const want = Math.max(80, ...s.contracts.filter(x => x.status === 'open' && cyprus(x)).map(x => x.minStrength + 10));
      ({ s, u } = raise(s, 'famagusta', want, log, budget));
    }
    if (u && u.task.kind !== 'contract' && u.at) {
      const offer = s.contracts.filter(x => x.status === 'open' && cyprus(x)).sort((a, b) => a.minStrength - b.minStrength)[0];
      if (offer && strength(u) < offer.minStrength) s = recruit(s, u, offer.minStrength + 10, log, budget, ['lance', 'crossbow']);
      u = unit(s, u.id);
      if (u) s = takeBest(s, u, log, -Infinity, cyprus);
    }
    return s;
  }
  if (c === 6 || c === 7) {
    // A company of 400 for three condotte in a row, raised in Bruges or Milan with a margin for the
    // men it will lose, and topped up between contracts.
    if (!u) {
      const city = cityOpen(s, 'player', 'milan') && budget(6000) ? 'milan' : 'bruges';
      ({ s, u } = raise(s, city, 480, log, budget));
    }
    if (u && u.task.kind !== 'contract' && u.at) {
      if (strength(u) < 480) s = recruit(s, u, 480, log, budget);
      u = unit(s, u.id);
      if (u) s = takeBest(s, u, log, -Infinity);
    }
    return s;
  }
  // Chapter 1: Astorre's company takes the winter quarters (or any garrison it can).
  if (u && u.task.kind !== 'contract' && u.at) s = takeBest(s, u, log, -Infinity);
  return s;
}

export function bankerBot(s: GameState, log: BotLog): GameState {
  return bankerTurn(s, log);
}

void activeWars;
