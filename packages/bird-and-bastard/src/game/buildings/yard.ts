/**
 * What lies about a door: the things people were using a moment ago and will want again. Each is small, stands on its own
 * place in the drawing order and asks the Pen for its chances, so the same house always has the same yard.
 */
import { K, lit, mix, SNOW, up, WALL, type P2, type P3 } from '../kit';
import { Stage } from '../stage';
import { LOG, type Pen } from './pen';

const IRON = '#6f767a';
const LINEN = ['#cfc7b2', '#bdb49c', '#c8bfae', '#a99c84', '#8f9aa0', '#b58d74'];

/** A shaft leaning on a wall, from its foot to its head. */
function shaft(p: Pen, a: P3, b: P3, w = 0.55, c = '#9c8260'): void {
  p.st.line(up([a[0] + 0.6, a[1], a[2]]), up([b[0] + 0.8, b[1], b[2] - 0.4]), 'rgba(12,8,6,.35)', w * 1.5);
  p.st.line(up(a), up(b), lit(c, 0.6), w * 1.5);
  const [i, j] = [up(a), up(b)];
  p.st.line([i[0] - 0.15, i[1]], [j[0] - 0.15, j[1]], lit(c, 1.08), w * 0.7);
}
/** Garden and field tools set against a wall. (x, y) is the foot; they lean back and a little to one side. */
export function tools(p: Pen, x: number, y: number, n = 3): void {
  const all = Array.from({ length: n }, (_, i) => ({ k: Math.floor(p.r() * 5), dx: i * 3 + p.of(-0.4, 0.4), lean: p.of(-1.8, 1.8) }));
  p.st.at(y + 1.4, () => all.forEach(({ k, dx, lean }, i) => {
    const kind = (k + i * 2) % 5;
    const [a, b]: P3[] = [[x + dx, y, 0], [x + dx + lean, y - 2.4, 12.6]];
    const { st } = p;
    const [t, f] = [up(b), up(a)];
    if (kind === 0) { shaft(p, [a[0], a[1], 3], b); st.poly([[f[0] - 1.2, f[1] - 3.6], [f[0] + 1.3, f[1] - 3.6], [f[0] + 1.1, f[1]], [f[0], f[1] + 0.5], [f[0] - 1.1, f[1]]], '#6d553c'); st.poly([[f[0] - 1.2, f[1] - 1.4], [f[0] + 1.2, f[1] - 1.4], [f[0] + 1.1, f[1]], [f[0], f[1] + 0.5], [f[0] - 1.1, f[1]]], lit(IRON, 1.05)); st.line([t[0] - 1.2, t[1]], [t[0] + 1.2, t[1]], '#a58a66', 0.8); } // a wooden spade shod with iron
    if (kind === 1) { shaft(p, a, b); st.line([t[0] - 2.8, t[1] + 0.5], [t[0] + 2.8, t[1] - 0.4], '#a58a66', 0.9); for (let m = -2; m < 3; m++) st.line([t[0] + m * 1.2, t[1] + 0.1 - m * 0.15], [t[0] + m * 1.2 + 0.2, t[1] + 1.7 - m * 0.15], '#8a7050', 0.45); } // a hay rake
    if (kind === 2) { shaft(p, [a[0], a[1], 4], b); for (let m = 0; m < 14; m++) st.line([f[0] + 0.2, f[1] - 4.6], [f[0] - 1.8 + m * 0.28, f[1] + (m % 3) * 0.3], m % 2 ? '#7c6242' : '#5e4931', 0.4); st.line([f[0] - 0.7, f[1] - 4.2], [f[0] + 0.9, f[1] - 4.2], '#b79c6a', 0.6); } // a besom
    if (kind === 3) { shaft(p, a, b, 0.6); st.g.strokeStyle = lit(IRON, 0.62); st.g.lineWidth = 1.1; st.g.beginPath(); st.g.moveTo(...t); st.g.quadraticCurveTo(t[0] - 4, t[1] - 2.4, t[0] - 7, t[1] + 1.4); st.g.stroke(); st.g.strokeStyle = 'rgba(222,230,232,.75)'; st.g.lineWidth = 0.35; st.g.beginPath(); st.g.moveTo(t[0], t[1] + 0.3); st.g.quadraticCurveTo(t[0] - 4, t[1] - 1.8, t[0] - 7, t[1] + 1.7); st.g.stroke(); st.line([t[0], t[1] + 5], [t[0] + 1.6, t[1] + 4.4], '#8a7050', 0.7); } // a scythe
    if (kind === 4) { shaft(p, a, [b[0], b[1], 10]); const q: P2 = [t[0], t[1] + 2.4 * K]; for (const m of [-1, 1]) { st.line(q, [q[0] + m * 1.1, q[1] - 1], lit(IRON, 0.8), 0.55); st.line([q[0] + m * 1.1, q[1] - 1], [q[0] + m * 1.2, q[1] - 3.8], lit(IRON, 1.05), 0.45); } } // a fork
  }));
}
/** Billets split and stacked against a wall, ends out, with a few slabs of bark to keep the rain off. */
export function billets(p: Pen, x: number, y: number, l: number, h: number, a = 0): void {
  const { st } = p;
  const R = Stage.frame(x, y, a);
  const ends: [number, number, number, number, number][] = [];
  for (let z = 1.1; z < h; z += 1.75) for (let u = -l / 2 + 1 + p.r(); u < l / 2 - 0.6; u += p.of(1.7, 2.3)) if (z < h - 2.4 || p.r() < 0.8) ends.push([u, z + p.of(-0.2, 0.2), p.of(0.75, 1.1), p.r(), p.r()]);
  st.cast([R(-l / 2, 0, 0), R(l / 2, 0, 0), R(l / 2, 2, 0), R(-l / 2, 0, h), R(l / 2, 0, h)]);
  st.at(y + 1.6 + Math.abs(Math.sin(a)) * l * 0.4, () => {
    st.poly([R(-l / 2, 1.6, 0), R(l / 2, 1.6, 0), R(l / 2, 1.6, h), R(-l / 2, 1.6, h)].map(up), '#2a1d13');
    st.poly([R(-l / 2, -2.4, h), R(l / 2, -2.4, h), R(l / 2, 1.8, h), R(-l / 2, 1.8, h)].map(up), lit(p.snow ? SNOW : '#7b6248', 1));
    for (let i = 0; i < l; i += 1.9) st.line(up(R(-l / 2 + i, -2.4, h)), up(R(-l / 2 + i + 0.4, 1.8, h)), 'rgba(30,18,10,.5)', 0.5);
    for (const [u, z, r, k, t] of ends) {
      const [X, Y] = up(R(u, 1.8, z));
      const c = lit(mix('#c0a274', '#8f7650', t), 0.82 + k * 0.26);
      st.disc(X + 0.15, Y + 0.2, r, '#463323');
      if (k < 0.45) { st.disc(X, Y, r * 0.84, c); st.disc(X, Y, r * 0.3, 'rgba(96,66,34,.4)'); }
      else { const e = t * 6.28; st.poly([0, 2.1, 4.2].map((m): P2 => [X + Math.cos(e + m) * r, Y + Math.sin(e + m) * r]), c); }
    }
  });
}
/** Bundles of sticks for the oven. */
export function faggots(p: Pen, x: number, y: number, n = 4): void {
  for (let i = 0; i < n; i++) {
    const row = i < Math.ceil(n * 0.6) ? 0 : 1;
    const [X, Y] = [x + p.of(-0.8, 0.8) + row * 1.4, y + (row ? (i - Math.ceil(n * 0.6)) * 3.6 + 1.6 : i * 3.4)];
    const z = 1.7 + row * 2.9;
    const s = Array.from({ length: 16 }, () => [p.of(-1.5, 1.5), p.of(-1, 1), p.r()]);
    p.st.cast([[X - 6, Y, 0], [X + 6, Y, 0], [X + 6, Y, z + 1], [X - 6, Y, z + 1]]);
    p.st.at(Y + 1.5 + row * 3, () => {
      const { st } = p;
      for (const [k, d, q] of s.sort((m, o) => o[1] - m[1])) st.line(up([X - 6 + q, Y + k, z + d * 1.3]), up([X + 5.6 + q, Y + k + 0.6, z + d * 1.3]), q < 0.3 ? '#4a3929' : q < 0.7 ? '#76603f' : '#97805a', 0.55);
      for (const u of [-3, 2.6]) st.line(up([X + u, Y - 1.4, z + 1.5]), up([X + u + 0.4, Y + 1.7, z - 1.3]), '#b89d6c', 0.6);
      if (p.snow) st.line(up([X - 5, Y, z + 1.4]), up([X + 5, Y, z + 1.4]), SNOW, 1.1);
    });
  }
}
/** Coiled straw hives, each on its own stone or in a bee bole built to keep the rain off. */
export function skeps(p: Pen, x: number, y: number, n: number, bole = false): void {
  const { st } = p;
  const g = st.g;
  const w = n * 7.4;
  if (bole) {
    p.st.block(x, y - 3.2, w + 3, 3.4, 9, { wall: 'stone', sort: -1, top: p.snow ? SNOW : '#6f6c58' });
    st.at(y - 0.6, () => { for (let i = 0; i < w / 3.2; i++) { const X = x - w / 2 - 0.4 + i * 3.4; const c = lit(p.snow ? SNOW : mix('#7f7a6e', '#6d7452', st.rand()), 0.9 + st.rand() * 0.2); st.poly([[X, y - 13], [X + 3, y - 13.4], [X + 3.2, y - 9], [X + 0.2, y - 8.6]], c); st.line([X + 0.2, y - 8.5], [X + 3.2, y - 8.9], 'rgba(16,14,12,.5)', 0.6); } });
    p.st.block(x, y + 0.6, w + 2, 4, 3, { wall: 'stone', sort: -0.5 });
    st.at(y - 0.4, () => { for (let i = 0; i < n; i++) { const X = x - w / 2 + 3.7 + i * 7.4; g.fillStyle = '#17120f'; g.beginPath(); g.moveTo(X - 3, y - 2.8); g.lineTo(X - 3, y - 6.4); g.quadraticCurveTo(X, y - 9.4, X + 3, y - 6.4); g.lineTo(X + 3, y - 2.8); g.fill(); } });
  }
  for (let i = 0; i < n; i++) {
    const X = x - w / 2 + 3.7 + i * 7.4;
    const j = p.of(-0.6, 0.6);
    const z = bole ? 3 : 2.4;
    const [Y, c, s] = [y + (bole ? 1 : j * 2), mix('#b3945a', '#8d7a55', p.r()), p.of(0.9, 1.08)];
    if (!bole) p.drum(X, Y, 3.8, 2.2, '#8b857a', '#9a9486');
    st.cast([[X - 2.6, Y, z], [X + 2.6, Y, z], [X + 1.4, Y, z + 5.6], [X - 1.4, Y, z + 5.6]]);
    st.at(Y + 2.6, () => {
      const F = Y - z * K;
      for (let k = 0; k < 6; k++) { const t = k / 5; const r = 2.9 * s * Math.sqrt(1 - t * t * 0.9); const q = g.createLinearGradient(X - r, 0, X + r, 0); q.addColorStop(0, lit(c, 1.1)); q.addColorStop(0.35, lit(c, 1.18)); q.addColorStop(1, lit(c, 0.5)); g.fillStyle = q; g.beginPath(); g.ellipse(X, F - 0.4 - k * 0.92 * s, r, r * 0.42 + 0.5, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(60,40,16,.5)'; g.lineWidth = 0.3; g.beginPath(); g.ellipse(X, F - 0.4 - k * 0.92 * s, r, r * 0.42 + 0.5, 0, 0.1, 3.04); g.stroke(); }
      g.fillStyle = '#120c08'; g.beginPath(); g.ellipse(X - 0.3, F + 0.5, 0.8, 0.6, 0, 0, 7); g.fill();
      if (p.snow) { g.fillStyle = SNOW; g.beginPath(); g.ellipse(X, F - 4.9 * s, 1.9, 0.9, 0, 0, 7); g.fill(); }
      else if (p.season !== 2) for (let k = 0; k < 5; k++) st.disc(X + st.rand() * 9 - 5, F - st.rand() * 8, 0.24, 'rgba(40,28,10,.8)');
    });
  }
}
/** Muck and old bedding, with the fork left in it. */
export function midden(p: Pen, x: number, y: number, r = 7): void {
  p.st.patch(x + 1, y + 2, r * 1.5, r * 0.8, p.snow ? '150,144,132' : '52,38,22', 0.55);
  p.heap(x, y, r, r * 0.62, '#5a4630', { size: 1.1, tints: ['#4b3a26', '#6b5538', '#8a7348', '#a08a56'] });
  p.st.at(y + r * 0.36 + 0.5, () => { const b: P2 = [x + r * 0.2, y - r * 0.4]; p.st.line(b, [b[0] + 2.6, b[1] - 9], '#5c4731', 1); p.st.line([b[0] - 0.2, b[1]], [b[0] + 2.4, b[1] - 9], '#a58a66', 0.45); });
  if (!p.snow) for (let i = 0; i < 5; i++) p.tuft(x + p.of(-r, r) * 1.2, y + p.of(-1, 1) - (i % 2) * r * 0.4, 0.7);
}
/** A sow in a hurdle pen, with somewhere dry to lie. */
export function sty(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.patch(x, y + 1, 11, 6.4, p.snow ? '158,152,140' : '70,52,34', 0.85);
  p.lean(x - 4, y - 4.6, { l: 11, d: 6.5, h: 5, r: 3, a: 0.06, wall: 'board', roof: 'turf', win: [], door: null });
  p.hurdle([[x - 11, y - 4], [x - 11, y + 5.6], [x + 10, y + 6], [x + 10.4, y - 4], [x + 3, y - 5]], 5);
  if (!p.o.empty) st.at(y + 2.4, () => {
    const g = st.g;
    const [X, Y] = [x + 3, y + 2];
    const c = '#b08c78';
    st.disc(X + 1.6, Y + 0.4, 3, 'rgba(12,8,6,.35)');
    for (const k of [-2.6, 2]) st.line([X + k, Y - 1.4], [X + k, Y + 0.5], lit(c, 0.6), 0.9);
    const q = g.createLinearGradient(X - 3, Y - 5, X + 3, Y); q.addColorStop(0, lit(c, 1.22)); q.addColorStop(0.5, lit(c, 0.94)); q.addColorStop(1, lit(c, 0.5));
    g.fillStyle = q; g.beginPath(); g.ellipse(X, Y - 2.6, 4.2, 2.2, 0.04, 0, 7); g.fill();
    g.beginPath(); g.ellipse(X - 4, Y - 2, 1.9, 1.3, 0.5, 0, 7); g.fill();
    st.poly([[X - 3.2, Y - 3.6], [X - 4.2, Y - 3], [X - 3.4, Y - 1.8]], lit(c, 0.72));
    st.disc(X - 5.5, Y - 1.3, 0.6, '#8a6454'); st.line([X - 2, Y - 4.6], [X + 2.6, Y - 4.5], 'rgba(90,64,50,.6)', 0.5);
    g.strokeStyle = lit(c, 0.8); g.lineWidth = 0.4; g.beginPath(); g.arc(X + 4.5, Y - 3.4, 0.7, 0, 5); g.stroke();
    g.fillStyle = 'rgba(60,42,28,.4)'; g.beginPath(); g.ellipse(X + 1, Y - 1.2, 2.6, 0.9, 0.1, 0, 7); g.fill();
  });
  p.trough(x - 6, y + 3.4, 6.5, 0.1);
}
/** Three legs and a seat, and what was being done there. */
export function stool(p: Pen, x: number, y: number, with_: 'spindle' | 'bowl' | 'net' | 'none' = 'none'): void {
  const { st } = p;
  st.cast([[x - 1.8, y, 0], [x + 1.8, y, 0], [x + 1.8, y, 3.4], [x - 1.8, y, 3.4]]);
  st.at(y + 1, () => {
    for (const k of [-1.3, 0.1, 1.4]) st.line([x + k, y - 2.6], [x + k * 1.3, y + (k === 0.1 ? 1 : 0.3)], '#5c4731', 0.7);
    st.g.fillStyle = '#4a3826'; st.g.beginPath(); st.g.ellipse(x, y - 2.7, 2.3, 1.5, 0, 0, 7); st.g.fill();
    st.g.fillStyle = lit(p.snow ? SNOW : '#a08561', 1.02); st.g.beginPath(); st.g.ellipse(x, y - 3.2, 2.3, 1.45, 0, 0, 7); st.g.fill();
    if (with_ === 'bowl') { st.disc(x, y - 3.8, 1.2, '#5d4630'); st.disc(x - 0.1, y - 4.1, 0.9, '#c9bd98'); }
    if (with_ === 'spindle') { st.line([x + 3, y + 1], [x + 4.4, y - 11], '#8d7556', 0.7); st.disc(x + 4.3, y - 10, 1.5, lit('#c8bda2', 0.72)); st.disc(x + 4, y - 10.4, 1.2, '#cfc6ae'); st.line([x + 3.8, y - 9], [x + 1, y - 3.6], 'rgba(226,218,196,.7)', 0.3); st.line([x + 0.4, y - 3], [x + 1.4, y - 4.6], '#6d553c', 0.5); }
    if (with_ === 'net') for (let i = 0; i < 9; i++) { st.g.strokeStyle = i % 2 ? 'rgba(178,164,128,.6)' : 'rgba(96,84,58,.6)'; st.g.lineWidth = 0.4; st.g.beginPath(); st.g.ellipse(x + st.rand() * 2 - 1, y - 2.6 + i * 0.36, 1.6 + st.rand(), 1, st.rand() * 3, 0, 7); st.g.stroke(); }
  });
}
/** The great wheel, brought out of doors for the light. */
export function spinning(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 7, y, 0], [x + 5, y, 0], [x + 5, y, 11], [x - 5, y, 11]]);
  st.at(y + 1, () => {
    const g = st.g;
    for (const [k, z] of [[-6, 4], [5, 5.4], [-1, 4.6]]) st.line(up([x + k, y + (k === -1 ? 2 : 0), 0]), up([x + k * 0.9, y, z]), '#5f4a34', 0.9);
    st.line(up([x - 7, y, 4]), up([x + 6.4, y, 5.6]), '#6b543b', 1.7); st.line(up([x - 7, y, 4.4]), up([x + 6.4, y, 6]), '#a58a66', 0.7);
    st.line(up([x + 2, y, 5]), up([x + 2, y, 9.6]), '#6b543b', 1);
    const [X, Y] = up([x + 2, y, 9.8]);
    for (let i = 0; i < 10; i++) st.line([X, Y], [X + Math.cos(i * 0.628) * 4.7, Y + Math.sin(i * 0.628) * 5], '#7b6347', 0.4);
    for (const [w, c] of [[1.2, '#4c3a28'], [0.6, '#b0966e']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.ellipse(X, Y, 4.8, 5.1, 0, 0, 7); g.stroke(); }
    const s = up([x - 6, y, 8]);
    st.line(up([x - 6, y, 4]), s, '#6b543b', 0.8); st.line(s, [X, Y - 5], 'rgba(220,212,190,.6)', 0.3); st.line(s, [X, Y + 5], 'rgba(220,212,190,.5)', 0.3); st.disc(s[0], s[1], 0.9, '#cfc6ae');
  });
  p.basket(x - 9, y + 3, '#c8c0aa', 0.75);
}
/** A pole or a rack with fish split and drying, or a flitch or two in the season for it. */
export function drying(p: Pen, x: number, y: number, l = 13): void {
  const { st } = p;
  for (const k of [-l / 2, l / 2]) { st.rod([x + k - 1.6, y + 1, 0], [x + k + 0.4, y, 11], 0.55, '#74604a', -0.2); st.rod([x + k + 1.8, y + 1, 0], [x + k - 0.4, y, 11], 0.55, '#74604a', -0.2); }
  st.rod([x - l / 2 - 1.6, y, 10.4], [x + l / 2 + 1.6, y, 10.4], 0.55, '#8d7556', 0.3);
  const n = Math.round(l / 1.8);
  const q = Array.from({ length: n }, () => [p.r(), p.r()]);
  st.at(y + 0.6, () => q.forEach(([a, b], i) => { if (a < 0.12) return; const X = x - l / 2 + 0.9 + i * 1.8; const Y = y - 9; const s = 0.85 + b * 0.3; st.poly([[X, Y], [X + 0.9, Y + 1.8 * s], [X + 0.4, Y + 4 * s], [X + 0.9, Y + 5.2 * s], [X - 0.7, Y + 5.2 * s], [X - 0.2, Y + 4 * s], [X - 0.8, Y + 1.8 * s]], a < 0.5 ? '#9ba5a1' : '#a89679'); st.line([X - 0.25, Y + 0.8], [X - 0.25, Y + 3.6 * s], 'rgba(255,252,240,.45)', 0.3); }));
}
/** A sledge: on these fells it carries more than any cart. */
export function sled(p: Pen, x: number, y: number, load?: string): void {
  const { st } = p;
  st.cast([[x - 9, y - 3, 0], [x + 8, y - 3, 0], [x + 8, y + 3.4, 2], [x - 9, y + 3.4, 2]]);
  for (const k of [-3, 3]) st.at(y + k + 0.3, () => { const g = st.g; for (const [d, c, w] of [[0.5, '#2e2218', 1.6], [0, '#8b7252', 0.9]] as [number, string, number][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x - 9, y + k - 0.4 + d); g.lineTo(x + 6, y + k - 0.4 + d); g.quadraticCurveTo(x + 9.4, y + k - 0.6 + d, x + 9.8, y + k - 4 + d); g.stroke(); } });
  st.at(y + 3.2, () => { for (let i = 0; i < 6; i++) { const X = x - 8 + i * 2.7; st.poly([[X, y - 4.8], [X + 2, y - 4.8], [X + 2, y + 1.2], [X, y + 1.2]], lit(p.snow ? SNOW : '#8d7455', 0.8 + ((i * 7) % 5) * 0.07)); } st.line([x + 9.4, y - 5], [x + 12.6, y + 1], '#b3a481', 0.5); });
  if (load) p.heap(x - 1, y - 0.6, 6.4, 4.4, load, { size: 1, sort: 2.4 });
}
/** Buckets and the yoke they are carried on. */
export function pails(p: Pen, x: number, y: number): void {
  p.drum(x, y, 1.9, 3, '#8b7050', '#8b7050', { hollow: '#40555a', hoops: 2, waist: 1.12 });
  p.drum(x + 5.4, y + 1.2, 1.9, 3, '#8b7050', '#8b7050', { hollow: '#40555a', hoops: 2, waist: 1.12 });
  p.st.at(y + 3.4, () => { const g = p.st.g; for (const [w, c] of [[1.3, '#4d3a28'], [0.6, '#a68b66']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x - 3, y + 3.6); g.quadraticCurveTo(x + 2.6, y + 1.8, x + 8.4, y + 4.6); g.stroke(); } });
}
/** Apples, or turnips, or whatever there is a barrel of. */
export function fruit(p: Pen, x: number, y: number, c = '#a8543a'): void {
  p.barrel(x, y, 0.82, { hollow: '#2a1c12' });
  const { st } = p;
  st.at(y + 3.4, () => { for (let i = 0; i < 13; i++) { const [t, e] = [st.rand() * 6.28, Math.sqrt(st.rand()) * 2.3]; const [X, Y] = [x + Math.cos(t) * e, y - 6.9 + Math.sin(t) * e * 0.6]; const k = lit(st.rand() < 0.3 ? '#b8a04a' : c, 0.8 + st.rand() * 0.3); st.disc(X, Y, 0.75, lit(k, 0.7)); st.disc(X - 0.12, Y - 0.15, 0.55, k); st.disc(X - 0.25, Y - 0.3, 0.16, 'rgba(255,244,214,.6)'); } });
}
/** Herbs in a ring of cobbles: sage, feverfew, lavender, marigolds. */
export function herbs(p: Pen, x: number, y: number, r = 7): void {
  const { st } = p;
  const g = st.g;
  st.at(-800 + y, () => {
    g.fillStyle = p.snow ? '#b9bdbb' : '#4f3e2a'; g.beginPath(); g.ellipse(x, y, r, r * 0.62, 0, 0, 7); g.fill();
    for (let i = 0; i < 16; i++) { const t = i * 0.393; const [X, Y] = [x + Math.cos(t) * r, y + Math.sin(t) * r * 0.62]; const k = p.of(0.8, 1.4); g.fillStyle = 'rgba(12,10,8,.4)'; g.beginPath(); g.ellipse(X + 0.4, Y + 0.5, k, k * 0.7, 0, 0, 7); g.fill(); g.fillStyle = lit(p.snow ? SNOW : '#8c867a', p.of(0.8, 1.1)); g.beginPath(); g.ellipse(X, Y, k, k * 0.68, 0, 0, 7); g.fill(); }
  });
  const kinds: [string, string | null][] = [['#83907a', '#8f82a8'], ['#7c8a4e', '#d9d2b4'], ['#6a7f48', '#cf9a3e'], ['#5f7445', null]];
  for (let i = 0; i < 7; i++) { const t = i * 2.4; const e = Math.sqrt(i / 7) * r * 0.74; const [c, f] = kinds[(i + Math.floor(p.r() * 2)) % 4]; p.bush(x + Math.cos(t) * e, y + Math.sin(t) * e * 0.6 + 0.6, 1.7, c, f && p.season < 2 ? f : undefined); }
}
/** Washing laid over a hedge to bleach. */
export function bleaching(p: Pen, x: number, y: number, l = 16): void {
  const { st } = p;
  for (let i = 0; i < 4; i++) p.bush(x - l / 2 + (i * l) / 3, y - (i % 2), 3.6, '#566c3c');
  const n = Math.round(l / 7);
  for (let i = 0; i < n; i++) {
    const X = x - l / 2 + 1 + i * 6.6;
    const c = p.pick(LINEN);
    const w = p.of(4, 5.4);
    st.at(y + 2.6, () => { const q = st.g.createLinearGradient(X, y - 6, X + w, y); q.addColorStop(0, lit(c, 1.08)); q.addColorStop(1, lit(c, 0.7)); st.poly([[X, y - 4.2], [X + w * 0.5, y - 5.8], [X + w, y - 4.4], [X + w + 0.3, y - 0.6], [X + w * 0.6, y + 0.2], [X + w * 0.3, y - 0.5], [X - 0.3, y]], q); for (const k of [0.3, 0.62]) st.line([X + w * k, y - 5], [X + w * k + 0.3, y - 0.6], 'rgba(60,50,40,.22)', 0.5); st.line([X, y - 4.2], [X + w * 0.5, y - 5.8], 'rgba(255,252,240,.5)', 0.4); });
  }
}
/** A line of linen between two poles. */
export function washing(p: Pen, x: number, y: number, l = 22, seed = 0): void {
  for (const k of [0, l]) p.st.rod([x + k, y + k * 0.08, 0], [x + k + 0.6, y + k * 0.08, 13.5], 0.65, '#74604a', -0.4);
  const n = 3 + (seed % 2);
  p.live.push({ t: 'hung', p: [x + 0.4, y - 11.6], q: [x + l + 0.4, y + l * 0.08 - 11.6], drop: 7, c: Array.from({ length: n }, () => p.pick(LINEN)), seed: seed + 3 });
}
/** A grindstone in its frame, wet from the trough below. */
export function grindstone(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 4, y, 0], [x + 4, y, 0], [x + 3, y, 9], [x - 3, y, 9]]);
  st.at(y + 1.2, () => {
    const g = st.g;
    const [X, Y] = [x, y - 5.4];
    for (const k of [-4, 4]) st.line([x + k, y + 0.4], [x + k * 0.5, Y], '#5f4a34', 1.1);
    for (const [r, c] of [[3.7, '#59544a'], [3.2, '#a29a89'], [2.4, '#948c7c'], [0.7, '#33281d']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.ellipse(X, Y, r, r * 0.94, 0, 0, 7); g.fill(); }
    st.line([X - 2.4, Y - 1.6], [X - 0.6, Y - 2.8], 'rgba(255,250,232,.4)', 0.5);
    st.line([x - 4.6, y - 2], [x + 4.6, y - 2.2], '#7a6248', 1); st.line([X, Y], [X + 2.6, Y + 1.4], '#3f3a36', 0.8); st.line([X + 2.6, Y + 1.4], [X + 4, Y + 1.2], '#a58a66', 0.7);
  });
}
/** The cat, wherever the sun is. */
export function cat(p: Pen, x: number, y: number, z = 0): void {
  const c = p.pick(['#7c6a54', '#3a332d', '#a8774c', '#9a958a']);
  if (p.o.empty) return;
  p.st.at(y + 0.4 + z * 0.1, () => { const g = p.st.g; const Y = y - z * K; g.fillStyle = 'rgba(12,8,6,.4)'; g.beginPath(); g.ellipse(x + 0.4, Y + 0.3, 1.9, 0.8, 0, 0, 7); g.fill(); g.fillStyle = lit(c, 0.95); g.beginPath(); g.ellipse(x, Y - 0.5, 1.7, 0.95, 0, 0, 7); g.fill(); g.fillStyle = lit(c, 1.12); g.beginPath(); g.arc(x - 1.2, Y - 1, 0.7, 0, 7); g.fill(); p.st.line([x - 1.6, Y - 1.6], [x - 1.5, Y - 2.1], c, 0.35); p.st.line([x - 0.9, Y - 1.6], [x - 0.8, Y - 2.1], c, 0.35); g.strokeStyle = lit(c, 0.8); g.lineWidth = 0.45; g.beginPath(); g.arc(x + 0.4, Y - 0.2, 1.5, 0.2, 1.9); g.stroke(); });
}
/** A split-log seat by a wall. */
export function settle(p: Pen, x: number, y: number, l = 9, a = 0): void {
  const R = Stage.frame(x, y, a);
  const { st } = p;
  st.cast([R(-l / 2, -1, 0), R(l / 2, -1, 0), R(l / 2, 1, 3.4), R(-l / 2, 1, 3.4)]);
  st.at(y + 1 + Math.abs(Math.sin(a)) * l * 0.4, () => { for (const k of [-l * 0.36, l * 0.36]) st.line(up(R(k, 0.4, 0)), up(R(k, 0.4, 3)), '#4c3a28', 1.5); st.line(up(R(-l / 2, 0.8, 2.9)), up(R(l / 2, 0.8, 2.9)), '#4b3826', 1.6); st.line(up(R(-l / 2, 0, 3.6)), up(R(l / 2, 0, 3.6)), p.snow ? SNOW : '#9d825e', 1.9); st.line(up(R(-l / 2 + 1, -0.3, 3.8)), up(R(l / 2 - 1, -0.3, 3.8)), 'rgba(240,214,166,.35)', 0.4); });
}
/** A coop of wicker with its little door up. */
export function coop(p: Pen, x: number, y: number): void {
  const { st } = p;
  const g = st.g;
  st.cast([[x - 4.4, y, 0], [x + 4.4, y, 0], [x + 2, y, 6], [x - 2, y, 6]]);
  st.at(y + 2.4, () => {
    g.save();
    g.beginPath(); g.moveTo(x - 4.6, y); g.bezierCurveTo(x - 4.4, y - 5.4, x - 2, y - 7, x, y - 7); g.bezierCurveTo(x + 2.2, y - 7, x + 4.4, y - 5.4, x + 4.6, y); g.bezierCurveTo(x + 3.6, y + 3, x - 3.6, y + 3, x - 4.6, y);
    const q = g.createLinearGradient(x - 4.6, 0, x + 4.6, 0); q.addColorStop(0, '#a88c60'); q.addColorStop(0.4, '#94784e'); q.addColorStop(1, '#4b3a26'); g.fillStyle = q; g.fill(); g.clip();
    for (let i = 0; i < 9; i++) { g.strokeStyle = i % 2 ? 'rgba(40,26,14,.5)' : 'rgba(222,196,146,.4)'; g.lineWidth = 0.5; g.beginPath(); g.ellipse(x, y - 6.6 + i * 1.05, 1.4 + Math.sqrt(i) * 1.5, 0.6 + i * 0.22, 0, 0, 3.14); g.stroke(); }
    for (let i = -3; i < 4; i++) st.line([x + i * 0.5, y - 7], [x + i * 1.5, y + 2.6], 'rgba(40,26,14,.35)', 0.4);
    g.restore();
    st.poly([[x - 1.6, y + 2], [x - 1.5, y - 1.2], [x + 1.1, y - 1.2], [x + 1.2, y + 2]], '#150e09');
  });
}
/** A hedge kept low, for a garth nobody has walled. */
export function hedge(p: Pen, a: P2, b: P2, r = 3.2): void {
  const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 1.25)));
  for (let i = 0; i <= n; i++) p.bush(a[0] + ((b[0] - a[0]) * i) / n + p.of(-0.5, 0.5), a[1] + ((b[1] - a[1]) * i) / n, r * p.of(0.85, 1.15), p.pick(['#566b3b', '#617540', '#4f6438']), p.season < 2 && i % 3 === 0 ? p.pick(['#d6cdb6', '#c49a9a']) : undefined);
}
/** Honeysuckle, or a rose, up the wall by a door. */
export function climber(p: Pen, at: (u: number, z: number) => P2, h: number, y: number, flower: string): void {
  const q = Array.from({ length: 70 }, () => [p.r(), p.r(), p.r(), p.r()]);
  p.st.at(y, () => {
    const { st } = p;
    for (const k of [-0.6, 0.5]) st.line(at(0, 0), at(k * 1.6, h * 0.8), '#5d4a35', 0.5);
    for (const [a, b, z, s] of q) {
      const Z = b * h; const [X, Y] = at((a - 0.5) * (2 + 3 * Math.sin(b * 3.1)), Z);
      if (p.snow) { if (z < 0.3) st.line([X, Y], [X + 1, Y - 0.8], '#6b5a45', 0.35); continue; }
      if (z > 0.88 && p.season < 2) st.disc(X, Y, 0.55, flower);
      else { st.g.fillStyle = lit(p.season === 2 && z > 0.4 ? '#9a6a3c' : '#5f7a42', 0.7 + s * 0.5 - a * 0.2); st.g.beginPath(); st.g.ellipse(X, Y, 0.5 + s * 0.5, 0.4 + s * 0.2, z * 6, 0, 7); st.g.fill(); }
    }
  });
}
/** Hooks along the eaves: onions, a hoop of iron, a coil of rope, a lantern. */
export function hooks(p: Pen, at: (u: number, z: number) => P2, us: number[], z: number, y: number): void {
  const k = us.map(() => Math.floor(p.r() * 5));
  p.st.at(y, () => us.forEach((u, i) => {
    const { st } = p;
    const [X, Y] = at(u, z);
    st.line([X, Y], [X, Y + 1], '#2c241d', 0.4);
    if (k[i] === 0) for (let j = 0; j < 6; j++) { st.disc(X + (j % 2 ? 0.5 : -0.5), Y + 1.4 + j * 0.65, 0.6, lit('#bd8d54', j % 2 ? 0.8 : 1.05)); }
    if (k[i] === 1) for (const [w, c] of [[0.8, '#6b5a3c'], [0.35, '#bda878']] as [number, string][]) { st.g.strokeStyle = c; st.g.lineWidth = w; st.g.beginPath(); st.g.ellipse(X, Y + 2.6, 1.3, 1.7, 0, 0, 7); st.g.stroke(); }
    if (k[i] === 2) { st.line([X, Y + 1], [X - 0.2, Y + 4.6], '#8d7556', 0.6); st.g.strokeStyle = lit(IRON, 0.9); st.g.lineWidth = 0.6; st.g.beginPath(); st.g.arc(X + 0.8, Y + 1.2, 1.5, 3.4, 6); st.g.stroke(); }
    if (k[i] === 3) { st.poly([[X - 1, Y + 1.4], [X + 1, Y + 1.4], [X + 1.2, Y + 4], [X - 1.2, Y + 4]], '#4a3c2c'); st.disc(X, Y + 2.7, 0.6, '#b39a5c'); }
    if (k[i] === 4) for (let j = 0; j < 7; j++) st.line([X, Y + 1], [X + (j - 3) * 0.4, Y + 3.6 + (j % 2) * 0.6], j % 2 ? '#7c8452' : '#a09a66', 0.4);
  }));
}
/** A staff hung or a pole propped to stop a wall going any further. */
export function prop(p: Pen, foot: P3, head: P3): void {
  p.st.rod(foot, head, 0.95, '#6f5a42', 2);
  p.st.rod([foot[0] - 1.6, foot[1] + 0.6, 0.5], [foot[0] + 1.6, foot[1] + 0.4, 0.5], 0.9, LOG, 2);
}
/** A hawk on her bow perch, hooded, where she can hear the household. */
export function hawk(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 0.6, y, 0], [x + 0.6, y, 0], [x + 1.4, y, 11], [x - 1.4, y, 11]]);
  st.at(y + 0.6, () => {
    const g = st.g;
    st.line([x, y + 0.4], [x, y - 7], '#4e3b28', 1); st.line([x - 0.2, y], [x - 0.2, y - 7], '#9c8260', 0.35);
    st.line([x - 2.6, y - 7], [x + 2.6, y - 7.1], '#6b543b', 1.1); st.line([x - 2.6, y - 7.3], [x + 2.6, y - 7.4], '#b39a72', 0.35);
    g.fillStyle = '#4f463c'; g.beginPath(); g.moveTo(x - 1, y - 11.4); g.quadraticCurveTo(x - 1.9, y - 9, x - 0.7, y - 7.3); g.lineTo(x + 0.4, y - 4.4); g.lineTo(x + 1.1, y - 7.4); g.quadraticCurveTo(x + 1.5, y - 9.6, x + 0.7, y - 11.4); g.fill();
    g.fillStyle = '#c4b698'; g.beginPath(); g.ellipse(x - 0.7, y - 9.2, 0.65, 1.7, 0.1, 0, 7); g.fill();
    for (let i = 0; i < 4; i++) st.line([x - 1.1, y - 10.2 + i * 0.7], [x - 0.3, y - 10.1 + i * 0.7], 'rgba(70,54,38,.7)', 0.25);
    st.disc(x - 0.2, y - 11.9, 1, '#7a3b2c'); st.line([x - 0.1, y - 12.8], [x + 0.2, y - 13.7], '#c79a4e', 0.5); st.line([x - 1, y - 11.8], [x - 1.5, y - 11.4], '#5b5148', 0.5);
    st.line([x + 0.4, y - 7], [x + 1.4, y - 3], '#8c5a3c', 0.3);
  });
}
/** A straw butt with a clout on it, and the arrows nobody has fetched. */
export function butt(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 5, y, 0], [x + 5, y, 0], [x + 4, y, 11], [x - 4, y, 11]]);
  st.at(y + 1, () => {
    const g = st.g; const [X, Y] = [x, y - 6.4];
    for (const k of [-3.6, 3.6]) st.line([x + k * 1.2, y + 1], [x + k * 0.6, y - 10], '#6b543b', 1);
    st.disc(X + 0.9, Y + 0.4, 5.1, '#5b4524'); st.disc(X, Y, 4.9, '#b2935a');
    for (let i = 0; i < 6; i++) { g.strokeStyle = i % 2 ? 'rgba(70,48,20,.5)' : 'rgba(240,222,170,.35)'; g.lineWidth = 0.45; g.beginPath(); g.arc(X, Y, 0.8 + i * 0.8, 0, 7); g.stroke(); }
    st.disc(X, Y, 1.5, '#cfc6ae'); st.disc(X, Y, 0.6, '#8a3b2c');
    for (const [i, j] of [[-1.6, 1.2], [0.7, -0.8], [2.4, 1.8]]) { st.line([X + i, Y + j], [X + i - 2.6, Y + j + 1.6], '#cdb98e', 0.35); st.line([X + i - 2.6, Y + j + 1.6], [X + i - 3.5, Y + j + 2.1], '#d9d5ca', 0.7); }
  });
}
/** A trestle with the makings of dinner. */
export function table(p: Pen, x: number, y: number, a = 0): void {
  p.bench(x, y, 19, 6.4, 6, a);
  const { st } = p; const R = Stage.frame(x, y, a);
  st.at(y + 6.4, () => {
    const g = st.g;
    const pot = (u: number, v: number, r: number, h: number, c: string, inside?: string) => { const [X, Y] = up(R(u, v, 7.2)); g.fillStyle = 'rgba(24,14,8,.4)'; g.beginPath(); g.ellipse(X + 0.5, Y + 0.3, r * 1.1, r * 0.6, 0, 0, 7); g.fill(); const q = g.createLinearGradient(X - r, 0, X + r, 0); q.addColorStop(0, lit(c, 1.1)); q.addColorStop(1, lit(c, 0.5)); g.fillStyle = q; g.beginPath(); g.ellipse(X, Y, r, r * 0.6, 0, 0, Math.PI); g.lineTo(X - r * 0.8, Y - h); g.lineTo(X + r * 0.8, Y - h); g.fill(); g.fillStyle = inside ?? lit(c, 0.4); g.beginPath(); g.ellipse(X, Y - h, r * 0.8, r * 0.45, 0, 0, 7); g.fill(); };
    pot(-7, 0.4, 1.4, 2.6, '#8c5a3c'); pot(-3.6, -0.8, 1.7, 1.2, '#8b7050', '#c8bc98'); pot(6.8, -0.4, 1.2, 3, '#6f7a5a');
    for (const [u, v] of [[0, 0.6], [2.2, -0.6], [3.4, 1]]) { const [X, Y] = up(R(u, v, 7.4)); st.disc(X + 0.3, Y + 0.4, 1.1, 'rgba(24,14,8,.4)'); st.disc(X, Y, 1, '#a8713c'); st.disc(X - 0.25, Y - 0.3, 0.45, '#d0a468'); }
    const [X, Y] = up(R(0.4, -1.8, 7.4)); st.line([X - 1.6, Y], [X + 1, Y - 0.3], '#cfd6d6', 0.45); st.line([X + 1, Y - 0.3], [X + 2, Y - 0.4], '#4c3a28', 0.6);
  });
}
/** A dog's house, with his bone. */
export function kennel(p: Pen, x: number, y: number): void {
  p.st.house(x, y, { l: 8, d: 7.4, h: 5.2, r: 3.6, a: 1.42, wall: 'board', roof: 'shingle', win: [], gwin: [], door: null, sag: 0.4 });
  p.st.at(y + 8, () => { const { st } = p; const Y = y + 4.2; st.g.fillStyle = '#120c08'; st.g.beginPath(); st.g.moveTo(x - 1.4, Y); st.g.lineTo(x - 1.4, Y - 3); st.g.quadraticCurveTo(x + 0.4, Y - 5.4, x + 2.2, Y - 3); st.g.lineTo(x + 2.2, Y); st.g.fill(); st.line([x + 4, Y + 2], [x + 6.4, Y + 1.4], '#d6cdb8', 0.7); for (const [i, j] of [[4, 2], [6.4, 1.4]]) st.disc(x + i, Y + j, 0.6, '#d6cdb8'); });
}
/** A mounting block: three steps, hollowed by boots. */
export function mounting(p: Pen, x: number, y: number): void {
  for (let i = 0; i < 3; i++) p.st.block(x + i * 3.2, y, 9.6 - i * 3.2 > 3 ? 3.4 : 3.4, 6, 2.2 + i * 2.2, { wall: 'ashlar', sort: i * 0.1, top: p.snow ? SNOW : lit(WALL.ashlar, 1.02 - i * 0.02) });
  p.st.at(y + 3.6, () => { for (let i = 0; i < 3; i++) p.st.line([x + i * 3.2 - 0.9, y + 0.6 - (2.2 + i * 2.2) * K], [x + i * 3.2 + 0.9, y + 0.6 - (2.2 + i * 2.2) * K], 'rgba(40,34,26,.3)', 1.2); });
}
