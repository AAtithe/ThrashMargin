/**
 * Mahjong: plays the guided first hand end to end in a real browser.
 *
 *   npm run tours -- mahjong            # 4 runs: desktop and phone, light and dark, and a rerun from the header
 *   npm run tours -- mahjong --quick    # 2 runs: desktop light, phone dark
 *
 * The game is made the way a player makes one (the lobby's Begin button, on the browser-storage
 * path: `tm_user` is set as CLAUDE.md describes for local UI checks and there is no token, so this
 * never talks to the API). The sign-in gate and the server's auth are untouched.
 *
 * Checks, per run:
 * - The tour opens on the game's first table and reaches its closing card. The driver acts only on
 *   what the card names (`data-tour-target`), or presses the card's own Next on a read-only step.
 * - No step completes itself: every step but the welcome and closing cards is left alone for 1.5 s
 *   and must still be showing.
 * - Every step is shown, in order, never going backwards.
 * - Geometry once settled: the ring is round the target, the target and the card are on screen, and
 *   the card does not cover the middle of the target.
 * - The computer players wait while a read-only card is up, and play on once the tour ends.
 * - From the save in localStorage: the run's discard really happened (seat 0 let a tile go), and
 *   finishing marks the tour done for that game, so reopening the game does not offer it again.
 * - No console errors or page errors.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.TOUR_BASE || 'http://localhost:5310';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'mahjong');
const QUICK = process.env.TOUR_QUICK === '1';
fs.mkdirSync(OUT, { recursive: true });

const STEPS = ['welcome', 'hand', 'coach', 'discard', 'pond', 'left', 'claims', 'finish'];
const EXEMPT = new Set(['welcome', 'finish']);
const HANDS_OFF_MS = 1500;
const VIEWPORTS = { desktop: { width: 1400, height: 900 }, phone: { width: 390, height: 844 } };

const RUNS = QUICK
  ? [{ vp: 'desktop', dark: false }, { vp: 'phone', dark: true }]
  : [{ vp: 'desktop', dark: false }, { vp: 'phone', dark: true }, { vp: 'desktop', dark: true }, { vp: 'phone', dark: false, rerun: true }];

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

async function readSave(page) {
  return page.evaluate(() => {
    const id = location.pathname.split('/game/')[1];
    const raw = localStorage.getItem(`mahjong_save_${id}`);
    return raw ? JSON.parse(raw) : null;
  });
}

async function geometry(page) {
  return page.evaluate(() => {
    const card = document.querySelector('[data-tour-step]');
    if (!card) return null;
    const sel = card.getAttribute('data-tour-target');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const c = card.getBoundingClientRect();
    const out = { card: { top: c.top, left: c.left, right: c.right, bottom: c.bottom }, vw, vh, sel };
    if (!sel) return out;
    const el = document.querySelector(sel);
    const ring = document.querySelector('[data-tour-ring]');
    if (!el) return { ...out, missing: true };
    const t = el.getBoundingClientRect();
    out.target = { top: t.top, left: t.left, right: t.right, bottom: t.bottom };
    if (ring) {
      const r = ring.getBoundingClientRect();
      out.ring = { top: r.top, left: r.left, right: r.right, bottom: r.bottom };
    }
    return out;
  });
}

function checkGeometry(label, step, g) {
  const bad = msg => problems.push(`${label} ${step}: ${msg}`);
  if (!g) return bad('no card');
  if (g.card.left < -1 || g.card.right > g.vw + 1 || g.card.top < -1 || g.card.bottom > g.vh + 1) bad('card off screen');
  if (!g.sel) return;
  if (g.missing) return bad(`target ${g.sel} not found`);
  if (!g.ring) return bad('no ring');
  const near = (a, b) => Math.abs(a - b) <= 10;
  if (!near(g.ring.top, g.target.top - 6) || !near(g.ring.left, g.target.left - 6)) bad('ring not on the target');
  // The target must be on screen, at least its top-left part (a tall table may run below the fold).
  if (g.target.top < -1 || g.target.left < -1 || g.target.top > g.vh - 20) bad('target off screen');
  const cx = (g.target.left + g.target.right) / 2;
  const cy = (g.target.top + Math.min(g.target.bottom, g.vh)) / 2;
  if (cx > g.card.left && cx < g.card.right && cy > g.card.top && cy < g.card.bottom) bad('card covers the target');
}

async function runOne(browser, run) {
  const label = `${run.vp}${run.dark ? '-dark' : ''}${run.rerun ? '-rerun' : ''}`;
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp] });
  await ctx.addInitScript(([dark]) => {
    if (sessionStorage.getItem('tour-seeded')) return;
    sessionStorage.setItem('tour-seeded', '1');
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false }));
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
    await page.getByRole('button', { name: 'Begin the game' }).click({ timeout: 30000 });
    await page.waitForURL(/\/game\//, { timeout: 15000 });

    if (run.rerun) {
      // Skip the offered tour, play a moment, then ask for it from the header.
      await page.locator('[data-tour-step="welcome"]').waitFor({ timeout: 8000 });
      await page.click('[data-testid="tour-skip"]');
      if (await page.locator('[data-tour-step]').count()) await fail('skipping did not close the tour');
      await page.click('[data-testid="tour-open"]');
    }

    const seen = [];
    let lastIndex = -1;
    let heldChecked = false;
    for (let guard = 0; guard < 60; guard++) {
      const card = page.locator('[data-tour-step]');
      const present = await card.first().waitFor({ timeout: 10000 }).then(() => true, () => false);
      if (!present) break;
      const id = await card.first().getAttribute('data-tour-step');
      const idx = STEPS.indexOf(id);
      if (idx < lastIndex) { await fail(`went backwards to ${id}`); break; }
      if (idx !== lastIndex) {
        seen.push(id);
        lastIndex = idx;
        await wait(300);
        if (!EXEMPT.has(id)) {
          await wait(HANDS_OFF_MS);
          const still = await page.locator('[data-tour-step]').first().getAttribute('data-tour-step').catch(() => null);
          if (still !== id) { await fail(`step ${id} completed itself (now ${still})`); break; }
        }
        checkGeometry(label, id, await geometry(page));
      }
      // The computer players hold while a read-only card is up: check once, on the first one after
      // the player's discard.
      if (id === 'pond' && !heldChecked) {
        heldChecked = true;
        const a = (await readSave(page))?.actions;
        await wait(1500);
        const b = (await readSave(page))?.actions;
        if (a !== b) await fail(`the table moved under a read-only card (${a} -> ${b} actions)`);
      }
      const manual = (await card.first().getAttribute('data-tour-manual')) !== null;
      if (manual) {
        await page.click('[data-testid="tour-next"]');
        if (id === 'finish') break;
        await wait(250);
        continue;
      }
      // The one action step: discard. Act on the element the card names.
      const target = await card.first().getAttribute('data-tour-target');
      if (target !== '[data-testid="my-hand"]') { await fail(`discard step names ${target}, not the hand`); break; }
      const tile = page.locator(`${target} [data-testid="hand-tile"]`).first();
      await tile.click();
      await tile.click();
      await page.waitForFunction(() => !document.querySelector('[data-tour-step="discard"]'), null, { timeout: 5000 }).catch(() => {});
    }

    const missing = STEPS.filter(s => !seen.includes(s));
    if (missing.length) await fail(`steps never shown: ${missing.join(', ')}`);
    if (await page.locator('[data-tour-step]').count()) await fail('the tour did not close at the end');

    const save = await readSave(page);
    if (!save) await fail('no save in localStorage');
    else {
      const claimed = save.players.reduce((n, p) => n + p.melds.filter(m => m.from === 0).length, 0);
      if (save.players[0].discards.length + claimed < 1 && !(save.result && save.result.from === 0)) await fail('the run\'s discard is not in the save');
      const done = await page.evaluate(() => JSON.parse(localStorage.getItem('mahjong_tour_done') || '[]'));
      if (!done.includes(save.id)) await fail('finishing did not mark the tour done for this game');
      // Play resumes once the tour is over.
      const before = save.actions;
      await page.waitForFunction(
        n => {
          const id = location.pathname.split('/game/')[1];
          const s = JSON.parse(localStorage.getItem(`mahjong_save_${id}`) || 'null');
          return s && (s.actions > n || (s.phase === 'discard' && s.turn === 0) || (s.phase === 'claim' && s.claims[0] === null) || s.phase === 'handEnd');
        },
        before,
        { timeout: 15000 },
      ).catch(() => fail('the computer players did not resume after the tour'));
      // Reopening the game does not offer the tour again.
      await page.reload();
      await page.locator('[data-testid="table"]').waitFor({ timeout: 15000 });
      await wait(800);
      if (await page.locator('[data-tour-step]').count()) await fail('the tour was offered again on reopening');
    }
  } catch (e) {
    await fail(`crashed: ${e.message.split('\n')[0]}`);
  }
  const real = errors.filter(e => !/React Router Future Flag/.test(e));
  if (real.length) problems.push(`${label}: page errors: ${real.slice(0, 3).join(' | ')}`);
  console.log(`${problems.some(p => p.startsWith(label)) ? 'FAIL' : 'ok  '} ${label}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const run of RUNS) await runOne(browser, run);
  await browser.close();
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(problems.length ? 1 : 0);
})();
