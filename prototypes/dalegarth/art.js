/*
 * Dalegarth's art kit: pen and wash, drawn by code. Everything stands on one oblique projection:
 * x runs right, y runs toward the viewer (foreshortened by FY), z runs up. Light comes from the left.
 * No images and no Math.random: each drawing has its own seeded stream, so a house looks the same
 * every time it is drawn.
 */
const FY = 0.6, INK = '#2a2f2e';
const LIGHT = [-0.62, 0.42, 0.66];

function stream(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map(v => Math.max(0, Math.min(255, Math.round(v)))).join(',')},${a})`;
const tone = (h, k) => css(k < 1 ? mix([34, 42, 52], hex(h), k) : mix(hex(h), [255, 252, 238], k - 1));

/** Wall and roof finishes, oldest to newest. The dale's change over 140 years is mostly these. */
const WALL = { wattle: '#b99f74', timber: '#cbb68c', stone: '#9ba09a', lime: '#ece8da', dressed: '#c2bda9' };
const ROOF = { turf: '#7f8a4a', thatch: '#b3934f', board: '#8a7355', slate: '#66787c' };

/** One drawing: collects faces, then paints them with wash, texture and ink. */
class Sketch {
  constructor(g, seed = 1, season = 1) { this.g = g; this.r = stream(seed); this.season = season; }

  to(p, o) {
    const c = Math.cos(o.a), s = Math.sin(o.a);
    return [o.x + p[0] * c - p[1] * s, (o.y + p[0] * s + p[1] * c), p[2] + (o.z || 0)];
  }
  scr(p) { return [p[0], p[1] * FY - p[2]]; }

  /** A flat face. `mid` is the solid's centre, used to tell outside from inside. */
  face(pts, mid, colour, tex, two) {
    const [a, b, c] = pts;
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1; n = n.map(v => v / len);
    const ctr = [0, 1, 2].map(i => pts.reduce((t, p) => t + p[i], 0) / pts.length);
    if (n[0] * (ctr[0] - mid[0]) + n[1] * (ctr[1] - mid[1]) + n[2] * (ctr[2] - mid[2]) < 0) n = n.map(v => -v);
    if (!two && n[1] * 0.8 + n[2] * 0.6 <= 0.01) return false;
    const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const s = pts.map(p => this.scr(p)), g = this.g;
    const x0 = Math.min(...s.map(p => p[0])), x1 = Math.max(...s.map(p => p[0]));
    const y0 = Math.min(...s.map(p => p[1])), y1 = Math.max(...s.map(p => p[1]));
    const wash = g.createLinearGradient(x0, y0, x1 + 1, y1 + 1), k = 0.56 + lit * 0.56;
    wash.addColorStop(0, tone(colour, k * 1.06)); wash.addColorStop(1, tone(colour, k * 0.93));
    g.beginPath(); s.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath();
    g.fillStyle = wash; g.fill();
    if (tex) { g.save(); g.clip(); this[tex](s, k); g.restore(); }
    s.forEach((p, i) => this.ink(p, s[(i + 1) % s.length]));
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
  thatchTex(s) {
    const [w, h] = this.size(s);
    for (let i = 0; i < w * 0.9; i++) {
      const u = this.r(), v = this.r() * 0.75; this.ink(this.on(s, u, v), this.on(s, u + (this.r() - 0.5) * 0.02, v + 4 / h), 0.45, 0.3);
    }
    this.ink(this.on(s, 0, 0.12), this.on(s, 1, 0.12), 0.6, 0.4);
  }
  turfTex(s) { this.thatchTex(s); }
  boardTex(s) { const [w] = this.size(s); for (let u = 0.05; u < 1; u += 3 / w) this.ink(this.on(s, u, 0), this.on(s, u, 1), 0.45, 0.35); }
  slateTex(s) {
    const [w, h] = this.size(s), rows = Math.max(3, Math.round(h / 3));
    for (let i = 1; i <= rows; i++) {
      const v = i / rows; this.ink(this.on(s, 0, v), this.on(s, 1, v), 0.45, 0.4);
      for (let u = (i % 2) * 2 / w; u < 1; u += 4.4 / w) if (this.r() < 0.6) this.ink(this.on(s, u, v - 1 / rows), this.on(s, u, v), 0.4, 0.28);
    }
  }
  stoneTex(s) {
    const [w, h] = this.size(s);
    for (let v = 2.4 / h; v < 1; v += 2.7 / h) for (let u = this.r() * 4 / w; u < 1; u += (3 + this.r() * 3.5) / w)
      if (this.r() < 0.62) this.ink(this.on(s, u, v), this.on(s, u + 2.4 / w, v + (this.r() - 0.5) * 0.7 / h), 0.45, 0.36);
  }
  limeTex(s) { const [w] = this.size(s); for (let i = 0; i < w * 0.16; i++) { const u = this.r(), v = 0.55 + this.r() * 0.4; this.ink(this.on(s, u, v), this.on(s, u + 2.6 / w, v), 0.45, 0.3); } }
  timberTex(s) {
    const [w] = this.size(s);
    for (let u = 0; u <= 1.01; u += 1 / Math.max(2, Math.round(w / 9))) this.ink(this.on(s, u, 0), this.on(s, u, 1), 1.1, 0.62);
    this.ink(this.on(s, 0, 0.5), this.on(s, 1, 0.5), 0.8, 0.5);
  }
  wattleTex(s) { const [, h] = this.size(s); for (let v = 0.2; v < 1; v += 2.6 / h) this.ink(this.on(s, 0, v), this.on(s, 1, v), 0.4, 0.22); this.ink(this.on(s, 0.03, 0), this.on(s, 0.03, 1), 1, 0.5); }
  dressedTex(s) { this.slateTex(s); }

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
    g.fillStyle = 'rgba(38,48,66,.26)'; g.beginPath(); hull.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill();
  }

  /** A gabled building: the unit nearly everything is made of. */
  house({ x = 0, y = 0, z = 0, L = 40, D = 24, H = 13, R = 13, a = 0, wall = 'lime', roof = 'thatch', door = 0, win = 1, chimney = 0, shade = 1, over = 2.4 }) {
    const o = { x, y, z, a }, P = p => this.to(p, o), l = L / 2, d = D / 2, mid = P([0, 0, (H + R) / 2]);
    if (shade) this.shadow(o, L, D, H + R * 0.6);
    const tex = wall + 'Tex';
    const walls = [[[-l, d], [l, d]], [[l, -d], [-l, -d]], [[l, d], [l, -d]], [[-l, -d], [-l, d]]];
    walls.forEach(([p, q], i) => {
      const base = [P([...p, H]), P([...q, H]), P([...q, 0]), P([...p, 0])];
      const seen = this.face(base, mid, WALL[wall], tex);
      if (!seen) return;
      const s = base.map(v => this.scr(v));
      if (i > 1) this.face([P([...p, H]), P([p[0], 0, H + R]), P([...q, H])], mid, WALL[wall]);
      if (i < 2) {
        this.hole(s, 0.5 + door, 4.6 / L, 0.3, 1);
        for (let k = 0; k < win; k++) { this.hole(s, 0.2 - k * 0.0 + k * 0.6, 3 / L, 0.32, 0.6); }
      }
    });
    const e = l + over, f = d + over, drop = H - over * R / d;
    const roofs = [[[-e, 0, H + R], [e, 0, H + R], [e, f, drop], [-e, f, drop]], [[e, 0, H + R], [-e, 0, H + R], [-e, -f, drop], [e, -f, drop]]];
    const snow = this.season === 3;
    roofs.map(q => q.map(P)).sort((m, n) => (m[2][1] + m[3][1]) - (n[2][1] + n[3][1]))
      .forEach(q => this.face(q, mid, snow ? '#e3e8ea' : ROOF[roof], snow ? null : roof + 'Tex'));
    if (roof === 'thatch') this.ink(this.scr(P([-e, 0, H + R])), this.scr(P([e, 0, H + R])), 1.7, 0.45);
    if (chimney) this.box({ x: P([l * chimney, 0, 0])[0], y: P([l * chimney, 0, 0])[1], z: z + H + R - 3, L: 5, D: 5, H: 9, a, wall: 'stone', shade: 0 });
    return P([l * (chimney || 0.3), 0, H + R + 7]);
  }
  hole(s, u, w, v0, v1) {
    const q = [this.on(s, u - w / 2, v0), this.on(s, u + w / 2, v0), this.on(s, u + w / 2, v1), this.on(s, u - w / 2, v1)], g = this.g;
    g.fillStyle = '#2e2c2a'; g.globalAlpha = 0.85; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.fill(); g.globalAlpha = 1;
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
  /** A battlemented tower. */
  tower({ x = 0, y = 0, z = 0, W = 24, H = 46, a = 0.12, wall = 'stone', cap = 0 }) {
    this.box({ x, y, z, L: W, D: W, H, a, wall, slits: 3 });
    const n = 4, m = W / (n * 2 - 1), at = [];
    for (let i = 0; i < n; i++) { const t = -W / 2 + m / 2 + i * 2 * m; for (const e of [-1, 1]) { at.push([t, e * (W / 2 - m / 2)]); if (i && i < n - 1) at.push([e * (W / 2 - m / 2), t]); } }
    const P = p => this.to([...p, 0], { x, y, a });
    const back = at.filter(p => P(p)[1] < y), front = at.filter(p => P(p)[1] >= y), put = p => { const q = P(p); this.box({ x: q[0], y: q[1], z: z + H, L: m, D: m, H: 4.4, a, wall, shade: 0 }); };
    back.sort((p, q) => P(p)[1] - P(q)[1]).forEach(put);
    if (cap) this.house({ x, y, z: z + H, L: W * 0.72, D: W * 0.62, H: 3, R: 9, a, wall, roof: 'slate', shade: 0, win: 0, over: 1 });
    front.sort((p, q) => P(p)[1] - P(q)[1]).forEach(put);
  }
  /** A dry stone wall along points on the ground. */
  wall(pts, h = 5, close = false) {
    const n = pts.length - (close ? 0 : 1), seg = [];
    for (let i = 0; i < n; i++) seg.push([pts[i], pts[(i + 1) % pts.length]]);
    seg.sort((a, b) => a[0][1] + a[1][1] - b[0][1] - b[1][1]);
    for (const [p, q] of seg) {
      const s = [[...p, h], [...q, h], [...q, 0], [...p, 0]];
      this.face(s, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 9, 0], this.season === 3 ? '#c9cfd0' : '#a2a69c', 'stoneTex', 1);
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
const BUILD = {
  cottage(s, e, v = 0) {
    const [wall, roof] = fabric(e, v), a = [-0.42, 0.3, -0.18, 0.5, 1.2, 0.16, -0.55, 1.95][v % 8];
    s.house({ L: 27 + e * 2 + (v % 4) * 2, D: 17, H: 10 + e * 1.5, R: 9 + e * 0.4, a, wall, roof, chimney: e > 1 ? (v % 2 ? 0.8 : -0.8) : 0 });
    if (e === 3 && v % 4 === 0) s.house({ x: 20, y: 6, L: 13, D: 11, H: 6, R: 6, a, wall: 'stone', roof: 'slate', win: 0 });
  },
  farm(s, e) {
    const [wall, roof] = fabric(e, 1);
    s.house({ x: -4, y: -16, L: 50, D: 20, H: 12 + e, R: 11, a: -0.16, wall, roof, chimney: e > 1 ? -0.75 : 0 });
    s.house({ x: 27, y: 12, L: 32, D: 19, H: 12 + e, R: 11, a: 1.35, wall: e > 1 ? 'stone' : 'timber', roof: e > 2 ? 'slate' : 'thatch', win: 0 });
    for (const [x, y] of [[-26, 14], [-13, 20]]) { s.cone(x, y, 13, 13, '#c8a54e'); }
  },
  mill(s, e) {
    const [wall, roof] = [['timber', 'thatch'], ['stone', 'thatch'], ['stone', 'slate'], ['lime', 'slate']][e];
    s.house({ L: 34 + e * 3, D: 21, H: 16 + e * 2, R: 11, a: -0.2, wall, roof, door: 0.12, chimney: 0 });
    if (e > 1) s.house({ x: 27, y: -6, L: 18, D: 16, H: 12, R: 8, a: -0.2, wall: 'stone', roof: 'slate', win: 0 });
  },
  fulling(s, e) {
    s.house({ x: 0, y: -10, L: 42, D: 20, H: 14, R: 11, wall: e > 2 ? 'lime' : 'stone', roof: 'slate', chimney: 0.7 });
    for (const y of [12, 24, 36]) { // tenter frames: the finished cloth stretched to dry
      const q = [[-26, y, 9], [24, y, 9], [24, y, 2], [-26, y, 2]]; s.face(q, [0, y - 9, 0], ['#8b3a2e', '#3f6a8a', '#7a8b4a'][(y / 12 - 1) % 3], null, 1);
      for (let x = -26; x < 26; x += 12.5) s.ink(s.scr([x, y, 11]), s.scr([x, y, 0]), 0.9, 0.8);
    }
  },
  church(s, e) {
    if (e === 0) { s.house({ L: 30, D: 17, H: 10, R: 13, wall: 'stone', roof: 'thatch', chimney: 0 }); cross(s, -15, 0, 25); return; }
    const L = 44 + e * 8;
    s.house({ x: L / 2 + 4, y: 0, L: 24, D: 17, H: 17, R: 11, wall: 'dressed', roof: 'slate', win: 0 });
    s.house({ L, D: 23, H: 20 + e, R: 14, wall: 'dressed', roof: 'slate', win: 2 });
    if (e > 1) s.tower({ x: -L / 2 - 8, y: 1, W: 21, H: 42 + e * 5, a: 0, wall: 'dressed' }); else { s.box({ x: -L / 2 + 2, z: 30, L: 5, D: 7, H: 10, wall: 'dressed', shade: 0 }); }
    for (const [x, y] of [[-20, 24], [-8, 28], [8, 25], [22, 30]]) s.box({ x, y, L: 2.6, D: 1.4, H: 4, shade: 0 });
  },
  hall(s, e) {
    if (e === 0) { // a timber hall, before anyone needed walls
      s.house({ L: 48, D: 23, H: 12, R: 17, wall: 'timber', roof: 'thatch' });
      s.house({ x: -36, y: 10, L: 18, D: 14, H: 8, R: 8, wall: 'wattle', roof: 'thatch', win: 0 }); return;
    }
    const w = 62 + e * 12, d = 42 + e * 5;
    s.wall([[-w, -d], [w, -d]], 13); s.wall([[-w, -d], [-w, d]], 13);
    s.tower({ x: -22, y: -14, W: 27 + e * 2, H: 50 + e * 5, a: 0.06, wall: e > 2 ? 'dressed' : 'stone', cap: e > 1 });
    if (e > 1) s.house({ x: 25, y: -16, L: 58, D: 25, H: 17, R: 16, wall: e > 2 ? 'lime' : 'stone', roof: 'slate', win: 2, chimney: 0.55 });
    else s.house({ x: 22, y: -12, L: 40, D: 21, H: 11, R: 14, wall: 'timber', roof: 'thatch' });
    if (e > 2) s.house({ x: 52, y: 16, L: 40, D: 22, H: 17, R: 14, a: 1.5, wall: 'lime', roof: 'slate', win: 2, chimney: -0.7 });
    s.house({ x: -42, y: 22, L: 28, D: 15, H: 9, R: 9, a: 0.02, wall: 'stone', roof: e > 1 ? 'slate' : 'thatch', win: 0 });
    s.wall([[w, -d], [w, d]], 13); s.wall([[-w, d], [-12, d]], 13); s.wall([[12, d], [w, d]], 13);
    if (e > 1) s.house({ x: 0, y: d, L: 24, D: 13, H: 15, R: 9, wall: 'dressed', roof: 'slate', win: 0 });
  },
  bakehouse(s, e) { const [w, r] = fabric(Math.max(1, e), 1); s.house({ L: 28, D: 18, H: 12, R: 9, a: 0.24, wall: w, roof: r, chimney: 0.85 }); s.cone(21, 6, 15, 11, '#b98a63'); },
  smithy(s, e) {
    s.house({ L: 30, D: 19, H: 13, R: 9, wall: 'stone', roof: e > 1 ? 'slate' : 'board', chimney: -0.8, win: 0 });
    const g = s.g, q = s.scr([1, 11, 4]), w = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], 9); w.addColorStop(0, '#ffcf6b'); w.addColorStop(0.4, '#e0762e'); w.addColorStop(1, 'rgba(224,118,46,0)');
    g.fillStyle = w; g.fillRect(q[0] - 9, q[1] - 9, 18, 18);
  },
  bloomery(s, e) {
    s.house({ x: -8, y: -16, L: 40, D: 20, H: 9, R: 11, wall: 'stone', roof: e > 1 ? 'slate' : 'board', win: 0 });
    s.cone(-20, 14, 17, 25, '#a8694a'); if (e > 1) s.cone(3, 17, 17, 25, '#a8694a'); s.cone(29, 13, 26, 15, '#4b4643');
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
    if (e > 1) [[-34, 12, '#b5493a'], [-31, -13, '#e2b61f'], [31, 15, '#3f6a8a'], [33, -12, '#ece8da']].forEach(([x, y, c]) => stall(s, x, y, c));
  },
  beacon(s) { s.cone(0, 0, 15, 11, '#90948f'); for (const x of [-4, 0, 4]) s.ink([x, -8], [x * 0.3, -20], 1.4, 0.8); },
};
function cross(s, x, y, z) { const p = s.scr([x, y, z]); s.ink(p, [p[0], p[1] - 7], 1.3); s.ink([p[0] - 2.6, p[1] - 4.6], [p[0] + 2.6, p[1] - 4.6], 1.2); }
function stall(s, x, y, c) {
  for (const d of [-8, 8]) s.ink(s.scr([x + d, y, 0]), s.scr([x + d, y, 10]), 1, 0.8);
  s.face([[x - 10, y - 6, 13], [x + 10, y - 6, 13], [x + 10, y + 6, 9], [x - 10, y + 6, 9]], [x, y, 0], c, null, 1); s.box({ x, y: y + 2, L: 15, D: 5, H: 4, wall: 'timber', shade: 0 });
}
/** A mill wheel, turning only when the mill has work. */
function wheel(g, x, y, r, t) {
  g.save(); g.translate(x, y); g.scale(0.62, 1); g.strokeStyle = '#4a3a28'; g.lineWidth = 2.4; g.fillStyle = 'rgba(40,34,28,.32)';
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke(); g.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) { const a = t + i * 0.785; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke(); g.fillStyle = '#6b5438'; g.save(); g.rotate(a); g.fillRect(r - 2, -1.4, 5, 2.8); g.restore(); }
  g.restore();
}

/* Trees: ink and wash, by kind and season (0 spring, 1 summer, 2 autumn, 3 winter). */
const LEAF = { oak: ['#8fa653', '#5d7f3f', '#b9812f'], ash: ['#a7b865', '#77934a', '#cda43e'], birch: ['#b3c073', '#8ba357', '#dbb23c'], thorn: ['#e8e6d8', '#64803f', '#9a4b32'] };
function tree(g, kind, seed, season) {
  const r = stream(seed), s = new Sketch(g, seed + 5, season), h = kind === 'thorn' ? 13 : 24 + r() * 10, w = kind === 'thorn' ? 9 : kind === 'birch' ? 8 : 13;
  g.fillStyle = 'rgba(38,48,66,.22)'; g.beginPath(); g.ellipse(h * 0.3, 1, w * 1.15, w * 0.4, 0, 0, 7); g.fill();
  const trunk = kind === 'birch' ? '#d9d7cc' : '#5c4a37'; g.strokeStyle = trunk; g.lineWidth = kind === 'oak' ? 3 : 1.8; g.beginPath(); g.moveTo(0, 1); g.lineTo(0, -h * 0.5); g.stroke();
  if (season === 3) {
    const limb = (x, y, a, l, d) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.strokeStyle = trunk === '#d9d7cc' ? '#8d8a82' : '#54473a'; g.lineWidth = d * 0.55; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (d > 1) for (const k of [-0.5, 0.05, 0.55]) limb(X, Y, a + k + (r() - 0.5) * 0.3, l * 0.66, d - 1); };
    limb(0, -h * 0.4, -1.57, h * 0.28, 4); return;
  }
  const c = LEAF[kind][season], n = kind === 'thorn' ? 4 : 8;
  for (let i = 0; i < n; i++) { const a = i * 2.4, q = i / n, x = Math.cos(a) * w * 0.55 * (1 - q * 0.5), y = -h * (0.42 + q * 0.42) + Math.sin(a) * 2; s.blob(x, y, w * (0.62 - q * 0.16), w * (0.5 - q * 0.12), c, 0.86 + q * 0.2 - (x > 2 ? 0.13 : 0)); }
  for (let i = 0; i < 9; i++) { const x = (r() - 0.35) * w * 1.3, y = -h * (0.35 + r() * 0.5); g.strokeStyle = INK; g.globalAlpha = 0.42; g.lineWidth = 0.6; g.beginPath(); g.arc(x, y, 1.7 + r() * 1.5, 0.2, 2.6); g.stroke(); }
  g.globalAlpha = 1;
}
function sheep(g, x, y, flip = 0) {
  g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.fillStyle = 'rgba(38,48,66,.22)'; g.fillRect(-3, 0, 8, 1.2);
  g.strokeStyle = '#34322f'; g.lineWidth = 0.7; for (const d of [-2, 2]) { g.beginPath(); g.moveTo(d, -1.5); g.lineTo(d, 1); g.stroke(); }
  g.fillStyle = '#e9e5d8'; g.beginPath(); g.ellipse(0, -3, 3.8, 2.5, 0, 0, 7); g.fill(); g.lineWidth = 0.45; g.stroke(); g.fillStyle = '#4b4742'; g.beginPath(); g.ellipse(4, -3.6, 1.5, 1.2, 0.4, 0, 7); g.fill(); g.restore();
}
function cow(g, x, y, c = '#3b332d', flip = 0) {
  g.save(); g.translate(x, y); if (flip) g.scale(-1, 1); g.fillStyle = 'rgba(38,48,66,.22)'; g.fillRect(-6, 0, 15, 1.6); g.fillStyle = c;
  for (const d of [-5, -3, 3, 5]) g.fillRect(d, -4, 1.3, 5); g.beginPath(); g.ellipse(0, -6, 7, 3.4, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(8, -8, 2.7, 1.9, 0.4, 0, 7); g.fill();
  g.strokeStyle = '#e4dcc6'; g.lineWidth = 0.8; g.beginPath(); g.arc(7.6, -11, 1.8, 0.5, 2.7); g.stroke(); g.restore();
}

/* People. `load` is what is truly on the back; `phase` is the step; a man with no work sits. */
const LOADS = ['log', 'sack', 'fleece', 'peat', 'cloth', 'iron'];
function person(g, { x = 0, y = 0, dir = 1, phase = 0, coat = '#7c5a3c', hood = '#8b3a2e', load = null, arm = null, sit = 0, k = 1 }) {
  g.save(); g.translate(x, y); g.scale(dir * k, k);
  g.fillStyle = 'rgba(38,48,66,.28)'; g.beginPath(); g.ellipse(2, 0.4, 4.6, 1.5, 0, 0, 7); g.fill();
  const st = Math.sin(phase) * 2.3; g.strokeStyle = '#39332d'; g.lineWidth = 1.5; g.lineCap = 'round';
  if (sit) { g.translate(0, 3); g.beginPath(); g.moveTo(0, -5); g.lineTo(4, -4.4); g.lineTo(4.4, -2.6); g.stroke(); }
  else { g.beginPath(); g.moveTo(-0.5, -5); g.lineTo(-0.5 - st, 0); g.moveTo(0.5, -5); g.lineTo(0.5 + st, 0); g.stroke(); }
  if (arm === 'bill') { g.strokeStyle = '#6b5438'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(4, -1); g.lineTo(4, -22); g.stroke(); g.fillStyle = '#b9c0c2'; g.beginPath(); g.moveTo(3.4, -21); g.lineTo(7, -23); g.lineTo(4.6, -25); g.lineTo(4.2, -28); g.lineTo(3.4, -24); g.fill(); }
  g.fillStyle = coat; g.beginPath(); g.moveTo(-2.2, -12); g.lineTo(2.1, -12); g.lineTo(3.1, -4); g.lineTo(-3.2, -4); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.5; g.stroke();
  g.fillStyle = 'rgba(255,250,230,.2)'; g.fillRect(-2.6, -11.6, 1.6, 7);
  g.fillStyle = '#d9ad86'; g.beginPath(); g.arc(0.7, -14, 1.9, 0, 7); g.fill();
  if (arm) { g.fillStyle = '#a9b2b5'; g.beginPath(); g.arc(0.5, -14.6, 2.3, 3, 6.5); g.fill(); g.stroke(); } else { g.fillStyle = hood; g.beginPath(); g.arc(0, -14.2, 2.4, 2, 5.9); g.lineTo(-3, -11.2); g.fill(); }
  if (arm === 'bow') { g.strokeStyle = '#7a5a2e'; g.lineWidth = 1; g.beginPath(); g.arc(1, -10, 7.4, -1.15, 1.15); g.stroke(); g.lineWidth = 0.35; g.beginPath(); g.moveTo(4, -16.8); g.lineTo(4, -3.2); g.stroke(); }
  drawLoad(g, load, -1.5, -12.6); g.restore();
}
function drawLoad(g, load, x, y) {
  if (!load) return; g.strokeStyle = INK; g.lineWidth = 0.55;
  const box = (c, w, h, r = 1) => { g.fillStyle = c; g.beginPath(); g.roundRect(x - w / 2, y - h, w, h, r); g.fill(); g.stroke(); };
  if (load === 'log') { box('#8a6a44', 15, 3.2, 1.6); g.fillStyle = '#d8b987'; g.beginPath(); g.ellipse(x + 7, y - 1.6, 1.1, 1.6, 0, 0, 7); g.fill(); g.stroke(); }
  if (load === 'sack') box('#dccba0', 6.4, 7, 2.6);
  if (load === 'fleece') { g.fillStyle = '#f0ece0'; g.beginPath(); g.ellipse(x, y - 3, 5, 3.6, 0, 0, 7); g.fill(); g.stroke(); }
  if (load === 'peat') { box('#4a382a', 7, 3); g.beginPath(); y -= 3; box('#5a4432', 6, 2.8); }
  if (load === 'cloth') { box('#3f6a8a', 9, 4.4, 2); g.beginPath(); g.arc(x + 3.4, y - 2.2, 1.1, 0, 7); g.stroke(); }
  if (load === 'iron') { box('#59646a', 8, 2.4, 0.4); y -= 2.4; box('#6d7a80', 6.4, 2.2, 0.4); }
}
function pony(g, x, y, dir, phase, loads) {
  g.save(); g.translate(x, y); g.scale(dir, 1); g.fillStyle = 'rgba(38,48,66,.26)'; g.beginPath(); g.ellipse(1, 0.5, 10, 2, 0, 0, 7); g.fill();
  g.strokeStyle = '#3a2a20'; g.lineWidth = 1.6; [-5, -3.4, 4, 5.6].forEach((d, i) => { const q = Math.sin(phase + i * 1.7) * 1.9; g.beginPath(); g.moveTo(d, -6); g.lineTo(d + q, 0); g.stroke(); });
  g.fillStyle = '#4a3428'; g.beginPath(); g.ellipse(0, -8, 8, 3.8, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(5, -9); g.lineTo(10, -16); g.lineTo(14, -13.6); g.lineTo(9, -7); g.fill();
  g.strokeStyle = '#241a15'; g.lineWidth = 2; g.beginPath(); g.moveTo(5.5, -11.5); g.lineTo(9.6, -16.4); g.moveTo(-8, -9); g.lineTo(-10, -3); g.stroke();
  drawLoad(g, loads[0], -2.5, -9); drawLoad(g, loads[1], 3, -8.6); g.restore();
}
