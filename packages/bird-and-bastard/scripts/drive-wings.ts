/**
 * The wings of the engine held to what src/sim/wings.ts says (inside `npm run drive:bird`; `--only wings` runs these alone): one that is wanted and not
 * here stops the game, and never lets it play on as if there were nothing; a dale is made, read and listed without any; and `needs` is never late. That last
 * is tried by playing with nothing fitted but what it said at the look before: the lone start here, and whole stories in the deep run (drive-chapters.ts).
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import * as field from '../src/sim/fieldwing';
import * as piel from '../src/sim/pielwing';
import * as rivals from '../src/sim/rivalswing';
import * as story from '../src/sim/storywing';
import { ASKED } from '../src/sim/asked';
import { POLICIES } from '../src/sim/between';
import { ASKS } from '../src/sim/pielbase';
import { CHAPTERS, POLICY_IDS, chapterWord, endOf, questionOf, tickOf } from '../src/sim/chapters';
import { processAction, refusal } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { PRESETS } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { waits } from '../src/sim/tick';
import { fit, isFitted, mayNeed, needs, unfit, type WingName, type Wings } from '../src/sim/wings';
import type { GameState } from '../src/sim/types';
import { eve, toEnding, atMuster } from './drive-bosworth';
import { later, opened } from './drive-chapters';
import { SOUND, sagaTurn } from './saga';
import { noTerms } from '../src/sim/online';
import { playMatch } from './rivalsplay';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;

/** As allwings.ts has them. A wing of your own wants its line here too, and nothing passes until it has one. */
const ALL: Wings = { field, piel, rivals, story };
export const NAMES = Object.keys(ALL) as WingName[];
/** Only these, until `fitAll`. */
export function fitOnly(names: readonly WingName[]): void { for (const n of NAMES) if (!names.includes(n)) unfit(n); else if (!isFitted(n)) fit(n, ALL[n]); }
export const fitAll = (): void => fitOnly(NAMES);
const having = <T,>(names: readonly WingName[], f: () => T): T => { fitOnly(names); try { return f(); } finally { fitAll(); } };
const without = (n: WingName) => NAMES.filter(x => x !== n);
/** What it says when it falls over, or null. */
const said = (f: () => unknown): string | null => { try { f(); return null; } catch (e) { return String(e); } };
const SAVES = ['s_sum', 's_big', 's_v3', 'saga_story', 'saga_tight', 'lk_big', 'war_siege', 'war_fight', 'advice_feast', 'bosworth_days', 'musters', 'piel_days'];
const go = (s: GameState, ticks: number) => processAction(s, { type: 'ADVANCE', ticks });

export function driveWings(section: Section, check: Check): void {
  section('the wings: one that is wanted and not here says so', () => {
    check(NAMES.every(isFitted), 'the harness begins with every wing');
    const wants = (n: WingName, s: GameState, what: string, f: (s: GameState) => unknown) => {
      check(needs(s).includes(n), `${what}: ${n} is asked for beforehand`);
      const no = having(without(n), () => said(() => f(s)));
      check(no?.includes(`The rules of the ${n} are wanted`), `${what}: without the ${n} it stops (${no ?? 'it went on'})`);
      check(said(() => f(s)) === null, `${what}: and with it, it goes on (${said(() => f(s))})`);
    };
    const call = atMuster('fair', false, 'wings');
    const second = opened(2);
    const shut = structuredClone(opened(1));
    later(shut, endOf(CHAPTERS[0]) - 1 - shut.tick);
    wants('story', go(shut, 1), 'the page turned', s => processAction(s, { type: 'TURN', policy: 'save' }));
    wants('story', second, 'the second chapter', s => go(s, 10));
    wants('story', { ...second, saga: { ...second.saga!, ask: { id: 'terms', at: 0 } } }, 'a question', s => questionOf(s));
    wants('story', { ...second, saga: { ...second.saga!, ask: { id: 'terms', at: 0 } } }, 'an answer', s => processAction(s, { type: 'ANSWER', ask: 'terms', choice: 'custom' }));
    wants('field', call, 'the muster', s => refusal(s, { type: 'MUSTER', send: [{ manor: 0, arm: 'bill', men: 8 }] }));
    wants('field', { ...call, saga: { ...call.saga!, marks: { ...call.saga!.marks, muster: 0 } } }, 'the summer of 1485', s => go(s, 10));
    const heard = migrateState(JSON.parse(gunzipSync(readFileSync(new URL('./look/piel_days.json.gz', import.meta.url))).toString()).landing);
    wants('piel', heard, 'the landing', x => processAction(x, { type: 'LANDING', hide: 0 }));
    wants('piel', { ...heard, saga: { ...heard.saga!, marks: { ...heard.saga!.marks, landing: 3 } } }, 'the summer of 1487', x => go(x, 10));
    wants('piel', { ...heard, saga: { ...heard.saga!, ask: { id: 'barn', at: 0 } } }, 'a question of the ninth', x => questionOf(x));
    let s: GameState | null = null;
    toEnding(call, 'early', x => { if (x.field) s ??= x; });
    for (const [what, a] of [['a tick of a field', { type: 'FIGHT', ticks: 1 }], ['a field handed over', { type: 'HAND_OVER' }], ['an order on it', { type: 'FIELD', order: { do: 'counsel', say: 'now' } }]] as const) wants('field', s!, what, x => { refusal(x, a as never); return processAction(x, a as never); });
  });

  section('the wings: making and reading a dale wants none', () => {
    for (const id of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) if (id !== 'rivals') {
      const make = () => createInitialState('id', 'Dale', { seed: 'wings', setup: PRESETS[id].setup, createdAt: 1 });
      const s = having([], make);
      check(isDeepStrictEqual(s, make()), `${id} is made the same without any`);
    }
    for (const f of SAVES) {
      const raw = JSON.parse(gunzipSync(readFileSync(new URL(`./look/${f}.json.gz`, import.meta.url))).toString());
      for (const [k, x] of (Array.isArray(raw) ? raw : raw.schema || raw.pack || raw.setup ? [raw] : Object.values(raw)).slice(0, 4).entries()) {
        const read = () => { const s = migrateState(structuredClone(x)); return [isCurrentShape(s), s, chapterWord(s), JSON.stringify(packState(s))]; };
        const a = having([], read);
        check(a[0] && isDeepStrictEqual(a, read()), `${f} ${k} is read, checked, named and packed the same without any`);
      }
    }
    check(isDeepStrictEqual(having([], () => eve('hard')), eve('hard')), 'and the lone start');
  });

  section('the wings: a match wants its own from the first', () => {
    const make = () => createInitialState('id', 'Match', { seed: 'wings', setup: { ...PRESETS.rivals.setup, rivals: 8 }, createdAt: 1 });
    check(having(without('rivals'), () => said(make))?.includes('The rules of the rivals are wanted'), 'a match is not made without its rules');
    const young = make();
    check(needs(young).join() === 'rivals' && isDeepStrictEqual(having(['rivals'], make), young), 'and wants no others');
    const from = playMatch(young, 'sound', 5200);
    for (const [what, a] of [['a tick', { type: 'ADVANCE', ticks: 60 }], ['an offer', { type: 'OFFER', house: 1, terms: noTerms() }], ['land', { type: 'WALL', manor: 1 }]] as const) {
      const no = having(without('rivals'), () => said(() => { refusal(from, a as never); return processAction(from, a as never); }));
      check(no?.includes('The rules of the rivals are wanted'), `${what} of a match without them stops (${no ?? 'it went on'})`);
    }
    // A save of one is read, checked and packed with nothing here; and no other game has any use for them.
    const read = () => { const s = migrateState(JSON.parse(JSON.stringify(packState(from)))); return [isCurrentShape(s), s]; };
    check(isDeepStrictEqual(having([], read), read()) && read()[0], 'a match is read without any');
    const four = createInitialState('id', 'x', { seed: 'wings', setup: PRESETS.houses.setup, createdAt: 1 });
    check(!mayNeed(four).includes('rivals') && having([], () => refusal(four, { type: 'TAKE', bargain: 1 })) !== null && isDeepStrictEqual(having([], () => go(four, 700)), go(four, 700)), 'four houses that are not at a match never ask for it');
    // A whole match, with only what was said to be needed at the look before.
    fitOnly(needs(young));
    try { check(isDeepStrictEqual(playMatch(young, 'sound', Infinity, x => fitOnly(needs(x))), having(NAMES, () => playMatch(young, 'sound'))), 'a whole match comes out the same with only what is needed'); } finally { fitAll(); }
  });

  section('the wings: every question has its day, and every day its question', () => {
    check(story.QUESTIONS.map(q => q.id).join() === ASKED.map(q => q.id).join() && new Set(ASKED.map(q => q.id)).size === ASKED.length, 'asked.ts and questions.ts have the same questions in the same order');
    check([...piel.QUESTIONS.map(q => q.id)].sort().join() === [...ASKS].sort().join(), 'and the ninth chapter those that a save of it is checked by');
    check(isDeepStrictEqual(Object.keys(POLICIES).sort(), [...POLICY_IDS].sort()), 'and there are the same three ways to spend the years between');
  });

  section('the wings: fetched in good time', () => {
    const young = createInitialState('id', 'Dale', { seed: 'wings', setup: PRESETS.saga.setup, createdAt: 1 });
    check(needs(young).length === 0, `nobody waits for one on the first evening (${needs(young).join()})`);
    for (let no = 1; no <= 8; no++) {
      const s = opened(no);
      check(needs(s).every(n => mayNeed(s).includes(n)), 'what is needed is wanted');
      check(!needs(s).some(n => no > 1 && !mayNeed(opened(no - 1)).includes(n)), `whatever chapter ${no} waits for was asked for the chapter before`);
    }
    // Each chapter to its close, the page turned, and most of a year of the next, answered as it comes: with only what was said to be needed at the look before.
    for (let no = 1; no < 8; no++) {
      const play = (each: (s: GameState) => void) => {
        let s = opened(no);
        later(s, endOf(CHAPTERS[no - 1]) - 500 - s.tick);
        each(s);
        for (let k = 0; k < 40; k++) { s = s.status === 'ended' ? processAction(s, { type: 'TURN', policy: 'arm' }) : waits(s) ? sagaTurn(s, {}, SOUND) : go(s, 100 - (s.tick % 100)); each(s); }
        return s;
      };
      let some = 0;
      const a = play(() => {});
      try { const b = play(x => { some = Math.max(some, needs(x).length); fitOnly(needs(x)); }); fitAll(); check(b.saga!.chapter === no + 1 && isDeepStrictEqual(a, b), `chapter ${no} closes and ${no + 1} opens the same with only what is needed (${b.saga!.chapter})`); } finally { fitAll(); }
      check(some === (no < 5 ? 1 : 2), `with ${some} of them`);
    }
    // The lone start, with only what was said to be needed at the look before.
    let s = eve('fair', false, 'wings');
    const t = eve('fair', false, 'wings');
    fitOnly(needs(s));
    try { s = toEnding(late(s), 'turn', x => fitOnly(needs(x))); } finally { fitAll(); }
    check(isDeepStrictEqual(toEnding(late(t), 'turn'), s), 'the summer of 1485 comes out the same with only what is needed');
    // The ninth is offered on the last account of the eighth: it is fetched quietly all through the eighth, and nothing waits for it until the offer is taken.
    check(mayNeed(s).includes('piel') && !needs(s).includes('piel'), 'Piel is fetched before it is offered, and waited for by nobody who has not taken it');
    while (s.status === 'active') s = waits(s) ? sagaTurn(s, {}, SOUND) : go(s, 100 - (s.tick % 100));
    const t9 = s;
    const on9 = (each: (x: GameState) => void) => { let x = processAction(t9, { type: 'CODA' }); each(x); for (let k = 0; k < 60; k++) { x = waits(x) ? sagaTurn(x, {}, SOUND) : go(x, 100 - (x.tick % 100)); each(x); } return x; };
    const whole9 = on9(() => {});
    try { const b = on9(x => fitOnly(needs(x))); fitAll(); check(b.saga!.chapter === 9 && b.tick > t9.tick + 4000 && isDeepStrictEqual(whole9, b), `and once it is, two years of it are the same with only what is needed (${b.saga!.chapter}, ${b.tick - t9.tick}, ${whole9.tick - t9.tick})`); } finally { fitAll(); }
  });
}
/** To the spring of 1485 by the clock alone, answering as it comes. */
const late = (s: GameState): GameState => { while (s.tick < tickOf(1485) - 100 && !s.saga!.ask) s = go(s, 50); return s; };
