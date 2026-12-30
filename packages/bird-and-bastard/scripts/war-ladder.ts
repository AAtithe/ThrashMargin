/**
 * The acceptance runs of raids and feuds (dalegarth-design.md §10). Not in check: minutes to an hour each.
 *   npx tsx scripts/war-ladder.ts harvest|raids|valleys|ways|answers [--n N] [--part k/n]
 * harvest  what a levy costs the harvest, against what was forecast, on dales of every house at odd times.
 * raids    raids of your own played out from the order to the last man home: does anybody stand with nowhere to go, and
 *          does a chance of 70 in 100 come off 70 times in 100? It has come off when they are home with something, or have
 *          burnt what they went to burn: what is taken back from them on the road is not brought away. `--keep file` keeps each, with the
 *          dale as it was, for `--odds file ...` to tell the odds of again: how a change to the forecast is tried in a minute.
 * valleys  valleys of twelve years with nobody helped, with war and without it.
 * ways     your dale played careless, ready and as a raider, at each difficulty (`--ways peace,careless` and so on).
 * answers  the same riders against the same towered dale under each posture, with its beacon and without; `--bare` with nothing in the armoury.
 * The parts print one line of JSON each; `--sum file ...` adds up what several parts wrote.
 */
import '../src/sim/allwings';
import { appendFileSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { homesIn } from '../src/sim/growth';
import { inStore, totalHands } from '../src/sim/logistics';
import { processAction, refusal } from '../src/sim/orders';
import { createInitialState } from '../src/sim/state';
import { draft, run } from '../src/sim/tick';
import { meanHeart } from '../src/sim/manor';
import { GOODS, PRESETS, PRICE, SEASON, YEAR, seasonOf } from '../src/sim/rules';
import { RIDERS, alarms, count, loadsOf, levyForecast, noMen, raidForecast, raidTargets } from '../src/sim/war';
import { callUp, canCall } from '../src/sim/warmen';
import { prizes, sendRiders, turnOf } from '../src/sim/warfare';
import { raidSize } from '../src/sim/warpeace';
import { NEVER_BURNT, STRONG } from '../src/sim/warrules';
import type { Difficulty, GameAction, GameState, Memo } from '../src/sim/types';
import { muster, playWar, type Way } from './warplay';
import { playRealm } from './realm';
import { dales } from '../src/sim/realm';

const args = process.argv.slice(2);
const mode = args[0];
const opt = (name: string, or: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : or);
const [part, parts] = opt('--part', '1/1').split('/').map(Number);
type Sums = Record<string, number>;
const sums: Sums = {};
const add = (k: string, n = 1) => { sums[k] = (sums[k] ?? 0) + n; };
const fresh = (seed: string, difficulty: Difficulty, conflict = true) => createInitialState('ladder', 'Dale', { seed, setup: { ...PRESETS.houses.setup, difficulty, conflict }, createdAt: 0 });
/** `--from n` begins at the nth seed: a range nothing was tuned on. */
const mine = (n: number) => Array.from({ length: n }, (_, i) => i + Number(opt('--from', '0'))).filter(i => i % parts === part - 1);

const corn = (s: GameState) => s.book.oats.made + s.book.barley.made;
function harvest(n: number): void {
  for (const i of mine(n)) playWar(fresh(`harvest${i}`, 'gentle'), 14 * YEAR, 'careless', {}, t => {
    if (t.tick < 5 * YEAR || (t.tick / 100 + i) % 17) return;
    const all = [t, ...t.realm!.houses.map(h => h.dale)];
    const d = draft({ ...all[(t.tick / 100) % 4], realm: null, war: null });
    if (d.tier < 1 || d.status !== 'active') return;
    // Arms for anybody who is called, so that every size of levy can be tried.
    d.buildings[0].stock.arms += 80;
    d.book.arms.open += 80;
    const y = Math.floor(d.tick / YEAR) * YEAR;
    const until = (d.tick < y + 3 * SEASON - 1 ? y : y + YEAR) + 3 * SEASON - 1;
    const without = corn(run(d, until - d.tick));
    for (const share of [15, 30, 45, 60]) {
      const men = Math.min(canCall(d), Math.floor((totalHands(d) * share) / 100));
      if (men < 1) continue;
      const said = levyForecast(d, { ...noMen(), bill: men }, null)!.harvest;
      const e = draft(d);
      callUp(e, { ...noMen(), bill: men }, null);
      const lost = without - corn(run(e, until - e.tick));
      if (args.includes('--tell') && Math.abs(lost - said) > Math.max(2, said / 10)) { const f = (x: GameState) => x.buildings.filter(b => b.kind === 'farm').map(b => `${b.up ? '' : '?'}${b.reaped}/${b.sown}/${b.level}`).join(' '); const [x, z] = [run(d, until - d.tick), run(draft(e), until - e.tick)]; const mid = (q: GameState) => run(q, Math.max(1, until - SEASON - q.tick)); console.log(`harvest${i} ${d.tick} ${['spring', 'summer', 'autumn', 'winter'][seasonOf(d.tick)]} ${share}% ${men} men of ${totalHands(d)}: said ${said} lost ${lost}; without ${f(x)}; with ${f(z)}; sown without ${f(mid(d))}; with ${f(mid(e))}; now ${f(d)}; hands ${totalHands(x)} ${totalHands(z)}`); }
      add('cases');
      add(`cases ${share}% in ${['spring', 'summer', 'autumn', 'winter'][seasonOf(d.tick)]}`);
      if (Math.abs(lost - said) <= Math.max(2, said / 10)) { add('close'); add(`close ${share}% in ${['spring', 'summer', 'autumn', 'winter'][seasonOf(d.tick)]}`); }
      if (Math.abs(lost - said) <= Math.max(2, (without - corn(d)) / 10)) add('close, by a tenth of the harvest');
      add('lost', lost); add('said', said); add('corn', without - corn(d));
    }
  });
}

const BANDS = [90, 70, 40, 15, 0];
const bandOf = (odds: number) => { const k = BANDS.findIndex(x => odds >= x); return ['90 to 95', '70 to 89', '40 to 69', '15 to 39', '0 to 14'][k]; };
function odds(files: string[]): void {
  for (const f of files) for (const line of gunzipSync(readFileSync(f)).toString().split('\n')) if (line) {
    const { s, order, done } = JSON.parse(line) as { s: GameState; order: Extract<GameAction, { type: 'RAID' }>; done: boolean };
    const said = raidForecast(s, order.house, order.target, order.men, order.aim)!.odds;
    const k = bandOf(said);
    add(`odds ${k}`); add(`odds ${k} said`, said); if (done) add(`odds ${k} done`);
  }
  for (const k of BANDS.map(bandOf)) { const n = sums[`odds ${k}`] ?? 0; if (n) console.log(`${k.padEnd(10)} ${String(n).padStart(5)} raids: told ${(sums[`odds ${k} said`] / n).toFixed(1)}, came to ${(((sums[`odds ${k} done`] ?? 0) * 100) / n).toFixed(1)}`); }
}
function raids(n: number): void {
  const keep = opt('--keep', '');
  for (const i of mine(n)) {
    let dice = i * 7919 + 13;
    const die = (k: number) => { dice = (Math.imul(dice, 1103515245) + 12345) & 0x7fffffff; return (dice >> 8) % k; };
    playWar(fresh(`raids${i}`, 'gentle'), 14 * YEAR, 'ready', {}, t => {
      if (t.tick < 6 * YEAR || t.tick % 250 || t.tier < 1 || t.war!.bands.length || t.guard!.shut) return;
      const house = 1 + die(3);
      const targets = raidTargets(t, house);
      const x = targets[die(Math.min(8, targets.length || 1))];
      const men = muster(t, 6 + die(12));
      const aim = (['lift', 'lift', 'lift', 'burn'] as const)[die(4)];
      if (!x || count(men) < 4) return;
      let s = processAction(t, { type: 'LEVY', men, manors: null });
      const order = { type: 'RAID', house, target: x.id, men, aim } as const;
      if (s === t || refusal(s, order) !== null) return;
      const f = raidForecast(s, house, x.id, men, aim)!;
      const before = s;
      s = processAction(s, order);
      const id = s.war!.bands[0].id;
      let done = false; let met = false; let has = 0; const first = !t.war!.feuds.some(q => q.house === house); let at = -1; let still = 0; let back = -1; let there = -1;
      const from = s.tick;
      for (let k = 0; k < 500 && s.status === 'active'; k++) {
        s = processAction(s, { type: 'ADVANCE', ticks: 10 });
        if (dales(s)[house].guard!.shut || s.war!.reports.some(r => r.tick > from && /come up with|too many waiting|nothing they could come at/.test(r.text))) met = true;
        const b = s.war!.bands.find(q => q.id === id);
        if (!b) { back = s.tick - from; if (has && !s.war!.reports.some(r => r.tick > from && /None of your band/.test(r.text))) done = true; break; }
        const node = b.path[b.i] * 8 + ['gather', 'out', 'fight', 'work', 'sit', 'home'].indexOf(b.stage);
        still = node === at ? still + 1 : 0; at = node;
        if (there < 0 && b.stage === 'work') there = s.tick - from;
        if (still > 45) { add('stood still'); break; }
        has = b.loot.length + b.beasts;
      }
      if (aim === 'burn') done = s.war!.feuds.some(q => q.house === house && q.done.burnt > (t.war!.feuds.find(p => p.house === house)?.done.burnt ?? 0));
      add('raids');
      if (first) { add('first raids on a house'); if (met) add('first raids met'); if (dales(t)[house].guard!.practice > 0) add('first raids, house with butts'); add('first raids, arms there', inStore(dales(t)[house], 'arms')); }
      if (back < 0) add('never home');
      const bin = bandOf(f.odds);
      if (keep) appendFileSync(keep, gzipSync(`${JSON.stringify({ s: before, order, done, seed: i })}\n`));
      add(`odds ${bin}`); add(`odds ${bin} said`, f.odds); if (done) { add(`odds ${bin} done`); add('done'); }
      if (there > 0) { add('there'); add('there said', f.there); add('there took', there); }
      add('killed', s.guard!.dead - t.guard!.dead); add('men', count(men));
      if (args.includes('--tell') && (f.odds > 80) !== done) console.log(`raids${i} ${t.tick} ${aim} ${x.kind} ${count(men)} men (${men.bill}/${men.bow}) odds ${f.odds} guard ${f.guard} done ${done}: ${s.war!.reports.filter(r => r.tick >= t.tick).map(r => r.text).join(' | ')}`);
    });
  }
}

function valleys(n: number): void {
  for (const i of mine(n)) for (const war of [true, false]) {
    const memo: Memo = {};
    const s = playRealm(fresh(`n${i}`, 'gentle', war), 12 * YEAR, memo, t => { for (const b of t.war?.bands ?? []) if (b.since === t.tick - 100 || b.since > t.tick - 100) add(b.against === 0 ? 'bands on you' : 'bands on them'); });
    const k = war ? 'war' : 'peace';
    if (s.status !== 'active') { add(`${k}: ended`); continue; }
    add(`${k}: valleys`);
    add(`${k}: yours`, homesIn(s));
    for (const h of s.realm!.houses) { add(`${k}: houses`); if (!h.failed) { add(`${k}: alive`); add(`${k}: households`, homesIn(h.dale)); } if (war) { add('war: dead', h.dale.guard!.dead); add('war: burnt', h.dale.guard!.burnt); if (h.dale.buildings.some(b => b.kind === 'pele')) add('war: towers'); } }
  }
}

/**
 * The same riders sent against the same dale, told each time to answer in another way, with its beacon and without: what
 * each answer costs, against the dale with nobody come. Dales of a ready house that has a tower.
 */
function answers(n: number): void {
  const d = opt('--difficulty', 'fair') as Difficulty;
  for (const i of mine(n)) playWar(fresh(`answers${i}`, d), 18 * YEAR, 'ready', {}, t => {
    if (t.tick < 8 * YEAR || (t.tick / 100 + i) % 12 || t.war!.bands.length || t.guard!.shut || count(t.guard!.men) || !t.buildings.some(b => b.kind === 'pele' && b.up) || !t.buildings.some(b => b.kind === 'watch' && b.up)) return;
    const men = raidSize(t, STRONG[d]);
    const best = prizes(t, 'lift', men).slice(0, 3);
    const x = best[(t.tick / 100) % Math.max(1, best.length)];
    if (!x) return;
    const after = (s: GameState) => { for (let k = 0; k < 15; k++) s = processAction(s, { type: 'ADVANCE', ticks: 100 }); return s; };
    const quiet = after(t);
    for (const lit of [true, false]) for (const posture of ['stand', 'hide', 'none'] as const) {
      const s = structuredClone(t);
      s.guard!.posture = posture;
      // An empty armoury and no bowmen, for `--bare`: there is nobody to stand.
      if (args.includes('--bare')) { for (const b of s.buildings) b.stock.arms = 0; s.guard!.practice = 0; s.trade.arms.buy = 0; }
      if (!lit) for (const b of s.buildings) if (b.kind === 'watch') b.on = false;
      const turn = turnOf(s);
      if (!sendRiders(turn, 0, turn.s.buildings.find(b => b.id === x.b.id)!, men, t.tick % 500 < 200 && !NEVER_BURNT.includes(x.b.kind) ? 'burn' : 'lift')) continue;
      const u = after(s);
      const k = `${lit ? 'beacon' : 'no beacon'} ${posture}`;
      add(`${k}: raids`); add(`${k}: dead`, u.guard!.dead - t.guard!.dead); add(`${k}: burnt`, u.guard!.burnt - t.guard!.burnt);
      for (const g of GOODS) add(`${k}: taken`, loadsOf(u.guard!.raid, 'taken', g) - loadsOf(t.guard!.raid, 'taken', g));
      for (const b of u.buildings) if (b.kind === 'vaccary' || b.kind === 'sheepfold') add(`${k}: beasts, in ticks`, Math.max(0, b.fire - (quiet.buildings.find(q => q.id === b.id)?.fire ?? 0)) > 0 ? 1 : 0);
      add(`${k}: poorer by`, wealth(quiet) - wealth(u)); add(`${k}: paid`, t.purse.war - u.purse.war); add(`${k}: households fewer`, homesIn(quiet) - homesIn(u));
      if (u.war!.reports.some(q => q.tick > t.tick && /come up against your men/.test(q.text))) add(`${k}: fights`);
      if (u.war!.reports.some(q => q.tick > t.tick && /thought better|turned back/.test(q.text))) add(`${k}: went away`);
      if (u.war!.reports.some(q => q.tick > t.tick && /found nothing within/.test(q.text))) add(`${k}: found nothing`);
    }
  });
}

/** Silver, and everything in the stores at what the packmen give for it. */
const wealth = (s: GameState) => s.silver + GOODS.reduce((n, g) => n + PRICE[g] * inStore(s, g), 0);
function ways(n: number): void {
  const only = opt('--difficulty', '');
  const years = Number(opt('--years', '18'));
  const list = opt('--ways', 'careless,ready,raider').split(',') as (Way | 'peace')[];
  for (const i of mine(n)) for (const d of (['gentle', 'fair', 'hard'] as const).filter(x => !only || x === only)) for (const way of list) {
    const k = `${d} ${way}`;
    let late: number[] | null = null; let called = 0;
    let raidsOn = 0; let last = 0; let warn = 0; let had = 0; let lifted = 0; let told = 0; let town = 0; const loads = new Map<number, number>();
    const s = playWar(fresh(`ways${i}`, d, way !== 'peace'), years * YEAR, way === 'peace' ? 'careless' : way, {}, t => {
      if (t.tick > 6 * YEAR && t.tier > 0) town += 100;
      if (!t.war) return;
      for (const b of t.war.bands) if (b.against === 0 && b.aim !== 'chase' && b.aim !== 'relieve' && b.id > last) { last = b.id; raidsOn++; if (b.side === RIDERS) add(`${k}: raids by riders`); }
      for (const a of alarms(t)) if (a.band.against === 0 && a.ticks > 0 && t.tick - a.band.seen < 100) { warn += a.ticks + t.tick - a.band.seen; had++; }
      for (const b of t.war.bands) if (b.against === 0) loads.set(b.id, b.stage === 'home' ? b.beasts + b.loot.reduce((n, l) => n + l[1], 0) : 0);
      for (const r of t.war.reports) if (r.tick > told) {
        if (/have come up against your men/.test(r.text)) add(`${k}: came to blows`);
        if (/Your men have beaten/.test(r.text)) add(`${k}: won`);
        if (/Your men have broken/.test(r.text)) add(`${k}: beaten`);
        if (/saw how many were waiting/.test(r.text)) add(`${k}: turned back`);
        if (/thought better of it/.test(r.text)) add(`${k}: turned back by the beacon`);
        if (/found nothing within reach/.test(r.text)) add(`${k}: found nothing`);
        if (/(have burnt|have taken|have found)/.test(r.text)) add(`${k}: had their way`);
      }
      told = t.tick;
      if (t.tick === 10 * YEAR) late = [raidsOn, t.guard!.dead, t.guard!.burnt, last];
      if (late) called += count(t.guard!.men);
    });
    if (late) { add(`${k}: raids after ten years`, raidsOn - late[0]); add(`${k}: dead after ten years`, s.guard!.dead - late[1]); add(`${k}: burnt after ten years`, s.guard!.burnt - late[2]); for (const [id, n] of loads) if (id > late[3]) add(`${k}: lifted after ten years`, n); }
    add(`${k}: played`);
    if (s.status !== 'active') add(`${k}: lost`);
    add(`${k}: households`, homesIn(s));
    add(`${k}: wealth`, wealth(s));
    if (homesIn(s) < 12) add(`${k}: under twelve households`);
    add(`${k}: silver`, s.silver);
    if (s.guard) {
      add(`${k}: raids`, raidsOn); add(`${k}: years a township`, town / YEAR);
      add(`${k}: dead`, s.guard.dead); add(`${k}: burnt`, s.guard.burnt);
      for (const n of loads.values()) lifted += n;
      add(`${k}: lifted`, lifted); add(`${k}: warning`, warn); add(`${k}: warned`, had); add(`${k}: practice`, s.guard.practice);
      add(`${k}: man-looks after ten years`, called); add(`${k}: paid for war`, s.purse.war); add(`${k}: hearts`, meanHeart(s));
    }
    add(`${k}: standing`, s.realm!.standing);
    if (s.buildings.some(b => b.kind === 'pele' && b.up)) add(`${k}: towers`);
  }
}
if (mode === '--odds') odds(args.slice(1));
else if (args[0] === '--sum' || args.includes('--sum')) {
  const files = args.slice(args.indexOf('--sum') + 1);
  for (const f of files) for (const line of readFileSync(f, 'utf8').split('\n')) if (line.startsWith('{')) for (const [k, v] of Object.entries(JSON.parse(line) as Sums)) add(k, v);
  for (const k of Object.keys(sums).sort()) console.log(`${k.padEnd(44)} ${sums[k]}`);
} else {
  const n = Number(opt('--n', '150'));
  if (mode === 'harvest') harvest(n);
  else if (mode === 'raids') raids(n);
  else if (mode === 'valleys') valleys(n);
  else if (mode === 'ways') ways(n);
  else if (mode === 'answers') answers(n);
  else { console.log('harvest, raids, valleys, ways or answers?'); process.exit(1); }
  console.log(JSON.stringify(sums));
}
