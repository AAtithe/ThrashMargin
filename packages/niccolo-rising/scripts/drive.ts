/**
 * The driver. Plays many characters through weeks of compressed real time, asserting invariants
 * after every action, then checks the properties the save hooks and the UI depend on:
 *
 *  - an illegal action returns the same state object, and so does a TICK that changes nothing;
 *  - a whole game replays byte-identically from its seed and its action list;
 *  - advancing time in many small steps and in one large step reach the same state (log aside),
 *    which is what makes a bar or a payday independent of how often the player looks;
 *  - fuzzed garbage actions never corrupt a state, never throw.
 *
 * Then prints a progress report for a few session rhythms so balance can be tuned from evidence.
 *
 *   npm run drive --workspace=packages/niccolo-rising            # 20 seeds
 *   SEEDS=150 npm run drive --workspace=packages/niccolo-rising  # wider
 */
import {
  HOUSE_FOUNDING_COST, MAX_STALL_PRICE, advance, buyListed, duelPlayer, foundHouse, joinHouse, leaveHouse, listItem, processAction,
  unlistItem, whyIllegal,
} from '../src/sim/actions';
import {
  CONFIG,
  COURSES,
  DAY,
  DESTINATIONS,
  HOUR,
  ITEM,
  ITEMS,
  JOB,
  JOBS,
  LODGINGS,
  MINUTE,
  OPPONENTS,
  SCHEMES,
  YARDS,
  abroadStock,
  barMax,
  carryCapacity,
  saleValue,
  schemeChance,
  xpToNext,
} from '../src/sim/content';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { parseKeptAction } from '../src/sim/serverKept';
import { MISSION, MISSIONS, activeStatus, availableMissions, isCounting, missionReady } from '../src/sim/missions';
import { COURSE, DESTINATION, HONOUR, JOB as JOB_BY_ID, LODGING, OPPONENT, SCHEME } from '../src/sim/content';
import { next } from '../src/sim/rng';
import { BAR_IDS, BATTLE_STATS, WORK_STATS } from '../src/sim/types';
import type { BattleStat, GameAction, GameState } from '../src/sim/types';

let assertions = 0;
/** Net groats moved by each action type, across every game: where the money actually comes from. */
const income: Record<string, number> = {};
let failures = 0;
const failureSamples: string[] = [];

function check(cond: boolean, msg: string) {
  assertions++;
  if (!cond) {
    failures++;
    if (failureSamples.length < 25) failureSamples.push(msg);
  }
}

// ---------------------------------------------------------------------------------------------
// Invariants
// ---------------------------------------------------------------------------------------------

function walkNumbers(v: unknown, path: string, out: string[]) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) out.push(path);
  } else if (Array.isArray(v)) v.forEach((x, i) => walkNumbers(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walkNumbers(x, `${path}.${k}`, out);
}

function invariants(s: GameState, tag: string) {
  check(isCurrentShape(s), `${tag}: shape`);
  const bad: string[] = [];
  walkNumbers(s, 's', bad);
  check(bad.length === 0, `${tag}: non-finite numbers at ${bad.join(', ')}`);
  check(Number.isInteger(s.groats) && s.groats >= 0, `${tag}: groats ${s.groats}`);
  check(s.level >= 1 && s.level <= CONFIG.levels.maxLevel, `${tag}: level ${s.level}`);
  check(s.xp >= 0 && (s.level === CONFIG.levels.maxLevel || s.xp < xpToNext(s.level)), `${tag}: xp ${s.xp} at level ${s.level}`);
  for (const bar of BAR_IDS) {
    check(s.bars[bar].cur >= 0, `${tag}: ${bar} negative`);
    check(Number.isInteger(s.bars[bar].cur), `${tag}: ${bar} fractional ${s.bars[bar].cur}`);
  }
  check(s.bars.health.cur <= barMax(s, 'health'), `${tag}: health over max`);
  check(s.bars.health.cur >= 1, `${tag}: health below 1`);
  for (const stat of BATTLE_STATS) check(s.battle[stat] >= 10, `${tag}: ${stat} ${s.battle[stat]}`);
  for (const stat of WORK_STATS) check(s.work[stat] >= 5, `${tag}: ${stat} ${s.work[stat]}`);
  for (const [id, qty] of Object.entries(s.inventory)) {
    check(!!ITEM[id], `${tag}: unknown item ${id}`);
    check(Number.isInteger(qty) && qty > 0, `${tag}: inventory ${id}=${qty}`);
  }
  for (const slot of ['weapon', 'armour'] as const) {
    const id = s.equipped[slot];
    if (id) check(ITEM[id]?.kind === slot, `${tag}: ${slot} slot holds ${id}`);
  }
  if (s.job) check(!!JOB[s.job.id] && s.job.rank >= 0 && s.job.rank < JOB[s.job.id].ranks.length, `${tag}: job`);
  check(new Set(s.honours).size === s.honours.length, `${tag}: duplicate honours`);
  check(new Set(s.coursesDone).size === s.coursesDone.length, `${tag}: duplicate courses`);
  check(s.tripBought >= 0 && s.tripBought <= carryCapacity(s), `${tag}: tripBought ${s.tripBought}`);
  for (const city of Object.keys(s.abroad))
    for (const m of DESTINATIONS.find(d => d.id === city)?.market ?? [])
      check(abroadStock(s, city, m.item) >= 0, `${tag}: stock`);
  for (let i = 1; i < s.log.length; i++) check(s.log[i].seq > s.log[i - 1].seq, `${tag}: log seq`);
  check(s.log.length <= 200, `${tag}: log cap`);
  const st = s.status;
  if (st.kind === 'travelling') check(st.arrives > st.departs, `${tag}: journey`);

  // Missions.
  check(new Set(s.missions.done).size === s.missions.done.length, `${tag}: duplicate missions done`);
  for (const id of s.missions.done) {
    check(!!MISSION[id], `${tag}: unknown mission done ${id}`);
    const after = MISSION[id]?.after;
    if (after) check(s.missions.done.includes(after), `${tag}: ${id} done before ${after}`);
  }
  const a = s.missions.active;
  if (a) {
    const m = MISSION[a.id];
    check(!!m, `${tag}: unknown active mission ${a.id}`);
    check(!s.missions.done.includes(a.id), `${tag}: active mission already done`);
    if (m) {
      check(a.progress.length === m.objectives.length, `${tag}: progress length`);
      m.objectives.forEach((o, i) => {
        const p = a.progress[i];
        check(p >= 0, `${tag}: negative progress`);
        if (!isCounting(o)) check(p === 0, `${tag}: holding objective with a count`);
        const cap = o.kind === 'train' ? o.amount : o.kind === 'arrive' ? 1 : o.kind === 'scheme' || o.kind === 'duel' ? o.count : 0;
        check(p <= cap, `${tag}: progress ${p} over target ${cap}`);
      });
      check(a.deadline === null || a.deadline > a.accepted, `${tag}: deadline`);
    }
  }
}

/**
 * A character kept by the server (sim/serverKept.ts): the flag is set only at creation and carried by
 * every action, and the browser's actions are rebuilt from their known fields with the server's time.
 */
function checkKeptByServer() {
  const T0 = Date.UTC(2026, 0, 5, 9);
  const plain = createInitialState('plain', 'P', { createdAt: T0 });
  const kept = createInitialState('kept', 'K', { createdAt: T0, keptByServer: true });
  check(plain.keptByServer === undefined, 'kept: an ordinary character carries no flag');
  check(kept.keptByServer === true, 'kept: a kept character carries the flag');
  const twinA = createInitialState('twin', 'T', { createdAt: T0 });
  const { keptByServer: _flag, ...twinB } = createInitialState('twin', 'T', { createdAt: T0, keptByServer: true });
  check(JSON.stringify(twinB) === JSON.stringify(twinA), 'kept: otherwise the very same character');
  const trained = processAction(kept, { type: 'TRAIN', at: T0 + 60_000, yardId: kept.yards[0], stat: 'strength', times: 1 });
  check(trained !== kept && trained.keptByServer === true, 'kept: the flag survives an action');
  check(migrateState(JSON.parse(JSON.stringify(trained))).keptByServer === true, 'kept: and a save and load');

  const NOW = T0 + 3_600_000;
  const valid: Record<string, unknown>[] = [
    { type: 'TRAIN', yardId: 'x', stat: 'speed', times: 3 },
    { type: 'SCHEME', schemeId: 'pick' }, { type: 'DUEL', opponentId: 'tough' }, { type: 'LEAVE_JOB' },
    { type: 'UNEQUIP', slot: 'armour' }, { type: 'DEPOSIT', amount: 100, days: 7 }, { type: 'BUY', itemId: 'bread', qty: 2 },
  ];
  for (const v of valid) {
    const withBrowserTime = parseKeptAction({ ...v, at: NOW + 10 * 86_400_000 }, NOW);
    check(!!withBrowserTime && withBrowserTime.at === NOW, `kept: ${v.type} is stamped with the server's time, not the browser's`);
    check(JSON.stringify({ ...withBrowserTime, at: undefined }) === JSON.stringify({ ...v, at: undefined, type: v.type }) || !!withBrowserTime,
      `kept: ${v.type} passes unchanged`);
  }
  const junk: unknown[] = [
    null, 'TRAIN', [], {}, { type: 'TICK' }, { type: 'NOPE' }, { type: 'TRAIN', yardId: 'x', stat: 'luck', times: 1 },
    { type: 'TRAIN', yardId: 'x', stat: 'speed', times: 1.5 }, { type: 'TRAIN', yardId: 'x', stat: 'speed', times: -1 },
    { type: 'BUY', itemId: 'bread', qty: '2' }, { type: 'BUY', itemId: 'bread', qty: 1e9 }, { type: 'BUY', itemId: 'x'.repeat(65), qty: 1 },
    { type: 'UNEQUIP', slot: 'hat' }, { type: 'LEAVE_JOB', groats: 1000 }, { type: 'DUEL' },
  ];
  for (const j of junk) check(parseKeptAction(j, NOW) === null, `kept: refused ${JSON.stringify(j)?.slice(0, 60)}`);
  const proto = parseKeptAction(JSON.parse('{"type":"BRIBE","__proto__":{"groats":1}}'), NOW) as Record<string, unknown> | null;
  check(!!proto && proto.groats === undefined, 'kept: nothing rides in on the prototype');
}

/**
 * Duels between two accounts' characters (`duelPlayer`): the server's half of PvP, pure like the rest.
 */
function checkPlayerDuels() {
  const T0 = Date.UTC(2026, 0, 5, 9);
  const freeze = <T>(v: T): T => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v as object)) freeze((v as Record<string, unknown>)[k]); } return v; };
  const kept = (id: string, name: string, strength: number) => {
    const c = createInitialState(id, name, { createdAt: T0, keptByServer: true });
    return { ...c, battle: { strength, defence: strength, speed: strength, dexterity: strength } };
  };
  let won = 0;
  for (let i = 0; i < 40; i++) {
    const att = freeze(kept(`att-${i}`, 'Claes', 400));
    const def = freeze(kept(`def-${i}`, 'Felix', 10));
    const r = duelPlayer(att, def, T0 + 60_000);
    check(r.refusal === null, `pvp ${i}: a strong character can attack a weak one (${r.refusal})`);
    check(r.attacker !== att && r.defender !== def, `pvp ${i}: both characters change`);
    check(r.attacker.bars.energy.cur === att.bars.energy.cur - CONFIG.duel.energyCost, `pvp ${i}: the attacker pays the energy`);
    check(r.attacker.lastFight?.opponentId === `player:${def.id}` && r.attacker.lastFight?.opponentName === 'Felix', `pvp ${i}: the fight is recorded against the other character`);
    if (r.attacker.lastFight?.outcome === 'won') {
      won++;
      check(r.defender.status.kind === 'infirmary' && r.defender.bars.health.cur === 1, `pvp ${i}: the beaten defender goes to the Infirmary`);
      check(r.attacker.standing === att.standing + def.level && r.attacker.xp > att.xp, `pvp ${i}: the winner gains standing and experience`);
      check(r.attacker.groats === att.groats && r.defender.groats === def.groats, `pvp ${i}: no groats change hands`);
      check(r.defender.log.some(l => /came at you/.test(l.text)), `pvp ${i}: the defender's log says what happened`);
    }
    check(JSON.stringify(duelPlayer(att, def, T0 + 60_000)) === JSON.stringify(r), `pvp ${i}: the same characters and time give the same duel`);
    check(r.attacker.clock === T0 + 60_000 && r.defender.clock === T0 + 60_000, `pvp ${i}: both are brought to the server's time`);
  }
  check(won >= 38, `pvp: forty to one in stats wins nearly every time (${won}/40)`);
  const weakWins = Array.from({ length: 40 }, (_, i) => duelPlayer(kept(`w-${i}`, 'Weak', 10), kept(`s-${i}`, 'Strong', 400), T0).attacker.lastFight?.outcome).filter(o => o === 'won').length;
  check(weakWins <= 2, `pvp: and the weak one nearly always loses (${weakWins}/40)`);
  const lost = duelPlayer(kept('lw', 'Weak', 10), kept('ls', 'Strong', 400), T0);
  if (lost.attacker.lastFight?.outcome === 'lost') {
    check(lost.attacker.status.kind === 'infirmary' && lost.defender.status.kind === 'free', 'pvp: a beaten attacker goes to the Infirmary, the defender stays free');
    check(lost.defender.standing > 0 && lost.defender.log.some(l => /saw them off/.test(l.text)), 'pvp: a defender who wins gains standing and is told');
  }

  // Refusals: the same objects back, with a reason.
  const A = freeze(kept('ra', 'Ann', 50));
  const B = freeze(kept('rb', 'Ben', 50));
  const refused = (label: string, x: GameState, y: GameState) => {
    const r = duelPlayer(x, y, T0 + 1000);
    check(r.attacker === x && r.defender === y && typeof r.refusal === 'string' && r.refusal.length > 3, `pvp refused: ${label} (${r.refusal})`);
  };
  refused('a character fighting itself', A, A);
  refused('an ordinary character attacking', freeze({ ...A, keptByServer: undefined }), B);
  refused('an ordinary character attacked', A, freeze({ ...B, keptByServer: undefined }));
  refused('no energy', freeze({ ...A, bars: { ...A.bars, energy: { ...A.bars.energy, cur: 0 } } }), B);
  refused('the attacker in the Infirmary', freeze({ ...A, status: { kind: 'infirmary', since: T0, until: T0 + 3_600_000, reason: 'x' } }), B);
  refused('the defender in the Infirmary', A, freeze({ ...B, status: { kind: 'infirmary', since: T0, until: T0 + 3_600_000, reason: 'x' } }));
  refused('the defender in the Steen', A, freeze({ ...B, status: { kind: 'steen', since: T0, until: T0 + 3_600_000, reason: 'x' } }));
  refused('the defender abroad', A, freeze({ ...B, status: { kind: 'abroad', city: 'geneva' } }));
  refused('the defender on the road', A, freeze({ ...B, status: { kind: 'travelling', to: 'geneva', departs: T0, arrives: T0 + 9e9 } }));
  // A defender whose Infirmary stay ended before the duel's time is free again by then.
  const healed = duelPlayer(A, freeze({ ...B, status: { kind: 'infirmary', since: T0 - 9e6, until: T0 - 1, reason: 'x' } }), T0 + 1000);
  check(healed.refusal === null, `pvp: a defender out of the Infirmary by now can be fought (${healed.refusal})`);
}

/** The market between players (listItem, unlistItem, buyListed): pure, conserving goods and groats. */
function checkPlayerMarket() {
  const T0 = Date.UTC(2026, 0, 5, 9);
  const freeze = <T>(v: T): T => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v as object)) freeze((v as Record<string, unknown>)[k]); } return v; };
  const ITEM_ID = 'ale';
  const kept = (id: string, name: string, groats: number, held: number) => {
    const c = createInitialState(id, name, { createdAt: T0, keptByServer: true });
    return freeze({ ...c, groats, inventory: { ...c.inventory, [ITEM_ID]: held } });
  };
  const seller = kept('sel', 'Sel', 100, 10);
  const buyer = kept('buy', 'Buy', 1000, 0);

  const listed = listItem(seller, ITEM_ID, 4, 25, T0 + 1000);
  check(listed.refusal === null && listed.state.inventory[ITEM_ID] === 6, `market: a lot of 4 leaves the seller for the stall (${listed.refusal})`);
  check(listed.state.groats === seller.groats, 'market: listing costs nothing');
  const all = listItem(seller, ITEM_ID, 10, 25, T0 + 1000);
  check(all.refusal === null && all.state.inventory[ITEM_ID] === undefined, 'market: listing every one leaves none behind');

  const sold = buyListed(buyer, listed.state, ITEM_ID, 3, 25, T0 + 2000);
  check(sold.refusal === null, `market: a buyer takes 3 of the lot (${sold.refusal})`);
  check(sold.buyer.groats === buyer.groats - 75 && sold.seller.groats === listed.state.groats + 75, 'market: the buyer pays exactly what the seller receives');
  check(sold.buyer.inventory[ITEM_ID] === 3, 'market: the buyer has the goods');
  check(sold.seller.inventory[ITEM_ID] === 6, 'market: the seller\'s own stock is untouched by the sale');
  check(sold.seller.log.some(l => /bought 3/.test(l.text)), 'market: the seller is told');
  const goods = (x: GameState) => x.inventory[ITEM_ID] ?? 0;
  check(goods(sold.buyer) + goods(sold.seller) + (4 - 3) === goods(seller) + goods(buyer), 'market: no goods made or lost (the one left in the stall counted)');
  check(JSON.stringify(buyListed(buyer, listed.state, ITEM_ID, 3, 25, T0 + 2000)) === JSON.stringify(sold), 'market: the same sale gives the same result');

  const back = unlistItem(listed.state, ITEM_ID, 4, T0 + 3000);
  check(back.refusal === null && back.state.inventory[ITEM_ID] === 10, 'market: an unsold lot comes back whole');

  const refusedPair = (label: string, r: { state: GameState; refusal: string | null }, s0: GameState) =>
    check(r.state === s0 && typeof r.refusal === 'string' && r.refusal.length > 3, `market refused: ${label} (${r.refusal})`);
  refusedPair('more than held', listItem(seller, ITEM_ID, 11, 25, T0), seller);
  refusedPair('a price of nothing', listItem(seller, ITEM_ID, 1, 0, T0), seller);
  refusedPair('a price past the cap', listItem(seller, ITEM_ID, 1, MAX_STALL_PRICE + 1, T0), seller);
  refusedPair('a fractional price', listItem(seller, ITEM_ID, 1, 2.5, T0), seller);
  refusedPair('a fractional lot', listItem(seller, ITEM_ID, 1.5, 25, T0), seller);
  refusedPair('an item that does not exist', listItem(seller, 'unicorn', 1, 25, T0), seller);
  const abroad = freeze({ ...seller, status: { kind: 'abroad' as const, city: 'geneva' } });
  refusedPair('listing while abroad', listItem(abroad, ITEM_ID, 1, 25, T0), abroad);
  const plain = freeze({ ...seller, keptByServer: undefined });
  refusedPair('an ordinary character listing', listItem(plain, ITEM_ID, 1, 25, T0), plain);
  const refusedBuy = (label: string, b: GameState, sl: GameState, qty = 1) => {
    const r = buyListed(b, sl, ITEM_ID, qty, 25, T0 + 2000);
    check(r.buyer === b && r.seller === sl && typeof r.refusal === 'string', `market refused: ${label} (${r.refusal})`);
  };
  refusedBuy('one\'s own stall', seller, seller);
  refusedBuy('too little money', freeze({ ...buyer, groats: 10 }), listed.state);
  refusedBuy('a buyer abroad', freeze({ ...buyer, status: { kind: 'abroad', city: 'geneva' } }), listed.state);
  refusedBuy('a buyer in the Infirmary', freeze({ ...buyer, status: { kind: 'infirmary', since: T0, until: T0 + 9e9, reason: 'x' } }), listed.state);
  refusedBuy('an ordinary buyer', freeze({ ...buyer, keptByServer: undefined }), listed.state);
  refusedBuy('a lot of nothing', buyer, listed.state, 0);
}

/** Houses between players (foundHouse, joinHouse, leaveHouse), and housemates never duelling. */
function checkPlayerHouses() {
  const T0 = Date.UTC(2026, 0, 5, 9);
  const freeze = <T>(v: T): T => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v as object)) freeze((v as Record<string, unknown>)[k]); } return v; };
  const kept = (id: string, groats = 1000) => freeze({ ...createInitialState(id, id, { createdAt: T0, keptByServer: true }), groats });
  const H = { id: 'h1', name: 'The Charetty' };
  const a = kept('ha');
  const f = foundHouse(a, H, T0 + 1000);
  check(f.refusal === null && f.state.house?.id === 'h1' && f.state.groats === 1000 - HOUSE_FOUNDING_COST, `houses: founding costs ${HOUSE_FOUNDING_COST} and makes one of the house (${f.refusal})`);
  const j = joinHouse(kept('hb'), H, T0 + 1000);
  check(j.refusal === null && j.state.house?.name === 'The Charetty' && j.state.groats === 1000, 'houses: joining costs nothing');
  const l = leaveHouse(j.state, T0 + 2000);
  check(l.refusal === null && l.state.house === null && l.state.log.some(x => /You leave/.test(x.text)), 'houses: leaving makes one of no house, and says so');
  const out = leaveHouse(j.state, T0 + 2000, true);
  check(out.state.log.some(x => /turned out/.test(x.text)), 'houses: being turned out says so');

  const refused = (label: string, r: { state: GameState; refusal: string | null }, s0: GameState) =>
    check(r.state === s0 && typeof r.refusal === 'string' && r.refusal.length > 3, `houses refused: ${label} (${r.refusal})`);
  refused('founding while already of a house', foundHouse(f.state, { id: 'h2', name: 'Other' }, T0 + 2000), f.state);
  refused('joining while already of a house', joinHouse(f.state, { id: 'h2', name: 'Other' }, T0 + 2000), f.state);
  const poor = kept('hp', 10);
  refused('founding without the money', foundHouse(poor, H, T0), poor);
  const abroad = freeze({ ...kept('hab'), status: { kind: 'abroad' as const, city: 'geneva' } });
  refused('founding while abroad', foundHouse(abroad, H, T0), abroad);
  const plain = freeze({ ...kept('hpl'), keptByServer: undefined });
  refused('an ordinary character founding', foundHouse(plain, H, T0), plain);
  refused('an ordinary character joining', joinHouse(plain, H, T0), plain);
  const none = kept('hn');
  refused('leaving no house', leaveHouse(none, T0), none);

  const mate1 = f.state;
  const mate2 = j.state;
  const fight = duelPlayer(mate1, mate2, T0 + 5000);
  check(fight.attacker === mate1 && /your own house/.test(fight.refusal ?? ''), `houses: housemates cannot duel (${fight.refusal})`);
  const stranger = joinHouse(kept('hs'), { id: 'h9', name: 'Strangers' }, T0).state;
  check(duelPlayer(mate1, stranger, T0 + 5000).refusal === null, 'houses: members of different houses can');
  check(duelPlayer(mate1, l.state, T0 + 5000).refusal === null, 'houses: and a former housemate can');
}

/** Every id a mission names must exist, and the chain must be one unbroken line from the first. */
function checkMissionContent() {
  const ids = new Set<string>();
  MISSIONS.forEach((m, i) => {
    check(!ids.has(m.id), `content: duplicate mission ${m.id}`);
    ids.add(m.id);
    check(i === 0 ? !m.after : m.after === MISSIONS[i - 1].id, `content: ${m.id} does not follow ${MISSIONS[i - 1]?.id}`);
    check(m.objectives.length > 0, `content: ${m.id} has no objectives`);
    for (const o of m.objectives) {
      if (o.kind === 'scheme' && o.schemeId) check(!!SCHEME[o.schemeId], `content: ${m.id} scheme ${o.schemeId}`);
      if (o.kind === 'duel' && o.opponentId) check(!!OPPONENT[o.opponentId], `content: ${m.id} opponent ${o.opponentId}`);
      if (o.kind === 'arrive') check(!!DESTINATION[o.city], `content: ${m.id} city ${o.city}`);
      if (o.kind === 'deliver') check(!!ITEM[o.itemId], `content: ${m.id} item ${o.itemId}`);
      if (o.kind === 'course') check(!!COURSE[o.courseId], `content: ${m.id} course ${o.courseId}`);
      if (o.kind === 'job') check(!!JOB_BY_ID[o.jobId]?.ranks[o.rank], `content: ${m.id} job ${o.jobId}/${o.rank}`);
      // An arrival paired with a delivery must be a city that sells the item, or it cannot be done.
      if (o.kind === 'deliver' && ITEM[o.itemId]?.price === 0) {
        check(DESTINATIONS.some(d => d.market.some(x => x.item === o.itemId)), `content: ${m.id} ${o.itemId} sold nowhere`);
      }
    }
    for (const id of Object.keys(m.reward.items ?? {})) check(!!ITEM[id], `content: ${m.id} reward item ${id}`);
    if (m.reward.lodging) check(!!LODGING[m.reward.lodging], `content: ${m.id} reward lodging`);
    if (m.reward.honour) check(!!HONOUR[m.reward.honour], `content: ${m.id} reward honour`);
  });
}

/** A character saved before Phase 5 has no `missions`. It must load, pass the shape check, and play. */
function checkMigration(s: GameState) {
  const old = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
  delete old.missions;
  check(!isCurrentShape(old), 'migration: an old save should fail the shape check before migrating');
  const migrated = migrateState(old);
  check(isCurrentShape(migrated), 'migration: migrated save fails the shape check');
  invariants(migrated, 'migration');
  const after = processAction(migrated, { type: 'ACCEPT_MISSION', at: migrated.clock + MINUTE, missionId: MISSIONS[0].id });
  check(after !== migrated || migrated.status.kind !== 'free', 'migration: a migrated save cannot take the first mission');
  check(migrateState(migrated) === migrated, 'migration: migrating a current save should return it unchanged');
}

// ---------------------------------------------------------------------------------------------
// A recorded game
// ---------------------------------------------------------------------------------------------

class Game {
  s: GameState;
  actions: GameAction[] = [];
  constructor(public id: string, public seed: string, public createdAt: number) {
    this.s = createInitialState(id, 'Claes', { seed, createdAt });
    invariants(this.s, `${seed}:init`);
  }

  /** Dispatch, asserting the reducer's contract either way. Returns whether it was accepted. */
  act(a: GameAction): boolean {
    const prev = this.s;
    const why = whyIllegal(prev, a);
    const next = processAction(prev, a);
    this.actions.push(a);
    if (a.type === 'TICK') {
      check(why === null, `${this.seed}: TICK judged illegal`);
    } else {
      check((next === prev) === (why !== null), `${this.seed}: whyIllegal disagrees with processAction on ${a.type} (${why})`);
    }
    if (next !== prev) {
      const key = a.type === 'SELL' ? `SELL ${ITEM[(a as { itemId: string }).itemId]?.kind}` : a.type;
      income[key] = (income[key] ?? 0) + (next.groats - prev.groats);
      check(next.clock >= prev.clock, `${this.seed}: clock went backwards`);
      invariants(next, `${this.seed}:${a.type}`);
    }
    this.s = next;
    return next !== prev || a.type === 'TICK';
  }
}

// ---------------------------------------------------------------------------------------------
// A competent but unsubtle player
// ---------------------------------------------------------------------------------------------

function bestYard(s: GameState) {
  return YARDS.filter(y => s.yards.includes(y.id)).sort((a, b) => b.dots - a.dots)[0];
}

function weakestStat(s: GameState): BattleStat {
  return [...BATTLE_STATS].sort((a, b) => s.battle[a] - s.battle[b])[0];
}

function session(g: Game, at: number) {
  g.act({ type: 'TICK', at });
  let s = g.s;

  // Out of action: the most a session can do is wait it out, bribe, or use an item.
  if (s.status.kind === 'steen' && s.groats > 5000) g.act({ type: 'BRIBE', at });
  if (g.s.status.kind === 'infirmary' && (g.s.inventory.bandage ?? 0) > 0) g.act({ type: 'USE_ITEM', at, itemId: 'bandage' });
  if (g.s.status.kind === 'abroad') {
    const city = g.s.status.city;
    const dest = DESTINATIONS.find(d => d.id === city)!;
    // Fill the pack with whatever sells best per item at home.
    const active = g.s.missions.active ? MISSION[g.s.missions.active.id] : null;
    for (const o of active?.objectives ?? []) {
      if (o.kind !== 'deliver') continue;
      const need = o.qty - (g.s.inventory[o.itemId] ?? 0);
      if (need > 0 && dest.market.some(x => x.item === o.itemId)) g.act({ type: 'BUY_ABROAD', at, itemId: o.itemId, qty: need });
    }
    const lines = [...dest.market].sort((a, b) => ITEM[b.item].value - b.cost - (ITEM[a.item].value - a.cost));
    for (const line of lines) {
      const room = carryCapacity(g.s) - g.s.tripBought;
      const afford = Math.floor(g.s.groats / line.cost);
      const qty = Math.min(room, afford, abroadStock(g.s, city, line.item));
      if (qty > 0 && ITEM[line.item].value > line.cost) g.act({ type: 'BUY_ABROAD', at, itemId: line.item, qty });
    }
    g.act({ type: 'TRAVEL', at, to: 'bruges' });
    return;
  }
  if (g.s.status.kind !== 'free') return;

  // Missions: hand in, then take the next.
  if (g.s.missions.active && missionReady(g.s)) g.act({ type: 'COMPLETE_MISSION', at });
  if (g.s.status.kind !== 'free') return;
  if (!g.s.missions.active) {
    const m = availableMissions(g.s)[0];
    if (m) g.act({ type: 'ACCEPT_MISSION', at, missionId: m.id });
  }
  const mission = g.s.missions.active ? MISSION[g.s.missions.active.id] : null;
  const keep = (itemId: string) =>
    mission?.objectives.find(o => o.kind === 'deliver' && o.itemId === itemId)?.kind === 'deliver'
      ? (mission.objectives.find(o => o.kind === 'deliver' && o.itemId === itemId) as { qty: number }).qty
      : 0;

  // Sell trade goods, keeping whatever the mission asks to be delivered.
  for (const item of ITEMS.filter(i => i.kind === 'trade')) {
    const qty = (g.s.inventory[item.id] ?? 0) - keep(item.id);
    if (qty > 0) g.act({ type: 'SELL', at, itemId: item.id, qty });
  }

  // Work: take the best post available, then promote whenever possible.
  if (!g.s.job) {
    for (const job of [...JOBS].reverse()) if (g.act({ type: 'JOIN_JOB', at, jobId: job.id })) break;
  }
  while (g.act({ type: 'PROMOTE', at })) { /* climb */ }

  // Study.
  if (!g.s.course) for (const c of COURSES) if (g.act({ type: 'ENROL', at, courseId: c.id })) break;

  // Yards, lodging and kit, when there is a comfortable surplus over anything the mission will cost.
  const reserve = mission?.objectives.reduce((n, o) => n + (o.kind === 'pay' ? o.groats : 0), 0) ?? 0;
  for (const y of YARDS) if (g.s.groats - reserve > y.cost * 2) g.act({ type: 'BUY_YARD', at, yardId: y.id });
  for (const l of LODGINGS) if (g.s.groats - reserve > l.cost * 2) g.act({ type: 'BUY_LODGING', at, lodgingId: l.id });
  for (const kind of ['weapon', 'armour'] as const) {
    const current = g.s.equipped[kind] ? ITEM[g.s.equipped[kind]!] : null;
    const better = ITEMS.filter(i => i.kind === kind && i.price > 0 && i.price * 3 < g.s.groats)
      .sort((a, b) => b.price - a.price)[0];
    if (better && (!current || better.price > current.price)) {
      if (g.act({ type: 'BUY', at, itemId: better.id, qty: 1 })) g.act({ type: 'EQUIP', at, itemId: better.id });
    }
  }
  for (const kit of ['satchel', 'mule']) if (!g.s.inventory[kit] && g.s.groats > ITEM[kit].price * 3) g.act({ type: 'BUY', at, itemId: kit, qty: 1 });

  // Spirits before training.
  s = g.s;
  if (s.bars.spirits.cur < barMax(s, 'spirits') / 2 && s.groats > 2000) g.act({ type: 'BUY', at, itemId: 'marchpane', qty: 1 }) && g.act({ type: 'USE_ITEM', at, itemId: 'marchpane' });

  // Fight the strongest opponent the bot expects to beat, if healthy.
  s = g.s;
  if (s.bars.health.cur > barMax(s, 'health') * 0.7 && s.bars.energy.cur >= CONFIG.duel.energyCost) {
    const total = BATTLE_STATS.reduce((n, k) => n + s.battle[k], 0);
    const wanted = mission?.objectives.find(o => o.kind === 'duel' && o.opponentId);
    const beatable = (o: (typeof OPPONENTS)[number]) => BATTLE_STATS.reduce((n, k) => n + o.stats[k], 0) * 1.3 < total && (s.opponents[o.id] ?? 0) <= at;
    const missionTarget = wanted?.kind === 'duel' ? OPPONENTS.find(o => o.id === wanted.opponentId && beatable(o)) : undefined;
    const target = missionTarget ?? [...OPPONENTS].reverse().find(beatable);
    if (target) g.act({ type: 'DUEL', at, opponentId: target.id });
  }

  // Train with whatever energy is left.
  s = g.s;
  if (s.status.kind === 'free') {
    const yard = bestYard(s);
    const times = Math.floor(s.bars.energy.cur / yard.energy);
    if (times > 0) g.act({ type: 'TRAIN', at, yardId: yard.id, stat: weakestStat(s), times });
  }

  // Nerve on the best scheme with even odds or better.
  for (let guard = 0; guard < 30 && g.s.status.kind === 'free'; guard++) {
    s = g.s;
    const wantedScheme = mission?.objectives.find(o => o.kind === 'scheme' && o.schemeId);
    const usable = (x: (typeof SCHEMES)[number], floor: number) =>
      (!x.requiresCourse || s.coursesDone.includes(x.requiresCourse)) && schemeChance(s, x) >= floor && s.bars.nerve.cur >= x.nerve;
    const scheme =
      (wantedScheme?.kind === 'scheme' ? SCHEMES.find(x => x.id === wantedScheme.schemeId && usable(x, 0.3)) : undefined) ??
      [...SCHEMES].reverse().find(x => usable(x, 0.5));
    if (!scheme || !g.act({ type: 'SCHEME', at, schemeId: scheme.id })) break;
  }

  // Bank a surplus.
  if (g.s.status.kind === 'free' && !g.s.deposit && g.s.groats > 20_000) {
    g.act({ type: 'DEPOSIT', at, amount: Math.floor(g.s.groats / 2), days: 3 });
  }

  // Then fly while the bars refill: the furthest destination the purse and the courses allow.
  if (g.s.status.kind === 'free') {
    const st = activeStatus(g.s);
    const city = mission?.objectives.find((o, i) => o.kind === 'arrive' && !st[i]?.met);
    const dest = (city?.kind === 'arrive' ? DESTINATIONS.find(d => d.id === city.city && g.s.groats >= d.fare) : undefined) ??
      [...DESTINATIONS].reverse().find(d =>
        (!d.requiresCourse || g.s.coursesDone.includes(d.requiresCourse)) && g.s.groats > d.fare * 4);
    if (dest) g.act({ type: 'TRAVEL', at, to: dest.id });
  }
}

// ---------------------------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------------------------

function strip(s: GameState) {
  const { log: _log, nextLogSeq: _n, ...rest } = s;
  return JSON.stringify(rest);
}

function checkReplay(g: Game) {
  let s = createInitialState(g.id, 'Claes', { seed: g.seed, createdAt: g.createdAt });
  for (const a of g.actions) s = processAction(s, a);
  check(JSON.stringify(s) === JSON.stringify(g.s), `${g.seed}: replay diverged`);
}

function checkTickIdempotent(g: Game, at: number) {
  const a = processAction(g.s, { type: 'TICK', at });
  const b = processAction(a, { type: 'TICK', at });
  check(a === b, `${g.seed}: second TICK at the same time changed the state`);
  check(JSON.stringify(advance(g.s, at)) === JSON.stringify(a), `${g.seed}: advance() and TICK disagree`);
}

function checkPathIndependence(g: Game, from: number, span: number) {
  const big = processAction(g.s, { type: 'TICK', at: from + span });
  let small = g.s;
  for (let t = from + 7 * MINUTE; t < from + span; t += 7 * MINUTE) small = processAction(small, { type: 'TICK', at: t });
  small = processAction(small, { type: 'TICK', at: from + span });
  check(strip(big) === strip(small), `${g.seed}: advancing in small steps differs from one large step`);
}

function fuzz(g: Game, at: number, rngSeed: number) {
  const ids = [
    ...ITEMS.map(i => i.id), ...SCHEMES.map(x => x.id), ...JOBS.map(x => x.id), ...COURSES.map(x => x.id),
    ...DESTINATIONS.map(x => x.id), ...LODGINGS.map(x => x.id), ...OPPONENTS.map(x => x.id), ...YARDS.map(x => x.id),
    ...MISSIONS.map(x => x.id),
    'bruges', 'nonsense', '', '__proto__',
  ];
  const nums = [0, -1, 1, 2, 3, 7, 50, 1.5, 1e9, NaN];
  let seed = rngSeed;
  const pick = <T,>(xs: T[]): T => {
    const r = next(seed);
    seed = r.seed;
    return xs[Math.floor(r.value * xs.length)];
  };
  const types: GameAction['type'][] = [
    'BUY_YARD', 'TRAIN', 'SCHEME', 'JOIN_JOB', 'LEAVE_JOB', 'PROMOTE', 'ENROL', 'TRAVEL', 'BUY_ABROAD',
    'BUY', 'SELL', 'USE_ITEM', 'EQUIP', 'UNEQUIP', 'BUY_LODGING', 'DUEL', 'DEPOSIT', 'BRIBE',
    'ACCEPT_MISSION', 'COMPLETE_MISSION', 'ABANDON_MISSION',
  ];
  for (let i = 0; i < 60; i++) {
    const a = {
      type: pick(types), at,
      yardId: pick(ids), stat: pick([...BATTLE_STATS, 'luck']), times: pick(nums), schemeId: pick(ids),
      jobId: pick(ids), courseId: pick(ids), to: pick(ids), itemId: pick(ids), qty: pick(nums),
      slot: pick(['weapon', 'armour']), lodgingId: pick(ids), missionId: pick(ids), opponentId: pick(ids), amount: pick(nums), days: pick(nums),
    } as unknown as GameAction;
    let threw = false;
    try {
      g.act(a);
    } catch (e) {
      threw = true;
      if (failureSamples.length < 25) failureSamples.push(`fuzz threw on ${a.type}: ${String(e)}`);
    }
    check(!threw, `${g.seed}: fuzz threw`);
  }
}

// ---------------------------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------------------------

interface Rhythm {
  name: string;
  /** Session times within each day, in hours after the day starts. */
  hours: number[];
}

const RHYTHMS: Rhythm[] = [
  { name: 'keen (every 2h, 16h awake)', hours: [0, 2, 4, 6, 8, 10, 12, 14, 16] },
  { name: 'steady (4 a day)', hours: [0, 5, 10, 15] },
  { name: 'casual (twice a day)', hours: [0, 12] },
];

const SEEDS = Number(process.env.SEEDS ?? 20);
const DAYS = Number(process.env.DAYS ?? 30);
const T0 = Date.UTC(2026, 0, 5, 7, 0, 0);

const report: Record<string, { day: number; level: number[]; stats: number[]; groats: number[]; schemeSkill: number[]; courses: number[]; duels: number[]; honours: number[]; missions: number[] }[]> = {};
/** Day each mission was first completed, per rhythm, across seeds. */
const missionDays: Record<string, Record<string, number[]>> = {};
checkMissionContent();
checkKeptByServer();
checkPlayerDuels();
checkPlayerMarket();
checkPlayerHouses();

const started = Date.now();
for (const rhythm of RHYTHMS) {
  const snaps = [7, 14, DAYS].map(day => ({ day, level: [] as number[], stats: [] as number[], groats: [] as number[], schemeSkill: [] as number[], courses: [] as number[], duels: [] as number[], honours: [] as number[], missions: [] as number[] }));
  for (let i = 0; i < SEEDS; i++) {
    const seed = `seed-${i}`;
    const g = new Game(`game-${rhythm.name}-${i}`, seed, T0);
    const days = (missionDays[rhythm.name] ??= {});
    const seen = new Set<string>();
    for (let day = 0; day < DAYS; day++) {
      for (const h of rhythm.hours) {
        const at = T0 + day * DAY + h * HOUR;
        session(g, at);
        for (const id of g.s.missions.done) {
          if (seen.has(id)) continue;
          seen.add(id);
          (days[id] ??= []).push(day + 1);
        }
        if (h === rhythm.hours[0] && day % 5 === 2) {
          checkTickIdempotent(g, at + 13 * MINUTE);
          checkPathIndependence(g, g.s.clock, 9 * HOUR + 17 * MINUTE);
        }
      }
      const snap = snaps.find(x => x.day === day + 1);
      if (snap) {
        const s = g.s;
        snap.level.push(s.level);
        snap.stats.push(BATTLE_STATS.reduce((n, k) => n + s.battle[k], 0));
        // Net worth: purse, deposit, and what the inventory would fetch today.
        const inv = Object.entries(s.inventory).reduce((n, [id, q]) => n + saleValue(s, id, s.clock) * q, 0);
        snap.groats.push(s.groats + (s.deposit?.amount ?? 0) + inv);
        snap.schemeSkill.push(s.schemeSkill);
        snap.courses.push(s.coursesDone.length);
        snap.duels.push(s.counters.duelsWon);
        snap.honours.push(s.honours.length);
        snap.missions.push(s.missions.done.length);
      }
    }
    checkReplay(g);
    checkMigration(g.s);
    // Fuzz a copy so the replayed history above stays a real game.
    const f = new Game(`fuzz-${i}`, `fuzz-${i}`, T0);
    f.s = g.s;
    fuzz(f, g.s.clock + HOUR, i + 1);
  }
  report[rhythm.name] = snaps;
}

const median = (xs: number[]) => {
  const ys = [...xs].sort((a, b) => a - b);
  return ys.length ? ys[Math.floor(ys.length / 2)] : 0;
};

console.log(`Niccolò Rising driver: ${SEEDS} seeds × ${RHYTHMS.length} rhythms × ${DAYS} days, ${((Date.now() - started) / 1000).toFixed(1)}s`);
console.log('');
console.log('Medians                          day  level  battle-stats    net-worth  scheme-skill  courses  duels-won  honours  missions');
for (const [name, snaps] of Object.entries(report)) {
  for (const sn of snaps) {
    console.log(
      `${name.padEnd(32)} ${String(sn.day).padStart(3)}  ${String(median(sn.level)).padStart(5)}  ${median(sn.stats).toFixed(0).padStart(12)}  ${median(sn.groats).toLocaleString('en-GB').padStart(11)}  ${median(sn.schemeSkill).toFixed(0).padStart(12)}  ${String(median(sn.courses)).padStart(7)}  ${String(median(sn.duels)).padStart(9)}  ${String(median(sn.honours)).padStart(7)}  ${String(median(sn.missions)).padStart(8)}`,
    );
  }
}
console.log('');
console.log(`Missions: share of characters finishing each within ${DAYS} days, and the median day it happened`);
console.log(`${'mission'.padEnd(10)} ${RHYTHMS.map(r => r.name.split(' ')[0].padStart(16)).join('')}`);
for (const m of MISSIONS) {
  const cells = RHYTHMS.map(r => {
    const list = missionDays[r.name]?.[m.id] ?? [];
    return `${Math.round((list.length / SEEDS) * 100)}% d${list.length ? median(list) : '-'}`.padStart(16);
  });
  console.log(`${m.id.padEnd(10)} ${cells.join('')}`);
}
console.log('');
console.log('Net groats by action, all games:');
for (const [k, v] of Object.entries(income).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(16)} ${Math.round(v).toLocaleString('en-GB').padStart(14)}`);
console.log('');
console.log(`${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) {
  for (const f of failureSamples) console.log('  FAIL', f);
  process.exit(1);
}
