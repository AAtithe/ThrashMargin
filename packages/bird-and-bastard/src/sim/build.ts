/** Where a building may stand, and why not. One set of rules for the screen's markers, the orders and the scripted player. */
import { around, distance, step, within } from './lattice';
import { isScar, passable, slopeAt, type DaleMap } from './maps';
import { flagProblem, type Occupied } from './route';
import { spanFrom } from './growth';
import { FIELDS_PER_FARM, MAX_SLOPE, RULES } from './rules';
import type { GameState, Kind } from './types';

/** A building's flag stands at its door, one step to the south-east. */
export const doorOf = (m: DaleMap, node: number) => step(m, node, 1);

const SIZE_WORD = { 1: 'a small building', 2: 'a middling building', 3: 'a large building' } as const;

export function siteProblem(m: DaleMap, o: Occupied, s: Pick<GameState, 'trees' | 'rocks'>, kind: Kind, node: number): string | null {
  const rule = RULES[kind];
  if (node < 0 || node >= m.w * m.h) return 'Off the edge of the dale.';
  const x = node % m.w;
  const y = Math.floor(node / m.w);
  if (x < 1 || y < 2 || x > m.w - 3 || y > m.h - 3) return 'Too near the edge of the dale.';
  if (m.own && !m.own[node]) return 'That is not your land.';
  const g = m.ground[node];
  if (g === 'w') return 'Water.';
  if (g === 's') return 'Moss: too soft to build on.';
  if (g === 'd') return 'Sand: the tide comes over it.';
  if (g === 'c') return 'Crag.';
  if (m.beck[node]) return 'The beck runs here.';
  if (o.building.has(node) || o.flag.has(node) || o.road.has(node)) return 'Something stands here already.';
  if (o.field.has(node)) return 'This is ploughed.';
  if (s.rocks.some(r => r[0] === node && r[1] > 0)) return 'An outcrop is in the way.';
  if (slopeAt(m, node) > MAX_SLOPE[rule.size]) return `Too steep for ${SIZE_WORD[rule.size]}.`;
  const door = doorOf(m, node);
  if (door < 0) return 'No room for its door.';
  // A manor changes hands whole, so nothing may stand half in it.
  if (m.part && m.part[door] !== m.part[node]) return 'It would stand across the bounds of two manors.';
  if (!o.flag.has(door)) {
    const f = flagProblem(m, o, door);
    if (f) return 'No room for a flag at its door.';
  }
  for (const n of within(m, node, 2)) {
    const b = o.building.get(n);
    if (b && (rule.size === 3 || RULES[b.kind].size === 3 || distance(m, node, n) < 2)) return 'Too close to the next building.';
  }
  if (rule.near) {
    const { what, within: r } = rule.near;
    const near = within(m, node, r).filter(n => !m.own || m.own[n]);
    if (what === 'water' && !near.some(n => (m.ground[n] === 'w' && !((kind === 'mill' || kind === 'fulling') && m.salt?.[n])) || (kind === 'mill' && m.beck[n]))) return kind === 'mill' ? 'A mill needs the beck or the river within two steps.' : 'Needs the river within two steps.';
    if (kind === 'quay' && m.salt && !near.some(n => m.salt![n])) return 'A quay needs the tide within two steps: the sea, or the mouth of a river.';
    if (what === 'moss' && !near.some(n => m.ground[n] === 's')) return `Needs a moss within ${r} steps.`;
    if (what === 'rock' && !s.rocks.some(k => k[1] > 0 && (!m.own || m.own[k[0]]) && distance(m, k[0], node) <= r)) return `Needs an outcrop within ${r} steps.`;
    if (what === 'crag' && !near.some(n => isScar(m, n))) return `Needs crag or a steep fellside within ${r} steps.`;
    if (what === 'fell' && !near.some(n => m.ground[n] === 'i' || m.ground[n] === 'f')) return `Needs the fellside within ${r} steps.`;
    if (what === 'meadow' && near.filter(n => m.ground[n] === 'm' && !o.field.has(n)).length < 4) return `Needs open meadow by the water within ${r} steps.`;
    if (what === 'trees' && !near.some(n => s.trees[n] === '1' && passable(m, n))) return `Needs trees within ${r} steps.`;
  }
  if (kind === 'bridge') {
    const span = spanFrom(m, door);
    if (!span.length) return 'A bridge’s door must stand on the bank, with the far side straight across.';
    if (m.part && m.part[span[span.length - 1] + (span[0] < node ? -m.w : m.w)] !== m.part[node]) return 'The far bank lies in another manor.';
    if (span.every(n => m.bridge?.has(n))) return 'There is a bridge here already.';
  }
  if (kind === 'farm' && fieldsFor(m, o, s, node).length < 3) return 'A farm needs level open ground for at least three fields.';
  return null;
}

/** The fields a farm here would plough: the nearest level, open, dry ground, up to six. */
export function fieldsFor(m: DaleMap, o: Occupied, s: Pick<GameState, 'rocks'>, node: number): number[] {
  const door = doorOf(m, node);
  const out: number[] = [];
  // Only ground the farm can walk to dry-shod: never the other bank.
  const dry = new Set([node]);
  const queue = [node];
  for (let i = 0; i < queue.length; i++) for (const n of around(m, queue[i])) if (!dry.has(n) && m.ground[n] !== 'w' && passable(m, n) && distance(m, n, node) <= 3) { dry.add(n); queue.push(n); }
  for (const n of within(m, node, 3)) {
    if (out.length >= FIELDS_PER_FARM) break;
    if (!dry.has(n) || (m.part && m.part[n] !== m.part[node])) continue;
    if (n === node || n === door || (m.ground[n] !== 'g' && m.ground[n] !== 'm') || m.beck[n] || slopeAt(m, n) > 2) continue;
    if (o.building.has(n) || o.flag.has(n) || o.road.has(n) || o.field.has(n) || s.rocks.some(r => r[0] === n)) continue;
    // Keep the door and its way out clear, so a road can always be led from the farm.
    if (distance(m, n, door) <= 1) continue;
    out.push(n);
  }
  return out;
}

/** Trees that a woodcutter, or bare ground that a coppicer, can use near a node. */
export function plantable(m: DaleMap, o: Occupied, s: Pick<GameState, 'trees' | 'rocks' | 'saplings'>, n: number): boolean {
  return passable(m, n) && (!m.own || m.own[n]) && m.ground[n] !== 'w' && m.ground[n] !== 's' && m.ground[n] !== 'd' && !m.beck[n] && s.trees[n] !== '1' &&
    !o.building.has(n) && !o.flag.has(n) && !o.road.has(n) && !o.field.has(n) &&
    !s.rocks.some(r => r[0] === n) && !s.saplings.some(p => p[0] === n) &&
    !around(m, n).some(k => o.building.has(k) || o.flag.has(k));
}
