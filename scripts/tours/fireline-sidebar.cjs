/**
 * Fireline's right bar never scrolls (fireline-heroes-design.md, section 6, U1.1).
 *
 * Run after the guided tour by scripts/tours/fireline.cjs, or alone:
 *   TOUR_BASE=http://localhost:5306 node scripts/tours/fireline-sidebar.cjs   (with Vite running)
 *
 * The owner: "the right bar shouldn't be scrollable, redesign it so it's always all visible". Before
 * the redesign the aside scrolled at 1366 by 768 (723 of 818 pixels showing). In each battle below,
 * at 1280x720, 1366x768, 1440x900, 1920x1080 with a mouse and 375x812 and 812x375 with a finger, this
 * fails if:
 * - the aside scrolls (scrollHeight above clientHeight by more than a pixel), or anything inside it is
 *   a scroll box, or any deck panel holds more than it shows;
 * - the page or the aside scrolls sideways;
 * - the radar is under 132 pixels across;
 * - Credits, Power, the radar, the Build button or the Tech tree button is not wholly on screen.
 * The battles: an empty one with the old key bindings legend remembered open; 24 mixed units selected;
 * a lone hero; a Training Centre with Projects; a Bunker at level 2 holding a garrison; research with
 * five full queues; Grand War with Industry and an Intelligence Centre; eras on.
 *
 * Battles are seeded through the real simulation (Vite serves the source modules) and kept as browser
 * saves; the selection is made through the development-only `window.__flSelect`. Only the client-side
 * `tm_user` is set: the sign-in gate and the server's auth are untouched.
 */
const path = require('path');

const USER = JSON.stringify({ userId: 'local-dev', username: 'local-dev' });
const DESKTOP = [
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
const PHONE = [
  [375, 812],
  [812, 375],
];
const SCENARIOS = ['empty', 'army', 'hero', 'projects', 'bunker', 'queues', 'grand', 'eras'];

/** Builds one battle in the page and returns its id and the ids to select. */
const build = (page, name) =>
  page.evaluate(async name => {
    const st = await import('/src/sim/state.ts');
    const sides = await import('/src/sim/sides.ts');
    const rules = await import('/src/sim/rules.ts');
    const id = `sidebar-${name}`;
    const base = { tech: 'advanced', map: 'coast' };
    const setups = {
      empty: base,
      army: base,
      hero: { ...base, heroes: true },
      projects: { ...base, industry: true, territory: true, production: true },
      bunker: { ...base, structureUpgrades: true, strategicBuildings: true },
      queues: base,
      grand: { ...rules.GRAND_PRESETS.frontier, industry: true, strategicBuildings: true },
      eras: { ...base, eras: true },
    };
    const s = st.createInitialState(id, `Sidebar check: ${name}`, { seed: 'sidebar', createdAt: 0, setup: setups[name] });
    const o = sides.startOf(s, 0);
    const dx = o.x < s.mapW / 2 ? 1 : -1;
    const at = i => [Math.round(o.x + dx * (4 + 4 * (i % 4))), Math.round(o.y + 4 + 4 * Math.floor(i / 4))];
    const put = (kinds, from = 0) => kinds.map((k, i) => st.addBuilding(s, 0, k, ...at(from + i), -100));
    put(['power', 'power', 'power', 'power', 'refinery', 'barracks', 'factory']);
    let select = [];
    if (name === 'army') {
      const kinds = ['rifleman', 'rifleman', 'rocketeer', 'tank', 'tank', 'hauler', 'medic', 'rifleman'];
      for (let i = 0; i < 24; i++) select.push(st.addUnit(s, 0, kinds[i % kinds.length], o.x - 3 + (i % 6), o.y - 3 - Math.floor(i / 6)).id);
    }
    if (name === 'hero') {
      put(['academy'], 7);
      select = [st.addUnit(s, 0, 'commando', o.x + 0.5, o.y - 2.5).id];
      (await import('/src/sim/heroes.ts')).enlistHeroes(s);
    }
    if (name === 'projects') {
      const [tc] = put(['trainingcentre'], 7);
      select = [tc.id];
    }
    if (name === 'bunker') {
      const [b] = put(['bunker'], 7);
      b.level = 2;
      b.garrison = [0, 1, 2].map(i => {
        const u = st.addUnit(s, 0, 'rifleman', b.x, b.y);
        s.units = s.units.filter(x => x.id !== u.id);
        return u;
      });
      select = [b.id];
    }
    if (name === 'queues') {
      put(['researchlab', 'helipad', 'shipyard', 'techcentre'], 7);
      const p = s.players[0];
      p.credits = 50000;
      p.queues = {
        building: ['power', 'refinery', 'barracks', 'factory', 'power'].map(kind => ({ kind, progress: 10 })),
        infantry: ['rifleman', 'rocketeer', 'medic', 'rifleman', 'rifleman'].map(kind => ({ kind, progress: 10 })),
        vehicle: ['tank', 'tank', 'hauler', 'tank', 'tank'].map(kind => ({ kind, progress: 10 })),
        air: ['gunship', 'gunship', 'gunship', 'gunship', 'gunship'].filter(k => k in rules.UNITS).map(kind => ({ kind, progress: 10 })),
        naval: Object.keys(rules.UNITS).filter(k => rules.UNITS[k].category === 'naval').slice(0, 5).map(kind => ({ kind, progress: 10 })),
      };
      p.research = { id: Object.keys(rules.UPGRADES)[0], progress: 10 };
    }
    if (name === 'grand') put(['intelcentre'], 7);
    if (name === 'eras') put(['researchlab'], 7);
    localStorage.setItem('fireline_save_' + id, JSON.stringify(s));
    localStorage.setItem('fireline_saves', JSON.stringify([{ id, name: 'Sidebar check', turn: 0, status: 'active', savedAt: Date.now() }]));
    return { id, select };
  }, name);

/** What is wrong with the aside as it stands. */
const readAside = page =>
  page.evaluate(() => {
    const bad = [];
    const aside = document.querySelector('aside.fl-d-side');
    if (!aside) return ['no aside'];
    if (aside.scrollHeight > aside.clientHeight + 1) bad.push(`the aside scrolls (${aside.clientHeight} of ${aside.scrollHeight}px showing)`);
    if (aside.scrollWidth > aside.clientWidth + 1) bad.push(`the aside scrolls sideways (${aside.scrollWidth} in ${aside.clientWidth}px)`);
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`the page scrolls sideways (${document.documentElement.scrollWidth}px)`);
    for (const el of aside.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        bad.push(`an inner scroll box (${el.className || el.tagName}, ${el.clientHeight} of ${el.scrollHeight}px)`);
        break;
      }
    }
    for (const el of aside.querySelectorAll('.fl-deck-body')) if (el.scrollHeight > el.clientHeight + 1) bad.push(`the deck holds more than it shows (${el.clientHeight} of ${el.scrollHeight}px)`);
    const radar = document.querySelector('#fl-minimap canvas');
    const rw = radar ? radar.getBoundingClientRect().width : 0;
    if (rw < 132) bad.push(`the radar is ${Math.round(rw)}px across`);
    const box = aside.getBoundingClientRect();
    for (const id of ['fl-credits', 'fl-power', 'fl-minimap', 'fl-build-open', 'fl-tech-open']) {
      const el = document.getElementById(id);
      if (!el) {
        bad.push(`no #${id}`);
        continue;
      }
      const r = el.getBoundingClientRect();
      const top = Math.max(0, box.top);
      const bottom = Math.min(innerHeight, box.bottom);
      if (r.width < 1 || r.top < top - 0.5 || r.bottom > bottom + 0.5 || r.left < Math.max(0, box.left) - 0.5 || r.right > Math.min(innerWidth, box.right) + 0.5)
        bad.push(`#${id} is not wholly on screen (${Math.round(r.top)} to ${Math.round(r.bottom)}, aside ${Math.round(top)} to ${Math.round(bottom)})`);
    }
    return bad;
  });

async function checkSidebar(browser, base, problems, out, { quick = false } = {}) {
  const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const failures = [];
  for (const phone of [false, true]) {
    const sizes = phone ? PHONE : quick ? DESKTOP.slice(0, 2) : DESKTOP;
    const ctx = await browser.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] }, deviceScaleFactor: 1, hasTouch: phone, isMobile: phone });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', e => problems.push(`sidebar: page error: ${e.message}`));
    try {
      await page.goto(base + '/');
      await page.evaluate(u => {
        localStorage.setItem('tm_user', u);
        localStorage.setItem('fireline_tour_seen', '1');
        localStorage.setItem('fireline_grand_tour_seen', '1');
        // The old Key bindings legend, remembered open: it must not cost the bar its fit.
        localStorage.setItem('fl_orders_open', '1');
      }, USER);
      for (const name of SCENARIOS) {
        const { id, select } = await build(page, name);
        await page.goto(`${base}/game/${id}`);
        await page.locator('aside.fl-d-side').waitFor();
        if (await page.getByTestId('pause').isVisible().catch(() => false)) await page.getByTestId('pause').click().catch(() => {});
        // A guided run that opened anyway is put away: it is not what is measured here.
        await page.evaluate(() => document.querySelector('[data-testid="tour-skip"]')?.click());
        if (select.length) await page.evaluate(ids => window.__flSelect(ids), select);
        for (const [w, h] of sizes) {
          await page.setViewportSize({ width: w, height: h });
          await settle(page);
          await page.waitForTimeout(150);
          await settle(page);
          const bad = await readAside(page);
          for (const m of bad.slice(0, 4)) {
            const msg = `sidebar, ${name}, ${w}x${h}: ${m}`;
            failures.push(msg);
            problems.push(msg);
          }
          if (bad.length && out) await page.screenshot({ path: path.join(out, `sidebar-${name}-${w}x${h}.png`) }).catch(() => {});
        }
      }
    } catch (e) {
      problems.push(`sidebar: ${e.message}`);
      if (out) await page.screenshot({ path: path.join(out, `sidebar-error.png`) }).catch(() => {});
    } finally {
      await ctx.close();
    }
  }
  return failures;
}

module.exports = { checkSidebar, buildSidebarBattle: build };

if (require.main === module) {
  const { chromium } = require('playwright');
  (async () => {
    const browser = await chromium.launch();
    const problems = [];
    try {
      await checkSidebar(browser, process.env.TOUR_BASE || 'http://localhost:5306', problems, process.env.TOUR_OUT, { quick: !!process.env.TOUR_QUICK });
    } finally {
      await browser.close();
    }
    if (problems.length) {
      console.error(`Sidebar: ${problems.length} problem(s):`);
      for (const p of problems) console.error('  - ' + p);
      process.exit(1);
    }
    console.log('Sidebar: the right bar fits without scrolling in every battle at every size.');
  })();
}
