/**
 * Measures the game's sound, for whoever changes it: nobody can hear it here. Starts its own Vite server and stops it.
 *
 *   node scripts/look/sound.cjs out/            every voice and bed: peak, loudness, a table, and pictures in out/
 *   node scripts/look/sound.cjs out/ axe horn   only those
 *   node scripts/look/sound.cjs out/ --play       two minutes each of real play and of the three fields, second by second
 *
 * In the table: `peak` in dBFS; `loud` the loudest 0.4 s, weighted as an ear hears (K-weighting, as LUFS is); `centre`
 * where its middle lies in Hz; `long` seconds until it is 40 dB down. A picture is a waveform over a spectrogram.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const play = process.argv.includes('--play');
const [out, ...only] = process.argv.slice(2).filter(a => a !== '--play');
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
    if (play) {
      await page.evaluate(() => {
        const RATE = 44100;
        /** Second by second: how loud, how long the longest unbroken note is, and how long the longest silence. */
        window.hours = ([L, R]) => {
          let peak = 0; let over = 0; for (let i = 0; i < L.length; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); peak = Math.max(peak, v); if (v >= 0.999) over++; }
          const e = []; for (let s = 0; (s + 1) * RATE <= L.length; s++) e.push(window.look('', [L.subarray(s * RATE, (s + 1) * RATE), R.subarray(s * RATE, (s + 1) * RATE)], false).loud);
          // A note: one narrow band standing well above those about it, looked at twelve times a second.
          const N = 4096; const hop = Math.floor(RATE / 12); const bands = Array.from({ length: 60 }, (_, i) => 90 * 2 ** (i / 9)); const run = bands.map(() => 0); let best = [0, 0, 0];
          for (let at = 0; at + N < L.length; at += hop) {
            const pow = bands.map(f => { const w = (2 * Math.PI * f) / RATE; const c = 2 * Math.cos(w); let [a, b] = [0, 0]; for (let i = 0; i < N; i++) { const q = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) * L[at + i] + c * a - b; b = a; a = q; } return (a * a + b * b - c * a * b) * f; });
            for (let i = 2; i < bands.length - 2; i++) { const near = (pow[i - 2] + pow[i + 2]) / 2; run[i] = pow[i] > near * 40 && pow[i] > 1e-1 ? run[i] + 1 : 0; if (run[i] / 12 > best[0]) best = [run[i] / 12, bands[i], at / RATE]; }
          }
          let [quiet, most] = [0, 0]; for (const v of e) { quiet = v < -55 ? quiet + 1 : 0; most = Math.max(most, quiet); }
          return { peak: 20 * Math.log10(Math.max(peak, 1e-6)), over, e, note: best, silent: most };
        };
      });
      const save = (n, k) => { const s = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `${n}.json.gz`)))); return k ? s[k] : s; };
      const jobs = [
        ['a small dale in summer', 'renderPlay', save('s_sum'), {}], ['the same, water and wind alone', 'renderPlay', save('s_sum'), { bare: true, long: 60 }], ['the same at Faster', 'renderPlay', save('s_sum'), { pace: 4 }], ['the largest dale, from high up', 'renderPlay', save('s_big'), { wide: 2600 }], ['the largest dale, close in', 'renderPlay', save('s_big'), { wide: 800 }],
        ['a raid and a fight', 'renderPlay', save('war_fight'), {}], ['a burning', 'renderPlay', save('war_burn'), {}], ['a siege', 'renderPlay', save('war_siege'), {}],
        ['Millom', 'renderField', 'millom', {}], ['the Solway', 'renderField', 'solway', {}], ['Bosworth from its beginning', 'renderField', 'bosworth', {}], ['Bosworth in the thick of it', 'renderField', 'bosworth', { from: 1100 }], ['Bosworth as loud as it goes', 'renderField', 'bosworth', { from: 1100, volume: 1, long: 60 }],
      ].filter(j => !only.length || only.some(o => j[0].includes(o)));
      for (const [name, how, what, o] of jobs) {
        const r = await page.evaluate(async ([h, w, q]) => { const s = await window[h](w, q); return { ...window.hours(s), most: window.most, left: window.left, count: window.count }; }, [how, what, o]);
        const e = [...r.e].sort((a, b) => a - b); const at = q => e[Math.min(e.length - 1, Math.floor(e.length * q))].toFixed(1);
        console.log(`${name}\n  peak ${r.peak.toFixed(1)} dBFS${r.over ? `, ${r.over} CLIPPED` : ''} | by the second: quietest ${at(0)}, middle ${at(0.5)}, one in ten above ${at(0.9)}, loudest ${at(1)} | longest note ${r.note[0].toFixed(1)}s at ${Math.round(r.note[1])} Hz (${r.note[2].toFixed(0)}s in) | longest silence ${r.silent}s | ${r.most} at once`);
        console.log(`  a minute: ${Object.entries(r.count).filter(q => typeof q[1] === 'number' && q[0] !== 'tick' && q[0] !== 'won').sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${(n / ((o.long ?? 120) / 60)).toFixed(0)}`).join(', ')}`);
        console.log(`  ${r.e.map(v => Math.round(v)).join(' ')}`);
        if (r.peak > -1) bad++;
      }
    }
    const [kinds, beds] = play ? [[], []] : await page.evaluate(() => [window.KINDS, window.BEDS]);
    const put = (n, r) => { fs.writeFileSync(path.join(out, `${n}.png`), Buffer.from(r.png, 'base64')); console.log(`${n.padEnd(11)} peak ${r.peak.toFixed(1).padStart(6)}  loud ${r.loud.toFixed(1).padStart(6)}  mean ${r.mean.toFixed(1).padStart(6)}  centre ${String(Math.round(r.centre)).padStart(5)}  long ${r.long.toFixed(2)}${r.most ? `  at once ${r.most}` : ''}`); };
    for (const k of kinds) if (!only.length || only.includes(k)) put(k, await page.evaluate(async n => { let best = null; let top = -999; for (let i = 0; i < 3; i++) { const q = await window.renderSound(n); const r = window.look(n, q, false); if (r.loud > top) { top = r.loud; best = q; } } return window.look(n, best); }, k));
    for (const k of beds) if (!only.length || only.includes(k)) put(k, await page.evaluate(async n => ({ ...window.look(n, await window.renderBed(n)), most: window.most }), k));
    if (!play && (!only.length || only.includes('worst'))) for (const v of [0.6, 1]) put(`worst-${v}`, await page.evaluate(async q => ({ ...window.look(`worst at ${q}`, await window.renderWorst(q)), most: window.most }), v));
  } finally { await browser.close(); await server.close(); }
  process.exit(bad ? 1 : 0);
})();
