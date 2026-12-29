/** A building on fire. The flames are laid over the standing building from its own roofs, so they always run where the thatch is. */
import { frame, up, within } from '../kit';
import { blaze } from '../fx';
import type { Part } from './pen';

export const lot = (n: number): number => { const v = Math.sin(n * 91.7 + 2.3) * 43758.5453; return v - Math.floor(v); };
/** Which of its roofs burn: the ones that stand on their own walls. */
export const homes = (parts: readonly Part[]): Part[] => parts.filter(q => !q.o.base).slice(0, 3);

/** Fire in the roofs. `k` is how far it has got, 0 a lick at the eaves, 1 the whole of it alight. */
export function drawBurning(g: CanvasRenderingContext2D, parts: readonly Part[], k: number, t: number, wind: number): void {
  if (k <= 0) return;
  homes(parts).forEach(({ x, y, o }, i) => {
    const q = Math.max(0, Math.min(1, k * 1.5 - i * 0.35));
    if (q <= 0) return;
    const { l, d, h = 19, a = 0 } = o;
    const R = frame(x, y, a);
    const r = o.r ?? d * 0.62;
    const span = l * 0.5 * (0.25 + 0.75 * q);
    const [p0, p1] = [up(R(-span, 0, h + r)), up(R(span, 0, h + r))];
    const side = Math.cos(a) >= 0 ? 1 : -1;
    // Where it has burnt through: holes in the near slope, black at the edge, that spread as it goes.
    const holes = Array.from({ length: 8 }, (_, j) => { const [u, v, z] = [lot(i * 9 + j) * 1.7 - 0.85, 0.12 + lot(i * 9 + j + 40) * 0.74, lot(i * 9 + j + 80)]; const at = up(R(u * l * 0.5, (d / 2 + 2) * side * v, h + r * (1 - v))); return { at, v, z, k: Math.max(0, Math.min(1, q * 1.7 - v * 0.6 - z * 0.25)) }; }).filter(e => e.k > 0.05).sort((e, f) => e.at[1] - f.at[1]);
    g.save();
    g.lineCap = 'round';
    for (const { at, k: w, z } of [{ at: within([p0, p0, p1, p1], 0, 0.1), k: q, z: 0.2 }, { at: within([p0, p0, p1, p1], 0, 0.36), k: q, z: 0.8 }, { at: within([p0, p0, p1, p1], 0, 0.7), k: q, z: 0.6 }, { at: within([p0, p0, p1, p1], 0, 0.91), k: q, z: 0.1 }, ...holes]) {
      const c = 4 + (5 + z * 7) * w;
      const s = g.createRadialGradient(at[0], at[1], 0, at[0], at[1], c);
      s.addColorStop(0, `rgba(16,9,6,${0.95 * w})`); s.addColorStop(0.5, `rgba(22,12,7,${0.8 * w})`); s.addColorStop(0.72, `rgba(92,34,12,${0.5 * w})`); s.addColorStop(1, 'rgba(40,20,8,0)');
      g.fillStyle = s; g.fillRect(at[0] - c, at[1] - c, c * 2, c * 2);
    }
    g.globalCompositeOperation = 'lighter';
    const m = up(R(0, 0, h + r * 0.7));
    const rad = l * 0.95;
    const glow = g.createRadialGradient(...m, 2, ...m, rad);
    const f = 0.85 + 0.1 * Math.sin(t * 8.1 + i) + 0.07 * Math.sin(t * 13.3);
    glow.addColorStop(0, `rgba(255,140,52,${0.5 * q * f})`); glow.addColorStop(0.4, `rgba(220,90,28,${0.2 * q * f})`); glow.addColorStop(1, 'rgba(150,50,12,0)');
    g.fillStyle = glow; g.fillRect(m[0] - rad, m[1] - rad, rad * 2, rad * 2);
    g.globalCompositeOperation = 'source-over';
    // Along the ridge at the back, then the near slope, then the eaves, so that each stands before the last.
    blaze(g, ...p0, ...p1, 15 + 20 * q, t, wind, 11 + i * 7, 10);
    holes.forEach(({ at, k: w, z }, j) => { const e = 2 + 6 * z * w; blaze(g, at[0] - e, at[1] + 1, at[0] + e, at[1] + 1 + (z - 0.5) * 2, (7 + 13 * z) * (0.4 + 0.6 * w), t + j * 1.7, wind, 23 + i * 7 + j * 3, 0); });
    g.restore();
  });
}

/** The first of it: where one brand has caught. For the smoke, too: where it rises, and how wide the fire is. */
export function burningAt(parts: readonly Part[]): { x: number; y: number; w: number }[] {
  return homes(parts).map(({ x, y, o }) => { const m = up([x, y, (o.h ?? 19) + (o.r ?? o.d * 0.62)]); return { x: m[0], y: m[1], w: o.l }; });
}
