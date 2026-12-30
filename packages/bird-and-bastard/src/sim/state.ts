/** A new dale, and the check a loaded one must pass. */
import { awayShape, fieldShape, marchShape, rowsShape } from './abroad';
import { unpackState } from './pack';
import { distance, within } from './lattice';
import { mapOf } from './maps';
import { NEWEST, knownMaker } from './makers';
import { manorsOf } from './land';
import { landOf } from './growth';
import { HOUSES, MATCH_HOUSES, foundRealm } from './realm';
import { matchShape } from './rivalsseat';
import { wing } from './wings';
import { occupied, network, findRoad } from './route';
import { siteProblem } from './build';
import { place, layRoad } from './orders';
import { settle } from './tick';
import { openingSilver } from './manor';
import { money } from './money';
import { newGuard } from './warrules';
import { CHAPTERS, newSaga, openChapter } from './chapters';
import { CALLED } from './roadrules';
import { ASKS, PIEL, STORY, codaShape } from './pielbase';
import { LORDS } from './lords';
import { ASKED } from './asked';
import { newFamily } from './family';
import { DIFFICULTY, FIRST_GOODS, GOODS, MAP_DIMS, PRESETS, SEASON } from './rules';
import { seedFromString } from './rng';
import type { BookLine, Difficulty, GameState, Good, Kind, MapSize, Mode, Purse, Setup } from './types';

/** Settings read key by key, so nothing unrecognised in a request reaches the game. */
export function setupFrom(raw: unknown): Setup {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<Record<keyof Setup, unknown>>) : {};
  const mode: Mode = r.mode === 'plain' ? 'plain' : 'story';
  const base = PRESETS[mode].setup;
  const pick = <T extends string>(v: unknown, from: readonly T[], or: T): T => (typeof v === 'string' && (from as readonly string[]).includes(v) ? (v as T) : or);
  const setup: Setup = {
    mode,
    size: pick(r.size, Object.keys(MAP_DIMS) as MapSize[], base.size),
    difficulty: pick(r.difficulty, Object.keys(DIFFICULTY) as Difficulty[], base.difficulty),
    // The story is the story: the pestilence comes. Plain play never has it.
    pestilence: mode === 'story',
    weather: typeof r.weather === 'boolean' ? r.weather : base.weather,
    manor: mode === 'story' || (typeof r.manor === 'boolean' ? r.manor : base.manor),
    growth: mode === 'plain' && (typeof r.growth === 'boolean' ? r.growth : base.growth),
    neighbours: 0,
    conflict: false,
    chapters: false,
    family: mode === 'plain' && r.family === true && (r.manor === true || r.neighbours === 3),
    lords: false,
    open: false,
    rivals: 0,
  };
  // The seven chapters are played on their own ground, with their own neighbours, and turn the rest on as they come to it.
  if (mode === 'story' && r.chapters === true) return { ...setup, size: 'lakes', neighbours: 3, chapters: true, family: true, lords: true, open: r.open === true };
  // Neighbours need the ground of four houses, and everything a house can do; that ground is of no use without them.
  // Rivals is Four Houses with an end, and nothing else about it is to be chosen.
  if (mode === 'plain' && (r.rivals === 8 || r.rivals === 14 || r.rivals === 20)) return { ...setup, size: 'houses', weather: true, manor: true, growth: true, neighbours: 3, conflict: true, family: false, rivals: r.rivals };
  if (mode === 'plain' && r.neighbours === 3) return { ...setup, size: 'houses', manor: true, growth: true, neighbours: 3, conflict: typeof r.conflict === 'boolean' ? r.conflict : true };
  return setup.size === 'houses' || setup.size === 'lakes' ? { ...setup, size: base.size } : setup;
}

export interface NewGameOptions {
  setup?: unknown;
  seed?: string;
  createdAt: number;
  /** Whose ground, if not the newest maker's: for the harness. */
  maker?: string;
  /** In Rivals, whoever sits down to the houses, in their order: the first is yours. With this there may be people elsewhere at the table. */
  people?: readonly string[];
}

/** How long the first bread lasts six households: a load each every half year (the lobby says the same). */
const BREAD_FOR: Record<Difficulty, string> = { gentle: 'Bread for a year and a half', fair: 'Bread for little more than a year', hard: 'Bread for less than a year' };
const emptyPurse = (): Purse => ({ rents: 0, sales: 0, fines: 0, received: 0, wages: 0, tools: 0, bought: 0, tax: 0, land: 0, law: 0, gifts: 0, war: 0 });
const noOrders = (): GameState['trade'] => { const t = {} as GameState['trade']; for (const g of GOODS) t[g] = { sell: -1, buy: 0 }; return t; };
const copyBook = (b: Record<Good, BookLine>) => { const c = {} as Record<Good, BookLine>; for (const g of GOODS) c[g] = { ...b[g] }; return c; };

export const STORY_SEED = 'austhwaite';

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const setup: Setup = { ...setupFrom(opts.setup), maker: opts.maker ?? NEWEST };
  if (setup.rivals) return wing('rivals').foundMatch(id, name, { ...opts, setup });
  const seed = (opts.seed ?? '').trim().slice(0, 64) || (setup.mode === 'story' ? STORY_SEED : id);
  const s = settleDale({ id, name, createdAt: opts.createdAt, seed, setup }, 0, null);
  if (setup.neighbours) foundRealm(s);
  if (setup.chapters) s.saga = newSaga();
  if (setup.family) s.family = newFamily(seedFromString(`${seed}/family`), setup);
  return s;
}

/** One house's dale at its beginning: yours, or a neighbour's on the same ground at another of its seats. */
export function settleDale({ id, name, createdAt, seed, setup }: Pick<GameState, 'id' | 'name' | 'createdAt' | 'seed' | 'setup'>, seat: number, holds: number[] | null): GameState {
  const base = mapOf({ seed, setup });
  if (!holds && MAP_DIMS[setup.size].seats) holds = manorsOf({ seed, setup }).manors.filter(x => x.first === seat).map(x => x.id);
  const start = DIFFICULTY[setup.difficulty].start;
  const book = {} as Record<Good, BookLine>;
  for (const g of GOODS) book[g] = { open: start[g] ?? 0, made: 0, in: 0, used: 0, sold: 0 };
  const silver = openingSilver({ setup });
  const s: GameState = {
    schema: 8, id, name, createdAt, seed, setup, mapSum: base.sum,
    tick: 0, rng: seedFromString(seat ? `${seed}/dice/${seat}` : `${seed}/dice`), nextId: 1, status: 'active', result: null,
    trees: base.trees, saplings: [], rocks: base.rocks.map(r => [r[0], r[1]]),
    flags: [], roads: [], buildings: [], walkers: [], book, harvest: 4,
    news: [{ tick: 0, text: 'You have married Constance of Austhwaite. The hall, a farm and six households are yours.', tone: 'plain' }],
    chapter: { stage: 'before', choice: null, dead: 0, peak: 0, met: [] },
    silver, purse: emptyPurse(), owed: 0, terms: { wage: 'custom', rent: 'custom', unpaid: false }, trade: noOrders(), idle: [],
    since: { tick: 0, silver, purse: emptyPurse(), book: copyBook(book) }, accounts: [],
    tier: 0, ponies: 0, ale: false,
    orders: 0,
    holds, seat, realm: null, guard: setup.conflict ? newGuard() : null, war: null, saga: null, family: null, field: null, march: null,
  };
  const m = landOf(s);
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
  s.news.push({ tick: 0, text: setup.pestilence ? `${BREAD_FOR[setup.difficulty]} is in store. The oats will want a mill and an oven before it is gone.` : 'The dale is yours to build as you like.', tone: 'plain' });
  if (setup.manor) s.news.push({ tick: 0, text: `The strongbox holds ${money(silver)}. Stones, saws and ploughs must be bought until the dale can make its own.`, tone: 'plain' });
  s.orders = 0;
  return s;
}

/** Whether a stored object is a game this build can play: right shape, and the ground it was made on. */
export function isCurrentShape(raw: unknown): raw is GameState {
  const s = raw as Partial<GameState> | null;
  if (!s || typeof s !== 'object' || s.schema !== 8 || typeof s.tick !== 'number' || typeof s.seed !== 'string' || !s.setup || !s.book || !s.chapter || !s.purse || !s.since || !s.trade || !s.terms || !Array.isArray(s.accounts) || !Array.isArray(s.idle)) return false;
  if (![s.flags, s.roads, s.buildings, s.walkers, s.saplings, s.rocks, s.news].every(Array.isArray) || typeof s.trees !== 'string') return false;
  if (!(s.setup.size in MAP_DIMS) || !(s.setup.difficulty in DIFFICULTY) || !knownMaker(s.setup)) return false;
  const m = mapOf(s as GameState);
  return m.sum === s.mapSum && s.trees.length === m.w * m.h && storyShape(s as GameState);
}
const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n);
/** The neighbours, the chapters and the family: there where the settings say so and nowhere else, and whole. A save damaged in them would open, and then stop for good or fall over. */
function storyShape(s: GameState): boolean {
  const { realm: r, saga: g, family: f, setup } = s;
  if (!!r !== setup.neighbours > 0 || !!g !== setup.chapters || !!f !== setup.family || !!s.guard !== setup.conflict || (setup.chapters && !r)) return false;
  if (r) {
    if (![r.owner, r.sale, r.leases, r.suits, r.walling, r.houses].every(Array.isArray) || r.houses.length !== HOUSES.length || r.owner.length !== manorsOf(s).manors.length || !whole(r.standing) || !r.gained || !Array.isArray(s.holds)) return false;
    if (!r.houses.every((h, k) => h && h.key === (setup.rivals ? MATCH_HOUSES[k + 1] : HOUSES[k]).key && whole(h.favour) && Array.isArray(h.deeds) && h.memo && isCurrentShape(h.dale)) || (setup.conflict && !s.war)) return false;
  }
  if (!!s.rivals !== (!!setup.rivals && !!r) || (s.rivals && !matchShape(s))) return false;
  if ((s.field && (!g || !fieldShape(s.field))) || (s.march && (!g || !marchShape(s, s.march)))) return false;
  if (s.guard && !(rowsShape(s, s.guard.from) && rowsShape(s, s.guard.awayFrom))) return false;
  if (g && (!awayShape(s) || !codaShape(s))) return false;
  if (g) {
    if (!whole(g.chapter) || g.chapter < 1 || g.chapter > CHAPTERS.length || typeof g.done !== 'boolean') return false;
    if (g.ask !== null && !(g.ask && whole(g.ask.at) && (g.chapter === PIEL ? ASKS.includes(g.ask.id) : ASKED.some(q => q.id === g.ask!.id && q.chapter === g.chapter)))) return false;
    if (!Array.isArray(g.answers) || !g.answers.every(a => Array.isArray(a) && a.length === 2 && a.every(x => typeof x === 'string'))) return false;
    if (!g.marks || typeof g.marks !== 'object' || Array.isArray(g.marks) || !Object.values(g.marks).every(whole)) return false;
    if (!Array.isArray(g.past) || !g.past.every(c => c && whole(c.chapter) && c.chapter >= 1 && c.chapter <= CHAPTERS.length && Array.isArray(c.met))) return false;
    if (g.tale !== null && !(g.tale && Array.isArray(g.tale.lines) && Array.isArray(g.tale.figures))) return false;
    if (g.chapter > 5 ? !(Array.isArray(g.lords) && LORDS.every(k => g.lords!.some(l => l?.key === k && whole(l.favour) && Array.isArray(l.deeds)))) : g.lords !== null) return false;
  }
  if (f) {
    if (!Array.isArray(f.people) || !Array.isArray(f.heads) || !f.heads.length || !whole(f.head) || !whole(f.next) || !whole(f.rng) || !whole(f.health)) return false;
    if (!f.people.every(p => p && whole(p.id) && whole(p.born) && whole(p.died) && typeof p.name === 'string' && Array.isArray(p.traits)) || f.people.find(p => p.id === f.head)?.died !== 0) return false;
    if (!f.heads.every(h => h && f.people.some(p => p.id === h.id)) || f.heads[f.heads.length - 1].id !== f.head) return false;
  }
  return true;
}

type Old = Omit<GameState, 'schema'> & { schema: number };
/**
 * A save from an older build, brought up to date one step at a time. The first builds (schema 1) had no manor, and those
 * with one (schema 2) no growth: each carries on without, exactly as it was. The first chapter gains growth when it is
 * carried on past its end.
 */
export function migrateState(raw: unknown): GameState {
  let s = unpackState(raw) as Old | null;
  if (!s || typeof s !== 'object' || !s.setup || !s.book || !Array.isArray(s.buildings) || !Array.isArray(s.roads)) return raw as GameState;
  if (s.schema === 1) s = withManor(s);
  if (s.schema === 2) s = withGrowth(s);
  if (s.schema === 3) s = withRealm(s);
  if (s.schema === 4) s = withoutWar(s);
  if (s.schema === 5) s = withoutSaga(s);
  if (s.schema === 6) s = beforeBosworth(s);
  if (s.schema === 7) s = beforePiel(s);
  if (s.setup.rivals === undefined) s = withoutMatch(s);
  return s as GameState;
}
/** Before Rivals: a game that is not one. */
function withoutMatch(old: Old): Old {
  return { ...old, setup: { ...old.setup, rivals: 0 }, realm: old.realm && { ...old.realm, houses: old.realm.houses.map(h => ({ ...h, dale: h.dale?.setup ? (withoutMatch(h.dale as Old) as GameState) : h.dale })) } };
}
/** Before the neighbours: nothing to add but the word that there are none, and the purse's new lines. */
function withRealm(old: Old): Old {
  const lines = (p: Purse): Purse => ({ ...emptyPurse(), ...p });
  return {
    ...old, schema: 4, setup: { ...old.setup, neighbours: 0 }, purse: lines(old.purse), since: { ...old.since, purse: lines(old.since.purse) },
    accounts: old.accounts.map(a => ({ ...a, purse: lines(a.purse) })), holds: null, seat: 0, realm: null,
  };
}
/** Before raids and feuds: a dale at peace, and one that stays so, its neighbours' with it. */
function withoutWar(old: Old): Old {
  const lines = (p: Purse): Purse => ({ ...emptyPurse(), ...p });
  return {
    ...old, schema: 5, setup: { ...old.setup, conflict: false }, purse: lines(old.purse), since: { ...old.since, purse: lines(old.since.purse) },
    accounts: old.accounts.map(a => ({ ...a, purse: lines(a.purse) })), guard: null, war: null,
    realm: old.realm && { ...old.realm, gained: { ...old.realm.gained, taken: 0 }, houses: old.realm.houses.map(h => ({ ...h, dale: withoutWar(h.dale as Old) as GameState })) },
  };
}
/** Before the chapters and the family: one dale, one lifetime, as it was. */
function withoutSaga(old: Old): Old {
  return {
    ...old, schema: 6, setup: { ...old.setup, chapters: false, family: false, lords: false }, saga: null, family: null,
    realm: old.realm && { ...old.realm, houses: old.realm.houses.map(h => ({ ...h, dale: withoutSaga(h.dale as Old) as GameState })) },
  };
}
/** Before the field: nobody is on one, or on the road to one. A story that had closed after seven chapters has an eighth to turn to. */
function beforeBosworth(old: Old): Old {
  const to: Old = {
    ...old, schema: 7, setup: { ...old.setup, open: false }, field: null, march: null,
    saga: old.saga && old.saga.done && old.status === 'ended' && old.saga.chapter < STORY ? { ...old.saga, done: false } : old.saga,
    realm: old.realm && { ...old.realm, houses: old.realm.houses.map(h => ({ ...h, dale: beforeBosworth(h.dale as Old) as GameState })) },
  };
  return to.saga?.done && to.status === 'active' && to.saga.chapter < STORY ? wentOn(to) : to;
}
/**
 * A story that closed at Lady Day 1484 and was carried on. Before the summer of 1485 there is still time: the eighth chapter opens on the day it has come to, with
 * whatever fell due before that day left unasked. After it the battle has been fought without anybody of this house, and the dale is told so, once.
 */
function wentOn(old: Old): Old {
  const s = structuredClone(old) as unknown as GameState;
  const word = (text: string) => { s.news = [...s.news, { tick: s.tick, text, tone: 'plain' as const }].slice(-40); };
  if (s.status === 'active' && s.tick < CALLED - SEASON / 2 && isWhole(s)) {
    s.saga!.done = false;
    openChapter(s, STORY);
    s.saga!.tale = null;
    for (const q of ASKED) if (q.chapter === STORY && !q.road && q.at < s.tick - 100) s.saga!.marks[`put:${q.id}`] = 1;
    word('There is an eighth chapter now, and this dale is in time for it: Bosworth, to Michaelmas 1485.');
  } else word('There is an eighth chapter now, Bosworth, but it is fought in August 1485 and this dale has gone by that without it. It can be played by itself, from Lady Day 1484: it is in the list of games to begin, as Bosworth, 1484.');
  return s as unknown as Old;
}
/** Before Piel. A story that was finished stays finished, and is not told otherwise: it goes on only when it is asked to (GameAction CODA). */
function beforePiel(old: Old): Old {
  return { ...old, schema: 8, realm: old.realm && { ...old.realm, houses: old.realm.houses.map(h => ({ ...h, dale: beforePiel(h.dale as Old) as GameState })) } };
}
/** Nothing is opened in a save that would not have opened itself. */
const isWhole = (s: GameState): boolean => !!s.realm && !!s.saga?.marks && Array.isArray(s.saga.lords) && !!s.guard && !!s.war;
function withManor(old: Old): Old {
  const book = {} as Record<Good, BookLine>;
  for (const g of FIRST_GOODS) book[g] = { open: old.book[g]?.open ?? 0, made: old.book[g]?.made ?? 0, in: 0, used: old.book[g]?.used ?? 0, sold: 0 };
  const since = {} as Record<Good, BookLine>;
  for (const g of FIRST_GOODS) since[g] = { ...book[g] };
  return {
    ...old, schema: 2, setup: { ...old.setup, manor: false }, book,
    buildings: old.buildings.map(b => ({ ...b, tenure: 'cottar', since: 0, heart: 60 })),
    silver: 0, purse: emptyPurse(), owed: 0, terms: { wage: 'custom', rent: 'custom', unpaid: false }, trade: noOrders(), idle: [],
    since: { tick: old.tick, silver: 0, purse: emptyPurse(), book: since }, accounts: [],
  };
}
function withGrowth(old: Old): Old {
  const wide = <T,>(from: Record<Good, T>, blank: () => T): Record<Good, T> => { const out = {} as Record<Good, T>; for (const g of GOODS) out[g] = from[g] ?? blank(); return out; };
  const line = (): BookLine => ({ open: 0, made: 0, in: 0, used: 0, sold: 0 });
  return {
    ...old, schema: 3, setup: { ...old.setup, growth: false }, book: wide(old.book, line), trade: wide(old.trade, () => ({ sell: -1, buy: 0 })),
    since: { ...old.since, book: wide(old.since.book, line) },
    roads: old.roads.map(r => ({ ...r, pony: false, track: false, c: r.c && { ...r.c, second: null, jam: 0 } })),
    buildings: old.buildings.map(b => ({
      ...b, stock: wide(b.stock, () => 0), level: 1, pile: null, mason: 0, masonAt: 0, turn: 0, span: [], homes: b.adults > 0 ? 1 : 0, crop: 'oats', make: 'tools',
    })),
    tier: 0, ponies: 0, ale: false,
  };
}
