/*
 * The field: companies as blocks of single figures on open ground, drawn with the same people and
 * trees as the dale. Each company's plate carries the township it was raised in.
 */
const COMPANIES = [
  { name: 'Boot', arm: 'bill', n: 34, x: 0.17, y: 0.70, coat: '#3d6c91', mood: 0.86, note: 'bills, holding' },
  { name: 'Ravenglass', arm: 'bow', n: 28, x: 0.36, y: 0.62, coat: '#3d6c91', mood: 0.92, note: 'bows, ready', pick: 1 },
  { name: 'Dalegarth', arm: 'bill', n: 40, x: 0.27, y: 0.86, coat: '#3d6c91', mood: 0.97, note: 'household men, in reserve' },
  { name: 'Sir William’s men', arm: 'bill', n: 60, x: 0.11, y: 0.50, coat: '#8d3f35', mood: 0.8, note: 'waiting on your word' },
  { name: 'Tudor', arm: 'bill', n: 56, x: 0.52, y: 0.40, coat: '#cfcaba', mood: 0.42, note: 'hard pressed', foe: 0 },
  { name: 'King Richard', arm: 'bill', n: 66, x: 0.77, y: 0.43, coat: '#6f3044', mood: 0.7, note: 'charging', foe: 1 },
  { name: 'Norfolk', arm: 'bow', n: 48, x: 0.86, y: 0.64, coat: '#ab9a74', mood: 0.6, note: 'bows, loosing', foe: 1 },
];
function drawBattle(cv) {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1); cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d'), r = stream(8), k = Math.max(0.72, Math.min(1.45, w / 900)); g.scale(d, d);
  // The ground, painted and lit as the dale's is: low hills, trodden grass and the marsh that shaped the battle.
  const gw = Math.ceil(w), gh = Math.ceil(h), c = document.createElement('canvas'); c.width = gw; c.height = gh; const q2 = c.getContext('2d'), im = q2.createImageData(gw, gh), hz = 0.27;
  const wet = (x, y) => { const a = (x / w - 0.6) / 0.17, b2 = (y / h - 0.7) / 0.1; return 1 - a * a - b2 * b2 + (noise(x * 0.02, y * 0.06) - 0.5) * 1.5; };
  for (let x = 0; x < gw; x++) {
    const far = h * (hz - 0.05 * noise(x / w * 5 + 2, 3)), near = h * (hz + 0.05 - 0.05 * noise(x / w * 4 + 9, 7));
    for (let y = 0; y < gh; y++) {
      let p; const y2 = y / h;
      if (y < far) { const cl = smooth((fbm(x * 0.004, y * 0.016 + 12) - 0.42) * 3.4); p = mix(mix([134, 153, 166], [226, 219, 199], y / far), [241, 237, 226], cl * 0.7); }
      else if (y < near) p = mix([137, 150, 146], [150, 154, 126], (y - far) / (near - far + 1));
      else {
        const s = 1 / (y2 - hz + 0.2), X = (x / w - 0.5) * s * 2.6 + 40, Y = s * 5, n1 = fbm(X, Y), n0 = fbm(X - 0.05, Y), gr = NOISE[((y & 255) << 8) | (x & 255)] - 0.5, tf = NOISE[(((y >> 1) & 255) << 8) | ((x >> 1) & 255)] - 0.5;
        p = mix([112, 120, 66], [160, 146, 92], smooth((n1 - 0.36) * 3.4)); const lit = 1.02 + (n1 - n0) * 3.2 + gr * 0.12 + tf * 0.15 + (n1 - 0.5) * 0.3;
        const m = wet(x, y); if (m > -0.3) { p = mix(p, [78, 88, 54], smooth((m + 0.3) * 2) * 0.7); if (m > 0.32) p = mix(p, [138, 155, 158], smooth((noise(x * 0.018, y * 0.09) - 0.46) * 8) * 0.85); }
        p = lit > 1 ? mix(p, [250, 236, 196], Math.min(0.45, (lit - 1) * 0.8)) : mix(p, [30, 40, 48], Math.min(0.6, (1 - lit) * 0.9)); p = mix(p, [190, 193, 180], 0.42 * (1 - smooth((y2 - hz) / 0.34)));
      }
      const k4 = (y * gw + x) * 4; im.data[k4] = p[0]; im.data[k4 + 1] = p[1]; im.data[k4 + 2] = p[2]; im.data[k4 + 3] = 255;
    }
  }
  q2.putImageData(im, 0, 0); g.drawImage(c, 0, 0, w, h);
  for (let i = 0; i < 240; i++) { const m = i < 110, x = m ? w * (0.45 + r() * 0.3) : r() * w, y = m ? h * (0.62 + r() * 0.16) : h * (0.46 + r() * 0.54); g.strokeStyle = m ? '#4f6238' : '#737a40'; g.globalAlpha = 0.6; g.lineWidth = 0.8; for (const q of [-1.6, 0, 1.6]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + q * k, y - (m ? 7 : 4) * k); g.stroke(); } } g.globalAlpha = 1;
  const trees = [[0.02, 0.4], [0.05, 0.42], [0.3, 0.375], [0.34, 0.38], [0.63, 0.35], [0.12, 0.35], [0.15, 0.355], [0.44, 0.345], [0.72, 0.35], [0.75, 0.355], [0.85, 0.36], [0.94, 0.4], [0.98, 0.43], [0.985, 0.95], [0.02, 0.99]];
  trees.forEach(([x, y], i) => { g.save(); g.translate(x * w, y * h); g.scale(k * (0.5 + y), k * (0.5 + y)); tree(g, i % 3 ? 'oak' : 'ash', i + 2, 1); g.restore(); });
  const men = [], plates = [];
  for (const c of COMPANIES) {
    const men2 = c.n * 2, cols = Math.ceil(Math.sqrt(men2 * 3)), sc = k * (0.5 + c.y * 0.62), dir = c.foe ? -1 : 1, X = c.x * w, Y = c.y * h, sp = 5.7 * sc, bw = cols * sp;
    g.fillStyle = c.pick ? 'rgba(255,216,58,.3)' : 'rgba(28,36,36,.17)'; g.strokeStyle = '#ffd83a'; g.lineWidth = 2; g.beginPath(); g.ellipse(X, Y + 2 * sc, bw * 0.66, 23 * sc, 0, 0, 7); g.fill(); if (c.pick) g.stroke();
    for (let i = 0; i < men2; i++) { const row = Math.floor(i / cols), col = i % cols; men.push({ x: X + (col - cols / 2 + 0.5 + (row % 2) * 0.5) * sp + (r() - 0.5) * 2, y: Y + (row - 2) * 5 * sc + (r() - 0.5) * 1.6, dir, coat: r() < 0.62 ? c.coat : ['#6b5c49', '#7a7262', '#585a52'][i % 3], arm: c.arm === 'bow' ? 'bow' : r() < 0.7 ? 'bill' : 'spear', k: sc * (0.94 + r() * 0.12), phase: r() * 6 }); }
    men.push({ x: X, y: Y - 13 * sc, banner: c.coat, k: sc, dir }); plates.push([X, Y - 58 * sc, c]);
  }
  men.sort((a, b) => a.y - b.y).forEach(m => {
    if (!m.banner) return person(g, m);
    g.strokeStyle = INK; g.lineWidth = 1.3 * m.k; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x, m.y - 39 * m.k); g.stroke(); g.fillStyle = m.banner; g.lineWidth = 0.7; g.beginPath(); const s = 20 * m.k; g.moveTo(m.x, m.y - 39 * m.k); g.quadraticCurveTo(m.x + s * 0.5, m.y - 43 * m.k, m.x + s, m.y - 38 * m.k); g.lineTo(m.x + s * 0.75, m.y - 32 * m.k); g.lineTo(m.x + s, m.y - 26 * m.k); g.quadraticCurveTo(m.x + s * 0.5, m.y - 30 * m.k, m.x, m.y - 25 * m.k); g.closePath(); g.fill(); g.stroke();
  });
  g.strokeStyle = INK; g.lineWidth = 0.8; g.globalAlpha = 0.6; // arrows in the air
  for (let i = 0; i < 34; i++) { const t = r(), x = w * (0.8 - t * 0.24), y = h * (0.56 - Math.sin(t * 3.1) * 0.24 + r() * 0.05), a = Math.PI + 0.75 - t * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9 * k, y - Math.sin(a) * -9 * k); g.stroke(); } g.globalAlpha = 1;
  for (const [x, y, n] of [[0.66, 0.46, 26], [0.83, 0.6, 12]]) for (let i = 0; i < n; i++) { g.fillStyle = '#d5c9ac'; g.globalAlpha = 0.045; g.beginPath(); g.ellipse(w * x + (r() - 0.5) * w * 0.17, h * y + (r() - 0.6) * 34 * k, 40 * k * (0.4 + r()), 15 * k * (0.4 + r()), 0, 0, 7); g.fill(); } g.globalAlpha = 1; // dust off the charge
  const small = w < 640; g.textBaseline = 'middle';
  for (const [x, y, c] of plates) {
    if (small && !c.pick && !['King Richard', 'Tudor', 'Boot'].includes(c.name)) continue;
    g.font = '700 14px "Alegreya Sans",sans-serif'; const t = c.name, tw = Math.max(74, g.measureText(t).width + 18), X = Math.max(4, Math.min(w - tw - 4, x - tw / 2)); g.fillStyle = c.pick ? '#ffd83a' : '#26332f'; g.beginPath(); g.roundRect(X, y - 24, tw, 27, 3); g.fill(); g.fillStyle = c.pick ? '#1c2522' : '#f5f4ea'; g.fillText(t, X + 9, y - 13);
    g.fillStyle = 'rgba(127,127,127,.6)'; g.fillRect(X + 9, y - 4, tw - 18, 3); g.fillStyle = c.pick ? '#1c2522' : c.mood > 0.6 ? '#9fd0a0' : '#ff9a7d'; g.fillRect(X + 9, y - 4, (tw - 18) * c.mood, 3);
  }
}
