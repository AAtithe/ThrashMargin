/**
 * The reducer. `refusal` says why an action cannot be taken (the UI shows it on the disabled
 * button); `processAction` returns the SAME state object for any refused action (CLAUDE.md
 * invariant 2), and otherwise a new state with the action applied to a clone.
 */
import { BUILDING, CITY, GOOD, TROOP, UNIT, WORKSHOP, formatDate, yearOf } from './content';
import { contractById, contractRefusal, failContract, takeContract } from './contracts';
import { atWar } from './history';
import { cityOpen, findPath } from './map';
import { buyCost, cityTrading, spread } from './market';
import { recordTransfer } from './ledger';
import { advanceDay, orderMove } from './tick';
import { buyInto, sellFrom } from './trade';
import { banUntil } from './variety';
import { lockedReason, presetOf, systemOpen } from './modes';
import { STANCES, armCompany, escortRefusal } from './armies';
import type { BuildingKind, GameAction, GameState, TradeRoute, Unit } from './types';
import {
  earn, activeBuilding, addCargo, adjustFavour, building, cargoTotal, cityName, creditLimit, ensureWarehouse, log, makeUnit,
  nameFor, newId, spend, strength, troopCount, unitById, warehouse, warehouseCap,
} from './world';

const MAX_ADVANCE = 30;
/** The smallest loan a prince will take. */
export const MIN_LOAN = 500;

/** What the player can spend: cash plus what is left on the credit line (once it is open: Story). */
export function purse(s: GameState): number {
  const h = s.houses.player;
  if (!systemOpen(s, 'credit')) return h.cash;
  return h.cash + Math.max(0, creditLimit(s) - h.debt);
}

function playerUnit(s: GameState, id: string): Unit | string {
  const u = unitById(s, id);
  if (!u || u.owner !== 'player') return 'No such unit of yours.';
  return u;
}

/** The cost of the next level of a building here, or null when it cannot go higher. */
export function buildCost(s: GameState, city: string, kind: BuildingKind): number | null {
  const b = building(s, 'player', city, kind);
  const level = b ? b.level : 0;
  if (level >= 3) return null;
  return BUILDING[kind].cost[level];
}

export function unitCost(s: GameState, city: string, kind: Unit['kind']): number {
  const yard = activeBuilding(s, 'player', city, 'shipyard');
  const base = UNIT[kind].cost;
  return (kind === 'cog' || kind === 'galley') && yard ? Math.round(base * (1 - 0.1 * (1 + yard.level))) : base;
}

export function canRecruit(s: GameState, city: string, troop: keyof typeof TROOP): boolean {
  if (TROOP[troop].from > yearOf(s.day)) return false;
  if (CITY[city]?.recruits.includes(troop)) return true;
  const b = activeBuilding(s, 'player', city, 'barracks');
  if (!b) return false;
  return troop !== 'gun' || b.level >= 2;
}

export function refusal(s: GameState, a: GameAction): string | null {
  if (s.status !== 'active' && a.type !== 'READ_CHAPTER') return 'The ledger is closed.';
  // Story: a system not yet open refuses its orders, naming the chapter it opens in.
  const locked = lockedReason(s, a);
  if (locked) return locked;
  switch (a.type) {
    case 'ADVANCE':
      return null;
    case 'READ_CHAPTER':
      return s.chapter.pendingCard === null ? 'Nothing to read.' : null;
    case 'MOVE': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (!CITY[a.to]) return 'No such city.';
      if ((u.at ?? u.to) === a.to && u.path.length === 0) return `${u.name} is already ${u.at ? 'in' : 'bound for'} ${cityName(a.to)}.`;
      if (!cityOpen(s, 'player', a.to)) return `${cityName(a.to)} is not yet open to your house.`;
      const origin = u.at ?? u.to;
      if (!origin || !findPath(s, 'player', u.kind, origin, a.to)) return `${u.name} has no way to ${cityName(a.to)}.`;
      return null;
    }
    case 'STOP': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      return u.path.length || u.route ? null : `${u.name} has no orders to cancel.`;
    }
    case 'BUY':
    case 'SELL': {
      if (!CITY[a.city]) return 'No such city.';
      if (!GOOD[a.good]) return 'No such good.';
      if (!Number.isInteger(a.qty) || a.qty <= 0) return 'Give a quantity.';
      if (!cityOpen(s, 'player', a.city)) return `${cityName(a.city)} is not yet open to your house.`;
      if (!cityTrading(s, a.city)) return `Plague: ${cityName(a.city)}'s markets are shut.`;
      const e = s.cities[a.city].market[a.good];
      if (!e) return `${cityName(a.city)} has no market in ${GOOD[a.good].name.toLowerCase()}.`;
      let hold;
      let room = 0;
      if (a.unitId) {
        const u = playerUnit(s, a.unitId);
        if (typeof u === 'string') return u;
        if (u.at !== a.city) return `${u.name} is not in ${cityName(a.city)}.`;
        if (!UNIT[u.kind].capacity) return `${u.name} carries no goods.`;
        hold = u.cargo;
        room = UNIT[u.kind].capacity - cargoTotal(u.cargo);
      } else {
        if (!building(s, 'player', a.city, 'agency')) return 'You need an agency here to deal from a warehouse.';
        const w = warehouse(s, 'player', a.city);
        hold = w?.goods ?? {};
        room = warehouseCap(s, 'player', a.city) - cargoTotal(hold);
      }
      if (a.type === 'BUY') {
        if (a.qty > room) return `Room for ${Math.max(0, room)} only.`;
        if (a.qty > Math.floor(e.stock)) return `Only ${Math.floor(e.stock)} on the market.`;
        const cost = buyCost(e, a.qty, spread(s, 'player', a.city));
        if (cost > purse(s)) return `That costs ${Math.round(cost)} ducats; you can find ${Math.round(purse(s))}.`;
      } else {
        if ((hold[a.good] ?? 0) < a.qty) return `You have ${hold[a.good] ?? 0} to sell.`;
        const ban = banUntil(s, a.city, a.good);
        if (ban !== null) return `The guild of ${cityName(a.city)} bars outsiders selling ${GOOD[a.good].name.toLowerCase()} until ${formatDate(ban)}.`;
      }
      return null;
    }
    case 'TRANSFER': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (!u.at) return `${u.name} is on the road.`;
      if (!building(s, 'player', u.at, 'agency')) return 'No agency here to load from or into.';
      if (!Number.isInteger(a.qty) || a.qty <= 0) return 'Give a quantity.';
      const w = warehouse(s, 'player', u.at);
      if (a.dir === 'load') {
        if ((w?.goods[a.good] ?? 0) < a.qty) return 'Not that much in the warehouse.';
        if (cargoTotal(u.cargo) + a.qty > UNIT[u.kind].capacity) return 'Not enough room aboard.';
      } else {
        if ((u.cargo[a.good] ?? 0) < a.qty) return 'Not that much aboard.';
        if (cargoTotal(w?.goods ?? {}) + a.qty > warehouseCap(s, 'player', u.at)) return 'The warehouse is full.';
      }
      return null;
    }
    case 'BUILD': {
      const def = BUILDING[a.kind];
      const city = CITY[a.city];
      if (!def || !city) return 'No such building or city.';
      if (!cityOpen(s, 'player', a.city)) return `${city.name} is not yet open to your house.`;
      if ((s.favour[s.cities[a.city].power] ?? 0) < -10) return 'The prince here will not license you.';
      if (a.kind !== 'agency' && !building(s, 'player', a.city, 'agency')) return 'Open an agency here first.';
      if (def.needsPort && !city.port) return 'Only in a port.';
      if (a.kind === 'workshop') {
        if (!city.workshop) return `${city.name} has no workshop to build.`;
        const wd = WORKSHOP[city.workshop];
        if (wd.opensWith && !s.fired.includes(wd.opensWith)) return 'Not yet: the alum has not been found.';
      }
      const cost = buildCost(s, a.city, a.kind);
      if (cost === null) return 'Already at the highest level.';
      if (cost > purse(s)) return `Costs ${cost} ducats; you can find ${Math.round(purse(s))}.`;
      return null;
    }
    case 'BUY_UNIT': {
      const city = CITY[a.city];
      if (!city || !UNIT[a.kind] || a.kind === ('company' as string)) return 'Not for sale.';
      if (!cityOpen(s, 'player', a.city)) return `${city.name} is not yet open to your house.`;
      if (!building(s, 'player', a.city, 'agency')) return 'You need an agency here.';
      const sea = UNIT[a.kind].medium === 'sea';
      if (sea && !city.port) return 'Ships are bought in ports.';
      if (a.kind === 'galley' && !activeBuilding(s, 'player', a.city, 'shipyard') && a.city !== 'venice' && a.city !== 'genoa') {
        return 'Galleys are built in Venice, Genoa, or a port with your shipyard.';
      }
      const cost = unitCost(s, a.city, a.kind);
      if (cost > purse(s)) return `Costs ${cost} ducats; you can find ${Math.round(purse(s))}.`;
      return null;
    }
    case 'RECRUIT': {
      if (!CITY[a.city] || !TROOP[a.troop]) return 'No such troop.';
      if (!cityOpen(s, 'player', a.city)) return `${cityName(a.city)} is not yet open to your house.`;
      if (!Number.isInteger(a.qty) || a.qty <= 0 || a.qty > 200) return 'Give a number of men.';
      if (!canRecruit(s, a.city, a.troop)) {
        return TROOP[a.troop].from > yearOf(s.day) ? `${TROOP[a.troop].name} are not hired until ${TROOP[a.troop].from}.` : `${TROOP[a.troop].name} are not for hire here.`;
      }
      if (a.unitId) {
        const u = playerUnit(s, a.unitId);
        if (typeof u === 'string') return u;
        if (u.kind !== 'company' || u.at !== a.city) return 'That company is not here.';
      }
      const cost = TROOP[a.troop].cost * a.qty;
      if (cost > purse(s)) return `Costs ${cost} ducats; you can find ${Math.round(purse(s))}.`;
      return null;
    }
    case 'DISBAND':
    case 'RENAME_UNIT': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (a.type === 'RENAME_UNIT' && (!a.name.trim() || a.name.length > 40)) return 'Give a name.';
      return null;
    }
    case 'GUARDS': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (u.kind !== 'mule' && u.kind !== 'cog') return 'Only mule trains and round ships take guards.';
      return u.guards === a.on ? 'No change.' : null;
    }
    case 'SET_ROUTE': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (!UNIT[u.kind].capacity) return 'Only ships and mule trains run trade routes.';
      if (!a.route) return u.route ? null : 'No route to clear.';
      return routeRefusal(s, u, a.route);
    }
    case 'TAKE_CONTRACT': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      const c = contractById(s, a.contractId);
      if (!c) return 'No such contract.';
      const why = contractRefusal(s, c, u);
      if (why) return why;
      const origin = u.at ?? u.to;
      if (!origin) return 'The company is nowhere.';
      const p = findPath(s, 'player', u.kind, origin, c.city);
      if (!p) return `${u.name} has no way to ${cityName(c.city)}.`;
      if (s.day + p.days + u.progress > c.arriveBy + 30) return `${u.name} cannot reach ${cityName(c.city)} in time.`;
      return null;
    }
    case 'ABANDON_CONTRACT': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      return u.task.kind === 'contract' ? null : 'Not under contract.';
    }
    case 'PATROL': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (u.kind !== 'company') return 'Only a company patrols.';
      if (a.on && u.task.kind === 'contract') return 'Under contract: it serves, it does not patrol.';
      if (a.on && !u.at) return 'Patrols start from a city.';
      if (!a.on && u.task.kind !== 'patrol') return 'Not patrolling.';
      return null;
    }
    case 'MISSION': {
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (u.kind !== 'agent') return 'Only an agent takes missions.';
      if (!u.at) return `${u.name} is on the road.`;
      if (u.task.kind === 'mission' && u.task.mission !== 'guard') return `${u.name} is busy.`;
      if (a.mission === 'court') {
        if (purse(s) < 150) return 'A season at court costs 150 ducats in gifts.';
        return null;
      }
      if (a.mission === 'guard') return null;
      const target = s.houses[a.target as keyof typeof s.houses];
      if (!target || a.target === 'player') return 'Choose a rival house.';
      const theirs = s.buildings.filter(b => b.owner === a.target && b.city === u.at);
      if (!theirs.length) return `${target.name} has nothing in ${cityName(u.at)}.`;
      if (a.mission === 'sabotage' && !theirs.some(b => b.disabledUntil <= s.day)) return 'Their works here are already idle.';
      return null;
    }
    case 'STANCE': {
      if (!presetOf(s).armies) return 'Stances are not part of the Classic game.';
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      if (u.kind !== 'company') return 'Only a company takes a stance.';
      if (!STANCES[a.stance]) return 'No such stance.';
      return (u.stance ?? 'steady') === a.stance ? `${u.name} is already ${STANCES[a.stance].name.toLowerCase()}.` : null;
    }
    case 'ESCORT': {
      if (!presetOf(s).armies) return 'Escorts are not part of the Classic game.';
      const u = playerUnit(s, a.unitId);
      if (typeof u === 'string') return u;
      return escortRefusal(s, u, a.trainId);
    }
    case 'BORROW': {
      if (!(a.amount > 0)) return 'Give an amount.';
      const room = creditLimit(s) - s.houses.player.debt;
      return a.amount > room ? `The Medici will lend you ${Math.max(0, Math.round(room))} more.` : null;
    }
    case 'REPAY': {
      const h = s.houses.player;
      if (!(a.amount > 0)) return 'Give an amount.';
      if (h.debt <= 0) return 'You owe nothing.';
      return a.amount > h.cash ? 'Not enough cash in hand.' : null;
    }
    case 'LEND': {
      if (!(a.amount > 0)) return 'Give an amount.';
      if (a.amount < MIN_LOAN) return `A prince does not borrow less than ${MIN_LOAN} ducats.`;
      const bank = activeBuilding(s, 'player', a.city, 'bank');
      if (!bank) return 'You need a working bank here.';
      const out = s.loans.filter(l => l.city === a.city).reduce((n, l) => n + l.amount, 0);
      const cap = bank.level * 6000;
      if (out + a.amount > cap) return `This bank can lend ${Math.max(0, cap - out)} more.`;
      return a.amount > s.houses.player.cash ? 'Not enough cash in hand.' : null;
    }
  }
  return 'Unknown order.';
}

export function routeRefusal(s: GameState, u: Unit, route: TradeRoute): string | null {
  if (route.stops.length < 2) return 'A route needs two stops at least.';
  if (route.stops.length > 8) return 'Eight stops at most.';
  for (let i = 0; i < route.stops.length; i++) {
    const st = route.stops[i];
    const nxt = route.stops[(i + 1) % route.stops.length];
    if (!CITY[st.city]) return 'No such city.';
    if (!cityOpen(s, 'player', st.city)) return `${cityName(st.city)} is not yet open to your house.`;
    if (st.city === nxt.city) return 'Two stops in a row at the same city.';
    if (!findPath(s, 'player', u.kind, st.city, nxt.city)) return `No way from ${cityName(st.city)} to ${cityName(nxt.city)} for ${u.name}.`;
    for (const o of [...st.buy, ...st.sell]) if (!GOOD[o.good]) return 'No such good.';
    for (const o of st.buy) if (!(o.qty > 0)) return 'Give a quantity to buy.';
  }
  return null;
}

export function processAction(state: GameState, action: GameAction): GameState {
  if (refusal(state, action)) return state;
  const s = structuredClone(state);
  const h = s.houses.player;
  switch (action.type) {
    case 'ADVANCE': {
      const days = Math.max(1, Math.min(MAX_ADVANCE, Math.floor(action.days ?? 1)));
      for (let i = 0; i < days && s.status === 'active'; i++) advanceDay(s);
      return s;
    }
    case 'READ_CHAPTER':
      s.chapter.pendingCard = null;
      return s;
    case 'MOVE': {
      const u = unitById(s, action.unitId)!;
      u.route = null;
      if (u.task.kind === 'mission' || u.task.kind === 'patrol' || u.task.kind === 'escort') u.task = { kind: 'none' };
      orderMove(s, u, action.to);
      return s;
    }
    case 'STOP': {
      const u = unitById(s, action.unitId)!;
      u.path = [];
      u.route = null;
      return s;
    }
    case 'BUY':
    case 'SELL': {
      let hold;
      let room = Infinity;
      if (action.unitId) {
        const u = unitById(s, action.unitId)!;
        hold = u.cargo;
        room = UNIT[u.kind].capacity - cargoTotal(u.cargo);
      } else {
        hold = ensureWarehouse(s, 'player', action.city).goods;
        room = warehouseCap(s, 'player', action.city) - cargoTotal(hold);
      }
      const done = action.type === 'BUY'
        ? buyInto(s, 'player', action.city, action.good, action.qty, hold, room, 0, action.unitId)
        : sellFrom(s, 'player', action.city, action.good, action.qty, hold, 0, action.unitId);
      return done ? s : state;
    }
    case 'TRANSFER': {
      const u = unitById(s, action.unitId)!;
      const w = ensureWarehouse(s, 'player', u.at!);
      if (action.dir === 'load') {
        addCargo(w.goods, action.good, -action.qty);
        addCargo(u.cargo, action.good, action.qty);
      } else {
        addCargo(u.cargo, action.good, -action.qty);
        addCargo(w.goods, action.good, action.qty);
      }
      recordTransfer(s, 'player', u.at!, u.id, action.good, action.qty, action.dir);
      return s;
    }
    case 'BUILD': {
      const cost = buildCost(s, action.city, action.kind)!;
      spend(s, 'player', cost, 'buildings');
      const b = building(s, 'player', action.city, action.kind);
      if (b) b.level += 1;
      else {
        s.buildings.push({ owner: 'player', city: action.city, kind: action.kind, level: 1, disabledUntil: 0 });
        adjustFavour(s, s.cities[action.city].power, 2);
      }
      if (action.kind === 'agency') ensureWarehouse(s, 'player', action.city);
      const label = action.kind === 'workshop' ? WORKSHOP[CITY[action.city].workshop!].name : BUILDING[action.kind].name;
      log(s, 'building', b ? `Your ${label.toLowerCase()} at ${cityName(action.city)} is enlarged (level ${b.level}).` : `Your house opens a ${label.toLowerCase()} at ${cityName(action.city)}.`, 'good', action.city);
      return s;
    }
    case 'BUY_UNIT': {
      spend(s, 'player', unitCost(s, action.city, action.kind), 'fleet');
      const u = makeUnit(s, 'player', action.kind, action.city, nameFor(s, 'player', action.kind));
      log(s, 'fleet', `${u.name}, a new ${UNIT[action.kind].name.toLowerCase()}, is yours at ${cityName(action.city)}.`, 'good', action.city);
      return s;
    }
    case 'RECRUIT': {
      spend(s, 'player', TROOP[action.troop].cost * action.qty, 'recruits');
      let u = action.unitId ? unitById(s, action.unitId)! : undefined;
      if (!u) {
        u = makeUnit(s, 'player', 'company', action.city, nameFor(s, 'player', 'company'));
        if (presetOf(s).armies) {
          // Armies: every company has a captain, named with a trait, from the day it is raised.
          armCompany(s, u);
          log(s, 'fleet', `${u.name} is raised at ${cityName(action.city)}, under Captain ${u.captain!.name}.`, 'good', action.city);
        } else log(s, 'fleet', `${u.name} is raised at ${cityName(action.city)}.`, 'good', action.city);
      }
      const before = troopCount(u.troops);
      u.troops[action.troop] += action.qty;
      // Recruits dilute the veterans.
      u.veterancy = (u.veterancy * before) / (before + action.qty);
      if (u.task.kind === 'contract') u.startStrength = Math.max(u.startStrength, strength(u));
      return s;
    }
    case 'DISBAND': {
      const u = unitById(s, action.unitId)!;
      if (u.task.kind === 'contract') {
        const c = contractById(s, u.task.contractId);
        if (c) failContract(s, c, u, `${u.name} was disbanded.`);
      }
      if (u.kind !== 'company') earn(s, 'player', Math.round(UNIT[u.kind].cost * 0.4), 'fleet');
      s.units = s.units.filter(x => x.id !== u.id);
      log(s, 'fleet', u.kind === 'company' ? `${u.name} is paid off and scatters.` : `${u.name} is sold.`, 'info', u.at ?? undefined);
      return s;
    }
    case 'RENAME_UNIT': {
      unitById(s, action.unitId)!.name = action.name.trim();
      return s;
    }
    case 'GUARDS': {
      unitById(s, action.unitId)!.guards = action.on;
      return s;
    }
    case 'SET_ROUTE': {
      const u = unitById(s, action.unitId)!;
      u.route = action.route ? { stops: structuredClone(action.route.stops), next: 0 } : null;
      u.routeDone = false;
      if (action.route) {
        u.path = [];
        if (u.task.kind === 'patrol') u.task = { kind: 'none' };
      }
      return s;
    }
    case 'TAKE_CONTRACT': {
      const u = unitById(s, action.unitId)!;
      const c = contractById(s, action.contractId)!;
      u.task = { kind: 'none' };
      takeContract(s, c, u);
      if ((u.at ?? u.to) !== c.city || u.path.length) orderMove(s, u, c.city);
      return s;
    }
    case 'ABANDON_CONTRACT': {
      const u = unitById(s, action.unitId)!;
      const c = u.task.kind === 'contract' ? contractById(s, u.task.contractId) : undefined;
      if (c) failContract(s, c, u, `${u.name} was withdrawn.`);
      else u.task = { kind: 'none' };
      return s;
    }
    case 'PATROL': {
      const u = unitById(s, action.unitId)!;
      u.task = action.on ? { kind: 'patrol' } : { kind: 'none' };
      if (action.on) {
        u.path = [];
        log(s, 'fleet', `${u.name} patrols the roads about ${cityName(u.at!)}. Brigands and corsairs there will think twice.`, 'info', u.at!);
      }
      return s;
    }
    case 'MISSION': {
      const u = unitById(s, action.unitId)!;
      const days = action.mission === 'court' ? 20 : action.mission === 'spy' ? 15 : action.mission === 'sabotage' ? 12 : 0;
      if (action.mission === 'court') spend(s, 'player', 150, 'agents');
      u.task = { kind: 'mission', mission: action.mission, target: action.target, city: u.at!, daysLeft: days };
      u.path = [];
      return s;
    }
    case 'STANCE': {
      unitById(s, action.unitId)!.stance = action.stance;
      return s;
    }
    case 'ESCORT': {
      const u = unitById(s, action.unitId)!;
      if (action.trainId === null) {
        u.task = { kind: 'none' };
        return s;
      }
      const t = unitById(s, action.trainId)!;
      u.task = { kind: 'escort', unitId: t.id };
      u.path = [];
      log(s, 'fleet', `${u.name} rides with ${t.name}. Brigands who fall on the train will meet the company.`, 'info', u.at!);
      return s;
    }
    case 'BORROW':
      h.cash += action.amount;
      h.debt += action.amount;
      return s;
    case 'REPAY': {
      const amt = Math.min(action.amount, h.debt);
      h.cash -= amt;
      h.debt -= amt;
      if (h.debt < 0.01) h.debt = 0;
      return s;
    }
    case 'LEND': {
      const power = s.cities[action.city].power;
      const rate = atWar(s, power) ? 0.18 : 0.08;
      spend(s, 'player', action.amount, 'loans');
      s.loans.push({ id: newId(s, 'l'), power, city: action.city, amount: action.amount, rate, due: s.day + 365 });
      adjustFavour(s, power, 8);
      log(s, 'debt', `You lend ${action.amount} ducats to the prince at ${cityName(action.city)}, at ${Math.round(rate * 100)}% for a year.`, 'info', action.city);
      return s;
    }
  }
  return state;
}

