/**
 * The player's orders. `refusal` gives the reason an order cannot be carried out, in words for the screen;
 * `processAction` returns the same object when there is one (CLAUDE.md, invariant 2).
 */
import { adjacent } from './lattice';
import { mapFor, type DaleMap } from './maps';
import { doorOf, fieldsFor, siteProblem } from './build';
import { flagProblem, occupied, pathTicks, roadCanEnd, roadCanPass } from './route';
import { isStore } from './logistics';
import { advance, draft, tell } from './tick';
import { money } from './money';
import { TENURE_IDS, pay } from './manor';
import { BUILDABLE, FLAG_CAP, GOODS, OPEN_GIFT, RENTS, RULES, TERMS_STAND, TOOLS, WAGES, noStock } from './rules';
import type { Building, Flag, GameAction, GameState, Kind, Road } from './types';

export const MAX_ADVANCE = 2400;

/** What must be bought in to begin a building, in pence. */
export const toolsFor = (s: Pick<GameState, 'setup'>, k: Kind) => (s.setup.manor ? TOOLS[k] ?? 0 : 0);

export function refusal(s: GameState, a: GameAction): string | null {
  if (a.type === 'CONTINUE') return s.status === 'ended' && s.result !== 'lost' ? null : 'There is nothing to carry on from.';
  if (s.status !== 'active') return 'This chapter is over.';
  const waiting = s.chapter.stage === 'warned' && s.chapter.choice === null;
  if (a.type === 'CHOOSE') return !waiting ? 'There is no choice to make.' : a.choice === 'shut' || a.choice === 'open' ? null : 'Choose one or the other.';
  if (waiting) return 'The dale is waiting on your word about the road.';
  if (a.type === 'ADVANCE') return Number.isInteger(a.ticks) && a.ticks >= 1 && a.ticks <= MAX_ADVANCE ? null : 'Not a length of time.';
  const m = mapFor(s.seed, s.setup.size);
  const node = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < m.w * m.h;
  switch (a.type) {
    case 'PLACE':
      if (!BUILDABLE.includes(a.kind)) return 'That cannot be built.';
      if (toolsFor(s, a.kind) > s.silver) return `The strongbox holds ${money(s.silver)}. A ${RULES[a.kind].name.toLowerCase()} needs ${money(toolsFor(s, a.kind))} for ${a.kind === 'mill' ? 'its stones' : 'its gear'}.`;
      return node(a.node) ? siteProblem(m, occupied(s), s, a.kind, a.node) : 'Off the edge of the dale.';
    case 'TENURE': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!s.setup.manor) return 'There are no tenures in this game.';
      if (!b || b.kind !== 'cottage' || b.adults < 1) return 'Nobody lives there to hold on any terms.';
      if (!TENURE_IDS.includes(a.tenure)) return 'There is no such tenure.';
      if (b.tenure === a.tenure) return 'He holds on those terms already.';
      return s.tick - b.since < TERMS_STAND && b.since > 0 ? 'His terms were set within the year, and stand until it is out.' : null;
    }
    case 'TERMS':
      if (!s.setup.manor) return 'There are no wages or rents in this game.';
      if (!Object.prototype.hasOwnProperty.call(WAGES, a.wage) || !Object.prototype.hasOwnProperty.call(RENTS, a.rent)) return 'Those are not terms.';
      return s.terms.wage === a.wage && s.terms.rent === a.rent ? 'Those are the terms already.' : null;
    case 'TRADE': {
      if (!s.setup.manor) return 'No packmen come in this game.';
      if (!GOODS.includes(a.good)) return 'They do not deal in that.';
      const whole = (n: unknown, least: number) => typeof n === 'number' && Number.isInteger(n) && n >= least && n <= 99;
      if (!whole(a.sell, -1) || !whole(a.buy, 0)) return 'Not a number of loads.';
      if (a.sell >= 0 && a.buy > a.sell) return 'You would be buying what you had just sold.';
      return s.trade[a.good].sell === a.sell && s.trade[a.good].buy === a.buy ? 'Those are your orders already.' : null;
    }
    case 'FLAG':
      return node(a.node) ? flagProblem(m, occupied(s), a.node) : 'Off the edge of the dale.';
    case 'ROAD': {
      const p = a.path;
      if (!Array.isArray(p) || !p.every(node)) return 'That is not a path.';
      if (p.length < 3) return 'A path is at least two steps long.';
      if (new Set(p).size !== p.length) return 'A path cannot cross itself.';
      const o = occupied(s);
      for (let i = 1; i < p.length; i++) if (!adjacent(m, p[i - 1], p[i])) return 'A path goes one step at a time.';
      for (const end of [p[0], p[p.length - 1]]) if (!roadCanEnd(m, o, end)) return flagProblem(m, o, end) ?? 'No flag can stand at its end.';
      for (let i = 1; i < p.length - 1; i++) if (!roadCanPass(m, o, p[i])) return 'Something is in the way.';
      if (adjacent(m, p[0], p[p.length - 1])) return 'Its two flags would stand too close together.';
      return null;
    }
    case 'SPACE': {
      const r = s.roads.find(x => x.id === a.road);
      if (!r) return 'There is no such path.';
      return spots(s, m, r).length ? null : 'There is no room for another flag along it.';
    }
    case 'REMOVE_ROAD':
      return s.roads.some(r => r.id === a.road) ? null : 'There is no such path.';
    case 'REMOVE_FLAG': {
      const f = s.flags.find(x => x.id === a.flag);
      if (!f) return 'There is no such flag.';
      if (s.buildings.some(b => b.flag === f.id)) return 'It stands at a building’s door.';
      const n = s.roads.filter(r => r.a === f.id || r.b === f.id);
      if (n.length === 2 && n[0].a + n[0].b !== n[1].a + n[1].b) return null;
      if (n.length) return 'Paths meet here. Take up the paths first.';
      return f.goods.length ? 'Goods are waiting at it.' : null;
    }
    case 'DEMOLISH': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!b) return 'There is no such building.';
      if (b.kind === 'hall') return 'This is your house.';
      if (b.adults > 0) return 'A household lives here.';
      if (isStore(b) && GOODS.reduce((n, g) => n + b.stock[g], 0) > FLAG_CAP) return 'It is too full to clear. Stop goods coming to it first.';
      return null;
    }
    case 'WORK': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!b || typeof a.on !== 'boolean') return 'There is no such building.';
      if (!b.up || !RULES[b.kind].staff) return 'Nobody works here.';
      return b.on === a.on ? 'It is so already.' : null;
    }
    case 'FIRST': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!b || typeof a.first !== 'boolean') return 'There is no such building.';
      if (b.up && !RULES[b.kind].staff) return 'It needs nothing sent.';
      return b.first === a.first ? 'It is so already.' : null;
    }
    default:
      return 'That is not an order.';
  }
}

/** Order and clock alike: the next state, or the same object when the order is refused. */
export function processAction(s: GameState, a: GameAction): GameState {
  if (refusal(s, a) !== null) return s;
  if (a.type === 'ADVANCE') return advance(s, a.ticks);
  const d = draft(s);
  const m = mapFor(d.seed, d.setup.size);
  d.orders++;
  switch (a.type) {
    case 'PLACE': pay(d, 'tools', toolsFor(d, a.kind)); place(d, m, a.kind, a.node); break;
    case 'TENURE': { const b = d.buildings.find(x => x.id === a.id)!; if (TENURE_IDS.indexOf(a.tenure) < TENURE_IDS.indexOf(b.tenure)) b.heart = Math.max(0, b.heart - 25); b.tenure = a.tenure; b.since = d.tick; break; }
    case 'TERMS': d.terms.wage = a.wage; d.terms.rent = a.rent; break;
    case 'TRADE': d.trade[a.good] = { sell: a.sell, buy: a.buy }; break;
    case 'FLAG': setFlag(d, m, a.node); break;
    case 'ROAD': layRoad(d, m, a.path); break;
    case 'SPACE': {
      const r = d.roads.find(x => x.id === a.road)!;
      for (const n of spots(d, m, r)) setFlag(d, m, n);
      break;
    }
    case 'REMOVE_ROAD': takeUp(d, d.roads.find(r => r.id === a.road)!); break;
    case 'REMOVE_FLAG': liftFlag(d, m, d.flags.find(f => f.id === a.flag)!); break;
    case 'DEMOLISH': clear(d, d.buildings.find(b => b.id === a.id)!); break;
    case 'WORK': d.buildings.find(b => b.id === a.id)!.on = a.on; break;
    case 'FIRST': d.buildings.find(b => b.id === a.id)!.first = a.first; break;
    case 'CHOOSE': {
      d.chapter.choice = a.choice;
      if (a.choice === 'open') {
        const hall = d.buildings.find(b => b.kind === 'hall')!;
        for (const g of GOODS) { const n = OPEN_GIFT[g] ?? 0; hall.stock[g] += n; d.book[g].in += n; }
        tell(d, 'The road stays open. The packmen trade well: 8 loads of bread and 8 of boards.');
      } else tell(d, 'The road is shut. Nobody comes in, and nobody new will settle until it is over.');
      break;
    }
    case 'CONTINUE':
      d.status = 'active';
      tell(d, 'The dale goes on.');
      break;
  }
  return d;
}

// ---------------------------------------------------------------------------------------------
// The changes themselves, on a draft. state.ts raises the first hamlet with the same ones.

/** Trees and saplings on a node are cleared to make room. */
function clearGround(d: GameState, nodes: readonly number[]): void {
  for (const n of nodes) if (d.trees[n] === '1') d.trees = `${d.trees.slice(0, n)}0${d.trees.slice(n + 1)}`;
  if (d.saplings.length) d.saplings = d.saplings.filter(p => !nodes.includes(p[0]));
}

export function place(d: GameState, m: DaleMap, kind: Kind, node: number): Building {
  const door = doorOf(m, node);
  const flag = occupied(d).flag.get(door) ?? setFlag(d, m, door);
  const fields = kind === 'farm' ? fieldsFor(m, occupied(d), d, node) : [];
  const b: Building = {
    id: d.nextId++, kind, node, flag: flag.id, up: false, done: 0, stock: noStock(), staff: 0, due: -1, on: true, first: false, out: [],
    adults: 0, health: 0, eat: 0, fire: 0, hungry: 0, cold: false, tenure: 'cottar', since: 0, heart: 0, fields, sown: 0, reaped: 0, w0: 0, w1: 0,
  };
  d.buildings.push(b);
  clearGround(d, [node, ...fields]);
  return b;
}

/** Set a flag; in the middle of a road it makes two roads of one. */
export function setFlag(d: GameState, m: DaleMap, node: number): Flag {
  const f: Flag = { id: d.nextId++, node, goods: [] };
  const r = occupied(d).road.get(node);
  d.flags.push(f);
  clearGround(d, [node]);
  if (r) {
    const k = r.path.indexOf(node);
    if (r.c?.load) f.goods.push(r.c.load);
    const one = road(d, m, r.a, f.id, r.path.slice(0, k + 1));
    const two = road(d, m, f.id, r.b, r.path.slice(k));
    // The carrier keeps the half he is standing in; the other half calls a man of its own.
    if (r.c) {
      const mine = r.c.i <= k ? one : two;
      const i = r.c.i <= k ? r.c.i : r.c.i - k;
      mine.c = { ...r.c, i, to: i, t0: d.tick, t1: d.tick + 1, load: null, stuck: false };
    }
    d.roads = d.roads.filter(x => x.id !== r.id);
  }
  return f;
}

function road(d: GameState, m: DaleMap, a: number, b: number, path: number[]): Road {
  const r: Road = { id: d.nextId++, a, b, path, len: pathTicks(m, path), c: null, w0: 0, w1: 0 };
  d.roads.push(r);
  return r;
}

export function layRoad(d: GameState, m: DaleMap, path: readonly number[]): Road {
  const flagAt = (n: number) => occupied(d).flag.get(n) ?? setFlag(d, m, n);
  const a = flagAt(path[0]);
  const b = flagAt(path[path.length - 1]);
  clearGround(d, path);
  return road(d, m, a.id, b.id, path.slice());
}

/** Every second step along a road where another flag may stand. */
export function spots(s: GameState, m: DaleMap, r: Road): number[] {
  const o = occupied(s);
  const out: number[] = [];
  let last = 0;
  for (let i = 2; i <= r.path.length - 3; i++) {
    if (i - last < 2 || flagProblem(m, o, r.path[i]) !== null || out.some(n => adjacent(m, n, r.path[i]))) continue;
    out.push(r.path[i]);
    last = i;
  }
  return out;
}

function takeUp(d: GameState, r: Road): void {
  // What the carrier had on his back is left at the nearer flag, over the usual eight if need be.
  if (r.c?.load) d.flags.find(f => f.id === (r.c!.i * 2 < r.path.length ? r.a : r.b))!.goods.push(r.c.load);
  d.roads = d.roads.filter(x => x.id !== r.id);
  d.walkers = d.walkers.filter(w => !(w.role === 'carrier' && w.to === r.id));
}

function liftFlag(d: GameState, m: DaleMap, f: Flag): void {
  const met = d.roads.filter(r => r.a === f.id || r.b === f.id);
  if (met.length === 2) {
    const [p, q] = met;
    const first = p.b === f.id ? p.path : p.path.slice().reverse();
    const second = q.a === f.id ? q.path : q.path.slice().reverse();
    const from = p.b === f.id ? p.a : p.b;
    const to = q.a === f.id ? q.b : q.a;
    const keep = d.flags.find(x => x.id === from)!;
    keep.goods.push(...f.goods);
    for (const r of met) if (r.c?.load) keep.goods.push(r.c.load);
    const joined = road(d, m, from, to, [...first, ...second.slice(1)]);
    if (p.c || q.c) joined.c = { i: first.length - 1, to: first.length - 1, t0: d.tick, t1: d.tick + 1, load: null, busy: d.tick, stuck: false };
    d.roads = d.roads.filter(r => r.id !== p.id && r.id !== q.id);
    d.walkers = d.walkers.filter(w => !(w.role === 'carrier' && (w.to === p.id || w.to === q.id)));
  }
  d.flags = d.flags.filter(x => x.id !== f.id);
}

function clear(d: GameState, b: Building): void {
  // Whatever lay inside goes out to the flag, and finds its way to a store.
  const f = d.flags.find(x => x.id === b.flag)!;
  for (const g of GOODS) for (let i = 0; i < b.stock[g]; i++) f.goods.push({ g, to: 0 });
  for (const g of b.out) f.goods.push({ g, to: 0 });
  d.buildings = d.buildings.filter(x => x.id !== b.id);
  d.walkers = d.walkers.filter(w => w.role === 'carrier' || w.to !== b.id);
}
