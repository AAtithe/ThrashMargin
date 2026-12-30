/**
 * The figures at the head of the year's review, and the year in a line. Only its page asks for them (components/YearReview.tsx), so they are kept from what the first screen of play
 * must fetch; what the reeve notes and finds is in review.ts.
 */
import { heartWord } from './manor';
import { money } from './money';
import { few, foodOf, loads, some } from './review';
import { PRICE, someOf } from './rules';
import type { Account, GameState, Review } from './types';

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
