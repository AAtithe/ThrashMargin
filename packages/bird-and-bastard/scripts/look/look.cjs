/**
 * Looks at the drawing, for whoever is changing it. Starts its own Vite server and stops it. Not part of any check.
 *
 *   node scripts/look/look.cjs page trees.html out.png            a page in this folder; it sets document.title = 'ok' when drawn
 *   node scripts/look/look.cjs game s_sum out.png --frames 6      a saved dale (s_v3 a small one, s_sum summer, s_big 110 households)
 *
 * Options: --w 1440 --h 860 --dpr 1 --frames N (writes out-0.png ... a --gap of 250 ms apart) --zoom N (presses + or - N times)
 * --at 0.3,0.5 (go to that place on the small map, in fractions) --view Land (press that view's button) --dark --still (motion off) --fps (prints the drawing time of 90 frames).
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const [mode, what, out, ...rest] = process.argv.slice(2);
const flag = n => rest.includes(`--${n}`);
const opt = (n, d) => (flag(n) ? Number(rest[rest.indexOf(`--${n}`) + 1]) : d);
(async () => {
  const root = path.join(__dirname, '../..');
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', server: { port: 5400 + (process.pid % 500), strictPort: false, fs: { strict: false } } });
  await server.listen();
  const base = `http://localhost:${server.config.server.port === server.httpServer.address().port ? server.config.server.port : server.httpServer.address().port}`;
  const browser = await chromium.launch();
  let bad = 0;
  try {
    const page = await (await browser.newContext({ viewport: { width: opt('w', 1440), height: opt('h', 860) }, deviceScaleFactor: opt('dpr', 1) })).newPage();
    page.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join('\n')); });
    page.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && console.log('CONSOLE', m.text().slice(0, 300)));
    if (mode === 'page') {
      await page.goto(`${base}/scripts/look/${what}`);
      await page.waitForFunction(() => document.title === 'ok', null, { timeout: 45000 }).catch(() => { bad++; console.log('never said ok'); });
    } else {
      const save = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `${what}.json.gz`))));
      await page.addInitScript(([s, dark, still]) => {
        localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
        if (!localStorage.getItem(`bird_save_${s.id}`)) localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(s));
        localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
        if (still) localStorage.setItem('tm_motion', 'off');
        // Time spent inside animation frames, whatever the machine's own frame rate.
        const real = window.requestAnimationFrame.bind(window);
        window.__ms = [];
        window.requestAnimationFrame = f => real(t => { const a = performance.now(); f(t); window.__ms.push(performance.now() - a); });
      }, [save, flag('dark'), flag('still')]);
      await page.goto(`${base}/game/${save.id}`);
      await page.waitForSelector('[data-testid=dale]', { timeout: 30000 });
      if (flag('view')) await page.getByRole('button', { name: rest[rest.indexOf('--view') + 1], exact: true }).click();
      if (flag('at')) {
        const [x, y] = rest[rest.indexOf('--at') + 1].split(',').map(Number);
        const c = page.locator('[data-testid=radar] canvas');
        await c.scrollIntoViewIfNeeded();
        const b = await c.boundingBox();
        await page.mouse.click(b.x + b.width * x, b.y + b.height * y);
        await page.waitForTimeout(600);
      }
      const z = opt('zoom', 0);
      await page.focus('[data-testid=dale]');
      for (let i = 0; i < Math.abs(z); i++) await page.keyboard.press(z > 0 ? '+' : '-');
      await page.waitForTimeout(opt('settle', 5000));
      if (flag('fps')) {
        await page.evaluate(() => { window.__ms = []; });
        await page.waitForTimeout(4000);
        console.log(await page.evaluate(() => { const m = window.__ms.filter(x => x > 0.3).sort((a, b) => a - b); return `frames ${m.length}, median ${m[m.length >> 1]?.toFixed(1)} ms, 95th ${m[Math.floor(m.length * 0.95)]?.toFixed(1)} ms`; }));
      }
    }
    const n = opt('frames', 1);
    for (let i = 0; i < n; i++) {
      await page.screenshot({ path: n === 1 ? out : out.replace(/(\.\w+)$/, `-${i}$1`) });
      if (i < n - 1) await page.waitForTimeout(opt('gap', 250));
    }
  } finally {
    await browser.close();
    await server.close();
  }
  process.exit(bad ? 1 : 0);
})();
