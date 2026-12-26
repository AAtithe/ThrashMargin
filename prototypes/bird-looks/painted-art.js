/*
 * The art kit, brought over from the visual study (prototypes/dalegarth, dalegarth-design.md §15): weathered materials under one light, with a fine pen edge, all drawn by code. Everything stands on one oblique projection:
 * x runs right, y runs toward the viewer (foreshortened by FY), z runs up. Light comes from the left.
 * No images and no Math.random: each drawing has its own seeded stream, so a house looks the same
 * every time it is drawn.
 */
export const FY = 0.6, INK = '#2a2f2e';
const LIGHT = [-0.62, 0.42, 0.66];

export function stream(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map(v => Math.max(0, Math.min(255, Math.round(v)))).join(',')},${a})`;
export const tone = (h, k) => css(k < 1 ? mix([34, 42, 52], hex(h), k) : mix(hex(h), [255, 252, 238], k - 1));

/** Wall and roof finishes, oldest to newest. The dale's change over 140 years is mostly these. */
const WALL = { wattle: '#a08a66', timber: '#c2b08c', stone: '#94928a', lime: '#dcd8ca', dressed: '#aaa594' };
const ROOF = { turf: '#6d7344', thatch: '#94805a', board: '#776650', slate: '#5f6b6e' };

/** One drawing: collects faces, then paints them with wash, texture and ink. */
export class Sketch {
  constructor(g, seed = 1, season = 1) { this.g = g; this.r = stream(seed); this.season = season; }

  to(p, o) {
    const c = Math.cos(o.a), s = Math.sin(o.a);
    return this.spin([o.x + p[0] * c - p[1] * s, (o.y + p[0] * s + p[1] * c), p[2] + (o.z || 0)]);
  }
  /** A whole group of buildings turned together: `rot` turns everything drawn while it is set. */
  spin(p) { if (!this.rot) return p; const c = Math.cos(this.rot), s = Math.sin(this.rot); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; }
  group(rot, parts) { // each part is [x, y, draw]; the furthest is drawn first
    this.rot = rot; parts.map(p => [this.spin([p[0], p[1], 0])[1], p[2]]).sort((a, b) => a[0] - b[0]).forEach(p => p[1]()); this.rot = 0;
  }
  within(x, y, a, p) { return [x + p[0] * Math.cos(a) - p[1] * Math.sin(a), y + p[0] * Math.sin(a) + p[1] * Math.cos(a)]; }
  scr(p) { return [p[0], p[1] * FY - p[2]]; }

  /** A flat face. `mid` is the solid's centre, used to tell outside from inside. */
  face(pts, mid, colour, tex, two, over) {
    const [a, b, c] = pts;
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1; n = n.map(v => v / len);
    const ctr = [0, 1, 2].map(i => pts.reduce((t, p) => t + p[i], 0) / pts.length);
    if (n[0] * (ctr[0] - mid[0]) + n[1] * (ctr[1] - mid[1]) + n[2] * (ctr[2] - mid[2]) < 0) n = n.map(v => -v);
    if (!two && n[1] * 0.8 + n[2] * 0.6 <= 0.01) return false;
    const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const s = pts.map(p => this.scr(p)), g = this.g, soft = over ? over.map(p => this.scr(p)) : s;
    const x0 = Math.min(...s.map(p => p[0])), x1 = Math.max(...s.map(p => p[0]));
    const y0 = Math.min(...s.map(p => p[1])), y1 = Math.max(...s.map(p => p[1]));
    const wash = g.createLinearGradient(x0, y0, x1 + 1, y1 + 1), k = 0.5 + lit * 0.62;
    wash.addColorStop(0, tone(colour, k * 1.06)); wash.addColorStop(1, tone(colour, k * 0.93));
    g.beginPath(); s.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath();
    g.fillStyle = wash; g.fill();
    if (tex) { g.save(); g.clip(); this[tex](soft, k, colour); this.weather(x0, y0, x1, y1); g.restore(); }
    s.forEach((p, i) => this.ink(p, s[(i + 1) % s.length], 0.55, 0.42));
    return true;
  }
  /** A pen line: not quite straight, pressed harder in the middle. */
  ink(a, b, w = 0.7, alpha = 0.8) {
    const g = this.g, j = () => (this.r() - 0.5) * 0.7;
    g.strokeStyle = INK; g.globalAlpha = alpha; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(a[0], a[1]);
    g.quadraticCurveTo((a[0] + b[0]) / 2 + j(), (a[1] + b[1]) / 2 + j(), b[0], b[1]); g.stroke(); g.globalAlpha = 1;
  }
  on(s, u, v) { // a point on a four-sided face
    const a = [0, 1].map(i => s[0][i] + (s[1][i] - s[0][i]) * u), b = [0, 1].map(i => s[3][i] + (s[2][i] - s[3][i]) * u);
    return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v];
  }
  size(s) { return [Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]), Math.hypot(s[3 % s.length][0] - s[0][0], s[3 % s.length][1] - s[0][1])]; }
  /** A small patch laid on a face: one stone, one slate, one stain. */
  patch(s, u, v, w, h, colour, a = 1) {
    const g = this.g, q = [this.on(s, u, v), this.on(s, u + w, v), this.on(s, u + w, v + h), this.on(s, u, v + h)];
    g.fillStyle = colour; g.globalAlpha = a; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.fill(); g.globalAlpha = 1;
  }
  /** Rain, soot and lichen: soft blotches over any finished face. */
  weather(x0, y0, x1, y1) {
    const g = this.g, n = Math.min(60, (x1 - x0) * (y1 - y0) * 0.05);
    for (let i = 0; i < n; i++) { const r = 1 + this.r() * 3.4; g.fillStyle = this.r() < 0.55 ? '#2c3330' : '#fff4d8'; g.globalAlpha = 0.035 + this.r() * 0.045; g.beginPath(); g.ellipse(x0 + this.r() * (x1 - x0), y0 + this.r() * (y1 - y0), r, r * 0.8, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  }
  /** Walls sit in shade under the eaves and darken where they meet wet ground. */
  seat(s, eaves = 0.3) { for (let i = 0; i < 4; i++) { this.patch(s, 0, 0, 1, 0.07 + i * 0.045, '#1f2830', eaves * 0.34); this.patch(s, 0, 1 - 0.05 - i * 0.05, 1, 0.05 + i * 0.05, '#39402c', 0.075); } }
  thatchTex(s, k, c) {
    const [w, h] = this.size(s), g = this.g;
    for (let i = 0; i < w * h * 0.42; i++) {
      const u = this.r() * 1.04 - 0.02, v = this.r() * 1.02 - 0.05, a = this.on(s, u, v), b = this.on(s, u + (this.r() - 0.5) * 0.02, v + (2 + this.r() * 3) / h);
      g.strokeStyle = tone(c, k * (0.6 + this.r() * 0.72)); g.globalAlpha = 0.6; g.lineWidth = 0.4 + this.r() * 0.35; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < w * 0.16; i++) this.patch(s, this.r(), 0.45 + this.r() * 0.5, 3 / w, 2.2 / h, '#66713f', 0.16);
    this.patch(s, 0, 0, 1, 0.1, tone(c, k * 0.72), 0.7); this.patch(s, 0, 0.1, 1, 0.025, '#2a261c', 0.4); this.patch(s, 0, 0.93, 1, 0.07, '#231f16', 0.34);
  }
  snowTex(s, k) { const [w, h] = this.size(s); for (let i = 0; i < w * h * 0.03; i++) this.patch(s, this.r(), this.r(), 3 / w, 1.6 / h, '#aeb9c4', 0.13); for (let i = 0; i < w * 0.35; i++) this.patch(s, this.r(), 0.88 + this.r() * 0.1, 2 / w, 1.6 / h, tone('#6d6656', k), 0.5); }
  turfTex(s, k, c) { this.thatchTex(s, k, c); }
  boardTex(s, k, c) { const [w] = this.size(s); for (let u = 0; u < 1; u += 2.7 / w) this.patch(s, u, 0, 2.35 / w, 1, tone(c, k * (0.78 + this.r() * 0.4)), 0.85); }
  slateTex(s, k, c) {
    const [w, h] = this.size(s), rows = Math.max(4, Math.round(h / 2.1));
    this.patch(s, 0, 0, 1, 1, tone(c, k * 0.62));
    for (let i = 0; i < rows; i++) for (let u = -this.r() * 3 / w; u < 1;) { const q = (2 + this.r() * 1.9) / w, m = this.r(); this.patch(s, u, i / rows, q * 0.94, 0.86 / rows, tone(m < 0.07 ? '#77795f' : m < 0.16 ? '#6f6a72' : c, k * (0.82 + this.r() * 0.34))); u += q; }
    for (let i = 0; i < w * 0.07; i++) this.patch(s, this.r(), 0.3 + this.r() * 0.65, 2.4 / w, 1.5 / h, '#838a4e', 0.3);
    this.patch(s, 0, 0, 1, 0.06, tone('#8d8f88', k), 0.9);
  }
  stoneTex(s, k, c, seat = 1) {
    const [w, h] = this.size(s);
    this.patch(s, 0, 0, 1, 1, tone(c, k * 0.6));
    for (let v = 0; v < 1;) { const q = (1.5 + this.r() * 1.1) / h; for (let u = -this.r() * 3 / w; u < 1;) { const l = (1.7 + this.r() * 3) / w, m = this.r(); this.patch(s, u, v + 0.1 / h, l - 0.32 / w, q - 0.3 / h, tone(m < 0.12 ? '#8a7f70' : m < 0.2 ? '#77826f' : c, k * (0.8 + this.r() * 0.38))); u += l; } v += q; }
    if (seat) this.seat(s);
  }
  limeTex(s, k, c) {
    const [w, h] = this.size(s);
    for (let i = 0; i < w * h * 0.03; i++) this.patch(s, this.r(), this.r(), (1.6 + this.r() * 2.4) / w, 1.3 / h, tone('#b3ae9f', k * (0.88 + this.r() * 0.2)), 0.3);
    for (let i = 0; i < w * 0.3; i++) this.patch(s, this.r(), 0.76 + this.r() * 0.22, 2.4 / w, 1.4 / h, tone('#8d8f88', k), 0.6);
    this.seat(s);
  }
  timberTex(s, k) {
    const [w] = this.size(s), n = Math.max(2, Math.round(w / 8)); this.seat(s);
    for (let i = 0; i <= n; i++) this.patch(s, i / n - 0.8 / w, 0, 1.6 / w, 1, tone('#54422f', k * (0.9 + this.r() * 0.3)));
    this.patch(s, 0, 0.44, 1, 0.1, tone('#54422f', k)); this.patch(s, 0, 0.9, 1, 0.1, tone('#8d8f88', k * 0.8));
  }
  wattleTex(s, k, c) { const [w, h] = this.size(s); for (let v = 0; v < 1; v += 1.3 / h) for (let u = this.r() * 0.1; u < 1; u += 4 / w) this.patch(s, u, v, 3.4 / w, 0.8 / h, tone(c, k * (0.72 + this.r() * 0.45)), 0.7); this.seat(s); for (const u of [0, 0.5, 0.97]) this.patch(s, u, 0, 1.5 / w, 1, tone('#54422f', k)); }
  dressedTex(s, k, c) {
    const [w, h] = this.size(s), rows = Math.max(2, Math.round(h / 3));
    this.patch(s, 0, 0, 1, 1, tone(c, k * 0.72));
    for (let i = 0; i < rows; i++) for (let u = -(i % 2) * 2.2 / w; u < 1;) { const l = (3.6 + this.r() * 1.8) / w; this.patch(s, u, i / rows, l - 0.35 / w, 0.88 / rows, tone(c, k * (0.88 + this.r() * 0.24))); u += l; }
    this.seat(s, 0.2);
  }

  shadow(o, L, D, H) {
    const g = this.g, pts = [[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]].map(p => this.to([...p, 0], o));
    const far = pts.map(p => [p[0] + H * 0.85, p[1] - H * 0.1, 0]), all = [...pts, ...far].map(p => this.scr(p));
    const hull = []; all.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const dir of [all, all.slice().reverse()]) {
      const start = hull.length;
      for (const p of dir) {
        while (hull.length >= start + 2) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) <= 0) hull.pop(); else break; }
        hull.push(p);
      }
      hull.pop();
    }
    g.beginPath(); hull.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fillStyle = 'rgba(28,36,40,.27)'; g.fill();
    g.lineJoin = 'round'; for (const w of [0.8, 1.7, 2.6, 3.5, 4.4, 5.3]) { g.strokeStyle = 'rgba(28,36,40,.036)'; g.lineWidth = w; g.stroke(); } // a soft edge
  }

  /** A gabled building: the unit nearly everything is made of. */
  house({ x = 0, y = 0, z = 0, L = 40, D = 24, H = 13, R = 13, a = 0, wall = 'lime', roof = 'thatch', door = 0, win = 1, chimney = 0, shade = 1, over = 2.4, lights = null, end = null }) {
    const o = { x, y, z, a }, P = p => this.to(p, o), l = L / 2, d = D / 2, mid = P([0, 0, (H + R) / 2]);
    if (shade) this.shadow(o, L, D, H + R * 0.6);
    const tex = wall + 'Tex';
    const walls = [[[-l, d], [l, d]], [[l, -d], [-l, -d]], [[l, d], [l, -d]], [[-l, -d], [-l, d]]];
    walls.forEach(([p, q], i) => { // lights: windows on the long side; end: one in the gable
      const base = [P([...p, H]), P([...q, H]), P([...q, 0]), P([...p, 0])];
      const seen = this.face(base, mid, WALL[wall], tex);
      if (!seen) return;
      const s = base.map(v => this.scr(v));
      if (i === 0 && lights) { if (door !== null) this.hole(s, 0.5 + door, 5 / L, 0.42, 1); lights.forEach(v => this.window(s, ...v)); return; }
      if (i > 1) this.face([P([...p, H]), P([p[0], 0, H + R]), P([...q, H])], mid, WALL[wall], tex, 0, [P([...p, H + R]), P([...q, H + R]), P([...q, H - 0.1]), P([...p, H - 0.1])]);
      if (i === 3 && end) end.forEach(v => this.window(s, ...v));
      if (i < 2) {
        this.hole(s, 0.5 + door, 4.6 / L, 0.3, 1);
        for (let k = 0; k < win; k++) { this.hole(s, 0.2 - k * 0.0 + k * 0.6, 3 / L, 0.32, 0.6); }
      }
    });
    const e = l + over, f = d + over, drop = H - over * R / d;
    const roofs = [[[-e, 0, H + R], [e, 0, H + R], [e, f, drop], [-e, f, drop]], [[e, 0, H + R], [-e, 0, H + R], [-e, -f, drop], [e, -f, drop]]];
    const snow = this.season === 3;
    roofs.map(q => q.map(P)).sort((m, n) => (m[2][1] + m[3][1]) - (n[2][1] + n[3][1]))
      .forEach(q => this.face(q, mid, snow ? '#dfe4e6' : ROOF[roof], snow ? 'snowTex' : roof + 'Tex'));
    
    if (chimney) this.box({ x: this.within(x, y, a, [l * chimney, 0])[0], y: this.within(x, y, a, [l * chimney, 0])[1], z: z + H + R - 3, L: 5, D: 5, H: 9, a, wall: 'stone', shade: 0 });
    return P([l * (chimney || 0.3), 0, H + R + 7]);
  }
  /** A dressed window: pale surround, leaded dark, a mullion for each light, and a pointed head if arched. */
  window(s, u, w, v0, v1, n = 1, arch = 0) {
    const [L, H] = this.size(s), g = this.g, ex = 1.1 / L, ey = 1.1 / H, shape = (a, b, c, d) => { const p = [[a, d], [a, c + (arch ? (d - c) * 0.3 : 0)]]; if (arch) p.push([a + (b - a) * 0.2, c + (d - c) * 0.1], [(a + b) / 2, c], [b - (b - a) * 0.2, c + (d - c) * 0.1]); p.push([b, c + (arch ? (d - c) * 0.3 : 0)], [b, d]); g.beginPath(); p.forEach((q, i) => { const m = this.on(s, ...q); i ? g.lineTo(...m) : g.moveTo(...m); }); g.closePath(); };
    shape(u - w / 2 - ex, u + w / 2 + ex, v0 - ey * 1.3, v1 + ey); g.fillStyle = '#c4beab'; g.fill(); g.strokeStyle = 'rgba(30,30,28,.4)'; g.lineWidth = 0.35; g.stroke();
    shape(u - w / 2, u + w / 2, v0, v1); g.fillStyle = '#2b3338'; g.fill(); g.save(); g.clip(); this.patch(s, u - w / 2, v0, w * 0.5, (v1 - v0) * 0.6, '#7f97a3', 0.3);
    for (let i = 1; i < n; i++) this.patch(s, u - w / 2 + w * i / n - 0.35 / L, v0, 0.7 / L, v1 - v0, '#c4beab'); if (n > 1) this.patch(s, u - w / 2, v0 + (v1 - v0) * 0.52, w, 0.6 / H, '#c4beab'); g.restore();
  }
  /** Trodden or paved ground inside a wall. */
  court(pts, colour, paved) {
    const g = this.g, q = pts.map(p => this.scr(this.spin([...p, 0]))), xs = q.map(p => p[0]), ys = q.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    g.save(); g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fillStyle = colour; g.fill(); g.clip();
    for (let i = 0; i < w * h * 0.11; i++) { g.fillStyle = tone(colour, 0.72 + this.r() * 0.5); g.globalAlpha = 0.45; g.beginPath(); g.ellipse(x0 + this.r() * w, y0 + this.r() * h, paved ? 2.2 : 1.2 + this.r() * 3, paved ? 0.9 : 0.8, 0, 0, 7); g.fill(); } g.restore(); g.globalAlpha = 1;
  }
  /** A stretch of curtain wall with a coping, from p to q. */
  curtain(p, q, H, teeth) {
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]), L = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
    return [x, y, () => { this.box({ x, y, a, L: L + 3, D: 4.4, H }); if (teeth) for (let d = -L / 2 + 3; d < L / 2; d += 8) { const [X, Y] = this.within(x, y, a, [d, 0]); this.box({ x: X, y: Y, z: H, a, L: 4.4, D: 4.4, H: 3.4, shade: 0 }); } else this.box({ x, y, z: H, a, L: L + 3.6, D: 5.6, H: 1.3, wall: 'dressed', shade: 0 }); }];
  }
  hole(s, u, w, v0, v1) {
    const q = [this.on(s, u - w / 2, v0), this.on(s, u + w / 2, v0), this.on(s, u + w / 2, v1), this.on(s, u - w / 2, v1)], g = this.g;
    g.fillStyle = '#211f1d'; g.globalAlpha = 0.9; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.fill(); g.globalAlpha = 1;
  }
  box({ x = 0, y = 0, z = 0, L = 10, D = 10, H = 10, a = 0, wall = 'stone', shade = 1, top, slits = 0 }) {
    const o = { x, y, z, a }, P = p => this.to(p, o), l = L / 2, d = D / 2, mid = P([0, 0, H / 2]);
    if (shade) this.shadow(o, L, D, H);
    [[[-l, d], [l, d]], [[l, -d], [-l, -d]], [[l, d], [l, -d]], [[-l, -d], [-l, d]]].forEach(([p, q]) => {
      const b = [P([...p, H]), P([...q, H]), P([...q, 0]), P([...p, 0])];
      if (this.face(b, mid, WALL[wall], wall + 'Tex') && slits) for (let k = 0; k < slits; k++) this.hole(b.map(v => this.scr(v)), 0.5, 2 / L, 0.2 + k * 0.26, 0.31 + k * 0.26);
    });
    const c = top || (this.season === 3 ? '#e6eaec' : tone2(WALL[wall]));
    this.face([[-l, -d, H], [l, -d, H], [l, d, H], [-l, d, H]].map(P), mid, c);
  }
  /** A battlemented tower: string courses, windows, a corbelled top, and a stair turret if asked. */
  tower({ x = 0, y = 0, z = 0, W = 24, H = 46, a = 0, wall = 'stone', cap = 0, turret = 0, bell = 0 }) {
    const at = (p, k) => this.within(x, y, a, [p[0] * k, p[1] * k]);
    if (turret) { const [X, Y] = at([W / 2, -W / 2], 1); this.box({ x: X, y: Y, z, L: 9, D: 9, H: H + 13, a, wall }); this.house({ x: X, y: Y, z: z + H + 13, L: 8, D: 8, H: 1, R: 8, a, wall, roof: 'slate', shade: 0, win: 0, over: 1 }); }
    this.box({ x, y, z, L: W + 3, D: W + 3, H: 5, a, wall }); this.box({ x, y, z, L: W, D: W, H, a, wall });
    const o = { x, y, z, a }, l = W / 2, P = p => this.to(p, o);
    for (const [p, q] of [[[-l, l], [l, l]], [[-l, -l], [-l, l]], [[l, l], [l, -l]]]) {
      const f = [P([...p, H]), P([...q, H]), P([...q, 0]), P([...p, 0])];
      const wx = Math.cos(a) * (p[1] === q[1] ? 0 : Math.sign(p[0])) - Math.sin(a) * (p[1] === q[1] ? 1 : 0), wy = Math.sin(a) * (p[1] === q[1] ? 0 : Math.sign(p[0])) + Math.cos(a) * (p[1] === q[1] ? 1 : 0);
      if (this.spin([wx, wy, 0])[1] <= 0.05) continue; const v = f.map(k => this.scr(k)), u = 1 / W;
      if (bell) { this.window(v, 0.5, 7 * u, 0.1, 0.27, 2, 1); this.window(v, 0.5, 3 * u, 0.5, 0.6); } else { this.window(v, 0.5, 5 * u, 0.16, 0.29, 2); this.window(v, 0.42, 2.4 * u, 0.44, 0.54); this.window(v, 0.58, 1.4 * u, 0.7, 0.79); }
    }
    for (const h of bell ? [0.36, 0.66] : [0.36]) this.band(x, y, z + H * (1 - h), W + 1, a);
    this.box({ x, y, z: z + H - 1, L: W + 3, D: W + 3, H: 3, a, wall: 'dressed', shade: 0 });
    const T = W + 3, m = T / 7, teeth = [];
    for (let i = 0; i < 4; i++) { const t = -T / 2 + m / 2 + i * 2 * m; for (const e of [-1, 1]) { teeth.push([t, e * (T / 2 - m / 2)]); if (i && i < 3) teeth.push([e * (T / 2 - m / 2), t]); } }
    const deep = p => this.spin([...this.within(x, y, a, p), 0])[1] - this.spin([x, y, 0])[1], put = p => { const [X, Y] = this.within(x, y, a, p); this.box({ x: X, y: Y, z: z + H + 2, L: m, D: m, H: 5, a, wall, shade: 0 }); };
    teeth.sort((p, q) => deep(p) - deep(q)); teeth.filter(p => deep(p) < 0).forEach(put);
    if (cap) this.house({ x, y, z: z + H + 2, L: W * 0.76, D: W * 0.7, H: 3, R: 10, a, wall, roof: 'slate', shade: 0, win: 0, over: 1 });
    teeth.filter(p => deep(p) >= 0).forEach(put);
  }
  band(x, y, z, W, a) { // a string course, only its two near edges
    const o = { x, y, z, a }, l = W / 2, c = [[-l, -l], [-l, l], [l, l], [l, -l]].map(p => this.scr(this.to([...p, 0], o))).sort((p, q) => q[1] - p[1]).slice(0, 3).sort((p, q) => p[0] - q[0]);
    const g = this.g; for (const [d, col, w] of [[0.9, 'rgba(24,28,30,.45)', 0.9], [0, '#b8b2a0', 1.2]]) { g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); c.forEach((p, i) => (i ? g.lineTo(p[0], p[1] + d) : g.moveTo(p[0], p[1] + d))); g.stroke(); }
  }
  /** A dry stone wall along points on the ground. */
  wall(pts, h = 5, close = false) {
    const n = pts.length - (close ? 0 : 1), seg = [];
    for (let i = 0; i < n; i++) seg.push([pts[i], pts[(i + 1) % pts.length]]);
    seg.sort((a, b) => a[0][1] + a[1][1] - b[0][1] - b[1][1]);
    for (const [p, q] of seg) {
      if (Math.abs(p[0] - q[0]) < 3) { this.box({ x: p[0], y: (p[1] + q[1]) / 2, L: 4.5, D: Math.abs(p[1] - q[1]), H: h, top: this.season === 3 ? '#dfe4e6' : '#85857c' }); continue; } // seen end on, it still has a thickness
      const s = [[...p, h], [...q, h], [...q, 0], [...p, 0]];
      this.face(s, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 9, 0], '#8d9088', 'stoneTex', 1);
      if (this.season === 3) this.ink(this.scr([...p, h + 0.6]), this.scr([...q, h + 0.6]), 0.01, 0);
    }
  }
  blob(x, y, rx, ry, colour, k = 1) {
    const g = this.g, w = g.createRadialGradient(x - rx * 0.4, y - ry * 0.45, rx * 0.1, x, y, rx * 1.05);
    w.addColorStop(0, tone(colour, 1.16 * k)); w.addColorStop(0.55, tone(colour, 0.95 * k)); w.addColorStop(1, tone(colour, 0.66 * k));
    g.fillStyle = w; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
  }
  cone(x, y, w, h, colour) { // a furnace or a charcoal clamp
    const g = this.g; g.fillStyle = 'rgba(38,48,66,.24)'; g.beginPath(); g.ellipse(x + h * 0.4, y * FY, w * 0.8, w * 0.3, 0, 0, 7); g.fill();
    const wash = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); wash.addColorStop(0, tone(colour, 1.1)); wash.addColorStop(1, tone(colour, 0.55));
    g.fillStyle = wash; g.beginPath(); g.moveTo(x - w / 2, y * FY); g.quadraticCurveTo(x - w * 0.42, y * FY - h * 0.8, x - w * 0.16, y * FY - h);
    g.lineTo(x + w * 0.16, y * FY - h); g.quadraticCurveTo(x + w * 0.42, y * FY - h * 0.8, x + w / 2, y * FY); g.quadraticCurveTo(x, y * FY + w * 0.2, x - w / 2, y * FY); g.fill();
    g.strokeStyle = INK; g.globalAlpha = 0.75; g.lineWidth = 0.7; g.stroke(); g.globalAlpha = 1;
  }
}
const tone2 = h => '#' + mix(hex(h), [80, 88, 92], 0.25).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/*
 * The buildings. `e` is the date step (0: 1345, 1: 1388, 2: 1437, 3: 1485). Each keeps its plan and
 * changes its fabric, so a player finds the same mill at the same beck 140 years on.
 */
const fabric = (e, v = 0) => [['wattle', 'thatch'], [v % 3 ? 'timber' : 'stone', 'thatch'], [v % 2 ? 'lime' : 'stone', v % 3 ? 'thatch' : 'slate'], [v % 3 ? 'lime' : 'stone', v % 5 ? 'slate' : 'thatch']][e];
export const BUILD = {
  cottage(s, e, v = 0) {
    const [wall, roof] = fabric(e, v), a = [-0.42, 0.3, -0.18, 0.5, 1.2, 0.16, -0.55, 1.95][v % 8];
    s.house({ L: 27 + e * 2 + (v % 4) * 2, D: 17, H: 10 + e * 1.5, R: 9 + e * 0.4, a, wall, roof, chimney: e > 1 ? (v % 2 ? 0.8 : -0.8) : 0 });
    if (e === 3 && v % 4 === 0) s.house({ x: 20, y: 6, L: 13, D: 11, H: 6, R: 6, a, wall: 'stone', roof: 'slate', win: 0 });
  },
  farm(s, e) {
    const [wall, roof] = fabric(e, 1);
    s.house({ x: -4, y: -16, L: 50, D: 20, H: 12 + e, R: 11, a: -0.16, wall, roof, chimney: e > 1 ? -0.75 : 0 });
    s.house({ x: 27, y: 12, L: 32, D: 19, H: 12 + e, R: 11, a: 1.35, wall: e > 1 ? 'stone' : 'timber', roof: e > 2 ? 'slate' : 'thatch', win: 0 });
    for (const [x, y] of [[-26, 14], [-13, 20]]) { s.cone(x, y, 13, 13, '#a8945a'); }
  },
  mill(s, e) {
    const [wall, roof] = [['timber', 'thatch'], ['stone', 'thatch'], ['stone', 'slate'], ['lime', 'slate']][e];
    s.house({ L: 34 + e * 3, D: 21, H: 16 + e * 2, R: 11, a: -0.2, wall, roof, door: 0.12, chimney: 0 });
    if (e > 1) s.house({ x: 27, y: -6, L: 18, D: 16, H: 12, R: 8, a: -0.2, wall: 'stone', roof: 'slate', win: 0 });
  },
  fulling(s, e) {
    s.house({ x: 0, y: -10, L: 42, D: 20, H: 14, R: 11, wall: e > 2 ? 'lime' : 'stone', roof: 'slate', chimney: 0.7 });
    for (const y of [12, 24, 36]) { // tenter frames: the finished cloth stretched to dry
      const q = [[-26, y, 9], [24, y, 9], [24, y, 2], [-26, y, 2]]; s.face(q, [0, y - 9, 0], ['#8a4a3c', '#48667a', '#79804f'][(y / 12 - 1) % 3], null, 1);
      for (let x = -26; x < 26; x += 12.5) s.ink(s.scr([x, y, 11]), s.scr([x, y, 0]), 0.9, 0.8);
    }
  },
  church(s, e) { // chapel, then nave and chancel, then a tower, then an aisle and clerestory
    const g = s.g, L = [30, 46, 54, 58][e], w = 'dressed', parts = [], yard = e > 1 ? [54 + e * 5, 41] : [46, 34], R = -0.34;
    s.rot = R; s.court([[-yard[0], -yard[1]], [yard[0], -yard[1]], [yard[0], yard[1]], [-yard[0], yard[1]]], s.season === 3 ? '#c5c9c2' : '#74824c'); s.rot = 0;
    const house = (x, y, o) => parts.push([x, y, () => s.house({ x, y, wall: w, roof: 'slate', win: 0, ...o })]);
    if (!e) {
      house(0, 0, { L, D: 18, H: 11, R: 13, wall: 'stone', roof: 'thatch', door: -0.24, lights: [[0.62, 0.1, 0.24, 0.72, 1, 1], [0.84, 0.1, 0.24, 0.72, 1, 1]], end: [[0.5, 0.2, 0.05, 0.6, 1, 1]] });
      parts.push([-L / 2 + 0.1, 0, () => { s.box({ x: -L / 2 + 2, z: 21, L: 4, D: 7, H: 7, wall: 'stone', shade: 0 }); const p = s.spin([-L / 2 + 2, 0, 0]); cross(s, p[0], p[1], 28); }]);
    } else {
      house(L / 2 + 11, -1, { L: 25, D: 17, H: 15, R: 11, door: null, lights: [[0.3, 0.13, 0.2, 0.7, 1, 1], [0.7, 0.13, 0.2, 0.7, 1, 1]] });
      const H = [0, 19, 22, 27][e]; house(0, 0, { L, D: 23, H, R: 13, door: null, lights: e === 3 ? [0.14, 0.32, 0.5, 0.68, 0.86].map(u => [u, 0.07, 0.08, 0.26, 2]) : [0.4, 0.62, 0.84].map(u => [u, 0.09, 0.18, 0.66, 2, 1]), end: e === 1 ? [[0.5, 0.36, 0.0, 0.6, 3, 1]] : null });
      if (e === 1) parts.push([-L / 2, 0.5, () => { s.box({ x: -L / 2 + 2, z: 30, L: 4.6, D: 9, H: 8, wall: w, shade: 0 }); s.house({ x: -L / 2 + 2, z: 38, L: 5, D: 9, H: 0.4, R: 5, wall: w, roof: 'slate', shade: 0, win: 0, over: 0.8 }); }]);
      if (e === 3) { house(3, 17, { L: L - 6, D: 13, H: 14, R: 7, door: null, lights: [0.36, 0.6, 0.84].map(u => [u, 0.11, 0.2, 0.74, 3, 1]), end: [[0.5, 0.3, 0.2, 0.66, 2, 1]] }); for (const u of [0.24, 0.48, 0.72, 0.98]) parts.push([3 + (u - 0.5) * (L - 6), 25, () => s.box({ x: 3 + (u - 0.5) * (L - 6), y: 25, L: 2.6, D: 4, H: 11, wall: w, shade: 0 })]); }
      else for (const u of [0.28, 0.51, 0.73, 0.98]) parts.push([(u - 0.5) * L, 13.4, () => s.box({ x: (u - 0.5) * L, y: 13.4, L: 2.6, D: 4, H: H - 5, wall: w, shade: 0 })]);
      const py = e === 3 ? 27 : 17, px = -L / 2 + 10; house(px, py, { L: 13, D: 11, H: 9, R: 8, a: 1.571, door: null, lights: [] }); // the porch, its gable to the yard
      parts.push([px, py + 9, () => { const q = [[px - 3, py + 6.8, 8.6], [px + 3, py + 6.8, 8.6], [px + 3, py + 6.8, 0], [px - 3, py + 6.8, 0]].map(p => s.scr(s.spin(p))); g.fillStyle = '#23211f'; g.beginPath(); g.moveTo(...q[3]); g.lineTo(q[0][0], q[0][1] + 3); g.quadraticCurveTo((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2 - 3, q[1][0], q[1][1] + 3); g.lineTo(...q[2]); g.fill(); }]);
      if (e > 1) parts.push([-L / 2 - 10, 1, () => { s.tower({ x: -L / 2 - 10, y: 1, W: 21, H: 46 + e * 5, wall: w, bell: 1, cap: e === 3 }); const p = s.scr(s.spin([-L / 2 - 10, 1, 63 + e * 5 + (e === 3 ? -3 : -8)])); if (e === 3) { s.ink(p, [p[0], p[1] - 9], 0.9, 0.8); g.fillStyle = '#b8954a'; g.beginPath(); g.arc(p[0], p[1] - 9.5, 1.3, 0, 7); g.fill(); } }]);
      for (let i = 0; i < 7 + e * 3; i++) { const x = -yard[0] + 12 + s.r() * (yard[0] * 2 - 20), y = 30 + s.r() * (yard[1] - 33); if (Math.abs(x - px) > 7) parts.push([x, y + 1, () => s.box({ x, y, L: 2.6, D: 1.2, H: 3.4 + s.r() * 1.5, a: (s.r() - 0.5) * 0.3 })]); }
      parts.push([yard[0] - 9, 22, () => { const p = s.scr(s.spin([yard[0] - 9, 22, 0])); g.save(); g.translate(...p); g.scale(0.72, 0.66); tree(g, 'ash', 21, 1); g.restore(); }]); // the yew
    }
    const [X, Y] = yard, h = 5, gate = e ? -[0, 13, 17, 19][e] : -8; // the churchyard wall, with a gate before the porch
    parts.push(s.curtain([-X, -Y], [X, -Y], h), s.curtain([-X, -Y], [-X, Y], h), s.curtain([X, -Y], [X, Y], h), s.curtain([-X, Y], [gate - 6, Y], h), s.curtain([gate + 6, Y], [X, Y], h));
    if (e > 1) parts.push([gate, Y + 3, () => s.house({ x: gate, y: Y, L: 14, D: 9, H: 9, R: 7, wall: 'timber', roof: 'slate', win: 0 })]);
    s.group(R, parts);
  },
  /* the same hall, the player's own seat */
  hall(s, e) { // a timber hall; a tower to run to; a walled house; the seat of a lordship
    const g = s.g, parts = [], R = -0.3, snow = s.season === 3, H = (x, y, o) => parts.push([x, y, () => s.house({ x, y, win: 0, ...o })]);
    const [X, Y] = [[58, 40], [70, 48], [84, 56], [96, 60]][e], ring = [[-X, -Y * 0.72], [-X * 0.5, -Y], [X * 0.72, -Y], [X, -Y * 0.55], [X, Y * 0.72], [X * 0.66, Y], [-X * 0.72, Y], [-X, Y * 0.5]];
    s.rot = R; s.court(ring, snow ? '#c9cbc4' : ['#8b8258', '#93835c', '#94866a', '#968d79'][e], e > 1); s.rot = 0;
    const row = (p, q, h, teeth) => parts.push(s.curtain(p, q, h, teeth)), flag = (x, y, z) => { const p = s.scr(s.spin([x, y, z])); s.ink(p, [p[0], p[1] - 19], 1.1, 0.9); g.fillStyle = '#3d6c91'; g.beginPath(); g.moveTo(p[0], p[1] - 19); g.quadraticCurveTo(p[0] + 7, p[1] - 22, p[0] + 15, p[1] - 17.5); g.lineTo(p[0] + 11, p[1] - 14.5); g.lineTo(p[0] + 15, p[1] - 11); g.quadraticCurveTo(p[0] + 7, p[1] - 14, p[0], p[1] - 11); g.fill(); g.strokeStyle = 'rgba(20,30,40,.5)'; g.lineWidth = 0.4; g.stroke(); };
    const man = (x, y, o) => parts.push([x, y, () => { const p = s.scr(s.spin([x, y, 0])); person(g, { x: p[0], y: p[1], k: 0.86, ...o }); }]);
    if (e === 0) {
      H(-4, -8, { L: 60, D: 25, H: 13, R: 17, wall: 'timber', roof: 'thatch', door: -0.2, lights: [[0.52, 0.06, 0.24, 0.62], [0.72, 0.06, 0.24, 0.62], [0.9, 0.06, 0.24, 0.62]] }); H(32, 2, { L: 32, D: 19, H: 12, R: 12, a: 1.571, wall: 'timber', roof: 'thatch' }); H(-38, 14, { L: 23, D: 15, H: 8, R: 9, a: 0.3, wall: 'wattle', roof: 'thatch' });
      for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4); if (i === 5) continue; parts.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, () => { for (let k = 0; k <= n; k++) { const x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n; s.ink(s.scr(s.spin([x, y, 0])), s.scr(s.spin([x, y, 7 + s.r() * 2])), 1.3, 0.62); } for (const z of [2.5, 5.5]) s.ink(s.scr(s.spin([...p, z])), s.scr(s.spin([...q, z])), 1.1, 0.55); }]); }
      man(4, 26, { coat: '#7f4336', phase: 1 }); man(-10, 30, { gown: 1, coat: '#75583f', phase: 2 }); s.group(R, parts); return;
    }
    const h = [0, 12, 15, 17][e], teeth = e === 3; ring.forEach((p, i) => { if (i !== 5) row(p, ring[(i + 1) % 8], h, teeth); });
    const gx = -X * 0.03, gp = ring[5], gq = ring[6]; row(gp, [gx + 11, Y], h, teeth); row([gx - 11, Y], gq, h, teeth); // the gate stands in the near wall
    const stone = e > 1 ? 'stone' : 'timber', W = 28 + e * 2, tx = -X * 0.42, ty = -Y * 0.36;
    parts.push([tx, ty + 4, () => { s.tower({ x: tx, y: ty, W, H: 50 + e * 7, wall: e > 2 ? 'dressed' : 'stone', cap: e > 1, turret: e > 1 }); flag(tx - (e > 1 ? W * 0.3 : 0), ty, 52 + e * 7 + (e > 1 ? 11 : 0)); }]);
    if (e === 1) { H(tx + W / 2 + 25, ty - 2, { L: 50, D: 23, H: 14, R: 15, wall: 'timber', roof: 'thatch', door: -0.2, lights: [[0.56, 0.08, 0.24, 0.62], [0.8, 0.08, 0.24, 0.62]] }); H(X * 0.7, Y * 0.3, { L: 31, D: 17, H: 9, R: 10, a: 1.571, wall: 'stone', roof: 'thatch' }); }
    else {
      const hx = tx + W / 2 + 33, L = 66; // the great hall: tall lights at the lord's end, a porch at the other
      H(hx, ty - 2, { L, D: 28, H: 22 + e, R: 18, wall: e > 2 ? 'lime' : 'stone', roof: 'slate', door: null, lights: [[0.42, 0.075, 0.16, 0.66, 2, 1], [0.6, 0.075, 0.16, 0.66, 2, 1], [0.79, e > 2 ? 0.14 : 0.075, 0.12, 0.76, e > 2 ? 4 : 2, 1]] });
      parts.push([hx - 6, ty - 1, () => { s.box({ x: hx - 6, y: ty - 2, z: 38 + e, L: 7, D: 7, H: 6, wall: 'timber', shade: 0 }); s.house({ x: hx - 6, y: ty - 2, z: 44 + e, L: 8, D: 8, H: 0.4, R: 5, wall: 'timber', roof: 'slate', shade: 0, win: 0 }); }]); // the smoke louvre
      H(hx - 21, ty + 17, { L: 14, D: 13, H: 13, R: 9, a: 1.571, wall: 'dressed', roof: 'slate', door: null, lights: [] });
      parts.push([hx - 21, ty + 26, () => { const q = [[-3.4, 11], [3.4, 11], [3.4, 0], [-3.4, 0]].map(p => s.scr(s.spin([hx - 21 + p[0], ty + 24.2, p[1]]))); g.fillStyle = '#23211f'; g.beginPath(); g.moveTo(...q[3]); g.lineTo(q[0][0], q[0][1] + 3); g.quadraticCurveTo((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2 - 3, q[1][0], q[1][1] + 3); g.lineTo(...q[2]); g.fill(); }]);
      const wx = Math.min(X - 17, hx + L / 2 + 6); // the solar wing, its lit gable to the court
      if (e > 2) H(wx, ty + 14, { L: 50, D: 25, H: 25, R: 16, a: 1.571, wall: 'lime', roof: 'slate', chimney: -0.62, end: null, lights: [[0.3, 0.1, 0.14, 0.4, 3], [0.7, 0.1, 0.14, 0.4, 3]], door: null });
      if (e > 2) parts.push([wx, ty + 40, () => { const q = [[-12.5, 25], [12.5, 25], [12.5, 0], [-12.5, 0]].map(p => s.scr(s.spin([wx + p[0], ty + 39.2, p[1]]))); s.window(q, 0.5, 0.42, 0.12, 0.44, 4); s.window(q, 0.5, 0.3, 0.6, 0.86, 3); }]);
      H(-X * 0.74, Y * 0.36, { L: 38, D: 18, H: 11, R: 10, a: 1.571, wall: 'stone', roof: 'slate' }); // stables
      H(-X * 0.34, Y * 0.62, { L: 30, D: 17, H: 11, R: 10, wall: e > 2 ? 'lime' : 'stone', roof: 'slate', chimney: 0.7, win: 1 }); // kitchen
      if (e === 2) H(X * 0.72, Y * 0.3, { L: 34, D: 18, H: 12, R: 10, a: 1.571, wall: 'stone', roof: 'slate' });
      for (const [x, y] of [[X * 0.3, Y * 0.52], [X * 0.36, Y * 0.6]]) parts.push([x, y, () => { const p = s.scr(s.spin([x, y, 0])); drawLoad(g, 'ale', p[0], p[1]); }]);
      parts.push([X * 0.12, Y * 0.18, () => { const p = s.scr(s.spin([X * 0.12, Y * 0.18, 0])); g.save(); g.translate(...p); g.scale(0.8, 0.8); pony(g, 0, 0, -1, 0, []); g.restore(); }]);
    }
    parts.push([gx, Y + 5, () => { // the gatehouse
      if (e === 1) { for (const d of [-10, 10]) s.box({ x: gx + d, y: Y, L: 6, D: 7, H: 16 }); return; }
      if (e === 2) s.house({ x: gx, y: Y, L: 26, D: 16, H: 20, R: 11, wall: 'dressed', roof: 'slate', door: null, lights: [[0.5, 0.2, 0.1, 0.3, 2]] });
      else { s.box({ x: gx, y: Y, L: 24, D: 18, H: 27, wall: 'dressed' }); for (const d of [-14, 14]) { s.box({ x: gx + d, y: Y + 3, L: 11, D: 14, H: 31, wall: 'dressed' }); for (const k of [-3.8, 3.8]) for (const m of [-5, 5]) s.box({ x: gx + d + k, y: Y + 3 + m, z: 31, L: 3.4, D: 3.4, H: 4, wall: 'dressed', shade: 0 }); } }
      const f = Y + (e === 2 ? 8.1 : 9.1), q = [[-5, 14], [5, 14], [5, 0], [-5, 0]].map(p => s.scr(s.spin([gx + p[0], f, p[1]]))); g.fillStyle = '#1d1c1b'; g.beginPath(); g.moveTo(...q[3]); g.lineTo(q[0][0], q[0][1] + 5); g.quadraticCurveTo((q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2 - 5, q[1][0], q[1][1] + 5); g.lineTo(...q[2]); g.fill();
    }]);
    man(X * 0.02, Y * 0.36, { arm: 'bill', coat: '#3d6c91', phase: 1 }); man(X * 0.2, Y * 0.42, { arm: 'bow', coat: '#3d6c91', phase: 2 }); if (e > 1) { man(-X * 0.12, Y * 0.2, { gown: 1, coat: '#7f4336', phase: 1 }); man(gx + 24, Y + 11, { arm: 'bill', coat: '#3d6c91', dir: -1, phase: 3 }); }
    s.group(R, parts);
  },
  bakehouse(s, e) { const [w, r] = fabric(Math.max(1, e), 1); s.house({ L: 28, D: 18, H: 12, R: 9, a: 0.24, wall: w, roof: r, chimney: 0.85 }); s.cone(21, 6, 15, 11, '#94775c'); },
  smithy(s, e) {
    s.house({ L: 30, D: 19, H: 13, R: 9, wall: 'stone', roof: e > 1 ? 'slate' : 'board', chimney: -0.8, win: 0 });
    const g = s.g, q = s.scr([1, 11, 4]), w = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], 6); w.addColorStop(0, '#ffcf6b'); w.addColorStop(0.4, '#e0762e'); w.addColorStop(1, 'rgba(224,118,46,0)');
    g.fillStyle = w; g.fillRect(q[0] - 6, q[1] - 6, 12, 12);
  },
  bloomery(s, e) {
    s.house({ x: -8, y: -16, L: 40, D: 20, H: 9, R: 11, wall: 'stone', roof: e > 1 ? 'slate' : 'board', win: 0 });
    s.cone(-20, 14, 17, 25, '#8b6450'); if (e > 1) s.cone(3, 17, 17, 25, '#8b6450'); s.cone(29, 13, 26, 15, '#4b4643');
  },
  byre(s, e) { s.house({ L: 58, D: 20, H: 12, R: 11, a: 0.14, wall: 'stone', roof: e > 2 ? 'slate' : 'thatch', win: 0 }); },
  barn(s, e) { s.house({ L: 54, D: 26, H: 18, R: 15, a: -0.14, wall: e > 1 ? 'stone' : 'timber', roof: e > 1 ? 'slate' : 'thatch', win: 0 }); },
  fold(s) { const p = []; for (let i = 0; i < 12; i++) p.push([Math.cos(i * 0.5236) * 26, Math.sin(i * 0.5236) * 30]); s.wall(p, 5, true); for (let i = 0; i < 7; i++) sheep(s.g, (i % 4) * 9 - 14, ((i * 7) % 5) * 4 - 7, i % 2); },
  peat(s) { for (const [x, y] of [[-16, 0], [0, 6], [15, -1]]) s.house({ x, y, L: 11, D: 10, H: 5, R: 5, wall: 'wattle', roof: 'turf', win: 0 }); },
  saw(s) {
    for (let i = 0; i < 9; i++) { const y = 12 - (i % 5) * 4.4, z = i > 4 ? 4 : 0; s.box({ x: -16, y, z, L: 28, D: 3.6, H: 3.6, wall: 'timber', shade: !z, top: '#a88455' }); }
    s.house({ x: 16, y: 0, L: 26, D: 20, H: 9, R: 8, wall: 'timber', roof: 'board', win: 0 });
  },
  cross(s, e) {
    s.box({ L: 17, D: 17, H: 2, wall: 'dressed', shade: 0 }); s.box({ z: 2, L: 11, D: 11, H: 2, wall: 'dressed', shade: 0 }); s.box({ z: 4, L: 3, D: 3, H: 17, wall: 'dressed', shade: 0 }); cross(s, 0, 0, 21);
    if (e > 1) [[-34, 12, '#94503f'], [-31, -13, '#b89a4a'], [31, 15, '#3f6a8a'], [33, -12, '#ece8da']].forEach(([x, y, c]) => stall(s, x, y, c));
  },
  weaver(s, e) { const [w, r] = fabric(e, 2); s.house({ L: 36, D: 19, H: 17, R: 10, a: -0.22, wall: w, roof: r, win: 2, chimney: e > 1 ? 0.8 : 0 }); s.box({ x: -8, y: 19, L: 10, D: 2, H: 7, wall: 'timber', shade: 1 }); s.face([[-16, 20.5, 8], [0, 20.5, 8], [0, 20.5, 1.5], [-16, 20.5, 1.5]], [-8, 10, 0], '#b8ab90', null, 1); },
  brewhouse(s, e) { const [w, r] = fabric(Math.max(1, e), 3); s.house({ L: 33, D: 21, H: 14, R: 11, a: 0.2, wall: w, roof: r, chimney: -0.8 }); for (const [x, y] of [[21, 10], [27, 13], [23, 17]]) drawLoad(s.g, 'ale', x, y * FY); },
  quarry(s) { const g = s.g; for (let i = 0; i < 46; i++) { const u = s.r(), x = -34 + u * 62, z = 3 + s.r() * 26 * Math.sin(u * 3.1), c = 0.6 + s.r() * 0.5; g.fillStyle = tone('#85898a', c); g.beginPath(); const q = 5 + s.r() * 7; g.moveTo(x - q, -z); g.lineTo(x - q * 0.4, -z - q * 0.8); g.lineTo(x + q * 0.7, -z - q * 0.6); g.lineTo(x + q, -z + 2); g.lineTo(x, -z + 5); g.fill(); s.ink([x - q * 0.4, -z - q * 0.8], [x + q * 0.7, -z - q * 0.6], 0.5, 0.35); } for (let i = 0; i < 5; i++) drawLoad(g, i % 2 ? 'slate' : 'stone', -24 + i * 12, 12 + (i % 2) * 4); s.house({ x: 38, y: 12, L: 17, D: 13, H: 8, R: 7, wall: 'stone', roof: 'turf', win: 0 }); },
  ironpit(s, e) { const g = s.g; g.fillStyle = '#5b4a40'; g.beginPath(); g.ellipse(-8, 1, 24, 10, 0, 0, 7); g.fill(); g.fillStyle = '#1f1a18'; g.beginPath(); g.ellipse(-7, 2, 14, 5.6, 0, 0, 7); g.fill(); for (let i = 0; i < 22; i++) { g.fillStyle = tone('#83503f', 0.7 + s.r() * 0.5); g.beginPath(); g.ellipse(17 + s.r() * 17, 7 + s.r() * 5 - i * 0.24, 3.4, 2.1, 0, 0, 7); g.fill(); } for (const d of [-15, 1]) s.ink([d, 6], [-7, -21], 1.5, 0.9); s.ink([-7, -21], [2, -9], 1.5, 0.9); s.ink([-7, -20], [-7, 0], 0.6, 0.9); if (e) s.house({ x: 28, y: -20, L: 22, D: 15, H: 9, R: 8, wall: 'stone', roof: e > 1 ? 'slate' : 'turf', win: 0 }); },
  charcoal(s) { s.cone(-14, 2, 36, 21, '#4d4a3f'); s.cone(21, 9, 25, 14, '#5b5a47'); for (let i = 0; i < 6; i++) drawLoad(s.g, 'log', 24 + (i % 2) * 2, -12 - i * 2.4); },
  quay(s, e) {
    const g = s.g; g.fillStyle = '#6b858d'; g.beginPath(); g.ellipse(0, 17, 66, 17, 0, 0, 7); g.fill(); s.box({ x: -8, y: 4, L: 84, D: 16, H: 5, wall: e > 1 ? 'dressed' : 'timber' });
    s.house({ x: -26, y: -16, L: 40, D: 22, H: 15, R: 12, wall: e > 1 ? 'stone' : 'timber', roof: e > 1 ? 'slate' : 'thatch' });
    g.fillStyle = hide(g, '#6a5136', 12, 26); g.beginPath(); g.moveTo(-6, 13); g.quadraticCurveTo(20, 19, 46, 11); g.quadraticCurveTo(42, 25, 30, 26); g.lineTo(6, 26); g.quadraticCurveTo(-3, 24, -6, 13); g.fill(); for (let i = 0; i < 3; i++) { g.strokeStyle = 'rgba(25,18,12,.45)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-4 + i * 2, 16 + i * 3); g.quadraticCurveTo(20, 21 + i * 2.6, 44 - i * 3, 15 + i * 3); g.stroke(); }
    s.ink([20, 17], [20, -40], 1.5, 0.9); s.ink([4, -31], [36, -34], 1.1, 0.9); g.fillStyle = '#b9ad94'; g.beginPath(); g.moveTo(5, -31); g.quadraticCurveTo(20, -26, 35, -34); g.quadraticCurveTo(39, -16, 34, -5); g.quadraticCurveTo(20, 1, 7, -3); g.quadraticCurveTo(10, -17, 5, -31); g.fill(); s.weather(6, -32, 36, -2); for (let i = 0; i < 4; i++) drawLoad(g, ['sack', 'fleece', 'ale', 'cloth'][i], -40 + i * 11, -1);
  },
  beacon(s) { s.cone(0, 0, 15, 11, '#90948f'); for (const x of [-4, 0, 4]) s.ink([x, -8], [x * 0.3, -20], 1.4, 0.8); },
};
function cross(s, x, y, z) { const p = s.scr([x, y, z]); s.ink(p, [p[0], p[1] - 7], 1.3); s.ink([p[0] - 2.6, p[1] - 4.6], [p[0] + 2.6, p[1] - 4.6], 1.2); }
function stall(s, x, y, c) {
  for (const d of [-8, 8]) s.ink(s.scr([x + d, y, 0]), s.scr([x + d, y, 10]), 1, 0.8);
  s.face([[x - 10, y - 6, 13], [x + 10, y - 6, 13], [x + 10, y + 6, 9], [x - 10, y + 6, 9]], [x, y, 0], c, null, 1); s.box({ x, y: y + 2, L: 15, D: 5, H: 4, wall: 'timber', shade: 0 });
}
/** A mill wheel, turning only when the mill has work. */
export function wheel(g, x, y, r, t) {
  g.save(); g.translate(x, y); g.scale(0.62, 1); g.strokeStyle = '#4a3a28'; g.lineWidth = 2.4; g.fillStyle = 'rgba(40,34,28,.32)';
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke(); g.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) { const a = t + i * 0.785; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke(); g.fillStyle = '#6b5438'; g.save(); g.rotate(a); g.fillRect(r - 2, -1.4, 5, 2.8); g.restore(); }
  g.restore();
}

/* Trees by kind and season (0 spring, 1 summer, 2 autumn, 3 winter): a limbed trunk, then leaves laid dark to light. */
const LEAF = { oak: ['#7d8a4a', '#56693a', '#94713a'], ash: ['#8d9756', '#667844', '#ab9146'], birch: ['#939d5c', '#74854e', '#b99c44'], thorn: ['#b9b99c', '#5f6f42', '#7d4b35'] };
export function tree(g, kind, seed, season) {
  const r = stream(seed * 7 + kind.length), h = { oak: 31, ash: 36, birch: 32, thorn: 14 }[kind] * (0.82 + r() * 0.4), w = h * { oak: 0.5, ash: 0.38, birch: 0.27, thorn: 0.55 }[kind], tips = [];
  for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(28,36,36,.045)'; g.beginPath(); g.ellipse(h * 0.36 + (r() - 0.5) * w, 0.6 + (r() - 0.5) * 3, w * (0.5 + r() * 0.5), w * 0.22, 0, 0, 7); g.fill(); }
  const bark = kind === 'birch' ? '#96938a' : '#4d4236', lean = (r() - 0.5) * 0.24;
  const limb = (x, y, a, l, d) => {
    const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.strokeStyle = tone(d < 3 && kind === 'birch' ? '#6b6058' : bark, 0.85 + r() * 0.3); g.lineWidth = Math.max(0.3, d * d * 0.115 * (h / 32)); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + X) / 2 + (r() - 0.5) * l * 0.25, (y + Y) / 2, X, Y); g.stroke();
    if (d < 3) tips.push([X, Y]); if (d > 1) for (let i = 0, n = d > 4 ? 3 : 2 + (r() < 0.5 ? 1 : 0); i < n; i++) limb(X, Y, a + (i - (n - 1) / 2) * (kind === 'birch' ? 0.42 : 0.62) + (r() - 0.5) * 0.35, l * (0.62 + r() * 0.2), d - 1);
  };
  limb(0, 1, -1.57 + lean, h * (season === 3 ? 0.27 : 0.2), 5);
  if (season === 3) return;
  const c = LEAF[kind][season], clumps = [], top = -h;
  for (let i = 0; i < 30; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * (0.82 + r() * 0.24), v = Math.sin(a) * d; clumps.push([Math.cos(a) * d * w * (v > 0.4 ? 0.8 : 1) + lean * h * 0.5, -h * 0.6 + v * h * 0.33]); } // a full crown, narrower at its foot
  for (const pass of [0, 1, 2]) for (const [x, y] of clumps) for (let i = 0; i < 9; i++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * h * 0.145, X = x + Math.cos(a) * d - pass * 0.9, Y = y + Math.sin(a) * d * 0.8 - pass * 1.1 + 1, side = -X / w * 0.2 + (Y / top - 0.62) * 0.55;
    g.fillStyle = tone(c, [0.52, 0.84, 1.1][pass] + side + (r() - 0.5) * 0.16); g.globalAlpha = [0.9, 0.75, 0.6][pass]; const q = (1.9 - pass * 0.5) * (0.6 + r() * 0.7) * (h / 32 + 0.2); g.beginPath(); g.ellipse(X, Y, q, q * 0.72, r() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
export function sheep(g, x, y, flip = 0) {
  g.save(); g.translate(x, y); g.scale(flip ? -0.86 : 0.86, 0.86); g.fillStyle = 'rgba(28,36,36,.25)'; g.beginPath(); g.ellipse(1.5, 0.6, 5, 1.1, 0, 0, 7); g.fill();
  g.strokeStyle = '#3b3631'; g.lineWidth = 0.75; for (const d of [-2.6, -1.4, 1.8, 2.8]) { g.beginPath(); g.moveTo(d, -2); g.lineTo(d, 0.7); g.stroke(); }
  g.fillStyle = '#938c7d'; g.beginPath(); g.ellipse(0, -3, 4.2, 2.3, 0, 0, 7); g.fill(); g.fillStyle = '#c9c2b0'; g.beginPath(); g.ellipse(-0.4, -3.6, 3.8, 1.8, 0, 0, 7); g.fill(); g.fillStyle = '#ded8c7'; g.beginPath(); g.ellipse(-1.2, -4.2, 2.3, 0.9, 0, 0, 7); g.fill();
  g.fillStyle = '#5b544b'; g.beginPath(); g.ellipse(4.6, -3.3, 1.6, 0.95, 0.75, 0, 7); g.fill(); g.restore();
}
function hide(g, c, y0, y1) { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, tone(c, 1.22)); q.addColorStop(0.5, tone(c, 0.95)); q.addColorStop(1, tone(c, 0.5)); return q; }
function legs(g, c, at, top, phase, w) { g.strokeStyle = tone(c, 0.62); g.lineCap = 'round'; at.forEach((d, i) => { const q = Math.sin(phase + i * 1.9) * (phase ? 1.7 : 0); g.lineWidth = w; g.beginPath(); g.moveTo(d, top); g.lineTo(d + q * 0.5 + 0.3, top / 2); g.stroke(); g.lineWidth = w * 0.65; g.beginPath(); g.moveTo(d + q * 0.5 + 0.3, top / 2); g.lineTo(d + q, 0); g.stroke(); }); }
export function cow(g, x, y, c = '#4a3c31', flip = 0) {
  g.save(); g.translate(x, y); g.scale(flip ? -1 : 1, 1); g.fillStyle = 'rgba(28,36,36,.26)'; g.beginPath(); g.ellipse(2, 0.5, 9, 1.7, 0, 0, 7); g.fill(); legs(g, c, [-5.4, -4, 3.6, 5], -4.4, 0, 1.5);
  g.fillStyle = hide(g, c, -10, -3); g.beginPath(); g.moveTo(-7, -9.4); g.quadraticCurveTo(0, -8.6, 5.5, -10); g.lineTo(8.6, -11); g.lineTo(11.6, -7.4); g.lineTo(10.4, -6.5); g.lineTo(7.4, -7.6); g.quadraticCurveTo(6.6, -3.8, 4, -3.8); g.quadraticCurveTo(-1, -2.7, -5, -3.9); g.quadraticCurveTo(-8, -5, -7, -9.4); g.fill();
  g.strokeStyle = '#d8ceb4'; g.lineWidth = 0.65; g.beginPath(); g.moveTo(8.4, -11); g.quadraticCurveTo(9, -13, 11, -12.6); g.stroke(); g.strokeStyle = tone(c, 0.7); g.beginPath(); g.moveTo(-7, -9); g.lineTo(-7.7, -3.6); g.stroke(); g.restore();
}

/* People. `load` is what is truly on the back; `phase` is the step; a man with no work sits. */
export const LOADS = ['log', 'sack', 'fleece', 'peat', 'cloth', 'iron'];
const SKIN = ['#c79a77', '#b98a66', '#d0a583'];
export function person(g, { x = 0, y = 0, dir = 1, phase = 0, coat = '#7c5a3c', hood = '#7a4032', load = null, arm = null, sit = 0, k = 1, gown = 0, tool = null, hands = 0 }) {
  g.save(); g.translate(x, y); g.scale(dir * k, k); g.lineCap = 'round'; g.lineJoin = 'round';
  g.fillStyle = 'rgba(28,36,36,.28)'; g.beginPath(); g.ellipse(2.4, 0.3, 4.4, 1.1, 0, 0, 7); g.fill();
  const st = Math.sin(phase) * 2.1, hose = '#4b443b', cloth = c => { const q = g.createLinearGradient(-3, 0, 3.4, 0); q.addColorStop(0, tone(c, 1.16)); q.addColorStop(0.45, tone(c, 0.94)); q.addColorStop(1, tone(c, 0.54)); return q; };
  if (sit) { g.translate(0, 4.6); g.strokeStyle = hose; g.lineWidth = 1.7; g.beginPath(); g.moveTo(0, -5.6); g.lineTo(3.8, -6.6); g.lineTo(4.4, -4.6); g.stroke(); }
  else if (!gown) for (const d of [-1, 1]) { g.strokeStyle = tone(hose, d < 0 ? 0.7 : 1.05); g.lineWidth = 1.45; g.beginPath(); g.moveTo(d * 0.4, -7); g.lineTo(d * st * 0.55 + 0.45, -3.5); g.stroke(); g.lineWidth = 1.05; g.beginPath(); g.moveTo(d * st * 0.55 + 0.45, -3.5); g.lineTo(d * st, -0.4); g.lineTo(d * st + 1.1, -0.2); g.stroke(); }
  if (arm === 'bill' || arm === 'spear') { g.strokeStyle = '#5d4b36'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(3.9, -1); g.lineTo(3.5, -25); g.stroke(); g.fillStyle = '#aab1b2'; g.beginPath(); if (arm === 'bill') { g.moveTo(3, -23.4); g.quadraticCurveTo(5.6, -23.4, 5.9, -26.2); g.lineTo(4.5, -25.4); g.lineTo(3.7, -30); g.lineTo(3, -26); g.lineTo(2, -25.4); } else { g.moveTo(2.8, -25); g.lineTo(3.5, -29.4); g.lineTo(4.2, -25); } g.fill(); }
  if (arm === 'gun') { g.strokeStyle = '#4e3d2c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-1, -9); g.lineTo(5, -12.4); g.stroke(); g.strokeStyle = '#3f4547'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(5, -12.4); g.lineTo(9.4, -14.8); g.stroke(); }
  g.fillStyle = cloth(coat); g.beginPath();
  if (gown) { g.moveTo(-1.8, -14.3); g.quadraticCurveTo(0, -15, 1.7, -14.3); g.quadraticCurveTo(1.3, -10.6, 1.5, -9.8); g.quadraticCurveTo(3, -4, 3.5 + st * 0.2, -0.5); g.quadraticCurveTo(0, 0.4, -3.4 + st * 0.2, -0.5); g.quadraticCurveTo(-2.6, -5, -1.6, -9.8); g.quadraticCurveTo(-2, -12, -1.8, -14.3); }
  else { g.moveTo(-2.1, -14.2); g.quadraticCurveTo(0, -15, 2, -14.2); g.quadraticCurveTo(2.2, -11, 1.8, -9.6); g.lineTo(2.7, -5.4); g.quadraticCurveTo(0, -4.7, -2.7, -5.4); g.lineTo(-1.8, -9.6); g.quadraticCurveTo(-2.4, -12, -2.1, -14.2); }
  g.fill(); g.strokeStyle = 'rgba(25,24,22,.45)'; g.lineWidth = 0.28; g.stroke(); g.strokeStyle = '#33281e'; g.lineWidth = 0.55; g.beginPath(); g.moveTo(-1.8, -9.5); g.lineTo(1.8, -9.5); g.stroke();
  g.strokeStyle = 'rgba(20,20,20,.22)'; g.lineWidth = 0.35; for (const d of [-1, 0.2, 1.2]) { g.beginPath(); g.moveTo(d * 0.7, -9); g.lineTo(d * 1.2, gown ? -1.2 : -5.6); g.stroke(); }
  const hand = load || hands ? [1.8, -15.6] : arm || tool ? [3.7, -11] : [1.6 - st * 0.7, -8.2]; // the near arm
  g.strokeStyle = tone(coat, 0.76); g.lineWidth = 1.35; g.beginPath(); g.moveTo(0.9, -13.4); g.lineTo(2.5, -11.6); g.lineTo(...hand); g.stroke(); const skin = SKIN[Math.abs(Math.round(phase * 3)) % 3]; g.fillStyle = skin; g.beginPath(); g.arc(hand[0], hand[1], 0.6, 0, 7); g.fill();
  g.beginPath(); g.ellipse(0.65, -16.2, 1.15, 1.45, 0.12, 0, 7); g.fill(); g.fillStyle = 'rgba(60,34,20,.28)'; g.beginPath(); g.ellipse(1.1, -15.9, 0.65, 1.1, 0, 0, 7); g.fill();
  if (arm) { g.fillStyle = '#8b9395'; g.beginPath(); g.ellipse(0.35, -16.8, 1.75, 1.45, 0, 3.05, 6.4); g.lineTo(-1.9, -15.7); g.fill(); g.strokeStyle = '#e2e6e4'; g.lineWidth = 0.3; g.beginPath(); g.arc(0, -16.9, 1.1, 3.4, 4.9); g.stroke(); }
  else if (gown) { g.fillStyle = '#d6d0c0'; g.beginPath(); g.moveTo(1.1, -17.6); g.quadraticCurveTo(-0.8, -18.6, -1.3, -16.4); g.quadraticCurveTo(-1.3, -14.6, -1.7, -13.6); g.lineTo(0.6, -14.2); g.quadraticCurveTo(-0.3, -15.6, 1.1, -17.6); g.fill(); }
  else { g.fillStyle = cloth(hood); g.beginPath(); g.moveTo(1.3, -17.7); g.quadraticCurveTo(-0.8, -18.8, -1.5, -16.8); g.quadraticCurveTo(-1.5, -14.8, -2.6, -13.6); g.quadraticCurveTo(0, -12.4, 2, -13.8); g.quadraticCurveTo(-0.5, -15.2, 1.3, -17.7); g.fill(); }
  if (arm === 'bow') { g.strokeStyle = '#6f5433'; g.lineWidth = 0.65; g.beginPath(); g.moveTo(2.6, -20.4); g.quadraticCurveTo(5.6, -11, 2.6, -2); g.stroke(); g.strokeStyle = '#d9d3c2'; g.lineWidth = 0.18; g.beginPath(); g.moveTo(2.6, -20.4); g.lineTo(2.6, -2); g.stroke(); g.fillStyle = '#5b4630'; g.fillRect(-3, -11, 1.3, 4.6); g.fillStyle = '#e4dfd0'; g.fillRect(-3, -12, 1.3, 1.2); }
  if (tool) { g.strokeStyle = '#6a5639'; g.lineWidth = 0.55; g.beginPath(); g.moveTo(3.7, tool === 'book' ? -11 : -0.4); g.lineTo(3.7, tool === 'crook' ? -19 : tool === 'scythe' ? -17 : -11); g.stroke(); g.strokeStyle = '#9aa1a2'; if (tool === 'crook') { g.strokeStyle = '#6a5639'; g.beginPath(); g.arc(4.7, -19, 1, 3.1, 6.6); g.stroke(); } if (tool === 'scythe') { g.lineWidth = 0.8; g.beginPath(); g.moveTo(3.7, -17); g.quadraticCurveTo(7.6, -18, 9.4, -14.6); g.stroke(); } if (tool === 'book') { g.fillStyle = '#7d3a2c'; g.fillRect(2.9, -12.8, 2.6, 3.1); g.fillStyle = '#e4dfd0'; g.fillRect(5, -12.6, 0.4, 2.7); } }
  drawLoad(g, load, -0.8, -15); g.restore();
}
/** A load, lit from the left. Every good has its own outline before it has a colour. */
export function drawLoad(g, load, x, y) {
  if (!load) return; const lit = (c, x0, x1) => { const q = g.createLinearGradient(x0, 0, x1, 0); q.addColorStop(0, tone(c, 1.18)); q.addColorStop(0.5, tone(c, 0.95)); q.addColorStop(1, tone(c, 0.58)); return q; };
  const box = (c, w, h, r = 0.6, dx = 0, dy = 0) => { g.fillStyle = lit(c, x + dx - w / 2, x + dx + w / 2); g.beginPath(); g.roundRect(x + dx - w / 2, y + dy - h, w, h, r); g.fill(); g.strokeStyle = 'rgba(25,24,22,.5)'; g.lineWidth = 0.28; g.stroke(); };
  const line = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(x + q[0], y + q[1]) : g.moveTo(x + q[0], y + q[1]))); g.stroke(); };
  const end = (dx, dy, r) => { g.fillStyle = '#c3a577'; g.beginPath(); g.ellipse(x + dx, y + dy, r * 0.6, r, 0, 0, 7); g.fill(); g.strokeStyle = '#7d6240'; g.lineWidth = 0.25; g.stroke(); g.beginPath(); g.ellipse(x + dx, y + dy, r * 0.3, r * 0.5, 0, 0, 7); g.stroke(); };
  ({
    log() { box('#6d5a43', 14, 2.5, 1.2); end(6.8, -1.25, 1.25); for (let i = 0; i < 4; i++) line('rgba(30,24,18,.4)', 0.25, [-6 + i * 2.6, -0.8 - i % 2], [-3.6 + i * 2.6, -0.8 - i % 2]); },
    boards() { for (let i = 0; i < 3; i++) box(['#b39363', '#a18254', '#bd9d6c'][i], 13, 0.9, 0.1, 0, -i * 0.95); },
    stone() { box('#8d8f88', 5.4, 3.4, 1); box('#9b9c94', 3.4, 2.3, 0.8, -0.6, -3.1); },
    slate() { for (let i = 0; i < 5; i++) box(i % 2 ? '#66747a' : '#56636a', 7.4 - i * 0.4, 0.75, 0.1, (i % 2) * 0.5, -i * 0.8); },
    sack() { sack('#b7a47c'); },
    barley() { sack('#c9ad63'); line('#7a5f22', 0.5, [-1.4, -2], [1.4, -2]); },
    malt() { sack('#94714a'); line('#e8dcc0', 0.5, [-1.6, -2.4], [1.6, -2.4]); line('#e8dcc0', 0.5, [-1.6, -3.6], [1.4, -3.6]); },
    web() { box('#cfc3a6', 9, 3.4, 1.6); g.fillStyle = '#e6dcc4'; g.beginPath(); g.ellipse(x + 4, y - 1.7, 0.9, 1.6, 0, 0, 7); g.fill(); g.strokeStyle = '#7d7054'; g.lineWidth = 0.3; g.stroke(); },
    leather() { box('#6b4327', 7.6, 3, 1.4); g.strokeStyle = '#2f1c10'; g.lineWidth = 0.35; g.beginPath(); g.ellipse(x + 2.7, y - 1.5, 0.7, 1.1, 0, 0, 7); g.stroke(); line('#d8c39a', 0.5, [-1.8, 0], [-1.8, -3]); box('#7c5233', 6, 2.2, 1, -0.4, -2.9); },
    dairy() { box('#dcb964', 6.4, 2.5, 1.1); box('#e6c878', 5.4, 2.2, 1, 0.2, -2.4); line('rgba(90,64,20,.5)', 0.25, [-2.2, -3.6], [2.6, -3.6]); },
    meat() { g.fillStyle = lit('#9a4a3c', x - 3, x + 3); g.beginPath(); g.ellipse(x - 0.8, y - 3, 3.2, 2.5, 0.35, 0, 7); g.fill(); g.strokeStyle = '#4c1f18'; g.lineWidth = 0.3; g.stroke(); line('#e8dfcc', 1.1, [1.6, -1.8], [4.4, -0.7]); g.fillStyle = '#e8dfcc'; g.beginPath(); g.arc(x + 4.5, y - 0.7, 0.9, 0, 7); g.fill(); },
    hay() { box('#a89a5c', 9, 5.6, 2.4); for (let i = 0; i < 16; i++) { const a = i * 2.4; line(i % 2 ? '#d3c587' : '#776b38', 0.28, [Math.cos(a) * 3, -2.8 + Math.sin(a) * 1.8], [Math.cos(a) * 4.9, -2.8 + Math.sin(a) * 3]); } line('#5d4c33', 0.5, [0, 0], [0, -5.6]); },
    fleece() { for (const [a, b, r, c] of [[1.4, -1.6, 2.6, '#a89f8d'], [-1.6, -1.8, 2.7, '#cfc7b4'], [0, -3.2, 2.7, '#ded7c6'], [-1.3, -3.7, 1.5, '#ece6d8']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x + a, y + b, r, r * 0.78, 0, 0, 7); g.fill(); } line('#6b5f4b', 0.4, [0.4, 0], [0.2, -5.2]); },
    hide() { box('#7d5b40', 8, 2.2, 1); box('#93705020'.slice(0, 7), 7, 1.7, 0.8, -0.3, -2); line('#3e2b1c', 0.4, [-1.5, 0], [-1.5, -3.6]); line('#3e2b1c', 0.4, [1.7, 0], [1.7, -3.6]); },
    ore() { basket(); for (const [a, b] of [[-1.8, -3.8], [0.2, -4.4], [1.9, -3.7]]) { g.fillStyle = '#7b4436'; g.beginPath(); g.ellipse(x + a, y + b, 1.3, 1, 0.4, 0, 7); g.fill(); } },
    peat() { for (let i = 0; i < 6; i++) box(i % 2 ? '#46382c' : '#54432f', 3, 1.4, 0.2, (i % 2) * 3.1 - 1.5, -Math.floor(i / 2) * 1.45); },
    charcoal() { basket(); for (let i = 0; i < 5; i++) line(i % 2 ? '#22211f' : '#3b3936', 1, [-2.2 + i, -3.4], [-1.8 + i, -5 - i % 2]); },
    cloth() { box('#48667a', 9, 3.4, 1.6); g.fillStyle = '#6d8b9c'; g.beginPath(); g.ellipse(x + 4, y - 1.7, 0.9, 1.6, 0, 0, 7); g.fill(); g.strokeStyle = '#27404f'; g.lineWidth = 0.3; g.stroke(); g.beginPath(); g.ellipse(x + 4, y - 1.7, 0.4, 0.8, 0, 0, 7); g.stroke(); box('#8a4a3c', 8.4, 2.6, 1.2, -0.3, -3.3); },
    iron() { for (let i = 0; i < 3; i++) box(i % 2 ? '#5b6466' : '#4b5355', 7.4 - i * 1.5, 1.2, 0.1, 0, -i * 1.25); },
    bread() { basket(); for (const a of [-2, 0, 2]) { g.fillStyle = lit('#a87a45', x + a - 1.4, x + a + 1.4); g.beginPath(); g.ellipse(x + a, y - 3.8 - (a ? 0 : 0.7), 1.6, 1, 0, 0, 7); g.fill(); } },
    ale() { box('#7a5b3a', 6, 6.4, 1.7); for (const v of [-1.4, -4.8]) line('#3d4243', 0.55, [-3, v], [3, v]); for (const v of [-1, 1]) line('rgba(35,24,14,.4)', 0.22, [v, 0], [v, -6.4]); },
    fish() { basket(); for (const a of [-1.8, 0, 1.6]) { g.fillStyle = lit('#8f9ea2', x - 2, x + 3); g.beginPath(); g.ellipse(x + a, y - 4 - (a ? 0 : 0.6), 2.1, 0.75, -0.5, 0, 7); g.fill(); } },
    salt() { basket(); g.fillStyle = lit('#dcdcd6', x - 3, x + 3); g.beginPath(); g.moveTo(x - 2.8, y - 3); g.quadraticCurveTo(x, y - 7, x + 2.8, y - 3); g.fill(); },
    tools() { line('#6a5639', 0.7, [-3.6, -0.6], [3.4, -4.4]); line('#6a5639', 0.7, [3.6, -0.6], [-3.2, -5]); g.fillStyle = '#8d9698'; g.beginPath(); g.moveTo(x + 2.4, y - 5.8); g.lineTo(x + 5.4, y - 4.6); g.lineTo(x + 4.6, y - 2.4); g.lineTo(x + 2.7, y - 3.6); g.fill(); g.beginPath(); g.moveTo(x - 5, y - 4.4); g.quadraticCurveTo(x - 3.6, y - 7, x - 0.8, y - 6.8); g.quadraticCurveTo(x - 3, y - 5.8, x - 5, y - 4.4); g.fill(); },
    arms() { for (const a of [-1.4, 0, 1.4]) { line('#6a5639', 0.6, [a, 0], [a * 1.5, -9]); g.fillStyle = '#a4acae'; g.beginPath(); g.moveTo(x + a * 1.5 - 0.7, y - 9); g.lineTo(x + a * 1.6, y - 12.4); g.lineTo(x + a * 1.5 + 0.7, y - 9); g.fill(); } line('#3e2b1c', 0.7, [-1.8, -4], [1.8, -4]); },
    silver() { box('#5d432c', 7, 4, 0.5); box('#6d5136', 7.2, 1.5, 0.7, 0, -3.8); for (const v of [-2.2, 2.2]) line('#8d9496', 0.6, [v, 0], [v, -5.3]); box('#a4acae', 1, 1.3, 0.2, 0, -3); },
  })[load]?.();
  function sack(c) { g.fillStyle = lit(c, x - 3, x + 3); g.beginPath(); g.moveTo(x - 1, y - 6.6); g.quadraticCurveTo(x - 4, y - 4, x - 3, y); g.quadraticCurveTo(x, y + 0.6, x + 3, y); g.quadraticCurveTo(x + 3.8, y - 4, x + 0.9, y - 6.6); g.lineTo(x + 1.6, y - 7.8); g.lineTo(x - 1.5, y - 7.7); g.closePath(); g.fill(); line('#5d4c33', 0.45, [-1, -6.5], [1, -6.5]); line('rgba(40,30,15,.35)', 0.3, [-0.8, -6], [-1.8, -1]); line('rgba(40,30,15,.35)', 0.3, [0.8, -6], [1.6, -2]); }
  function basket() { box('#8b7048', 6.6, 3.4, 0.8); for (let i = 0; i < 3; i++) line('rgba(45,32,15,.45)', 0.25, [-3.2, -0.8 - i], [3.2, -0.8 - i]); }
}
export function pony(g, x, y, dir, phase, loads, rider) {
  const c = '#493a2f'; g.save(); g.translate(x, y); g.scale(dir, 1); g.fillStyle = 'rgba(28,36,36,.28)'; g.beginPath(); g.ellipse(2, 0.5, 11, 1.9, 0, 0, 7); g.fill(); legs(g, c, [-6, -4.6, 4.2, 5.6], -6.4, phase || 0.01, 1.5);
  g.fillStyle = hide(g, c, -13, -5); g.beginPath(); g.moveTo(-8, -11.4); g.quadraticCurveTo(-2, -11, 3, -12); g.quadraticCurveTo(7, -14, 8.6, -18); g.lineTo(9.6, -19.2); g.lineTo(10.4, -17.8); g.lineTo(14, -14.4); g.lineTo(13, -13); g.lineTo(10, -14); g.quadraticCurveTo(9, -9, 6.4, -6.4); g.quadraticCurveTo(0, -4.8, -6, -6.2); g.quadraticCurveTo(-9.6, -7.6, -8, -11.4); g.fill();
  g.strokeStyle = '#221b17'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(3.6, -12.6); g.quadraticCurveTo(7, -14.6, 8.8, -18.6); g.stroke(); g.beginPath(); g.moveTo(-8.2, -11); g.quadraticCurveTo(-11, -9, -9.8, -3.6); g.stroke();
  if (rider) { g.save(); g.translate(-0.6, -5.2); person(g, { ...rider, sit: 0, gown: 0, phase: 0.01 }); g.restore(); }
  else { g.fillStyle = '#7b6a4c'; g.fillRect(-4.6, -12.4, 8.4, 1.6); drawLoad(g, loads[0], -3, -9); drawLoad(g, loads[1], 2.6, -8.6); } g.restore();
}

/*
 * Carriers are what the player must find first, so they break the rules the scenery keeps. They wear undyed
 * linen, their loads are drawn larger, and a pale edge lifts them off grass and road alike. A man with no work
 * has no edge and drops back into the scene. Each pose is drawn once and kept.
 */
const POSES = new Map(), LINEN = '#cfc2a4';
export function carrier(g, x, y, dir, phase, load, { k = 1, ponyLoads = null, idle = 0, hood = '#7a4032' } = {}) {
  const step = idle ? 0 : Math.floor((((phase / 6.2832) % 1) + 1) % 1 * 8), key = [step, load, ponyLoads && ponyLoads.join('+'), idle, ponyLoads ? '' : hood].join('/'), q = 5, w = ponyLoads ? 40 : 28, up = 34, h = 40;
  let c = POSES.get(key);
  if (!c) {
    const a = document.createElement('canvas'); a.width = w * q; a.height = h * q; const b = a.getContext('2d'); b.scale(q, q); b.translate(w / 2, up); const ph = step * 0.7854;
    if (ponyLoads) pony(b, 0, 0, 1, ph || 0.01, ponyLoads); else { person(b, { phase: ph, coat: idle ? '#8a7f69' : LINEN, hood, sit: idle, hands: load ? 1 : 0 }); if (load) { b.save(); b.translate(-0.8, -15.2); b.scale(1.35, 1.35); drawLoad(b, load, 0, 0); b.restore(); } }
    c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const m = c.getContext('2d');
    if (!idle) { // the edge: the same outline, in pale, just outside itself (the ground shadow is left out)
      const t = document.createElement('canvas'); t.width = a.width; t.height = a.height; const u = t.getContext('2d'); u.drawImage(a, 0, 0, a.width, (up - 0.9) * q, 0, 0, a.width, (up - 0.9) * q); u.globalCompositeOperation = 'source-in'; u.fillStyle = '#f3ead0'; u.fillRect(0, 0, t.width, t.height);
      for (let i = 0; i < 16; i++) m.drawImage(t, Math.cos(i * 0.3927) * 0.5 * q, Math.sin(i * 0.3927) * 0.5 * q);
    }
    m.drawImage(a, 0, 0); POSES.set(key, c);
  }
  g.save(); g.translate(x, y); g.scale(dir * k, k); g.drawImage(c, -w / 2, -up, w, h); g.restore();
}

// Two more from the study's page.
BUILD.fishery =s=>{const g=s.g;g.fillStyle='#5b747c';g.beginPath();g.ellipse(14,17,38,11,0,0,7);g.fill();s.house({x:-18,y:-10,L:27,D:17,H:9,R:9,a:.2,wall:'wattle',roof:'thatch',win:0});for(const y of[-14,-6]){for(const x of[14,40])s.ink(s.scr([x,y,0]),s.scr([x,y,14]),1.2,.85);s.ink(s.scr([14,y,14]),s.scr([40,y,14]),.8,.85);for(let i=0;i<7;i++){const p=s.scr([17+i*3.4,y,13]);g.fillStyle='#8f9ea2';g.beginPath();g.ellipse(p[0],p[1]+3,.9,3,0,0,7);g.fill()}}g.fillStyle=hide(g,'#6a5136',12,22);g.beginPath();g.moveTo(-2,12);g.quadraticCurveTo(14,17,31,12);g.quadraticCurveTo(26,21,16,21);g.quadraticCurveTo(2,21,-2,12);g.fill()};
BUILD.wood =s=>{[[-32,-6,'oak',3],[4,-11,'ash',2],[33,-5,'birch',5],[-12,3,'birch',1],[19,8,'oak',7],[-30,13,'thorn',4]].forEach(([x,y,k,n])=>{s.g.save();s.g.translate(x,y);tree(s.g,k,n,s.season);s.g.restore()});drawLoad(s.g,'log',-4,17);drawLoad(s.g,'log',0,14.6)};
// Workplaces of the first chapter that the study had not drawn on their own.
BUILD.woodcutter = (s, e) => {
  s.house({ x: 3, y: -7, L: 27, D: 17, H: 9, R: 10, a: -0.24, wall: e ? 'timber' : 'wattle', roof: 'thatch', win: 0 });
  for (let i = 0; i < 6; i++) drawLoad(s.g, 'log', -15 + (i % 2) * 2, 9 - Math.floor(i / 3) * 2.6 - (i % 3) * 0.6);
  s.ink([18, 7], [18, 1], 3.4, 0.8); s.ink([18, 1], [23, -4], 0.9, 0.8);
};
BUILD.coppice = s => {
  s.house({ x: -7, y: -7, L: 24, D: 16, H: 8, R: 9, a: 0.26, wall: 'wattle', roof: 'turf', win: 0 });
  for (let i = 0; i < 9; i++) { const x = 11 + (i % 3) * 7, y = -4 + Math.floor(i / 3) * 6; s.ink([x, y], [x + 0.6, y - 7], 0.7, 0.8); s.blob(x + 0.6, y - 8, 2.2, 2.6, s.season === 2 ? '#94713a' : s.season === 3 ? '#8a8272' : '#66783f'); }
};
BUILD.tannery=(s,e)=>{const[w,r]=fabric(e,1);s.house({x:-12,y:-12,L:38,D:20,H:13,R:10,a:.12,wall:w,roof:r});for(const[x,y]of[[-22,17],[-6,20],[10,18]]){s.box({x,y,L:13,D:11,H:3,wall:'timber',top:'#4a3527'})}for(const y of[-4,8]){for(const x of[24,42])s.ink(s.scr([x,y,0]),s.scr([x,y,17]),1.2,.85);s.face([[25,y,16],[41,y,16],[40,y,4],[26,y,4]],[33,y-9,0],'#8b6547','boardTex',1)}};
BUILD.bridge=(s,e)=>{const g=s.g;g.fillStyle='#5b747c';g.beginPath();g.ellipse(0,9,46,14,0,0,7);g.fill();const b=[],t=[];for(let i=0;i<=16;i++){const u=i/16;t.push([-44+88*u,4-Math.sin(u*3.14)*(e>1?17:9)]);b.push([-44+88*u,11])}const c=e>1?'#aaa594':'#7d684a';for(let i=0;i<16;i++){const q=[[t[i][0],0,0-t[i][1]],[t[i+1][0],0,-t[i+1][1]],[t[i+1][0],0,-11],[t[i][0],0,-11]];const under=e>1?[[-24,9],[0,13],[24,9]].some(([x,w])=>Math.abs(t[i][0]+2.7-x)<w-2):i%4;s.face(under?[q[0],q[1],[q[1][0],0,q[1][2]-6],[q[0][0],0,q[0][2]-6]]:q,[0,-20,0],c,e>1?'dressedTex':'boardTex',1)}for(let i=0;i<16;i++)s.ink([t[i][0],t[i][1]-4],[t[i+1][0],t[i+1][1]-4],1.4,.75)};
BUILD.chapel = BUILD.church;
/** What stands on the bank beside a bridge: its two posts. The deck itself is drawn over the water by the scene. */
BUILD.bridgepost = (s, e) => { for (const x of [-7, 7]) s.box({ x, y: 2, L: 3, D: 3, H: 9, wall: e > 1 ? 'dressed' : 'timber' }); };
BUILD.meadow = s => {
  s.house({ x: -12, y: -9, L: 21, D: 14, H: 7, R: 8, a: 0.2, wall: 'wattle', roof: 'thatch', win: 0 });
  for (const [x, y, w] of [[12, -4, 13], [22, 8, 12], [3, 12, 14]]) s.cone(x, y, w, w * 0.85, s.season === 3 ? '#b3ad94' : '#a99a58');
};
BUILD.malthouse = (s, e) => {
  const [w, r] = fabric(Math.max(1, e), 2);
  s.house({ x: -5, L: 40, D: 19, H: 10, R: 10, a: -0.16, wall: w, roof: r, win: 1 });
  s.box({ x: 22, y: 5, L: 13, D: 13, H: 11, wall: 'stone' }); s.house({ x: 22, y: 5, z: 11, L: 13, D: 13, H: 0.4, R: 9, wall: 'stone', roof: 'slate', win: 0 });
  for (const [x, y] of [[-13, 11], [-7, 13], [-1, 11]]) drawLoad(s.g, 'malt', x, y);
};
BUILD.stable = (s, e) => {
  const [w, r] = fabric(e, 1);
  s.house({ x: -8, y: -12, L: 44, D: 17, H: 10, R: 9, a: 0.12, wall: w, roof: r, win: 0, door: -0.25 });
  for (let x = -26; x <= 30; x += 8) s.ink(s.scr([x, 21, 0]), s.scr([x, 21, 7]), 1.1, 0.8);
  for (const z of [3, 6]) s.ink(s.scr([-26, 21, z]), s.scr([30, 21, z]), 0.8, 0.7);
  pony(s.g, 9, 7, -1, 0, []);
};
BUILD.slate = s => {
  BUILD.quarry(s);
  for (const [x, y] of [[-34, 16], [-25, 19], [-8, 20]]) for (let i = 0; i < 2; i++) drawLoad(s.g, 'slate', x, y - i * 4);
};
