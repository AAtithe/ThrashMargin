/**
 * The Michaelmas account (dalegarth-design.md §9): charge and discharge, the stock, the one thing that held the
 * dale back, and a question. The money and the stock are made up from running books, so they balance because the
 * dale does. The constraint is measured: every IDLE_EVERY ticks, each workplace standing idle for a reason, whose
 * work was wanted, is put down to its cause, and a cause is followed back to where it began. A bakehouse without
 * meal because the mill has no miller is a want of hands, not of meal.
 */
import { GOES_OUT, errand, inSeason } from './work';
import { hasWork, inStore, isStore, lacking, onTheWay, robbed, staffWanted } from './logistics';
import { homesIn as households } from './growth';
import { landOf } from './growth';
import { IN, OUT, wageBill } from './manor';
import { foodOf, handsNow, reviewOf, turnBook } from './review';
import { occupied, type Net } from './route';
import { roadLoad } from './roads';
import { FLAG_CAP, FOOD, GOODS, GOOD_NAME, IDLE_EVERY, OUT_TICKS, PRICE, RECIPES, RULES, SEASON, WORK_TICKS, YEAR, makes, yearOf } from './rules';
import { copyRaidBook, loadsOf } from './warrules';
import { money } from './money';
import type { Account, Building, GameState, Good, IdleLine, Road, Snapshot, StockLine } from './types';

/** Years of accounts that are kept. */
export const ACCOUNTS_KEPT = 10;

export type CauseKind = IdleLine['kind'];
export interface Cause { kind: CauseKind; good: Good | null; road: number }
const cause = (kind: CauseKind, good: Good | null = null, road = 0): Cause => ({ kind, good, road });

/** Whether the dale is short enough of a good for its want to matter. An idle mill beside a full store costs nothing. */
export function isWanted(s: GameState, g: Good): boolean {
  const n = households(s);
  if (g === 'boards') return inStore(s, 'boards') < 8;
  if (g === 'timber') return inStore(s, 'timber') < 6;
  if (g === 'stone') return inStore(s, 'stone') < 6;
  if (g === 'peat') return inStore(s, 'peat') < n + 4;
  if (g === 'oats' || FOOD.includes(g)) return FOOD.reduce((t, f) => t + inStore(s, f), 0) < n * 2;
  // Everything else is for making other things, for feasts or for sale: a small stock is enough.
  return inStore(s, g) < 6;
}

/** What a load left at a flag, or stuck behind one, is waiting for. */
function onPath(s: GameState, net: Net, r: Road): Cause | null {
  if (!r.c) return s.walkers.some(w => w.role === 'carrier' && w.to === r.id) ? null : cause('hands');
  return roadLoad(s, r, net).level === 'full' ? cause('path', null, r.id) : null;
}

/** Why a workplace is doing nothing, followed back to where the trouble began; null when it is working or resting. */
export function holdUp(s: GameState, net: Net, b: Building, depth = 0): Cause | null {
  const gives = RULES[b.kind].gives;
  if (!gives || !b.up || !b.on || depth > 4) return null;
  if (b.out.length) {
    const f = net.flag(b.flag)!;
    if (f.goods.length < FLAG_CAP) return null;
    // A full door: whichever path has the most waiting is the one that cannot keep up.
    const worst = net.roadsAt(f.id).slice().sort((p, q) => roadLoad(s, q, net).waiting - roadLoad(s, p, net).waiting || p.id - q.id)[0];
    return worst ? onPath(s, net, worst) ?? cause('path', null, worst.id) : cause('path');
  }
  if (!inSeason(b, s.tick)) return null;
  if (robbed(s, b)) return null;
  const recipe = !!RECIPES[b.kind];
  if (recipe && b.sown !== 1) {
    const g = lacking(b);
    if (g) {
      if (onTheWay(s)(b.id, g)) {
        for (const f of s.flags) {
          const l = f.goods.find(x => x.g === g && x.to === b.id);
          const r = l ? net.way(f.id, l) : null;
          const c = r && onPath(s, net, r);
          if (c) return c;
        }
        return null;
      }
      const store = s.buildings.find(x => isStore(x) && x.stock[g] > 0);
      if (store) {
        const r = net.next(store.flag, b.flag);
        return r ? onPath(s, net, r) : cause('path');
      }
      const makers = s.buildings.filter(x => x.up && makes(x.kind, g));
      if (!makers.length) return cause('none', g);
      for (const x of makers) { const c = holdUp(s, net, x, depth + 1); if (c) return c; }
      return cause('more', g);
    }
  }
  if (!hasWork(s, b)) return null;
  if (s.guard?.shut) return cause('hands');
  if (b.staff < 1) return s.walkers.some(w => w.role === 'worker' && w.to === b.id) ? null : cause('hands');
  if (b.kind === 'farm') return b.staff < staffWanted(s, b) && !s.walkers.some(w => w.role === 'worker' && w.to === b.id) ? cause('hands') : null;
  if (GOES_OUT.has(b.kind) && !s.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id) && errand(s, landOf(s), occupied(s), b) === null) return cause('spent', gives);
  return null;
}

/** Hundredths of a load that a workplace would have made in the time between two looks. */
export const lostIn = (b: Building) => Math.floor((IDLE_EVERY * 100) / (WORK_TICKS[b.kind] ?? OUT_TICKS));

/** One look round the dale, added to the year's tally. */
export function lookRound(s: GameState, net: Net): void {
  handsNow(s);
  // Asked of many buildings, answered once for each good.
  const short = new Map<Good, boolean>();
  const wanted = (g: Good) => { let y = short.get(g); if (y === undefined) short.set(g, (y = isWanted(s, g))); return y; };
  for (const b of s.buildings) {
    const gives = RULES[b.kind].gives;
    if (!gives || !b.up || !wanted(gives)) continue;
    const c = holdUp(s, net, b);
    if (!c) continue;
    let line = s.idle.find(x => x.kind === c.kind && x.good === c.good && x.road === c.road);
    if (!line) { line = { kind: c.kind, good: c.good, road: c.road, lost: 0, ticks: 0 }; s.idle.push(line); }
    line.lost += lostIn(b);
    line.ticks += IDLE_EVERY;
  }
}

export function snapshot(s: GameState): Snapshot {
  const book = {} as Snapshot['book'];
  for (const g of GOODS) book[g] = { ...s.book[g] };
  return { tick: s.tick, silver: s.silver, purse: { ...s.purse }, book, ...(s.guard?.raid ? { raid: copyRaidBook(s.guard.raid) } : {}) };
}

/** The path nearest a door, named by the building there. */
export function roadName(s: GameState, id: number): string {
  const r = s.roads.find(x => x.id === id);
  if (!r) return 'a path since taken up';
  const at = s.buildings.filter(b => b.flag === r.a || b.flag === r.b).sort((p, q) => Number(p.kind === 'cottage') - Number(q.kind === 'cottage') || p.id - q.id)[0];
  return at ? `the path at the ${RULES[at.kind].name.toLowerCase().replace('austhwaite ', '')} door` : 'a path in the middle of the dale';
}

const loads = (hundredths: number) => { const n = Math.max(1, Math.round(hundredths / 100)); return `${n} ${n === 1 ? 'load' : 'loads'}`; };
const days = (ticks: number) => Math.round((ticks * 365) / YEAR);

function found(s: GameState, l: IdleLine): string {
  const cost = loads(l.lost);
  const stood = `${days(l.ticks)} days’ work stood idle`;
  switch (l.kind) {
    case 'hands': return `Want of hands. ${stood} with nobody to do it, and ${cost} went unmade.${s.guard && s.guard.served >= SEASON / 4 ? ' Some of them were at the levy.' : ''}`;
    case 'path': return `${l.road ? roadName(s, l.road).replace(/^t/, 'T').replace(/^a/, 'A') : 'A door with no path'}. It could not carry what was asked of it: ${stood}, and ${cost} went unmade.`;
    case 'none': return `No ${GOOD_NAME[l.good!]}. Nobody in the dale makes it: ${stood}, and ${cost} went unmade.`;
    case 'more': return `Too little ${GOOD_NAME[l.good!]}. Those who make it made all they could: ${stood} for want of more, and ${cost} went unmade.`;
    case 'spent': return `${l.good === 'timber' ? 'The wood is felled out' : l.good === 'stone' ? 'The outcrop is worked out' : `No more ${GOOD_NAME[l.good!]} within reach`}. ${stood}, and ${cost} went unmade.`;
  }
}

/**
 * The one question for the year to come. Bread first, then debts, and then whatever held the dale back. It is only a
 * question: the figures it turns on, and what held the dale back, stand just above it on the page. Never an instruction.
 */
export function askOf(s: GameState, a: Account, top: IdleLine | null): string {
  const food = foodOf(a);
  // Another year like this one would empty the stores. The first account has no harvest in it, and proves nothing.
  if (a.whole && food.eaten > food.made && food.left < food.eaten - food.made) return 'Where is next year’s bread to come from?';
  if (a.review?.quern) return s.buildings.some(b => b.kind === 'mill' && b.up) ? 'Why is corn ground by hand, when there is a mill for it?' : 'When is there to be a mill, and no more corn ground by hand?';
  if (s.setup.manor) {
    if (a.owed > 0) return 'How is the king to be paid what he is owed?';
    const wages = wageBill(s);
    if (wages > a.closed) return `How are the next wages to be paid, which come to ${money(wages)}?`;
  }
  const idle = a.review?.idle ?? 0;
  if (!top) return idle > 1 && idle * 4 >= a.review!.hands ? 'What work is there for those who stand idle?' : 'What would you ask of the dale next?';
  const g = top.good ? GOOD_NAME[top.good] : '';
  const is = /s$/.test(g) ? 'Are' : 'Is';
  switch (top.kind) {
    case 'hands':
      if (s.guard && s.guard.served >= SEASON / 4) return 'How long are the men to be kept at the levy?';
      return s.buildings.some(b => b.kind === 'cottage' && b.up && b.level > b.homes) ? 'What would bring people in, while there are roofs with nobody under them?' : 'Which work is to wait, or where are more hands to live?';
    case 'path': return top.road ? 'How is more to be got along that path?' : 'By what way are goods to reach that door?';
    case 'none': return s.setup.manor ? `${is} ${g} to be made here, had of the packmen, or done without?` : `${is} ${g} to be made here, or done without?`;
    case 'more': return `${/s$/.test(g) ? 'Are there' : 'Is there'} to be more ${g}, or less that needs ${/s$/.test(g) ? 'them' : 'it'}?`;
    case 'spent': return `Where ${is.toLowerCase()} ${g} to come from now?`;
  }
}

/** The dearest cause of the year, or null when nothing cost as much as a load. */
export const dearest = (idle: readonly IdleLine[]): IdleLine | null => {
  const top = idle.slice().sort((p, q) => q.lost - p.lost)[0];
  return top && top.lost >= 100 ? top : null;
};

/** What raids did to the stock in the year, or nothing. */
export function raidsOf(stock: readonly StockLine[]): string {
  const of = (how: 'taken' | 'lost' | 'won') => stock.reduce((n, l) => n + (l[how] ?? 0), 0);
  const worth = (how: 'taken' | 'lost' | 'won') => money(stock.reduce((n, l) => n + (l[how] ?? 0) * PRICE[l.good], 0));
  const l = (n: number) => `${n} ${n === 1 ? 'load' : 'loads'}`;
  const out: string[] = [];
  if (of('taken')) out.push(`Raiders had ${l(of('taken'))} of us, worth ${worth('taken')}, and paid for none.`);
  if (of('lost')) out.push(`${of('lost') === 1 ? 'One load' : l(of('lost'))}, worth ${worth('lost')}, ${of('lost') === 1 ? 'was' : 'were'} burnt or left on the field.`);
  if (of('won')) out.push(`We had ${l(of('won'))}, worth ${worth('won')}, by the strong hand.`);
  return out.join(' ');
}

/** Make up the account from the books since the last one, and open the next. */
export function makeUpAccount(s: GameState): Account {
  const from = s.since;
  const top = dearest(s.idle);
  const last = s.accounts[s.accounts.length - 1];
  let since = '';
  if (last?.held) {
    const h = last.held;
    const now = s.idle.find(x => x.kind === h.kind && x.good === h.good && x.road === h.road)?.lost ?? 0;
    const what = h.kind === 'hands' ? 'want of hands' : h.kind === 'path' ? 'that path' : h.kind === 'spent' ? 'ground worked out' : `want of ${GOOD_NAME[h.good!]}`;
    since = `Last year ${what} cost us ${loads(h.lost)}. This year it cost ${now >= 50 ? loads(now) : 'nothing'}.`;
  }
  const purse = {} as Account['purse'];
  for (const k of [...IN, ...OUT]) purse[k] = s.purse[k] - from.purse[k];
  const war = (how: 'taken' | 'lost' | 'won', g: Good) => loadsOf(s.guard?.raid, how, g) - loadsOf(from.raid, how, g);
  const stock = GOODS.map((g): StockLine => {
    const a = from.book[g];
    const b = s.book[g];
    const had = a.open + a.made + a.in - a.used - a.sold;
    const line: StockLine = { good: g, had, made: b.made - a.made + (b.open - a.open), in: b.in - a.in, used: b.used - a.used, sold: b.sold - a.sold, left: 0 };
    for (const how of ['taken', 'lost', 'won'] as const) { const n = war(how, g); if (n) line[how] = n; }
    return { ...line, left: line.had + line.made + line.in - line.used - line.sold };
  }).filter(l => l.had || l.made || l.in || l.used || l.sold || l.left);
  const account: Account = {
    year: yearOf(s.tick), tick: s.tick, whole: s.tick - from.tick >= YEAR, opened: from.silver, purse, closed: s.silver, owed: s.owed, stock,
    households: households(s), held: top, text: top ? found(s, top) : 'Nothing I could find. Nobody stood idle whose work was wanted.', ask: '', since,
  };
  const raids = raidsOf(stock);
  if (raids) account.raids = raids;
  const review = reviewOf(s, account);
  if (review) account.review = review;
  account.ask = askOf(s, account, top);
  s.accounts.push(account);
  if (s.accounts.length > ACCOUNTS_KEPT) s.accounts.shift();
  turnBook(s, account);
  s.since = snapshot(s);
  s.idle = [];
  return account;
}
