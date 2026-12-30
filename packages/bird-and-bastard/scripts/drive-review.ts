/**
 * The year's review held to the books, over whole scripted years: a story, a long dale, and four houses at peace and at
 * war. The harness keeps its own count from outside, tick by tick where it must, and reads the figures back out of the
 * sentences, so a sentence that claims more than the books hold fails here.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { addedBy, foodOf } from '../src/sim/review';
import { figuresOf, verdict } from '../src/sim/yearfigures';
import { ACCOUNTS_KEPT } from '../src/sim/account';
import { busyHands, totalHands } from '../src/sim/logistics';
import { handsOf, kindRentOf, meanHeart, rentOf } from '../src/sim/manor';
import { processAction, refusal } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { FOOD, GOODS, GOOD_NAME, PRESETS, PRICE, SEASON, YEAR } from '../src/sim/rules';
import { manorsOf } from '../src/sim/land';
import { mostMen, raidTargets } from '../src/sim/war';
import { households } from '../src/sim/tick';
import type { Account, GameAction, GameState } from '../src/sim/types';
import { STEADY, playBot } from './bot';
import { growTurn } from '../src/sim/plan';
import { playWar } from './warplay';

/** Without a family: what is held here was measured before there were any. */
const HOUSES = { ...PRESETS.houses.setup, family: false };
type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const fresh = (seed: string, setup: unknown) => createInitialState('id', 'Dale', { seed, setup, createdAt: 1 });
const PENCE = /£(\d+)|(\d+)s\b|(\d+)d\b/g;
/** Every sum of money in a sentence, in pence. */
const sums = (t: string): number[] => (t.match(/(£\d+)?( ?\d+s\b)?( ?\d+d\b)?/g) ?? []).filter(x => /\d/.test(x)).map(x => [...x.matchAll(PENCE)].reduce((n, m) => n + Number(m[1] ?? 0) * 240 + Number(m[2] ?? 0) * 12 + Number(m[3] ?? 0), 0));

export function driveReview(section: Section, check: Check): void {
  let accounts = 0; let named = 0; let quiet = 0; let largest = 0;
  const kinds = new Set<string>();

  /** One account, against the state on the day it was made up and what the harness counted for itself. */
  function hold(s: GameState, a: Account, mine: Mine, at: string): void {
    const r = a.review!;
    accounts++;
    check(r, `${at}: there is a review`);
    if (!r) return;
    const bytes = JSON.stringify(r).length;
    largest = Math.max(largest, bytes);
    check(bytes < 1000, `${at}: a year's review is under 1 KB (${bytes})`);
    // Whoever comes on Michaelmas Day itself comes after the books are closed.
    const late = s.news.filter(n => n.tick === s.tick && n.text === 'A household has taken the empty cottage.').length;
    check(a.households === households(s) - late && (late > 0 || r.hands === s.buildings.reduce((n, b) => n + handsOf(b), 0) && r.heart === (s.setup.manor ? meanHeart(s) : -1)), `${at}: households, hands and contentment are the dale's`);
    const food = foodOf(a);
    const l = (g: string) => a.stock.find(x => x.good === g);
    check(food.eaten === r.eaten && food.made >= 0 && food.eaten >= 0, `${at}: food eaten is what went on the table`);
    const had = FOOD.reduce((n, g) => n + (l(g)?.had ?? 0) + (l(g)?.in ?? 0) - (l(g)?.sold ?? 0) - (l(g)?.lost ?? 0), 0);
    check(had + food.made - food.eaten === food.left, `${at}: food made less food eaten is the change in the stores (${had} ${food.made} ${food.eaten} ${food.left})`);
    // An oven with meal in it at Michaelmas has used it and not yet given it back; one burnt never will.
    const baked = FOOD.reduce((n, g) => n + (l(g)?.used ?? 0) - (l(g)?.lost ?? 0), 0) - r.eaten;
    check(Math.abs(baked - (l('bread')?.made ?? 0)) <= Math.max(1, s.buildings.filter(b => b.kind === 'bakehouse').length) + r.burnt, `${at}: what was used and not eaten was baked`);
    check(r.dead === mine.dead(s) && r.burnt === mine.burnt(s), `${at}: the dead and the burnt are counted once each`);
    check(Math.abs(r.idle - mine.idle()) <= 1, `${at}: idle hands (${r.idle}, ${mine.idle().toFixed(1)})`);
    check(r.did.length <= 4 && r.did.every((d, i) => Number.isInteger(d.worth) && (!i || Math.abs(d.worth) <= Math.abs(r.did[i - 1].worth))), `${at}: the weightiest first`);
    // The figures as they are printed, read back.
    const before = s.accounts[s.accounts.length - 2];
    const f = figuresOf(s, a, before);
    check(f.length >= 3 && f.length <= 6 && f.every(x => x.now && !/undefined|NaN|null|—/.test(JSON.stringify([x.now, x.under, x.then, x.change]).replace(/null/g, ''))), `${at}: five or six figures, all filled in`);
    check(f.every(x => before ? x.then !== undefined : x.then === undefined && x.change === undefined), `${at}: a first account is set against nothing`);
    const of = (id: string) => f.find(x => x.id === id);
    check(of('homes')!.now === String(a.households) && (!of('silver') || sums(of('silver')!.now)[0] === a.closed), `${at}: households and silver as the account has them`);
    if (before && of('silver')) check((sums(of('silver')!.change!)[0] ?? 0) === Math.abs(a.closed - before.closed), `${at}: the change in silver is the difference`);
    check(of('food')!.under === `${food.made} made, ${food.eaten} eaten`, `${at}: food as the stock has it`);
    if (of('raids')) check(sums(of('raids')!.now).concat(0)[0] === a.stock.reduce((k, x) => k + ((x.taken ?? 0) + (x.lost ?? 0)) * PRICE[x.good], 0), `${at}: what raiders cost is what the stock says`);
    check(/^[A-Z][^.?!]*\?$/.test(a.ask) && (!/\d/.test(a.ask) || /next wages/.test(a.ask)), `${at}: the question is a question and no more (${a.ask})`);
    check(!before || /^[A-Z].*\.$/.test(verdict(f)), `${at}: the year in a sentence`);
    if (r.did.length) named++; else quiet++;
    for (const d of r.did) {
      const w = `${at} ${a.year}: "${d.text}"`;
      check(/^[A-Z].*\.$/.test(d.text) && !/undefined|NaN|null|—|saved/.test(d.text), `${w} is a sentence`);
      const t = d.text;
      const n = [...t.matchAll(/(\d+)/g)].map(m => Number(m[1]));
      const good = GOODS.find(g => t.includes(` of ${GOOD_NAME[g]}`) || t.includes(`take ${GOOD_NAME[g]}.`) || t.includes(`bring ${GOOD_NAME[g]}.`));
      let m: RegExpExecArray | null;
      if ((m = /made (all )?(?:(\d+) of the )?(\d+ loads?|there was) of/.exec(t))) {
        kinds.add('workplace');
        const whole = l(good!)?.made ?? 0;
        const total = parseInt(m[3], 10) || 1;
        check(total === whole && (m[1] || Number(m[2]) < whole), `${w} agrees with the stock (${whole})`);
        check(d.worth <= a.stock.reduce((k, x) => k + x.made * addedBy(x.good), 0), `${w} is put at no more than the dale made`);
        const claimed = m[1] ? whole : Number(m[2]);
        const kind = s.buildings.filter(b => mine.made.get(b.id)?.[good!]).reduce((k, b) => Math.max(k, mine.sum(b.kind, good!, s)), 0);
        check(claimed <= kind, `${w} claims no more than the harness saw made at such doors (${kind})`);
      } else if (/leave to take/.test(t)) {
        kinds.add('sold');
        check(n[0] === (l(good!)?.sold ?? 0) - (l(good!)?.taken ?? 0) - mine.gave(good!) && sums(t)[0] <= a.purse.sales, `${w} agrees with what was sold`);
      } else if (/had the packmen bring/.test(t)) {
        kinds.add('bought');
        check(n[0] <= l(good!)!.in && sums(t)[0] <= a.purse.bought, `${w} agrees with what was bought`);
      } else if (/on terms you gave/.test(t)) {
        kinds.add('terms');
        const silver = /paid ((?:£\d+ ?)?(?:\d+s ?)?(?:\d+d)?)/.exec(t)?.[1].trim();
        check(!silver || sums(silver)[0] <= a.purse.rents && sums(silver)[0] % rentOf(s) === 0, `${w} is within the rents`);
        const oats = /(\d+) loads of oats/.exec(t);
        check(!oats || Number(oats[1]) <= l('oats')!.in && Number(oats[1]) % kindRentOf(s) === 0, `${w} is within the oats that came in`);
      } else if (/took in/.test(t)) {
        kinds.add('cottages');
        check(sums(t).every(x => x <= a.purse.fines), `${w} is within the fines`);
      } else if (/wages/.test(t)) {
        kinds.add('wages');
        check(d.worth > 0 || sums(t)[0] <= a.purse.wages, `${w} is within the wages`);
      } else if (/levy kept men/.test(t)) {
        kinds.add('levy');
        check(/cannot say/.test(t) && d.worth < 0 && Math.abs(n[0] - (mine.levy * 50 * 365) / YEAR) <= 80, `${w} is the days men were away (${Math.round((mine.levy * 50 * 365) / YEAR)})`);
      } else if (/gates were shut/.test(t)) { kinds.add('gates'); check(/cannot say/.test(t) && d.worth < 0, `${w} says what is not known`); }
      else if (/strong hand this year/.test(t)) {
        kinds.add('raid');
        check(sums(t)[0] === a.stock.reduce((k, x) => k + (x.won ?? 0) * PRICE[x.good], 0), `${w} is what was won`);
      } else if (/gifts worth/.test(t)) { kinds.add('gift'); check(sums(t)[0] === -d.worth, `${w} is what was given`); }
      else if (/went to law/.test(t)) { kinds.add('law'); check(sums(t)[0] === a.purse.law, `${w} is the law's line`); }
      else if (/sickness took/.test(t)) { kinds.add('sickness'); check(n[0] === mine.dead(s) && /nobody can say/.test(t), `${w} is the dead`); }
      else if (/made nothing/.test(t)) { kinds.add('nothing'); check(d.worth < 0, `${w} is a cost`); }
      else kinds.add(/household.? on it|nobody on it/.test(t) ? 'land' : /road open/.test(t) ? 'road' : /path I spoke/.test(t) ? 'path' : /rents/.test(t) ? 'rents' : /married/.test(t) ? 'married' : `? ${t}`);
    }
  }

  /** The harness's own count of a year, from outside. */
  class Mine {
    made = new Map<number, Partial<Record<string, number>>>();
    levy = 0;
    private free = 0; private looks = 0;
    private dead0; private burnt0;
    private given: Partial<Record<string, number>> = {};
    constructor(s: GameState) { this.dead0 = s.chapter.dead + (s.guard?.dead ?? 0); this.burnt0 = s.guard?.burnt ?? 0; }
    dead = (s: GameState) => s.chapter.dead + (s.guard?.dead ?? 0) - this.dead0;
    burnt = (s: GameState) => (s.guard?.burnt ?? 0) - this.burnt0;
    idle = () => (this.looks ? this.free / this.looks : 0);
    gave = (g: string) => this.given[g] ?? 0;
    sum = (kind: string, g: string, s: GameState) => s.buildings.filter(b => b.kind === kind).reduce((n, b) => n + (this.made.get(b.id)?.[g] ?? 0), 0);
    /** `was` and `s` are a tick apart, or `step` apart where only the looks are wanted. */
    look(was: GameState, s: GameState): void {
      if (s.tick % 50 === 0 && s.tick !== was.tick) {
        this.looks++;
        if (!s.guard?.shut) this.free += Math.max(0, totalHands(s) - busyHands(s));
        if (s.guard) for (const m of [s.guard.men, s.guard.away]) this.levy += m.bill + m.bow + m.horse;
      }
      for (const g of GOODS) {
        // Sold on a day no packman came: given away, or gone with land.
        const n = s.book[g].sold - was.book[g].sold;
        if (n && s.purse.sales === was.purse.sales) this.given[g] = (this.given[g] ?? 0) + n;
      }
    }
    /** Whose work was it? Told from outside only where one building of a kind can have done it, so watch each kind's whole. */
    kindMade(was: GameState, s: GameState): void {
      for (const g of GOODS) {
        const n = s.book[g].made - was.book[g].made;
        if (!n) continue;
        // Laid to every building that might have made it: an upper bound, and never less than the truth.
        for (const b of s.buildings) if (b.up) { const m = this.made.get(b.id) ?? {}; m[g] = (m[g] ?? 0) + n; this.made.set(b.id, m); }
      }
    }
  }

  function watch(name: string, start: GameState, play: (s: GameState, each: (s: GameState) => void) => GameState): GameState {
    let was = start;
    let mine = new Mine(start);
    let seen = start.accounts[start.accounts.length - 1]?.tick ?? 0;
    return play(start, s => {
      const a = s.accounts[s.accounts.length - 1];
      if (a && a.tick !== seen) {
        seen = a.tick;
        // Everything but the last tick belongs to the year gone, and the players below stop on the day itself.
        check(a.tick === s.tick, `${name}: the harness was there on the day`);
        mine.look({ ...was, tick: s.tick }, s);
        mine.kindMade(was, s);
        hold(s, a, mine, name);
        check(s.accounts.length <= ACCOUNTS_KEPT, `${name}: ten years are kept`);
        mine = new Mine(s);
        // The look on Michaelmas Day itself is the new year's.
        mine.look({ ...s, tick: -1 }, s);
      } else { mine.look(was, s); mine.kindMade(was, s); }
      const book = s.year!;
      check(book && JSON.stringify(book).length < 1800, `${name}: the notes of a year stay small`);
      check(!s.realm || s.realm.houses.every(h => !h.dale.year), `${name}: no neighbour's year is noted`);
      was = s;
    });
  }
  /** Any player, looked at every fifty ticks. */
  const stepped = (turn: (s: GameState, until: number) => GameState, end: number) => (s: GameState, each: (s: GameState) => void): GameState => {
    while (s.status === 'active' && s.tick < end) { const t = turn(s, s.tick + 50); if (t.tick === s.tick) return t; s = t; each(s); }
    return s;
  };

  section('the review: every figure is in the books', () => {
    let last: GameState | null = null;
    for (const [i, plan] of [STEADY, { ...STEADY, tenure: 'customary' as const, wage: 'good' as const }, { ...STEADY, tenure: 'husbandman' as const, wage: 'none' as const, choice: 'open' as const }].entries()) {
      last = watch(`story ${i}`, fresh(`v${i}`, { mode: 'story', difficulty: 'gentle' }), (s, each) => playBot(s, 6 * YEAR, plan, each));
      check(last.accounts.length >= 5 || last.result === 'lost', `story ${i}: the years went by`);
    }
    watch('plain', fresh('v4', { ...PRESETS.plain.setup, size: 'hamlet' }), (s, each) => playBot(s, 2 * YEAR, STEADY, each));
    const memo = {};
    // The planner looks at its dale every hundred ticks; the harness every fifty.
    const long = watch('long', fresh('q4', PRESETS.long.setup), stepped((s, to) => (s.tick % 100 === 0 ? playGrowOnce(s, memo, to) : processAction(s, { type: 'ADVANCE', ticks: 50 })), 6.6 * YEAR));
    check(long.accounts.length === 7, 'the long dale has its seven accounts');
    const war = {};
    for (const [name, conflict, way] of [['four houses', false, 'ready'], ['four houses at war', true, 'raider']] as const) {
      const m = conflict ? war : {};
      const s = watch(name, fresh('h1', { ...HOUSES, conflict }), (x, each) => playWar(x, (conflict ? 7.6 : 2.6) * YEAR, way, m, each, 50));
      for (const a of s.accounts) check(a.review && a.ask.endsWith('?'), `${name}: every year has its review and its question`);
    }
    const odd = [...kinds].filter(k => k.startsWith('?'));
    check(!odd.length, `every sentence is of a kind the harness knows (${odd.slice(0, 2)})`);
    console.log(`     ${accounts} years, ${named} with a decision named and ${quiet} without; the largest ${largest} bytes; kinds: ${[...kinds].sort().join(', ')}`);
    check(named > accounts / 2 && kinds.size >= 7, 'most years have something to say, and not always the same thing');
  });

  section('the review: orders and what is said of them', () => {
    const at = (s: GameState, k: string) => s.year!.notes.filter(n => n.k === k).length;
    let s = playBot(fresh('w1', { mode: 'story', difficulty: 'gentle' }), 200);
    const quiet = processAction(s, { type: 'ADVANCE', ticks: 300 });
    const good = processAction(s, { type: 'TERMS', wage: 'good', rent: 'high' });
    check(at(good, 'wage') === 1 && at(good, 'rent') === 1 && at(s, 'wage') === 0, 'a change of terms is noted, on a copy');
    check(at(processAction(good, { type: 'TERMS', wage: 'custom', rent: 'custom' }), 'rent') === 0, 'and one put back is forgotten');
    // Raised for three quarter days and put back: what it cost is said, and that it weighs nothing now.
    let w = processAction(processAction(s, { type: 'ADVANCE', ticks: 2 * SEASON + 10 - s.tick }), { type: 'TERMS', wage: 'good', rent: s.terms.rent });
    w = processAction({ ...w, silver: w.silver + 400, purse: { ...w.purse, received: w.purse.received + 400 } }, { type: 'ADVANCE', ticks: 3 * SEASON });
    w = processAction(w, { type: 'TERMS', wage: s.terms.wage, rent: s.terms.rent });
    w = processAction(w, { type: 'ADVANCE', ticks: SEASON });
    const said = w.accounts.flatMap(x => x.review?.did.map(d => d.text) ?? []).filter(x => /wages/.test(x));
    check(said.length > 0 && said.every(x => !/ 0 /.test(x) && /for a time.*as they did before/.test(x)), `a change taken back is told as one (${said.join(' ')})`);
    const sold = processAction(processAction(s, { type: 'TRADE', good: 'fish', sell: 4, buy: 0 }), { type: 'TRADE', good: 'fish', sell: -1, buy: 0 });
    check(at(sold, 'sell') === at(s, 'sell'), 'so is an order to sell, taken back before anybody came');
    // An extra record is an extra record: with the book torn out, the dale goes on the same.
    const { year: _, ...without } = s;
    const strip = (x: GameState) => { const { year: _y, accounts, ...rest } = x; return { ...rest, accounts: accounts.map(({ review: _r, ask: _a, ...a }) => a) }; };
    const torn = processAction(without as GameState, { type: 'ADVANCE', ticks: 1400 });
    check(isDeepStrictEqual(strip(torn), strip(processAction(s, { type: 'ADVANCE', ticks: 1400 }))), 'the notes change no play and no dice');
    check(torn.accounts[0].review?.part && !quiet.accounts.length, 'a book begun part way through a year says so');

    // The path the reeve named, and what was done about it.
    let t = playBot(fresh('a1', { mode: 'story' }), YEAR + 2 * SEASON, { ...STEADY, tenure: 'customary', wage: 'good', spaced: false });
    const named = t.year!.notes.find(n => n.k === 'path');
    if (named?.k === 'path') {
      const u = processAction(t, { type: 'SPACE', road: named.ids[0] });
      const p = u.year!.notes.find(n => n.k === 'path');
      if (u !== t) check(p?.k === 'path' && p.how === 'flags' && p.ids.length > 1 && p.ids.every(id => u.roads.some(r => r.id === id)), 'the parts of a path are followed as the path was');
      check(processAction(t, { type: 'REMOVE_ROAD', road: named.ids[0] }).year!.notes.every(n => n.k !== 'path'), 'and one taken up is forgotten');
    }

    // Any steps, and through a save.
    t = playBot(fresh('w2', { mode: 'story', difficulty: 'gentle' }), 1100);
    let a = t; let b = t;
    a = processAction(a, { type: 'ADVANCE', ticks: 360 });
    for (let k = 0; k < 360; k++) b = processAction(b, { type: 'ADVANCE', ticks: 1 });
    check(isDeepStrictEqual(a, b), 'the same notes and the same review in any steps');
    a = playBot(t, YEAR + 1100);
    a = processAction({ ...a, accounts: Array.from({ length: ACCOUNTS_KEPT }, () => a.accounts[0]) }, { type: 'ADVANCE', ticks: 200 });
    check(a.accounts.length === ACCOUNTS_KEPT && a.accounts[ACCOUNTS_KEPT - 1].year === 1346, 'ten years are kept, and no more');
    s = playWar(fresh('h2', HOUSES), 2.4 * YEAR, 'ready');
    const back = migrateState(json(packState(s)));
    check(isDeepStrictEqual(back, json(s)) && isDeepStrictEqual(json(processAction(back, { type: 'ADVANCE', ticks: 700 })), json(processAction(s, { type: 'ADVANCE', ticks: 700 }))), 'a valley and its notes go through a save');
  });

  /** A year with everything in it: men called and kept, gates shut, gifts sent, land bought or walled, and a raid. */
  function warYear(s: GameState): void {
    s = structuredClone(s);
    let given: string[] = [];
    const order = (a: GameAction): void => { if (refusal(s, a) === null) { s = processAction(s, a); given.push(a.type); } };
    const l = manorsOf(s);
    s.silver += 4000; s.purse.received += 4000; s.since.silver += 4000; s.since.purse.received += 4000;
    order({ type: 'GIFT', house: 1, good: null, n: 240 });
    for (const m of l.manors) if (!given.includes('BUY')) order({ type: 'BUY', manor: m.id });
    for (const m of l.manors) if (!given.includes('WALL')) order({ type: 'WALL', manor: m.id });
    for (const m of l.manors) if (!given.includes('SUE')) order({ type: 'SUE', manor: m.id });
    order({ type: 'SHUT', shut: false });
    const men = mostMen(s);
    order({ type: 'LEVY', men: { bill: Math.min(8, men.bill), bow: men.bill ? 0 : Math.min(8, men.bow), horse: 0 }, manors: null });
    check(given.includes('LEVY'), 'a levy can be called on it');
    let n = 0;
    const all: string[] = [];
    watch('a year of war', s, stepped((x, to) => {
      s = x; given = [];
      n++;
      if (n === 4) for (const h of [1, 2, 3]) if (!given.length) for (const b of raidTargets(s, h).slice(0, 6)) if (!given.length) order({ type: 'RAID', house: h, target: b.id, men: s.guard!.men, aim: 'lift' });
      if (n === 20) order({ type: 'SHUT', shut: true });
      if (n === 23) order({ type: 'SHUT', shut: false });
      all.push(...given);
      const u = processAction(s, { type: 'ADVANCE', ticks: to - x.tick });
      const a = u.accounts[u.accounts.length - 1];
      if (n === 48) for (const d of a.review!.did) all.push(d.text);
      return u;
    }, s.tick + YEAR));
    check(all.includes('RAID'), 'a raid can be sent');
    check(all.some(x => /levy kept|courts and/.test(x)), 'and a year of war is weighed as one');
  }

  section('the review: what raiders cost reads as sense, whatever it was', () => {
    const s = playWar(fresh('h1', HOUSES), 2.6 * YEAR, 'ready');
    const last = s.accounts[s.accounts.length - 1];
    const year = (dead: number, burnt: number, n: number, whole = true): Account => ({ ...last, whole, review: { ...last.review!, dead, burnt }, stock: last.stock.map((l, i) => { const { taken: _t, lost: _l, ...r } = l; return i || !n ? r : { ...r, taken: n }; }) });
    const all = [0, 1, 2].flatMap(d => [0, 1, 2].flatMap(b => [0, 1, 3].map(n => [d, b, n] as const)));
    for (const now of all) for (const then of all) {
      const f = figuresOf(s, year(...now), year(...then)).find(x => x.id === 'raids');
      if (!f) { check([...now, ...then].every(x => !x), `${now} after ${then}: is left out only when there was nothing`); continue; }
      const w = JSON.stringify(f);
      for (const [[d, b, n], big, small] of [[now, f.now, f.under], [then, f.then!, f.thenUnder]] as const) {
        const t = [big, small].filter(Boolean).join(', ');
        check(t.includes('dead') === d > 0 && t.includes('burnt') === b > 0 && t.includes('load') === n > 0 && (!d || t.includes(`${d} dead`)) && (!b || t.includes(b === 1 ? '1 roof burnt' : `${b} roofs burnt`)) && (!n || t.includes(n === 1 ? '1 load' : `${n} loads`)), `${w} says all that was lost`);
        check((big === 'nothing') === (!d && !b && !n) && (big !== 'nothing' || !small), `${w} says nothing only of nothing`);
      }
      const same = now.every((x, i) => x === then[i]);
      check(same ? f.tone === 'same' && f.change === '' : f.tone !== 'same' && /^[+−]/.test(f.change!), `${w}: no change only when there was none`);
    }
    check(figuresOf(s, year(1, 0, 0), year(0, 0, 0)).find(x => x.id === 'raids')!.now === '1 dead', 'a year with a man dead says so first');
  });

  section('the review: saves from before it', () => {
    for (const f of ['s_v3', 's_sum', 's_big', 'war_peace', 'war_raid']) {
      const raw = JSON.parse(gunzipSync(readFileSync(path.join(__dirname, 'look', `${f}.json.gz`))).toString('utf8'));
      let s = migrateState(raw);
      check(isCurrentShape(s) && !s.year, `${f} opens as it was`);
      const old = s.accounts.length;
      for (const a of s.accounts) { const x = foodOf(a); check(!a.review && x.made >= 0 && x.eaten >= 0 && a.ask, `${f}: an account of before can still be read`); }
      // Some are only opened: a year of each is a long time to wait for nothing new.
      if (f === 's_big' || f === 's_sum' || f === 'war_peace') { check(processAction(s, { type: 'ADVANCE', ticks: 1 }).year, `${f}: and begins to keep notes`); continue; }
      const to = (Math.floor((s.tick - 2 * SEASON) / YEAR) + 1) * YEAR + 2 * SEASON;
      s = processAction(s, { type: 'ADVANCE', ticks: to - s.tick });
      const a = s.accounts[s.accounts.length - 1];
      check(s.status !== 'active' || (s.accounts.length === Math.min(old + 1, ACCOUNTS_KEPT) && a.review?.part && a.ask.endsWith('?')), `${f}: plays on to a review of its own`);
      if (f.startsWith('war')) warYear(s);
    }
  });
}
/** The planner's turn and half its hundred ticks. */
function playGrowOnce(s: GameState, memo: Record<string, number>, to: number): GameState {
  return processAction(growTurn(s, memo), { type: 'ADVANCE', ticks: to - s.tick });
}
