/**
 * What each of four houses begins a match with, of ground that is the maker's and is not touched: which manors, and what they are put at. In land.ts's service, since how land is
 * divided is worked out and never saved. No other game asks for any of it.
 */
import type { Land } from './land';

const WASTE = -1;
const FREEHOLD = -2;
/** Seats' lands are chosen to be within so many in a hundred of each other, and the hall's own manor is then put at so much more that all four come to the same. */
export const ALIKE = 5;

/**
 * Who holds what at the start. A seat's own land is its hall's manor and two beside it, chosen so that all four are worth the same, or as nearly as the
 * ground allows: the ground itself is the maker's, and is not touched. Null when it cannot be done to within ALIKE.
 */
export function dealLand(l: Land): number[] | null {
  const home = [0, 1, 2, 3].map(k => l.manors.find(x => x.seat === k)!);
  // The broad manors of the valley floor belong to nobody at the start. They are what the match is about.
  const free = (id: number, k: number) => l.manors[id].seat < 0 && (l.manors[id].first === k || (l.manors[id].first < 0 && l.manors[id].worth < 700));
  const pairs = home.map((x, k) => {
    const near = x.beside.filter(id => free(id, k));
    return near.flatMap((a, i) => near.slice(i + 1).map(b => ({ ids: [a, b], worth: x.worth + l.manors[a].worth + l.manors[b].worth, own: Number(l.manors[a].first === k) + Number(l.manors[b].first === k) })));
  });
  let best: { spread: number; own: number; owner: number[] } | null = null;
  for (const target of [...new Set(pairs.flat().map(p => p.worth))].sort((a, b) => a - b)) {
    const owner = l.manors.map(x => (x.seat >= 0 ? x.seat : x.first >= 0 ? (x.worth >= 400 ? FREEHOLD : WASTE) : x.first));
    const got: number[] = [];
    let own = 0;
    pairs.forEach((all, k) => {
      const x = all.filter(p => p.ids.every(id => owner[id] < 0)).sort((p, q) => Math.abs(p.worth - target) - Math.abs(q.worth - target) || q.own - p.own || p.ids[0] - q.ids[0])[0];
      if (!x) return;
      for (const id of x.ids) owner[id] = k;
      got.push(x.worth);
      own += x.own;
    });
    if (got.length < 4) continue;
    const spread = Math.max(...got) * 1000 - Math.min(...got) * (1000 + ALIKE * 10);
    if (spread <= 0 && (!best || own > best.own || (own === best.own && spread < best.spread))) best = { spread, own, owner };
  }
  return best?.owner ?? null;
}

/** The valley as a match has it: the fourth seat is the Broughtons' and not the abbey's, and the four begin with land of the very same worth. */
export function matchLand(l: Land): Land {
  const dealt = dealLand(l);
  const worth = [0, 1, 2, 3].map(k => (dealt ? l.manors.reduce((n, x) => n + (dealt[x.id] === k ? x.worth : 0), 0) : 0));
  const most = Math.max(...worth);
  return { ...l, ...(dealt ? { dealt } : {}), manors: l.manors.map(x => (x.seat < 0 ? x : { ...x, name: x.seat === 3 ? 'Broughton' : x.name, worth: x.worth + most - worth[x.seat] })) };
}
