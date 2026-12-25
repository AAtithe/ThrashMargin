/*
 * The field: companies as blocks of single figures on open ground, drawn with the same people and
 * trees as the dale. Each company's plate carries the township it was raised in.
 */
const COMPANIES = [
  { name: 'Boot', arm: 'bill', n: 34, x: 0.17, y: 0.70, coat: '#2f6f9f', mood: 0.86, note: 'bills, holding' },
  { name: 'Ravenglass', arm: 'bow', n: 28, x: 0.36, y: 0.62, coat: '#2f6f9f', mood: 0.92, note: 'bows, ready', pick: 1 },
  { name: 'Dalegarth', arm: 'bill', n: 40, x: 0.27, y: 0.86, coat: '#2f6f9f', mood: 0.97, note: 'household men, in reserve' },
  { name: 'Sir William’s men', arm: 'bill', n: 60, x: 0.11, y: 0.50, coat: '#a33a30', mood: 0.8, note: 'waiting on your word' },
  { name: 'Tudor', arm: 'bill', n: 56, x: 0.52, y: 0.40, coat: '#e6e2d3', mood: 0.42, note: 'hard pressed', foe: 0 },
  { name: 'King Richard', arm: 'bill', n: 66, x: 0.77, y: 0.43, coat: '#7d2f45', mood: 0.7, note: 'charging', foe: 1 },
  { name: 'Norfolk', arm: 'bow', n: 48, x: 0.86, y: 0.64, coat: '#c9b48a', mood: 0.6, note: 'bows, loosing', foe: 1 },
];
function drawBattle(cv) {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1); cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d'), r = stream(8), k = Math.max(0.72, Math.min(1.45, w / 900)); g.scale(d, d);
  const sky = g.createLinearGradient(0, 0, 0, h * 0.34); sky.addColorStop(0, '#9fb4bd'); sky.addColorStop(1, '#f6e6c2'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const hill = (y, amp, c, c2, s) => { const q = g.createLinearGradient(0, y - amp, 0, y + h * 0.3); q.addColorStop(0, c); q.addColorStop(1, c2); g.fillStyle = q; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, y - amp * noise(x * s / w + 3, y)); g.lineTo(w, h); g.fill(); g.strokeStyle = INK; g.globalAlpha = 0.35; g.lineWidth = 0.8; g.beginPath(); for (let x = 0; x <= w; x += 6) g.lineTo(x, y - amp * noise(x * s / w + 3, y)); g.stroke(); g.globalAlpha = 1; };
  hill(h * 0.27, h * 0.1, '#a5b0a0', '#b9b98e', 5); hill(h * 0.33, h * 0.07, '#a8ac72', '#b3ab62', 4); hill(h * 0.42, h * 0.05, '#b5ab5f', '#8f9550', 3);
  for (let i = 0; i < 420; i++) { const x = r() * w, y = h * (0.42 + r() * 0.58), a = noise(x * 0.012, y * 0.03); g.fillStyle = a > 0.5 ? '#c9b867' : '#6f7d43'; g.globalAlpha = 0.1; g.beginPath(); g.ellipse(x, y, 26 * k * (0.5 + r()), 6 * k, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1; // the marsh that shaped the battle
  for (let i = 0; i < 26; i++) { const x = w * (0.47 + r() * 0.27), y = h * (0.63 + r() * 0.14); g.fillStyle = i % 3 ? '#8ba5a5' : '#64807c'; g.globalAlpha = 0.6; g.beginPath(); g.ellipse(x, y, 34 * k * (0.4 + r()), 5 * k * (0.5 + r()), 0, 0, 7); g.fill(); } g.globalAlpha = 1;
  for (let i = 0; i < 240; i++) { const m = i < 110, x = m ? w * (0.45 + r() * 0.3) : r() * w, y = m ? h * (0.62 + r() * 0.16) : h * (0.46 + r() * 0.54); g.strokeStyle = m ? '#4f6238' : '#737a40'; g.globalAlpha = 0.6; g.lineWidth = 0.8; for (const q of [-1.6, 0, 1.6]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + q * k, y - (m ? 7 : 4) * k); g.stroke(); } } g.globalAlpha = 1;
  const trees = [[0.02, 0.4], [0.05, 0.42], [0.3, 0.375], [0.34, 0.38], [0.63, 0.35], [0.94, 0.4], [0.98, 0.43], [0.985, 0.95], [0.02, 0.99]];
  trees.forEach(([x, y], i) => { g.save(); g.translate(x * w, y * h); g.scale(k * (0.5 + y), k * (0.5 + y)); tree(g, i % 3 ? 'oak' : 'ash', i + 2, 1); g.restore(); });
  const men = [], plates = [];
  for (const c of COMPANIES) {
    const cols = Math.ceil(Math.sqrt(c.n * 2.3)), sc = k * (0.62 + c.y * 0.62), dir = c.foe ? -1 : 1, X = c.x * w, Y = c.y * h, sp = 8.6 * sc, bw = cols * sp;
    g.fillStyle = c.pick ? 'rgba(255,216,58,.3)' : 'rgba(38,48,66,.13)'; g.strokeStyle = '#ffd83a'; g.lineWidth = 2; g.beginPath(); g.ellipse(X, Y + 2 * sc, bw * 0.66, 23 * sc, 0, 0, 7); g.fill(); if (c.pick) g.stroke();
    for (let i = 0; i < c.n; i++) { const row = Math.floor(i / cols), col = i % cols; men.push({ x: X + (col - cols / 2 + 0.5 + (row % 2) * 0.5) * sp + (r() - 0.5) * 2, y: Y + (row - 1.5) * 7.6 * sc + (r() - 0.5) * 1.6, dir, coat: c.coat, arm: c.arm, k: sc, phase: r() * 6 }); }
    men.push({ x: X, y: Y - 13 * sc, banner: c.coat, k: sc, dir }); plates.push([X, Y - 58 * sc, c]);
  }
  men.sort((a, b) => a.y - b.y).forEach(m => {
    if (!m.banner) return person(g, m);
    g.strokeStyle = INK; g.lineWidth = 1.3 * m.k; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x, m.y - 39 * m.k); g.stroke(); g.fillStyle = m.banner; g.lineWidth = 0.7; g.beginPath(); const s = 20 * m.k; g.moveTo(m.x, m.y - 39 * m.k); g.quadraticCurveTo(m.x + s * 0.5, m.y - 43 * m.k, m.x + s, m.y - 38 * m.k); g.lineTo(m.x + s * 0.75, m.y - 32 * m.k); g.lineTo(m.x + s, m.y - 26 * m.k); g.quadraticCurveTo(m.x + s * 0.5, m.y - 30 * m.k, m.x, m.y - 25 * m.k); g.closePath(); g.fill(); g.stroke();
  });
  g.strokeStyle = INK; g.lineWidth = 0.8; g.globalAlpha = 0.6; // arrows in the air
  for (let i = 0; i < 34; i++) { const t = r(), x = w * (0.8 - t * 0.24), y = h * (0.56 - Math.sin(t * 3.1) * 0.24 + r() * 0.05), a = Math.PI + 0.75 - t * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 9 * k, y - Math.sin(a) * -9 * k); g.stroke(); } g.globalAlpha = 1;
  const small = w < 640; g.textBaseline = 'middle';
  for (const [x, y, c] of plates) {
    if (small && !c.pick && !['King Richard', 'Tudor', 'Boot'].includes(c.name)) continue;
    g.font = '700 14px "Alegreya Sans",sans-serif'; const t = c.name, tw = Math.max(74, g.measureText(t).width + 18), X = Math.max(4, Math.min(w - tw - 4, x - tw / 2)); g.fillStyle = c.pick ? '#ffd83a' : '#26332f'; g.beginPath(); g.roundRect(X, y - 24, tw, 27, 3); g.fill(); g.fillStyle = c.pick ? '#1c2522' : '#f5f4ea'; g.fillText(t, X + 9, y - 13);
    g.fillStyle = 'rgba(127,127,127,.6)'; g.fillRect(X + 9, y - 4, tw - 18, 3); g.fillStyle = c.pick ? '#1c2522' : c.mood > 0.6 ? '#9fd0a0' : '#ff9a7d'; g.fillRect(X + 9, y - 4, (tw - 18) * c.mood, 3);
  }
}
