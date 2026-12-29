/** Canvases to paint on, wherever the painting is done, and the pair of them that every kept picture is (sprites.ts). */
import type { Ctx, Season } from './kit';

/** Half the width there must be room for, and how far above and below the place it stands on. */
export type Room = readonly [number, number, number];
export interface Canvas {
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

/** Something painted on two canvases of its own, itself on one and its shadow on the other, by whoever knows how. */
export function paint(a: Canvas, of: (body: Ctx, shade: Ctx) => void, lend: Lend = pad): Picture {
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
  of(g, h);
  return { body: g.canvas as Pad, shade: h.canvas as Pad, w, bw, bh: up + low, up, h: up + down, res };
}
