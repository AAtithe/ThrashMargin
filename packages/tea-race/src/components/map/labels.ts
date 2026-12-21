import { LEGS, PORTS } from '../../sim/content';
import { PORT_POINTS, SEAWARD_MAX, VB_WIDTH, landAt, seawardBearing, seawardReach } from '../../sim/geography';
import BERTH_FANS from './berthFans.json';
import type { PortId } from '../../sim/types';
import type { Ship } from '../../sim/types';
import { pointOnLeg } from './paths';

/**
 * Where each port's name goes, so that nothing on the chart sits on it.
 *
 * Every port has an authored side (`labelSide`). Ships are the obstacles that move: a fleet in port
 * fans out on the quay's seaward side, and a ship at sea can sit anywhere along a lane, often right on
 * a name. So each render the names are placed again: the authored side unless a ship (or her own
 * name, or a name already placed) covers it, then the next side in a sensible order, scored by how
 * much of the name would be hidden. A ship's own name that still lies on a port's name afterwards is
 * faded, and the port names are drawn above the ships, so a sprite can never hide one completely.
 *
 * All in chart units, at the current `lift` (the enlargement that keeps marks readable). Display
 * only: nothing here reads or writes the game.
 */

export type Side = 'n' | 's' | 'e' | 'w';
export type Anchor = 'start' | 'middle' | 'end';

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface PortLabel {
  side: Side;
  /** Offset of the text's anchor point from the port, already scaled by lift. */
  dx: number;
  dy: number;
  anchor: Anchor;
  /** The name's box relative to the port point (chart units). */
  box: Box;
  /** Characters drawn, for width estimates. */
  text: string;
  /**
   * Drawn with close tracking (0.04em rather than 0.12em): a crowded pair at the fit zoom (Bombay
   * and Calcutta on a phone) where no side was clear at full tracking. Same size, a little narrower.
   */
  tight?: boolean;
}

export interface LabelLayout {
  ports: Record<string, PortLabel>;
  /** Ships whose own name should fade because it lies on a port's name. */
  fadedShipNames: Set<string>;
}

const OFFSET: Record<Side, [number, number]> = {
  n: [0, -14],
  s: [0, 20],
  e: [12, 5],
  w: [-12, 5],
};
const ANCHOR: Record<Side, Anchor> = { n: 'middle', s: 'middle', e: 'start', w: 'end' };
/** Sides to try after the authored one, in order (then re-ranked away from each port's berth fan, `labelOrder`). */
const ORDER: Record<Side, Side[]> = {
  n: ['n', 'w', 'e', 's'],
  s: ['s', 'e', 'w', 'n'],
  e: ['e', 'w', 's', 'n'],
  w: ['w', 'e', 's', 'n'],
};

/** The clear space kept between a port's name and any ship, ship's name or tag (units at lift 1). */
const LABEL_GAP = 4;

/** Port names are 10.5 units, uppercase with 0.12em tracking. */
export const LABEL_FONT = 10.5;

/**
 * A name's width in ems, measured in the chart's own face (bold, so the wider of the two weights),
 * plus its tracking. An estimate of 0.8em a letter ran short in real fonts ("YOKOHAMA" measured
 * nearer 0.95em a letter), so names placed by it were still cut at the pane's edge. Cached per
 * name; falls back to the estimate where there is no canvas.
 */
const widthCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null | undefined;
function emWidth(text: string): number {
  const hit = widthCache.get(text);
  if (hit !== undefined) return hit;
  let em = text.length * 0.8;
  try {
    if (measureCtx === undefined) measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    if (measureCtx) {
      const family = getComputedStyle(document.documentElement).getPropertyValue('--tr-font-ui').trim() || 'system-ui, sans-serif';
      measureCtx.font = `700 100px ${family}`;
      const w = measureCtx.measureText(text).width;
      if (w > 0) em = w / 100 + text.length * 0.12;
    }
  } catch {
    // keep the estimate
  }
  widthCache.set(text, em);
  return em;
}

/** Port names' tracking, normal and close (`PortLabel.tight`), in ems. */
export const LABEL_TRACK = 0.12;
export const LABEL_TRACK_TIGHT = 0.04;

export function labelWidth(text: string, lift: number, tight = false): number {
  return (emWidth(text) - (tight ? (LABEL_TRACK - LABEL_TRACK_TIGHT) * text.length : 0)) * LABEL_FONT * lift;
}

export function labelBox(side: Side, text: string, lift: number, tight = false): { dx: number; dy: number; anchor: Anchor; box: Box; tight?: boolean } {
  const [ox, oy] = OFFSET[side];
  const dx = ox * lift;
  const dy = oy * lift;
  const w = labelWidth(text, lift, tight);
  const f = LABEL_FONT * lift;
  const anchor = ANCHOR[side];
  const x0 = anchor === 'start' ? dx : anchor === 'end' ? dx - w : dx - w / 2;
  return { dx, dy, anchor, box: { x0, y0: dy - f * 0.82, x1: x0 + w, y1: dy + f * 0.22 }, ...(tight ? { tight } : {}) };
}

/**
 * Where a ship is drawn, in chart units, including her berth fan in port (on the port's seaward
 * side, `berthSpot`); null if nowhere. A ship in the roads (contested quays) lies at anchor off the
 * port instead, and `berth` is then her place among the ships waiting there. At sea she lies along
 * her leg's drawn course (map/paths.ts) by the share of it she has made.
 */
export function shipCentre(ship: Ship, berth: number, lift: number, wharf = false): { x: number; y: number } | null {
  if (ship.location) {
    const p = PORT_POINTS[ship.location];
    if (!p) return null;
    if (ship.roads) return roadsSpot(ship.location, berth, lift);
    // Tied at her captain's own wharf (port upgrades): `berth` is then that wharf's place.
    if (wharf) return wharfSpot(ship.location, berth, lift);
    return berthSpot(ship.location, berth, lift);
  }
  const v = ship.voyage;
  if (!v) return null;
  if (!PORT_POINTS[v.legFrom] || !PORT_POINTS[v.route[0]]) return null;
  // Along the leg's drawn course (map/paths.ts), by the share of the leg she has made.
  const progress = v.legDistance > 0 ? 1 - v.legRemaining / v.legDistance : 0;
  const at = pointOnLeg(v.legFrom, v.route[0], progress);
  return { x: at.x, y: at.y };
}

/**
 * The roads: where ships waiting off a full quay anchor (bible 8.2, "about 18 units offshore").
 * Offshore is the way the port's sea lanes leave it (the mean direction to its neighbours, the short
 * way round the wrap), so the anchorage lies on open water rather than inland; ships waiting there
 * fan out across that direction. Chart units at lift 1, from the port's point to her waterline.
 */
const ROADS_DIST = 26;
const ROADS_FAN = 15;
const roadsDir = new Map<string, { x: number; y: number; dist: number }>();
/**
 * Whether a chart point is on land: the chart's own coast as a one-unit raster (sim/geography.ts
 * `landAt`, built on first use, 15 to 20ms, and shared with the seaward table's builder), so the
 * searches below (roads, wharves: a few thousand points a port) cost array reads. Pure, so the berth
 * table's builder runs it under Node. Only the roads and wharves ask, and only for a port that has a
 * ship in its roads or a wharf, so the first render never builds it.
 */
function onLand(): (x: number, y: number) => boolean {
  return landAt;
}

/**
 * Each port's seaward side: the bearing its quay's berth fan opens on (a unit vector), how far out
 * the first berth lies (`base`, units at lift 1, from the port's point to her waterline), how far
 * apart the berths step (`step`) and which way the fan steps across that bearing (`side`). The
 * bearing and the open water along it come precomputed from the chart's own coast
 * (sim/geography.ts `seawardBearing`, `seawardReach`, checked in as content/seaward.json), so the
 * first render reads a table rather than searching the coast (that search cost about 70ms once).
 * The first berth lies as near as it may without covering the fort; where the open water is short
 * (an estuary: London, Hamburg, Batavia, Alexandria) the berths close up so the fan stays on it
 * rather than stepping ashore. Everything else at a quay reads it: the roads and wharves keep clear
 * of the fan, the quay's names go on its side, the port's name prefers the other sides, and the
 * fort's pennant flies away from it.
 */
export interface Seaward { x: number; y: number; base: number; side: 1 | -1; step: number }
const BERTH_STEP = 12;
/** The closest the berths close up in a narrow reach (sprites then overlap like cards in a hand). */
const BERTH_STEP_MIN = 6;
const BERTH_SKEW = 3;
const seawardCache = new Map<string, Seaward>();
/** The lifts a berth is tested at: zoomed in, the desktop fit and the phone fit. */
const BERTH_LIFTS = [0.8, 1, 1.25, 1.8];
/** The port's mark (fort and quay), which the first berth may only just touch. */
const FORT_MARK: Box = { x0: -8, y0: -14, x1: 8, y1: 5 };

/** Her waterline at berth `k` on `s`, as an offset from the port at lift 1. */
function berthOffset(s: Seaward, k: number): { x: number; y: number } {
  const along = s.base + k * s.step;
  // Across the bearing, clockwise for side 1: each berth steps a little aside, like cards fanned.
  const px = -s.y * s.side, py = s.x * s.side;
  return { x: s.x * along + px * k * BERTH_SKEW, y: s.y * along + py * k * BERTH_SKEW };
}

/** The fan straight off G's bearing, closed up to the open water along it: no coast read at all. */
function seawardFromReach(portId: string): Seaward {
  const deg = PORT_POINTS[portId] ? seawardBearing(portId as PortId) : 315;
  const reach = PORT_POINTS[portId] ? seawardReach(portId as PortId) : SEAWARD_MAX;
  const a = (deg * Math.PI) / 180;
  const d = { x: Math.cos(a), y: Math.sin(a) };
  const base = fortClear(d);
  // Four berths, the last with her hull's length (about 14 units) still on the water.
  const room = reach - base - 14;
  const step = room >= 3 * BERTH_STEP ? BERTH_STEP : Math.max(BERTH_STEP_MIN, room / 3);
  // The fan steps a little clockwise across the bearing (3 units a berth), the same way at every port.
  return { x: d.x, y: d.y, base, side: 1, step };
}

/** The nearest along `d` the first berth may lie without covering the fort. */
function fortClear(d: { x: number; y: number }): number {
  let base = 14;
  while (base < 44 && overlap(spriteBox({ x: d.x * base, y: d.y * base }, 1), FORT_MARK) > 45) base++;
  return base;
}

interface FanEntry { x: number; y: number; deg: number; base: number; side: 1 | -1; step: number }
const FAN_TABLE = (BERTH_FANS as { ports: Record<string, FanEntry> }).ports;

/**
 * A port's berth fan. Read from map/berthFans.json, which `searchSeaward` built for every port from
 * the chart's own coast (`npx tsx src/components/map/buildBerthFans.ts`): the coast search costs about
 * 70ms for all 26 ports, too much for the first render. An entry counts only while the port's point is
 * the one it was built for, so a port moved since (a display nudge) falls back to the open water off
 * its quay (`seawardFromReach`, sim/geography.ts's precomputed bearing) until the table is rebuilt.
 */
export function seawardOf(portId: string): Seaward {
  const hit = seawardCache.get(portId);
  if (hit) return hit;
  const p = PORT_POINTS[portId];
  const e = FAN_TABLE[portId];
  let s: Seaward;
  if (p && e && Math.abs(e.x - p.x) < 0.05 && Math.abs(e.y - p.y) < 0.05) {
    const a = (e.deg * Math.PI) / 180;
    s = { x: Math.cos(a), y: Math.sin(a), base: e.base, side: e.side, step: e.step };
  } else s = seawardFromReach(portId);
  seawardCache.set(portId, s);
  return s;
}

/**
 * The coast search the table is built by. Of 72 bearings (sim/geography.ts's), close-ups and both
 * ways across, the fan where four berthed sprites stand least on land at the lifts the chart draws
 * (the berths scale with lift about the port, so a fan clear at one enlargement can reach a coast at
 * another), with small prices for lying further out, for closing up, and for leaving the bearing of
 * the widest open water (`seawardBearing`). Pure: the coast is sim/geography.ts's raster.
 */
export function searchSeaward(portId: string): FanEntry | null {
  const p = PORT_POINTS[portId];
  if (!p) return null;
  const land = onLand();
  const open = (seawardBearing(portId as PortId) * Math.PI) / 180;
  const g = { x: Math.cos(open), y: Math.sin(open) };
  const hullDry = (o: { x: number; y: number }, lift: number) => {
    let n = 0;
    for (const [sx, sy] of HULL_PTS) if (land(p.x + (o.x + sx) * lift, p.y + (o.y + sy) * lift)) n++;
    return n;
  };
  // The phone and desktop fits count most; zoomed right in (1.8) a fan may graze a far shore.
  // The phone and desktop fits count most; zoomed right in (1.8) a fan may graze a far shore.
  const LIFT_W = [1, 2, 3, 0.5];
  const WEIGHT = [4, 3, 2, 1.5];
  const dryOf = (s: Seaward) => {
    let n = 0;
    BERTH_LIFTS.forEach((lift, li) => {
      for (let k = 0; k < 4; k++) n += hullDry(berthOffset(s, k), lift) * WEIGHT[k] * LIFT_W[li];
    });
    return n;
  };
  let best: FanEntry | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < 72; i++) {
    const deg = i * 5;
    const a = (deg * Math.PI) / 180;
    const d = { x: Math.cos(a), y: Math.sin(a) };
    const min = fortClear(d);
    for (const step of [BERTH_STEP, 9, BERTH_STEP_MIN])
      for (let base = min; base <= min + 30; base += 3)
        for (const side of [1, -1] as const) {
          const s: Seaward = { x: d.x, y: d.y, base, side, step };
          const dry = dryOf(s);
          const score = dry * 10 + (base - min) * 0.6 + base * 0.05 + (BERTH_STEP - step) * 0.8 + (1 - (d.x * g.x + d.y * g.y)) * 3 + (side === 1 ? 0 : 0.2);
          if (score < bestScore) {
            bestScore = score;
            best = { x: p.x, y: p.y, deg, base, side, step };
          }
        }
  }
  return best;
}

/** Her waterline at the quay's `k`-th berth of `portId`, at `lift`. */
export function berthSpot(portId: string, k: number, lift: number): { x: number; y: number } {
  const p = PORT_POINTS[portId] ?? { x: 0, y: 0 };
  const o = berthOffset(seawardOf(portId), k);
  return { x: p.x + o.x * lift, y: p.y + o.y * lift };
}

/** The port's name tries its sides in this order: the authored one, then away from the berth fan. */
export function labelOrder(portId: string, authored: Side): Side[] {
  const s = seawardOf(portId);
  const vec: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
  const rest = ORDER[authored].slice(1);
  const score = (side: Side) => rest.indexOf(side) + Math.max(0, vec[side][0] * s.x + vec[side][1] * s.y) * 1.5;
  return [authored, ...rest.sort((a, b) => score(a) - score(b))];
}

/** Which way the port's pennant flies from its pole: away from the berth fan. */
export function pennantSide(portId: string): 'w' | 'e' {
  return seawardOf(portId).x < -0.3 ? 'e' : 'w';
}

export function roadsDirOf(portId: string): { x: number; y: number; dist: number } {
  const hit = roadsDir.get(portId);
  if (hit) return hit;
  const p = PORT_POINTS[portId];
  // The way its lanes leave it, as a tie-break.
  let lx = 0, ly = 0;
  if (p)
    for (const l of LEGS) {
      const o = l.a === portId ? l.b : l.b === portId ? l.a : null;
      const q = o ? PORT_POINTS[o] : null;
      if (!q) continue;
      let dx = q.x - p.x;
      if (dx > VB_WIDTH / 2) dx -= VB_WIDTH;
      if (dx < -VB_WIDTH / 2) dx += VB_WIDTH;
      const d = Math.hypot(dx, q.y - p.y) || 1;
      lx += dx / d;
      ly += (q.y - p.y) / d;
    }
  const ln = Math.hypot(lx, ly);
  const lane = ln > 0.2 ? { x: lx / ln, y: ly / ln } : { x: 0.6, y: 0.8 };
  let dir = { ...lane, dist: ROADS_DIST + (lane.y < 0 ? -lane.y * 12 : 0) };
  const land = onLand();
  if (p && land) {
    // 32 bearings and how far out; each scored by how much of a sprite there (and of her neighbour
    // either side) would stand on land at the lifts the chart draws, and by how much of the quay's
    // own berth fan (its seaward side) the anchored ships would cover.
    let best = Infinity;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const d = { x: Math.cos(a), y: Math.sin(a) };
      const up = d.y < 0 ? -d.y * 12 : 0;
      for (let extra = -8; extra <= 60; extra += 4) {
        const dist = ROADS_DIST + up + extra;
        let wet = 0;
        let fan = 0;
        for (const side of [0, 1, -1]) {
          const ox = d.x * dist - d.y * side * ROADS_FAN;
          const oy = d.y * dist + d.x * side * ROADS_FAN;
          // Zoomed right in (1.8) counts a tenth: a place clear at every fit beats one clear only there.
          for (const lift of BERTH_LIFTS)
            for (const [sx, sy] of HULL_PTS) if (land(p.x + (ox + sx) * lift, p.y + (oy + sy) * lift)) wet += (side === 0 ? 3 : 2) * (lift > 1.5 ? 0.1 : 1);
          const me = spriteBox({ x: p.x + ox, y: p.y + oy }, 1);
          for (let k = 0; k < 4; k++) fan += overlap(me, spriteBox(berthSpot(portId, k, 1), 1)) * (side === 0 ? 1 : 0.5);
        }
        const score = wet * 10 + fan / 6 + extra * 0.35 + (1 - (d.x * lane.x + d.y * lane.y)) * 2;
        if (score < best) {
          best = score;
          dir = { ...d, dist };
        }
      }
    }
  }
  roadsDir.set(portId, dir);
  return dir;
}

/** The roads' fan place `k` off `portId` (offset from the port, lift 1): 0, +1, -1, +2... across the offshore way. */
function roadsFan(portId: string, k: number): { x: number; y: number } {
  const d = roadsDirOf(portId);
  const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
  // `dist` already allows for a sprite standing 25 units above her waterline when she lies north.
  return { x: d.x * d.dist - d.y * side * ROADS_FAN, y: d.y * d.dist + d.x * side * ROADS_FAN };
}

/** At most this many places in the roads are planned per port (more waiting ships follow the fan). */
const ROADS_MAX = 4;
const roadsAt = new Map<string, { x: number; y: number }[]>();
/**
 * The roads' places off a port. The fan across the offshore way (`roadsFan`) wherever a ship there
 * stands wholly on water at the desktop and phone fits; where the water is too narrow for it (a river
 * or a small bay: Alexandria, Calcutta), the nearest open water to that fan place (`openWater`), with
 * prices for covering the quay's berths, the fort and the ships already waiting, so the anchorage
 * closes up into a short line along the channel rather than standing ashore. Ships waiting there may
 * then overlap a little, like the berths in a narrow reach.
 */
function roadsPlan(portId: string): { x: number; y: number }[] {
  const hit = roadsAt.get(portId);
  if (hit) return hit;
  const p = PORT_POINTS[portId];
  const out: { x: number; y: number }[] = [];
  if (!p) {
    roadsAt.set(portId, out);
    return out;
  }
  const fort: Box = { x0: p.x - 18, y0: p.y - 21, x1: p.x + 18, y1: p.y + 17 };
  const berths = [0, 1, 2, 3].map(k => spriteBox(berthSpot(portId, k, 1), 1));
  for (let k = 0; k < ROADS_MAX; k++) {
    const fan = roadsFan(portId, k);
    const n = hullCounts(p, fan);
    if (n[1] + n[2] === 0) {
      out.push(fan);
      continue;
    }
    let pick = fan;
    let best = Infinity;
    for (const c of openWater(portId)) {
      const me = spriteBox({ x: p.x + c.x, y: p.y + c.y }, 1);
      let cover = overlap(me, fort) * 3;
      berths.forEach((b, i) => (cover += overlap(me, b) * (i < 3 ? 1 : 0.5)));
      let crowd = 0;
      for (const q of out) crowd += overlap(me, spriteBox({ x: p.x + q.x, y: p.y + q.y }, 1));
      const score = c.n[0] * 4 + c.n[3] * 1.5 + cover / 30 + crowd / 45 + Math.hypot(c.x - fan.x, c.y - fan.y) / 10;
      if (score < best) {
        best = score;
        pick = { x: c.x, y: c.y };
      }
    }
    out.push(pick);
  }
  roadsAt.set(portId, out);
  return out;
}

/** Her waterline in the roads off `portId`, `k`-th of the ships waiting there, at `lift`. */
export function roadsSpot(portId: string, k: number, lift: number): { x: number; y: number } {
  const p = PORT_POINTS[portId] ?? { x: 0, y: 0 };
  const o = roadsPlan(portId)[k] ?? roadsFan(portId, k);
  return { x: p.x + o.x * lift, y: p.y + o.y * lift };
}

/**
 * Wharves (port upgrades, sim/upgrades.ts): a captain's private jetty beside the fort, with her
 * ship tied at its end. Its own side of the port, apart from the quay's public berths (`berthSpot`)
 * and the roads: of thirty-two bearings, the one where a sprite at the jetty's end stands least on
 * land and least on the fort, the berth fan, the anchorage, and the establishments' marks under
 * the wall, with a small price for pointing away from open water. Several wharves at one port fan
 * across that bearing. Chart units at lift 1, from the port's point to her waterline.
 */
const WHARF_DIST = 34;
const WHARF_FAN = 30;
/** At most this many wharves are placed per port (one per captain; six seats at most). */
const WHARF_MAX = 6;
/** The six points of a sprite tested for land (about her waterline and up her masts), at lift 1. */
const HULL_PTS = [[0, 0], [-12, -4], [14, -4], [0, -18], [-10, 3], [12, 3]] as const;
/** How many of a sprite's six points stand on land at each of `BERTH_LIFTS`, her waterline `o` off the port `p` at lift 1. */
function hullCounts(p: { x: number; y: number }, o: { x: number; y: number }): number[] {
  return BERTH_LIFTS.map(lift => {
    let n = 0;
    for (const [sx, sy] of HULL_PTS) if (landAt(p.x + (o.x + sx) * lift, p.y + (o.y + sy) * lift)) n++;
    return n;
  });
}
/**
 * Whether her six points stand on water at lifts 1 and 1.25 with a unit to spare each way: the raster
 * samples each unit at its centre, and the drawn coast can lie up to a unit off it.
 */
function afloat(p: { x: number; y: number }, o: { x: number; y: number }): boolean {
  for (const lift of [1, 1.25])
    for (const [sx, sy] of HULL_PTS) if (landAt(p.x + (o.x + sx) * lift, p.y + (o.y + sy) * lift)) return false;
  for (const lift of [1, 1.25])
    for (const [sx, sy] of HULL_PTS) {
      const x = p.x + (o.x + sx) * lift, y = p.y + (o.y + sy) * lift;
      if (landAt(x - 1, y) || landAt(x + 1, y) || landAt(x, y - 1) || landAt(x, y + 1)) return false;
    }
  return true;
}
const openCache = new Map<string, { x: number; y: number; n: number[] }[]>();
/**
 * Every place within 96 units of a port (a 3-unit grid, lift 1) where a sprite stands wholly on water
 * at the desktop and phone fits (lifts 1 and 1.25), with her land counts at each of `BERTH_LIFTS`. Only
 * built for a port whose roads or wharves do not fit their usual places (narrow waters), about 4,000
 * places and 100,000 raster reads, once.
 */
function openWater(portId: string): { x: number; y: number; n: number[] }[] {
  const hit = openCache.get(portId);
  if (hit) return hit;
  const p = PORT_POINTS[portId];
  const out: { x: number; y: number; n: number[] }[] = [];
  if (p)
    for (let y = -96; y <= 96; y += 3)
      for (let x = -96; x <= 96; x += 3) {
        if (x * x + y * y > 96 * 96 || !afloat(p, { x, y })) continue;
        out.push({ x, y, n: hullCounts(p, { x, y }) });
      }
  openCache.set(portId, out);
  return out;
}
const wharfDir = new Map<string, { x: number; y: number; sign: 1 | -1 }>();
const wharfAt = new Map<string, { x: number; y: number }[]>();
/** The thirty-two bearings' places for a port's wharves, best first, and the spots chosen from them. */
function wharfPlan(portId: string): void {
  if (wharfDir.has(portId)) return;
  const p = PORT_POINTS[portId];
  const roads = roadsDirOf(portId);
  const sea = seawardOf(portId);
  let dir: { x: number; y: number; sign: 1 | -1 } = { x: -roads.x, y: -roads.y, sign: 1 };
  const land = onLand();
  const offsets: { x: number; y: number }[] = [];
  if (!p) {
    wharfDir.set(portId, dir);
    wharfAt.set(portId, offsets);
    return;
  }
  // The fort, its flag and the row of establishments' marks under it (up to five captains).
  const fort: Box = { x0: p.x - 18, y0: p.y - 21, x1: p.x + 18, y1: p.y + 17 };
  /** Her waterline (offset from the port, lift 1) on bearing `d`, `side` places across it, `ext` further out. */
  const spotOn = (d: { x: number; y: number }, side: number, ext = 0) => {
    const up = d.y < 0 ? -d.y * 12 : 0;
    return { x: d.x * (WHARF_DIST + up + ext) - d.y * side * WHARF_FAN, y: d.y * (WHARF_DIST + up + ext) + d.x * side * WHARF_FAN };
  };
  /** How many of a sprite's six points stand on land there. */
  // Tested at the lifts the chart draws (the whole wharf scales about the port with lift), and
  // counted as the worst of the fits and a little further in (0.8 to 1.25); zoomed right in (1.8)
  // only a tenth a point, so a place clear at every fit is never given up for one clear only there.
  const hullLand = (o: { x: number; y: number }) => {
    let worst = 0;
    let far = 0;
    for (const lift of BERTH_LIFTS) {
      let n = 0;
      for (const [sx, sy] of HULL_PTS) if (land(p.x + (o.x + sx) * lift, p.y + (o.y + sy) * lift)) n++;
      if (lift > 1.5) far = n;
      else worst = Math.max(worst, n);
    }
    return worst + far * 0.1;
  };
  /** Whether the point a share `t` along the jetty is on land at any of the fits. */
  const jettyDry = (o: { x: number; y: number }, t: number) => {
    const { a, b } = jettyOf(o);
    const x = a.x + (b.x - a.x) * t - p.x, y = a.y + (b.y - a.y) * t - p.y;
    return BERTH_LIFTS.some(lift => lift < 1.5 && land(p.x + x * lift, p.y + y * lift));
  };
  /** Its jetty as MapView draws it (from the wall to just past her hull), at lift 1. */
  const jettyOf = (o: { x: number; y: number }) => {
    const len = Math.hypot(o.x, o.y) || 1;
    const [ux, uy] = [o.x / len, o.y / len];
    return { a: { x: p.x + ux * 7, y: p.y + uy * 7 + 3 }, b: { x: p.x + o.x + ux * 6, y: p.y + o.y + uy * 6 + 3 } };
  };
  /** Whether the jetty ends in open water: its outer half (from the coast out) and its end all at sea. */
  const jettyWet = (o: { x: number; y: number }) => {
    for (let t = 0.35; t <= 1.0001; t += 0.065) if (jettyDry(o, t)) return false;
    return true;
  };
  const clashOf = (o: { x: number; y: number }) => {
    const me = spriteBox({ x: p.x + o.x, y: p.y + o.y }, 1);
    // Covering the fort or its marks matters most: they are what the port card explains.
    let clash = overlap(me, fort) * 5;
    for (let k = 0; k < 3; k++) clash += overlap(me, spriteBox(berthSpot(portId, k, 1), 1));
    for (let k = 0; k < 2; k++) clash += overlap(me, spriteBox(roadsSpot(portId, k, 1), 1));
    return clash;
  };
  // The bearing for the first wharf, and the side the second takes (as before this round).
  const bearings: { d: { x: number; y: number }; score: number }[] = [];
  let best = Infinity;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const d = { x: Math.cos(a), y: Math.sin(a) };
    const [w0, wa, wb] = [hullLand(spotOn(d, 0)), hullLand(spotOn(d, 1)), hullLand(spotOn(d, -1))];
    // The second wharf takes the wetter-free side; the third the other.
    const sign: 1 | -1 = wa <= wb ? 1 : -1;
    const wet = w0 * 3 + Math.min(wa, wb) + Math.max(wa, wb) * 0.5;
    // Open water lies the port's seaward way; pointing straight back into the land costs a little.
    const rest = clashOf(spotOn(d, 0)) / 25 + (1 - (d.x * sea.x + d.y * sea.y)) * 0.6;
    const score = wet * 10 + rest;
    // A further wharf alone on this bearing (straight out) is scored by that place only.
    bearings.push({ d, score: w0 * 30 + rest });
    if (score < best) {
      best = score;
      dir = { ...d, sign };
    }
  }
  // Each further wharf fans across that bearing while its ship and jetty end in open water, clear of
  // the ships already tied up. Where the fan runs onto the coast (a third wharf along a beach), she
  // takes the next clear bearing instead, the nearest to the first wharf's among equals.
  // The quay's first three berths and the first two places in the roads: a wharf's ship must not
  // lie on them either (they share the port's open water).
  const others = [0, 1, 2].map(k => berthSpot(portId, k, 1)).concat([0, 1].map(k => roadsSpot(portId, k, 1)));
  const clearOf = (o: { x: number; y: number }) => {
    const me = spriteBox({ x: p.x + o.x, y: p.y + o.y }, 1);
    const { a, b } = jettyOf(o);
    for (const q of others) if (overlap(me, spriteBox(q, 1)) > 160) return false;
    for (const q of offsets) {
      const them = spriteBox({ x: p.x + q.x, y: p.y + q.y }, 1);
      // Neighbours across one fan touch at their rigging (about 62 units); more is a collision.
      if (overlap(me, them) > 80) return false;
      // Her jetty must not run under a ship already tied up.
      for (let t = 0.3; t <= 1.0001; t += 0.1) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        if (x > them.x0 + 3 && x < them.x1 - 3 && y > them.y0 + 3 && y < them.y1 - 3) return false;
      }
    }
    return true;
  };
  const good = (o: { x: number; y: number }) => hullLand(o) < 1 && jettyWet(o) && clearOf(o);
  /** How wrong a place is, for a port where no place is good: land under her, then a dry jetty, then a collision. */
  const badness = (o: { x: number; y: number }) => {
    let dry = 0;
    for (let t = 0.5; t <= 1.0001; t += 0.125) if (jettyDry(o, t)) dry++;
    const me = spriteBox({ x: p.x + o.x, y: p.y + o.y }, 1);
    let hit = 0;
    for (const q of offsets) hit += overlap(me, spriteBox({ x: p.x + q.x, y: p.y + q.y }, 1));
    for (const q of others) hit += overlap(me, spriteBox(q, 1));
    return hullLand(o) * 10 + dry * 6 + hit / 15;
  };
  // The places a further wharf may take: straight out on every bearing, a little further out, and
  // across each bearing's own fan.
  const places: { o: { x: number; y: number }; d: { x: number; y: number }; score: number }[] = [];
  for (const { d, score } of bearings)
    for (const ext of [-12, 0, 12, 24, 36, 48])
      for (const side of [0, 1, -1]) places.push({ o: spotOn(d, side, ext), d, score: score + Math.abs(ext) * 0.25 + Math.abs(side) * 2 });
  for (let k = 0; k < WHARF_MAX; k++) {
    const side = (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2)) * dir.sign;
    const fan = spotOn(dir, side);
    if (good(fan)) {
      offsets.push(fan);
      continue;
    }
    let pick: { x: number; y: number } | null = null;
    let pickScore = Infinity;
    for (const { o, d, score } of places) {
      if (!good(o)) continue;
      // Near the first wharf's bearing reads as one waterfront rather than wharves all round the port.
      const s = score + (1 - (d.x * dir.x + d.y * dir.y)) * 1.5;
      if (s < pickScore) {
        pickScore = s;
        pick = o;
      }
    }
    if (!pick) {
      // Narrow waters (a river, a small bay: Alexandria, Calcutta, Hamburg): no place clear of the
      // ships already tied up. Then a place where she stands wholly afloat at the desktop and phone
      // fits (any of the planned places, or the open water round the port), closing up on the wharves
      // already there (moored alongside one another, as at a shared stage) before the quay's berths,
      // and with a price for a jetty that runs over land.
      const cands: { x: number; y: number; n?: number[] }[] = [fan, ...places.map(q => q.o), ...openWater(portId)];
      for (const c of cands) {
        // The open water's places are afloat and counted already; the planned places are tested here.
        if (!c.n && !afloat(p, c)) continue;
        const n = c.n ?? hullCounts(p, c);
        const me = spriteBox({ x: p.x + c.x, y: p.y + c.y }, 1);
        // Alongside a wharf already there (half a hull over hers at most), never on top of her.
        let crowd = 0;
        let near = Infinity;
        for (const q of offsets) {
          const ov = overlap(me, spriteBox({ x: p.x + q.x, y: p.y + q.y }, 1));
          crowd += ov / 8 + Math.max(0, ov - 500) / 8;
          near = Math.min(near, Math.hypot(c.x - q.x, c.y - q.y));
        }
        let cover = overlap(me, fort) * 2;
        for (const q of others) cover += overlap(me, spriteBox(q, 1));
        const len = Math.hypot(c.x, c.y) || 1;
        const s0 = n[0] * 1.5 + n[3] * 1.5 + crowd + cover / 6 + (offsets.length ? near / 10 + len / 30 : len / 12) + (1 - (c.x * dir.x + c.y * dir.y) / len) * 1.5;
        // The jetty (the dearest test) only for a place that could still win.
        if (s0 >= pickScore) continue;
        let dry = 0;
        for (let t = 0.2; t <= 1.0001 && dry <= 4; t += 0.05) if (jettyDry(c, t)) dry++;
        if (dry > 4) continue;
        const s = s0 + dry * 1.5;
        if (s < pickScore) {
          pickScore = s;
          pick = { x: c.x, y: c.y };
        }
      }
    }
    if (!pick) {
      // Nowhere clear (a port hemmed in by land): the least wrong place.
      let worst = Infinity;
      for (const { o, score } of [{ o: fan, score: 0 }, ...places]) {
        const s = badness(o) + score / 10;
        if (s < worst) {
          worst = s;
          pick = o;
        }
      }
    }
    offsets.push(pick ?? fan);
  }
  wharfDir.set(portId, dir);
  wharfAt.set(portId, offsets);
}

/** The bearing from a port out along its wharves' jetties (a unit vector): the first wharf's. */
export function wharfDirOf(portId: string): { x: number; y: number } {
  wharfPlan(portId);
  const d = wharfDir.get(portId)!;
  return { x: d.x, y: d.y };
}

/** Her waterline at the `k`-th wharf of `portId` (by its owner's order there), at `lift`. */
export function wharfSpot(portId: string, k: number, lift: number): { x: number; y: number } {
  const p = PORT_POINTS[portId] ?? { x: 0, y: 0 };
  wharfPlan(portId);
  const list = wharfAt.get(portId) ?? [];
  let o = list[k];
  if (!o) {
    // Past the places planned (more wharves than seats): further out along the fan, as before.
    const d = wharfDir.get(portId) ?? { x: 0.6, y: 0.8, sign: 1 as const };
    const side = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * d.sign;
    const up = d.y < 0 ? -d.y * 12 : 0;
    o = { x: d.x * (WHARF_DIST + up) - d.y * side * WHARF_FAN, y: d.y * (WHARF_DIST + up) + d.x * side * WHARF_FAN };
  }
  return { x: p.x + o.x * lift, y: p.y + o.y * lift };
}

/**
 * The establishments' marks under a fort (one per captain with a warehouse or wharf), as a box
 * about the port's point at `lift`, for the name layout to keep clear of. Must match PortFort's row.
 */
export const ESTAB_MARK = { y0: 9.4, y1: 16.4, step: 7 } as const;
export function estabBox(count: number, lift: number, fortScale = 1): Box {
  const half = (count * ESTAB_MARK.step) / 2 + 0.6;
  const k = lift * fortScale;
  return { x0: -half * k, y0: ESTAB_MARK.y0 * k, x1: half * k, y1: ESTAB_MARK.y1 * k };
}

/** The sprite's box around her centre (hull, masts and the hit area). */
export function spriteBox(c: { x: number; y: number }, lift: number): Box {
  return { x0: c.x - 14 * lift, y0: c.y - 25 * lift, x1: c.x + 18 * lift, y1: c.y + 6 * lift };
}

/** Ship names are 9 units, weight 600 (700 in hand), tracking 0.04em. */
export const SHIP_NAME_FONT = 9;

/**
 * A ship name's width in ems, measured like a port name's (bold, the wider weight) plus tracking.
 * The old estimate of 0.61em a letter ran short for wide names ("Thermopylae" measured near
 * 0.66em), so names placed by it still touched their neighbours.
 */
const shipWidthCache = new Map<string, number>();
function shipEmWidth(text: string): number {
  const hit = shipWidthCache.get(text);
  if (hit !== undefined) return hit;
  let em = text.length * 0.61;
  try {
    if (measureCtx === undefined) measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    if (measureCtx) {
      const family = getComputedStyle(document.documentElement).getPropertyValue('--tr-font-ui').trim() || 'system-ui, sans-serif';
      measureCtx.font = `700 100px ${family}`;
      const w = measureCtx.measureText(text).width;
      if (w > 0) em = w / 100 + text.length * 0.04;
    }
  } catch {
    // keep the estimate
  }
  shipWidthCache.set(text, em);
  return em;
}

/** A ship name's full width in chart units at lift 1 (multiply by lift). */
export function shipNameWidth(text: string): number {
  return shipEmWidth(text) * SHIP_NAME_FONT;
}

/** Her name's box: under her at sea, over her masts in port (pennant included). */
export function shipNameBox(c: { x: number; y: number }, text: string, inPort: boolean, lift: number): Box {
  const ly = inPort ? -27 : 17;
  const half = shipNameWidth(text) / 2;
  return { x0: c.x + (1.5 - half - 7) * lift, y0: c.y + (ly - 8) * lift, x1: c.x + (1.5 + half + 1) * lift, y1: c.y + (ly + 2.5) * lift };
}

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

const shift = (b: Box, x: number, y: number): Box => ({ x0: b.x0 + x, y0: b.y0 + y, x1: b.x1 + x, y1: b.y1 + y });

export interface ShipObstacle {
  id: string;
  sprite: Box;
  /** Her name's box, when it is drawn. */
  name: Box | null;
  /** Never fade the ship in hand or under the pointer. */
  keep: boolean;
}

export function layoutLabels(obstacles: ShipObstacle[], lift: number): LabelLayout {
  const ports: Record<string, PortLabel> = {};
  // Obstacles near the date line are also tried one world over, so a ship drawn past the edge
  // still pushes the name of the port beside her in the next copy.
  const obs: Box[] = [];
  for (const o of obstacles) {
    for (const s of [0, -VB_WIDTH, VB_WIDTH]) {
      obs.push(shift(o.sprite, s, 0));
      if (o.name) obs.push(shift(o.name, s, 0));
    }
  }
  // Every port's mark is an obstacle to every other port's name.
  const marks: Box[] = PORTS.map(p => {
    const pt = PORT_POINTS[p.id];
    return { x0: pt.x - 7 * lift, y0: pt.y - 12 * lift, x1: pt.x + 7 * lift, y1: pt.y + 4 * lift };
  });
  /** Each port's placed name (absolute), by port index; null until placed. */
  const placedAt: (Box | null)[] = PORTS.map(() => null);
  /** Whether that name touches another port's name where it was placed. */
  const crowded: boolean[] = PORTS.map(() => false);
  const gap = LABEL_GAP * lift;

  /** The best place for one port's name against everything and every other name placed so far. */
  const placeOne = (pi: number): { best: PortLabel; touching: boolean } | null => {
    const port = PORTS[pi];
    const p = PORT_POINTS[port.id];
    const text = port.name.toUpperCase();
    const authored = port.labelSide as Side;
    let best: PortLabel | null = null;
    let bestScore = Infinity;
    let bestTouch = false;
    // Tested with a clear gap round it, so a name never lands flush against a ship's name or a
    // tag ("Cutty SarkLONDON"): touching counts as a collision.
    const hitOf = (abs: Box, area: number) => {
      const padded = { x0: abs.x0 - gap, y0: abs.y0 - gap * 0.5, x1: abs.x1 + gap, y1: abs.y1 + gap * 0.5 };
      let hit = 0;
      let touch = false;
      for (const b of obs) hit += overlap(padded, b);
      // Another port's name keeps a full gap above and below as well (a name's drawn halo and
      // descenders reach past its box, so two names a half gap apart read as touching). Two names
      // touching at all cost more than leaving the authored side for any other: a sliver of
      // overlap once kept BOMBAY flush under CALCUTTA because moving cost more than the sliver.
      // Names across the date line count too.
      const roomy = { x0: padded.x0, y0: abs.y0 - gap, x1: padded.x1, y1: abs.y1 + gap };
      for (let j = 0; j < placedAt.length; j++) {
        const b = placedAt[j];
        if (!b || j === pi) continue;
        for (const s of [0, -VB_WIDTH, VB_WIDTH]) {
          const o = overlap(roomy, s ? shift(b, s, 0) : b);
          if (o > 0) {
            hit += o * 1.5 + area * 0.6;
            touch = true;
          }
        }
      }
      for (let i = 0; i < marks.length; i++) if (i !== pi) hit += overlap(abs, marks[i]) * 0.25;
      return { hit, touch };
    };
    // At full tracking first; then, only where every place touched another name, at close tracking.
    for (const tight of [false, true]) {
      if (tight && !bestTouch) break;
      for (const [rank, side] of labelOrder(port.id, authored).entries()) {
        const g = labelBox(side, text, lift, tight);
        const area = (g.box.x1 - g.box.x0) * (g.box.y1 - g.box.y0);
        // The side's own place first, then nudged a little further out (and, over or under the
        // port, a little either way; beside it, a little up or down, level with the fort's flag or
        // its foot), so a name crowded on every side still finds a clear gap.
        const [ox, oy] = side === 'e' ? [1, 0] : side === 'w' ? [-1, 0] : side === 'n' ? [0, -1] : [0, 1];
        const nudges: [number, number][] = [[0, 0], [ox * 4, oy * 3], [ox * 8, oy * 6]];
        if (side === 'n' || side === 's') nudges.push([8, 0], [-8, 0], [16, 0], [-16, 0], [26, 0], [-26, 0]);
        else nudges.push([ox * 2, -7], [ox * 2, 7], [ox * 4, -12], [ox * 4, 12]);
        let done = false;
        for (const [n, [nx, ny]] of nudges.entries()) {
          const dx = g.dx + nx * lift;
          const dy = g.dy + ny * lift;
          const box = shift(g.box, nx * lift, ny * lift);
          const { hit, touch } = hitOf(shift(box, p.x, p.y), area);
          // A small price for leaving the authored side, and a smaller one for each nudge, so a name
          // only moves for a real collision; close tracking costs more than any side at full.
          const score = hit + rank * area * 0.12 + n * area * 0.03 + (tight ? area * 0.45 : 0);
          if (score < bestScore) {
            bestScore = score;
            bestTouch = touch;
            best = { side, dx, dy, anchor: g.anchor, box, text, ...(tight ? { tight } : {}) };
          }
          if (hit === 0) {
            done = rank === 0 && !tight;
            break;
          }
        }
        if (done) return best ? { best, touching: false } : null;
      }
    }
    return best ? { best, touching: bestTouch } : null;
  };

  // In order, each against those placed before it; then once more for any name still touching
  // another, against all the others, so a name placed early that took the only gap a later
  // neighbour had can step aside for it.
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (let pi = 0; pi < PORTS.length; pi++) {
      if (pass > 0 && !crowded[pi]) continue;
      const got = placeOne(pi);
      if (!got) continue;
      const p = PORT_POINTS[PORTS[pi].id];
      ports[PORTS[pi].id] = got.best;
      placedAt[pi] = shift(got.best.box, p.x, p.y);
      crowded[pi] = got.touching;
      moved = true;
    }
    // A name touching another marks both (the earlier one may be the one that should move).
    if (pass === 0)
      for (let i = 0; i < PORTS.length; i++)
        if (crowded[i])
          for (let j = 0; j < PORTS.length; j++) {
            const a = placedAt[i], b = placedAt[j];
            if (i !== j && a && b && overlap({ x0: a.x0 - gap, y0: a.y0 - gap, x1: a.x1 + gap, y1: a.y1 + gap }, b) > 0) crowded[j] = true;
          }
    if (!moved || !crowded.some(Boolean)) break;
  }
  const placed = placedAt.filter((b): b is Box => !!b);

  const fadedShipNames = new Set<string>();
  for (const o of obstacles) {
    if (!o.name || o.keep) continue;
    for (const s of [0, -VB_WIDTH, VB_WIDTH]) {
      const n = shift(o.name, s, 0);
      if (placed.some(b => overlap(n, b) > (n.x1 - n.x0) * (n.y1 - n.y0) * 0.08)) {
        fadedShipNames.add(o.id);
        break;
      }
    }
  }
  return { ports, fadedShipNames };
}

/**
 * Keep a name inside the visible stretch of the pane. `left` and `right` are the visible edges in
 * this copy's chart units. Returns the horizontal shift to apply, or null when the port itself is
 * off the visible stretch (then the name is not drawn: half a name at the edge reads as "NCISCO").
 */
export function edgeShift(px: number, box: Box, left: number, right: number, pad: number): number | null {
  if (px < left || px > right) return null;
  const x0 = px + box.x0;
  const x1 = px + box.x1;
  if (x1 - x0 > right - left - 2 * pad) return 0;
  if (x0 < left + pad) return left + pad - x0;
  if (x1 > right - pad) return right - pad - x1;
  return 0;
}


/**
 * Names at a crowded quay (bible 4.16, "Own, berthed"). Ships in port fan out on the seaward side of the
 * quay, a few units apart, so a name over each one's masts lay across its neighbours' names. A quay
 * shows one name instead, the ship under the pointer or in hand, with a "+2" chip for the rest; the
 * chip opens the whole list, one line a ship, on hover, focus or a tap. All in chart units.
 */
export const BERTH_LINE = 11;

export interface BerthLine {
  id: string;
  text: string;
  rival: boolean;
  colour: string;
}

export interface BerthTagGeom {
  /**
   * Each drawn line: `left` is where its text starts (all lines share one left edge, so their
   * pennants stand in a column), `y` its baseline, `w` the text's estimated width.
   */
  rows: { line: BerthLine; left: number; y: number; w: number }[];
  /** The "+N" chip beside the first line, whenever others share the quay (pressed while open). */
  chip: { x: number; y: number; w: number; h: number; text: string } | null;
  box: Box;
}

/** Half a ship name's width at 9 units (measured, as `shipNameBox` uses), before lift. */
export const nameHalf = (text: string) => shipNameWidth(text) / 2;

/**
 * Lay out a quay's names from the top of its berth stack (`top`, chart units) upwards, or from its
 * keels (`bottom`) downwards when `below`. `lines[0]` is the ship named; the rest are drawn only
 * when `open`. Below the keels the names sit level with the quay, so they start east of `portX`
 * (the port's own mark and its west-side name), never across them.
 */
export function berthTag(
  x: number,
  top: number,
  bottom: number,
  lines: BerthLine[],
  open: boolean,
  below: boolean,
  lift: number,
  portX?: number,
): BerthTagGeom {
  const drawn = open ? lines : lines.slice(0, 1);
  const step = BERTH_LINE * lift;
  const base = below ? bottom + 12 * lift : top - 2 * lift;
  // Centred on the named ship; an open list keeps the widest line centred and the rest aligned to it.
  const maxHalf = Math.max(...drawn.map(l => nameHalf(l.text)));
  let left = x + (1.5 - maxHalf) * lift;
  if (below && portX !== undefined) left = Math.max(left, portX + 14 * lift);
  const rows = drawn.map((line, i) => ({ line, left, y: below ? base + i * step : base - i * step, w: nameHalf(line.text) * 2 * lift }));
  let chip: BerthTagGeom['chip'] = null;
  if (lines.length > 1) {
    const text = `+${lines.length - 1}`;
    const w = (text.length * 5.6 + 8) * lift;
    const h = 11 * lift;
    chip = { x: left + rows[0].w + 4 * lift, y: rows[0].y - 8.5 * lift, w, h, text };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rows) {
    x0 = Math.min(x0, r.left - 8 * lift);
    x1 = Math.max(x1, r.left + r.w + 2 * lift);
    y0 = Math.min(y0, r.y - 8 * lift);
    y1 = Math.max(y1, r.y + 2.5 * lift);
  }
  if (chip) {
    x1 = Math.max(x1, chip.x + chip.w);
    y0 = Math.min(y0, chip.y);
    y1 = Math.max(y1, chip.y + chip.h);
  }
  return { rows, chip, box: { x0, y0, x1, y1 } };
}

/**
 * Names of ships at sea (bible 4.16, "Own, at sea"). A name hangs under her hull, but two ships
 * sailing close together laid each other's names across their hulls ("Cutty Sark" over
 * "Thermopylae" off Cape Town, a name half under a neighbour's sprite off Bombay). Each name now
 * tries its places in order, under her, over her masts, beside her east and west, then the same a
 * step further out with a thin leader line back to her, scored by how much of the name another
 * ship's sprite, a name already placed, a quay's names or a port's mark would hide. Three or more
 * ships whose sprites touch are one crowd: one name (the ship in hand or under the pointer, else
 * the viewer's own, else the first) with a "+N" chip, exactly like a crowded quay.
 *
 * Chart units throughout. Display only: nothing here reads or writes the game.
 */
export interface SeaShip {
  id: string;
  /** Her sprite's centre (waterline), as `shipCentre` gives it. */
  c: { x: number; y: number };
  text: string;
  /** In hand or under the pointer: placed first and named in a crowd. */
  keep: boolean;
  /** The viewer's own ship: placed before rivals and named in a crowd ahead of them. */
  mine: boolean;
  rival: boolean;
  colour: string;
}

export interface SeaName {
  id: string;
  /** The text's anchor point and baseline (absolute chart units). */
  x: number;
  y: number;
  anchor: Anchor;
  /** The name's box (pennant included), absolute. */
  box: Box;
  /** A leader line from her hull to the name, when the name stands a step off. */
  leader: { x1: number; y1: number; x2: number; y2: number } | null;
  /** Which place won: 's', 'n', 'e', 'w', or the same with '2'/'3' a step further out. */
  place: string;
  /** Her sprite's centre and the name drawn, so the name can be kept inside the pane later. */
  c: { x: number; y: number };
  text: string;
}

export interface SeaCrowd {
  /** Stable key: the crowd's ship ids, sorted. */
  key: string;
  ids: string[];
  /** Where the tag is drawn: centred on the named ship, above the masts or under the keels. */
  x: number;
  top: number;
  bottom: number;
  below: boolean;
  lines: BerthLine[];
}

export interface SeaLayout {
  names: Record<string, SeaName>;
  crowds: SeaCrowd[];
  /** Every box a sea name or crowd tag takes, for the port names to avoid. */
  boxes: { id: string; box: Box }[];
}

/** Places to try, in order: [dx, dy, anchor, ring] with ring 0 beside her, 1 and 2 further out. */
const SEA_PLACES: [string, number, number, Anchor, number][] = [
  ['s', 1.5, 17, 'middle', 0],
  ['n', 1.5, -29, 'middle', 0],
  ['e', 27, -6, 'start', 0],
  ['w', -23, -6, 'end', 0],
  ['s2', 1.5, 31, 'middle', 1],
  ['n2', 1.5, -42, 'middle', 1],
  ['e2', 40, -6, 'start', 1],
  ['w2', -36, -6, 'end', 1],
  ['s3', 1.5, 45, 'middle', 2],
  ['n3', 1.5, -55, 'middle', 2],
];

function seaNameGeom(c: { x: number; y: number }, text: string, place: (typeof SEA_PLACES)[number], lift: number): SeaName {
  const [key, dx, dy, anchor, ring] = place;
  const w = shipNameWidth(text);
  const x = c.x + dx * lift;
  const y = c.y + dy * lift;
  // The pennant stands 7 units before the text (left of it), whatever the anchor.
  const tx0 = anchor === 'start' ? x : anchor === 'end' ? x - w * lift : x - (w / 2) * lift;
  const box = { x0: tx0 - 7 * lift, y0: y - 8 * lift, x1: tx0 + (w + 1) * lift, y1: y + 2.5 * lift };
  let leader: SeaName['leader'] = null;
  if (ring > 0) {
    // From her hull's nearest edge to the name's nearest edge.
    const k = key[0];
    if (k === 's') leader = { x1: c.x + 1.5 * lift, y1: c.y + 6 * lift, x2: c.x + 1.5 * lift, y2: box.y0 + 1 * lift };
    else if (k === 'n') leader = { x1: c.x + 1.5 * lift, y1: c.y - 25 * lift, x2: c.x + 1.5 * lift, y2: box.y1 };
    else if (k === 'e') leader = { x1: c.x + 18 * lift, y1: c.y - 9 * lift, x2: box.x0, y2: y - 3 * lift };
    else leader = { x1: c.x - 14 * lift, y1: c.y - 9 * lift, x2: box.x1, y2: y - 3 * lift };
  }
  return { id: '', x, y, anchor, box, leader, place: key, c, text };
}

/**
 * Lay out the names of ships at sea. `sprites` are every ship's sprite box on the chart (in port
 * and at sea); `fixed` are boxes nothing may sit on lightly (the quays' tags, ports'
 * marks). `open` is the key of a crowd whose list is open.
 */
export function layoutSeaNames(
  sea: SeaShip[],
  sprites: { id: string; box: Box }[],
  fixed: Box[],
  lift: number,
  open: string | null,
  /** The ship under the pointer: named in her crowd, without moving anyone else's name. */
  hovered: string | null = null,
): SeaLayout & { openCrowd: SeaCrowd | null } {
  const wrap = (b: Box) => [b, shift(b, -VB_WIDTH, 0), shift(b, VB_WIDTH, 0)];
  const spriteObs = sprites.flatMap(s => wrap(s.box).map(box => ({ id: s.id, box })));
  const fixedObs = fixed.flatMap(wrap);
  const marks: Box[] = PORTS.flatMap(p => {
    const pt = PORT_POINTS[p.id];
    return wrap({ x0: pt.x - 7 * lift, y0: pt.y - 12 * lift, x1: pt.x + 7 * lift, y1: pt.y + 4 * lift });
  });
  // Each port's name on its authored side: the port names are placed after the ships' and step
  // aside for them, but a ship's name that leaves a port's usual place free saves the move.
  const portNames: Box[] = PORTS.flatMap(p => {
    const pt = PORT_POINTS[p.id];
    return wrap(shift(labelBox(p.labelSide as Side, p.name.toUpperCase(), lift).box, pt.x, pt.y));
  });

  // Crowds: ships at sea whose sprites touch (a little slack), joined transitively.
  const parent = sea.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const pad = 2 * lift;
  const sb = sea.map(s => spriteBox(s.c, lift));
  for (let i = 0; i < sea.length; i++)
    for (let j = i + 1; j < sea.length; j++) {
      const a = sb[i];
      const b = sb[j];
      let dx = Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) % VB_WIDTH;
      if (dx > VB_WIDTH / 2) dx = VB_WIDTH - dx;
      if (dx < a.x1 - a.x0 + pad && Math.abs(a.y0 - b.y0) < a.y1 - a.y0 + pad) parent[find(i)] = find(j);
    }
  const groups = new Map<number, number[]>();
  sea.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));

  const rank = (s: SeaShip) => (s.keep ? 0 : s.mine ? 1 : 2);
  const names: Record<string, SeaName> = {};
  const boxes: { id: string; box: Box }[] = [];
  const placed: Box[] = [];
  const crowds: SeaCrowd[] = [];
  let openCrowd: SeaCrowd | null = null;
  const singles: SeaShip[] = [];
  const hits = (b: Box, selfId: string | null) => {
    let h = 0;
    for (const o of spriteObs) if (o.id !== selfId) h += overlap(b, o.box) * 12;
    for (const o of fixedObs) h += overlap(b, o) * 6;
    for (const o of placed) for (const w of wrap(o)) h += overlap(b, w) * 6;
    for (const m of marks) h += overlap(b, m) * 2;
    for (const m of portNames) h += overlap(b, m) * 3;
    return h;
  };

  for (const idx of groups.values()) {
    if (idx.length < 3) {
      for (const i of idx) singles.push(sea[i]);
      continue;
    }
    const crowdRank = (s: SeaShip) => (s.id === hovered ? -1 : rank(s));
    const list = idx.map(i => sea[i]).sort((a, b) => crowdRank(a) - crowdRank(b) || a.c.x - b.c.x || (a.id < b.id ? -1 : 1));
    const named = list[0];
    const key = idx.map(i => sea[i].id).sort().join(',');
    let top = Infinity, bottom = -Infinity;
    for (const i of idx) {
      top = Math.min(top, sb[i].y0);
      bottom = Math.max(bottom, sb[i].y1);
    }
    const lines: BerthLine[] = list.map(s => ({ id: s.id, text: s.text, rival: s.rival, colour: s.colour }));
    const isOpen = open === key;
    const ids = new Set(idx.map(i => sea[i].id));
    // Above the masts or under the keels, centred on the named ship or slid east or west along
    // the crowd, whichever hides least (ties go under and centred, like a lone name).
    const score = (below: boolean, x: number) => {
      const g = berthTag(x, top, bottom, lines, false, below, lift);
      let h = 0;
      for (const o of spriteObs) if (!ids.has(o.id)) h += overlap(g.box, o.box) * 12;
      for (const o of fixedObs) h += overlap(g.box, o) * 6;
      for (const m of marks) h += overlap(g.box, m) * 2;
      for (const m of portNames) h += overlap(g.box, m) * 3;
      return h;
    };
    let below = true;
    let cx = named.c.x;
    let bestScore = Infinity;
    for (const [k, [b, dx]] of ([[true, 0], [false, 0], [true, 40], [true, -40], [false, 40], [false, -40], [true, 80], [true, -80]] as [boolean, number][]).entries()) {
      const sc = score(b, named.c.x + dx * lift) * (1 + k * 0.02) + k * 0.5;
      if (sc < bestScore) { bestScore = sc; below = b; cx = named.c.x + dx * lift; }
      if (sc <= 0.5 && k === 0) break;
    }
    const crowd: SeaCrowd = { key, ids: list.map(s => s.id), x: cx, top, bottom, below, lines };
    crowds.push(crowd);
    if (isOpen) openCrowd = crowd;
    const g = berthTag(crowd.x, top, bottom, lines, isOpen, below, lift);
    placed.push(g.box);
    boxes.push({ id: `sea:${key}`, box: g.box });
  }

  singles.sort((a, b) => rank(a) - rank(b) || a.c.x - b.c.x || (a.id < b.id ? -1 : 1));
  for (const s of singles) {
    let best: SeaName | null = null;
    let bestScore = Infinity;
    for (const [i, place] of SEA_PLACES.entries()) {
      const g = seaNameGeom(s.c, s.text, place, lift);
      const area = (g.box.x1 - g.box.x0) * (g.box.y1 - g.box.y0);
      const h = hits(g.box, s.id);
      // A small price for each step from under her, and a larger one for a leader line.
      const score = h + area * (i * 0.04 + place[4] * 0.3);
      if (score < bestScore) {
        bestScore = score;
        best = g;
      }
      if (h === 0 && i === 0) break;
      // A clear place beside her beats any place further out.
      if (h === 0 && place[4] === 0 && i < 4) break;
    }
    if (!best) continue;
    best.id = s.id;
    names[s.id] = best;
    placed.push(best.box);
    boxes.push({ id: s.id, box: best.box });
  }
  return { names, crowds, boxes, openCrowd };
}

/**
 * Keep a sea name inside the visible stretch of the pane (`left`, `right`: this copy's visible
 * edges in chart units, `pad` the margin). A name beside her east or west that would run off an
 * edge flips to her other side when that fits; any other name slides inward, its leader line
 * following. A ship wholly off the visible stretch gets null (draw nothing in this copy). Returns
 * the same object when nothing moves. Display only, per frame, cheap: the layout itself never
 * reads the pan.
 */
export function seaNameInside(n: SeaName, lift: number, left: number, right: number, pad: number): SeaName | null {
  // A ship wholly off the visible stretch has no name drawn there (half a name at the edge reads
  // as junk, as with port names); while any of her sprite is on it, her name is kept inside.
  if (n.c.x + 18 * lift < left || n.c.x - 14 * lift > right) return null;
  const lo = left + pad;
  const hi = right - pad;
  if (n.box.x0 >= lo && n.box.x1 <= hi) return n;
  const k = n.place[0];
  if (k === 'e' || k === 'w') {
    const want = (k === 'e' ? 'w' : 'e') + n.place.slice(1);
    const place = SEA_PLACES.find(p => p[0] === want);
    if (place) {
      const g = seaNameGeom(n.c, n.text, place, lift);
      if (g.box.x0 >= lo && g.box.x1 <= hi) return { ...g, id: n.id };
    }
  }
  const dx = slideInside(n.box, lo, hi);
  if (!dx) return n;
  return {
    ...n,
    x: n.x + dx,
    box: shift(n.box, dx, 0),
    leader: n.leader ? { ...n.leader, x2: n.leader.x2 + dx } : null,
  };
}

/** A tag moved sideways by `dx` chart units (rows, chip and box together). */
export function shiftTag(g: BerthTagGeom, dx: number): BerthTagGeom {
  if (!dx) return g;
  return {
    rows: g.rows.map(r => ({ ...r, left: r.left + dx })),
    chip: g.chip ? { ...g.chip, x: g.chip.x + dx } : null,
    box: shift(g.box, dx, 0),
  };
}

/** How far to move a box sideways to bring it inside [lo, hi] (0 if it is, or cannot fit). */
function slideInside(b: Box, lo: number, hi: number): number {
  if (b.x1 - b.x0 > hi - lo) return 0;
  if (b.x0 < lo) return lo - b.x0;
  if (b.x1 > hi) return hi - b.x1;
  return 0;
}

/**
 * The same for a tag anchored at `ax` (its named ship): slid inside the visible stretch while
 * some of that ship's sprite is on it, null (not drawn in this copy) when none is.
 */
export function tagInside(g: BerthTagGeom, ax: number, left: number, right: number, pad: number, lift: number): BerthTagGeom | null {
  if (ax + 18 * lift < left || ax - 14 * lift > right) return null;
  return shiftTag(g, slideInside(g.box, left + pad, right - pad));
}

/**
 * Ships at sea whose sprites would lie on each other on screen (two clippers at almost the same
 * point off Bombay) are fanned apart sideways, as berths fan along a quay: display only. Ships whose
 * sprites come within `FAN_STEP` of each other across and within most of a sprite's height up and
 * down are one group; the group is spread west to east (ties by ship id, so it is deterministic)
 * at least `FAN_STEP` apart, centred where the group was, so no ship moves further than the fan
 * needs. Returns each moved ship's offset in chart units at this `lift`; ships not moved are absent.
 */
export const FAN_STEP = 30;
export function fanSea(
  ships: { id: string; c: { x: number; y: number } }[],
  lift: number,
  /** Sprites that do not move (ships berthed or at anchor): a ship at sea on one steps aside. */
  fixed: { x: number; y: number }[] = [],
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  const n = ships.length;
  if (n === 0) return out;
  const step = FAN_STEP * lift;
  const tall = 24 * lift;
  const parent = ships.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const wrapDx = (a: number, b: number) => {
    let d = b - a;
    if (d > VB_WIDTH / 2) d -= VB_WIDTH;
    if (d < -VB_WIDTH / 2) d += VB_WIDTH;
    return d;
  };
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (Math.abs(wrapDx(ships[i].c.x, ships[j].c.x)) < step && Math.abs(ships[i].c.y - ships[j].c.y) < tall) parent[find(i)] = find(j);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    const x0 = ships[idx[0]].c.x;
    // West to east, unwrapped about the first ship; ties by id.
    const list = idx
      .map(i => ({ id: ships[i].id, x: x0 + wrapDx(x0, ships[i].c.x) }))
      .sort((a, b) => a.x - b.x || (a.id < b.id ? -1 : 1));
    const target = list.map(s => s.x);
    for (let k = 1; k < target.length; k++) target[k] = Math.max(target[k], target[k - 1] + step);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const back = mean(list.map(s => s.x)) - mean(target);
    list.forEach((s, k) => {
      const dx = target[k] + back - s.x;
      if (Math.abs(dx) > 0.01) out[s.id] = { x: dx, y: 0 };
    });
  }
  // Then off any sprite that stays put: away from it, by just enough (once, so it stays small).
  if (fixed.length)
    for (const s of ships) {
      const at = s.c.x + (out[s.id]?.x ?? 0);
      let push = 0;
      for (const f of fixed) {
        const d = wrapDx(f.x, at + push);
        if (Math.abs(d) >= step || Math.abs(f.y - s.c.y) >= tall) continue;
        push += d >= 0 ? step - d : -step - d;
      }
      if (push) out[s.id] = { x: (out[s.id]?.x ?? 0) + push, y: 0 };
    }
  return out;
}
