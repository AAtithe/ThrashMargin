/** A bridge from bank to bank: oak on piles at first, and later stone on arches. */
import { K, Stage, WALL, lit, mix, sun, type P2, type Quad } from '../kit';

/**
 * `ends` are points on the picture from one bank to the other; only the first and last matter. Everything goes through
 * the stage, for the caller to flush before anybody walks over it. `progress` is how far it has been carried across.
 */
export function drawBridge(st: Stage, ends: P2[], level: number, progress = 1): void {
  if (ends.length < 2) return;
  const g = st.g;
  const r = st.rand;
  const [p0, p1] = [ends[0], ends[ends.length - 1]];
  const L0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
  const [dx, dy] = [(p1[0] - p0[0]) / L0, (p1[1] - p0[1]) / L0];
  // Bank ends reach a little way in, so the deck does not stop at the water's edge.
  const a: P2 = [p0[0] - dx * 4, p0[1] - dy * 4];
  const L = L0 + 8;
  const stone = level > 1;
  const W = stone ? 9.5 : 8.6;
  const rise = Math.min(stone ? 15 : 11, L * 0.1 + 3);
  const lift = (u: number) => 1.5 + rise * Math.sin(Math.max(0, Math.min(1, u)) * Math.PI);
  const at = (u: number, k: number, z = 0): P2 => [a[0] + dx * L * u - dy * W * k, a[1] + dy * L * u + dx * W * k - (lift(u) + z) * K];
  const low = (u: number, k: number, z = -4): P2 => [a[0] + dx * L * u - dy * W * k, a[1] + dy * L * u + dx * W * k - z * K];
  const end = Math.max(0.02, Math.min(1, progress));
  const n = 14;
  for (let i = 0; i < n * end; i++) { const [u, v] = [i / n, (i + 1) / n]; const c = (t: number, k: number) => low(t, k, 0); st.cast([[...c(u, -1), lift(u)], [...c(u, 1), lift(u)], [...c(v, 1), lift(v)], [...c(v, -1), lift(v)]]); }
  const y = Math.min(a[1], a[1] + dy * L);
  // Each bank is made good with boulders where the bridge lands.
  for (const [q, s] of [[p0, -1], [p1, 1]] as [P2, number][]) for (let i = 0; i < 9; i++) {
    const k = (i % 2 ? 1 : -1) * (W + 0.5 + r() * 4);
    const o = s * (r() * 9 - 3);
    const [X, Y, R] = [q[0] + dx * o - dy * k, q[1] + dy * o + dx * k, 1.8 + r() * 2.2];
    const c = mix(WALL.stone, '#8f8a76', r());
    st.at(Y, () => { st.disc(X + R * 0.6, Y + R * 0.35, R, 'rgba(12,12,10,.4)'); g.fillStyle = lit(c, 0.56); g.beginPath(); g.ellipse(X, Y, R, R * 0.8, 0, 0, 7); g.fill(); g.fillStyle = st.season === 3 ? '#d9e1e5' : lit(c, 0.98); g.beginPath(); g.ellipse(X - R * 0.2, Y - R * 0.3, R * 0.74, R * 0.5, 0, 0, 7); g.fill(); });
  }
  // The side that faces us, if either does.
  const face = dx >= 0 ? 1 : -1;
  const seen = Math.abs(dx) > 0.12;
  st.at(y, () => {
    if (stone) {
      const arches = Math.max(1, Math.round(L / 40));
      const piers = Array.from({ length: arches - 1 }, (_, i) => (i + 1) / arches);
      // Cutwaters stand out on both sides and part the stream.
      for (const u of piers) for (const k of [-1, 1]) {
        const e = 4.6 / L;
        const tip = 1.75 * k;
        const [m, t, q] = [low(u - e, k), low(u, tip), low(u + e, k)];
        const top = (p: P2): P2 => [p[0], p[1] - 9 * K];
        g.fillStyle = 'rgba(8,18,22,.4)'; g.beginPath(); g.ellipse(t[0] + 1, t[1] + 1, 6, 3, 0, 0, 7); g.fill();
        st.poly([top(m), top(t), t, m], lit(WALL.stone, k * -dy > 0 ? 0.6 : 0.9)); st.poly([top(t), top(q), q, t], lit(WALL.stone, k * -dy > 0 ? 0.5 : 0.74)); st.poly([top(m), top(t), top(q)], lit(WALL.ashlar, 1));
      }
      if (seen) {
        const f = face;
        const Q: Quad = dx >= 0 ? [at(0, f, 6 + rise), at(1, f, 6 + rise), low(1, f), low(0, f)] : [at(1, f, 6 + rise), at(0, f, 6 + rise), low(0, f), low(1, f)];
        const spring = (i: number) => [(i + 0.12) / arches, (i + 0.88) / arches];
        const arc = (i: number, t: number): P2 => { const [s, e] = spring(i); const u = s + (e - s) * t; const top = Math.max(3, Math.min(lift(s) + 1, lift(e) + 1, lift((s + e) / 2) - 3.4)); return low(u, f, -4 + Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (top + 4)); };
        for (let i = 0; i < arches; i++) { g.beginPath(); for (let k = 0; k <= 16; k++) { const p = arc(i, k / 16); if (k) g.lineTo(...p); else g.moveTo(...p); } g.closePath(); const b = arc(i, 0.5); const w = g.createLinearGradient(0, b[1], 0, b[1] + 18); w.addColorStop(0, 'rgba(30,27,24,.96)'); w.addColorStop(0.45, 'rgba(18,24,28,.8)'); w.addColorStop(1, 'rgba(14,28,34,.45)'); g.fillStyle = w; g.fill(); }
        const edge: P2[] = [];
        for (let i = 0; i <= 20; i++) edge.push(at(i / 20, f, 0));
        edge.push(low(1, f));
        for (let i = arches - 1; i >= 0; i--) for (let k = 16; k >= 0; k--) edge.push(arc(i, k / 16));
        edge.push(low(0, f));
        st.face(Q, 'stone', sun(-dy * f, Math.abs(dx), 0), L, rise + 13, { clip: edge });
        for (let i = 0; i < arches; i++) for (let k = 0; k < 15; k++) { const [p, q] = [arc(i, k / 15), arc(i, (k + 0.86) / 15)]; const [m, e] = spring(i); const c = low((m + e) / 2, f, 0); const o = (z: P2): P2 => { const d = Math.hypot(z[0] - c[0], z[1] - c[1]) || 1; return [z[0] + ((z[0] - c[0]) / d) * 2.6, z[1] + ((z[1] - c[1]) / d) * 2.6]; }; st.poly([p, q, o(q), o(p)], lit(WALL.ashlar, 0.8 + r() * 0.24)); }
      }
      // The roadway: worn cobble, darker in the ruts.
      const deck = (k: number): P2[] => [...Array.from({ length: 21 }, (_, i) => at((i / 20) * end, k)), ...Array.from({ length: 21 }, (_, i) => at((1 - i / 20) * end, -k))];
      st.poly(deck(1), lit(WALL.stone, 0.5));
      st.poly(deck(0.86), '#857c6c');
      for (let i = 0, m = L * 5; i < m; i++) { const u = r() * end; const k = (r() - 0.5) * 1.6; const p = at(u, k); const rut = Math.abs(Math.abs(k) - 0.36) < 0.14 ? 0.82 : 1; g.fillStyle = lit(['#8f8675', '#7b7365', '#9d9484'][i % 3], (0.86 + r() * 0.24) * rut); g.beginPath(); g.ellipse(p[0], p[1], 1.3, 0.85, 0, 0, 7); g.fill(); }
      for (const k of [-face, face]) for (let s = 0; s < L * end; s += 4.5) {
        const u = s / L;
        const [p, q] = [at(u, k), at(u, k, 5.4)];
        const c = mix(WALL.stone, '#9b9484', r());
        g.fillStyle = lit(c, 0.52 + r() * 0.12); g.fillRect(q[0] - 2.5, q[1], 5, p[1] - q[1] + 1.4);
        const e = Math.min(end, (s + 4.2) / L);
        st.poly([at(u, k * 1.14, 5.6), at(e, k * 1.14, 5.6), at(e, k * 0.84, 5.6), at(u, k * 0.84, 5.6)], lit(st.season === 3 ? '#e4ebef' : c, 0.98 + r() * 0.12));
        st.line(at(u, k * 1.14, 5.6), at(u, k * 0.84, 5.6), 'rgba(24,20,16,.45)', 0.5);
        if (r() < 0.2) st.disc(...at(u, k, 5.8), 1.1, 'rgba(120,124,84,.5)');
      }
      return;
    }
    // Trestles of round oak, braced across, with weed at the water line.
    const bents = Math.max(2, Math.round(L / 25));
    for (let i = 1; i < bents; i++) {
      const u = i / bents;
      if (u > end + 0.08) break;
      for (const k of [-0.92, 0.92]) { const [t, b] = [at(u, k), low(u, k * 1.12, -7)]; st.pole(b, t, 1.9, '#66523d'); st.line([b[0], b[1]], [b[0] + (t[0] - b[0]) * 0.3, b[1] + (t[1] - b[1]) * 0.3], 'rgba(44,56,38,.7)', 3); g.strokeStyle = 'rgba(206,224,228,.4)'; g.lineWidth = 0.7; g.beginPath(); g.ellipse(b[0], b[1] + 0.4, 3.4, 1.5, 0, 0, 7); g.stroke(); }
      st.pole(at(u, -0.92, -1), low(u, 0.92, 1), 0.8, '#745e46'); st.pole(at(u, 0.92, -1), low(u, -0.92, 1), 0.8, '#745e46');
    }
    for (const k of [-0.7, 0.7]) for (let i = 0; i < 12 * end; i++) st.line([at(i / 12, k)[0], at(i / 12, k)[1] + 2], [at((i + 1) / 12, k)[0], at((i + 1) / 12, k)[1] + 2], '#3a2c1f', 2.6);
    if (seen) for (let i = 0; i < 16 * end; i++) { const [u, v] = [i / 16, (i + 1.05) / 16]; st.poly([at(u, face), at(v, face), at(v, face, -3.2), at(u, face, -3.2)], lit('#725b43', 0.66)); }
    // Planks: no two the same width, colour or length, and one or two newer than the rest.
    for (let s = 0; s < L * end;) {
      const w = 2.6 + r() * 1.6;
      const [u, v] = [s / L, (s + w - 0.45) / L];
      const j = 1 + (r() - 0.3) * 0.14;
      const q = r();
      const c = q < 0.08 ? '#b39870' : mix('#8f7553', q < 0.5 ? '#7c7264' : '#75593d', r() * 0.8);
      const tilt = (r() - 0.5) * 0.01;
      st.poly([at(u, -j), at(u + tilt, j), at(v + tilt, j), at(v, -j)], lit(st.season === 3 ? mix(c, '#e4ebef', 0.45) : c, 0.9 + r() * 0.2 + Math.cos(u * Math.PI) * dx * -0.08));
      st.line(at(v, -j), at(v + tilt, j), 'rgba(20,13,8,.55)', 0.5);
      for (const k of [-0.34, 0.34]) if (r() < 0.75) { const m = at((u + v) / 2, k); st.line(m, [m[0] + 0.7, m[1]], 'rgba(56,42,28,.28)', 1.8); }
      s += w;
    }
    for (const k of [-face, face]) {
      const m = Math.max(3, Math.round(L / 15));
      const tops: P2[] = [];
      for (let i = 0; i <= m; i++) { const u = i / m; if (u > end + 0.01) break; const t = at(u, k * 0.98, 9 + (r() - 0.5) * 1.4); st.pole(at(u, k * 0.98, -1.5), t, 1.15, '#6a553f'); tops.push([t[0], t[1] + 1.2]); }
      for (let i = 0; i < tops.length - 1; i++) { const [p, q] = [tops[i], tops[i + 1]]; st.pole([p[0], p[1] + 3.8], [q[0], q[1] + 3.8], 0.6, '#79634a'); st.pole(p, q, 0.95, i % 3 ? '#8d7455' : '#7f6b52'); if (st.season === 3) st.line([p[0], p[1] - 0.7], [q[0], q[1] - 0.7], '#e4ebef', 0.9); }
    }
  });
}
