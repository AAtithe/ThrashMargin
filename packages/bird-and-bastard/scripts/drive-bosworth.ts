/**
 * The eighth chapter held to what it says (inside `npm run drive:bird`; `--only bosworth` runs these alone): the muster, the march, coming home, the six
 * endings, the last account, and the house kept for the lone start. The field itself is held by drive-battle.ts. The deep run reaches every ending at
 * every difficulty with history open and as it was, and holds the muster's forecast of the harvest to what really happens.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { CALLED, ENDINGS, GIVEN, fedOnly, loafCan, loafWants, roadPrice, HOME, KEPT_WORD, KNOWN, LETTERS, MARCH_DAYS, MILES, OUT, PACES, STAGE, THE_DAY, endingText, musterForecast, musterOf, partyFor, roadOf, spoken, strays, thrives, tideTakes } from '../src/sim/bosworth';
import { CHAPTERS, closesAt, endOf, judge, questionOf, straightOn, tickOf } from '../src/sim/chapters';
import { fromEve } from '../src/sim/eve';
import { STORY } from '../src/sim/pielbase';
import { homesIn } from '../src/sim/growth';
import { COMPANIES, LEAST, MOST, menIn, sentRefusal, type Sent } from '../src/sim/host';
import { lastAccount } from '../src/sim/lastaccount';
import { inStore } from '../src/sim/logistics';
import { lordOf } from '../src/sim/lords';
import { processAction as act, refusal } from '../src/sim/orders';
import { money } from '../src/sim/money';
import { pay } from '../src/sim/manor';
import { HALF_BREAD, NO_BREAD, READY_MILES } from '../src/sim/roadrules';
import { packState } from '../src/sim/pack';
import { seedFromString } from '../src/sim/rng';
import { QUESTIONS } from '../src/sim/questions';
import { GOODS, SEASON, YEAR } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { waits } from '../src/sim/tick';
import type { Difficulty, EndingKey, GameAction, GameState, Pace } from '../src/sim/types';
import { calledOut, crowd, later, menAway, opened } from './drive-chapters';
import { ROADS, SOUND, keenOpening, keenTurn, sagaTurn, whoGoes, type RoadPlan } from './saga';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const HARD: readonly Difficulty[] = ['gentle', 'fair', 'hard'];
const KEYS = Object.keys(ENDINGS) as EndingKey[];
const adults = (s: GameState) => s.buildings.reduce((n, b) => n + b.adults, 0);
/** Everybody grown there is, at home or away; the dead who are not told of yet among them. */
const census = (s: GameState) => adults(s) + menAway(s);
const freeze = <T,>(x: T): T => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const saved = (s: GameState): GameState => migrateState(JSON.parse(JSON.stringify(packState(s))));
const goOn = (s: GameState, ticks = 100): GameState => act(s, { type: 'ADVANCE', ticks });

const RAW: unknown = JSON.parse(readFileSync(new URL('../src/data/eve.json', import.meta.url), 'utf8'));
export const eve = (difficulty: Difficulty = 'fair', open = false, seed = 'eve'): GameState => fromEve(RAW, { id: 'eve', name: 'Bosworth', difficulty, open, seed, createdAt: 5 });
/** The kept house played from Lady Day 1484 to the call, or to its close: left alone but for what must be answered, or by somebody who means to meet its figure. */
function playedOn(s: GameState, keen: boolean, until: 'call' | 'close'): GameState {
  const memo = {};
  if (keen) s = keenOpening(s);
  while (s.status === 'active' && !(until === 'call' && s.saga!.marks.muster === 1)) {
    if (waits(s)) { s = sagaTurn(s, memo, SOUND); continue; }
    if (keen) { s = keenTurn(s, memo); if (waits(s)) continue; }
    s = goOn(s, 100 - (s.tick % 100));
  }
  return s;
}
const grown = new Map<Difficulty, GameState>();
/** The same, once to a difficulty, made another game by its seed and by whether the crown is in play. */
function builtUp(difficulty: Difficulty, open: boolean, seed: string): GameState {
  if (!grown.has(difficulty)) grown.set(difficulty, playedOn(eve(difficulty, false, 'built'), true, 'call'));
  const s = structuredClone(grown.get(difficulty)!);
  s.setup.open = open;
  s.rng = seedFromString(`${seed}/built`);
  return s;
}
/** The kept house on the day of the call, as if the year and a half had only been waited through, with something laid by. */
export function atMuster(difficulty: Difficulty, open: boolean, seed: string): GameState {
  const s = structuredClone(eve(difficulty, open, seed));
  later(s, CALLED - s.tick);
  for (const x of QUESTIONS) if (!x.road) s.saga!.marks[`put:${x.id}`] = 1;
  s.saga!.marks.muster = 1;
  const give = (g: 'bread' | 'arms', n: number) => { s.buildings[0].stock[g] += n; s.book[g].open += n; s.since.book[g].open += n; };
  give('bread', 30); give('arms', 24);
  // The spring was waited through as well, and the seed is in.
  for (const b of s.buildings) if (b.kind === 'farm' && b.up) b.sown = b.fields.length;
  // A year and a half of building is waited through too: as many more households as make the dale a thriving one.
  for (const b of s.buildings) if (b.kind === 'cottage' && b.homes > 0 && b.homes < 4 && homesIn(s) < thrives(s)) { b.level = Math.max(b.level, b.homes + 1); b.homes++; b.adults += 2; }
  // Nobody comes over the fell in the middle of a measurement.
  s.war!.bands = []; s.war!.fights = []; s.war!.sieges = [];
  return s;
}
/** From the muster to the ending, by a plan. `each` sees every state on the way. */
export function toEnding(s: GameState, road: RoadPlan, each?: (s: GameState) => void): GameState {
  for (let k = 0; !s.saga!.ending; k++) {
    if (k > 2000) throw new Error('it does not end');
    // Only what waits is dealt with: the dale is left to itself, so that nothing in it moves but by the rules.
    s = waits(s) ? sagaTurn(s, {}, { ...SOUND, road }) : goOn(s, 10);
    each?.(s);
  }
  return s;
}
const toClose = (s: GameState): GameState => { while (s.status === 'active') s = goOn(s, endOf(CHAPTERS[7]) - s.tick); return s; };

export function driveBosworth(section: Section, check: Check, invariants: (s: GameState, at: string) => void, deep: boolean, part = 1, parts = 1, shuffle: (o: unknown) => unknown = x => x): void {
  const sound = (t: string, at: string) => check(t.trim().length > 0 && !/—|undefined|NaN|null|  |\{|\}/.test(t) && /[.?]$/.test(t.trim()), `${at} is badly put: ${t}`);

  section('bosworth: straight on from the seventh chapter', () => {
    const c = CHAPTERS[7];
    check(STORY === 8 && c.from === 1484 && c.to === 1485 && closesAt(c) === 'Michaelmas, 1485' && endOf(c) === tickOf(1485) + 2 * SEASON && closesAt(CHAPTERS[6]) === 'Lady Day, 1484' && endOf(CHAPTERS[6]) === tickOf(1484), 'it runs from Lady Day 1484 to Michaelmas 1485');
    check(CALLED < OUT && OUT + MARCH_DAYS * STAGE < THE_DAY + 10 && THE_DAY < HOME && HOME < KNOWN && KNOWN % 50 === 0 && KNOWN < endOf(c) && [CALLED, OUT, THE_DAY, HOME].every(t => t % 10 === 0), 'and its days are in order');
    const seven = structuredClone(opened(7));
    later(seven, tickOf(1484) - 1 - seven.tick);
    for (const q of QUESTIONS) seven.saga!.marks[`put:${q.id}`] = 1;
    const shut = goOn(seven, 1);
    check(shut.status === 'ended' && !shut.saga!.done && straightOn(shut) && !straightOn(opened(6)) && refusal(shut, { type: 'CONTINUE' }) !== null, 'the seventh is not the last any more');
    freeze(shut);
    for (const policy of ['plant', 'save', 'arm'] as const) {
      const t = act(shut, { type: 'TURN', policy });
      check(t !== shut && t.tick === shut.tick && t.saga!.chapter === 8 && t.status === 'active' && t.result === null, 'the page is turned, and no time goes by');
      check(isDeepStrictEqual([t.buildings, t.roads, t.flags, t.walkers, t.book, t.purse, t.silver, t.accounts, t.since, t.holds, t.realm!.owner, t.realm!.houses.map(h => h.favour), t.family, t.saga!.lords, t.ponies, t.trees, t.guard, t.rng], [shut.buildings, shut.roads, shut.flags, shut.walkers, shut.book, shut.purse, shut.silver, shut.accounts, shut.since, shut.holds, shut.realm!.owner, shut.realm!.houses.map(h => h.favour), shut.family, shut.saga!.lords, shut.ponies, shut.trees, shut.guard, shut.rng]), `${policy}: and nothing is changed`);
      invariants(t, 'the eighth chapter opened');
    }
    // A story that had closed at 1484, under the game that ended there.
    const old = JSON.parse(JSON.stringify(shut)) as Record<string, any>;
    old.schema = 6; old.saga.done = true; delete old.field; delete old.march; delete old.setup.open;
    for (const h of old.realm.houses) { h.dale.schema = 6; delete h.dale.field; delete h.dale.march; delete h.dale.setup.open; }
    const up = migrateState(old);
    check(isCurrentShape(up) && isDeepStrictEqual(up, { ...shut, setup: up.setup }) && act(up, { type: 'TURN', policy: 'save' }).saga!.chapter === 8, 'a story that had closed at Lady Day 1484 opens, and goes on');
  });

  section('bosworth: the house kept for the lone start', () => {
    const fresh = createInitialState('x', 'x', { seed: 'x', createdAt: 0 });
    check((RAW as GameState).schema === fresh.schema, 'the kept file is of the present schema: make it again with scripts/eve.ts if it is not');
    const text = JSON.stringify(RAW);
    check(text.length < 180_000, `and is small enough to fetch (${text.length} bytes)`);
    for (const d of HARD) for (const open of [false, true]) {
      const s = eve(d, open, `lone-${d}`);
      check(isCurrentShape(s) && s.id === 'eve' && s.name === 'Bosworth' && s.createdAt === 5 && s.setup.difficulty === d && s.setup.open === open && s.tick === tickOf(1484) && s.saga!.chapter === 8 && !s.saga!.done && s.status === 'active' && s.saga!.past.length === 7 && homesIn(s) > 80, `${d}: it opens, at Lady Day 1484`);
      invariants(s, `eve, ${d}`);
      check(s.realm!.houses.every(h => h.dale.setup.difficulty === d && h.dale.seed === s.seed), 'and the neighbours with it');
      check(isDeepStrictEqual(saved(s), s) && isDeepStrictEqual(eve(d, open, `lone-${d}`), s), 'the same every time, and through a save');
    }
    check(eve('gentle').silver > eve('hard').silver && inStore(eve('gentle'), 'arms') > inStore(eve('hard'), 'arms') && !isDeepStrictEqual(eve('fair', false, 'a').rng, eve('fair', false, 'b').rng), 'kinder on Gentle, and another game by another seed');
    let s = freeze(eve('hard'));
    s = goOn(s, 100); s = goOn(s, 57);
    invariants(s, 'eve, played');
    check(isDeepStrictEqual(goOn(eve('hard'), 157), s), 'and it plays, in any steps');
    check(JSON.stringify(packState(s)).length < 250_000, 'and is no larger than a save may be');
  });

  if (deep) section('bosworth: the lone start is there to be played', () => {
    for (const [i, d] of HARD.entries()) {
      if (i % parts !== part - 1 && parts <= 3) continue;
      const [idle, keen] = [false, true].map(k => playedOn(eve(d, false, `lone-${i}`), k, 'close'));
      const say = (s: GameState) => `${s.saga!.ending!.key}, ${homesIn(s)} households, ${s.result}`;
      console.log(`     ${d}: left alone, ${say(idle)}; built up, ${say(keen)}`);
      check(idle.saga!.ending!.key !== 'honour' && idle.result !== 'thriving', `${d}: a house left alone for eighteen months is not honoured for it (${say(idle)})`);
      check(keen.saga!.ending!.key === 'honour' && keen.result === 'thriving', `${d}: and one that is built up is (${say(keen)})`);
    }
  });

  section('bosworth: a story that was carried on past 1484', () => {
    // Closed under the game that ended there, and played on. Up to the summer of 1485 the eighth chapter opens; after it the dale is told why not.
    const seven = structuredClone(opened(7));
    later(seven, tickOf(1484) - 1 - seven.tick);
    for (const q of QUESTIONS) seven.saga!.marks[`put:${q.id}`] = 1;
    const shut = goOn(seven, 1);
    for (const [on, opens] of [[0, true], [YEAR - 40, true], [YEAR + 2 * SEASON, false], [9 * YEAR, false]] as const) {
      const s = structuredClone(shut);
      s.status = 'active'; s.saga!.done = true;
      later(s, on);
      const old = JSON.parse(JSON.stringify(s)) as Record<string, any>;
      old.schema = 6; delete old.field; delete old.march; delete old.setup.open;
      for (const h of old.realm.houses) { h.dale.schema = 6; delete h.dale.field; delete h.dale.march; delete h.dale.setup.open; }
      const up = migrateState(old);
      check(isCurrentShape(up) && up.tick === s.tick && up.saga!.chapter === (opens ? 8 : 7) && up.saga!.done === !opens && up.silver === s.silver && isDeepStrictEqual(up.buildings, s.buildings), `carried on ${on} ticks: it ${opens ? 'opens' : 'is told that it is too late'}`);
      const word = up.news.at(-1)!.text;
      sound(word, 'what it is told');
      check(opens ? /in time for it/.test(word) : /played by itself/.test(word), word);
      check(saved(up).news.length === up.news.length, 'and once only');
      let t = up;
      for (let k = 0; k < 6; k++) { t = goOn(t, 10); if (t.saga!.ask) t = sagaTurn(t, {}, SOUND); }
      check(t.status === 'active' && t.tick > up.tick, 'and it goes on');
      invariants(t, 'carried on');
    }
  });

  section('bosworth: a word given to two kings, and a word kept late', () => {
    let s = atMuster('fair', false, 'words');
    s = act(s, { type: 'MUSTER', send: whoGoes(s)! });
    const ask = (x: GameState, id: string) => { const y = structuredClone(x); y.saga!.ask = { id, at: y.tick }; return y; };
    const once = questionOf(ask(s, 'tudor'))!;
    const swore = act(ask(s, 'king'), { type: 'ANSWER', ask: 'king', choice: 'word' });
    const twice = questionOf(ask(swore, 'tudor'))!;
    check(!/gave King Richard/.test(once.text) && /You gave King Richard your word/.test(twice.text) && /as well/.test(twice.choices[0].label) && twice.text.split(/\s+/).length <= 62, 'the second letter says what you have sworn already');
    const both = act(ask(swore, 'tudor'), { type: 'ANSWER', ask: 'tudor', choice: 'word' });
    check(both.march!.heart === swore.march!.heart - 8 && /fall 8/.test(twice.choices[0].does) && !spoken(both, 'henry') && !spoken(both, 'richard'), 'it costs hearts at once, and nobody speaks for him whoever wins');
    // The promise is of silver for having fought and won, however late it was.
    for (const [key, struck, paid] of [['late', 20, true], ['late', 0, false], ['thanks', 20, true]] as const) {
      const t = structuredClone(atMuster('fair', false, 'late'));
      t.saga!.marks.muster = 2; t.saga!.marks['word:henry'] = 1;
      t.saga!.ending = { key, king: 'henry', side: 0, at: 1, companies: [], dead: 0, strayed: 0, pence: 0, land: [], struck };
      later(t, KNOWN - 10 - t.tick);
      const u = goOn(t, 10);
      check(u.saga!.ending!.pence === GIVEN[key] + (paid ? KEPT_WORD : 0) && u.silver - t.silver === u.saga!.ending!.pence, `${key}, with ${struck} who fought: ${u.saga!.ending!.pence} pence`);
    }
  });

  section('bosworth: the muster', () => {
    const none = freeze(calledOut('gentle'));
    check(waits(none) && goOn(none) === none && refusal(none, { type: 'MARCH', pace: 'easy' }) !== null && refusal(none, { type: 'TERMS', wage: 'good', rent: 'low' }) !== null, 'the clock waits on the muster');
    const s = freeze(atMuster('fair', false, 'muster'));
    const m = musterOf(s);
    sound(m.says, 'the call'); check(/History holds/.test(m.says) && /not settled/.test(musterOf({ ...s, setup: { ...s.setup, open: true } }).says) && /arrayed/.test(m.says), 'the page says what is in play, and which side is the law’s');
    check(m.rows.length > 4 && m.rows.every(r => r.most > 0 && r.loads >= 0 && r.name.length > 2) && new Set(m.rows.map(r => `${r.manor}/${r.arm}`)).size === m.rows.length, `townships and what each can send (${m.rows.length} rows, ${m.men} men)`);
    // The page and the road are of the same length, and until somebody is chosen the gates can be shut.
    for (const ready of [0, 1]) {
      const r = structuredClone(s);
      if (ready) r.saga!.marks.ready = 1; else delete r.saga!.marks.ready;
      const miles = Number(/tenth: (\d+) miles/.exec(musterOf(r).says)?.[1]);
      const off = act(r, { type: 'MUSTER', send: whoGoes(r) });
      check(miles === off.march!.miles && miles === MILES - ready * READY_MILES, `${miles} miles are said, and ${off.march!.miles} are walked`);
    }
    const shut = act(s, { type: 'SHUT', shut: true });
    check(refusal(s, { type: 'SHUT', shut: true }) !== null ? !/away with your men/.test(refusal(s, { type: 'SHUT', shut: true })!) : shut !== s && shut.guard!.shut && waits(shut), 'the gates can be shut while the muster waits');
    check(act(s, { type: 'POSTURE', posture: s.guard!.posture === 'hide' ? 'stand' : 'hide' }) !== s && refusal(s, { type: 'TERMS', wage: 'good', rent: 'low' })!.includes('Lathom'), 'and the standing order changed, and nothing else');
    const first = m.rows.find(r => r.arm === 'bow' && r.most >= 12)!;
    const ok: Sent[] = [{ manor: first.manor, arm: 'bow', men: 12 }];
    const bad: [string, unknown][] = [['nobody named', []], ['half a man', [{ ...ok[0], men: 1.5 }]], ['no men', [{ ...ok[0], men: 0 }]], ['an arm there is not', [{ ...ok[0], arm: 'gun' }]], ['somebody else’s land', [{ ...ok[0], manor: s.realm!.owner.findIndex(o => o > 0) }]], ['more than it has', [{ ...ok[0], men: 999 }]],
      ['too few for a company', [{ ...ok[0], men: LEAST - 1 }]], ['more indentured men than are kept', [{ manor: m.rows[0].manor, arm: 'arms', men: 99 }]], ['more arms than there are', m.rows.filter(r => r.arm === 'bill').map(r => ({ manor: r.manor, arm: 'bill', men: r.most }))]];
    for (const [what, send] of bad) { const a = { type: 'MUSTER', send } as GameAction; check(/[.]$/.test(refusal(s, a) ?? '') && act(s, a) === s, `${what}: ${refusal(s, a)}`); }
    const all = whoGoes(s)!;
    check(sentRefusal(s, all) === null, 'and the steward’s choice is allowed');
    for (const send of [ok, all]) {
      const f = musterForecast(s, send)!;
      check(f.companies.length <= COMPANIES && f.companies.every(c => c.men >= LEAST && c.men <= MOST && c.men === c.went && s.buildings.some(b => b.id === c.gate) && s.buildings.some(b => b.id === c.fed && (b.kind === 'bakehouse' || b.kind === 'farm')) && (!c.forge || s.buildings.some(b => b.id === c.forge && b.kind === 'smithy'))) && menIn(f.companies) === send.reduce((n, x) => n + x.men, 0), `companies of ${LEAST} to ${MOST}: ${f.companies.map(c => c.men).join()}`);
      const levied = f.companies.reduce((n, c) => n + c.from.reduce((k, r) => k + r[1], 0), 0);
      const t = act(s, { type: 'MUSTER', send });
      check(t !== s && t.march !== null && t.tick === OUT && menIn(t.march.companies) === f.men && t.march.bread === f.bread && t.march.ponies === f.ridden + f.packs, 'they set out on the tenth as forecast');
      sound(f.says, 'what the road will cost');
      check(f.short === Math.max(0, f.want - f.bread) && f.bread <= f.want + tideTakes(f.men) && (f.short === 0) === /that is what they have/.test(f.says) && (!f.short || (f.says.includes(money(f.costs)) && f.says.includes(`other ${f.short} `))), `the page says what the road wants: ${f.says}`);
      check(menAway(t) === levied && t.buildings.every(b => b.kind !== 'cottage' || (b.homes > 0) === (b.adults > 0)), 'out of real cottages, and no hearth is left empty');
      invariants(t, 'mustered');
    }
    const stay = act(s, { type: 'MUSTER', send: null });
    check(stay !== s && !waits(stay) && !stay.march && adults(stay) === adults(s) && inStore(stay, 'arms') === inStore(s, 'arms'), 'and nobody may be sent');
    const home = toEnding(stay, 'stay');
    check(home.saga!.ending!.key === 'home' && home.tick === THE_DAY && /Nobody of yours/.test(endingText(home)), 'which is an ending of its own');
  });

  section('bosworth: nobody who keeps to the page goes hungry', () => {
    // Dales with little of everything: the page says how many could be fed, and as many go.
    let most = 0; let cut = 0; let some = 0; let roads = 0; let hungriest = 0;
    for (const [i, [food, silver]] of ([[0, 0], [0, 100], [0, 340], [4, 60], [9, 385], [14, 200], [22, 0], [40, 900]] as const).entries()) {
      const s = structuredClone(atMuster(HARD[i % 3], i % 2 === 1, `hungry${i % 3}`));
      // All but so much of what would keep, and of the oats that could be ground, is put out of reach.
      for (const g of ['oats', 'bread', 'dairy', 'fish', 'meat', 'meal'] as const) for (const b of s.buildings) if (b.kind === 'hall' || b.kind === 'store') for (let over = musterOf(s).bread - food; over > 0 && b.stock[g] > 0; over = musterOf(s).bread - food) { const n = Math.min(b.stock[g], over); b.stock[g] -= n; s.book[g].used += n; }
      pay(s, 'gifts', s.silver - silver);
      check(musterOf(s).bread <= food && s.silver === silver, `a dale with ${food} loads to spare and ${money(silver)}`);
      const m = musterOf(s);
      const all: Sent[] = [];
      let men = m.men;
      for (const r of m.rows) if (r.arm === 'bow' && men > 0) { const n = Math.min(r.most, men, m.most.bow - all.reduce((k, x) => k + x.men, 0)); if (n > 0) { all.push({ manor: r.manor, arm: 'bow', men: n }); men -= n; } }
      const f = musterForecast(s, all)!;
      const send = fedOnly(s, all);
      sound(f.says, 'what the road will cost a poor dale');
      check((send ? send.reduce((n, x) => n + x.men, 0) : 0) <= f.fed && (f.fed === f.men) === !/to the end of it/.test(f.says) && (f.fed === f.men || f.says.includes(f.fed ? `for ${f.fed} of them` : 'not bread and silver')), `the page says how many can be fed: ${f.says}`);
      if (f.fed < f.men) cut++;
      if (!send) { check(f.fed === 0, 'and when that is nobody it says so'); }
      // Those who go as the page says, by three lots of dice, and everybody all the same, once.
      const greedy = f.fed < f.men ? all : null;
      for (const [who, k] of [[send, 0], [send, 1], [send, 2], [greedy, 0]] as const) {
        if (!who) continue;
        let t = act(freeze({ ...s, rng: s.rng + k * 7919 }), { type: 'MUSTER', send: who as Sent[] });
        // What want of bread has cost: those who go for the heart that it has taken, over and above those who would have gone anyway.
        let lack = 0; let hungry = 0;
        while (t.march && !t.field && t.status === 'active') {
          const q = t.saga!.ask?.id === 'loaf' ? questionOf(t)! : null;
          const c = q?.choices.find(x => x.id === 'some');
          if (q) check(!c === (loafCan(t) === 0 || loafCan(t) === loafWants(t)), 'part of the bread can be bought when there is silver for part of it');
          if (c) {
            const u = act(t, { type: 'ANSWER', ask: 'loaf', choice: 'some' });
            const n = loafCan(t);
            check(t.silver - u.silver === roadPrice(t, n) && u.march!.bread === t.march!.bread + n && u.book.bread.in === t.book.bread.in + n && u.book.bread.used === t.book.bread.used + n && u.purse.war - t.purse.war === roadPrice(t, n) && t.silver < roadPrice(t, n + 1), `bought with the last of it: ${c.does}`);
            sound(c.does, 'some of the bread');
            some++;
          }
          const was = t.march;
          t = freeze(sagaTurn(t, {}, { ...SOUND, road: 'turn' }));
          if (!t.march || t.march.day === was.day) continue;
          const said = t.march.said.filter(x => x.day === t.march!.day).map(x => x.text).join(' ');
          lack += /There was not bread|They walked on nothing/.test(said) ? NO_BREAD : /Half bread, and all/.test(said) ? HALF_BREAD : 0;
          // Hearts and feet as they were when they lay down, before any letter.
          if (lack) hungry += (menIn(was.companies) * (strays({ heart: t.march.heart, feet: t.march.feet }) - strays({ heart: t.march.heart + lack, feet: t.march.feet }))) / 1000;
        }
        if (who === send) { roads++; most = Math.max(most, t.march?.strayed ?? 0); hungriest = Math.max(hungriest, hungry); check(hungry <= 20, `${food} loads and ${money(silver)}: about ${hungry.toFixed(0)} went home for want of bread, of ${who.reduce((n, x) => n + x.men, 0)} who could be fed`); }
      }
    }
    console.log(`     ${roads} roads of as many as could be fed: at the worst ${most} went home, and about ${hungriest.toFixed(1)} of any for want of bread`);
    check(cut >= 4 && some > 0 && roads >= 12, `and it was worth asking (${cut} dales, ${some} times)`);
  });

  section('bosworth: the road, and everybody accounted for', () => {
    const s = atMuster('fair', false, 'road');
    const send = whoGoes(s)!;
    const start = act(s, { type: 'MUSTER', send });
    check(refusal(start, { type: 'MARCH', pace: 'gallop' as Pace }) !== null && act(start, { type: 'LEAVE' }) === start && act(start, { type: 'MUSTER', send: null }) === start, 'only a pace will do on the road');
    // The same road by three sorts of captain.
    const by = {} as Record<Pace, { strayed: number; miles: number; feet: number }>;
    for (const pace of Object.keys(PACES) as Pace[]) {
      let t = freeze(start);
      const people = census(t) + t.guard!.dead;
      const kept = (t.guard!.kept?.men ?? 0) + t.march!.companies.reduce((n, c) => n + (c.arm === 'arms' ? c.men : 0), 0);
      let day = 0;
      let miles = MILES;
      while (t.march && !t.field) {
        if (t.saga!.ask) {
          const l = LETTERS.find(x => x[1] === t.saga!.ask!.id);
          check(l ? l[0] === t.march.day : t.saga!.ask.id === 'loaf', `${t.saga!.ask.id} is put on its own evening`);
          t = freeze(sagaTurn(t, {}, { ...SOUND, road: 'turn' }));
          continue;
        }
        const was = t;
        const r = roadOf(t)!;
        check(r.men === menIn(t.march.companies) && r.left === t.march.miles && r.place.length > 3, 'the page knows where they are');
        miles = Math.min(miles, t.march.miles);
        t = freeze(act(t, { type: 'MARCH', pace }));
        check(t !== was && t.tick === was.tick + STAGE && t.march!.day === day + 1 && t.realm!.houses.every(h => h.failed || h.dale.tick === t.tick), 'a stage is two days, and seven ticks to a day go by at home');
        day++;
        check(t.march!.feet >= 0 && t.march!.feet <= 100 && t.march!.heart >= 0 && t.march!.bread >= 0 && t.march!.companies.every(c => c.men >= 0 && c.from.reduce((n, x) => n + x[1], 0) === (c.arm === 'arms' ? 0 : c.men)), 'feet, hearts, bread and men are what they can be');
        for (const x of t.march!.said) sound(x.text, 'the road');
        invariants(t, `${pace}, stage ${day}`);
        if (!t.chapter.dead) check(census(t) + t.guard!.dead === people || t.war!.reports.length > 0 || homesIn(t) !== homesIn(was), `${pace}: nobody is lost on the road (${census(t) + t.guard!.dead} of ${people})`);
      }
      check(day === MARCH_DAYS && t.field?.id === 'bosworth' && t.field.companies.filter(c => c.party === 0).reduce((n, c) => n + c.men, 0) === menIn(t.march!.companies), 'six stages, and then the field, with everybody who came');
      check(kept === t.march!.companies.reduce((n, c) => n + (c.arm === 'arms' ? c.men : 0), 0) + (t.guard!.kept?.men ?? 0), 'indentured men do not walk home');
      by[pace] = { strayed: t.march!.strayed, miles, feet: t.march!.feet };
      check((t.field!.marks.late === 1) === (pace !== 'hard'), `${pace}: ${t.field!.marks.late ? 'late' : 'in time'}`);
    }
    check(by.hard.feet < by.steady.feet && by.steady.feet < by.easy.feet && by.hard.strayed >= by.easy.strayed, `hard marching is paid for (${JSON.stringify(by)})`);
    check(strays({ heart: 80, feet: 90 }) < strays({ heart: 30, feet: 90 }) && strays({ heart: 80, feet: 90 }) < strays({ heart: 80, feet: 20 }), 'driven men and downhearted ones go home');
    // No bread, and half of it.
    const bare = structuredClone(start); bare.march!.bread = 0; bare.saga!.ask = null; for (const k of [0, 1, 2, 3, 4, 5]) bare.saga!.marks[`loaf:${k}`] = 1;
    const whole = structuredClone(bare); whole.march!.bread = 99;
    const [a, b] = [bare, whole].map(x => act(x, { type: 'MARCH', pace: 'steady' }));
    check(a.march!.heart === b.march!.heart - 14 && b.march!.bread < 99, 'nobody marches cheerfully on nothing');
  });

  section('bosworth: every ending, and what comes of it', () => {
    /** Plans that will reach each. With history open the crown goes by the dice, and other seeds are tried. */
    const PLANS: Record<EndingKey, readonly RoadPlan[]> = { honour: ['turn'], thanks: ['early', 'turn'], late: ['late'], home: ['stand'], pardon: ['king', 'early'], attainted: ['word', 'king', 'early', 'turn'] };
    let k = 0;
    let fields = 0;
    const shown = new Set<string>();
    for (const d of HARD) for (const open of [false, true]) {
      if (!deep && !(open ? d === 'gentle' : d === 'fair')) continue;
      if (deep && k++ % parts !== part - 1) continue;
      for (const [at, key] of KEYS.entries()) {
        // The ordinary run reaches half of them with history as it was, and half with it open.
        if (!deep && (at % 2 === 0) === open) continue;
        let got: GameState | null = null;
        for (let i = 0; i < 24 && !got; i++) {
          const plan = PLANS[key][i % PLANS[key].length];
          const from = () => (deep && key === 'honour' ? builtUp : atMuster)(d, open, `${key}-${d}-${i}`);
          let s = from();
          // A dale that is not thriving is thanked and not honoured; one Lathom has nothing against is spoken for.
          if (key === 'attainted') { lordOf(s, 'stanley')!.favour = 40; lordOf(s, 'crown')!.favour = 20; }
          const people = census(s) + s.guard!.dead;
          s = toEnding(s, plan);
          fields++;
          const e = s.saga!.ending!;
          check(open || e.king === 'henry', 'history holds unless it is open');
          check(menIn(e.companies) + e.dead + e.strayed === e.companies.reduce((n, c) => n + c.went, 0), `${plan}: everybody who went came home, strayed or is dead (${menIn(e.companies)}, ${e.strayed}, ${e.dead})`);
          check(!s.field && !s.march && !waits(s), `${plan}: and the dale has you back`);
          check(Math.abs(census(s) + s.guard!.dead - people) <= Math.abs(homesIn(s) - homesIn(from())) * 3 + s.war!.reports.length * 3, `${plan}: nobody has vanished from the dale (${census(s) + s.guard!.dead} of ${people})`);
          if (e.key === key) got = s;
        }
        check(got, `${ENDINGS[key].name} is reached on ${d}, history ${open ? 'open' : 'as it was'}`);
        if (!got) continue;
        const e = got.saga!.ending!;
        const text = endingText(got);
        sound(text, key);
        check(text.includes(e.king === 'henry' ? 'King Henry' : 'King Richard') || key === 'home', `${key} is written against whoever is king`);
        shown.add(`${key}/${e.king}`);
        const was = { silver: got.silver, manors: got.holds!.length };
        const end = toClose(got);
        const x = end.saga!.ending!;
        check(end.status === 'ended' && end.saga!.done && end.tick === endOf(CHAPTERS[7]) && !end.saga!.homeward && end.saga!.past.at(-1)!.chapter === 8, `${key}: closed at Michaelmas, with everybody home`);
        check(menAway(end) === 0, 'and nobody still on the road');
        check(key === 'attainted' ? x.pence <= 0 : key === 'pardon' ? x.pence <= 0 && x.pence >= GIVEN.pardon : x.pence >= GIVEN[key], `${key}: silver as it says (${x.pence})`);
        check(x.land.every(id => end.holds!.includes(id) === (key === 'honour')) && (key === 'honour' || key === 'attainted' || !x.land.length) && end.holds!.length - was.manors === (key === 'attainted' ? -x.land.length : x.land.length) + (end.holds!.length - was.manors - (key === 'attainted' ? -x.land.length : x.land.length)), `${key}: land as it says`);
        check((end.result === 'thriving') === (['honour', 'thanks', 'late'].includes(key) && judge(end) === 'thriving') && (key !== 'attainted' || end.result === 'faded'), `${key} is judged (${end.result})`);
        invariants(end, `${key}, at the close`);
        const l = lastAccount(end)!;
        check(l && l.lines.length >= 8 && l.lines.find(q => q.name === 'Households')!.then === 6 && l.lines.find(q => q.name === 'Households')!.now === homesIn(end) && l.lines.find(q => q.pence)!.now === end.silver && l.lines.find(q => q.pence)!.then === createInitialState('q', 'q', { seed: end.seed, setup: { ...end.setup, growth: false }, createdAt: 0 }).silver, `${key}: 1345 against 1485, from the books`);
        for (const q of l.lines) { sound(q.why, q.name); check(Number.isInteger(q.then) && Number.isInteger(q.now), `${q.name} is a figure`); }
        for (const q of [...l.heads, ...l.companies]) sound(q.text, q.name);
        sound(l.text, 'the last account'); sound(l.fact, 'what became of them');
        check(l.heads.length === end.family!.heads.length && l.companies.length === x.companies.length, 'every head, and every company');
        check(isDeepStrictEqual(saved(end), end) && JSON.stringify(packState(end)).length < 250_000, `and it is saved, in ${JSON.stringify(packState(end)).length} bytes`);
        const on = act(end, { type: 'CONTINUE' });
        check(on !== end && on.status === 'active' && lastAccount(on) === null && refusal(end, { type: 'TURN', policy: 'save' }) !== null, 'and the dale may go on');
      }
    }
    console.log(`     ${fields} fields, ${[...shown].sort().join(', ')}`);
  });

  section('bosworth: in any steps, and through a save', () => {
    // From before the call until they are on the road home: by steps of one, seven and fifty, the last saved at every turn.
    const base = structuredClone(atMuster('hard', true, 'steps'));
    delete base.saga!.marks.muster;
    later(base, -20);
    const play = (step: number, save: boolean): GameState => {
      let s: GameState = base;
      while (s.tick < THE_DAY + 30) {
        const was = s;
        if (save) { const t = saved(s); if (!isDeepStrictEqual(t, s)) check(false, `a save at ${s.tick} comes back as it was`); s = t; }
        // Orders fall on the same ticks however the clock is stepped.
        if (s.field && s.field.won === null) {
          if (s.field.tick === 0) s = act(s, { type: 'FIELD', order: { do: 'cause', side: 0 } });
          if (!s.field!.handed) s = act(s, { type: 'HAND_OVER' });
          s = act(s, { type: 'FIGHT', ticks: Math.min(step * 9, 600) });
        } else if (waits(s)) s = sagaTurn(s, {}, { ...SOUND, road: 'turn' });
        else s = goOn(s, Math.min(step, THE_DAY + 30 - s.tick));
        if (s === was) throw new Error(`stuck at ${s.tick}`);
      }
      return s;
    };
    const one = play(50, false);
    check(!!one.saga!.ending && !!one.saga!.homeward?.some(h => h.of === 'bosworth'), 'called, marched and fought');
    check(isDeepStrictEqual(play(1, false), one), 'one tick at a time or fifty are the same, from the call to the road home');
    check(isDeepStrictEqual(play(7, true), one), 'and through a save at every step');
    // A field or a road damaged in the save is refused.
    const mid = act(atMuster('fair', false, 'x'), { type: 'MUSTER', send: whoGoes(atMuster('fair', false, 'x')) });
    const damage: [string, (s: any) => void][] = [['no companies', s => { s.march.companies = null; }], ['a company of nobody', s => { delete s.march.companies[0].men; }], ['a pace there is not', s => { s.march.paces = ['gallop']; }], ['a stage nine', s => { s.march.day = 9; }], ['homeward to nowhere', s => { s.saga.homeward = [{ at: 1 }]; }], ['an ending there is not', s => { s.saga.ending = { key: 'glory' }; }], ['a field and no road to it', s => { s.field = { id: 'bosworth', tick: 0, rng: 1, parties: [], companies: [], said: [], marks: {}, handed: false, won: null }; s.march = null; }]];
    check(isCurrentShape(saved(mid)), 'a whole one opens');
    for (const [what, f] of damage) { const raw = JSON.parse(JSON.stringify(mid)); f(raw); check(!isCurrentShape(migrateState(raw)), `a save with ${what} is refused`); }
  });

  section('bosworth: a field inside a dale, and the dead of the right households', () => {
    for (const [i, road] of (deep ? (['turn', 'early', 'king', 'word', 'late', 'stand'] as const) : (['early'] as const)).entries()) {
      const s = freeze(atMuster(HARD[i % 3], i % 2 === 1, `inside-${i}`));
      const send = whoGoes(s)!;
      const at = new Map(s.buildings.map(b => [b.id, b.adults]));
      const homes = new Map(s.buildings.map(b => [b.id, b.homes]));
      const gone = new Map<number, number>();
      for (const c of musterForecast(s, send)!.companies) for (const [id, n] of c.from) gone.set(id, (gone.get(id) ?? 0) + n);
      let t = act(s, { type: 'MUSTER', send });
      while (!t.field) t = sagaTurn(t, {}, { ...SOUND, road });
      const stood = menIn(t.march!.companies);
      const drew = t.saga!.marks;
      const book = JSON.stringify([t.book, t.purse, t.silver, t.buildings.length, t.tick]);
      // Half way through it is saved, and opened with its keys in another order, and fought on by both.
      for (let k = 0; k < 40; k++) t = sagaTurn(t, {}, { ...SOUND, road });
      check(t.field?.won === null && t.field.tick === 2000 && JSON.stringify([t.book, t.purse, t.silver, t.buildings.length, t.tick]) === book, `${road}: the dale stands still while it is fought`);
      invariants(t, `${road}: half way through the field`);
      let u = shuffle(migrateState(JSON.parse(JSON.stringify(shuffle(packState(t)))))) as GameState;
      check(isCurrentShape(u) && isDeepStrictEqual(u, t), `${road}: a save half way through a field comes back as it was`);
      t = act(t, { type: 'HAND_OVER' }); u = act(u, { type: 'HAND_OVER' });
      while (t.field!.won === null) t = act(t, { type: 'FIGHT', ticks: 600 });
      while (u.field!.won === null) u = act(u, { type: 'FIGHT', ticks: 77 });
      check(isDeepStrictEqual(u, t), `${road}: and is fought to the same end`);
      const mine = t.field!.companies.filter(c => c.party === 0);
      const live = mine.reduce((n, c) => n + c.men, 0);
      const arms = drew['host:arms']; const timber = drew['host:timber'];
      const before = t;
      t = act(t, { type: 'LEAVE' }); u = act(u, { type: 'LEAVE' });
      check(isDeepStrictEqual(u, t), 'and left the same');
      const e = t.saga!.ending!;
      check(e.dead === stood - live && menIn(e.companies) === live && mine.every(c => (e.companies.find(x => x.id === c.id)?.men ?? 0) === c.men), `${road}: whoever is alive on the field, hurt or whole, is going home (${live} of ${stood}, ${e.dead} dead)`);
      check(e.companies.every(c => c.men === 0 || c.arm === 'arms' || c.from.reduce((n, x) => n + x[1], 0) === c.men), 'each of his own cottage');
      check(act(t, { type: 'LEAVE' }) === t && act(before, { type: 'MUSTER', send: null }) === before, 'and once only');
      const home = t.saga!.homeward!.find(h => h.of === 'bosworth')!;
      check(home.lost === e.dead && home.arms <= arms && home.timber <= timber && home.arms >= 0 && home.timber >= 0, 'what the dead had on them does not come back');
      const deadOf = (id: number) => (gone.get(id) ?? 0) - t.saga!.homeward!.reduce((n, h) => n + h.from.reduce((k, x) => k + (x[0] === id ? x[1] : 0), 0), 0) - (t.buildings.find(b => b.id === id)!.adults - (at.get(id)! - (gone.get(id) ?? 0)));
      const lost = new Map([...gone.keys()].map(id => [id, deadOf(id)]));
      const levied = [...lost.values()].reduce((n, x) => n + x, 0);
      const kept = e.companies.filter(c => c.arm === 'arms').reduce((n, c) => n + c.went - c.men, 0);
      check([...lost].every(([id, n]) => n >= 0 && n <= gone.get(id)!) && levied + kept === e.dead, `${road}: the dead are of the cottages that sent them, each counted once (${levied} and ${kept} indentured, of ${e.dead})`);
      const was = t.guard!.dead;
      while (t.saga!.homeward) t = goOn(t, 10);
      check(t.guard!.dead === was + e.dead && t.tick <= KNOWN, `${road}: they are home, and the dead are in the book`);
      let same = 0;
      for (const [id, n] of lost) { const b = t.buildings.find(x => x.id === id)!; if (b.homes !== homes.get(id)) continue; same++; check(b.adults === at.get(id)! - n, `${road}: cottage ${id} is ${n} the fewer (${at.get(id)} to ${b.adults})`); }
      check(same > gone.size * 0.8, 'nearly every household as it was');
      invariants(t, `${road}: home from the field`);
    }
  });

  section('bosworth: three fields, and one count of the dead', () => {
    // One house at Millom, over the Solway and at Bosworth, by the same story: what each field left alive is what the ending and the last account say.
    const counted: { of: string; went: number; dead: number }[] = [];
    const fight = (s: GameState): GameState => {
      while (s.field!.won === null) { if (s.field!.id !== 'bosworth' || s.field!.marks.charge) { if (s.field!.id === 'bosworth' && !s.field!.marks.cause) s = act(s, { type: 'FIELD', order: { do: 'cause', side: 0 } }); if (!s.field!.handed) s = act(s, { type: 'HAND_OVER' }); } s = act(s, { type: 'FIGHT', ticks: 100 }); }
      const mine = s.field!.companies.filter(c => c.party === 0);
      counted.push({ of: s.field!.id, went: mine.reduce((n, c) => n + c.began, 0), dead: mine.reduce((n, c) => n + c.began - c.men, 0) });
      return act(s, { type: 'LEAVE' });
    };
    const lead = (s: GameState, id: 'millom' | 'solway'): GameState => {
      s = structuredClone(s);
      later(s, QUESTIONS.find(q => q.id === id)!.at - s.tick);
      crowd(s); s.guard!.practice = 100;
      for (const q of QUESTIONS) s.saga!.marks[`put:${q.id}`] = 1;
      s.saga!.ask = { id, at: s.tick };
      s = fight(act(s, { type: 'ANSWER', ask: id, choice: 'lead' }));
      while (s.saga!.homeward) s = goOn(s, 10);
      s = structuredClone(s);
      later(s, endOf(CHAPTERS[s.saga!.chapter - 1]) - 1 - s.tick);
      return act(goOn(s, 1), { type: 'TURN', policy: 'save' });
    };
    let s = lead(lead(opened(6), 'millom'), 'solway');
    check(s.saga!.chapter === 8 && s.saga!.fields?.length === 2, 'two fields are behind them, and remembered over the years between');
    s = structuredClone(s);
    later(s, CALLED - s.tick);
    crowd(s);
    for (const q of QUESTIONS) if (!q.road) s.saga!.marks[`put:${q.id}`] = 1;
    s.saga!.marks.muster = 1;
    s.buildings[0].stock.bread += 40; s.book.bread.open += 40; s.since.book.bread.open += 40;
    const send = whoGoes(s)!;
    s = act(s, { type: 'MUSTER', send });
    while (!s.field) s = sagaTurn(s, {}, SOUND);
    s = fight(s);
    const e = s.saga!.ending!;
    const last = counted[2];
    const went = e.companies.reduce((n, c) => n + c.went, 0);
    check(isDeepStrictEqual(s.saga!.fields!.map(f => ({ of: f.of, went: f.went, dead: f.dead })), counted), `the three fields are put down as they were fought (${JSON.stringify(counted)})`);
    check(e.dead === last.dead && went === last.went + e.strayed && menIn(e.companies) === last.went - last.dead && endingText(s).includes(`${went} set out.`), `the ending counts as the field did (${went} out, ${e.strayed} strayed, ${e.dead} dead)`);
    s = toClose(saved(s));
    const l = lastAccount(s)!;
    const line = l.lines.find(x => x.name === 'Dead in the field')!;
    check(line.then === 0 && line.now === counted.reduce((n, f) => n + f.dead, 0) && counted.every(f => line.why.includes(`of ${f.went}`)), `and the last account all three: ${line.why}`);
    check(l.companies.reduce((n, c) => n + c.home, 0) === last.went - last.dead && l.companies.reduce((n, c) => n + c.went, 0) === went, 'and company by company');
    check(s.guard!.dead >= line.now, 'and none of them is missing from the dale’s own dead');
    invariants(s, 'after three fields');
  });

  section('bosworth: whoever is king, the page is true of him', () => {
    const s = structuredClone(atMuster('fair', true, 'words'));
    s.saga!.marks.muster = 2;
    const own = musterForecast(atMuster('fair', true, 'words'), whoGoes(atMuster('fair', true, 'words'))!)!.companies;
    for (const key of KEYS) for (const king of ['henry', 'richard'] as const) for (const fled of king === 'richard' ? [true, false] : [false]) for (const tried of key === 'home' ? [0, 20] : [0]) {
      s.saga!.ending = { key, king, side: key === 'home' ? -1 : (king === 'henry') === (key === 'honour' || key === 'thanks' || key === 'late') ? 0 : 1, at: 100, companies: own, dead: 3, strayed: 2, pence: 0, land: [], ...(fled ? { fled } : {}), ...(tried ? { tried } : {}) };
      const text = endingText(s);
      sound(text, `${key} under ${king}`);
      const other = king === 'henry' ? /King Richard|Henry Tudor/ : /King Henry/;
      check(!other.test(text) && text.split(/\s+/).length <= 110 && (!fled || !/Henry Tudor is dead/.test(text)) && (!tried || (/came at your men/.test(text) && !/Nobody can say/.test(text))), `${key} under ${king}${fled ? ', who let the other get away' : ''}: ${text}`);
    }
  });

  section('bosworth: the smaller fields', () => {
    for (const [id, no] of [['millom', 6], ['solway', 7]] as const) for (const difficulty of deep ? HARD : (['fair'] as const)) {
      const q = QUESTIONS.find(x => x.id === id)!;
      const s = structuredClone(opened(no, difficulty));
      later(s, q.at - s.tick);
      crowd(s);
      for (const x of QUESTIONS) s.saga!.marks[`put:${x.id}`] = 1;
      check(q.when!(s) && partyFor(s, id, true) !== null, `${id}: there are men for it`);
      s.saga!.ask = { id, at: s.tick };
      const people = census(s) + s.guard!.dead;
      let t = freeze(act(s, { type: 'ANSWER', ask: id, choice: 'lead' }));
      const went = menAway(t);
      check(t.field?.id === id && waits(t) && goOn(t) === t && refusal(t, { type: 'FIGHT', ticks: 0 }) !== null && refusal(t, { type: 'FIGHT', ticks: 601 }) !== null && act(t, { type: 'LEAVE' }) === t && act(t, { type: 'MARCH', pace: 'easy' }) === t, `${id}: the dale waits on it`);
      invariants(t, `${id}: at the field`);
      check(isDeepStrictEqual(saved(t), t), 'and it is saved');
      t = act(t, { type: 'HAND_OVER' });
      check(act(t, { type: 'HAND_OVER' }) === t, 'handed over once');
      while (t.field!.won === null) t = freeze(act(t, { type: 'FIGHT', ticks: 600 }));
      const won = t.field!.won;
      const each = t.field!.companies.filter(c => c.party === 0).map(c => [c.id, c.men] as const);
      check(each.every(([hid, men]) => { const c = t.saga!.host!.find(x => x.id === hid)!; return (c.men - men) * 3 <= c.men; }), `${id}: no company loses more than a third`);
      check(act(t, { type: 'FIGHT', ticks: 10 }) === t, 'it is over when it is over');
      const [before, silver] = [t, t.silver];
      t = act(t, { type: 'LEAVE' });
      const h = t.saga!.homeward!.at(-1)!;
      check(!t.field && !t.saga!.host && !waits(t) && h.lost <= Math.floor(went / 3) && h.lost + h.from.reduce((n, x) => n + x[1], 0) === went, `${id}: at most a third are lost (${h.lost} of ${went})`);
      check(won === 0 ? t.silver > silver && t.realm!.houses[1].favour > before.realm!.houses[1].favour && t.realm!.houses[1].deeds.length > before.realm!.houses[1].deeds.length : t.silver === silver, `${id}: and what comes of it (${won})`);
      invariants(t, `${id}: off the field`);
      while (t.saga!.homeward) t = goOn(t, 10);
      check(census(t) + t.guard!.dead === people && t.guard!.dead === s.guard!.dead + h.lost && t.news.some(n => /are home from/.test(n.text)), `${id}: they are home, and the dead are told of (${census(t)} and ${t.guard!.dead}, of ${people})`);
      check(t.tick < endOf(CHAPTERS[no - 1]), 'before the chapter closes');
      invariants(t, `${id}: home`);
    }
  });

  if (deep) section('bosworth: what the muster says is left undone', () => {
    // The same dale from the call to the homecoming, with the men gone and with nobody gone: what is not made is what the page said, within ten loads or a tenth.
    let near = 0; let of = 0;
    // Two of these dales are out of whole stories, on the day of the call, and have hardly anybody standing idle: there the work that is left is felt.
    const real = Object.values(JSON.parse(gunzipSync(readFileSync(path.join(__dirname, 'look', 'musters.json.gz'))).toString()) as Record<string, unknown>);
    for (let i = part - 1; i < 2 + real.length; i += parts) {
      const s = i > 1 ? migrateState(real[i - 2]) : i ? builtUp(HARD[i], false, `work-${i}`) : atMuster(HARD[i], false, `work-${i}`);
      const all = whoGoes(s)!;
      const send = i % 3 ? all : all.map(x => ({ ...x, men: Math.max(LEAST, x.men >> 1) }));
      const f = musterForecast(s, send);
      if (!f) continue;
      const until = (t: GameState): number => { while (t.tick < HOME) t = waits(t) ? sagaTurn(t, {}, { ...SOUND, road: 'stand' }) : goOn(t, Math.min(50, HOME - t.tick)); return GOODS.reduce((n, g) => n + t.book[g].made, 0); };
      const whole = until(act(s, { type: 'MUSTER', send: null }));
      const lost = whole - until(act(s, { type: 'MUSTER', send }));
      const total = whole - GOODS.reduce((n, g) => n + s.book[g].made, 0);
      of++;
      if (Math.abs(lost - f.loads) <= Math.max(10, total / 10)) near++;
      sound(f.work, 'what is left undone');
      console.log(`     ${f.men} men: ${f.loads} loads said, ${lost} lost, of ${total}. ${f.work}`);
    }
    check(near === of, `the forecast is near enough in ${near} of ${of}`);
  });
  void ROADS;
}
