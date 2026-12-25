/** A new dale, and the check a loaded one must pass. */
import { distance, within } from './lattice';
import { mapFor } from './maps';
import { occupied, network, findRoad } from './route';
import { siteProblem } from './build';
import { place, layRoad } from './orders';
import { settle } from './tick';
import { DIFFICULTY, GOODS, MAP_DIMS, PRESETS } from './rules';
import { seedFromString } from './rng';
import type { BookLine, Difficulty, GameState, Good, Kind, MapSize, Mode, Setup } from './types';

/** Settings read key by key, so nothing unrecognised in a request reaches the game. */
export function setupFrom(raw: unknown): Setup {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<Record<keyof Setup, unknown>>) : {};
  const mode: Mode = r.mode === 'plain' ? 'plain' : 'story';
  const base = PRESETS[mode].setup;
  const pick = <T extends string>(v: unknown, from: readonly T[], or: T): T => (typeof v === 'string' && (from as readonly string[]).includes(v) ? (v as T) : or);
  return {
    mode,
    size: pick(r.size, Object.keys(MAP_DIMS) as MapSize[], base.size),
    difficulty: pick(r.difficulty, Object.keys(DIFFICULTY) as Difficulty[], base.difficulty),
    // The story is the story: the pestilence comes. Plain play never has it.
    pestilence: mode === 'story',
    weather: typeof r.weather === 'boolean' ? r.weather : base.weather,
  };
}

export interface NewGameOptions {
  setup?: unknown;
  seed?: string;
  createdAt: number;
}

export const STORY_SEED = 'austhwaite';

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const setup = setupFrom(opts.setup);
  const seed = (opts.seed ?? '').trim().slice(0, 64) || (setup.mode === 'story' ? STORY_SEED : id);
  const m = mapFor(seed, setup.size);
  const start = DIFFICULTY[setup.difficulty].start;
  const book = {} as Record<Good, BookLine>;
  for (const g of GOODS) book[g] = { open: start[g] ?? 0, made: 0, used: 0 };
  const s: GameState = {
    schema: 1, id, name, createdAt: opts.createdAt, seed, setup, mapSum: m.sum,
    tick: 0, rng: seedFromString(`${seed}/dice`), nextId: 1, status: 'active', result: null,
    trees: m.trees, saplings: [], rocks: m.rocks.map(r => [r[0], r[1]]),
    flags: [], roads: [], buildings: [], walkers: [], book, harvest: 4,
    news: [{ tick: 0, text: 'You have married Constance of Austhwaite. The hall, a farm and six households are yours.', tone: 'plain' }],
    chapter: { stage: 'before', choice: null, dead: 0, peak: 0, met: [] },
    orders: 0,
  };
  // The hamlet as the marriage found it: raised by the player's own rules, then finished at once.
  const raise = (kind: Kind, node: number) => {
    const b = place(s, m, kind, node);
    b.up = true;
    return b;
  };
  const hall = raise('hall', m.hall);
  for (const g of GOODS) hall.stock[g] = start[g] ?? 0;
  const join = (flag: number) => {
    const reached = network(s).to(hall.flag);
    if (reached.has(flag)) return;
    const o = occupied(s);
    const from = s.flags.find(f => f.id === flag)!.node;
    const path = findRoad(m, o, from, n => {
      const f = o.flag.get(n);
      const r = o.road.get(n);
      return f ? reached.has(f.id) : !!r && reached.has(r.a);
    });
    if (path) layRoad(s, m, path);
  };
  const find = (kind: Kind, from: number, to: number) => {
    const o = occupied(s);
    return within(m, m.hall, to).find(n => distance(m, n, m.hall) >= from && siteProblem(m, o, s, kind, n) === null) ?? -1;
  };
  const farmAt = find('farm', 4, 14);
  if (farmAt >= 0) {
    const farm = raise('farm', farmAt);
    farm.staff = 2;
    farm.due = 1;
    join(farm.flag);
  }
  for (let i = 0; i < 6; i++) {
    const n = find('cottage', 3, 14);
    if (n < 0) break;
    const c = raise('cottage', n);
    settle(s, c, i % 2 ? 3 : 2);
    join(c.flag);
  }
  s.news.push({ tick: 0, text: setup.pestilence ? 'Bread for a year is in store. The oats will want a mill and an oven before it is gone.' : 'The dale is yours to build as you like.', tone: 'plain' });
  s.orders = 0;
  return s;
}

/** Whether a stored object is a game this build can play: right shape, and the ground it was made on. */
export function isCurrentShape(raw: unknown): raw is GameState {
  const s = raw as Partial<GameState> | null;
  if (!s || typeof s !== 'object' || s.schema !== 1 || typeof s.tick !== 'number' || typeof s.seed !== 'string' || !s.setup || !s.book || !s.chapter) return false;
  if (![s.flags, s.roads, s.buildings, s.walkers, s.saplings, s.rocks, s.news].every(Array.isArray) || typeof s.trees !== 'string') return false;
  if (!(s.setup.size in MAP_DIMS) || !(s.setup.difficulty in DIFFICULTY)) return false;
  const m = mapFor(s.seed, s.setup.size);
  return m.sum === s.mapSum && s.trees.length === m.w * m.h;
}

export const migrateState = (raw: unknown): GameState => raw as GameState;
