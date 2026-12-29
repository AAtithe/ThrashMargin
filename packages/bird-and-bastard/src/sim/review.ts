/**
 * The year's review (dalegarth-design.md §9): what the reeve notes as the year goes, and what he can say at Michaelmas
 * came of your orders. Two rules keep it honest. What is said of a decision is only ever counted in the books: loads
 * made at a door, silver paid across the table, days men were away. And what cannot be counted, such as what a levy
 * kept safe, is said to be unknown. Nothing here is read by the rules, so none of it changes how a dale plays.
 *
 * To set a mill beside a levy, each effect is put at a sum in pence, by one plain reckoning: goods at the packmen's
 * price less what went into them, and a hand's time at what a hand in the dale made on average that year. The sum puts
 * them in order. It is shown beside each, never as something earned.
 */
import { manorsOf } from './land';
import { busyHands, totalHands } from './logistics';
import { handsOf, heartWord, kindRentOf, meanHeart, priceOf, rentOf, wageBill, type Dealt } from './manor';
import { money } from './money';
import { houseName, the } from './realm';
import { ENTRY_FINE, FOOD, GOODS, GOOD_NAME, IDLE_EVERY, KIND_RENT, PRICE, RECIPES, RENTS, RULES, SILVER_RENT, TOOLS, WAGES, YEAR, someOf } from './rules';
import { count } from './warrules';
import type { Account, Building, GameAction, GameState, Good, Kind, Review, Way, Weighed, YearBook, YearNote } from './types';

type Note<K extends YearNote['k']> = Extract<YearNote, { k: K }>;
const died = (s: GameState) => s.chapter.dead + (s.guard?.dead ?? 0);
const LOOKS_LIKE: YearBook = { from: 0, first: 0, before: 0, made: [], stood: [], eaten: 0, cold: 0, dead: 0, burnt: 0, looks: 0, hands: 0, free: 0, levy: 0, shut: 0, taken: [0, 0, 0], raised: [0, 0, 0], dealt: [], holds: null, notes: [] };
const blank = (s: GameState, before: number, notes: YearNote[]): YearBook => ({ ...LOOKS_LIKE, from: s.tick, first: s.nextId, before, made: [], stood: [], dead: died(s), burnt: s.guard?.burnt ?? 0, taken: [0, 0, 0], raised: [0, 0, 0], dealt: [], holds: s.holds && s.holds.slice(), notes });

// ---------------------------------------------------------------------------------------------
// Through the year. Every one of these does nothing in a dale that keeps no such book.

/** At the start of any change to a state: the book is copied so that it may be written in, begun if there is none, and told of land that has come or gone. */
export function keepBook(s: GameState): void {
  if (s.seat !== 0) return;
  const y = s.year;
  s.year = y ? { ...y, made: y.made.map(r => [r[0], r[1], r[2]]), stood: y.stood.slice(), dealt: y.dealt.map(r => [r[0], r[1], r[2], r[3], r[4]]), taken: [y.taken[0], y.taken[1], y.taken[2]], raised: [y.raised[0], y.raised[1], y.raised[2]], notes: y.notes.map(n => (n.k === 'path' ? { ...n, ids: n.ids.slice() } : { ...n })) } : blank(s, s.nextId, []);
  landNow(s, s.year);
}
function landNow(s: GameState, y: YearBook): void {
  if (!s.holds || !y.holds || (s.holds.length === y.holds.length && s.holds.every((n, i) => n === y.holds![i]))) return;
  const had = y.holds;
  y.notes = y.notes.filter(n => n.k !== 'land' || !n.at || s.holds!.includes(n.manor));
  for (const manor of s.holds) {
    if (had.includes(manor)) continue;
    let n = y.notes.find((x): x is Note<'land'> => x.k === 'land' && x.manor === manor);
    if (!n) { n = { k: 'land', manor, how: '', paid: 0, at: 0, till: 0 }; y.notes.push(n); }
    n.at = s.tick;
    n.till = s.nextId;
    delete n.old;
  }
  y.holds = s.holds.slice();
}
/** Whether a building came with land gained, rather than by your order. */
const cameWith = (s: GameState, y: YearBook, b: Building) => !!s.holds && y.notes.some(n => n.k === 'land' && n.at > 0 && b.id < n.till && manorsOf(s).of[b.node] === n.manor);

export function madeBy(s: GameState, b: Building, g: Good): void {
  const y = s.year;
  if (!y || b.id < y.before) return;
  const i = GOODS.indexOf(g);
  const row = y.made.find(r => r[0] === b.id && r[1] === i);
  if (row) row[2]++; else y.made.push([b.id, i, 1]);
}
export function ate(s: GameState, loads: number, cold: number): void {
  if (s.year) { s.year.eaten += loads; s.year.cold += cold; }
}
/** Corn ground at the hearth for want of a mill or of a miller. It never comes to the table as meal, so it is told by itself. */
export function groundByHand(s: GameState, loads: number): void {
  if (s.year) s.year.quern = (s.year.quern ?? 0) + loads;
}
export function tookIn(s: GameState, b: Building, hands: number): void {
  const y = s.year;
  if (!y) return;
  const list = b.homes > 1 ? y.raised : b.id >= y.before && !cameWith(s, y, b) ? y.taken : null;
  if (list) { list[0]++; list[1] += hands; list[2] += hands * s.tick; }
}
/** Before wages are paid: what they come to beyond what the old rate would have come to. */
export function payDay(s: GameState): void {
  const n = s.year?.notes.find((x): x is Note<'wage'> => x.k === 'wage');
  if (!n) return;
  const each = WAGES[s.terms.wage].pence;
  const hands = s.buildings.reduce((t, b) => t + handsOf(b), 0);
  n.more += Math.min(each * hands, s.silver) - Math.min(WAGES[n.was].pence * hands, s.silver);
}
export function dealtWith(s: GameState, d: Dealt): void {
  const y = s.year;
  if (!y) return;
  const add = (g: Good, at: 1 | 3, n: number, pence: number) => {
    const i = GOODS.indexOf(g);
    let row = y.dealt.find(r => r[0] === i);
    if (!row) { row = [i, 0, 0, 0, 0]; y.dealt.push(row); }
    row[at] += n;
    row[at + 1] += pence;
  };
  for (const [g, n] of d.sold) add(g, 1, n, n * priceOf(s, g).give);
  for (const [g, n] of d.bought) add(g, 3, n, n * priceOf(s, g).ask);
}
/** With the reeve's look round for idle work. */
export function handsNow(s: GameState): void {
  const y = s.year;
  if (!y) return;
  const all = s.buildings.reduce((n, b) => n + handsOf(b), 0);
  y.looks++;
  y.hands += all;
  if (s.guard?.shut) y.shut += Math.max(0, all - count(s.guard.away)); else y.free += Math.max(0, totalHands(s) - busyHands(s));
  if (s.guard) y.levy += Math.min(all, count(s.guard.men) + count(s.guard.away));
}

/** An order carried out: `was` is the state before it, `s` the state it has made. */
export function ordered(was: GameState, s: GameState, a: GameAction): void {
  const y = s.year;
  if (!y) return;
  const spent = (line: 'land' | 'gifts') => s.purse[line] - was.purse[line];
  const tally = (k: 'raid' | 'suit' | 'called' | 'gates', n: number) => { const x = y.notes.find(q => q.k === k && !q.old); if (x && 'n' in x) x.n += n; else y.notes.push({ k, n }); };
  const land = (how: Way, paid: number) => {
    landNow(s, y);
    const id = s.holds!.find(m => !was.holds!.includes(m));
    const n = y.notes.find((x): x is Note<'land'> => x.k === 'land' && x.manor === id);
    if (n) { n.how = how; n.paid = paid; }
    return !!n;
  };
  switch (a.type) {
    case 'TENURE':
      y.notes = y.notes.filter(n => n.k !== 'let' || n.id !== a.id);
      if (a.tenure !== 'cottar') y.notes.push({ k: 'let', id: a.id });
      return;
    case 'TERMS': {
      const wage = y.notes.find((n): n is Note<'wage'> => n.k === 'wage');
      if (a.wage !== was.terms.wage) { if (!wage) y.notes.push({ k: 'wage', was: was.terms.wage, more: 0 }); else delete wage.old; }
      const rent = y.notes.find((n): n is Note<'rent'> => n.k === 'rent');
      if (a.rent !== was.terms.rent) { if (!rent) y.notes.push({ k: 'rent', was: was.terms.rent }); else if (rent.was === a.rent) y.notes = y.notes.filter(n => n !== rent); else delete rent.old; }
      return;
    }
    case 'TRADE': {
      const good = GOODS.indexOf(a.good);
      const first = (k: 'sell' | 'buy', begun: boolean, stopped: boolean) => {
        if (begun && !y.notes.some(n => n.k === k && n.good === good)) y.notes.push({ k, good });
        // An order taken back before anything passed is forgotten.
        if (stopped && !y.dealt.some(r => r[0] === good && r[k === 'sell' ? 1 : 3])) y.notes = y.notes.filter(n => n.k !== k || n.good !== good);
      };
      first('sell', was.trade[a.good].sell < 0 && a.sell >= 0, a.sell < 0);
      first('buy', !was.trade[a.good].buy && a.buy > 0, !a.buy);
      return;
    }
    case 'BUY': land('bought', spent('land')); return;
    case 'LEASE': land('leased', spent('land')); return;
    case 'WALL': y.notes.push({ k: 'land', manor: a.manor, how: 'walled', paid: spent('land'), at: 0, till: 0 }); return;
    case 'SUE': tally('suit', 1); y.notes.push({ k: 'land', manor: a.manor, how: 'won', paid: 0, at: 0, till: 0 }); return;
    case 'MARRY': if (!land('married', spent('gifts'))) y.notes.push({ k: 'wed', to: a.house, pence: spent('gifts'), got: s.purse.received - was.purse.received }); return;
    case 'GIFT': {
      if (a.house < -1) return;
      const of = (x: GameState) => (a.house === -1 ? x.realm!.standing : x.realm!.houses[a.house - 1].favour);
      let n = y.notes.find((x): x is Note<'gift'> => x.k === 'gift' && x.to === a.house && !x.old);
      if (!n) { n = { k: 'gift', to: a.house, pence: 0, favour: 0 }; y.notes.push(n); }
      n.pence += a.good === null ? spent('gifts') : a.n * PRICE[a.good];
      n.favour += of(s) - of(was);
      return;
    }
    case 'LEVY': tally('called', count(a.men)); return;
    case 'RAID': tally('raid', 1); return;
    case 'SHUT': if (a.shut) tally('gates', 1); return;
    case 'CHOOSE': y.notes.push({ k: 'road', shut: a.choice === 'shut' }); return;
  }
  const p = y.notes.find((n): n is Note<'path'> => n.k === 'path');
  if (!p || s.roads === was.roads) return;
  let touched = a.type === 'TRACK' && p.ids.includes(a.road);
  const now = new Set(s.roads.map(r => r.id));
  for (const id of p.ids.filter(x => !now.has(x))) {
    const old = was.roads.find(r => r.id === id);
    const parts = old ? s.roads.filter(r => r.id >= was.nextId && r.path.every(n => old.path.includes(n))).map(r => r.id) : [];
    p.ids = p.ids.filter(x => x !== id).concat(parts);
    if (parts.length && (a.type === 'SPACE' || a.type === 'FLAG')) touched = true;
  }
  if (touched && !p.how) p.how = a.type === 'TRACK' ? 'stone' : 'flags';
  if (!p.ids.length) y.notes = y.notes.filter(n => n !== p);
}

// ---------------------------------------------------------------------------------------------
// At Michaelmas.

/** What making a load adds: its price at the packmen's, less what went into it. */
export function addedBy(g: Good): number {
  const made = (Object.keys(RECIPES) as Kind[]).find(k => RECIPES[k]!.out.includes(g) || (k === 'smithy' && g === 'arms'));
  const r = made && RECIPES[made];
  if (!r) return PRICE[g];
  return Math.max(1, PRICE[g] - (r.in ? PRICE[r.in] * r.n : 0) - (r.fuel ? Math.floor(PRICE[r.fuel.good] / r.fuel.per) : 0));
}
const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const PLACE = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const few = (n: number) => FEW[n] ?? String(n);
const Cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const some = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const loads = (n: number) => some(n, 'load');
export const nameOf = (k: Kind, n = 1): string => { const t = RULES[k].name.toLowerCase(); return n === 1 ? t : /[^aeiou]y$/.test(t) ? `${t.slice(0, -1)}ies` : `${t}s`; };
export const daysOf = (ticks: number) => Math.round((ticks * 365) / YEAR);

/** What was eaten, and what food was got in beside what went into the oven: an account from before the book was kept is read from its stock lines. */
export function foodOf(a: Account): { made: number; eaten: number; left: number } {
  const l = (g: Good) => a.stock.find(x => x.good === g);
  const food = (['bread', 'fish', 'dairy', 'meat', 'meal'] as const).map(l).filter(x => x !== undefined);
  const sum = (f: (x: Account['stock'][number]) => number) => food.reduce((n, x) => n + f(x), 0);
  const used = sum(x => x.used - (x.lost ?? 0));
  const baked = a.review && !a.review.part ? used - a.review.eaten : Math.min(l('bread')?.made ?? 0, l('meal')?.used ?? 0);
  return { made: sum(x => x.made) - baked, eaten: used - baked, left: sum(x => x.left) };
}

/** What can be said of each of the year's decisions, in no order. `a` is the account so far. */
function weigh(s: GameState, y: YearBook, a: Account): Weighed[] {
  const out: Weighed[] = [];
  const say = (text: string, worth: number) => { if (worth) out.push({ text, worth: Math.round(worth) }); };
  const line = (g: Good) => a.stock.find(x => x.good === g);
  const all = a.stock.reduce((n, l) => n + l.made * addedBy(l.good), 0);
  const span = Math.max(1, s.tick - s.since.tick);
  // What a hand made in a year, on average: hands at the levy or idle are among them.
  const hand = y.hands ? (all * YEAR * y.looks) / (span * y.hands) : 0;
  const age = (b: Building) => (b.id >= y.first ? 'this year' : 'last year');
  const madeAt = (b: Building) => y.made.filter(r => r[0] === b.id).map(r => ({ g: GOODS[r[1]], n: r[2] }));

  // Workplaces you began, a kind and a year at a time.
  const mine = s.buildings.filter(b => b.id >= y.before && b.up && !cameWith(s, y, b));
  const groups = new Map<string, Building[]>();
  for (const b of mine) if (RULES[b.kind].gives) { const key = `${b.kind}/${age(b)}`; groups.set(key, [...(groups.get(key) ?? []), b]); }
  for (const l of groups.values()) {
    const { kind } = l[0];
    const began = age(l[0]);
    const those = l.filter(b => madeAt(b).length > 0);
    const standing = s.buildings.filter(b => b.kind === kind && b.up).sort((p, q) => p.id - q.id);
    const cost = GOODS.reduce((n, g) => n + (RULES[kind].cost[g] ?? 0) * PRICE[g], 0) + (TOOLS[kind] ?? 0);
    const named = (n: number, from: Building[]) => {
      if (n === standing.length) return n === 1 ? `The ${nameOf(kind)}` : `The ${few(n)} ${nameOf(kind, n)}`;
      const at = standing.indexOf(from[0]) + 1;
      return n > 1 ? `${Cap(few(n))} of the ${few(standing.length)} ${nameOf(kind, 2)}` : `The ${at > 1 && at < PLACE.length ? PLACE[at] : 'new'} ${nameOf(kind)}`;
    };
    const idle = l.filter(b => y.stood.includes(b.id) && !madeAt(b).length);
    if (idle.length) say(`${named(idle.length, idle)}, begun last year, made nothing in all this one. What went into ${idle.length === 1 ? 'it' : 'them'} is put at ${money(cost * idle.length)}.`, -cost * idle.length);
    if (!those.length) continue;
    const by = new Map<Good, number>();
    for (const b of those) for (const { g, n } of madeAt(b)) by.set(g, (by.get(g) ?? 0) + n);
    const best = [...by].sort((p, q) => q[1] * addedBy(q[0]) - p[1] * addedBy(p[0]) || GOODS.indexOf(p[0]) - GOODS.indexOf(q[0]))[0];
    const whole = line(best[0])?.made ?? best[1];
    const other = [...by].reduce((n, [, k]) => n + k, 0) - best[1];
    say(`${named(those.length, those)}, begun ${began}, made ${best[1] === whole ? `all ${whole === 1 ? 'there was' : some(whole, 'load')}` : `${best[1]} of the ${some(whole, 'load')}`} of ${GOOD_NAME[best[0]]}${other ? `, and ${loads(other)} of other things` : ''}.`, [...by].reduce((n, [g, k]) => n + k * addedBy(g), 0));
  }

  // People brought in.
  const lived = (r: readonly [number, number, number]) => (hand * (r[1] * s.tick - r[2])) / YEAR + (s.setup.manor ? r[0] * ENTRY_FINE : 0);
  const fines = (n: number) => (s.setup.manor ? `, and paid ${money(n * ENTRY_FINE)} in fines` : '');
  if (y.taken[0]) say(`Your new cottages took in ${few(y.taken[0])} ${y.taken[0] === 1 ? 'household' : 'households'}. ${y.taken[0] === 1 ? 'It' : 'They'} brought ${some(y.taken[1], 'pair of hands', 'pairs of hands')}${fines(y.taken[0])}.`, lived(y.taken));
  if (y.raised[0]) say(`The cottages you raised took in ${few(y.raised[0])} ${y.raised[0] === 1 ? 'household' : 'households'} beside those there. ${y.raised[0] === 1 ? 'It' : 'They'} brought ${some(y.raised[1], 'pair of hands', 'pairs of hands')}${fines(y.raised[0])}.`, lived(y.raised));

  // Terms.
  const homes = y.notes.filter((n): n is Note<'let'> => n.k === 'let').map(n => s.buildings.find(b => b.id === n.id)).filter((b): b is Building => !!b && b.tenure !== 'cottar' && b.homes > 0);
  if (homes.length) {
    const due = homes.filter(b => s.tick - b.since >= YEAR / 2);
    const n = (t: Building['tenure']) => due.filter(b => b.tenure === t).reduce((k, b) => k + b.homes, 0);
    const silver = n('customary') * rentOf(s);
    const oats = n('husbandman') * kindRentOf(s);
    const held = homes.reduce((k, b) => k + b.homes, 0);
    const kept = homes.reduce((k, b) => k + b.homes * Math.min(s.tick - b.since, span), 0);
    const paid = [silver ? money(silver) : '', oats ? `${loads(oats)} of oats` : ''].filter(Boolean).join(' and ');
    say(`${Cap(few(held))} ${held === 1 ? 'household' : 'households'} ${held === 1 ? 'holds' : 'hold'} on terms you gave ${held === 1 ? 'it' : 'them'}. ${paid ? `${held === 1 ? 'It' : 'They'} paid ${paid} in rent` : 'No rent was due yet'}, and kept ${few(held)} ${held === 1 ? 'pair of hands' : 'pairs of hands'} at home for ${held === 1 ? 'its own strip' : 'their own strips'}.`, silver + oats * PRICE.oats - (hand * kept) / YEAR);
  }
  for (const n of y.notes) {
    if (n.k === 'wage' && n.more) {
      const by = WAGES[s.terms.wage].heart - WAGES[n.was].heart;
      // What was changed and changed back, or changed twice, cost what it cost, but weighs only as it stands now.
      const did = n.more > 0 ? `raised wages${by > 0 ? '' : ' for a time'}, which cost ${money(n.more)} more than the old rate` : `cut wages${by < 0 ? '' : ' for a time'}, which kept back ${money(-n.more)}`;
      say(`You ${did}. ${by ? `As they stand they weigh ${Math.abs(by)} ${by > 0 ? 'for' : 'against'} you in every household’s mind.` : 'They stand as they did before.'}`, -n.more);
    } else if (n.k === 'rent') {
      const was = RENTS[n.was].share;
      const homes = Math.floor(a.purse.rents / Math.max(1, rentOf(s)));
      const oats = s.buildings.filter(b => b.kind === 'cottage' && b.up && b.adults > 0 && b.tenure === 'husbandman' && s.tick - b.since >= YEAR / 2).reduce((k, b) => k + b.homes, 0);
      const more = homes * (rentOf(s) - Math.floor((SILVER_RENT * was) / 4)) + oats * (kindRentOf(s) - Math.floor((KIND_RENT * was) / 4)) * PRICE.oats;
      say(`You ${RENTS[s.terms.rent].share > was ? 'raised' : 'lowered'} the rents. They came to ${money(Math.abs(more))} ${more > 0 ? 'more' : 'less'} than the old terms would have brought.`, more);
    } else if (n.k === 'sell' || n.k === 'buy') {
      const r = y.dealt.find(x => x[0] === n.good);
      const g = GOODS[n.good];
      if (r && n.k === 'sell' && r[1]) say(`You gave the packmen leave to take ${GOOD_NAME[g]}. They carried off ${loads(r[1])} and left ${money(r[2])}.`, r[2]);
      // Food is put at what it was worth to eat. Of anything else all that is known is what was paid over its price.
      if (r && n.k === 'buy' && r[3]) say(`You had the packmen bring ${GOOD_NAME[g]}. ${Cap(loads(r[3]))} came in, for ${money(r[4])}.`, FOOD.includes(g) ? r[3] * PRICE[g] : r[3] * PRICE[g] - r[4]);
    } else if (n.k === 'land' && n.at) {
      const l = manorsOf(s);
      const there = s.buildings.filter(b => l.of[b.node] === n.manor && b.up);
      const made = there.flatMap(madeAt);
      const live = there.reduce((k, b) => k + b.homes, 0);
      const hands = there.reduce((k, b) => k + handsOf(b), 0);
      const total = made.reduce((k, x) => k + x.n, 0);
      const how: Record<Way | '', string> = { walled: `walled in for ${money(n.paid)}`, bought: `bought for ${money(n.paid)}`, leased: `leased for ${money(n.paid)} a year`, married: 'which came with the bride', won: 'won at law', taken: 'taken by the strong hand', '': 'which came into your hands' };
      say(`${l.manors[n.manor].name}, ${how[n.how]}, ${live || total ? `has ${some(live, 'household')} on it, and ${total ? `${loads(total)} of goods were made there` : 'nothing was made there'} this year` : 'has nobody on it yet, and nothing was made there'}.`,
        total || live ? made.reduce((k, x) => k + x.n * addedBy(x.g), 0) + (hand * hands * Math.min(s.tick - n.at, span)) / YEAR : -n.paid);
    } else if (n.k === 'gift' && !n.old) {
      const to = n.to === -1 ? 'Percy' : the(s, n.to);
      const thinks = n.to === -1 ? 'thinks' : n.to > 0 && s.realm!.houses[n.to - 1].key === 'furness' ? 'thinks' : 'think';
      const who = n.to === -1 ? 'he' : thinks === 'thinks' ? 'it' : 'they';
      say(`You sent ${to} gifts worth ${money(n.pence)}, and ${who} ${thinks} ${n.favour > 0 ? some(n.favour, 'point') : 'no'} better of you for them.`, -n.pence);
    } else if (n.k === 'wed' && !n.old) say(`You married into ${houseName(s, n.to)}. The feast took ${money(n.pence)} and the dowry was ${money(n.got)}.`, n.got - n.pence);
    else if (n.k === 'suit' && !n.old && a.purse.law) say(`You went to law. The courts and their men have had ${money(a.purse.law)} of you this year.`, -a.purse.law);
    else if (n.k === 'raid' && !n.old) {
      const won = a.stock.reduce((k, l) => k + (l.won ?? 0), 0);
      const worth = a.stock.reduce((k, l) => k + (l.won ?? 0) * PRICE[l.good], 0);
      if (won) say(`You sent men out against ${n.n === 1 ? 'a neighbour' : `your neighbours ${few(n.n)} times`}. ${Cap(loads(won))}, worth ${money(worth)}, came in by the strong hand this year.`, worth);
    } else if (n.k === 'road') {
      const dead = died(s) - y.dead;
      if (dead) say(`The sickness took ${some(dead, 'grown hand')}, with the road ${n.shut ? 'shut' : 'open'} as you ordered. What it would have taken with it ${n.shut ? 'open' : 'shut'}, nobody can say.`, -dead * Math.max(1, hand));
      else if (!n.old && !n.shut) say(`You left the road open. The packmen brought ${loads(8)} of bread and 8 of boards for it.`, 8 * (PRICE.bread + PRICE.boards));
    } else if (n.k === 'path' && n.how) {
      const now = s.idle.filter(l => l.kind === 'path' && n.ids.includes(l.road)).reduce((k, l) => k + l.lost, 0);
      const count = a.stock.reduce((k, l) => k + l.made, 0);
      const saved = Math.round(n.was / 100) - Math.round(now / 100);
      if (saved > 0 && count) say(`You ${n.how === 'stone' ? 'laid stone on' : 'set more flags along'} the path I spoke of last year. For want of it ${loads(Math.round(n.was / 100))} went unmade then, and ${now >= 50 ? loads(Math.round(now / 100)) : 'none'} this year.`, (saved * all) / count);
    }
  }
  // Men and gates.
  const away = daysOf(y.levy * IDLE_EVERY);
  if (away) say(`The levy kept men from their work for ${some(away, 'day')} between them${away >= 730 ? `, as much as ${few(Math.round(away / 365))} men gone all the year` : ''}. What they kept safe, the books cannot say.`, (-hand * y.levy * IDLE_EVERY) / YEAR);
  const shut = daysOf(y.shut * IDLE_EVERY);
  if (shut) say(`The gates were shut, and ${some(shut, 'day')} of work went undone behind them. What they kept safe, the books cannot say.`, (-hand * y.shut * IDLE_EVERY) / YEAR);
  return out;
}

/** Less than this, and less than one part in fifteen of what the dale made, is not worth a chief's attention. */
const SMALL = 24;
export function reviewOf(s: GameState, a: Account): Review | undefined {
  const y = s.year;
  if (!y) return undefined;
  const all = a.stock.reduce((n, l) => n + l.made * addedBy(l.good), 0);
  const did = weigh(s, y, a).map((d, i) => ({ d, i })).sort((p, q) => Math.abs(q.d.worth) - Math.abs(p.d.worth) || p.i - q.i).map(x => x.d).filter(d => Math.abs(d.worth) >= SMALL);
  const r: Review = {
    heart: s.setup.manor ? meanHeart(s) : -1, hands: s.buildings.reduce((n, b) => n + handsOf(b), 0), idle: y.looks ? Math.round(y.free / y.looks) : 0,
    eaten: y.eaten, cold: y.cold, dead: died(s) - y.dead, burnt: (s.guard?.burnt ?? 0) - y.burnt, did: did.length && Math.abs(did[0].worth) * 15 >= all ? did.slice(0, 4) : [],
  };
  if (y.from > s.since.tick) r.part = true;
  if (y.quern) r.quern = y.quern;
  if (s.setup.manor && s.tier > 0) r.bill = wageBill(s) * 2;
  return r;
}
/** The book for the year to come. What was begun this year is followed one year more. */
export function turnBook(s: GameState, a: Account): void {
  const y = s.year;
  if (!y) return;
  const notes = y.notes.filter(n => !n.old && n.k !== 'path' && !(n.k === 'wage' && n.was === s.terms.wage)).map((n): YearNote => (n.k === 'wage' ? { ...n, more: 0, old: true } : { ...n, old: true }));
  if (a.held?.kind === 'path' && a.held.road) notes.push({ k: 'path', ids: [a.held.road], was: a.held.lost, how: '' });
  const stood = s.buildings.filter(b => b.id >= y.first && b.up && b.kind !== 'farm' && RULES[b.kind].gives && !cameWith(s, y, b)).map(b => b.id);
  s.year = { ...blank(s, y.first, notes), stood };
}

// ---------------------------------------------------------------------------------------------
// The figures at the head of the page.

export interface Figure {
  id: 'homes' | 'silver' | 'food' | 'heart' | 'hands' | 'raids' | 'dead' | 'cold';
  label: string;
  now: string;
  under?: string;
  /** Last year's, or left out of a first account. */
  then?: string;
  thenUnder?: string;
  /** With its sign, or why there is none. */
  change?: string;
  tone?: 'good' | 'bad' | 'same';
}
const lossOf = (a: Account) => a.stock.reduce((n, l) => ({ loads: n.loads + (l.taken ?? 0) + (l.lost ?? 0), pence: n.pence + ((l.taken ?? 0) + (l.lost ?? 0)) * PRICE[l.good] }), { loads: 0, pence: 0 });

/** Five or six figures, this year and last. What runs through a year is not set against a half year; what stands at Michaelmas is. */
export function figuresOf(s: GameState, a: Account, before?: Account): Figure[] {
  const out: Figure[] = [];
  const r = a.review;
  const b = before?.review;
  const row = (id: Figure['id'], label: string, now: number, then: number | undefined, show: (n: number) => string, o: { under?: string; thenUnder?: string; more?: 'good' | 'bad'; flow?: boolean; say?: (n: number) => string } = {}) => {
    const f: Figure = { id, label, now: show(now) };
    if (o.under) f.under = o.under;
    if (before) {
      f.then = then !== undefined ? show(then) : id === 'cold' && !before.whole ? 'no winter' : 'not noted';
      if (then !== undefined && o.thenUnder) f.thenUnder = o.thenUnder;
      const by = then === undefined ? 0 : now - then;
      if (then === undefined) f.change = '';
      else if (o.flow && !(a.whole && before.whole)) f.change = 'half a year then';
      else {
        f.change = by ? `${by > 0 ? '+' : '−'}${(o.say ?? String)(Math.abs(by))}` : '';
        f.tone = !by ? 'same' : (by > 0) === ((o.more ?? 'good') === 'good') ? 'good' : 'bad';
      }
    }
    out.push(f);
  };
  row('homes', 'Households', a.households, before?.households, String);
  // The king first; then whether there is enough in the box to pay everybody until Lady Day.
  const wants = (x: Account, was: boolean) => (x.owed ? `the king ${was ? 'was' : 'is'} owed ${money(x.owed)}` : x.review?.bill && x.closed < x.review.bill ? `${money(x.review.bill - x.closed)} short of the wages to Lady Day` : '');
  const [under, thenUnder] = [wants(a, false), before ? wants(before, true) : ''];
  if (s.setup.manor) row('silver', 'Silver at the close', a.closed, before?.closed, money, { say: money, ...(under ? { under } : {}), ...(thenUnder ? { thenUnder } : {}) });
  const food = foodOf(a);
  const fed = before && foodOf(before);
  row('food', 'Food made, less eaten', food.made - food.eaten, fed && fed.made - fed.eaten, n => (n ? `${Math.abs(n)} ${n > 0 ? 'over' : 'short'}` : 'level'), { flow: true, under: `${food.made} made, ${food.eaten} eaten${r?.quern ? `, and ${someOf(r.quern, 'oats')} ground by hand` : ''}`, ...(fed ? { thenUnder: `${fed.made} made, ${fed.eaten} eaten` } : {}) });
  if (r && r.heart >= 0) row('heart', 'Contentment, of 100', r.heart, b?.heart, String, { under: heartWord(r.heart).toLowerCase(), ...(b ? { thenUnder: heartWord(b.heart).toLowerCase() } : {}) });
  if (r) row('hands', 'Hands, and idle most days', r.hands, b?.hands, String, { under: `${r.idle || 'none'} idle`, ...(b ? { thenUnder: `${b.idle || 'none'} idle` } : {}) });
  // The sixth is whatever hurt most: raiders, then the dead, then the cold.
  const loss = lossOf(a);
  const lost = before && lossOf(before);
  if (s.guard && (loss.loads || lost?.loads || r?.burnt || b?.burnt || r?.dead || b?.dead)) {
    // The worst of it first, and the rest under it: silver where goods were lost, or roofs, or people.
    const told = (l: { loads: number; pence: number }, x: Review | undefined): string[] => {
      const all = [x?.dead ? `${x.dead} dead` : '', x?.burnt ? `${some(x.burnt, 'roof')} burnt` : ''].filter(Boolean);
      return l.loads ? [money(l.pence), [loads(l.loads), ...all].join(', ')] : all.length ? [all[0], all.slice(1).join(', ')] : [x ? 'nothing' : 'not noted', ''];
    };
    const [now, under] = told(loss, r);
    const f: Figure = { id: 'raids', label: 'Lost to raiders and fire', now, ...(under ? { under } : {}) };
    if (before) {
      const [then, thenUnder] = told(lost!, b);
      f.then = then;
      if (thenUnder) f.thenUnder = thenUnder;
      if (!r || !b) f.change = '';
      else if (!(a.whole && before.whole)) f.change = 'half a year then';
      else {
        // People come before roofs, and roofs before goods.
        const by: [number, (n: number) => string][] = [[r.dead - b.dead, n => `${n} dead`], [r.burnt - b.burnt, n => `${some(n, 'roof')} burnt`], [loss.pence - lost!.pence, money]];
        const most = by.find(x => x[0]);
        f.change = most ? `${Math.abs(most[0]) === most[0] ? '+' : '−'}${most[1](Math.abs(most[0]))}` : '';
        f.tone = !most ? 'same' : most[0] < 0 ? 'good' : 'bad';
      }
    }
    out.push(f);
  }
  else if (r && (r.dead || b?.dead)) row('dead', 'Dead of the sickness', r.dead, b?.dead, n => (n ? String(n) : 'nobody'), { more: 'bad' });
  else if (r && a.whole && !r.part) row('cold', 'Hearths cold last winter', r.cold, b && before!.whole && !b.part ? b.cold : undefined, n => (n ? String(n) : 'none'), { more: 'bad' });
  return out;
}

/** The year in a line: how many of the figures are better, and how many worse. */
export function verdict(f: readonly Figure[]): string {
  const n = (t: Figure['tone']) => f.filter(x => x.tone === t).length;
  const [up, down] = [n('good'), n('bad')];
  if (!up && !down) return 'Much as last year.';
  if (!down) return `Better than last year in ${few(up)} of these ${few(f.length)}, and worse in none.`;
  if (!up) return `Worse than last year in ${few(down)} of these ${few(f.length)}, and better in none.`;
  return `Better than last year in ${few(up)} of these ${few(f.length)}, and worse in ${few(down)}.`;
}
