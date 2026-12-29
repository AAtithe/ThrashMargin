/**
 * The Grand War ransom for a prisoner (fireline-heroes-design.md §1.7, src/sim/ransom.ts). Its sections
 * are listed in scripts/drive-prisoners.ts ("Prisoners: ransom ...") and run inside scripts/drive.ts.
 *
 * The fair price and every refusal (the same state back); an offer accepted in credits or a ceasefire and
 * the man handed back at home through the prisoners module; refusals, counters and answers; offers that
 * lapse or are void when he is freed or given up meanwhile; the computer's price, its answers and its own
 * offers; saves, junk and the seat view; and, by fingerprints recorded before the ransom was built, that a
 * prisoner outside a Grand War with diplomacy changes nothing.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { buildingCentre, dist } from '../src/sim/grid';
import { idx, proposalScore, setPair, shiftTrust } from '../src/sim/grandDiplomacy';
import { takePrisoner } from '../src/sim/prisoners';
import { askPrice, bidMax, counter, ransomAnswerProblem, ransomFor, ransomPrice, ransomProblem, ransomStep, ransomVerdict } from '../src/sim/ransom';
import {
  DIPLO_BEAT,
  GRAND_PRESETS,
  PRISON_FREED_HP,
  RANSOM,
  RANSOM_AI_BEATS,
  RANSOM_AI_WAIT,
  RANSOM_CEASEFIRE_PULL,
  RANSOM_CEASEFIRE_TICKS,
  RANSOM_COUNTER_FLOOR,
  RANSOM_FEARED,
  RANSOM_HERO_BASE,
  RANSOM_HERO_LEVEL,
  RANSOM_NEED_GENERAL,
  RANSOM_OFFER_TICKS,
  RANSOM_RESERVE,
  RENOWN_FEAR,
  TREATY_ACCEPT,
  type Owner,
  type UnitKind,
} from '../src/sim/rules';
import { seatView } from '../src/sim/seatView';
import { stanceOf } from '../src/sim/sides';
import { addUnit, createInitialState, maxHpOf, migrateState } from '../src/sim/state';
import type { GameState, Prisoner } from '../src/sim/types';
import { playPrint } from './drive-general';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const told = (s: GameState, re: RegExp, to?: Owner) => s.log.some(l => re.test(l.text) && (to === undefined ? l.to === undefined : l.to === to));

/** Every computer commander switched off: these sections test the rules, not the commander. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

function run(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 50) x = processAction(x, { type: 'tick', n: Math.min(50, left) });
  return x;
}

const hqOf = (s: GameState, o: Owner) => s.buildings.find(b => b.owner === o && b.kind === 'hq')!;

/** A Frontier war (three powers, diplomacy) with Generals and heroes, units gone, every power met, 10000 credits each, trust 50. */
function war(seed = 'ransom', diplomacy = true): GameState {
  const base = GRAND_PRESETS.frontier;
  const setup = { ...base, generals: true, heroes: true, grand: { ...base.grand!, diplomacy, trade: diplomacy && base.grand!.trade } };
  const s = copy(createInitialState(`rw-${seed}`, seed, { seed, difficulty: 'normal', createdAt: 0, setup }));
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  for (const p of s.players) p.credits = 10000;
  if (s.grand?.met) s.grand.met = '1'.repeat(s.grand.met.length);
  return s;
}

/** Side `of`'s man of this kind (a hero at `level`) taken by side `by`, in place; the prisoner. */
function take(s: GameState, of: Owner, by: Owner, kind: UnitKind = 'commando', level = 1): Prisoner {
  const hq = hqOf(s, by);
  const u = addUnit(s, of, kind, hq.x - 3, hq.y + 1);
  if (kind !== 'general') u.hero = { level, xp: 0, abilityCd: 0 };
  if (!takePrisoner(s, u, by)) throw new Error('not taken');
  s.units = s.units.filter(x => x !== u);
  return s.prisoners![s.prisoners!.length - 1];
}

const setTrust = (s: GameState, a: Owner, b: Owner, v: number) => shiftTrust(s, a, b, v - s.grand!.trust![idx(a, b)]);
const total = (s: GameState) => s.players.reduce((n, p) => n + p.credits, 0);

// ---- The price and the rules ----------------------------------------------------------------------

function rules(ok: Ok): void {
  const s = war('rules');
  const g = take(s, 1, 0, 'general');
  const h1 = take(s, 0, 1, 'commando', 1);
  const h5 = take(s, 2, 1, 'spy', 5);
  ok(ransomPrice(g) === RANSOM, `a General's fair price is RANSOM (${RANSOM})`);
  ok(ransomPrice(h1) === RANSOM * RANSOM_HERO_BASE, `a level 1 hero's is ${RANSOM * RANSOM_HERO_BASE}`);
  ok(ransomPrice(h5) === RANSOM * (RANSOM_HERO_BASE + 4 * RANSOM_HERO_LEVEL), `a level 5 hero's is ${RANSOM * (RANSOM_HERO_BASE + 4 * RANSOM_HERO_LEVEL)}`);
  ok(ransomProblem(s, 0, h1.id, 'credits') === null && ransomProblem(s, 0, g.id, 'ceasefire') === null, 'either side may bargain: his side offers, his holder asks');
  const same = (x: GameState, a: Parameters<typeof processAction>[1], why: string, side: Owner = 0) => ok(processAction(x, a, side) === x, `refused, the same state back: ${why}`);
  same(s, { type: 'ransom', prisoner: 99999, terms: 'credits' }, 'no such prisoner');
  same(s, { type: 'ransom', prisoner: h5.id, terms: 'credits' }, 'a prisoner of two other powers');
  same(s, { type: 'ransom', prisoner: h1.id, terms: 'gold' as never }, 'not a ransom');
  const peace = copy(s);
  setPair(peace, 0, 1, 'c', peace.tick + 6000);
  same(peace, { type: 'ransom', prisoner: h1.id, terms: 'ceasefire' }, 'a ceasefire when not at war');
  ok(ransomProblem(peace, 0, h1.id, 'credits') === null, '  credits may still be paid at peace');
  const poor = copy(s);
  poor.players[0].credits = ransomPrice(h1) - 1;
  same(poor, { type: 'ransom', prisoner: h1.id, terms: 'credits' }, 'his side cannot pay');
  ok(ransomProblem(poor, 0, h1.id, 'credits') === `You cannot pay ${ransomPrice(h1)} credits`, '  and says so');
  const poorer = copy(s);
  poorer.players[1].credits = 10;
  same(poorer, { type: 'ransom', prisoner: g.id, terms: 'credits' }, 'the holder asks of a side that cannot pay');
  const st2 = copy(s);
  st2.grand = { ...st2.grand!, ransoms: [{ id: 9001, prisoner: h1.id, from: 1, to: 0, terms: 'credits', price: 800, expires: s.tick + 100 }] };
  same(st2, { type: 'ransom', prisoner: h1.id, terms: 'ceasefire' }, 'an offer for him already stands');
  const out = copy(s);
  out.buildings = out.buildings.filter(b => b.owner !== 1);
  same(out, { type: 'ransom', prisoner: h1.id, terms: 'credits' }, 'the other power is out of the war');
  // Outside a Grand War with diplomacy.
  const nodip = war('rules-nodip', false);
  const q = take(nodip, 0, 1);
  same(nodip, { type: 'ransom', prisoner: q.id, terms: 'credits' }, 'a Grand War without diplomacy');
  ok(ransomProblem(nodip, 0, q.id, 'credits') === 'No diplomacy in this battle', '  "No diplomacy in this battle"');
  // Answers.
  same(st2, { type: 'ransomAnswer', offer: 4242, accept: true }, 'no such offer');
  same(st2, { type: 'ransomAnswer', offer: 9001, accept: true }, 'an offer not made to that side', 1);
  same(st2, { type: 'ransomAnswer', offer: 9001, accept: 'yes' as never }, 'not an answer');
  const lapsed = copy(st2);
  lapsed.grand!.ransoms![0].expires = lapsed.tick;
  same(lapsed, { type: 'ransomAnswer', offer: 9001, accept: true }, 'the offer has lapsed');
  const gone = copy(st2);
  gone.prisoners = gone.prisoners!.filter(p => p.id !== h1.id);
  same(gone, { type: 'ransomAnswer', offer: 9001, accept: false }, 'he is no longer held');
  const broke = copy(st2);
  broke.players[0].credits = 799;
  same(broke, { type: 'ransomAnswer', offer: 9001, accept: true }, 'accepting a price his side cannot pay');
  ok(processAction(broke, { type: 'ransomAnswer', offer: 9001, accept: false }) !== broke, '  declining it is still allowed');
}

// ---- Offered and accepted -------------------------------------------------------------------------

function accepted(ok: Ok): void {
  // Credits: the player buys back his Commando at the fair price; side 1 (trust 50) asks exactly that.
  const s = war('acc');
  const p = take(s, 0, 1, 'commando', 3);
  const price = ransomPrice(p);
  ok(askPrice(s, p) === price, 'at trust 50 the holder asks the fair price');
  const before = total(s);
  const a = processAction(s, { type: 'ransom', prisoner: p.id, terms: 'credits' });
  ok(!a.prisoners?.some(x => x.id === p.id), 'accepted: he is no longer held');
  ok(a.players[0].credits === s.players[0].credits - price && a.players[1].credits === s.players[1].credits + price, `the price (${price}) moves from his side's purse to the holder's`);
  ok(total(a) === before, 'and nothing is made or lost');
  const u = a.units.find(x => x.owner === 0 && x.kind === 'commando');
  ok(!!u && u.hero!.level === 3, 'he walks free with his record');
  // As release has always done it: the share of his health before his record is put back (prisoners.ts).
  ok(!!u && u.hp === Math.max(1, Math.round(maxHpOf({ ...u, hero: undefined }) * PRISON_FREED_HP)), `at ${PRISON_FREED_HP * 100}% health, as any prisoner freed`);
  const home = buildingCentre(hqOf(a, 0));
  ok(!!u && dist(u.x, u.y, home.x, home.y) < 9 && dist(u.x, u.y, p.x, p.y) > 9, 'handed back beside his own Command Yard, not at the prison door');
  ok(told(a, new RegExp(`^Our Commando is free: we paid ${price} credits for him\\.`)), 'his side is told');
  ok(a.grand!.ransoms === undefined, 'no offer is left standing');
  // Both sides told, the holder a person: the offer stands for side 1, who accepts it (as an online seat would).
  const b0 = war('acc-person');
  b0.humans = [1];
  const pb = take(b0, 0, 1, 'commando', 1);
  const b1 = processAction(b0, { type: 'ransom', prisoner: pb.id, terms: 'credits' });
  const offer = ransomFor(b1, pb.id);
  ok(!!offer && offer.from === 0 && offer.to === 1 && offer.price === ransomPrice(pb) && offer.expires === b1.tick + RANSOM_OFFER_TICKS, `to a person the offer stands ${RANSOM_OFFER_TICKS / 600} minutes`);
  ok(told(b1, /offers 1000 credits for its Commando we hold\. Answer on the Diplomacy panel\./, 1), 'and he is told, through tell');
  ok(processAction(b1, { type: 'ransomAnswer', offer: offer!.id, accept: true }, 0) === b1, 'only the side it was made to answers it');
  const b2 = processAction(b1, { type: 'ransomAnswer', offer: offer!.id, accept: true }, 1);
  ok(!b2.prisoners && total(b2) === total(b0), 'accepted by side 1: freed, nothing made or lost');
  ok(told(b2, /^Our Commando is free: we paid 1000 credits for him\./) && told(b2, /paid 1000 credits for its Commando: we have handed him back\./, 1), 'both sides are told');
  // A ceasefire: side 1, much the weaker, takes five minutes of peace for its General.
  const c0 = war('acc-cease');
  const pg = take(c0, 1, 0, 'general');
  for (let i = 0; i < 25; i++) addUnit(c0, 0, 'tank', 6 + i * 0.4, 6);
  ok(ransomVerdict(c0, 1, pg, 'ceasefire', 0).accept, 'the weaker side would give a ceasefire for its General');
  const c1 = processAction(c0, { type: 'ransom', prisoner: pg.id, terms: 'ceasefire' });
  ok(stanceOf(c1, 0, 1) === 'c' && c1.grand!.ends![idx(0, 1)] === c1.tick + RANSOM_CEASEFIRE_TICKS, `the two sign a ceasefire of ${RANSOM_CEASEFIRE_TICKS / 600} minutes`);
  ok(total(c1) === total(c0), 'no credits move');
  const gu = c1.units.find(x => x.owner === 1 && x.kind === 'general');
  ok(!!gu && c1.players[1].generalUnit === gu.id, 'the General walks home and takes command again');
  ok(told(c1, /^The Ashen Combine signed a 5-minute ceasefire for its General: we have handed him back\./), 'the holder is told');
}

// ---- Refused and countered ------------------------------------------------------------------------

function countered(ok: Ok): void {
  // Low trust: the holder wants more than the fair price, refuses it and counters with its asking price.
  const s = war('cnt');
  const p = take(s, 0, 1, 'general');
  setTrust(s, 1, 0, 10);
  const ask = askPrice(s, p);
  ok(ask === RANSOM * 1.4, `at trust 10 the holder asks 40% more (${ask})`);
  const a = processAction(s, { type: 'ransom', prisoner: p.id, terms: 'credits' });
  const c = ransomFor(a, p.id);
  ok(!!a.prisoners?.some(x => x.id === p.id) && total(a) === total(s) && a.players[0].credits === s.players[0].credits, 'refused: still held, nothing paid');
  ok(!!c && c.from === 1 && c.to === 0 && c.terms === 'credits' && c.price === ask, 'and the holder counters with its asking price, standing for the player');
  ok(told(a, /refuses 2000 credits for our General\./) && told(a, new RegExp(`asks ${ask} credits for our General\\. Answer on the Diplomacy panel\\.`)), 'both lines told');
  const b = processAction(a, { type: 'ransomAnswer', offer: c!.id, accept: true });
  ok(!b.prisoners && b.players[0].credits === s.players[0].credits - ask && total(b) === total(s), 'the counter accepted: he is bought back at the asking price');
  // His side, short of credits, offers less: the player asks the fair price and is countered.
  const t0 = war('cnt-bid');
  const q = take(t0, 1, 0, 'general');
  t0.players[1].credits = RANSOM + 300;
  const max = bidMax(t0, q);
  ok(max === RANSOM + 300 - RANSOM_RESERVE && max >= RANSOM * RANSOM_COUNTER_FLOOR, `his side pays no more than leaves it ${RANSOM_RESERVE} credits (${max})`);
  const t1 = processAction(t0, { type: 'ransom', prisoner: q.id, terms: 'credits' });
  const tc = ransomFor(t1, q.id);
  ok(!!tc && tc.from === 1 && tc.price === max, 'refused, it counters with the most it pays');
  const t2 = processAction(t1, { type: 'ransomAnswer', offer: tc!.id, accept: false });
  ok(!!t2.prisoners?.some(x => x.id === q.id) && !ransomFor(t2, q.id) && total(t2) === total(t0), 'the player declines: he stays held, the offer goes, nothing moves');
  ok(told(t2, /^We refuse the Ashen Combine's terms for its General\./), '  told');
  ok(ransomProblem(t2, 0, q.id, 'credits') === null, '  and the player may ask again');
  // Refused outright: a strong holder will not make peace for him, and the player cannot pay its price.
  const r0 = war('cnt-out');
  const rp = take(r0, 0, 1, 'commando', 2);
  for (let i = 0; i < 25; i++) addUnit(r0, 1, 'tank', 6 + i * 0.4, 6);
  setTrust(r0, 1, 0, 10);
  r0.players[0].credits = 100;
  ok(!ransomVerdict(r0, 1, rp, 'ceasefire', 0).accept && counter(r0, 1, rp, 'ceasefire', 0) === null, 'no peace for him, and no counter the player could pay');
  const r1 = processAction(r0, { type: 'ransom', prisoner: rp.id, terms: 'ceasefire' });
  ok(!ransomFor(r1, rp.id) && !!r1.prisoners?.some(x => x.id === rp.id) && stanceOf(r1, 0, 1) === 'w', 'refused outright: no offer stands, still at war, still held');
  ok(told(r1, /refuses a 5-minute ceasefire for our Commando\. ./), 'told why');
}

// ---- Lapsed, freed meanwhile, given up --------------------------------------------------------------

function lapses(ok: Ok): void {
  const mk = () => {
    const s = war('lapse');
    const p = take(s, 0, 1, 'general');
    setTrust(s, 1, 0, 10);
    const a = processAction(s, { type: 'ransom', prisoner: p.id, terms: 'credits' });
    return { a, p, offer: ransomFor(a, p.id)! };
  };
  {
    const { a, offer } = mk();
    const b = run(a, RANSOM_OFFER_TICKS - 20);
    ok(b.grand!.ransoms?.some(r => r.id === offer.id), 'the counter still stands just before its time');
    const c = run(b, 40);
    ok(!c.grand!.ransoms?.some(r => r.id === offer.id), `and lapses after ${RANSOM_OFFER_TICKS / 600} minutes`);
  }
  {
    // The prison destroyed meanwhile: he walks free the old way, and the offer is void.
    const { a, p, offer } = mk();
    const b = copy(a);
    b.buildings.find(x => x.id === p.prison)!.hp = 0;
    const c = run(b, 20);
    ok(!c.prisoners?.some(x => x.id === p.id) && c.units.some(u => u.owner === 0 && u.kind === 'general'), 'his prison destroyed: he walks free as before');
    ok(!c.grand!.ransoms, 'the offer over him is void');
    ok(told(c, /^The offer over a prisoner is void: he is no longer held\./), '  and the player is told');
    ok(processAction(c, { type: 'ransomAnswer', offer: offer.id, accept: true }) === c, '  answering it is refused');
    ok(total(c) === total(a), '  nothing was paid');
  }
  {
    // Freed between the step's looks: the answer is refused, the same state back.
    const { a, p, offer } = mk();
    const b = copy(a);
    b.prisoners = b.prisoners!.filter(x => x.id !== p.id);
    if (!b.prisoners.length) delete b.prisoners;
    ok(processAction(b, { type: 'ransomAnswer', offer: offer.id, accept: true }) === b, 'freed meanwhile, before the step: accepting is refused');
  }
  {
    // A hero given up: his side trains another, and the offer is void.
    const s = war('lapse-hero');
    const p = take(s, 0, 1, 'commando', 2);
    setTrust(s, 1, 0, 10);
    const a = processAction(s, { type: 'ransom', prisoner: p.id, terms: 'credits' });
    ok(!!ransomFor(a, p.id), 'a counter stands for the Commando');
    const b = copy(a);
    const hq = hqOf(b, 0);
    addUnit(b, 0, 'commando', hq.x - 2, hq.y).hero = { level: 1, xp: 0, abilityCd: 0 };
    const c = run(b, 20);
    ok(!c.prisoners && !c.grand!.ransoms, 'another trained: he is given up, and the offer is void');
  }
  {
    // The holder out of the war.
    const { a } = mk();
    const b = copy(a);
    for (const x of b.buildings) if (x.owner === 1) x.hp = 0;
    const c = run(b, 20);
    ok(!c.grand?.ransoms, 'a power out of the war: the offer is void');
  }
}

// ---- The computer ---------------------------------------------------------------------------------

function computer(ok: Ok): void {
  const s = war('ai');
  const g = take(s, 0, 1, 'general');
  const h = take(s, 1, 0, 'commando', 1);
  // Its asking price.
  setTrust(s, 1, 0, 10);
  ok(askPrice(s, g) === RANSOM * 1.4, 'it asks more of a side it distrusts (trust 10: +40%)');
  setTrust(s, 1, 0, 90);
  ok(askPrice(s, g) === RANSOM * 0.6, 'and less of one it trusts (trust 90: -40%)');
  setTrust(s, 1, 0, 50);
  const f = copy(s);
  f.grand!.renown = f.players.map((_, o) => (o === 1 ? RENOWN_FEAR : 0));
  ok(askPrice(f, g) === RANSOM * (1 + RANSOM_FEARED), `a feared holder asks ${RANSOM_FEARED * 100}% more`);
  // What it pays.
  ok(bidMax(s, h) === ransomPrice(h), 'for a hero it pays the fair price at trust 50');
  const gs = copy(s);
  const g1 = take(gs, 1, 0, 'general');
  ok(bidMax(gs, g1) === RANSOM * RANSOM_NEED_GENERAL, `for its General, ${RANSOM_NEED_GENERAL} times (its command back)`);
  setTrust(gs, 1, 0, 10);
  ok(bidMax(gs, g1) === RANSOM * RANSOM_NEED_GENERAL * 0.6, 'less from a side it distrusts');
  gs.players[1].credits = RANSOM_RESERVE + 450;
  ok(bidMax(gs, g1) === 450, `never leaving itself under ${RANSOM_RESERVE} credits`);
  const fr = copy(s);
  fr.grand!.renown = fr.players.map((_, o) => (o === 0 ? RENOWN_FEAR : 0));
  for (let i = 0; i < 10; i++) addUnit(fr, 0, 'tank', 6 + i * 0.4, 6);
  ok(bidMax(fr, h) === Math.floor(Math.round(ransomPrice(h) * (1 + RANSOM_FEARED)) / 50) * 50, 'more to a holder it fears');
  // Its answers.
  ok(ransomVerdict(s, 1, g, 'credits', RANSOM).accept && !ransomVerdict(s, 1, g, 'credits', RANSOM - 50).accept, 'as holder it takes its asking price and not a credit less');
  ok(ransomVerdict(s, 1, h, 'credits', bidMax(s, h)).accept && !ransomVerdict(s, 1, h, 'credits', bidMax(s, h) + 50).accept, 'as payer it pays up to its most and no more');
  const ps = proposalScore(s, 1, 0, 'c').score;
  ok(ransomVerdict(s, 1, g, 'ceasefire', 0).accept === ps >= TREATY_ACCEPT.c + RANSOM_CEASEFIRE_PULL, `a ceasefire as holder: its score ${RANSOM_CEASEFIRE_PULL} above the usual bar`);
  ok(ransomVerdict(s, 1, h, 'ceasefire', 0).accept === ps >= TREATY_ACCEPT.c - RANSOM_CEASEFIRE_PULL, `as payer: ${RANSOM_CEASEFIRE_PULL} below it`);
  // Its own offers on the beat: the schedule.
  const at = (x: GameState, p: Prisoner) => {
    let k = Math.ceil((p.at + RANSOM_AI_WAIT) / DIPLO_BEAT);
    while ((k + p.id) % RANSOM_AI_BEATS) k++;
    return k * DIPLO_BEAT;
  };
  const o0 = war('ai-offer');
  const og = take(o0, 0, 1, 'general');
  const early = copy(o0);
  early.tick = Math.floor((og.at + RANSOM_AI_WAIT - 1) / DIPLO_BEAT) * DIPLO_BEAT;
  if (early.tick > 0) {
    ransomStep(early);
    ok(!early.grand!.ransoms, `not before ${RANSOM_AI_WAIT / 600} minutes`);
  }
  const off = copy(o0);
  off.tick = at(off, og) + DIPLO_BEAT;
  ransomStep(off);
  ok(!off.grand!.ransoms, `only every ${RANSOM_AI_BEATS} beats`);
  const on = copy(o0);
  on.tick = at(on, og);
  const peace = proposalScore(on, 1, 0, 'c').score >= TREATY_ACCEPT.c + RANSOM_CEASEFIRE_PULL;
  ransomStep(on);
  const ro = ransomFor(on, og.id);
  ok(!!ro && ro.from === 1 && ro.to === 0 && (peace ? ro.terms === 'ceasefire' : ro.terms === 'credits' && ro.price === askPrice(on, og)), `on its beat the holder asks the player (${ro?.terms} ${ro?.price})`);
  ok(told(on, /our General.*Answer on the Diplomacy panel\./), '  and the player is told');
  const broke = copy(o0);
  broke.tick = at(broke, og);
  broke.players[0].credits = 10;
  for (let i = 0; i < 25; i++) addUnit(broke, 1, 'tank', 6 + i * 0.4, 6);
  ransomStep(broke);
  ok(!broke.grand!.ransoms, 'it asks nothing of a player who cannot pay and gets no peace from it');
  // His side, a computer, offers for its man the player holds.
  const b0 = war('ai-bid');
  const bh = take(b0, 1, 0, 'commando', 2);
  b0.tick = at(b0, bh);
  const bpeace = proposalScore(b0, 1, 0, 'c').score >= TREATY_ACCEPT.c - RANSOM_CEASEFIRE_PULL;
  ransomStep(b0);
  const bo = ransomFor(b0, bh.id);
  ok(!!bo && bo.from === 1 && bo.to === 0 && (bpeace ? bo.terms === 'ceasefire' : bo.price === Math.min(ransomPrice(bh), bidMax(b0, bh))), `on its beat his side offers for him (${bo?.terms} ${bo?.price})`);
  // Between two computer sides it is struck at once.
  const c0 = war('ai-both');
  const cg = take(c0, 2, 1, 'general');
  for (let i = 0; i < 25; i++) addUnit(c0, 1, 'tank', 6 + i * 0.4, 6);
  c0.tick = at(c0, cg);
  const ask = askPrice(c0, cg);
  const before = total(c0);
  const c2 = copy(c0);
  ransomStep(c2);
  ok(!c2.prisoners?.some(p => p.id === cg.id) && !c2.grand!.ransoms, 'two computer sides settle at once, no offer left');
  ok(stanceOf(c2, 1, 2) === 'c' || (c2.players[2].credits === c0.players[2].credits - ask && c2.players[1].credits === c0.players[1].credits + ask), 'by a ceasefire, or at the asking price');
  ok(total(c2) === before, '  nothing made or lost');
}

// ---- Saves, junk and the seat view ------------------------------------------------------------------

function saves(ok: Ok): void {
  const s = war('save');
  const p = take(s, 0, 1, 'general');
  const h = take(s, 1, 0, 'commando', 2);
  setTrust(s, 1, 0, 10);
  const a = processAction(s, { type: 'ransom', prisoner: p.id, terms: 'credits' });
  const r = ransomFor(a, p.id)!;
  const back = migrateState(copy(a))!;
  ok(json(back.grand!.ransoms) === json(a.grand!.ransoms), 'a standing offer survives a save');
  ok(json(back.prisoners) === json(a.prisoners), '  and the prisoners it names');
  ok(json(migrateState(copy(run(back, 300)))) === json(migrateState(copy(run(a, 300)))), '  and plays on the same');
  const bads: [string, unknown][] = [
    ['an unknown prisoner', { ...r, prisoner: 77777 }],
    ['terms that are not a ransom', { ...r, terms: 'gold' }],
    ['a price of nothing in credits', { ...r, price: 0 }],
    ['a price with a ceasefire', { ...r, terms: 'ceasefire', price: 50 }],
    ['sides that are not his and his holder', { ...r, from: 2 }],
    ['both ends the same', { ...r, to: 1 }],
    ['a fractional id', { ...r, id: 1.5 }],
    ['not an object', 7],
  ];
  for (const [why, bad] of bads) {
    const j = copy(a);
    (j.grand as unknown as { ransoms: unknown[] }).ransoms = [bad];
    ok(migrateState(j)!.grand!.ransoms === undefined, `an unsound offer is dropped (${why})`);
  }
  const dup = copy(a);
  dup.grand!.ransoms = [r, { ...r, id: r.id + 1000 }];
  ok(migrateState(dup)!.grand!.ransoms!.length === 1, 'one offer per prisoner');
  const junk = copy(a);
  (junk.grand as unknown as { ransoms: unknown }).ransoms = 'x';
  ok(migrateState(junk)!.grand!.ransoms === undefined, 'a junk list is dropped');
  const nodip = copy(a);
  nodip.setup = { ...nodip.setup!, grand: { ...nodip.setup!.grand!, diplomacy: false } };
  ok(migrateState(nodip)!.grand?.ransoms === undefined, 'without diplomacy, dropped');
  const free = copy(a);
  free.prisoners = free.prisoners!.filter(x => x.id !== p.id);
  ok(migrateState(free)!.grand!.ransoms === undefined, 'an offer over a man no longer held is dropped');
  // Seat view: side 1 sees its own man and its own offer from side 0.
  const v0 = copy(s);
  v0.humans = [1];
  const v1 = processAction(v0, { type: 'ransom', prisoner: h.id, terms: 'credits' });
  const vr = ransomFor(v1, h.id)!;
  ok(vr.from === 0 && vr.to === 1, 'a person in seat 1 has an offer standing');
  const view = seatView(v1, 1);
  const vv = view.grand!.ransoms!.find(x => x.id === vr.id)!;
  ok(vv.from === 1 && vv.to === 0, 'the seat view swaps who offers and who answers');
  ok(view.prisoners!.find(x => x.id === h.id)!.of === 0, '  and whose man he is');
  ok(ransomAnswerProblem(view, 0, vr.id, true) === ransomAnswerProblem(v1, 1, vr.id, true) && ransomAnswerProblem(view, 0, vr.id, true) === null, '  the rules give the view what they give the battle');
  ok(ransomProblem(view, 0, p.id, 'credits') === ransomProblem(v1, 1, p.id, 'credits'), '  for a new offer too');
  ok(v1.grand!.ransoms![0].from === 0, '  the battle itself untouched');
  // Replay.
  const again = war('save');
  take(again, 0, 1, 'general');
  take(again, 1, 0, 'commando', 2);
  setTrust(again, 1, 0, 10);
  ok(json(processAction(again, { type: 'ransom', prisoner: p.id, terms: 'credits' })) === json(a), 'a ransom replays byte-identically');
}

// ---- Older battles and wars, whole wars -------------------------------------------------------------

/**
 * Fingerprints recorded before the ransom was built (statePrint, drive-general.ts): a skirmish in which a
 * General is taken (pc-5, about minute nine), and a Grand War without diplomacy holding a prisoner from the
 * start. Neither may move.
 */
const BEFORE_RANSOM: Record<string, string> = { skirmish: '968fadbe', nodip: '28ce4ca2' };

const heldWar = (diplomacy: boolean) => (): GameState => {
  const seed = diplomacy ? 'gf-ransom-dip' : 'gf-ransom-nodip';
  const base = GRAND_PRESETS.frontier;
  const s = createInitialState(seed, seed, { seed, createdAt: 0, autopilot: true, setup: { ...base, generals: true, heroes: true, swiftAir: false, grand: { ...base.grand!, diplomacy, trade: diplomacy && base.grand!.trade } } } as never);
  const hq2 = s.buildings.find(b => b.owner === 2 && b.kind === 'hq')!;
  const u = addUnit(s, 2, diplomacy ? 'general' : 'commando', hq2.x + 4, hq2.y + 4);
  if (!diplomacy) u.hero = { level: 2, xp: 120, abilityCd: 0 };
  if (!takePrisoner(s, u, 1)) throw new Error('not taken');
  return s;
};

function older(ok: Ok): void {
  const skirmish = (): GameState => createInitialState('pc-5', 'pc-5', { seed: 'pc-5', createdAt: 0, autopilot: true, setup: { map: 'plains', tech: 'advanced', generals: true, credits: 10000 } } as never);
  const a = playPrint(skirmish, 9000);
  ok(a === BEFORE_RANSOM.skirmish, `a skirmish with a General taken plays exactly as before the ransom (${a})`);
  const b = playPrint(heldWar(false), 6000);
  ok(b === BEFORE_RANSOM.nodip, `a Grand War without diplomacy, a prisoner held, plays exactly as before (${b})`);
  // With diplomacy, two computer powers bargain him home in a whole war.
  let w = heldWar(true)();
  const pid = w.prisoners![0].id;
  let freedAt = -1;
  for (let t = 0; t < 6000 && w.winner === null && freedAt < 0; t += 50) {
    const was = w;
    w = processAction(w, { type: 'tick', n: 50 });
    if (was.prisoners?.some(p => p.id === pid) && !w.prisoners?.some(p => p.id === pid)) freedAt = w.tick;
  }
  ok(freedAt > 0 && w.players[2].generalUnit !== undefined, `in a whole computer war with diplomacy his side bargains its General home (tick ${freedAt})`);
  const play = (n: number, saveAt = -1) => {
    let x = heldWar(true)();
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = run(x, 500);
    }
    return migrateState(copy(x))!;
  };
  const p1 = play(3500);
  ok(json(p1) === json(play(3500)), 'the war replays byte-identically');
  ok(json(p1) === json(play(3500, 1500)), '  and through a save');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Prisoners: ransom, the price and the refusals', quiet(rules)],
  ['Prisoners: ransom, offered and accepted', quiet(accepted)],
  ['Prisoners: ransom, refused and countered', quiet(countered)],
  ['Prisoners: ransom, lapsed, freed meanwhile and given up', quiet(lapses)],
  ['Prisoners: ransom, the computer prices, answers and offers', quiet(computer)],
  ['Prisoners: ransom, saves, junk and the seat view', quiet(saves)],
  ['Prisoners: ransom, older battles unchanged and whole wars', older],
];
