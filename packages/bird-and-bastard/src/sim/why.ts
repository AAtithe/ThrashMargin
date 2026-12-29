/**
 * Why is it idle? One plain sentence for every building and road, worked out from the state and nothing
 * else (dalegarth-design.md §7: a requirement of the first playable build). A stalled dale must always
 * be able to say why, and scripts/drive.ts holds it to that.
 */
import { landOf, raiseCost } from './growth';
import { isHome } from './tick';
import { GOES_OUT, errand, inSeason } from './work';
import { LONG_WALK, roadLoad } from './roads';
import { SULLEN, reasons } from './manor';
import { network, occupied, type Net } from './route';
import { busyHands, hasWork, isStore, lacking, nearestStore, pileReady, onTheWay, robbed, staffWanted, totalHands } from './logistics';
import { FLAG_CAP, GOODS, GOOD_NAME, RULES, SEASONS, makes, seasonOf, yearOf } from './rules';
import { isTower } from './warrules';
import { sheltered, underArms } from './warmen';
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
    const lying = f.goods.filter(l => l.g === g && l.to === b.id);
    const n = lying.length;
    const r = n ? net.way(f.id, lying[0]) : null;
    if (r && !r.c && !s.walkers.some(w => w.role === 'carrier' && w.to === r.id)) return `${loads(n, g)} ${n === 1 ? 'waits' : 'wait'} on a path with no carrier: every hand is busy.`;
    if (r && r.c && roadLoad(s, r, net).level === 'full') return `${loads(n, g)} ${n === 1 ? 'waits' : 'wait'} on a path that cannot keep up.`;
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
  const maker = s.buildings.filter(x => makes(x.kind, g)).sort((p, q) => Number(RULES[q.kind].gives === g) - Number(RULES[p.kind].gives === g) || p.id - q.id);
  if (!maker.length) return `There is none in store, and nothing in the dale makes ${GOOD_NAME[g]}.`;
  if (!maker.some(x => x.up)) return `There is none in store until the ${RULES[maker[0].kind].name.toLowerCase()} is built.`;
  return `There is none in store. Look at the ${RULES[maker[0].kind].name.toLowerCase()}.`;
}

export function whyBuilding(s: GameState, b: Building, net: Net = network(s)): Why {
  const m = landOf(s);
  if (b.kind === 'hall') return good('Goods come in and go out by its flag.');
  const joined = nearestStore(s, net, b.flag) !== null;
  const coming = (role: 'worker' | 'builder') => s.walkers.some(w => w.role === role && w.to === b.id);
  const g = s.guard;
  // Hands at the levy are told of wherever hands are wanted: they are why.
  const levy = g && underArms(s) + g.pent > 0 ? `, and ${underArms(s) ? `${underArms(s)} ${underArms(s) === 1 ? 'is' : 'are'} at the levy` : `${g.pent} are shut up in the tower`}` : '';
  if (g?.shut && b.kind !== 'cottage' && !isTower(b) && b.kind !== 'store' && b.kind !== 'bridge' && b.kind !== 'chapel') return stuck('Nobody is at work: the gates are shut, and every hand in the dale is in the tower or in the woods.');
  const noHands = () => (busyHands(s) >= totalHands(s) ? 'every hand in the dale is busy' : 'one is on the way');
  if (!b.up && b.masonAt > 0) {
    const w = whyBuilding(s, { ...b, masonAt: 0 }, net);
    return { tone: w.tone === 'good' ? 'good' : 'stuck', text: `${b.adults > 0 ? 'Burnt by raiders, and its people are out of doors.' : 'Burnt by raiders.'} ${w.text}` };
  }
  if (!b.up) {
    if (!joined) return stuck('No path leads here from the hall.');
    const cost = RULES[b.kind].cost;
    const miss = GOODS.find(g => b.stock[g] < (cost[g] ?? 0));
    const here = GOODS.reduce((n, g) => n + b.stock[g], 0);
    if (b.done < here && b.staff > 0) return good('Building.');
    if (here > b.done && b.staff < 1) return !coming('builder') && busyHands(s) >= totalHands(s) ? stuck(`Waiting for a builder: every hand in the dale is busy${levy}.`) : wait('Waiting for a builder: one is on the way.');
    if (miss) { const t = short(s, net, b, miss); return { tone: /on the way/.test(t) ? 'wait' : 'stuck', text: `Waiting for ${GOOD_NAME[miss]}. ${t}` }; }
    return good('Building.');
  }
  if (b.kind === 'bridge') return good('It carries every path that crosses here.');
  if (b.kind === 'chapel') return good(b.level > 1 ? 'The church serves every household within reach.' : 'The chapel serves every household within reach.');
  if (b.kind === 'market' || b.kind === 'quay') return joined ? good(s.setup.manor ? 'It trades whenever the packmen come.' : 'It stands ready. Without silver in this dale there is nothing for it to trade.') : stuck('No path leads here from the hall.');
  if (b.kind === 'pele') return b.eat > 0 ? stuck('Besieged. It holds as long as its food does.') : g?.shut ? good('The people are within, and the gates are shut.') : good('It stands ready. People and stock can be shut up in it when raiders are seen.');
  if (b.kind === 'butts') return good('Men shoot here on Sundays. They are the better for it by the year, and not before.');
  if (b.kind === 'cottage' && g?.shut && isHome(b)) return wait(sheltered(s).without ? 'Its people are in the tower, or in the woods if there was no room.' : 'Its people are in the tower.');
  if (b.kind === 'cottage') {
    if (!isHome(b) && g?.shy && s.tick < g.shy) return wait(`Empty. Nobody will settle here before ${SEASONS[seasonOf(g.shy)].toLowerCase()} ${yearOf(g.shy)}: raiders came, and nobody stirred against them.`);
    if (!isHome(b)) return wait('Empty. A household comes when there is food to spare in store.');
    if (b.hungry > 1) return stuck('Hungry. There is no bread, fish or meal in store.');
    if (b.cold) return stuck('Cold. There was no peat or timber to burn this winter.');
    if (s.setup.manor && b.heart < SULLEN) {
      const worst = reasons(s, b).sort((p, q) => p.by - q.by)[0];
      return stuck(`Sullen, and may leave. ${worst && worst.by < 0 ? `${worst.text}.` : 'It is slow to forgive.'}`);
    }
    return good(b.health >= 80 ? 'Fed and warm.' : 'Recovering.');
  }
  if (b.kind === 'store') return joined ? good('Goods come in and go out by its flag.') : stuck('No path leads here from the hall.');
  if (!joined) return stuck('No path leads here from the hall.');
  if (!b.on) return wait('You have stopped work here.');
  if (b.out.length) {
    const f = net.flag(b.flag)!;
    if (f.goods.length >= FLAG_CAP) return stuck(`Its flag is full, so ${loads(b.out.length, b.out[0])} cannot be set down.`);
  }
  if (robbed(s, b)) return stuck(`Raiders had its beasts. It will have young stock again in ${SEASONS[seasonOf(b.fire)].toLowerCase()} ${yearOf(b.fire)}.`);
  if (b.kind === 'watch' && b.staff > 0) return good('The watch is on it. It will be lit when anybody comes.');
  if (b.kind === 'farm' && !hasWork(s, b)) {
    const season = seasonOf(s.tick);
    if (season === 3) return wait('The fields rest until spring, and the hands are free.');
    if (!b.sown) return wait('Nothing was sown this spring. It must wait for the next.');
    return season === 2 ? good(`Harvest home: ${b.reaped} ${b.reaped === 1 ? 'load' : 'loads'}.`) : good(`${b.sown} ${b.sown === 1 ? 'field' : 'fields'} sown and growing. The harvest is in autumn.`);
  }
  if (!inSeason(b, s.tick)) return wait(b.kind === 'peat' ? 'Peat is cut in spring and summer. The cutter is free until then.' : b.kind === 'meadow' ? 'Hay is mown in summer and autumn. The mower is free until then.' : 'Nothing is planted in winter.');
  const need = lacking(b);
  if (need && b.sown !== 1) { const t = short(s, net, b, need); return { tone: /on the way/.test(t) ? 'wait' : 'stuck', text: `Waiting for ${GOOD_NAME[need]}. ${t}` }; }
  if (b.staff < 1) return !coming('worker') && busyHands(s) >= totalHands(s) ? stuck(`Nobody to work it: ${noHands()}${levy}.`) : wait('A hand is on the way.');
  const less = b.staff < staffWanted(s, b) ? ' It is a hand short.' : '';
  if (b.kind === 'farm') return good(seasonOf(s.tick) === 0 ? `Sowing: ${b.sown} of ${b.fields.length} fields.${less}` : `Harvest: ${b.reaped} ${b.reaped === 1 ? 'load' : 'loads'} in so far.${less}`);
  if (s.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id)) return good(b.kind === 'fishery' ? 'Fishing.' : b.kind === 'coppice' ? 'Planting.' : `Out for ${GOOD_NAME[RULES[b.kind].gives!]}.`);
  if (GOES_OUT.has(b.kind)) {
    if (errand(s, m, occupied(s), b)) return good('Setting out.');
    return stuck({ woodcutter: 'No trees left within reach. A coppicer nearby would plant more.', quarry: 'The outcrop is worked out.', coppice: 'No open ground left to plant.', peat: 'The moss cannot be reached.', fishery: 'The water cannot be reached.', meadow: 'The meadow cannot be reached.', slate: 'The fellside cannot be reached.', ironpit: 'The fellside cannot be reached.' }[b.kind as 'woodcutter'] ?? 'Nothing to do.');
  }
  return good(`Working.${less}`);
}

export function whyRoad(s: GameState, r: Road, net: Net = network(s)): Why {
  const l = roadLoad(s, r, net);
  if (r.c?.stuck) return stuck('Its carrier cannot set his load down: the flag ahead is full.');
  if (!r.c) {
    if (!l.waiting) return wait('Nothing to carry, so no carrier is kept here.');
    if (s.guard?.shut) return stuck('Loads are waiting, and the gates are shut: every carrier is in the tower or in the woods.');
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
  // One network for the whole look: worked out afresh for each of 700 things, it cost a grown dale half its frame.
  const net = network(s);
  for (const b of s.buildings) {
    const w = whyBuilding(s, b, net);
    if (w.tone === 'stuck') out.push({ kind: 'building', id: b.id, text: `${RULES[b.kind].name}: ${w.text}` });
  }
  for (const r of s.roads) {
    const w = whyRoad(s, r, net);
    if (w.tone === 'stuck') out.push({ kind: 'road', id: r.id, text: `Path: ${w.text}` });
  }
  return out;
}

export const seasonName = (tick: number) => SEASONS[seasonOf(tick)];
/** How the raising of a building stands, or null when it is not being raised. */
export function whyRaise(s: GameState, b: Building): Why | null {
  if (!b.pile) return null;
  if (b.mason) return good('The masons are at work.');
  if (pileReady(b)) return s.walkers.some(w => w.role === 'builder' && w.to === b.id) ? wait('Everything is here. A mason is on the way.') : stuck(s.guard?.shut ? 'Everything is here, and the masons are in the tower, or in the woods.' : 'Everything is here, and there is nobody to build: every hand in the dale is busy.');
  const cost = raiseCost(b, b.level + 1);
  const miss = GOODS.find(g => b.pile![g] < (cost[g] ?? 0))!;
  const t = short(s, network(s), b, miss);
  return { tone: /on the way/.test(t) ? 'wait' : 'stuck', text: `Waiting for ${GOOD_NAME[miss]}. ${t}` };
}
export { roadLoad };
