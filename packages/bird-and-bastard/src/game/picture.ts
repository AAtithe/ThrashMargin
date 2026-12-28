/**
 * What can be painted and kept: every building, tree, field, bridge and flag, each told in a few plain words (a Recipe)
 * so that a worker can be asked for it. Sprites (sprites.ts) decides which are wanted and holds them.
 */
import type { Kind } from '../sim/types';
import { drawBridge, drawBridgeRail, drawBuilding, drawRuin, drawSite, drawWorks } from './buildings';
import { drawCannon, drawGear, drawTent } from './camp';
import { drawField, drawFlag, drawOutcrop, drawScrub, drawTree, type FieldState, type Joined, type ScrubKind, type TreeKind } from './flora';
import { Stage, type Ctx, type P2, type Season } from './kit';

type Stock = Partial<Record<string, number>>;
export type Recipe =
  | { t: 'house'; kind: Kind; level: number; v: number; empty?: boolean }
  | { t: 'site'; kind: Kind; level: number; v: number; p: number; left: Stock }
  | { t: 'ruin'; kind: Kind; level: number; v: number; left: Stock }
  | { t: 'works'; kind: Kind; level: number; v: number }
  | { t: 'tree'; kind: TreeKind; v: number; age: number }
  | { t: 'rock'; v: number; left: 1 | 2 | 3 }
  | { t: 'deck' | 'rail'; ends: P2[]; level: number }
  | { t: 'field'; state: FieldState; v: number; joined: Joined; edge: 'wall' | 'balk' }
  | { t: 'flag'; at: number; blow: number; full: boolean; cloth: string }
  | { t: 'tent'; v: number; house: number; lord: boolean }
  | { t: 'gear'; v: number }
  /** For a hedge on the ground of a battle, which men stand behind. */
  | { t: 'scrub'; kind: ScrubKind; v: number }
  | { t: 'cannon'; face: number };

/** Half the width there must be room for, and how far above and below the place it stands on. */
export type Room = readonly [number, number, number];
export interface PictureAsk {
  of: Recipe | ((st: Stage) => void);
  room: Room;
  seed: number;
  season: Season;
  /** Pixels to one pixel of the world. */
  res: number;
  /** Half the width of the body, and how far below, where only the shadow needs the whole room. */
  slim?: readonly [number, number];
}
export type Pad = HTMLCanvasElement | OffscreenCanvas;
/** Something painted, from a canvas of the page's or out of a worker. */
export type Painted = Pad | ImageBitmap;
export interface Picture { body: Painted; shade: Painted; w: number; bw: number; bh: number; up: number; h: number; res: number }

export function pad(w: number, h: number): Pad {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Where to get a canvas to paint on. `use` names what it is for, so that whoever lends them can lend the same again. */
export type Lend = (w: number, h: number, use: 'body' | 'shade') => Pad;

function draw(st: Stage, r: Recipe): void {
  switch (r.t) {
    case 'house': drawBuilding(st, r.kind, r.level, r.v, r.empty); break;
    case 'site': drawSite(st, r.kind, r.level, r.v, r.p, r.left); break;
    case 'ruin': drawRuin(st, r.kind, r.level, r.v, r.left); break;
    case 'works': drawWorks(st, r.kind, r.level, r.v); break;
    case 'tree': drawTree(st, r.kind, r.v, r.age); break;
    case 'rock': drawOutcrop(st, r.v, r.left); break;
    case 'deck': drawBridge(st, r.ends, r.level); break;
    case 'rail': drawBridgeRail(st, r.ends, r.level); break;
    case 'field': drawField(st, r.state, r.v, st.season, r.joined, r.edge); break;
    case 'flag': drawFlag(st.g, 0, 0, r.at, r.blow, r.full, st.season, r.cloth); break;
    case 'tent': drawTent(st, r.v, r.house, r.lord); break;
    case 'gear': drawGear(st, r.v); break;
    case 'scrub': drawScrub(st, r.kind, r.v); break;
    case 'cannon': drawCannon(st, r.face); break;
  }
}

export function paintPicture(a: PictureAsk, lend: Lend = pad): Picture {
  const { res, room: [w, up, down] } = a;
  const [bw, low] = a.slim ?? [w, down];
  const make = (r: number, half: number, under: number, use: 'body' | 'shade') => {
    const g = lend(Math.ceil(half * 2 * r), Math.ceil((up + under) * r), use).getContext('2d') as Ctx;
    g.setTransform(r, 0, 0, r, half * r, up * r);
    return g;
  };
  const g = make(res, bw, low, 'body');
  // A shadow is soft, and wants no more than half the points.
  const h = make(Math.max(0.4, res * 0.55), w, down, 'shade');
  const st = new Stage(g, h, a.seed, a.season);
  if (typeof a.of === 'function') a.of(st); else draw(st, a.of);
  st.flush();
  return { body: g.canvas as Pad, shade: h.canvas as Pad, w, bw, bh: up + low, up, h: up + down, res };
}
