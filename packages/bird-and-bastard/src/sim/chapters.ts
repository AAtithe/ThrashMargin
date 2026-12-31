/**
 * The chapters (dalegarth-design.md §5 and "D8 as it is to be built"): when each is played, what it asks, what is put to the
 * head of the house in it, and what it opens. Nothing here acts in a dale without `saga`, but for the dates on which things
 * open to the neighbours, who live on the same ground by the same calendar. The words are in chaptertext.ts.
 */
import { homesIn } from './growth';
import { FREEHOLD, manorsOf, tidal, type Manor } from './land';
import { inStore } from './logistics';
import { billsAhead, meanHeart, pay, priceOf as goodPrice } from './manor';
import { money } from './money';
import { comeHome } from './company';
import { cloneOwn, copyEnding, copyHomeward } from './abroad';
import { wing } from './wings';
import { LORDS, lordName, lordOf, lordsYear, newLords, pleased } from './lords';
import type { Put } from './questions';
import { PAGES } from './chaptertext';
import { deed, draftRealm, priceOf } from './realm';
import { DIFFICULTY, FIRST_YEAR, HAVENS_MOST, HAVEN_LOADS, HAVEN_PRICE, SEASON, YEAR, yearOf } from './rules';
import { seedFromString } from './rng';
import { draft, foodInStore, tell } from './tick';
import { canCall, underArms } from './warmen';
import { MEN_A_LOAD, WAR_TIER, newGuard, newWar } from './warrules';
import { INDENTURE } from './warrules';
import { PIEL, STORY, copyCoda } from './pielbase';
import type { Objective } from './objectives';
import type { Difficulty, GameAction, GameState, Kind, Policy, Result, Saga } from './types';

export interface Choice {
  id: string;
  label: string;
  /** What it does, with its figures. Nothing an answer does is hidden from whoever gives it, but where the text says so. */
  does: string;
}
export interface Question {
  title: string;
  text: string;
  choices: readonly Choice[];
}
export interface Chapter {
  no: number;
  title: string;
  /** The year it opens, on Lady Day but for the ninth, and the year it closes. */
  from: number;
  to: number;
  /** The quarter days it opens and closes on: Lady Day, but that the eighth closes at Michaelmas and the ninth opens there, and closes at Christmas. */
  begins: 'Lady Day' | 'Michaelmas';
  closes: 'Lady Day' | 'Michaelmas' | 'Christmas';
  /** The page a chapter opens with: where the family stands and what the trouble is. Paragraphs are split by a blank line. */
  opening: string;
  /** What it opens, in a line each. */
  opens: readonly string[];
  /** The last aim, on which it is judged, without its figure. `aimText` has the figure. */
  aim: string;
  /** What is recorded, what is disputed and what is invented. */
  note: string;
}

const DATES: readonly [string, number, number][] = [
  ['The Heiress', 1345, 1351], ['Empty Tofts', 1362, 1370], ['Ponsonby', 1386, 1394], ['The Sea Gate', 1415, 1423], ['Dalegarth', 1452, 1460], ['The King on the Fell', 1461, 1467], ['Gloucester’s North', 1478, 1484], ['Bosworth', 1484, 1485],
];
/** The words of the ninth come with its rules (pielwing.ts), and are asked for only in it. */
const CODA: Chapter = { no: PIEL, title: 'Piel', from: 1485, to: 1487, begins: 'Michaelmas', closes: 'Christmas', get opening() { return wing('piel').PAGE.opening; }, get opens() { return wing('piel').PAGE.opens; }, get aim() { return wing('piel').PAGE.aim; }, get note() { return wing('piel').PAGE.note; } };
export const CHAPTERS: readonly Chapter[] = [...DATES.map(([title, from, to], i): Chapter => ({ no: i + 1, title, from, to, begins: 'Lady Day', closes: i === 7 ? 'Michaelmas' : 'Lady Day', opening: PAGES[i].opening, opens: PAGES[i].opens, aim: PAGES[i].aim, note: PAGES[i].note })), CODA];
export const tickOf = (year: number) => (year - FIRST_YEAR) * YEAR;
const QUARTER = { 'Lady Day': 0, Michaelmas: 2 * SEASON, Christmas: 3 * SEASON };
/** The ticks a chapter opens and closes on, and how the day is named. */
export const startOf = (c: Chapter): number => tickOf(c.from) + QUARTER[c.begins];
export const endOf = (c: Chapter): number => tickOf(c.to) + QUARTER[c.closes];
export const closesAt = (c: Chapter): string => `${c.closes}, ${c.to}`;
/** The next chapter begins on the day this one closes: no years between, and nothing to choose. */
export const straightOn = (s: GameState): boolean => !!s.saga && s.saga.chapter < STORY && CHAPTERS[s.saga.chapter]?.from === CHAPTERS[s.saga.chapter - 1].to;
export const chapterOf = (s: GameState): Chapter | null => (s.saga ? CHAPTERS[s.saga.chapter - 1] : null);
/** The chapter a day of the story belongs to: for the neighbours, who have no saga of their own. */
const chapterAt = (tick: number): number => { let n = 1; for (const [i, d] of DATES.entries()) if (tick >= tickOf(d[1])) n = i + 1; return n; };

/** The page a chapter opens with, as it is true of this valley: what it says of a house whose people are gone is left out or put otherwise. */
export function openingOf(s: GameState): string {
  const c = chapterOf(s);
  if (!c) return '';
  if (c.no === PIEL) return wing('piel').openingFor(s);
  const p = PAGES[c.no - 1];
  const gone = s.realm?.houses.map(h => h.failed) ?? [];
  return p.without.reduce((t, [house, say, instead]) => (gone[house - 1] ? t.replace(say, instead) : t), p.opening).replace(/ {2,}/g, ' ').trim();
}
/** What may be put first in the years between. What each does is in between.ts. */
export const POLICY_IDS: readonly Policy[] = ['plant', 'save', 'arm'];
export const newSaga = (): Saga => ({ chapter: 1, ask: null, answers: [], marks: {}, past: [], tale: null, lords: null, done: false });
export const copySaga = (g: Saga): Saga => ({
  ...g, ...(g.host ? { host: cloneOwn(g.host) } : {}), ...(g.fields ? { fields: g.fields.map(f => ({ ...f })) } : {}), ...(g.homeward ? { homeward: copyHomeward(g.homeward) } : {}), ...(g.ending ? { ending: copyEnding(g.ending) } : {}), ...(g.coda ? { coda: copyCoda(g.coda) } : {}), answers: g.answers.slice(), marks: { ...g.marks }, past: g.past.slice(), lords: g.lords && g.lords.map(l => ({ ...l, deeds: l.deeds.slice() })),
});
const mark = (s: GameState, k: string): number => s.saga?.marks[k] ?? 0;

// ---------------------------------------------------------------------------------------------
// What is open, and from when.

const FROM: Partial<Record<GameAction['type'], number>> = {
  RAISE: 2, TRACK: 2, CROP: 2, MAKE: 2,
  WALL: 3, BUY: 3, LEVY: 3, STAND_DOWN: 3, POST: 3, POSTURE: 3, SHUT: 3, RAID: 3, CHASE: 3, RELIEVE: 3, RECALL: 3, SETTLE: 3, ARBITRATE: 3,
  LEASE: 5, QUIT: 5, SUE: 5, COUNSEL: 5, DROP: 5, MARRY: 5, RETAIN: 7,
};
const comes = (no: number): string => `That comes in ${CHAPTERS[no - 1].from}, with the chapter called ${CHAPTERS[no - 1].title}.`;
/** Why an order is before its time in the story, or null. */
export function tooSoon(s: GameState, a: GameAction): string | null {
  if (!s.saga) return null;
  // Percy comes to these parts by marriage about 1386, and is nobody's lord here before that.
  const no = a.type === 'GIFT' && a.house < 0 ? (a.house < -1 ? 6 : 3) : FROM[a.type] ?? 1;
  return s.saga.chapter < no ? comes(no) : null;
}
const LATER: Partial<Record<Kind, number>> = { pele: 3, watch: 3, butts: 3, quay: 4 };
/** The same of a building. It holds for the neighbours as it does for you, but that they have grown from the first day. */
export function kindSoon(s: GameState, k: Kind, tiered: boolean): string | null {
  if (!s.saga && s.setup.size !== 'lakes') return null;
  const no = LATER[k] ?? (tiered && s.saga ? 2 : 1);
  return (s.saga ? s.saga.chapter : chapterAt(s.tick)) < no ? comes(no) : null;
}
/** The chapter in which a manor of the Western Lakes can first be gained, walled or built on by anybody who does not begin with it. */
export const landOpen = (s: GameState, manor: number): boolean => !s.saga || s.saga.chapter >= (manorsOf(s).manors[manor]?.opens ?? 1);
/** Why nobody can have a manor yet, or null. */
export const landSoon = (s: GameState, manor: number): string | null => (landOpen(s, manor) ? null : `${manorsOf(s).manors[manor].name} is not to be had before ${CHAPTERS[manorsOf(s).manors[manor].opens! - 1].from}.`);
/** Whether land passes between houses by the wall and the purse yet, and whether anybody goes to law. */
export const landMoves = (s: GameState): boolean => !s.saga || s.saga.chapter >= 3;
export const lawSits = (s: GameState): boolean => !s.saga || s.saga.chapter >= 5;

/** Farmed land that opens with the chapter and has nobody left on it: two manors at most, Eskdale Green and Boot in the second. */
export const lyingEmpty = (s: GameState): Manor[] => (s.realm ? manorsOf(s).manors.filter(x => x.opens === s.saga!.chapter && s.realm!.owner[x.id] === FREEHOLD).slice(0, 2) : []);

// ---------------------------------------------------------------------------------------------
// Ponsonby.

/** What Ponsonby costs in all, by difficulty. */
export const PONSONBY: Record<Difficulty, number> = { gentle: 2880, fair: 3000, hard: 3120 };
export const EARNEST = 480;
export const DEARER = 720;
/** The manor kept for you in this chapter, or -1: Ponsonby in the third, and Ravenglass, with the tide at its door, in the fourth. Nobody else may have it, and it need not border your land. */
export const promised = (s: GameState): number => mark(s, 'kept') - 1;
/** What you would pay for a manor kept for you, or -1 for any other. */
export const promisedPrice = (s: GameState, id: number): number => (s.saga?.chapter === 3 && promised(s) === id ? PONSONBY[s.setup.difficulty] - mark(s, 'paid') + mark(s, 'dearer') : -1);
/** What bare Ponsonby fetches from anybody once it has been offered and not bought: never less than was asked for it. 0 for any other land. */
export const askedOnce = (s: GameState, id: number): number => (s.saga && s.saga.chapter > 2 && s.realm!.owner[id] < 0 && manorsOf(s).manors[id].name === 'Ponsonby' ? PONSONBY[s.setup.difficulty] : 0);

// ---------------------------------------------------------------------------------------------
// Aims.

const has = (kind: Kind, level = 1) => (s: GameState): [number, number] => [Number(s.buildings.some(b => b.kind === kind && b.up && b.level >= level)), 1];
const made = (g: 'wool' | 'ale' | 'cloth' | 'iron' | 'arms', n: number) => (s: GameState): [number, number] => [Math.max(0, Math.min(n, s.saga!.marks[`had:${g}`] === undefined ? 0 : s.book[g].made - mark(s, `had:${g}`))), n];
const homes = (n: number) => (s: GameState): [number, number] => [Math.min(n, homesIn(s)), n];
/** Silver taken from the packmen and the boats since the chapter opened. */
const sold = (s: GameState): number => (s.saga!.marks['had:sales'] === undefined ? 0 : Math.max(0, s.purse.sales - mark(s, 'had:sales')));
/** Men who could stand to arms today, those under arms and indentured with them: hands that would answer, as far as there is something to put in them. */
export function inTheField(s: GameState): number {
  const g = s.guard;
  if (!g) return 0;
  const bows = Math.floor((s.buildings.reduce((n, b) => n + (b.kind === 'cottage' ? b.adults : 0), 0) * (10 + g.practice)) / 110);
  return underArms(s) + (g.kept?.men ?? 0) + Math.min(canCall(s), inStore(s, 'arms') * MEN_A_LOAD + Math.min(bows, inStore(s, 'timber') * MEN_A_LOAD));
}
/** The favour of the great, the best first: Percy, Penrith, Lathom and the king. */
const great = (s: GameState): number[] => [s.realm?.standing ?? 0, ...LORDS.map(k => lordOf(s, k)?.favour ?? 0)].sort((p, q) => q - p);

/** Loads of arms the eighth chapter asks for: bills for a company of twenty-four. */
const ARMS_WANTED = 12;
const AIMS: readonly (readonly Objective[])[] = [
  [],
  [
    { id: 'chapel', text: 'Build a chapel', at: has('chapel') },
    { id: 'wool', text: 'Shear 12 loads of wool', at: made('wool', 12) },
    { id: 'heart', text: 'Bring contentment to 60', at: s => [Math.min(60, meanHeart(s)), 60] },
    { id: 'homes', text: 'Bring the dale to 20 households', at: homes(20) },
    { id: 'tier', text: 'Become a township', at: s => [Math.min(1, s.tier), 1] },
  ],
  [
    { id: 'watch', text: 'Build a beacon', at: has('watch') },
    { id: 'pele', text: 'Build a pele tower', at: has('pele') },
    { id: 'church', text: 'Raise the chapel to a church', at: has('chapel', 2) },
    { id: 'homes', text: 'Bring the dale to 38 households', at: homes(38) },
    { id: 'half', text: 'Lay by half the price of Ponsonby, or buy it', at: s => (s.holds?.includes(promised(s)) ? [1, 1] : [Number(promised(s) >= 0 && (mark(s, 'paid') + s.silver) * 2 >= PONSONBY[s.setup.difficulty]), 1]) },
  ],
  [
    { id: 'ale', text: 'Brew 12 loads of ale', at: made('ale', 12) },
    { id: 'market', text: 'Win a charter for a market', at: has('market') },
    { id: 'haven', text: 'Buy Ravenglass, where a quay can stand', at: s => [Number(s.holds?.includes(promised(s)) ?? false), 1] },
    { id: 'homes', text: 'Bring the dale to 60 households', at: homes(60) },
    { id: 'cloth', text: 'Make 6 loads of cloth', at: made('cloth', 6) },
  ],
  [
    { id: 'iron', text: 'Smelt 12 loads of iron', at: made('iron', 12) },
    { id: 'hall', text: 'Raise the hall to stone and slate', at: has('hall', 3) },
    { id: 'kin', text: 'Be joined by marriage with another house', at: s => [Number(!!s.realm?.houses.some(h => h.wed)), 1] },
    { id: 'law', text: 'See a suit at law to its end, whoever brought it', at: s => [Math.min(1, mark(s, 'suits')), 1] },
    { id: 'homes', text: 'Bring the dale to 88 households', at: homes(88) },
  ],
  [
    { id: 'arms', text: 'Hold 8 loads of arms in store', at: s => [Math.min(8, inStore(s, 'arms')), 8] },
    { id: 'bows', text: 'Bring your archers to a practice of 30', at: s => [Math.min(30, s.guard?.practice ?? 0), 30] },
    { id: 'lord', text: 'Stand at 60 with a great lord', at: s => [Math.min(60, great(s)[0]), 60] },
    { id: 'food', text: 'Hold a load of food for every household', at: s => [Math.min(homesIn(s), foodInStore(s)), Math.max(1, homesIn(s))] },
    { id: 'homes', text: 'Bring the dale to 110 households', at: homes(110) },
  ],
  [
    { id: 'kept', text: 'Keep 6 indentured men', at: s => [Math.min(6, s.guard?.kept?.men ?? 0), 6] },
    { id: 'bows', text: 'Bring your archers to a practice of 50', at: s => [Math.min(50, s.guard?.practice ?? 0), 50] },
    { id: 'two', text: 'Stand at 50 with both Gloucester and Lord Stanley', at: s => [Math.min(50, lordOf(s, 'gloucester')?.favour ?? 0, lordOf(s, 'stanley')?.favour ?? 0), 50] },
    { id: 'purse', text: 'Have £10 in the strongbox', at: s => [Math.min(2400, s.silver), 2400] },
    { id: 'homes', text: 'Bring the dale to 135 households', at: homes(135) },
  ],
  [
    { id: 'men', text: 'Have 100 men who would answer a call', at: s => [Math.min(100, s.guard ? canCall(s) : 0), 100] },
    { id: 'arms', text: `Hold ${ARMS_WANTED} loads of arms in store`, at: s => [Math.min(ARMS_WANTED, inStore(s, 'arms')), ARMS_WANTED] },
    { id: 'road', text: 'Hold 40 loads of food in store, for the road', at: s => [Math.min(40, foodInStore(s)), 40] },
    { id: 'ponies', text: 'Have 10 ponies, to ride or to carry', at: s => [Math.min(10, s.ponies), 10] },
  ],
];
/** Of a house that opens with all of that in hand, as the lone start does (eve.ts), more is asked: it has a year and a half to find it in. */
const ALONE_ARMS = 24;
const ALONE: readonly Objective[] = [
  { id: 'men', text: 'Have 198 men who would answer a call', at: s => [Math.min(198, s.guard ? canCall(s) : 0), 198] },
  { id: 'arms', text: `Hold ${ALONE_ARMS} loads of arms in store`, at: s => [Math.min(ALONE_ARMS, inStore(s, 'arms')), ALONE_ARMS] },
  { id: 'road', text: 'Hold 200 loads of food in store, for the road and for home', at: s => [Math.min(200, foodInStore(s)), 200] },
  { id: 'ponies', text: 'Have 45 ponies, to ride or to carry', at: s => [Math.min(45, s.ponies), 45] },
];
/** What an aim wants doing next, for whoever advises (advice.ts): a building, one to be raised, or an order as it stands. Null where it is only time, or trade, or people. */
export function wayTo(s: GameState, aim: string): { build: Kind } | { raise: Kind } | { order: GameAction; label: string; cost: string } | null {
  const no = s.saga?.chapter ?? 1;
  const all = s.setup.difficulty;
  if (no === 2) return aim === 'chapel' ? { build: 'chapel' } : aim === 'wool' && !s.buildings.some(b => b.kind === 'sheepfold') ? { build: 'sheepfold' } : null;
  if (no === 3 && (aim === 'half' || aim === 'last') && promised(s) >= 0) { const p = promisedPrice(s, promised(s)); return { order: { type: 'BUY', manor: promised(s) }, label: `Buy ${nameOfPromised(s)}`, cost: `${money(p)}, of the ${money(PONSONBY[all])} it was offered at.` }; }
  if (no === 3) return aim === 'watch' ? { build: 'watch' } : aim === 'pele' ? { build: 'pele' } : aim === 'church' ? { raise: 'chapel' } : null;
  if (no === 4) return aim === 'market' ? { build: 'market' } : aim === 'haven' && promised(s) >= 0 ? { order: { type: 'BUY', manor: promised(s) }, label: `Buy ${nameOfPromised(s)}`, cost: `${money(priceOf(s, promised(s)))}.` } : null;
  if (no === 5) return aim === 'hall' ? { raise: 'hall' } : null;
  if ((no === 6 || no === 7 || no === PIEL) && aim === 'bows' && !s.buildings.some(b => b.kind === 'butts')) return { build: 'butts' };
  if (no === 8 && aim === 'arms') return { order: { type: 'TRADE', good: 'arms', sell: 60, buy: s.saga?.marks.asks ? ALONE_ARMS : ARMS_WANTED }, label: 'Buy arms of the packmen', cost: `${money(goodPrice(s, 'arms').ask)} a load, for as many as there is silver for.` };
  if (no === 8 && aim === 'ponies' && !s.buildings.some(b => b.kind === 'stable')) return { build: 'stable' };
  if ((no === 6 && (aim === 'lord' || aim === 'last')) || (no === 7 && aim === 'two') || (no === PIEL && aim === 'crown')) return courting(s, aim);
  if (no === 7 && aim === 'kept') { const n = s.guard?.kept?.men ?? 0; return { order: { type: 'RETAIN', men: 6 }, label: 'Seal with 6 men', cost: `${money((6 - n) * INDENTURE)} now, and ${money(6 * INDENTURE)} each Michaelmas.` }; }
  return null;
}
/** Pence for a point of a great man's favour, and the most points a gift can buy (realm.ts, giftBuys). */
const A_POINT = 480;
/**
 * Whom of the great to send silver to, and how much, or null when there is none to spare. The two who like you best are brought up to the figure, the nearer of them last. Percy's
 * good opinion of you wears back to 70 every Michaelmas, so what is over that is bought after the last of them and not before; and what the next two quarter days want is never sent.
 */
function courting(s: GameState, aim: string): ReturnType<typeof wayTo> {
  if (!s.realm || !s.saga?.lords) return null;
  const last = s.tick >= endOf(CHAPTERS[s.saga.chapter - 1]) - 2 * SEASON;
  const all = [{ house: -1, name: 'Percy', favour: s.realm.standing }, ...LORDS.map((k, i) => ({ house: -2 - i, name: lordName(s, k), favour: lordOf(s, k)!.favour }))];
  const want = aim === 'last' ? lastOf(s).want[s.setup.difficulty] + 1 : aim === 'lord' ? 60 : 50;
  const best = aim === 'crown' ? all.filter(x => x.house === -4) : aim === 'two' ? all.filter(x => x.house === -2 || x.house === -3) : all.sort((p, q) => q.favour - p.favour || q.house - p.house).slice(0, aim === 'lord' ? 1 : 2);
  const to = best.filter(x => x.favour < want && (x.house !== -1 || last || x.favour < 70)).sort((p, q) => p.favour - q.favour || q.house - p.house)[0];
  if (!to) return null;
  const most = Math.min(5, to.house === -1 && !last ? 70 - to.favour : 5, want - to.favour, Math.floor((s.silver - billsAhead(s)) / A_POINT));
  if (most < 1) return null;
  const n = most * A_POINT;
  return { order: { type: 'GIFT', house: to.house, good: null, n }, label: `Send ${money(n)} to ${to.name.replace(/^The /, 'the ')}`, cost: `${money(n)}, of the ${money(s.silver)} in the strongbox. He thinks ${to.favour} of you, and it is worth ${most} more.` };
}
/** The aims of the chapter in hand. In the first they are the first chapter's own (objectives.ts). */
export const aimsOf = (s: GameState): readonly Objective[] | null => (s.saga?.chapter === PIEL ? wing('piel').aims(s) : s.saga?.marks.asks && s.saga.chapter === 8 ? ALONE : s.saga && s.saga.chapter > 1 ? AIMS[s.saga.chapter - 1] : null);

/** The last aim: the figure it asks for at each difficulty, the figure as it stands, and how much of it is enough to have held. */
export interface Last {
  want: Record<Difficulty, number>;
  at: (s: GameState) => number;
  held: (n: number, want: number) => boolean;
  text: (want: number, year: number) => string;
  told: (n: number, want: number, s: GameState) => string;
}
const people = (want: Last['want'], least: number): Last => ({
  want, at: homesIn, held: (n, w) => n * 100 >= w * least,
  text: (w, y) => `Have ${w} households on Lady Day, ${y}`,
  told: (n, w) => `There ${n === 1 ? 'was 1 household' : `were ${n} households`}, against the ${w} you set out to have.`,
});
const goals = Object.fromEntries((Object.keys(DIFFICULTY) as Difficulty[]).map(d => [d, DIFFICULTY[d].goal])) as Record<Difficulty, number>;
/** Households the eighth chapter asks for, which are those a house needs to be called thriving in its ending (bosworth.ts). */
export const THRIVES_AT: Last['want'] = { gentle: 110, fair: 145, hard: 160 };
const LAST: readonly Last[] = [
  { ...people(goals, 0), held: n => n >= 5 },
  people({ gentle: 16, fair: 17, hard: 19 }, 60),
  {
    want: PONSONBY, at: s => (s.holds?.includes(promised(s)) ? PONSONBY[s.setup.difficulty] : Math.min(PONSONBY[s.setup.difficulty] - 1, s.silver + mark(s, 'paid'))), held: (n, w) => n * 2 >= w,
    text: (w, y) => `Buy Ponsonby before Lady Day, ${y}, for ${money(w)} in all`,
    told: (n, w) => (n >= w ? `Ponsonby is bought and paid for: ${money(w)}.` : `You had ${money(n)} toward the ${money(w)} that Ponsonby cost, and it was not bought.`),
  },
  {
    want: { gentle: 4080, fair: 4200, hard: 4680 }, at: sold, held: (n, w) => n * 2 >= w,
    text: (w, y) => `Sell ${money(w)} of goods by Lady Day, ${y}`,
    told: (n, w) => `You sold ${money(n)} of goods in eight years, against the ${money(w)} you set out to sell.`,
  },
  {
    // Households, and below nought when the hall is not what it should be.
    want: { gentle: 90, fair: 98, hard: 106 }, at: s => (has('hall', 3)(s)[0] ? homesIn(s) : -homesIn(s)), held: (n, w) => n * 100 >= w * 60 || -n >= w,
    text: (w, y) => `Have the hall in stone and slate, and ${w} households round it, on Lady Day, ${y}`,
    told: (n, w) => `There were ${Math.abs(n)} households, against the ${w} you set out to have, and the hall was ${n > 0 ? '' : 'not '}in stone and slate.`,
  },
  {
    want: { gentle: 70, fair: 72, hard: 74 }, at: s => great(s)[1], held: (n, w) => n >= w - 15,
    text: (w, y) => `Stand at ${w} with two of the great on Lady Day, ${y}: Percy’s people, Warwick, Lord Stanley and the king`,
    told: (n, w) => `The second best of your friends among the great put you at ${n}, against the ${w} you set out for.`,
  },
  {
    want: { gentle: 125, fair: 160, hard: 205 }, at: inTheField, held: (n, w) => n * 2 >= w,
    text: (w, y) => `Be able to put ${w} armed men in the field on Lady Day, ${y}`,
    told: (n, w) => `You could have put ${n} armed ${n === 1 ? 'man' : 'men'} in the field, against the ${w} you set out to have.`,
  },
  {
    // Households, below nought for a house the king has no cause to thank, and nothing for one that is excepted from his pardon.
    want: THRIVES_AT, at: s => { const k = s.saga?.ending?.key; return k === 'attainted' ? 0 : k === 'honour' || k === 'thanks' || k === 'late' ? homesIn(s) : -homesIn(s); }, held: (n, w) => n * 100 >= w * 60 || -n * 100 >= w * 80,
    text: (w, y) => `Be thanked by whoever is king, and have ${w} households, at Michaelmas, ${y}`,
    told: (n, w, s) => (s.saga?.ending?.key === 'attainted' ? 'The king has your name on a list, and it is not a list of his friends. No number of households makes up for that.' : `There were ${Math.abs(n)} households, against the ${w} you set out to have, and the king had ${n > 0 ? '' : 'not '}thanked you.`),
  },
];
const lastOf = (s: GameState, no = s.saga?.chapter ?? 1): Last => (no === PIEL ? wing('piel').LAST : LAST[no - 1]);
/** The lone start asks a figure of its own, by the house it opens with (eve.ts). */
const wantOf = (s: GameState, no = s.saga?.chapter ?? 1): number => (no === PIEL ? wing('piel').wanted(s) : (no === 8 && s.saga!.marks.asks) || lastOf(s, no).want[s.setup.difficulty]);
/** The last aim with its figure, as the list of aims shows it, and how it stands today. */
export const aimText = (s: GameState): string => lastOf(s).text(wantOf(s), chapterOf(s)!.to);
export const lastAim = (s: GameState): [number, number] => { const n = lastOf(s).at(s); return [Math.min(n < 0 ? wantOf(s) - 1 : wantOf(s), Math.abs(n)), wantOf(s)]; };
/** The figure a chapter would be judged on if it closed today. */
export const reached = (s: GameState): number => lastOf(s).at(s);

/** How the chapter would be judged if it closed today. */
export function judge(s: GameState): Result {
  const n = reached(s);
  return n >= wantOf(s) ? 'thriving' : lastOf(s).held(n, wantOf(s)) ? 'held' : 'faded';
}
/** The figure reached against the figure set, of the last chapter that closed, in a sentence. '' before any has. */
export function whyJudged(s: GameState): string {
  const c = s.saga?.past[s.saga.past.length - 1];
  if (!c) return '';
  return lastOf(s, c.chapter).told(c.reached ?? 0, wantOf(s, c.chapter), s);
}

// ---------------------------------------------------------------------------------------------
// Questions.

/** Everything that may be put to him in this chapter and those before it. The ninth has its own. */
const putsOf = (s: GameState): readonly Put[] => (s.saga?.chapter === PIEL ? wing('piel').QUESTIONS : wing('story').QUESTIONS);
/** What is put to the head of the house, as the screen shows it. */
export function questionOf(s: GameState): Question | null {
  const q = s.saga?.ask && putsOf(s).find(x => x.id === s.saga!.ask!.id);
  return q ? { title: q.title(s), text: q.text(s), choices: q.choices(s).map(({ id, label, does }) => ({ id, label, does })) } : null;
}
/** Why an answer cannot be given, or null. There is always one that can. */
export function answerRefusal(s: GameState, ask: string, choice: string): string | null {
  if (!s.saga?.ask) return 'Nothing is asked of you.';
  const q = putsOf(s).find(x => x.id === s.saga!.ask!.id);
  const c = s.saga.ask.id === ask && q ? q.choices(s).find(x => x.id === choice) : undefined;
  if (!c) return 'That is not what is asked.';
  if (c.cost && c.cost > s.silver) return `It would cost ${money(c.cost)}, and the strongbox holds ${money(s.silver)}.`;
  return c.no ?? null;
}
/** An answer that has not been refused, on a draft. */
export function answer(s: GameState, choice: string): void {
  const g = s.saga!;
  const c = putsOf(s).find(x => x.id === g.ask!.id)!.choices(s).find(x => x.id === choice)!;
  g.answers.push([g.ask!.id, choice]);
  g.ask = null;
  if (s.realm) s.realm = draftRealm(s.realm);
  c.act(s);
  if (s.march) wing('field').onTheRoad(s);
}

/** Nobody is at the door, or on the way to it: orders are refused while a question waits, and that is no time for one. */
export const quiet = (s: GameState): boolean => !s.war || (!s.war.bands.some(b => b.against === 0 && b.stage !== 'home') && !s.war.sieges.some(x => x.against === 0));

/**
 * Called for every tick of a dale with chapters, after everything else: events fall due here, and questions are put. It
 * reads of the neighbours only what changes at the court's looks, so that any number of ticks at once is the same as one by one.
 */
export function chapterTick(s: GameState): void {
  const g = s.saga!;
  const c = CHAPTERS[g.chapter - 1];
  // What there was at the first tick of the chapter, whatever was done to the books in the years between.
  if (g.marks['had:sales'] === undefined && g.chapter > 1) { for (const k of ['wool', 'ale', 'cloth', 'iron', 'arms'] as const) g.marks[`had:${k}`] = s.book[k].made; g.marks['had:sales'] = s.purse.sales; }
  if (s.tick % 10 || g.chapter < 2) return;
  if (g.marks.gone && s.tick >= g.marks.back) comeHome(s);
  if (g.homeward) wing('field').comeIn(s);
  if (g.chapter === STORY && !g.done) wing('field').year1485(s);
  if (g.chapter === PIEL && !g.done) wing('piel').pielTick(s);
  if (s.tick === CROWNED && g.lords) crowned(s);
  if (g.chapter === 3 && s.tick === endOf(c) && mark(s, 'paid') && !s.holds?.includes(promised(s))) tell(s, `The rest of the price of ${nameOfPromised(s)} was not found, and the earnest of ${money(mark(s, 'paid'))} is lost.`, 'bad');
  if (s.tick % YEAR === 2 * SEASON) { lordsYear(s); payIndentures(s); }
  if (g.done || g.ask || s.field || g.marks.landing === 1 || s.tick >= endOf(c) - 50 || (s.chapter.stage === 'warned' && s.chapter.choice === null)) return;
  const due = putsOf(s).filter(x => x.chapter === g.chapter && !x.road && !g.marks[`put:${x.id}`] && s.tick >= x.at && (!x.when || x.when(s)));
  // With riders at the door it waits for them to go, but never so long that what it asks about has happened.
  const q = !due.length || quiet(s) ? due[0] : due.find(x => x.by !== undefined && s.tick >= x.by);
  if (!q) return;
  g.marks[`put:${q.id}`] = 1;
  g.ask = { id: q.id, at: s.tick };
}
/** A quarter day in the valley's court, with the realm a draft: what a chapter's answers go on costing between houses. */
export function chapterCourt(s: GameState, michaelmas: boolean): void {
  if (!s.saga) return;
  // A neighbour with more in his box than he can use lives like it: his roof, his chantry and his daughters have a quarter of what is over.
  if (michaelmas) for (const h of s.realm!.houses) if (!h.failed && h.dale.silver > RICH) { h.dale = draft(h.dale); pay(h.dale, 'gifts', Math.floor((h.dale.silver - RICH) / 4)); }
  if (michaelmas && mark(s, 'dues') && !s.realm!.houses[0].failed) {
    const h = s.realm!.houses[0];
    if (s.silver < DUES) { deed(s, 1, -10, 'You did not pay the dues you promised'); tell(s, 'There was no silver for the dues you promised to Muncaster.', 'bad'); return; }
    pay(s, 'land', DUES);
    h.dale = draft(h.dale);
    pay(h.dale, 'received', DUES);
  }
}
export const DUES = 120;
const RICH = 9600;

/** 26 June 1483. Whoever is the king's friend now is Gloucester's, and the other way about. */
const CROWNED = tickOf(1483) + SEASON;
function crowned(s: GameState): void {
  const [duke, king] = [lordOf(s, 'gloucester')!, lordOf(s, 'crown')!];
  pleased(s, 'crown', Math.trunc((duke.favour - king.favour) / 2), 'Gloucester is king', 1483);
  tell(s, 'King Edward is dead, his sons are in the Tower, and Gloucester has taken the crown. Half of what the king thinks of you now is what Gloucester thought.');
}

/** Indentured men have their fee at Michaelmas. As many are kept as there is silver for. */
function payIndentures(s: GameState): void {
  const k = s.guard?.kept;
  if (!k) return;
  const n = Math.min(k.men, Math.floor(s.silver / INDENTURE));
  pay(s, 'war', n * INDENTURE);
  if (n < k.men) tell(s, `There was silver for ${n} of your ${k.men} indentured men. The rest have found another lord.`, 'bad');
  if (n) k.men = n; else delete s.guard!.kept;
}

/** Everything a chapter changes as it opens: settings turned on, land opened, lords met. On a draft, at its first tick. */
export function openChapter(s: GameState, no: number): void {
  const g = s.saga!;
  comeHome(s);
  g.chapter = no;
  g.ask = null;
  g.marks = {};
  const setup = { growth: true, conflict: no > 2, pestilence: no < 3 };
  // The sickness comes back in 1369; after that nobody counts by it any more.
  const chapter = (d: GameState, choice: 'shut' | 'open' | null) => ({ ...d.chapter, stage: 'before' as const, choice, dead: 0, met: [] });
  if (s.year) s.year = { ...s.year, dead: s.year.dead - s.chapter.dead };
  s.setup = { ...s.setup, ...setup };
  s.chapter = { ...chapter(s, null), peak: homesIn(s) };
  if (no > 2 && !s.guard) s.guard = newGuard();
  if (s.realm) {
    s.realm = draftRealm(s.realm);
    for (const h of s.realm.houses) {
      h.dale = { ...h.dale, setup: { ...h.dale.setup, ...setup }, chapter: chapter(h.dale, h.dale.chapter.choice ?? 'open'), guard: no > 2 ? h.dale.guard ?? newGuard() : null };
    }
    if (no > 2 && !s.war) s.war = newWar(seedFromString(`${s.seed}/war`), s.realm.houses.length);
  }
  if ((no === 3 || no === 4) && s.realm) {
    const l = manorsOf(s).manors.filter(x => s.realm!.owner[x.id] < 0);
    const x = l.find(m => m.name === (no === 3 ? 'Ponsonby' : 'Ravenglass'));
    if (x) { g.marks.kept = x.id + 1; s.realm.owner[x.id] = FREEHOLD; }
    // Ponsonby is offered at Michaelmas (questions.ts). The haven is for sale from the first day.
    if (x && no === 4) { s.realm.sale = [...s.realm.sale.filter(q => q.manor !== x.id), { manor: x.id, until: tickOf(CHAPTERS[3].to) + 1 }]; tell(s, `${x.name} is for sale, at ${money(priceOf(s, x.id))}, and has been offered to you first.`); }
  }
  if (no === 6) g.lords = newLords();
  if (no === 7 && g.lords) for (const l of g.lords) if (l.key === 'gloucester') { l.favour = 45; l.deeds = []; }
}
/** Whether the great raid of 1388 comes to your door: in the story it does, once there is anything there to come for. */
export const raidIsYours = (s: GameState): boolean => !!s.saga && s.tier >= WAR_TIER;
/** The strength of riders who come to your door, against what it would have been: two thirds in 1388, where men were hired to keep the fell. */
export const kept = (s: GameState, by: number): number => (mark(s, 'fellwatch') === 1 && yearOf(s.tick) === 1388 ? Math.floor((by * 2) / 3) : by);
/** Whether men of yours lie out on the fell in 1388, and see riders there as a beacon would. */
export const lookouts = (s: GameState): boolean => mark(s, 'fellwatch') === 2 && mark(s, 'gone') > 0;
/**
 * Manors of this house's where boats can lie, once the sea is open, as far as they count. Each brings a share of a quay's trade by packhorse,
 * and a quay brings the rest (manor.ts). It holds for the neighbours as it does for you.
 */
export const havens = (s: GameState): number => (s.setup.size !== 'lakes' || !s.holds || (s.saga ? s.saga.chapter : chapterAt(s.tick)) < 4 ? 0 : Math.min(HAVENS_MOST, tidal(s).filter(id => s.holds!.includes(id)).length));
/** What a manor with the tide in it does for whoever holds it, in a sentence for the screen, or '' for one without. */
export function havenSays(s: GameState, manor: number): string {
  if (!s.saga || !tidal(s).includes(manor)) return '';
  const n = tidal(s).filter(id => s.holds!.includes(id) && id !== manor).length;
  if (s.saga.chapter < 4) return `Boats can lie here. From ${CHAPTERS[3].from} that will be worth something in trade.`;
  if (s.buildings.some(b => b.kind === 'quay' && b.up)) return 'Boats can lie here. Your quay has all the trade by sea there is.';
  if (n >= HAVENS_MOST) return `Boats can lie here, but you have ${n} havens already, and that is as much as can be carried to the boats without a quay.`;
  return `Boats can lie here. Whoever holds it sells and buys ${HAVEN_LOADS} loads more at every visit of the packmen, and is given ${HAVEN_PRICE} in 100 more for his goods. A quay would bring the rest.`;
}
/** Pence a load of wool fetches over its price, while the clothiers' promise holds. */
export const woolOver = (s: GameState): number => (s.tick < tickOf(1370) ? mark(s, 'clothiers') : 0);
/** Who your overlord is, as a sentence names him: Percy, but not in the first two chapters. */
export const overlord = (s: GameState): string => (s.saga && s.saga.chapter < 3 ? 'your overlord' : 'Percy');
/** How much likelier trouble is than it was, in hundredths, for what was said to Lord Egremont. */
export const unrest = (s: GameState): number => (s.saga && s.tick < tickOf(1456) && mark(s, 'unrest')) || 100;
export const nameOfPromised = (s: GameState): string => manorsOf(s).manors[promised(s)]?.name ?? 'Ponsonby';
export const closesOn = (s: GameState): number => chapterOf(s)!.to;

/** The chapter a story has reached, in the words the list of dales uses. */
export const chapterWord = (s: GameState): string | null => {
  const c = chapterOf(s);
  return !c ? null : s.saga!.done ? (c.no === PIEL ? 'All nine chapters' : 'All eight chapters') : `Chapter ${c.no}, ${c.title}`;
};
