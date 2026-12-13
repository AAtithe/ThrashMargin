/**
 * Variety: an optional rule (`options.variety`, off in every difficulty preset). With it on, a second
 * stream of events is drawn from a seeded pool on top of the historic ones and the ordinary chance
 * events, and each rival house is given a temperament from the seed that shifts what it spends on and
 * how often it schemes (read by ai.ts).
 *
 * Everything here is a no-op when `s.variety` is absent, and draws no dice, so a faithful game
 * replays exactly as it did before variety existed (scripts/drive.ts checks this against a recorded
 * hash).
 */
import { CITIES, CITY, GOOD, POWER_NAMES, ROUTES, formatDate } from './content';
import { activeWars } from './history';
import { edgesFrom, routeKey } from './map';
import type { AiHouseId, CityId, GameState, GoodId, HouseId, Temperament, VarietyState } from './types';
import { adjustFavour, book, cityName, log, pick, roll, rollInt } from './world';

export const TEMPERAMENTS: Temperament[] = ['merchant', 'banker', 'condottiere', 'schemer'];

export interface TemperDef {
  name: string;
  blurb: string;
  /** Multiplies the number of ships and trains the house keeps. */
  traders: number;
  /** Added to the cap on agencies. */
  agencies: number;
  /** Multiplies the cash a house waits for before it builds a bank. */
  bankAt: number;
  /** Added to the cap on banks. */
  banks: number;
  /** Multiplies the strength of the company it raises; above 1 even the Medici hire one. */
  company: number;
  /** Multiplies the chance it takes an offered condotta in a week. */
  contract: number;
  /** Multiplies the days between its schemes (below 1 is more often). */
  scheme: number;
  /** Schemes as if a step more hostile than its standing temper. */
  sharper: boolean;
}

/** Temperaments' effects. NEUTRAL (every factor exactly 1, every addition 0) is the faithful game. */
export const NEUTRAL: TemperDef = {
  name: 'Steady', blurb: '', traders: 1, agencies: 0, bankAt: 1, banks: 0, company: 1, contract: 1, scheme: 1, sharper: false,
};

export const TEMPER: Record<Temperament, TemperDef> = {
  merchant: {
    name: 'Merchant', blurb: 'Lives by the bale: more ships and trains, more agencies, slow to bank.',
    traders: 1.35, agencies: 2, bankAt: 1.4, banks: 0, company: 0.8, contract: 0.8, scheme: 1.2, sharper: false,
  },
  banker: {
    name: 'Banker', blurb: 'Lives by the ledger: banks early and often, fewer ships.',
    traders: 0.85, agencies: 0, bankAt: 0.6, banks: 2, company: 0.8, contract: 0.9, scheme: 1.1, sharper: false,
  },
  condottiere: {
    name: 'Condottiere', blurb: 'Lives by the sword: a bigger company, and every condotta it can get.',
    traders: 0.9, agencies: 0, bankAt: 1.2, banks: 0, company: 1.5, contract: 1.45, scheme: 1, sharper: false,
  },
  schemer: {
    name: 'Schemer', blurb: 'Lives by the knife: moves against you far more often.',
    traders: 1, agencies: 0, bankAt: 1, banks: 0, company: 1, contract: 1, scheme: 0.55, sharper: true,
  },
};

/** A rival's temperament, or null in a faithful game. */
export function temperamentOf(s: GameState, id: HouseId): Temperament | null {
  if (id === 'player' || !s.variety) return null;
  return s.variety.temper[id];
}

/** The effects ai.ts applies for a house: NEUTRAL when variety is off. */
export function temperDef(s: GameState, id: HouseId): TemperDef {
  const t = temperamentOf(s, id);
  return t ? TEMPER[t] : NEUTRAL;
}

/** Set up variety for a new game (only when the option is on). Draws temperaments from the seed. */
export function initVariety(s: GameState): void {
  const temper = {} as Record<AiHouseId, Temperament>;
  for (const id of ['stpol', 'doria', 'vatachino', 'medici'] as AiHouseId[]) temper[id] = pick(s, TEMPERAMENTS);
  const v: VarietyState = { nextEvent: rollInt(s, 30, 70), temper, closed: {}, bans: [], fired: 0 };
  s.variety = v;
}

/** True when a guild ban stops anyone selling this good here today. */
export function saleBanned(s: GameState, city: CityId, good: GoodId): boolean {
  const v = s.variety;
  if (!v || !v.bans.length) return false;
  return v.bans.some(b => b.city === city && b.good === good && b.until > s.day);
}

export function banUntil(s: GameState, city: CityId, good: GoodId): number | null {
  const b = s.variety?.bans.find(x => x.city === city && x.good === good && x.until > s.day);
  return b ? b.until : null;
}

/** Roads closed by war today, as route keys with the day they open. */
export function closedRoads(s: GameState): { key: string; a: CityId; b: CityId; until: number }[] {
  const v = s.variety;
  if (!v) return [];
  return Object.entries(v.closed)
    .filter(([, until]) => until > s.day)
    .map(([key, until]) => {
      const [a, b] = key.split('|');
      return { key, a, b, until };
    });
}

function priceMod(s: GameState, city: CityId, good: GoodId, mod: number, days: number): void {
  const e = s.cities[city]?.market[good];
  if (!e) return;
  e.mod = Math.max(e.mod === 1 || e.modUntil <= s.day ? 0 : e.mod, mod);
  e.modUntil = Math.max(e.modUntil, s.day + days);
}

type EventFn = (s: GameState, v: VarietyState) => boolean;

/** Plague moves along the roads: a city and up to two of its neighbours shut. */
const plagueWave: EventFn = s => {
  const start = pick(s, CITIES).id;
  if (s.cities[start].plagueUntil > s.day) return false;
  const near = edgesFrom(start).map(e => e.to).filter((c, i, a) => a.indexOf(c) === i && s.cities[c].plagueUntil <= s.day);
  const hit = [start];
  for (let i = 0; i < 2 && near.length; i++) {
    const c = near.splice(Math.floor(roll(s) * near.length), 1)[0];
    hit.push(c);
  }
  const days = rollInt(s, 35, 65);
  for (const c of hit) s.cities[c].plagueUntil = s.day + days - (c === start ? 0 : rollInt(s, 0, 15));
  log(s, 'plague', `A plague wave out of ${cityName(start)}: ${hit.map(cityName).join(', ')} shut their markets and gates for weeks.`, 'bad', start, true);
  return true;
};

/** A war closes a road: near a war if one is being fought, else a pass in the mountains. */
const roadClosed: EventFn = (s, v) => {
  const theatre = new Set(activeWars(s).flatMap(w => w.theatre));
  const land = ROUTES.filter(r => r.kind === 'land' && !(v.closed[routeKey(r.a, r.b)] > s.day));
  const nearWar = land.filter(r => theatre.has(r.a) || theatre.has(r.b));
  const pool = nearWar.length ? nearWar : land;
  if (!pool.length) return false;
  const r = pick(s, pool);
  const days = rollInt(s, 25, 55);
  v.closed[routeKey(r.a, r.b)] = s.day + days;
  const why = nearWar.length ? 'Soldiers hold the road' : 'Mercenaries out of pay hold the pass';
  log(s, 'war', `${why} between ${cityName(r.a)} and ${cityName(r.b)}: it is closed to all traffic until ${formatDate(s.day + days)}.`, 'warn', r.a, true);
  return true;
};

/** A prince repudiates a loan: yours if you have one out, or the Medici bank's. */
const royalDefault: EventFn = s => {
  const powers = [...new Set(s.loans.map(l => l.power))].sort();
  if (powers.length) {
    const p = pick(s, powers);
    const lost = s.loans.filter(l => l.power === p).reduce((n, l) => n + l.amount, 0);
    s.loans = s.loans.filter(l => l.power !== p);
    adjustFavour(s, p, 5);
    log(s, 'debt', `${POWER_NAMES[p] ?? p} repudiates the crown's debts. The ${Math.round(lost)} ducats you lent are gone; the prince is a little ashamed.`, 'bad', undefined, true);
    return true;
  }
  const m = s.houses.medici;
  const loss = Math.round(Math.max(0, m.cash) * 0.12);
  m.cash -= loss;
  book(s, 'medici', 'loans', -loss);
  const p = pick(s, ['england', 'france', 'burgundy', 'castile', 'naples']);
  log(s, 'debt', `${POWER_NAMES[p] ?? p} will not repay the Medici bank. Portinari is said to have lost ${loss} ducats.`, 'info', undefined, true);
  return true;
};

/** A failed harvest: one staple dear everywhere for a season. */
const harvestFailure: EventFn = s => {
  const g: GoodId = pick(s, ['wine', 'wool', 'wine', 'wool', 'salt', 'stockfish'] as GoodId[]);
  const days = rollInt(s, 90, 160);
  for (const c of CITIES) if (c.market[g]) priceMod(s, c.id, g, 1.5, days);
  log(s, 'event', `The harvest has failed. ${GOOD[g].name} is dear in every market until ${formatDate(s.day + days)}.`, 'warn', undefined, true);
  return true;
};

/** A great fair: everything sells high in one rich city for a month or so. */
const greatFair: EventFn = s => {
  const rich = CITIES.filter(c => c.wealth >= 4 && s.cities[c.id].plagueUntil <= s.day);
  if (!rich.length) return false;
  const c = pick(s, rich);
  const days = rollInt(s, 30, 45);
  for (const g of Object.keys(c.market) as GoodId[]) priceMod(s, c.id, g, 1.25, days);
  log(s, 'trade', `The great fair of ${c.name} opens: every good sells a quarter dearer there until ${formatDate(s.day + days)}.`, 'good', c.id, true);
  return true;
};

/** Piracy on one sea lane, bad enough to turn a convoy back. */
const piracySurge: EventFn = s => {
  const sea = ROUTES.filter(r => r.kind === 'sea');
  const r = pick(s, sea);
  const k = routeKey(r.a, r.b);
  const days = rollInt(s, 40, 80);
  const cur = s.routeDanger[k];
  s.routeDanger[k] = { add: Math.max(0.05, cur && cur.until > s.day ? cur.add : 0), until: Math.max(s.day + days, cur?.until ?? 0) };
  log(s, 'raid', `A pirate fleet sits on the lane between ${cityName(r.a)} and ${cityName(r.b)}. Sail it guarded or not at all.`, 'warn', r.a, true);
  return true;
};

/** The miners down tools: alum or gold scarce at source. */
const mineStrike: EventFn = s => {
  const g: GoodId = roll(s) < 0.6 ? 'alum' : 'gold';
  const sources = CITIES.filter(c => c.market[g]?.[1] === 'p' && !(g === 'alum' && c.id === 'tolfa' && !s.fired.includes('tolfa_alum')));
  if (!sources.length) return false;
  const c = pick(s, sources);
  const e = s.cities[c.id].market[g];
  if (!e) return false;
  const days = rollInt(s, 45, 90);
  e.stock = Math.min(e.stock, e.eq * 0.3);
  priceMod(s, c.id, g, 1.6, days);
  log(s, 'revolt', `The ${g === 'alum' ? 'alum diggers' : 'gold washers'} of ${c.name} have downed tools. ${GOOD[g].name} is scarce and dear there.`, 'warn', c.id, true);
  return true;
};

/** A guild bans foreign sales of its own trade's good. */
const guildBan: EventFn = (s, v) => {
  const options: [CityId, GoodId][] = [];
  for (const c of CITIES) {
    for (const [g, [, role]] of Object.entries(c.market) as [GoodId, [number, string]][]) {
      if (role === 'p' && !v.bans.some(b => b.city === c.id && b.good === g && b.until > s.day)) options.push([c.id, g]);
    }
  }
  if (!options.length) return false;
  const [city, g] = pick(s, options);
  const days = rollInt(s, 60, 120);
  v.bans = v.bans.filter(b => b.until > s.day);
  v.bans.push({ city, good: g, until: s.day + days });
  log(s, 'trade', `The guild of ${CITY[city].name} has the council ban outsiders selling ${GOOD[g].name.toLowerCase()} there until ${formatDate(s.day + days)}.`, 'warn', city, true);
  return true;
};

const POOL: [number, EventFn][] = [
  [14, plagueWave],
  [14, roadClosed],
  [8, royalDefault],
  [14, harvestFailure],
  [16, greatFair],
  [14, piracySurge],
  [10, mineStrike],
  [10, guildBan],
];
const POOL_TOTAL = POOL.reduce((n, [w]) => n + w, 0);

/** The daily hook (tick.ts). Does nothing in a faithful game. */
export function runVariety(s: GameState): void {
  const v = s.variety;
  if (!v) return;
  for (const k in v.closed) if (v.closed[k] <= s.day) delete v.closed[k];
  if (v.bans.length && v.bans.some(b => b.until <= s.day)) v.bans = v.bans.filter(b => b.until > s.day);
  if (s.day < v.nextEvent) return;
  v.nextEvent = s.day + rollInt(s, 25, 60);
  let r = roll(s) * POOL_TOTAL;
  for (const [w, fn] of POOL) {
    r -= w;
    if (r < 0) {
      if (fn(s, v)) v.fired += 1;
      return;
    }
  }
}

/** For the rivals panel: each house's temperament, or none in a faithful game. */
export function temperaments(s: GameState): { id: AiHouseId; temperament: Temperament; name: string; blurb: string }[] {
  const v = s.variety;
  if (!v) return [];
  return (Object.keys(v.temper) as AiHouseId[]).map(id => ({ id, temperament: v.temper[id], name: TEMPER[v.temper[id]].name, blurb: TEMPER[v.temper[id]].blurb }));
}
