/**
 * Any seat at the table (the idea is The House of Niccolò's, src/sim/seat.ts there). The rules are written for house 0, whose dale is the state
 * itself. `sitAt` gives the same valley with another house in that place: its dale is the state, the one that was there stands among the houses, and
 * everything that names a house by number names it anew. Every order, refusal, reader and screen then serves every seat. Nothing is left out and
 * nothing is copied deeper than it need be, so sitting down and getting up again is the very valley there was: sitAt(sitAt(s, k), k) is s.
 */
import { MATCH_HOUSES } from './realm';
import type { Bargain, Pledge, RivalSeat, Rivals } from './rivalstypes';
import type { Feud, GameState, House, Lease, Suit } from './types';

/** Feuds told from the lower numbered house, and in one order. */
export function pairOff(l: readonly Feud[]): Feud[] {
  return l.map((f): Feud => {
    const of = f.of ?? 0;
    const { of: _, ...rest } = f;
    const x = of < f.house ? { ...rest, of } : { ...rest, of: f.house, house: of, done: f.had, had: f.done };
    if (!x.of) delete (x as Feud).of;
    return x;
  }).sort((p, q) => (p.of ?? 0) - (q.of ?? 0) || p.house - q.house);
}
export const pledged = (l: readonly Pledge[]): Pledge[] => l.map(x => (x.a < x.b ? x : { ...x, a: x.b, b: x.a })).sort((p, q) => p.a - q.a || p.b - q.b);

/** A serjeant speaks for a house in a suit. In a suit of yours the first is yours; in one between others, the suer's. */
const yours = (x: Suit) => x.by === 0 || x.against === 0;
export const speaksFor = (x: Suit, side: number): boolean => ((yours(x) ? side === 0 : side === x.by) ? x.counsel : !!x.theirs);
export function engage(x: Suit, side: number, on: boolean): void {
  if (yours(x) ? side === 0 : side === x.by) x.counsel = on; else x.theirs = on;
}

/** The dale alone, as every house's is kept but the one whose state it is. */
export function bare(s: GameState): GameState {
  const { rivals: _, ...d } = s;
  return { ...d, setup: { ...s.setup, neighbours: 0 }, realm: null, war: null };
}

export function sitAt(s: GameState, k: number): GameState {
  if (k === 0) return s;
  const r = s.realm!;
  const w = s.war!;
  const v = s.rivals!;
  const p = (i: number) => (i === 0 ? k : i === k ? 0 : i);
  const there = r.houses[k - 1].dale;
  const mine = v.seats[k].own!;
  const leases: Lease[] = [...r.leases, ...v.leases].map(x => {
    const to = p(x.to ?? 0);
    const { to: _, ...rest } = x;
    return to ? { ...rest, of: p(x.of), to } : { ...rest, of: p(x.of) };
  }).sort((a, b) => a.manor - b.manor);
  const suits: Suit[] = [...r.suits, ...v.suits].map(x => {
    const to: Suit = { ...x, by: p(x.by), against: p(x.against), counsel: false, theirs: false };
    engage(to, to.by, speaksFor(x, x.by));
    engage(to, to.against, speaksFor(x, x.against));
    return to;
  }).sort((a, b) => a.manor - b.manor);
  const feuds = pairOff([...w.feuds, ...v.feuds].map(f => ({ ...f, of: p(f.of ?? 0), house: p(f.house) })));
  const seats: RivalSeat[] = v.seats.map((_, i) => ({ ...v.seats[p(i)] }));
  seats[0].own = null;
  seats[k].own = { standing: r.standing, courted: r.courted, gained: r.gained, reports: w.reports };
  const words = (l: Pledge[]) => pledged(l.map(x => ({ ...x, a: p(x.a), b: p(x.b) })));
  const rivals: Rivals = {
    ...v, seats, leases: leases.filter(x => x.to), suits: suits.filter(x => !yours(x)), feuds: feuds.filter(f => f.of),
    bargains: v.bargains.map((b): Bargain => ({ ...b, from: p(b.from), to: p(b.to) })), truces: words(v.truces), weddings: words(v.weddings),
    heard: v.heard.map((_, i) => v.heard[p(i)]), ...(v.bought ? { bought: v.bought.map((_, i) => v.bought![p(i)]) } : {}), told: v.told.map(x => ({ ...x, who: x.who.map(p) })), half: v.half && { ...v.half, house: p(v.half.house) },
    over: v.over && { ...v.over, winner: v.over.winner < 0 ? -1 : p(v.over.winner), shared: v.over.shared.map(p) }, post: v.post.map(x => ({ ...x, to: p(x.to) })),
  };
  return {
    ...there, setup: s.setup, rivals,
    realm: {
      ...r, owner: r.owner.map(p), walling: r.walling.map(x => ({ ...x, by: p(x.by) })), standing: mine.standing, courted: mine.courted, gained: mine.gained, leases: leases.filter(x => !x.to), suits: suits.filter(yours),
      houses: r.houses.map((h, j): House => (j === k - 1 ? { ...h, key: MATCH_HOUSES[s.seat].key, failed: v.seats[0].failed, dale: bare(s) } : h)),
    },
    war: {
      ...w, feuds: feuds.filter(f => !f.of), reports: mine.reports, grudge: w.grudge.map((_, i) => w.grudge[p(i)]),
      bands: w.bands.map(b => ({ ...b, side: p(b.side), against: p(b.against) })), fights: w.fights.map(f => ({ ...f, sideA: p(f.sideA), sideB: p(f.sideB) })),
      sieges: w.sieges.map(x => ({ ...x, side: p(x.side), against: p(x.against) })), taken: w.taken.map(x => ({ ...x, by: p(x.by), from: p(x.from) })),
    },
  };
}
