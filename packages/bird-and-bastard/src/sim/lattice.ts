/**
 * The ground's grid: rows of nodes, odd rows set half a step to the right, so each node has six
 * neighbours. A node is one number, y * w + x. Directions: 0 east, 1 south-east, 2 south-west,
 * 3 west, 4 north-west, 5 north-east.
 */
export interface Grid {
  w: number;
  h: number;
}

const DX_EVEN = [1, 0, -1, -1, -1, 0];
const DX_ODD = [1, 1, 0, -1, 0, 1];
const DY = [0, 1, 1, 0, -1, -1];

/** The neighbour in a direction, or -1 off the edge. */
export function step(g: Grid, node: number, dir: number): number {
  const y = Math.floor(node / g.w);
  const x = node - y * g.w;
  const nx = x + (y & 1 ? DX_ODD : DX_EVEN)[dir];
  const ny = y + DY[dir];
  return nx < 0 || ny < 0 || nx >= g.w || ny >= g.h ? -1 : ny * g.w + nx;
}

export function around(g: Grid, node: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < 6; d++) {
    const n = step(g, node, d);
    if (n >= 0) out.push(n);
  }
  return out;
}

export const adjacent = (g: Grid, a: number, b: number) => around(g, a).includes(b);

/** Steps between two nodes, ignoring what is on the ground. */
export function distance(g: Grid, a: number, b: number): number {
  const ay = Math.floor(a / g.w);
  const by = Math.floor(b / g.w);
  const aq = a - ay * g.w - (ay - (ay & 1)) / 2;
  const bq = b - by * g.w - (by - (by & 1)) / 2;
  const dq = aq - bq;
  const dr = ay - by;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Every node within `r` steps, nearest first, ties by number: the order the rules search in. */
export function within(g: Grid, node: number, r: number): number[] {
  // The long searches are all from a hall, over and over: those are kept. Nothing may change the list it is given.
  if (r < 14) return search(g, node, r);
  const key = `${g.w}/${g.h}/${node}/${r}`;
  let l = found.get(key);
  if (!l) {
    l = search(g, node, r);
    if (found.size > 40) found.clear();
    found.set(key, l);
  }
  return l;
}
const found = new Map<string, number[]>();
function search(g: Grid, node: number, r: number): number[] {
  const y = Math.floor(node / g.w);
  const x = node - y * g.w;
  const out: [number, number][] = [];
  for (let j = Math.max(0, y - r); j <= Math.min(g.h - 1, y + r); j++) {
    for (let i = Math.max(0, x - r - 1); i <= Math.min(g.w - 1, x + r + 1); i++) {
      const n = j * g.w + i;
      const d = distance(g, node, n);
      if (d <= r) out.push([d, n]);
    }
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]).map(p => p[1]);
}
