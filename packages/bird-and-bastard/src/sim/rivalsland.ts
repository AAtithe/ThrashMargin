/** What is otherwise about land in Rivals: whatever another house holds goes by a bargain, by Percy's court or by the sword, and the court hears any house against any other. */
import { FREEHOLD, manorsOf } from './land';
import { pay } from './manor';
import { COUNSEL_COST, SUIT_COST, SUIT_TERMS, The, borders, dales, open, passTo, the } from './realm';
import { played, people, sayTo } from './rivalsseat';
import { engage, speaksFor } from './rivalsswap';
import { allLeases, allSuits } from './rivalsbargain';
import { die } from './warfare';
import { draftRivals, gainedBy, kinOf, proclaim, raiseStanding, standingWith } from './rivalswar';

import { MAP_DIMS, YEAR, yearOf } from './rules';
import type { GameAction, GameState, Lease, Suit } from './types';

type LandOrder = Extract<GameAction, { type: 'WALL' | 'BUY' | 'LEASE' | 'QUIT' | 'SUE' | 'COUNSEL' | 'DROP' | 'MARRY' | 'GIFT' }>;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** What Rivals refuses beside what any valley does, or null: said to house 0. */
export function matchLandRefusal(s: GameState, a: LandOrder): string | null {
  const r = s.realm!;
  if (a.type === 'MARRY') return 'A marriage is made by a bargain here. Offer them one.';
  if (a.type === 'LEASE') return 'A lease is made by a bargain here. Offer them a rent.';
  if (a.type === 'GIFT') return a.house === -1 ? null : 'Nobody’s favour is to be bought here. Offer them a bargain.';
  const o = Number.isInteger(a.manor) ? r.owner[a.manor] : undefined;
  if (o === undefined) return null;
  if (a.type === 'BUY' && o > 0 && !r.houses[o - 1].failed) return `${The(s, o)} holds it. It can be had by a bargain.`;
  if (a.type === 'BUY' && o === FREEHOLD && demesne(s, a.manor) && !r.sale.some(q => q.manor === a.manor)) return 'It is Percy’s own, and he seldom sells.';
  if (a.type !== 'SUE' || o < 1) return null;
  if (kinOf(s, 0, o)) return `They are your kin until ${yearOf(kinOf(s, 0, o))}, and kin do not go to law.`;
  if (allSuits(s).some(x => x.manor === a.manor)) return 'It is before the courts already.';
  // Whoever has a neighbour on either hand would otherwise be at law with both at once, and the houses at the ends of the valley never.
  if (allSuits(s).some(x => x.against === o)) return `${The(s, o)} is answering another suit, and Percy’s court hears one at a time against any house.`;
  if (s.rivals!.heard[o] > s.tick) return `${The(s, o)} has lately answered a suit, and Percy’s court will hear nobody else against it before ${yearOf(s.rivals!.heard[o])}.`;
  return allLeases(s).some(x => x.manor === a.manor) ? 'It is held on lease, and there is nobody to sue for it until that is out.' : null;
}
/** Land orders that go otherwise here. True when one of them was this. */
export function matchLandOrder(s: GameState, a: LandOrder): boolean {
  s.rivals = draftRivals(s.rivals!);
  const r = s.realm!;
  const name = 'manor' in a ? manorsOf(s).manors[a.manor].name : '';
  if (a.type === 'SUE') {
    const against = r.owner[a.manor];
    r.suits = [...r.suits, { manor: a.manor, by: 0, against, counsel: false, heard: 0, theirs: false }].sort((p, q) => p.manor - q.manor);
    proclaim(s, [0, against], eye => `${The(s, 0, eye)} has gone to law with ${the(s, against, eye)} for ${name}. It will be heard at the next four quarter days.`);
    return true;
  }
  if (a.type === 'DROP') { const x = r.suits.find(q => q.manor === a.manor)!; r.suits = r.suits.filter(q => q !== x); proclaim(s, [0, x.against], eye => `${The(s, 0, eye)} has let the suit for ${name} fall.`); return true; }
  if (a.type === 'QUIT') { endLease(s, r.leases.find(x => x.manor === a.manor)!, eye => `${The(s, 0, eye)} has given up the lease of ${name}.`); return true; }
  if (a.type === 'BUY') { const of = r.owner[a.manor]; for (const p of people(s)) if (p) sayTo(s, p, `${The(s, 0, p)} has bought ${name}${of > 0 ? ' of the estate' : ''}.`); }
  if (a.type === 'WALL') for (const p of people(s)) if (p) sayTo(s, p, `${The(s, 0, p)} is walling in ${name}.`);
  return false;
}

/** The chance in a hundred that whoever sues will win: the title, Percy's opinion of the two, and who has a serjeant to speak for him. */
export function matchOdds(s: GameState, x: Pick<Suit, 'manor' | 'by' | 'against' | 'counsel'> & Partial<Suit>): number {
  const full: Suit = { heard: 0, theirs: false, ...x };
  return clamp(30 + manorsOf(s).manors[x.manor].doubt + Math.floor((standingWith(s, x.by) - standingWith(s, x.against)) / 2) + (speaksFor(full, x.by) ? 15 : 0) - (speaksFor(full, x.against) ? 15 : 0), 5, 90);
}

/** Whoever has answered a suit to its end is left alone by the court so long. */
export const LEFT_ALONE = 2 * YEAR;
function endLease(s: GameState, x: Lease, says: (eye: number) => string): void {
  s.realm!.leases = s.realm!.leases.filter(q => q.manor !== x.manor);
  s.rivals!.leases = s.rivals!.leases.filter(q => q.manor !== x.manor);
  passTo(s, x.manor, x.of);
  proclaim(s, [x.to ?? 0, x.of], says);
}

/** A quarter day in Percy's court: every suit in the valley. */
export function matchHears(s: GameState): void {
  const r = s.realm!;
  const v = s.rivals!;
  const over = (x: Suit) => { r.suits = r.suits.filter(q => q.manor !== x.manor); v.suits = v.suits.filter(q => q.manor !== x.manor); v.heard[x.against] = s.tick + LEFT_ALONE; };
  for (const x of allSuits(s).sort((p, q) => p.manor - q.manor)) {
    const name = manorsOf(s).manors[x.manor].name;
    if (dales(s)[x.by].silver < SUIT_COST) {
      over(x);
      raiseStanding(s, x.by, -3);
      proclaim(s, [x.by, x.against], eye => `${The(s, x.by, eye)} had no silver for the court’s fees, and the suit for ${name} is lost.`);
      continue;
    }
    pay(open(s, x.by), 'law', SUIT_COST);
    for (const i of [x.by, x.against]) if (speaksFor(x, i)) {
      if (dales(s)[i].silver >= COUNSEL_COST) pay(open(s, i), 'law', COUNSEL_COST);
      else { engage(x, i, false); sayTo(s, i, `There was no silver for your serjeant, and he did not speak in the suit for ${name}.`, 'bad'); }
    }
    if (++x.heard < SUIT_TERMS) continue;
    over(x);
    const won = die(s.war!, 100) < matchOdds(s, x);
    if (won) { passTo(s, x.manor, x.by); gainedBy(s, x.by, 'won'); } else { raiseStanding(s, x.by, -3); raiseStanding(s, x.against, 2); }
    proclaim(s, [x.by, x.against], eye => (won ? `The court finds for ${the(s, x.by, eye)}. ${name} is taken from ${the(s, x.against, eye)}, with all that stands on it.` : `The court finds against ${the(s, x.by, eye)}. ${name} stays with ${the(s, x.against, eye)}.`), won ? 'bad' : 'plain');
  }
}

/** Michaelmas among four houses: what Percy thinks, rents of leased land, and which freeholders are selling. */
export function matchMichaelmas(s: GameState): void {
  const r = s.realm!;
  const v = s.rivals!;
  const l = manorsOf(s);
  dales(s).forEach((d, i) => {
    if (v.seats[i].failed) return;
    const church = d.buildings.reduce((n, b) => Math.max(n, b.kind === 'chapel' && b.up ? b.level : 0), 0);
    raiseStanding(s, i, (d.owed > 0 ? -4 : 1) + (church > 2 ? 1 : 0));
    if (i) v.seats[i].own!.courted = 0; else r.courted = 0;
  });
  for (const x of allLeases(s).sort((p, q) => p.manor - q.manor)) {
    const to = x.to ?? 0;
    const name = l.manors[x.manor].name;
    // The land of a house that is gone is whoever's sits on it.
    if (v.seats[x.of].failed) { r.leases = r.leases.filter(q => q.manor !== x.manor); v.leases = v.leases.filter(q => q.manor !== x.manor); sayTo(s, to, `There is nobody left to ask rent for ${name}. It is yours.`, 'good'); continue; }
    if (x.until <= s.tick) { endLease(s, x, eye => `The lease of ${name} is out, and it goes back to ${the(s, x.of, eye)}, with all that stands on it.`); continue; }
    if (dales(s)[to].silver < x.rent) { raiseStanding(s, to, -5); endLease(s, x, eye => `${The(s, to, eye)} could not pay the rent of ${name}. It goes back to ${the(s, x.of, eye)}.`); continue; }
    if (x.until - s.tick <= YEAR) sayTo(s, to, `The lease of ${name} has a year to run. It goes back to ${the(s, x.of, to)} then, with all that stands on it.`, 'bad');
    pay(open(s, to), 'land', x.rent);
    pay(open(s, x.of), 'received', x.rent);
  }
  r.sale = r.sale.filter(x => x.until > s.tick);
  for (const x of l.manors) if (r.owner[x.id] === FREEHOLD && !r.sale.some(q => q.manor === x.id) && die(s.war!, demesne(s, x.id) ? PERCY_ONE_IN : SELLS_ONE_IN) === 0) {
    r.sale.push({ manor: x.id, until: s.tick + 2 * YEAR });
    for (const p of people(s)) if (played(s, p) && borders(l, dales(s)[p].holds!, x.id)) sayTo(s, p, `${x.name} is for sale. It borders your land.`);
  }
}
/**
 * The broad manors at the two ends of the valley are Percy's own, and he sells seldomer than a freeholder. Each lies beside one house and no other: as often for sale as
 * the rest they favour the two houses at the ends, and never for sale the two between, who then won two matches in three at Fair (150 of them).
 */
export const demesne = (s: Pick<GameState, 'seed' | 'setup'>, id: number): boolean => {
  const w = MAP_DIMS[s.setup.size].w;
  const x = manorsOf(s).manors[id];
  return x.first === FREEHOLD && x.worth >= 700 && (x.at % w < 16 || x.at % w >= w - 16);
};
/** A freeholder sells in one year of so many. */
export const SELLS_ONE_IN = 4;
/** And Percy in one of so many. */
export const PERCY_ONE_IN = 8;
