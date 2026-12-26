/**
 * A building on fire, and what is left of it. The flames are laid over the standing building from its own roofs, so they
 * always run where the thatch is; the shell is drawn from the same plan, so the walls that are left are the walls it had.
 */
import { K, SNOW, Stage, lit, sun, up, within, type HouseShape, type P2, type P3, type Quad } from '../kit';
import { blaze } from '../fx';
import type { Part } from './pen';

const lot = (n: number): number => { const v = Math.sin(n * 91.7 + 2.3) * 43758.5453; return v - Math.floor(v); };
/** Which of its roofs burn: the ones that stand on their own walls. */
const homes = (parts: readonly Part[]): Part[] => parts.filter(q => !q.o.base).slice(0, 3);

/** Fire in the roofs. `k` is how far it has got, 0 a lick at the eaves, 1 the whole of it alight. */
export function drawBurning(g: CanvasRenderingContext2D, parts: readonly Part[], k: number, t: number, wind: number): void {
  if (k <= 0) return;
  homes(parts).forEach(({ x, y, o }, i) => {
    const q = Math.max(0, Math.min(1, k * 1.5 - i * 0.35));
    if (q <= 0) return;
    const { l, d, h = 19, a = 0 } = o;
    const R = Stage.frame(x, y, a);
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

const CHAR = '#2b2421';
/** The burnt shell: broken walls, posts and a few rafters black against the ash, and the ground scorched all about. */
export function drawShell(st: Stage, parts: readonly Part[], bare: { x: number; y: number }): void {
  const { rand } = st;
  const snow = st.season === 3;
  const all = homes(parts);
  const list: Part[] = all.length ? all : [{ x: 0, y: 0, o: { l: 26, d: 18, h: 9 } }];
  for (const { x, y, o } of list) {
    st.patch(x, y + 4, o.l * 0.5 + 24, o.d * 0.5 + 17, '34,28,22', 0.5);
    st.patch(x + 9, y + 7, o.l * 0.5 + 9, o.d * 0.5 + 8, '24,19,16', 0.5);
  }
  st.patch(bare.x, bare.y + 6, 26, 14, '40,32,24', 0.4);
  // What the wind took: soot and burnt straw, thinning toward the grass.
  for (let i = 0; i < 90; i++) { const t = rand() * 6.28; const e = 0.4 + Math.sqrt(rand()) * 0.8; const [X, Y] = [list[0].x + Math.cos(t) * (list[0].o.l * 0.5 + 16) * e, list[0].y + 5 + Math.sin(t) * (list[0].o.d * 0.5 + 13) * e]; if (i % 3) st.disc(X, Y, 0.4 + rand() * 0.9, 'rgba(14,11,10,.6)'); else st.line([X, Y], [X + rand() * 5 - 2.5, Y + rand() * 1.6 - 0.8], rand() < 0.5 ? '#1c1614' : '#6a625a', 0.8); }
  for (const { x, y, o } of list) shell(st, x, y, o, snow);
}

function shell(st: Stage, x: number, y: number, o: HouseShape, snow: boolean): void {
  const { rand } = st;
  const { l, d, a = 0, wall = 'daub' } = o;
  const h = Math.min(26, o.h ?? 19);
  const rise = o.r ?? d * 0.62;
  const R = Stage.frame(x, y, a);
  const [c, n] = [Math.cos(a), Math.sin(a)];
  const [l2, d2] = [l / 2, d / 2];
  const stone = wall === 'stone' || wall === 'lime' || wall === 'ashlar';
  const mat = stone ? 'stone' : 'daub';
  const g = st.g;
  const depth = y + Math.abs(n) * l2 * 0.5 + Math.abs(c) * d2 * 0.6;
  // A wall broken along its top: stone stands higher than clay, and every wall best at its corners.
  const jag = (len: number): number[] => { const m = Math.max(4, Math.round(len / 5)); let z = 0.75; return Array.from({ length: m + 1 }, (_, i) => { const u = Math.abs((i / m) * 2 - 1); z += (rand() - 0.5) * 0.42; z = Math.max(0.12, Math.min(1, z)); return h * (stone ? 0.3 : 0.16) + h * (stone ? 0.62 : 0.5) * z * (0.45 + 0.55 * u ** 1.5); }); };
  const side = (P: P2, Q: P2, nx: number, ny: number, inside: boolean) => {
    const len = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
    const top = jag(len);
    const at = (u: number, z: number): P2 => up(R(P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u, z));
    const q: Quad = [at(0, h), at(1, h), at(1, 0), at(0, 0)];
    if (Math.abs(q[0][0] - q[1][0]) < 2.5) return;
    const m = top.length - 1;
    const edge = top.map((z, i) => at(i / m, z));
    const v = inside ? 0.52 : sun(nx, ny, 0) * 0.82;
    // The thickness of it, seen from above.
    const thick = R(nx * 2.4, ny * 2.4, 0);
    const oy = thick[1] - y;
    st.poly([...edge, ...edge.slice().reverse().map(([p, r]): P2 => [p, r - Math.min(3, Math.abs(oy) + 1.6)])], lit(snow ? SNOW : stone ? '#6f6a61' : '#5c4d3c', snow ? 1 : 0.86));
    st.face(q, mat, v, len, h, { clip: [...edge, q[2], q[3]], eaves: h * 1.4, look: { worn: 0.9, tint: stone ? o.tint : '#8a7355' } });
    // Smoke has licked it black, most of all above and about the openings.
    g.save(); st.poly([...edge, q[2], q[3]]); g.clip();
    for (let i = 0; i < len / 3; i++) { const u = rand(); const p = at(u, h * (0.2 + rand() * 0.7)); const r = 3 + rand() * 6; const s = g.createRadialGradient(...p, 0, ...p, r); s.addColorStop(0, `rgba(18,13,11,${0.3 + rand() * 0.4})`); s.addColorStop(1, 'rgba(18,13,11,0)'); g.fillStyle = s; g.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); }
    const s = g.createLinearGradient(...at(0.5, h), ...at(0.5, 0)); s.addColorStop(0, 'rgba(16,11,9,.74)'); s.addColorStop(0.7, 'rgba(16,11,9,.2)'); s.addColorStop(1, 'rgba(16,11,9,.42)'); st.poly(q, s);
    if (!inside && len > 14) { const u = 0.44; const w = 7 / len; st.poly([at(u, 11), at(u + w, 11), at(u + w, 0), at(u, 0)], '#0d0908'); st.line(at(u - 0.02, 11.6), at(u + w + 0.02, 11.4), CHAR, 1.6); }
    g.restore();
  };
  st.cast([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0), R(-l2, -d2, h * 0.7), R(l2, -d2, h * 0.7), R(-l2, d2, h * 0.6), R(l2, d2, h * 0.6)]);
  st.at(depth, () => {
    const walls: [P2, P2, number, number][] = [[[-l2, d2], [l2, d2], -n, c], [[l2, -d2], [-l2, -d2], n, -c], [[l2, d2], [l2, -d2], c, n], [[-l2, -d2], [-l2, d2], -c, -n]];
    st.poly([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up), '#1a1412');
    walls.filter(w => w[3] < -0.02).forEach(w => side(w[0], w[1], -w[2], -w[3], true));
    // The floor: ash, and the roof that came down on it.
    for (let i = 0; i < (l * d) / 3; i++) { const [p, q] = up(R((rand() - 0.5) * l * 0.92, (rand() - 0.5) * d * 0.9, 0.6 + rand() * 3)); st.disc(p, q, 0.5 + rand() * 1.1, lit(snow ? '#a9b0b3' : ['#5b5550', '#3a3330', '#77706a', '#2a2421'][Math.floor(rand() * 4)], 0.7 + rand() * 0.4)); }
    const beam = (A: P3, B: P3, w: number) => { const [p, q] = [up(A), up(B)]; st.line([p[0] + 0.6, p[1] + 0.8], [q[0] + 0.6, q[1] + 0.8], 'rgba(6,4,4,.5)', w * 2); st.line(p, q, CHAR, w * 2); st.line([p[0] - w * 0.4, p[1] - w * 0.3], [q[0] - w * 0.4, q[1] - w * 0.3], 'rgba(150,140,132,.4)', w * 0.6); for (let i = 1; i < 5; i++) { const m = within([p, p, q, q], 0, i / 5); st.line([m[0] - w, m[1]], [m[0] + w, m[1] + 0.3], 'rgba(8,6,6,.7)', 0.4); } };
    for (let i = 0; i < 6; i++) { const u = (rand() - 0.5) * l * 0.7; const v = (rand() - 0.5) * d * 0.5; const t = rand() * 3; beam(R(u, v, 1), R(u + Math.cos(t) * l * 0.22, v + Math.sin(t) * d * 0.4, 2 + rand() * 5), 0.95); }
    // Posts that did not burn through, and a pair of rafters or two that still lean together.
    const bays = Math.max(2, Math.round(l / 13));
    for (let i = 0; i <= bays; i++) { const u = -l2 + (l * i) / bays; if (rand() < 0.8) beam(R(u, -d2, 0), R(u + rand() - 0.5, -d2, h * (0.55 + rand() * 0.5)), 1); }
    for (const u of [-l2 * 0.72, l2 * 0.2]) if (rand() < 0.85) { const z = h + rise * (0.7 + rand() * 0.2); beam(R(u, -d2, h * 0.9), R(u + 1, 0, z), 0.9); beam(R(u + 2, d2, h * 0.7), R(u + 1, 0, z), 0.9); }
    beam(R(-l2 * 0.8, -d2, h * 0.92), R(l2 * 0.35, -d2 + 1, h * 0.8), 0.95);
    walls.filter(w => w[3] > 0.02).forEach(w => side(w[0], w[1], w[2], w[3], false));
    for (let i = 0; i <= bays; i++) if (rand() < 0.45) { const u = -l2 + (l * i) / bays; beam(R(u, d2 + 0.6, 0), R(u + rand() * 2 - 1, d2 + 0.6, h * (0.35 + rand() * 0.6)), 1); }
  });
  // A chimney outlives the house it warmed.
  if (o.chim?.length) { const [u, tall] = o.chim[0]; const f = R(u * l, 0, 0); st.block(f[0], f[1], 7, 6, h + rise + tall * 0.7, { a, wall: 'stone', sort: depth - f[1] - 1, top: '#1a1412' }); st.at(depth + 0.5, () => { const p = up([f[0], f[1] + 3, 0]); const q = up([f[0], f[1] + 3, h + rise]); const s = g.createLinearGradient(...q, ...p); s.addColorStop(0, 'rgba(14,10,9,.7)'); s.addColorStop(1, 'rgba(14,10,9,.35)'); g.fillStyle = s; g.fillRect(p[0] - 3.4, q[1], 6.8, p[1] - q[1] - h * 0.5 * K); }); }
}
