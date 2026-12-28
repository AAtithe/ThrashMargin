/**
 * What an army sets down: tents about a tower, a ram under its own roof, ladders, and a banner planted where men are to
 * stand. Drawing only; where any of it goes is settled in host.ts.
 */
import { K, SNOW, Stage, lit, mix, up, type Ctx, type P2 } from './kit';
import { COAT } from './arms';
import { shone as L } from './kit';

/** Half the width of a tent's picture, and how far it reaches above and below where it stands. */
export const TENT_ROOM = [40, 34, 16] as const;
/** A soldier's tent of old canvas over a ridge pole, or a round one for whoever leads. */
export function drawTent(st: Stage, v: number, house: number, lordly: boolean): void {
  const g = st.g;
  const c = mix(['#c3b791', '#b5aa88', '#cbc09c', '#a99e80'][v % 4], '#8f8468', st.rand() * 0.3);
  const dye = COAT[house];
  st.patch(2, 3, 24, 9, st.season === 3 ? '150,150,146' : '92,80,50', 0.5);
  const cloth = (p: P2[], k: number) => { const y0 = Math.min(...p.map(q => q[1])); const y1 = Math.max(...p.map(q => q[1])); const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, lit(c, k * 1.08)); q.addColorStop(1, lit(c, k * 0.84)); st.poly(p, q); };
  const rope = (a: P2, b: P2) => { st.line(a, b, 'rgba(206,192,150,.75)', 0.45); st.line([b[0] - 0.4, b[1] - 1.6], [b[0] + 0.3, b[1] + 0.8], '#5b452f', 0.8); };
  if (lordly) {
    const [r, h, top] = [12.5, 11, 24];
    st.cast([...Array.from({ length: 10 }, (_, i): [number, number, number] => [Math.cos(i * 0.628) * r, Math.sin(i * 0.628) * r * 0.62, i % 2 ? 0 : h]), [0, 0, top]]);
    st.at(8, () => {
      for (const k of [-1, 1]) rope([k * r, -h * K], [k * (r + 7), 4]);
      // The wall hangs in folds from a hoop, a dyed strip between every two of plain.
      for (let i = 0; i < 12; i++) {
        const [a, b] = [Math.PI * (1 - i / 12), Math.PI * (1 - (i + 1) / 12)];
        const m = (a + b) / 2;
        const v0 = 0.95 - Math.cos(Math.PI - m) * 0.34;
        const col = i % 3 === 1 ? dye : c;
        const q = (t: number, z: number): P2 => [Math.cos(t) * r, Math.sin(t) * r * 0.62 - z * K];
        st.poly([q(a, h), q(b, h), q(b, 0), q(a, 0)], lit(col, v0 * (i % 2 ? 0.94 : 1.04)));
        st.poly([[0, -top * K], q(a, h), q(b, h)], lit(col, v0 * 1.16));
        st.poly([q(a, h + 0.6), q(b, h + 0.6), [q(m, h)[0], q(m, h - 3)[1]]], lit(i % 2 ? dye : c, v0 * 0.86));
      }
      st.poly([[-1, 7.7], [-0.2, -h * K + 7.6], [3.6, 7.5]], '#1b140e'); st.line([-0.2, -h * K + 7.6], [-3.4, 7.2], lit(c, 1.15), 0.9);
      if (st.season === 3) for (let i = 0; i < 5; i++) st.line([-2 - i * 1.6, -top * K + 3 + i * 1.7], [-1 - i * 1.2, -top * K + 4 + i * 2], SNOW, 1.4);
      st.disc(0, -top * K - 0.6, 1, '#c79a4e');
    });
    return;
  }
  const a = [0.5, -0.42, 0.9, 0.12][v % 4];
  const R = Stage.frame(0, 0, a);
  const [l, d, h] = [21, 14, 12.5];
  st.cast([R(-l / 2, -d / 2, 0), R(l / 2, -d / 2, 0), R(l / 2, d / 2, 0), R(-l / 2, d / 2, 0), R(-l / 2, 0, h), R(l / 2, 0, h)]);
  st.at(7, () => {
    const s = Math.sin(a) >= 0 ? 1 : -1;
    for (const k of [-1, 1]) rope(up(R((k * l) / 2, 0, h)), up(R(k * (l / 2 + 8), 1, 0)));
    const sag = (u: number, v0: number, z: number): P2 => { const p = up(R(u, v0, z)); return [p[0], p[1] + (1 - Math.abs(u) / (l / 2)) * 1.1]; };
    cloth([sag(-l / 2, 0, h), sag(0, 0, h), sag(l / 2, 0, h), up(R(l / 2, d / 2, 0)), up(R(-l / 2, d / 2, 0))], 1.02);
    for (let i = 1; i < 5; i++) { const u = -l / 2 + (l * i) / 5; st.line(sag(u, 0, h), up(R(u, d / 2, 0)), 'rgba(70,56,34,.3)', 0.4); }
    // Its open end, dark, with one flap tied back.
    const [p, q, t] = [up(R((s * l) / 2, d / 2, 0)), up(R((s * l) / 2, -d / 2, 0)), up(R((s * l) / 2, 0, h))];
    st.poly([p, t, q], lit(c, s > 0 ? 0.62 : 0.9)); st.poly([[(p[0] * 2 + q[0]) / 3, (p[1] * 2 + q[1]) / 3], t, [(p[0] + q[0] * 2) / 3, (p[1] + q[1] * 2) / 3]], '#1b140e');
    st.line(sag(-l / 2, 0, h), sag(0, 0, h), lit(st.season === 3 ? SNOW : c, 1.2), 1); st.line(sag(0, 0, h), sag(l / 2, 0, h), lit(st.season === 3 ? SNOW : c, 1.15), 1);
    const e = up(R((s * l) / 2, 0, h)); st.line(e, [e[0], e[1] - 4], '#6b543b', 0.8); st.poly([[e[0], e[1] - 4], [e[0] + 4.4, e[1] - 3], [e[0], e[1] - 1.8]], lit(dye, 1));
  });
}

/** Ladders lying ready in the grass, and hurdles to shoot from behind. */
export function drawGear(st: Stage, v: number): void {
  for (let i = 0; i < 2 + (v % 2); i++) { const y = i * 4.4; st.rod([-20, y - 2, 0.8], [17, y + 5, 0.8], 0.7, '#8d7556'); st.rod([-19, y + 1.4, 0.8], [18, y + 8.4, 0.8], 0.7, '#8d7556', 1); st.at(y + 9, () => { for (let k = 1; k < 9; k++) { const u = k / 9; st.line([-20 + 37 * u, y - 2.4 + 7 * u], [-19 + 37 * u, y + 1 + 7 * u], '#a78c68', 0.75); } }); }
  for (const x of [-26, 26]) { st.cast([[x - 6, -3, 0], [x + 6, -3, 0], [x + 6, -3, 12], [x - 6, -3, 12]]); st.at(-2, () => { for (let j = 0; j < 7; j++) for (let k = 0; k < 4; k++) st.line([x - 6 + k * 3, -3 - j * 1.5], [x - 3.2 + k * 3, -3 - j * 1.5 - 0.3], (j + k) % 2 ? '#94795a' : '#5b4731', 1.1); for (let k = 0; k < 5; k++) st.line([x - 6 + k * 3, -2], [x - 6 + k * 3, -14], '#4a3926', 0.9); st.line([x, -10], [x + 4, 0], '#6b543b', 1); }); }
}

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
/** A gun of the king's: a long barrel of iron hoops on a low carriage of two wheels, its trail on the ground behind. `face` in sixteenths of a turn. */
export function drawCannon(st: Stage, face: number): void {
  const a = (face / 16) * Math.PI * 2;
  const R = Stage.frame(0, 0, a);
  const at = (u: number, v: number, z: number): P2 => up(R(u, v, z));
  st.cast([R(-17, -4, 0), R(19, -2, 7), R(19, 2, 7), R(-17, 4, 0), R(2, -8, 10), R(2, 8, 10)]);
  const wheel = (v: number) => {
    // Seen from this height a wheel is an oval, flat or full by the way the gun lies.
    const rim = Array.from({ length: 18 }, (_, i): P2 => { const t = (i / 18) * Math.PI * 2; return at(2 + Math.cos(t) * 6, v, 6 + Math.sin(t) * 6); });
    st.g.lineWidth = 2; st.g.strokeStyle = '#2c2118'; st.g.beginPath(); rim.forEach((p, i) => (i ? st.g.lineTo(...p) : st.g.moveTo(...p))); st.g.closePath(); st.g.stroke();
    st.g.lineWidth = 0.9; st.g.strokeStyle = '#8a6f4e'; st.g.stroke();
    for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2 + 0.3; st.line(at(2, v, 6), at(2 + Math.cos(t) * 5.6, v, 6 + Math.sin(t) * 5.6), '#7a6043', 0.9); }
    st.disc(...at(2, v, 6), 1.5, '#4a3828');
  };
  const near = Math.cos(a) >= 0 ? 1 : -1;
  st.at(-3, () => wheel(-6.5 * near));
  st.at(0, () => {
    st.line(at(-17, 0, 1), at(6, 0, 7), '#3d2d1f', 4.4); st.line(at(-17, 0, 1.6), at(6, 0, 7.6), '#8b6b47', 2.4);
    st.line(at(-8, 0, 8.6), at(19, 0, 10), '#23272a', 5); st.line(at(-8, 0, 9.6), at(19, 0, 11), '#737d83', 2);
    for (const u of [-7, -1, 5, 11, 18]) { const [p, q] = [at(u, -2, 9.2 + u * 0.05), at(u, 2, 9.2 + u * 0.05)]; st.line([p[0], p[1] - 2], [q[0], q[1] + 0.8], '#343a3e', 1.5); st.line([p[0], p[1] - 2.2], [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 1.2], '#9aa5ab', 0.7); }
    st.disc(...at(19.6, 0, 10), 1.5, '#0c0e0f');
  });
  st.at(4, () => wheel(6.5 * near));
}
