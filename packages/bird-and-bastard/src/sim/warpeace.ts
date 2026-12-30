/** What lies between houses: wrongs done and how they are remembered, the price of peace, Percy's word, and where trouble comes from. */
import { homesIn } from './growth';
import { manorsOf } from './land';
import { inStore } from './logistics';
import { pay } from './manor';
import { money } from './money';
import { The, deed, the } from './realm';
import { foodInStore } from './tick';
import { FOOD, SEASON, YEAR, seasonOf, yearOf } from './rules';
import { mostMen, underArms } from './warmen';
import { callOff, die, passBySword, prizes, report, sendBand, sendRiders, type Turn } from './warfare';
import { pickMen } from './warmind';
import { wing } from './wings';
import { callUp } from './warmen';
import { doorAt, wayFor } from './warroad';
import { kept, raidIsYours, unrest } from './chapters';
import { BIGGEST, FAVOUR, FEUD_FAVOUR, GRUDGE, HEAT, NEVER_BURNT, ONE_IN, PRICE_BURNT, PRICE_DEAD, PRICE_LIFTED, RAID_HEAT, SIEGE_HEAT, STANDING, STRONG, TORCHES, TROUBLE, TRUCE, WAR_FROM, WAR_TIER, count, isTower } from './warrules';
import type { BandAim, Feud, GameState, Side, Tally } from './types';

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
export type Wrong = 'lift' | 'burn' | 'dead' | 'siege' | 'taken';
export const none = (): Tally => ({ dead: 0, burnt: 0, lifted: 0 });
export const WRONG: Record<Wrong, { you: (p: string) => string; they: (p: string) => string }> = {
  lift: { you: p => `You lifted their stock at ${p}`, they: p => `They lifted your stock at ${p}` },
  burn: { you: p => `You burnt them out at ${p}`, they: p => `They burnt you out at ${p}` },
  dead: { you: p => `You killed their people at ${p}`, they: p => `They killed your people at ${p}` },
  siege: { you: p => `You sat down round their tower at ${p}`, they: p => `They sat down round your tower at ${p}` },
  taken: { you: p => `You took ${p} from them`, they: p => `They took ${p} from you` },
};

/** A wrong done by one house to another. `driven` is what was taken away from a place before it was burnt. Only what touches yours is remembered: riders have no house to be at feud with. */
export function wrong(t: Turn, by: Side, to: Side, what: Wrong, n: number, place: string, driven = 0, more = false): void {
  if (t.s.rivals) { wing('rivals').wrongDone(t, by, to, what, n, place, driven, more); return; }
  const { s, w } = t;
  const house = by === 0 ? to : to === 0 ? by : -1;
  if (house < 1) return;
  let f = w.feuds.find(x => x.house === house);
  if (!f) {
    f = { house, cause: `${by === 0 ? WRONG[what].you(place) : WRONG[what].they(place)} in ${yearOf(s.tick)}`, since: s.tick, heat: 0, done: none(), had: none(), truce: 0, judged: 0 };
    w.feuds.push(f);
    report(s, -1, `There is a feud between you and ${the(s, house)}.`, 'bad');
  }
  const tally = by === 0 ? f.done : f.had;
  if (what === 'dead') tally.dead += n;
  if (what === 'burn') { tally.burnt += n; tally.lifted += driven; }
  if (what === 'lift') tally.lifted += n;
  // What is lifted at the second door and the third is the same wrong as at the first, and only the tally is longer.
  if (more) return;
  f.heat = clamp(f.heat + HEAT[what] * (what === 'dead' ? Math.min(n, 4) : 1));
  if (by !== 0) return;
  const r = s.realm!;
  if (what === 'burn') w.grudge[house] = Math.max(10, w.grudge[house] - GRUDGE);
  deed(s, house, FAVOUR[what] * (what === 'dead' ? Math.min(n, 5) : 1), `${WRONG[what].you(place)}`);
  r.standing = clamp(r.standing + STANDING[what] * (what === 'dead' ? Math.min(n, 5) : 1));
}

// ---------------------------------------------------------------------------------------------
// Ways out.

export const priceOfTally = (t: Tally): number => t.dead * PRICE_DEAD + t.burnt * PRICE_BURNT + t.lifted * PRICE_LIFTED;
/** What you owe them, in pence, or they you when it is below nought. */
export const owedTo = (f: Feud): number => priceOfTally(f.done) - priceOfTally(f.had);
/** Percy leans toward whoever stands well with him, by a shilling a point. */
export const percyAward = (s: GameState, f: Feud): number => owedTo(f) - (s.realm!.standing - 50) * 12;
/** A handshake: nothing is owed on either side, and no blow is struck for five years. */
export function shake(s: GameState, f: Feud, warmth: number, text: string): void {
  f.done = none();
  f.had = none();
  f.heat = Math.min(f.heat, 10);
  f.truce = s.tick + TRUCE;
  f.judged = 0;
  deed(s, f.house, warmth, text);
  callOff(s, f.house);
}
/** Silver between two houses, as much as there is. */
export function settleUp(t: Turn, house: number, pence: number): number {
  const you = pence > 0;
  const from = t.dale(you ? 0 : house);
  const n = Math.min(Math.abs(pence), from.silver);
  pay(from, 'war', n);
  pay(t.dale(you ? house : 0), 'received', n);
  return n;
}
/** The next quarter day but one. */
export const judgedAt = (tick: number): number => (Math.floor(tick / SEASON) + 2) * SEASON;

export function judge(t: Turn, f: Feud): void {
  const { s, w } = t;
  const award = percyAward(s, f);
  const name = the(s, f.house);
  const paid = settleUp(t, f.house, award);
  const short = Math.abs(award) - paid;
  shake(s, f, 5, 'Percy judged between you');
  report(s, -1, `Percy has given his word between you and ${name}: ${award > 0 ? `you pay ${money(paid)}` : award < 0 ? `they pay you ${money(paid)}` : 'neither owes the other'}${short > 0 ? `, which is all ${award > 0 ? 'there was' : 'they had'}` : ''}. There is to be peace until ${yearOf(f.truce)}.`, award > 0 ? 'plain' : 'good');
  if (award > 0 && short > 0) s.realm!.standing = clamp(s.realm!.standing - 5);
  for (const x of w.taken.filter(q => (q.by === 0 && q.from === f.house) || (q.from === 0 && q.by === f.house))) orderBack(t, x, 60);
}
/** Percy orders a manor given back, or lets it lie: likelier against whoever he likes less. */
function orderBack(t: Turn, x: { manor: number; by: Side; from: Side; at: number }, base: number): void {
  const { s, w } = t;
  const lean = Math.floor((s.realm!.standing - 50) / 2);
  if (s.realm!.owner[x.manor] !== x.by) { w.taken = w.taken.filter(q => q !== x); return; }
  if (die(w, 100) >= clamp(base + (x.by === 0 ? -lean : lean), 5, 95)) return;
  w.taken = w.taken.filter(q => q !== x);
  passBySword(t, x.manor, x.from, x.by);
  const name = manorsOf(s).manors[x.manor].name;
  if (x.by === 0) { report(s, manorsOf(s).manors[x.manor].at, `Percy will not have land taken by the sword. ${name} goes back to ${the(s, x.from)}.`, 'bad'); s.realm!.standing = clamp(s.realm!.standing + 5); }
  else if (x.from === 0) report(s, manorsOf(s).manors[x.manor].at, `Percy has ordered ${the(s, x.by)} to give back ${name}. It is yours again.`, 'good');
}

// ---------------------------------------------------------------------------------------------
// The court's looks.

export function peaceTurn(t: Turn): void {
  if (t.s.rivals) { wing('rivals').rivalsPeace(t); return; }
  const { s, w } = t;
  if (s.tick % SEASON === 0) quarter(t);
  if (s.tick >= WAR_FROM && s.tick % TROUBLE === 150) trouble(t);
  w.feuds = w.feuds.filter(f => {
    const h = s.realm!.houses[f.house - 1];
    if (!h.failed && (f.heat > 0 || f.truce > s.tick || f.judged > 0)) return true;
    if (!h.failed) report(s, -1, `The feud with ${the(s, f.house)} has burnt itself out. Nobody speaks of it now.`, 'good');
    return false;
  });
}

function quarter(t: Turn): void {
  const { s, w } = t;
  const r = s.realm!;
  const season = seasonOf(s.tick);
  for (const f of w.feuds) {
    // Six in a year.
    f.heat = Math.max(0, f.heat - 1 - (season % 2));
    if (f.judged && f.judged <= s.tick) judge(t, f);
    const h = r.houses[f.house - 1];
    // Monks take up no arms. They have the law, and a bell, a book and a candle.
    if (h.key === 'furness' && !h.failed && f.heat >= RAID_HEAT && f.truce <= s.tick && owedTo(f) > 0) {
      r.standing = clamp(r.standing - 10);
      f.heat = Math.max(0, f.heat - 15);
      report(s, -1, 'The abbey has put your house out of the Church, by bell, book and candle. Percy has heard of it.', 'bad');
    }
  }
  for (const x of w.taken.slice()) { if (s.tick - x.at > YEAR) w.taken = w.taken.filter(q => q !== x); else if (s.tick > x.at) orderBack(t, x, 12); }
  if (season === 0) w.grudge = w.grudge.map(n => Math.min(100, n + 1));
  if (s.tick >= WAR_FROM) r.houses.forEach((h, k) => {
    if (h.failed || h.wed || h.favour >= FEUD_FAVOUR || w.feuds.some(f => f.house === k + 1)) return;
    w.feuds.push({ house: k + 1, cause: 'They think too ill of you to let it lie', since: s.tick, heat: RAID_HEAT, done: none(), had: none(), truce: 0, judged: 0 });
    report(s, -1, `${The(s, k + 1)} will not let things lie between you any longer. There is a feud.`, 'bad');
  });
}

/** From the end of harvest to the end of winter, so that there is time to sit. */
const siegeTime = (tick: number): boolean => seasonOf(tick) === 3 || (seasonOf(tick) === 2 && tick % SEASON > 300);
/** Whether a house would ride out at all: laymen of a township or better, with nobody of theirs abroad already. */
const rides = (t: Turn, i: Side): boolean => {
  const h = t.s.realm!.houses[i - 1];
  return h.key !== 'furness' && !h.failed && h.dale.tier >= WAR_TIER && !h.dale.guard!.shut && underArms(h.dale) === 0;
};
/** What a house has worth the taking, against what guards it. */
const richness = (d: GameState): number => d.silver + (FOOD.reduce((n, g) => n + inStore(d, g), 0) + inStore(d, 'cloth') * 3 + inStore(d, 'iron') * 3) * 20 - count(mostMen(d)) * 60 - d.buildings.filter(isTower).length * 400;

/** Now and then somebody sets out against somebody. */
function trouble(t: Turn): void {
  const { s, w } = t;
  const r = s.realm!;
  // The year Otterburn was fought, the riders came down on whoever was richest and worst guarded.
  if (yearOf(s.tick) === 1388 && s.tick % YEAR === 2 * SEASON + 150) {
    const to = raidIsYours(s) && !w.bands.some(b => b.against === 0) ? 0 : [0, 1, 2, 3].filter(i => t.peek(i).status === 'active' && t.peek(i).tier >= WAR_TIER && !w.bands.some(b => b.against === i)).sort((p, q) => richness(t.peek(q)) - richness(t.peek(p)) || p - q)[0];
    if (to !== undefined) { riders(t, to, to === 0 ? kept(s, 150) : 150); return; }
  }
  const feuds = w.feuds.filter(f => f.truce <= s.tick && !r.houses[f.house - 1].wed && f.heat >= RAID_HEAT);
  const hottest = Math.max(0, ...feuds.map(f => f.heat));
  const quiet = !w.bands.some(b => b.against === 0) && !w.sieges.some(x => x.against === 0);
  // A feud as hot as this does not wait for chance: when their corn is in, one winter in two or so, they come to stay.
  const worst = feuds.find(f => f.heat === hottest);
  if (quiet && worst && hottest >= SIEGE_HEAT && siegeTime(s.tick) && s.buildings.some(isTower) && rides(t, worst.house) && die(w, 6) === 0 && sally(t, worst.house, 0, hottest)) return;
  if (quiet && s.tier >= WAR_TIER && die(w, ONE_IN[s.setup.difficulty] * 100) < Math.floor(((100 + hottest) * unrest(s)) / 100)) {
    const from: [Side, number][] = [[-3, s.harvest === 3 ? 60 : 30]];
    r.houses.forEach((h, k) => {
      const f = feuds.find(x => x.house === k + 1);
      if (h.wed || !rides(t, k + 1) || w.feuds.some(x => x.house === k + 1 && x.truce > s.tick)) return;
      const n = (f ? f.heat : 0) + Math.max(0, 35 - h.favour);
      if (n) from.push([k + 1, n]);
    });
    let k = die(w, from.reduce((n, x) => n + x[1], 0));
    const [who] = from.find(x => (k -= x[1]) < 0)!;
    if (who < 0 || !sally(t, who, 0, feuds.find(f => f.house === who)?.heat ?? 0)) riders(t, 0, kept(s, STRONG[s.setup.difficulty]));
    return;
  }
  // The neighbours have quarrels of their own, and are robbed like anybody else.
  if (die(w, 90) === 0) {
    const to = 1 + die(w, 3);
    const by = die(w, 2) ? -3 : 1 + die(w, 3);
    const h = r.houses[to - 1];
    if (by === to || h.failed || h.dale.tier < WAR_TIER || w.bands.some(b => b.against === to)) return;
    if (by < 0) riders(t, to, STRONG.gentle); else if (rides(t, by)) sally(t, by, to, 0);
  }
}
/** Never more than a dale of its size could answer, had it prepared. */
export const raidSize = (d: GameState, by: number): number => Math.min(BIGGEST, Math.max(4, Math.floor(((4 + Math.floor(homesIn(d) / 5)) * by) / 100)));

export function riders(t: Turn, to: Side, by: number): void {
  const d = t.peek(to);
  const n = raidSize(d, by);
  // They pick what is worth the taking, and some of them fire the thatch behind them.
  const torches = die(t.w, 100) < TORCHES;
  const best = prizes(d, 'lift', n).filter(p => !torches || !NEVER_BURNT.includes(p.b.kind));
  const x = best[die(t.w, Math.min(3, best.length || 1))];
  if (x) sendRiders(t, to, x.b, n, torches ? 'burn' : 'lift');
}
/** A house calls men and sets out. False when it has not the men, the arms or the way. */
function sally(t: Turn, by: Side, to: Side, heat: number): boolean {
  const { s, w } = t;
  const d = t.peek(to);
  const from = t.peek(by);
  const towers = prizes(d, 'siege', 0);
  const aim: BandAim = to === 0 && heat >= SIEGE_HEAT && siegeTime(s.tick) && foodInStore(from) > homesIn(from) && towers.length && !w.sieges.length ? 'siege' : heat >= 40 && die(w, 100) < 35 ? 'burn' : 'lift';
  const n = raidSize(d, to === 0 ? STRONG[s.setup.difficulty] : STRONG.gentle) + (aim === 'siege' ? 4 : 0);
  // No more than a quarter of what the house has, whatever the quarrel.
  const men = pickMen(from, Math.min(n, Math.floor(from.buildings.reduce((k, b) => k + b.adults, 0) / 4)));
  if (count(men) < 4) return false;
  const best = aim === 'siege' ? towers.sort((p, q) => Number(manorsOf(s).manors[manorsOf(s).of[p.b.node]].seat >= 0) - Number(manorsOf(s).manors[manorsOf(s).of[q.b.node]].seat >= 0) || p.b.id - q.b.id) : prizes(d, aim, men);
  const x = best[aim === 'siege' ? 0 : die(w, Math.min(3, best.length || 1))];
  if (!x || !wayFor(s, doorAt(s, from.buildings[0]), doorAt(s, x.b), 'foot')) return false;
  callUp(t.dale(by), men, null);
  sendBand(t, by, to, aim, men, x.b.id);
  return true;
}
