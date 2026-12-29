/** The gear of each trade, set down where the hand that uses it stands. */
import { K, lit, mix, SNOW, up, WALL, type P2, type P3 } from '../kit';
import { Stage } from '../stage';
import { CUT, LOG, type Pen } from './pen';

const IRON = '#6f767a';
/** A line in the round, with a shade under it and a light along it. */
function stick(p: Pen, a: P3, b: P3, w: number, c: string): void {
  const [i, j] = [up(a), up(b)];
  p.st.line([i[0] + 0.3, i[1] + 0.3], [j[0] + 0.3, j[1] + 0.3], lit(c, 0.42), w * 1.3);
  p.st.line(i, j, lit(c, 0.88), w);
  p.st.line([i[0] - w * 0.2, i[1] - w * 0.2], [j[0] - w * 0.2, j[1] - w * 0.2], lit(c, 1.18), w * 0.35);
}
/** Crossed legs and a log across them, with the bow saw left in the cut. */
export function sawhorse(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 8, y, 0], [x + 8, y, 0], [x + 8, y, 7], [x - 8, y, 7]]);
  st.at(y + 2, () => {
    for (const k of [-5, 5]) { stick(p, [x + k, y - 3, 0], [x + k + 0.4, y + 2.4, 9.4], 0.9, '#76603f'); stick(p, [x + k, y + 3, 0], [x + k + 0.4, y - 2.4, 9.4], 0.9, '#76603f'); }
    st.pole(up([x - 10, y, 6.6]), up([x + 9, y + 1, 6.6]), 2, LOG, CUT);
    const [X, Y] = up([x + 2, y + 0.6, 7.4]);
    st.line([X - 0.6, Y - 1.4], [X + 0.4, Y + 1.6], '#171009', 0.5);
    st.line([X - 5, Y - 3.4], [X + 5.6, Y + 0.2], '#c5cdd0', 0.6); st.line([X - 5, Y - 3.4], [X - 4.4, Y - 8], '#8a6d4a', 0.8); st.line([X + 5.6, Y + 0.2], [X + 6, Y - 4.8], '#8a6d4a', 0.8); st.line([X - 4.6, Y - 6], [X + 5.8, Y - 2.6], '#8a6d4a', 0.7); st.line([X - 4.4, Y - 8], [X + 6, Y - 4.8], '#bda878', 0.35);
  });
  p.heap(x + 2, y + 3.6, 4, 1.4, '#c2a067', { size: 0.6, sort: -1 });
}
/** Woven hurdles, finished and leaning on one another. */
export function hurdles(p: Pen, x: number, y: number, n = 3): void {
  const { st } = p;
  const q = Array.from({ length: 40 }, () => p.r());
  st.cast([[x - 7, y, 0], [x + 7, y, 0], [x + 7, y - 2, 9], [x - 7, y - 2, 9]]);
  st.at(y + n, () => { for (let k = 0; k < n; k++) { const at = (u: number, t: number): P2 => up([x + u * 7 + k * 1.2, y + k * 1.1 - t * 2.4, t * 9]); for (let i = 1; i < 9; i++) for (let j = 0; j < 6; j++) st.line(at(-1 + j / 3, i / 9 + (q[(i * 5 + j + k) % 40] - 0.5) * 0.05), at(-1 + (j + 1) / 3, i / 9 + (q[(i * 7 + j) % 40] - 0.5) * 0.05), (i + j) % 2 ? '#a08560' : '#604b34', 0.8); for (let j = 0; j <= 6; j++) st.line(at(-1 + j / 3, 0), at(-1 + j / 3, 1.05), j % 2 ? '#7c6547' : '#8f7752', 0.7); } });
}
/** The long saw standing in its cut, a handle at the top and a man's box below. */
export function pitsaw(p: Pen, x: number, y: number): void {
  p.st.at(y, () => { const { st } = p; const [a, b] = [up([x, y, 21]), up([x + 0.6, y, -2])]; st.poly([[a[0] - 1.3, a[1]], [a[0] + 1.3, a[1]], [b[0] + 0.7, b[1]], [b[0] - 0.7, b[1]]], lit(IRON, 1.12)); st.line([a[0] - 1.1, a[1]], [b[0] - 0.6, b[1]], 'rgba(236,242,242,.7)', 0.35); for (let i = 0; i < 12; i++) { const t = i / 12; const X = a[0] + 1.3 - t * 0.6 + (b[0] - a[0]) * t; const Y = a[1] + (b[1] - a[1]) * t; st.poly([[X, Y], [X + 0.7, Y + 0.6], [X, Y + 1.2]], lit(IRON, 0.8)); } st.line([a[0] - 3, a[1] - 0.6], [a[0] + 3, a[1] - 0.8], '#4d3a27', 1.4); st.line([a[0] - 3, a[1] - 1], [a[0] + 3, a[1] - 1.2], '#a58a66', 0.5); });
}
/** A plough of ash with an iron nose: beam, stilts, share and coulter. */
export function plough(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 9, y, 0], [x + 9, y, 0], [x + 9, y, 4], [x - 9, y, 7]]);
  st.at(y + 2.4, () => {
    stick(p, [x - 2, y, 1], [x + 12, y + 1.4, 4.4], 1.4, '#7d6546');
    stick(p, [x - 1, y - 1, 0.6], [x - 10, y - 2.4, 8.4], 0.9, '#86704f'); stick(p, [x - 1, y + 1, 0.6], [x - 10, y + 1.8, 8], 0.9, '#8d7654');
    const [X, Y] = up([x, y, 0]);
    st.poly([[X - 3.4, Y - 1.8], [X + 2.4, Y - 2.8], [X + 6, Y + 0.6], [X - 1, Y + 1.2]], '#5b4833'); st.poly([[X + 2.4, Y - 1.6], [X + 6.6, Y + 0.7], [X + 1.4, Y + 1]], lit(IRON, 1.1)); st.line([X + 5, Y - 4.6], [X + 5.4, Y + 0.4], lit(IRON, 0.8), 0.7);
    st.disc(...up([x + 12, y + 1.4, 4.4]), 0.8, '#3a332e');
  });
}
/** A square of floor beaten hard, with corn on it and the flails laid down. */
export function threshing(p: Pen, x: number, y: number, w = 18, d = 9): void {
  const { st } = p;
  st.patch(x, y, w * 0.66, d * 0.72, p.snow ? '168,160,140' : '156,132,92', 0.8);
  if (!p.snow) for (let i = 0; i < 90; i++) { const [X, Y] = [x + p.of(-w / 2, w / 2), y + p.of(-d / 2, d / 2)]; st.line([X, Y], [X + p.of(-1.8, 1.8), Y + p.of(-0.7, 0.7)], p.r() < 0.6 ? 'rgba(224,200,136,.6)' : 'rgba(96,70,32,.4)', 0.45); }
  st.at(y + 1, () => { for (const [i, j] of [[-3, 1], [4, -1.4]]) { st.line([x + i - 5, y + j + 1.6], [x + i + 3, y + j - 0.6], '#4e3b28', 1); st.line([x + i - 5, y + j + 1.3], [x + i + 3, y + j - 0.9], '#ab8f69', 0.5); st.line([x + i + 3.6, y + j - 0.6], [x + i + 7, y + j + 1.4], '#8a7050', 1.2); } });
}
/** A peel or a paddle: a long shaft with a blade, leaning. */
export function peel(p: Pen, x: number, y: number, lean = 2, blade: 'round' | 'oar' | 'rake' = 'round', back = 3): void {
  p.st.at(y + 1, () => {
    const { st } = p; const [a, b]: P3[] = [[x, y, 0], [x + lean, y - back, 16]];
    stick(p, a, b, 0.7, '#a08561');
    const [X, Y] = up(b);
    const g = st.g;
    if (blade === 'rake') { st.line([X - 3, Y + 0.4], [X + 3, Y - 0.4], '#8d7556', 1); for (let i = -2; i < 3; i++) st.line([X + i * 1.2, Y], [X + i * 1.2, Y + 1.6], '#8d7556', 0.45); return; }
    g.fillStyle = '#4e3b28'; g.beginPath(); g.ellipse(X + 0.3, Y - (blade === 'oar' ? 2.4 : 1) + 0.3, blade === 'oar' ? 1 : 1.9, blade === 'oar' ? 3.6 : 2.4, lean * 0.06, 0, 7); g.fill();
    g.fillStyle = '#b59b74'; g.beginPath(); g.ellipse(X, Y - (blade === 'oar' ? 2.4 : 1), blade === 'oar' ? 0.9 : 1.8, blade === 'oar' ? 3.5 : 2.3, lean * 0.06, 0, 7); g.fill();
  });
}
/** Wicker traps for eels, one in another's mouth. */
export function traps(p: Pen, x: number, y: number): void {
  const { st } = p;
  [[0, 0], [2.4, 3.2], [-5, 3.8]].forEach(([i, j], n) => { const [X, Y] = [x + i, y + j]; st.cast([[X - 5, Y, 0], [X + 5, Y, 0], [X + 5, Y, 3], [X - 5, Y, 4]]); st.at(Y + 1, () => { const g = st.g; const q = g.createLinearGradient(0, Y - 4.4, 0, Y + 1); q.addColorStop(0, '#a58a60'); q.addColorStop(1, '#4b3a26'); g.fillStyle = q; g.beginPath(); g.moveTo(X - 5, Y - 4); g.quadraticCurveTo(X, Y - 4.4, X + 5.6, Y - 2); g.lineTo(X + 5.6, Y - 1); g.quadraticCurveTo(X, Y + 1, X - 5, Y + 0.6); g.fill(); for (let k = 0; k < 6; k++) { g.strokeStyle = k % 2 ? 'rgba(40,26,14,.6)' : 'rgba(226,200,150,.45)'; g.lineWidth = 0.45; g.beginPath(); g.ellipse(X - 4.6 + k * 1.8, Y - 1.7, 0.6, 2.2 - k * 0.24, 0, 0, 7); g.stroke(); } g.fillStyle = '#1a120c'; g.beginPath(); g.ellipse(X - 5, Y - 1.7, 0.9, 2, 0, 0, 7); g.fill(); if (n) return; st.line([X + 5.6, Y - 1.4], [X + 8, Y + 0.6], '#b3a481', 0.35); }); });
}
/** A beam with two pans, and the weights beside it. */
export function scales(p: Pen, x: number, y: number): void {
  const { st } = p;
  for (const k of [-3, 3]) st.rod([x + k, y + 1.6, 0], [x, y, 14], 0.6, '#75604a', 0.4);
  st.rod([x, y - 3, 0], [x, y, 14], 0.6, '#75604a', -0.4);
  st.at(y + 3, () => { const [X, Y] = up([x, y, 13]); st.line([X, Y - 0.6], [X, Y + 1.6], '#3b342e', 0.5); st.line([X - 6, Y + 2.2], [X + 6, Y + 1], '#4a423a', 1); st.line([X - 6, Y + 1.9], [X + 6, Y + 0.7], '#a7a08e', 0.35); for (const [k, h] of [[-6, 2.2], [6, 1]]) { for (const j of [-1.8, 1.8]) st.line([X + k, Y + h], [X + k + j, Y + h + 5], '#b3a481', 0.3); st.g.fillStyle = '#7d5f3c'; st.g.beginPath(); st.g.ellipse(X + k, Y + h + 5.2, 2.2, 0.9, 0, 0, 7); st.g.fill(); st.g.fillStyle = '#c09a5e'; st.g.beginPath(); st.g.ellipse(X + k, Y + h + 4.9, 2, 0.7, 0, 0, 7); st.g.fill(); } st.disc(X - 6, Y + 6.4, 0.9, '#5a5f62'); });
  for (let i = 0; i < 3; i++) p.drum(x + 5 + i * 2.6, y + 3, 1.2 - i * 0.2, 1.8 - i * 0.3, '#5a5f62', '#7f878b');
}
/** An oak chest, strapped and locked. */
export function chest(p: Pen, x: number, y: number, a = 0.1): void {
  p.st.block(x, y, 10, 6, 5.4, { a, wall: 'board', top: lit(p.snow ? SNOW : '#7a6044', 1.02) });
  p.st.at(y + 5, () => { const R = Stage.frame(x, y, a); for (const u of [-3.4, 3.4]) { p.st.line(up(R(u, -3, 5.5)), up(R(u, 3, 5.5)), '#2b2623', 0.8); p.st.line(up(R(u, 3, 5.5)), up(R(u, 3, 0.4)), '#2b2623', 0.8); } p.st.disc(...up(R(0, 3, 3.6)), 0.8, '#8d8a80'); p.st.disc(...up(R(0, 3, 3.4)), 0.3, '#14100d'); });
}
/** A plunge churn, and cheeses under a weighted beam. */
export function dairy(p: Pen, x: number, y: number): void {
  const { st } = p;
  p.drum(x, y, 2.4, 6.6, '#93795a', '#a58a66', { waist: 0.72, hoops: 3 });
  st.at(y + 3, () => { st.line([x, y - 5.6], [x + 0.4, y - 13], '#4e3b28', 0.9); st.line([x - 0.15, y - 5.6], [x + 0.25, y - 13], '#b59b74', 0.4); });
  p.bench(x + 11, y, 11, 5, 4, 0.03);
  for (let i = 0; i < 3; i++) p.drum(x + 7.6 + i * 3.4, y, 1.6, 1.6, ['#d3c08a', '#c8b078', '#dacb9c'][i], ['#e0cf9c', '#d5bf88', '#e6d9b0'][i], { base: 5.2, sort: 5 });
}
/** The upright loom, stones hanging from the warp and a hand's breadth of cloth at the top. */
export function loom(p: Pen, x: number, y: number, c: string): void {
  const { st } = p;
  st.cast([[x - 8, y, 0], [x + 8, y, 0], [x + 8, y - 3, 17], [x - 8, y - 3, 17]]);
  const j = Array.from({ length: 16 }, () => p.of(-0.7, 0.7));
  st.at(y + 1.4, () => {
    const at = (u: number, z: number): P2 => up([x + u, y - z * 0.2, z]);
    st.poly([at(-6.6, 16), at(6.6, 16), at(6.6, 3.4), at(-6.6, 3.4)], 'rgba(206,196,170,.35)');
    for (let i = 0; i < 26; i++) st.line(at(-6.4 + i * 0.51, 11), at(-6.4 + i * 0.51, 2.6), i % 2 ? 'rgba(222,214,192,.75)' : 'rgba(120,108,84,.5)', 0.28);
    st.poly([at(-6.4, 16), at(6.4, 16), at(6.4, 10.4), at(-6.4, 10.8)], lit(c, 0.98)); for (let i = 0; i < 6; i++) st.line(at(-6.4, 15.4 - i * 0.85), at(6.4, 15.4 - i * 0.85), i % 3 ? 'rgba(20,12,8,.16)' : lit(mix(c, '#d8ceb4', 0.5), 1), 0.35);
    for (let i = 0; i < 10; i++) { const q = at(-6 + i * 1.33, 2.2 + j[i]); st.disc(q[0], q[1], 0.75, '#5a4a3a'); st.disc(q[0] - 0.15, q[1] - 0.15, 0.5, '#a08a70'); }
    for (const k of [-7.6, 7.6]) stick(p, [x + k, y, 0], [x + k, y - 3.4, 17.6], 1.2, '#74604a');
    stick(p, [x - 8.6, y - 3.2, 16.4], [x + 8.6, y - 3.2, 16.4], 1.4, '#86704f'); stick(p, [x - 8, y - 1.4, 8], [x + 8, y - 1.4, 8], 0.7, '#a08561');
  });
}
/** The stocks, for those who gave short weight. */
export function stocks(p: Pen, x: number, y: number): void {
  const { st } = p;
  st.cast([[x - 7, y, 0], [x + 7, y, 0], [x + 7, y, 8], [x - 7, y, 8]]);
  for (const k of [-7, 7]) st.box(x + k, y, 1.6, 1.6, 8.4, '#6b563f', 0.4);
  st.at(y + 0.7, () => { for (const [z, c] of [[1.6, 0.8], [4.6, 0.95]]) st.poly([up([x - 6.6, y, z + 2.8]), up([x + 6.6, y, z + 2.8]), up([x + 6.6, y, z]), up([x - 6.6, y, z])], lit('#8a7050', c)); st.line(up([x - 6.6, y, 4.5]), up([x + 6.6, y, 4.5]), '#1a110b', 0.5); for (const u of [-4.4, -1.6, 1.6, 4.4]) st.disc(...up([x + u, y, 4.5]), 0.9, '#140d08'); });
  p.st.block(x, y - 5, 12, 2.6, 3.4, { wall: 'board', top: p.snow ? SNOW : '#957a58' });
}
/** Tongs and hammers on a rack. */
export function rack(p: Pen, x: number, y: number, l = 10): void {
  const { st } = p;
  const k = Array.from({ length: Math.floor(l / 2) }, () => p.r());
  for (const u of [-l / 2, l / 2]) st.rod([x + u, y, 0], [x + u, y, 10], 0.6, '#6d5842', -0.2);
  st.rod([x - l / 2, y, 9.6], [x + l / 2, y, 9.6], 0.6, '#86704f');
  st.at(y + 1, () => k.forEach((z, i) => { const [X, Y] = up([x - l / 2 + 1.2 + i * 2, y, 9.4]); if (z < 0.5) { for (const m of [-0.5, 0.5]) st.line([X, Y], [X + m * 1.4, Y + 5.6], lit(IRON, m < 0 ? 1 : 0.7), 0.45); st.disc(X, Y + 0.6, 0.45, '#40454a'); } else { st.line([X, Y], [X, Y + 5], '#8d7556', 0.6); st.poly([[X - 1.3, Y + 4.4], [X + 1.3, Y + 4.4], [X + 1.3, Y + 6], [X - 1.3, Y + 6]], lit(IRON, 0.85)); } }));
}
/** Rope, coiled down. */
export function coil(p: Pen, x: number, y: number, r = 2.6, base = 0): void {
  p.st.at(y + r * 0.6 + base * 0.2, () => { const g = p.st.g; const Y = y - base * K; g.fillStyle = 'rgba(14,10,6,.4)'; g.beginPath(); g.ellipse(x + 0.5, Y + 0.5, r + 0.6, r * 0.7 + 0.4, 0, 0, 7); g.fill(); for (let i = 0; i < 4; i++) for (const [w, c] of [[1, '#6b5736'], [0.45, '#c3ad7c']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.ellipse(x, Y - i * 0.6, r - (i % 2) * 0.3, (r - (i % 2) * 0.3) * 0.68, 0, 0, 7); g.stroke(); } p.st.line([x + r, Y], [x + r + 3.4, Y + 1.4], '#c3ad7c', 0.5); });
}
/** A gull with an eye to the main chance. */
export function gull(p: Pen, x: number, y: number, z: number, dir = 1): void {
  p.st.at(y + 1 + z, () => { const { st } = p; const Y = y - z * K; for (const k of [-0.3, 0.4]) st.line([x + k, Y], [x + k, Y - 1.2], '#c08a3e', 0.3); st.g.fillStyle = '#d9dcd9'; st.g.beginPath(); st.g.ellipse(x, Y - 2, 2, 1, 0.12 * dir, 0, 7); st.g.fill(); st.g.fillStyle = '#7d878c'; st.g.beginPath(); st.g.ellipse(x - 0.4 * dir, Y - 2.2, 1.8, 0.65, 0.16 * dir, 0, 7); st.g.fill(); st.disc(x + 1.7 * dir, Y - 3, 0.75, '#e6e8e4'); st.line([x + 2.3 * dir, Y - 2.9], [x + 3.2 * dir, Y - 2.7], '#d0a040', 0.45); st.disc(x + 1.9 * dir, Y - 3.1, 0.15, '#15130f'); });
}
/** A little roof on four posts over the churchyard gate. */
export function lych(p: Pen, x: number, y: number): void {
  for (const [u, v] of [[-5.4, -2.6], [5.4, -2.6], [-5.4, 2.6], [5.4, 2.6]]) p.st.rod([x + u, y + v, 0], [x + u, y + v, 14], 0.9, '#5f4a34', v > 0 ? 0.6 : -0.6);
  p.st.at(y + 3.4, () => { for (const k of [-1, 1]) { p.st.line(up([x + k * 5.4, y + 2.6, 9]), up([x + k * 2.6, y + 2.6, 13]), '#6b543b', 0.8); } });
  p.st.house(x, y, { l: 14, d: 9.4, h: 1, r: 6, a: 0, base: 13, wall: 'board', roof: 'slate', door: null, win: [], gwin: [], sort: 2.4 });
}
/** Lines and a pin on a south wall: it is always about noon. */
export function sundial(p: Pen, x: number, y: number, z: number, depth: number): void {
  p.st.at(depth, () => { const [X, Y] = up([x, y, z]); const { st } = p; st.poly([[X - 1.9, Y - 1.9], [X + 1.9, Y - 1.9], [X + 1.9, Y + 1.9], [X - 1.9, Y + 1.9]], lit(WALL.ashlar, 1.06)); for (let i = 0; i < 7; i++) { const t = (i / 6) * Math.PI; st.line([X, Y - 1.1], [X + Math.cos(t) * 1.6, Y - 1.1 + Math.sin(t) * 2.6], 'rgba(40,32,24,.6)', 0.25); } st.line([X, Y - 1.1], [X + 0.9, Y + 1.2], '#1b1612', 0.5); st.line([X, Y - 1.3], [X - 0.3, Y - 0.4], '#c09a52', 0.45); });
}
/** Picks, mells and wedges about a working face. */
export function picks(p: Pen, x: number, y: number): void {
  p.st.at(y + 1, () => { const { st } = p; for (const [i, j, t] of [[0, 0, 0.3], [6, 1.6, -0.5]]) { const [c, s] = [Math.cos(t), Math.sin(t) * 0.6]; st.line([x + i - c * 5, y + j - s * 5 + 0.4], [x + i + c * 4, y + j + s * 4 + 0.4], 'rgba(12,9,7,.4)', 1.1); st.line([x + i - c * 5, y + j - s * 5], [x + i + c * 4, y + j + s * 4], '#a58a66', 0.7); const g = st.g; g.strokeStyle = lit(IRON, 0.9); g.lineWidth = 0.9; g.beginPath(); g.moveTo(x + i + c * 4 - 1.2, y + j + s * 4 - 2.8); g.quadraticCurveTo(x + i + c * 4 + 1.4, y + j + s * 4, x + i + c * 4 - 0.6, y + j + s * 4 + 2.6); g.stroke(); } for (let i = 0; i < 4; i++) st.poly([[x - 3 + i * 1.6, y + 3.6], [x - 2.2 + i * 1.6, y + 3.4], [x - 2.5 + i * 1.6, y + 5]], lit(IRON, 1)); });
}
/** A row of wedges driven along the line where a block will part from the rock. */
export function wedges(p: Pen, a: P2, b: P2): void {
  p.st.at(Math.max(a[1], b[1]) + 1, () => { p.st.line(a, b, 'rgba(14,12,10,.65)', 0.5); for (let i = 0; i < 6; i++) { const t = i / 5; const [X, Y] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; p.st.poly([[X - 0.5, Y - 1.5], [X + 0.5, Y - 1.5], [X + 0.25, Y + 0.3], [X - 0.25, Y + 0.3]], lit(IRON, 1.1)); } });
}
