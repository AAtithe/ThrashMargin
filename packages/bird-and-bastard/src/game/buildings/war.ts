/**
 * What a dale builds against its neighbours: the pele and its barmkin, the beacon on its mound, and the butts. All
 * three belong to the border as it was: a square tower with beasts below and people above, an iron basket of wood on a
 * high place, and a bank of turf for every man of sixteen to shoot at.
 */
import { K, SNOW, Stage, WALL, lit, up, type P2, type P3 } from '../kit';
import type { Pen } from './pen';
import { coil, sawhorse } from './trades';
import { billets, faggots, pails, settle, stool, tools } from './yard';

// ---------------------------------------------------------------------------------------------------------- the pele

/** How it grows: its side, its height, the wall about it, and how thick with stone it is. */
const PELE = [{ w: 27, h: 33, wall: 13 }, { w: 27, h: 44, wall: 9 }, { w: 29, h: 57, wall: 11 }, { w: 31, h: 69, wall: 13.5 }] as const;

export function pele(p: Pen, e: number, v: number): void {
  const { st } = p;
  const { w, h, wall } = PELE[e];
  p.yard(0, 6, 48, 34, '108,90,64', 0.8);
  p.yard(9, 36, 12, 12, '94,76,52', 0.6);
  // The barmkin: a wall to drive the beasts behind, with one gate.
  const back: P2[] = [[-50, 12], [-47, -22], [-14, -33], [28, -31], [49, -14], [48, 22], [28, 35], [19, 37]];
  const front: P2[] = [[-1, 38], [-30, 33], [-50, 12]];
  if (e === 0) {
    // Turf cast up out of a ditch, and stakes along the top of it.
    for (const line of [back, front]) for (let i = 0; i < line.length - 1; i++) bank(p, line[i], line[i + 1]);
    p.pale(back, wall); p.pale(front, wall);
  } else { p.wall(back, wall); p.wall(front, wall); }
  const [gx, gy] = [9, 38];
  for (const k of [-1, 1]) {
    if (e === 0) st.rod([gx + k * 9, gy, 0], [gx + k * 9, gy, 19], 1.8, '#6b543b', 1);
    else st.block(gx + k * 10.4, gy - 0.6, 5.4, 6.4, wall + 4.6, { wall: e > 2 ? 'ashlar' : 'stone', sort: 1, top: p.snow ? SNOW : lit(WALL.stone, 1.06) });
  }
  if (e === 0) st.rod([gx - 11, gy, 18], [gx + 11, gy, 18], 1.5, '#7b6347', 2);
  if (e > 1) {
    // Over the gate a stone lintel, and the arms of the house cut in it.
    st.block(gx, gy - 0.6, 26, 6, 4.4, { wall: 'ashlar', base: wall + 4.6, sort: 2, top: p.snow ? SNOW : lit(WALL.ashlar, 1.04) });
    st.at(gy + 6, () => { const [x, y] = up([gx, gy + 2.4, wall + 6.6]); st.poly([[x - 1.6, y - 1.8], [x + 1.6, y - 1.8], [x + 1.6, y + 0.4], [x, y + 2.2], [x - 1.6, y + 0.4]], lit('#b7ae9a', 0.95)); st.line([x - 1.1, y - 1.2], [x + 1, y + 0.9], '#4d4a46', 0.7); });
  }
  p.live.push({ t: 'leaves', x: gx, y: gy + 1.5, w: e ? 7.7 : 8, h: e ? wall + 3.4 : 15 });

  // The tower stands corner on, so two of its sides are seen.
  const [x, y, a] = [-10, -7, 0.44];
  tower(p, x, y, w, h, a, e);

  // What is kept inside the wall for a bad night: hay, water, and stones to drop.
  if (e < 3) p.lean(32, -19, { l: 24, d: 11, h: 8, r: 6, a: 0.09, wall: e ? 'stone' : 'wattle', roof: e > 1 ? 'slate' : 'old', door: null, win: [] });
  else p.house(33, -16, { l: 24, d: 14, h: 12, r: 8, a: 0.1, wall: 'stone', roof: 'slate', door: 0.3, win: [], look: { leaf: 'shut' } });
  p.rick(36, 6, e ? 5.6 : 5);
  p.trough(-30, 23, 12, 0.16, e > 1 ? 'stone' : 'board');
  pails(p, -38, 16);
  p.heap(20, 20, 5.4, 3.6, '#8a857a', { size: 1.5, tints: ['#8f897c', '#77736a', '#9d978a'] });
  if (v % 2) p.barrel(26, 27); else p.sack(27, 27);
  if (e > 0) faggots(p, -40, -8, 3);
  p.work(-12, 26, 'none'); p.work(8, 24, 'carry');
  p.anchors.door = [9, 44];
  p.anchors.green = [4, 22];
  p.tuft(-52, 22); p.tuft(52, 8); p.tuft(-30, 40); p.tuft(38, 36); p.tuft(-52, -12);
  // Beasts brought in out of reach. They are there only while the gate is shut.
  p.live.push({ t: 'beast', kind: 'cow', x: -24, y: 14, dir: 1, seed: 3 + v, shut: true }, { t: 'beast', kind: 'cow', x: 20, y: 11, dir: -1, seed: 9 + v, shut: true }, { t: 'beast', kind: 'sheep', x: -35, y: 19, dir: 1, seed: 5, shut: true }, { t: 'beast', kind: 'sheep', x: -5, y: 20, dir: -1, seed: 6, shut: true }, { t: 'beast', kind: 'sheep', x: 34, y: 20, dir: -1, seed: 7, shut: true });
}

/** A low bank of cut turf under a row of stakes. */
function bank(p: Pen, a: P2, b: P2): void {
  const { st } = p;
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
  for (let i = 0; i <= n; i++) {
    const [x, y] = [a[0] + ((b[0] - a[0]) * i) / n + p.of(-1, 1), a[1] + ((b[1] - a[1]) * i) / n + p.of(-0.6, 0.6)];
    const [r, z] = [p.of(4.4, 5.8), p.r()];
    if (!p.there()) continue;
    st.cast([[x - r, y, 0], [x + r, y, 0], [x, y, 5]]);
    st.at(y + 2.2, () => {
      const g = st.g;
      const q = g.createLinearGradient(x - r, y - 5, x + r, y + 3);
      const c = p.snow ? '#ccd4d8' : z < 0.5 ? '#66703c' : '#5d6638';
      q.addColorStop(0, lit(c, 1.12)); q.addColorStop(0.5, lit(c, 0.86)); q.addColorStop(1, lit(p.snow ? c : '#54442e', 0.62));
      g.fillStyle = q; g.beginPath(); g.moveTo(x - r, y + 2); g.quadraticCurveTo(x - r * 0.7, y - 4.6, x, y - 4.8); g.quadraticCurveTo(x + r * 0.8, y - 4.4, x + r, y + 2); g.quadraticCurveTo(x, y + 3.6, x - r, y + 2); g.fill();
      if (!p.snow) for (let k = 0; k < 5; k++) { const u = x + (st.rand() - 0.5) * r * 1.5; st.line([u, y - 1.4 - st.rand() * 2], [u + 0.4, y - 3.6 - st.rand() * 2], k % 2 ? '#7f8a4c' : '#4e5a30', 0.5); }
    });
  }
}

function tower(p: Pen, x: number, y: number, w: number, h: number, a: number, e: number): void {
  const { st } = p;
  const g = st.g;
  const R = Stage.frame(x, y, a);
  const [c, n] = [Math.cos(a), Math.sin(a)];
  const d = w * 0.88;
  p.parts.push({ x, y, o: { l: w, d, h, r: e ? 5 : 12, a, wall: e ? 'stone' : 'board', roof: e ? 'slate' : 'turf' } });
  const deep = y + (n * w * 0.5 + c * d * 0.5) * 0.8;
  /** Put a small block on top of the tower: `rank` orders the things up there among themselves, from the back. */
  const sit = (q: P3, l: number, b: number, z: number, wall: 'stone' | 'ashlar' | 'board', rank: number, k = a) => st.block(q[0], q[1], l, b, z, { a: k, wall, base: q[2], sort: deep + rank - q[1] - (Math.abs(Math.sin(k)) * l * 0.5 + Math.abs(Math.cos(k)) * b * 0.5) * 0.8, top: p.snow ? SNOW : wall === 'board' ? '#8d7455' : '#8b867b' });
  const L = (t: number, z: number, out = 0.2): P2 => up(R(-w / 2 + t * w, d / 2 + out, z));
  const M = (t: number, z: number, out = 0.2): P2 => up(R(w / 2 + out, d / 2 - t * d, z));
  const top = e ? h : h - 13;
  if (p.o.houses !== false) {
    // It spreads at the foot, so that nothing can be brought close under it.
    if (e) { st.block(x, y, w + 5, d + 5, 3.4, { a, wall: 'stone', sort: -4 }); st.block(x, y, w + 2.6, d + 2.6, 7.4, { a, wall: 'stone', sort: -2 }); }
    else st.block(x, y, w + 3, d + 3, 4.4, { a, wall: 'stone', sort: -2, top: p.snow ? SNOW : '#6c7440' });
    st.block(x, y, w, d, top, { a, wall: e ? 'stone' : 'board', top: p.snow ? SNOW : '#6d6960' });
    if (!e) {
      // The upper floor is built out over the lower, with a slot in its boards to throw things down.
      sit(R(0, 0, top), w + 5, d + 5, 13, 'board', 0.5);
      p.house(x, y, { l: w + 5, d: d + 5, h: 1, r: 12, base: h, a, wall: 'board', roof: 'turf', door: null, win: [], gwin: [], sort: deep - y + 1.5 - ((n * (w + 5)) / 4 + c * (d + 5) * 0.3), hip: [0.45, 0.45] });
    }
  }
  if (p.o.houses === false) return;
  st.at(deep + (e ? 0.3 : 0.7), () => {
    const slit = (F: typeof L, t: number, z: number, H: number, v: number, cross = false) => {
      const u = 1.7 / w;
      if (e) st.poly([F(t - u, z - 0.9), F(t + u, z - 0.9), F(t + u, z + H + 0.9), F(t - u, z + H + 0.9)], lit('#aba28f', v));
      else st.poly([F(t - u, z - 0.6), F(t + u, z - 0.6), F(t + u, z + H + 0.6), F(t - u, z + H + 0.6)], lit('#54402d', v));
      st.poly([F(t - u * 0.42, z), F(t + u * 0.42, z), F(t + u * 0.42, z + H), F(t - u * 0.42, z + H)], '#0e0b0a');
      if (cross) st.poly([F(t - u * 1.1, z + H * 0.55), F(t + u * 1.1, z + H * 0.55), F(t + u * 1.1, z + H * 0.72), F(t - u * 1.1, z + H * 0.72)], '#0e0b0a');
      st.line(F(t - u, z - 1.1), F(t + u, z - 1.1), 'rgba(12,9,8,.5)', 0.6);
      for (let i = 0; i < 2; i++) st.line(F(t - u * 0.4 + i * u * 0.6, z - 1.6), F(t - u * 0.4 + i * u * 0.6, z - 4.4 - i), 'rgba(40,36,30,.2)', 0.6);
    };
    if (e) {
      const damp = (F: typeof L, k: number) => { for (let i = 0; i < 9; i++) { const t = st.rand(); const z = h - 5 - st.rand() * 4; st.line(F(t, z), F(t + (st.rand() - 0.5) * 0.03, z - 5 - st.rand() * h * 0.24), i % 3 ? 'rgba(30,30,24,.13)' : 'rgba(120,124,90,.16)', (1 + st.rand() * 1.6) * k); } };
      damp(L, 1); damp(M, 0.8);
      // A string of dressed stone at each floor.
      for (const z of e > 1 ? [h * 0.36, h * 0.66] : [h * 0.42]) for (const [F, v] of [[L, 1.1], [M, 0.62]] as const) { st.line(F(-0.01, z - 0.7, 0.5), F(1.01, z - 0.7, 0.5), 'rgba(12,10,10,.45)', 1); st.line(F(-0.01, z, 0.7), F(1.01, z, 0.7), lit('#a8a08d', v), 1.1); }
      // The corner they share, long stones and short.
      for (let z = 7.6, i = 0; z < h - 5; i++) { const q = 2.8 + ((i * 7) % 3) * 0.3; const [k, m] = i % 2 ? [4.6, 2.6] : [2.6, 4.4]; st.poly([L(1 - k / w, z), L(1, z), L(1, z + q - 0.4), L(1 - k / w, z + q - 0.4)], lit('#a69e8c', 1.02 + (i % 3) * 0.05)); st.poly([M(0, z), M(m / d, z), M(m / d, z + q - 0.4), M(0, z + q - 0.4)], lit('#a69e8c', 0.56 + (i % 3) * 0.04)); st.line(L(1, z), L(1, z + q - 0.4), 'rgba(255,248,226,.3)', 0.4); z += q; }
    }
    // The byre door, low under a round arch, with an iron yett hung inside it: the bars go through each other by turns.
    const [bt, bw, bh] = [0.36, 7.4 / w, 11.4];
    const arch = (F: typeof L, t: number, hw: number, z0: number, z1: number, grow: number): P2[] => { const s = z1 - hw * w * 0.8; return [F(t - hw - grow / w, z0), F(t - hw - grow / w, s), ...Array.from({ length: 9 }, (_, i) => { const th = Math.PI * (1 - i / 8); return F(t + Math.cos(th) * (hw + grow / w), s + Math.sin(th) * (z1 - s + grow)); }), F(t + hw + grow / w, s), F(t + hw + grow / w, z0)]; };
    if (e) {
      const hw = bw / 2;
      st.poly(arch(L, bt, hw, 0, bh, 2.2), lit('#aaa18d', 1.04));
      for (let i = 0; i < 9; i++) { const th = Math.PI * (1 - i / 8); const s = bh - hw * w * 0.8; st.line(L(bt + Math.cos(th) * hw, s + Math.sin(th) * (bh - s)), L(bt + Math.cos(th) * (hw + 2.2 / w), s + Math.sin(th) * (bh - s + 2.2)), 'rgba(36,30,24,.45)', 0.4); }
      st.poly(arch(L, bt, hw, 0, bh, 0), '#0f0b09');
      g.save(); st.poly(arch(L, bt, hw, 0, bh, 0)); g.clip();
      for (let i = 0; i < 4; i++) { const t = bt - hw + (bw * (i + 0.6)) / 4; st.line(L(t, 0), L(t, bh + 1), '#4b4a49', 0.75); st.line([L(t, 0)[0] - 0.2, L(t, 0)[1]], [L(t, bh)[0] - 0.2, L(t, bh)[1]], 'rgba(190,196,200,.4)', 0.25); }
      for (const z of [1.8, 4.6, 7.4, 10]) { st.line(L(bt - hw, z), L(bt + hw, z), '#575655', 0.75); for (let i = 0; i < 4; i++) if ((i + z * 2) % 2 < 1) st.disc(...L(bt - hw + (bw * (i + 0.6)) / 4, z), 0.55, '#6d6c69'); }
      g.restore();
      // And on the floor above it a door to the open air, whose ladder is drawn up at night.
      const [t, z] = [0.68, e > 1 ? h * 0.36 + 1.4 : h * 0.42 + 1.2];
      st.poly(arch(L, t, 2.6 / w, z, z + 9.6, 1.3), lit('#aca38f', 1.02));
      st.poly(arch(L, t, 2.6 / w, z, z + 9.6, 0), '#1a110b');
      st.poly(arch(L, t, 2.2 / w, z, z + 9, 0), lit('#5d4632', 1));
      for (const q of [-0.9, 0.3, 1.4]) st.line(L(t + q / w, z), L(t + q / w, z + 9), 'rgba(12,8,5,.6)', 0.4);
      for (const q of [2, 6.4]) st.line(L(t - 2.1 / w, z + q), L(t + 1.8 / w, z + q), '#38332f', 0.7);
    } else {
      st.poly([L(bt - bw / 2, 0), L(bt + bw / 2, 0), L(bt + bw / 2, 11.6), L(bt - bw / 2, 11.6)], '#140d08');
      for (let i = 0; i < 4; i++) st.poly([L(bt - bw / 2 + (bw * i) / 4, 0), L(bt - bw / 2 + (bw * (i + 0.9)) / 4, 0), L(bt - bw / 2 + (bw * (i + 0.9)) / 4, 11), L(bt - bw / 2 + (bw * i) / 4, 11)], lit('#5b4531', 0.95 + i * 0.05));
      for (const z of [2.4, 8.4]) st.line(L(bt - bw / 2, z), L(bt + bw * 0.4, z), '#33302d', 0.9);
      st.line(L(bt - bw * 0.7, 12), L(bt + bw * 0.7, 12), '#7b6347', 1.5);
      // Braces under the part that hangs out, and corner posts.
      for (const [F, v] of [[L, 1], [M, 0.62]] as const) for (const t of [0.03, 0.5, 0.97]) st.line(F(t, top - 6), F(t, top - 0.4, 2.6), lit('#6f5a42', v), 1.3);
      for (const [F, v] of [[L, 1.05], [M, 0.6]] as const) { for (const t of [0.02, 0.98]) st.line(F(t, 4), F(t, top), lit('#7a6349', v), 1.7); st.line(F(-0.1, top + 0.4, 2.8), F(1.1, top + 0.4, 2.8), lit('#5b4631', v), 1.7); st.line(F(-0.1, top + 1, 2.9), F(1.1, top + 1, 2.9), `rgba(222,192,142,${v * 0.4})`, 0.45); }
    }
    if (e) { slit(L, 0.2, h * 0.5, 5.4, 1.02); slit(M, 0.5, h * 0.2, 5, 0.6); slit(M, 0.5, h * 0.52, 5.4, 0.62, e > 1); if (e > 1) { slit(L, 0.3, h * 0.76, 5, 1.04, true); slit(L, 0.72, h * 0.76, 5, 1.04, true); slit(M, 0.52, h * 0.78, 4.6, 0.62); } }
    else { for (const t of [0.24, 0.74]) slit((q, z) => L(q, z, 2.8), t, top + 4, 4.6, 0.95); slit((q, z) => M(q, z, 2.8), 0.5, top + 4, 4.6, 0.6); }
  });
  if (e) {
    const wide = w + 4;
    const long = d + 4;
    // Corbels carry the parapet out clear of the wall.
    st.at(deep + 0.4, () => { for (const [F, len, v] of [[L, w, 1.06], [M, d, 0.58]] as const) for (let i = 0, m = Math.round(len / 3.2); i <= m; i++) { const t = i / m; st.poly([F(t - 0.7 / len, h - 4.4), F(t + 0.7 / len, h - 4.4), F(t + 0.9 / len, h - 1, 2), F(t - 0.9 / len, h - 1, 2)], lit('#a39b89', v)); st.line(F(t + 0.9 / len, h - 4), F(t + 1.1 / len, h - 1.2, 1.6), 'rgba(10,8,8,.5)', 0.6); } });
    sit(R(0, 0, h - 1.4), wide, long, e > 1 ? 4.6 : 4, 'stone', 0.6);
    // The walk behind it lies lower, and in shade.
    st.at(deep + 0.7, () => { const z = h + (e > 1 ? 3.2 : 2.6); const q = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => up(R(i * (wide / 2 - 1.7), j * (long / 2 - 1.7), z))); st.poly(q, p.snow ? '#98a3aa' : '#3c3933'); st.poly([q[0], q[1], [q[1][0], q[1][1] + 1.6], [q[0][0], q[0][1] + 1.6]], 'rgba(150,144,130,.5)'); });
    // A stone roof inside the walk, with a chimney.
    if (e) p.st.house(x, y, { l: w * 0.58, d: d * 0.44, h: 2.4, r: 5.4 + e, a, base: h + 1.6, wall: 'stone', roof: e > 1 ? 'slate' : 'shingle', door: null, win: [], gwin: [], sort: deep - y + 1 - (n * w * 0.145 + c * d * 0.13) });
    // Merlons. A tower of the second level has only a plain breast wall with a raised corner or two.
    const m = e > 1 ? 4.4 : 3.4;
    const put: [number, number][] = [];
    const along = (len: number, step: number) => { const k = Math.max(2, Math.round(len / step)); return Array.from({ length: k + 1 }, (_, i) => -len / 2 + (len * i) / k); };
    if (e > 1) {
      for (const u of along(wide - m, 8.2)) put.push([u, -long / 2 + 1.1], [u, long / 2 - 1.1]);
      for (const q of along(long - m, 8.2).slice(1, -1)) put.push([-wide / 2 + 1.1, q], [wide / 2 - 1.1, q]);
    } else for (const i of [-1, 1]) for (const j of [-1, 1]) put.push([i * (wide / 2 - 1.7), j * (long / 2 - 1.7)]);
    for (const [u, q] of put) { const f = R(u, q, h + (e > 1 ? 3.2 : 2.6)); const side = Math.abs(u) > wide / 2 - 1.5; sit(f, side && e > 1 ? 2.2 : m, side || e < 2 ? m : 2.2, e > 1 ? 4.4 : 2.6, 'stone', 1 + (f[1] - y) * 0.03 + (f[1] > y - 2 ? 0.3 : -0.3)); }
    if (e > 2) {
      // A stair turret at the far corner, with a cap of its own.
      const f = R(-wide / 2 + 4, -long / 2 + 4, h + 3);
      sit(f, 8.4, 8.4, 11, 'stone', 0.8);
      p.pyramid(f[0], f[1], 10, 9, a, h + 14, deep + 0.9 - f[1] - 5);
    }
    // Where those within look out, when they are within: between the merlons on the sides we see.
    const look: P2[] = [];
    const z = h + (e > 1 ? 3.4 : 3);
    for (const u of e > 1 ? [-0.36, -0.12, 0.13, 0.37] : [-0.3, 0, 0.3]) look.push(up(R(u * wide * 0.96, long / 2 - 0.6, z)));
    for (const q of e > 1 ? [0.2, -0.16] : [0]) look.push(up(R(wide / 2 - 0.6, q * long, z)));
    p.live.push({ t: 'heads', at: look, seed: 4 });
  } else p.live.push({ t: 'heads', at: [0.24, 0.74].map(t => L(t, top + 5.6, 2.8)), seed: 4, slit: true });
  p.smoke(...up(R(w * 0.2, 0, h + (e ? 9 + e : 13))), 0.6, true);
  p.glow(...L(0.68, h * 0.42 + 5), 5);
  // The lord's colours on the highest part of it.
  const f = e > 2 ? R(-w / 2 + 2, -d / 2 + 2, h + 22) : e ? R(w / 2 - 1, -d / 2 + 1, h + 3) : R(0, 0, h + 11);
  const mast = e ? 21 : 15;
  st.rod(f, [f[0], f[1], f[2] + mast], 0.8, '#a59676', deep + 1.6 - f[1]);
  p.live.push({ t: 'banner', x: f[0] + 0.5, y: f[1] - (f[2] + mast) * K + 0.5, s: 0.62 });
  // The way up to the first floor: a ladder that comes in at night. A timber one has none, but climbs within.
  if (e) { const z = e > 1 ? h * 0.36 + 1.4 : h * 0.42 + 1.2; const [q, b] = [R(-w / 2 + 0.68 * w + 3, d / 2 + 10, 0), R(-w / 2 + 0.68 * w, d / 2 + 0.8, z)]; p.ladder([q[0], q[1], 0], [b[0], b[1], z], 4, deep + 1.2 - q[1]); }
}

// -------------------------------------------------------------------------------------------------------- the beacon

export function beacon(p: Pen, e: number, v: number): void {
  const { st } = p;
  const g = st.g;
  p.yard(0, 6, 32, 21, '98,86,58', 0.55);
  // The basket stands on something: a mound of turf, a cairn, a square of walling with steps, or a little tower.
  const [x, y] = [8, -5];
  const H = [11, 15, 19, 27][e];
  const plot = (r: number, z: number, i: number, k: number): P3 => { const t = (i / k) * Math.PI * 2; return [x + Math.cos(t) * r, y + Math.sin(t) * r * 0.62, z]; };
  if (e < 2) {
    st.cast([...Array.from({ length: 10 }, (_, i) => plot(18, 0, i, 10)), ...Array.from({ length: 6 }, (_, i) => plot(6, H, i, 6))]);
    st.at(y + 9, () => {
      const [T, F] = [y - H * K, y];
      const c = p.snow ? '#ccd4d8' : e ? '#87827a' : '#67713f';
      const q = g.createLinearGradient(x - 17, T, x + 17, F + 8);
      q.addColorStop(0, lit(c, 1.16)); q.addColorStop(0.42, lit(c, 0.9)); q.addColorStop(1, lit(c, 0.44));
      g.fillStyle = 'rgba(12,10,8,.24)'; g.beginPath(); g.ellipse(x + 0.6, F + 1.4, 19.5, 11.6, 0, 0, 7); g.fill();
      g.fillStyle = q; g.beginPath(); g.moveTo(x - 18, F); g.bezierCurveTo(x - 13, F - 4, x - 10, T + 1, x - 6.4, T); g.quadraticCurveTo(x, T - 2.4, x + 6.4, T); g.bezierCurveTo(x + 10, T + 1, x + 13, F - 4, x + 18, F); g.bezierCurveTo(x + 16, F + 13, x - 16, F + 13, x - 18, F); g.fill();
      const on = (t: number, k: number): P2 => { const r = 6.4 + 11.6 * k; return [x + Math.cos(t) * r, T + (F - T) * Math.pow(k, 1.15) + Math.sin(t) * r * 0.6]; };
      if (e) {
        // Field stones, thrown up by everybody who ever climbed here.
        for (let i = 0; i < 190; i++) { const k = Math.sqrt((i + 1) / 190); const t = st.rand() * Math.PI; const [a, b] = on(t, k); const r = 1.1 + st.rand() * 1.7; const w = 0.98 - Math.cos(t) * 0.36 + (st.rand() - 0.5) * 0.24; st.disc(a + 0.5, b + 0.7, r, 'rgba(10,8,8,.4)'); st.poly([[a - r, b + 0.3], [a - r * 0.4, b - r * 0.8], [a + r * 0.6, b - r * 0.6], [a + r, b + 0.3], [a, b + r * 0.7]], lit(['#8f8a7e', '#7a766d', '#9a9486', '#88806f'][i % 4], w)); if (i % 9 === 0) st.disc(a - r * 0.2, b - r * 0.2, 0.5, 'rgba(170,176,120,.5)'); }
      } else for (let i = 0; i < 150; i++) { const t = st.rand() * Math.PI; const [a, b] = on(t, Math.sqrt(st.rand())); st.line([a, b + 1], [a + (st.rand() - 0.5) * 1.6, b - 1.4 - st.rand()], p.snow ? '#a9a48e' : ['#7f8a4c', '#56632f', '#8f9258', '#4a5629'][i % 4], 0.5); }
      g.fillStyle = lit(p.snow ? '#aab2b4' : '#7a6a50', 0.92); g.beginPath(); g.ellipse(x, T + 0.4, 6, 3, 0, 0, 7); g.fill();
    });
    if (!e) for (let i = 0; i < 4; i++) st.block(x - 9 + i * 1.8, y + 13 - i * 2.6, 6, 2.6, 1.6, { a: -0.2, wall: 'stone', base: i * 2.4, sort: 8 });
  } else {
    const w = e > 2 ? 17 : 22;
    const a = 0.34;
    st.block(x, y, w + 4, w * 0.8 + 4, 3, { a, wall: 'stone', sort: -5 });
    st.block(x, y, w, w * 0.8, H, { a, wall: 'stone', top: p.snow ? SNOW : '#7d786e' });
    const R = Stage.frame(x, y, a);
    // A kerb round the top, blackened where the fire has dropped.
    st.at(y + w * 0.5 + 6, () => { const q = up([x, y, H]); const m = g.createRadialGradient(...q, 1, ...q, w * 0.5); m.addColorStop(0, 'rgba(16,12,10,.72)'); m.addColorStop(1, 'rgba(16,12,10,0)'); g.fillStyle = m; g.beginPath(); g.ellipse(q[0], q[1], w * 0.46, w * 0.34, a * 0.6, 0, 7); g.fill(); });
    if (e > 2) st.at(y + w * 0.5 + 5.9, () => { for (const [u, z] of [[-1, 15], [3, 7]]) { const [A, B] = [up(R(u, w * 0.4 + 0.2, z)), up(R(u, w * 0.4 + 0.2, z + 5))]; st.line(A, B, lit(WALL.ashlar, 1), 2.6); st.line(A, B, '#0e0b0a', 0.9); } });
    if (e > 2) for (const [u, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) { const f = R(u * (w / 2 - 1.5), q * (w * 0.4 - 1.2), 0); st.block(f[0], f[1], 3.2, 2.6, 3.6, { a, wall: 'stone', base: H, sort: y + w * 0.5 + (q > 0 ? 7.5 : 6.2) - f[1] }); }
  }
  // The basket itself: iron straps on a stout post, filled and ready, under a lid of turf against the rain.
  const z = H + (e < 2 ? 13 : 9);
  const D = y + 24;
  st.rod([x, y, H - 1], [x, y, z], 1.3, '#5d4a38', D - y);
  for (const k of [-1, 1]) st.rod([x + k * 4, y + 1, H], [x, y, H + (z - H) * 0.7], 0.8, '#6b5540', D - y - 1);
  st.at(D + 0.5, () => {
    const [X, Y] = [x, y - z * K];
    g.fillStyle = '#171412'; g.beginPath(); g.moveTo(X - 3.2, Y + 0.6); g.lineTo(X - 5.4, Y - 7); g.lineTo(X + 5.4, Y - 7); g.lineTo(X + 3.2, Y + 0.6); g.quadraticCurveTo(X, Y + 2, X - 3.2, Y + 0.6); g.fill();
    // Dry wood on end, with a pot of pitch in the heart of it.
    for (let i = 0; i < 13; i++) { const t = (i / 12) * 2 - 1; st.line([X + t * 2.8, Y], [X + t * 5.2 + (st.rand() - 0.5) * 1.4, Y - 8.4 - (1 - t * t) * 3 - st.rand() * 1.6], lit(['#8a6c48', '#6a5038', '#a08460'][i % 3], t < 0.2 ? 1 : 0.7), 1.1); }
    for (let i = 0; i < 6; i++) { const t = (i / 5) * 2 - 1; st.line([X + t * 3.2, Y + 1 - t * t * 0.6], [X + t * 5.5, Y - 7], '#26221f', 0.95); st.line([X + t * 3.2 - 0.25, Y + 0.8 - t * t * 0.6], [X + t * 5.5 - 0.25, Y - 7], t < 0.3 ? 'rgba(190,196,200,.5)' : 'rgba(120,124,128,.3)', 0.3); }
    for (const [k, r] of [[-0.2, 3.4], [-3.4, 4.4], [-6.8, 5.5]]) { g.strokeStyle = '#26221f'; g.lineWidth = 0.9; g.beginPath(); g.ellipse(X, Y + k, r, r * 0.32, 0, 0, Math.PI); g.stroke(); g.strokeStyle = 'rgba(190,196,200,.45)'; g.lineWidth = 0.3; g.beginPath(); g.ellipse(X, Y + k - 0.25, r, r * 0.32, 0, 1.6, Math.PI); g.stroke(); }
  });
  p.live.push({ t: 'beacon', x, y: y - (z + 5) * K, s: 1.25 });
  p.ladder([x - 7, y + (e < 2 ? 11 : 15), e < 2 ? 2 : 0], [x - 2, y + 3, z - 2], 3.4, D + 1 - y - 15);

  // His hut, where one of the two may sleep.
  const hut = { l: 17 + e, d: 12, h: 8 + e, r: 7, a: 0.12 + (v % 3) * 0.1, look: { leaf: 'ajar' as const }, door: 0.55, win: [] };
  p.house(-20, -8, { ...hut, wall: e ? 'stone' : 'wattle', roof: e > 1 ? 'slate' : e ? 'thatch' : 'turf', roofTint: e === 1 ? '#8c7853' : undefined, chim: e > 1 ? [[0.3, 5]] : [] }, 'work', 0.5);
  // Fuel enough to burn from dusk till somebody comes.
  billets(p, -25, 14, 13, 7 + e, 0.1);
  faggots(p, 30, 6, 4 + (e > 0 ? 1 : 0));
  if (e > 0) p.barrel(-8, 15, 0.85, { hollow: '#0f0c0b' });
  settle(p, -13, 7, 8, 0.12); stool(p, 26, 17, 'bowl');
  if (v % 2) tools(p, -32, 3, 2); else pails(p, -34, 6);
  p.work(16, 18, 'none'); p.work(-4, 20, 'carry');
  p.anchors.door = [-16, 9];
  p.tuft(-34, 20); p.tuft(34, 14); p.tuft(28, -12); p.tuft(4, 27); p.tuft(-8, -20);
}

// --------------------------------------------------------------------------------------------------------- the butts

/** Where each archer stands and which mark he shoots at, by level: from, then the middle of the mark and its height. */
export const LANES: readonly { from: P2; to: P3 }[] = [{ from: [32, 30], to: [-27, -9, 8] }, { from: [19, 37], to: [-38, 0, 8] }, { from: [43, 22], to: [-13, -19, 8] }, { from: [6, 42], to: [-46, 9, 7] }];
/** How many can shoot at once. */
export const lanesOf = (level: number): number => Math.min(4, level < 2 ? 2 : level < 3 ? 3 : 4);

export function butts(p: Pen, e: number, v: number): void {
  const { st } = p;
  // Grass trodden between the marks and the place they are shot from, and bare at both ends.
  p.yard(0, 8, 46, 27, '112,102,62', 0.34);
  p.yard(28, 29, 20, 11, '104,84,56', 0.6);
  const n = lanesOf(e + 1);
  for (let i = 0; i < n; i++) p.yard(LANES[i].to[0] + 6, LANES[i].to[1] + 7, 10, 5, '104,84,56', 0.5);
  LANES.slice(0, n).forEach(({ to: [x, y] }, i) => mound(p, x, y, 12.5 + (i % 2) + e * 0.4, 14 + e * 0.8, i));
  // The line nobody may cross: a peeled wand laid in the grass.
  st.at(-800, () => { st.line([4, 46], [48, 16], 'rgba(30,24,14,.4)', 1.3); st.line([4, 45.4], [48, 15.4], p.snow ? '#8d8470' : '#d6c7a0', 0.7); });
  // The bowyer: his bench under a roof, staves of yew and ash leaning to season, and a bow on the tiller.
  if (e === 0) p.bench(18, -14, 16, 6, 6, 0.1);
  else { p.shelter(22, -17, { l: 25 + e * 2, d: 14, r: 8, base: 13, a: 0.08, roof: (['turf', 'thatch', 'shingle', 'slate'] as const)[e] }); p.bench(21, -8, 15, 5, 6, 0.08); }
  const by = e ? -8 : -14;
  st.at(by + 5, () => { const [X, Y] = [20, by - 6.6]; st.line([X - 7, Y + 0.6], [X + 6, Y - 0.6], '#3e2e1f', 1.2); st.line([X - 7, Y + 0.1], [X + 6, Y - 1.1], '#c89c5c', 0.8); for (let i = 0; i < 7; i++) st.line([X - 5 + i * 1.7, Y + 1.6 + (i % 2) * 0.5], [X - 4.4 + i * 1.7, Y + 1.9], i % 2 ? '#d8bd8a' : '#b28d58', 0.6); for (let i = 0; i < 5; i++) { st.line([X + 1 + i * 0.4, Y + 2 + i * 0.35], [X + 7 + i * 0.3, Y + 1.2 + i * 0.35], '#d6bf90', 0.4); st.line([X + 6 + i * 0.3, Y + 1.3 + i * 0.35], [X + 7.2 + i * 0.3, Y + 1.15 + i * 0.35], '#efeadd', 0.8); } });
  st.at(by + 6.5, () => { for (let i = 0; i < 6 + e; i++) { const x = 31 + i * 1.5; const lean = 2.6 + (i % 3) * 0.6; st.line([x + 0.6, by + 5], [x - lean + 0.6, by - 17 + (i % 2)], 'rgba(20,12,6,.35)', 1.1); st.line([x, by + 5], [x - lean, by - 17 + (i % 2)], lit(['#b98a4e', '#a37a48', '#c9a468'][i % 3], 1), 0.85); st.line([x - 0.3, by + 5], [x - lean - 0.3, by - 17 + (i % 2)], 'rgba(246,224,178,.5)', 0.25); } });
  if (e > 0) { sawhorse(p, 41, -2); coil(p, 8, -7); } else p.block(31, -4, false);
  // Barrels of sheaves, points down in sand; and a rack for the bows on the days they are not wanted.
  for (const [x, y] of e > 1 ? [[42, 33], [16, 44]] : [[41, 34]]) { p.barrel(x, y, 0.72, { hollow: '#7d6a48' }); st.at(y + 5, () => { for (let i = 0; i < 9; i++) { const t = (i / 8) * 2 - 1; const q: P2 = [x + t * 1.9, y - 6.4 + (i % 3) * 0.6]; st.line(q, [q[0] + t * 1.2, q[1] - 4.8], '#c9b283', 0.35); st.line([q[0] + t * 0.8, q[1] - 3.2], [q[0] + t * 1.2, q[1] - 4.9], i % 3 ? '#eae5d8' : '#b9584a', 0.75); } }); }
  if (v % 2) stool(p, 12, 26, 'none');
  p.work(LANES[0].from[0], LANES[0].from[1], 'none'); p.work(LANES[1].from[0], LANES[1].from[1], 'none');
  p.anchors.door = [24, 38];
  p.tuft(-46, 20); p.tuft(-20, 14); p.tuft(4, 4); p.tuft(47, 6); p.tuft(-4, 40); p.tuft(-30, 32);
}

/** A bank of turves built up steep, with a disc of plaited straw pinned to its face, and arrows nobody has pulled yet. */
function mound(p: Pen, x: number, y: number, r: number, h: number, i: number): void {
  const { st } = p;
  const g = st.g;
  st.cast([[x - r, y + 3, 0], [x + r, y - 3, 0], [x + r * 0.5, y - 5, h], [x - r * 0.5, y - 3, h], [x - r * 1.1, y - 4, 0]]);
  st.at(y + 5, () => {
    const T = y - 4 - h * K;
    const c = p.snow ? '#cdd5d9' : '#65703c';
    g.fillStyle = 'rgba(12,10,6,.26)'; g.beginPath(); g.ellipse(x + 0.8, y + 2.6, r + 2.4, 5.6, -0.12, 0, 7); g.fill();
    // The back and the far shoulder, green; then the cut face, course on course.
    const q = g.createLinearGradient(x - r, T, x + r, y);
    q.addColorStop(0, lit(c, 1.2)); q.addColorStop(0.5, lit(c, 0.98)); q.addColorStop(1, lit(c, 0.52));
    g.fillStyle = q; g.beginPath(); g.moveTo(x - r - 2, y + 2); g.quadraticCurveTo(x - r, T + 3, x - r * 0.52, T); g.quadraticCurveTo(x, T - 2, x + r * 0.5, T + 0.6); g.quadraticCurveTo(x + r, T + 5, x + r + 2, y + 1); g.quadraticCurveTo(x, y + 6.4, x - r - 2, y + 2); g.fill();
    const face: P2[] = [[x - r * 0.84, y + 3], [x - r * 0.5, T + 2.6], [x + r * 0.52, T + 2.8], [x + r * 0.9, y + 2.4], [x, y + 4.6]];
    st.poly(face, lit(p.snow ? '#8f8a7a' : '#5f5236', 0.86));
    g.save(); st.poly(face); g.clip();
    for (let k = 0; k < 8; k++) for (let j = -4; j < 5; j++) { const [a, b] = [x + j * 5.4 + (k % 2) * 2.6, T + 2.6 + k * 2.5]; const z = st.rand(); g.fillStyle = lit(z < 0.5 ? '#6a5a3a' : z < 0.8 ? '#58502f' : '#74683f', 0.76 + st.rand() * 0.3 - j * 0.03); g.fillRect(a, b, 4.9, 2); g.fillStyle = z < 0.7 ? 'rgba(120,132,66,.7)' : 'rgba(84,98,46,.7)'; g.fillRect(a, b - 0.3, 4.9, 0.7); }
    g.restore();
    for (let k = 0; k < 26; k++) { const t = st.rand() * 2 - 1; const b = T + (1 - Math.sqrt(1 - t * t)) * 7; st.line([x + t * r * 0.9, b + 1.6], [x + t * r * 0.9 + (st.rand() - 0.4) * 1.4, b - 1 - st.rand() * 1.6], p.snow ? '#e8eef1' : k % 2 ? '#8b9654' : '#56632f', 0.55); }
    // The mark.
    const [X, Y] = [x + 0.6, y - h * K * 0.52];
    g.fillStyle = 'rgba(14,10,6,.45)'; g.beginPath(); g.ellipse(X + 1, Y + 0.8, 5.6, 5.8, 0, 0, 7); g.fill();
    for (let k = 0; k < 6; k++) { g.fillStyle = lit('#c09f62', 0.72 + (k % 2) * 0.26 + k * 0.03); g.beginPath(); g.ellipse(X - k * 0.06, Y - k * 0.06, 5.3 - k * 0.86, 5.5 - k * 0.88, 0, 0, 7); g.fill(); }
    for (let k = 0; k < 14; k++) { const t = k * 0.45; st.line([X + Math.cos(t) * 1.6, Y + Math.sin(t) * 1.7], [X + Math.cos(t + 0.16) * 5, Y + Math.sin(t + 0.16) * 5.2], 'rgba(74,50,20,.45)', 0.35); }
    st.disc(X, Y, 1.7, '#e2dccb'); st.disc(X, Y, 0.75, i % 2 ? '#2d2a28' : '#a5402f');
    // Arrows stand out toward whoever shot them.
    for (let k = 0; k < 3; k++) { const [a, b] = [X + (st.rand() - 0.5) * 8, Y + (st.rand() - 0.4) * 8]; st.line([a, b], [a + 4, b + 2.8], 'rgba(20,12,6,.4)', 0.6); st.line([a, b], [a + 4.2, b + 2.2], '#d6c194', 0.42); st.line([a + 3.1, b + 1.6], [a + 4.6, b + 2.4], '#f0ebdf', 0.95); }
  });
}
