/**
 * Rise of The Bird and The Bastard: the first field with its guided run, the muster, the road, Bosworth and the last account, in a real browser.
 *
 *   npm run tours -- bird-bosworth            # 8 walks: Millom and Bosworth, each on a desktop, a phone upright and a phone on its side, and each by the keyboard alone
 *   npm run tours -- bird-bosworth --quick    # 2 walks: Bosworth on a phone, Millom on a desktop
 *
 * Millom is opened from a day of the scripted player's story by the game's own rules (openSmall), and Bosworth from the days kept in
 * packages/bird-and-bastard/scripts/look/bosworth_days.json.gz (make-bosworth.ts), put in by the browser-storage path. `tm_user` is set as CLAUDE.md
 * describes for local UI checks and there is no token, so this never talks to the API. The sign-in gate is untouched.
 *
 * Checks. The guided run: its steps are those expected, in order; the driver acts only on what the card names (data-tour-target) or on the card's own
 * buttons; no step moves while left alone for 1.5 s; the clock is held but in the step that runs it; ring on the target, card on the screen and not over it.
 * The pages: each has the screen by itself, holds the keyboard, scrolls no way but down, and is read as check:ui reads one. The field: orders by tap, by key and
 * by button are in the save, several at once, while time is stopped; the clock runs, stops, and stops when the tab is hidden; whose you are is said once; the rest
 * handed over ends it; bowmen hold their fire and are let shoot again; whoever is for nobody may go home (on the walk with the screen on its side). The muster: nobody is asked twice, a choice that is refused says why, and whoever is sent is on the road. No page errors.
 */
const { chromium } = require('playwright');
const { audit } = require('../ui-check/audit.cjs');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const BASE = process.env.TOUR_BASE || 'http://localhost:5314';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-bosworth');
const QUICK = process.env.TOUR_QUICK === '1';
const ONLY = process.env.TOUR_ONLY;
/** Set to keep a picture of every screen. */
const SHOTS = process.env.TOUR_SHOTS === '1';
fs.mkdirSync(OUT, { recursive: true });
const LOOK = path.join(__dirname, '../../packages/bird-and-bastard/scripts/look');
const read = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(LOOK, `${name}.json.gz`))));

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 375, height: 812 }, side: { width: 812, height: 375 } };
const RUNS = [
  { name: 'bosworth-phone', at: 'bosworth', vp: 'phone', dark: false, quick: true },
  { name: 'millom', at: 'millom', vp: 'desktop', dark: true, quick: true },
  { name: 'bosworth', at: 'bosworth', vp: 'desktop', dark: false },
  { name: 'millom-phone', at: 'millom', vp: 'phone', dark: true },
  { name: 'bosworth-side', at: 'bosworth', vp: 'side', dark: true },
  { name: 'millom-side', at: 'millom', vp: 'side', dark: false },
  { name: 'millom-keys', at: 'millom', vp: 'desktop', dark: false, keys: true },
  { name: 'bosworth-keys', at: 'bosworth', vp: 'desktop', dark: false, keys: true },
].filter(r => (!QUICK || r.quick) && (!ONLY || ONLY.split(',').includes(r.name)));

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const T = id => `[data-testid="${id}"]`;
const HANDS_OFF_MS = 1500;

async function runOne(browser, run) {
  const touch = run.vp !== 'desktop';
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(dark => {
    // An opt-in game: the account's list must name it.
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
    localStorage.removeItem('tm_token');
    localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
    localStorage.setItem('tm_motion', 'quick');
  }, run.dark);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let n = 0;
  const fail = async msg => { problems.push(`${run.name}: ${msg}`); await page.screenshot({ path: path.join(OUT, `${run.name}-fail-${problems.length}.png`) }).catch(() => {}); };
  const shot = async (name, scope) => {
    if (scope) {
      const r = await page.evaluate(audit, { minTarget: 40, targets: touch, scope });
      if (r.contrast.length) await fail(`${name}: contrast: ${r.contrast.slice(0, 2).map(o => JSON.stringify(o)).join(' ')}`);
      if (r.targets.length) await fail(`${name}: small targets: ${r.targets.slice(0, 3).map(o => `${o.text} ${o.hit}`).join(', ')}`);
    }
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-${String(++n).padStart(2, '0')}-${name}.png`) });
  };
  /** This has the screen, alone, and is as a page that has the screen should be. */
  const expect = async (id, buttons) => {
    if (!(await page.locator(T(id)).waitFor({ timeout: 8000 }).then(() => true, () => false))) { await fail(`${id} never came`); throw null; }
    await wait(350);
    const g = await page.evaluate(([id, buttons]) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      const box = e => e.getBoundingClientRect();
      const seen = e => e && box(e).bottom <= innerHeight + 1 && box(e).top >= -1 && box(e).left >= -1 && box(e).right <= innerWidth + 1;
      return {
        up: [...document.querySelectorAll('[role="dialog"]')].map(d => d.dataset.testid ?? d.dataset.tourStep), focus: el.contains(document.activeElement), wide: Math.max(document.documentElement.scrollWidth - innerWidth, el.scrollWidth - el.clientWidth),
        out: buttons.filter(b => !seen(document.querySelector(`[data-testid="${b}"]`))), over: el.getBoundingClientRect().width > innerWidth,
      };
    }, [id, buttons]);
    if (g.up.join() !== id) await fail(`${id}: up at once: ${g.up.join(', ')}`);
    if (!g.focus) await fail(`${id}: the keyboard is not in it`);
    if (g.wide > 1 || g.over) await fail(`${id}: scrolls sideways by ${g.wide}`);
    if (g.out.length) await fail(`${id}: not on the screen: ${g.out.join(', ')}`);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    if (!(await page.evaluate(id => document.querySelector(`[data-testid="${id}"]`)?.contains(document.activeElement), id))) await fail(`${id}: Tab leads out of it`);
    await shot(id, T(id));
  };
  const gone = async id => { await wait(250); if (await page.locator(T(id)).count()) await fail(`${id} is still up`); };
  const put = async (raw, name) => {
    const id = await page.evaluate(async ([raw, name]) => {
      const { migrateState } = await import('/src/sim/state.ts');
      const { packState } = await import('/src/sim/pack.ts');
      let s = migrateState(raw);
      if (name === 'millom') {
        // The rules open it themselves, on a copy that may be changed.
        const { openSmall } = await import('/src/sim/bosworth.ts');
        s = { ...structuredClone(s), id: 'days-millom' };
        s.saga.ask = null;
        openSmall(s, 'millom');
      }
      for (const k of Object.keys(localStorage)) if (k.startsWith('bird_save_')) localStorage.removeItem(k);
      localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(packState(s)));
      return s.id;
    }, [raw, name]);
    await page.goto(`${BASE}/game/${id}`);
  };
  /** The save as it stands on this device, opened by the game's own reader. */
  const saved = () => page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'));
    const { migrateState } = await import('/src/sim/state.ts');
    const s = migrateState(JSON.parse(localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`)));
    const f = s.field;
    return { tick: s.tick, status: s.status, march: s.march && { day: s.march.day, men: s.march.companies.reduce((n, c) => n + c.men, 0) }, ending: s.saga.ending?.key ?? null, done: s.saga.done, homeward: s.saga.homeward?.length ?? 0, field: f && { tick: f.tick, won: f.won, handed: f.handed, side: f.parties[0].side, cause: f.marks.cause ?? 0, mine: f.companies.filter(c => c.party === 0).map(c => ({ id: c.id, arm: c.arm, order: c.order, still: !!c.still })) } };
  });
  const tap = async (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const middleOf = async sel => { await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {}); const b = await page.locator(sel).first().boundingBox(); return b && [b.x + b.width / 2, b.y + b.height / 2]; };
  /** A place on the field that nothing lies over, some way from everybody. */
  const clear = () => page.evaluate(() => {
    const c = document.querySelector('[data-testid="field-map"]');
    const r = c.getBoundingClientRect();
    for (let v = 0.24; v < 0.8; v += 0.07) for (let u = 0.3; u < 0.8; u += 0.06) { const [x, y] = [r.width * u, r.height * v]; if (document.elementFromPoint(r.left + x, r.top + y) === c && window.__field.hit(x, y) === null) return [r.left + x, r.top + y]; }
    return null;
  });
  /** All, Several and Hand over are behind one button on a phone. */
  const press = async id => { if (!(await page.locator(T(id)).count())) await page.click(T('field-more')); await page.click(T(id)); };
  /** A sheet closes on Escape, and the keyboard is then somewhere, and not at the top of the page. */
  const escapes = async id => {
    await page.keyboard.press('Escape');
    await gone(id);
    if (await page.evaluate(() => document.activeElement === document.body)) await fail(`${id}: closed, and the keyboard is nowhere`);
  };
  /** Nobody who is in sight, nor his plate, lies under a card over the field. */
  const uncovered = async (sel, name) => {
    await wait(700);
    const under = await page.evaluate(([sel, narrow]) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      const c = document.querySelector('[data-testid="field-map"]').getBoundingClientRect();
      const tags = new Map([...window.__field.picture.tags].map(t => [t.id, t]));
      return [...window.__field.picture.ranks.bodies.values()].filter(b => !narrow || b.c.party === 0).filter(b => { const [x, y] = window.__field.at(b.c.x, b.c.y); return x + c.left > r.left - 4 && x + c.left < r.right + 4 && y + c.top > r.top - 4 && y + c.top < r.bottom + 4; }).map(b => b.c.name);
    }, [sel, touch]);
    if (under.length) await fail(`${name} lies over ${under.join(', ')}`);
  };
  /** Each company has a name nobody else has. */
  const named = async () => {
    const twice = await page.evaluate(() => { const l = [...window.__field.picture.ranks.bodies.values()].map(b => b.c.name); return l.filter((x, i) => l.indexOf(x) !== i); });
    if (twice.length) await fail(`two companies are called ${twice[0]}`);
  };
  const clock = () => page.locator(T('field-clock')).innerText();

  /** The guided run, step by step. */
  const lesson = async () => {
    await page.locator(T('field-offer')).waitFor({ timeout: 4000 });
    await uncovered(T('field-offer'), 'the offer');
    await shot('offer', T('field-offer'));
    await page.click(T('field-offer-yes'));
    const steps = [];
    for (let k = 0; k < 14; k++) {
      await wait(500);
      const card = () => page.evaluate(() => { const c = document.querySelector('[data-tour-step]'); return c && { id: c.dataset.tourStep, target: c.dataset.tourTarget ?? null, manual: c.hasAttribute('data-tour-manual') }; });
      const c = await card();
      if (!c) break;
      const fresh = steps[steps.length - 1] !== c.id;
      if (fresh) {
        steps.push(c.id);
        const was = await clock();
        await wait(HANDS_OFF_MS);
        const now = await card();
        if (!now || now.id !== c.id) { await fail(`${c.id} moved on by itself`); continue; }
        if (await clock() !== was) await fail(`${c.id}: the clock ran while the card was up`);
      }
      const g = await page.evaluate(sel => {
        const box = e => { const r = e.getBoundingClientRect(); return { t: r.top, l: r.left, r: r.right, b: r.bottom }; };
        const card = document.querySelector('[data-tour-step]');
        const el = sel && document.querySelector(sel);
        const ring = document.querySelector('[data-tour-ring]');
        return { card: box(card), target: el && box(el), ring: ring && box(ring), w: innerWidth, h: innerHeight };
      }, c.target);
      if (g.card.l < -1 || g.card.t < -1 || g.card.r > g.w + 1 || g.card.b > g.h + 1) await fail(`${c.id}: card off screen`);
      if (!g.target) await fail(`${c.id}: target ${c.target} not there`);
      else {
        if (g.target.t < -1 || g.target.l < -1 || g.target.b > g.h + 1 || (g.target.r > g.w + 1 && !c.manual)) await fail(`${c.id}: target off screen`);
        if (!g.ring || Math.abs(g.ring.t - g.target.t + 5) > 8 || Math.abs(g.ring.l - g.target.l + 5) > 8) await fail(`${c.id}: ring not on the target`);
        if (Math.min(g.card.r, g.target.r) - Math.max(g.card.l, g.target.l) > 2 && Math.min(g.card.b, g.target.b) - Math.max(g.card.t, g.target.t) > 2) await fail(`${c.id}: card over its target`);
      }
      if (fresh) await shot(`lesson-${c.id}`, '[data-tour-step]');
      if (c.manual) await page.click(T('tour-next')); else { const p = await middleOf(c.target); await tap(...p); }
    }
    if (steps.join() !== 'yours,choose,send,bows,run,know') await fail(`the steps were ${steps.join()}`);
    const s = await saved();
    if (s.field.mine.filter(c => c.order.do === 'go').length < 2) await fail(`the lesson's orders are not in the save: ${JSON.stringify(s.field.mine)}`);
    if (!s.field.tick) await fail('the lesson never ran the clock');
    await page.reload();
    await page.locator(T('field')).waitFor({ timeout: 30000 });
    await wait(800);
    if (await page.locator(T('field-offer')).count()) await fail('the lesson is offered twice');
  };

  /** Orders by hand on whatever field is up, with time stopped. */
  const command = async () => {
    await named();
    await page.click(T('field-stop'));
    await page.click(T('field-hold'), { force: true, timeout: 500 }).catch(() => {});
    await page.locator('.bb-company').first().click();
    if (await page.locator('.bb-company[aria-pressed="true"]').count() !== 1) await fail('a company tapped is not chosen');
    // The view may be bringing it into the clear.
    await wait(700);
    const at = await clear();
    await tap(...at);
    await wait(400);
    let s = await saved();
    if (s.field.mine[0].order.do !== 'go') await fail(`a tap on the ground gave ${JSON.stringify(s.field.mine[0].order)}`);
    await shot('field', T('field'));
    // How much of the window is left for the field when there is somebody to give orders to.
    if (run.vp === 'phone') { const left = await page.evaluate(() => (document.querySelector('.bb-field-foot').getBoundingClientRect().top - document.querySelector('.bb-field-news').getBoundingClientRect().bottom) / innerHeight); if (left < 0.55) await fail(`only ${Math.round(left * 100)} in 100 of the window is the field`); }
    // Dragged away, there is a mark at the edge that leads back; and the small chart leads anywhere.
    // It is waited for as a player waits: until the view stands still and the mark is there, however slow the machine.
    const settled = () => page.waitForFunction(() => {
      const now = window.__field.at(0, 0).map(Math.round).join();
      const was = window.__settled;
      window.__settled = now;
      return was === now;
    }, null, { polling: 300, timeout: 15000 });
    await page.locator(T('field-radar')).click({ position: { x: 6, y: 6 } });
    await settled();
    const lost = page.locator(`${T('field-pointer')}:not([data-fight])`).first();
    if (!(await lost.waitFor({ timeout: 10000 }).then(() => true, () => false))) await fail('nothing at the edge says where his men are');
    else {
      await shot('edge', T('field'));
      await lost.click();
      await settled();
      if (!(await page.waitForFunction(q => !document.querySelector(q), `${T('field-pointer')}:not([data-fight])`, { timeout: 10000 }).then(() => true, () => false))) await fail('the mark at the edge does not lead to them');
    }
    await page.keyboard.press('Escape');
    // Several at once, by the button and by the key.
    await press('field-all');
    if (await page.locator('.bb-company[aria-pressed="true"]').count() !== s.field.mine.length) await fail('All does not choose them all');
    await page.click(T('field-reserve'));
    await wait(300);
    s = await saved();
    if (!s.field.mine.every(c => c.order.do === 'reserve')) await fail('not all of them are held in reserve');
    await page.keyboard.press('h');
    await wait(300);
    s = await saved();
    if (!s.field.mine.every(c => c.order.do === 'hold')) await fail('H does not hold them');
    await press('field-several');
    await press('field-several');
    await page.keyboard.press('Escape');
    if (await page.locator('.bb-company[aria-pressed="true"]').count()) await fail('Escape chooses nobody');
    await page.keyboard.press('Escape');
    // Bowmen hold their fire, by the button and by the key, and nobody else is asked to.
    const archer = s.field.mine.find(c => c.arm === 'bow');
    const other = s.field.mine.find(c => c.arm !== 'bow');
    if (!archer) await fail('there are no bowmen to hold their fire');
    else {
      await page.locator(`[data-company="${other.id}"]`).click();
      if (await page.locator(T('field-fire')).count()) await fail('men with nothing to shoot are asked to hold their fire');
      await page.keyboard.press('Escape');
      await page.locator(`[data-company="${archer.id}"]`).click();
      const stands = await middleOf(T('field-fire'));
      if (!stands || stands[0] < 0 || stands[0] > VIEWPORTS[run.vp].width) await fail('Hold fire is off the screen');
      await page.click(T('field-fire'));
      await wait(300);
      if (!(await saved()).field.mine.find(c => c.id === archer.id).still || await page.locator(T('field-fire')).getAttribute('aria-pressed') !== 'true') await fail('Hold fire does not hold it');
      await shot('hold-fire', T('field'));
      await page.keyboard.press('k');
      await wait(300);
      if ((await saved()).field.mine.find(c => c.id === archer.id).still) await fail('K does not let them shoot again');
      await page.keyboard.press('Escape');
    }
    // It runs and it stops.
    const was = s.field.tick;
    await page.click(T('field-fast'));
    await wait(1500);
    await page.keyboard.press('p');
    await wait(250);
    const ran = (await saved()).field.tick;
    if (ran - was < 15) await fail(`fast for a second and a half was ${ran - was} ticks`);
    await wait(500);
    if ((await saved()).field.tick !== ran) await fail('stopped, it goes on');
    await page.click(T('field-normal'));
    await wait(300);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; });
    await wait(300);
    if (await page.locator(T('field-stop')).getAttribute('aria-pressed') !== 'true') await fail('nobody is looking, and it goes on');
  };
  const handOver = async () => {
    await press('field-hand');
    await expect('field-hand-sheet', ['hand-end', 'hand-watch']);
    await escapes('field-hand-sheet');
    await press('field-hand');
    await wait(300);
    await page.click(T('hand-end'));
    await expect('field-reckoned', ['field-leave']);
    const s = await saved();
    if (s.field.won === null || !s.field.handed) await fail('handed over, it did not end');
    await page.click(T('field-leave'));
    await gone('field-reckoned');
  };

  /** From the brief to the ending with nothing but the keyboard: no click, and nothing focused by the script. */
  const byKeys = async () => {
    const key = async (k, ms = 130) => { await page.keyboard.press(k); await wait(ms); };
    /** Tab until what has the keyboard is this. */
    const tabTo = async id => { for (let i = 0; i < 45; i++) { if (await page.evaluate(id => document.activeElement?.dataset?.testid === id, id)) return true; await key('Tab', 40); } await fail(`Tab never comes to ${id}`); return false; };
    const step = () => page.evaluate(() => document.querySelector('[data-tour-step]')?.dataset.tourStep ?? null);
    const mark = () => page.evaluate(() => { const m = window.__field.mark(); return { x: m.x, y: m.y, on: m.on?.id ?? null }; });
    const orders = async () => (await saved()).field.mine;
    if (run.at === 'millom') await put(read('saga_story')['6-mid'], 'millom'); else { const s = read('bosworth_days').field; await put(s); }
    await page.locator(T('field-brief')).waitFor({ timeout: 30000 });
    await tabTo('field-begin');
    await key('Enter', 600);
    if (await page.evaluate(() => document.activeElement === document.body)) await fail('the brief put away, the keyboard is nowhere');
    if (run.at === 'millom') {
      // The lesson: the hill is where the mark is, and Enter sends them to the top of it.
      await tabTo('field-offer-yes'); await key('Enter', 700);
      await tabTo('tour-next'); await key('Enter', 700);
      await key('1', 1000);
      if (await step() !== 'send') await fail(`1 chooses nobody: ${await step()}`);
      await key('ArrowUp'); for (let i = 0; i < 3; i++) await key('ArrowUp', 60);
      await key('Enter', 900);
      if (await step() !== 'send') await fail('the hill is learnt by sending them somewhere else');
      for (let i = 0; i < 4; i++) await key('ArrowDown', 60);
      await key('Enter', 1100);
      const first = (await orders())[0].order;
      if (await step() !== 'bows' || Math.hypot(first.x - 2050, first.y - 1500) > 400) await fail(`the hill is not where they were sent: ${JSON.stringify(first)}`);
      await key('3', 900); await key('Enter', 1100);
      if (await step() !== 'run') await fail(`the bowmen were not sent: ${await step()}`);
      await key('p', 900); await key('p', 900);
      await tabTo('tour-next'); await key('Enter', 500);
    } else { await tabTo('field-offer-no'); await key('Enter', 400); }
    // Every corner of the ground can be come to.
    if (!(await page.evaluate(() => document.activeElement?.dataset?.testid === 'field-map'))) await tabTo('field-map');
    const size = await page.evaluate(async () => { const { FIELDS } = await import('/src/sim/fields.ts'); const p = FIELDS[window.__field.picture.land.plan.id]; return [p.w * 100 - 1, p.h * 100 - 1]; });
    for (const [k, axis, want] of [['ArrowLeft', 'x', 0], ['ArrowUp', 'y', 0], ['ArrowRight', 'x', size[0]], ['ArrowDown', 'y', size[1]]]) {
      for (let i = 0; i < 70 && Math.abs((await mark())[axis] - want) > 30; i++) await key(k, 25);
      if (Math.abs((await mark())[axis] - want) > 30) await fail(`the mark cannot be brought to the edge by ${k}: ${JSON.stringify(await mark())}`);
      await wait(350);
      const at = await page.evaluate(() => { const m = window.__field.mark(); const [x, y] = window.__field.at(m.x, m.y); const c = document.querySelector('[data-testid="field-map"]'); return x >= 0 && y >= 0 && x <= c.clientWidth && y <= c.clientHeight; });
      if (!at) await fail(`the mark at the edge by ${k} is out of sight`);
    }
    // E names one of the enemy, and Enter goes at him and nobody else.
    await key('Escape'); await key('a', 200);
    for (let i = 0; i < 3; i++) {
      await key('e', 500);
      const m = await mark();
      const hint = await page.locator(T('field-hint')).innerText();
      const foe = await page.evaluate(id => window.__field.picture.ranks.bodies.get(id)?.c.name, m.on);
      if (m.on === null || !hint.startsWith(foe)) await fail(`E names ${hint.slice(0, 40)}, and the mark is on ${foe}`);
      await key('Enter', 400);
      const wrong = (await orders()).filter(c => c.order.do !== 'at' || c.order.foe !== m.on);
      if (wrong.length) await fail(`E and Enter on ${foe} gave ${JSON.stringify(wrong[0].order)}`);
    }
    await key('c', 200); await key('e', 300); const hot = (await mark()).on; await key('Enter', 400);
    if (!(await orders()).every(c => c.order.do === 'charge' && c.order.foe === hot)) await fail('C, E and Enter do not charge them');
    await shot('keys', T('field'));
    await key('h', 200);
    if (run.at === 'bosworth') {
      await tabTo('field-cause'); await key('Enter', 400);
      await key('Tab'); await key('Enter', 200);
      await tabTo('cause-say'); await key('Enter', 400);
      if (!(await saved()).field.cause) await fail('no cause was declared by the keyboard');
    }
    await key('f', 1500); await key('p', 300);
    if (!(await saved()).field.tick) await fail('F runs nothing');
    await tabTo('field-hand'); await key('Enter', 400);
    await tabTo('hand-end'); await key('Enter', 600);
    await page.locator(T('field-reckoned')).waitFor({ timeout: 30000 });
    await tabTo('field-leave'); await key('Enter', 900);
    if (run.at === 'bosworth') { await page.locator(T('ending-page')).waitFor({ timeout: 30000 }); await tabTo('ending-close'); await key('Enter', 500); await gone('ending-page'); }
    if ((await saved()).field) await fail('the field was not left');
  };

  try {
    await page.goto(`${BASE}/`);
    await page.locator(T('begin')).waitFor({ timeout: 30000 });
    if (run.keys) await byKeys();
    else if (run.at === 'millom') {
      await put(read('saga_story')['6-mid'], 'millom');
      await expect('field-brief', ['field-begin']);
      await page.click(T('field-begin'));
      await lesson();
      await command();
      await handOver();
      await page.locator(T('dale')).waitFor({ timeout: 30000 });
      const s = await saved();
      if (s.field || s.homeward !== 1) await fail('they are not on their way home');
    } else {
      // The card in the lobby, and what it begins.
      await page.click(T('preset-eve'));
      await page.click(T('settings'));
      await page.click(T('open-switch'));
      if (!/Either king/.test(await page.locator(T('new-game')).innerText())) await fail('Open history does not say what it does');
      await page.click(T('open-switch'));
      await shot('lobby', T('new-game'));
      await page.click(T('begin'));
      await page.waitForURL(/\/game\//, { timeout: 20000 });
      await page.locator(T('dale')).waitFor({ timeout: 30000 });
      await expect('opening', ['opening-close']);
      if (!/^Bosworth/.test(await page.locator('#opening-title').innerText())) await fail('the card does not open on Bosworth');

      // The muster.
      const days = read('bosworth_days');
      await put(days.muster);
      // Riders are far off that day. The first word of them is read, and the muster says for itself that they are coming.
      await page.click(T('alarm-told'), { timeout: 20000 });
      await expect('muster', ['muster-go', 'fold']);
      if (!(await page.locator(T('muster-door')).count())) await fail('nothing on the page says that raiders are on their way');
      if (run.vp === 'side' && await page.evaluate(() => { const f = document.querySelector('.bb-muster .bb-leaf-foot').getBoundingClientRect().top; const b = document.querySelector('.bb-muster-list .bb-step'); document.querySelector('.bb-over').scrollTo(0, 0); return b.getBoundingClientRect().bottom > f; })) await fail('nobody can be chosen without scrolling, on a phone on its side');
      if (!/^0 of/.test(await page.locator(T('muster-sum')).innerText())) await fail('somebody is chosen beforehand');
      await page.click(T('muster-go'));
      await wait(200);
      if (!(await page.locator(T('muster')).count())) await fail('nobody is sent for one press');
      await page.locator('.bb-muster-list .bb-step button:not([disabled])').first().click();
      if (!(await page.locator(T('muster-go')).isDisabled()) || !/no company/.test(await page.locator(T('muster-sum')).innerText())) await fail('one man can be sent, or nobody says why not');
      await page.click(T('muster-all'));
      await wait(200);
      await shot('everybody', T('muster'));
      if (await page.locator(T('muster-go')).isDisabled()) await fail(`everybody is refused: ${await page.locator(T('muster-sum')).innerText()}`);
      await page.click(T('muster-go'));

      // The road: a page to two days, and whatever is asked on it.
      let pages = 0;
      for (let k = 0; k < 24; k++) {
        await page.locator(`${T('march')}, ${T('question')}, ${T('field')}, ${T('waiting')}`).first().waitFor({ timeout: 20000 });
        if (await page.locator(T('field')).count()) break;
        if (await page.locator(T('waiting')).count()) { await page.click(T('unfold')); continue; }
        if (await page.locator(T('question')).count()) { if (k < 5) await shot('letter', T('question')); await page.locator('[data-pick]:not([disabled])').first().click(); await page.click(T('answer')); await wait(300); continue; }
        if (pages < 2) {
          await expect('march', ['march-go']);
          if (!/Choose how hard/.test(await page.locator('.bb-march .kit-reason').innerText().catch(() => ''))) await fail('Walk on is grey and nothing says why');
          await page.evaluate(() => document.querySelector('.bb-over').scrollTo(0, 0));
          const low = await page.evaluate(() => { const foot = document.querySelector('.bb-march .bb-leaf-foot').getBoundingClientRect().top; return [...document.querySelectorAll('.bb-march [data-pick]')].filter(b => b.getBoundingClientRect().bottom > foot + 1).map(b => b.dataset.pick); });
          if (low.length) await fail(`the paces are out of sight as the page opens: ${low.join(', ')}`);
        }
        pages++;
        if (await page.locator('[data-pick="steady"]').count()) await page.click('[data-pick="steady"]');
        await page.click(T('march-go'));
        await wait(300);
      }
      if (pages !== 6) await fail(`the road was ${pages} pages`);

      // The field. Whose you are is said once, and Sir William is spoken to.
      await expect('field-brief', ['field-begin']);
      // A swatch in the list is the mark on the chart: the same colour, and round for yours.
      const off = await page.evaluate(() => {
        const s = [...document.querySelectorAll('[data-testid="swatch"]')];
        const c = document.querySelector('.bb-field-chart');
        const g = c.getContext('2d');
        const seen = new Map();
        const d = g.getImageData(0, 0, c.width, c.height).data;
        for (let i = 0; i < d.length; i += 4) seen.set(`rgb(${d[i]}, ${d[i + 1]}, ${d[i + 2]})`, (seen.get(`rgb(${d[i]}, ${d[i + 1]}, ${d[i + 2]})`) ?? 0) + 1);
        return s.filter(x => (seen.get(getComputedStyle(x).backgroundColor) ?? 0) < 20).length + (s[0].dataset.mine === undefined ? 1 : 0);
      });
      if (off) await fail(`${off} swatches are not on the chart`);
      await page.keyboard.press('Escape');
      await gone('field-brief');
      if (await page.locator(T('field-offer-no')).count()) { await uncovered(T('field-offer'), 'the offer'); await page.click(T('field-offer-no')); }
      await command();
      await page.click(T('field-counsel'));
      await expect('field-counsel-sheet', ['counsel-say']);
      if (!/in 100/.test(await page.locator(T('field-counsel-sheet')).innerText())) await fail('nothing says how likely he is to listen');
      await escapes('field-counsel-sheet');
      await page.click(T('field-counsel'));
      await page.click('[data-pick="wait"]');
      await page.click(T('counsel-say'));
      await gone('field-counsel-sheet');
      // Home, for nobody: looked at here, and done on the walk that has the screen on its side.
      await page.click(T('field-home'));
      await expect('field-home-sheet', ['home-end', 'home-watch']);
      if (!/for neither/.test(await page.locator(T('field-home-sheet')).innerText())) await fail('nothing says what going home means');
      const goes = run.vp === 'side';
      if (goes) {
        await page.click(T('home-end'));
        await expect('field-reckoned', ['field-leave']);
        if (!/who left it/.test(await page.locator(T('field-reckoned')).innerText())) await fail('the reckoning does not say that they left');
        await page.click(T('field-leave'));
        await expect('ending-page', ['ending-close']);
        const e = (await saved()).ending;
        if (e !== 'home') await fail(`going home ends as ${e}`);
        await page.click(T('ending-close'));
        await gone('ending-page');
      }
      if (!goes) {
      await page.click(T('home-stay'));
      await gone('field-home-sheet');
      await page.click(T('field-cause'));
      await expect('field-cause-sheet', ['cause-say']);
      if (!(await page.locator(T('cause-say')).isDisabled())) await fail('a cause is chosen beforehand');
      await escapes('field-cause-sheet');
      await page.click(T('field-cause'));
      await page.click('[data-pick="0"]');
      await page.click(T('cause-say'));
      await wait(300);
      await page.click(T('field-log'));
      await expect('field-news-sheet', ['news-close']);
      await escapes('field-news-sheet');
      const s = await saved();
      if (s.field.side !== 0 || !s.field.cause) await fail('the cause is not in the save');
      await handOver();
      await expect('ending-page', ['ending-close']);
      // Not read yet, it is there again; read, it is not.
      await saved();
      await page.reload();
      await expect('ending-page', ['ending-close']);
      await page.click(T('ending-close'));
      await gone('ending-page');
      if (!(await saved()).ending) await fail('the ending is not in the save');
      await page.reload();
      await page.locator(T('dale')).waitFor({ timeout: 30000 });
      await wait(900);
      if (await page.locator(T('ending-page')).count()) await fail('the ending is told twice');
      }

      // Michaelmas.
      await put(days.last);
      await expect('last-account', ['carry-on', 'print']);
      await page.click(T('carry-on'));
      await gone('last-account');
      if ((await saved()).status !== 'active') await fail('the dale does not go on after the last account');
      if (await page.locator(T('alarm-told')).count()) await page.click(T('alarm-told'));
      if (await page.locator(T('resume')).count()) await page.click(T('resume'));
      await wait(1200);
      if (await page.locator('[role="dialog"]').count()) await fail('something came up after the last account');
    }
  } catch (e) {
    if (e) await fail(String(e).split('\n').slice(0, 3).join(' '));
  }
  if (errors.length) await fail(`page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const run of RUNS) {
    const t = Date.now();
    const had = problems.length;
    await runOne(browser, run);
    console.log(`  ${problems.length === had ? 'ok  ' : 'FAIL'} ${run.name} (${Math.round((Date.now() - t) / 1000)}s)`);
  }
  await browser.close();
  for (const p of problems) console.error(`  ${p}`);
  console.log(problems.length ? `bird-bosworth: ${problems.length} problems` : 'bird-bosworth: all good');
  process.exit(problems.length ? 1 : 0);
})();
