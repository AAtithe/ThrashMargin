/*
 * The dale: one valley, four dates, four seasons. Ground is a height field painted pixel by pixel as
 * wash, then fields, walls and roads in ink. Things standing on it are sprites sorted by depth, so a
 * carrier passes behind the church. (x, n) places a thing: n is its distance north of the river.
 */
const W = 2400, H = 1010, TOP = 330, FULL = H + TOP;
const YEARS = [1345, 1388, 1437, 1485], SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const smooth = t => (t = Math.max(0, Math.min(1, t)), t * t * (3 - 2 * t));
const NOISE = (() => { const r = stream(77), a = new Float32Array(65536); for (let i = 0; i < a.length; i++) a[i] = r(); return a; })();
const noise = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (p, q) => NOISE[((q & 255) << 8) | (p & 255)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
const fbm = (x, y) => noise(x, y) * 0.52 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.14 + noise(x * 8.7, y * 8.7) * 0.07;
const river = x => 505 + 58 * Math.sin(x * 0.0031 + 0.7) + 24 * Math.sin(x * 0.0083);
const beckX = y => 1040 + 26 * Math.sin(y * 0.021) + 12 * Math.sin(y * 0.05);
function rawHeight(x, y) {
  const n = river(x) - y; let h = (noise(x * 0.012, y * 0.02) - 0.5) * 5;
  if (n > 195) {
    const up = n - 195, big = 0.62 + 0.85 * noise(x * 0.0031 + 3, 2.5), ridge = 1 - Math.abs(2 * fbm(x * 0.0066, y * 0.011) - 1);
    h += big * 205 * (1 - Math.exp(-((up / 165) ** 1.7))) + (ridge - 0.6) * 125 * smooth(up / 200);
    const g = x - beckX(y); h -= 30 * smooth(up / 90) * Math.exp(-((g / 34) ** 2));
  } else if (n < -150) h += (30 + 60 * fbm(x * 0.006, y * 0.01)) * smooth((-n - 150) / 210);
  const bank = Math.abs(n) - tarn(x); if (bank < 26) h -= 7 * smooth(1 - bank / 26);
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

/* Colour by season: water, floor, intake, bracken, high fell, crag, sky top, sky foot. */
const TINT = [
  ['#7f9fa8', '#93a95a', '#a3ac62', '#a58a56', '#8f9668', '#8d9291', '#a9c0cc', '#eef0e6'],
  ['#6f96a4', '#7c9a4c', '#8fa355', '#6f8a49', '#8a8f62', '#878d8d', '#8fb2c6', '#f1eedd'],
  ['#6d8b96', '#98a054', '#a79a55', '#b0713a', '#8d7450', '#868787', '#a3b1b8', '#f3e3c4'],
  ['#6b7f8a', '#c3c9b8', '#d5d9d2', '#c0b3a0', '#eef1f2', '#8b9196', '#aab7c4', '#e9edef'],
].map(r => r.map(hex));
function paintGround(season) {
  const c = document.createElement('canvas'); c.width = W; c.height = FULL;
  const g = c.getContext('2d'), img = g.createImageData(W, FULL), px = new Uint32Array(img.data.buffer), [water, floor, intake, brack, high, crag, skyA, skyB] = TINT[season];
  for (let y = 0; y < FULL; y++) for (let x = 0; x < W; x++) {
    const cl = smooth((fbm(x * 0.004, y * 0.013 + 40) - 0.46) * 4) * 0.55, s = mix(mix(skyA, skyB, Math.min(1, y / 300)), [255, 254, 250], cl);
    px[y * W + x] = 0xff000000 | (s[2] << 16) | (s[1] << 8) | s[0]; if (y > TOP + 4) break;
  }
  const col = [0, 0, 0], put = (t, k) => { col[0] += (t[0] - col[0]) * k; col[1] += (t[1] - col[1]) * k; col[2] += (t[2] - col[2]) * k; };
  for (let x = 0; x < W; x++) {
    const ry = river(x), half = tarn(x); let hh = height(x, 0);
    for (let y = 0; y < H; y++) {
      const next = height(x, y + 1), hx = height(x + 3, y) - height(x - 3, y), hy = (height(x, y + 3) - height(x, y - 3));
      const n = ry - y, w = lerpF(WASH, x, y), wet = Math.abs(n) < half + (w - 0.5) * 8, grain = NOISE[((y & 255) << 8) | (x & 255)] - 0.5;
      const slope = Math.hypot(hx, hy) / 6, up = hh + (w - 0.5) * 70;
      col[0] = floor[0]; col[1] = floor[1]; col[2] = floor[2];
      if (wet) { col[0] = water[0]; col[1] = water[1]; col[2] = water[2]; put([232, 240, 238], 0.34 * smooth((noise(x * 0.016, y * 0.16) - 0.5) * 4) + 0.16 * smooth(1 - (half - Math.abs(n)) / 5)); }
      else {
        put(intake, smooth((up - 8) / 38)); put(brack, smooth((up - 62) / 55)); put(high, smooth((up - 140) / 60));
        put(crag, smooth((slope - 1.02 + (w - 0.5) * 1.5) * 2.2) * smooth((hh - 55) / 45) * 0.8);
        if (Math.abs(x - beckX(y)) < 2.4 && n > 0) put([198, 216, 220], 0.85);
        if (season === 3) put([240, 243, 245], smooth((up - 95) / 80) * smooth(1.35 - slope) * 0.8);
        const lit = 1 + Math.max(-0.42, Math.min(0.3, (hx * 0.105 + hy * 0.03) * smooth(hh / 40 + 0.12))) + (w - 0.5) * 0.34 + grain * 0.07;
        if (lit > 1) put([255, 251, 232], (lit - 1) * 0.75); else put([44, 58, 78], (1 - lit) * 0.85);
        const far = smooth((n - 230) / 270) * 0.62; put(skyB, far * 0.62); put(skyA, far * 0.4);
      }
      const v = 0xff000000 | (Math.max(0, Math.min(255, col[2])) << 16) | (Math.max(0, Math.min(255, col[1])) << 8) | Math.max(0, Math.min(255, col[0]));
      const a = Math.round(y - hh + TOP), b = Math.max(a + 1, Math.round(y + 1 - next + TOP)); for (let q = a; q < b && q < FULL; q++) if (q >= 0) px[q * W + x] = v;
      hh = next;
    }
  }
  g.putImageData(img, 0, 0);
  // Pen hatching down the fells: the line half of pen and wash.
  const r = stream(31); g.strokeStyle = INK;
  for (let i = 0; i < 9000; i++) {
    const x = r() * W, y = r() * H, n = river(x) - y; if (n < 200) continue;
    const hx = height(x + 4, y) - height(x - 4, y), hy = height(x, y + 4) - height(x, y - 4), s = Math.hypot(hx, hy) / 8; if (s < 0.6 || r() > s) continue;
    const l = 3 + s * 4, X = x - hx / 8 / s * l, Y = y - hy / 8 / s * l; if (y - height(x, y) > y + 12 - height(x, y + 12)) continue;
    g.globalAlpha = Math.min(0.34, s * 0.22) * (1 - smooth((n - 230) / 270) * 0.55); g.lineWidth = 0.7; g.beginPath(); g.moveTo(x, y - height(x, y) + TOP); g.lineTo(X, Y - height(X, Y) + TOP); g.stroke();
  }
  g.globalAlpha = 1; return c;
}

/* What stands where, and since when. */
const PLACES = [
  ['mill', 1080, 118, 0, 'Beck mill'], ['cross', 1262, 104, 1, 'Market cross'], ['church', 1420, 142, 0, 'St Catherine’s'], ['hall', 1650, 150, 0, 'Dalegarth'],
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
  const room = { hall: [100, 74], farm: [62, 42], church: [72, 44], cross: [58, 36], fulling: [54, 46], barn: [52, 32], byre: [52, 28], bloomery: [58, 38], mill: [54, 34] };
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
const buildingSprite = (k, e, v, season) => { const big = k === 'hall' ? 135 : 80; return sprite(`${k}/${e}/${v}/${season}`, big, big, k === 'hall' ? 56 : 44, g => BUILD[k](new Sketch(g, v * 13 + e + 3, season), e, v)); };

/** One dated, seasoned dale, ready to draw. */
const grounds = [];
function makeScene(e, season) {
  const base = grounds[season] ||= paintGround(season), K = 1.5, ground = document.createElement('canvas'); ground.width = W * K; ground.height = FULL * K;
  const g = ground.getContext('2d'); g.scale(K, K); g.imageSmoothingQuality = 'high'; g.drawImage(base, 0, 0, W, FULL);
  const items = [], r = stream(900), roads = eraRoads(e), S = new Sketch(g, 11, season);
  // Fields: ridge and furrow in the season's colour.
  const crop = [['#8c7049', '#a3b45a'], ['#a9b457', '#c3b750'], ['#d0ae55', '#b98f4f'], ['#b8ab93', '#dfe2de']][season];
  FIELDS.filter(f => f[3] <= e).forEach(([x, n, w], i) => {
    const wd = 52, P = (u, v) => at(x + u * w + (v - 0.5) * 9, n + v * wd).slice(0, 2), q = [P(0, 0), P(1, 0), P(1, 1), P(0, 1)];
    g.fillStyle = crop[i % 2]; g.globalAlpha = 0.82; g.beginPath(); q.forEach((p, j) => (j ? g.lineTo(...p) : g.moveTo(...p))); g.fill(); g.globalAlpha = 1;
    for (let u = 0.04; u < 1; u += 4.4 / w) S.ink(P(u, 0), P(u, 1), 0.6, 0.3);
    const dry = (a, b) => { for (let k = 0; k < 6; k++) { const p = [a[0] + (b[0] - a[0]) * k / 6, a[1] + (b[1] - a[1]) * k / 6], z = [a[0] + (b[0] - a[0]) * (k + 1) / 6, a[1] + (b[1] - a[1]) * (k + 1) / 6]; dyke(g, S, p, z, season); } };
    if (e) q.forEach((p, j) => dry(p, q[(j + 1) % 4])); else q.forEach((p, j) => S.ink(p, q[(j + 1) % 4], 0.8, 0.45));
  });
  if (e) { // the trodden court inside the walls
    const q = at(1650, 150), w = 62 + e * 12, d = (42 + e * 5) * FY; g.fillStyle = season === 3 ? '#dcdcd2' : '#b9a877'; g.globalAlpha = 0.75; g.fillRect(q[0] - w, q[1] - d, w * 2, d * 2); g.globalAlpha = 1;
  }
  if (e) for (let x = e > 1 ? 180 : 620; x < (e > 1 ? 2280 : 1700); x += 16) { if (Math.abs(x - 1040) < 18) continue; const n = t => 212 + 16 * Math.sin(t * 0.011) + 7 * Math.sin(t * 0.04); dyke(g, S, at(x, n(x)), at(x + 16, n(x + 16)), season); }
  // Roads.
  const curve = s => { const a = at(...s[0]), b = at(...s[1]); g.beginPath(); g.moveTo(a[0], a[1]); for (let t = 0.2; t <= 1.01; t += 0.2) { const p = at(s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t); g.lineTo(p[0], p[1]); } g.stroke(); };
  g.lineCap = g.lineJoin = 'round'; const wide = e > 1 ? 9 : e ? 7 : 4.6;
  for (const [w, c, a] of [[wide + 1.8, INK, 0.34], [wide, season === 3 ? '#dedbd0' : e > 1 ? '#cdc4ab' : '#b8a176', 1], [wide * 0.35, season === 3 ? '#cfc9b8' : e > 1 ? '#ded7c2' : '#a48a5e', 0.7]]) { g.lineWidth = w; g.strokeStyle = c; g.globalAlpha = a; roads.forEach(curve); }
  g.globalAlpha = 1;
  if (e > 1) roads.forEach(s => { for (let i = 0; i < 9; i++) { const t = r(), p = at(s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t); g.fillStyle = INK; g.globalAlpha = 0.25; g.fillRect(p[0] + (r() - 0.5) * wide * 0.9, p[1] + (r() - 0.5) * 4, 1.5, 0.9); } }); g.globalAlpha = 1;
  // The crossing: a ford, then timber, then stone arches.
  const f = at(1252, 18), t = at(1254, -20);
  if (!e) for (let i = 0; i < 7; i++) S.blob(f[0] + (i % 2) * 3 - 1, f[1] + (t[1] - f[1]) * (i + 0.5) / 7, 4, 2.2, '#a4a8a3'); else bridge(g, S, f, t, e, season);
  // Standing things.
  const add = (o, x, n) => { const p = at(x, n); items.push({ ...o, x: p[0], y: p[1], z: p[2] }); };
  PLACES.filter(p => p.from <= e).forEach(p => add({ s: buildingSprite(p.k, e, p.id, season), p }, p.x, p.n));
  const homes = COTS.filter(c => c.from <= e).slice(0, HOUSES[e]);
  homes.forEach((c, i) => { const v = COTS.indexOf(c); add({ s: buildingSprite('cottage', i < HOUSES[0] || (v * 7) % 4 ? e : Math.max(0, e - 1), v % 24, season), p: { k: 'cottage', name: i < 6 ? 'One of the first six' : 'Cottage', v, first: i < 6 } }, c.x, c.n); });
  const solid = items.filter(i => i.p && i.p.k !== 'beacon').map(i => [i.x, i.z, i.p.k === 'hall' ? 96 : i.p.k === 'cottage' ? 26 : 56]);
  const clear = (x, y, pad) => !solid.some(o => Math.abs(o[0] - x) < o[2] * pad && Math.abs(o[1] - y) < o[2] * pad * 0.75) && !roads.some(([a, b]) => { for (let q = 0; q <= 1; q += 0.25) { const X = a[0] + (b[0] - a[0]) * q, N = a[1] + (b[1] - a[1]) * q; if (Math.abs(X - x) < 20 && Math.abs(river(X) - N - y) < 17) return true; } return false; }) && !FIELDS.some(f => { const n = river(x) - y; return f[3] <= e && x > f[0] - 8 && x < f[0] + f[2] + 8 && n > f[1] - 8 && n < f[1] + 62; });
  const rt = stream(404);
  for (let i = 0; i < 2600; i++) {
    const x = rt() * W, y = rt() * H, n = river(x) - y, w = lerpF(WASH, x, y), pick = rt(), v = i % 10, keep = rt(); if (Math.abs(n) < tarn(x) + 10) continue;
    let p = 0;
    if (n < -170) p = 0.62 * smooth((w - 0.36) * 5); else if (n > 205 && n < 360) p = (Math.abs(x - beckX(y)) < 90 ? 0.55 : 0.2 * smooth((w - 0.5) * 6)) * (height(x, y) < 150 ? 1 : 0.15); else if (n <= 205) p = Math.abs(n) < tarn(x) + 26 ? 0.3 : [0.42, 0.2, 0.1, 0.07][e] * smooth((w - 0.35) * 4);
    if (n > 205 && e > 1) p *= 0.6; if (keep > p || !clear(x, y, 1)) continue;
    const kind = n > 330 ? 'thorn' : n > 200 ? (pick < 0.5 ? 'birch' : 'thorn') : pick < 0.5 ? 'oak' : pick < 0.75 ? 'ash' : pick < 0.9 ? 'birch' : 'thorn';
    items.push({ s: sprite(`${kind}/${v}/${season}`, 34, 48, 8, q => tree(q, kind, v + 3, season)), x, y: y - height(x, y) + TOP, z: y, tree: 1 });
  }
  const beasts = [10, 60, 95, 120][e];
  for (let i = 0; i < beasts; i++) { const cx = [1300, 1140, 1900, 1560, 760][i % 5], x = cx + (rt() - 0.5) * 190, n = 226 + rt() * 100, y = river(x) - n; items.push({ beast: sheep, x, y: y - height(x, y) + TOP, z: y, f: i % 2 }); }
  if (e) for (let i = 0; i < 5 + e * 3; i++) { const x = 1290 + rt() * 170, n = -128 - rt() * 34, y = river(x) - n; if (clear(x, y, 0.8)) items.push({ beast: cow, x, y: y - height(x, y) + TOP, z: y, f: i % 2 }); }
  // Flags, and the carriers who own the road between each pair.
  const flags = new Map(); roads.forEach(s => s.forEach(p => { const k = p.join(); if (!flags.has(k)) { const q = at(...p); flags.set(k, { flag: 1, x: q[0], y: q[1], z: q[2] + 1, pile: 0, id: flags.size }); } }));
  const legs = roads.map((s, i) => { const trunk = i < 14, load = Math.min(1.15, (trunk ? [0.2, 0.55, 0.8, 0.92][e] : 0.32) + (r() - 0.5) * 0.3); flags.get(s[0].join()).pile = Math.max(flags.get(s[0].join()).pile, Math.floor(load * 5.4 * (0.5 + r() * 0.6))); return { a: s[0], b: s[1], load, pony: e > 1 && load > 0.78, off: r() * 9, len: Math.hypot(s[0][0] - s[1][0], s[0][1] - s[1][1]), idle: load < 0.22, kind: Math.floor(r() * (e > 1 ? 6 : e ? 5 : 2)), kind2: Math.floor(r() * 4) }; });
  items.push(...flags.values()); items.sort((a, b) => a.z - b.z);
  return { e, season, ground, items, legs, homes: homes.length };
}
function dyke(g, S, a, b, season) { const h = 4.2; g.fillStyle = season === 3 ? '#cdd2d2' : '#a5a99e'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(b[0], b[1] - h); g.lineTo(a[0], a[1] - h); g.fill(); S.ink([a[0], a[1] - h], [b[0], b[1] - h], 0.9, 0.7); S.ink(a, b, 0.6, 0.45); for (let i = 1; i < 3; i++) S.ink([a[0] + (b[0] - a[0]) * i / 3, a[1] + (b[1] - a[1]) * i / 3 - h], [a[0] + (b[0] - a[0]) * i / 3 + 0.5, a[1] + (b[1] - a[1]) * i / 3 - 1], 0.45, 0.4); }
function bridge(g, S, a, b, e, season) {
  const w = e > 1 ? 8 : 6, n = 14, P = (t, s) => [a[0] + (b[0] - a[0]) * t + s * w, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * (e > 1 ? 12 : 5)];
  g.fillStyle = 'rgba(30,44,58,.35)'; g.fillRect(a[0] - w + 5, a[1] + 4, w * 2 + 6, b[1] - a[1] - 8);
  g.fillStyle = e > 1 ? '#c2bda9' : '#9a7d55'; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(...P(i / n, -1)); for (let i = n; i >= 0; i--) g.lineTo(...P(i / n, 1)); g.fill();
  if (e < 2) for (let i = 0; i <= n; i++) S.ink(P(i / n, -1), P(i / n, 1), 0.7, 0.55);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const p = P(i / n, s), q = P((i + 1) / n, s), h = 4.5; if (e > 1) { g.fillStyle = s < 0 ? '#d6d1be' : '#8f9088'; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(q[0], q[1] - h); g.lineTo(p[0], p[1] - h); g.fill(); } S.ink([p[0], p[1] - h], [q[0], q[1] - h], 0.9); S.ink(p, q, 0.5, 0.5); }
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
  const drawWalk = o => { if (!seen(o)) return; const l = o.walk, load = o.back ? (l.load > 0.6 ? LOADS[l.kind2] : null) : LOADS[l.kind]; if (l.pony) { pony(g, o.x, o.y, o.dir, t * 8 + o.i, [load, load]); person(g, { x: o.x - o.dir * 14, y: o.y, dir: o.dir, phase: t * 8 + o.i, coat: COATS[o.i % 5] }); } else person(g, { x: o.x, y: o.y, dir: o.dir, phase: t * 8 + o.i, coat: COATS[o.i % 5], hood: COATS[(o.i + 2) % 5], load: l.idle ? null : load, sit: l.idle }); };
  for (const o of sc.items) {
    while (j < walkers.length && walkers[j].z < o.z) drawWalk(walkers[j++]);
    if (!seen(o)) continue;
    if (o.flag) { flag(g, o, t); continue; }
    if (o.beast) { o.beast(g, o.x, o.y, ...(o.beast === cow ? ['#3b332d', o.f] : [o.f])); continue; }
    if (view === 'ground' && (o.tree || o.p)) g.globalAlpha = 0.5;
    g.drawImage(o.s.c, o.x - o.s.w, o.y - o.s.up, o.s.w * 2, o.s.h); g.globalAlpha = 1;
    if (!o.p) continue;
    if (o.p.k === 'mill') wheel(g, o.x - 25, o.y - 3, 12, 0.3); // out of corn, so it stands still
    if (o.p.k === 'fulling') wheel(g, o.x - 26, o.y - 8, 11, t * 1.5);
    if (o.p === picked) { g.strokeStyle = '#ffd83a'; g.lineWidth = 2.4 / cam.z + 0.6; g.beginPath(); g.ellipse(o.x, o.y, o.p.k === 'hall' ? 112 : o.p.k === 'cottage' ? 25 : 46, o.p.k === 'hall' ? 52 : o.p.k === 'cottage' ? 14 : 25, 0, 0, 7); g.stroke(); }
  }
  while (j < walkers.length) drawWalk(walkers[j++]);
  for (const o of sc.items) if (o.p && seen(o)) { const m = SMOKE[o.p.k]; if (m && o.p.k !== 'bakehouse' && (o.p.k !== 'cottage' || o.p.v % 3 === 0)) smoke(g, o.x + m[0], o.y + m[1], t + o.x, m[2], m[3]); }
}
const COATS = ['#7c5a3c', '#8b3a2e', '#3f6a8a', '#6d7a45', '#a07c3b'];
const SMOKE = { cottage: [6, -21, 0.5, '#f3f3ee'], bakehouse: [12, -30, 0.9, '#f3f3ee'], smithy: [-12, -30, 1, '#77797a'], bloomery: [29, -6, 1.5, '#5f6163'], hall: [30, -44, 0.8, '#f3f3ee'], farm: [-20, -34, 0.6, '#f3f3ee'] };
function smoke(g, x, y, t, k, c) { g.fillStyle = c; for (let i = 0; i < 8; i++) { const q = ((t * 0.16 + i / 8) % 1); g.globalAlpha = 0.34 * (1 - q) * smooth(q * 7); g.beginPath(); g.ellipse(x + q * 30 * k + Math.sin(q * 7 + i) * 2.5, y - q * 42 * k, (1.6 + q * 9) * k, (1.4 + q * 6.5) * k, 0, 0, 7); g.fill(); } g.globalAlpha = 1; }
function flag(g, o, t) { // a stone stoop with a pennant; the pile beside it is the real queue
  g.fillStyle = 'rgba(38,48,66,.25)'; g.fillRect(o.x, o.y - 0.6, 7, 1.6); g.fillStyle = '#c9ccc4'; g.strokeStyle = INK; g.lineWidth = 0.6; g.beginPath(); g.roundRect(o.x - 1.5, o.y - 9, 3, 9, 1); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(o.x, o.y - 9); g.lineTo(o.x, o.y - 18); g.stroke(); const w = Math.sin(t * 3 + o.id) * 1.2; g.fillStyle = '#2f6f9f'; g.beginPath(); g.moveTo(o.x, o.y - 18); g.quadraticCurveTo(o.x + 4, o.y - 18 + w, o.x + 8.5, o.y - 15.6 + w); g.lineTo(o.x, o.y - 13); g.fill(); g.stroke();
  for (let i = 0; i < o.pile; i++) drawLoad(g, LOADS[(o.id + i * 2) % 5], o.x + 9 + (i % 3) * 6.4 + (i > 2 ? 3 : 0), o.y + 3 - (i > 2 ? 5 : 0));
}
function siteMarks(g, sc, L, R) { // what each spot will take: big square, small square, dot, or nothing
  const s = 30; for (let n = -165; n < 330; n += 22) for (let x = Math.floor(L / s) * s; x < R; x += s) {
    const X = x + (Math.round(n / 22) & 1 ? s / 2 : 0), p = at(X, n), k = Math.hypot(height(X + 8, p[2]) - height(X - 8, p[2]), height(X, p[2] + 8) - height(X, p[2] - 8)) / 16;
    if (Math.abs(n) < tarn(X) + 12 || k > 0.62 || sc.items.some(o => o.p && Math.abs(o.x - X) < 36 && Math.abs(o.z - p[2]) < 28)) continue;
    const q = k < 0.13 ? 6.5 : k < 0.32 ? 4.2 : 0; g.fillStyle = q ? 'rgba(250,250,240,.92)' : 'rgba(38,48,66,.7)'; g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); if (q) g.rect(p[0] - q, p[1] - q * 0.6, q * 2, q * 1.2); else g.arc(p[0], p[1], 2, 0, 7); g.fill(); if (q) g.stroke();
  }
}
