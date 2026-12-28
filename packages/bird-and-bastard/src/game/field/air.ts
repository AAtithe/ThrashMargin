/**
 * What goes through the air over a field: arrows on their way, the smoke of the guns, and dust from many feet. Each is
 * where it is by its own age, in seconds of the battle, so they hang still while time is stopped.
 */
import { drawDust, puff } from '../fx';
import type { Ctx } from '../kit';
import { TOP } from '../ground';
import { hash } from '../people';
import type { Land } from './land';
import type { Still } from './still';

interface Shaft { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; at: number; long: number; top: number; id: number }
interface Puff { x: number; y: number; at: number; long: number; k: number; id: number; kind: 'dust' | 'smoke' | 'flash'; dx: number; dy: number }
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export class Air {
  private shafts: Shaft[] = [];
  private puffs: Puff[] = [];
  private n = 0;
  /** Puffs of dust at once. Fewer where the machine is slow: each is seven soft shapes. */
  most = 110;
  constructor(private readonly land: Land, private readonly still: Still) {}
  clear(): void { this.shafts = []; this.puffs = []; }
  get flying(): number { return this.shafts.length; }

  arrow(x: number, y: number, to: readonly [number, number], t: number): void {
    if (this.shafts.length > 420) return;
    const far = Math.hypot(to[0] - x, to[1] - y);
    const g = this.land.ground;
    this.shafts.push({ x0: x, y0: y, z0: g.heightAt(x, y) + 19, x1: to[0], y1: to[1], z1: g.heightAt(to[0], to[1]), at: t, long: 1.35 + (this.n % 7) * 0.05, top: Math.min(150, 14 + far * 0.2), id: this.n++ });
  }
  dust(x: number, y: number, t: number, k = 1, long = 1.5): void { if (this.puffs.length < this.most) this.puffs.push({ x, y, at: t, long, k, id: this.n++, kind: 'dust', dx: 0, dy: 0 }); }
  gun(x: number, y: number, a: number, t: number): void {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    this.puffs.push({ x: x + dx * 26, y: y + dy * 26, at: t, long: 0.16, k: 1, id: this.n++, kind: 'flash', dx, dy });
    for (let i = 0; i < 18; i++) this.puffs.push({ x: x + dx * (14 + i * 6), y: y + dy * (14 + i * 6) + (hash(this.n, 9) - 0.5) * 12, at: t + i * 0.02, long: 6 + hash(this.n, 3) * 5, k: 1.1 + hash(this.n, 5) * 0.9, id: this.n++, kind: 'smoke', dx: dx * (1 - i / 10), dy: dy * (1 - i / 10) });
  }

  /** Where there is anything in the air, each with room about it: x, y and how far it reaches. */
  *where(t: number, wind: number): Generator<[number, number, number]> {
    for (const p of this.puffs) { const u = (t - p.at) / p.long; if (u >= 0 && u < 1) yield [p.x + u * wind * (p.kind === 'smoke' ? 70 : 14), this.land.high(p.x, p.y) - (p.kind === 'smoke' ? u * 26 + 9 : 4), p.kind === 'smoke' ? 58 * p.k + 14 : 22 * p.k + 4]; }
    for (const a of this.shafts) { const u = (t - a.at) / a.long; if (u < 0 || u >= 1) continue; const [x, y] = [a.x0 + (a.x1 - a.x0) * u, a.y0 + (a.y1 - a.y0) * u]; const z = a.z0 + (a.z1 - a.z0) * u + 4 * a.top * u * (1 - u); yield [x, TOP + y - z, 14]; const gy = this.land.high(x, y); const h = Math.max(0, (gy - TOP - y + z) * 0.6); yield [x + h, gy + h * 0.3, 9]; }
  }
  /** What lies low, under the arrows: dust and smoke. */
  low(g: Ctx, t: number, seen: (x: number, y: number, m?: number) => boolean, wind: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      const u = (t - p.at) / p.long;
      if (u >= 1 || t < p.at - 1) { this.puffs[i] = this.puffs[this.puffs.length - 1]; this.puffs.pop(); continue; }
      if (u < 0) continue;
      const py = this.land.high(p.x, p.y);
      if (!seen(p.x, py, 90)) continue;
      if (p.kind === 'dust') drawDust(g, p.x + u * wind * 14, py, 0.06 + u * 0.94, p.k, p.id);
      else if (p.kind === 'flash') {
        const r = 15 * (1 - u * 0.5);
        const m = g.createRadialGradient(p.x, py - 9, 0, p.x, py - 9, r * 1.7);
        m.addColorStop(0, 'rgba(255,248,214,.98)'); m.addColorStop(0.35, 'rgba(255,190,84,.85)'); m.addColorStop(1, 'rgba(230,96,30,0)');
        g.fillStyle = m; g.fillRect(p.x - r * 2, py - 9 - r * 2, r * 4, r * 4);
      } else {
        const out = 1 - (1 - Math.min(1, u * 3)) ** 3;
        const r = (9 + 34 * Math.pow(u, 0.5)) * p.k;
        g.globalAlpha = clamp(u * 12) * (1 - u) ** 1.1 * 0.95;
        g.drawImage(puff(p.id % 9, 'smoke'), p.x + p.dx * 12 * out + u * wind * 70 - r, py - 9 + p.dy * 10 * out - u * 26 - r, r * 2, r * 1.8);
        g.globalAlpha = 1;
      }
    }
  }
  /** Arrows, and their shadows on the ground. */
  high(g: Ctx, t: number, seen: (x: number, y: number, m?: number) => boolean, scale: number): void {
    const lines: [number, number, number, number][] = [];
    g.beginPath();
    for (let i = this.shafts.length - 1; i >= 0; i--) {
      const a = this.shafts[i];
      const u = (t - a.at) / a.long;
      if (u >= 1 || t < a.at) {
        this.shafts[i] = this.shafts[this.shafts.length - 1]; this.shafts.pop();
        // A third of them are left standing where they came down, to be seen.
        if (u >= 1 && a.id % 3 === 0) this.still.stuck(a.x1, this.land.high(a.x1, a.y1), Math.sign(a.x1 - a.x0) || 1);
        continue;
      }
      const at = (v: number): [number, number, number] => [a.x0 + (a.x1 - a.x0) * v, a.y0 + (a.y1 - a.y0) * v, a.z0 + (a.z1 - a.z0) * v + 4 * a.top * v * (1 - v)];
      const [x, y, z] = at(u);
      const py = TOP + y - z;
      if (!seen(x, py, 30)) continue;
      const q = at(Math.min(1, u + 0.03));
      const [dx, dy] = [q[0] - x, q[1] - y - (q[2] - z)];
      const m = Math.hypot(dx, dy) || 1;
      const n = 12;
      lines.push([x, py, (dx / m) * n, (dy / m) * n]);
      const gy = this.land.high(x, y);
      const h = Math.max(0, py < gy ? (gy - py) * 0.6 : 0);
      g.moveTo(x + h, gy + h * 0.3); g.lineTo(x + h - (dx / m) * 6, gy + h * 0.3 - 0.6);
    }
    if (!lines.length) return;
    const w = Math.max(0.62, 0.85 / scale);
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(8,12,16,.3)'; g.lineWidth = w; g.stroke();
    for (const [c, k, from, to] of [['#2a1f13', 1.5, 0, 1], ['#e6d3a4', 0.7, 0.1, 0.74], ['#f6f3ea', 1.6, 0.76, 1]] as const) {
      g.strokeStyle = c; g.lineWidth = w * k; g.beginPath();
      for (const [x, y, dx, dy] of lines) { g.moveTo(x - dx * from, y - dy * from); g.lineTo(x - dx * to, y - dy * to); }
      g.stroke();
    }
  }
}
