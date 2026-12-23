import { CITIES, DIFFICULTY, HOUSES } from './content';
import { newEntry } from './market';
import { seedFromString } from './rng';
import type { AiHouseId, CityState, Difficulty, FreeGoal, GameMode, GameState, HouseId, HouseState, GoodId } from './types';
import { MODES, MODE_PRESETS, chapterText, cleanGoal, freeIntro, openSystems, systemsDueAt } from './modes';
import { makeUnit } from './world';
import { AI_HOUSES, planRoute } from './ai';
import { emptyLedger, snapshot } from './ledger';
import { initVariety } from './variety';
import { armCompany } from './armies';
import type { Chronicle } from './types';

function stats(): HouseState['stats'] {
  return {
    sold: {}, soldIn: {}, tradeProfit: 0, contractsDone: 0, contractsFailed: 0, missionsDone: 0,
    schemesFoiled: 0, sabotaged: 0, battlesWon: 0, loansRepaid: 0, visited: [], servedIn: [], produced: {},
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
  /**
   * Variety (variety.ts). Left out, the mode's preset (MODE_PRESETS): off in classic and story, on in
   * free play.
   */
  variety?: boolean;
  /** The way to play (modes.ts). Left out, classic: the game as it was before modes. */
  mode?: GameMode;
  /** Free play's goal; ignored in the other modes. Left out in free play, the preset's (richest). */
  goal?: FreeGoal | null;
  /**
   * Online (online.ts): the rival houses people play. Free play only; each a rival house, at most once.
   * Left out: every rival is the computer's, and the game is exactly as it was.
   */
  people?: AiHouseId[];
}

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const difficulty: Difficulty = opts.difficulty ?? 'factor';
  const d = DIFFICULTY[difficulty];
  const mode: GameMode = opts.mode && MODES.includes(opts.mode) ? opts.mode : 'classic';
  const preset = MODE_PRESETS[mode];
  // Classic's default is the difficulty's own (off in every one), so a classic game is as it was.
  const variety = opts.variety ?? (mode === 'classic' ? d.variety : preset.variety);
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
    options: { variety, mode, goal: cleanGoal(mode, opts.goal) },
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
    ledger: emptyLedger(0),
  };

  // The Charetty house in 1460: an agency over the dyeworks yard in Bruges, one mule train, and
  // Astorre's company in winter quarters, small and owed money. In Story the company is away south
  // until companies open in the third chapter (modes.ts openSystems brings it back).
  s.buildings.push({ owner: 'player', city: 'bruges', kind: 'agency', level: 1, disabledUntil: 0 });
  s.buildings.push({ owner: 'player', city: 'bruges', kind: 'workshop', level: 1, disabledUntil: 0 });
  s.warehouses.push({ owner: 'player', city: 'bruges', goods: { wool: 30, alum: 15, dyes: 15, cloth: 12 } });
  makeUnit(s, 'player', 'mule', 'bruges', 'The Bruges road');
  if (preset.startCompany) {
    const company = makeUnit(s, 'player', 'company', 'bruges', 'Astorre\'s company');
    company.troops = { lance: 8, crossbow: 20, handgun: 0, gun: 0 };
    company.veterancy = 0.3;
    // Armies: Astorre leads it (no dice drawn: a classic game's are untouched, and armies are off there).
    if (preset.armies) armCompany(s, company);
  }
  houses.player.stats.visited.push('bruges');
  if (preset.startCompany) {
    // Astorre's winter quarters: the Duke will pay for the company to sit in Bruges till spring.
    s.contracts.push({
      id: 'c0', warId: null, employer: 'burgundy', enemy: null, city: 'bruges', kind: 'garrison',
      title: 'Winter quarters for Burgundy at Bruges', minStrength: 50, pay: 15, bonus: 450, needed: 100, progress: 0,
      expires: 60, arriveBy: 60, holder: null, unitId: null, status: 'open',
    });
  }

  // Each rival starts with an agency at home and a ship or a train already working.
  for (const h of HOUSES) {
    s.buildings.push({ owner: h.id, city: h.home, kind: 'agency', level: 1, disabledUntil: 0 });
    const port = CITIES.find(c => c.id === h.home)!.port;
    const u = makeUnit(s, h.id, port ? 'cog' : 'mule', h.home, port ? 'Saint Nicholas' : 'The Florentine train');
    planRoute(s, u);
    const u2 = makeUnit(s, h.id, 'mule', h.home, 'The road train');
    planRoute(s, u2);
  }

  const first = chapterText(s, 0);
  const intro: Chronicle = {
    day: 0, tone: 'story', kind: 'chapter',
    text: mode === 'free' ? freeIntro(s.options.goal) : `${first.title}. ${first.intro}`,
  };
  s.chronicle.push(intro);
  s.ledger.highlights.push({ ...intro });
  // Story: the first chapter's systems are open from the start, and say so.
  if (preset.unlocks) openSystems(s, 0);
  // Variety draws its temperaments last, so a faithful game's dice are untouched.
  if (s.options.variety) initVariety(s);
  snapshot(s);
  // Online: people in rival seats, after everything else so the dice above are as in any free game.
  const people = mode === 'free' && Array.isArray(opts.people)
    ? AI_HOUSES.filter(h => opts.people!.includes(h))
    : [];
  if (people.length) {
    s.people = people;
    s.personal = {};
    // Each starts with the favour the player starts with, no loans, and its own relations.
    for (const h of people) {
      // Every other house regards them as it regards any newcomer (by its temper), and nobody is watched.
      const rel: Record<string, { regard: number; watchedUntil: number }> = {};
      for (const x of ['player', ...AI_HOUSES] as HouseId[]) if (x !== h) rel[x] = { regard: x === 'player' ? 50 : s.houses[x].regard, watchedUntil: 0 };
      s.personal[h] = { favour: { ...s.favour }, loans: [], rel, ledger: emptyLedger(s.day) };
      snapshot(s, h);
    }
  }
  return s;
}

/**
 * A new game with every setup option stated: the create call the lobby makes. Classic with
 * `variety: false` is the faithful game; `goal` is free play's (null in the other modes).
 */
export function newGame(
  id: string, name: string, opts: NewGameOptions & { variety: boolean; mode: GameMode; goal: FreeGoal | null },
): GameState {
  return createInitialState(id, name, opts);
}

export function isCurrentShape(s: unknown): s is GameState {
  const g = s as GameState | null;
  return !!g && typeof g === 'object' && g.version === 1 && typeof g.day === 'number' && !!g.cities && Array.isArray(g.units)
    && !!g.options && typeof g.options.variety === 'boolean' && MODES.includes(g.options.mode)
    && !!g.ledger && typeof g.ledger.series === 'string' && !!g.ledger.current && Array.isArray(g.chronicle);
}

/**
 * Upgrades older saves in place of the shape the reducer expects. Saves from before the ledger and
 * variety (no `options`, no `ledger`, chronicle entries without a `kind`) become faithful games
 * (variety off) with empty ledgers; their trading accounts start from the day they are loaded.
 * Anything that is not a version 1 game is returned as it came, for isCurrentShape to refuse.
 */
export function migrateState(s: unknown): unknown {
  const g = s as Partial<GameState> | null;
  if (!g || typeof g !== 'object' || g.version !== 1 || typeof g.day !== 'number') return s;
  const out = { ...g } as GameState;
  if (!out.options || typeof out.options.variety !== 'boolean') out.options = { variety: false, mode: 'classic', goal: null };
  // Saves from before modes are classic: the game they were.
  if (!MODES.includes(out.options.mode)) out.options = { ...out.options, mode: 'classic', goal: null };
  if (out.options.goal === undefined || (out.options.mode === 'free') !== !!out.options.goal) {
    out.options = { ...out.options, goal: cleanGoal(out.options.mode, out.options.goal) };
  }
  // Story's open systems, if a save lost them: what its chapter has opened.
  if (out.options.mode === 'story' && (!out.story || !Array.isArray(out.story.open)) && out.chapter && typeof out.chapter.index === 'number') {
    out.story = { open: systemsDueAt(out.chapter.won ? 7 : out.chapter.index) };
  }
  if (out.options.mode !== 'story') delete out.story;
  // Saves from before `servedIn`: rebuilt from the condotte still on the list.
  if (out.houses && typeof out.houses === 'object' && Array.isArray(out.contracts)) {
    const houses = out.houses as Record<string, HouseState>;
    const missing = Object.values(houses).some(h => h?.stats && !Array.isArray(h.stats.servedIn));
    if (missing) {
      out.houses = Object.fromEntries(Object.entries(houses).map(([id, h]) => {
        if (!h?.stats || Array.isArray(h.stats.servedIn)) return [id, h];
        const served = [...new Set(out.contracts.filter(c => c.holder === id && c.status === 'done').map(c => c.city))];
        return [id, { ...h, stats: { ...h.stats, servedIn: served } }];
      })) as GameState['houses'];
    }
  }
  if (!out.options.variety) delete out.variety;
  if (Array.isArray(out.chronicle) && out.chronicle.some(c => !c.kind)) {
    out.chronicle = out.chronicle.map(c => (c.kind ? c : { ...c, kind: 'event' }));
  }
  if (!out.ledger || typeof out.ledger !== 'object' || typeof out.ledger.series !== 'string') {
    out.ledger = emptyLedger(out.day);
    if (out.houses && out.chapter && Array.isArray(out.units) && Array.isArray(out.buildings) && Array.isArray(out.warehouses) && Array.isArray(out.loans)) {
      // The days earlier chapters were won are not known; the last one's is, if the game is won.
      if (out.chapter.won && typeof out.chapter.wonDay === 'number') out.ledger.chapters[out.ledger.chapters.length - 1] = out.chapter.wonDay;
      snapshot(out);
    }
  }
  return out;
}
