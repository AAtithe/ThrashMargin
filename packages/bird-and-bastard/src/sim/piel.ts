/**
 * Piel, 1487: the ninth chapter, and the last (dalegarth-design.md, D11; the history is in bird-and-bastard-history.md). It follows a story that has closed,
 * when it is asked to and never otherwise. An army lands in Furness for a boy it calls King Edward, and one company of it comes to the Esk for corn.
 *
 * Every load that is hidden, sold or taken goes through the books, and every man who goes is in a cottage of yours before and after, or is counted dead.
 * The words put to the player are in pielquestions.ts, the page it opens with in pielwords.ts, and the last page in pielaccount.ts.
 */
import { newField } from './battle';
import { others } from './fields';
import { forfeits, goHome, heartOut, hold, spread, thrownIn } from './bosworth';
import { openChapter, quiet, type Last } from './chapters';
import { LEAST, companiesOf, lose, lostGear, menIn, reach, sentRefusal, setOut, takeOut, beasts, type Sent } from './host';
import { inStore } from './logistics';
import { lordOf, pleased } from './lords';
import { pay, priceOf } from './manor';
import { money } from './money';
import { LINES } from './lastaccount';
import { ACT, BOUND, COMES, DOWN, EATS, HOME_EARL, HOME_REBEL, LANDED, LAST_CALL, LANDED_LAST, OPENS, PIEL, PRIEST, TOLD, TOLD_LAST, cornFor, cornIn } from './pielbase';
import {
  AGAIN, AT_FORD, ASKED, ASKED_LEAST, ASKED_MOST, BOND, CALL, CARRIES, ARMS, CARTS, EARL_LOSES, FRIEND, FRIEND_AT, GO, KING_AT, LITTLE, MORE_ARMS, PAYS, PONIES, PURSE, READY, REBEL_LOSES, LAYS, SPOILT, STAND_LEAST, STAND_MOST, TAKEN,
} from './pielrules';
import { QUESTIONS } from './pielquestions';
import { stillOut } from './pielwords';
import { roll } from './rng';
import { GOODS } from './rules';
import { tell } from './tick';
import { noted } from './warrules';
import type { Objective } from './objectives';
import type { CodaEnd, Field, GameState, Good } from './types';

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const dice = (s: GameState, n: number): number => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
const coda = (s: GameState) => s.saga!.coda!;
export const loads = (n: number): string => `${n} ${n === 1 ? 'load' : 'loads'}`;
export const men = (n: number): string => (n === 1 ? '1 man' : `${n} men`);
export const hearts = (s: GameState, by: number): void => { for (const b of s.buildings) if (b.kind === 'cottage' && b.homes > 0) b.heart = clamp(b.heart + by); };

/** What Broughton makes of you, with its cause. On a draft. */
export function friends(s: GameState, by: number, text: string, year: number): void {
  const c = coda(s);
  c.friend = clamp(c.friend + by);
  c.deeds.push({ year, text, by });
  if (c.deeds.length > 8) c.deeds.shift();
}

// ---------------------------------------------------------------------------------------------
// Opening.

/** Corn and food there was on the day of the last account, if the dale was carried on past it (orders.ts): what is sold between the two is no reason to ask for less. */
const cornAt = (s: GameState): number => Math.max(cornIn(s), s.saga!.marks['last:corn'] ?? 0);
/** From the last account on to Michaelmas 1485 again, with the dale as it stands. No time goes by. On a draft. */
export function openCoda(s: GameState): void {
  const g = s.saga!;
  const e = g.ending!;
  const late = s.tick > OPENS;
  const corn = cornAt(s);
  s.status = 'active';
  s.result = null;
  openChapter(s, PIEL);
  g.done = false;
  g.tale = null;
  g.coda = {
    from: s.tick, was: e.key, friend: FRIEND_AT[e.key], then: { ...Object.fromEntries(LINES.map(l => [l.name, l.at(s)])), corn, laid: laid(s), king: lordOf(s, 'crown')!.favour, earl: lordOf(s, 'stanley')!.favour, broughton: FRIEND_AT[e.key] }, hid: { men: 0, goods: [], ponies: 0 }, did: null, took: { loads: 0, ponies: 0, pence: 0 }, men: null, end: null,
    deeds: [{ year: 1485, text: e.side === 1 ? 'You were for King Richard at Bosworth' : e.side === 0 ? 'You were for Henry Tudor at Bosworth' : 'You struck for nobody at Bosworth', by: 0 }],
  };
  // A story that had been carried on comes in on the day it has got to, and is not asked today what was asked of others last year: but the only pardon there is for a man left out by name is kept for him.
  if (late) for (const q of QUESTIONS) if (!q.road && q.at < s.tick - 100 && !(q.id === 'oath' && e.key === 'attainted')) g.marks[`put:${q.id}`] = 1;
  tell(s, late ? 'The story goes on, from today, to Christmas 1487.' : 'It is still Michaelmas, 1485, and the story goes on, to Christmas 1487.');
}

// ---------------------------------------------------------------------------------------------
// Aims.

/** Loads of corn and food asked for on the last day. */
export const wanted = (s: GameState): number => { const t = coda(s).then; return t.asks ?? cornFor(s.setup.difficulty, t.Households ?? 0, t.corn ?? 0); };
/** Paths laid with stone. */
export const laid = (s: GameState): number => s.roads.reduce((n, r) => n + (r.track ? 1 : 0), 0);
/** Loads of arms to be laid in: some more than there were, and from Lady Day 1487 some more than that. Once they have been there it does not matter who carried them where. */
export const armsFor = (s: GameState): number => Math.max(ARMS, (coda(s).then['Arms in store, in loads'] ?? 0) + MORE_ARMS[s.setup.difficulty]) + (s.tick >= LAST_CALL ? AGAIN[s.setup.difficulty] : 0);
export const armed = (s: GameState): boolean => s.chapter.met.includes('arms') || inStore(s, 'arms') >= armsFor(s);
export const aims = (s: GameState): readonly Objective[] => {
  const more = LAYS[s.setup.difficulty];
  const m = s.saga!.marks;
  const arms = armsFor(s);
  return [
    { id: 'arms', text: `Hold ${arms} loads of arms in store`, at: x => [Math.min(arms, inStore(x, 'arms')), arms] },
    { id: 'crown', text: `Stand at ${KING_AT} with the king once he has heard of the summer`, at: x => [x.saga?.marks.told ? Math.min(KING_AT, lordOf(x, 'crown')?.favour ?? 0) : 0, KING_AT] },
    { id: 'stones', text: `Lay ${more} more paths with stone`, at: x => [Math.max(0, Math.min(more, laid(x) - (coda(x).then.laid ?? 0))), more] },
    { id: 'purse', text: m.surety && !m.bound ? `Have ${money(PURSE)} left at Michaelmas 1487, after the ${money(BOND)} bond` : `Have ${money(PURSE)} in the strongbox at Michaelmas 1487, or after`, at: x => [x.saga?.marks.bound ? Math.min(PURSE, x.silver) : 0, PURSE] },
  ];
};
export const LAST: Last = {
  // Corn, and below nought where the arms were never laid in; nothing at all for a house that is in the act.
  want: { gentle: 0, fair: 0, hard: 0 }, at: s => (s.saga?.coda?.end === 'named' ? 0 : armed(s) ? cornIn(s) : 0 - cornIn(s) || 0), held: (n, w) => Math.abs(n) * 100 >= w * 65,
  text: (w, y) => `Have ${w} loads of corn and food in store at Christmas, ${y}, the arms laid in, and your name in no act of parliament`,
  told: (n, w, s) => (s.saga?.coda?.end === 'named' ? 'Your name is in the act, between a yeoman and a man from Halifax. Nothing in the barn makes up for that.' : `There ${Math.abs(n) === 1 ? 'was' : 'were'} ${loads(Math.abs(n))} of corn and food in store for the winter, against the ${w} you set out to have. ${armed(s) ? 'The arms were laid in.' : `The ${armsFor(s)} loads of arms you meant to lay in never were.`} ${stillOut(s) ? 'Parliament had named you already.' : 'Parliament did not mention you.'}`),
};

// ---------------------------------------------------------------------------------------------
// June.

/** Hands who could be got together in two days, and what they could do with them. */
export interface Landing { ready: number; food: number; goods: [Good, number][]; ponies: number; asked: number; pays: number; taken: number; friend: number; away: number; standLeast: number }
export function landingOf(s: GameState): Landing {
  const c = coda(s);
  const food = cornIn(s);
  const ready = Math.min(READY[s.setup.difficulty], reach(s).men);
  return {
    ready, food, goods: EATS.map((g): [Good, number] => [g, inStore(s, g)]).filter(r => r[1] > 0), ponies: s.ponies, asked: askedFor(s, food), pays: worth(s, pick(s, askedFor(s, food))), taken: takenFrom(s, food), friend: c.friend, away: c.men?.to === 'derby' ? menIn(c.men.companies) : 0, standLeast: STAND_LEAST,
  };
}
/** Of so many loads that can be found, those they ask for, and those they would have for nothing. */
export const askedFor = (s: GameState, food: number): number => { const n = Math.min(ASKED_MOST, Math.ceil((food * ASKED[s.setup.difficulty]) / 100)); const k = coda(s).friend >= FRIEND ? Math.ceil((n * 2) / 3) : n; return k < ASKED_LEAST ? 0 : k; };
export const takenFrom = (s: GameState, food: number): number => Math.min(CARTS, Math.ceil((food * (TAKEN[s.setup.difficulty] + (coda(s).friend < LITTLE ? 8 : 0))) / 100));
export function landingRefusal(s: GameState, hide: number): string | null {
  const { ready } = landingOf(s);
  return Number.isInteger(hide) && hide >= 0 && hide <= ready ? null : `There are ${men(ready)} who can be got together in the time.`;
}
/** What keeping it out of sight comes to: what is hidden and what spoils of it, the ponies, and who is left to stand at the ford. */
export function hiding(s: GameState, hide: number): { hidden: number; spoilt: number; ponies: number; /** Got together and left at the hall. */ stand: number; /** Who would stand in the line, with what there is to put in their hands, and with the men at arms, who are always there. None when they are too few. */ line: number; seat: number; found: number; taken: number; asked: number } {
  const food = cornIn(s);
  const hidden = Math.min(food, hide * CARRIES);
  const line = standing({ ...s, ponies: s.ponies - Math.min(s.ponies, hide) }, landingOf(s).ready - hide) ?? [];
  const count = (l: readonly Sent[]) => l.reduce((n, x) => n + x.men, 0);
  return { hidden, spoilt: Math.floor(hidden / SPOILT), ponies: Math.min(s.ponies, hide), stand: landingOf(s).ready - hide, line: count(line), seat: count(line.filter(x => x.arm === 'arms')), found: food - hidden, taken: takenFrom(s, food - hidden), asked: askedFor(s, food - hidden) };
}
/** So many go up to the fell with what can be driven and carried, and the rest stand ready. On a draft. */
export function landed(s: GameState, hide: number): void {
  const g = s.saga!;
  const h = hiding(s, hide);
  const c = coda(s);
  c.hid = { men: hide, goods: pick(s, h.hidden), ponies: h.ponies };
  // Off the books until it is home again.
  for (const [x, n] of c.hid.goods) takeOut(s, x, n);
  beasts(s, h.ponies);
  g.marks.landing = 2;
  g.marks.stand = h.stand;
  g.marks.comes = s.tick + COMES;
  tell(s, hide ? `${men(hide)} ${hide === 1 ? 'is' : 'are'} on the fell with ${loads(h.hidden)}${h.ponies ? ` and ${h.ponies === 1 ? 'a pony' : `${h.ponies} ponies`}` : ''}. ${h.stand ? `${men(h.stand)} ${h.stand === 1 ? 'is' : 'are'} at the hall, waiting.` : 'Nobody is left to stand at the hall.'}` : `Nothing is hidden. ${men(h.stand)} ${h.stand === 1 ? 'is' : 'are'} at the hall, waiting.`);
}
export { cornIn } from './pielbase';
/** So many loads of it out of the stores: a load of each in turn, for as long as there is any of each. */
export function pick(s: GameState, n: number): [Good, number][] {
  const have = EATS.map((g): [Good, number, number] => [g, inStore(s, g), 0]);
  for (let any = true; n > 0 && any;) { any = false; for (const r of have) if (n > 0 && r[2] < r[1]) { r[2]++; n--; any = true; } }
  return have.filter(r => r[2]).map(([g, , k]) => [g, k]);
}
/** Pence they give for so much. */
export const worth = (s: GameState, l: readonly [Good, number][]): number => Math.floor((l.reduce((n, [g, k]) => n + k * priceOf(s, g).give, 0) * (coda(s).friend >= FRIEND ? 100 : PAYS[s.setup.difficulty])) / 100);
/** It goes south with them: paid for, or not. */
function goes(s: GameState, n: number, paid: boolean, ponies = 0): void {
  const l = pick(s, n);
  const pence = paid ? worth(s, l) : 0;
  for (const [g, k] of l) { fromAll(s, g, k); s.book[g].sold += k; if (!paid) noted(s, 'taken', g, k); }
  if (pence) pay(s, 'sales', pence);
  const p = Math.min(ponies, s.ponies);
  beasts(s, p);
  coda(s).took = { loads: l.reduce((t, r) => t + r[1], 0), ponies: p, pence };
}
const fromAll = (s: GameState, g: Good, n: number): void => { takeOut(s, g, n); s.book[g].used -= n; };

/** Who would stand at the ford, of so many: bills first, and bows as far as there are staves, with what is in your own armoury. Null when they are too few to be called a line. */
export function standing(s: GameState, n: number, lent = false): Sent[] | null {
  const r = reach(s);
  const most = lent ? { bill: r.men, bow: r.men, horse: 0 } : r.most;
  n = Math.min(n, r.men, STAND_MOST);
  const part = (want: number, can: number) => { const k = Math.min(want, can); return k >= LEAST ? k : 0; };
  const horse = part(Math.min(12, Math.floor(n / 6)), lent ? 0 : Math.min(most.horse, s.ponies));
  const bow = part(Math.floor(n * 0.36), most.bow);
  const bill = part(n - horse - bow, most.bill - horse);
  if (horse + bow + bill < STAND_LEAST) return null;
  const out = spread(r.townships, [['bill', bill], ['bow', bow], ['horse', horse]]);
  if (!out) return null;
  const kept = r.most.arms;
  const seat = kept >= LEAST && !lent ? thrownIn(s) : [];
  const all = [...out, ...seat];
  return sentRefusal(s, all, lent) === null ? all : sentRefusal(s, out, lent) === null ? out : null;
}
export const atFord = (s: GameState): Sent[] | null => standing(s, s.saga!.marks.stand ?? 0);
/** Those who go with somebody, and are armed by him. */
export const goingWith = (s: GameState, to: 'derby' | 'broughton'): Sent[] | null => { const n = to === 'derby' ? CALL : GO; const l = reach(s).men >= n ? standing(s, n, true) : null; return l; };

/** About how many of them there are on the far bank, to the nearest ten: as many as the field will have (fields.ts). */
export function foes(s: GameState): number {
  const l = atFord(s);
  const own = (l ? companiesOf(s, l, AT_FORD) : []).map(c => ({ ...c, from: [] }));
  const h = { own, seed: 0, difficulty: s.setup.difficulty, practice: 0, open: false, trust: coda(s).friend, wind: 100, heart: 50, late: false };
  return Math.round(others('esk', h).rows.reduce((n, r) => n + r.men, 0) / 10) * 10;
}
/** You hold the ford. On a draft. */
export function holdFord(s: GameState): void {
  const own = companiesOf(s, atFord(s)!, AT_FORD);
  const heart = heartOut(s);
  hold(s, setOut(s, own));
  s.saga!.host = own;
  s.field = newField('esk', { own: own.map(c => ({ ...c, from: c.from.map(([b, n]): [number, number] => [b, n]) })), seed: dice(s, 1 << 30), difficulty: s.setup.difficulty, practice: s.guard!.practice, open: false, trust: coda(s).friend, wind: 100, heart, late: false });
}
/** The ford is held or lost, and whoever stood at it is home by dark. On a draft, when the field has been read (bosworth.ts). */
export function fordEnds(s: GameState, won: Field['won']): void {
  const c = coda(s);
  s.guard!.practice = clamp(s.guard!.practice + 3);
  if (won === 1) {
    c.did = 'lost';
    goes(s, takenFrom(s, cornIn(s)), false, PONIES);
    pleased(s, 'crown', 8, 'You stood at the ford against his enemies', 1487);
    pleased(s, 'stanley', 4, 'You stood at the ford', 1487);
    friends(s, -20, 'You would not sell him corn', 1487);
    hearts(s, -4);
    tell(s, `The ford is lost, and ${loads(c.took.loads)} of corn and food with it. They did not stay to talk about it.`, 'bad');
  } else {
    c.did = 'held';
    pleased(s, 'crown', 15, 'You held the ford against his enemies', 1487);
    pleased(s, 'stanley', 8, 'You held the ford', 1487);
    friends(s, -35, 'You held the ford against his friends', 1487);
    hearts(s, 5);
    tell(s, 'They have gone, with nothing. The ford is where it was.', 'good');
  }
}
/** The other three answers at the ford. Each on a draft. */
export function sell(s: GameState): void {
  const c = coda(s);
  c.did = 'sold';
  goes(s, askedFor(s, cornIn(s)), true);
  pleased(s, 'crown', -12, 'You sold corn to his enemies', 1487);
  pleased(s, 'stanley', -6, 'You sold corn to the rebels', 1487);
  friends(s, 8, 'You sold him corn', 1487);
  tell(s, `${loads(c.took.loads)} of food have gone south, and ${money(c.took.pence)} is in the strongbox. Some of it has a king’s name on it that nobody knows.`);
}
export function barred(s: GameState): void {
  const c = coda(s);
  c.did = 'shut';
  goes(s, takenFrom(s, cornIn(s)), false, PONIES);
  friends(s, -10, 'You shut your door on his friends', 1487);
  hearts(s, -4);
  tell(s, `Nobody spoke to them, and they helped themselves: ${loads(c.took.loads)} of food${c.took.ponies ? ` and ${c.took.ponies === 1 ? 'a pony' : `${c.took.ponies} ponies`}` : ''}.`, 'bad');
}
/** Bread they take with them: as much as they ask to buy, given. */
export function goSouth(s: GameState): void {
  const c = coda(s);
  c.did = 'went';
  sendWith(s, 'broughton');
  const n = Math.ceil(askedFor(s, cornIn(s)) / 2);
  for (const [g, k] of pick(s, n)) takeOut(s, g, k);
  c.took = { loads: n, ponies: 0, pence: 0 };
  friends(s, 40, 'You went with him', 1487);
  pleased(s, 'crown', -40, 'Your men went with the rebels', 1487);
  pleased(s, 'stanley', -30, 'Your men went with the rebels', 1487);
  tell(s, `${men(menIn(c.men!.companies))} are gone with Sir Thomas Broughton, for King Edward, whoever he is.`);
}
const AWAY = ['away:arms', 'away:timber', 'away:ponies'] as const;
/** So many go out under somebody else. What they draw is kept count of until they are home. */
export function sendWith(s: GameState, to: 'derby' | 'broughton'): void {
  const own = companiesOf(s, goingWith(s, to)!, AT_FORD);
  const took = setOut(s, own, true);
  Object.assign(s.saga!.marks, { 'away:arms': took.arms, 'away:timber': took.timber, 'away:ponies': took.ponies });
  coda(s).men = { to, companies: own, dead: 0 };
}

// ---------------------------------------------------------------------------------------------
// The calendar.

/** What falls due by the clock, looked at every ten ticks. On a draft. */
export function pielTick(s: GameState): void {
  const g = s.saga!;
  const c = g.coda!;
  const m = g.marks;
  // What was laid in for a quiet year is asked for again, and more of it.
  if (!m.rumour && s.tick >= LAST_CALL) {
    m.rumour = 1;
    const had = s.chapter.met.includes('arms');
    s.chapter = { ...s.chapter, met: s.chapter.met.filter(x => x !== 'arms') };
    if (inStore(s, 'arms') < armsFor(s)) tell(s, `There is a boy in Ireland whom some people call a king, and nobody supposes that he will stay there. ${had ? 'The arms you laid in were enough for a quiet year.' : 'You have fewer arms than you would like.'} You would feel easier with ${armsFor(s)} loads.`);
  }
  if (s.tick === PRIEST) tell(s, 'A priest has been before the bishops in London about a boy he taught. He says that he was in Furness Fells himself, with Lord Lovell, and it sounds as if he would as soon be there now.');
  if (!m.landing && s.tick >= LANDED && (s.tick >= LANDED_LAST || quiet(s))) { m.landing = 1; tell(s, 'An army has landed in Furness. It has a king with it.', 'bad'); }
  if (m.landing === 2 && s.tick >= m.comes && !g.ask) { m.landing = 3; g.ask = { id: 'asked', at: s.tick }; }
  if ((c.hid.goods.length || c.hid.ponies) && c.did && s.tick >= m.comes + DOWN) down(s);
  if (!m.told && s.tick >= TOLD && c.did && !g.ask && (s.tick >= TOLD_LAST || quiet(s))) { m.told = 1; if (c.men) fromStoke(s); g.ask = { id: 'stoke', at: s.tick }; }
  if (!m.bound && s.tick >= BOUND) {
    m.bound = 1;
    if (m.surety) { const n = Math.min(s.silver, BOND); pay(s, 'law', n); m.bond = n; tell(s, `You were bound for Sir Thomas Broughton in ${money(BOND)}, and he has not been good. The king’s receiver has ${n === BOND ? 'had it' : n ? `had the ${money(n)} there was` : 'looked in the strongbox, and found nothing'}.`, 'bad'); }
  }
}
/** At the valley's look (realm.ts), with the realm a draft: parliament, which moves land. */
export function pielCourt(s: GameState): void {
  const m = s.saga!.marks;
  // Nobody is condemned before he has been asked whether he would like to be forgiven.
  if (m.act || s.tick < ACT || !coda(s).did || !m['put:progress'] || s.saga!.ask) return;
  m.act = 1;
  act1487(s);
}
/** Down from the fell, less what the rain and the foxes have had. */
function down(s: GameState): void {
  const c = coda(s);
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  let spoilt = Math.floor(c.hid.goods.reduce((n, r) => n + r[1], 0) / SPOILT);
  const lost = spoilt;
  for (const g of GOODS) for (const r of c.hid.goods) if (r[0] === g) {
    const bad = Math.min(spoilt, r[1]);
    spoilt -= bad;
    hall.stock[g] += r[1] - bad;
    s.book[g].used -= r[1] - bad;
  }
  const n = c.hid.goods.reduce((t, r) => t + r[1], 0) - lost;
  s.ponies += c.hid.ponies;
  tell(s, `${n ? `${loads(n)} of food ${n === 1 ? 'is' : 'are'} down off the fell${c.hid.ponies ? ', and the ponies with them' : ''}.` : 'The ponies are down off the fell.'}${lost ? ` ${lost === 1 ? 'One was' : `${lost} were`} spoilt.` : ''}`, 'good');
  c.hid = { ...c.hid, goods: [], ponies: 0 };
}
/** What became at Stoke of men of yours, by the dice: they are home when they can be. */
function fromStoke(s: GameState): void {
  const c = coda(s);
  const m = s.saga!.marks;
  const x = c.men!;
  const rebel = x.to === 'broughton';
  const went = menIn(x.companies);
  let most = rebel ? went >> 1 : went;
  for (const o of x.companies) { let n = 0; for (let k = 0; k < o.men; k++) if (dice(s, 100) < (rebel ? REBEL_LOSES : 100 / EARL_LOSES)) n++; n = Math.min(n, most); most -= n; lose(s, o, n); x.dead += n; }
  const took = { arms: m['away:arms'] ?? 0, timber: m['away:timber'] ?? 0 };
  for (const k of AWAY) delete m[k];
  // Whoever ran from Stoke did not stop to pick up his bill.
  if (rebel) lostGear(s, took, { arms: 0, timber: 0 });
  goHome(s, 'stoke', x.companies, x.companies, rebel ? { arms: 0, timber: 0 } : took, x.dead, rebel ? HOME_REBEL : HOME_EARL, 0, 0);
}
/** Which of the eight it is, from what was done. */
export function endOfIt(s: GameState): CodaEnd {
  const c = coda(s);
  if (c.did === 'went') return s.saga!.marks.sued ? 'sued' : 'named';
  if (c.did === 'held') return 'ford';
  if (c.did === 'lost') return 'corn';
  if (c.men?.to === 'derby') return c.did === 'sold' ? 'both' : 'earl';
  return c.did === 'sold' ? 'paid' : 'shut';
}
/** November 1487: parliament has met, and it is known who is named in the act. */
function act1487(s: GameState): void {
  const c = coda(s);
  c.end = endOfIt(s);
  if (c.end !== 'named') { tell(s, `Parliament has met. Sir Thomas Broughton is attainted, with something like twenty-seven others. ${stillOut(s) ? 'You are not, because it was done to you two years ago, and nobody has undone it.' : 'Nobody from Eskdale is.'}`); return; }
  const f = forfeits(s);
  const crown = lordOf(s, 'crown')!;
  crown.favour = 0;
  tell(s, `Parliament has met, and you are in the act, with Sir Thomas Broughton and a list of others. ${f.pence ? `The king’s men have had ${money(f.pence)} out of the strongbox.` : 'The king’s men have opened the strongbox, and shut it again.'}${f.land.length ? ` ${f.land.length === 1 ? 'One manor is' : `${f.land.length} manors are`} in the king’s hand, where nobody was living to object.` : ''}`, 'bad');
}
