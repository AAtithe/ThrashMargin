/**
 * How smoothly a field battle is drawn: the great battle, with sixty men to each of your companies, run on by the rules
 * from a few moments of it. Prints the processor's time for each frame's task, painting included, as perf.cjs does for the
 * dale, and the time by the clock from one frame to the next. Not part of any check.
 *
 *   node scripts/look/field-perf.cjs --as desk,sharp,pixel --see all,fight --tick 300,1900 [--field bosworth] [--why] [--slow 4]
 */
const { chromium, devices } = require('playwright');
const path = require('path');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const AS = { desk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, sharp: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, pixel: devices['Pixel 7'] };
const rank = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
(async () => {
  const root = path.join(__dirname, '../..');
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', server: { port: 5300 + (process.pid % 90), strictPort: false, hmr: false, watch: null, fs: { strict: false } } });
  await server.listen();
  const browser = await chromium.launch();
  try {
    for (const as of opt('as', 'desk,pixel').split(',')) for (const see of opt('see', 'all,fight').split(',')) for (const tick of opt('tick', '300,1900').split(',')) {
      const context = await browser.newContext(AS[as]);
      const page = await context.newPage();
      page.on('pageerror', e => console.log('PAGE ERROR', e.message));
      const cdp = await context.newCDPSession(page);
      if (AS[as].hasTouch) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt('slow', 4)) });
      await page.goto(`${server.resolvedUrls.local[0]}scripts/look/field.html?field=${opt('field', 'bosworth')}&hand=1&play=1&see=${see}&tick=${tick}&own=bill:60,bow:60,bill:60,horse:60,arms:60`);
      await page.waitForFunction(() => document.title === 'ok', null, { timeout: 90000 }).catch(() => console.log('never ready'));
      await page.waitForTimeout(Number(opt('settle', 7000)));
      const events = [];
      cdp.on('Tracing.dataCollected', e => events.push(...e.value.filter(q => q.name === 'RunTask' || q.name === 'FireAnimationFrame')));
      await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordAsMuchAsPossible', excludedCategories: ['*'], includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] } });
      if (args.includes('--why')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
      await page.waitForTimeout(6000);
      const how = await page.evaluate(() => `${document.getElementById('c').width / innerWidth} points, ${window.__field.p.plain ? 'plain' : 'full'}`);
      const profile = args.includes('--why') ? (await cdp.send('Profiler.stop')).profile : null;
      const told = new Promise(r => cdp.once('Tracing.tracingComplete', r));
      await cdp.send('Tracing.end');
      await told;
      const drew = events.filter(e => e.name === 'FireAnimationFrame');
      const at = drew.map(e => e.ts).sort((a, b) => a - b);
      const main = `${drew[0].pid}/${drew[0].tid}`;
      const cost = events.filter(e => e.name === 'RunTask' && `${e.pid}/${e.tid}` === main && at.some(t => t >= e.ts && t < e.ts + e.dur)).map(e => (e.tdur ?? e.dur) / 1000).sort((a, b) => a - b);
      const work = drew.map(e => (e.tdur ?? e.dur ?? 0) / 1000).sort((a, b) => a - b);
      const gap = at.slice(1).map((t, i) => (t - at[i]) / 1000).sort((a, b) => a - b);
      console.log(`${as} | ${see} from ${tick} | ${Math.round(1000 / (gap.reduce((a, b) => a + b, 0) / gap.length))} a second | work p50 ${rank(work, 0.5).toFixed(1)} p95 ${rank(work, 0.95).toFixed(1)} | frame p50 ${rank(cost, 0.5).toFixed(1)} p95 ${rank(cost, 0.95).toFixed(1)} ms | ${how} | load ${require('os').loadavg()[0].toFixed(1)} | gap p50 ${rank(gap, 0.5).toFixed(1)} p95 ${rank(gap, 0.95).toFixed(1)}`);
      if (profile) {
        const self = new Map();
        const node = new Map(profile.nodes.map(n => [n.id, n]));
        profile.samples.forEach((id, i) => { const n = node.get(id); const k = `${n.callFrame.functionName || '?'}:${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i + 1] ?? 0) / 1000); });
        console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `   ${(v / at.length).toFixed(2)} ms a frame  ${k}`).join('\n'));
      }
      await context.close();
    }
  } finally { await browser.close(); await server.close(); }
  process.exit(0);
})();
