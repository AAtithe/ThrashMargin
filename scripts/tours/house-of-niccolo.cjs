/**
 * The House of Niccolò: the guided first session, played in a browser on a fresh house.
 *
 *   npm run tours -- house-of-niccolo            # every variant below
 *   npm run tours -- house-of-niccolo --quick    # desktop light and a phone, from the intro card (CI)
 *
 * Each run founds a house through the lobby (only the client-side `tm_user` is set, so the game is
 * the local path; the sign-in gate and the server are untouched), in the lobby's default way to play
 * (Story) unless the run names another (`mode`: Classic or Free play, chosen on the lobby's cards; the
 * save is checked to be in that mode), and takes the tour from the
 * introduction card's offer, or in the `menu` variant from the Menu after the clock has run a while.
 * The run is driven by clicking whatever the card names (`data-tour-target`, an element id; for a
 * select, the option in `data-tour-value`); read-only steps (`data-tour-manual`) are dismissed with
 * Next; a step waiting on the clock (`data-tour-wait`) is waited out. On every step:
 *   - a new step is left alone for 1.5s and must not move on its own (the tour's steps all measure a
 *     change made during the run; a step that completes on arrival is the bug this catches);
 *   - once the card and ring have come to rest on the target (not after a fixed pause: the phone's
 *     sheet animates and the map pans), the target must be on screen, not under the card, what a
 *     click there actually hits, and enabled;
 *   - the clock is held: on every step before "Set the clock running" the date must not move, and in
 *     full mode pressing Normal (and Space) on a held step must not start it either.
 * At the end every step was shown, Finish marks the tour done for this save, and the save shows the
 * real effects of the run: the good bought into the train, the train in the city it was sent to, the
 * sale booked (sold count and the ledger's profit for the train), and a trade route with both cities.
 *
 * Variants (full): desktop light and dark, phone (touch, 375 wide) light and dark, the Menu start,
 * a run hidden by the Menu mid-step (it must come back on the same step), and a skip (the tour ends,
 * is remembered as skipped, and lets go of the clock), all in Story; then Classic on the desktop with
 * clean dice, and Free play on a phone and from the Menu (whose Chapter tab is its Goal tab, which the
 * card must say). Screenshots only on failure, into TOUR_OUT.
 * See scripts/tours/run.mjs.
 *
 * The road. Brigands can rob the train (a fifth to a half of its load goes) or, rarely, take it. The
 * full matrix plays on live dice and accepts each outcome only with its own evidence in the save and
 * on the cards: a clean run must show a profit; a robbed one a raid entry naming the train, a smaller
 * sale, the loss explained on the sale card, and the route still set; a seized one the train gone, a
 * raid entry, no sale, read-only sale and route cards, and a closing card that does not claim a route.
 * Two more full runs pin the dice to a robbery and to a seizure, so both paths are driven every time.
 * The quick runs (CI) pin the dice to a clean road: right after founding, the save's `rngSeed` is
 * overwritten and the page reloaded. The sim is pure and a day at a time equals several, and a new
 * house differs from another only in its id and seed, so the seed fixes every roll of the run; the
 * run then asserts that the road was in fact clean.
 */
const { chromium } = require('playwright');
const path = require('path');

const BASE = process.env.TOUR_BASE || 'http://localhost:5309';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'house-of-niccolo');
const QUICK = process.env.TOUR_QUICK === '1';
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 375, height: 812 } };
const USER = JSON.stringify({ userId: 'local-dev', username: 'local-dev' });
const IDLE_MS = 1500;
const HELD_STEPS_END = 'Set the clock running';
/**
 * Dice for a new house's first journey, Bruges to Calais with ten bales (seedFromString of the names,
 * found by playing the lesson in node: `tour-0` has no brigands at all, `tour-3594` loses 4 bales on
 * day 3, `tour-2848` loses the train on day 1).
 */
const SEED_CLEAN = 1245644686;
const SEED_ROBBED = 3959400967;
const SEED_SEIZED = 434989148;

// The pinned seeds give the same road in all three ways to play (the first journey is the same
// Bruges to Calais walk, and nothing a mode changes draws a die before it ends).
const runs = QUICK
  ? [
    { vp: 'desktop', theme: 'light', variant: 'intro', seed: SEED_CLEAN, expect: 'clean' },
    { vp: 'phone', theme: 'light', variant: 'intro', seed: SEED_CLEAN, expect: 'clean' },
  ]
  : [
    { vp: 'desktop', theme: 'light', variant: 'intro', poke: true },
    { vp: 'desktop', theme: 'dark', variant: 'intro', back: true },
    { vp: 'phone', theme: 'light', variant: 'intro', poke: true },
    { vp: 'phone', theme: 'dark', variant: 'intro' },
    { vp: 'desktop', theme: 'light', variant: 'menu' },
    { vp: 'phone', theme: 'light', variant: 'hidden' },
    { vp: 'desktop', theme: 'dark', variant: 'skip' },
    { vp: 'desktop', theme: 'light', variant: 'intro', seed: SEED_ROBBED, expect: 'robbed' },
    { vp: 'phone', theme: 'dark', variant: 'intro', seed: SEED_SEIZED, expect: 'seized' },
    { vp: 'desktop', theme: 'light', variant: 'intro', mode: 'classic', seed: SEED_CLEAN, expect: 'clean' },
    { vp: 'phone', theme: 'dark', variant: 'intro', mode: 'free' },
    { vp: 'desktop', theme: 'dark', variant: 'menu', mode: 'free' },
  ];

const problems = [];

async function openPage(browser, run) {
  const phone = run.vp === 'phone';
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(([user, theme]) => {
    localStorage.setItem('tm_user', user);
    localStorage.setItem('tm_theme', theme);
  }, [USER, run.theme]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('page error: ' + e.message));
  page.on('console', m => {
    if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('React Router Future Flag')) errors.push(`console.${m.type()}: ${m.text()}`);
  });
  return { ctx, page, errors };
}

const cardOf = page => page.evaluate(() => {
  const c = document.querySelector('[data-tour-step]');
  if (!c) return null;
  return {
    step: Number(c.getAttribute('data-tour-step')),
    target: c.getAttribute('data-tour-target') || '',
    value: c.getAttribute('data-tour-value') || '',
    manual: c.getAttribute('data-tour-manual') === '1',
    wait: c.getAttribute('data-tour-wait') === '1',
    done: c.getAttribute('data-tour-done') === '1',
    title: c.querySelector('h3')?.textContent || '',
    label: c.querySelector('p')?.textContent || '',
    buttons: [...c.querySelectorAll('button')].map(b => b.textContent.trim()),
  };
});

const dayOf = page => page.evaluate(() => Number(document.querySelector('[data-day]')?.getAttribute('data-day') ?? NaN));
const saveOf = (page, id) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), `hniccolo_save_${id}`);

/**
 * Waits (up to 5s) until the card and ring have stopped moving with the ring on `target`, and the
 * target itself has stopped moving (the sheet's height animates; the map pans to a city). False means
 * the tour never came to rest, which is a failure in its own right.
 */
async function settled(page, target) {
  let prev = '';
  for (let i = 0; i < 50; i++) {
    const now = await page.evaluate(t => {
      const card = document.querySelector('[data-tour-step]'), el = document.getElementById(t);
      const ring = document.querySelector('[data-tour-ring]');
      if (!card || !el || !ring || card.getAttribute('data-tour-target') !== t) return null;
      const box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
      const [rl, rt, rr, rb] = box(ring), [tl, tt, tr, tb] = box(el);
      if (Math.abs(rl + rr - tl - tr) > 2 || Math.abs(rt + rb - tt - tb) > 2) return null;
      return JSON.stringify([box(card), box(ring), box(el)]);
    }, target);
    if (now && now === prev) return true;
    prev = now || '';
    await page.waitForTimeout(120);
  }
  return false;
}

async function geometry(page, target) {
  return page.evaluate(t => {
    const el = document.getElementById(t), card = document.querySelector('[data-tour-step]');
    if (!el || !card) return null;
    const r = el.getBoundingClientRect(), k = card.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    // The screen is one 100dvh window: nothing outside the panel and the map may have scrolled.
    let scrolledBy = '';
    for (let e = document.getElementById('hn-sheet-panel')?.parentElement; e; e = e.parentElement) {
      if (e.scrollTop || e.scrollLeft) scrolledBy = `${e.tagName.toLowerCase()}.${e.className} by ${e.scrollTop},${e.scrollLeft}`;
    }
    if (window.scrollY) scrolledBy = `the window by ${window.scrollY}`;
    const head = document.querySelector('.hn-head')?.getBoundingClientRect();
    const hit = document.elementFromPoint(cx, cy);
    return {
      off: r.top < 0 || r.left < 0 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1,
      cardOff: k.top < 0 || k.left < 0 || k.bottom > innerHeight + 1 || k.right > innerWidth + 1,
      covers: !(k.right <= r.left || r.right <= k.left || k.bottom <= r.top || r.bottom <= k.top),
      hit: !!hit && (hit === el || el.contains(hit)),
      x: cx, y: cy,
      hitName: hit ? `${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}.${String(hit.className?.baseVal ?? hit.className).split(' ')[0]}` : 'nothing',
      scrolledBy: scrolledBy || (head && head.top < 0 ? 'the header is off the top' : ''),
      disabled: !!el.disabled,
      why: el.getAttribute('title') || '',
      select: el.tagName === 'SELECT',
    };
  }, target);
}

async function tourRun(page, run, local) {
  const label = `${run.vp}-${run.theme}-${run.variant}${run.mode ? `-${run.mode}` : ''}`;
  let shots = 0;
  const fail = async msg => {
    local.push(msg);
    if (shots++ < 3) await page.screenshot({ path: path.join(OUT, `${label}-${shots}.png`) }).catch(() => {});
  };
  const touch = run.vp === 'phone';
  const press = async loc => (touch ? loc.tap() : loc.click());
  // The ringed control is pressed where it is on screen, as a person would: Playwright's own click
  // first scrolls the element into view, and that scrolled the 100dvh screen sideways under a city.
  const pressAt = async (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));

  await page.goto(BASE + '/');
  const mode = run.mode || 'story';
  if (run.mode) await page.locator(`#hn-mode-${run.mode}`).click();
  await page.getByRole('button', { name: 'Begin →' }).first().click();
  await page.waitForURL(/\/game\//, { timeout: 15000 });
  const id = page.url().split('/game/')[1].split(/[?#]/)[0];
  const founded = await saveOf(page, id);
  if (!founded || founded.options.mode !== mode) { await fail(`founded a ${founded && founded.options.mode} house, not ${mode}`); return ''; }
  const offer = page.locator('[data-tour-offer]');
  try { await offer.waitFor({ timeout: 8000 }); } catch { await fail('the introduction card did not offer the tour'); return ''; }
  if (run.seed !== undefined) {
    // Pin the dice: the house is untouched on day 0, so only its seed changes, then load it again.
    await page.evaluate(([k, seed]) => {
      const g = JSON.parse(localStorage.getItem(k));
      g.rngSeed = seed;
      localStorage.setItem(k, JSON.stringify(g));
    }, [`hniccolo_save_${id}`, run.seed]);
    await page.reload();
    try { await offer.waitFor({ timeout: 8000 }); } catch { await fail('after pinning the dice the introduction card did not offer the tour'); return ''; }
    const pinned = await saveOf(page, id);
    if (!pinned || pinned.rngSeed !== run.seed || pinned.day !== 0) { await fail(`the dice did not pin: seed ${pinned && pinned.rngSeed}, day ${pinned && pinned.day}`); return ''; }
  }

  if (run.variant === 'menu') {
    // Close the introduction the other way (the clock starts at Normal), let some days pass, then
    // take the tour from the Menu: it must stop the clock and still find a train to teach on.
    await page.getByRole('button', { name: 'Open the books' }).click();
    const d0 = await dayOf(page);
    await page.waitForTimeout(2500);
    if ((await dayOf(page)) <= d0) await fail('the clock did not run after Open the books');
    await page.locator('.hn-menu-btn').click();
    const start = page.locator('[data-tour-offer]', { hasText: /guided session/ });
    try { await start.waitFor({ timeout: 4000 }); } catch { await fail('the Menu does not offer the guided session'); return ''; }
    if (await start.isDisabled()) { await fail(`the Menu's guided session is disabled: ${await start.getAttribute('title')}`); return ''; }
    await start.click();
  } else {
    await press(offer);
  }
  try { await page.waitForSelector('[data-tour-step]', { timeout: 6000 }); } catch { await fail('the tour did not start'); return ''; }
  const before = await saveOf(page, id);
  const plan = await page.evaluate(async id => {
    const { planTour } = await import('/src/components/GuidedTour.tsx');
    return planTour(JSON.parse(localStorage.getItem('hniccolo_save_' + id)));
  }, id);
  if (!plan || plan.why) { await fail(`no plan: ${plan && plan.why}`); return ''; }

  const total = Number((/of (\d+)/.exec((await cardOf(page)).label) || [])[1]);
  const shown = new Set();
  const titles = [];
  /** Every text each step's card showed, by title, and the steps that were ever read-only. */
  const bodies = new Map();
  const readOnly = new Set();
  let closing = '';
  let last = -1, finished = false, heldDay = null, hid = false, poked = false, backed = false;
  /** Steps that were read-only when they opened (or went back to read-only after a tab was reopened). */
  const actionless = new Set();
  for (let guard = 0; guard < 300 && !finished && local.length < 12; guard++) {
    let c = await cardOf(page);
    if (!c) { await fail(`the card vanished after step ${last + 1}`); break; }
    if (c.step < last) await fail(`went back from step ${last + 1} to ${c.step + 1}`);
    const fresh = c.step !== last;
    last = c.step;
    if (fresh) { shown.add(c.step); titles.push(c.title); if (c.manual) actionless.add(c.step); }
    if (c.done) { await page.waitForTimeout(150); continue; }
    const bodyNow = (await page.locator('[data-tour-step] .hn-tour-body').textContent()) || '';
    if (!bodies.has(c.title)) bodies.set(c.title, new Set());
    bodies.get(c.title).add(bodyNow);
    if (c.manual) readOnly.add(c.title);

    // The clock: held on every step before the one that asks for it.
    const day = await dayOf(page);
    if (!titles.includes(HELD_STEPS_END) || c.title === HELD_STEPS_END) {
      if (heldDay === null) heldDay = day;
      else if (day !== heldDay) await fail(`the date moved from ${heldDay} to ${day} on held step ${c.step + 1} "${c.title}"`);
    }

    if (run.variant === 'skip' && c.step === 3) {
      await page.locator('[data-tour-step] button', { hasText: 'Skip the tour' }).click();
      await page.waitForTimeout(300);
      if (await page.locator('[data-tour-step]').count()) await fail('Skip the tour left the card up');
      if ((await page.evaluate(k => localStorage.getItem(k), `hn_tour_${id}`)) !== 'skipped') await fail('the skip was not remembered for this save');
      const d0 = await dayOf(page);
      await page.locator('#hn-speed-3').click();
      await page.waitForTimeout(1500);
      if ((await dayOf(page)) <= d0) await fail('the clock is still held after the tour was skipped');
      return `skipped at step 4 of ${total}; clock released`;
    }

    if (c.buttons.includes('Finish')) {
      closing = bodyNow;
      await page.locator('[data-tour-step] button', { hasText: 'Finish' }).click();
      finished = true;
      break;
    }

    if (c.wait) {
      // The train on the road: the clock runs it out. The step must not change while it waits.
      let w = c;
      for (let i = 0; i < 300 && w && w.wait && w.step === c.step; i++) { await page.waitForTimeout(200); w = await cardOf(page); }
      if (w && w.step !== c.step) await fail(`step ${c.step + 1} "${c.title}" moved on while it was waiting on the road`);
      if (w && w.wait) { await fail(`step ${c.step + 1} still waiting after a minute`); break; }
      continue;
    }

    if (fresh) {
      // The step must wait for the player.
      await page.waitForTimeout(IDLE_MS);
      const now = await cardOf(page);
      if (now && now.step !== c.step) { await fail(`step ${c.step + 1} "${c.title}" completed itself with no action`); continue; }
      if (now) c = now;
      // A held step does not let the clock go, whatever the player presses.
      if (run.poke && !poked && c.step === 2) {
        poked = true;
        const d0 = await dayOf(page);
        await page.locator('#hn-speed-2').click();
        await page.keyboard.press('Space');
        await page.waitForTimeout(1500);
        if ((await dayOf(page)) !== d0) await fail('pressing Normal and Space on a held step started the clock');
        const after = await cardOf(page);
        if (after && after.step !== c.step) await fail('pressing the speeds moved the step on');
        c = after || c;
      }
    }

    if (run.back && !backed && c.step === 2) {
      // Back to a step already done: it must wait to be done again (no "Done", no jump forward),
      // and doing it again carries the run on as before.
      backed = true;
      await press(page.locator('[data-tour-step] button', { hasText: 'Back' }));
      await page.waitForTimeout(IDLE_MS);
      const prev = await cardOf(page);
      if (!prev || prev.step !== 1 || prev.done) await fail(`after Back the card is on step ${prev ? prev.step + 1 : 'none'}${prev && prev.done ? ', marked done' : ''}, should be waiting on step 2`);
      last = prev ? prev.step : last;
      continue;
    }

    if (run.variant === 'hidden' && !hid && c.step === 4) {
      // The Menu hides the card; resuming must bring back the same step.
      hid = true;
      await press(page.locator('.hn-menu-btn'));
      await page.waitForTimeout(400);
      if (await page.locator('[data-tour-step]').count()) await fail('the card stayed up over the Menu');
      await page.getByRole('button', { name: 'Resume' }).click();
      await page.waitForTimeout(400);
      const back = await cardOf(page);
      if (!back || back.step !== c.step) await fail(`after the Menu the run is on step ${back ? back.step + 1 : 'none'}, should be ${c.step + 1}`);
      continue;
    }

    if (c.manual) {
      // A step the player has been acting on must finish, not turn into a card to read. The one
      // honest exception is brigands taking the train on the road; the save is checked for it below.
      if (!fresh && !actionless.has(c.step)) {
        if (!/Brigands have taken/.test(bodyNow)) await fail(`step ${c.step + 1} "${c.title}" turned read-only after the player acted on it: ${bodyNow}`);
      }
      if (c.target) {
        await page.waitForTimeout(300);
        if (!(await settled(page, c.target))) await fail(`step ${c.step + 1} the card and ring never settled on ${c.target}`);
        const geo = await geometry(page, c.target);
        if (!geo) await fail(`step ${c.step + 1} names ${c.target}, which is not on the page`);
        else {
          if (geo.off) await fail(`step ${c.step + 1} "${c.title}" target ${c.target} is off screen`);
          if (geo.cardOff) await fail(`step ${c.step + 1} card is off screen`);
          if (geo.covers) await fail(`step ${c.step + 1} card covers ${c.target}`);
          if (geo.scrolledBy) await fail(`step ${c.step + 1} the screen has scrolled: ${geo.scrolledBy}`);
        }
      }
      const next = c.buttons.find(b => b === 'Start' || b === 'Next');
      if (!next) { await fail(`manual step ${c.step + 1} has no Next`); break; }
      await press(page.locator('[data-tour-step] button', { hasText: next }));
      for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); const n = await cardOf(page); if (!n || n.step !== c.step) break; }
      continue;
    }

    if (!c.target) { await fail(`step ${c.step + 1} "${c.title}" points at nothing`); break; }
    await page.waitForTimeout(300);
    if (!(await settled(page, c.target))) await fail(`step ${c.step + 1} the card and ring never settled on ${c.target}`);
    const geo = await geometry(page, c.target);
    if (!geo) { await fail(`step ${c.step + 1} names ${c.target}, which is not on the page`); break; }
    if (geo.off) await fail(`step ${c.step + 1} target ${c.target} is off screen`);
    if (geo.cardOff) await fail(`step ${c.step + 1} card is off screen`);
    if (geo.covers) await fail(`step ${c.step + 1} card covers ${c.target}`);
    if (geo.scrolledBy) await fail(`step ${c.step + 1} the screen has scrolled: ${geo.scrolledBy}`);
    if (!geo.hit) await fail(`step ${c.step + 1} ${geo.hitName} is on top of ${c.target}`);
    if (geo.disabled) { await fail(`step ${c.step + 1} "${c.title}" points at disabled ${c.target}: ${geo.why}`); break; }
    const loc = page.locator('#' + c.target);
    if (geo.select) {
      if (!c.value) { await fail(`step ${c.step + 1} rings select ${c.target} with no data-tour-value`); break; }
      await loc.selectOption(c.value);
    } else await pressAt(geo.x, geo.y);
    let moved = false;
    for (let i = 0; i < 40 && !moved; i++) {
      await page.waitForTimeout(100);
      const n = await cardOf(page);
      moved = !n || n.step !== c.step || n.target !== c.target || n.value !== c.value || n.done || n.wait;
    }
    if (!moved) { await fail(`stuck on step ${c.step + 1} "${c.title}" after acting on ${c.target}${c.value ? ` (${c.value})` : ''}`); break; }
  }

  if (!finished) { await fail(`the run did not finish (last step ${last + 1} of ${total})`); return ''; }
  for (let i = 0; i < total; i++) if (!shown.has(i)) await fail(`step ${i + 1} of ${total} was never shown`);
  await page.waitForTimeout(300);
  if (await page.locator('[data-tour-step]').count()) await fail('Finish left the card up');
  if ((await page.evaluate(k => localStorage.getItem(k), `hn_tour_${id}`)) !== 'done') await fail('Finish did not mark the tour done for this save');

  // The real effects of the run, from the save and the game's own ledger. What the road did is read
  // from the save's chronicle, and each outcome must bring its own evidence.
  const after = await saveOf(page, id);
  const u = after.units.find(x => x.id === plan.trainId);
  const u0 = before.units.find(x => x.id === plan.trainId);
  const did = [];
  if (!u0) { await fail('the train was not in the save when the tour began'); return ''; }
  const raids = after.chronicle.filter(c => c.kind === 'raid' && c.day >= before.day && c.text.includes(u0.name)).map(c => c.text);
  const outcome = raids.some(t => /have taken/.test(t)) ? 'seized' : raids.some(t => / robbed /.test(t)) ? 'robbed' : 'clean';
  did.push(outcome === 'clean' ? 'a clean road' : `${outcome} on the road`);
  if (outcome !== 'clean') console.log(`  ${label}: ${raids.join(' | ')}`);
  if (run.expect && outcome !== run.expect) await fail(`the dice were pinned for a ${run.expect} road, but it was ${outcome}: ${raids.join(' | ') || 'no raid'}`);
  const seen = title => [...(bodies.get(title) || [])].join(' / ');
  const sold = (after.houses.player.stats.sold[plan.good] || 0) - (before.houses.player.stats.sold[plan.good] || 0);
  const bought = (after.houses.player.books.current.purchases || 0) - (before.houses.player.books.current.purchases || 0);
  if (bought < 0) did.push(`bought for ${Math.round(-bought)}`); else await fail('no purchase in the books');
  const profit = await page.evaluate(async ([id, unitId]) => {
    const { ledgerView } = await import('/src/sim/ledger.ts');
    const row = ledgerView(JSON.parse(localStorage.getItem('hniccolo_save_' + id))).routes.current.find(r => r.unitId === unitId);
    return row ? row.profit : null;
  }, [id, plan.trainId]);
  if (profit === null) await fail('the ledger has no line for the train');

  if (outcome === 'seized') {
    // The train and its load are gone: nothing sold, no route, and the cards said so.
    if (u) await fail('the chronicle says the train was taken, but it is still in the save');
    if (sold !== 0) await fail(`${sold} ${plan.good} sold with the train taken`);
    if (!/Brigands have taken/.test(seen('Sell dear'))) await fail(`the sale card never said the train was taken: ${seen('Sell dear')}`);
    if (!readOnly.has('Sell dear') || !readOnly.has('Let a route do it')) await fail('the sale and route steps did not become cards to read when the train was taken');
    if (!/no route to set/.test(seen('Let a route do it'))) await fail(`the route card did not say there is no route to set: ${seen('Let a route do it')}`);
    if (/route is set/.test(closing) || !/brigands/i.test(closing)) await fail(`the closing card does not tell what happened: ${closing}`);
    if (profit !== null && profit >= 0) await fail(`the ledger shows the taken train at ${profit}, not a loss`);
    did.push('train gone, no sale, no route', `ledger ${profit}`);
    return `${mode}; ${shown.size}/${total} steps; ${did.join(', ')}${hid ? '; came back after the Menu' : ''}${poked ? '; held against Normal and Space' : ''}`;
  }

  if (!u) { await fail('the train is gone from the save with no raid in the chronicle'); return ''; }
  if (sold > 0) did.push(`sold ${sold} ${plan.good}`); else await fail(`no ${plan.good} sold`);
  if (after.houses.player.stats.visited.includes(plan.dest) && !before.houses.player.stats.visited.includes(plan.dest)) did.push(`train reached ${plan.dest}`);
  else await fail(`the train never reached ${plan.dest}`);
  if (u.at !== plan.dest) await fail(`the train is at ${u.at}, not ${plan.dest}, with the clock held after the sale`);
  const stops = u.route ? u.route.stops : [];
  const home = stops.find(st => st.city === plan.home), there = stops.find(st => st.city === plan.dest);
  if (home && there && home.buy.some(o => o.good === plan.good) && there.sell.some(o => o.good === plan.good)) did.push(`route ${stops.map(s => s.city).join('>')}`);
  else await fail(`the route is not buy ${plan.good} at ${plan.home}, sell at ${plan.dest}: ${JSON.stringify(stops)}`);
  if (JSON.stringify(u0.route) === JSON.stringify(u.route)) await fail('the route did not change');
  if (!/route is set/.test(closing)) await fail(`the closing card does not say the route is set: ${closing}`);
  // The chapter steps name the mode's own page: free play has a goal, not chapters.
  if (mode === 'free' && (!titles.includes('Your goal') || titles.includes('What this chapter asks'))) await fail(`free play's tour still speaks of chapters: ${titles.join(' / ')}`);
  if (mode !== 'free' && !titles.includes('What this chapter asks')) await fail(`the ${mode} tour lost its chapter step: ${titles.join(' / ')}`);
  if (outcome === 'robbed') {
    // A smaller sale, explained on the sale card; the profit may honestly be a loss.
    if (!/Brigands took \d+ of the \d+/.test(seen('Sell dear'))) await fail(`the sale card did not say what the brigands took: ${seen('Sell dear')}`);
    if (readOnly.has('Sell dear')) await fail('a robbed train\'s sale became a card to read');
    if (profit !== null && profit <= 0 && !/brigands took/i.test(seen('Your profit'))) await fail(`a loss after a robbery is not explained: ${seen('Your profit')}`);
    did.push(`ledger ${profit}`);
  } else if (profit !== null && profit <= 0) await fail(`the ledger shows the train at ${profit}, not a profit, on a clean road`);
  else if (profit !== null) did.push(`ledger profit ${profit}`);
  if (outcome === 'clean' && /Brigands/.test(seen('Sell dear'))) await fail(`a clean road but the sale card speaks of brigands: ${seen('Sell dear')}`);
  return `${mode}; ${shown.size}/${total} steps; ${did.join(', ')}${hid ? '; came back after the Menu' : ''}${poked ? '; held against Normal and Space' : ''}${backed ? '; Back waited to be done again' : ''}`;
}

(async () => {
  const browser = await chromium.launch();
  for (const run of runs) {
    const label = `${run.vp} ${run.theme} ${run.variant}${run.mode ? ` ${run.mode}` : ''}`;
    const t0 = Date.now();
    const { ctx, page, errors } = await openPage(browser, run);
    const local = [];
    let info = '';
    try {
      info = await tourRun(page, run, local);
    } catch (e) {
      local.push('threw: ' + String(e.message || e).split('\n')[0]);
      await page.screenshot({ path: path.join(OUT, `${label.replace(/\W+/g, '-')}-threw.png`) }).catch(() => {});
    }
    for (const e of [...new Set(errors)]) local.push(e);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(local.length ? `${label} FAIL (${secs}s) ${local[0]}` : `${label} ok (${secs}s; ${info})`);
    for (const p of local) problems.push(`${label}: ${p}`);
    await ctx.close();
  }
  await browser.close();
  console.log(`PROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  ' + p);
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
