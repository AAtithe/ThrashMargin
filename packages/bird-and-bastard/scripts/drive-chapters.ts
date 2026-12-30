/**
 * The seven chapters, the lords and the indentures, held to what they say (inside `npm run drive:bird`; `--only chapters` runs these alone).
 * Every question is asked and every answer given, and each effect it states is looked for in the state; every gate refuses
 * before its year and allows after; the words fit a phone. The deep run plays whole stories (scripts/saga.ts) and holds the
 * land, the advice and the books at every look.
 */
import { isDeepStrictEqual } from 'node:util';
import { advise, wayOn } from '../src/sim/advice';
import { CHAPTERS, DEARER, chapterTick, closesAt, endOf, EARNEST, PONSONBY, aimText, havenSays, havens, kept, lookouts, openingOf, woolOver, aimsOf, answerRefusal, judge, kindSoon, landOpen, landSoon, lastAim, lyingEmpty, openChapter, overlord, promised, promisedPrice, questionOf, tickOf, tooSoon, whyJudged } from '../src/sim/chapters';
import { CALLED, loafCosts, musterOf } from '../src/sim/bosworth';
import { menGone } from '../src/sim/company';
import { WASTE, manorsOf } from '../src/sim/land';
import { inStore } from '../src/sim/logistics';
import { FEE, LORDS, NEW_YEAR, lordAsks, lordGives, lordName, lordOf, taxed, wordInCourt } from '../src/sim/lords';
import { objectives } from '../src/sim/objectives';
import { processAction, refusal } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { QUESTIONS } from '../src/sim/questions';
import { borders, dales, priceOf } from '../src/sim/realm';
import { FOOD, GOODS, HAVEN_LOADS, HAVEN_PRICE, PRESETS, QUAY_LOADS, SEASON, YEAR, plagueOf } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { draft, waits } from '../src/sim/tick';
import { INDENTURE, count, keepMost, noMen } from '../src/sim/war';
import { sendRiders, turnOf } from '../src/sim/warfare';
import { STORY } from '../src/sim/pielbase';
import type { Band, GameAction, GameState, Kind } from '../src/sim/types';
import { COUNSEL_COST, SUIT_COST, oddsOf } from '../src/sim/realm';
import { goBy } from '../src/sim/between';
import { money } from '../src/sim/money';
import { loadsAVisit, priceOf as priceOfGood, rentOf } from '../src/sim/manor';
import { heartsSaid, said, type Who } from './said';
import { fitAll, fitOnly } from './drive-wings';
import { needs } from '../src/sim/wings';
import { SOUND, playChapter, playSaga, sagaTurn, type Chooser } from './saga';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const begin = (difficulty = 'gentle', seed = 'ch') => createInitialState('ch', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 });
const give = (d: GameState, silver: number, n = 60) => { d.silver += silver; d.purse.sales += silver; d.since.purse.sales += silver; for (const g of GOODS) { d.buildings[0].stock[g] += n; d.book[g].open += n; d.since.book[g].open += n; } };
/** Everything with a time to it moved on, as if the years between had only been waited through. */
export function later(s: GameState, by: number): void {
  for (const d of dales(s)) {
    d.tick += by;
    for (const b of d.buildings) { if (b.due > 0) b.due += by; if (b.masonAt) b.masonAt += by; b.eat += b.kind === 'cottage' ? by : 0; b.fire += b.kind === 'cottage' ? by : 0; b.since += by; }
    for (const w of d.walkers) { w.t0 += by; w.t1 += by; }
    for (const r of d.roads) if (r.c) { r.c.t0 += by; r.c.t1 += by; r.c.busy += by; }
    d.saplings = d.saplings.map(p => [p[0], p[1] + by]);
  }
}
/** A dale with twelve full cottages and full stores at the opening of a chapter, its neighbours with it. */
export function opened(no: number, difficulty = 'gentle', silver = 24000): GameState {
  const s = structuredClone(begin(difficulty));
  for (const d of dales(s)) { give(d, silver); for (const b of d.buildings) if (b.kind === 'cottage') { b.adults = 3; b.heart = 60; } }
  s.tier = no > 1 ? 2 : 0;
  for (let k = 2; k <= no; k++) { later(s, tickOf(CHAPTERS[k - 1].from) - s.tick); openChapter(s, k); }
  return s;
}
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
const act = (s: GameState, a: GameAction) => processAction(s, a);
/** Three households under every roof, and nine pairs of hands. */
export function crowd(s: GameState): void { for (const b of s.buildings) if (b.kind === 'cottage') { b.level = 3; b.homes = 3; b.adults = 9; } }
/** Grown men of the dale who are away on a field or the way home from one, or dead of it and not yet told of. */
export const menAway = (s: GameState): number => [...(s.march?.companies ?? []), ...(s.saga?.host ?? [])].reduce((n, c) => n + c.from.reduce((k, r) => k + r[1], 0), 0) + (s.saga?.homeward ?? []).reduce((n, h) => n + h.lost + h.from.reduce((k, r) => k + r[1], 0), 0);
/** The muster called in a small dale with full cottages, and men who can shoot. */
export function calledOut(difficulty = 'gentle', silver = 24000): GameState {
  const s = opened(8, difficulty, silver);
  later(s, CALLED - s.tick);
  for (const x of QUESTIONS) if (!x.road) s.saga!.marks[`put:${x.id}`] = 1;
  crowd(s);
  s.guard!.practice = 100;
  s.saga!.marks.muster = 1;
  return s;
}
/** On the road, with this put to you, and ten loads of bread left unless it is the bread that is asked about. */
function roadAt(id: string, difficulty: string, silver: number): GameState {
  const c = calledOut(difficulty, silver);
  const s = structuredClone(act(c, { type: 'MUSTER', send: [{ manor: musterOf(c).rows.find(r => r.arm === 'bow')!.manor, arm: 'bow', men: 8 }] }));
  s.saga!.marks[`put:${id}`] = 1;
  s.saga!.ask = { id, at: s.tick };
  Object.assign(s.march!, { day: { sands: 1, loaf: 2, king: 3, cousin: 4, tudor: 5 }[id], bread: id === 'loaf' ? 0 : 10, heart: 50 });
  s.saga!.marks['loaf:2'] = 1;
  return s;
}
/** A question put, on the day it would be. */
function asked(id: string, difficulty = 'gentle', silver = 24000): GameState {
  const q = QUESTIONS.find(x => x.id === id)!;
  if (q.road) return roadAt(id, difficulty, silver);
  const s = opened(q.chapter, difficulty, silver);
  later(s, q.at - s.tick);
  // A haven of his own, for a man who is asked what he will pay for the use of it.
  if (id === 'dues') { const x = manorsOf(s).manors.find(m => m.name === 'Ponsonby'); if (x) { s.realm!.owner[x.id] = 0; s.holds = [...s.holds!, x.id].sort((p, q2) => p - q2); } }
  if (id === 'millom' || id === 'solway') crowd(s);
  if (id === 'berwick') s.guard!.kept = { men: 8, ready: 0 };
  s.saga!.ask = { id, at: s.tick };
  for (const x of QUESTIONS) s.saga!.marks[`put:${x.id}`] = 1;
  return s;
}
const hearts = (s: GameState) => s.buildings.filter(b => b.homes > 0).map(b => b.heart);
const adults = (s: GameState) => s.buildings.reduce((n, b) => n + b.adults, 0);
/** What each answer is held to: change in silver, standing, hearts, favour by house, and lords; and anything else. `any`: decided by dice. */
interface Told { silver?: number | ((a: GameState) => number); standing?: number; hearts?: number; favour?: Partial<Record<1 | 2 | 3, number>>; lords?: Partial<Record<'gloucester' | 'stanley' | 'crown', number>>; also?: (a: GameState, b: GameState) => boolean }
const same = (): boolean => true;
const TOLD: Record<string, Record<string, Told>> = {
  tofts: {
    both: { silver: -240, also: (a, b) => b.holds!.length === a.holds!.length + 2 }, one: { silver: -120, also: (a, b) => b.holds!.length === a.holds!.length + 1 }, none: { also: (a, b) => b.holds!.length === a.holds!.length },
  },
  terms: {
    ease: { hearts: 12, also: (_, b) => b.terms.rent === 'low' && !!refusal(b, { type: 'TERMS', wage: b.terms.wage, rent: 'custom' })?.includes('1370') && refusal(b, { type: 'TERMS', wage: 'good', rent: 'low' }) === null },
    land: { also: (a, b) => b.buildings.filter(x => x.tenure === 'customary').length === a.buildings.filter(x => x.tenure === 'customary').length + 4 }, custom: { hearts: -15 },
  },
  sheep: { sheep: { also: (_, b) => b.saga!.marks.clothiers === 4 }, plough: { standing: 3, also: (a, b) => inStore(b, 'oats') === inStore(a, 'oats') + 12 && b.book.oats.in === a.book.oats.in + 12 } },
  wage: { asked: { silver: -60, hearts: 6, also: (_, b) => b.terms.wage === 'good' }, law: { standing: 5, hearts: -6, also: (_, b) => b.terms.wage === 'custom' && !!refusal(b, { type: 'TERMS', wage: 'good', rent: 'custom' })?.includes('1370') } },
  ponsonby: {
    seal: { silver: -EARNEST, also: (_, b) => priceOf(b, promised(b)) === PONSONBY[b.setup.difficulty] - EARNEST && refusal(b, { type: 'BUY', manor: promised(b) }) === null }, wait: { also: (_, b) => priceOf(b, promised(b)) === PONSONBY[b.setup.difficulty] + DEARER && b.realm!.sale.some(x => x.manor === promised(b)) },
  },
  fellwatch: {
    lookout: { also: (a, b) => adults(a) - adults(b) === 6 && lookouts(b) }, hire: { silver: -240, also: (_, b) => b.saga!.marks.fellwatch === 1 }, old: {},
  },
  ransom: { pay: { silver: -240, hearts: 4, also: (a, b) => adults(a) === adults(b) }, half: { silver: -120, also: (a, b) => adults(a) - adults(b) < 2 }, no: { hearts: -6, also: (a, b) => adults(a) - adults(b) === 1 } },
  france: { men: { silver: 480, standing: 6, also: (a, b) => adults(a) - adults(b) === 6 && menGone(b) === 6 }, silver: { silver: -360 }, none: { standing: -8 } },
  dues: { share: { favour: { 1: 15 }, also: (_, b) => b.saga!.marks.dues === 1 }, once: { silver: -600, favour: { 1: 5 }, also: (a, b) => b.realm!.houses[0].dale.silver === a.realm!.houses[0].dale.silver + 600 }, refuse: { favour: { 1: -20 } } },
  france2: { men: { silver: 720, standing: 6, also: (a, b) => adults(a) - adults(b) === 6 }, silver: { silver: -360 }, none: { standing: -8 } },
  egremont: { egremont: { silver: -360, standing: 8, favour: { 2: -8 }, also: (_, b) => b.saga!.marks.unrest === 50 }, hudleston: { standing: -10, favour: { 2: 10 }, also: (_, b) => b.saga!.marks.unrest === 150 }, none: { standing: -3, favour: { 2: -3 } } },
  abbey: { serjeant: { also: (_, b) => b.realm!.suits.length === 1 && b.realm!.suits[0].counsel }, attorney: { also: (_, b) => b.realm!.suits.length === 1 && !b.realm!.suits[0].counsel }, settle: { silver: -960, favour: { 3: 10 }, also: (_, b) => !b.realm!.suits.length } },
  guests: { open: { silver: -300, hearts: 6, standing: 6 }, plain: { silver: -120, standing: 1 }, shut: { hearts: -4, standing: -5 } },
  match: { feast: { silver: 1440 - 480, favour: { 2: 15 }, also: (_, b) => b.realm!.houses[1].wed === b.tick }, quiet: { silver: 720 - 120, favour: { 2: -5 }, also: (_, b) => b.realm!.houses[1].wed === b.tick }, no: { favour: { 1: 10, 2: -15 }, also: (_, b) => !b.realm!.houses[1].wed } },
  badge: { warwick: { standing: -10, lords: { gloucester: 15, crown: 5 } }, stanley: { lords: { stanley: 15, gloucester: -5 } }, none: { standing: 8, lords: { gloucester: -5, crown: -5 } } },
  henry: { shelter: { standing: 12, also: (a, b) => [0, -20].includes(lordOf(b, 'crown')!.favour - lordOf(a, 'crown')!.favour) }, report: { silver: 480, standing: -15, hearts: -6, lords: { crown: 15 } }, nothing: { hearts: -2 } },
  fee: { take: { silver: 480, lords: { gloucester: 18, stanley: -9 } }, ask: { silver: 240, lords: { gloucester: 8, stanley: 2 } }, no: { lords: { stanley: 12, gloucester: -6 } } },
  berwick: { men: { lords: { gloucester: 10, stanley: 10, crown: 5 }, also: (a, b) => adults(a) - adults(b) === 6 }, kept: { lords: { gloucester: 10, stanley: 10, crown: 5 }, also: (a, b) => b.guard!.kept!.men === a.guard!.kept!.men - 1 }, none: { lords: { gloucester: -12, stanley: -4 } } },
  millom: {
    lead: { also: (a, b) => { const n = menAway(b); return !!b.field && b.field.id === 'millom' && n >= 24 && adults(a) - adults(b) === n && b.field.companies.filter(c => c.party === 0).reduce((k, c) => k + c.men, 0) === n; } },
    sent: { favour: { 1: -4, 2: 5 }, also: (a, b) => !b.field && adults(a) - adults(b) === menAway(b) && menAway(b) >= 12 }, none: { favour: { 1: 5, 2: -8 } },
  },
  solway: {
    lead: { also: (a, b) => !!b.field && b.field.id === 'solway' && adults(a) - adults(b) === menAway(b) && menAway(b) >= 24 }, sent: { favour: { 2: 4 }, lords: { gloucester: 4 }, also: (a, b) => adults(a) - adults(b) === menAway(b) }, none: { favour: { 2: -6 }, lords: { gloucester: -4 } },
  },
  array: { list: { lords: { crown: 8, stanley: -4 } }, arms: { silver: -960, lords: { crown: 3 }, also: (a, b) => inStore(b, 'arms') === inStore(a, 'arms') + 8 && b.book.arms.in === a.book.arms.in + 8 }, short: { hearts: 3, lords: { crown: -5 } } },
  loan: { whole: { silver: -960, lords: { crown: 10 } }, part: { silver: -240, lords: { crown: 2 } }, none: { lords: { crown: -8 } } },
  ready: { ready: { hearts: -4, lords: { crown: 2 }, also: (_, b) => b.saga!.marks.ready === 1 }, hay: { hearts: 2, lords: { crown: -3 }, also: (a, b) => inStore(b, 'hay') === inStore(a, 'hay') + 8 } },
  sands: { sands: { also: (a, b) => b.march!.miles === a.march!.miles && [0, 6].includes(a.march!.heart - b.march!.heart) && [0, 2].includes(a.march!.bread - b.march!.bread) && (a.march!.heart === b.march!.heart) === (a.march!.bread === b.march!.bread) }, kendal: { also: (a, b) => b.march!.miles === a.march!.miles + 10 && b.march!.bread === a.march!.bread } },
  king: { word: { lords: { crown: 10, stanley: -5 }, also: (_, b) => b.saga!.marks['word:richard'] === 1 }, road: {}, none: { lords: { crown: -10 }, also: (a, b) => b.march!.heart === a.march!.heart + 4 } },
  cousin: { stand: { lords: { stanley: 8 }, also: (a, b) => b.march!.heart === a.march!.heart - 3 }, bread: { lords: { stanley: 14 }, also: (a, b) => b.march!.bread === a.march!.bread - 3 }, show: { lords: { crown: 12, stanley: -25 } } },
  tudor: { word: { also: (a, b) => b.march!.heart === a.march!.heart + 3 && b.saga!.marks['word:henry'] === 1 }, keep: {}, send: { lords: { crown: 10, stanley: -6 } } },
  loaf: { buy: { silver: a => -loafCosts(a), also: (a, b) => b.march!.bread > a.march!.bread && !b.saga!.ask && b.book.bread.in - a.book.bread.in === b.march!.bread - a.march!.bread }, half: { also: (_, b) => b.march!.half } },
  lathom: { tell: { lords: { stanley: 14, gloucester: -7 } }, show: { lords: { gloucester: 14, stanley: -7 } }, weather: { also: same } },
};

/** The questions there is ground for: a build without the Western Lakes has no empty land in it. */
const ASKED = QUESTIONS.filter(q => q.id !== 'tofts' || lyingEmpty(opened(2)).length > 0);

export function driveChapters(section: Section, check: Check, invariants: (s: GameState, at: string) => void, deep: boolean, part = 1, parts = 1): void {
  section('chapters: the words fit a phone', () => {
    const plain = (t: string, at: string) => check(t.trim().length > 0 && !/—|undefined|NaN|null|  |\btenant right\b/.test(t) && /[.?]$/.test(t.trim()), `${at} is badly put: ${t}`);
    for (const c of CHAPTERS.slice(0, STORY)) {
      check(words(c.opening) <= 90, `${c.title} opens in ninety words (${words(c.opening)})`);
      plain(c.opening, `the opening of ${c.title}`); plain(c.note, `the note of ${c.title}`);
      check(/Recorded:/.test(c.note) && /Disputed:|Invented:/.test(c.note) && /Invented:/.test(c.note), `${c.title} says what is recorded and what is invented`);
      check(c.opens.length > 0 && c.aim.length > 5 && c.to > c.from && closesAt(c).endsWith(String(c.to)), `${c.title} opens something and asks something`);
      if (c.no < 3) check(!/Percy/.test(c.opening + c.opens.join()), 'nobody names Percy before 1386');
      if (c.no > 1) { const n = QUESTIONS.filter(q => q.chapter === c.no && !q.road); check(n.length >= 2 && n.length <= 4 && n.every(q => q.at > tickOf(c.from) && q.at < endOf(c) - YEAR / 5), `${c.title} puts two to four questions, in its own time`); }
    }
    for (const q of ASKED) for (const difficulty of ['gentle', 'hard']) {
      const s = asked(q.id, difficulty);
      const x = questionOf(s)!;
      check(words(x.text) <= 60 && x.title.length <= 34, `${q.id} is asked in sixty words (${words(x.text)})`);
      plain(x.text, q.id);
      check(x.choices.length >= 2 && x.choices.length <= 3 && new Set(x.choices.map(c => c.id)).size === x.choices.length, `${q.id} has two or three answers`);
      for (const c of x.choices) { check(words(c.does) <= (c.id === 'lead' ? 56 : c.id === 'sent' ? 42 : 36) && c.label.length <= 34, `${q.id}/${c.id} says what it does in few words (${words(c.does)})`); plain(c.does, `${q.id}/${c.id}`); check(!(q.chapter < 3 && /Percy/.test(c.does)), `${q.id} does not know Percy`); }
    }
  });

  section('chapters: a question is not overtaken by what it asks about', () => {
    let tried = 0;
    for (const q of QUESTIONS) if (q.by !== undefined) {
      check(q.by > q.at && q.by < endOf(CHAPTERS[q.chapter - 1]) - 60 && q.by % 10 === 0, `${q.id} has a last day in its own chapter`);
      const s = opened(q.chapter);
      for (const x of QUESTIONS) if (x.id !== q.id) s.saga!.marks[`put:${x.id}`] = 1;
      s.saga!.marks.muster = 3;
      const riders = { against: 0, stage: 'out' } as unknown as Band;
      const tick = (at: number, bands: Band[]) => { const d = draft({ ...s, tick: at, war: { ...s.war!, bands: [] } }); d.war!.bands = bands; chapterTick(d); return d.saga!.ask?.id ?? null; };
      // Men enough to be asked for, where men are asked for.
      if (q.id === 'millom' || q.id === 'solway') crowd(s);
      check(!q.when || q.when({ ...s, tick: q.by }), `${q.id} can still be asked on its last day`);
      tried++;
      check(tick(q.at, []) === q.id && tick(q.by - 10, [riders]) === null && tick(q.by, [riders]) === q.id, `${q.id} waits for riders to be gone, and is put by its last day whether they are or not`);
    }
    check(tried === QUESTIONS.filter(q => q.by !== undefined).length && tried >= 11, `${tried} were tried`);
    const by = (id: string) => QUESTIONS.find(q => q.id === id)!.by!;
    check(by('fellwatch') < tickOf(1388) + 2 * SEASON + 150 && by('ready') < CALLED && by('array') < by('loan') && by('loan') < by('ready') && by('france') < tickOf(1416) && by('france2') < tickOf(1421) && by('berwick') < QUESTIONS.find(q => q.id === 'solway')!.at, 'and that day is before the riders of 1388, the call from Lathom and the ships home');
  });

  section('chapters: every answer does what it says', () => {
    check(Object.keys(TOLD).sort().join() === QUESTIONS.map(q => q.id).sort().join(), 'every question there is is asked here');
    for (const q of ASKED) {
      const s = asked(q.id);
      check(waits(s) && act(s, { type: 'ADVANCE', ticks: 10 }) === s && refusal(s, { type: 'TERMS', wage: 'good', rent: 'low' }) !== null, `${q.id}: the clock waits on it`);
      check(answerRefusal(s, 'nothing', 'none') !== null && act(s, { type: 'ANSWER', ask: q.id, choice: 'x' }) === s, `${q.id}: only an answer will do`);
      const x = questionOf(s)!;
      if (q.id !== 'tofts' || x.choices.length === 3) check(x.choices.map(c => c.id).sort().join() === Object.keys(TOLD[q.id]).sort().join(), `${q.id} has the answers this looks for (${x.choices.map(c => c.id).join()})`);
      for (const c of x.choices) {
        const at = `${q.id}/${c.id}`;
        check(answerRefusal(s, q.id, c.id) === null, `${at} can be given: ${answerRefusal(s, q.id, c.id)}`);
        const before = JSON.stringify(s);
        const t = act(s, { type: 'ANSWER', ask: q.id, choice: c.id });
        check(t !== s && JSON.stringify(s) === before && t.saga!.ask === null && (!waits(t) || !!t.march || !!t.field) && isDeepStrictEqual(t.saga!.answers.at(-1), [q.id, c.id]), `${at}: given, once, and written down`);
        check(q.road ? t.march!.said.length > s.march!.said.length : t.news.length > s.news.length || t.news.at(-1)!.tick === t.tick, `${at}: it is told`);
        const e = TOLD[q.id][c.id];
        const by = (what: string, now: number, was: number, want = 0) => { check(now - was === want, `${at}: ${what} moves by ${want} (${now - was})`); if (want && what !== 'silver') check(new RegExp(`\\b${Math.abs(want)}\\b`).test(c.does), `${at} says ${want} for ${what}: ${c.does}`); };
        by('silver', t.silver, s.silver, typeof e.silver === 'function' ? e.silver(s) : e.silver);
        by('standing', t.realm!.standing, s.realm!.standing, e.standing);
        t.realm!.houses.forEach((h, k) => by(`the favour of ${h.key}`, h.favour, s.realm!.houses[k].favour, e.favour?.[(k + 1) as 1]));
        if (q.id !== 'henry' || c.id !== 'shelter') for (const k of LORDS) by(k, lordOf(t, k)?.favour ?? 0, lordOf(s, k)?.favour ?? 0, e.lords?.[k]);
        // And the words of it by themselves: the right man, the right way and the right figure, for everybody it moves and nobody else.
        const words1 = said(c.does);
        const moved: [Who, number][] = [['percy', t.realm!.standing - s.realm!.standing], ['pennington', t.realm!.houses[0].favour - s.realm!.houses[0].favour], ['hudleston', t.realm!.houses[1].favour - s.realm!.houses[1].favour], ['furness', t.realm!.houses[2].favour - s.realm!.houses[2].favour],
          ['king', (lordOf(t, 'crown')?.favour ?? 0) - (lordOf(s, 'crown')?.favour ?? 0)], ['stanley', (lordOf(t, 'stanley')?.favour ?? 0) - (lordOf(s, 'stanley')?.favour ?? 0)], ['gloucester', (lordOf(t, 'gloucester')?.favour ?? 0) - (lordOf(s, 'gloucester')?.favour ?? 0)]];
        // A field that is led: what it says of a win and of a loss, each against the field so ended.
        if (c.id === 'lead') for (const won of [0, 1] as const) {
          const clause = new RegExp(`${won ? 'Lose' : 'Win'}, and ([^.]*\\.)`).exec(c.does)![1];
          const f = structuredClone(t); f.field!.won = won;
          const u = act(f, { type: 'LEAVE' });
          const then = said(clause);
          const by3: [Who, number][] = [['percy', u.realm!.standing - t.realm!.standing], ['pennington', u.realm!.houses[0].favour - t.realm!.houses[0].favour], ['hudleston', u.realm!.houses[1].favour - t.realm!.houses[1].favour], ['king', lordOf(u, 'crown')!.favour - lordOf(t, 'crown')!.favour], ['gloucester', lordOf(u, 'gloucester')!.favour - lordOf(t, 'gloucester')!.favour], ['stanley', lordOf(u, 'stanley')!.favour - lordOf(t, 'stanley')!.favour]];
          for (const [who, n] of by3) check((then.get(who) ?? 0) === n, `${at}, ${won ? 'lost' : 'won'}: ${who} moves by ${n}, and it says ${then.get(who) ?? 'nothing'}: ${clause}`);
        }
        for (const [who, n] of moved) check((words1.get(who) ?? 0) === n || (q.id === 'henry' && c.id === 'shelter' && who === 'king'), `${at}: ${who} moves by ${n}, and it says ${words1.get(who) ?? 'nothing'}: ${c.does}`);
        check(heartsSaid(c.does) === (e.hearts ?? 0), `${at}: hearts move by ${e.hearts ?? 0}: ${c.does}`);
        const h = hearts(t); hearts(s).forEach((n, i) => check(h[i] - n === (e.hearts ?? 0), `${at}: every heart moves by ${e.hearts ?? 0}`));
        if (e.hearts) check(new RegExp(`\\b${Math.abs(e.hearts)}\\b`).test(c.does), `${at} says so of hearts`);
        check(e.also?.(s, t) ?? true, `${at}: and the rest of what it says`);
        invariants(t, at);
      }
      // With nothing in the box there is still something to say.
      const poor = asked(q.id, 'hard', 0);
      poor.purse.wages += poor.silver; poor.silver = 0;
      check(questionOf(poor)!.choices.some(c => answerRefusal(poor, q.id, c.id) === null), `${q.id}: a poor man can answer`);
      for (const c of questionOf(poor)!.choices) { const why = answerRefusal(poor, q.id, c.id); if (why) check(/[.]$/.test(why) && act(poor, { type: 'ANSWER', ask: q.id, choice: c.id }) === poor, `${q.id}/${c.id}: refused, and nothing happens`); }
    }
  });

  section('chapters: men who go to the war', () => {
    for (const id of ['france', 'france2', 'berwick']) {
      const s = asked(id);
      const n = adults(s);
      let t = act(s, { type: 'ANSWER', ask: id, choice: 'men' });
      const back = t.saga!.marks.back;
      check(back < tickOf(CHAPTERS[t.saga!.chapter - 1].to), `${id}: they are home before the chapter closes`);
      invariants(t, `${id}: gone`);
      const drill = t.guard!.practice;
      // Closer to the day, so that nobody is born or dies meanwhile.
      const u = structuredClone(t);
      later(u, back - 20 - u.tick);
      give(u, 0, 200);
      t = act(u, { type: 'ADVANCE', ticks: 30 });
      const home = adults(t) - (n - 6);
      check(home >= 0 && home <= 6 && !menGone(t) && !Object.keys(t.saga!.marks).some(k => k.startsWith('away:')), `${id}: ${home} of six are home`);
      check(t.news.some(x => /went to the war/.test(x.text)) && t.guard!.practice >= drill, `${id}: and it is told`);
      invariants(t, `${id}: home`);
    }
  });

  const kinds: [Kind, number][] = [['chapel', 2], ['sheepfold', 2], ['market', 2], ['pele', 3], ['watch', 3], ['butts', 3], ['quay', 4]];
  section('chapters: nothing is open before its year', () => {
    const orders: [GameAction, number][] = [
      [{ type: 'RAISE', id: 1 }, 2], [{ type: 'TRACK', road: 1 }, 2], [{ type: 'CROP', id: 1, crop: 'barley' }, 2], [{ type: 'WALL', manor: 1 }, 3], [{ type: 'BUY', manor: 1 }, 3], [{ type: 'LEVY', men: noMen(), manors: null }, 3],
      [{ type: 'POSTURE', posture: 'none' }, 3], [{ type: 'RAID', house: 1, target: 1, men: noMen(), aim: 'lift' }, 3], [{ type: 'GIFT', house: -1, good: null, n: 480 }, 3], [{ type: 'LEASE', manor: 1 }, 5], [{ type: 'SUE', manor: 1 }, 5], [{ type: 'MARRY', house: 1 }, 5],
      [{ type: 'GIFT', house: -2, good: null, n: 480 }, 6], [{ type: 'RETAIN', men: 2 }, 7],
    ];
    for (const c of CHAPTERS.slice(0, STORY)) {
      const s = opened(c.no);
      invariants(s, `${c.title} opened`);
      check(s.setup.growth === c.no > 1 && s.setup.conflict === c.no > 2 && (s.guard !== null) === c.no > 2 && dales(s).every(d => (d.guard !== null) === c.no > 2), `${c.title}: what is on is on for everybody`);
      check(c.no < 3 ? overlord(s) === 'your overlord' : overlord(s) === 'Percy', 'the overlord is known by his name when he has one here');
      for (const [a, no] of orders) {
        const why = tooSoon(s, a);
        check((why !== null) === c.no < no && (!why || (why.includes(String(CHAPTERS[no - 1].from)) && refusal(s, a) === why && act(s, a) === s)), `${a.type} in ${c.title}: ${why ?? 'open'}`);
      }
      for (const [k, no] of kinds) {
        const why = refusal(s, { type: 'PLACE', kind: k, node: -1 });
        check(c.no < no ? !!why?.startsWith(`That comes in ${CHAPTERS[no - 1].from}`) : !why?.includes('chapter called'), `${k} in ${c.title}: ${why}`);
        // The neighbours have grown from the first day, and wait for the sea and for the war as you do.
        const n = s.realm!.houses[0].dale;
        check((kindSoon(n, k, true) !== null) === (no > 2 && c.no < no), `${k} in ${c.title}, next door`);
      }
      const l = manorsOf(s).manors;
      for (const x of l) {
        const open = c.no >= (x.opens ?? 1);
        check(landOpen(s, x.id) === open && (landSoon(s, x.id) === null) === open, `${x.name} in ${c.title}`);
        if (!open && c.no > 2 && s.realm!.owner[x.id] !== 0) for (const type of ['WALL', 'BUY', 'LEASE', 'SUE'] as const) { const why = refusal(s, { type, manor: x.id }); check(why === landSoon(s, x.id) || !!tooSoon(s, { type, manor: x.id }), `${type} ${x.name} in ${c.title}: ${why}`); }
      }
    }
    // What is refused before is allowed after, in a dale that has all it needs.
    const s = opened(3);
    const l = manorsOf(s);
    const waste = l.manors.find(x => s.realm!.owner[x.id] === WASTE && landOpen(s, x.id) && borders(l, s.holds!, x.id));
    if (waste) check(refusal(s, { type: 'WALL', manor: waste.id }) === null, `${waste.name} can be walled in 1386: ${refusal(s, { type: 'WALL', manor: waste.id })}`);
    check(refusal(s, { type: 'LEVY', men: { bill: 2, bow: 0, horse: 0 }, manors: null }) === null && refusal(s, { type: 'GIFT', house: -1, good: null, n: 480 }) === null, 'men can be called, and Percy courted, in 1386');
    const five = opened(5); five.realm!.houses[1].favour = 80;
    check(refusal(five, { type: 'MARRY', house: 2 }) === null || five.setup.family, `a marriage can be made in 1452: ${refusal(five, { type: 'MARRY', house: 2 })}`);
    // The neighbours, with silver, stone and too many people for their land.
    for (const no of [2, 3]) {
      let v = opened(no);
      for (const h of v.realm!.houses) { h.memo = { a: v.tick + 2 * SEASON, b: v.tick + 2 * SEASON, c: v.tick + 2 * SEASON }; for (const b of h.dale.buildings) if (b.kind === 'cottage') { b.level = 2; b.homes = 2; b.adults = 6; } }
      for (const d of dales(v)) give(d, 0, 300);
      const was = v.realm!.owner.join();
      while (v.tick < tickOf(CHAPTERS[no - 1].from) + 2 * SEASON + 50) { if (v.saga!.ask) v = act(v, { type: 'ANSWER', ask: v.saga!.ask.id, choice: 'none' }); const t = act(v, { type: 'ADVANCE', ticks: 50 }); if (t === v) { v = sagaTurn(v, {}); } else v = t; }
      const moved = v.realm!.walling.length + Number(v.realm!.owner.join() !== was);
      check(no === 2 ? moved === 0 && !v.realm!.sale.length : moved > 0, `the neighbours ${no === 2 ? 'take no land in 1362' : 'look for land in 1386'} (${moved})`);
      check(v.realm!.walling.every(w => landOpen(v, w.manor)), 'and nobody walls what is not open');
    }
  });

  section('chapters: the pestilence of 1369 is everybody’s', () => {
    const s = opened(2);
    const p = plagueOf(s);
    check(p.from === tickOf(1369) && plagueOf(begin()).from === tickOf(1349) && begin().realm!.houses.every(h => h.dale.setup.pestilence && h.dale.chapter.choice !== null), 'it comes in 1349 and in 1369, to every house');
    later(s, p.warned - 10 - s.tick);
    for (const q of QUESTIONS) s.saga!.marks[`put:${q.id}`] = 1;
    let t = act(s, { type: 'ADVANCE', ticks: 100 });
    check(t.tick === p.warned && waits(t) && t.realm!.houses.every(h => h.dale.chapter.stage === 'warned' && h.dale.tick === t.tick), `word of it comes, and the clock waits (${t.tick - p.warned})`);
    t = act(t, { type: 'CHOOSE', choice: 'shut' });
    for (const d of dales(t)) give(d, 0, 200);
    while (t.tick < p.to + 10) t = act(t, { type: 'ADVANCE', ticks: 100 });
    check(t.chapter.stage === 'after' && dales(t).every(d => d.chapter.stage === 'after') && dales(t).slice(1).some(d => d.chapter.dead > 0), `it strikes the neighbours too (${dales(t).map(d => d.chapter.dead).join()})`);
    invariants(t, 'after 1369');
    const u = opened(3);
    check(!u.setup.pestilence && u.chapter.stage === 'before' && u.realm!.houses.every(h => !h.dale.setup.pestilence), 'and it is not waited for any more');
  });

  section('chapters: Ponsonby', () => {
    let s = act(asked('ponsonby'), { type: 'ANSWER', ask: 'ponsonby', choice: 'seal' });
    const id = promised(s);
    check(id >= 0 && s.realm!.sale.some(x => x.manor === id) && promisedPrice(s, id) === priceOf(s, id) && priceOf(s, id, 1) !== -1, 'it is on offer, to you');
    check(judge(s) === (s.silver * 2 >= PONSONBY.gentle ? 'held' : 'faded') && !lastAim(s)[0] === false, 'it is not bought yet');
    const t = act(s, { type: 'BUY', manor: id });
    check(t !== s && t.holds!.includes(id) && t.silver === s.silver - (PONSONBY.gentle - EARNEST) && judge(t) === 'thriving' && refusal(t, { type: 'BUY', manor: id }) !== null, 'and then it is');
    invariants(t, 'Ponsonby bought');
    s = structuredClone(s); s.purse.gifts += s.silver; s.silver = 0;
    check(judge(s) === 'faded' && refusal(s, { type: 'BUY', manor: id }) !== null, 'a man with nothing has not bought it');
    // The earnest is lost when the rest is not found, and it is said; and it is never to be had for less afterwards.
    let late = structuredClone(s); later(late, tickOf(1394) - 1 - late.tick);
    late = act(late, { type: 'ADVANCE', ticks: 1 });
    check(late.status === 'ended' && late.news.some(n => /earnest of £2 is lost/.test(n.text)) && /earnest is lost/.test(questionOf(asked('ponsonby'))!.choices[0].does), 'a lost earnest is told of, before and after');
    const four = act(late, { type: 'TURN', policy: 'save' });
    check(four !== late && [0, 1, 2, 3].every(k => priceOf(four, id, k) >= PONSONBY.gentle), `and Ponsonby is no cheaper in 1415 (${priceOf(four, id)})`);
    const plenty = CHAPTERS.length && (['gentle', 'fair', 'hard'] as const).map(d => lastAim(opened(3, d))[1]);
    check((plenty as number[]).every((n, i, all) => !i || n > all[i - 1]), 'it is dearer the harder the game');
  });

  section('chapters: Ravenglass', () => {
    const s = opened(4);
    const id = promised(s);
    check(manorsOf(s).manors[id]?.name === 'Ravenglass' && refusal(s, { type: 'BUY', manor: id }) === null, 'the haven is for sale to you from the first day of 1415');
    const t = act(s, { type: 'BUY', manor: id });
    check(t.holds!.includes(id) && aimsOf(t)!.find(a => a.id === 'haven')!.at(t)[0] === 1, 'and when it is bought the aim is met');
    invariants(t, 'Ravenglass bought');
    check(refusal(opened(4, 'gentle', 0), { type: 'BUY', manor: id }) !== null, 'but not for nothing');
  });

  section('chapters: the sea trade', () => {
    const own = (s: GameState, ...names: string[]) => { const u = structuredClone(s); for (const x of manorsOf(u).manors) if (names.includes(x.name)) { u.realm!.owner[x.id] = 0; u.holds = [...u.holds!, x.id].sort((p, q) => p - q); } return u; };
    const three = own(opened(3), 'Ponsonby'); const four = opened(4);
    const [none, one, two, more] = [four, own(four, 'Ponsonby'), own(four, 'Ponsonby', 'Ravenglass'), own(four, 'Ponsonby', 'Ravenglass', 'Seascale', 'Drigg')];
    check(havens(three) === 0 && loadsAVisit(three) === loadsAVisit(opened(3)), 'nothing goes by sea before 1415');
    check([none, one, two, more].map(havens).join() === '0,1,2,2' && loadsAVisit(one) === loadsAVisit(none) + HAVEN_LOADS && loadsAVisit(more) === loadsAVisit(none) + 2 * HAVEN_LOADS, 'each of two havens brings its loads, and a third nothing');
    const give = (s: GameState) => priceOfGood(s, 'cloth').give;
    check(give(one) === Math.floor((give(none) * (100 + HAVEN_PRICE)) / 100) && give(two) > give(one) && priceOfGood(two, 'cloth').ask === priceOfGood(none, 'cloth').ask, 'and more for the goods, but nothing on what is bought');
    const quay = structuredClone(two); const b = quay.buildings.find(x => x.kind !== 'hall' && x.kind !== 'cottage')!; b.kind = 'quay';
    check(loadsAVisit(quay) === loadsAVisit(none) + QUAY_LOADS && give(quay) === Math.floor((give(none) * 5) / 4), 'a quay brings the whole of it, and not the havens over again');
    const muncaster = four.realm!.houses[0].dale;
    check(havens(muncaster) > 0 && loadsAVisit(muncaster) > loadsAVisit(opened(3).realm!.houses[0].dale), 'the neighbours have theirs by the same rule');
    const says = (s: GameState, name: string) => havenSays(s, manorsOf(s).manors.find(m => m.name === name)!.id);
    check(says(four, 'Boot') === '' && says(three, 'Ponsonby').includes('1415') && says(one, 'Ponsonby').includes(`${HAVEN_LOADS} loads`) && says(more, 'Drigg').includes('already') && says(quay, 'Ravenglass').includes('quay has all') && CHAPTERS[3].opens.join().includes(`${HAVEN_LOADS} loads`), 'and the panel and the page say so');
    const heath = createInitialState('x', 'x', { seed: 'x', setup: PRESETS.houses.setup, createdAt: 0 });
    check(havens(heath) === 0 && havenSays(heath, 0) === '', 'there is no such thing in any other game');
  });

  section('chapters: nobody starves beside his own corn', () => {
    const s = opened(4);
    for (const b of s.buildings) { for (const g of FOOD) { s.book[g].used += b.stock[g]; b.stock[g] = 0; } if (b.kind === 'mill' || b.kind === 'fishery') b.on = false; }
    for (const q of QUESTIONS) s.saga!.marks[`put:${q.id}`] = 1;
    let t = s;
    while (t.tick < s.tick + 900) t = act(t, { type: 'ADVANCE', ticks: 100 });
    check(t.buildings.every(b => !b.hungry) && t.book.oats.used > s.book.oats.used && t.news.filter(n => /grinding it by hand/.test(n.text)).length === 1, `they grind it by hand, and it is told once (${t.book.oats.used - s.book.oats.used} loads)`);
    invariants(t, 'on the quern');
  });

  section('chapters: a long gap does not starve anybody', () => {
    // A dale with ploughs too few for it, and one that is full: neither opens the next chapter with bare shelves.
    for (const no of [3, 4, 6]) {
      const s = opened(no);
      for (const b of s.buildings) if (b.kind === 'cottage') { b.level = 3; b.homes = 3; b.adults = 7; }
      const t = draft(s);
      goBy(t, 'plant', 20);
      const h = t.buildings.reduce((n, b) => n + b.homes, 0);
      check(h >= 12 && FOOD.reduce((n, g) => n + inStore(t, g), 0) + inStore(t, 'oats') >= Math.floor(h / 4), `after ${CHAPTERS[no - 1].title}: ${h} households, and ${FOOD.reduce((n, g) => n + inStore(t, g), 0)} loads of food with ${inStore(t, 'oats')} of oats`);
      invariants(t, `twenty years after ${no}`);
    }
  });

  section('chapters: what each is judged on', () => {
    for (const c of CHAPTERS.slice(0, STORY)) {
      const wants = (['gentle', 'fair', 'hard'] as const).map(d => { const s = opened(c.no, d); return lastAim(s)[1]; });
      check(wants[0] < wants[1] && wants[1] < wants[2], `${c.title}: the last aim is higher the harder the game (${wants.join()})`);
      const s = opened(c.no);
      check(aimText(s).includes(String(c.to)) && !/undefined|NaN/.test(aimText(s)) && aimText(s).split(' ').length < 26, aimText(s));
      const aims = aimsOf(s) ?? objectives(s);
      check(aims.length >= 4 && aims.length <= 5 && new Set(aims.map(a => a.id)).size === aims.length, `${c.title} has four or five aims`);
      for (const a of aims) { const [now, need] = a.at(s); check(Number.isInteger(now) && Number.isInteger(need) && now >= 0 && need > 0 && now <= need && a.text.length <= 60, `${c.title}/${a.id} can be counted (${now} of ${need})`); }
      check(['thriving', 'held', 'faded'].includes(judge(s)) && wayOn(s).length > 10, 'and it can be judged on any day');
    }
  });

  section('chapters: the lords', () => {
    const s = opened(7);
    check(LORDS.every(k => lordOf(opened(6), k)) && LORDS.every(k => !lordOf(opened(5), k) && lordGives(opened(5), k) === ''), 'they are met in 1461 and not before');
    check(lordName(opened(6), 'gloucester') === 'Warwick' && lordName(s, 'gloucester') === 'Gloucester', 'Penrith has a new lord by 1478');
    const at = (g: number, l: number, c: number) => { const t = structuredClone(s); lordOf(t, 'gloucester')!.favour = g; lordOf(t, 'stanley')!.favour = l; lordOf(t, 'crown')!.favour = c; return t; };
    // Pleasing one costs something with the other in 1478, and nothing in 1461.
    const pull = (t: GameState, house: number) => { const u = act(t, { type: 'GIFT', house, good: null, n: 1920 }); return LORDS.map(k => lordOf(u, k)!.favour - lordOf(t, k)!.favour); };
    check(isDeepStrictEqual(pull(s, -2), [4, -2, 0]) && isDeepStrictEqual(pull(s, -3), [-2, 4, 0]) && isDeepStrictEqual(pull(s, -4), [0, 0, 4]), `the two pull apart in 1478 (${pull(s, -2)} / ${pull(s, -3)})`);
    check(isDeepStrictEqual(pull(opened(6), -2), [4, 0, 0]), 'and not in 1461');
    check(refusal(s, { type: 'GIFT', house: -5, good: null, n: 480 }) !== null && refusal(s, { type: 'GIFT', house: -2, good: 'oats', n: 4 }) !== null && refusal(s, { type: 'GIFT', house: -2, good: null, n: 100 }) !== null, 'the great want silver, and enough of it');
    const high = at(70, 70, 70); const low = at(10, 10, 10); const mid = at(40, 40, 40);
    check(wordInCourt(high) === 10 && wordInCourt(low) === -10 && wordInCourt(mid) === 0 && taxed(high, 100) === 50 && taxed(low, 100) === 150 && taxed(mid, 100) === 100, 'a word in court, and the king’s tax');
    for (const k of LORDS) { check(lordGives(high, k).endsWith('.') && lordGives(low, k).endsWith('.') && lordGives(mid, k) === '' && lordAsks(high, k).endsWith('.'), `${k} gives and asks, in a sentence`); }
    const michaelmas = (t: GameState) => { later(t, 2 * SEASON - 1 - (t.tick % YEAR)); for (const q of QUESTIONS) t.saga!.marks[`put:${q.id}`] = 1; t.buildings[0].stock.arms = 0; t.book.arms.used += 60; const u = act(t, { type: 'ADVANCE', ticks: 1 }); return u; };
    const h = michaelmas(high); const m = michaelmas(mid);
    check(h.purse.received - high.purse.received === FEE && h.purse.gifts - high.purse.gifts === NEW_YEAR && m.purse.received === mid.purse.received && m.purse.gifts === mid.purse.gifts, 'the fee is paid and the gift taken while favour is high, and neither when it is not');
    check(lordOf(h, 'gloucester')!.favour <= 64 && (h.purse.tax - high.purse.tax) * 2 <= m.purse.tax - mid.purse.tax, 'a man with no arms to show is thought the less of, and the king’s friend is taxed by half');
    const crown = at(80, 50, 40);
    later(crown, tickOf(1483) + SEASON - 5 - crown.tick);
    for (const q of QUESTIONS) crown.saga!.marks[`put:${q.id}`] = 1;
    check(lordOf(act(crown, { type: 'ADVANCE', ticks: 10 }), 'crown')!.favour === 60, 'when Gloucester is king, what he thought is half of what the king thinks');
  });

  section('chapters: indentured men', () => {
    const s = opened(7);
    check(keepMost(s) === 18 && refusal(s, { type: 'RETAIN', men: 19 }) !== null && refusal(s, { type: 'RETAIN', men: 0 }) !== null && refusal(s, { type: 'RETAIN', men: 1.5 }) !== null && refusal(s, { type: 'RETAIN', men: -1 }) !== null, 'so many and no more');
    let t = act(s, { type: 'RETAIN', men: 12 });
    check(t !== s && t.guard!.kept!.men === 12 && s.silver - t.silver === 12 * INDENTURE && t.purse.war - s.purse.war === 12 * INDENTURE && count(t.guard!.men) === 0 && adults(t) === adults(s) && inStore(t, 'arms') === inStore(s, 'arms'), 'they are paid through the purse, and are nobody’s hands');
    invariants(t, 'with indentured men');
    check(act(t, { type: 'RETAIN', men: 5 }).guard!.kept!.men === 5 && act(t, { type: 'RETAIN', men: 0 }).guard!.kept === undefined, 'and can be let go');
    // Michaelmas, with silver for all of them, and then for five.
    for (const [silver, left] of [[9000, 12], [5 * INDENTURE + 200, 5]]) {
      const u = structuredClone(t);
      u.purse.gifts += u.silver - silver; u.silver = silver;
      for (const q of QUESTIONS) u.saga!.marks[`put:${q.id}`] = 1;
      u.trade.arms = { sell: -1, buy: 0 };
      later(u, 2 * SEASON - 1 - (u.tick % YEAR));
      const v = act(u, { type: 'ADVANCE', ticks: 1 });
      const n = v.guard!.kept?.men ?? 0;
      check(left === 12 ? n === 12 : n < 12 && n * INDENTURE + v.silver <= silver, `at Michaelmas ${n} are kept on ${silver} pence`);
      check(v.guard!.served === 0 && v.guard!.since === 0, 'and forty days are nothing to them');
    }
    // Riders come, and nobody has been called: they stand, and no cottage loses a man by it.
    let stood = 0; let fell = 0;
    for (let k = 0; k < 6; k++) {
      let u = structuredClone(t);
      for (const q of QUESTIONS) u.saga!.marks[`put:${q.id}`] = 1;
      u.war!.rng = 1000 + k * 77;
      u.guard!.kept = { men: 12, ready: 0 };
      u.guard!.posture = 'none';
      const turn = turnOf(u);
      sendRiders(turn, 0, u.buildings.find(b => b.kind === 'farm') ?? u.buildings[1], 9, 'burn');
      for (let i = 0; i < 60 && u.war!.bands.length; i++) { u = act(u, { type: 'ADVANCE', ticks: 50 }); if (i % 6 === 0) invariants(u, `indentured men against riders ${k}`); }
      check(!u.war!.fights.length && count(u.guard!.men) === 0, 'nobody else was called, and it is over');
      const lost = 12 - (u.guard!.kept?.men ?? 0);
      fell += lost;
      if (u.war!.reports.some(r => /beaten|turned back|broken/.test(r.text))) stood++;
      check(lost === 0 || u.war!.reports.length > 0, 'and those who fell fell in a fight');
    }
    check(stood >= 4, `indentured men stand at the door (${stood} of 6, ${fell} fell)`);
    t = structuredClone(t); t.guard!.kept = { men: 8, ready: t.tick + 500 };
    check(isDeepStrictEqual(migrateState(JSON.parse(JSON.stringify(packState(t)))), t), 'and are in the save');
  });

  section('chapters: what was found by trying to cheat', () => {
    const goods = (s: GameState) => GOODS.reduce((n, g) => n + inStore(s, g), 0);
    const levels = (s: GameState) => s.buildings.reduce((n, b) => n + (b.up ? b.level : 0), 0);
    const gap = (s: GameState, years: number, policy: 'plant' | 'save' | 'arm' = 'save') => { const d = draft(s); goBy(d, policy, years); return d; };
    // 1. Everything ordered on the last day, with nothing to do it with, comes to nothing; with stuff, to so much a year.
    const poor = opened(4, 'gentle', 0);
    for (const g of GOODS) { const n = inStore(poor, g); poor.buildings[0].stock[g] = 0; poor.book[g].used += n; }
    poor.purse.gifts += poor.silver; poor.silver = 0;
    let all = poor;
    for (const b of poor.buildings) all = act(all, { type: 'RAISE', id: b.id });
    const begun = all.buildings.filter(b => b.pile).length;
    const one = gap(all, 1); const none = gap(poor, 1);
    check(begun > 5 && levels(one) <= levels(none) && one.buildings.every(b => !b.pile) && one.saga!.tale!.lines.some(l => /given up/.test(l.text)), `nothing is raised for nothing (${begun} begun, ${levels(poor)} to ${levels(one)}, and ${levels(none)} without)`);
    invariants(one, 'after a year of nothing');
    let rich = opened(4, 'gentle', 9000);
    for (const b of rich.buildings) rich = act(rich, { type: 'RAISE', id: b.id });
    const two = gap(rich, 2);
    check(levels(two) > levels(rich) && goods(two) < goods(rich) + 400 && two.saga!.tale!.lines.some(l => /finished, out of the stores/.test(l.text)), 'and what there is stuff for is got on with');
    invariants(two, 'after two years of plenty');
    // 2. Harsh terms lose people every year.
    const on = (wage: 'none' | 'custom' | 'good', rent: 'low' | 'custom' | 'high') => { const s = structuredClone(opened(4)); s.terms = { wage, rent, unpaid: false }; for (const b of s.buildings) if (b.kind === 'cottage') b.tenure = 'customary'; return s; };
    const n = (['none', 'custom'] as const).map(w => { const s = on(w, w === 'none' ? 'high' : 'custom'); return dales(gap(s, 21, 'plant'))[0].buildings.reduce((k, b) => k + b.homes, 0); });
    check(n[0] * 100 <= n[1] * 80, `no wages and high rents for a generation cost a fifth of the dale at the least (${n.join(' against ')})`);
    // 5 and 6. Every quarter day of a suit is paid for, and a serjeant is worth the quarters he spoke.
    const law = opened(5); const theirs = law.realm!.owner.findIndex((o, id) => o > 0 && manorsOf(law).manors[id].seat < 0);
    law.realm!.suits.push({ manor: theirs, by: 0, against: law.realm!.owner[theirs], counsel: true, heard: 0 });
    const was = law.purse.law;
    const done = gap(law, 1);
    check(done.purse.law - was === 4 * (SUIT_COST + COUNSEL_COST) && !done.realm!.suits.length, `a suit brought on the last day is heard four times, and paid for four times (${done.purse.law - was})`);
    const odds = (x: object) => oddsOf(law, { manor: theirs, by: 0, against: law.realm!.owner[theirs], counsel: false, ...x });
    check(odds({ counsel: true }) - odds({}) === 15 && odds({ heard: 3, counsel: true }) - odds({ heard: 3 }) === 3 && odds({ heard: 4, spoke: 4, counsel: true }) - odds({ heard: 4 }) === 15, `a serjeant is worth the quarter days he speaks at (${odds({})}, ${odds({ heard: 3, counsel: true })}, ${odds({ counsel: true })})`);
    // 7. Any suit seen to its end will do, whoever brought it.
    let ended = structuredClone(law); for (const x of ended.realm!.suits) x.heard = 3; later(ended, SEASON - 10); for (const q of QUESTIONS) ended.saga!.marks[`put:${q.id}`] = 1;
    const aim = (s: GameState) => aimsOf(s)!.find(a => a.id === 'law')!.at(s)[0];
    ended = act(ended, { type: 'ADVANCE', ticks: 20 });
    check(aim(law) === 0 && aim(ended) === 1, 'a suit of your own, seen to its end, meets the aim');
    // 8. Nobody is asked for dues on trade he has not got; nor told that Pennington holds what he has bought himself.
    const sea = QUESTIONS.find(q => q.id === 'dues')!;
    check(!sea.when!(opened(4)) && sea.when!(asked('dues')), 'the haven’s dues are asked of whoever has a haven');
    const town = asked('dues'); const rav = manorsOf(town).manors.find(m => m.name === 'Ravenglass')!; town.realm!.owner[rav.id] = 0; town.holds!.push(rav.id);
    check(/bought the town/.test(questionOf(town)!.text) && !/bought the town/.test(questionOf(asked('dues'))!.text), 'and Ravenglass is yours when you have bought it');
    // 10. Crowned first, and asked after.
    check(QUESTIONS.find(q => q.id === 'lathom')!.at > tickOf(1483) + SEASON && /was crowned/.test(questionOf(asked('lathom'))!.text), 'the letter of 1483 comes after the crowning it speaks of');
    // 13 and 14. What was paid for in 1388 is for that year, and the clothiers' word is for so long as they gave it.
    const hired = act(asked('fellwatch'), { type: 'ANSWER', ask: 'fellwatch', choice: 'hire' });
    const next = structuredClone(hired); later(next, YEAR);
    check(kept(hired, 150) === 100 && kept(hired, 90) === 60 && kept(next, 90) === 90, 'any riders are fewer that year, and none the next');
    const wool = act(asked('sheep'), { type: 'ANSWER', ask: 'sheep', choice: 'sheep' });
    const after = structuredClone(wool); later(after, tickOf(1370) - after.tick);
    check(woolOver(wool) === 4 && woolOver(after) === 0, 'and the clothiers’ price ends in 1370');
    // 15. The rent named is the rent there is, and households are counted, not cottages.
    const terms = asked('terms'); terms.terms.rent = 'low'; for (const b of terms.buildings) if (b.kind === 'cottage') { b.level = 2; b.homes = 2; b.adults = 5; }
    check(/^8 cottar households/.test(questionOf(terms)!.choices.find(c => c.id === 'land')!.does) && questionOf(terms)!.choices.find(c => c.id === 'land')!.does.includes(money(rentOf(terms))), questionOf(terms)!.choices.find(c => c.id === 'land')!.does);
    // 11, 16, 19 and 22. The words.
    check(!/sickness/.test(CHAPTERS[0].opening) && /steward of Egremont/.test(questionOf(asked('tofts'))!.text) && /kinship with Lathom/.test(CHAPTERS[6].note), 'nobody hears of the pestilence in 1345, Egremont offers what is Egremont’s, and Lathom is disputed');
    for (const c of CHAPTERS.slice(0, STORY)) for (const k of [0, 1, 2]) {
      const s = opened(c.no); s.realm!.houses[k].failed = true;
      const name = ['Pennington', 'Hudleston', 'Furness'][k];
      if (c.no > 1) check(!new RegExp(`${name}( of Millom)? (is|has|sits)`).test(openingOf(s)), `${c.title} does not speak of ${name} as living when he is not`);
      check(openingOf(opened(c.no)) === c.opening && openingOf(s).split(/\s+/).length <= 95, `${c.title}: the page as it stands`);
      for (const q of QUESTIONS) if (q.chapter === c.no && (!q.when || q.when(s))) check(!new RegExp(`${name}[^.]*\\b(is|asks|has)\\b`).test(q.text(s).replace('Pennington has had', '')) || k !== 1, `${q.id} does not speak of ${name} as living when he is not: ${q.text(s)}`);
    }
    // 3. A damaged save is refused, and never falls over.
    const whole = opened(6);
    whole.saga!.ask = { id: 'badge', at: whole.tick };
    const damage: [string, (s: any) => void][] = [
      ['no saga', s => { s.saga = null; }], ['chapter 9', s => { s.saga.chapter = 9; }], ['chapter x', s => { s.saga.chapter = '3'; }], ['a question there is not', s => { s.saga.ask = { id: 'nothing', at: 1 }; }], ['a question of another chapter', s => { s.saga.ask = { id: 'france', at: 1 }; }],
      ['marks gone', s => { delete s.saga.marks; }], ['marks not numbers', s => { s.saga.marks.kept = 'x'; }], ['answers not pairs', s => { s.saga.answers = [1]; }], ['past gone', s => { s.saga.past = null; }], ['past wrong', s => { s.saga.past = [{}]; }], ['lords gone', s => { s.saga.lords = null; }], ['a lord gone', s => { s.saga.lords.pop(); }],
      ['no family', s => { s.family = null; }], ['no head', s => { s.family.head = 77; }], ['nobody', s => { s.family.people = []; }], ['a dead head', s => { s.family.people.find((p: any) => p.id === s.family.head).died = 1400; }], ['no heads', s => { s.family.heads = []; }],
      ['no realm', s => { s.realm = null; }], ['two houses', s => { s.realm.houses.pop(); }], ['a house without a dale', s => { s.realm.houses[1].dale = null; }], ['owners gone', s => { s.realm.owner = [0]; }], ['no war', s => { s.war = null; }], ['no guard', s => { s.guard = null; }], ['tale wrong', s => { s.saga.tale = {}; }],
    ];
    check(isCurrentShape(migrateState(JSON.parse(JSON.stringify(packState(whole))))), 'a whole save opens');
    for (const [what, mend] of damage) for (const packed of [false, true]) {
      const raw = JSON.parse(JSON.stringify(whole)); mend(raw);
      let open: unknown = 'fell over';
      try { open = isCurrentShape(migrateState(packed ? JSON.parse(JSON.stringify(packState(raw))) : raw)); } catch (e) { if (packed) open = false; }
      check(open === false, `a save with ${what} is refused (${open})`);
    }
  });

  section('chapters: in any steps, and through a save', () => {
    // Only over real years between, on the real ground.
    if (!manorsOf(begin()).manors.some(x => x.opens)) return;
    // From the last season of the first chapter, over its end and the years between, to the first question of the next.
    let a = playChapter(begin(), {}, SOUND, undefined, tickOf(1351) - 110);
    a = structuredClone(a);
    give(a, 2000, 0);
    const over = (step: number, save: boolean) => {
      let s = a;
      const go = () => { while (s.status === 'active' && !waits(s)) s = act(s, { type: 'ADVANCE', ticks: step }); };
      go();
      check(s.status === 'ended' && s.tick === tickOf(1351) && s.saga!.past.length === 1 && whyJudged(s).length > 20, `the chapter closes on Lady Day 1351 (${s.tick - tickOf(1351)})`);
      check(refusal(s, { type: 'CONTINUE' }) !== null && refusal(s, { type: 'ADVANCE', ticks: 1 }) !== null, 'and the next comes first');
      s = act(s, { type: 'TURN', policy: 'plant' });
      check(s.status === 'active' && s.tick === tickOf(1362) && s.saga!.chapter === 2, 'the page is turned');
      // Nothing goes on from here where the years between are not yet built.
      if (!s.saga!.tale!.figures.length) return s;
      go();
      const ask = s.saga!.ask;
      check(!!ask, 'and a question is put');
      if (!ask) return s;
      if (save) { const t = migrateState(JSON.parse(JSON.stringify(packState(s)))); check(isDeepStrictEqual(t, s), 'a save with a question waiting comes back as it was'); s = t; }
      s = act(s, { type: 'ANSWER', ask: ask.id, choice: questionOf(s)!.choices.find(c => answerRefusal(s, ask.id, c.id) === null)!.id });
      const till = s.tick + 220 - ((s.tick + 220) % 20);
      while (s.tick < till) s = act(s, { type: 'ADVANCE', ticks: Math.min(step, till - s.tick) });
      return s;
    };
    const whole = over(100, false);
    check(isDeepStrictEqual(whole, over(1, false)), 'a hundred ticks at once or one at a time are the same, across a chapter’s end and a question');
    check(isDeepStrictEqual(whole, over(37, true)), 'and through a save');
  });

  section('chapters: advice that is never refused', () => {
    let given = 0;
    for (const c of CHAPTERS.slice(0, STORY)) for (const silver of [0, 24000]) {
      let s = opened(c.no, 'fair', silver);
      const memo = {};
      for (let k = 0; k < 14 && s.status === 'active'; k++) {
        const x = advise(s);
        if (x) {
          given++;
          const y = x.action;
          if (y.do === 'order') check(refusal(s, y.order) === null, `${c.title}: ${x.id} would be refused: ${refusal(s, y.order)}`);
          if (y.do === 'build') check(refusal(s, { type: 'PLACE', kind: y.kind, node: y.node }) === null, `${c.title}: ${x.id} would be refused`);
          check(![x.title, x.why, x.cost, x.brings].some(t => /undefined|NaN|null|—|  |\.\./.test(t)), `${c.title}: ${x.id} is badly put: ${x.why}`);
        }
        check(!waits(s) || x === null, `${c.title}: nothing is advised while an answer is waited for`);
        s = sagaTurn(s, memo);
        const t = act(s, { type: 'ADVANCE', ticks: 100 - (s.tick % 100) });
        if (t !== s) s = t;
      }
    }
    // The chapter's own business is advised when there is nothing worse.
    const s = act(asked('ponsonby'), { type: 'ANSWER', ask: 'ponsonby', choice: 'seal' });
    check(refusal(s, { type: 'BUY', manor: promised(s) }) === null && /aim/.test(wayOn(s)), wayOn(s));
    console.log(`     ${given} pieces of advice in seven chapters`);
  });

  if (deep) section('chapters: whole stories', () => {
    const met = new Map<number, Set<string>>();
    const all: Chooser[] = ['sound', 'first', 'second', 'third'];
    for (let i = part - 1; i < 4; i += parts) {
      let looks = 0;
      const { s, lines } = playSaga(`deep-${i}`, ['gentle', 'fair', 'hard'][i % 3], { ...SOUND, answers: all[i % 4] }, x => {
        // With nothing fitted but the wings it said it would want: one asked for late stops the story (sim/wings.ts).
        fitOnly(needs(x));
        if (++looks % 6) return;
        const l = manorsOf(x).manors;
        x.realm!.owner.forEach((o, id) => check(o === l[id].first || landOpen(x, id), `${l[id].name} is not anybody’s before its year`));
        const w = advise(x);
        if (w?.action.do === 'order') check(refusal(x, w.action.order) === null, `story ${i}: ${w.id} would be refused`);
        check(x.saga!.chapter > 2 || !x.war, 'no bands before 1386');
        if (looks % 60 === 0) invariants(x, `story ${i}, ${x.saga!.chapter}`);
      });
      fitAll();
      check(s.saga!.done && s.result !== 'lost' && lines.length === 8, `story ${i} is finished (${s.result}, chapter ${s.saga!.chapter})`);
      for (const n of s.saga!.past) for (const id of n.met) (met.get(n.chapter) ?? met.set(n.chapter, new Set()).get(n.chapter)!).add(id);
      console.log(`     story ${i}: ${lines.map(x => `${x.result} ${x.households}`).join(', ')}`);
    }
    for (const [no, ids] of met) console.log(`     ${CHAPTERS[no - 1].title}: met by somebody: ${[...ids].join(', ')}`);
  });
}
