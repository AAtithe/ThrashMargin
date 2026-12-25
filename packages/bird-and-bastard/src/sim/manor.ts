/**
 * The manor: tenures, wages, rents, contentment and the packmen. Every function here does nothing in a game
 * whose setup leaves the manor out, so Plain plays as it did before there was any.
 */
import { DIFFICULTY, ENTRY_FINE, GOODS, INCOMERS_AGAIN, KIND_RENT, LOADS_A_VISIT, PACKMEN_AT, PRICE, RENTS, SEASON, SILVER_RENT, TAX_EACH, WAGES, YEAR, seasonOf } from './rules';
import { money } from './money';
import type { Building, GameState, Good, PurseLine, Tenure } from './types';

export const TENURES: Record<Tenure, { name: string; many: string; terms: string }> = {
  cottar: { name: 'Cottar', many: 'cottars', terms: 'All his household’s hands are yours. He pays no rent.' },
  husbandman: { name: 'Husbandman', many: 'husbandmen', terms: `One hand stays on his own strip. He pays ${KIND_RENT} loads of oats at Michaelmas, and eats half as much from your store.` },
  customary: { name: 'Customary tenant', many: 'customary tenants', terms: `One hand stays on his own strip. He pays ${money(SILVER_RENT)} at Michaelmas, and holds his land by right.` },
};
export const TENURE_IDS = Object.keys(TENURES) as Tenure[];

/** The hands a household gives to the lord's work. */
export const handsOf = (b: Building): number => Math.max(0, b.adults - (b.adults > 0 && b.tenure !== 'cottar' ? 1 : 0));

const home = (b: Building) => b.kind === 'cottage' && b.up && b.adults > 0;

/** Money in or out, always through the purse, so the account can be made up from it. */
export function pay(s: GameState, line: PurseLine, pence: number): void {
  s.purse[line] += pence;
  s.silver += IN.includes(line) ? pence : -pence;
}
export const IN: readonly PurseLine[] = ['rents', 'sales', 'fines'];
export const OUT: readonly PurseLine[] = ['wages', 'tools', 'bought', 'tax'];
export const LINE_NAME: Record<PurseLine, string> = {
  rents: 'Rents of tenants', sales: 'Sold to the packmen', fines: 'Fines of new tenants', wages: 'Wages', tools: 'Tools, stones and gear', bought: 'Bought of the packmen', tax: 'The king’s tax',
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
  if (b.tenure === 'cottar' && s.chapter.stage === 'after') add('Hands are scarce now, and he knows it', -12);
  return out;
}
export const heading = (s: GameState, b: Building) => Math.max(0, Math.min(100, reasons(s, b).reduce((n, r) => n + r.by, 50)));
/** Below this a household is sullen, and may go. */
export const SULLEN = 30;
export const heartWord = (h: number) => (h >= 70 ? 'Content' : h >= 45 ? 'Settled' : h >= SULLEN ? 'Uneasy' : 'Sullen');

export function meanHeart(s: GameState): number {
  const homes = s.buildings.filter(home);
  return homes.length ? Math.floor(homes.reduce((n, b) => n + b.heart, 0) / homes.length) : 0;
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

/** Wages at each quarter day. What the strongbox cannot cover goes unpaid, and is remembered for a season. */
export function payWages(s: GameState): number {
  const due = wageBill(s);
  const paid = Math.min(due, s.silver);
  pay(s, 'wages', paid);
  s.terms.unpaid = paid < due;
  return due - paid;
}

export const rentOf = (s: GameState) => Math.floor((SILVER_RENT * RENTS[s.terms.rent].share) / 4);
export const kindRentOf = (s: GameState) => Math.floor((KIND_RENT * RENTS[s.terms.rent].share) / 4);

/** Michaelmas: rents come in, in silver and in oats, and the king's tax goes out. */
export function michaelmasDues(s: GameState): void {
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  let homes = 0;
  for (const b of s.buildings) {
    if (!home(b)) continue;
    homes++;
    // Terms begun in the last half year owe nothing yet.
    if (b.tenure === 'cottar' || s.tick - b.since < YEAR / 2) continue;
    if (b.tenure === 'customary') pay(s, 'rents', rentOf(s));
    else { const n = kindRentOf(s); hall.stock.oats += n; s.book.oats.in += n; }
  }
  const tax = s.owed + homes * TAX_EACH;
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
  return !(c.stage === 'sick' || (c.stage === 'warned' && c.choice === 'shut') || (c.stage === 'after' && s.tick < INCOMERS_AGAIN));
}
/** Pence a load: what they give for it, and what they ask. Corn follows the harvest. */
export function priceOf(s: GameState, g: Good): { give: number; ask: number } {
  const corn = g === 'oats' || g === 'meal' || g === 'bread';
  const give = corn ? Math.floor((PRICE[g] * (8 - s.harvest)) / 4) : PRICE[g];
  return { give, ask: Math.floor((give * 3) / 2) + 1 };
}
/** The next day they are due, supposing the road is open then. */
export function nextPackmen(tick: number): number {
  let t = Math.floor(tick / SEASON) * SEASON + PACKMEN_AT;
  while (t <= tick || seasonOf(t) === 3) t += SEASON;
  return t;
}

export interface Dealt { sold: [Good, number][]; bought: [Good, number][]; got: number; spent: number }
/** They trade at the hall, by the standing orders: so many loads out, so many in. */
export function deal(s: GameState): Dealt {
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  const d: Dealt = { sold: [], bought: [], got: 0, spent: 0 };
  let room = LOADS_A_VISIT;
  for (const g of GOODS) {
    const keep = s.trade[g].sell;
    if (keep < 0) continue;
    const n = Math.min(room, Math.max(0, hall.stock[g] - keep));
    if (!n) continue;
    room -= n;
    hall.stock[g] -= n;
    s.book[g].sold += n;
    d.sold.push([g, n]);
    d.got += n * priceOf(s, g).give;
  }
  pay(s, 'sales', d.got);
  room = LOADS_A_VISIT;
  for (const g of GOODS) {
    const upTo = s.trade[g].buy;
    const ask = priceOf(s, g).ask;
    const n = Math.min(room, Math.max(0, upTo - hall.stock[g]), Math.floor(s.silver / ask));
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
export const openingSilver = (s: Pick<GameState, 'setup'>) => (s.setup.manor ? DIFFICULTY[s.setup.difficulty].silver : 0);
