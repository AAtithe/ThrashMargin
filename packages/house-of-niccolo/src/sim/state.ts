import { CITIES, DIFFICULTY, HOUSES, CHAPTERS } from './content';
import { newEntry } from './market';
import { seedFromString } from './rng';
import type { CityState, Difficulty, GameState, HouseId, HouseState, GoodId } from './types';
import { makeUnit } from './world';
import { planRoute } from './ai';

function stats(): HouseState['stats'] {
  return {
    sold: {}, soldIn: {}, tradeProfit: 0, contractsDone: 0, contractsFailed: 0, missionsDone: 0,
    schemesFoiled: 0, sabotaged: 0, battlesWon: 0, loansRepaid: 0, visited: [], produced: {},
  };
}

function house(id: HouseId, name: string, cash: number, standing: number, regard: number, think: number, scheme: number): HouseState {
  return {
    id, name, cash, standing, regard, debt: 0, overLimitDays: 0, nextThink: think, nextScheme: scheme,
    watchedUntil: 0, stats: stats(), books: { year: 1460, current: {}, last: {} },
  };
}

export interface NewGameOptions {
  seed?: string;
  createdAt: number;
  difficulty?: Difficulty;
}

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const difficulty: Difficulty = opts.difficulty ?? 'factor';
  const d = DIFFICULTY[difficulty];
  const seedText = opts.seed && opts.seed.trim() ? opts.seed.trim() : `${id}:${opts.createdAt}`;
  const cities: Record<string, CityState> = {};
  for (const c of CITIES) {
    const market: CityState['market'] = {};
    for (const [g, [base, role]] of Object.entries(c.market) as [GoodId, [number, 'p' | 'c' | 't']][]) {
      market[g] = newEntry(base, role);
    }
    cities[c.id] = { id: c.id, power: c.power, market, plagueUntil: 0 };
  }
  // Tolfa's alum is not found until 1462.
  if (cities.tolfa.market.alum) {
    cities.tolfa.market.alum.eq = 20;
    cities.tolfa.market.alum.stock = 20;
  }

  const houses = {
    player: house('player', name, d.cash, 20, 100, 0, 0),
  } as Record<HouseId, HouseState>;
  HOUSES.forEach((h, i) => {
    const regard = h.temper === 'hostile' ? 20 : h.temper === 'rival' ? 40 : 70;
    houses[h.id] = house(h.id, h.name, Math.round(h.cash * d.rivalCash), 40, regard, 1 + i * 2, 260 + i * 70);
  });

  const s: GameState = {
    version: 1,
    id,
    name,
    rngSeed: seedFromString(seedText),
    createdAt: opts.createdAt,
    day: 0,
    status: 'active',
    endReason: null,
    difficulty,
    cities,
    routeDanger: {},
    houses,
    units: [],
    buildings: [],
    warehouses: [],
    wars: [],
    contracts: [],
    loans: [],
    favour: { burgundy: 10 },
    chapter: { index: 0, began: 0, contractsAtStart: 0, pendingCard: null, won: false, wonDay: null },
    chronicle: [],
    fired: [],
    nextId: 0,
    nextEvent: 25,
    nextContracts: 0,
  };

  // The Charetty house in 1460: an agency over the dyeworks yard in Bruges, one mule train, and
  // Astorre's company in winter quarters, small and owed money.
  s.buildings.push({ owner: 'player', city: 'bruges', kind: 'agency', level: 1, disabledUntil: 0 });
  s.buildings.push({ owner: 'player', city: 'bruges', kind: 'workshop', level: 1, disabledUntil: 0 });
  s.warehouses.push({ owner: 'player', city: 'bruges', goods: { wool: 30, alum: 15, dyes: 15, cloth: 12 } });
  makeUnit(s, 'player', 'mule', 'bruges', 'The Bruges road');
  const company = makeUnit(s, 'player', 'company', 'bruges', 'Astorre\'s company');
  company.troops = { lance: 8, crossbow: 20, handgun: 0, gun: 0 };
  company.veterancy = 0.3;
  houses.player.stats.visited.push('bruges');
  // Astorre's winter quarters: the Duke will pay for the company to sit in Bruges till spring.
  s.contracts.push({
    id: 'c0', warId: null, employer: 'burgundy', enemy: null, city: 'bruges', kind: 'garrison',
    title: 'Winter quarters for Burgundy at Bruges', minStrength: 50, pay: 15, bonus: 450, needed: 100, progress: 0,
    expires: 60, arriveBy: 60, holder: null, unitId: null, status: 'open',
  });

  // Each rival starts with an agency at home and a ship or a train already working.
  for (const h of HOUSES) {
    s.buildings.push({ owner: h.id, city: h.home, kind: 'agency', level: 1, disabledUntil: 0 });
    const port = CITIES.find(c => c.id === h.home)!.port;
    const u = makeUnit(s, h.id, port ? 'cog' : 'mule', h.home, port ? 'Saint Nicholas' : 'The Florentine train');
    planRoute(s, u);
    const u2 = makeUnit(s, h.id, 'mule', h.home, 'The road train');
    planRoute(s, u2);
  }

  s.chronicle.push({
    day: 0,
    tone: 'story',
    text: `${CHAPTERS[0].title}. ${CHAPTERS[0].intro}`,
  });
  return s;
}

export function isCurrentShape(s: unknown): s is GameState {
  const g = s as GameState | null;
  return !!g && typeof g === 'object' && g.version === 1 && typeof g.day === 'number' && !!g.cities && Array.isArray(g.units);
}

/** One version so far: the hook for later shapes. */
export function migrateState(s: unknown): unknown {
  return s;
}
