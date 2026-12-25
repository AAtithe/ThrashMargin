/**
 * Why is it idle? One plain sentence for every building and road, worked out from the state and nothing
 * else (dalegarth-design.md §7: a requirement of the first playable build). A stalled dale must always
 * be able to say why, and scripts/drive.ts holds it to that.
 */
import { mapFor } from './maps';
import { errand, inSeason, isHome } from './tick';
import { network, occupied, type Net } from './route';
import { busyHands, hasWork, isStore, nearestStore, onTheWay, staffWanted, totalHands } from './logistics';
import { FLAG_CAP, GOODS, GOOD_NAME, RULES, SEASON, SEASONS, seasonOf } from './rules';
import type { Building, GameState, Good, Road } from './types';

export interface Why {
  /** good: working. wait: nothing is wrong, it is resting. stuck: something is in the way. */
  tone: 'good' | 'wait' | 'stuck';
  text: string;
}

const good = (text: string): Why => ({ tone: 'good', text });
const wait = (text: string): Why => ({ tone: 'wait', text });
const stuck = (text: string): Why => ({ tone: 'stuck', text });
const loads = (n: number, g: Good) => `${n} ${n === 1 ? 'load' : 'loads'} of ${GOOD_NAME[g]}`;

/** Where the nearest full flag on a good's way is, in words, or null when the way is clear. */
function heldUp(s: GameState, net: Net, b: Building, g: Good): string | null {
  for (const f of s.flags) {
    const n = f.goods.filter(l => l.g === g && l.to === b.id).length;
    if (n && f.goods.length >= FLAG_CAP) return `${loads(n, g)} ${n === 1 ? 'is' : 'are'} held at a full flag.`;
  }
  for (const f of s.flags) {
    const n = f.goods.filter(l => l.g === g && l.to === b.id).length;
    const r = n ? net.next(f.id, b.flag) : null;
    if (r && !r.c && !s.walkers.some(w => w.role === 'carrier' && w.to === r.id)) return `${loads(n, g)} ${n === 1 ? 'waits' : 'wait'} on a path with no carrier: every hand is busy.`;
  }
  return null;
}

/** Why one good is short at a building. */
function short(s: GameState, net: Net, b: Building, g: Good): string {
  const coming = onTheWay(s)(b.id, g);
  const held = heldUp(s, net, b, g);
  if (held) return held;
  if (coming) return `${loads(coming, g)} ${coming === 1 ? 'is' : 'are'} on the way.`;
  const stocked = s.buildings.filter(x => isStore(x) && x.stock[g] > 0);
  if (stocked.length) return net.to(b.flag).has(stocked[0].flag) ? 'The store has it, and will send when its flag clears.' : 'The store has it, but no path leads here from there.';
  const maker = s.buildings.filter(x => RULES[x.kind].gives === g);
  if (!maker.length) return `There is none in store, and nothing in the dale makes ${GOOD_NAME[g]}.`;
  if (!maker.some(x => x.up)) return `There is none in store until the ${RULES[maker[0].kind].name.toLowerCase()} is built.`;
  return `There is none in store. Look at the ${RULES[maker[0].kind].name.toLowerCase()}.`;
}

export function whyBuilding(s: GameState, b: Building): Why {
  const net = network(s);
  const m = mapFor(s.seed, s.setup.size);
  if (b.kind === 'hall') return good('Goods come in and go out by its flag.');
  const joined = nearestStore(s, net, b.flag) !== null;
  const noHands = () => (busyHands(s) >= totalHands(s) ? 'every hand in the dale is busy' : 'one is on the way');
  if (!b.up) {
    if (!joined) return stuck('No path leads here from the hall.');
    const cost = RULES[b.kind].cost;
    const miss = GOODS.find(g => b.stock[g] < (cost[g] ?? 0));
    const here = GOODS.reduce((n, g) => n + b.stock[g], 0);
    if (b.done < here && b.staff > 0) return good('Building.');
    if (here > b.done && b.staff < 1) return busyHands(s) >= totalHands(s) ? stuck('Waiting for a builder: every hand in the dale is busy.') : wait('Waiting for a builder: one is on the way.');
    if (miss) { const t = short(s, net, b, miss); return { tone: /on the way/.test(t) ? 'wait' : 'stuck', text: `Waiting for ${GOOD_NAME[miss]}. ${t}` }; }
    return good('Building.');
  }
  if (b.kind === 'cottage') {
    if (!isHome(b)) return wait('Empty. A household comes when there is food to spare in store.');
    if (b.hungry > 1) return stuck('Hungry. There is no bread, fish or meal in store.');
    if (b.cold) return stuck('Cold. There was no peat or timber to burn this winter.');
    return good(b.health >= 80 ? 'Fed and warm.' : 'Recovering.');
  }
  if (b.kind === 'store') return joined ? good('Goods come in and go out by its flag.') : stuck('No path leads here from the hall.');
  if (!joined) return stuck('No path leads here from the hall.');
  if (!b.on) return wait('You have stopped work here.');
  if (b.out.length) {
    const f = net.flag(b.flag)!;
    if (f.goods.length >= FLAG_CAP) return stuck(`Its flag is full, so ${loads(b.out.length, b.out[0])} cannot be set down.`);
  }
  if (b.kind === 'farm' && !hasWork(s, b)) {
    const season = seasonOf(s.tick);
    if (season === 3) return wait('The fields rest until spring, and the hands are free.');
    if (!b.sown) return wait('Nothing was sown this spring. It must wait for the next.');
    return season === 2 ? good(`Harvest home: ${b.reaped} loads.`) : good(`${b.sown} fields sown and growing. The harvest is in autumn.`);
  }
  if (!inSeason(b, s.tick)) return wait(b.kind === 'peat' ? 'Peat is cut in spring and summer. The cutter is free until then.' : 'Nothing is planted in winter.');
  const need = GOODS.find(g => (RULES[b.kind].takes[g] ?? 0) > 0 && b.stock[g] < 1 && !(g === 'peat' && b.reaped > 0));
  if (need && b.sown !== 1) { const t = short(s, net, b, need); return { tone: /on the way/.test(t) ? 'wait' : 'stuck', text: `Waiting for ${GOOD_NAME[need]}. ${t}` }; }
  if (b.staff < 1) return busyHands(s) >= totalHands(s) ? stuck(`Nobody to work it: ${noHands()}.`) : wait('A hand is on the way.');
  const less = b.staff < staffWanted(s, b) ? ' It is a hand short.' : '';
  if (b.kind === 'farm') return good(seasonOf(s.tick) === 0 ? `Sowing: ${b.sown} of ${b.fields.length} fields.${less}` : `Harvest: ${b.reaped} loads in so far.${less}`);
  if (s.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id)) return good(b.kind === 'fishery' ? 'Fishing.' : b.kind === 'coppice' ? 'Planting.' : `Out for ${GOOD_NAME[RULES[b.kind].gives!]}.`);
  if (RULES[b.kind].near && !RULES[b.kind].takes.oats || b.kind === 'coppice') {
    if (errand(s, m, occupied(s), b)) return good('Setting out.');
    return stuck({ woodcutter: 'No trees left within reach. A coppicer nearby would plant more.', quarry: 'The outcrop is worked out.', coppice: 'No open ground left to plant.', peat: 'The moss cannot be reached.', fishery: 'The water cannot be reached.' }[b.kind as 'woodcutter'] ?? 'Nothing to do.');
  }
  return good(`Working.${less}`);
}

/** One way in ticks, past which a path with loads waiting is too long for one carrier. */
const LONG_WALK = 80;

export interface RoadLoad {
  /** Share of the last season its carrier spent working, in a hundred. */
  share: number;
  waiting: number;
  level: 'light' | 'busy' | 'full';
}

/** How hard a road is worked: the last season's work, weighed with this season's so far. */
export function roadLoad(s: GameState, r: Road, net: Net = network(s)): RoadLoad {
  const gone = s.tick % SEASON;
  const share = Math.min(100, Math.floor(((r.w0 * (SEASON - gone)) / SEASON + r.w1) * 100 / SEASON));
  const waiting = [r.a, r.b].reduce((n, id) => n + (net.flag(id)?.goods.filter(l => {
    const b = net.building(l.to);
    return !!b && net.next(id, b.flag)?.id === r.id;
  }).length ?? 0), 0);
  // A long path with a queue is overworked whatever its carrier's hours say: his next trip is too far off.
  const full = r.c?.stuck || waiting >= 6 || (waiting >= 2 && r.len >= LONG_WALK);
  return { share, waiting, level: full || share >= 85 ? 'full' : share >= 50 || waiting >= 3 ? 'busy' : 'light' };
}

export function whyRoad(s: GameState, r: Road): Why {
  const net = network(s);
  const l = roadLoad(s, r, net);
  if (r.c?.stuck) return stuck('Its carrier cannot set his load down: the flag ahead is full.');
  if (!r.c) {
    if (!l.waiting) return wait('Nothing to carry, so no carrier is kept here.');
    return s.walkers.some(w => w.role === 'carrier' && w.to === r.id) ? wait('A carrier is on the way.') : stuck('Loads are waiting and every hand is busy. Build a cottage, or stop work somewhere.');
  }
  if (l.level === 'full' && r.len >= LONG_WALK && l.share < 85) return stuck(`Too long for one carrier: ${l.waiting} loads wait while he walks ${r.path.length - 1} steps. Set flags along it so more carriers share the way.`);
  if (l.level === 'full') return stuck('It cannot keep up. Set flags along it so more carriers share the way, or lead a second path round.');
  if (l.level === 'busy') return good(r.path.length > 3 ? 'Busy. Another flag along it would help.' : 'Busy, and keeping up.');
  return good('Keeping up easily.');
}

export interface Bottleneck {
  kind: 'building' | 'road';
  id: number;
  text: string;
}

/** Everything that is stuck at this moment, the buildings first. */
export function bottlenecks(s: GameState): Bottleneck[] {
  const out: Bottleneck[] = [];
  for (const b of s.buildings) {
    const w = whyBuilding(s, b);
    if (w.tone === 'stuck') out.push({ kind: 'building', id: b.id, text: `${RULES[b.kind].name}: ${w.text}` });
  }
  for (const r of s.roads) {
    const w = whyRoad(s, r);
    if (w.tone === 'stuck') out.push({ kind: 'road', id: r.id, text: `Path: ${w.text}` });
  }
  return out;
}

export const seasonName = (tick: number) => SEASONS[seasonOf(tick)];
