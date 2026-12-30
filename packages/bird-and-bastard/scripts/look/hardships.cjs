/**
 * The game where things are wanting: an older browser, a line that drops, a new version put up while somebody plays, a phone short of memory.
 * Each is made by taking the thing away before the page loads, on a built game. Not part of npm run check (it needs Playwright); run it after
 * touching how scripts are fetched (components/later.tsx, hooks/fetched.ts, hooks/wings.ts), who paints (game/hands.ts, work.ts) or what is kept (game/memory.ts).
 *
 * What the game leans on, who may lack it (Safari before, Firefox before), and what is done then:
 *   a module worker            15, 114    the page fetches the painters and paints, one thing a frame (hands.ts)
 *   OffscreenCanvas, its 2D    16.4, 105  the same; the bare ground still comes from the workers
 *   context.reset              17, 113    the canvas is given its own width again (work.ts)
 *   createImageBitmap          15, 42     the page paints
 *   context.roundRect          16, 112    drawn by hand (rounded, kit.ts)
 *   contextrestored            17.4, 125  a canvas of our own is looked at when the page comes back (memory.ts)
 *   :has                       15.4, 121  only room and spacing hang by it, and no rule that matters names it in a list with others
 *   color-mix                  16.2, 113  no tint under the pointer (kit.css, the portal's)
 *   dvh, overflow: clip        15.4 and 16, 101 and 81    vh and hidden are written first where it matters
 *   inert                      15.5, 112  the advice may be pressed while a plot is chosen, which only changes one's mind
 *   requestIdleCallback        never, 55  a timer
 *   text-wrap, scrollbar-*     17.4, 121  plainer lines
 *   AudioContext in a press    always     the press that turns sound on makes it, though its script comes after (soundchoice.ts)
 * Wanted outright, and in every browser of the last three years: structuredClone (15.4, 94), ResizeObserver, Path2D, class fields, aspect-ratio.
 * Canvas filters, conic gradients, letterSpacing on a canvas, container queries and Object.hasOwn are not used.
 *
 *   node scripts/look/hardships.cjs                    everything (about four minutes)
 *   node scripts/look/hardships.cjs --only old         fetch, old, memory, styles or sound
 *   node scripts/look/hardships.cjs --shots DIR        a picture of each
 */
const { chromium } = require('playwright');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const root = path.join(__dirname, '../..');
const only = opt('only', '');
const shots = opt('shots', '');
let bad = 0;
const ok = (what, yes, more = '') => { if (!yes) bad++; console.log(`${yes ? 'PASS' : 'FAIL'}  ${what}${more ? `  (${more})` : ''}`); };
const saved = (name, key) => { const s = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `${name}.json.gz`)))); return key ? s[key] : s; };
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp' };

/** A worker that does this before its own script. */
const inWorker = src => `(() => { const W = window.Worker; window.Worker = function (u, o) { return new W(URL.createObjectURL(new Blob([${JSON.stringify(src)} + '; await import(' + JSON.stringify(String(u)) + ')'], { type: 'text/javascript' })), { type: 'module' }); }; })();`;
const NO_IDLE = 'delete window.requestIdleCallback; delete window.cancelIdleCallback;';
const NO_RESET = 'for (const P of [self.CanvasRenderingContext2D, self.OffscreenCanvasRenderingContext2D]) if (P) { delete P.prototype.reset; delete P.prototype.isContextLost; }';
const OLD = [
  ['Safari 16.0: no canvas in a worker, no reset, no idle time told', NO_IDLE + NO_RESET + 'delete window.OffscreenCanvas; delete window.OffscreenCanvasRenderingContext2D;' + inWorker('delete self.OffscreenCanvas')],
  ['Safari 16.4: a canvas in a worker that cannot be told to begin again', NO_IDLE + NO_RESET + inWorker(NO_RESET)],
  ['Firefox before 114: no module workers', "const W = window.Worker; window.Worker = function (u, o) { if (o && o.type === 'module') throw new TypeError('module workers are not supported'); return new W(u, o); };"],
  ['Firefox before 112: no roundRect, no inert', 'delete CanvasRenderingContext2D.prototype.roundRect; delete HTMLElement.prototype.inert;', 'field'],
  ['no createImageBitmap anywhere', 'delete window.createImageBitmap;' + inWorker('delete self.createImageBitmap')],
  ['workers that die as they start', "const W = window.Worker; window.Worker = function () { return new W(URL.createObjectURL(new Blob(['throw 1']))); };"],
  ['no storage', "const no = () => { throw new DOMException('no', 'SecurityError'); }; Object.defineProperty(window, 'sessionStorage', { get: no });"],
];

(async () => {
  const { build } = await import(require.resolve('vite', { paths: [root] }).replace(/index\.cjs$/, 'dist/node/index.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bird-hard-'));
  process.chdir(root);
  for (const v of ['one', 'two']) if (v === 'one' || !only || only === 'fetch') await build({ root, logLevel: 'error', build: { outDir: path.join(dir, v), emptyOutDir: true, minify: v === 'one' ? undefined : false } });
  // Like the portal: a file that is not there is answered with the page.
  let site = 'one';
  let gone = null;
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x').pathname;
    let f = path.join(dir, site, u);
    if (gone?.test(u) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dir, site, 'index.html');
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    r.end(fs.readFileSync(f));
  });
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const open = async (save, { first, prep, size = { width: 1280, height: 800 } } = {}) => {
    const context = await browser.newContext({ viewport: size, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.faults = [];
    page.on('pageerror', e => page.faults.push(e.message));
    await page.addInitScript(s => {
      localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', games: ['bird_bastard'] }));
      if (!localStorage.getItem(`bird_save_${s.id}`)) localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(s));
      localStorage.setItem('bird_levy_tour', '["local-dev"]');
      window.__born = `${Date.now()}/${Math.random()}`;
    }, save);
    if (first) await page.addInitScript(first);
    if (prep) await prep(page);
    await page.goto(`${base}/game/${save.id}`);
    return page;
  };
  const done = async (page, what) => {
    ok(`${what}: no page errors`, page.faults.length === 0, page.faults.join('; ').slice(0, 200));
    if (shots) await page.screenshot({ path: path.join(shots, `${what.replace(/\W+/g, '-').slice(0, 60)}.png`) });
    await page.context().close();
  };
  const full = page => page.waitForFunction(() => performance.getEntriesByName('dale-full').length, null, { timeout: 90000 }).then(() => true, () => false);
  const keptTick = (page, id) => page.evaluate(k => JSON.parse(localStorage.getItem(`bird_save_${k}`)).tick, id);
  try {
    if (!only || only === 'fetch') {
      for (const [what, file, open1, there] of [
        ['a panel that will not come', /Manor-.*\.js/, '[data-testid=manor-open]', '[data-testid=manor] h2'],
        ['the game itself that will not come', /GameScreen-.*\.js/, null, '[data-testid=dale]'],
        ['a field that will not come', /FieldScreen-.*\.js/, null, '[data-testid=field-map]'],
      ]) {
        let no = true;
        const page = await open(file.source.startsWith('Field') ? saved('bosworth_days', 'field') : saved('s_sum'), { prep: p => p.route(file, r => (no ? r.abort() : r.continue())) });
        if (open1) await page.click(open1);
        await page.waitForSelector('[data-testid=fetch-again]', { timeout: 15000 });
        ok(`${what}: it says so, and offers Try again`, /could not be fetched/.test(await page.locator('[data-testid=loading-error]').innerText()));
        no = false;
        await page.click('[data-testid=fetch-again]');
        ok(`${what}: Try again brings it`, await page.waitForSelector(there, { timeout: 15000 }).then(() => true, () => false));
        await done(page, what);
      }
      // The guided start holds the clock while a card is read: one that never comes must not hold it for ever.
      for (const no of [false, true]) {
        const s = saved('s_sum');
        const page = await open(s, { first: `localStorage.setItem('bird_tour_at', JSON.stringify({ '${s.id}': 'stock' }))`, prep: p => p.route(/GuidedTour-.*\.js/, r => (no ? r.abort() : r.continue())) });
        await full(page);
        if (!no) ok('the guided start’s card comes, and waits to be read', await page.waitForSelector('[data-tour-step=stock]', { timeout: 15000 }).then(() => true, () => false));
        else {
          await page.click('[data-testid=resume]', { timeout: 15000 }).catch(() => {});
          await page.waitForTimeout(6000);
          await page.click('[data-testid=pause]').catch(() => {});
          await page.waitForTimeout(2500);
          const tick = await keptTick(page, s.id);
          ok('a guided start that will not come: the dale is simply played', tick > s.tick, `${s.tick} to ${tick}`);
        }
        await done(page, no ? 'no guided start' : 'the guided start');
      }
      // The years between are a page over a dimmed dale: what stands in for it must be a page too, and lead somewhere.
      {
        let no = true;
        const page = await open(saved('saga_story', '2-close'), { prep: p => p.route(/YearsBetween-.*\.js/, r => (no ? r.abort() : r.continue())) });
        await page.click('[data-pick]', { timeout: 60000 });
        await page.click('[data-testid=turn]');
        await page.waitForSelector('.bb-over [data-testid=fetch-again]', { timeout: 20000 }).catch(() => {});
        ok('the years between that will not come: said on a page, with a way back to the list', await page.evaluate(() => { const c = document.querySelector('.bb-over .bb-card.bb-fetching'); return !!c && getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)' && /Your dales/.test(c.textContent); }));
        if (shots) await page.screenshot({ path: path.join(shots, 'years-lost.png') });
        no = false;
        await page.click('[data-testid=fetch-again]', { timeout: 5000 }).catch(() => {});
        ok('the years between that will not come: Try again brings them', await page.waitForSelector('[data-testid=chronicle]', { timeout: 15000 }).then(() => true, () => false));
        await done(page, 'the years between');
      }
      // The rules themselves (src/sim/wings.ts): a dale that wants some at once stands still until they are here, and is not ticked or saved over meanwhile.
      for (const [what, file, key, there] of [
        ['the rules of the field that will not come', /fieldwing-.*\.js/, ['bosworth_days', 'field'], '[data-testid=field-map]'],
        ['the rules of the road that will not come', /fieldwing-.*\.js/, ['bosworth_days', 'muster'], '[data-testid=dale]'],
        ['the questions that will not come', /storywing-.*\.js/, ['saga_story', '2-ask-terms'], '[data-pick]'],
      ]) {
        let no = true;
        const s = saved(...key);
        const page = await open(s, { prep: p => p.route(file, r => (no ? r.abort() : r.continue())) });
        await page.waitForSelector('[data-testid=fetch-again]', { timeout: 20000 }).catch(() => {});
        ok(`${what}: it says so, with Try again and a way back`, await page.evaluate(() => /could not be fetched/.test(document.querySelector('[data-testid=loading-error]')?.textContent ?? '') && /Back to your dales/.test(document.body.textContent)));
        await page.waitForTimeout(1500);
        ok(`${what}: nothing goes on meanwhile`, (await keptTick(page, s.id)) === s.tick && !(await page.locator('[data-testid=dale]').count()));
        if (shots) await page.screenshot({ path: path.join(shots, `${what.replace(/\W+/g, '-')}-lost.png`) });
        // Once more while the line is still down, and it is still asked for; then it comes back.
        await page.click('[data-testid=fetch-again]');
        await page.waitForTimeout(2500);
        ok(`${what}: tried again with the line still down, it says so again`, await page.locator('[data-testid=fetch-again]').isVisible());
        no = false;
        await page.click('[data-testid=fetch-again]');
        ok(`${what}: Try again brings them`, await page.waitForSelector(there, { timeout: 20000 }).then(() => true, () => false));
        await done(page, what);
      }
      {
        // In the first chapter nobody waits for them: they come quietly, once the dale is painted, and if they do not nothing is said.
        const s = { ...saved('saga_story', '1-close'), id: 'first', tick: 9000, status: 'active', result: null };
        s.saga = { ...s.saga, past: [], done: false };
        for (const down of [false, true]) {
          const asked = [];
          const page = await open(s, { prep: p => p.route(/(field|story)wing-.*\.js/, r => { asked.push(r.request().url().match(/(\w+)wing-/)[1]); return down ? r.abort() : r.continue(); }) });
          await full(page);
          ok(`the first chapter${down ? ', with the line down' : ''}: the dale is played without the wings`, asked.length === 0, asked.join());
          await page.waitForTimeout(16000);
          ok(`the first chapter${down ? ', with the line down' : ''}: what the second asks is sent for quietly, and the field is not`, asked.includes('story') && !asked.includes('field') && !(await page.locator('[data-testid=fetch-again]').count()) && (await page.locator('[data-testid=dale]').isVisible()), asked.join());
          await done(page, `the first chapter${down ? ' with the line down' : ''}`);
        }
      }
      const save = saved('s_sum');
      const page = await open(save);
      await page.click('[data-testid=resume]');
      await page.waitForTimeout(3000);
      const born = await page.evaluate(() => window.__born);
      site = 'two';
      await page.click('[data-testid=manor-open]');
      await page.waitForFunction(b => window.__born !== b, born, { timeout: 15000 }).catch(() => {});
      await page.waitForSelector('[data-testid=dale]', { timeout: 15000 });
      ok('a new version put up while somebody plays: the page is opened again', (await page.evaluate(() => window.__born)) !== born);
      const tick = await keptTick(page, save.id);
      ok('a new version put up: with all that was played', tick > save.tick, `${save.tick} to ${tick}`);
      gone = /Manor-/;
      const again = await page.evaluate(() => window.__born);
      await page.click('[data-testid=manor-open]');
      await page.waitForTimeout(3000);
      ok('and it does not go round and round', (await page.evaluate(() => window.__born)) === again && (await page.locator('[data-testid=fetch-again]').isVisible()));
      gone = null;
      site = 'one';
      await done(page, 'a new version');
    }
    if (!only || only === 'old') for (const [what, first, where] of OLD) {
      const page = await open(where === 'field' ? saved('bosworth_days', 'field') : saved('s_sum'), { first });
      const from = Date.now();
      if (where === 'field') { await page.click('[data-testid=field-begin]', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(6000); ok(`${what}: the field is drawn`, await page.evaluate(() => { const c = document.querySelector('[data-testid=field-map]'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4096) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); return seen.size > 40; })); } else {
        ok(`${what}: the dale is whole`, await full(page), `${((Date.now() - from) / 1000).toFixed(1)}s`);
        await page.waitForTimeout(1500);
        ok(`${what}: the pictures on the rail are there`, await page.evaluate(() => [...document.querySelectorAll('.bb-rail canvas, nav canvas, .bb-goingup canvas')].slice(0, 6).every(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 40) if (d[i]) return true; return false; })));
      }
      await done(page, what);
    }
    if (!only || only === 'memory') {
      // A page out of sight that has every canvas emptied under it, and is told nothing.
      const track = 'window.__all = []; const m = document.createElement.bind(document); document.createElement = (n, o) => { const e = m(n, o); if (n === "canvas") window.__all.push(new WeakRef(e)); return e; }; window.__hide = v => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };';
      const lit = page => page.evaluate(() => { const c = document.querySelector('[data-testid=dale]'); const o = document.body.appendChild(document.createElement('canvas')); const g = o.getContext('2d'); o.remove(); g.drawImage(c, 0, 0, 300, 150); const d = g.getImageData(0, 0, 300, 150).data; const seen = new Set(); for (let i = 0; i < d.length; i += 40) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); return seen.size; });
      const page = await open(saved('s_sum'), { first: track });
      await full(page);
      await page.waitForTimeout(1500);
      const before = await lit(page);
      await page.evaluate(() => { window.__hide('hidden'); for (const r of window.__all) { const c = r.deref(); if (c?.width) { const g = c.getContext('2d'); g?.save(); g?.setTransform(1, 0, 0, 1, 0, 0); g?.clearRect(0, 0, c.width, c.height); g?.restore(); } } });
      await page.waitForTimeout(400);
      ok('every canvas emptied while the page was away: the clock was stopped', await page.locator('[data-testid=resume]').isVisible());
      await page.evaluate(() => window.__hide('visible'));
      await page.waitForTimeout(7000);
      const after = await lit(page);
      ok('every canvas emptied while the page was away: the dale is painted again', after > before * 0.8, `${before} colours before, ${after} after`);
      ok('and so are the small map and the pictures', await page.evaluate(() => ['[data-testid=radar] canvas', '.bb-goingup canvas'].every(q => { const c = document.querySelector(q); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) if (d[i]) n++; return n > 20; })));
      await done(page, 'every canvas emptied');
      // A phone that gives a page so much and no more: past it there is no context to be had. Each canvas is counted once (it used to be at every frame, so that it was the frames that ran out), and one that has a context keeps it. This screen is a small one, and wants thirteen.
      const small = 'const real = HTMLCanvasElement.prototype.getContext; const all = new Set(), known = new WeakSet(), given = new WeakSet(); let refused = 0; window.__refused = () => refused; HTMLCanvasElement.prototype.getContext = function (...a) { if (!known.has(this)) { known.add(this); all.add(new WeakRef(this)); } let n = 0; for (const r of all) { const c = r.deref(); if (!c) all.delete(r); else n += c.width * c.height * 4; } if (n > 12e6 && !this.isConnected && !given.has(this)) { refused++; return null; } given.add(this); return real.apply(this, a); };';
      const tight = await open(saved('s_big'), { first: small, size: { width: 390, height: 780 } });
      await tight.waitForTimeout(9000);
      for (let i = 0; i < 6; i++) { await tight.mouse.move(200, 300); await tight.mouse.down(); await tight.mouse.move(60 + i * 40, 120, { steps: 6 }); await tight.mouse.up(); await tight.waitForTimeout(500); }
      await tight.click('[data-testid=pause]');
      await tight.waitForTimeout(2500);
      ok('twelve megabytes of canvas and no more: the dale is still drawn and the clock goes', (await lit(tight)) > 40 && (await tight.evaluate(() => window.__refused())) > 0, `${await lit(tight)} colours, ${await tight.evaluate(() => window.__refused())} refused`);
      await done(tight, 'twelve megabytes');
    }
    if (!only || only === 'styles') for (const [what, size] of [['no :has in the styles, wide', { width: 1280, height: 800 }], ['no :has in the styles, on a phone', { width: 375, height: 780 }], ['no :has in the styles, a phone on its side', { width: 780, height: 375 }]]) {
      const page = await open(saved('s_big'), { size, prep: p => p.route(/\.css$/, async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replaceAll(':has(', ':unheard-of(') }); }) });
      await page.waitForSelector('[data-testid=dale]');
      await page.waitForTimeout(3000);
      await page.click('[data-testid=manor-open]');
      await page.waitForSelector('[data-testid=manor] h2', { timeout: 10000 });
      const inside = await page.evaluate(() => { const b = document.querySelector('.bb-build').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth; });
      ok(`${what}: a panel lies within the screen`, inside);
      await done(page, what);
    }
    if (!only || only === 'sound') {
      // Every context there has been, and a browser that lets none sound but from inside a press, as Safari does.
      const strict = 'window.__heard = []; const R = window.AudioContext; let press = false; for (const e of ["pointerdown", "pointerup", "click", "keydown"]) window.addEventListener(e, () => { press = true; setTimeout(() => { press = false; }, 0); }, true); const wake = R.prototype.resume; R.prototype.resume = function () { if (!press && !this.__let) return new Promise(() => {}); this.__let = true; return wake.call(this); }; window.webkitAudioContext = class extends R { constructor() { super(); window.__heard.push(this); if (press) this.__let = true; else super.suspend(); } }; delete window.AudioContext;';
      const page = await open(saved('s_sum'), { first: strict, prep: p => p.route(/[Ss]ound-.*\.js/, async r => { await new Promise(q => setTimeout(q, 1200)); await r.continue(); }) });
      const states = () => page.evaluate(() => window.__heard.map(c => c.state).join());
      await page.waitForSelector('[data-testid=resume]');
      await page.waitForTimeout(1500);
      ok('sound: none is made before it is asked for', (await states()) === '', await states());
      await page.click('[data-testid=sound-toggle]');
      await page.waitForTimeout(2500);
      await page.click('[data-testid=resume]');
      await page.waitForTimeout(1500);
      ok('sound: the press that turns it on is enough, though its script came after', (await states()) === 'running', await states());
      await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForTimeout(600);
      ok('sound: silent while the page is away', (await states()) === 'suspended', await states());
      await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
      await page.click('[data-testid=resume]');
      await page.waitForTimeout(600);
      ok('sound: and back when time goes on', (await states()) === 'running', await states());
      await page.click('.bb-back');
      await page.waitForTimeout(800);
      ok('sound: nothing is left running when the dale is left', (await states()).split(',').every(q => q === 'closed'), await states());
      await done(page, 'sound');
    }
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(bad ? `${bad} failed` : 'all passed');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
