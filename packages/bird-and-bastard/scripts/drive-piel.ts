/**
 * The ninth chapter held to what it says (inside `npm run drive:bird`; `--only piel` runs these alone): that a finished story stays finished until it is asked to go on, and
 * then only where it can; the words, by every way out of Bosworth; every answer against its figures; the landing and the four things that can be done at the ford, through the
 * books and with every man counted; the eight endings, each at each difficulty; the last page against the state; and the house kept for the lone start. The field itself is held
 * by drive-battle.ts. The deep run plays whole codas from every way out of Bosworth.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { newField } from '../src/sim/battle';
import { comesFirst, leadTo, madeFor, makersOf } from '../src/sim/aims';
import { CHAPTERS, aimText, aimsOf, answerRefusal, closesAt, endOf, judge, openingOf, questionOf, startOf, tickOf, whyJudged } from '../src/sim/chapters';
import { fromPiel } from '../src/sim/eve';
import { homesIn } from '../src/sim/growth';
import { lastAccount } from '../src/sim/lastaccount';
import { lordOf } from '../src/sim/lords';
import { draftRealm } from '../src/sim/realm';
import { FREEHOLD } from '../src/sim/land';
import { inStore } from '../src/sim/logistics';
import { openingSilver, priceOf } from '../src/sim/manor';
import { money } from '../src/sim/money';
import { processAction as act, refusal } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { askedFor, atFord, cornIn, foes, hiding, landingOf, pielCourt, pielTick, sendWith, wanted } from '../src/sim/piel';
import { pielAccount } from '../src/sim/pielaccount';
import { ASKS, ACT, BOUND, COMES, LANDED, LAST_CALL, OPENS, EATS, PIEL, STORY, TOLD, TOLD_LAST, cornFor, codaRefusal, landing } from '../src/sim/pielbase';
import { QUESTIONS } from '../src/sim/pielquestions';
import { AGAIN, ALONE, ARMS, BOND, CALL, FRIEND_AT, GO, MORE_ARMS, PAYS, SPEAKS, SPOILT, SPOKEN_FINE } from '../src/sim/pielrules';
import { ENDS } from '../src/sim/pielwords';
import { GOODS, SEASON } from '../src/sim/rules';
import { isCurrentShape, migrateState } from '../src/sim/state';
import { draft, waits } from '../src/sim/tick';
import { fit, unfit } from '../src/sim/wings';
import * as wing from '../src/sim/pielwing';
import type { Band, CodaEnd, Difficulty, EndingKey, GameAction, GameState } from '../src/sim/types';
import { heartsSaid, said } from './said';
import { PIEL_PLANS, type PielPlan } from './piel-plans';
import { SOUND, playHeeding, sagaTurn } from './saga';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const HARD: readonly Difficulty[] = ['gentle', 'fair', 'hard'];
const WAS = Object.keys(FRIEND_AT) as EndingKey[];
const freeze = <T,>(x: T): T => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const saved = (s: GameState): GameState => migrateState(JSON.parse(JSON.stringify(packState(s))));
const on = (s: GameState, ticks: number): GameState => act(s, { type: 'ADVANCE', ticks });
const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
const look = (name: string) => JSON.parse(gunzipSync(readFileSync(new URL(`./look/${name}.json.gz`, import.meta.url))).toString());
const RAW: unknown = JSON.parse(readFileSync(new URL('../src/data/piel.json', import.meta.url), 'utf8'));
const alone = (difficulty: Difficulty = 'fair', seed = 'piel'): GameState => fromPiel(RAW, { id: 'piel', name: 'Piel', difficulty, open: false, seed, createdAt: 5 });
const LAST = look('bosworth_days').last;
const DAY = look('piel_days').landing;
/** The day the landing is heard of, in a house that came out of Bosworth so. */
function heard(difficulty: Difficulty = 'fair', was: EndingKey = 'home', friend?: number): GameState {
  const s = migrateState(structuredClone(DAY));
  // The first day's silver is by difficulty, and the purse is made to agree with what there is.
  const was0 = openingSilver(s);
  s.setup.difficulty = difficulty;
  s.purse.received += was0 - openingSilver(s);
  const c = s.saga!.coda!;
  c.was = was;
  s.saga!.ending!.key = was;
  c.friend = friend ?? FRIEND_AT[was];
  c.then.asks = ALONE[difficulty];
  return s;
}
const purse = (s: GameState, pence: number): GameState => { s.silver += pence; s.purse.received += pence; return s; };
/** On from the landing by a plan, with nothing done but what waits to be done. `each` sees every state on the way. */
function through(s: GameState, plan: PielPlan, each?: (s: GameState) => void, step = 200, until = Infinity): GameState {
  if ((plan === 'earl' || plan === 'both') && !s.saga!.coda!.men) { s = draft(s); sendWith(s, 'derby'); }
  if (plan === 'sued') s = purse(draft(s), 6000);
  for (let k = 0; s.status === 'active' && s.tick < until; k++) {
    if (k > 9000) throw new Error(`${plan} does not end`);
    // Lost on purpose: nobody is told anything, and the last of it is put as it would have been.
    if (plan === 'corn' && s.field && s.field.won === null) { s = structuredClone(s); s.field!.won = 1; }
    s = waits(s) ? sagaTurn(s, {}, { ...SOUND, piel: plan }) : on(s, Math.min(step, until - s.tick));
    each?.(s);
  }
  return s;
}
/** Grown people of the dale, at home, on the road, or away and not told of. */
const census = (s: GameState): number => {
  const c = s.saga!.coda!;
  const m = s.saga!.marks;
  const of = (l: readonly { from: readonly (readonly number[])[] }[]) => l.reduce((n, x) => n + x.from.reduce((k, r) => k + r[1], 0), 0);
  // Before word of Stoke those who are with somebody else are in nobody's list but the coda's. After it they are on the road home, and the dead with them, until they are told of.
  return s.buildings.reduce((n, b) => n + b.adults, 0) + (s.field ? of(s.saga!.host ?? []) : 0) + (c.men && !m.told ? of(c.men.companies) : 0) + (s.saga!.homeward ?? []).reduce((n, h) => n + h.lost + h.from.reduce((k, r) => k + r[1], 0), 0);
};
/** The same without the dead who are not told of. Indentured men are of no cottage, and are in neither. */
const living = (s: GameState): number => census(s) - (s.saga!.homeward ?? []).reduce((n, h) => n + h.lost, 0);
/** What each of the three makes of you. */
const three = (s: GameState) => ({ king: lordOf(s, 'crown')!.favour, earl: lordOf(s, 'stanley')!.favour, friend: s.saga!.coda!.friend });

/** A finished dale carried on to a day. */
const more9 = (end: GameState, day: number): GameState => { let s = act(end, { type: 'CONTINUE' }); while (s.tick < day) s = waits(s) ? sagaTurn(s, {}, SOUND) : on(s, Math.min(100, day - s.tick)); return s; };

export function drivePiel(section: Section, check: Check, invariants: (s: GameState, at: string) => void, deep: boolean, part = 1, parts = 1, shuffle: (o: unknown) => unknown = x => x): void {
  const plain = (t: string, at: string) => check(t.trim().length > 0 && !/—|undefined|NaN|null|  |\{|\}|\b1 loads|\b1 men\b|\bone (loads|men|are)\b/.test(t) && /[.?”]$/.test(t.trim()), `${at} is badly put: ${t}`);
  const c9 = CHAPTERS[PIEL - 1];

  section('piel: a finished story stays finished until it is asked to go on', () => {
    check(STORY === 8 && CHAPTERS.length === 9 && startOf(c9) === OPENS && OPENS === endOf(CHAPTERS[7]) && closesAt(c9) === 'Christmas, 1487' && endOf(c9) === tickOf(1487) + 3 * SEASON, 'it runs from Michaelmas 1485 to Christmas 1487');
    // As a save of the build before this has it.
    const end = migrateState(structuredClone(LAST));
    check(isCurrentShape(end) && end.schema === 8 && end.saga!.done && end.status === 'ended' && end.saga!.chapter === 8 && !end.saga!.coda && lastAccount(end) !== null, 'the last account is still the last account');
    const old = JSON.parse(JSON.stringify(end)); old.schema = 7; for (const h of old.realm.houses) h.dale.schema = 7;
    check(isDeepStrictEqual(migrateState(old), end), 'a save of the seventh schema is brought up, and nothing in it is changed');
    freeze(end);
    const on9 = act(end, { type: 'CODA' });
    check(on9 !== end && on9.tick === end.tick && on9.status === 'active' && on9.result === null && on9.saga!.chapter === 9 && !on9.saga!.done && on9.silver === end.silver && isDeepStrictEqual(on9.buildings, end.buildings), 'asked, it goes on from the same day with the same dale');
    check(isCurrentShape(on9) && isDeepStrictEqual(saved(on9), JSON.parse(JSON.stringify(on9))), 'and is saved and opened as it is');
    invariants(on9, 'gone on to Piel');
    check(refusal(on9, { type: 'CODA' }) !== null && act(on9, { type: 'CODA' }) === on9 && lastAccount(on9) === null, 'it is gone on to once');
    check(refusal(end, { type: 'TURN', policy: 'save' }) !== null && refusal(end, { type: 'CONTINUE' }) === null, 'and nothing else leads to it');
    // Where it cannot.
    const no = (f: (s: GameState) => void, re: RegExp, what: string) => { const s = structuredClone(end); f(s); freeze(s); const why = codaRefusal(s); check(why && re.test(why) && act(s, { type: 'CODA' }) === s, `${what}: ${why}`); if (why) plain(why, what); };
    no(s => { s.saga!.ending!.king = 'richard'; }, /King Richard has the crown/, 'Richard is king');
    no(s => { s.saga!.done = false; }, /follows the last account/, 'the story is not finished');
    no(s => { s.saga!.chapter = 7; }, /follows the last account/, 'nor at the eighth');
    no(s => { delete s.saga!.ending; }, /never came to Bosworth/, 'it never came to Bosworth');
    no(s => { for (const b of s.buildings) { b.homes = 0; b.adults = 0; } }, /nobody left/, 'the dale is empty');
    no(s => { s.status = 'active'; s.tick = LAST_CALL; }, /too late/, 'it is 1487');
    // Whoever is left out of the pardon by name is offered the only one there is, whenever he begins, and has his land back by it.
    const carried = more9(end, LAST_CALL - 600);
    for (const was of ['attainted', 'pardon'] as const) {
      const late = structuredClone(carried);
      late.saga!.ending!.key = was;
      const out = act(late, { type: 'CODA' });
      check((out.saga!.marks['put:oath'] === undefined) === (was === 'attainted'), `${was}: begun in the winter of 1486, the oath is ${was === 'attainted' ? 'still to be taken' : 'long since taken'}`);
      check(/Broughton/.test(openingOf(out)) && !/He is in the woods/.test(openingOf(out)) && /at home in his tower/.test(openingOf(out)), `${was}: and Broughton is not said to be in the woods, who has been out of them since August`);
      if (was !== 'attainted') continue;
      // Two manors the king had of him.
      out.saga!.ending!.land = out.realm!.owner.flatMap((o, id) => (!o || out.holds!.includes(id) ? [] : [id])).slice(-2);
      for (const id of out.saga!.ending!.land) out.realm!.owner[id] = FREEHOLD;
      let t = out;
      for (let k = 0; k < 60 && !t.saga!.ask; k++) t = on(t, 10);
      check(t.saga!.ask?.id === 'oath' && /last August/.test(questionOf(t)!.text), 'it is asked, and says when the rest were asked');
      const land = t.saga!.ending!.land;
      const u = act(t, { type: 'ANSWER', ask: 'oath', choice: 'swear' });
      check(land.length === 2 && land.every(id => u.holds!.includes(id)), `and ${land.length} manors come back with it`);
    }
    // What is sold between the last account and the first page of this one is no reason to ask for less.
    {
      const again = act(end, { type: 'CONTINUE' });
      const bare = structuredClone(again);
      for (const b of bare.buildings) for (const g of EATS) { bare.book[g].sold += b.stock[g]; b.stock[g] = 0; }
      const [a, b] = [act(end, { type: 'CODA' }), act(bare, { type: 'CODA' })];
      check(b.saga!.coda!.then.corn === a.saga!.coda!.then.corn && wanted(b) === wanted(a) && cornIn(b) < cornIn(a), `with the barn sold up it still asks for ${wanted(a)} (${wanted(b)})`);
    }
    // The offer says what will be asked, and it is what is asked.
    { const out = act(end, { type: 'CODA' }); check(cornFor(end.setup.difficulty, homesIn(end), cornIn(end)) === wanted(out), 'what the offer says will be asked is what is asked'); }
    // A company with nothing in it is no company, and a save with one is not opened.
    {
      const out = through(heard('fair', 'thanks'), 'earl', undefined, 10, LANDED + 40);
      const c0 = out.saga!.coda!.men!.companies[0];
      const spoilt = (f: (s: any) => void) => { const x = JSON.parse(JSON.stringify(out)); f(x); return isCurrentShape(x); };
      const first = (f: (c: any) => void) => (s: any) => f(s.saga.coda.men.companies[0]);
      check(isCurrentShape(out) && c0.from.length > 0, 'with men away it is whole');
      const bad: [string, (s: any) => void][] = [
        ['nothing in it', s => { s.saga.coda.men.companies = [null]; }], ['a cottage that never was', first(c => { c.from[0][0] = 999999; })], ['no cottage', first(c => { c.from[0][0] = 0; })], ['fewer than nobody of a cottage', first(c => { c.from[0][1] = -1; })],
        ['half a man of a cottage', first(c => { c.from[0][1] = 0.5; })], ['fewer than nobody in it', first(c => { c.men = -1; })], ['half a man', first(c => { c.men = 1.5; })], ['more home than went', first(c => { c.men = c.went + 1; })], ['a manor that is not there', first(c => { c.manor = 999; })], ['more of it than went', first(c => { c.from[0][1] = c.went + 5; })],
        ['fewer dead than none', s => { s.saga.coda.men.dead = -1; }], ['a friend beyond a hundred', s => { s.saga.coda.friend = 101; }], ['fewer than nobody on the fell', s => { s.saga.coda.hid.men = -2; }], ['silver short of nothing', s => { s.saga.coda.took.pence = -1; }],
        ['men on the way home from no cottage', s => { s.saga.homeward = [{ at: s.tick + 9, of: 'stoke', from: [[999999, 1]], kept: 0, arms: 0, timber: 0, bread: 0, ponies: 0, lost: 0 }]; }], ['half a man on the way home', s => { s.saga.homeward = [{ at: s.tick + 9, of: 'stoke', from: [[1, 0.5]], kept: 0, arms: 0, timber: 0, bread: 0, ponies: 0, lost: 0 }]; }],
        ['a loss below nothing on the way home', s => { s.saga.homeward = [{ at: s.tick + 9, of: 'stoke', from: [], kept: 0, arms: 0, timber: 0, bread: 0, ponies: 0, lost: -1 }]; }], ['land that is not there', s => { s.saga.ending.land = [999]; }], ['a levy from no cottage', s => { s.guard.from = [[999999, 1]]; }], ['half a man in the levy', s => { s.guard.awayFrom = [[1, 0.5]]; }],
      ];
      for (const [what, f] of bad) check(!spoilt(f), `a save with ${what} is not opened`);
    }
    // Asked of an empty barn, or not at all: neither is put after its day.
    for (const id of ['dearth', 'again']) { const q = QUESTIONS.find(x => x.id === id)!; const s = structuredClone(heard()); for (const b of s.buildings) for (const g of EATS) b.stock[g] = 0; check(q.when!({ ...s, tick: q.by! }) && !q.when!({ ...s, tick: q.by! + 10 }), `${id} lapses on its last day`); }
    // Carried on, it comes in on the day it has got to, and is not asked last year's questions.
    let more = act(end, { type: 'CONTINUE' });
    more = { ...more, tick: OPENS + 2400 };
    const late = act(more, { type: 'CODA' });
    check(late.saga!.coda!.from === more.tick && late.saga!.marks['put:fells'] === 1 && late.saga!.marks['put:lovell'] === 1 && !late.saga!.marks['put:call'], 'a dale that was carried on is asked only what is still to come');
    // A save damaged in it is not opened, and one without it needs no rules of its own to be read.
    for (const [what, f] of [['none', s => { delete s.saga!.coda; }], ['a friend who is no number', s => { (s.saga!.coda as { friend: unknown }).friend = 'x'; }], ['an ending there is not', s => { (s.saga!.coda as { end: unknown }).end = 'x'; }], ['hidden goods there are not', s => { (s.saga!.coda!.hid as { goods: unknown }).goods = [['gold', 1]]; }]] as [string, (s: GameState) => void][]) { const s = structuredClone(on9); f(s); check(!isCurrentShape(s), `a coda with ${what} is not opened`); }
    const eight = structuredClone(end); eight.saga!.coda = structuredClone(on9.saga!.coda!); check(!isCurrentShape(eight), 'nor one in the eighth chapter');
    unfit('piel');
    try { check(isCurrentShape(migrateState(JSON.parse(JSON.stringify(packState(on9))))) && on(act(end, { type: 'CONTINUE' }), 20).tick === end.tick + 20, 'without the rules of the chapter a save of it is still read, and any other dale played'); } finally { fit('piel', wing); }
  });

  section('piel: the words', () => {
    const first = new Set<string>();
    for (const was of WAS) {
      const s = heard('fair', was);
      const t = openingOf(s);
      first.add(t);
      check(count(t) <= 95, `${was}: it opens in ninety-five words (${count(t)})`);
      plain(t, `the opening after ${was}`);
      check(/Broughton/.test(t) && /yours is one of the names/.test(t) === (was === 'attainted') && /for King Richard/.test(t) === (was === 'pardon') && /thanked you|letter is in the chest|list of the king/.test(t) === ['honour', 'thanks', 'late'].includes(was), `${was}: it is true of that house`);
      for (const q of QUESTIONS) {
        for (const friend of [5, 40, 90]) for (const did of ['held', 'lost', 'sold', 'shut', 'went'] as const) {
          if (q.id !== 'progress' && q.id !== 'barn' && did !== 'held') continue;
          const x = heard('hard', was, friend);
          x.saga!.coda!.did = did;
          x.saga!.marks.stand = 40;
          x.saga!.ask = { id: q.id, at: x.tick };
          const p = questionOf(x)!;
          check(count(p.text) <= 95 && p.title.length <= 34, `${q.id} is asked in ninety-five words (${count(p.text)})`);
          plain(p.text, q.id);
          check(q.id === 'stoke' ? p.choices.length === 1 : p.choices.length >= 2 && p.choices.length <= 4, `${q.id} has two to four answers`);
          for (const a of p.choices) { check(count(a.does) <= 56 && a.label.length <= 36, `${q.id}/${a.id} says what it does in few words (${count(a.does)}, ${a.label.length})`); plain(a.does, `${q.id}/${a.id}`); }
          check(p.choices.some(a => answerRefusal(x, q.id, a.id) === null), `${q.id}: something can always be said (${was}, ${did})`);
          x.silver = 0; x.ponies = 0; for (const b of x.buildings) for (const g of GOODS) b.stock[g] = 0;
          check(questionOf(x)!.choices.some(a => answerRefusal(x, q.id, a.id) === null), `${q.id}: and by a house with nothing at all`);
          for (const a of questionOf(x)!.choices) plain(a.does, `${q.id}/${a.id}, of a house with nothing`);
        }
      }
    }
    check(first.size === 6, 'each way out of Bosworth has a page of its own');
    check(QUESTIONS.map(q => q.id).sort().join() === [...ASKS].sort().join() && QUESTIONS.every(q => q.chapter === 9 && (q.road || (q.at > OPENS && q.at < endOf(c9) - 60))), 'what may be asked is what a save is checked by');
    plain(c9.note, 'the note');
    check(/Recorded:/.test(c9.note) && /Disputed:/.test(c9.note) && /Invented:/.test(c9.note) && /No record brings any of that army here/.test(c9.note) && c9.opens.length > 0, 'it says what is recorded, disputed and invented');
  });

  section('piel: every answer does what it says', () => {
    let asked = 0;
    for (const was of ['honour', 'attainted'] as const) for (const q of QUESTIONS) for (const did of ['held', 'lost', 'sold', 'shut', 'went'] as const) {
      if (q.id === 'stoke' || (q.id !== 'progress' && did !== 'held')) continue;
      const s = purse(heard('fair', was, 45), 12000);
      const g = s.saga!;
      for (const l of g.lords!) l.favour = 50;
      if (did === 'went' || q.id === 'progress') lordOf(s, 'stanley')!.favour = 60;
      g.marks.stand = 60;
      if (was === 'attainted') g.ending!.land = s.realm!.owner.flatMap((o, id) => (o < -1 && !s.holds!.includes(id) ? [id] : [])).slice(0, 2);
      if (q.id === 'progress') g.coda!.did = did;
      if (q.id === 'barn') { s.buildings[0].stock.dairy += 2; s.book.dairy.open += 2; s.since.book.dairy.open += 2; }
      g.marks.landing = 3;
      g.ask = { id: q.id, at: s.tick };
      freeze(s);
      for (const a of questionOf(s)!.choices) {
        if (answerRefusal(s, q.id, a.id) !== null) continue;
        const t = act(s, { type: 'ANSWER', ask: q.id, choice: a.id });
        const at = `${q.id}/${a.id} (${was}${q.id === 'progress' ? `, ${did}` : ''})`;
        asked++;
        check(t !== s && t.saga!.ask === null, `${at} can be given`);
        if (t.field) continue;
        const [x, y] = [three(s), three(t)];
        // Every figure of opinion in the words, and no opinion moved that is not in them. What the dice decide is said to be a chance.
        const chance = /chance/.test(a.does);
        // Who, which way and how much, for everybody it moves and nobody else.
        const words = said(a.does);
        const odds = Number(/then he thinks (\d+) the worse|does not, he thinks (\d+) the worse/.exec(a.does)?.slice(1).find(Boolean) ?? 0);
        for (const [who, by] of [['king', y.king - x.king], ['stanley', y.earl - x.earl], ['broughton', y.friend - x.friend]] as const) check((words.get(who) ?? 0) === by || (chance && who === 'king' && odds > 0 && by === -odds), `${at}: ${who} moves by ${by}, and it says ${words.get(who) ?? 'nothing'}: ${a.does}`);
        const [was1, now1] = [s, t].map(d => d.buildings.filter(b => b.kind === 'cottage' && b.homes > 0));
        check(now1.every((b, i) => b.heart === Math.max(0, Math.min(100, was1[i].heart + heartsSaid(a.does)))), `${at}: hearts move as it says: ${a.does}`);
        const paid = s.silver - t.silver;
        const sum = /£(\d+)(?: (\d+)s)?(?: (\d+)d)?|(\d+)s(?: (\d+)d)?/.exec(a.does);
        if (paid) check(sum && a.does.includes(money(Math.abs(paid))), `${at}: silver moves by ${paid}, and it says how much: ${a.does}`);
        // The price they pay, worked out here from what the packmen would give.
        if (a.id === 'sell') { const full = GOODS.reduce((n, g) => n + (inStore(s, g) - inStore(t, g)) * priceOf(s, g).give, 0); check(full > 0 && -paid === Math.floor((full * PAYS.fair) / 100) && a.does.includes(`${PAYS.fair} in 100`), `${at}: ${-paid} for what is worth ${full}`); }
        if (q.id === 'oath' && a.id === 'surety') check(a.does.includes(money(BOND)) && t.saga!.marks.surety === 1, `${at}: the bond is named`);
        check(t.holds!.length - s.holds!.length === (q.id === 'oath' && a.id !== 'home' && was === 'attainted' ? s.saga!.ending!.land.length : 0), `${at}: land comes back to those who swear for it, and to nobody else`);
        invariants(t, at);
        check(census(t) === census(s) && t.saga!.answers.at(-1)!.join() === `${q.id},${a.id}`, `${at}: nobody is lost by saying it, and it is remembered`);
      }
    }
    check(asked > 40, `${asked} answers were given`);
    // A friend is paid in full.
    { const s = heard('hard', 'attainted', 80); s.saga!.marks.landing = 3; s.saga!.marks.stand = 60; s.saga!.ask = { id: 'asked', at: s.tick }; const t = act(s, { type: 'ANSWER', ask: 'asked', choice: 'sell' }); check(t.silver - s.silver === GOODS.reduce((n, g) => n + (inStore(s, g) - inStore(t, g)) * priceOf(s, g).give, 0), 'and a friend is paid what the packmen would give'); }
    // At Lady Day 1487 more arms are wanted than were enough for a quiet year, and whoever had met that aim has it to meet again.
    for (const stocked of [false, true]) {
      const s = structuredClone(alone('fair'));
      const first = aimsOf(s)!.find(a => a.id === 'arms')!.at(s)[1];
      s.tick = LAST_CALL - 5; s.saga!.marks['had:iron'] = s.book.iron.made; s.chapter.met = ['arms', 'crown'];
      if (stocked) { const n = 60 - inStore(s, 'arms'); s.buildings[0].stock.arms += n; s.book.arms.open += n; }
      const d = draft({ ...s, tick: LAST_CALL }); pielTick(d);
      const then = aimsOf(d)!.find(a => a.id === 'arms')!.at(d)[1];
      check(then === first + AGAIN.fair && d.chapter.met.join() === 'crown' && d.news.some(n => n.text.includes(`${then} loads`)) === !stocked, `${first} loads of arms, and from Lady Day 1487 ${then}: ${stocked ? 'there already, and nothing said' : 'and it is said'}`);
      const e = { ...d, news: [] }; pielTick(e); check(!e.news.length, 'once');
    }
    // The Earl lends what is short of half a load to a household, and no more.
    for (const [left, bare] of [[0, false], [30, false], [30, true]] as const) {
      const s = structuredClone(heard('fair'));
      if (bare) s.saga!.coda!.then.corn = 10;
      for (const b of s.buildings) for (const g of EATS) { s.book[g].used += b.stock[g]; b.stock[g] = 0; }
      s.buildings[0].stock.oats += left; s.book.oats.used -= left; s.saga!.marks.landing = 3; s.saga!.ask = { id: 'again', at: s.tick };
      const t = act(s, { type: 'ANSWER', ask: 'again', choice: 'ask' });
      check(cornIn(t) === (bare ? homesIn(s) : Math.ceil(homesIn(s) / 2)) && questionOf(s)!.choices[0].does.includes(`${cornIn(t) - left} loads`), `with ${left} in the barn he sends ${cornIn(t) - left} for ${homesIn(s)} households`);
    }
    // The Earl's word is had by whoever stands well with him, for less, and by nobody else.
    for (const did of ['went', 'sold'] as const) for (const favour of [SPEAKS, SPEAKS - 1]) {
      const s = purse(heard('fair', 'home'), 12000);
      lordOf(s, 'stanley')!.favour = favour; s.saga!.coda!.did = did; s.saga!.marks.landing = 3; s.saga!.ask = { id: 'progress', at: s.tick };
      const no = answerRefusal(s, 'progress', 'earl');
      check(favour >= SPEAKS ? no === null : !!no && no.includes(`${favour}`) && no.includes(`${SPEAKS}`), `${did}, at ${favour} with the Earl: ${no ?? 'he will say a word'}`);
      if (!no) { const t = act(s, { type: 'ANSWER', ask: 'progress', choice: 'earl' }); check(s.silver - t.silver === SPOKEN_FINE / (did === 'went' ? 1 : 2) && t.saga!.marks.sued === 1, `${did}: and it costs less for it`); }
    }
    // Stoke by the dice, many times over: never more than half of those who went with Broughton, and sometimes just half.
    {
      const s = through(heard('fair', 'home'), 'named', undefined, 10, TOLD - 10);
      const dead = Array.from({ length: 80 }, (_, i) => on({ ...s, rng: s.rng + i * 7919, war: { ...s.war!, bands: [], sieges: [] } }, 10).saga!.coda!.men!.dead);
      check(Math.max(...dead) === GO / 2 && Math.min(...dead) < GO / 3, `of ${GO} with Broughton between ${Math.min(...dead)} and ${Math.max(...dead)} are lost, and never more than half`);
    }
    // The corn alone is not enough, nor the arms.
    for (const d of HARD) {
      const s = heard(d);
      const [need, want] = [aimsOf(s)!.find(a => a.id === 'arms')!.at(s)[1], wanted(s)];
      s.chapter.met = [];
      const hall = s.buildings.find(b => b.kind === 'hall')!;
      hall.stock.oats += Math.max(0, want - cornIn(s));
      hall.stock.arms += need - 1 - inStore(s, 'arms');
      check(judge(s) !== 'thriving' && need === Math.max(ARMS, s.saga!.coda!.then['Arms in store, in loads'] + MORE_ARMS[d]) + AGAIN[d], `${d}: a load of arms short is short`);
      hall.stock.arms++;
      check(judge(s) === 'thriving', `${d}: and with it, and ${want} loads of corn, the house thrives`);
      hall.stock.oats -= cornIn(s) - want + 1;
      check(judge(s) !== 'thriving', `${d}: a load of corn short is short`);
    }
    // The four orders that belong to it, refused by the same object.
    const s = freeze(heard());
    const l = landingOf(s);
    for (const a of [{ type: 'LANDING', hide: -1 }, { type: 'LANDING', hide: l.ready + 1 }, { type: 'LANDING', hide: 1.5 }, { type: 'LANDING', hide: '4' }, { type: 'ADVANCE', ticks: 1 }, { type: 'PLACE', kind: 'cottage', node: 5 }, { type: 'CODA' }] as GameAction[]) check(refusal(s, a) !== null && act(s, a) === s, `${JSON.stringify(a)} is refused while the landing waits`);
    check(refusal(alone(), { type: 'LANDING', hide: 0 }) !== null, 'nobody hides before anybody has landed');
  });

  section('piel: the landing, and the ford', () => {
    for (const difficulty of HARD) {
      const s = freeze(heard(difficulty));
      const l = landingOf(s);
      check(landing(s) && waits(s) && l.ready >= 40 && l.food === cornIn(s) && l.food > 20, `${difficulty}: it waits, with men and corn to be settled (${l.ready}, ${l.food})`);
      for (const hide of [0, 1, Math.floor(l.ready / 2), l.ready]) {
        const h = hiding(s, hide);
        let t = act(s, { type: 'LANDING', hide });
        const at = `${difficulty}, ${hide} hide`;
        invariants(t, at);
        const line = atFord(t);
        check(h.line === (line ?? []).reduce((n, x) => n + x.men, 0) && h.seat === (line ?? []).filter(x => x.arm === 'arms').reduce((n, x) => n + x.men, 0), `${at}: the page says how many would stand (${h.line}, ${h.seat} of them men at arms)`);
        check(cornIn(t) === h.found && l.food - h.found === h.hidden && s.ponies - t.ponies === h.ponies && t.saga!.marks.stand === h.stand && !landing(t), `${at}: what was said is what is done`);
        const people = census(t);
        while (!t.saga!.ask) t = on(t, 5);
        check(t.tick >= s.tick + COMES && t.tick <= s.tick + COMES + 10 && t.saga!.ask!.id === 'asked', `${at}: they are at the ford two days after`);
        // Each of the four, with what it says it will cost.
        for (const id of ['sell', 'hold', 'shut', 'go']) {
          if (answerRefusal(t, 'asked', id) !== null) { check(id === 'hold' || id === 'go', `${at}: ${id} can always be said`); if (id === 'hold') check(atFord(t) === null, 'nobody is refused who could stand'); continue; }
          const does = questionOf(t)!.choices.find(c => c.id === id)!.does;
          const food = cornIn(t);
          let u = act(t, { type: 'ANSWER', ask: 'asked', choice: id });
          invariants(u, `${at}, ${id}`);
          const c = u.saga!.coda!;
          if (id === 'sell') { check(food - cornIn(u) === askedFor(t, food) && c.took.loads === askedFor(t, food) && u.silver - t.silver === c.took.pence && u.purse.sales - t.purse.sales === c.took.pence, `${at}: sold, it is paid for (${c.took.loads}, ${c.took.pence})`); check(does.includes(`${c.took.loads} load`), does); }
          if (id === 'shut') check(food - cornIn(u) === c.took.loads && u.silver === t.silver && t.ponies - u.ponies === c.took.ponies && does.includes(`${c.took.loads} load`), `${at}: shut out, they take what it said`);
          if (id === 'go') { check(c.men!.companies.reduce((n, x) => n + x.men, 0) === GO && census(u) === census(t) && food - cornIn(u) === c.took.loads, `${at}: ${GO} go, and ${c.took.loads} loads`); check(answerRefusal(u, 'asked', 'go') !== null, 'once'); }
          if (id !== 'hold') continue;
          const n = u.field!.companies.filter(x => x.party === 0).reduce((k, x) => k + x.men, 0);
          const them = u.field!.companies.filter(x => x.party !== 0).reduce((k, x) => k + x.men, 0);
          check(Math.abs(them - foes(t)) <= 5 && does.includes(`about ${foes(t)}`) && questionOf(t)!.text.includes(`about ${foes(t)} of them`), `${at}: and about as many come as it said (${them}, ${foes(t)})`);
          check(u.field!.id === 'esk' && does.startsWith(`${n} men`) && census(u) === census(t), `${at}: as many stand as it said (${n})`);
          for (const won of [0, 1, -1] as const) {
            const f = structuredClone(u);
            f.field!.won = won;
            for (const x of f.field!.companies) if (x.party === 0) x.men = Math.max(0, x.men - 20);
            const v = act(f, { type: 'LEAVE' });
            invariants(v, `${at}, ${won === 1 ? 'lost' : 'held'}`);
            const rec = v.saga!.fields!.at(-1)!;
            check(v.saga!.coda!.did === (won === 1 ? 'lost' : 'held') && rec.of === 'esk' && rec.year === 1487 && rec.went === n && rec.dead <= Math.floor(n / 3) && living(v) <= census(t) && living(v) >= census(t) - rec.dead, `${at}: ${rec.dead} of ${rec.went} lost, and never more than a third`);
            check((food - cornIn(v) > 0) === (won === 1) && (won !== 1 || does.includes(`${v.saga!.coda!.took.loads} load`)), `${at}: corn goes only when the ford does`);
            const w = through(v, 'ford', undefined, 10, v.tick + 40);
            check(!w.saga!.homeward && census(w) >= living(v) - 3 && w.guard!.dead - v.guard!.dead === rec.dead, `${at}: home by dark, and the dead are told`);
          }
          u = t;
        }
        // Down from the fell again, less what was spoilt.
        t = act(t, { type: 'ANSWER', ask: 'asked', choice: 'shut' });
        const loose = t.saga!.coda!.hid;
        const v = through(t, 'shut', undefined, 10, t.tick + 50);
        check(!v.saga!.coda!.hid.goods.length && v.ponies - t.ponies === loose.ponies, `${at}: it is all down off the fell`);
        const lost = Math.floor(h.hidden / SPOILT);
        if (hide) check(lost ? v.news.some(n => new RegExp(`${lost === 1 ? 'One was' : `${lost} were`} spoilt`).test(n.text)) : !v.news.some(n => /spoilt/.test(n.text)), `${at}: one load in ${SPOILT} spoilt (${lost})`);
        check(JSON.stringify(v.guard!.raid?.lost ?? []) === JSON.stringify(t.guard!.raid?.lost ?? []), `${at}: and it is not put down in the account to raiders and fire`);
        check(census(v) >= people - 6, `${at}: nobody was mislaid`);
      }
    }
    // A friend's people hang back, and an enemy's help themselves.
    const host = (friend: number) => newField('esk', { own: [{ id: 1, name: 'x', manor: 0, arm: 'bill', men: 40, went: 40, from: [], fed: 0, forge: 0, gate: 0 }], seed: 1, difficulty: 'fair', practice: 50, open: false, trust: friend, wind: 100, heart: 70, late: false });
    check(host(90).parties.length === 2 && host(40).parties.length === 3 && host(40).companies.filter(c => c.arm === 'pike').length === 2, 'Broughton’s people stay out of it for a friend');
    check(askedFor(heard('fair', 'home', 90), 90) < askedFor(heard('fair', 'home', 40), 90), 'and he asks for less');
  });

  section('piel: whatever is asked is asked in time, whoever is at the door', () => {
    const band = (s: GameState): GameState => {
      const b: Band = { id: 999999, side: -3, against: 0, aim: 'lift', stage: 'out', men: { bill: 0, bow: 0, horse: 6 }, began: 6, morale: 100, target: s.buildings[0].id, path: [s.buildings[0].node, s.buildings[0].node], i: 0, t0: s.tick, t1: s.tick + 1e6, loot: [], beasts: 0, seen: 0, since: s.tick, from: [] };
      return { ...s, war: { ...s.war!, bands: [...s.war!.bands.filter(x => x.id !== b.id), b] } };
    };
    // Riders lie out on the fell from the first days of June to November, and never go.
    for (const plan of deep ? (['sued', 'named', 'paid'] as const) : (['sued'] as const)) {
      let s = heard('fair', 'home');
      if (plan === 'sued') s = purse(draft(s), 6000);
      const asked: Record<string, number> = {};
      while (s.status === 'active') {
        s = band(s);
        if (s.saga!.ask) asked[s.saga!.ask.id] ??= s.tick;
        check(!s.saga!.marks.act || asked.progress, `${plan}: nobody is condemned before he is asked`);
        s = waits(s) ? sagaTurn(s, {}, { ...SOUND, piel: plan }) : on(s, 10);
      }
      check(asked.stoke === TOLD_LAST && asked.barn > asked.stoke && asked.progress === QUESTIONS.find(q => q.id === 'progress')!.by && asked.progress < BOUND, `${plan}: with riders out all summer, Stoke is told, and the rest is asked, before Michaelmas (${JSON.stringify(asked)})`);
      check(s.saga!.coda!.end === plan, `${plan}: and it ends as it was meant to (${s.saga!.coda!.end})`);
    }
    // And by itself: parliament waits for the answer, whatever day it is.
    for (const put of [false, true]) {
      const d = draft(heard('fair', 'home'));
      d.tick = ACT + 50; d.saga!.coda!.did = 'went'; d.realm = draftRealm(d.realm!);
      if (put) d.saga!.marks['put:progress'] = 1;
      pielCourt(d);
      check(!!d.saga!.marks.act === put, `parliament ${put ? 'sits when he has been asked' : 'does not sit until he has been asked'}`);
    }
    // The dates themselves: each before whatever it could be overtaken by.
    const by = (id: string) => QUESTIONS.find(q => q.id === id)!.by!;
    const at = (id: string) => QUESTIONS.find(q => q.id === id)!.at;
    check(QUESTIONS.every(q => q.road || (q.by! > q.at && q.by! < endOf(c9) - 60)), 'every one that waits for a quiet day has a last one');
    check(by('oath') < at('bench') && by('bench') < at('call') && by('call') < LANDED && by('barn') < at('progress') && by('progress') < BOUND && BOUND < ACT, 'and it comes before what follows from it');
  });

  section('piel: by any number of ticks at once, and from any save', () => {
    for (const [plan, until] of (deep ? [['earl', Infinity], ['sued', Infinity], ['ford', Infinity]] : [['earl', TOLD_LAST + 40], ['sued', TOLD_LAST + 40]]) as [PielPlan, number][]) {
      const from = heard('fair', 'thanks');
      const [a, b] = [through(from, plan, undefined, 7, until), through(from, plan, undefined, 100, until)];
      check(isDeepStrictEqual(a, b), `${plan}: by sevens it is as by hundreds`);
      let mid: GameState | null = null;
      through(from, plan, s => { if (!mid && s.saga!.marks.told) mid = s; }, 50, TOLD_LAST + 40);
      check(mid && isCurrentShape(mid) && isDeepStrictEqual(saved(mid), JSON.parse(JSON.stringify(mid))), `${plan}: saved with men away, it opens as it was`);
      check(isDeepStrictEqual(through(shuffle(saved(mid!)) as GameState, 'shut', undefined, 50, TOLD_LAST + 200), through(mid!, 'shut', undefined, 50, TOLD_LAST + 200)), `${plan}: and plays on the same with its keys in any order`);
    }
  });

  section(`piel: the eight endings${deep ? ', each at each difficulty' : ''}`, () => {
    const reached = new Set<CodaEnd>();
    for (const [i, difficulty] of HARD.entries()) for (const [k, plan] of PIEL_PLANS.entries()) {
      // Each of them at one difficulty in the short run, and all of them at all three in the deep one.
      if (!deep && k % 3 !== i) continue;
      if (deep && (i * 8 + k) % parts !== part - 1) continue;
      const from = heard(difficulty, WAS[k % 6]);
      let n = 0;
      let dead = 0;
      const go = (f: GameState) => through(f, plan, s => { if (++n % 8 === 0) invariants(s, `${plan} at ${s.tick}`); });
      let end = go(from);
      // The ford may be lost by whoever meant to hold it, two times in five on Hard: then on another day of the same house, five at the most.
      for (let day = 1; plan === 'ford' && end.saga!.coda!.end === 'corn' && day < 6; day++) end = go({ ...from, rng: from.rng + day });
      const c = end.saga!.coda!;
      const at = `${difficulty}, ${plan}`;
      reached.add(c.end!);
      check(c.end === plan && end.status === 'ended' && end.saga!.done && end.tick === endOf(c9) && end.saga!.past.at(-1)!.chapter === 9 && end.saga!.marks.act === 1 && !end.saga!.homeward, `${at}: it closes at Christmas, as it was meant to (${c.end})`);
      invariants(end, at);
      dead = c.men?.dead ?? 0;
      if (c.men) { const went = c.men.companies.reduce((t, x) => t + x.went, 0); check(went === (c.men.to === 'derby' ? CALL : GO) && dead <= (c.men.to === 'derby' ? went : went / 2) && end.saga!.fields!.some(f => f.of === 'stoke' && f.went === went && f.dead === dead), `${at}: ${dead} of ${went} lost at Stoke, and written down`); }
      // The last page against the state.
      const a = pielAccount(end)!;
      check(a && a.title === ENDS[plan].name && lastAccount(end) === null, `${at}: one last page, and the right one`);
      plain(a.text, `${at}: the ending`);
      for (const t of [...a.lines.map(x => x.why), ...a.fact.map(x => x.text), ...a.companies.map(x => x.where)]) plain(t, `${at}: a line of the page`);
      const line = (name: string) => a.lines.find(x => x.name === name)!;
      check(line('Households').now === homesIn(end) && line('Households').then === c.then.Households && line('Silver in the strongbox').now === end.silver && line('Silver in the strongbox').then === c.then['Silver in the strongbox'] && a.friends[0].now === lordOf(end, 'crown')!.favour, `${at}: the figures are the dale’s`);
      check(a.lines.length >= 10 && a.companies.every(x => x.home <= x.went) && a.fact.length >= 5, `${at}: a page with something on it`);
      if (plan === 'named') check(lordOf(end, 'crown')!.favour === 0 && judge(end) === 'faded' && /act/.test(whyJudged(end)), 'in the act, no corn makes up for it');
      else check(!/in the act/.test(a.text) && ['thriving', 'held', 'faded'].includes(judge(end)), `${at}: and judged on its corn`);
      if (plan === 'sued') check(end.saga!.marks.sued === 1 && /pardon/.test(a.text), 'he has his pardon');
      if (plan === 'paid' || plan === 'both') check(c.took.pence > 0 && /sold/.test(a.text), 'sold is sold');
      plain(whyJudged(end), `${at}: how it is judged`);
      // It goes on after, if it is wanted, and is never offered again.
      const more = act(end, { type: 'CONTINUE' });
      check(more !== end && on(more, 100).tick === end.tick + 100 && codaRefusal(more) !== null, `${at}: the dale goes on, and there is nothing more to go on to`);
    }
    if (!deep) check(reached.size === 8, `all eight are reached (${[...reached].join()})`);
  });

  section('piel: a bond is called in, and the aims have ways', () => {
    for (const box of [BOND * 2, 300]) {
      const s = heard();
      s.saga!.marks.surety = 1;
      let t = through(s, 'shut', undefined, 20, BOUND - 10);
      t = structuredClone(t); const by = box - t.silver; t.silver += by; t.purse.received += by;
      const u = on(t, 20);
      check(u.saga!.marks.bound === 1 && u.news.some(n => /You were bound for Sir Thomas Broughton/.test(n.text)) && u.purse.law - t.purse.law === Math.min(BOND, t.silver + u.purse.rents + u.purse.fines + u.purse.received - t.purse.rents - t.purse.fines - t.purse.received - (u.purse.wages - t.purse.wages) - (u.purse.tax - t.purse.tax) - (u.purse.gifts - t.purse.gifts) - (u.purse.war - t.purse.war) - (u.purse.land - t.purse.land) - (u.purse.bought - t.purse.bought) - (u.purse.tools - t.purse.tools) + (u.purse.sales - t.purse.sales)), `with ${box} in the box he pays what he owes, or what there is (${u.purse.law - t.purse.law})`);
    }
    // The bond is in the aims from the day it is sealed, and on the last page whatever became of it. All of these from one autumn.
    const autumn = through(heard(), 'shut', undefined, 50, BOUND - 10);
    const ended = (change: (s: GameState) => void): GameState => { const s = structuredClone(autumn); change(s); return through(s, 'shut', undefined, 100); };
    for (const box of [BOND * 2, 300, 0]) {
      const end = ended(t => {
        t.saga!.marks.surety = 1; const by = box - t.silver; t.silver += by; t.purse.received += by;
        check(aimsOf(t)!.find(a => a.id === 'purse')!.text.includes('£20') && /£20/.test(comesFirst(t, 'purse')), 'whoever is bound can read it among his aims');
      });
      const text = pielAccount(end)!.text;
      check(/You were bound in £20/.test(text) && !/owing nothing to anybody, and there/.test(text), `with ${box} in the box the last page says what became of the bond: ${text.slice(-120)}`);
    }
    {
      const end = ended(t => { t.saga!.coda!.was = 'attainted'; delete t.saga!.marks.sworn; });
      const text = `${pielAccount(end)!.text} ${whyJudged(end)} ${end.news.map(n => n.text).join(' ')}`;
      check(!/owing nothing to anybody|Nobody from Eskdale is\.|did not mention you/.test(text) && /dead man in law/.test(text) && /done to you two years ago/.test(text), `attainted in 1485 and never sworn, he is told so: ${text.slice(0, 200)}`);
      const swore = ended(t => { t.saga!.coda!.was = 'attainted'; t.saga!.marks.sworn = 1; });
      check(/owing nothing to anybody, and there/.test(pielAccount(swore)!.text) && swore.news.some(n => /Nobody from Eskdale is\./.test(n.text)), 'and one who has sworn since is not');
    }
    const wants = HARD.map(d => wanted(heard(d)));
    check(wants[0] < wants[1] && wants[1] < wants[2], `the last aim is higher the harder the game (${wants.join()})`);
    for (const when of [OPENS, LANDED, BOUND + 40]) for (const silver of [0, 24000]) {
      const s = when === OPENS ? alone() : when === LANDED ? heard() : through(heard(), 'shut', undefined, 20, when);
      s.silver = silver;
      check(aimText(s).split(' ').length < 26 && /1487/.test(aimText(s)), aimText(s));
      const all = aimsOf(s)!;
      check(all.length >= 4 && all.length <= 5 && new Set(all.map(a => a.id)).size === all.length, 'four or five aims');
      for (const a of [...all, { id: 'last', text: 'last', at: () => [0, 1] as [number, number] }]) {
        const [now, need] = a.at(s);
        check(Number.isInteger(now) && Number.isInteger(need) && now >= 0 && need > 0 && now <= need && a.text.length <= 60, `${a.id} can be counted (${now} of ${need}): ${a.text}`);
        const line = comesFirst(s, a.id);
        plain(line, `what comes first for ${a.id}`);
        const w = a.id === 'last' || waits(s) ? null : leadTo(s, a.id);
        if (w && 'order' in w) check(refusal(s, w.order) === null, `${a.id}: an order that is refused: ${refusal(s, w.order)}`);
      }
    }
  });

  // Eleven seconds a house, so in the deep run alone.
  if (deep) section('piel: by the one decision alone', () => {
    for (const [i, d] of HARD.entries()) for (const [k, seed] of ['a', 'b', 'c'].entries()) {
      if ((i * 3 + k) % parts !== part - 1) continue;
      const r = playHeeding(alone(d, seed), PIEL);
      const at = `${d}, ${seed}`;
      check(r.lines.length === 1 && r.lines[0].result !== 'lost', `${at}: whoever only does as he is advised gets through (${r.lines[0].result})`);
      check(r.undone <= 1 && r.under <= 1 && r.mute * 25 <= r.looks && r.dumb * 33 <= r.looks, `${at}: ${r.undone} orders taken back for nothing, ${r.under} under the bills, ${r.mute} and ${r.dumb} of ${r.looks} looks with nothing said (${r.undoing.join('; ')})`);
    }
  });

  section('piel: by itself, with its house', () => {
    for (const d of HARD) {
      const s = alone(d);
      const gift = leadTo(s, 'crown');
      check(!gift || !('order' in gift) || gift.order.type !== 'GIFT' || gift.order.n * 5 <= s.silver || gift.order.n === 480, `${d}: and nobody is told to send the king more than a fifth of what there is`);
      check(isCurrentShape(s) && s.id === 'piel' && s.setup.difficulty === d && !s.setup.open && s.tick === OPENS && s.saga!.chapter === 9 && s.status === 'active' && s.saga!.past.length === 8 && homesIn(s) > 80 && (RAW as GameState).schema === s.schema, `${d}: it opens on Michaelmas 1485`);
      invariants(s, `Piel alone, ${d}`);
      check(s.saga!.coda!.then['Silver in the strongbox'] === s.silver && s.saga!.coda!.then['Arms in store, in loads'] === inStore(s, 'arms'), `${d}: and what it had then is what it has`);
      check(isDeepStrictEqual(saved(s), JSON.parse(JSON.stringify(s))), `${d}: it is saved as it is`);
    }
    // The first season of it by the advice alone: no row of things to stop, and never a work that the arms want.
    {
      let stops = 0;
      const done = new Error('enough');
      let at = '';
      try {
        playHeeding(alone('gentle'), PIEL, undefined, undefined, (s, k) => {
          if (s.tick > OPENS + SEASON) throw done;
          const a = k.now?.action;
          if (a?.do !== 'order' || a.order.type !== 'WORK' || a.order.on || k.now!.id === at) return;
          at = k.now!.id;
          stops++;
          const kind = s.buildings.find(b => b.id === (a.order as { id: number }).id)!.kind;
          check(s.chapter.met.includes('arms') || !makersOf('arms').includes(kind) || ['farm', 'peat', 'woodcutter'].includes(kind), `the ${kind} is stopped while there are arms to find`);
        });
      } catch (e) { if (e !== done) throw e; }
      check(stops <= 1, `it does not open on a row of works to stop (${stops})`);
    }
    // Hungry or not, what an open aim is made at is not one of the things that may be stopped.
    { const s = alone('fair'); s.chapter.met = []; const kept = madeFor(s); check(kept.has('smithy') && kept.has('bloomery') && kept.has('charcoal') && kept.has('ironpit'), 'the smith and what feeds him are kept at work while the arms are not there'); s.chapter.met = ['arms']; check(!madeFor(s).has('smithy'), 'and may rest when they are'); }
    check(alone('gentle').silver > alone('hard').silver && !isDeepStrictEqual(alone('fair', 'a').rng, alone('fair', 'b').rng), 'an easier house has more, and a word sets the luck');
  });
}
