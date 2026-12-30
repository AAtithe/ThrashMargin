/** The picture at the head of a chapter's page (components/Vignette.tsx): a few of the buildings it is about, drawn as they stand on the map. Painted by a worker. */
import { drawScrub, drawTree } from './flora';
import type { TreeKind } from './growing';
import { SHADE_ALPHA, stream, type Ctx } from './kit';
import { pad, type Pad } from './pad';
import { Stage } from './stage';
import { drawBuilding, drawLive } from './buildings';
import type { Kind } from '../sim/types';

/** Which chapter, how many points wide and high, how many to a pixel of the page, and the colours of its grass in the light and out of it. */
export interface VignetteAsk { no: number; W: number; H: number; dpr: number; lit: string; turf: string }

/** Each building: what, its level, how far along the picture and how far down it, and whether nobody is at home. */
type Stand = [Kind, number, number, number, boolean?];
const SCENES: readonly (readonly Stand[])[] = [
  [['cottage', 1, 0.2, 0.62], ['farm', 1, 0.36, 0.72], ['hall', 1, 0.57, 0.66], ['cottage', 1, 0.75, 0.6], ['cottage', 1, 0.87, 0.78]],
  [['cottage', 1, 0.16, 0.62, true], ['cottage', 1, 0.29, 0.76, true], ['hall', 1, 0.52, 0.66], ['sheepfold', 1, 0.7, 0.72], ['cottage', 1, 0.86, 0.66]],
  [['cottage', 2, 0.17, 0.7], ['pele', 1, 0.34, 0.76], ['hall', 2, 0.57, 0.7], ['watch', 1, 0.75, 0.62], ['store', 2, 0.88, 0.76]],
  [['store', 2, 0.14, 0.66], ['market', 1, 0.32, 0.74], ['weaver', 2, 0.48, 0.64], ['quay', 2, 0.68, 0.7], ['cottage', 2, 0.87, 0.66]],
  [['chapel', 2, 0.2, 0.72], ['hall', 3, 0.5, 0.74], ['stable', 2, 0.72, 0.7], ['cottage', 3, 0.87, 0.64]],
  [['cottage', 3, 0.14, 0.66], ['pele', 2, 0.3, 0.8], ['chapel', 3, 0.54, 0.74], ['hall', 3, 0.8, 0.76]],
  [['butts', 1, 0.15, 0.7], ['smithy', 3, 0.29, 0.66], ['hall', 4, 0.56, 0.78], ['pele', 3, 0.79, 0.8], ['cottage', 3, 0.92, 0.62]],
];
/** The eighth is the first again, as it always was; and the ninth, a store and a farm with nobody at the door. */
const NINTH: readonly Stand[] = [['farm', 3, 0.16, 0.7, true], ['store', 3, 0.33, 0.76], ['hall', 4, 0.56, 0.76], ['chapel', 3, 0.78, 0.74], ['cottage', 3, 0.92, 0.62, true]];
const TREES: readonly TreeKind[] = ['oak', 'ash', 'birch', 'thorn'];

export function paintVignette({ no, W, H, dpr, lit, turf }: VignetteAsk): Pad {
  const cv = pad(W, H);
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  const r = stream(no * 977 + 5);
  const grass = g.createLinearGradient(0, 0, W * 0.35, H);
  grass.addColorStop(0, lit);
  grass.addColorStop(1, turf);
  g.fillStyle = grass;
  g.fillRect(0, 0, W, H);
  // Ground that has been walked on and grazed, in soft patches.
  for (let i = 0; i < 26; i++) {
    const [x, y, s] = [r() * W, r() * H, (18 + r() * 60) * dpr];
    const p = g.createRadialGradient(x, y, 0, x, y, s);
    const c = i % 3 ? '40, 46, 22' : '150, 140, 82';
    p.addColorStop(0, `rgba(${c}, 0.16)`);
    p.addColorStop(1, `rgba(${c}, 0)`);
    g.fillStyle = p;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  const k = Math.max(0.62, Math.min(1.15, H / dpr / 128)) * dpr;
  const scene = (no === 9 ? NINTH : SCENES[no - 1]) ?? SCENES[0];
  // On a narrow page the outermost stand off the edge, and the middle keeps its size.
  const spread = Math.max(W, 560 * dpr);
  const at = (u: number) => W / 2 + (u - 0.5) * spread;
  const things: { y: number; draw: (st: Stage) => void; x: number; live?: Stand }[] = scene.map(b => ({ x: at(b[2]), y: b[3] * H, draw: st => drawBuilding(st, b[0], b[1], Math.round(b[2] * 20), b[4]), live: b }));
  for (let i = 0; i < 26; i++) {
    const x = r() * W; const y = (i % 2 ? r() * 0.3 : 0.86 + r() * 0.2) * H; const kind = TREES[Math.floor(r() * 4)]; const v = Math.floor(r() * 8);
    if (scene.some(b => Math.abs(at(b[2]) - x) < 34 * k && Math.abs(b[3] * H - y) < 50 * k)) continue;
    things.push({ x, y, draw: st => drawTree(st, kind, v, 0.75 + r() * 0.25) });
  }
  for (let i = 0; i < 16; i++) { const x = r() * W; const y = (0.35 + r() * 0.6) * H; const v = Math.floor(r() * 6); const kind = (['tussock', 'bush', 'stones'] as const)[i % 3]; if (!scene.some(b => Math.abs(at(b[2]) - x) < 40 * k && Math.abs(b[3] * H - y) < 36 * k)) things.push({ x, y, draw: st => drawScrub(st, kind, v) }); }
  for (const t of things.sort((a, b) => a.y - b.y)) {
    const layers = [0, 1].map(() => { const c = pad(Math.ceil(330 * k), Math.ceil(330 * k)); (c.getContext('2d') as Ctx).setTransform(k, 0, 0, k, 160 * k, 200 * k); return c; });
    const st = new Stage(layers[1].getContext('2d') as Ctx, layers[0].getContext('2d') as Ctx, Math.round(t.x), 1);
    t.draw(st);
    st.flush();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = SHADE_ALPHA;
    g.drawImage(layers[0], t.x - 160 * k, t.y - 200 * k);
    g.globalAlpha = 1;
    g.drawImage(layers[1], t.x - 160 * k, t.y - 200 * k);
    if (t.live) {
      g.setTransform(k, 0, 0, k, t.x, t.y);
      drawLive(g, t.live[0], t.live[1], Math.round(t.live[2] * 20), { on: !t.live[4], t: 3, season: 1, wind: 0.6 });
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
  }
  return cv;
}
