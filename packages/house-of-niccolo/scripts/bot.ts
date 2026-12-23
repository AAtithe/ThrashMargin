/**
 * A scripted player for the harness. Not clever, but it plays every system the way a person would
 * through the reducer: trade routes, buildings, companies and condotte, agents, loans and credit,
 * and each chapter's objectives. It only ever acts through processAction.
 */
import { processAction, purse, refusal, unitCost, canRecruit, buildCost } from '../src/sim/actions';
import { planRoute } from '../src/sim/ai';
import { CITY, TROOP, UNIT, yearOf } from '../src/sim/content';
import { cityOpen, findPath } from '../src/sim/map';
import type { BuildingKind, GameAction, GameState, GoodId, TroopKind, Unit } from '../src/sim/types';
import { building, cargoTotal, creditLimit, netWorth, strength, warehouse } from '../src/sim/world';

export interface BotLog {
  tried: number;
  accepted: number;
  /** Online tests: every order taken, in order, so a person's orders can be sent as lockstep orders. */
  orders?: GameAction[];
}

function act(s: GameState, a: GameAction, log: BotLog): GameState {
  log.tried++;
  const next = processAction(s, a);
  if (next !== s) {
    log.accepted++;
    log.orders?.push(a);
  }
  return next;
}

const traders = (s: GameState) => s.units.filter(u => u.owner === 'player' && (u.kind === 'mule' || u.kind === 'cog' || u.kind === 'galley'));
const mine = (s: GameState, kind: Unit['kind']) => s.units.filter(u => u.owner === 'player' && u.kind === kind);

function tryBuild(s: GameState, city: string, kind: BuildingKind, log: BotLog, reserve = 400): GameState {
  if (!cityOpen(s, 'player', city)) return s;
  if (kind !== 'agency' && !building(s, 'player', city, 'agency')) s = tryBuild(s, city, 'agency', log, reserve);
  if (building(s, 'player', city, kind)) return s;
  const cost = buildCost(s, city, kind);
  if (cost === null || s.houses.player.cash < cost + reserve) return s;
  return act(s, { type: 'BUILD', city, kind }, log);
}

/** Buy inputs into a workshop's warehouse and sell what it made. */
function feed(s: GameState, city: string, inputs: [GoodId, number][], output: GoodId, log: BotLog): GameState {
  const w = warehouse(s, 'player', city);
  if (!w) return s;
  const out = w.goods[output] ?? 0;
  if (out > 0) s = act(s, { type: 'SELL', unitId: null, city, good: output, qty: out }, log);
  for (const [g, n] of inputs) {
    const have = warehouse(s, 'player', city)?.goods[g] ?? 0;
    if (have < n && s.houses.player.cash > 1500) s = act(s, { type: 'BUY', unitId: null, city, good: g, qty: n - have }, log);
  }
  return s;
}

export function botTurn(s: GameState, log: BotLog): GameState {
  if (s.status !== 'active') return s;
  if (s.chapter.pendingCard !== null) s = act(s, { type: 'READ_CHAPTER' }, log);
  const h = () => s.houses.player;
  const year = yearOf(s.day);
  const ch = s.chapter.index;

  // Keep the debt down when there is cash to spare.
  if (h().debt > 0 && h().cash > 2500) s = act(s, { type: 'REPAY', amount: Math.floor(Math.min(h().debt, h().cash - 1500)) }, log);

  // The first train carries the dyeworks' cloth to Cologne and brings back wine.
  const clothTrain = traders(s).find(u => u.kind === 'mule');
  if (clothTrain && !clothTrain.route) {
    const route = { next: 0, stops: [
      { city: 'bruges', buy: [], sell: [{ good: 'wine' as GoodId, minPrice: 0 }], load: ['cloth' as GoodId], unload: [] },
      { city: 'cologne', buy: [{ good: 'wine' as GoodId, qty: 10, maxPrice: 16 }], sell: [{ good: 'cloth' as GoodId, minPrice: 0 }], load: [], unload: [] },
    ] };
    s = act(s, { type: 'SET_ROUTE', unitId: clothTrain.id, route }, log);
  }
  // Trade: every other idle ship and train gets the best route it can find among open cities.
  for (const u of traders(s)) {
    if (u.id === clothTrain?.id) continue;
    if (u.route || !u.at || u.to || u.path.length) continue;
    const scratch = structuredClone(s);
    const su = scratch.units.find(x => x.id === u.id)!;
    if (planRoute(scratch, su, c => cityOpen(s, 'player', c)) && su.route) {
      if (!refusal(s, { type: 'SET_ROUTE', unitId: u.id, route: su.route })) s = act(s, { type: 'SET_ROUTE', unitId: u.id, route: su.route }, log);
    }
  }
  // Refresh one route a turn so they follow the prices.
  const t = traders(s).filter(u => u.route && !u.route.stops.some(st => st.city === 'trebizond'));
  if (t.length > 1 && s.day % 60 < 10 && t[s.day % t.length].id !== clothTrain?.id) s = act(s, { type: 'SET_ROUTE', unitId: t[s.day % t.length].id, route: null }, log);

  // Grow the fleet: round ships out of Bruges once the house can afford them.
  const want = 1 + Math.floor((year - 1460) * 1.4);
  if (traders(s).length < want) {
    const kind: Unit['kind'] = h().cash > 6000 ? 'cog' : 'mule';
    const city = 'bruges';
    if (h().cash > unitCost(s, city, kind) + 1200) s = act(s, { type: 'BUY_UNIT', city, kind: kind as 'cog' }, log);
  }
  for (const u of traders(s)) if (u.kind === 'mule' && !u.guards && h().cash > 4000) s = act(s, { type: 'GUARDS', unitId: u.id, on: true }, log);

  // The company: keep it under contract, and big enough for the offers.
  let company: Unit | undefined = mine(s, "company")[0];
  if (!company && h().cash > 2500) {
    const city = 'bruges';
    s = act(s, { type: 'RECRUIT', city, troop: 'crossbow', qty: 20 }, log);
    company = mine(s, 'company')[0];
  }
  if (company && company.at && company.task.kind !== 'contract') {
    // The seventh chapter asks for a company of 400: raise it then, not on the slow yearly ramp.
    const target = ch >= 6 ? 460 : Math.min(340, 60 + (year - 1460) * 18);
    let guard = 0;
    while (company && strength(company) < target && h().cash > 2500 && guard++ < 5) {
      const city = company.at!;
      const kinds: TroopKind[] = (['lance', 'handgun', 'crossbow'] as TroopKind[]).filter(k => canRecruit(s, city, k));
      if (!kinds.length) break;
      // Enough men to close the gap in one go where the purse allows, not eight at a time.
      const need = Math.ceil((target - strength(company)) / (TROOP[kinds[0]].power * (1 + 0.5 * company.veterancy)));
      const qty = Math.max(1, Math.min(need, 40, Math.floor((h().cash - 2000) / TROOP[kinds[0]].cost)));
      s = act(s, { type: 'RECRUIT', city, troop: kinds[0], qty, unitId: company.id }, log);
      company = mine(s, 'company').find(u => u.id === company!.id);
    }
    // Short of the seventh chapter's 400 where no lances are for hire: march to Bruges or Milan to
    // raise them before signing anything else.
    const short = !!company && ch === 6 && strength(company) < 400 && !canRecruit(s, company.at!, 'lance');
    if (company && short && h().cash > 8000) {
      const to = ['milan', 'bruges'].find(c => !company!.path.includes(c) && findPath(s, 'player', 'company', company!.at!, c));
      if (to && company.path[company.path.length - 1] !== 'milan' && company.path[company.path.length - 1] !== 'bruges') s = act(s, { type: 'MOVE', unitId: company.id, to }, log);
    } else if (company) {
      const cyprus = ch === 2;
      const offers = s.contracts
        .filter(c => c.status === 'open')
        .sort((a, b) => (cyprus ? Number(b.city === 'famagusta' || b.city === 'kouklia') - Number(a.city === 'famagusta' || a.city === 'kouklia') : 0) || b.pay - a.pay);
      for (const c of offers) {
        if (!refusal(s, { type: 'TAKE_CONTRACT', contractId: c.id, unitId: company.id })) {
          s = act(s, { type: 'TAKE_CONTRACT', contractId: c.id, unitId: company.id }, log);
          break;
        }
      }
      company = mine(s, 'company').find(u => u.id === company!.id);
      if (company && company.task.kind === 'none' && company.at && ch >= 5) s = act(s, { type: 'PATROL', unitId: company.id, on: true }, log);
    }
  }

  // Chapter work.
  if (ch >= 0) {
    const dye = building(s, 'player', 'bruges', 'workshop');
    if (dye && dye.level < 2 && h().cash > 3500) s = act(s, { type: 'BUILD', city: 'bruges', kind: 'workshop' }, log);
    s = feed(s, 'bruges', [['wool', 20], ['alum', 10], ['dyes', 10]], 'none' as GoodId, log);
  }
  if (ch >= 1) {
    s = tryBuild(s, 'florence', 'agency', log);
    if (!s.houses.player.stats.visited.includes('trebizond')) {
      const ship = traders(s).find(u => u.kind === 'cog' && u.at) ?? traders(s).find(u => u.at);
      if (ship && !(ship.path.length && ship.path[ship.path.length - 1] === 'trebizond')) s = act(s, { type: 'MOVE', unitId: ship.id, to: 'trebizond' }, log);
    }
    // Silk for Italy: one round ship on the Trebizond-Venice run.
    const silkShip = traders(s).find(u => u.kind === 'cog' && u.route?.stops.some(st => st.city === 'trebizond'));
    if (!silkShip && s.houses.player.stats.visited.includes('trebizond')) {
      const ship = traders(s).find(u => u.kind === 'cog' && u.at);
      if (ship) {
        const route = { next: 0, stops: [
          { city: 'trebizond', buy: [{ good: 'silk' as GoodId, qty: 90, maxPrice: 0 }], sell: [{ good: 'cloth' as GoodId, minPrice: 0 }], load: [], unload: [] },
          { city: 'venice', buy: [{ good: 'cloth' as GoodId, qty: 40, maxPrice: 0 }], sell: [{ good: 'silk' as GoodId, minPrice: 0 }], load: [], unload: [] },
        ] };
        s = act(s, { type: 'SET_ROUTE', unitId: ship.id, route }, log);
      }
    }
  }
  if (ch >= 2) {
    s = tryBuild(s, 'kouklia', 'workshop', log, 600);
    const w = warehouse(s, 'player', 'kouklia');
    if (w && (w.goods.sugar ?? 0) > 0) s = act(s, { type: 'SELL', unitId: null, city: 'kouklia', good: 'sugar', qty: w.goods.sugar! }, log);
  }
  if (ch >= 3) {
    s = tryBuild(s, 'gambia', 'agency', log);
    const w = warehouse(s, 'player', 'gambia');
    if (w && h().cash > 3000) {
      s = act(s, { type: 'BUY', unitId: null, city: 'gambia', good: 'gold', qty: 10 }, log);
      const w2 = warehouse(s, 'player', 'gambia');
      if (w2?.goods.gold) s = act(s, { type: 'SELL', unitId: null, city: 'gambia', good: 'gold', qty: w2.goods.gold }, log);
    }
    // The first bank in Bruges, or wherever a prince will license one when Burgundy will not.
    for (const c of ['bruges', 'antwerp', 'london', 'cologne', 'paris', 'florence', 'venice']) {
      if (s.buildings.some(b => b.owner === 'player' && b.kind === 'bank')) break;
      s = tryBuild(s, c, 'bank', log, 1000);
    }
    if (!s.houses.player.stats.visited.includes('timbuktu')) s = sendAgent(s, 'timbuktu', log);
  }
  if (ch >= 4) {
    s = tryBuild(s, 'edinburgh', 'agency', log);
    s = tryBuild(s, 'alexandria', 'agency', log);
    for (const a of mine(s, 'agent')) {
      if (ch === 5 && a.at === 'bruges') continue;
      if (a.at && a.task.kind === 'none' && !a.path.length) s = act(s, { type: 'MISSION', unitId: a.id, mission: 'court', target: '' }, log);
    }
    if (mine(s, 'agent').length < 2 && h().cash > 1000) s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
    const firstBank = s.buildings.find(b => b.owner === 'player' && b.kind === 'bank');
    if (firstBank && !s.loans.length && h().cash > 4000) s = act(s, { type: 'LEND', city: firstBank.city, amount: 2000 }, log);
    // Standing short of what the chapters ask: a loan of 2,000 from every bank with none out.
    if (h().standing < 60) {
      for (const b of s.buildings.filter(x => x.owner === 'player' && x.kind === 'bank')) {
        if (h().cash < 6000 || s.loans.some(l => l.city === b.city)) continue;
        if (!refusal(s, { type: 'LEND', city: b.city, amount: 2000 })) s = act(s, { type: 'LEND', city: b.city, amount: 2000 }, log);
      }
    }
  }
  if (ch >= 5) {
    s = tryBuild(s, 'thule', 'workshop', log, 600);
    s = feed(s, 'thule', [['salt', 10]], 'stockfish', log);
    // Sabotage: an agent to St Pol's agency in Bruges.
    const agent = mine(s, 'agent').find(a => a.at === 'bruges' && (a.task.kind === 'none'));
    if (agent && s.houses.player.stats.sabotaged < 2) {
      const target = (['stpol', 'doria', 'vatachino'] as const).find(t => !refusal(s, { type: 'MISSION', unitId: agent.id, mission: 'sabotage', target: t }));
      if (target) s = act(s, { type: 'MISSION', unitId: agent.id, mission: 'sabotage', target }, log);
    }
    if (ch === 5 && !mine(s, 'agent').some(a => a.at === 'bruges' || a.path.includes('bruges'))) {
      if (h().cash > 1000) s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
    }
  }
  if (ch >= 6) {
    s = tryBuild(s, 'venice', 'workshop', log, 1500);
    s = tryBuild(s, 'milan', 'workshop', log, 1500);
    s = feed(s, 'venice', [], 'glass', log);
    s = feed(s, 'milan', [], 'arms', log);
  }
  if (ch >= 7 || (ch >= 4 && h().cash > 20000)) {
    for (const c of ['bruges', 'florence', 'venice', 'genoa', 'london', 'milan', 'lisbon']) s = tryBuild(s, c, 'bank', log, 3000);
  }
  // Courting for standing late on.
  if (ch >= 6) for (const a of mine(s, 'agent')) if (a.at && a.task.kind === 'none') s = act(s, { type: 'MISSION', unitId: a.id, mission: 'court', target: '' }, log);

  // Never sit far over the credit line.
  if (h().debt > creditLimit(s) * 0.9) {
    for (const u of traders(s).slice(1)) {
      if (cargoTotal(u.cargo) === 0 && h().debt > creditLimit(s) * 0.9) s = act(s, { type: 'DISBAND', unitId: u.id }, log);
    }
  }
  void netWorth; void purse; void UNIT; void CITY;
  return s;
}

function sendAgent(s: GameState, to: string, log: BotLog): GameState {
  let agent = s.units.find(u => u.owner === 'player' && u.kind === 'agent');
  if (!agent && s.houses.player.cash > 800) {
    s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
    agent = s.units.find(u => u.owner === 'player' && u.kind === 'agent');
  }
  if (agent && agent.at && agent.at !== to && findPath(s, 'player', 'agent', agent.at, to)) {
    s = act(s, { type: 'MOVE', unitId: agent.id, to }, log);
  }
  return s;
}
