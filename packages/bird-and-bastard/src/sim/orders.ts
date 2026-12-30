/**
 * The player's orders. `refusal` gives the reason an order cannot be carried out, in words for the screen;
 * `processAction` returns the same object when there is one (CLAUDE.md, invariant 2).
 */
import { adjacent } from './lattice';
import type { DaleMap } from './maps';
import { landOf, levelCap, spanFrom, tierName } from './growth';
import { doorOf, fieldsFor, siteProblem } from './build';
import { flagProblem, occupied, pathTicks, roadCanEnd, roadCanPass } from './route';
import { inStore, isStore } from './logistics';
import { draft, tell, waits } from './tick';
import { POLICY_IDS, answer, answerRefusal, kindSoon, tickOf, tooSoon } from './chapters';
import { fieldRefusal, isFieldOrder, mustering } from './abroad';
import { wing } from './wings';
import { schoolRefusal, sendToSchool, withHead } from './family';
import { advanceAll, isLandOrder, landOrder, landRefusal } from './realm';
import { hasMenOut } from './warmen';
import { isBargainOrder, matchOrder } from './rivalsseat';
import { isWarOrder, warOrder, warRefusal } from './war';
import { keepBook, ordered } from './review';
import { STORY, codaRefusal, cornIn, landing } from './pielbase';
import { money } from './money';
import { TENURE_IDS, pay } from './manor';
import { an, BUILDABLE, FLAG_CAP, GOODS, MAX_LEVEL, OPEN_GIFT, RENTS, RULES, TERMS_STAND, TOOLS, TRACK_STEPS, TRACK_TIER, WAGES, WAR_BUILDINGS, noStock } from './rules';
import type { Building, Flag, GameAction, GameState, Kind, Road } from './types';

export const MAX_ADVANCE = 2400;

/** What must be bought in to begin a building, in pence. */
export const toolsFor = (s: GameState, k: Kind) => (s.setup.manor && !ownTools(s, k) ? withHead(s, 'tools', TOOLS[k] ?? 0) : 0);
/** A dale with a smithy uses its own tools instead of the packmen's. A market's charter is still bought. */
export const ownTools = (s: GameState, k: Kind) => s.setup.growth && (TOOLS[k] ?? 0) > 0 && k !== 'market' && inStore(s, 'tools') > 0;
/** Whether this dale knows a building, and its tier opens it. */
export function closed(s: GameState, k: Kind): string | null {
  const tier = RULES[k].tier;
  const soon = kindSoon(s, k, tier !== undefined);
  if (soon) return soon;
  if (tier === undefined) return null;
  if (!s.setup.growth) return 'That is not known in this dale yet.';
  return s.tier < tier ? `That comes when the dale is ${an(tierName(tier).toLowerCase())}.` : null;
}

export function refusal(s: GameState, a: GameAction): string | null {
  if (a.type === 'TURN') return !s.saga || s.status !== 'ended' || s.result === 'lost' || s.saga.done || s.saga.chapter >= STORY ? 'There is no chapter to turn to.' : POLICY_IDS.includes(a.policy) ? null : 'Choose one of the three.';
  if (s.rivals && !matchOrder(a)) return 'There is no such thing to be said in a match.';
  if (a.type === 'CODA') return codaRefusal(s);
  if (a.type === 'CONTINUE' && s.saga && !s.saga.done) return 'The next chapter comes first.';
  if (a.type === 'CONTINUE') return s.status === 'ended' && s.result !== 'lost' ? null : 'There is nothing to carry on from.';
  if (s.status !== 'active') return !s.rivals ? 'This chapter is over.' : s.rivals.over ? 'The match is over.' : 'There is nobody left of your house to order.';
  const waiting = s.chapter.stage === 'warned' && s.chapter.choice === null;
  if (a.type === 'CHOOSE') return !waiting ? 'There is no choice to make.' : a.choice === 'shut' || a.choice === 'open' ? null : 'Choose one or the other.';
  if (waiting) return 'The dale is waiting on your word about the road.';
  if (a.type === 'ANSWER') return answerRefusal(s, a.ask, a.choice);
  if (s.saga?.ask) return 'An answer is waited for.';
  if (a.type === 'LANDING') return landing(s) ? wing('piel').landingRefusal(s, a.hide) : 'Nobody has landed that you have heard of.';
  if (isFieldOrder(a)) return fieldRefusal(s, a);
  // Until somebody is chosen nobody has gone: the gates can be shut, and the standing order changed.
  const called = mustering(s) || landing(s);
  if (waits(s) && !(called && (a.type === 'SHUT' || a.type === 'POSTURE'))) return landing(s) ? 'There is an army in Furness. Say first who hides and who stands.' : called ? 'Lathom is waiting for your answer: who is to go?' : 'You are away with your men.';
  if (a.type === 'SCHOOL') return s.family ? schoolRefusal(s, a.person, a.school) : 'There is no family in this game.';
  if (a.type === 'ADVANCE') return Number.isInteger(a.ticks) && a.ticks >= 1 && a.ticks <= MAX_ADVANCE ? null : 'Not a length of time.';
  const soon = tooSoon(s, a);
  if (soon) return soon;
  if (isLandOrder(a)) return landRefusal(s, a);
  if (isBargainOrder(a)) return s.rivals ? wing('rivals').bargainRefusal(s, a) : 'Nobody strikes such bargains in this dale.';
  if (isWarOrder(a)) return warRefusal(s, a);
  const m = landOf(s);
  const node = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < m.w * m.h;
  switch (a.type) {
    case 'PLACE':
      if (WAR_BUILDINGS.includes(a.kind) && kindSoon(s, a.kind, true)) return kindSoon(s, a.kind, true);
      if (!BUILDABLE.includes(a.kind) && !(s.setup.conflict && WAR_BUILDINGS.includes(a.kind))) return 'That cannot be built.';
      if (closed(s, a.kind)) return closed(s, a.kind);
      if (toolsFor(s, a.kind) > s.silver) return `The strongbox holds ${money(s.silver)}. ${an(RULES[a.kind].name.toLowerCase()).replace(/^a/, 'A')} needs ${money(toolsFor(s, a.kind))} for ${a.kind === 'mill' ? 'its stones' : a.kind === 'market' ? 'the king’s charter' : 'its gear'}.`;
      return node(a.node) ? siteProblem(m, occupied(s), s, a.kind, a.node) : 'Off the edge of the dale.';
    case 'RAISE': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!s.setup.growth) return 'Nothing is raised in this dale yet.';
      if (!b || !b.up) return 'There is nothing standing to raise.';
      if (b.kind === 'bridge' || b.kind === 'sheepfold' || b.kind === 'market' || b.kind === 'butts') return 'It is as good as it need be.';
      if (b.pile) return 'It is being raised already.';
      if (b.level >= MAX_LEVEL) return 'It is as fine as such a building can be.';
      return b.level >= levelCap(s.tier) ? `${an(tierName(s.tier).toLowerCase()).replace(/^a/, 'A')} can raise it no higher. The next tier will.` : null;
    }
    case 'CROP': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!s.setup.growth) return 'Only oats are sown in this dale.';
      if (!b || b.kind !== 'farm') return 'Nothing is sown there.';
      if (a.crop !== 'oats' && a.crop !== 'barley') return 'That will not grow here.';
      if (b.crop === a.crop) return 'That is its crop already.';
      return b.sown > 0 && b.up ? 'This year’s seed is in the ground. Change it after the harvest.' : null;
    }
    case 'MAKE': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!b || b.kind !== 'smithy') return 'There is no smith there.';
      if (a.make !== 'tools' && a.make !== 'arms') return 'He cannot make that.';
      return b.make === a.make ? 'He is making those already.' : null;
    }
    case 'TENURE': {
      const b = s.buildings.find(x => x.id === a.id);
      if (!s.setup.manor) return 'There are no tenures in this game.';
      if (!b || b.kind !== 'cottage' || b.adults < 1) return 'Nobody lives there to hold on any terms.';
      if (!TENURE_IDS.includes(a.tenure)) return 'There is no such tenure.';
      if (hasMenOut(s, b.id)) return 'A man of that house is at the levy. Speak of terms when he is home.';
      if (b.tenure === a.tenure) return 'He holds on those terms already.';
      return s.tick - b.since < TERMS_STAND && b.since > 0 ? 'His terms were set within the year, and stand until it is out.' : null;
    }
    case 'TERMS':
      if (!s.setup.manor) return 'There are no wages or rents in this game.';
      if (!Object.prototype.hasOwnProperty.call(WAGES, a.wage) || !Object.prototype.hasOwnProperty.call(RENTS, a.rent)) return 'Those are not terms.';
      if (s.saga?.marks.rents && s.tick < tickOf(1370) && RENTS[a.rent].share > RENTS.low.share) return 'You gave your word that rents would stay low until 1370.';
      if (s.saga?.marks.statute && a.wage === 'good' && s.tick < tickOf(1370)) return 'You have told the justices that you pay what the Statute allows. That holds until 1370.';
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
    case 'ROAD': return roadProblem(s, m, a.path);
    case 'SPACE': {
      const r = s.roads.find(x => x.id === a.road);
      if (!r) return 'There is no such path.';
      return spots(s, m, r).length ? null : 'There is no room for another flag along it.';
    }
    case 'TRACK': {
      const r = s.roads.find(x => x.id === a.road);
      if (!r) return 'There is no such path.';
      if (!s.setup.growth) return 'There are only plain paths in this dale.';
      if (r.track) return 'It is a stoned track already.';
      if (s.tier < TRACK_TIER) return `Tracks can be laid once the dale is ${an(tierName(TRACK_TIER).toLowerCase())}.`;
      return inStore(s, 'stone') < trackCost(r) ? `It takes ${trackCost(r)} ${trackCost(r) === 1 ? 'load' : 'loads'} of stone, and the stores hold ${inStore(s, 'stone')}.` : null;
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
      if (b.kind === 'pele' && b.up && (b.eat > 0 || s.guard?.shut)) return 'There are people shut up in it.';
      if (b.kind === 'bridge' && b.up && s.roads.some(r => r.path.some(n => b.span.includes(n)))) return 'Paths cross it. Take them up first.';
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

/** Why a path cannot be laid so, or null. */
export function roadProblem(s: GameState, m: DaleMap, p: readonly number[]): string | null {
  const node = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < m.w * m.h;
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

/** Order and clock alike: the next state, or the same object when the order is refused. */
export function processAction(s: GameState, a: GameAction): GameState {
  if (refusal(s, a) !== null) return s;
  if (a.type === 'ADVANCE') return advanceAll(s, a.ticks);
  if (s.field && isFieldOrder(a)) { const f = wing('field').onField(s, a); if (f) return f; }
  const d = draft(s);
  keepBook(d);
  carryOut(d, a);
  ordered(s, d, a);
  if (d.rivals?.post.length) wing('rivals').deliver(d);
  return d;
}

/** An order that has not been refused, on a draft. */
function carryOut(d: GameState, a: Exclude<GameAction, { type: 'ADVANCE' }>): void {
  const m = landOf(d);
  d.orders++;
  if (isLandOrder(a)) return landOrder(d, a);
  if (isBargainOrder(a)) return wing('rivals').bargainOrder(d, a);
  if (isWarOrder(a)) return warOrder(d, a);
  if (isFieldOrder(a)) return wing('field').fieldOrder(d, a);
  switch (a.type) {
    case 'ANSWER': answer(d, a.choice); break;
    case 'TURN': wing('story').passYears(d, a.policy); break;
    case 'CODA': wing('piel').openCoda(d); break;
    case 'LANDING': wing('piel').landed(d, a.hide); break;
    case 'SCHOOL': sendToSchool(d, a.person, a.school); break;
    case 'PLACE':
      if (ownTools(d, a.kind)) { d.buildings.find(b => isStore(b) && b.stock.tools > 0)!.stock.tools--; d.book.tools.used++; } else pay(d, 'tools', toolsFor(d, a.kind));
      place(d, m, a.kind, a.node); break;
    case 'TENURE': { const b = d.buildings.find(x => x.id === a.id)!; if (TENURE_IDS.indexOf(a.tenure) < TENURE_IDS.indexOf(b.tenure)) b.heart = Math.max(0, b.heart - 25); b.tenure = a.tenure; b.since = d.tick; break; }
    case 'RAISE': d.buildings.find(b => b.id === a.id)!.pile = noStock(); break;
    case 'CROP': d.buildings.find(b => b.id === a.id)!.crop = a.crop; break;
    case 'MAKE': d.buildings.find(b => b.id === a.id)!.make = a.make; break;
    case 'TERMS': d.terms.wage = a.wage; d.terms.rent = a.rent; break;
    case 'TRADE': d.trade[a.good] = { sell: a.sell, buy: a.buy }; break;
    case 'FLAG': setFlag(d, m, a.node); break;
    case 'ROAD': layRoad(d, m, a.path); break;
    case 'SPACE': {
      const r = d.roads.find(x => x.id === a.road)!;
      for (const n of spots(d, m, r)) setFlag(d, m, n);
      break;
    }
    case 'TRACK': {
      const r = d.roads.find(x => x.id === a.road)!;
      let n = trackCost(r);
      d.book.stone.used += n;
      for (const b of d.buildings) if (isStore(b)) { const k = Math.min(n, b.stock.stone); b.stock.stone -= k; n -= k; }
      r.track = true;
      r.len = pathTicks(m, r.path, true);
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
      // What there was in the barn when the story closed, for whoever goes on to Piel from a later day.
      if (d.saga?.done && d.saga.chapter === STORY) d.saga.marks['last:corn'] = cornIn(d);
      // The first chapter teaches with twelve buildings; past it, a dale with its manor may grow.
      if (d.setup.manor && !d.setup.growth) { d.setup = { ...d.setup, growth: true }; tell(d, 'The dale goes on, and may grow: there is a chapel to build, and sheep for the fell.', 'good'); } else tell(d, 'The dale goes on.');
      break;
  }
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
    id: d.nextId++, kind, node, flag: flag.id, up: false, done: 0, level: 1, pile: null, mason: 0, masonAt: 0, turn: 0, span: kind === 'bridge' ? spanFrom(m, door) : [], stock: noStock(), staff: 0, due: -1, on: true, first: false, out: [],
    homes: 0, adults: 0, health: 0, eat: 0, fire: 0, hungry: 0, cold: false, tenure: 'cottar', since: 0, heart: 0, crop: 'oats', make: 'tools', fields, sown: 0, reaped: 0, w0: 0, w1: 0,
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
    for (const l of [r.c?.load, r.c?.second]) if (l) f.goods.push(l);
    const one = road(d, m, r.a, f.id, r.path.slice(0, k + 1));
    const two = road(d, m, f.id, r.b, r.path.slice(k));
    one.pony = r.pony;
    if (r.track) for (const x of [one, two]) { x.track = true; x.len = pathTicks(m, x.path, true); }
    // The carrier keeps the half he is standing in; the other half calls a man of its own.
    if (r.c) {
      const mine = r.c.i <= k ? one : two;
      const i = r.c.i <= k ? r.c.i : r.c.i - k;
      mine.c = { ...r.c, i, to: i, t0: d.tick, t1: d.tick + 1, load: null, second: null, stuck: false, jam: 0 };
    }
    d.roads = d.roads.filter(x => x.id !== r.id);
  }
  return f;
}

/** Loads of stone to lay a path as a track. */
export const trackCost = (r: Pick<Road, 'path'>) => Math.ceil((r.path.length - 1) / TRACK_STEPS);

function road(d: GameState, m: DaleMap, a: number, b: number, path: number[]): Road {
  const r: Road = { id: d.nextId++, a, b, path, len: pathTicks(m, path), c: null, pony: false, track: false, w0: 0, w1: 0 };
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

export function takeUp(d: GameState, r: Road): void {
  // What the carrier had on his back is left at the nearer flag, over the usual eight if need be.
  for (const l of [r.c?.load, r.c?.second]) if (l) d.flags.find(f => f.id === (r.c!.i * 2 < r.path.length ? r.a : r.b))!.goods.push(l);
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
    for (const r of met) for (const l of [r.c?.load, r.c?.second]) if (l) keep.goods.push(l);
    const joined = road(d, m, from, to, [...first, ...second.slice(1)]);
    if (p.c || q.c) joined.c = { i: first.length - 1, to: first.length - 1, t0: d.tick, t1: d.tick + 1, load: null, second: null, busy: d.tick, stuck: false, jam: 0 };
    joined.pony = p.pony || q.pony;
    if (p.track && q.track) { joined.track = true; joined.len = pathTicks(m, joined.path, true); }
    d.roads = d.roads.filter(r => r.id !== p.id && r.id !== q.id);
    d.walkers = d.walkers.filter(w => !(w.role === 'carrier' && (w.to === p.id || w.to === q.id)));
  }
  d.flags = d.flags.filter(x => x.id !== f.id);
}

export function clear(d: GameState, b: Building): void {
  // Whatever lay inside goes out to the flag, and finds its way to a store.
  const f = d.flags.find(x => x.id === b.flag)!;
  for (const g of GOODS) for (let i = 0; i < b.stock[g] + (b.pile?.[g] ?? 0); i++) f.goods.push({ g, to: 0 });
  for (const g of b.out) f.goods.push({ g, to: 0 });
  d.buildings = d.buildings.filter(x => x.id !== b.id);
  d.walkers = d.walkers.filter(w => w.role === 'carrier' || w.to !== b.id);
}
