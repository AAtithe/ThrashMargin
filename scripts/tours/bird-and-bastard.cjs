/**
 * Rise of The Bird and The Bastard: plays the guided start end to end in a real browser.
 *
 *   npm run tours -- bird-and-bastard            # 4 runs: desktop and phone, light and dark, one from the button; two in The Stanleys and two in The Heiress
 *   npm run tours -- bird-and-bastard --quick    # 2 runs: desktop light, phone dark
 *
 * The game is made the way a player makes one (the lobby's Begin button, on the browser-storage path:
 * `tm_user` is set as CLAUDE.md describes for local UI checks and there is no token, so this never talks
 * to the API). The sign-in gate and the server's auth are untouched.
 *
 * Checks, per run: every step is shown, in order; the driver acts only on what the card names
 * (data-tour-target); no step but the welcome and closing cards completes itself while it is left alone for
 * 1.5 s (the building going up is the one thing being waited for, so it is not left alone); ring and card on
 * screen and the card not over its target; the clock stands still while a card is read; from the save: the
 * woodcutter stands, joined and staffed or on his way, and the tour is marked done; no page errors.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.TOUR_BASE || 'http://localhost:5311';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-and-bastard');
const QUICK = process.env.TOUR_QUICK === '1';
fs.mkdirSync(OUT, { recursive: true });

const STEPS = ['welcome', 'stock', 'build', 'choose', 'place', 'path', 'watch', 'ask', 'load', 'finish'];
const EXEMPT = new Set(['welcome', 'finish', 'watch']);
const HANDS_OFF_MS = 1500;
const VIEWPORTS = { desktop: { width: 1400, height: 900 }, phone: { width: 390, height: 844 } };
const RUNS = QUICK
  ? [{ vp: 'desktop', dark: false }, { vp: 'phone', dark: true }]
  : [{ vp: 'desktop', dark: false }, { vp: 'phone', dark: true }, { vp: 'desktop', dark: true, rerun: true, heiress: true }, { vp: 'phone', dark: false, heiress: true }];

const kept = name => JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(__dirname, `../../packages/bird-and-bastard/scripts/look/${name}.json.gz`))));
const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

/** Read as the game reads it: a dale with neighbours is kept packed. */
const readSave = page => page.evaluate(async () => {
  const { migrateState } = await import('/src/sim/state.ts');
  const raw = localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`);
  return raw && migrateState(JSON.parse(raw));
});
const stepNow = page => page.locator('[data-tour-step]').first().getAttribute('data-tour-step', { timeout: 1000 }).catch(() => null);

async function geometry(page, label, id) {
  const g = await page.evaluate(() => {
    const card = document.querySelector('[data-tour-step]');
    if (!card) return null;
    const box = e => { const r = e.getBoundingClientRect(); return { t: r.top, l: r.left, r: r.right, b: r.bottom }; };
    const sel = card.getAttribute('data-tour-target');
    const el = sel && document.querySelector(sel);
    const ring = document.querySelector('[data-tour-ring]');
    return { card: box(card), sel, target: el && box(el), ring: ring && box(ring), w: innerWidth, h: innerHeight };
  });
  const bad = m => problems.push(`${label} ${id}: ${m}`);
  if (!g) return bad('no card');
  if (g.card.l < -1 || g.card.r > g.w + 1 || g.card.t < -1 || g.card.b > g.h + 1) bad('card off screen');
  if (!g.sel) return;
  if (!g.target) return bad(`target ${g.sel} not found`);
  if (!g.ring) return bad('no ring');
  if (Math.abs(g.ring.t - g.target.t + 5) > 8 || Math.abs(g.ring.l - g.target.l + 5) > 8) bad('ring not on the target');
  if (g.target.t < -1 || g.target.l < -1 || g.target.t > g.h - 20 || g.target.l > g.w - 10) bad('target off screen');
  const cx = (Math.max(0, g.target.l) + Math.min(g.w, g.target.r)) / 2;
  const cy = (Math.max(0, g.target.t) + Math.min(g.h, g.target.b)) / 2;
  if (cx > g.card.l && cx < g.card.r && cy > g.card.t && cy < g.card.b) bad('card covers the target');
}

async function runOne(browser, run) {
  const label = `${run.vp}${run.dark ? '-dark' : ''}${run.rerun ? '-rerun' : ''}`;
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: run.vp === 'phone' });
  await ctx.addInitScript(([dark]) => {
    if (sessionStorage.getItem('tour-seeded')) return;
    sessionStorage.setItem('tour-seeded', '1');
    // An opt-in game: the account's list must name it.
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
    localStorage.removeItem('tm_token');
    localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
    localStorage.setItem('tm_motion', 'quick');
  }, [run.dark]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const fail = async msg => {
    problems.push(`${label}: ${msg}`);
    await page.screenshot({ path: path.join(OUT, `${label}.png`) }).catch(() => {});
  };
  try {
    await page.goto(`${BASE}/`);
    if (run.heiress) await page.getByRole('button', { name: /^The Heiress/ }).click({ timeout: 30000 });
    await page.getByRole('button', { name: 'Begin the game' }).click({ timeout: 30000 });
    await page.waitForURL(/\/game\//, { timeout: 15000 });
    if (!run.heiress) {
      // The Stanleys opens on its first page, and the guided start waits until that has been read.
      await page.locator('[data-testid="opening-close"]').waitFor({ timeout: 15000 });
      await wait(600);
      if (await page.locator('[data-tour-step]').count()) await fail('the tour is up under the opening page');
      await page.click('[data-testid="opening-close"]');
    }
    if (run.rerun) {
      await page.locator('[data-tour-step="welcome"]').waitFor({ timeout: 8000 });
      await page.click('[data-testid="tour-skip"]');
      if (await page.locator('[data-tour-step]').count()) await fail('skipping did not close the tour');
      await page.click('[data-testid="tour-open"]');
    }
    // The development server loads a page again when a file is changed under it, and nothing after that is the tour's doing.
    let whole = true;
    page.on('load', () => { if (whole) problems.push(`${label}: the page was loaded again in the middle`); });
    let last = -1;
    const left = new Set();
    const seen = [];
    for (let guard = 0; guard < 40; guard++) {
      if (!(await page.locator('[data-tour-step]').first().waitFor({ timeout: 8000 }).then(() => true, () => false))) break;
      const id = await stepNow(page);
      const i = STEPS.indexOf(id);
      if (i < last) { await fail(`went backwards to ${id}`); break; }
      if (i === last) { await wait(200); continue; }
      seen.push(id);
      last = i;
      await wait(500);
      const manual = (await page.locator('[data-tour-step]').first().getAttribute('data-tour-manual')) !== null;
      if (!EXEMPT.has(id)) {
        const clock = () => page.locator('[data-testid="when"]').textContent();
        const before = id === 'watch' ? null : await clock();
        await wait(HANDS_OFF_MS);
        const still = await stepNow(page);
        if (still !== id) { await fail(`step ${id} completed itself (now ${still})`); break; }
        if (before !== null && before !== await clock()) await fail(`the clock moved while ${id} was being read`);
      }
      await geometry(page, label, id);
      if (manual) {
        await page.click('[data-testid="tour-next"]');
        if (id === 'finish') break;
        continue;
      }
      if (id === 'watch') {
        await page.locator('[data-testid="speed"]').getByRole('button', { name: 'Faster' }).click();
        await page.waitForFunction(() => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step') !== 'watch', null, { timeout: 60000 }).catch(() => fail('the woodcutter was never built'));
        continue;
      }
      // Left in the middle and come back to: the plot put away, and then the page shut with the path not laid. It is taken up again from there.
      if (run.vp === 'phone' && id === 'place' && !left.has('place')) {
        left.add('place');
        await page.locator('[data-testid="hint"]').getByRole('button', { name: 'Cancel' }).click();
        if (!(await page.waitForFunction(() => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step') === 'build', null, { timeout: 6000 }).then(() => true, () => false))) await fail('putting the plot away left the run waiting for it');
        last = STEPS.indexOf('build') - 1;
        continue;
      }
      if (run.vp === 'phone' && id === 'path' && !left.has('path')) {
        left.add('path');
        whole = false;
        await page.reload();
        await page.locator('[data-tour-step]').first().waitFor({ timeout: 20000 }).catch(() => {});
        whole = true;
        if ((await stepNow(page)) !== 'path') await fail(`opened again in the middle, the run was at ${await stepNow(page)}`);
        if (await page.locator('[data-testid="opening"]').count()) await fail('the first page was shown again in the middle of the run');
        await page.locator('[data-testid="join"]').waitFor({ timeout: 8000 }).catch(() => fail('the path was not taken up again'));
        await wait(800);
        await geometry(page, label, id);
      }
      const target = await page.locator('[data-tour-step]').first().getAttribute('data-tour-target');
      if (id === 'place') {
        // The marker lets clicks through to the dale, so press where it stands.
        const r = await page.locator(target).boundingBox();
        await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
      } else await page.click(target, { timeout: 20000 }); // Four dales drawn at once on a crowded machine leave seconds between frames, and a click waits for frames.
      await page.waitForFunction(x => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step') !== x, id, { timeout: 6000 }).catch(() => fail(`step ${id} did not finish when its target was pressed`));
    }
    whole = false;
    // The player is not dropped: what to do next is on the screen, with the button that does it.
    await wait(600);
    const next = await page.locator('[data-testid="advice-do"]').boundingBox({ timeout: 5000 }).catch(() => null);
    const tallest = page.viewportSize().height;
    if (!next || next.y < 0 || next.y + next.height > tallest) await fail('the run ended and what to do next is not on the screen');
    const missing = STEPS.filter(s => !seen.includes(s));
    if (missing.length) await fail(`steps never shown: ${missing.join(', ')}`);
    if (await page.locator('[data-tour-step]').count()) await fail('the tour did not close at the end');
    // Leaving the page writes the clock's last save.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const save = await readSave(page);
    if (!save) await fail('no save in localStorage');
    else {
      const cutter = save.buildings.find(b => b.kind === 'woodcutter');
      if (!cutter || !cutter.up) await fail('no woodcutter stands in the save');
      else if (!save.roads.some(r => r.a === cutter.flag || r.b === cutter.flag)) await fail('the woodcutter has no path in the save');
      if (save.tick < 50) await fail(`the clock hardly moved (${save.tick})`);
      const done = await page.evaluate(() => JSON.parse(localStorage.getItem('bird_tour_done') || '[]'));
      if (!done.includes(save.id)) await fail('finishing did not mark the tour done for this game');
      await page.reload();
      await page.locator('[data-testid="dale"]').waitFor({ timeout: 15000 });
      await wait(800);
      if (await page.locator('[data-tour-step]').count()) await fail('the tour was offered again on reopening');
    }
    // Afterwards, in dales kept for looking at. A building whose door falls on a path is joined by it, and no path is asked for.
    const open = async name => {
      const s = kept(name);
      await page.evaluate(([id, text]) => localStorage.setItem(`bird_save_${id}`, text), [s.id, JSON.stringify(s)]);
      await page.goto(`${BASE}/game/${s.id}`);
      await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
      await wait(1200);
    };
    await open('war_burn');
    const had = (await readSave(page)).buildings.length;
    if (await page.locator('[data-testid="alarm-told"]').count()) await page.click('[data-testid="alarm-told"]');
    await page.click('[data-testid="rail-timber"]');
    await page.click('[data-build="sawpit"]');
    await wait(900);
    const r = await page.locator('[data-testid="map-target"]').boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await wait(500);
    const after = await readSave(page);
    if (after.buildings.length !== had + 1) await fail('the sawpit was not placed where the ring was');
    else if (await page.locator('[data-testid="hint"]').count()) await fail('a building joined by its door is asked where its path is to go');
    // Whatever is chosen, what to do next stays in sight.
    await open('s_sum');
    if (await page.locator('[data-testid="resume"]').count()) await page.click('[data-testid="resume"]');
    await page.click('[data-chain="bread"]');
    await page.locator('.bb-side[data-chosen]').waitFor({ timeout: 8000 });
    const line = page.locator('.bb-side [data-testid="next"]');
    if (!(await line.isVisible())) await fail('a building is chosen, and what to do next is out of sight');
    else { await line.click(); if (!(await page.locator('[data-testid="advice"]').waitFor({ timeout: 5000 }).then(() => true, () => false))) await fail('the line that says what to do next does not lead to it'); }
  } catch (e) {
    await fail(`crashed: ${e.message.split('\n')[0]}`);
  }
  if (errors.length) problems.push(`${label}: page errors: ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${problems.some(p => p.startsWith(label)) ? 'FAIL' : 'ok  '} ${label}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  // Side by side: most of a run is waiting for a woodcutter's hut to go up.
  await Promise.all(RUNS.map(run => runOne(browser, run)));
  await browser.close();
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(problems.length ? 1 : 0);
})();
