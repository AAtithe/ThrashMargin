/**
 * The plates by the companies: whose they are, how they are armed, how many stand and in what heart. They are drawn in the
 * screen's own pixels, so they read alike at every distance; no two lie over each other, and where there is no room for the
 * name there is still room for the arm and the number. Each is painted once and kept until what it says changes.
 *
 * Whose they are is told by the shape as well as the colour: yours are pale, with a swallow's tail at the head; a friend's
 * are dark and round at the corners; an enemy's are dark and square, with a red edge and a point; and whoever has not said
 * whose he is has a broken edge.
 */
import { rounded } from '../kit';
import type { Company, Field, FieldArm } from '../../sim/types';
import { against } from '../../sim/fieldfight';
import { LIVERY, coatOf } from './dress';

/** `one` and `two` are the two that are at odds, before you have said whose you are: round and square, and neither of them yet your enemy. */
export type Whose = 'yours' | 'friend' | 'foe' | 'waits' | 'one' | 'two';
export function whose(f: Field, c: Company): Whose {
  if (c.party === 0) return 'yours';
  const [a, b] = [f.parties[0].side, f.parties[c.party].side];
  // The king's watch at Bosworth is at odds with yours before yours have said whose they are.
  const mine = f.companies.find(x => x.party === 0);
  if (mine && against(f, mine, c)) return 'foe';
  return b === -1 ? 'waits' : a === -1 ? (b === 0 ? 'one' : 'two') : a === b ? 'friend' : 'foe';
}
const FONT = '"Alegreya Sans", "Segoe UI", system-ui, sans-serif';
type G = CanvasRenderingContext2D;

/** The arm, as a shape in a box ten wide and twelve high. */
export function armMark(g: G, arm: FieldArm, x: number, y: number, c: string, k = 1): void {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.strokeStyle = g.fillStyle = c; g.lineWidth = 1.5; g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (arm === 'bill') { g.moveTo(3, 12); g.lineTo(6, 1); g.stroke(); g.beginPath(); g.moveTo(5, 4.6); g.lineTo(9.4, 3.4); g.lineTo(8.6, 0.6); g.lineTo(6, 1); g.fill(); g.moveTo(4.8, 4.4); g.lineTo(2.4, 3); g.stroke(); }
  else if (arm === 'pike') { for (const u of [1.6, 5, 8.4]) { g.moveTo(u - 0.9, 12); g.lineTo(u + 0.6, 2.4); } g.stroke(); g.beginPath(); for (const u of [1.6, 5, 8.4]) { g.moveTo(u - 0.6, 3); g.lineTo(u + 1, 0); g.lineTo(u + 1.7, 3.2); } g.fill(); }
  else if (arm === 'bow') { g.moveTo(3, 0.6); g.quadraticCurveTo(10.6, 6, 3, 11.4); g.stroke(); g.lineWidth = 0.8; g.beginPath(); g.moveTo(3, 0.6); g.lineTo(3, 11.4); g.stroke(); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 6); g.lineTo(9.6, 6); g.moveTo(7.6, 4.3); g.lineTo(9.8, 6); g.lineTo(7.6, 7.7); g.stroke(); }
  else if (arm === 'horse') { g.moveTo(1.6, 11.6); g.quadraticCurveTo(1.4, 6, 4.2, 3.4); g.lineTo(4.4, 0.6); g.lineTo(6.2, 2.4); g.quadraticCurveTo(8.6, 3.6, 9.8, 7); g.lineTo(8.4, 8.6); g.lineTo(6, 7.2); g.quadraticCurveTo(5.6, 9, 7.6, 11.6); g.closePath(); g.fill(); }
  else if (arm === 'arms') { g.moveTo(1.4, 6.6); g.quadraticCurveTo(1.4, 1, 5.4, 1); g.quadraticCurveTo(9, 1, 9.2, 5.4); g.lineTo(9.2, 10); g.lineTo(5.6, 11.6); g.lineTo(5.6, 7.2); g.lineTo(0.6, 7.6); g.closePath(); g.fill(); }
  else { g.lineWidth = 3; g.moveTo(0.8, 5.6); g.lineTo(9.6, 3.2); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.arc(4, 8.8, 2.7, 0, 7); g.stroke(); }
  g.restore();
}
/** A man running, for those who have broken; and a blow from one side, for those struck in the flank. */
function flight(g: G, x: number, y: number, c: string): void {
  g.strokeStyle = c; g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; g.beginPath();
  for (const i of [0, 4.4]) { g.moveTo(x + 4 + i, y + 1.4); g.lineTo(x + i, y + 5); g.lineTo(x + 4 + i, y + 8.6); }
  g.stroke();
}
function struck(g: G, x: number, y: number, c: string): void { g.fillStyle = c; g.beginPath(); g.moveTo(x + 4.6, y); g.lineTo(x + 9.4, y + 9); g.lineTo(x - 0.2, y + 9); g.closePath(); g.fill(); g.fillStyle = '#1d1a14'; g.fillRect(x + 3.9, y + 3, 1.5, 3.2); g.fillRect(x + 3.9, y + 6.9, 1.5, 1.3); }

export interface Shown { chosen: boolean; over: boolean; aimed: boolean }
interface Face { c: HTMLCanvasElement; w: number; h: number; used: number }
const HEAD = 7;
/** What a company is called on its plate: without its article, and cut short where it is long. */
const brief = (n: string): string => { const s = n.replace(/^The /, ''); return s.charAt(0).toUpperCase() + s.slice(1); };

interface Laid { id: number; c: HTMLCanvasElement; x: number; y: number; w: number; h: number }
interface Spot { id: number; x: number; y: number; w: number; h: number; full: boolean; way: number; seen: number; born: number; ax: number; ay: number }
export interface Asked { id: number; c: Company; whose: Whose; coat: number; /** The company as it shows: left, top, right, foot, in pixels of the screen. */ box: readonly [number, number, number, number]; shown: Shown }

export class Tags {
  private readonly faces = new Map<string, Face>();
  private readonly spots = new Map<number, Spot>();
  private frame = 0;
  private laidAt = -1e9;
  private last = '';

  /** Where each plate is: for whoever points at one. */
  *[Symbol.iterator](): Generator<Spot> { for (const s of this.spots.values()) if (s.seen === this.frame) yield s; }
  clear(): void { this.faces.clear(); this.spots.clear(); this.laid = []; this.lines = []; }

  private face(a: Asked, full: boolean, dpr: number): Face {
    const { c, shown } = a;
    const heart = Math.max(0, Math.min(5, Math.ceil(c.heart / 20)));
    const wind = a.whose === 'yours' ? Math.max(0, Math.min(5, Math.ceil(c.wind / 20))) : -1;
    const key = `${dpr}/${a.id}/${full ? c.name : ''}/${c.arm}/${c.men}/${heart}/${wind}/${c.state === 'rout'}${c.turned && c.state === 'fight'}${a.whose}${a.coat}${shown.chosen}${shown.over}${shown.aimed}${c.arm === 'bow' && c.shafts <= 0}`;
    const old = this.faces.get(key);
    if (old) { old.used = this.frame; return old; }
    const el = document.createElement('canvas');
    let g = el.getContext('2d')!;
    const big = `700 14.5px ${FONT}`;
    const num = `700 15px ${FONT}`;
    let name = full ? brief(c.name) : '';
    g.font = big;
    if (g.measureText(name).width > 150) { while (g.measureText(`${name}…`).width > 146) name = name.slice(0, -1); name = `${name.trimEnd()}…`; }
    const nw = full ? Math.ceil(g.measureText(name).width) : 0;
    g.font = num;
    const men = String(c.men);
    const mw = Math.ceil(g.measureText(men).width);
    const rout = c.state === 'rout';
    const flank = c.turned && c.state === 'fight';
    const bars = full ? 41 : 26;
    const second = 14 + mw + (full ? 7 + bars : 0) + (rout || flank ? 14 : 0);
    const inner = Math.max(nw, second, full ? 0 : bars + 14);
    const w = inner + 12 + HEAD;
    const h = full ? 36 : 26;
    const m = 5;
    el.width = Math.ceil((w + m * 2) * dpr); el.height = Math.ceil((h + m * 2) * dpr);
    g = el.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, m * dpr, m * dpr);
    const pale = a.whose === 'yours';
    const ink = pale ? '#1f1a12' : '#f6f0df';
    const body = shown.chosen ? '#ffd83a' : pale ? '#f3ead2' : a.whose === 'foe' ? '#2b1512' : a.whose === 'waits' ? '#2a2a2a' : a.whose === 'two' ? '#271a26' : '#17262c';
    const edge = shown.chosen ? '#1c2522' : shown.aimed ? '#ffd83a' : pale ? '#3a5f9c' : a.whose === 'foe' ? '#e0604a' : a.whose === 'waits' ? '#d9cfb6' : a.whose === 'two' ? '#c08bb4' : '#82bfb4';
    const outline = () => {
      g.beginPath();
      if (pale) { g.moveTo(0, 0); g.lineTo(w - 3, 0); g.quadraticCurveTo(w, 0, w, 3); g.lineTo(w, h - 3); g.quadraticCurveTo(w, h, w - 3, h); g.lineTo(0, h); g.lineTo(5, h / 2); g.closePath(); }
      else if (a.whose === 'foe') { g.moveTo(6, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(6, h); g.lineTo(-1, h / 2); g.closePath(); }
      else rounded(g, 0, 0, w, h, a.whose === 'friend' || a.whose === 'one' ? 9 : a.whose === 'two' ? 0 : 3);
    };
    g.save(); g.shadowColor = 'rgba(8,10,8,.55)'; g.shadowBlur = 4 * dpr; g.shadowOffsetY = 1.5 * dpr; outline(); g.fillStyle = body; g.globalAlpha = 0.97; g.fill(); g.restore();
    // The dye of their coats, down the head of it.
    g.save(); outline(); g.clip();
    const livery = LIVERY[a.coat];
    g.fillStyle = livery.cloth[0]; g.fillRect(-2, 0, HEAD + 4, h); if (livery.cloth[1]) { g.fillStyle = livery.cloth[1]; g.fillRect(-2, h * 0.5, HEAD + 4, h); }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(HEAD + 2, 0, 1, h);
    g.restore();
    outline();
    if (a.whose === 'waits') g.setLineDash([4, 3]);
    g.strokeStyle = edge; g.lineWidth = shown.chosen || shown.over || shown.aimed ? 2.4 : 1.4; g.stroke(); g.setLineDash([]);
    const x = HEAD + 7;
    g.textBaseline = 'alphabetic';
    if (full) { g.font = big; g.fillStyle = ink; g.fillText(name, x, 13.6); }
    const y = full ? 18.5 : 3;
    armMark(g, c.arm, x, y + 1, ink, 0.98);
    g.font = num; g.fillStyle = rout ? (pale ? '#9d2a18' : '#ff9d83') : ink; g.fillText(men, x + 14, y + 12);
    const bx = full ? x + 14 + mw + 7 : x;
    const by = full ? y + (wind >= 0 ? 2 : 4) : y + 15.5;
    if (rout) flight(g, full ? bx : x + 14 + mw + 4, y + 2, pale ? '#9d2a18' : '#ff9d83');
    if (!rout || !full) {
      // Heart in five: so many of them full, and the colour only says it again.
      const one = bars / 5;
      const good = pale ? '#2f7a3a' : '#8fd18c';
      const ill = pale ? '#b06a00' : '#f0c254';
      const bad = pale ? '#b2301c' : '#ff8468';
      const tall = full ? 5 : 4;
      for (let i = 0; i < 5; i++) { g.fillStyle = i < heart ? (heart > 3 ? good : heart > 1 ? ill : bad) : pale ? 'rgba(40,30,16,.22)' : 'rgba(255,250,230,.24)'; g.fillRect(bx + i * one, by, one - 1.3, tall); }
      // Your own have their wind shown under it, thinner.
      if (full && wind >= 0) for (let i = 0; i < 5; i++) { g.fillStyle = i < wind ? (pale ? '#33567f' : '#a8c6e6') : 'rgba(40,30,16,.18)'; g.fillRect(bx + i * one, by + 7, one - 1.3, 3); }
    }
    if (flank && !rout) struck(g, full ? bx + bars + 4 : x + 14 + mw + 4, y + 1.5, shown.chosen ? '#b2301c' : '#ffb03a');
    const face = { c: el, w: w + m * 2, h: h + m * 2, used: this.frame };
    this.faces.set(key, face);
    if (this.faces.size > 160) for (const [k, q] of this.faces) if (q.used < this.frame - 30) this.faces.delete(k);
    return face;
  }

  /**
   * Put the plates out. `keep` is what of the screen is free of other things: left, top, right and foot.
   * `free` runs on the screen's own time, so that they settle into place while the battle is stopped.
   */
  settle(list: Asked[], keep: readonly [number, number, number, number], dpr: number, z: number, now: number, still: boolean, /** Told of each piece of the screen where one is not as it was. */ touch: (x: number, y: number, w: number, h: number) => void): void {
    this.frame++;
    const order = (a: Asked) => (a.shown.chosen ? 0 : a.shown.over ? 1 : a.whose === 'yours' ? 2 : a.c.state === 'rout' ? 6 : a.whose === 'waits' ? 5 : 3);
    list.sort((a, b) => order(a) - order(b) || a.id - b.id);
    const names = list.map(a => `${a.id}${order(a)}`).join();
    const again = now - this.laidAt > 160 || names !== this.last;
    const small = keep[2] - keep[0] < 640;
    if (again) { this.laidAt = now; this.last = names; }
    const taken: [number, number, number, number][] = [];
    const hits = (x: number, y: number, w: number, h: number) => { for (const t of taken) if (x < t[2] && x + w > t[0] && y < t[3] && y + h > t[1]) return true; return false; };
    const faces: [Asked, Face, Spot][] = [];
    for (const a of list) {
      const [l, t, r, b] = a.box;
      let s = this.spots.get(a.id);
      if (r < keep[0] - 20 || l > keep[2] + 20 || b < keep[1] - 10 || t > keep[3] + 30) { this.spots.delete(a.id); continue; }
      const prime = a.shown.chosen || a.shown.over;
      const want = prime || (a.c.state !== 'rout' && (small ? a.whose === 'yours' ? z > 1.6 : z > 3.4 : a.whose === 'yours' || z > 1.5));
      if (again || !s) {
        const was = s;
        const mid = (l + r) / 2;
        let best: { x: number; y: number; w: number; h: number; full: boolean; way: number } | null = null;
        // A line of men that runs up the screen has its plate at its side, and one that lies across has it over the middle.
        const tall = b - t > (r - l) * 1.25;
        for (const full of want ? [true, false] : [false]) {
          const q = this.face(a, full, dpr);
          const [w, h] = [q.w - 10, q.h - 10];
          const ways: [number, number][] = [
            [mid - w / 2, t - h - 6], [l - w * 0.3, t - h - 6], [r - w * 0.7, t - h - 6], [mid - w / 2, b + 9], [l - w - 9, (t + b) / 2 - h / 2], [r + 9, (t + b) / 2 - h / 2],
            [mid - w / 2, t - h * 2 - 12], [l - w * 0.7, t - h * 1.6 - 10], [r - w * 0.3, t - h * 1.6 - 10], [mid - w / 2, b + h + 14], [l - w * 0.8, b + 9], [r - w * 0.2, b + 9],
          ];
          const tries = ways.map((_, i) => i);
          let least = full && !prime ? (a.whose === 'yours' ? 3200 : 900) : 1e9;
          for (const i of tries) {
            const x = Math.max(keep[0] + 3, Math.min(keep[2] - w - 3, ways[i][0]));
            const y = Math.max(keep[1] + 3, Math.min(keep[3] - h - 3, ways[i][1]));
            if (hits(x, y, w, h)) continue;
            // The less it lies over anybody the better, then the handier place, and best of all where it was.
            let cost = i * 14 + (tall && (i === 4 || i === 5) ? -70 : 0) + Math.hypot(x - ways[i][0], y - ways[i][1]) * 3 - (was && was.full === full && was.way === i ? 130 : 0);
            for (const o of list) { const q = o.box; const [m, n] = [Math.min(x + w, q[2] + 2) - Math.max(x, q[0] - 2), Math.min(y + h, q[3]) - Math.max(y, q[1])]; if (m > 0 && n > 0) cost += m * n * (o === a ? 1.4 : 1); }
            if (cost < least) { least = cost; best = { x, y, w, h, full, way: i }; }
          }
          if (best) break;
        }
        if (!best) {
          // No room close by: the nearest there is, with a line to them. Where even that is far off, their banner has to do, unless they are yours.
          const q = this.face(a, false, dpr);
          const [w, h] = [q.w - 10, q.h - 10];
          for (let far = 46; far < (a.whose === 'yours' || prime ? 320 : 120) && !best; far += 18) for (let k = 0; k < 14; k++) {
            const u = -Math.PI / 2 + ((k + 1) >> 1) * (k % 2 ? 1 : -1) * 0.449;
            const [x, y] = [mid - w / 2 + Math.cos(u) * far * 1.25, (t + b) / 2 - h / 2 + Math.sin(u) * far];
            if (x > keep[0] && x + w < keep[2] && y > keep[1] && y + h < keep[3] && !hits(x, y, w, h)) { best = { x, y, w, h, full: false, way: 0 }; break; }
          }
        }
        if (!best) { this.spots.delete(a.id); continue; }
        if (!s) this.spots.set(a.id, (s = { id: a.id, ...best, seen: 0, born: now, ax: 0, ay: 0 }));
        // Kept as how far it is from its company, so that it goes with them between one look and the next.
        s.w = best.w; s.h = best.h; s.full = best.full; s.way = best.way;
        s.ax = best.x - mid; s.ay = best.y - t;
        if (!was || still) { s.x = best.x; s.y = best.y; }
      }
      s.seen = this.frame;
      const q = this.face(a, s.full, dpr);
      const [tx, ty] = [Math.max(keep[0] + 3, Math.min(keep[2] - s.w - 3, (l + r) / 2 + s.ax)), Math.max(keep[1] + 3, Math.min(keep[3] - s.h - 3, t + s.ay))];
      const e = still ? 1 : 0.24;
      s.x += (tx - s.x) * e; s.y += (ty - s.y) * e;
      if (Math.abs(tx - s.x) + Math.abs(ty - s.y) < 0.6) { s.x = tx; s.y = ty; }
      taken.push([tx - 3, ty - 3, tx + s.w + 3, ty + s.h + 3]);
      faces.push([a, q, s]);
    }
    const lines: [number, number, number, number][] = [];
    // A line to whoever it belongs to, where it has had to stand off.
    for (const [a, , s] of faces) {
      const [l, t, r, b] = a.box;
      const [cx, cy] = [Math.max(l, Math.min(r, s.x + s.w / 2)), s.y > b ? b : s.y + s.h < t ? t : (t + b) / 2];
      const [ex, ey] = [Math.max(s.x + 4, Math.min(s.x + s.w - 4, cx)), s.y > b ? s.y : s.y + s.h];
      if (Math.hypot(cx - ex, cy - ey) < 15 || (cy > s.y && cy < s.y + s.h)) continue;
      lines.push([ex, ey, cx, cy]);
    }
    const out: Laid[] = faces.reverse().map(([a, q, s]) => ({ id: a.id, c: q.c, x: Math.round((s.x - 5) * dpr) / dpr, y: Math.round((s.y - 5) * dpr) / dpr, w: q.w, h: q.h }));
    const was = new Map(this.laid.map(l => [l.id, l]));
    for (const l of out) { const o = was.get(l.id); was.delete(l.id); if (o && o.c === l.c && Math.abs(o.x - l.x) < 0.4 && Math.abs(o.y - l.y) < 0.4) { l.x = o.x; l.y = o.y; continue; } touch(l.x, l.y, l.w, l.h); if (o) touch(o.x, o.y, o.w, o.h); }
    for (const o of was.values()) touch(o.x, o.y, o.w, o.h);
    for (const all of [lines, this.lines]) for (const [x, y, u, v] of all) touch(Math.min(x, u) - 3, Math.min(y, v) - 3, Math.abs(x - u) + 6, Math.abs(y - v) + 6);
    this.laid = out;
    this.lines = lines;
  }
  private laid: Laid[] = [];
  private lines: [number, number, number, number][] = [];
  /** Draw them, or those that `want` says, in the screen's own pixels. */
  draw(g: G, dpr: number, want?: (x: number, y: number, w: number, h: number) => boolean): void {
    g.lineCap = 'round';
    for (const [c, w] of [['rgba(18,16,10,.75)', 3], ['#f3ead2', 1.3]] as const) for (const [x, y, u, v] of this.lines) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); }
    for (const l of this.laid) if (!want || want(l.x, l.y, l.w, l.h)) g.drawImage(l.c, l.x, l.y, l.c.width / dpr, l.c.height / dpr);
  }

  /** Whose plate is under a point of the screen. A finger is given more room than the plate has. */
  at(x: number, y: number, slack: number): number | null {
    let best: number | null = null;
    let far = slack + 0.01;
    for (const s of this) {
      const d = Math.max(s.x - x, x - s.x - s.w, s.y - y, y - s.y - s.h, 0);
      if (d < far) { far = d; best = s.id; }
    }
    return best;
  }
}
export { coatOf };
