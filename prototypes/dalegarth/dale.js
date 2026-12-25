/*
 * The dale: one valley, four dates, four seasons. Ground is a height field painted pixel by pixel as
 * wash, then fields, walls and roads in ink. Things standing on it are sprites sorted by depth, so a
 * carrier passes behind the church. (x, n) places a thing: n is its distance north of the river.
 */
const W = 2400, H = 1140, TOP = 250, FULL = H + TOP;
const YEARS = [1345, 1388, 1437, 1485], SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const smooth = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t));
const NOISE = (() => { const r = stream(77), a = new Float32Array(65536); for (let i = 0; i < a.length; i++) a[i] = r(); return a; })();
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (p, q) => NOISE[((q & 255) << 8) | (p & 255)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
const fbm = (x, y) => noise(x, y) * 0.52 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.14 + noise(x * 8.7, y * 8.7) * 0.07;
const river = x => 640 + 58 * Math.sin(x * 0.0031 + 0.7) + 24 * Math.sin(x * 0.0083);
const beckX = y => 1040 + 26 * Math.sin(y * 0.021) + 12 * Math.sin(y * 0.05);
/* The fells are separate hills, near ones overlapping far ones: [x, y, half width, half depth, height]. */
const FELLS = [[60, 40, 420, 210, 205], [470, 70, 330, 190, 175], [820, 20, 360, 230, 262], [1210, 60, 300, 180, 190], [1560, 10, 400, 240, 285], [1980, 50, 360, 200, 215], [2330, 30, 330, 220, 250],
  [230, 230, 250, 130, 92], [650, 250, 230, 120, 84], [1290, 235, 260, 120, 96], [1760, 245, 270, 130, 106], [2180, 235, 260, 120, 88], [930, 320, 120, 70, 26], [1500, 340, 170, 70, 30]];
function rawHeight(x, y) {
  const n = river(x) - y; let h = (noise(x * 0.012, y * 0.02) - 0.5) * 5;
  if (n > 180) {
    const wx = x + (noise(x * 0.006, y * 0.012) - 0.5) * 90, wy = y + (noise(x * 0.007 + 50, y * 0.012) - 0.5) * 50; let sum = 0;
    for (const [cx, cy, rx, ry, top] of FELLS) { const q = ((wx - cx) / rx) ** 2 + ((wy - cy) / ry) ** 2; if (q < 7) sum += (top * Math.exp(-q * 1.15)) ** 2.6; }
    const up = sum ** (1 / 2.6), rough = fbm(x * 0.012, y * 0.022) - 0.5, rock = Math.abs(noise(x * 0.034, y * 0.05) - 0.5);
    h += (up + rough * up * 0.42 + rock * smooth((up - 110) / 90) * 26) * smooth((n - 180) / 95);
    const g = x - beckX(y); h -= 24 * smooth((n - 180) / 90) * Math.exp(-((g / 30) ** 2));
  } else if (n < -150) h += (30 + 60 * fbm(x * 0.006, y * 0.01)) * smooth((-n - 150) / 210);
  const bank = Math.abs(n) - tarn(x); if (bank < 22) h -= 6 * smooth(1 - bank / 22);
  return h;
}
const tarn = x => 13 + 46 * Math.exp(-(((x - 330) / 150) ** 2)); // half the river's width, opening into a tarn
const GS = 4, GW = W / GS + 2, GH = Math.ceil(H / GS) + 2;
const HF = new Float32Array(GW * GH), WASH = new Float32Array(GW * GH);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { HF[j * GW + i] = rawHeight(i * GS, j * GS); WASH[j * GW + i] = fbm(i * 0.05, j * 0.08); }
const lerpF = (F, x, y) => {
  x = Math.max(0, Math.min(W, x)) / GS; y = Math.max(0, Math.min(H, y)) / GS; const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * GW + i;
  return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + GW] * (1 - u) + F[k + GW + 1] * u) * v;
};
const height = (x, y) => lerpF(HF, x, y);
const at = (x, n) => { const y = river(x) - n; return [x, y - height(x, y) + TOP, y]; };

/* Light on the ground, worked once: slopes toward the left are lit, hills throw a shadow to the right, hollows are dim. */
const SHADE = new Float32Array(GW * GH);
for (let j = 0; j < GH; j++) {
  let top = -99;
  for (let i = 0; i < GW; i++) {
    const k = j * GW + i, h = HF[k], q = (a, b) => HF[Math.max(0, Math.min(GH - 1, j + b)) * GW + Math.max(0, Math.min(GW - 1, i + a))];
    top = Math.max(top - GS * 0.42, h); const cast = smooth((top - h) / 16), dx = (q(2, 0) - q(-2, 0)) / (4 * GS), dy = (q(0, 1) - q(0, -1)) / (2 * GS), hollow = (q(7, 0) + q(-7, 0) + q(0, 5) + q(0, -5)) / 4 - h;
    SHADE[k] = dx * 0.62 - dy * 0.12 - cast * 0.3 - Math.max(-0.12, Math.min(0.22, hollow * 0.012));
  }
}
for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) { const k = j * GW + i; SHADE[k] = (SHADE[k] * 2 + SHADE[k - 1] + SHADE[k + 1] + SHADE[k - GW] + SHADE[k + GW]) / 6; }

/* Colour by season: water, floor, rough grass, bracken, high fell, crag, sky top, sky foot. */
const TINT = [
  ['#5e767b', '#7d8b51', '#8a8f58', '#8a7450', '#7f835e', '#7d8080', '#9fb1ba', '#dfe3dc'],
  ['#58717a', '#6e7f47', '#7d874f', '#66753f', '#7c7d58', '#797d7c', '#8ea9b8', '#dedfd2'],
  ['#566a70', '#7d804a', '#8d8250', '#87603c', '#7f6e4c', '#777877', '#9aa6ab', '#e0d6c0'],
  ['#56666e', '#a4a795', '#b0afa0', '#9b8c7a', '#c9cdce', '#777c80', '#a3afb8', '#dde1e2'],
].map(r => r.map(hex));
function paintGround(season) {
  const c = document.createElement('canvas'); c.width = W; c.height = FULL;
  const g = c.getContext('2d'), img = g.createImageData(W, FULL), px = new Uint32Array(img.data.buffer), [water, floor, rough, brack, high, crag, skyA, skyB] = TINT[season];
  for (let y = 0; y < TOP + 6; y++) for (let x = 0; x < W; x++) {
    const cl = smooth((fbm(x * 0.0032, y * 0.012 + 40) - 0.42) * 3.4), under = fbm(x * 0.0032 + 0.05, y * 0.012 + 40.12), s = mix(mix(skyA, skyB, Math.min(1, y / 240)), under > 0.6 ? [196, 201, 204] : [247, 245, 238], cl * 0.75);
    px[y * W + x] = 0xff000000 | (s[2] << 16) | (s[1] << 8) | s[0];
  }
  const N = (x, y, a) => NOISE[(((y + a) & 255) << 8) | ((x + a * 7) & 255)] - 0.5;
  let R, G, B; const put = (t, k) => { R += (t[0] - R) * k; G += (t[1] - G) * k; B += (t[2] - B) * k; }, dark = [30, 40, 48], sun = [250, 236, 196], shingle = season === 3 ? [178, 180, 176] : [150, 146, 130], snow = [232, 236, 239];
  for (let x = 0; x < W; x++) {
    const ry = river(x), half = tarn(x); let hh = height(x, 0);
    for (let y = 0; y < H; y++) {
      const next = height(x, y + 1), n = ry - y, w = lerpF(WASH, x, y), edge = Math.abs(n) - half - (w - 0.5) * 9, up = hh + (w - 0.5) * 84, grain = N(x, y, 0), tuft = N(x >> 1, y >> 1, 31), clump = N(x >> 2, y >> 2, 77), sh = lerpF(SHADE, x, y);
      R = floor[0]; G = floor[1]; B = floor[2]; let lit;
      if (edge < 0) {
        const deep = smooth(-edge / 14); R = water[0]; G = water[1]; B = water[2]; put(shingle, (1 - deep) * 0.5); put([42, 56, 58], deep * 0.32);
        const rip = noise(x * 0.03 + y * 0.01, y * 0.42); put([206, 217, 219], smooth((rip - 0.58) * 5) * (0.2 + 0.3 * deep)); if (Math.abs(x - 1253) < 46) put([226, 232, 230], smooth((noise(x * 0.12, y * 0.5) - 0.52) * 7) * 0.5); // broken water at the ford
        lit = 1 + grain * 0.05;
      } else {
        put(rough, smooth((w - 0.42) * 4) * 0.5); put(rough, smooth((up - 6) / 40)); if (up > 52) put(brack, smooth((up - 52) / 60) * smooth((noise(x * 0.016 + 8, y * 0.03) - 0.3) * 3)); put(high, smooth((up - 125) / 80));
        const rocky = hh > 70 ? noise(x * 0.028 + 20, y * 0.045) : 0, cr = !rocky ? 0 : smooth((rocky - 0.6) * 7) * smooth((hh - 70) / 90) + smooth((rocky - 0.5) * 6) * smooth((hh - 175) / 60) * 0.7;
        if (cr > 0.02) { put(crag, Math.min(0.92, cr)); put(dark, Math.min(1, cr) * smooth((noise(x * 0.16, y * 0.07) - 0.55) * 6) * 0.42); put([206, 208, 200], Math.min(1, cr) * smooth((noise(x * 0.12 + 9, y * 0.1) - 0.62) * 6) * 0.4); }
        put(shingle, smooth(1 - edge / 7) * 0.75); put([74, 78, 50], smooth(1 - Math.abs(edge - 9) / 5) * 0.28);
        const bk = Math.abs(x - beckX(y)) + clump * 1.6; if (n > 0 && bk < 6) { put(shingle, smooth((6 - bk) / 3) * 0.55); if (bk < 2.3) put([188, 203, 205], 0.8); }
        if (season === 3) put(snow, Math.min(0.9, smooth((up - 70) / 90) * (0.95 - Math.min(1, cr) * 0.65) + 0.22 * smooth((w - 0.42) * 5)));
        lit = 1.05 + sh * 1.3 + tuft * 0.13 + grain * 0.12 + clump * 0.09 + (w - 0.5) * 0.3;
      }
      if (lit > 1) put(sun, Math.min(0.5, (lit - 1) * 0.85)); else put(dark, Math.min(0.66, (1 - lit) * 0.92));
      const far = smooth((n - 250) / 400); put(skyB, far * 0.3); put(skyA, far * 0.26);
      const v = 0xff000000 | (Math.max(0, Math.min(255, B)) << 16) | (Math.max(0, Math.min(255, G)) << 8) | Math.max(0, Math.min(255, R));
      const a = Math.round(y - hh + TOP), b = Math.max(a + 1, Math.round(y + 1 - next + TOP)); for (let q = a; q < b && q < FULL; q++) if (q >= 0) px[q * W + x] = v;
      hh = next;
    }
  }
  g.putImageData(img, 0, 0); return c;
}

/* What stands where, and since when. */
const PLACES = [
  ['mill', 1080, 118, 0, 'Beck mill'], ['cross', 1262, 104, 1, 'Market cross'], ['church', 1420, 142, 0, 'St Catherine’s'], ['hall', 1660, 156, 0, 'Dalegarth'],
  ['farm', 700, 118, 0, 'Ford End farm'], ['farm', 1960, 112, 1, 'Whahouse farm'], ['farm', 960, -92, 1, 'Low Holme farm'], ['farm', 1760, -98, 2, 'Birker farm'],
  ['bakehouse', 1172, 142, 0, 'Bakehouse'], ['smithy', 1328, 32, 1, 'Smithy'], ['barn', 1500, 52, 1, 'Storehouse'], ['saw', 860, 124, 0, 'Sawpit'],
  ['fulling', 560, 112, 2, 'Fulling mill'], ['bloomery', 2130, 122, 1, 'Bloomery'], ['byre', 1340, -104, 1, 'Vaccary'], ['fold', 1240, 262, 0, 'Sheepfold'],
  ['fold', 1880, 268, 2, 'High fold'], ['peat', 2010, -112, 0, 'Peat huts'], ['beacon', 1490, 330, 1, 'Beacon'], ['barn', 2060, 34, 3, 'Tithe barn'],
].map(([k, x, n, from, name], id) => ({ k, x, n, from, name, id }));
const ROADS = [ // points as [x, n], and the date the road is first there
  [0, [[430, 66], [520, 68], [610, 70], [700, 72], [790, 72], [880, 74], [980, 76], [1080, 76], [1170, 78], [1250, 76], [1340, 78], [1420, 80], [1500, 84], [1580, 86], [1650, 86]]],
  [1, [[1650, 86], [1740, 80], [1840, 76], [1930, 72], [2030, 72], [2130, 76]]],
  [0, [[1250, 76], [1252, 24], [1254, -26], [1258, -66]]],
  [1, [[1258, -66], [1160, -62], [1060, -60], [960, -58]]], [1, [[1258, -66], [1340, -68], [1430, -66], [1520, -64]]],
  [2, [[1520, -64], [1610, -66], [1690, -66], [1760, -66], [1850, -68], [1940, -74], [2010, -80]]],
  [0, [[1250, 76], [1236, 136], [1246, 190], [1240, 232]]], [2, [[1840, 76], [1858, 140], [1868, 192], [1878, 236]]],
  [3, [[1170, 78], [1166, 118], [1110, 172], [1010, 172], [910, 170]]],
];
const FIELDS = [[600, 92, 74, 0], [780, 96, 58, 1], [440, 96, 70, 2], [1790, 98, 52, 1], [1884, 98, 40, 1], [2010, 100, 62, 2], [830, -146, 90, 1], [1050, -146, 78, 1], [1600, -150, 82, 2], [1850, -150, 70, 2], [1430, -148, 70, 2], [2200, 90, 80, 3], [330, 100, 60, 3]];
const eraRoads = e => ROADS.filter(r => r[0] <= e).flatMap(([, p]) => p.slice(1).map((q, i) => [p[i], q]));
const COTS = (() => { // where households settle: along the roads, nearest the green first
  const r = stream(5), out = [], spots = [];
  for (const [from, p] of ROADS) p.slice(1).forEach((q, i) => { const a = p[i], along = Math.abs(q[0] - a[0]) > 40; for (let t = 0.15; t < 1; t += 0.42) for (const s of [-1, 1]) for (const back of along ? [30, 58] : [34]) { const x = a[0] + (q[0] - a[0]) * t, n = a[1] + (q[1] - a[1]) * t; spots.push({ from, x: along ? x + r() * 12 - 6 : x + s * back, n: along ? n + s * back + r() * 6 : n + r() * 8, d: Math.hypot(x - 1250, (n - 76) * 1.6) + (back > 40 ? 130 : 0) + r() * 150 }); } });
  spots.sort((a, b) => a.d - b.d);
  const roads = eraRoads(3), hit = s => roads.some(([a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.n - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(s.x - a[0] - dx * t, (s.n - a[1] - dy * t) * 1.5) < 34; });
  const room = { hall: [126, 80], farm: [62, 42], church: [96, 56], cross: [58, 36], fulling: [54, 46], barn: [52, 32], byre: [52, 28], bloomery: [58, 38], mill: [54, 34] };
  for (const s of spots) {
    if (Math.abs(s.n) < 30 || s.n > 186 || s.n < -140 || hit(s) || Math.abs(s.x - 1040) < 22) continue;
    if (PLACES.some(p => { const [w, h] = room[p.k] || [44, 30]; return Math.abs(p.x - s.x) < w && Math.abs(p.n - s.n) < h; }) || out.some(o => Math.abs(o.x - s.x) < 42 && Math.abs(o.n - s.n) < 23)) continue;
    if (FIELDS.some(f => f[3] < 3 && s.x > f[0] - 20 && s.x < f[0] + f[2] + 20 && Math.abs(s.n - f[1] - 26) < 44 && s.d > 330)) continue;
    out.push(s);
  }
  return out;
})();
const HOUSES = [6, 26, 42, 200];

const SPR = 2.4, sprites = new Map();
function sprite(key, w, up, down, draw) {
  let s = sprites.get(key); if (s) return s;
  const c = document.createElement('canvas'); c.width = w * 2 * SPR; c.height = (up + down) * SPR; const g = c.getContext('2d'); g.scale(SPR, SPR); g.translate(w, up); draw(g);
  s = { c, w, up, h: up + down }; sprites.set(key, s); return s;
}
const buildingSprite = (k, e, v, season) => { const [w, up, down] = { hall: [124, 118, 74], church: [92, 100, 52] }[k] || [80, 80, 44]; return sprite(`${k}/${e}/${v}/${season}`, w, up, down, g => BUILD[k](new Sketch(g, v * 13 + e + 3, season), e, v)); };

/** One dated, seasoned dale, ready to draw. */
const grounds = [];
function makeScene(e, season) {
  const base = grounds[season] ||= paintGround(season), K = 1.5, ground = document.createElement('canvas'); ground.width = W * K; ground.height = FULL * K;
  const g = ground.getContext('2d'); g.scale(K, K); g.imageSmoothingQuality = 'high'; g.drawImage(base, 0, 0, W, FULL);
  const items = [], r = stream(900), roads = eraRoads(e), S = new Sketch(g, 11, season);
  // Grass blades and stones, drawn at full sharpness over the painted ground.
  const blade = season === 3 ? ['#6f6c55', '#e9ecec'] : season === 2 ? ['#5d5a30', '#b3a464'] : ['#4c5c2f', '#a3ad68'];
  for (let i = 0; i < 24000; i++) { const x = r() * W, y = 220 + r() * (H - 220), n = river(x) - y; if (Math.abs(n) < tarn(x) + 9) continue; const Y = y - height(x, y) + TOP, l = 1.2 + r() * 2.2; g.strokeStyle = blade[i & 1]; g.globalAlpha = 0.16 + r() * 0.2; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x, Y); g.lineTo(x + (r() - 0.4) * 1.6, Y - l); g.stroke(); }
  for (let i = 0; i < 900; i++) { const x = r() * W, n = r() < 0.4 ? (r() < 0.5 ? 1 : -1) * (tarn(x) + r() * 8) : 210 + r() * 380, y = river(x) - n; if (y < 0) continue; const Y = y - height(x, y) + TOP, q = 0.8 + r() * 2; g.globalAlpha = 0.75; g.fillStyle = 'rgba(28,36,36,.5)'; g.fillRect(x, Y, q * 1.8, q * 0.5); g.fillStyle = tone('#8d908a', 0.75 + r() * 0.4); g.beginPath(); g.ellipse(x, Y - q * 0.4, q, q * 0.6, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  // Fields: ridge and furrow, ploughed in the shallow S that an ox team leaves.
  const crop = [['#6f5b42', '#7f8d4b'], ['#86914b', '#a09a50'], ['#b0975a', '#8f7a50'], ['#8f8472', '#b9bab0']][season];
  FIELDS.filter(f => f[3] <= e).forEach(([x, n, w], i) => {
    const wd = 52, P = (u, v) => at(x + u * w + (v - 0.5) * 9 + Math.sin(v * 5.6 - 0.4) * 5, n + v * wd + Math.sin(u * 3 + i) * 3).slice(0, 2), run = (a, b, m = 9) => Array.from({ length: m + 1 }, (_, k) => P(a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m)), sides = [run([0, 0], [1, 0]), run([1, 0], [1, 1]), run([1, 1], [0, 1]), run([0, 1], [0, 0])], q = sides.flat();
    g.fillStyle = crop[i % 2]; g.globalAlpha = 0.82; g.beginPath(); q.forEach((p, j) => (j ? g.lineTo(...p) : g.moveTo(...p))); g.fill(); g.globalAlpha = 1;
    for (let u = 0.03; u < 0.99; u += 3.6 / w) for (const [du, col, al] of [[0, '#2f2a1e', 0.3], [1.7 / w, '#f0e2b0', 0.17]]) { const l = run([u + du, 0.03], [u + du, 0.97], 7); g.strokeStyle = col; g.globalAlpha = al; g.lineWidth = 1.2; g.beginPath(); l.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }
    for (let k = 0; k < w * 7; k++) { const p = P(0.02 + r() * 0.96, 0.02 + r() * 0.96); g.strokeStyle = tone(crop[i % 2], 0.65 + r() * 0.7); g.globalAlpha = 0.5; g.lineWidth = 0.55; g.beginPath(); g.moveTo(...p); g.lineTo(p[0] + 0.4, p[1] - (season === 2 || season === 1 ? 2.6 : 1.1)); g.stroke(); } g.globalAlpha = 1;
    if (e) sides.forEach(l => l.slice(1).forEach((p, k) => dyke(g, S, l[k], p, season))); else sides.forEach(l => l.slice(1).forEach((p, k) => S.ink(l[k], p, 0.8, 0.35)));
  });
  if (e) for (let x = e > 1 ? 180 : 620; x < (e > 1 ? 2280 : 1700); x += 16) { if (Math.abs(x - 1040) < 18) continue; const n = t => 212 + 16 * Math.sin(t * 0.011) + 7 * Math.sin(t * 0.04); dyke(g, S, at(x, n(x)), at(x + 16, n(x + 16)), season); }
  if (e > 1) for (const x0 of [300, 560, 830, 1420, 1700, 2010, 2230]) for (let n = 222, k = 0; n < (e > 2 ? 470 : 360); n += 11, k++) { const X = m => x0 + Math.sin(m * 0.012 + x0) * 24, a = at(X(n), n), b = at(X(n + 11), n + 11); if (b[1] < a[1]) dyke(g, S, a, b, season, 3 - k * 0.05); } // walls that climb the fell
  // Roads.
  const curve = s => { const a = at(...s[0]), b = at(...s[1]); g.beginPath(); g.moveTo(a[0], a[1]); for (let t = 0.2; t <= 1.01; t += 0.2) { const p = at(s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t); g.lineTo(p[0], p[1]); } g.stroke(); };
  g.lineCap = g.lineJoin = 'round'; const wide = e > 1 ? 9 : e ? 7 : 4.6;
  const mud = season === 3 ? ['#8b8676', '#b9b6a8', '#7a7464'] : e > 1 ? ['#8a8168', '#a89f86', '#7d745e'] : ['#7f6d4e', '#95805c', '#6d5b3f'];
  for (const [w, c, a] of [[wide + 4, mud[0], 0.22], [wide + 1.6, mud[0], 0.5], [wide, mud[1], 1]]) { g.lineWidth = w; g.strokeStyle = c; g.globalAlpha = a; roads.forEach(curve); }
  for (const s of [-1, 1]) { g.save(); g.translate(s * wide * 0.1, s * wide * 0.2); g.lineWidth = wide * 0.16; g.strokeStyle = mud[2]; g.globalAlpha = 0.6; roads.forEach(curve); g.restore(); } // wheel ruts
  roads.forEach(s => { for (let i = 0; i < 46; i++) { const t = r(), p = at(s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t); g.fillStyle = tone(mud[1], 0.6 + r() * 0.75); g.globalAlpha = 0.5; g.fillRect(p[0] + (r() - 0.5) * wide * 1.3, p[1] + (r() - 0.5) * wide * 0.9, 0.8 + r() * 1.4, 0.7); } });
  g.globalAlpha = 1;
  // The crossing: a ford, then timber, then stone arches.
  const f = at(1252, 18), t = at(1254, -20);
  if (!e) for (let i = 0; i < 7; i++) S.blob(f[0] + (i % 2) * 3 - 1, f[1] + (t[1] - f[1]) * (i + 0.5) / 7, 4, 2.2, '#83878a'); else bridge(g, S, f, t, e, season);
  // Standing things.
  const add = (o, x, n) => { const p = at(x, n); items.push({ ...o, x: p[0], y: p[1], z: p[2] }); };
  PLACES.filter(p => p.from <= e).forEach(p => add({ s: buildingSprite(p.k, e, p.id, season), p }, p.x, p.n));
  const homes = COTS.filter(c => c.from <= e).slice(0, HOUSES[e]);
  homes.forEach((c, i) => { const v = COTS.indexOf(c); add({ s: buildingSprite('cottage', i < HOUSES[0] || (v * 7) % 4 ? e : Math.max(0, e - 1), v % 24, season), p: { k: 'cottage', name: i < 6 ? 'One of the first six' : 'Cottage', v, first: i < 6 } }, c.x, c.n); });
  const solid = items.filter(i => i.p && i.p.k !== 'beacon').map(i => [i.x, i.z, i.p.k === 'hall' ? 122 : i.p.k === 'church' ? 88 : i.p.k === 'cottage' ? 26 : 56]);
  const clear = (x, y, pad) => !solid.some(o => Math.abs(o[0] - x) < o[2] * pad && Math.abs(o[1] - y) < o[2] * pad * 0.75) && !roads.some(([a, b]) => { for (let q = 0; q <= 1; q += 0.25) { const X = a[0] + (b[0] - a[0]) * q, N = a[1] + (b[1] - a[1]) * q; if (Math.abs(X - x) < 20 && Math.abs(river(X) - N - y) < 17) return true; } return false; }) && !FIELDS.some(f => { const n = river(x) - y; return f[3] <= e && x > f[0] - 8 && x < f[0] + f[2] + 8 && n > f[1] - 8 && n < f[1] + 62; });
  const rt = stream(404);
  for (let i = 0; i < 3300; i++) {
    const x = rt() * W, y = rt() * H, n = river(x) - y, w = lerpF(WASH, x, y), pick = rt(), v = i % 10, keep = rt(); if (Math.abs(n) < tarn(x) + 10) continue;
    let p = 0;
    if (n < -170) p = 0.8 * smooth((w - 0.36) * 5); else if (n > 205 && n < 360) p = (Math.abs(x - beckX(y)) < 90 ? 0.55 : 0.2 * smooth((w - 0.5) * 6)) * (height(x, y) < 150 ? 1 : 0.15); else if (n <= 205) p = Math.abs(n) < tarn(x) + 26 ? 0.3 : [0.42, 0.2, 0.12, 0.09][e] * smooth((w - 0.35) * 4);
    if (n > 205 && e > 1) p *= 0.6; if (keep > p || !clear(x, y, 1)) continue;
    const kind = n > 330 ? 'thorn' : n > 200 ? (pick < 0.5 ? 'birch' : 'thorn') : pick < 0.5 ? 'oak' : pick < 0.75 ? 'ash' : pick < 0.9 ? 'birch' : 'thorn';
    items.push({ s: sprite(`${kind}/${v}/${season}`, 40, 58, 10, q => tree(q, kind, v + 3, season)), x, y: y - height(x, y) + TOP, z: y, tree: 1 });
  }
  const beasts = [10, 60, 95, 120][e];
  for (let i = 0; i < beasts; i++) { const cx = [1300, 1140, 1900, 1560, 760][i % 5], x = cx + (rt() - 0.5) * 190, n = 226 + rt() * 100, y = river(x) - n; items.push({ beast: sheep, x, y: y - height(x, y) + TOP, z: y, f: i % 2 }); }
  if (e) for (let i = 0; i < 5 + e * 3; i++) { const x = 1290 + rt() * 170, n = -128 - rt() * 34, y = river(x) - n; if (clear(x, y, 0.8)) items.push({ beast: cow, x, y: y - height(x, y) + TOP, z: y, f: i % 2 }); }
  // Flags, and the carriers who own the road between each pair.
  const flags = new Map(); roads.forEach(s => s.forEach(p => { const k = p.join(); if (!flags.has(k)) { const q = at(...p); flags.set(k, { flag: 1, x: q[0], y: q[1], z: q[2] + 1, pile: 0, id: flags.size }); } }));
  const legs = roads.map((s, i) => { const trunk = i < 14, ford = s[1].join() === '1258,-66', load = ford ? 1.1 : Math.min(1.15, (trunk ? [0.2, 0.55, 0.8, 0.92][e] : 0.32) + (r() - 0.5) * 0.3); flags.get(s[0].join()).pile = Math.max(flags.get(s[0].join()).pile, Math.floor(load * 5.4 * (0.5 + r() * 0.6))); return { a: s[0], b: s[1], load, pony: e > 1 && load > 0.78, off: r() * 9, len: Math.hypot(s[0][0] - s[1][0], s[0][1] - s[1][1]), idle: load < 0.22, kind: Math.floor(r() * (e > 1 ? 6 : e ? 5 : 2)), kind2: Math.floor(r() * 4) }; });
  const jam = flags.get('1258,-66'); jam.pile = 8; jam.full = 1; // the oats the mill is waiting for
  items.push(...flags.values()); items.sort((a, b) => a.z - b.z);
  return { e, season, ground, items, legs, homes: homes.length };
}
function dyke(g, S, a, b, season, h = 3.8) { // a dry stone wall, stone by stone
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.2)); g.lineCap = 'butt';
  g.strokeStyle = 'rgba(28,36,36,.2)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(a[0] + 1.6, a[1] + 0.8); g.lineTo(b[0] + 1.6, b[1] + 0.8); g.stroke();
  g.fillStyle = '#4c504b'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(b[0], b[1] - h); g.lineTo(a[0], a[1] - h); g.fill(); if (Math.abs(b[0] - a[0]) < 3) { g.strokeStyle = '#6d716a'; g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1] - h / 2); g.lineTo(b[0], b[1] - h / 2); g.stroke(); }
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const t = (i + S.r() * 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - h * (v + 1) / 3; g.fillStyle = tone('#8b8e86', (v === 2 ? 1.06 : 0.82) + (S.r() - 0.5) * 0.3); g.fillRect(x - 0.3, y, 1.7, h / 3 - 0.25); }
  if (season === 3) { g.strokeStyle = '#e3e7e8'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(a[0], a[1] - h); g.lineTo(b[0], b[1] - h); g.stroke(); }
}
function bridge(g, S, a, b, e, season) {
  const w = e > 1 ? 8 : 6, n = 14, P = (t, s) => [a[0] + (b[0] - a[0]) * t + s * w, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * (e > 1 ? 12 : 5)];
  g.fillStyle = 'rgba(30,44,58,.35)'; g.fillRect(a[0] - w + 5, a[1] + 4, w * 2 + 6, b[1] - a[1] - 8);
  g.fillStyle = e > 1 ? '#a39d8a' : '#7d684a'; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(...P(i / n, -1)); for (let i = n; i >= 0; i--) g.lineTo(...P(i / n, 1)); g.fill();
  if (e < 2) for (let i = 0; i <= n; i++) S.ink(P(i / n, -1), P(i / n, 1), 0.7, 0.55);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const p = P(i / n, s), q = P((i + 1) / n, s), h = 4.5; if (e > 1) { g.fillStyle = s < 0 ? '#aba693' : '#74756d'; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(q[0], q[1] - h); g.lineTo(p[0], p[1] - h); g.fill(); } S.ink([p[0], p[1] - h], [q[0], q[1] - h], 0.9); S.ink(p, q, 0.5, 0.5); }
}

/** Draws the scene: cam is { x, y, z } with x, y the world point at the top left. */
function drawScene(g, sc, cam, w, h, t, view, picked) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.scale(cam.dpr * cam.z, cam.dpr * cam.z); g.translate(-cam.x, -cam.y);
  const vx = cam.x, vy = cam.y, vw = w / cam.z, vh = h / cam.z, K = sc.ground.width / W, L = Math.max(0, vx), Y = Math.max(0, vy), R = Math.min(W, vx + vw), B = Math.min(FULL, vy + vh);
  g.imageSmoothingQuality = 'high'; g.drawImage(sc.ground, L * K, Y * K, (R - L) * K, (B - Y) * K, L, Y, R - L, B - Y);
  if (view === 'ground') siteMarks(g, sc, L, R);
  if (view === 'load') for (const l of sc.legs) { const a = at(...l.a), b = at(...l.b); g.lineCap = 'round'; g.lineWidth = 5 + l.load * 8; g.globalAlpha = 0.88; g.strokeStyle = l.load > 0.85 ? '#c8452f' : l.load > 0.55 ? '#e2b61f' : '#3f8f8a'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.globalAlpha = 1; }
  const walkers = sc.legs.map((l, i) => {
    const T = l.len / 21, u = l.idle ? 0.5 : ((t + l.off) % (2 * T)) / T, back = u > 1, q = l.idle ? 0.5 : back ? 2 - u : u, p = at(l.a[0] + (l.b[0] - l.a[0]) * q, l.a[1] + (l.b[1] - l.a[1]) * q), arch = sc.e > 0 && Math.abs(p[0] - 1253) < 3 && Math.abs(river(p[0]) - p[2]) < 20 ? (sc.e > 1 ? 9 : 4) : 0;
    return { walk: l, x: p[0], y: p[1] - arch, z: p[2] + 2, dir: ((l.b[0] - l.a[0]) * (back ? -1 : 1)) < 0 ? -1 : 1, back, i };
  }).sort((a, b) => a.z - b.z);
  let j = 0; const seen = o => o.x > L - 140 && o.x < R + 140 && o.y > Y - 60 && o.y < B + 140;
  const size = Math.max(1, 1.24 / Math.sqrt(cam.z)); // held up as the view pulls back
  const drawWalk = o => { if (!seen(o)) return; const l = o.walk, load = o.back ? (l.load > 0.6 ? LOADS[l.kind2] : null) : LOADS[l.kind], ph = t * 8 + o.i, hood = COATS[o.i % 5]; if (l.pony) { carrier(g, o.x, o.y, o.dir, ph, null, { k: size, ponyLoads: [load || 'sack', load || 'sack'] }); carrier(g, o.x - o.dir * 15 * size, o.y, o.dir, ph, null, { k: size, hood }); } else carrier(g, o.x, o.y, o.dir, ph, l.idle ? null : load, { k: size, idle: l.idle ? 1 : 0, hood }); };
  for (const o of sc.items) {
    while (j < walkers.length && walkers[j].z < o.z) drawWalk(walkers[j++]);
    if (!seen(o)) continue;
    if (o.flag) { flag(g, o, t); continue; }
    if (o.beast) { o.beast(g, o.x, o.y, ...(o.beast === cow ? [o.f ? '#3d3530' : '#6b4a34', o.f] : [o.f])); continue; }
    if (view !== 'normal' && (o.tree || o.p)) g.globalAlpha = view === 'load' ? 0.62 : 0.5;
    g.drawImage(o.s.c, o.x - o.s.w, o.y - o.s.up, o.s.w * 2, o.s.h); g.globalAlpha = 1;
    if (!o.p) continue;
    if (o.p.k === 'mill') wheel(g, o.x - 25, o.y - 3, 12, 0.3); // out of corn, so it stands still
    if (o.p.k === 'fulling') wheel(g, o.x - 26, o.y - 8, 11, t * 1.5);
    if (o.p === picked) { g.strokeStyle = '#ffd83a'; g.lineWidth = 2.4 / cam.z + 0.6; g.beginPath(); g.ellipse(o.x, o.y, o.p.k === 'hall' ? 122 : o.p.k === 'church' ? 84 : o.p.k === 'cottage' ? 25 : 46, o.p.k === 'hall' ? 62 : o.p.k === 'church' ? 44 : o.p.k === 'cottage' ? 14 : 25, 0, 0, 7); g.stroke(); }
  }
  while (j < walkers.length) drawWalk(walkers[j++]);
  CLOUD ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d'); for (const [x, y, r] of [[128, 128, 120], [80, 120, 76], [178, 140, 74]]) { const a = q.createRadialGradient(x, y, 0, x, y, r); a.addColorStop(0, 'rgba(24,34,44,.5)'); a.addColorStop(1, 'rgba(24,34,44,0)'); q.fillStyle = a; q.fillRect(0, 0, 256, 256); } return c; })();
  if (view === 'normal') { g.globalAlpha = sc.season === 3 ? 0.16 : 0.3; for (let i = 0; i < 4; i++) g.drawImage(CLOUD, ((t * 9 + i * 830) % 3400) - 700, TOP + 60 + i * 210, 760, 270); g.globalAlpha = 1; }
  for (const o of sc.items) if (o.p && seen(o)) { const m = SMOKE[o.p.k]; if (m && o.p.k !== 'bakehouse' && (o.p.k !== 'cottage' || o.p.v % 3 === 0)) smoke(g, o.x + m[0], o.y + m[1], t + o.x, m[2], m[3]); }
}
let CLOUD;
const COATS = ['#75583f', '#7f4336', '#48667a', '#667046', '#8d7443'];
const SMOKE = { cottage: [6, -21, 0.5, '#f3f3ee'], bakehouse: [12, -30, 0.9, '#f3f3ee'], smithy: [-12, -30, 1, '#77797a'], bloomery: [29, -6, 1.5, '#5f6163'], hall: [30, -44, 0.8, '#f3f3ee'], farm: [-20, -34, 0.6, '#f3f3ee'] };
function smoke(g, x, y, t, k, c) { g.fillStyle = c; for (let i = 0; i < 8; i++) { const q = ((t * 0.16 + i / 8) % 1); g.globalAlpha = 0.34 * (1 - q) * smooth(q * 7); g.beginPath(); g.ellipse(x + q * 30 * k + Math.sin(q * 7 + i) * 2.5, y - q * 42 * k, (1.6 + q * 9) * k, (1.4 + q * 6.5) * k, 0, 0, 7); g.fill(); } g.globalAlpha = 1; }
function flag(g, o, t) { // a stone stoop and a small pennant; the pile beside it is the real queue, and a full one turns yellow
  const up = o.full ? 1.5 : 1, top = 9 + 7 * up; g.fillStyle = 'rgba(28,36,36,.25)'; g.fillRect(o.x, o.y - 0.6, 6, 1.4); g.fillStyle = '#a9aaa0'; g.strokeStyle = INK; g.lineWidth = 0.45; g.beginPath(); g.roundRect(o.x - 1.2, o.y - 8, 2.4, 8, 0.8); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(o.x, o.y - 8); g.lineTo(o.x, o.y - top); g.stroke(); const w = Math.sin(t * 3 + o.id); g.fillStyle = o.full ? '#ffd83a' : '#5a7488'; g.beginPath(); g.moveTo(o.x, o.y - top); g.quadraticCurveTo(o.x + 3 * up, o.y - top + w, o.x + 6.4 * up, o.y - top + 1.8 * up + w); g.lineTo(o.x, o.y - top + 3.8 * up); g.fill(); if (o.full) g.stroke();
  const n = o.full ? 4 : 3; for (let i = 0; i < o.pile; i++) { const r = Math.floor(i / n); g.save(); g.translate(o.x + 8 + (i % n) * 6.2 + r * 2.4, o.y + 4 - r * 5); if (o.full) g.scale(1.1, 1.1); drawLoad(g, o.full ? 'sack' : LOADS[(o.id + i * 2) % 5], 0, 0); g.restore(); }
}
function siteMarks(g, sc, L, R) { // what each spot will take: big square, small square, dot, or nothing
  const s = 30; for (let n = -165; n < 330; n += 22) for (let x = Math.floor(L / s) * s; x < R; x += s) {
    const X = x + (Math.round(n / 22) & 1 ? s / 2 : 0), p = at(X, n), k = Math.hypot(height(X + 8, p[2]) - height(X - 8, p[2]), height(X, p[2] + 8) - height(X, p[2] - 8)) / 16;
    if (Math.abs(n) < tarn(X) + 12 || k > 0.62 || sc.items.some(o => o.p && Math.abs(o.x - X) < 36 && Math.abs(o.z - p[2]) < 28)) continue;
    const q = k < 0.13 ? 6.5 : k < 0.32 ? 4.2 : 0; g.fillStyle = q ? 'rgba(250,250,240,.92)' : 'rgba(38,48,66,.7)'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); if (q) g.rect(p[0] - q, p[1] - q * 0.6, q * 2, q * 1.2); else g.arc(p[0], p[1], 2, 0, 7); g.fill(); if (q) g.stroke();
  }
}
