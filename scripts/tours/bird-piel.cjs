/**
 * Rise of The Bird and The Bastard: the ninth chapter, Piel, 1487, in a real browser.
 *
 *   npm run tours -- bird-piel            # 4 walks: a desktop, a phone upright, a phone on its side, and a desktop by the keyboard alone
 *   npm run tours -- bird-piel --quick    # 1 walk: the phone
 *
 * The card in the lobby and what it begins; the offer on the last account of a finished story, which stays finished until it is pressed; the landing, folded and
 * unfolded, with its sums; the question at the ford; the ford held, by orders and then by the captain; the word of Stoke; the last page by every one of its eight endings;
 * and a story whose king is Richard, which is told why it cannot go on. The days are scripts/look/piel_days.json.gz (make-piel.ts) and bosworth_days.json.gz, put in by the
 * browser-storage path, and what lies between them is played by the game's own rules in the page. `tm_user` is set as CLAUDE.md describes for local UI checks and there is
 * no token, so this never talks to the API. The sign-in gate is untouched.
 *
 * Each page has the screen by itself, holds the keyboard, scrolls no way but down, shows its buttons, and is read as check:ui reads one.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { audit } = require('../ui-check/audit.cjs');

const BASE = process.env.TOUR_BASE || 'http://localhost:5315';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-piel');
const QUICK = process.env.TOUR_QUICK === '1';
const ONLY = process.env.TOUR_ONLY;
/** Set to keep a picture of every screen. */
const SHOTS = process.env.TOUR_SHOTS === '1';
fs.mkdirSync(OUT, { recursive: true });
const LOOK = path.join(__dirname, '../../packages/bird-and-bastard/scripts/look');
const read = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(LOOK, `${name}.json.gz`))));

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 375, height: 812 }, side: { width: 812, height: 375 } };
const RUNS = [
  { name: 'phone', vp: 'phone', dark: false, quick: true },
  { name: 'desktop', vp: 'desktop', dark: true },
  { name: 'side', vp: 'side', dark: true },
  { name: 'keys', vp: 'desktop', dark: false, keys: true },
].filter(r => (!QUICK || r.quick) && (!ONLY || ONLY.split(',').includes(r.name)));

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const T = id => `[data-testid="${id}"]`;
/** What each ending is called, and what leads to it from the day the landing is heard of. */
const ENDS = [
  { key: 'ford', title: 'The Ford Was Held', hide: 0, asked: 'hold' }, { key: 'corn', title: 'The Corn Went South', hide: 0, asked: 'hold', lose: true },
  { key: 'earl', title: 'The Earl’s Men', hide: 40, asked: 'shut', earl: true }, { key: 'both', title: 'Both Sides of the Book', hide: 0, asked: 'sell', earl: true },
  { key: 'paid', title: 'Paid For', hide: 0, asked: 'sell' }, { key: 'shut', title: 'The Door Stayed Shut', hide: 40, asked: 'shut' },
  { key: 'sued', title: 'Home by the High Ways', hide: 0, asked: 'go', later: 'sue' }, { key: 'named', title: 'In the Act', hide: 0, asked: 'go', later: 'wait' },
];

async function runOne(browser, run) {
  const touch = run.vp !== 'desktop';
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(dark => {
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
  /** Press it: by the mouse or a finger, or, on the walk without either, by going to it with Tab and pressing Enter. */
  const press = async sel => {
    if (!run.keys) return page.locator(sel).first().click();
    for (let i = 0; i < 90; i++) {
      if (await page.evaluate(sel => document.activeElement?.matches(sel), sel)) { await page.keyboard.press('Enter'); return; }
      await page.keyboard.press('Tab');
    }
    await fail(`Tab never comes to ${sel}`);
    throw null;
  };
  /** This has the screen, alone, and is as a page that has the screen should be. */
  const expect = async (id, buttons, name = id) => {
    if (!(await page.locator(T(id)).waitFor({ timeout: 20000 }).then(() => true, () => false))) { await fail(`${id} never came`); throw null; }
    await wait(350);
    const g = await page.evaluate(([id, buttons]) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      const box = e => e.getBoundingClientRect();
      const seen = e => e && box(e).bottom <= innerHeight + 1 && box(e).top >= -1 && box(e).left >= -1 && box(e).right <= innerWidth + 1;
      return {
        up: [...document.querySelectorAll('[role="dialog"]')].map(d => d.dataset.testid), focus: el.contains(document.activeElement), wide: Math.max(document.documentElement.scrollWidth - innerWidth, el.scrollWidth - el.clientWidth),
        out: buttons.filter(b => !seen(document.querySelector(`[data-testid="${b}"]`))), over: el.getBoundingClientRect().width > innerWidth, bad: /undefined|NaN|\[object|—/.exec(el.innerText)?.[0],
        nameless: [...el.querySelectorAll('button, input, a, summary')].filter(b => !(b.innerText || b.getAttribute('aria-label') || b.labels?.[0]?.innerText || '').trim()).length,
      };
    }, [id, buttons]);
    if (g.up.join() !== id) await fail(`${id}: up at once: ${g.up.join(', ')}`);
    if (!g.focus) await fail(`${id}: the keyboard is not in it`);
    if (g.wide > 1 || g.over) await fail(`${id}: scrolls sideways by ${g.wide}`);
    if (g.out.length) await fail(`${id}: not on the screen: ${g.out.join(', ')}`);
    if (g.bad) await fail(`${id}: it says ${g.bad}`);
    if (g.nameless) await fail(`${id}: ${g.nameless} controls have no name`);
    for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
    if (!(await page.evaluate(id => document.querySelector(`[data-testid="${id}"]`)?.contains(document.activeElement), id))) await fail(`${id}: Tab leads out of it`);
    await shot(name, T(id));
  };
  const gone = async id => { await wait(300); if (await page.locator(T(id)).count()) await fail(`${id} is still up`); };
  /** Put a day in this browser and open it. `play` is where the rules are to take it first, in the page. */
  const put = async (raw, play = null) => {
    const id = await page.evaluate(async ([raw, play]) => {
      await import('/src/sim/allwings.ts');
      const { migrateState } = await import('/src/sim/state.ts');
      const { packState } = await import('/src/sim/pack.ts');
      const { processAction, refusal } = await import('/src/sim/orders.ts');
      const { questionOf, answerRefusal } = await import('/src/sim/chapters.ts');
      let s = migrateState(raw);
      const give = a => { const no = refusal(s, a); if (no) throw new Error(`${a.type}: ${no}`); s = processAction(s, a); };
      if (play?.king) { s = { ...s, setup: { ...s.setup, open: true }, saga: { ...s.saga, ending: { ...s.saga.ending, king: 'richard' } } }; }
      if (play?.key) {
        const { sendWith } = await import('/src/sim/piel.ts');
        const { draft } = await import('/src/sim/tick.ts');
        if (play.earl) { s = draft(s); sendWith(s, 'derby'); }
        // The purse a pardon wants, through the book.
        if (play.later === 'sue') { s = draft(s); s.silver += 6000; s.purse.received += 6000; }
        for (let k = 0; k < 4000 && s.status === 'active' && !(play.until === 'asked' && s.saga.ask?.id === 'asked'); k++) {
          const ask = s.saga.ask;
          if (s.saga.marks.landing === 1) give({ type: 'LANDING', hide: play.hide });
          else if (ask) { const all = questionOf(s).choices.filter(c => !answerRefusal(s, ask.id, c.id)); give({ type: 'ANSWER', ask: ask.id, choice: (all.find(c => c.id === (ask.id === 'asked' ? play.asked : ask.id === 'progress' ? play.later : '')) ?? all[0]).id }); }
          else if (s.field) { if (s.field.won !== null) give({ type: 'LEAVE' }); else if (play.lose) { s = structuredClone(s); s.field.won = 1; } else { if (!s.field.handed) give({ type: 'HAND_OVER' }); give({ type: 'FIGHT', ticks: 600 }); } }
          else give({ type: 'ADVANCE', ticks: 20 });
        }
      }
      for (const k of Object.keys(localStorage)) if (k.startsWith('bird_save_')) localStorage.removeItem(k);
      localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(packState(s)));
      return s.id;
    }, [raw, play]);
    await page.goto(`${BASE}/game/${id}`);
  };
  const saved = () => page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'));
    const { migrateState } = await import('/src/sim/state.ts');
    const s = migrateState(JSON.parse(localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`)));
    return { tick: s.tick, status: s.status, chapter: s.saga.chapter, done: s.saga.done, coda: s.saga.coda ?? null, marks: s.saga.marks, field: s.field && { tick: s.field.tick, won: s.field.won, moved: s.field.companies.filter(c => c.party === 0 && c.order.do !== 'hold').length }, ask: s.saga.ask?.id ?? null, homeward: s.saga.homeward?.length ?? 0 };
  });
  /** Whatever is under the foot of the sheet is said to be, and gone to: the last of `all`. */
  const underFoot = async (foot, all, what) => {
    await wait(300);
    const under = () => page.evaluate(([foot, all]) => { const f = document.querySelector(foot).getBoundingClientRect(); const b = [...document.querySelectorAll(all)].pop().getBoundingClientRect(); return b.top + b.height / 2 > f.top; }, [foot, all]);
    if (!(await under())) return;
    if (!(await page.locator(T('more-below')).count())) return fail(`${what} is below the foot of the sheet, and nothing says so`);
    await press(T('more-below')); await wait(600);
    if (await page.locator(T('more-below')).count() || await under()) await fail(`it does not go to ${what}, which is below`);
  };
  const choose = async id => { await press(`[data-pick="${id}"]`); await press(T('answer')); await wait(300); };

  try {
    // The card in the lobby, and what it begins.
    await page.goto(`${BASE}/`);
    await page.locator(T('begin')).waitFor({ timeout: 30000 });
    await press(T('preset-piel'));
    await shot('lobby', T('new-game'));
    await press(T('begin'));
    await page.waitForURL(/\/game\//, { timeout: 20000 });
    await expect('opening', ['opening-close'], 'opening-alone');
    if (!/^Piel/.test(await page.locator('#opening-title').innerText())) await fail('the card does not open on Piel');
    if (!/ninth chapter, from Michaelmas, 1485, to Christmas, 1487/.test(await page.locator(T('opening')).innerText())) await fail('the page does not say when it runs');
    await press(T('opening-close'));
    await gone('opening');

    // A finished story. It stays finished until it is asked to go on.
    const last = read('bosworth_days').last;
    await put(last);
    await expect('last-account', ['carry-on', 'print']);
    const was = await saved();
    if (was.chapter !== 8 || !was.done || was.coda) await fail('a finished story did not stay finished');
    if (!(await page.locator(T('to-piel')).count())) await fail('nothing on the last account offers Piel');
    await press(T('to-piel'));
    await expect('opening', ['opening-close'], 'opening-after');
    await press(T('opening-close'));
    await gone('opening');
    await wait(700);
    const now = await saved();
    if (now.chapter !== 9 || now.done || !now.coda) await fail('the story has not gone on');
    if (await page.locator(T('ending-page')).count()) await fail('Bosworth is told again');

    // Carried on instead, the offer is at the side of the dale.
    await put(last);
    await page.locator(T('last-account')).waitFor({ timeout: 20000 });
    await press(T('carry-on'));
    await gone('last-account');
    if (run.vp !== 'desktop') { if (await page.locator(T('alarm-told')).count()) await page.click(T('alarm-told')); await page.click(T('sheet-open')); }
    if (!(await page.locator(`${T('side')} ${T('to-piel')}`).waitFor({ timeout: 15000 }).then(() => true, () => false))) await fail('a dale carried on is not offered Piel at its side');
    await put(last, { king: true });
    await page.locator(T('last-account')).waitFor({ timeout: 20000 });
    if (await page.locator(T('to-piel')).count() || !/King Richard has the crown here/.test(await page.locator(T('piel-offer')).innerText())) await fail('with Richard king the page does not say why there is no going on');

    // The landing.
    const days = read('piel_days');
    await put(days.landing);
    await expect('landing', ['landing-go', 'fold']);
    await press(T('fold'));
    await page.locator(T('waiting')).waitFor({ timeout: 8000 });
    if (!/An army has landed/.test(await page.locator(T('waiting')).innerText())) await fail('folded, nothing says what waits');
    await press(T('unfold'));
    await page.locator(T('landing')).waitFor({ timeout: 8000 });
    await underFoot('.bb-leaf-foot', '.bb-landing-sum > *', 'who would stand at the ford');
    const sum = () => page.locator(T('landing-sum')).innerText();
    const before = await sum();
    await page.locator('#landing-hide').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    if (await sum() === before) await fail('the sums do not follow the choice');
    await press(T('landing-go'));
    await gone('landing');
    if ((await saved()).marks.landing !== 2) await fail('the landing is not in the save');

    // The company at the ford, and the ford held.
    await put(days.landing, { ...ENDS[0], until: 'asked' });
    await expect('question', ['answer']);
    if (await page.locator('[data-pick]').count() !== 4) await fail('there are not four answers at the ford');
    await underFoot('.bb-card-foot', '[data-pick]', 'an answer');
    await choose('hold');
    await expect('field-brief', ['field-begin']);
    if (!/ford of the Esk/.test(await page.locator(T('field-brief')).innerText())) await fail('the brief is of another field');
    await press(T('field-begin'));
    await gone('field-brief');
    if (await page.locator(T('field-offer-no')).count()) await press(T('field-offer-no'));
    await shot('field');
    await page.keyboard.press('a');
    await wait(1500);
    const f = (await saved()).field;
    if (!f) await fail('there is no field in the save');
    if (await page.locator(T('field-more')).count()) await press(T('field-more'));
    await press(T('field-hand'));
    await page.locator('[data-testid="hand-end"], [data-testid="field-hand-sheet"] button').first().waitFor({ timeout: 8000 });
    await shot('hand');
    await press(T('hand-end'));
    await expect('field-reckoned', ['field-leave']);
    await press(T('field-leave'));
    await page.locator(T('dale')).waitFor({ timeout: 30000 });
    const held = await saved();
    if (!['held', 'lost'].includes(held.coda.did) || held.homeward !== 1) await fail(`the ford is ${held.coda.did}, and ${held.homeward} parties are on their way home`);

    // The last page, by every ending. On the walks that look at one ending only it is a different one.
    const some = run.vp === 'side' ? ['named'] : run.keys ? ['both'] : ENDS.map(e => e.key);
    for (const e of ENDS.filter(x => some.includes(x.key))) {
      await put(days.landing, e);
      await expect('piel-account', ['carry-on', 'print'], `end-${e.key}`);
      const at = await page.locator(T('piel-account')).getAttribute('data-ending');
      if (at !== e.key || (await page.locator('#closing-title').innerText()) !== e.title) await fail(`meant for ${e.key}, it ended as ${at}`);
      if (SHOTS && e.key === 'ford') { await page.evaluate(() => document.querySelector('.bb-over').scrollTo(0, 900)); await shot('end-lower'); }
    }
    await press(T('carry-on'));
    await gone('piel-account');
    if ((await saved()).status !== 'active') await fail('the dale does not go on after the last page');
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
  console.log(problems.length ? `bird-piel: ${problems.length} problems` : 'bird-piel: all good');
  process.exit(problems.length ? 1 : 0);
})();
