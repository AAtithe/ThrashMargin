/**
 * The rival houses. Each thinks once a week: plans trade routes for idle ships and trains, buys
 * more of them as it grows, builds agencies, workshops and banks, hires a company and chases
 * condotte, and (the hostile ones) moves against the player now and then.
 */
import { CITIES, CITY, DIFFICULTY, GOOD_IDS, TROOP, UNIT, WORKSHOP, yearOf, BUILDING } from './content';
import { contractRefusal, takeContract } from './contracts';
import { distancesFrom } from './map';
import { priceAt } from './market';
import { orderMove } from './tick';
import { sellFrom } from './trade';
import { temperDef } from './variety';
import { presetOf, systemOpen } from './modes';
import type { AiHouseId, CityId, GameState, GoodId, HouseId, RouteStop, TroopKind, Unit } from './types';
import { enterHouse, leaveHouse } from './seat';
import {
  adjustFavour, adjustStanding, building, cityName, log, makeUnit, nameFor, netWorth, personHouses, roll, rollInt, spend, strength,
} from './world';

export const AI_HOUSES: Exclude<HouseId, 'player'>[] = ['stpol', 'doria', 'vatachino', 'medici'];

/** Puts `next` in the place of `s`, the object the day is being run on. */
function replaceState(s: GameState, next: GameState): void {
  for (const k of Object.keys(s)) if (!(k in next)) delete (s as unknown as Record<string, unknown>)[k];
  Object.assign(s, next);
}

export function thinkHouses(s: GameState): void {
  for (const id of AI_HOUSES) {
    // Online: a house a person plays (or one ruined) is nobody's to think for.
    if (s.people?.includes(id) || s.ruined?.includes(id)) continue;
    const h = s.houses[id];
    if (s.day >= h.nextThink) {
      h.nextThink = s.day + 7;
      think(s, id);
    }
    if (s.day >= h.nextScheme) {
      // Online: the scheme is against one of the people, drawn by the dice (only online, so a game
      // without people draws exactly as before), and run in that person's view so it reads their
      // relations and strikes their house, never the player's records.
      const targets = s.people?.length ? personHouses(s).filter(p => !s.ruined?.includes(p as AiHouseId)) : null;
      const target = targets ? targets[Math.min(targets.length - 1, Math.floor(roll(s) * targets.length))] : 'player';
      if (target === 'player') scheme(s, id);
      else {
        const v = enterHouse(s, target as AiHouseId);
        const told = v.chronicle.length;
        scheme(v, id);
        replaceState(s, leaveHouse(s, target as AiHouseId, v, told));
      }
    }
  }
}

function think(s: GameState, id: Exclude<HouseId, 'player'>): void {
  const h = s.houses[id];
  // The house's temperament (variety only): every factor is exactly 1 and every addition 0 without it.
  const tm = temperDef(s, id);
  const mine = s.units.filter(u => u.owner === id);
  const traders = mine.filter(u => u.kind === 'mule' || u.kind === 'cog' || u.kind === 'galley');

  // Now and then a route is dropped so the unit re-plans against today's prices.
  if (traders.length && roll(s) < 0.25) {
    const u = traders[Math.floor(roll(s) * traders.length)];
    u.route = null;
  }
  for (const u of traders) {
    if (u.route || !u.at || u.to || u.path.length) continue;
    planRoute(s, u);
  }

  // A great house spends as it earns: palaces, dowries, gifts to princes. About 6% of its worth a
  // year, which keeps the rivals in reach of a player who builds well.
  const worth = netWorth(s, id);
  const extra = presetOf(s).household;
  if (worth > 20000) spend(s, id, worth * (extra ? 0.06 + extra : 0.06) * 7 / 365, 'household');

  // Sell what the workshops made.
  for (const w of s.warehouses) {
    if (w.owner !== id) continue;
    for (const g of GOOD_IDS) if ((w.goods[g] ?? 0) > 0) sellFrom(s, id, w.city, g, w.goods[g]!, w.goods);
  }

  const year = yearOf(s.day);
  const home = homeOf(id);
  const scale = DIFFICULTY[s.difficulty].rivalCash;
  const maxTraders = Math.round((3 + (year - 1460) * 0.4) * scale * tm.traders);
  if (traders.length < maxTraders) {
    const port = CITY[home].port;
    const kind: Unit['kind'] = port ? (h.cash > 9000 && roll(s) < 0.4 ? 'galley' : 'cog') : 'mule';
    const cost = UNIT[kind].cost;
    if (h.cash > cost + 1200) {
      spend(s, id, cost, 'fleet');
      const u = makeUnit(s, id, kind, home, nameFor(s, id, kind));
      planRoute(s, u);
    } else if (!port && h.cash > UNIT.mule.cost + 600) {
      spend(s, id, UNIT.mule.cost, 'fleet');
      const u = makeUnit(s, id, 'mule', home, nameFor(s, id, 'mule'));
      planRoute(s, u);
    }
  }

  // Build: agencies where the routes call, then a workshop or a bank.
  const agencies = s.buildings.filter(b => b.owner === id && b.kind === 'agency').length;
  if (h.cash > 2200 && roll(s) < 0.5 && agencies < 4 + Math.floor((year - 1460) / 2) + tm.agencies) {
    const calls: Record<CityId, number> = {};
    for (const u of traders) for (const st of u.route?.stops ?? []) calls[st.city] = (calls[st.city] ?? 0) + 1;
    calls[home] = (calls[home] ?? 0) + 2;
    const want = Object.entries(calls).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([c]) => c);
    const city = want.find(c => !building(s, id, c, 'agency'));
    if (city) {
      spend(s, id, BUILDING.agency.cost[0], 'buildings');
      s.buildings.push({ owner: id, city, kind: 'agency', level: 1, disabledUntil: 0 });
    }
  }
  if (h.cash > 6000 && roll(s) < 0.35) {
    const options = s.buildings.filter(b => b.owner === id && b.kind === 'agency');
    for (const a of options) {
      const wk = CITY[a.city].workshop;
      if (!wk || WORKSHOP[wk].inputs.wool || building(s, id, a.city, 'workshop')) continue;
      if (WORKSHOP[wk].opensWith && !s.fired.includes(WORKSHOP[wk].opensWith!)) continue;
      spend(s, id, BUILDING.workshop.cost[0], 'buildings');
      s.buildings.push({ owner: id, city: a.city, kind: 'workshop', level: 1, disabledUntil: 0 });
      break;
    }
  }
  const bankAt = (id === 'medici' ? 7000 : 14000) * tm.bankAt;
  const banks = s.buildings.filter(b => b.owner === id && b.kind === 'bank').length;
  if (h.cash > bankAt && roll(s) < 0.3 && banks < (id === 'medici' ? 6 : 2) + tm.banks) {
    const a = s.buildings
      .filter(b => b.owner === id && b.kind === 'agency' && CITY[b.city].wealth >= 4 && !building(s, id, b.city, 'bank'))
      .sort((x, y) => CITY[y.city].wealth - CITY[x.city].wealth || (x.city < y.city ? -1 : 1))[0];
    if (a) {
      spend(s, id, BUILDING.bank.cost[0], 'buildings');
      s.buildings.push({ owner: id, city: a.city, kind: 'bank', level: 1, disabledUntil: 0 });
    } else {
      const b = s.buildings.find(x => x.owner === id && x.kind === 'bank' && x.level < 3);
      if (b && h.cash > BUILDING.bank.cost[b.level] + 4000) {
        spend(s, id, BUILDING.bank.cost[b.level], 'buildings');
        b.level += 1;
      }
    }
  }

  // Arms: the Medici lend to condottieri rather than hire them.
  if (id === 'medici' && tm.company <= 1) return;
  const companies = mine.filter(u => u.kind === 'company');
  if (!companies.length && year >= 1461 && h.cash > 3000) {
    const recruitAt = nearestRecruitCity(home);
    if (recruitAt) {
      const target = (60 + (year - 1460) * 9) * tm.company;
      const u = makeUnit(s, id, 'company', recruitAt, nameFor(s, id, 'company'));
      u.name = `${s.houses[id].name.split(' ')[0]}'s company`;
      hire(s, id, u, recruitAt, target);
    }
  }
  for (const u of companies) {
    if (u.task.kind === 'contract' || !u.at || u.to) continue;
    const offers = s.contracts
      .filter(c => c.status === 'open' && !contractRefusal(s, c, u))
      .sort((a, b) => b.pay - a.pay || (a.id < b.id ? -1 : 1));
    if (offers.length && roll(s) < 0.6 * tm.contract) {
      const c = offers[0];
      takeContract(s, c, u);
      if (u.at !== c.city) orderMove(s, u, c.city);
    } else if (h.cash < 900) {
      s.units = s.units.filter(x => x !== u);
    }
  }
}

function hire(s: GameState, id: HouseId, u: Unit, city: CityId, target: number): void {
  const kinds = CITY[city].recruits.filter(k => TROOP[k].from <= yearOf(s.day));
  if (!kinds.length) return;
  let guard = 0;
  while (strength(u) < target && guard++ < 400) {
    const k: TroopKind = kinds.includes('lance') && roll(s) < 0.45 ? 'lance' : kinds[Math.floor(roll(s) * kinds.length)];
    const cost = TROOP[k].cost;
    if (s.houses[id].cash < cost + 800) break;
    spend(s, id, cost, 'recruits');
    u.troops[k] += 1;
  }
}

function nearestRecruitCity(home: CityId): CityId | null {
  const d = distancesFrom('company', home);
  let best: CityId | null = null;
  for (const c of CITIES) {
    if (!c.recruits.includes('lance') || d[c.id] === undefined) continue;
    if (best === null || d[c.id] < d[best]) best = c.id;
  }
  return best;
}

export function homeOf(id: HouseId): CityId {
  return id === 'stpol' ? 'bruges' : id === 'doria' ? 'genoa' : id === 'vatachino' ? 'venice' : id === 'medici' ? 'florence' : 'bruges';
}

/**
 * Pick the most profitable round trip a unit can reach: buy at A, sell at B, and the best return
 * cargo from B to A. Profit per day of the whole loop, with a little noise so houses differ.
 */
export function planRoute(s: GameState, u: Unit, allowed?: (c: CityId) => boolean): boolean {
  if (!u.at) return false;
  const cap = UNIT[u.kind].capacity;
  const fromHere = distancesFrom(u.kind, u.at);
  let best: { a: CityId; b: CityId; g: GoodId; q: number; back: GoodId | null; bq: number; score: number } | null = null;
  const sizes = [cap, Math.round(cap * 0.6), Math.round(cap * 0.3)].filter(q => q > 0);
  /** The best trade of one good from x to y: averaged up the curve at each end, spread included. */
  const leg = (x: CityId, y: CityId, g: GoodId): { gain: number; q: number } => {
    const ex = s.cities[x].market[g];
    const ey = s.cities[y].market[g];
    if (!ex || !ey) return { gain: 0, q: 0 };
    let gain = 0;
    let bestQ = 0;
    for (const q of sizes) {
      if (q > ex.stock - 1) continue;
      const buy = priceAt(ex, ex.stock - q / 2) * 1.035;
      const sell = priceAt(ey, ey.stock + q / 2) * 0.965;
      const g2 = (sell - buy) * q;
      if (g2 > gain) { gain = g2; bestQ = q; }
    }
    return { gain, q: bestQ };
  };
  for (const a of CITIES) {
    const toA = fromHere[a.id];
    if (toA === undefined || toA > 45 || (allowed && !allowed(a.id))) continue;
    if (s.cities[a.id].plagueUntil > s.day) continue;
    const fromA = distancesFrom(u.kind, a.id);
    for (const b of CITIES) {
      if (b.id === a.id) continue;
      const ab = fromA[b.id];
      if (ab === undefined || ab > 60 || (allowed && !allowed(b.id))) continue;
      if (s.cities[b.id].plagueUntil > s.day) continue;
      let there: { g: GoodId; gain: number; q: number } | null = null;
      let back: { g: GoodId; gain: number; q: number } | null = null;
      for (const g of GOOD_IDS) {
        const t = leg(a.id, b.id, g);
        if (t.gain > 0 && (!there || t.gain > there.gain)) there = { g, ...t };
        const r = leg(b.id, a.id, g);
        if (r.gain > 0 && (!back || r.gain > back.gain)) back = { g, ...r };
      }
      if (!there) continue;
      // Costs of the loop: the unit's keep for the days it takes.
      const days = toA + ab * 2 + 2;
      const net = there.gain + (back?.gain ?? 0) - UNIT[u.kind].upkeep * days;
      const score = (net / days) * (0.9 + roll(s) * 0.2);
      if (!best || score > best.score) best = { a: a.id, b: b.id, g: there.g, q: there.q, back: back?.g ?? null, bq: back?.q ?? 0, score };
    }
  }
  if (!best || best.score < 1) return false;
  const ceiling = (x: CityId, g: GoodId) => {
    const e = s.cities[x].market[g]!;
    return Math.round(priceAt(e, e.stock) * 0.95 * 10) / 10;
  };
  const stopA: RouteStop = { city: best.a, buy: [{ good: best.g, qty: best.q, maxPrice: ceiling(best.b, best.g) }], sell: [], load: [], unload: [] };
  const stopB: RouteStop = { city: best.b, buy: [], sell: [{ good: best.g, minPrice: 0 }], load: [], unload: [] };
  if (best.back) {
    stopB.buy.push({ good: best.back, qty: best.bq, maxPrice: ceiling(best.a, best.back) });
    stopA.sell.push({ good: best.back, minPrice: 0 });
  }
  // Anything left aboard from an old route is sold at the first stop.
  for (const g of GOOD_IDS) if ((u.cargo[g] ?? 0) > 0 && g !== best.g && g !== best.back) stopA.sell.push({ good: g, minPrice: 0 });
  u.route = { stops: [stopA, stopB], next: 0 };
  return true;
}

/** A hostile house moves against the player. */
function scheme(s: GameState, id: Exclude<HouseId, 'player'>): void {
  const h = s.houses[id];
  const def = DIFFICULTY[s.difficulty];
  const tm = temperDef(s, id);
  const base = id === 'stpol' || id === 'doria' ? 'hostile' : id === 'vatachino' ? 'rival' : 'friendly';
  // A schemer acts a step more hostile than its standing temper.
  const temper = !tm.sharper ? base : base === 'friendly' ? 'rival' : 'hostile';
  const gap = temper === 'hostile' ? rollInt(s, 70, 130) : rollInt(s, 140, 240);
  h.nextScheme = s.day + Math.round(gap * def.scheme * tm.scheme);
  if (temper === 'friendly' || h.regard > 60 || s.day < 120) return;
  // Story: no scheming until the house has agents of its own to answer with.
  if (!systemOpen(s, 'agents')) return;

  const named = h.watchedUntil > s.day || roll(s) < 0.4;
  const by = named ? h.name : 'someone';
  const foiledBySpy = h.watchedUntil > s.day && roll(s) < 0.4;
  const player = s.houses.player;
  const r = roll(s);

  if (r < 0.4) {
    const targets = s.buildings.filter(b => b.owner === 'player' && b.disabledUntil <= s.day && b.kind !== 'barracks');
    if (!targets.length) return;
    const b = targets[Math.floor(roll(s) * targets.length)];
    const guarded = s.units.some(u => u.owner === 'player' && u.kind === 'agent' && u.task.kind === 'mission' && u.task.mission === 'guard' && u.at === b.city);
    if (guarded || foiledBySpy) {
      player.stats.schemesFoiled += 1;
      log(s, 'rival', `Your people at ${cityName(b.city)} caught a man of ${h.name} with oil and a tinderbox by your ${b.kind}.`, 'good', b.city);
      h.regard = Math.max(0, h.regard - 3);
      return;
    }
    b.disabledUntil = s.day + 45;
    log(s, 'rival', `Fire in your ${b.kind} at ${cityName(b.city)}. It will be idle six weeks. ${named ? `The trail leads to ${h.name}.` : 'Nobody saw anything.'}`, 'bad', b.city);
  } else if (r < 0.65) {
    const moving = s.units.filter(u => u.owner === 'player' && u.to && u.from && (u.kind === 'cog' || u.kind === 'galley' || u.kind === 'mule'));
    if (!moving.length) return;
    const u = moving[Math.floor(roll(s) * moving.length)];
    if (foiledBySpy) {
      player.stats.schemesFoiled += 1;
      log(s, 'rival', `Your spy in ${h.name}'s house warned you: they paid ${u.kind === 'mule' ? 'brigands' : 'corsairs'} to look for ${u.name}. The master took another way.`, 'good');
      return;
    }
    const k = [u.from!, u.to!].sort().join('|');
    s.routeDanger[k] = { add: 0.12, until: s.day + 12 };
    log(s, 'rival', `Word in the taverns: ${by} has paid to have ${u.name} waylaid between ${cityName(u.from!)} and ${cityName(u.to!)}.`, 'warn', u.from!);
  } else if (r < 0.85) {
    const stops = s.units.filter(u => u.owner === 'player' && u.route).flatMap(u => u.route!.stops.filter(st => st.sell.length));
    if (!stops.length) return;
    const st = stops[Math.floor(roll(s) * stops.length)];
    const g = st.sell[0].good;
    const e = s.cities[st.city].market[g];
    if (!e) return;
    if (foiledBySpy) {
      player.stats.schemesFoiled += 1;
      log(s, 'rival', `Your spy reports ${h.name} meant to dump ${g} at ${cityName(st.city)} to spoil your price. They thought better of it when they knew you knew.`, 'good', st.city);
      return;
    }
    e.stock += e.eq * 1.5;
    log(s, 'rival', `${named ? h.name : 'A rival house'} has dumped ${g} at ${cityName(st.city)} below cost. Your route will sell low there for a while.`, 'warn', st.city);
  } else {
    const powers = [...new Set(s.buildings.filter(b => b.owner === 'player').map(b => s.cities[b.city].power))];
    if (!powers.length) return;
    const p = powers[Math.floor(roll(s) * powers.length)];
    const guarded = s.units.some(u => u.owner === 'player' && u.kind === 'agent' && u.task.kind === 'mission' && u.task.mission === 'guard' && u.at && s.cities[u.at].power === p);
    if (guarded || foiledBySpy) {
      player.stats.schemesFoiled += 1;
      log(s, 'rival', `Your agent answered ${h.name}'s slanders at court before they took root.`, 'good');
      return;
    }
    adjustFavour(s, p, -8);
    adjustStanding(s, 'player', -2);
    log(s, 'rival', `Slanders about your house are going round the court. ${named ? `They started with ${h.name}.` : ''}`, 'warn');
  }
}

/** For the rivals panel: a house's ships, trains, companies and buildings. */
export function houseSummary(s: GameState, id: HouseId) {
  const units = s.units.filter(u => u.owner === id);
  return {
    traders: units.filter(u => u.kind === 'mule' || u.kind === 'cog' || u.kind === 'galley').length,
    companies: units.filter(u => u.kind === 'company').length,
    agents: units.filter(u => u.kind === 'agent').length,
    buildings: s.buildings.filter(b => b.owner === id),
    stores: s.warehouses.filter(w => w.owner === id),
  };
}

