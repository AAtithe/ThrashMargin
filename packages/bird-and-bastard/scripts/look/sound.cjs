/**
 * Measures the game's sound, for whoever changes it: nobody can hear it here. Starts its own Vite server and stops it.
 *
 *   node scripts/look/sound.cjs out/            every voice and bed: peak, loudness, a table, and pictures in out/
 *   node scripts/look/sound.cjs out/ axe horn   only those
 *
 * In the table: `peak` in dBFS; `loud` the loudest 0.4 s, weighted as an ear hears (K-weighting, as LUFS is); `centre`
 * where its middle lies in Hz; `long` seconds until it is 40 dB down. A picture is a waveform over a spectrogram.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const [out, ...only] = process.argv.slice(2);
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(__dirname, '../..'), logLevel: 'error', server: { port: 6000 + (process.pid % 500), strictPort: false } });
  await server.listen();
  const browser = await chromium.launch();
  let bad = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 900 } });
    page.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.message); });
    page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && (bad++, console.log('CONSOLE', m.text().slice(0, 300))));
    await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/look/sound.html`);
    await page.waitForFunction(() => document.title === 'ok', null, { timeout: 45000 });
    await page.evaluate(() => {
      const RATE = 44100;
      const db = v => 20 * Math.log10(Math.max(1e-6, v));
      const biquad = (x, [b0, b1, b2, a1, a2]) => { const y = new Float32Array(x.length); let [p, q, r, s] = [0, 0, 0, 0]; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * p + b2 * q - a1 * r - a2 * s; q = p; p = x[i]; s = r; r = v; y[i] = v; } return y; };
      // ITU-R BS.1770's two filters, at 44.1 kHz.
      const K = x => biquad(biquad(x, [1.5308412300, -2.6509799951, 1.1690790799, -1.6636551132, 0.7125954280]), [1, -2, 1, -1.9891696736, 0.9891990357]);
      const N = 2048;
      const [cos, sin] = [Math.cos, Math.sin].map(f => Float32Array.from({ length: N / 2 }, (_, i) => f((-2 * Math.PI * i) / N)));
      const fft = (re, im) => {
        for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const [p, q] = [re[i], im[i]]; re[i] = re[j]; im[i] = im[j]; re[j] = p; im[j] = q; } }
        for (let l = 2; l <= N; l <<= 1) for (let i = 0, h = l / 2, d = N / l; i < N; i += l) for (let k = 0; k < h; k++) { const c = cos[k * d]; const s = sin[k * d]; const u = i + k; const v = u + h; const x = re[v] * c - im[v] * s; const y = re[v] * s + im[v] * c; re[v] = re[u] - x; im[v] = im[u] - y; re[u] += x; im[u] += y; }
      };
      window.look = (name, [L, R], draw = true) => {
        let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
        const [a, b] = [K(L), K(R)];
        const w = Math.floor(RATE * 0.4); const hop = Math.floor(RATE * 0.05);
        let loud = 0; let all = 0; let n = 0;
        for (let i = 0; i + w < a.length; i += hop) { let e = 0; for (let j = i; j < i + w; j += 2) e += a[j] * a[j] + b[j] * b[j]; e = (e * 2) / w; loud = Math.max(loud, e); all += e; n++; }
        if (!draw) return { loud: 10 * Math.log10(Math.max(loud, 1e-12)) - 0.691 };
        // The picture.
        const c = document.createElement('canvas'); c.width = 1200; c.height = 330; const g = c.getContext('2d');
        g.fillStyle = '#100c08'; g.fillRect(0, 0, 1200, 330); g.strokeStyle = '#f3c56b'; g.beginPath();
        for (let x = 0; x < 1200; x++) { let m = 0; for (let i = Math.floor((x / 1200) * L.length); i < ((x + 1) / 1200) * L.length; i++) m = Math.max(m, Math.abs(L[i])); m /= Math.max(peak, 1e-6); g.moveTo(x + 0.5, 45 - m * 34); g.lineTo(x + 0.5, 45 + m * 34 + 0.5); } g.stroke();
        const img = g.createImageData(1200, 240); let ce = 0; let cw = 0; let top = 1e-9; const cols = [];
        for (let x = 0; x < 1200; x++) { const at = Math.floor((x / 1200) * L.length) - N / 2; const re = new Float32Array(N); const im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] = (L[at + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); fft(re, im); const m = new Float32Array(N / 2); for (let i = 1; i < N / 2; i++) { m[i] = re[i] ** 2 + im[i] ** 2; top = Math.max(top, m[i]); ce += m[i] * i; cw += m[i]; } cols.push(m); }
        for (let x = 0; x < 1200; x++) for (let y = 0; y < 240; y++) { const f = 50 * (12000 / 50) ** (1 - y / 240); const i = (f / RATE) * N; const v = Math.max(cols[x][Math.floor(i)], cols[x][Math.floor(i) + 1]); const k = Math.max(0, 1 + Math.log10(Math.max(v, 1e-12) / top) / 6.5); const o = (y * 1200 + x) * 4; img.data[o] = 255 * Math.min(1, k * 1.7); img.data[o + 1] = 255 * Math.max(0, k * 1.6 - 0.5); img.data[o + 2] = 255 * Math.max(0, k < 0.5 ? k * 0.9 : (k - 0.7) * 3); img.data[o + 3] = 255; }
        g.putImageData(img, 0, 90);
        g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(`${name}   ${(L.length / RATE).toFixed(0)} s   peak ${db(peak).toFixed(1)}`, 6, 14); for (const f of [100, 300, 1000, 3000, 10000]) g.fillText(String(f), 2, 90 + 240 * (1 - Math.log(f / 50) / Math.log(240)) + 4);
        let end = 0; const floor = peak * 0.01; for (let i = L.length - 1; i > 0; i--) if (Math.abs(L[i]) > floor) { end = i; break; }
        return { peak: db(peak), loud: 10 * Math.log10(Math.max(loud, 1e-12)) - 0.691, mean: 10 * Math.log10(Math.max(all / n, 1e-12)) - 0.691, centre: ((ce / cw) * RATE) / N, long: end / RATE - 0.1, dc: Math.abs(L.reduce((q, v) => q + v, 0) / L.length), png: c.toDataURL('image/png').slice(22) };
      };
    });
    const [kinds, beds] = await page.evaluate(() => [window.KINDS, window.BEDS]);
    const put = (n, r) => { fs.writeFileSync(path.join(out, `${n}.png`), Buffer.from(r.png, 'base64')); console.log(`${n.padEnd(11)} peak ${r.peak.toFixed(1).padStart(6)}  loud ${r.loud.toFixed(1).padStart(6)}  mean ${r.mean.toFixed(1).padStart(6)}  centre ${String(Math.round(r.centre)).padStart(5)}  long ${r.long.toFixed(2)}${r.most ? `  at once ${r.most}` : ''}`); };
    for (const k of kinds) if (!only.length || only.includes(k)) put(k, await page.evaluate(async n => { let best = null; let top = -999; for (let i = 0; i < 3; i++) { const q = await window.renderSound(n); const r = window.look(n, q, false); if (r.loud > top) { top = r.loud; best = q; } } return window.look(n, best); }, k));
    for (const k of beds) if (!only.length || only.includes(k)) put(k, await page.evaluate(async n => ({ ...window.look(n, await window.renderBed(n)), most: window.most }), k));
    if (!only.length || only.includes('worst')) for (const v of [0.6, 1]) put(`worst-${v}`, await page.evaluate(async q => ({ ...window.look(`worst at ${q}`, await window.renderWorst(q)), most: window.most }), v));
  } finally { await browser.close(); await server.close(); }
  process.exit(bad ? 1 : 0);
})();
