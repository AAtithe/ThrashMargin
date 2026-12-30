/**
 * The manor: tenures, wages, rents, contentment and the packmen. Every function here does nothing in a game
 * whose setup leaves the manor out, so Plain plays as it did before there was any.
 */
import { DIFFICULTY, ENTRY_FINE, GOODS, HAVEN_LOADS, HAVEN_PRICE, KIND_RENT, LOADS_A_VISIT, MARKET_LOADS, PACKMEN_AT, PRICE, QUAY_LOADS, RENTS, SEASON, SILVER_RENT, TAX_EACH, WAGES, YEAR, plagueOf, seasonOf } from './rules';
import { distance } from './lattice';
import { landOf } from './growth';
import { inStore } from './logistics';
import { money } from './money';
import { INDENTURE, SERVICE } from './warrules';
import { havens, woolOver } from './chapters';
import { taxed } from './lords';
import { MATCH_START } from './rivalsseat';
import { WARD_TAKES, headGives, toOverlord, withHead } from './family';
import type { Building, GameState, Good, PurseLine, Tenure } from './types';

export const TENURES: Record<Tenure, { name: string; many: string; terms: string }> = {
  cottar: { name: 'Cottar', many: 'cottars', terms: 'All his household’s hands are yours. He pays no rent.' },
  husbandman: { name: 'Husbandman', many: 'husbandmen', terms: `One hand stays on his own strip. He pays ${KIND_RENT} loads of oats at Michaelmas, and eats half as much from your store.` },
  customary: { name: 'Customary tenant', many: 'customary tenants', terms: `One hand stays on his own strip. He pays ${money(SILVER_RENT)} at Michaelmas, and holds his land by right.` },
};
export const TENURE_IDS = Object.keys(TENURES) as Tenure[];

/** The hands a household gives to the lord's work. */
export const handsOf = (b: Building): number => Math.max(0, b.adults - (b.tenure !== 'cottar' ? b.homes : 0));

const home = (b: Building) => b.kind === 'cottage' && b.up && b.adults > 0;

/** Money in or out, always through the purse, so the account can be made up from it. */
export function pay(s: GameState, line: PurseLine, pence: number): void {
  s.purse[line] += pence;
  s.silver += IN.includes(line) ? pence : -pence;
}
export const IN: readonly PurseLine[] = ['rents', 'sales', 'fines', 'received'];
export const OUT: readonly PurseLine[] = ['wages', 'tools', 'bought', 'tax', 'land', 'law', 'gifts', 'war'];
export const LINE_NAME: Record<PurseLine, string> = {
  rents: 'Rents of tenants', sales: 'Sold to the packmen', fines: 'Fines of new tenants', wages: 'Wages', tools: 'Tools, stones and gear', bought: 'Bought of the packmen', tax: 'The king’s tax',
  received: 'Land, gifts and settlements, from other houses', land: 'Land walled, bought and leased', law: 'The law', gifts: 'Gifts, weddings and the family', war: 'Men and war',
};

// ---------------------------------------------------------------------------------------------
// Contentment.

export interface Reason {
  text: string;
  by: number;
}

/** What a household thinks of its lot, reason by reason. Their sum, from fifty, is where its heart is heading. */
export function reasons(s: GameState, b: Building): Reason[] {
  const out: Reason[] = [];
  const add = (text: string, by: number) => { if (by) out.push({ text, by }); };
  add(b.hungry > 0 ? 'The store had nothing to eat' : 'Fed from the store', b.hungry > 0 ? -25 : 12);
  if (b.cold) add('No fuel last winter', -18);
  if (b.health < 50) add('In poor health', -8);
  add(WAGES[s.terms.wage].says, WAGES[s.terms.wage].heart);
  if (s.terms.unpaid) add('Wages were not paid in full', -12);
  if (b.tenure !== 'cottar') add(RENTS[s.terms.rent].says, RENTS[s.terms.rent].heart);
  if (b.tenure === 'husbandman') add('Works a strip of his own', 5);
  if (b.tenure === 'customary') add('Holds his land by right', 10);
  if (s.setup.growth) {
    const m = landOf(s);
    const church = s.buildings.filter(x => x.kind === 'chapel' && x.up && distance(m, x.node, b.node) <= 18).reduce((n, x) => Math.max(n, x.level), 0);
    if (church) add(church > 1 ? 'A church to be proud of' : 'A chapel within reach', 4 + church * 3);
    if (s.ale) add('Ale at the last feast', 10);
    if (b.level > 1) add('A sound house', (b.level - 1) * 3);
  }
  if (s.guard && s.buildings.some(x => x.kind === 'pele' && x.up)) add('A tower to go to in time of trouble', 4);
  if (s.guard && s.guard.served > SERVICE) add('Its men were kept too long at the levy', s.guard.served > SERVICE * 2 ? -20 : -12);
  add('An open-handed lord', headGives(s, 'heart'));
  if (b.tenure === 'cottar' && (s.chapter.stage === 'after' || s.saga?.chapter === 2)) add('Hands are scarce now, and he knows it', -12);
  return out;
}
export const heading = (s: GameState, b: Building) => Math.max(0, Math.min(100, reasons(s, b).reduce((n, r) => n + r.by, 50)));
/** Below this a household is sullen, and may go. */
export const SULLEN = 30;
export const heartWord = (h: number) => (h >= 70 ? 'Content' : h >= 45 ? 'Settled' : h >= SULLEN ? 'Uneasy' : 'Sullen');

export function meanHeart(s: GameState): number {
  let n = 0;
  let hearts = 0;
  for (const b of s.buildings) if (home(b)) { n += b.homes; hearts += b.heart * b.homes; }
  return n ? Math.floor(hearts / n) : 0;
}

/** A season's drift: a heart moves a little toward what its reasons add up to. Returns the homes that give up. */
export function drift(s: GameState): Building[] {
  const gone: Building[] = [];
  for (const b of s.buildings) {
    if (!home(b)) continue;
    const to = heading(s, b);
    b.heart += Math.max(-10, Math.min(8, to - b.heart));
    if (b.heart < 15) gone.push(b);
  }
  return gone;
}

// ---------------------------------------------------------------------------------------------
// Silver by the season and the year.

export const wageBill = (s: GameState) => s.buildings.reduce((n, b) => n + handsOf(b), 0) * WAGES[s.terms.wage].pence;

/**
 * What the next two quarter days will want, for whoever would have something by him: wages at each, and at Michaelmas the rent of leased land and the fees of indentured
 * men as well. The king's tax is left out: that day's own rents come in before it.
 */
export function billsAhead(s: GameState): number {
  const next = Math.floor(s.tick / SEASON) + 1;
  const wages = wageBill(s);
  const fixed = (s.realm?.leases.reduce((n, x) => n + x.rent, 0) ?? 0) + (s.guard?.kept?.men ?? 0) * INDENTURE;
  return [next, next + 1].reduce((n, q) => n + wages + (q % 4 === 2 ? fixed : 0), 0);
}

/** What the packmen will take in the next two seasons for what they have been told to bring: all of it, or as much as they can carry. */
export function spentAhead(s: GameState): number {
  if (!roadOpen(s)) return 0;
  let loads = 0; let pence = 0;
  for (const g of GOODS) { const n = Math.max(0, s.trade[g].buy - inStore(s, g)); loads += n; pence += n * priceOf(s, g).ask; }
  const most = loadsAVisit(s) * 2;
  return loads > most ? Math.floor((pence * most) / loads) : pence;
}

/** Wages at each quarter day. What the strongbox cannot cover goes unpaid, and is remembered for a season. */
export function payWages(s: GameState): number {
  const due = wageBill(s);
  const paid = Math.min(due, s.silver);
  pay(s, 'wages', paid);
  s.terms.unpaid = paid < due;
  return due - paid;
}

export const rentOf = (s: GameState) => withHead(s, 'rents', Math.floor((SILVER_RENT * RENTS[s.terms.rent].share) / 4));
export const kindRentOf = (s: GameState) => Math.floor((KIND_RENT * RENTS[s.terms.rent].share) / 4);

/** Michaelmas: rents come in, in silver and in oats, and the king's tax goes out. */
export function michaelmasDues(s: GameState): void {
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  let homes = 0;
  const had = s.purse.rents;
  for (const b of s.buildings) {
    if (!home(b)) continue;
    homes += b.homes;
    // Terms begun in the last half year owe nothing yet.
    if (b.tenure === 'cottar' || s.tick - b.since < YEAR / 2) continue;
    if (b.tenure === 'customary') pay(s, 'rents', rentOf(s) * b.homes);
    else { const n = kindRentOf(s) * b.homes; hall.stock.oats += n; s.book.oats.in += n; }
  }
  // While the head is under age his overlord has a share of them.
  if (s.family?.ward) toOverlord(s, Math.floor((s.purse.rents - had) / WARD_TAKES));
  const tax = s.owed + taxed(s, homes * TAX_EACH);
  const paid = Math.min(tax, s.silver);
  pay(s, 'tax', paid);
  s.owed = tax - paid;
}

// ---------------------------------------------------------------------------------------------
// The packmen.

/** Whether the road over the fell is open to them. */
export function roadOpen(s: GameState): boolean {
  const c = s.chapter;
  if (seasonOf(s.tick) === 3) return false;
  if (!s.setup.pestilence) return true;
  return !(c.stage === 'sick' || (c.stage === 'warned' && c.choice === 'shut') || (c.stage === 'after' && s.tick < plagueOf(s).again));
}
/** Pence a load: what they give for it, and what they ask. Corn follows the harvest. */
export function priceOf(s: GameState, g: Good): { give: number; ask: number } {
  const corn = g === 'oats' || g === 'meal' || g === 'bread';
  const inland = corn ? Math.floor((PRICE[g] * (8 - s.harvest)) / 4) : PRICE[g] + (g === 'wool' && s.saga ? woolOver(s) : 0);
  const quay = stands(s, 'quay');
  const give = quay ? Math.floor((inland * 5) / 4) : Math.floor((inland * (100 + HAVEN_PRICE * havens(s))) / 100);
  // What they ask is the same whoever is asking.
  return { give: withHead(s, 'trade', give), ask: Math.floor(((s.setup.size === 'lakes' ? inland : give) * 3) / 2) + 1 };
}
/** The next day they are due, supposing the road is open then. */
export function nextPackmen(tick: number): number {
  let t = Math.floor(tick / SEASON) * SEASON + PACKMEN_AT;
  while (t <= tick || seasonOf(t) === 3) t += SEASON;
  return t;
}

export interface Dealt { sold: [Good, number][]; bought: [Good, number][]; got: number; spent: number }
const stands = (s: GameState, kind: Building['kind']) => s.buildings.some(b => b.kind === kind && b.up);
/** Loads they will take at a visit, and as many they will leave. */
export const loadsAVisit = (s: GameState) => LOADS_A_VISIT + (stands(s, 'market') ? MARKET_LOADS : 0) + (stands(s, 'quay') ? QUAY_LOADS : HAVEN_LOADS * havens(s));
/** They trade by the standing orders: so many loads out, so many in. At the hall; once the dale has grown, from every store. */
export function deal(s: GameState): Dealt {
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  const stores = s.setup.growth ? s.buildings.filter(b => b.kind === 'hall' || (b.kind === 'store' && b.up)) : [hall];
  const held = (g: Good) => stores.reduce((n, b) => n + b.stock[g], 0);
  const d: Dealt = { sold: [], bought: [], got: 0, spent: 0 };
  let room = loadsAVisit(s);
  // With more to sell than they can carry, the dearest goes first.
  const order = s.setup.growth ? GOODS.slice().sort((p, q) => PRICE[q] - PRICE[p] || GOODS.indexOf(p) - GOODS.indexOf(q)) : GOODS;
  for (const g of order) {
    const keep = s.trade[g].sell;
    if (keep < 0) continue;
    const n = Math.min(room, Math.max(0, held(g) - keep));
    if (!n) continue;
    room -= n;
    let left = n;
    for (const b of stores) { const k = Math.min(left, b.stock[g]); b.stock[g] -= k; left -= k; }
    s.book[g].sold += n;
    d.sold.push([g, n]);
    d.got += n * priceOf(s, g).give;
  }
  pay(s, 'sales', d.got);
  room = loadsAVisit(s);
  // Silver that men who are setting out will want for bread on the road is not there to be spent (bosworth.ts).
  const free = () => Math.max(0, s.silver - (s.saga?.marks['host:keep'] ?? 0));
  for (const g of GOODS) {
    const upTo = s.trade[g].buy;
    const ask = priceOf(s, g).ask;
    const n = Math.min(room, Math.max(0, upTo - held(g)), Math.floor(free() / ask));
    if (n <= 0) continue;
    room -= n;
    hall.stock[g] += n;
    s.book[g].in += n;
    pay(s, 'bought', n * ask);
    d.bought.push([g, n]);
    d.spent += n * ask;
  }
  return d;
}

/** A household from outside pays a fine to take up its holding: the gressum of the northern manors. */
export const takeUpHolding = (s: GameState) => { if (s.setup.manor) pay(s, 'fines', ENTRY_FINE); };
export const openingSilver = (s: Pick<GameState, 'setup'>) => (s.setup.rivals ? MATCH_START.silver : s.setup.manor ? DIFFICULTY[s.setup.difficulty].silver : 0);
