/** Buildings on their way up: the plot staked, footings, frame, walls, rafters, roof. And the poles round an old one being raised. */
import { K, lit, mix, OAK, ROOF, sun, up, WALL, within, type HouseShape, type P2, type P3, type Quad } from '../kit';
import { Stage } from '../stage';
import { LOG } from './pen';

const part = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));

/** A stage that leaves out what has not been done yet, for the yard round a building site. */
export class SiteStage extends Stage {
  private seen = 0;
  gated = true;
  limit = 0;
  at(y: number, draw: () => void): void { if (!this.gated || this.seen++ < this.limit) super.at(y, draw); }
  cast(points: P3[]): void { if (!this.gated || this.seen < this.limit) super.cast(points); }
}

/** Poles in the ground, ledgers tied across, planks to stand on and a ladder: along the front, and round the end. */
export function scaffold(st: Stage, x: number, y: number, o: HouseShape, q = 1, r: () => number): void {
  const { l, d, h = 19, a = 0 } = o;
  const R = Stage.frame(x, y, a);
  const pole = '#8a7354';
  const top = h + (o.r ?? d * 0.62) * 0.55;
  const v = d / 2 + 6.5;
  const n = Math.max(2, Math.round(l / 17));
  // Walk along whichever long side faces us.
  const side = Math.cos(a) >= 0 ? 1 : -1;
  const spots = Array.from({ length: n + 1 }, (_, i) => -l / 2 - 2 + ((l + 4) * i) / n);
  spots.forEach((u, i) => {
    if ((i + 1) / (n + 1) > q + 0.01) return;
    const p = R(u, v * side, 0);
    const lean = (r() - 0.5) * 2.4;
    st.rod(p, [p[0] + lean, p[1], top + r() * 5], 0.95, pole, 5);
    for (const z of [h * 0.48, h * 0.92]) { const e = R(u, (d / 2) * side, z); st.rod([p[0], p[1], z], e, 0.6, pole, 4.4); }
  });
  if (q < 0.5) return;
  for (const [i, z] of [h * 0.48, h * 0.92].entries()) {
    if (i && q < 0.75) break;
    const [A, B] = [R(-l / 2 - 5, v * side, z), R(l / 2 + 5, v * side, z)];
    st.rod(A, B, 0.8, pole, 5.4);
    const [c, e] = i ? [-0.1, 0.46] : [-0.48, 0.2];
    for (const k of [0, 1]) { const f = (v - 1.6 - k * 2.2) * side; const [p, w] = [R(l * c, f, z + 1.2), R(l * e, f, z + 1.2)]; st.rod(p, w, 1.2, mix('#a68a63', '#8c7252', r()), 5.6 - k * 0.2); }
  }
  const [foot, head] = [R(l * 0.3, (v + 8) * side, 0), R(l * 0.22, (v - 1) * side, h * 0.98)];
  for (const k of [-2.2, 2.2]) st.rod([foot[0] + k, foot[1], 0], [head[0] + k, head[1], head[2]], 0.75, '#9a8160', 6);
  st.at(foot[1] + 6.1, () => { for (let i = 1; i < 10; i++) { const t = i / 10; const m = up([foot[0] + (head[0] - foot[0]) * t, foot[1] + (head[1] - foot[1]) * t, head[2] * t]); st.line([m[0] - 2.2, m[1]], [m[0] + 2.2, m[1]], '#b49a74', 0.8); } });
}

/** One house, as far as it has got. */
export function rising(st: Stage, x: number, y: number, o: HouseShape, p: number, r: () => number): void {
  const { l, d, h = 19, a = 0, wall = 'daub', roof = 'thatch' } = o;
  const rise = o.r ?? d * 0.62;
  const look = o.tint ? { ...o.look, tint: o.tint } : o.look;
  const R = Stage.frame(x, y, a);
  const c = Math.cos(a);
  const n = Math.sin(a);
  const [l2, d2] = [l / 2, d / 2];
  const depth = y + Math.abs(n) * l2 * 0.5 + Math.abs(c) * d2 * 0.6 + (o.sort ?? 0);
  const g = st.g;
  // The plot: turf off, pegs in, cords between them.
  st.poly([R(-l2 - 3, -d2 - 2.4, 0), R(l2 * 0.2, -d2 - 3.4, 0), R(l2 + 3, -d2 - 2, 0), R(l2 + 3.4, d2 + 3, 0), R(-l2 * 0.3, d2 + 3.8, 0), R(-l2 - 3.4, d2 + 2.6, 0)].map(up), st.season === 3 ? '#a9a598' : '#7d6749');
  st.poly([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up), st.season === 3 ? '#98938a' : '#6b563c');
  for (let i = 0; i < l; i++) { const q = up(R((r() - 0.5) * l, (r() - 0.5) * d, 0)); st.disc(q[0], q[1], 0.5 + r() * 0.8, r() < 0.5 ? 'rgba(40,28,18,.4)' : 'rgba(168,142,104,.4)'); }
  const corner: P2[] = [[-l2, -d2], [l2, -d2], [l2, d2], [-l2, d2]];
  if (p < 0.32) {
    const out = corner.map(([u, v]): P2 => [u + Math.sign(u) * 3.6, v + Math.sign(v) * 3.4]);
    out.forEach(([u, v]) => { const q = R(u, v, 0); st.rod(q, [q[0], q[1], 6.5], 0.8, '#a58a66', 1); });
    out.forEach((q, i) => { const e = out[(i + 1) % 4]; const [A, B] = [up(R(...q, 5)), up(R(...e, 5))]; st.at(Math.max(R(...q, 0)[1], R(...e, 0)[1]), () => st.line(A, B, 'rgba(214,200,164,.8)', 0.5)); });
  }
  // Footings: a course of field stone, laid round from one corner.
  const round = part(p, 0.08, 0.24);
  const long = 2 * (l + d);
  for (let s = 0; s < long * round; s += 3.4) {
    let k = s;
    let i = 0;
    for (; i < 4; i++) { const e = i % 2 ? d : l; if (k < e) break; k -= e; }
    const [q, e] = [corner[i % 4], corner[(i + 1) % 4]];
    const f = k / (i % 2 ? d : l);
    const [X, Y] = R(q[0] + (e[0] - q[0]) * f, q[1] + (e[1] - q[1]) * f, 0);
    st.box(X, Y, 3.6 + r(), 3, 2.6 + r() * 0.8, mix(WALL.stone, '#6f6a60', r()), -2);
  }
  // Loose earth out of the trench.
  if (p > 0.04 && p < 0.6) st.at(y - d2 - 6, () => { for (let i = 0; i < 30; i++) st.disc(x - l2 - 4 + r() * 11, y - d2 * 0.4 + r() * 6 - (i % 3), 1.4 + r(), lit('#6b543a', 0.65 + r() * 0.5)); });
  if (p < 0.2) return;
  const f = part(p, 0.2, 0.42);
  const bays = Math.max(2, Math.round(l / 11));
  const posts: P2[] = [];
  for (let i = 0; i <= bays; i++) for (const v of [-d2, d2]) posts.push([-l2 + (l * i) / bays, v]);
  posts.push([-l2, 0], [l2, 0]);
  const walls = part(p, 0.4, 0.66);
  const heavy = wall === 'stone' || wall === 'lime' || wall === 'ashlar';
  const plate = part(p, 0.36, 0.46);
  const rafters = part(p, 0.58, 0.8);
  const cover = part(p, 0.76, 1);
  const zR = h + rise;
  st.cast([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0), R(-l2, -d2, h * Math.max(f, walls)), R(l2, -d2, h * f), R(l2, d2, h * f), R(-l2, d2, h * f), ...(rafters > 0.5 ? [R(-l2, 0, zR), R(l2, 0, zR)] : [])].slice(0, f > 0.3 ? 99 : 4));
  st.at(depth, () => {
    const sides: [P2, P2, number, number, number][] = [[[l2, d2], [-l2, d2], -n, c, l], [[-l2, -d2], [l2, -d2], n, -c, l], [[l2, -d2], [l2, d2], c, n, d], [[-l2, d2], [-l2, -d2], -c, -n, d]];
    const wallAt = ([q, e, nx, ny, w]: (typeof sides)[number], inside: boolean) => {
      if (walls <= 0) return;
      const hi = heavy ? h * walls : h;
      const [A, B] = inside ? [q, e] : [e, q];
      const Q: Quad = [up(R(...A, hi)), up(R(...B, hi)), up(R(...B, 0)), up(R(...A, 0))];
      const v = inside ? 0.6 : sun(nx, ny, 0);
      if (heavy) st.face(Q, wall === 'lime' ? 'stone' : wall, v, w, hi, walls > 0.9 && !inside && w === l && Math.abs(Q[0][0] - Q[1][0]) > 12 ? { door: o.door, win: o.win, look } : { look });
      else st.face(Q, wall, v, w, hi, { clip: [Q[0], within(Q, walls, 0), within(Q, walls, 1), Q[3]], look });
    };
    const post = ([u, v]: P2, i: number) => { const k = part(f * posts.length, i, i + 1); if (k > 0) st.pole(up(R(u, v, 0)), up(R(u, v, h * k)), 1.25, OAK); };
    const far = ([u, v]: P2) => u * n + v * c < 0.1;
    sides.filter(s => s[3] < -0.02).forEach(s => wallAt(s, true));
    posts.forEach((q, i) => { if (far(q)) post(q, i); });
    const beam = (q: P3, e: P3, w: number) => st.pole(up(q), up(e), w, '#7b6347');
    if (plate > 0) { beam(R(-l2, -d2, h), R(-l2 + l * plate, -d2, h), 1.2); for (let i = 0; i <= bays * plate; i++) { const u = -l2 + (l * i) / bays; beam(R(u, -d2, h), R(u, d2, h), 0.95); } }
    sides.filter(s => s[3] > 0.02).forEach(s => wallAt(s, false));
    if (walls < 1) posts.forEach((q, i) => { if (!far(q)) post(q, i); });
    if (plate > 0) beam(R(-l2, d2, h), R(-l2 + l * plate, d2, h), 1.2);
    if (rafters <= 0) return;
    // The gable ends are walled up to the ridge once the rafters stand.
    if (rafters >= 1) for (const [q, e, nx, ny, w] of sides) if (w === d && ny > 0.02 && l !== d) {
      const [A, B] = [up(R(...q, zR)), up(R(...e, zR))];
      const [fA, fB] = [up(R(...q, 0)), up(R(...e, 0))];
      st.face([B, A, fA, fB], wall, sun(nx, ny, 0), w, zR, { clip: [up(R(...e, h)), up(R(q[0], 0, zR)), up(R(...q, h)), fA, fB], eaves: h, look, ...(Math.abs(A[0] - B[0]) > 12 ? { door: o.gdoor, win: o.gwin ?? [0.4] } : {}) });
    }
    // Rafters go up in pairs from one end; then the ridge, and laths across them.
    const m = Math.max(4, Math.round(l / 6));
    const e = d2 + 2.4;
    const zE = h - (2.4 * rise) / d2 * 0.8;
    const slopes = [-1, 1].sort((s, q) => s * c - q * c);
    for (const s of slopes) {
      const near = s * c > 0 || Math.abs(c) < 0.5;
      for (let i = 0; i <= m * rafters; i++) { const u = -l2 + (l * i) / m; beam(R(u, 0, zR), R(u, s * e, zE), 0.75); }
      if (rafters > 0.6) for (let k = 1; k < 6; k++) { const t = k / 6; const [q, w] = [up(R(-l2, s * e * t, zR + (zE - zR) * t)), up(R(-l2 + l * part(rafters, 0.6, 1), s * e * t, zR + (zE - zR) * t))]; st.line(q, w, near ? '#a08763' : '#6f5a42', 0.6); }
      if (cover > 0 && s * c * rise * K + d2 >= 0) {
        // Covered from the eaves up, one length at a time.
        const Q: Quad = [up(R(-l2 - 2.6, 0, zR)), up(R(l2 + 2.6, 0, zR)), up(R(l2 + 2.6, s * e, zE)), up(R(-l2 - 2.6, s * e, zE))];
                const v = sun(-n * rise * s, c * rise * s, d2);
        for (let k = 0; k < 4; k++) {
          const t = Math.max(0, Math.min(1, cover * 1.45 - k * 0.15));
          if (t <= 0.02) continue;
          const [u0, u1] = [k / 4, (k + 1) / 4 + 0.004];
          st.slope([within(Q, u0, 1 - t), within(Q, u1, 1 - t), within(Q, u1, 1), within(Q, u0, 1)], roof, v, Math.hypot(e, rise) * t, l / 4, 0, { tint: o.roofTint });
          if (t < 1) st.line(within(Q, u0, 1 - t), within(Q, u1, 1 - t), lit(ROOF[roof], v * 1.2), 1.2);
        }
      }
    }
    if (rafters > 0.4) beam(R(-l2 - 1, 0, zR), R(-l2 + (l + 1) * part(rafters, 0.4, 0.8), 0, zR), 1);
    if (g.globalAlpha !== 1) g.globalAlpha = 1;
  });
}

/** A heap of what has been brought, so far as the plot has room to show it. */
export function brought(st: Stage, x: number, y: number, stock: Partial<Record<string, number>>, r: () => number): void {
  const has = (k: string, most: number) => Math.min(most, Math.max(0, Math.round(stock[k] ?? 0)));
  for (let i = 0; i < has('boards', 6); i++) st.block(x - 12 + r(), y, 15, 6, 1.4, { a: 0.1 + r() * 0.06, wall: 'board', base: i * 2, sort: i * 0.4, top: lit('#b0946c', 0.9 + r() * 0.25) });
  for (let i = 0; i < has('timber', 5); i++) { const row = i < 3 ? 0 : 1; const Y = y + 9 + (i % 3) * 4 + row * 2; st.rod([x - 20, Y - 1.4, 2 + row * 3.4], [x - 1, Y + 1.8, 2 + row * 3.4], 2, mix(LOG, '#93795a', r()), row, '#c2a67a'); }
  for (let i = 0; i < has('stone', 9); i++) st.block(x + 7 + (i % 3) * 6.6 + r(), y + 3 + r(), 5.6, 4.6, 4, { a: r() * 0.2 - 0.1, wall: 'ashlar', base: Math.floor(i / 3) * 4, sort: Math.floor(i / 3) });
  for (let i = 0; i < has('slate', 6) * 2; i++) { const X = x + 8 + i * 1.5; st.at(y + 13, () => { st.poly([[X, y + 12], [X + 2, y + 6], [X + 3.8, y + 6.4], [X + 1.8, y + 12.6]], lit(ROOF.slate, 0.75 + (i % 3) * 0.16)); st.line([X + 2, y + 6], [X + 3.8, y + 6.4], 'rgba(214,224,228,.45)', 0.5); }); }
  for (let i = 0; i < has('iron', 4); i++) st.rod([x - 4 + i * 2, y + 17, 1], [x + 8 + i * 2, y + 15, 1], 0.8, '#5a5f63', 1);
}
