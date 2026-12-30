/**
 * How smoothly the dale is drawn, on a desk and on a phone. Plays the same scripts every time on three saved dales and
 * prints how long the frames took. Not part of any check: the figures are only worth comparing on one machine, at one time.
 *
 *   node scripts/look/perf.cjs                                       everything (about ten minutes)
 *   node scripts/look/perf.cjs --dale s_sum --as desk,pixel --do pan,wheel
 *   node scripts/look/perf.cjs --root /tmp/old/packages/bird-and-bastard     another working tree, to compare with
 *
 * --dale s_sum,s_big,war_fight   --as desk,sharp,pixel,iphone   --do open,rest,pan,wheel,pinch,season,roam   --roam 120 (seconds)
 * --settle 12 (seconds the clock runs before the measuring begins: a slow phone needs about eight to find out that it is one, and to have everything painted for it)
 * --runs 1   --slow 4 (how many times a phone's processor is slowed)   --shot DIR (a picture at the end of each)   --built DIR (use a build made before)   --why (what the worst frames were spent on)
 *
 * It plays a production build made in a temporary folder, so nobody's half-saved file is measured. "Work" is the
 * processor's own time for the page's callbacks in a frame, which is what a machine with a graphics card has to do; "frame"
 * is the same with React and the laying of every point of the picture, which such a machine gives to the card and this one
 * does itself. A busy machine does not change either much: compare by them. "Gap" is the time by the clock from one frame to the next, which is what is seen, and "open"
 * is counted by the clock too: both need a quiet machine. The phones are Playwright's: Chrome with a phone's screen, touch and pixels
 * and a slowed processor. Its drawing is done by the processor and not by a graphics chip, so a real phone may well be quicker,
 * and the iPhone is not Safari at all.
 */
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const list = (n, d) => opt(n, d).split(',');
const root = path.resolve(opt('root', path.join(__dirname, '../..')));
const SLOW = Number(opt('slow', 4));
const AS = {
  desk: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 },
  sharp: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 },
  pixel: devices['Pixel 7'],
  // Chrome in its clothes: what is wanted of it is its size, its three pixels to one and its touch.
  iphone: { ...devices['iPhone 13'], defaultBrowserType: undefined },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rank = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);

/** Put in the page before anything of its own: keeps the time of every frame, long tasks, and every canvas there is. */
function spy([save, slowed]) {
  localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
  localStorage.setItem(`bird_save_${save.id}`, JSON.stringify(save));
  localStorage.setItem('tm_theme', 'light');
  const P = (window.__perf = { frames: [], long: [], held: new Set(), slowed });
  const real = window.requestAnimationFrame.bind(window);
  let at = -1;
  window.requestAnimationFrame = f => real(t => {
    const a = performance.now();
    if (t !== at) { P.frames.push([t, 0]); at = t; }
    const mine = P.frames[P.frames.length - 1];
    f(t);
    mine[1] += performance.now() - a;
  });
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) P.long.push([e.startTime, e.duration]); }).observe({ entryTypes: ['longtask'] }); } catch { /* not told */ }
  const keep = c => { P.held.add(new WeakRef(c)); return c; };
  const make = document.createElement.bind(document);
  document.createElement = (n, o) => { const e = make(n, o); if (String(n).toLowerCase() === 'canvas') keep(e); return e; };
  const map = window.createImageBitmap.bind(window);
  window.createImageBitmap = (...a) => map(...a).then(keep);
  P.bytes = () => { let n = 0; for (const r of P.held) { const c = r.deref(); if (!c) P.held.delete(r); else n += c.width * c.height * 4; } return n; };
}

/** The processor's time for each task of the page's own thread that drew a frame, and for the longest of the others. */
function frames(events) {
  const drew = events.filter(e => e.name === 'FireAnimationFrame');
  const count = new Map();
  for (const e of drew) { const k = `${e.pid}/${e.tid}`; count.set(k, (count.get(k) ?? 0) + 1); }
  const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mine = e => `${e.pid}/${e.tid}` === main;
  const own = drew.filter(mine).sort((a, b) => a.ts - b.ts);
  const at = own.map(e => e.ts);
  // The page's own callbacks, frame by frame: those of one frame follow one another in one task.
  const page = [];
  const cost = [];
  const all = [];
  let other = 0;
  for (const e of events) if (e.name === 'RunTask' && e.ph === 'X' && mine(e)) {
    let [lo, hi] = [0, at.length];
    while (lo < hi) { const m = (lo + hi) >> 1; if (at[m] < e.ts) lo = m + 1; else hi = m; }
    if (at[lo] < e.ts + e.dur) { let sum = 0; for (let i = lo; i < own.length && at[i] < e.ts + e.dur; i++) sum += (own[i].tdur ?? own[i].dur ?? 0) / 1000; page.push(sum); cost.push((e.tdur ?? e.dur) / 1000); all.push(e); } else other = Math.max(other, (e.tdur ?? 0) / 1000);
  }
  return { cost, page, other, all: all.sort((a, b) => b.tdur - a.tdur) };
}

/** What the few worst frames were spent on, by the functions at work in them and all they called. */
function why(events, profile, frames) {
  const node = new Map(profile.nodes.map(n => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) node.get(c).up = n;
  let t = profile.startTime;
  const ticks = profile.samples.map((id, i) => { t += profile.timeDeltas[i]; return [t, id, profile.timeDeltas[i + 1] ?? 0]; });
  for (const { ts, dur, tdur } of frames.slice(0, Number(opt('worst', 5)))) {
    const by = new Map();
    for (const [at, id, d] of ticks) if (at >= ts && at < ts + dur) {
      const met = new Set();
      for (let n = node.get(id); n; n = n.up) { const k = `${n.callFrame.functionName || '?'}:${n.callFrame.lineNumber + 1}`; if (!met.has(k)) { met.add(k); by.set(k, (by.get(k) ?? 0) + d); } }
    }
    console.log(`  frame of ${Math.round(tdur / 1000)} ms (${Math.round(dur / 1000)} by the clock): ` + [...by].sort((a, b) => b[1] - a[1]).filter(q => !/^\(root|^\?/.test(q[0])).slice(0, 26).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}`).join(', '));
  }
}

async function play(page, cdp, touch, what, ctx) {
  const { width: w, height: h } = page.viewportSize();
  const [cx, cy] = [w / 2, h * (touch ? 0.45 : 0.5)];
  const finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  /** One finger, or the mouse, from here to there. */
  const drag = async (x0, y0, x1, y1, ms) => {
    const t0 = Date.now();
    if (touch) await finger('touchStart', [[x0, y0]]); else { await page.mouse.move(x0, y0); await page.mouse.down(); }
    for (let k = 0; k < 1;) { k = Math.min(1, (Date.now() - t0) / ms); const [x, y] = [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; if (touch) await finger('touchMove', [[x, y]]); else await page.mouse.move(x, y); await sleep(12); }
    if (touch) await finger('touchEnd', []); else await page.mouse.up();
  };
  const pinch = async (from, to, ms) => {
    const t0 = Date.now();
    const at = r => [[cx - r, cy - r * 0.4], [cx + r, cy + r * 0.4]];
    await finger('touchStart', at(from));
    for (let k = 0; k < 1;) { k = Math.min(1, (Date.now() - t0) / ms); await finger('touchMove', at(from + (to - from) * k)); await sleep(12); }
    await finger('touchEnd', []);
  };
  const [a, b, c, d] = [w * 0.42, h * 0.26, w * 0.62, h * 0.64];
  if (what === 'rest') await sleep(4000);
  if (what === 'pan') for (let i = 0; i < 2; i++) { await drag(c, d, a, b, 700); await sleep(500); await drag(a, d, c, b, 700); await sleep(300); await drag(a, b, c, d, 500); await sleep(500); await drag(c, b, a, d, 500); await sleep(300); }
  if (what === 'wheel') { await page.mouse.move(cx, cy); for (const dir of [1, -1, -1, 1]) { for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, dir * 100); await sleep(60); } await sleep(1300); } }
  if (what === 'pinch') for (const [f, t] of [[30, 130], [130, 40], [120, 30], [30, 130], [30, 90]]) { await pinch(f, t, 700); await sleep(1100); }
  if (what === 'season') { await page.click('[aria-label="Faster"]'); await sleep(14000); }
  if (what === 'roam') {
    const end = Date.now() + ctx.roam * 1000;
    let peak = 0;
    for (let i = 0; Date.now() < end; i++) {
      const u = i * 2.4;
      const [dx, dy] = [Math.cos(u) * w * 0.28, Math.sin(u) * h * 0.24];
      await drag(cx - dx, cy - dy, cx + dx, cy + dy, 600);
      await sleep(500);
      if (i % 5 === 4) { if (touch) await pinch(...(i % 10 === 4 ? [110, 45] : [45, 110]), 600); else for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, i % 10 === 4 ? 110 : -110); await sleep(60); } await sleep(700); }
      if (i % 4 === 0) { await cdp.send('HeapProfiler.collectGarbage'); peak = Math.max(peak, await page.evaluate(() => window.__perf.bytes())); }
    }
    ctx.peak = peak;
  }
}

(async () => {
  const { build, preview, createServer } = await import(require.resolve('vite', { paths: [root] }).replace(/index\.cjs$/, 'dist/node/index.js'));
  const dir = opt('built', '') || fs.mkdtempSync(path.join(os.tmpdir(), 'bird-perf-'));
  process.chdir(root);
  if (!fs.existsSync(path.join(dir, 'index.html'))) await build({ root, logLevel: 'error', build: { outDir: dir, emptyOutDir: true, sourcemap: args.includes('--maps'), minify: args.includes('--maps') ? false : undefined } });
  const server = await preview({ root, logLevel: 'error', build: { outDir: dir }, preview: { port: 5900 + (process.pid % 90), strictPort: false } });
  const base = server.resolvedUrls.local[0].replace(/\/$/, '');
  // The rules themselves, to carry a dale on to the eve of a new season.
  // With a cache of its own, so as not to upset another dev server of the same package.
  const rules = await createServer({ root, logLevel: 'error', cacheDir: path.join(dir, '.vite'), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  await rules.ssrLoadModule('/src/sim/allwings.ts');
  const { processAction } = await rules.ssrLoadModule('/src/sim/orders.ts');
  const { migrateState } = await rules.ssrLoadModule('/src/sim/state.ts');
  const browser = await chromium.launch();
  const out = [];
  try {
    for (const dale of list('dale', 's_sum,s_big,war_fight')) {
      const save = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, `scripts/look/${dale}.json.gz`))));
      let eve = null;
      for (const as of list('as', 'desk,pixel,iphone')) for (let run = 0; run < Number(opt('runs', 1)); run++) {
        const touch = !!AS[as].hasTouch;
        for (const what of list('do', 'open,rest,pan,wheel,pinch,season,roam')) {
          if ((what === 'wheel' && touch) || (what === 'pinch' && !touch) || (what === 'roam' && dale === 'war_fight')) continue;
          let s = save;
          if (what === 'season') {
            if (!eve) { eve = migrateState(save); let n = 600 - (eve.tick % 600) - 90; if (n < 0) n += 600; for (; n > 0; n -= 20) eve = processAction(eve, { type: 'ADVANCE', ticks: Math.min(20, n) }); }
            s = eve;
          }
          const context = await browser.newContext({ ...AS[as], serviceWorkers: 'block' });
          const page = await context.newPage();
          page.on('pageerror', e => console.log('PAGE ERROR', e.message));
          const cdp = await context.newCDPSession(page);
          if (touch) await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
          await page.addInitScript(spy, [s, touch]);
          const events = [];
          cdp.on('Tracing.dataCollected', e => events.push(...e.value.filter(q => q.name === 'RunTask' || q.name === 'FireAnimationFrame')));
          const trace = () => cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', excludedCategories: ['*'], includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] } });
          if (what === 'open') await trace();
          await page.goto(`${base}/game/${save.id}`);
          await page.waitForSelector('[data-testid=dale]', { timeout: 60000 });
          await page.waitForFunction(() => performance.getEntriesByName('dale-full').length, null, { timeout: 30000 }).catch(() => console.log('never full'));
          const ctx = { roam: Number(opt('roam', 120)), peak: 0 };
          let from = 0;
          if (what !== 'open') {
            // The clock runs, as it does when anybody plays.
            await page.click('[data-testid=pause]');
            if (what !== 'season') await sleep(opt('settle', '') ? 1000 * Number(opt('settle', '')) : touch ? 3500 : 2500);
            from = await page.evaluate(() => performance.now());
            await trace();
            if (args.includes('--why')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
            await play(page, cdp, touch, what, ctx);
          } else await sleep(1500);
          const profile = args.includes('--why') && what !== 'open' ? (await cdp.send('Profiler.stop')).profile : null;
          const told = new Promise(r => cdp.once('Tracing.tracingComplete', r));
          await cdp.send('Tracing.end');
          await told;
          const { cost, page: work, other, all } = frames(events);
          await cdp.send('HeapProfiler.collectGarbage');
          const r = await page.evaluate(f => {
            const P = window.__perf;
            const mark = n => performance.getEntriesByName(n)[0]?.startTime ?? NaN;
            const opened = mark('dale-open');
            const begin = f || opened;
            const fr = P.frames.filter(q => q[0] >= begin);
            return { gap: fr.slice(1).map((q, i) => q[0] - fr[i][0]), long: P.long.filter(q => q[0] >= begin).map(q => q[1]), shown: mark('dale-shown') - opened, full: mark('dale-full') - opened, bytes: P.bytes() };
          }, from);
          if (opt('shot', '')) await page.screenshot({ path: path.join(opt('shot'), `${dale}-${as}-${what}.png`) });
          await context.close();
          const gap = r.gap.sort((x, y) => x - y);
          cost.sort((x, y) => x - y);
          work.sort((x, y) => x - y);
          const row = { dale, as, script: what, fps: Math.round(1000 / (gap.reduce((x, y) => x + y, 0) / gap.length)), work: +rank(work, 0.5).toFixed(1), 'work 95': +rank(work, 0.95).toFixed(1), 'work worst': Math.round(rank(work, 1)), frame: +rank(cost, 0.5).toFixed(1), 'frame 95': +rank(cost, 0.95).toFixed(1), 'frame worst': Math.round(rank(cost, 1)), 'other worst': Math.round(other), 'gap 95': Math.round(rank(gap, 0.95)), 'gap worst': Math.round(rank(gap, 1)), 'long tasks': r.long.length, 'shown ms': Math.round(r.shown), 'full ms': Math.round(r.full), 'canvas MB': Math.round(Math.max(ctx.peak, r.bytes) / 1e6) };
          out.push(row);
          console.log(Object.entries(row).map(([k, v]) => `${k} ${v}`).join(' | '));
          if (profile) why(events, profile, all);
        }
      }
    }
  } finally {
    await browser.close();
    await rules.close();
    await new Promise(r => server.httpServer.close(r));
    if (!opt('built', '')) fs.rmSync(dir, { recursive: true, force: true });
  }
  if (out.length > 1) console.table(out);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
