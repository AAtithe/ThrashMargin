/** From a tap or a key to orders for several companies at once. The rules have the last word on every one of them (battle.ts, orderRefusal). */
import { footprint } from '../sim/battle';
import { FIELDS, CELL, groundAt } from '../sim/fields';
import type { Company, CompanyOrder, Field } from '../sim/types';
import { foeOf, ordered, standing } from './fieldwords';

/** Between one company and the next, in tenths of a pace. */
const GAP = 60;
export const near = (a: Company, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
export const nearestFoe = (f: Field, c: Company): Company | null => f.companies.filter(e => standing(e) && e.state !== 'rout' && foeOf(f, e)).sort((a, b) => near(a, c) - near(b, c) || a.id - b.id)[0] ?? null;

/**
 * Where each of several companies goes when they are sent to one place: abreast, across the way they are going, each keeping
 * its side of the others, so that no two are sent to stand on the same grass.
 */
export function abreast(f: Field, who: readonly Company[], to: { x: number; y: number }, fast = false): [number, CompanyOrder][] {
  const plan = FIELDS[f.id];
  const [w, h] = [plan.w * CELL * 10 - 1, plan.h * CELL * 10 - 1];
  const mid = { x: who.reduce((n, c) => n + c.x, 0) / (who.length || 1), y: who.reduce((n, c) => n + c.y, 0) / (who.length || 1) };
  const wet = (x: number, y: number) => groundAt(plan, x, y) === 'water';
  /** On the field, and where that is deep water the nearest place that is not: the end of a long line may hang over a river that its middle does not. */
  const inside = (x0: number, y0: number): CompanyOrder => {
    const at = (x: number, y: number): [number, number] => [Math.max(0, Math.min(w, Math.round(x))), Math.max(0, Math.min(h, Math.round(y)))];
    let [x, y] = at(x0, y0);
    for (let far = 60; wet(x, y) && far <= 900; far += 60) {
      const round = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].map(([a, b]) => at(x0 + a * far, y0 + b * far)).filter(q => !wet(...q));
      // The side they come from, before the one across the water.
      if (round.length) [x, y] = round.sort((p, q) => Math.hypot(p[0] - mid.x, p[1] - mid.y) - Math.hypot(q[0] - mid.x, q[1] - mid.y))[0];
    }
    return { do: 'go', x, y, ...(fast ? { fast: true as const } : {}) };
  };
  // Tapped in the water itself, one company is told what the rules say of it.
  if (who.length < 2) return who.map(c => [c.id, { do: 'go', x: Math.max(0, Math.min(w, Math.round(to.x))), y: Math.max(0, Math.min(h, Math.round(to.y))), ...(fast ? { fast: true as const } : {}) }]);
  const long = Math.hypot(to.x - mid.x, to.y - mid.y) || 1;
  // Along the line they will make: square to the way they go.
  const [ax, ay] = [-(to.y - mid.y) / long, (to.x - mid.x) / long];
  const line = [...who].sort((a, b) => (a.x - b.x) * ax + (a.y - b.y) * ay || a.id - b.id);
  const wide = line.map(c => footprint(c).across + GAP);
  let at = -wide.reduce((n, x) => n + x, 0) / 2;
  return line.map((c, i) => { const k = at + wide[i] / 2; at += wide[i]; return [c.id, inside(to.x + ax * k, to.y + ay * k)]; });
}

/** Who can be told something: yours, there, and not running. */
export const ableTo = (f: Field, ids: readonly number[]) => f.companies.filter(c => c.party === 0 && ids.includes(c.id) && ordered(c));
