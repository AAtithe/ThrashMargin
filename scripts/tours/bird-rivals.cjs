/**
 * Rise of The Bird and The Bastard: plays the first match's guide end to end in a real browser (components/MatchTour.tsx).
 *
 *   npm run tours -- bird-rivals            # 6 runs: desktop and phone, upright and on its side, light and dark, stopped in the middle, put off
 *   npm run tours -- bird-rivals --quick    # 2 runs: a desktop and a phone
 *
 * The match is scripts/look/match_new.json.gz (and match_mid, with offers and a feud), put in by the browser-storage path as look.cjs does: `tm_user` is
 * set as CLAUDE.md describes for local UI checks and there is no token, so this never talks to the API. The sign-in gate is untouched.
 *
 * Checks, per run: the steps shown are the steps expected, in order; the driver acts only on what the card names (data-tour-target) or on the card's own
 * buttons; no step completes itself while left alone for 1.5 s; the clock stands still throughout; ring on the target, card on screen and not over it;
 * from the save: no order was given by it and the match is as it was; it is offered once; no page errors.
 * Then `screens`: what a newcomer could not find on the screens of a match, on the same saves.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const BASE = process.env.TOUR_BASE || 'http://localhost:5316';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-rivals');
const QUICK = process.env.TOUR_QUICK === '1';
const ONLY = process.env.TOUR_ONLY;
/** Set to keep a picture of every card. */
const SHOTS = process.env.TOUR_SHOTS === '1';
fs.mkdirSync(OUT, { recursive: true });
const save = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `../../packages/bird-and-bastard/scripts/look/${name}.json.gz`))));

const ALL = ['what', 'where', 'decides', 'bargains', 'price', 'valley', 'land'];
const HANDS_OFF_MS = 1500;
const VIEWPORTS = { desktop: { width: 1400, height: 900 }, phone: { width: 375, height: 812 }, small: { width: 375, height: 667 }, side: { width: 812, height: 375 } };
const RUNS = [
  { name: 'first', vp: 'desktop', dark: false, quick: true },
  { name: 'first-phone', vp: 'phone', dark: true, quick: true },
  // An offer waits, and the panel would open at the bargains: in the guide it opens at the standing all the same.
  { name: 'offers', vp: 'desktop', dark: true, state: 'match_mid' },
  { name: 'sideways', vp: 'side', dark: false },
  { name: 'interrupted', vp: 'small', dark: false, interrupt: true },
  { name: 'put-off', vp: 'phone', dark: false, off: true },
].filter(r => (!QUICK || r.quick) && (!ONLY || ONLY.split(',').includes(r.name)));

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const CARD = '[data-tour-step]';
const card = page => page.evaluate(() => { const c = document.querySelector('[data-tour-step]'); return c && { id: c.getAttribute('data-tour-step'), target: c.getAttribute('data-tour-target'), manual: c.hasAttribute('data-tour-manual') }; });
/** The save as it stands on this device: how far the clock has run, how many orders have been given, and who holds what. */
async function readMatch(page) {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  return page.evaluate(() => { const s = JSON.parse(localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`)); return { tick: s.tick, orders: s.orders, offers: s.rivals.bargains.length, silver: s.silver }; });
}

/** Where things are, and whether the card and its ring are where they should be. */
async function geometry(page, bad) {
  const g = await page.evaluate(() => {
    const card = document.querySelector('[data-tour-step]');
    if (!card) return null;
    const box = e => { const r = e.getBoundingClientRect(); return { t: r.top, l: r.left, r: r.right, b: r.bottom }; };
    const sel = card.getAttribute('data-tour-target');
    const el = sel && document.querySelector(sel);
    let target = el && box(el);
    const over = el && el.closest('.bb-build');
    if (over && over !== el) { const p = box(over); const foot = over.querySelector('.bb-orderbar'); target = { ...target, t: Math.max(target.t, p.t), b: Math.min(target.b, foot && !foot.contains(el) ? foot.getBoundingClientRect().top - 6 : p.b) }; }
    const ring = document.querySelector('[data-tour-ring]');
    const small = [...card.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height < 39.5).map(b => b.textContent);
    return { card: box(card), sel, target, ring: ring && box(ring), small, w: innerWidth, h: innerHeight, side: document.documentElement.scrollWidth > innerWidth };
  });
  if (!g) return bad('no card');
  if (g.card.l < -1 || g.card.r > g.w + 1 || g.card.t < -1 || g.card.b > g.h + 1) bad('card off screen');
  if (g.small.length) bad(`targets under 40 px: ${g.small.join(', ')}`);
  if (g.side) bad('the page scrolls sideways');
  if (!g.sel) return;
  if (!g.target || g.target.b - g.target.t < 20) return bad(`target ${g.sel} not in sight`);
  if (!g.ring) return bad('no ring');
  if (Math.abs(g.ring.t - g.target.t + 5) > 8 || Math.abs(g.ring.l - g.target.l + 5) > 8 || Math.abs(g.ring.b - g.target.b - 5) > 8) bad('ring not on the target');
  if (g.target.t < -1 || g.target.l < -1 || g.target.b > g.h + 1 || g.target.r > g.w + 1) bad('target off screen');
  // Not just the middle of it: none of the ringed thing may lie under the card.
  if (Math.min(g.card.r, g.target.r) - Math.max(g.card.l, g.target.l) > 2 && Math.min(g.card.b, g.target.b) - Math.max(g.card.t, g.target.t) > 2) bad('card over its target');
}

async function open(browser, run) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: run.vp !== 'desktop' });
  const s = save(run.state || 'match_new');
  await ctx.addInitScript(([s, dark]) => {
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
    localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
    localStorage.setItem('tm_motion', 'quick');
    if (!localStorage.getItem(`bird_save_${s.id}`)) localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(s));
  }, [s, run.dark]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/game/${s.id}`);
  await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
  return { ctx, page };
}
/** A dale opened again waits for its player. */
async function resume(page) {
  const b = page.locator('[data-testid="pause"][data-on]');
  if (await b.count()) await b.click();
}

async function runOne(browser, run) {
  const label = `${run.name} (${run.vp}${run.dark ? ' dark' : ''})`;
  let page = null;
  const fail = async msg => {
    problems.push(`${label}: ${msg}`);
    if (page) await page.screenshot({ path: path.join(OUT, `${run.name}-fail.png`) }).catch(() => {});
  };
  const errors = [];
  let ctx = null;
  try {
    ({ ctx, page } = await open(browser, run));
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const offer = page.locator('[data-testid="match-offer"]');
    const levy = page.locator('[data-testid="levy-offer"]');
    await resume(page);
    await offer.waitFor({ timeout: 12000 });
    if (await page.locator(CARD).count()) await fail('a card stood beside the offer');
    if (await levy.count()) await fail('the levy was offered at the same time');
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-0-offer.png`) });
    const want = run.steps ?? ALL;
    let seen = [];
    let was = await readMatch(page);
    if (run.off) await page.click('[data-testid="match-offer-no"]');
    else {
      await page.click('[data-testid="match-offer-yes"]');
      await page.locator(CARD).first().waitFor({ timeout: 5000 });
      was = await readMatch(page);
      let interrupted = false;
      for (let guard = 0; guard < 40; guard++) {
        if (!(await page.locator(CARD).first().waitFor({ timeout: 6000 }).then(() => true, () => false))) break;
        const c = await card(page);
        if (!c) continue;
        const bad = m => fail(`${c.id}: ${m}`);
        if (seen.includes(c.id)) { await wait(150); if (seen[seen.length - 1] !== c.id) { await bad('went backwards'); break; } continue; }
        seen.push(c.id);
        await wait(500);
        await wait(HANDS_OFF_MS);
        const after = await card(page);
        if (after?.id !== c.id) { await fail(`step ${c.id} completed itself (now ${after?.id})`); break; }
        const now = await readMatch(page);
        if (now.tick !== was.tick) await bad(`the clock moved while it was read (${was.tick} to ${now.tick})`);
        await geometry(page, bad);
        if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-${seen.length}-${c.id}.png`) });
        if (run.interrupt && c.id === 'price' && !interrupted) {
          // Stopped, it stands aside. Let go, it is where it was.
          interrupted = true;
          await page.keyboard.press('p');
          await wait(300);
          if (await page.locator(CARD).count()) await bad('did not stand aside for the pause');
          await page.keyboard.press('p');
          await wait(300);
          if ((await card(page))?.id !== c.id) await bad('did not come back at its own step');
          was = await readMatch(page);
        }
        if (after.manual) { await page.click('[data-testid="tour-next"]'); if (c.id === 'land') break; } else await page.click(after.target, { timeout: 5000 });
        await page.waitForFunction(x => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step') !== x, c.id, { timeout: 6000 }).catch(() => bad('did not finish when its target was pressed'));
      }
      if (seen.join() !== want.join()) await fail(`steps shown: ${seen.join(', ')}; expected: ${want.join(', ')}`);
      await wait(200);
      if (await page.locator(CARD).count()) await fail('the guide did not close at the end');
    }
    const now = await readMatch(page);
    if (now.orders !== was.orders || now.offers !== was.offers) await fail(`an order was given by it (${was.orders} to ${now.orders})`);
    // The clock goes on, and it is not offered twice.
    await page.keyboard.press('Escape');
    await wait(2500);
    if ((await readMatch(page)).tick <= now.tick) await fail('the clock did not go on afterwards');
    if (await offer.count()) await fail('offered again at once');
    await page.reload();
    await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
    await resume(page);
    await wait(3000);
    if (await offer.count() || await page.locator(CARD).count()) await fail('offered again on reopening');
  } catch (e) {
    await fail(`crashed: ${e.message.split('\n')[0]}`);
  }
  if (errors.length) problems.push(`${label}: page errors: ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${problems.some(p => p.startsWith(label)) ? 'FAIL' : 'ok  '} ${label}`);
  await ctx?.close();
}

/** What a newcomer could not find or could not read on the screens of a match: each held here, on the same saves. */
async function screens(browser) {
  const say = (ok, what) => { if (!ok) problems.push(`screens: ${what}`); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
  const at = async (state, vp, look) => {
    VIEWPORTS.at = vp;
    const { ctx, page } = await open(browser, { vp: 'at', dark: false, state });
    page.on('pageerror', e => problems.push(`screens: ${e}`));
    await page.evaluate(() => { localStorage.setItem('bird_match_tour', '["local-dev"]'); localStorage.setItem('bird_levy_tour', '["local-dev"]'); });
    await page.reload();
    await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
    await wait(800);
    await look(page).catch(e => say(false, e.message.split('\n')[0]));
    await ctx.close();
  };
  const upright = { width: 412, height: 839 };
  await at('match_mid', upright, async page => {
    const dot = await page.evaluate(() => { const b = document.querySelector('[data-testid="when"]'); const i = b.querySelector('.bb-lamp'); const [p, r] = [b.getBoundingClientRect(), i?.getBoundingClientRect()]; return { said: b.getAttribute('aria-label'), wide: r?.width ?? 0, within: !!r && r.left >= p.left && r.right <= p.right && r.top >= p.top && r.bottom <= p.bottom && p.right <= innerWidth }; });
    say(dot.wide >= 8 && dot.within && /offers? waits? for your answer/.test(dot.said), `an offer that waits is a dot to be seen on the date, and is said (${JSON.stringify(dot)})`);
    await page.click('[data-testid="when"]');
    say(await page.locator('[data-testid="offer-in"]').first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'which opens the bargains');
    await page.click('[data-testid="when"]');
    await page.click('[data-testid="valley-open"]');
    await page.locator('[data-testid="land-near"]').waitFor({ timeout: 8000 });
    const land = await page.locator('[data-testid="land-near"] li button').allInnerTexts();
    say(land.length > 0 && land.every(t => /, worth (£|\d)/.test(t)), `every piece of land to be had says what it is worth (${land.join(' | ')})`);
  });
  await at('match_new', upright, async page => {
    const [bar] = (await page.locator('[data-testid="when"] small').innerText()).split(' of 4');
    await page.click('[data-testid="when"]');
    const mine = await page.locator('[data-testid="ranking"] [data-mine] .bb-stand-at').innerText();
    say(bar === mine && /^(Equal )?\d/.test(bar), `the place is in the same words on the date and in the standing ("${bar}", "${mine}")`);
  });
  /** Play again, pressed: another match on the same terms, at its beginning, and the old one as it was. */
  const another = async (page, press) => {
    const read = () => page.evaluate(() => { const id = location.pathname.split('/game/')[1]; const s = JSON.parse(localStorage.getItem(`bird_save_${id}`)); return s && { id, tick: s.tick, seed: s.seed, name: s.name, years: s.setup.rivals, difficulty: s.setup.difficulty, over: !!s.rivals.over }; });
    const was = await read();
    await page.focus('[data-testid="match-again"]');
    await press();
    await page.waitForFunction(id => !location.pathname.endsWith(id), was.id, { timeout: 60000 });
    await page.waitForSelector('[data-testid="when"]', { timeout: 60000 });
    const now = await read();
    say(was.over && !now.over && now.tick === 0 && now.seed !== was.seed && now.name.split(' (')[0] === was.name.split(' (')[0] && ['years', 'difficulty'].every(k => now[k] === was[k]), `Play again begins another match on the same terms and other ground (${JSON.stringify([was, now])})`);
    say(await page.evaluate(id => !!JSON.parse(localStorage.getItem(`bird_save_${id}`)).rivals.over, was.id) && !(await page.locator('[data-testid="match-end"]').count()), 'the one that is over is kept, and its last page is gone');
  };
  await at('match_end', upright, async page => {
    await page.click('[data-testid="match-look"]');
    say(!(await page.locator('[data-testid="pause"], [data-testid="speed"], [data-testid="rail-timber"], [data-testid="build-open"]').count()), 'when the match is over nothing is left to stop, hurry or build');
    await page.keyboard.press('p');
    say(!(await page.locator('[data-testid="paused"]').count()), 'by a key either');
    await page.click('[data-testid="match-over"]');
    say(await page.locator('[data-testid="match-end"]').count() === 1, 'and what stands in its place opens the last page again');
    await another(page, () => page.keyboard.press('Enter'));
  });
  await at('match_end', { width: 375, height: 667 }, async page => {
    const g = await page.evaluate(() => { const p = document.querySelector('[data-testid="match-end"]').getBoundingClientRect(); return { panel: [p.left, p.right], wide: document.documentElement.scrollWidth, ways: ['again', 'leave', 'look'].map(x => { const r = document.querySelector(`[data-testid="match-${x}"]`).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }) }; });
    say(g.wide <= 375 && g.ways.every(([l, t, r, b]) => l >= g.panel[0] && r <= g.panel[1] && b <= 667 && b - t >= 40), `on a small phone the three ways on from the last page are whole and big enough to press (${JSON.stringify(g.ways)})`);
    await page.screenshot({ path: path.join(OUT, 'screens-end.png') });
    await another(page, () => page.click('[data-testid="match-again"]'));
  });
  await at('match_mid', { width: 839, height: 412 }, async page => {
    await page.click('[data-testid="when"]');
    await page.locator('button[data-testid^="deal-"]:not([disabled])').first().click();
    await page.selectOption('[data-testid="deal-truce"]', '3');
    await wait(300);
    const g = await page.evaluate(() => { const h = q => document.querySelector(q).getBoundingClientRect(); const [bar, box, panel] = [h('.bb-deal-bar'), h('[data-testid="deal-truce"]'), h('[data-testid="match"]')]; return { foot: Math.round(bar.height), panel: Math.round(panel.height), clear: box.bottom <= bar.top && box.top >= panel.top, says: h('[data-testid="price-says"]').height > 0 }; });
    say(g.foot < g.panel * 0.3 && g.clear && g.says, `on a phone laid on its side the foot of an offer leaves the offer to be seen (${JSON.stringify(g)})`);
    await page.screenshot({ path: path.join(OUT, 'screens-side.png') });
  });
}

(async () => {
  const browser = await chromium.launch();
  const left = RUNS.slice();
  await Promise.all([0, 1].map(async () => { for (let r; (r = left.shift());) await runOne(browser, r); }));
  if (!ONLY || ONLY === 'screens') await screens(browser);
  await browser.close();
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(problems.length ? 1 : 0);
})();
