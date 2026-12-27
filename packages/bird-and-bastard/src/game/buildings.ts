/**
 * Every building in the dale: standing, going up, being raised, and what moves about it. Drawing only.
 *
 * drawBuilding, drawSite, drawWorks and drawBridge put things on a Stage with (0, 0) at the building's node; the caller
 * flushes it, and keeps the shadow and body canvases. drawLive goes over the body every frame. ANCHORS says where the
 * smoke rises, the fires glow and the hands stand.
 */
import type { Kind } from '../sim/types';
import { Stage, type Ctx, type Season } from './kit';
import { drawLivePart, type LiveState } from './buildings/live';
import { Pen, type Anchors, type Live, type Part } from './buildings/pen';
import { PLANS } from './buildings/plans';
import { burningAt, drawBurning, drawShell } from './buildings/ruin';
import { SiteStage, brought, rising, scaffold } from './buildings/site';
import { stream } from './kit';

export type { Act, Anchors } from './buildings/pen';
export type { LiveState } from './buildings/live';
export { LANES, lanesOf } from './buildings/war';
export { drawBridge, drawBridgeRail } from './buildings/bridge';

/** How many cottages (or anything else) there are before one repeats. Any whole number may be given as a variant. */
export const VARIANTS = 24;
/** A fishery is laid out by where the water lies: 16 ways to look, and how many steps to the bank. 0 is one with no water near, which has a pool of its own. */
export const shoreVariant = (a: number, far: number): number => 1 + ((Math.round((a / (Math.PI * 2)) * 16) + 32) % 16) * 5 + Math.max(0, Math.min(4, Math.round((far - 14) / 12)));
const ways = (kind: Kind) => (kind === 'fishery' ? 81 : VARIANTS);

/** Bridges, folds and markets are never raised, and are the same at any level (orders.ts). */
const tier = (kind: Kind, level: number) => (kind === 'bridge' || kind === 'sheepfold' || kind === 'market' ? 0 : Math.max(0, Math.min(3, Math.round(level) - 1)));
const seedOf = (kind: Kind, variant: number) => { let n = 0; for (let i = 0; i < kind.length; i++) n = n * 31 + kind.charCodeAt(i); return (n % 9973) + (((variant % ways(kind)) + ways(kind)) % ways(kind)) * 101; };

interface Known { anchors: Anchors; live: Live[]; parts: Part[]; things: number }
const known = new Map<string, Known>();
/** A context that draws nothing, to run a plan for what it knows rather than for its picture. */
const nowhere = new Proxy({}, { get: (_, k) => (typeof k === 'string' && /^create/.test(k) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true }) as unknown as Ctx;
class Count extends Stage { placed = 0; at(): void { this.placed++; } cast(): void {} }

function about(kind: Kind, level: number, variant: number): Known {
  const e = tier(kind, level);
  const v = ((variant % ways(kind)) + ways(kind)) % ways(kind);
  const key = `${kind}/${e}/${v}`;
  let k = known.get(key);
  if (!k) {
    const st = new Count(nowhere, nowhere, 1, 1);
    const p = new Pen(st, seedOf(kind, v), 1);
    PLANS[kind](p, e, v);
    const st2 = new Count(nowhere, nowhere, 1, 1);
    PLANS[kind](new Pen(st2, seedOf(kind, v), 1, { houses: false }), e, v);
    k = { anchors: p.anchors, live: p.live, parts: p.parts, things: st2.placed };
    known.set(key, k);
  }
  return k;
}

/** Measured from the drawings at their largest, shadows and builders' poles included (scripts/look/buildings.html?m=room). */
const ROOM: Record<Kind, [number, number, number]> = {
  bakehouse: [70, 52, 45], bloomery: [71, 55, 48], brewhouse: [60, 61, 46], bridge: [38, 23, 30], chapel: [85, 101, 56],
  charcoal: [65, 47, 45], coppice: [65, 54, 49], cottage: [64, 67, 43], farm: [74, 64, 55], fishery: [97, 101, 86],
  fulling: [70, 65, 53], hall: [137, 158, 87], ironpit: [64, 46, 42], malthouse: [81, 57, 45], market: [62, 53, 47],
  meadow: [49, 50, 48], mill: [80, 68, 56], peat: [53, 36, 49], quarry: [61, 35, 46], quay: [80, 61, 60],
  sawpit: [57, 60, 50], sheepfold: [48, 44, 42], slate: [54, 34, 51], smithy: [70, 67, 45], stable: [64, 60, 51],
  store: [80, 63, 50], tannery: [69, 63, 48], vaccary: [65, 58, 52], weaver: [64, 66, 46], woodcutter: [53, 48, 43],
  pele: [90, 128, 52], watch: [50, 54, 36], butts: [66, 44, 50],
};
/** Half the width a building's canvas needs, and how far it reaches above and below its node, in pixels at full size. */
export function BUILDING_ROOM(kind: Kind, level: number): [number, number, number] {
  // Only the hall, the chapel and the pele grow tall, so a low one need not carry the space for it.
  const [w, above, below] = ROOM[kind];
  return [w, tier(kind, level) < 2 && (kind === 'hall' || kind === 'pele') ? 100 : above, below];
}

export function drawBuilding(st: Stage, kind: Kind, level: number, variant: number, empty = false): void {
  const v = ((variant % ways(kind)) + ways(kind)) % ways(kind);
  PLANS[kind](new Pen(st, seedOf(kind, v), st.season, { empty }), tier(kind, level), v);
}

export function ANCHORS(kind: Kind, level: number, variant: number): Anchors {
  return about(kind, level, variant).anchors;
}

/** `g` is moved so that (0, 0) is the building's node. */
export function drawLive(g: CanvasRenderingContext2D, kind: Kind, level: number, variant: number, s: LiveState): void {
  for (const l of about(kind, level, variant).live) drawLivePart(g, l, s);
}

/** A building going up. `progress` runs from 0, a staked plot, to 1; `stock` is what lies there waiting to be used. */
export function drawSite(st: Stage, kind: Kind, level: number, variant: number, progress: number, stock?: Partial<Record<string, number>>): void {
  const k = about(kind, level, variant);
  const e = tier(kind, level);
  const v = ((variant % ways(kind)) + ways(kind)) % ways(kind);
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 1) { drawBuilding(st, kind, level, variant); return; }
  const homes = k.parts.filter(q => !q.o.base);
  const from = homes.length ? 0.74 : 0.1;
  const s = new SiteStage(st.g, st.shade, 7, st.season as Season);
  s.limit = Math.round(k.things * Math.max(0, (p - from) / (1 - from)));
  // A working with no house to raise begins as a scrape in the ground and is dug wider.
  const wide = homes.length ? 1 : 0.3 + 0.7 * Math.min(1, p * 1.15);
  st.g.save();
  st.g.scale(wide, wide);
  PLANS[kind](new Pen(s, seedOf(kind, v), st.season, { houses: false }), e, v);
  st.g.restore();
  s.gated = false;
  const r = stream(seedOf(kind, v) + 5);
  homes.forEach(({ x, y, o }, i) => {
    const q = Math.max(0, Math.min(1, (p - i * 0.07) / (1 - homes.length * 0.07 + 0.07)));
    rising(s, x, y, o, q, r);
    if (!i && q > 0.34 && q < 0.98) scaffold(s, x, y, o, Math.min(1, (q - 0.34) / 0.16), r);
  });
  if (stock) { const [m] = homes; brought(s, m ? m.x + 6 : 0, m ? m.y + m.o.d / 2 + 15 : 14, stock, r); }
  s.flush();
}

/** Poles and planks round a building that is being raised to its next level. Lay it over the building. */
export function drawWorks(st: Stage, kind: Kind, level: number, variant = 0): void {
  const { parts } = about(kind, level, variant);
  const r = stream(seedOf(kind, variant) + 9);
  const m = parts.filter(q => !q.o.base)[0];
  const [x, y, d] = m ? [m.x, m.y, m.o.d] : [0, 0, 16];
  scaffold(st, x, y, m ? m.o : { l: 26, d: 16, h: 16 }, 1, r);
  // A mortar tub, sand, and dressed stone to hand.
  st.block(x - 16, y + d / 2 + 13, 9, 6, 2.6, { a: 0.1, wall: 'board', top: '#a9a190' });
  for (let i = 0; i < 4; i++) st.block(x - 4 + (i % 3) * 6.6, y + d / 2 + 16, 5.6, 4.4, 4, { a: r() * 0.2 - 0.1, wall: 'ashlar', base: Math.floor(i / 3) * 4, sort: Math.floor(i / 3) });
}

/** Fire in its roofs, laid over it every frame: `k` from a lick at the eaves to the whole of it alight. */
export function drawFire(g: CanvasRenderingContext2D, kind: Kind, level: number, variant: number, k: number, t: number, wind: number): void {
  drawBurning(g, about(kind, level, variant).parts, k, t, wind);
}
/** Where the smoke of that fire rises, and how wide it is. */
export const FIRES = (kind: Kind, level: number, variant: number): { x: number; y: number; w: number }[] => burningAt(about(kind, level, variant).parts);
/** What raiders leave: the walls it had, broken and black. `stock` is what has been brought to build it up again. */
export function drawRuin(st: Stage, kind: Kind, level: number, variant: number, stock?: Partial<Record<string, number>>): void {
  const { parts } = about(kind, level, variant);
  const m = parts.filter(q => !q.o.base)[0];
  drawShell(st, parts, { x: 0, y: 6 });
  if (stock) brought(st, m ? m.x + 6 : 0, m ? m.y + m.o.d / 2 + 15 : 14, stock, stream(seedOf(kind, variant) + 5));
}
