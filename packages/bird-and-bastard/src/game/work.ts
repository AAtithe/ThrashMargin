/** The things a worker can be given to do (hands.ts), done the same way by the page itself where there are no workers. */
import type { Season } from './kit';
import { LayPainter } from './layer';
import { paintChunk } from './paint';
import { CHUNK, SIDE, type Patch, type Res } from './patch';
import { paintLand, paintLife, type LandAsk, type LifeAsk } from './small';
import { mapFor } from '../sim/maps';
import { makerName } from '../sim/makers';
import type { Kind, MapSize } from '../sim/types';
import { Ground } from './ground';
import { pad, paintPicture, type Pad, type Painted, type Picture, type Lend, type PictureAsk } from './picture';
import { about } from './buildings';
import type { Known } from './buildings/sorts';
import { paintVignette, type VignetteAsk } from './vignette';
import { paintFigures, type FigureAsk, type Page } from './field/figures';

interface Dale { seed: string; size: MapSize; maker?: string }
/** A square of ground. `half` is the same painted at full size and brought down to half, for the view from far off; `draft` one point in four, for the moment before the rest is there. */
export type GroundAsk = Dale & { t: 'ground'; season: number; cx: number; cy: number; res: Res; half?: boolean; draft?: boolean };
export type Job =
  | GroundAsk
  /** `bare` is only the paths, which come before anything finer anywhere. */
  | (Dale & { t: 'lay'; patch: Patch; bare: boolean })
  | { t: 'picture'; ask: PictureAsk }
  /** What the plans of these buildings know beside their pictures. */
  | { t: 'about'; of: [string, [Kind, number, number]][] }
  /** The picture at the head of a chapter's page. */
  | { t: 'vignette'; ask: VignetteAsk }
  /** A page of men for a field battle. */
  | { t: 'figures'; ask: FigureAsk }
  | (Dale & { t: 'land'; land: LandAsk; /** Without it, only the bare land. */ life?: LifeAsk });
export type Done =
  | { t: 'about'; known: [string, Known][] }
  | { t: 'square'; c: Painted }
  /** The worn earth and all that lies on it, and the shadow of the scrub: none if it is only the bare paths. */
  | { t: 'laid'; body: Painted; shade: Painted | null }
  | { t: 'picture'; p: Picture }
  | { t: 'figures'; p: Page };

interface Lent { g: Ground; lay: LayPainter }
/** The grounds there are: the dale's, and that of a field battle while one is fought. */
const lands = new Map<string, Lent>();
const whose = (seed: string, size: MapSize, maker: string | undefined) => `${makerName({ maker })}/${seed}/${size}`;
/** A ground already built, so as not to build it again: the page's own, or a copy of it that came to a worker without its methods. */
export function lend(seed: string, size: MapSize, g: Ground): Lent {
  if (!(g instanceof Ground)) Object.setPrototypeOf(g, Ground.prototype);
  const key = whose(seed, size, g.map.maker);
  const l = { g, lay: new LayPainter(g, lent) };
  lands.delete(key);
  if (lands.size > 1) lands.delete(lands.keys().next().value!);
  lands.set(key, l);
  return l;
}
const dale = ({ seed, size, maker }: Dale): Lent => lands.get(whose(seed, size, maker)) ?? lend(seed, size, new Ground(mapFor(seed, size, maker)));
let bare: { key: string; c: Pad } | null = null;

/** What this browser lets a worker do: an old one has no canvas off the page, and can only reckon out the colours of the ground. */
export function can(): 'all' | 'ground' | 'none' {
  try { const c = pad(2, 2); const g = c.getContext('2d'); if (g && typeof createImageBitmap === 'function') return 'all'; } catch { /* no canvas */ }
  return typeof createImageBitmap === 'function' ? 'ground' : 'none';
}
const inWorker = typeof document === 'undefined';
/**
 * A worker paints on the same two canvases over and over, and hands over a copy of the part it used. To make a canvas
 * in a worker the browser may have to wait for the page to finish its frame, and hundreds are painted as a dale opens.
 */
const scratch: Partial<Record<'body' | 'shade', { c: Pad; w: number; h: number }>> = {};
const lent: Lend = (w, h, use) => {
  if (!inWorker) return pad(w, h);
  let s = scratch[use];
  if (!s || s.c.width < w || s.c.height < h) scratch[use] = s = { c: pad(Math.max(SIDE, w, s?.c.width ?? 0), Math.max(SIDE, h, s?.c.height ?? 0)), w, h };
  else {
    // Where a canvas cannot be told to begin again, giving it its own width does the same.
    const g = s.c.getContext('2d') as CanvasRenderingContext2D;
    if (typeof g.reset === 'function') g.reset(); else s.c.width = s.c.width;
  }
  s.w = w;
  s.h = h;
  return s.c;
};
const handed = (c: Pad, use: 'body' | 'shade'): Promise<Painted> | Painted => {
  const s = scratch[use];
  return inWorker && s?.c === c ? createImageBitmap(c, 0, 0, s.w, s.h) : c;
};

/** Four points into one. */
function halved(d: Uint8ClampedArray, n: number): Uint8ClampedArray {
  const m = n >> 1;
  const o = new Uint8ClampedArray(m * m * 4);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const a = (j * 2 * n + i * 2) * 4;
    const b = a + n * 4;
    const k = (j * m + i) * 4;
    for (let q = 0; q < 3; q++) o[k + q] = (d[a + q] + d[a + 4 + q] + d[b + q] + d[b + 4 + q] + 2) >> 2;
    o[k + 3] = 255;
  }
  return o;
}
async function square(d: Uint8ClampedArray, n: number): Promise<Painted> {
  const px = new ImageData(d as Uint8ClampedArray<ArrayBuffer>, n, n);
  if (typeof createImageBitmap === 'function') try { return await createImageBitmap(px); } catch { /* laid on a canvas instead */ }
  const c = pad(n, n);
  (c.getContext('2d') as CanvasRenderingContext2D).putImageData(px, 0, 0);
  // A canvas cannot be sent to the page as it is.
  return 'transferToImageBitmap' in c ? c.transferToImageBitmap() : c;
}

export async function doJob(job: Job, done: (d: Done) => void): Promise<void> {
  if (job.t === 'about') { done({ t: 'about', known: job.of.map(([name, look]) => [name, about(...look)]) }); return; }
  if (job.t === 'vignette') { const c = paintVignette(job.ask); done({ t: 'square', c: inWorker ? await createImageBitmap(c) : c }); return; }
  if (job.t === 'picture') {
    const p = paintPicture(job.ask, lent);
    // Both are taken now, before anything else is painted over them.
    const [body, shade] = await Promise.all([handed(p.body as Pad, 'body'), handed(p.shade as Pad, 'shade')]);
    done({ t: 'picture', p: { ...p, body, shade } });
    return;
  }
  if (job.t === 'figures') {
    const p = paintFigures(job.ask, lent);
    const [body, shade] = await Promise.all([handed(p.body, 'body'), handed(p.shade, 'shade')]);
    done({ t: 'figures', p: { ...p, body, shade } });
    return;
  }
  const { g, lay } = dale(job);
  if (job.t === 'ground') {
    const every = job.draft ? 4 : 1;
    const d = paintChunk(g, job.season as Season, job.cx, job.cy, job.res, every);
    done({ t: 'square', c: job.half ? await square(halved(d, CHUNK), CHUNK >> 1) : await square(d, CHUNK / every) });
  } else if (job.t === 'lay') {
    const q = lay.paint(job.patch, job.bare);
    const [body, shade] = await Promise.all([handed(q.body, 'body'), q.shade && handed(q.shade, 'shade')]);
    done({ t: 'laid', body, shade });
  } else {
    const key = `${job.seed}/${job.size}/${job.land.season}/${job.land.w}`;
    if (bare?.key !== key) bare = { key, c: paintLand(g, job.land) };
    const c = job.life ? paintLife(g, bare.c, job.life) : bare.c;
    if (!job.life) bare = null; // whoever asked has it now
    done({ t: 'square', c: inWorker ? await createImageBitmap(c) : c });
  }
}
/** What goes with a thing done, rather than being copied. */
export function gifts(d: Done): Transferable[] {
  if (d.t === 'about') return [];
  const all = d.t === 'square' ? [d.c] : d.t === 'laid' ? [d.body, d.shade] : [d.p.body, d.p.shade];
  return all.filter((c): c is ImageBitmap => typeof ImageBitmap !== 'undefined' && c instanceof ImageBitmap);
}
