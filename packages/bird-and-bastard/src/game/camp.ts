/**
 * What an army sets down: tents about a tower, a ram under its own roof, ladders, and a banner planted where men are to
 * stand. Drawing only; where any of it goes is settled in host.ts.
 */
import { K, shone as L, type Ctx, type P2 } from './kit';

/** Half the width of a tent's picture, and how far it reaches above and below where it stands. */
export const TENT_ROOM = [40, 34, 16] as const;
/** A tree trunk shod with iron, slung in a frame on wheels under a roof of wet hides, brought up to a gate above it. `push` is from ramAt. */
export function drawRam(g: Ctx, push: number, front: boolean): void {
  // It lies a little aslant, its head up the picture at the gate.
  const at = (u: number, v: number, z: number): P2 => [u * 0.34 + v * 0.94, -u * 0.86 + v * 0.2 - z * K];
  const line = (a: P2, b: P2, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
  const poly = (p: P2[], c: string) => { g.fillStyle = c; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); };
  g.lineCap = g.lineJoin = 'round';
  if (!front) {
    for (const u of [-13, 13]) for (const v of [-7, 7]) line(at(u, v, 0), at(u, v * 0.96, 11), '#4e3b28', 1.7);
    const [a, b] = [at(-17 + push * 5, 0, 6), at(21 + push * 5, 0, 6)];
    line([a[0] + 1, a[1] + 3], [b[0] + 1, b[1] + 3], 'rgba(10,8,6,.4)', 4); line(a, b, '#3e2d1e', 4.6); line([a[0] - 0.8, a[1] - 0.6], [b[0] - 0.8, b[1] - 0.6], '#8a6c4a', 2);
    const e = at(17 + push * 5, 0, 6); line(e, b, '#4d5458', 5.2); line([e[0] - 0.9, e[1] - 0.6], [b[0] - 0.9, b[1] - 0.6], '#a7b0b4', 1.4);
    return;
  }
  for (const u of [-9, 9]) { const p = at(u, 8.4, 2.6); g.fillStyle = '#2b2017'; g.beginPath(); g.ellipse(p[0], p[1], 3.4, 3.8, 0, 0, 7); g.fill(); g.fillStyle = '#8c7354'; g.beginPath(); g.ellipse(p[0] - 0.4, p[1] - 0.3, 2.3, 2.7, 0, 0, 7); g.fill(); g.fillStyle = '#3b2c1e'; g.beginPath(); g.ellipse(p[0] - 0.2, p[1], 0.8, 0.9, 0, 0, 7); g.fill(); }
  // Two slopes of hide, patched and pegged, dark with water.
  const [r0, r1] = [at(-15, 0, 18), at(15, 0, 18)];
  poly([r0, r1, at(16, -9.4, 9.6), at(-16, -9.4, 9.6)], L('#7a5c42', 1.12));
  poly([r0, r1, at(16, 9.4, 9.6), at(-16, 9.4, 9.6)], L('#6b4f38', 0.72));
  for (const [u, c] of [[-10, '#8b6d50'], [-2, '#5d4330'], [7, '#7d5a40']] as const) { poly([at(u - 3.6, -0.6, 17.6), at(u + 3.8, -0.4, 17.6), at(u + 4.4, -8.6, 10.2), at(u - 3.2, -9, 9.8)], L(c, 1.06)); poly([at(u - 2.6, 0.8, 17.2), at(u + 4.4, 0.6, 17.4), at(u + 3.4, 8.8, 10), at(u - 3.6, 8.6, 10.2)], L(c, 0.7)); }
  for (let i = -3; i < 4; i++) { const p = at(i * 4.6, -9.2, 9.8); g.fillStyle = '#1d150f'; g.fillRect(p[0] - 0.4, p[1] - 0.4, 0.8, 0.8); }
  line(r0, r1, '#a98a66', 1.1);
  for (const u of [-14, 14]) { line(at(u, 9, 10), at(u, 7, 0), '#6b543b', 1.4); }
}

/** A banner's pole driven into the ground, and stones kicked in round the foot of it. */
export function drawPole(g: Ctx, x: number, y: number, h: number): void {
  g.lineCap = 'round';
  for (const [c, w, o] of [['#4a3825', 1.7, 0], ['#b59a6c', 0.7, -0.35]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x + o, y); g.lineTo(x + o, y - h); g.stroke(); }
  for (const [i, j, r] of [[-2.2, 0.6, 1.5], [1.6, 0.9, 1.7], [0, 1.6, 1.3]]) { g.fillStyle = '#57534b'; g.beginPath(); g.ellipse(x + i + 0.3, y + j + 0.3, r, r * 0.7, 0, 0, 7); g.fill(); g.fillStyle = '#9a9588'; g.beginPath(); g.ellipse(x + i - 0.1, y + j - 0.1, r * 0.8, r * 0.5, 0, 0, 7); g.fill(); }
}

/** Half the width of a gun's picture, and how far it reaches above and below where it stands. */
export const GUN_ROOM = [34, 24, 18] as const;
