/**
 * The captain: a scripted player who builds a house of arms. Astorre's company grows from the first
 * winter; barracks in Bruges and Milan drill veterans; more companies are raised as the house grows,
 * and every one of them is kept under the best-paying condotta it can reach, or patrolling the
 * house's roads and drilling when there is none. Armouries make arms that a mule train sells where
 * princes are buying. Trade is secondary: the starting train and a slowly growing fleet.
 *
 * It acts only through processAction and has botTurn's shape, (state, log) => state. The chapter
 * work every plan shares (Trebizond, silk, sugar, gold, furs) comes from the kit in bot-banker.ts.
 */
import { refusal } from '../src/sim/actions';
import { CITY, UNIT } from '../src/sim/content';
import { cityOpen, findPath } from '../src/sim/map';
import type { Contract, GameState, Unit } from '../src/sim/types';
import { building, creditLimit, strength } from '../src/sim/world';
import {
  act, atWar, cargoTotal, ch, chapterDays, chapterKit, claimed, cyprus, mine, memo, onRoute, raise, recruit, rivalTargetAt,
  sabotageCity, sendTo, setRoute, spendable, stop, takeBest, traders, tryBuild, unit, upgrade, yearOf, planIdle, refreshRoutes,
  sellStore, type BotLog,
} from './bot-banker';

interface CaptainMemo {
  armsTrain?: string;
  armsTo?: string;
}
const captainMemo = new WeakMap<BotLog, CaptainMemo>();

/** Where arms sell best among open cities a mule can reach from Milan in a month. */
function armsMarket(s: GameState): string | undefined {
  let best: string | undefined;
  let bestP = 0;
  for (const id of Object.keys(s.cities)) {
    const e = s.cities[id].market.arms;
    if (!e || id === 'milan' || !cityOpen(s, 'player', id)) continue;
    const p = findPath(s, 'player', 'mule', 'milan', id);
    if (!p || p.days > 30) continue;
    const price = e.base * e.mod;
    if (price > bestP) { bestP = price; best = id; }
  }
  return best;
}

/** A contract another house holds against this one's side, in the same city: a battle to be had. */
function battleOffer(s: GameState, c: Contract): boolean {
  return !!c.warId && s.contracts.some(x => x.status === 'taken' && x.holder !== 'player' && x.warId === c.warId && x.employer !== c.employer && x.city === c.city);
}

export function captainTurn(s: GameState, log: BotLog): GameState {
  if (s.status !== 'active') return s;
  if (s.chapter.pendingCard !== null) s = act(s, { type: 'READ_CHAPTER' }, log);
  let cm = captainMemo.get(log);
  if (!cm) { cm = {}; captainMemo.set(log, cm); }
  const h = () => s.houses.player;
  const year = yearOf(s.day);
  const c = ch(s);
  const m = memo(log);
  const budget = (cost: number) => spendable(s, 0.5) - 300 >= cost;
  const cashBudget = (cost: number) => h().cash - 300 >= cost;

  s = chapterKit(s, log, budget);
  const skip = claimed(m);
  if (cm.armsTrain) skip.add(cm.armsTrain);

  // Trade, kept modest.
  s = planIdle(s, log, skip);
  s = refreshRoutes(s, log, skip);
  const fleetWant = 1 + Math.floor((year - 1460) * 0.5);
  if (traders(s).length < fleetWant && budget(UNIT.cog.cost + 3000)) s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'cog' }, log);

  // Barracks: Bruges once the dyeworks is enlarged, Milan from the second chapter; level two in
  // Bruges for guns and better drill once the house can afford it.
  const dye = building(s, 'player', 'bruges', 'workshop');
  if (dye && dye.level >= 2) s = tryBuild(s, 'bruges', 'barracks', log, cost => budget(cost + 600));
  if (c >= 1) s = tryBuild(s, 'milan', 'barracks', log, cost => budget(cost + 1500));
  if (c >= 3) s = upgrade(s, 'bruges', 'barracks', log, cost => (building(s, 'player', 'bruges', 'barracks')?.level ?? 3) < 2 && budget(cost + 4000));

  // Armouries: Milan's from the second chapter, Cologne's from the fourth; a train sells the arms.
  if (c >= 1) s = tryBuild(s, 'milan', 'workshop', log, cost => budget(cost + 1500));
  if (c >= 3) s = tryBuild(s, 'cologne', 'workshop', log, cost => budget(cost + 3000));
  if (building(s, 'player', 'milan', 'workshop')) {
    let train = unit(s, cm.armsTrain);
    if (!train && budget(UNIT.mule.cost + 400) && !refusal(s, { type: 'BUY_UNIT', city: 'milan', kind: 'mule' })) {
      const before = new Set(s.units.map(u => u.id));
      s = act(s, { type: 'BUY_UNIT', city: 'milan', kind: 'mule' }, log);
      train = s.units.find(u => !before.has(u.id));
      cm.armsTrain = train?.id;
    }
    const to = s.day % 180 < 10 || !cm.armsTo ? armsMarket(s) : cm.armsTo;
    if (train && to && !onRoute(train, ['milan', to])) {
      s = setRoute(s, train, [stop('milan', { load: ['arms'] }), stop(to, { sell: [{ good: 'arms', minPrice: 0 }] })], log);
      cm.armsTo = to;
    }
  }
  // Cologne's arms go at Cologne.
  s = sellStore(s, 'cologne', 'arms', log);

  // The companies.
  s = captainCompanies(s, log, budget, year, c);

  // Agents: from the fifth chapter two at court (the chapter wants four missions); in the sixth,
  // if no rival has been routed after a year, two sabotages.
  if (c >= 4 && mine(s, 'agent').filter(a => a.id !== m.scout).length < 2 && cashBudget(UNIT.agent.cost + 400)) {
    s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }, log);
  }
  const sabotage = c === 5 && h().stats.battlesWon === 0 && h().stats.sabotaged < 2 && chapterDays(s) > 365;
  for (const a of mine(s, 'agent')) {
    if (a.id === m.scout || !a.at || a.path.length || a.task.kind !== 'none') continue;
    if (sabotage) {
      const city = sabotageCity(s);
      if (city && a.at !== city) { s = sendTo(s, a, city, log); continue; }
      const t = city ? rivalTargetAt(s, city) : undefined;
      if (t) {
        const mission = s.houses[t].watchedUntil > s.day ? 'sabotage' : 'spy';
        if (!refusal(s, { type: 'MISSION', unitId: a.id, mission, target: t })) { s = act(s, { type: 'MISSION', unitId: a.id, mission, target: t }, log); continue; }
      }
    }
    if (h().cash > 600) s = act(s, { type: 'MISSION', unitId: a.id, mission: 'court', target: '' }, log);
  }

  // Banking only as the chapters ask: one bank in the fourth, a loan for the fifth, five in the eighth.
  if (c >= 3) s = tryBuild(s, 'milan', 'bank', log, budget);
  if (c >= 3) {
    const b = s.buildings.find(x => x.owner === 'player' && x.kind === 'bank' && x.disabledUntil <= s.day && !atWar(s, s.cities[x.city].power));
    if (b && !s.loans.length && h().stats.loansRepaid === 0 && h().cash > 2500) s = act(s, { type: 'LEND', city: b.city, amount: 2000 }, log);
  }
  if (c >= 7) for (const x of ['milan', 'bruges', 'venice', 'florence', 'genoa', 'london', 'paris']) s = tryBuild(s, x, 'bank', log, budget);

  // Never sit over the credit line.
  if (h().debt > creditLimit(s) * 0.92) {
    for (const u of traders(s)) {
      if (skip.has(u.id) || cargoTotal(u.cargo) > 0 || traders(s).length <= 2) continue;
      if (h().debt <= creditLimit(s) * 0.92) break;
      s = act(s, { type: 'DISBAND', unitId: u.id }, log);
    }
  }
  if (h().debt > 0 && h().cash > 2500) s = act(s, { type: 'REPAY', amount: Math.floor(Math.min(h().debt, h().cash - 1500)) }, log);
  return s;
}

function captainCompanies(s: GameState, log: BotLog, budget: (cost: number) => boolean, year: number, c: number): GameState {
  const want = c < 1 ? 1 : c < 4 ? 2 : 3;
  // The flagship grows toward 400 by the seventh chapter; the others stay lighter and quicker.
  const flagTarget = c >= 6 ? 460 : Math.min(380, 80 + (year - 1460) * 28);
  const otherTarget = Math.min(260, 70 + (year - 1460) * 14);
  const barracks = s.buildings.filter(b => b.owner === 'player' && b.kind === 'barracks').map(b => b.city);
  const companies = mine(s, 'company');
  if (companies.length < want) {
    const city = barracks.find(x => cityOpen(s, 'player', x)) ?? 'bruges';
    if (budget(2500)) ({ s } = raise(s, city, companies.length ? otherTarget : flagTarget, log, budget));
  }
  const cyprusDone = s.contracts.some(x => x.holder === 'player' && x.status === 'done' && cyprus(x));
  const routNeeded = c === 5 && s.houses.player.stats.battlesWon === 0 && s.houses.player.stats.sabotaged < 2;
  mine(s, 'company').forEach((u0, i) => {
    let u: Unit | undefined = unit(s, u0.id);
    if (!u || u.task.kind === 'contract' || !u.at || u.path.length) return;
    const target = i === 0 ? flagTarget : otherTarget;
    if (strength(u) < target) s = recruit(s, u, target, log, budget);
    u = unit(s, u.id);
    if (!u) return;
    const prefer = c === 2 && !cyprusDone ? cyprus : routNeeded ? (x: Contract) => battleOffer(s, x) : undefined;
    // Any contract that clears its keep is worth taking; under a chapter's need, any at all.
    const before = s;
    s = takeBest(s, u, log, prefer && s.contracts.some(x => x.status === 'open' && prefer(x)) ? -Infinity : 0.5, prefer);
    if (s !== before) return;
    // No work: back to the nearest barracks to recruit and drill, and patrol the roads there.
    u = unit(s, u.id)!;
    const home = barracks
      .map(x => ({ x, p: findPath(s, 'player', 'company', u!.at!, x) }))
      .filter(r => r.p)
      .sort((a, b) => a.p!.days - b.p!.days)[0]?.x;
    if (home && u.at !== home && u.task.kind !== 'patrol') { s = sendTo(s, u, home, log); return; }
    if (u.task.kind !== 'patrol' && CITY[u.at!]) s = act(s, { type: 'PATROL', unitId: u.id, on: true }, log);
  });
  return s;
}

export function captainBot(s: GameState, log: BotLog): GameState {
  return captainTurn(s, log);
}

void onRoute;
