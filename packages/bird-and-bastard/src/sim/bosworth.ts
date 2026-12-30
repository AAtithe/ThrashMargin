/**
 * From the dale to the field and home again (dalegarth-design.md, D9): the two smaller fields, the muster, the march, and
 * the endings. Who goes, what they carry and how they come home is host.ts; the letters on the road are questions like any other (questions.ts).
 */
import { copyField, fight, giveOrder, newField, orderRefusal } from './battle';
import { THRIVES_AT, landOpen } from './chapters';
import { homesIn } from './growth';
import {
  MOST as MOST_MEN, LEAST, beasts, bringBack, cloneOwn, companiesOf, copyHomeward, dead, drawn, lose, lostGear, menIn, missedFor, reach, rowsOf, sentRefusal, setOut, takeOut, type Sent,
} from './host';
import { FREEHOLD, WASTE, manorsOf } from './land';
import { inStore } from './logistics';
import { lordOf, pleased } from './lords';
import { meanHeart, pay, priceOf } from './manor';
import { money } from './money';
import { advanceAll, borders, deed, draftRealm, passTo } from './realm';
import { roll } from './rng';
import { CALLED, CALLED_LAST, EATS, GIVEN, HALF_BREAD, HOME, KEPT_WORD, KNOWN, MARCH_DAYS, MILES, NO_BREAD, OUT, PACES, PACK, READY_MILES, SMALL, SMALL_BRINGS, STAGE, THE_DAY, TIDE, WAYPOINTS, WET, dayOf, type SmallField } from './roadrules';
import { QUERN, yearOf } from './rules';
import { piel } from './pielhere';
import { foodInStore, tell } from './tick';
import type { Ending, EndingKey, Field, FieldId, GameAction, GameState, Good, Homeward, March, Own, Pace, Tone } from './types';

export type AwayOrder = Extract<GameAction, { type: 'MUSTER' | 'MARCH' | 'FIELD' | 'FIGHT' | 'HAND_OVER' | 'LEAVE' }>;
const ORDERS: readonly string[] = ['MUSTER', 'MARCH', 'FIELD', 'FIGHT', 'HAND_OVER', 'LEAVE'];
export const isFieldOrder = (a: GameAction): a is AwayOrder => ORDERS.includes(a.type);
export const FIGHT_MOST = 600;

/** The last place they have come to, with so many miles still to go. */
export const placeAt = (miles: number): string => WAYPOINTS.reduce((at, w) => (MILES - miles >= w[0] ? w[1] : at), 'Eskdale');

/** The muster has been called, and waits for an answer. */
export const mustering = (s: GameState): boolean => (s.saga?.marks.muster ?? 0) === 1;
/** The dale's clock waits: on the muster, on the road, or on a field. */
export const away = (s: GameState): boolean => !!s.field || !!s.march || mustering(s);
export const copyMarch = (m: March): March => ({ ...m, companies: cloneOwn(m.companies), paces: m.paces.slice(), said: m.said.slice() });
const ownShape = (l: unknown): boolean => Array.isArray(l) && l.every(c => c && [c.id, c.manor, c.men, c.went, c.fed, c.forge, c.gate].every(Number.isInteger) && c.men >= 0 && c.men <= c.went && ['bill', 'bow', 'horse', 'arms'].includes(c.arm) && typeof c.name === 'string' && Array.isArray(c.from) && c.from.every((r: unknown) => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger)));
const has = (o: object, k: unknown): boolean => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const marchShape = (m: March): boolean => ownShape(m.companies) && Array.isArray(m.said) && Array.isArray(m.paces) && [m.day, m.miles, m.bread, m.ponies, m.strayed, m.feet, m.heart].every(Number.isInteger) && m.day >= 0 && m.day <= MARCH_DAYS && m.paces.every(p => has(PACES, p));
/** What the saga keeps of men away, as a save has it. */
export function awayShape(s: GameState): boolean {
  const g = s.saga!;
  if (g.host !== undefined && !ownShape(g.host)) return false;
  if (g.fields !== undefined && !(Array.isArray(g.fields) && g.fields.every(f => f && [f.year, f.went, f.dead].every(Number.isInteger) && f.dead <= f.went))) return false;
  if (g.homeward !== undefined && !(Array.isArray(g.homeward) && g.homeward.every(h => h && [h.at, h.kept, h.arms, h.timber, h.bread, h.ponies, h.lost].every(Number.isInteger) && Array.isArray(h.from)))) return false;
  if (g.ending !== undefined && !(g.ending && has(ENDINGS, g.ending.key) && ownShape(g.ending.companies) && Array.isArray(g.ending.land) && Number.isInteger(g.ending.pence))) return false;
  return !s.field || (s.field.id === 'bosworth' ? !!s.march : !!g.host);
}

// ---------------------------------------------------------------------------------------------
// Orders.

export function fieldRefusal(s: GameState, a: AwayOrder): string | null {
  if (a.type === 'MUSTER') return !mustering(s) ? 'Nobody has been called.' : a.send === null ? null : sentRefusal(s, a.send);
  if (a.type === 'MARCH') return !s.march || s.field ? 'You are not on the road.' : has(PACES, a.pace) ? null : 'That is not a pace.';
  if (!s.field) return 'There is no field.';
  if (a.type === 'FIELD') return orderRefusal(s.field, a.order);
  if (a.type === 'LEAVE') return s.field.won === null ? 'It is not over.' : null;
  if (s.field.won !== null) return 'It is over.';
  if (a.type === 'HAND_OVER') return s.field.handed ? 'Your captain has the field.' : null;
  return Number.isInteger(a.ticks) && a.ticks >= 1 && a.ticks <= FIGHT_MOST ? null : 'Not a length of time.';
}
/** An order that has not been refused, on a draft. */
export function fieldOrder(s: GameState, a: AwayOrder): void {
  switch (a.type) {
    case 'MUSTER': muster(s, a.send); return;
    case 'MARCH': stage(s, a.pace); return;
    case 'FIELD': giveOrder(s.field!, a.order); return;
    case 'FIGHT': fight(s.field!, a.ticks); return;
    case 'HAND_OVER': s.field!.handed = true; return;
    case 'LEAVE': leave(s); return;
  }
}
/** An order that touches the field and nothing else, which has not been refused: the dale need not be copied to carry it out. Null for any other. */
export function onField(s: GameState, a: GameAction): GameState | null {
  if (!s.field || (a.type !== 'FIELD' && a.type !== 'FIGHT' && a.type !== 'HAND_OVER')) return null;
  const d = { ...s, field: copyField(s.field), orders: s.orders + Number(a.type !== 'FIGHT') };
  fieldOrder(d, a);
  return d;
}

const dice = (s: GameState, n: number): number => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
const clamp = (n: number) => Math.max(0, Math.min(100, n));
/** The dale without you, for so many ticks: under its usual rules, with your standing orders for whoever comes to the door. On a draft. */
function pass(s: GameState, ticks: number): void {
  const march = s.march;
  s.march = null;
  Object.assign(s, advanceAll({ ...s }, ticks));
  s.march = march;
}

// ---------------------------------------------------------------------------------------------
// The smaller fields.

/** Those who would go, from as few townships as will do; half as many when they go under another. Null when there are not enough to be worth it. */
export function partyFor(s: GameState, id: SmallField, led: boolean): Sent[] | null {
  const want = SMALL[id];
  const r = reach(s);
  const rows = r.townships;
  const whole = want.bill + want.bow + want.horse;
  const n = Math.min(r.men, led ? whole : whole >> 1);
  if (n < (led ? want.least : want.least >> 1)) return null;
  const part = (k: number) => { const x = Math.floor((k * n) / whole); return x >= LEAST ? x : 0; };
  const horse = part(want.horse) <= s.ponies ? part(want.horse) : 0;
  const out = spread(rows, [['bill', n - horse - part(want.bow)], ['bow', part(want.bow)], ['horse', horse]]);
  return out && sentRefusal(s, out, true) === null ? out : null;
}
/** So many of each arm out of the townships that can spare most, or null when they cannot. */
export function spread(townships: readonly { manor: number; men: number }[], want: readonly (readonly [Own['arm'], number])[]): Sent[] | null {
  const rows = townships.map(x => ({ ...x }));
  const out: Sent[] = [];
  for (const [arm, men] of want) for (let left = men; left > 0;) {
    const x = rows.reduce((p, q) => (q.men > p.men ? q : p));
    if (x.men < 1) return null;
    const k = Math.min(left, x.men, MOST_MEN);
    out.push({ manor: x.manor, arm, men: k });
    x.men -= k;
    left -= k;
  }
  return out;
}
/** Your indentured men, who are at the hall. */
export const thrownIn = (s: GameState): Sent[] => rowsOf(s).filter(r => r.arm === 'arms').map(r => ({ manor: r.manor, arm: r.arm, men: r.most }));
/** On a small field the companies are small ones, so that there are three or four of them to order about. */
export const SMALL_MOST = 20;
export const countOf = (l: readonly { men: number }[]): number => l.reduce((n, x) => n + x.men, 0);
/** Cottages they are out of. */
export const cottagesOf = (l: readonly Own[]): number => new Set(l.flatMap(c => c.from.map(r => r[0]))).size;
/** The most of them who can be lost where you lead them. */
export const lostMost = (men: number): number => Math.floor(men / 3);
const HELD = ['host:arms', 'host:timber', 'host:ponies'] as const;
export const hold = (s: GameState, x: { arms: number; timber: number; ponies: number }) => { Object.assign(s.saga!.marks, { 'host:arms': x.arms, 'host:timber': x.timber, 'host:ponies': x.ponies }); };
const letGo = (s: GameState): { arms: number; timber: number; ponies: number } => { const m = s.saga!.marks; const out = { arms: m['host:arms'] ?? 0, timber: m['host:timber'] ?? 0, ponies: m['host:ponies'] ?? 0 }; for (const k of HELD) delete m[k]; return out; };

/** You lead them yourself: the field opens. On a draft. */
export function openSmall(s: GameState, id: SmallField): void {
  const own = companiesOf(s, partyFor(s, id, true)!, SMALL_MOST);
  const heart = heartOut(s);
  hold(s, setOut(s, own, true));
  s.saga!.host = own;
  s.field = newField(id, { own: cloneOwn(own), seed: seedOf(s), difficulty: s.setup.difficulty, practice: s.guard!.practice, open: false, trust: 0, wind: 100, heart, late: false });
}
const seedOf = (s: GameState): number => dice(s, 1 << 30);
/** The heart men set out with: half of it is what their households make of you. */
export const heartOut = (s: GameState): number => clamp(42 + (meanHeart(s) >> 1));
/** They go under somebody else, and nothing is seen of it until they are home. On a draft. */
export function sendSmall(s: GameState, id: SmallField): void {
  const own = companiesOf(s, partyFor(s, id, false)!, SMALL_MOST);
  const took = setOut(s, own, true);
  let lost = 0;
  for (const c of own) { let n = 0; for (let k = 0; k < c.men; k++) if (dice(s, SMALL[id].oneIn) === 0) n++; lose(s, c, n); lost += n; }
  goHome(s, id, own, own, took, lost, s.tick + SMALL[id].home * 2, 0, riders(own, took.ponies));
}
type Armed = Pick<Own, 'arm' | 'men'>;
/** The year of each as people count it now. The valley's own year turns on Lady Day, and by that February 1466 is still 1465. */
const FOUGHT: Record<FieldId | 'stoke', number> = { millom: 1466, solway: 1482, bosworth: 1485, esk: 1487, stoke: 1487 };
/** They turn for home. What the dead carried is lost with them; `live` is everybody else who set out, for a man who left the road took his bill with him. */
export function goHome(s: GameState, of: Homeward['of'], own: readonly Own[], live: readonly Armed[], took: { arms: number; timber: number }, lost: number, at: number, bread: number, ponies: number): void {
  const back = bringBack(live, took);
  lostGear(s, took, back);
  if (of !== 'road') (s.saga!.fields ??= []).push({ of, year: FOUGHT[of], went: menIn(own) + lost, dead: lost });
  const from: [number, number][] = [];
  for (const c of own) for (const [id, n] of c.from) { const r = from.find(x => x[0] === id); if (r) r[1] += n; else from.push([id, n]); }
  (s.saga!.homeward ??= []).push({ at, of, from, kept: menIn(own) - from.reduce((n, r) => n + r[1], 0), ...back, bread, ponies, lost });
}
/** Bread left on the ponies goes back into the store. Anything else that was left has not kept. */
function breadHome(s: GameState, m: March): number { const n = Math.min(m.bread, s.saga!.marks['host:bread'] ?? 0); delete s.saga!.marks['host:bread']; return n; }
/** A pony comes home for each rider who does. */
const riders = (own: readonly Armed[], ridden: number): number => Math.min(ridden, own.reduce((n, c) => n + (c.arm === 'horse' ? c.men : 0), 0));
function smallEnds(s: GameState, id: SmallField, won: Field['won']): void {
  const b = SMALL_BRINGS[id];
  const year = yearOf(s.tick);
  const near = id === 'millom';
  const hudleston = !s.realm!.houses[1].failed;
  s.realm = draftRealm(s.realm!);
  s.guard!.practice = clamp(s.guard!.practice + SMALL[id].practice);
  if (won === 0) {
    pleased(s, near ? 'crown' : 'gloucester', b.lord, near ? 'You broke the rising near Millom' : 'You held the ford on the Solway', year);
    if (b.other && !s.realm!.houses[0].failed) deed(s, 1, b.other, 'Two of those you broke near Millom were his cousins');
    if (hudleston) deed(s, 2, b.house, near ? 'You broke the rising at his gate' : 'You stood with him over the Solway');
    pay(s, 'received', b.silver);
  } else if (won === 1 && hudleston) deed(s, 2, b.lost, near ? 'You lost the field near Millom' : 'You lost the field over the Solway');
  tell(s, won === 0 ? `The field ${near ? 'near Millom' : 'over the Solway'} is yours. ${money(b.silver)} comes with the thanks.` : won === 1 ? `The field ${near ? 'near Millom' : 'over the Solway'} is lost. Nobody is unkind about it to your face.` : 'It ended with nobody holding the field, and everybody saying that they had.', won === 0 ? 'good' : won === 1 ? 'bad' : 'plain');
}

// ---------------------------------------------------------------------------------------------
// The muster.

/** What could be sent, by manor and arm, with what each would cost the harvest: the muster page. */
export interface Muster {
  /** `loads`: work that goes unmade at home while so many are away. The corn is not cut until they are back. */
  rows: { manor: number; name: string; arm: Own['arm']; most: number; loads: number }[];
  /** Loads of bread, cheese, fish, meat and oatmeal that could be spared for the road, and ponies there are to ride or to carry them. */
  bread: number;
  ponies: number;
  /** The most who would answer in all, without the indentured men, and the most of each arm there is something for. */
  men: number;
  most: Record<Own['arm'], number>;
  /** What the call says and when, and when they are looked for home. */
  says: string;
}
/** What will keep on the road: havver bread first, then cheese, dried fish and salt meat. It is all called bread once it is on a pony. */
const KEEPS: readonly Good[] = ['bread', 'dairy', 'fish', 'meat'];
/** Loads of it that can go: all there is, but that a load of food is left for every eight households. The ovens do not stop for a war. */
const cooked = (s: GameState): number => Math.max(0, Math.min(KEEPS.reduce((n, g) => n + inStore(s, g), 0), foodInStore(s) - Math.ceil(homesIn(s) / 8)));
/** Loads of oatmeal ground by hand for the road, two loads of oats to one, out of whatever oats there are over a load for each household. */
const oatmeal = (s: GameState): number => Math.max(0, Math.floor((inStore(s, 'oats') - homesIn(s)) / QUERN));
const breadToGo = (s: GameState): number => cooked(s) + oatmeal(s);
export function musterOf(s: GameState): Muster {
  const r = reach(s);
  return {
    rows: rowsOf(s), bread: breadToGo(s), ponies: s.ponies, men: r.men, most: r.most,
    says: `A letter from Lathom, the first week of August. Lord Stanley calls out his friends, and will not say for whom. They are to join his brother, Sir William.\n\nYou are arrayed already, for the king. Since December the law has been that Cumberland’s men are King Richard’s to call, and since June that they be ready at an hour’s warning. To go to a Stanley on a Stanley’s word is to go for kin against the law, unless the Stanleys are for the king. They have not said that they are not.\n\nWhoever goes sets out on the tenth: ${MILES - (s.saga?.marks.ready ? READY_MILES : 0)} miles in twelve days${s.saga?.marks.ready ? ', from where you have kept them waiting' : ''}, and home early in September, before the corn is cut. What they cost the dale is the work they leave for five weeks, and whoever does not come back is a hand the fewer in his cottage from then on.\n\n${s.setup.open ? 'Who will be king at the end of it is not settled.' : 'History holds: Richard will fall, whatever you do. What becomes of your own house is not settled.'} You may send nobody.`,
  };
}
export const breadFor = (men: number): number => Math.ceil(men / EATS);
/** What an early tide would have of so many men's bread, and what is taken over for it. */
export const tideTakes = (men: number): number => Math.min(TIDE, breadFor(men));
/** The bread and beasts that would go with so many men, so many of them mounted. */
function baggage(s: GameState, men: number, ridden: number): { bread: number; packs: number; want: number } {
  const each = breadFor(men);
  const want = each * MARCH_DAYS;
  const have = Math.min(want + tideTakes(men), breadToGo(s));
  const packs = Math.min(Math.max(0, s.ponies - ridden), Math.ceil(Math.max(0, have - each) / PACK));
  return { bread: Math.min(have, each + packs * PACK), packs, want };
}
/** The most men, of so many with so many of them mounted, whom the bread and the silver would feed whole to the end: nought when that is not one company. */
function fedOf(s: GameState, men: number, ridden: number): number {
  // With the tide allowed for, unless there is only a company of them: then as many as there is bread for if it is kind.
  for (const over of [true, false]) for (let n = men; n >= LEAST; n--) { const b = baggage(s, n, Math.min(n, ridden)); if (roadPrice(s, Math.max(0, b.want + (over ? tideTakes(n) : 0) - b.bread)) <= s.silver) return n; }
  return 0;
}
/** Of those chosen, as many as can be fed to the end of the road: the fullest rows give up a man first, and no arm is left with less than a company. Indentured men go before anybody. Null when not one company can be fed. */
export function fedOnly(s: GameState, send: readonly Sent[]): Sent[] | null {
  const out = send.map(x => ({ ...x }));
  const of = (arm: Own['arm']) => out.reduce((n, x) => n + (x.arm === arm ? x.men : 0), 0);
  for (;;) {
    const men = countOf(out);
    if (!men) return null;
    if (fedOf(s, men, of('horse')) === men) return out.filter(x => x.men > 0);
    const most = out.filter(x => x.men > 0 && (x.arm !== 'arms' || of('arms') === men)).reduce((p, q) => (q.men > p.men ? q : p));
    most.men--;
    if (of(most.arm) < LEAST) for (const x of out) if (x.arm === most.arm) x.men = 0;
  }
}
export interface MusterForecast { men: number; companies: Own[]; /** Loads that go unmade at home while they are away, and that in words. */ loads: number; work: string; arms: number; timber: number; ridden: number; packs: number; bread: number; want: number; /** Whole stages the bread they take will do for. */ stages: number; /** Loads that would have to be bought on the way, and about what they would cost. */ short: number; costs: number; /** The most men, of these, whom the bread and the silver would feed whole to the end of the road. */ fed: number; /** All of that in words, with what is in the strongbox and what comes of having neither. */ says: string }
const worksOut = (m: { idle: number; hands: number; loads: number }, sworn: number): string => (sworn ? `${sworn} of them are your own indentured men, who are kept for this. ` : '') + (!m.hands ? 'None of them has work at home this month that anybody else would miss.' : `${m.idle ? `${m.idle} of them have nothing to do at home this month. ` : ''}${m.hands} leave work standing for five weeks, and about ${m.loads === 1 ? '1 load goes' : `${m.loads} loads go`} unmade.`);
/** What a choice of men comes to, before it is ordered, or null while it is refused. */
export function musterForecast(s: GameState, send: readonly Sent[]): MusterForecast | null {
  if (sentRefusal(s, send) !== null) return null;
  const companies = companiesOf(s, send);
  const men = menIn(companies);
  const d = drawn(companies);
  const b = baggage(s, men, d.ridden);
  const levied = companies.reduce((n, c) => n + c.from.reduce((t, r) => t + r[1], 0), 0);
  const missed = missedFor(s)(levied);
  const stages = Math.floor(b.bread / breadFor(men));
  const short = Math.max(0, b.want - b.bread);
  const over = Math.max(0, b.bread - b.want);
  const costs = roadPrice(s, short);
  const fed = fedOf(s, men, d.ridden);
  const many = (n: number) => `${n} ${n === 1 ? 'load' : 'loads'}`;
  const says = !short ? `The road wants ${many(b.want)}, and that is what they have${over ? `, with ${over} over in case the tide is early` : ''}.` : `The road wants ${many(b.want)}. The other ${short} would have to be bought on the way, for about ${money(costs)}, and the strongbox holds ${s.silver ? `${money(s.silver)}: what bread will want of it is kept from the packmen until you are gone` : 'nothing'}. ${stages ? `What they have does for ${stages * 2} days.` : 'What they have will not do for the first two days.'} After that, without silver, it is half bread and then none: hearts fall ${HALF_BREAD} every two days on the one and ${NO_BREAD} on the other, and men go home.`;
  const feeds = fed === men ? '' : fed ? ` There is bread and silver for ${fed} of them to the end of it.` : ' There is not bread and silver to take one company to the end of it.';
  return { short, costs, fed, says: says + feeds, men, companies, loads: levied ? missed.loads : 0, work: worksOut(missed, men - levied), arms: d.arms, timber: d.timber, ridden: d.ridden, packs: b.packs, bread: b.bread, want: b.want, stages };
}

function muster(s: GameState, send: Sent[] | null): void {
  const g = s.saga!;
  if (!send) {
    g.marks.muster = 3;
    tell(s, 'You have answered Lathom that Eskdale has a harvest to think of. Nobody is going.');
    return;
  }
  g.marks.muster = 2;
  const own = companiesOf(s, send);
  const men = menIn(own);
  const b = baggage(s, men, drawn(own).ridden);
  const heart = heartOut(s);
  const took = setOut(s, own);
  beasts(s, b.packs);
  // What does not keep so well is eaten first, so what comes home again is bread, if there was so much.
  let left = Math.min(b.bread, cooked(s));
  takeOut(s, 'oats', (b.bread - left) * QUERN);
  for (const x of KEEPS) { const n = Math.min(left, inStore(s, x)); takeOut(s, x, n); left -= n; if (x === 'bread') g.marks['host:bread'] = n; }
  hold(s, took);
  const m: March = { day: 0, miles: MILES - (g.marks.ready ? READY_MILES : 0), companies: own, bread: b.bread, ponies: took.ponies + b.packs, half: false, strayed: 0, feet: 100, heart, paces: [], said: [] };
  m.said.push({ day: 0, text: `${men} men set out from Dalegarth on the tenth of August, on a letter from Lathom, in ${own.length === 1 ? 'one company' : `${own.length} companies`}, with ${b.bread ? `${b.bread} ${b.bread === 1 ? 'load' : 'loads'} of bread and oatmeal` : 'nothing to eat but what is in their wallets'}. It is ${m.miles} miles${g.marks.ready ? ' from where they were waiting' : ''}.`, tone: 'plain' });
  tell(s, `${men} men are called to go south with you. They set out on the tenth.`);
  // What the page said the road would cost is kept by for it, or the packmen, who come before the tenth, would have it for whatever they have orders to leave.
  g.marks['host:keep'] = Math.min(s.silver, roadPrice(s, Math.max(0, b.want + tideTakes(men) - b.bread)));
  pass(s, OUT - s.tick);
  delete s.saga!.marks['host:keep'];
  if (s.status !== 'active') return;
  s.march = m;
  onTheRoad(s);
}

// ---------------------------------------------------------------------------------------------
// The march.

/** Where they are, for the page: what the next stage wants, and what there is. `late`: they cannot be there by the evening of the twenty-first now, however hard they walk. */
export function roadOf(s: GameState): { place: string; date: string; left: number; men: number; bread: number; needs: number; late: boolean } | null {
  const m = s.march;
  if (!m) return null;
  return { place: placeAt(m.miles), date: m.day ? `${dayOf(m.day)} August 1485` : '10 August 1485', left: m.miles, men: menIn(m.companies), bread: m.bread, needs: eats(m), late: m.miles > (MARCH_DAYS - m.day) * PACES.hard.miles };
}
const eats = (m: March): number => { const n = breadFor(menIn(m.companies)); return m.half ? Math.ceil(n / 2) : n; };
/** Men in a thousand who go home in a stage. */
export const strays = (m: Pick<March, 'heart' | 'feet'>): number => 4 + Math.max(0, 60 - m.heart) * 3 + Math.max(0, 50 - m.feet) * 2;

function stage(s: GameState, pace: Pace): void {
  const m = s.march!;
  const say = (text: string, tone: Tone = 'plain') => { m.said.push({ day: m.day, text, tone }); };
  const there = m.miles === 0;
  m.day++;
  m.paces.push(pace);
  const need = eats(m);
  const had = Math.min(need, m.bread);
  m.bread -= had;
  if (there) {
    m.feet = clamp(m.feet + 12);
    m.heart = clamp(m.heart + 4);
    say('There was nowhere further to go. They slept, mended their shoes, and looked at the ground.', 'good');
  } else {
    const p = PACES[pace];
    const wet = dice(s, WET.in) === 0;
    const was = MILES - m.miles;
    m.miles = Math.max(0, m.miles - p.miles + (wet ? WET.miles : 0));
    m.feet = clamp(m.feet + p.feet - (wet ? WET.feet : 0));
    m.heart = clamp(m.heart + p.heart);
    const now = MILES - m.miles;
    say(`${now - was} miles${wet ? ' in the rain' : ''}, and ${m.miles ? `past ${placeAt(m.miles)} by the evening of the ${ordinal(dayOf(m.day))}. ${m.miles} ${m.miles === 1 ? 'mile' : 'miles'} to go.` : `in Sir William Stanley’s camp by the evening of the ${ordinal(dayOf(m.day))}.`}`, wet ? 'bad' : 'plain');
  }
  if (had < need) {
    m.heart = clamp(m.heart - NO_BREAD);
    say(had ? 'There was not bread for everybody, and nobody will say who went without.' : 'They walked on nothing. They have not yet stopped mentioning it.', 'bad');
  } else if (m.half) {
    m.heart = clamp(m.heart - HALF_BREAD);
    say('Half bread, and all of it eaten by noon.', 'bad');
  }
  walkOff(s, m, say);
  pass(s, STAGE);
  if (s.status !== 'active') { s.march = null; return; }
  if (!menIn(m.companies)) return nobodyThere(s, 'The last of them has gone home, and you have gone after him.');
  onTheRoad(s);
  if (m.day === MARCH_DAYS) arrive(s);
}
/** Men who have had enough of it. They go in the night, and are home as soon as they can walk it. Indentured men are paid not to. */
function walkOff(s: GameState, m: March, say: (text: string, tone?: Tone) => void): void {
  const rate = strays(m);
  const by = new Map<number, number>();
  const l = manorsOf(s);
  const from: [number, number][] = [];
  for (const c of m.companies) if (c.arm !== 'arms') {
    let n = 0;
    for (let k = 0; k < c.men; k++) if (dice(s, 1000) < rate) n++;
    for (const [id, k] of lose(s, c, n)) {
      const b = s.buildings.find(x => x.id === id);
      const manor = b ? l.of[b.node] : c.manor;
      by.set(manor, (by.get(manor) ?? 0) + k);
      const r = from.find(x => x[0] === id);
      if (r) r[1] += k; else from.push([id, k]);
    }
  }
  const n = from.reduce((t, r) => t + r[1], 0);
  if (!n) return;
  m.strayed += n;
  (s.saga!.homeward ??= []).push({ at: s.tick + STAGE * (m.day * 2 - 1), of: 'road', from, kept: 0, arms: 0, timber: 0, bread: 0, ponies: 0, lost: 0 });
  const names = [...by].sort((p, q) => q[1] - p[1] || p[0] - q[0]).map(([manor, k]) => `${words(k)} of ${l.manors[manor].name}`);
  say(`Gone home in the night: ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}.`, 'bad');
}
const NUMBERS = ['nobody', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const words = (n: number): string => NUMBERS[n] ?? String(n);
const ordinal = (n: number): string => ({ 11: 'eleventh', 13: 'thirteenth', 15: 'fifteenth', 17: 'seventeenth', 19: 'nineteenth', 21: 'twenty-first' } as Record<number, string>)[n] ?? `${n}th`;

/** The sands and the letters, and the stage each finds them at. */
export const LETTERS: readonly [number, string][] = [[1, 'sands'], [3, 'king'], [4, 'cousin'], [5, 'tudor']];
/** What is put to you on the road tonight, one thing at a time. Called when a stage is walked and when a question is answered. On a draft. */
export function onTheRoad(s: GameState): void {
  const g = s.saga!;
  const m = s.march;
  if (!m || g.ask || s.field || m.day >= MARCH_DAYS) return;
  const put = (id: string, mark: string) => { g.marks[mark] = 1; g.ask = { id, at: s.tick }; };
  const letter = LETTERS.find(([day, id]) => day === m.day && !g.marks[`put:${id}`]);
  if (letter) return put(letter[1], `put:${letter[1]}`);
  if (!m.half && m.bread < eats(m) && !g.marks[`loaf:${m.day}`]) put('loaf', `loaf:${m.day}`);
}
/** Loads wanted to eat whole bread to the end of it, and what is asked for them on the road: half as much again as the packmen ask. */
export const loafWants = (s: GameState): number => (s.march ? Math.max(0, breadFor(menIn(s.march.companies)) * (MARCH_DAYS - s.march.day) - s.march.bread) : 0);
export const loafCosts = (s: GameState): number => roadPrice(s, loafWants(s));
/** Loads the strongbox would run to, of those wanted. */
export const loafCan = (s: GameState): number => { let n = loafWants(s); while (n > 0 && roadPrice(s, n) > s.silver) n--; return n; };
export const roadPrice = (s: GameState, loads: number): number => Math.floor((loads * priceOf(s, 'bread').ask * 3) / 2);
export function buyBread(s: GameState, n = loafWants(s)): void {
  pay(s, 'war', roadPrice(s, n));
  s.book.bread.in += n;
  s.book.bread.used += n;
  s.march!.bread += n;
  s.saga!.marks['host:bread'] = (s.saga!.marks['host:bread'] ?? 0) + n;
}

/** The evening of the twenty-first. */
function arrive(s: GameState): void {
  const m = s.march!;
  const late = m.miles > 0;
  m.said.push({ day: m.day, text: late ? `Still ${m.miles} ${m.miles === 1 ? 'mile' : 'miles'} short on the last night. They walked them in the dark, and came up when everybody else had chosen where to stand.` : 'They are come to Sir William Stanley in good time, and he has shown them where to stand.', tone: late ? 'bad' : 'good' });
  m.miles = 0;
  s.field = newField('bosworth', {
    own: cloneOwn(m.companies.filter(c => c.men > 0)), seed: seedOf(s), difficulty: s.setup.difficulty, practice: s.guard!.practice, open: s.setup.open, trust: lordOf(s, 'stanley')?.favour ?? 50,
    wind: 50 + (m.feet >> 1), heart: m.heart, late,
  });
}

// ---------------------------------------------------------------------------------------------
// Off the field.

/** Ticks after Sir William has made up his mind in which there is still something to be decided. Whoever speaks up later than that is speaking to the winner. */
export const TOO_LATE = 150;
/** All that is read of a field when it is over. The marks are battle.ts's, each a tick, but `struck`: how many of yours have been in it. `sure`: from when it was a safe bet. */
export function readField(f: Field): { side: Ending['side']; at: number; charge: number; sure: number; struck: number; tried: number; fled: boolean; left: Map<number, number> } {
  const mark = (k: string, or: number) => f.marks[k] ?? or;
  return { side: f.parties[0].side, at: mark('cause', -1), charge: mark('charge', Infinity), sure: Math.min(mark('turn', Infinity), mark('joined', Infinity) > mark('charge', Infinity) ? mark('joined', Infinity) + TOO_LATE : Infinity, mark('stays', Infinity) + TOO_LATE), struck: mark('struck', 0), tried: mark('tried', 0), fled: !!f.parties.find(p => p.key === 'henry')?.captain?.alive, left: new Map(f.companies.filter(c => c.party === 0).map(c => [c.id, c.men])) };
}
/** How it came out for the two of them, in a sentence. */
const came = (e: Pick<Ending, 'king' | 'fled'>): string => (e.king === 'henry' ? 'King Richard is dead, and Henry Tudor is king.' : e.fled ? 'Henry Tudor has got away to the west, and Richard is king still.' : 'Henry Tudor is dead, and Richard is king still.');
function leave(s: GameState): void {
  const f = s.field!;
  const g = s.saga!;
  s.field = null;
  const own = f.id === 'bosworth' ? s.march!.companies : g.host!;
  const r = readField(f);
  const went = menIn(own);
  const gone = dead(own.map(c => ({ fell: Math.max(0, c.men - (r.left.get(c.id) ?? 0)) })), f.id === 'bosworth' ? went : lostMost(went));
  own.forEach((c, i) => lose(s, c, gone[i]));
  const lost = went - menIn(own);
  const live = own.map((c, i): Armed => ({ arm: c.arm, men: c.went - gone[i] }));
  const took = letGo(s);
  if (f.id !== 'bosworth') {
    delete g.host;
    if (f.id === 'esk') { goHome(s, 'esk', own, live, took, lost, s.tick + 10, 0, riders(live, took.ponies)); piel().fordEnds(s, f.won); return; }
    goHome(s, f.id, own, live, took, lost, s.tick + SMALL[f.id].home, 0, riders(live, took.ponies));
    smallEnds(s, f.id, f.won);
    return;
  }
  const m = s.march!;
  s.march = null;
  const king = !s.setup.open || f.won === 0 ? 'henry' : 'richard';
  goHome(s, 'bosworth', own, live, took, lost, HOME, breadHome(s, m), riders(live, took.ponies) + m.ponies - took.ponies);
  g.ending = { key: endingKey(s, king, r, went + m.strayed, went, lost), king, side: r.side, at: r.at, companies: own, dead: lost, strayed: m.strayed, pence: 0, land: [], struck: r.struck, ...(r.tried ? { tried: r.tried } : {}), ...(king === 'richard' && r.fled ? { fled: true as const } : {}) };
  tell(s, `Bosworth is fought. ${came(g.ending)}`);
}

// ---------------------------------------------------------------------------------------------
// The endings.

/** Of all who set out, so many in a hundred must be on the field and leave it alive for a house to call it a good day. Those who went home from the road are not among them: a hungry march is seen. */
export const MOST_HOME = 75;
/** Somebody speaks for you when he thinks so well of you: Lord Stanley to Henry, and the king himself when it is Richard. */
export const SPEAKS = 60;
/** Households that make a dale thriving: the figure of the last aim as well. */
export const thrives = (s: GameState): number => s.saga?.marks.asks || THRIVES_AT[s.setup.difficulty];

function endingKey(s: GameState, king: Ending['king'], r: ReturnType<typeof readField>, out: number, went: number, lost: number): EndingKey {
  if (r.side === -1) return 'home';
  if ((r.side === 0) === (king === 'henry')) {
    if (r.at >= r.sure || !r.struck) return 'late';
    return r.at >= r.charge && (went - lost) * 100 >= out * MOST_HOME && homesIn(s) >= thrives(s) ? 'honour' : 'thanks';
  }
  return r.struck * 4 < went || spoken(s, king) ? 'pardon' : 'attainted';
}
/** Whether there is anybody to say a word for a house on the wrong side. Whoever gave his word to the other king is not spoken for. */
export function spoken(s: GameState, king: Ending['king']): boolean {
  if (s.saga!.marks[king === 'henry' ? 'word:richard' : 'word:henry']) return false;
  return (lordOf(s, king === 'henry' ? 'stanley' : 'crown')?.favour ?? 0) >= SPEAKS;
}
/** Nobody of yours was on the field. On a draft. */
function nobodyThere(s: GameState, text: string): void {
  const g = s.saga!;
  const m = s.march;
  if (m) {
    // Those who left it are carrying what they drew, and what was left on the ponies.
    const took = letGo(s);
    (g.homeward ??= []).push({ at: HOME, of: 'road', from: [], kept: 0, arms: took.arms, timber: took.timber, bread: breadHome(s, m), ponies: m.ponies, lost: 0 });
  }
  s.march = null;
  g.ending = { key: 'home', ...crowned(s), side: -1, at: -1, companies: m?.companies ?? [], dead: 0, strayed: m?.strayed ?? 0, pence: 0, land: [] };
  tell(s, `${text} There has been a battle in Leicestershire. ${came(g.ending)}`);
}
/** Who has the crown when you were not there: as it was, or, with history open, as the same battle falls out without you. */
function crowned(s: GameState): Pick<Ending, 'king' | 'fled'> {
  if (!s.setup.open) return { king: 'henry' };
  const f = newField('bosworth', { own: [], seed: seedOf(s), difficulty: s.setup.difficulty, practice: 0, open: true, trust: 0, wind: 100, heart: 70, late: false });
  f.handed = true;
  for (let k = 0; k < 40 && f.won === null; k++) fight(f, FIGHT_MOST);
  return f.won === 0 ? { king: 'henry' } : { king: 'richard', ...(readField(f).fled ? { fled: true as const } : {}) };
}

/** What falls due by the clock in the summer of 1485, looked at every ten ticks. On a draft. */
export function year1485(s: GameState): void {
  const g = s.saga!;
  if (g.chapter < 8 || g.done) return;
  if (!g.marks.muster && s.tick >= CALLED && (s.tick >= CALLED_LAST || !atTheDoor(s))) { g.marks.muster = 1; tell(s, 'A rider from Lathom. Lord Stanley calls out his friends, and wants to know who is coming from Eskdale.'); }
  if (g.marks.muster === 3 && !g.ending && s.tick >= THE_DAY) nobodyThere(s, 'It has been a quiet month at Dalegarth.');
}
const atTheDoor = (s: GameState): boolean => !!s.war && (s.war.bands.some(b => b.against === 0 && b.stage !== 'home') || s.war.sieges.some(x => x.against === 0));

const THOUGHT: Record<EndingKey, number> = { honour: 85, thanks: 70, late: 50, home: 35, pardon: 20, attainted: 0 };
/** It is known what the king thinks: fines, forfeits and grants, through the books. Called at the valley's look on the day (realm.ts), with the realm a draft. */
export function reckoning(s: GameState): void {
  const g = s.saga;
  const e = g?.ending && { ...g.ending };
  if (!g || !e || s.tick !== KNOWN || g.marks.known) return;
  g.ending = e;
  g.marks.known = 1;
  const l = manorsOf(s);
  const name = kingName(e.king);
  const crown = lordOf(s, 'crown')!;
  crown.favour = THOUGHT[e.key];
  crown.deeds = [{ year: 1485, text: e.key === 'home' ? 'You were not seen to strike a blow at Bosworth' : 'What you did at Bosworth', by: 0 }];
  // There is no Gloucester at Penrith any more, and nobody in his place to pay a fee or take one.
  if (e.king === 'henry') { const x = lordOf(s, 'gloucester')!; x.favour = 45; x.deeds = []; }
  if (GIVEN[e.key] > 0) {
    const word = g.marks[e.king === 'henry' ? 'word:henry' : 'word:richard'] && (e.key !== 'late' || e.struck) ? KEPT_WORD : 0;
    e.pence = GIVEN[e.key] + word;
    pay(s, 'received', e.pence);
    if (e.key === 'honour') {
      const r = s.realm!;
      const x = l.manors.filter(q => (r.owner[q.id] === FREEHOLD || r.owner[q.id] === WASTE) && landOpen(s, q.id) && borders(l, s.holds!, q.id)).sort((p, q) => q.worth - p.worth || p.id - q.id)[0];
      if (x) { r.walling = r.walling.filter(w => w.manor !== x.id); passTo(s, x.id, 0); e.land = [x.id]; }
    }
    tell(s, `${name} sends you ${money(e.pence)}${e.land.length ? `, and a grant of ${l.manors[e.land[0]].name}` : ''}.`, 'good');
  } else if (e.key === 'pardon') {
    const fine = -GIVEN.pardon;
    const paid = Math.min(s.silver, fine);
    pay(s, 'law', paid);
    e.pence = 0 - paid;
    tell(s, `The king’s pardon to the northern counties covers you. To have it in writing is ${money(fine)}${paid === fine ? ', and it is paid.' : `. You had ${paid ? money(paid) : 'nothing'}, and are covered all the same.`}`, 'bad');
  } else if (e.key === 'attainted') {
    const x = forfeits(s);
    e.pence = 0 - x.pence;
    e.land = x.land;
    tell(s, `You are excepted from the pardon, by name. ${e.pence ? `The king’s men have had ${money(-e.pence)} out of the strongbox.` : 'The king’s men have opened the strongbox, and shut it again.'}${e.land.length ? ` ${e.land.length === 1 ? 'One manor is' : `${e.land.length} manors are`} in the king’s hand, where nobody was living to object.` : ''}`, 'bad');
  }
}

/** What the king has of a house that is in his bad books by name: the strongbox, and whatever land it is easy to have. On a draft, with the realm one too. */
export function forfeits(s: GameState): { pence: number; land: number[] } {
  const l = manorsOf(s);
  const pence = s.silver;
  pay(s, 'law', pence);
  // Nobody can be found to turn out whoever lives on the land. What nobody lives or works on is easier.
  const used = new Set([...s.buildings, ...s.flags].map(b => l.of[b.node]));
  for (const r of s.roads) for (const n of r.path) used.add(l.of[n]);
  for (const x of s.saplings) used.add(l.of[x[0]]);
  const land = s.holds!.filter(id => !used.has(id) && l.manors[id].seat < 0 && !s.realm!.leases.some(q => q.manor === id) && !s.realm!.suits.some(q => q.manor === id));
  for (const id of land) s.realm!.owner[id] = FREEHOLD;
  s.holds = s.holds!.filter(id => !land.includes(id));
  return { pence, land };
}

/** Written against whoever is king: {king}, {fell} for the other, and {dead} for what became of him. `endingText` fills them in. */
export const ENDINGS: Record<EndingKey, { name: string; text: string }> = {
  honour: {
    name: 'Honour of Dalegarth',
    text: 'You waited until it could be lost, and then you did not wait. Your men went in when {king} most wanted somebody, and he is a man who can count.\n\nThere will be silver for it, and thanks under his own hand. In Eskdale they are more struck by how many are coming home.',
  },
  thanks: {
    name: 'The King’s Thanks',
    text: 'You were for {king}, and you were seen to be. He will say so, in a short letter with a purse in it.\n\nIt might have been a longer letter. But he has a great many to write, and you have a dale to get back to.',
  },
  late: {
    name: 'Counted Among the Friends',
    text: 'By the time your men had struck a blow for {king}, if they struck one, it was no longer wanted. You have been thanked with the others, in a list.\n\nIt was a long list. There were not nearly so many of them in the morning.',
  },
  home: {
    name: 'Home for the Harvest',
    text: 'Two kings went into it and one came out. Nobody can say that Dalegarth struck a blow for either of them, and before long somebody will try.\n\n{king} has not written. The corn is standing, and there are people to cut it. Nobody in Eskdale seems to feel that anything was missed.',
  },
  pardon: {
    name: 'Fined and Pardoned',
    text: 'You were for {fell}, and {fell} {dead}. {king} means to have the north quiet, with the Scots where they are, and there is a pardon coming for whole counties at a time.\n\nYou were not much seen, or somebody has said that you were not. You will be one of a great many. It costs something to have it in writing, and it has a very large seal.',
  },
  attainted: {
    name: 'Excepted from the Pardon',
    text: 'You were for {fell}, in the thick of it, and there were people there who know your name. {king} will pardon the northern counties, all but a few men, and he has a list of the few.\n\nWhat becomes of them is for a parliament, and there is not one yet. The land is where it was, with your people on it. It is a long way from Westminster.',
  },
};
/** The same, for a house the king's watch came at, which never said whose it was. */
const SET_UPON = 'Two kings went into it and one came out. The king had sent a watch against your end of the line, and it came at your men, who had declared for nobody. They stood, and gave back what they were given. That is not the same as choosing, and you did not choose.\n\n{king} has not written. The corn is standing, and there are people to cut it. Whoever asks will be told that Dalegarth was attacked and objected.';
const NOBODY = 'Two kings went into it and one came out. Nobody of yours was there to see it. You had told Lathom that there was a harvest to think of, and it was true.\n\n{king} has not written, and neither has Lord Stanley. The corn is standing, and there is everybody to cut it.';
export const kingName = (k: Ending['king']): string => (k === 'henry' ? 'King Henry' : 'King Richard');
/** The ending as it is told: the text against whoever is king, and then the count of the men. */
export function endingText(s: GameState): string {
  const e = s.saga?.ending;
  if (!e) return '';
  const went = e.companies.reduce((n, c) => n + c.went, 0);
  const text = !went ? NOBODY : e.key === 'home' && e.tried ? SET_UPON : ENDINGS[e.key].text;
  return `${text.replace(/\{king\}/g, kingName(e.king)).replace(/\{fell\}/g, e.king === 'henry' ? 'Richard' : 'Henry Tudor').replace(/\{dead\}/g, e.fled ? 'has got away to the west without you' : 'is dead')}${went ? `\n\n${sums(went, e)}` : ''}`;
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
function sums(went: number, e: Ending): string {
  const home = menIn(e.companies);
  return [
    `${went} set out.`, e.strayed ? `${cap(words(e.strayed))} went home from the road.` : '', e.dead ? `${cap(words(e.dead))} ${e.dead === 1 ? 'is' : 'are'} buried there.` : 'Nobody was killed.', home ? `${cap(words(home))} left the field for home.` : '',
  ].filter(Boolean).join(' ');
}
export const endingOf = (s: GameState): Ending | null => s.saga?.ending ?? null;
export const copyEnding = (e: Ending): Ending => ({ ...e, companies: cloneOwn(e.companies), land: e.land.slice() });
export { copyField, copyHomeward, cloneOwn };
export type { FieldId };
export { MARCH_DAYS, CALLED, CALLED_LAST, OUT, STAGE, THE_DAY, HOME, KNOWN, dayOf, MILES, PACES, WET, HALF_BREAD, NO_BREAD, EATS, PACK, READY_MILES, WAYPOINTS, SMALL, SMALL_BRINGS, GIVEN, KEPT_WORD } from './roadrules';
export type { SmallField } from './roadrules';
