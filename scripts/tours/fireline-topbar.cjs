/**
 * Fireline's top bar with a mouse, at every window width.
 *
 * Run after the guided tour by scripts/tours/fireline.cjs, or alone:
 *   TOUR_BASE=http://localhost:5306 node scripts/tours/fireline-topbar.cjs   (with Vite running)
 *
 * The bar once needed about 1430px and took its full form from 1100px, so Fullscreen sat off the edge
 * of every window between, and the shell clips, so nothing could scroll to it. The bar now measures
 * itself (`useBarFit`, layout.ts). In a two-sided skirmish, a four-sided battle and a campaign
 * mission, with the ordinary font, a wide one and the save warning showing, going down through the
 * widths and back up, this fails if:
 * - any control in the bar leaves the window, overlaps another or sits outside the bar's height;
 * - Fullscreen is neither in the row nor in the Menu, or is not in the row at 1100px and wider;
 * - the bar does not return to its full form when the window is wide again.
 * It then really enters and leaves fullscreen by the button at three widths, which makes the label
 * longer, and checks the bar and that the battle screen fills the window both times.
 */
const path = require('path');

const USER = JSON.stringify({ userId: 'local-dev', username: 'local-dev' });
const WIDTHS = [2560, 1920, 1680, 1536, 1440, 1430, 1420, 1366, 1280, 1239, 1200, 1179, 1150, 1100, 1099, 1024, 900, 800, 761];
const CASES = [
  { name: 'skirmish', kind: 'skirmish', sides: 2 },
  { name: 'four sides', kind: 'skirmish', sides: 4 },
  { name: 'mission', kind: 'mission' },
];
const STATES = [
  { name: 'ordinary' },
  { name: 'wide font', wide: true },
  { name: 'save warning', wide: true, unsaved: true },
];

const build = (page, c) =>
  page.evaluate(async c => {
    const id = `top-bar-${c.kind}-${c.sides || 0}`;
    let save;
    let entry = {};
    if (c.kind === 'mission') {
      const cs = await import('/src/campaign/save.ts');
      const pr = await import('/src/campaign/progression.ts');
      const ms = await import('/src/campaign/missions.ts');
      const mi = await import('/src/sim/mission.ts');
      const sv = cs.newCampaignSave(id, 'Top bar campaign', 'Me', 0);
      const spec = ms.MISSIONS.find(m => m.id === 'fireline');
      const battle = mi.createMissionState(pr.campaignMission(sv.campaign, spec), pr.missionContext(sv.campaign, spec, id, 0));
      save = { ...sv, campaign: { ...sv.campaign, lastMission: spec.id }, battle };
      entry = { kind: 'campaign' };
    } else {
      const st = await import('/src/sim/state.ts');
      save = st.createInitialState(id, 'A battle with quite a long name', { seed: 'top-bar', createdAt: 0, setup: { tech: 'advanced', sides: c.sides, mode: c.sides > 2 ? 'teams' : 'ffa' } });
    }
    localStorage.setItem('fireline_save_' + id, JSON.stringify(save));
    localStorage.setItem('fireline_saves', JSON.stringify([{ id, name: 'Top bar', turn: 0, status: 'active', savedAt: Date.now(), ...entry }]));
    return id;
  }, c);

/** What is wrong with the bar as it stands, and how it is arranged. */
const readBar = page =>
  page.evaluate(() => {
    const bar = document.querySelector('.fl-d-top');
    const box = bar.getBoundingClientRect();
    const name = e => (e.getAttribute('aria-label') || e.textContent || e.className).trim().slice(0, 30);
    const parts = [...bar.querySelectorAll('button, input, .fl-d-save, .fl-d-clock, .fl-d-mark, .fl-d-sides > span')].filter(e => e.getClientRects().length);
    const bad = [];
    const rects = parts.map(e => [name(e), e.getBoundingClientRect()]);
    for (const [n, r] of rects) {
      if (r.left < box.left - 0.5 || r.right > Math.min(box.right, innerWidth) + 0.5) bad.push(`"${n}" runs to ${Math.round(r.right)}px`);
      if (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) bad.push(`"${n}" is outside the bar's height`);
    }
    // 2px allowed: the speed buttons share a border.
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const [a, b] = [rects[i][1], rects[j][1]];
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) bad.push(`"${rects[i][0]}" lies over "${rects[j][0]}"`);
      }
    const shell = document.querySelector('.fl-shell').getBoundingClientRect();
    if (Math.abs(shell.width - innerWidth) > 1 || Math.abs(shell.height - innerHeight) > 1) bad.push(`the battle screen is ${shell.width} by ${shell.height} in a window ${innerWidth} by ${innerHeight}`);
    if (box.height > 52) bad.push(`the bar is ${Math.round(box.height)}px tall`);
    return { bad, fit: bar.dataset.fit, inBar: !!bar.querySelector('[data-testid="fullscreen"]') };
  });

async function checkTopBar(browser, base, problems, out) {
  const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const runCase = async c => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    const fail = async msg => {
      problems.push(`top bar, ${c.name}: ${msg}`);
      if (out) await page.screenshot({ path: path.join(out, `top-bar-${problems.length}.png`) }).catch(() => {});
    };
    page.on('pageerror', e => problems.push(`top bar, ${c.name}: page error: ${e.message}`));
    const open = async id => {
      await page.goto(`${base}/game/${id}`);
      await page.locator('.fl-d-top').waitFor();
      await page.getByTestId('pause').click();
    };
    try {
      await page.goto(base + '/');
      await page.evaluate(u => {
        localStorage.setItem('tm_user', u);
        localStorage.setItem('fireline_tour_seen', '1');
      }, USER);
      const id = await build(page, c);
      await open(id);

      for (const st of STATES) {
        if (st.unsaved) {
          // As in fireline-touch.cjs: signed in to an account whose battle loads and whose saves fail.
          const state = await page.evaluate(id => {
            localStorage.setItem('tm_token', 'e30.' + btoa(JSON.stringify({ exp: 9999999999 })) + '.x');
            localStorage.setItem('tm_last_active', String(Date.now()));
            localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false }));
            return JSON.parse(localStorage.getItem('fireline_save_' + id));
          }, id);
          await page.route('**/api/play/fireline**', r => {
            const q = r.request();
            if (q.method() !== 'GET') return r.fulfill({ status: 500, json: { message: 'Top bar check: saves fail.' } });
            return r.fulfill({ json: q.url().includes('id=') ? { state, version: 1 } : { saves: [] } });
          });
          await page.setViewportSize({ width: 1440, height: 800 });
          await open(id);
          await page.keyboard.press('Control+s');
          await page.locator('.fl-d-top .fl-d-save[data-state="error"]').waitFor();
        }
        if (st.wide) await page.addStyleTag({ content: '.fl-d-top, .fl-d-top * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
        for (const w of [...WIDTHS, ...[...WIDTHS].reverse()]) {
          await page.setViewportSize({ width: w, height: 800 });
          await settle(page);
          const b = await readBar(page);
          for (const m of b.bad.slice(0, 3)) await fail(`${st.name}, ${w}px: ${m}`);
          if (!b.inBar) {
            if (w >= 1100) await fail(`${st.name}, ${w}px: Fullscreen is not in the row`);
            await page.getByTestId('menu-button').click();
            if (!(await page.getByTestId('menu').getByTestId('fullscreen').isVisible())) await fail(`${st.name}, ${w}px: no way to fullscreen`);
            await page.getByTestId('menu').getByRole('button', { name: 'Close', exact: true }).click();
          }
          if (w === 2560 && b.fit !== '0') await fail(`${st.name}: the bar is still folded (${b.fit}) at 2560px`);
        }
      }

      // The real thing: in by the button, out by the button.
      for (const w of [1100, 1280, 1440]) {
        await page.setViewportSize({ width: w, height: 800 });
        await settle(page);
        for (const on of [true, false]) {
          await page.locator('.fl-d-top').getByTestId('fullscreen').click({ timeout: 4000 });
          await page.waitForFunction(want => !!document.fullscreenElement === want, on, { timeout: 4000 });
          await settle(page);
          for (const m of (await readBar(page)).bad.slice(0, 3)) await fail(`${on ? 'entering' : 'leaving'} fullscreen at ${w}px: ${m}`);
        }
      }
    } catch (e) {
      await fail(e.message.split('\n')[0]);
    } finally {
      await ctx.close();
    }
  };
  await Promise.all(CASES.map(runCase));
}

module.exports = { checkTopBar };

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    const problems = [];
    try {
      await checkTopBar(browser, process.env.TOUR_BASE || 'http://localhost:5306', problems, process.env.TOUR_OUT);
    } finally {
      await browser.close();
    }
    if (problems.length) {
      console.error(`Top bar: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
      process.exit(1);
    }
    console.log("Fireline's top bar fits at every width, Fullscreen always in reach.");
  })();
}
