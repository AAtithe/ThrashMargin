/** An order as it comes from another browser: read field by field, so that nothing but an order reaches the rules, and nothing in it is of the wrong sort. */
import { GOODS, RULES } from './rules';
import { termsFrom } from './rivalsbargain';
import type { GameAction, Good, Kind, Men } from './types';

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= 1_000_000;
const flag = (b: unknown): b is boolean => typeof b === 'boolean';
const good = (g: unknown): g is Good => (GOODS as readonly unknown[]).includes(g);
const kind = (k: unknown): k is Kind => typeof k === 'string' && Object.prototype.hasOwnProperty.call(RULES, k);
const word = (w: unknown): w is string => typeof w === 'string' && w.length < 20;
const wholes = (l: unknown, most: number): l is number[] => Array.isArray(l) && l.length <= most && l.every(whole);
const men = (m: unknown): Men | null => {
  const x = m as Men | null;
  return x && typeof x === 'object' && [x.bill, x.bow, x.horse].every(n => whole(n) && n >= 0 && n < 1000) ? { bill: x.bill, bow: x.bow, horse: x.horse } : null;
};

export function cleanAction(raw: unknown): GameAction | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  const make = (ok: boolean, x: Record<string, unknown>): GameAction | null => (ok ? ({ type: a.type, ...x } as unknown as GameAction) : null);
  const { id, node, road, manor, house, on } = a;
  switch (a.type) {
    case 'ADVANCE': return make(whole(a.ticks), { ticks: a.ticks });
    case 'PLACE': return make(kind(a.kind) && whole(node), { kind: a.kind, node });
    case 'ROAD': return wholes(a.path, 400) ? make(true, { path: a.path.slice() }) : null;
    case 'FLAG': case 'POST': return make(whole(node), { node });
    case 'SPACE': case 'REMOVE_ROAD': case 'TRACK': return make(whole(road), { road });
    case 'REMOVE_FLAG': return make(whole(a.flag), { flag: a.flag });
    case 'DEMOLISH': case 'RAISE': return make(whole(id), { id });
    case 'WORK': return make(whole(id) && flag(on), { id, on });
    case 'FIRST': return make(whole(id) && flag(a.first), { id, first: a.first });
    case 'TENURE': return make(whole(id) && word(a.tenure), { id, tenure: a.tenure });
    case 'TERMS': return make(word(a.wage) && word(a.rent), { wage: a.wage, rent: a.rent });
    case 'TRADE': return make(good(a.good) && whole(a.sell) && whole(a.buy), { good: a.good, sell: a.sell, buy: a.buy });
    case 'CROP': return make(whole(id) && word(a.crop), { id, crop: a.crop });
    case 'MAKE': return make(whole(id) && word(a.make), { id, make: a.make });
    case 'WALL': case 'BUY': case 'LEASE': case 'QUIT': case 'SUE': case 'DROP': return make(whole(manor), { manor });
    case 'COUNSEL': return make(whole(manor) && flag(on), { manor, on });
    case 'MARRY': case 'SETTLE': case 'ARBITRATE': case 'BREAK': return make(whole(house), { house });
    case 'GIFT': return make(whole(house) && (a.good === null || good(a.good)) && whole(a.n), { house, good: a.good, n: a.n });
    case 'LEVY': { const m = men(a.men); return m && (a.manors === null || wholes(a.manors, 60)) ? make(true, { men: m, manors: a.manors && (a.manors as number[]).slice() }) : null; }
    case 'STAND_DOWN': return make(true, {});
    case 'POSTURE': return make(word(a.posture), { posture: a.posture });
    case 'SHUT': return make(flag(a.shut), { shut: a.shut });
    case 'RAID': { const m = men(a.men); return m ? make(whole(house) && whole(a.target) && word(a.aim), { house, target: a.target, men: m, aim: a.aim }) : null; }
    case 'CHASE': { const m = men(a.men); return m ? make(whole(a.band), { band: a.band, men: m }) : null; }
    case 'RELIEVE': { const m = men(a.men); return m ? make(whole(a.siege), { siege: a.siege, men: m }) : null; }
    case 'RECALL': return make(whole(a.band), { band: a.band });
    case 'OFFER': { const terms = termsFrom(a.terms); return terms && whole(house) ? make(true, { house, terms }) : null; }
    case 'TAKE': case 'REFUSE': case 'WITHDRAW': return make(whole(a.bargain), { bargain: a.bargain });
    default: return null;
  }
}
