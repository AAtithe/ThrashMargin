/** What the screen has drawn on the ground of a field: who is chosen, what they have been told, whom they might go against. */
import type { Ctx } from '../kit';
import { PX, type Land } from './land';
import type { Body } from './ranks';

export const GOLD = '#ffd83a';
export const DARK = 'rgba(24,20,10,.78)';
type P = [number, number];

/** A place on the ground, a little way from a company's front, as it shows. */
const at = (land: Land, b: { x: number; y: number; a: number }, ahead: number, over: number): P => { const [c, s] = [Math.cos(b.a), Math.sin(b.a)]; const [x, y] = [b.x + c * ahead - s * over, b.y + s * ahead + c * over]; return [x, land.high(x, y)]; };

/** The ground a company covers, drawn round it, with the way it faces. `half` is half its front and `deep` how far back it goes, in pixels. */
export function ring(g: Ctx, land: Land, b: { x: number; y: number; a: number }, half: number, deep: number, scale: number, colour: string, wide: number, dash: readonly number[] = [], fill = ''): void {
  const pad = 9;
  const [h, f, r] = [half + pad, pad + 5, -deep - pad];
  // Followed over the ground a step at a time, so that on a slope it lies on the slope.
  const p: P[] = [];
  const run = (a0: number, o0: number, a1: number, o1: number) => { const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, o1 - o0) / 26)); for (let i = 0; i < n; i++) p.push(at(land, b, a0 + ((a1 - a0) * i) / n, o0 + ((o1 - o0) * i) / n)); };
  const e = 7;
  run(f, -h + e, f, -10); run(f, -10, f + 9, 0); run(f + 9, 0, f, 10); run(f, 10, f, h - e); run(f, h - e, f - e, h); run(f - e, h, r + e, h); run(r + e, h, r, h - e); run(r, h - e, r, -h + e); run(r, -h + e, r + e, -h); run(r + e, -h, f - e, -h); run(f - e, -h, f, -h + e);
  g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath();
  g.lineJoin = 'round';
  if (fill) { g.fillStyle = fill; g.fill(); }
  g.setLineDash(dash.map(d => d / scale));
  g.strokeStyle = DARK; g.lineWidth = (wide + 2.2) / scale; g.stroke();
  g.strokeStyle = colour; g.lineWidth = wide / scale; g.stroke();
  g.setLineDash([]);
}

/** The way to a place, as an arrow on the ground. `to` in pixels of the flat. */
export function way(g: Ctx, land: Land, from: P, to: P, scale: number, colour: string, hot: boolean, run = 0): void {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (long < 24) return;
  const n = Math.max(2, Math.ceil(long / 30));
  const [ux, uy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  const head = Math.min(long * 0.4, 15 / scale);
  const p: P[] = Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * (long - head * 0.7); const [x, y] = [from[0] + ux * u, from[1] + uy * u]; return [x, land.high(x, y)]; });
  const tip: P = [to[0], land.high(to[0], to[1])];
  const line = () => { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); };
  const wing = (k: number): P => { const [x, y] = [to[0] - ux * head - uy * head * 0.55 * k, to[1] - uy * head + ux * head * 0.55 * k]; return [x, land.high(x, y)]; };
  const [a, b] = [wing(1), wing(-1)];
  g.lineCap = g.lineJoin = 'round';
  for (const [c, w] of [[DARK, 5.6], [colour, 3]] as const) {
    g.strokeStyle = g.fillStyle = c;
    // A charge is one unbroken line; a walk is a line of paces.
    g.setLineDash(hot || w > 5 ? [] : [11 / scale, 7 / scale]); g.lineDashOffset = -run / scale;
    line(); g.lineWidth = w / scale; g.globalAlpha = w > 5 && !hot ? 0.55 : 1; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    g.beginPath(); g.moveTo(...tip); g.lineTo(...a); g.lineTo(...b); g.closePath(); g.lineWidth = (w > 5 ? 3 : 0.6) / scale; g.stroke(); g.fill();
  }
}
/** Half the front of a company and how deep it is, in pixels. */
export function extent(b: Body): [number, number] {
  const c = b.c;
  const file = { bill: 20, bow: 22, arms: 20, horse: 28, gun: 40 }[c.arm];
  const rank = { bill: 20, bow: 26, arms: 20, horse: 40, gun: 30 }[c.arm];
  if (c.arm === 'gun') { const guns = Math.ceil(c.men / 5); return [guns * 26 + 6, 46]; }
  return [(c.files * file * PX) / 20, (Math.max(0, Math.ceil(c.men / Math.max(1, c.files)) - 1) * rank * PX) / 10 + 8];
}
