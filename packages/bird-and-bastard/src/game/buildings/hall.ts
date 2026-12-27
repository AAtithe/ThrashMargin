/**
 * The hall and its yard, at each of its four levels: a timber hall behind pales; the same in stone; a tower beside it; a
 * castle in lime. The yard works for its living at all of them.
 */
import { K, SNOW, WALL, lit, up, type HouseShape, type P2 } from '../kit';
import type { Pen } from './pen';
import { billets, butt, cat, climber, faggots, fruit, hawk, herbs, hooks, kennel, midden, mounting, pails, settle, skeps, table, tools } from './yard';

export function hall(p: Pen, e: number, v: number): void {
  // Four seats, and no two alike: which end the lean-to is, the age of the thatch, and what lies about the yard.
  const flip = v % 2 === 1;
  const way = v % 4;
  const st = p.st;
  p.yard(0, 4, 80, 58, '112,92,66', 0.85);
  // The way in from the gate, worn hollow, and the ways from door to door.
  p.yard(6, 34, 17, 24, '94,76,52', 0.6);
  p.yard(-20, 16, 34, 9, '94,76,52', 0.4); p.yard(38, 24, 16, 9, '94,76,52', 0.4);
  const G: P2[] = [[-84, -44], [-40, -57], [50, -56], [86, -36], [89, 32], [54, 52], [21, 57]];
  const W: P2[] = [[-9, 57], [-56, 53], [-88, 30], [-84, -44]];
  if (e === 0) { p.pale(G.slice(0, 4), 16, true); p.pale(G.slice(3), 16); p.pale(W, 16); }
  else { p.wall(G, [0, 11, 13, 16][e]); p.wall(W, [0, 11, 13, 16][e]); }

  const wall = (['frame', 'stone', 'stone', 'lime'] as const)[e];
  const lordly = { pane: 'lead', brace: ([0, 2, 1, 3] as const)[way], shut: 0.08, worn: 0.05, leaf: 'ajar' } as const;
  const old = way === 1 || way === 2;
  const [hx, hy] = [-18 + (e > 1 ? 6 : 0), -12];
  const main: HouseShape = {
    l: 76, d: 32, h: [31, 32, 33, 35][e], r: 23, a: 0.03, wall: e === 0 && way === 2 ? 'daub' : wall, roof: e > 1 ? 'slate' : old ? 'old' : 'thatch', roofTint: e > 1 ? undefined : ['#ad8f55', '#857657', '#7a6e50', '#9d8450'][way],
    tint: e ? undefined : ['#cfc3a5', '#c9b68c', '#c2ad83', '#d6ceb8'][way], door: 0.6, win: [0.08, 0.22, 0.36, 0.8], glow: true, arch: e > 1, look: lordly, hip: e < 2 && flip ? [0.4, 0] : [0, 0],
    // The fire is in the middle of the floor until there are chimneys.
    chim: e < 1 ? [] : [[0.12, 9], [-0.36, 8]],
  };
  p.house(hx, hy, main, 'home', 1.3);
  if (e < 1) p.louvre(hx, hy, main, 0.12, 1.3, 'home', 1.7);
  p.glow(-32, -22, 15); p.glow(8, -20, 9);

  // The solar, where the family sleeps: over a jetty while it is timber.
  const short = way === 3;
  const wing: HouseShape = { l: 48 - (short ? 7 : 0), d: 29, h: 34 + e * 2 - (short ? 6 : 0), r: 21, a: 1.571, wall: e < 1 ? (way === 1 ? 'daub' : 'frame') : e < 3 ? 'stone' : 'lime', tint: main.tint, roof: e < 1 && way === 2 ? 'shingle' : 'slate', gdoor: 0.42, gwin: [0.13, 0.72], glow: true, look: { ...lordly, brace: ([3, 1, 2, 0] as const)[way] }, chim: [[-0.2, 9]] };
  p.house(44, -3, wing, 'home');
  p.glow(44, 8, 13);
  const front = -3 + wing.l / 2;
  if (e < 2) st.at(front + 6, () => {
    const at = (u: number, z: number, out = 0): P2 => up([44 + u, front + out, z]);
    const z = 17.4;
    st.poly([at(-14.5, z), at(14.5, z), at(14.5, z - 5), at(-14.5, z - 5)], 'rgba(10,7,6,.34)');
    for (let u = -13.4; u <= 13.6; u += 3) { st.poly([at(u - 0.7, z, 1.6), at(u + 0.7, z, 1.6), at(u + 0.7, z - 1.5, 1.6), at(u - 0.7, z - 1.5, 1.6)], lit('#7b6347', 0.9)); st.line(at(u - 0.7, z - 1.6, 1.6), at(u + 0.7, z - 1.6, 1.6), 'rgba(10,6,4,.6)', 0.5); }
    st.line(at(-15.4, z + 0.8, 2), at(15.4, z + 0.8, 2), '#4a3826', 2.4); st.line(at(-15.4, z + 1.7, 2), at(15.4, z + 1.7, 2), 'rgba(214,184,138,.55)', 0.5);
    // A little carving along it: a running vine.
    for (let i = 0; i < 14; i++) { const u = -13.6 + i * 2.1; st.g.strokeStyle = 'rgba(206,176,130,.5)'; st.g.lineWidth = 0.35; st.g.beginPath(); st.g.arc(...at(u, z + 0.8, 2), 0.8, i % 2 ? 0 : 3.14, i % 2 ? 3.14 : 6.28); st.g.stroke(); }
    for (const k of [-1, 1]) { st.line(at(k * 14, z - 6), at(k * 14.6, z - 0.4, 1.8), '#5b4631', 1.3); }
  });
  // Steps up to it, hollow in the middle.
  for (const [o, z] of [[3.4, 1.4], [1.4, 2.8]]) st.block(42.6, front + o, 10, 3, z, { wall: 'ashlar', sort: 1.5 - o * 0.2, top: p.snow ? SNOW : lit(WALL.ashlar, 0.98) });
  if (e > 1) p.house(14, 8, { l: 16, d: 13, h: 17, r: 9, a: 1.571, wall: 'stone', roof: 'slate', gdoor: 0.28, gwin: [], door: null, win: [], look: { leaf: 'ajar' } });
  else { // The great door under a hood of its own, with a flag before it that generations have worn
    const x = hx - 38 + 0.6 * 76 + 3.4; const y = hy + 17;
    st.at(y + 5, () => { const at = (u: number, z: number, o: number): P2 => up([x + u, y + o, z]); st.poly([at(-7.6, 18.6, 0), at(7.6, 18.6, 0), at(8.4, 15.6, 5), at(-8.4, 15.6, 5)], lit(e ? '#6a7376' : '#7b6850', 1.02)); for (let i = -7; i < 8; i += 2.4) st.line(at(i, 18.4, 0), at(i * 1.1, 15.6, 5), 'rgba(20,14,10,.4)', 0.5); st.line(at(-8.4, 15.4, 5), at(8.4, 15.4, 5), '#4a3826', 1.1); if (p.snow) st.poly([at(-7.6, 19, 0), at(7.6, 19, 0), at(8.2, 16.4, 4.4), at(-8.2, 16.4, 4.4)], SNOW); for (const k of [-1, 1]) st.line(at(k * 7.4, 9, 0.2), at(k * 7.8, 15.2, 4.6), '#5b4631', 1.1);
      const q = st.g.createLinearGradient(0, at(0, 15, 1)[1], 0, at(0, 8, 1)[1]); q.addColorStop(0, 'rgba(8,6,6,.5)'); q.addColorStop(1, 'rgba(8,6,6,0)'); st.poly([at(-7.4, 15, 0.4), at(7.4, 15, 0.4), at(7.4, 7, 0.4), at(-7.4, 7, 0.4)], q);
      // Antlers over it.
      for (const k of [-1, 1]) { st.g.strokeStyle = '#c3b18a'; st.g.lineWidth = 0.7; st.g.beginPath(); const [i, j] = at(0, 20.4, 0.3); st.g.moveTo(i, j); st.g.quadraticCurveTo(i + k * 4.4, j + 0.6, i + k * 4, j - 4.4); st.g.moveTo(i + k * 3.2, j - 0.2); st.g.lineTo(i + k * 5.4, j - 2.6); st.g.moveTo(i + k * 1.8, j + 0.2); st.g.lineTo(i + k * 2, j - 2.4); st.g.stroke(); }
    });
  }
  st.at(hy + 17, () => { const x = hx - 38 + 0.6 * 76 + 3.4; const g = st.g; g.fillStyle = 'rgba(20,14,8,.35)'; g.beginPath(); g.ellipse(x + 0.6, hy + 20.8, 8, 2.8, 0, 0, 7); g.fill(); g.fillStyle = lit(p.snow ? '#c3c8c8' : '#9c9382', 1); g.beginPath(); g.ellipse(x, hy + 20, 7.8, 2.6, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(60,50,38,.3)'; g.beginPath(); g.ellipse(x - 0.3, hy + 20.1, 3.6, 1.1, 0, 0, 7); g.fill(); });

  // The kitchen stands off by itself, for fear of fire.
  const kitchen: HouseShape = { l: 34 - (flip ? 6 : 0), d: 18, h: 16 + e, r: 11, a: flip ? -0.32 : 0.3, wall: e < 1 ? 'daub' : wall, tint: e < 1 ? '#a8926a' : undefined, roof: (['old', 'thatch', 'slate', 'slate'] as const)[e], roofTint: e < 1 ? '#7c7053' : undefined, look: { leaf: 'half', pane: 'bars', worn: 0.7 }, chim: e ? [[0.2, 6]] : [], crook: 0.4 };
  p.house(-58, 24, kitchen, e ? 'work' : null);
  if (e < 1) p.louvre(-58, 24, kitchen, 0.12, 0.45, 'home', 1.2);
  if (e > 0) p.house(66, 26, { l: 32, d: 17, h: 14 + e, r: 10, a: 1.35, wall, roof: (['old', 'thatch', 'slate', 'slate'] as const)[e], gdoor: 0.36, gwin: [], win: [0.3], look: { leaf: 'half' } });
  if (e > 1) p.tower(-58, -24, e > 2 ? 30 : 25, e > 2 ? 76 : 58, 0.03, { teeth: true, sort: 1, turret: e > 2, roof: e > 2 ? 9 : 0 });

  // The well: a barrel to wind the rope on, and a crank.
  const [X, Y] = [-24, 37];
  p.drum(X, Y, 6, 6.5, '#8b857a', '#9b9588', { hollow: '#0d1518' });
  for (const k of [-6.4, 6.4]) { st.rod([X + k, Y, 0], [X + k, Y, 18], 0.9, '#6c5640', 5); st.rod([X + k * 0.9, Y, 13], [X + k * 0.6, Y, 17], 0.5, '#6c5640', 5.2); }
  st.rod([X - 7.6, Y, 12], [X + 8, Y, 12], 1.4, '#826a4e', 5.6);
  st.at(Y + 7, () => { const [x, y] = [X, Y - 12 * K]; for (let i = 0; i < 7; i++) st.line([x - 2.6 + i * 0.8, y - 1.5], [x - 2.2 + i * 0.8, y + 1.4], i % 2 ? '#c4b48c' : '#9c8a62', 0.6); st.line([x + 0.4, y + 1.2], [x + 0.4, y + 5], '#b7a67c', 0.5); st.line([x + 8, y], [x + 8.2, y + 3], '#3f3a36', 0.8); st.line([x + 8.2, y + 3], [x + 10.4, y + 3], '#a58a66', 0.9); });
  p.drum(X + 0.4, Y, 1.8, 2.8, '#8b7050', '#8b7050', { base: 5, hollow: '#40555a', hoops: 2, sort: 5.4, waist: 1.1 });
  st.patch(X + 4, Y + 7, 8, 3.4, p.snow ? '150,158,162' : '58,46,32', 0.6);
  pails(p, X + 11, Y + 5);

  // The yard at work.
  mounting(p, 25, front + 3);
  if (e > 1) hawk(p, 1, 17); else hawk(p, 14, 17);
  table(p, -28, 15, 0.04);
  if (e < 2) settle(p, 10, 8.4, 13, 0.03);
  if (way % 2 === 0) billets(p, hx - 28, hy + 18.4, 16, 8, 0.03); else tools(p, hx - 34, hy + 18.6, 4);
  faggots(p, -78, 12, 5);
  if (flip) cat(p, e < 2 ? 12 : -12, e < 2 ? 9 : 11, e < 2 ? 4.4 : 0);
  hooks(p, (u, z) => [hx - 36 + u, hy + 17.4 - z * K], [2, 40, 66], 22, hy + 22);
  if (flip) climber(p, (u, z) => [44 + 11 + u, front + 0.4 - z * K], 19, front + 7, '#c79aa0');
  if (e < 2) butt(p, -74, -14); 
  midden(p, 78, -24, 6);
  kennel(p, 33, 43);
  if (way !== 2) { p.barrel(-43, 42); p.barrel(-36, 45); if (e) fruit(p, -29, 46); else p.sack(-48, 46); } else p.cart(-44, 43, '#a98f58');
  if (way !== 3) p.logs(-66, 42, 6, 18, 2, 0.35); else { p.rick(-66, 42, 6.4); p.sack(-50, 45); }
  if (e < 1) {
    // A rail for visitors' horses, and one that is waiting.
    if (way === 1) p.house(68, 24, { l: 24, d: 15, h: 11, r: 9, a: 1.35, wall: 'wattle', roof: 'old', gdoor: 0.36, gwin: [], win: [] });
    else { p.lean(80, 12, { l: 26, d: 10, h: 8, r: 6, a: 1.5, wall: 'board', roof: 'old', door: null, win: [] }); p.rail([[60, 16], [60, 34]], 9); p.trough(66, 40, 12, -0.4); p.live.push({ t: 'beast', kind: 'pony', x: 69, y: 29, dir: -1, seed: 8 + way, tack: true }); }
    p.rick(68, -14, 8);
  } else {
    p.live.push({ t: 'beast', kind: 'pony', x: 53, y: 37, dir: -1, seed: 8 + way, tack: true });
    p.rail([[41, 32], [57, 31]], 8.4);
    if (e < 2) p.rick(68, -14, 8); else { herbs(p, 24, 27, 7); herbs(p, 73, -4, 8); skeps(p, 74, -14, 2, true); }
  }

  gate(p, e);
  // Shut up against raiders: the leaves are swung to, and there is somebody on the leads.
  p.live.push({ t: 'leaves', x: 6, y: 61, w: e ? 7.4 : 9.4, h: e ? 15.4 : 20, only: true });
  if (e > 1) { const [w, h] = e > 2 ? [30, 76] : [25, 58]; p.live.push({ t: 'heads', at: [-0.3, 0, 0.31].map((u): P2 => up([-58 + u * w, -24 + w / 2 - 1, h + 1])), seed: 8 }); }
  const [bx, by, bz] = e > 2 ? [-45, -37, 103] : e > 1 ? [-58, -24, 62] : [72, -19, 0];
  const mast = e > 1 ? 24 : 62;
  st.rod([bx, by, bz], [bx, by, bz + mast], 1, '#a59676', e > 1 ? 40 : 50);
  if (e < 2) for (const k of [-1, 1]) st.rod([bx + k * 3, by + 1, 0], [bx, by, 8], 0.8, '#6f5a42', 50);
  p.live.push({ t: 'banner', x: bx + 0.6, y: by - (bz + mast) * K + 0.6, s: e > 1 ? 0.92 : 1 });
  // Well back from the near wall and the gatehouse, which are part of one picture and cannot stand before anybody.
  p.work(-32, 21, 'none'); p.work(-8, 15, 'carry'); p.work(35, 28, 'none');
  p.anchors.door = [6, 64];
  p.tuft(-76, 8); p.tuft(78, 4); p.tuft(-70, -30); p.tuft(26, -46); p.tuft(-84, 24); p.tuft(57, 48); p.tuft(-46, 50);
}

/** The gatehouse, over the near wall: two leaves of oak thrown back, ironed and studded. */
function gate(p: Pen, e: number): void {
  const { st } = p;
  st.patch(6, 62, 13, 5, p.snow ? '150,146,136' : '84,66,44', 0.6);
  if (e === 0) for (const k of [-1, 1]) st.block(6 + k * 14, 57, 8, 8, 27, { wall: 'board', sort: 1, top: p.snow ? SNOW : '#7a6248' });
  else {
    const H = [0, 26, 30, 36][e];
    for (const k of [-1, 1]) st.block(6 + k * 14.5, 56, 13, 13, H, { wall: e > 2 ? 'ashlar' : 'stone', sort: 1, top: p.snow ? SNOW : '#77736a' });
    st.block(6, 56, 17, 12, H - 17, { wall: 'stone', base: 17, sort: 3, top: p.snow ? SNOW : '#77736a' });
  }
  // The leaves stand open inward, foreshortened, in the shade of the arch.
  const w = e ? 7.6 : 9.6;
  st.at(61.4, () => {
    for (const k of [-1, 1]) {
      const at = (t: number, z: number): P2 => up([6 + k * (w - t * 3.2), 61 - t * 7, z]);
      const H = e ? 16.4 : 21;
      for (let i = 0; i < 4; i++) st.poly([at(i / 4, H), at((i + 0.94) / 4, H), at((i + 0.94) / 4, 0), at(i / 4, 0)], lit('#6a523a', (k < 0 ? 0.62 : 0.86) + i * 0.03));
      for (const z of [H * 0.2, H * 0.52, H * 0.84]) { st.line(at(0, z), at(0.94, z), '#26211e', 1); st.line(at(0, z + 0.4), at(0.94, z + 0.4), 'rgba(196,196,190,.3)', 0.3); for (const t of [0.15, 0.4, 0.65, 0.9]) st.disc(...at(t, z), 0.4, 'rgba(200,196,186,.6)'); }
    }
    // Ruts through a sill of flags.
    for (let i = 0; i < 5; i++) { const x = 6 - w + 0.6 + i * ((w * 2 - 1) / 5); const c = lit(p.snow ? '#b7bbb9' : '#8f8776', 0.86 + st.rand() * 0.2); st.poly([[x, 58.4], [x + (w * 2 - 2) / 5, 58.2], [x + (w * 2 - 2) / 5 + 0.2, 62], [x - 0.2, 62.2]], c); }
    for (const x of [1.6, 10.4]) st.line([x, 57], [x + 0.2, 64], 'rgba(36,26,16,.45)', 1.3);
  });
  if (e === 0) {
    p.house(6, 57, { l: 36, d: 14, h: 8.4, r: 9, base: 26, wall: 'board', roof: 'shingle', door: null, win: [0.18, 0.66], sort: 4, look: { pane: 'bars', shut: 0 } });
    st.at(66, () => { const z = 25.4; const at = (u: number, h: number): P2 => up([6 + u, 64.4, h]); st.line(at(-18, z), at(18, z), '#463423', 2.2); st.line(at(-18, z + 0.9), at(18, z + 0.9), 'rgba(214,184,138,.5)', 0.45); for (const k of [-1, 1]) { st.g.strokeStyle = '#5b4631'; st.g.lineWidth = 1.5; st.g.beginPath(); st.g.moveTo(...at(k * 10, 17)); st.g.quadraticCurveTo(...at(k * 9.4, 23), ...at(k * 4, 25)); st.g.stroke(); for (const u of [11, 14, 17]) st.disc(...at(k * u, z), 0.4, '#1b130d'); } });
  } else {
    const H = [0, 26, 30, 36][e];
    // An arch of dressed stone, and over it a slit and a niche.
    st.at(66.4, () => { const at = (u: number, h: number): P2 => up([6 + u, 62.6, h]); for (let i = 0; i < 9; i++) { const [a, b] = [Math.PI * (1 - i / 9), Math.PI * (1 - (i + 0.92) / 9)]; const q = (t: number, r: number): P2 => at(Math.cos(t) * r, 14.4 + Math.sin(t) * (r - 4.6)); st.poly([q(a, 8), q(b, 8), q(b, 10.6), q(a, 10.6)], lit(WALL.ashlar, 0.84 + ((i * 5) % 4) * 0.08)); } });
    if (e < 2) p.house(6, 56, { l: 40, d: 13, h: 1.5, r: 10, base: H, wall: 'stone', roof: 'slate', door: null, win: [], sort: 5 });
    else { for (let i = 0; i < 7; i++) st.block(-13 + i * 6.3, 62, 3.6, 3, 4.4, { wall: 'stone', base: H, sort: 6 }); for (let i = 0; i < 7; i++) st.block(-13 + i * 6.3, 50.6, 3.6, 3, 4.4, { wall: 'stone', base: H, sort: -1 }); }
    st.at(67, () => { for (const k of [-14.5, 14.5]) { const [x, y] = up([6 + k, 62.6, H * 0.55]); st.poly([[x - 1.4, y - 3.6], [x + 1.4, y - 3.6], [x + 1.4, y + 3.8], [x - 1.4, y + 3.8]], lit(WALL.ashlar, 0.9)); st.line([x, y - 2.6], [x, y + 3], '#120f0e', 1); st.line([x - 0.9, y - 0.4], [x + 0.9, y - 0.4], '#120f0e', 0.7); } });
    for (const k of [-15, 27]) p.glow(k, 40, 5);
  }
}
