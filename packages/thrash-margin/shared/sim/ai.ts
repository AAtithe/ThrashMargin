/**
 * The AI. It plays through exactly the same `step` handlers a human does: it pays for every
 * recruit, building, upgrade and technology from its own treasury, feeds its own troops, and
 * spends its own action points. Difficulty changes its income and action budget (content.ts),
 * and how boldly it attacks, never what it is allowed to do.
 *
 * The prototype's AI instead conjured troops from gold production every turn, paid nothing for
 * buildings, ignored food, and attacked as often as it liked, so its strength had nothing to do
 * with the economy the player was being asked to manage.
 *
 * The planner is a priority list rather than a search: feed the army, shore up a threatened
 * border, take a good fight, stage troops for the next fight, grow the economy, and push spare
 * troops toward the front. Each pass applies the first legal candidate and looks again.
 */
import { step } from './actions';
import { BUILDINGS, CEASEFIRE_COST, DIFFICULTY, SPY_SABOTAGE_COST } from './content';
import { WONDERS, WONDER_BY_ID, WONDER_FX_PREFIX } from './wonders';
import { TRADE_LOT, TRADE_PRICES } from './content';
import { closedBy, effectsOf, fxOf, researchProgress, techCostFor, type FxList, techReady, techsFor, techTreeOf, victoryPath, type TechDef } from './tech';
import {
  atPeace, attackStrength, defenceOf, foodOf, fortificationOf, frontDistance, friendlyPath, goldOf, incomeOf,
  matOf, neighboursOf, recruitCostOf, resolveCombat, scoreOf, slotsOf, troopCapOf, troopsToWin,
} from './rules';
import { upgradeCost, annexCost, tradeLotsOf } from './actions';
import type { BuildingType, FactionId, GameAction, GameState, Territory } from './types';
import { NEUTRAL } from './types';

const HORIZON = 10;

interface Ctx {
  s: GameState;
  f: FactionId;
  owned: Territory[];
  front: Map<number, number>;
  /** Gold and materials held back for a wonder being saved for (wonderPlan). Routine spending leaves it alone. */
  reserve: { gold: number; mat: number };
}

function context(s: GameState): Ctx {
  const f = s.activeFaction;
  return { s, f, owned: s.nodes.filter(n => n.owner === f), front: frontDistance(s, f), reserve: { gold: 0, mat: 0 } };
}

const hostile = (c: Ctx, t: Territory) => t.owner !== c.f && !atPeace(c.s, c.f, t.owner);

/** Strongest single attack a rival could launch on `t` next turn. Neutrals never attack. */
function danger(c: Ctx, t: Territory): number {
  let worst = 0;
  for (const m of neighboursOf(c.s, t.id)) {
    const h = c.s.nodes[m];
    if (h.owner === NEUTRAL || h.owner === c.f || atPeace(c.s, c.f, h.owner) || h.troops < 2) continue;
    worst = Math.max(worst, attackStrength(c.s, h.owner, h.troops - 1));
  }
  return worst;
}

function worth(t: Territory, research: FxList = fxOf(null)): number {
  return goldOf(t, research) + foodOf(t, research) * 0.8 + matOf(t, research) * 0.8 + t.buildings.length * 1.5 + (t.stronghold ? 2 : 0);
}

/** Gold this faction may spend on routine things: the treasury less any wonder savings. */
const spendable = (c: Ctx) => Math.max(0, c.s.factions[c.f].resources.gold - c.reserve.gold);
const spendableMat = (c: Ctx) => Math.max(0, c.s.factions[c.f].resources.mat - c.reserve.mat);

/**
 * How many more troops the treasury and the granary can carry right now. Never held back for a
 * wonder: savings come out of buildings, upgrades and research, not the army. Holding back troop
 * money too left savers out-armed and their wonders captured (see the build log).
 */
function affordableTroops(c: Ctx): number {
  const f = c.s.factions[c.f];
  const byGold = Math.floor(f.resources.gold / recruitCostOf(c.s, c.f));
  const inc = incomeOf(c.s, c.f);
  const upkeep = c.s.config.upkeep;
  if (upkeep <= 0) return byGold;
  const byFood = Math.floor((inc.foodNet + f.resources.food / 6) / upkeep);
  return Math.max(0, Math.min(byGold, byFood));
}

function tryAct(s: GameState, a: GameAction): GameState | null {
  const next = step(s, a);
  return next === s ? null : next;
}

// ---------------------------------------------------------------------------
// Attacks
// ---------------------------------------------------------------------------

interface Column { from: Territory; avail: number }
interface Plan { to: Territory; columns: Array<{ fromId: number; troops: number }>; score: number; need: number; sources: Column[] }

/** The difficulty profile the faction plays to. Humans stood in for by the harness play to Normal. */
function profile(c: Ctx) {
  return c.s.factions[c.f].human ? DIFFICULTY.normal : DIFFICULTY[c.s.config.diff];
}

/** Splits `total` troops across columns, biggest first. */
function allocate(sources: Column[], total: number): Array<{ fromId: number; troops: number }> {
  const out: Array<{ fromId: number; troops: number }> = [];
  let left = total;
  for (const c of sources) {
    if (left <= 0) break;
    const n = Math.min(c.avail, left);
    if (n >= 1) { out.push({ fromId: c.from.id, troops: n }); left -= n; }
  }
  return out;
}

/**
 * Every fight worth considering: for each hostile territory, the bordering territories that could
 * contribute, the troops needed, and a score in rough gold terms (what the territory earns over
 * the next few turns, plus capitals and finishing blows, minus the troops it costs).
 */
function attackPlans(c: Ctx): Plan[] {
  const d = profile(c);
  const research = fxOf(c.s.factions[c.f]);
  const counts = new Map<number, number>();
  for (const n of c.s.nodes) counts.set(n.owner, (counts.get(n.owner) ?? 0) + 1);
  const plans: Plan[] = [];
  const targets = new Set<number>();
  for (const t of c.owned) for (const m of neighboursOf(c.s, t.id)) if (hostile(c, c.s.nodes[m])) targets.add(m);
  for (const id of [...targets].sort((a, b) => a - b)) {
    const to = c.s.nodes[id];
    const sources: Column[] = neighboursOf(c.s, id)
      .map(m => c.s.nodes[m])
      .filter(n => n.owner === c.f && n.troops >= 2)
      .map(from => ({ from, avail: from.troops - (from.capital ? Math.max(2, Math.ceil(danger(c, from) * 0.4)) : 1) }))
      .filter(x => x.avail >= 1)
      .sort((a, b) => b.avail - a.avail || a.from.id - b.from.id);
    const total = sources.reduce((sum, x) => sum + x.avail, 0);
    const need = troopsToWin(c.s, c.f, to, 9999, Math.max(1, d.minRatio))!;
    const better = troopsToWin(c.s, c.f, to, 9999, 1.8)!;
    const send = better <= total ? better : need;
    let value = worth(to, research) * HORIZON;
    if (to.capital) value += 60;
    if (to.owner !== NEUTRAL && counts.get(to.owner) === 1) value += 80;
    if (to.owner !== NEUTRAL) value += c.s.factions[to.owner]?.human ? 12 * d.humanFocus : 6;
    const r = resolveCombat(c.s, c.f, Math.max(send, 1), to);
    const loss = r.attackerLoss * recruitCostOf(c.s, c.f) * 1.3;
    const columns = send <= total ? allocate(sources, send) : [];
    // Holding it matters. A sliver of survivors next to a rival army is a gift to them: the
    // territory flips straight back and both sides bleed for nothing. Price in being retaken,
    // and the same for any column left too thin to hold its own ground.
    const hold = r.surviving + fortificationOf(to, research);
    let exposure = 0;
    for (const k of neighboursOf(c.s, id)) {
      const h = c.s.nodes[k];
      if (h.owner === NEUTRAL || h.owner === c.f || atPeace(c.s, c.f, h.owner) || h.troops < 2) continue;
      const threat = attackStrength(c.s, h.owner, h.troops - 1);
      if (threat >= hold) exposure = Math.max(exposure, value * 0.8 + r.surviving * recruitCostOf(c.s, c.f));
      else if (threat >= hold * 0.75) exposure = Math.max(exposure, value * 0.3);
    }
    for (const col of columns) {
      const src = c.s.nodes[col.fromId];
      const left = { ...src, troops: src.troops - col.troops };
      if (danger(c, src) >= defenceOf(left, research)) exposure += worth(src, research) * (src.capital ? 6 : 2);
    }
    // A treasury far beyond what it can spend makes troops cheap: price losses and exposure to
    // match, or a rich faction on a big map sits on hundreds of gold and never closes the game.
    const glut = c.s.factions[c.f].resources.gold >= 150 ? 0.35 : 1;
    plans.push({ to, columns, need: send, sources, score: value - (loss + exposure) * glut });
  }
  return plans.sort((a, b) => b.score - a.score || a.to.id - b.to.id);
}

function attackAction(p: Plan): GameAction {
  const [main, ...support] = p.columns;
  return { type: 'ATTACK', toId: p.to.id, fromId: main.fromId, troops: main.troops, ...(support.length ? { support } : {}) };
}

// ---------------------------------------------------------------------------
// Economy
// ---------------------------------------------------------------------------

function chooseBuilding(c: Ctx, t: Territory): BuildingType | null {
  const inc = incomeOf(c.s, c.f);
  const res = c.s.factions[c.f].resources;
  const isFront = (c.front.get(t.id) ?? 0) === 0;
  const upgrades: BuildingType[] = [];
  for (const b of t.buildings) {
    const up = ({ farm: 'large_farm', large_farm: 'granary', mine: 'deep_mine', deep_mine: 'foundry', market: 'grand_market', tower: 'fortress', barracks: 'fort' } as Partial<Record<BuildingType, BuildingType>>)[b];
    if (up) upgrades.push(up);
  }
  const hasSlot = t.buildings.length < slotsOf(t);
  const want: BuildingType[] = [];
  if (inc.foodNet < 3 || (res.gold > 80 && inc.foodNet < 8)) want.push('farm', 'large_farm', 'granary');
  const research = fxOf(c.s.factions[c.f]);
  if (t.capital && isFront && danger(c, t) > defenceOf(t, research) * 0.6) want.push('tower', 'fortress');
  if (inc.mat < 4 || res.mat < 15 || (res.gold > 80 && inc.mat < 8)) want.push('mine', 'deep_mine', 'foundry');
  if (isFront && t.troops >= troopCapOf(t, research) - 1) want.push('barracks', 'fort');
  want.push('market', 'grand_market', 'farm', 'mine', 'large_farm', 'deep_mine', 'granary', 'foundry');
  // Build what is scarce. Cheap farms used to win the list long after food was in surplus (half
  // of all rival buildings at turn 20), while gold, the thing every rival was short of, went unbuilt.
  const foodRich = inc.foodNet > Math.max(6, inc.upkeep * 0.35) && res.food > 30;
  const matRich = res.mat > 50 && inc.mat >= 8;
  for (let i = want.length - 1; i >= 0; i--) {
    const fam = BUILDINGS[want[i]].family;
    if ((fam === 'farm' && foodRich) || (fam === 'mine' && matRich)) want.splice(i, 1);
  }
  for (const b of want) {
    const isUpgrade = !(['farm', 'mine', 'barracks', 'market', 'tower'] as BuildingType[]).includes(b);
    if (isUpgrade ? !upgrades.includes(b) : !hasSlot) continue;
    const cost = BUILDINGS[b].cost;
    if (spendable(c) >= cost.gold && spendableMat(c) >= cost.mat) return b;
  }
  return null;
}

function bestBuild(c: Ctx): GameAction | null {
  // Safest, richest territory first: interior before frontier, capital before others.
  const order = c.owned.slice().sort((a, b) =>
    (c.front.get(b.id) ?? 0) - (c.front.get(a.id) ?? 0) || Number(b.capital) - Number(a.capital) || b.lv - a.lv || a.id - b.id);
  for (const t of order) {
    const b = chooseBuilding(c, t);
    if (b) return { type: 'BUILD', nodeId: t.id, building: b };
  }
  return null;
}

function bestUpgrade(c: Ctx): GameAction | null {
  const res = c.s.factions[c.f].resources;
  const order = c.owned
    .filter(t => t.buildings.length >= slotsOf(t) || t.capital)
    .sort((a, b) => Number(b.capital) - Number(a.capital) || b.buildings.length - a.buildings.length || a.id - b.id);
  for (const t of order) {
    const cost = upgradeCost(t, fxOf(c.s.factions[c.f]));
    if (!cost) continue;
    // Keep a working float back so an upgrade never leaves the treasury unable to answer a threat.
    if (spendable(c) >= cost.gold + 10 && spendableMat(c) >= cost.mat && res.population >= cost.pop) return { type: 'UPGRADE', nodeId: t.id };
  }
  return null;
}

function bestResearch(c: Ctx, floatGold = 20, floatMat = 5, minValue = -Infinity): GameAction | null {
  const cfg = c.s.config;
  if (!cfg.enableTechTree) return null;
  const f = c.s.factions[c.f];
  const avail = techsFor(cfg).filter(t => techReady(cfg, f.research, t));
  if (techTreeOf(cfg) === 'classic') {
    const pref = ['iron_will', 'trade_routes', 'siege_craft', 'industrialisation', 'granaries', 'total_war', 'war_doctrine', 'market_dominance', 'cartography', 'colonisation', 'fortifications', 'grand_strategy'];
    avail.sort((a, b) => pref.indexOf(a.id) - pref.indexOf(b.id));
  } else {
    const score = new Map(avail.map(t => [t.id, techValue(c, t)]));
    avail.sort((a, b) => score.get(b.id)! - score.get(a.id)! || a.tier - b.tier);
  }
  for (const t of avail) {
    if (techTreeOf(cfg) !== 'classic' && techValue(c, t) < minValue) continue;
    const cost = techCostFor(f, t);
    if (spendable(c) >= cost.gold + floatGold && spendableMat(c) >= cost.mat + floatMat) return { type: 'RESEARCH', techId: t.id };
  }
  return null;
}

/**
 * The wonder worth saving for, where, and whether its territory must be raised a level first; or
 * null. Only from turn 5, only a wonder the faction values (techValue, as research is valued),
 * and only one it can afford within SAVE_TURNS turns at its present income, counting the level it may
 * need. The site is the safest territory that is at the wonder's level or one short of it.
 */
/** How many turns of income a rival will save for a wonder. Eight starved the army; see the build log. */
const SAVE_TURNS = 3;
/** The army edge over every hostile neighbour a rival needs before it will save. */
const SAVE_EDGE = 1.3;

function wonderPlan(c: Ctx, inc: { gold: number; mat: number }): { wonder: string; site: number; raise: boolean; lastTurn: boolean } | null {
  const s = c.s;
  if (!s.config.enableWonders || s.turn < 5) return null;
  // Save only with a clear edge (SAVE_EDGE) over every hostile neighbour: a faction that hoards for a
  // monument while out-armed loses both (the second measurement, three rivals on Brutal).
  const mine = c.owned.reduce((n, t) => n + t.troops, 0);
  const neighbours = new Set<number>();
  for (const t of c.owned) for (const m of neighboursOf(s, t.id)) { const o = s.nodes[m].owner; if (o !== NEUTRAL && o !== c.f && !atPeace(s, c.f, o)) neighbours.add(o); }
  for (const o of neighbours) if (s.nodes.reduce((n, t) => n + (t.owner === o ? t.troops : 0), 0) * SAVE_EDGE > mine) return null;
  const f = s.factions[c.f];
  const fx = fxOf(f);
  const standing = new Set(s.nodes.map(n => n.wonder).filter(Boolean));
  let best: { wonder: string; site: number; raise: boolean; v: number; turns: number; lastTurn: boolean } | null = null;
  for (const w of WONDERS) {
    if (standing.has(w.id)) continue;
    const site = c.owned
      // Behind the front only: a wonder on the border is a gift to whoever takes it, and the
      // first measurement of saving showed exactly that (captures rose twentyfold).
      // or the capital, when the faction has nothing behind the front at all (a small realm, as
      // Normal's single rival usually is): its garrison and walls make it the safest it has.
      .filter(t => !t.wonder && t.lv >= w.level - 1 && (!w.terrain || (t.terrain ?? 'plains') === w.terrain) && ((c.front.get(t.id) ?? 0) >= 1 || (t.capital && !c.owned.some(o => (c.front.get(o.id) ?? 0) >= 1))))
      .sort((a, b) => (c.front.get(b.id) ?? 0) - (c.front.get(a.id) ?? 0) || b.lv - a.lv || Number(b.capital) - Number(a.capital) || a.id - b.id)[0];
    if (!site) continue;
    const up = site.lv < w.level ? upgradeCost(site, fx) : null;
    if (site.lv < w.level && (!up || up.pop > f.resources.population)) continue;
    const needGold = w.cost.gold + (up?.gold ?? 0), needMat = w.cost.mat + (up?.mat ?? 0);
    const turns = Math.max(0, (needGold - f.resources.gold) / Math.max(1, inc.gold), (needMat - f.resources.mat) / Math.max(1, inc.mat));
    if (turns > SAVE_TURNS) continue;
    const pseudo = { id: WONDER_FX_PREFIX + w.id, name: w.name, branch: 'economic', tier: 1, prereqs: [], cost: w.cost, desc: w.desc, fx: w.fx } as TechDef;
    const v = techValue(c, pseudo) + 6;
    if (v < 3) continue;
    const raise = !!up && f.resources.gold >= up.gold && f.resources.mat >= up.mat;
    if (!best || v / (1 + turns * 0.15) > best.v / (1 + best.turns * 0.15)) best = { wonder: w.id, site: site.id, raise, v, turns, lastTurn: turns > 0 && turns <= 1 };
  }
  return best && { wonder: best.wonder, site: best.site, raise: best.raise, lastTurn: best.lastTurn };
}

/**
 * The wonder worth raising now, where, or null. Valued exactly as a technology is (techValue:
 * measured income with and without it, the board pricing what income cannot show), against its
 * price, and raised in the safest eligible territory, deepest behind the front first, because a
 * wonder on the border is a gift to whoever takes it.
 */
function bestWonder(c: Ctx, minValue: number, floatGold = 15): GameAction | null {
  const s = c.s;
  if (!s.config.enableWonders) return null;
  const f = s.factions[c.f];
  const standing = new Set(s.nodes.map(n => n.wonder).filter(Boolean));
  let best: { a: GameAction; v: number } | null = null;
  for (const w of WONDERS) {
    if (standing.has(w.id)) continue;
    if (f.resources.gold < w.cost.gold + floatGold || f.resources.mat < w.cost.mat) continue;
    const sites = c.owned
      .filter(t => !t.wonder && t.lv >= w.level && (!w.terrain || (t.terrain ?? 'plains') === w.terrain))
      .sort((a, b) => (c.front.get(b.id) ?? 0) - (c.front.get(a.id) ?? 0) || Number(b.capital) - Number(a.capital) || b.lv - a.lv || a.id - b.id);
    if (!sites.length) continue;
    const pseudo = { id: WONDER_FX_PREFIX + w.id, name: w.name, branch: 'economic', tier: 1, prereqs: [], cost: w.cost, desc: w.desc, fx: w.fx } as TechDef;
    // A score is a monument's other worth: it counts for the end screen and against rivals racing for it.
    const v = techValue(c, pseudo) + 6;
    if (v >= minValue && (!best || v > best.v)) best = { a: { type: 'BUILD_WONDER', nodeId: sites[0].id, wonder: w.id }, v };
  }
  return best?.a ?? null;
}

/**
 * What a technology of the expanded tree is worth to this faction now, per unit of its price.
 * Production is measured, not guessed: the faction's income with and without it, which is how
 * the choices of one get made (an empire of mines takes Heavy Industry, a coast of markets takes
 * Mercantilism). What income cannot show is priced from the board: attack and defence by the
 * army it would strengthen, rule-dependent effects only when the rule is on. A technology that
 * opens others is worth more, and with alternative victories on, so is the shortest road to a
 * capstone.
 */
function techValue(c: Ctx, t: TechDef): number {
  const s = c.s;
  const cfg = s.config;
  const f = s.factions[c.f];
  const before = incomeOf(s, c.f);
  const research = [...f.research, t.id];
  const after = incomeOf({ ...s, factions: { ...s.factions, [c.f]: { ...f, research } } }, c.f);
  // Shadow prices: food in surplus sells for little and materials piled high are worth less.
  const foodW = before.foodNet > Math.max(5, before.upkeep * 0.3) ? 0.15 : 0.7;
  const matW = f.resources.mat > 60 ? 0.4 : 1;
  let v = ((after.gold - before.gold) + (after.foodNet - before.foodNet) * foodW + (after.mat - before.mat) * matW + (after.population - before.population) * 0.3) * 8;

  const fx = t.fx;
  const troops = c.owned.reduce((n, x) => n + x.troops, 0);
  const borders = c.owned.filter(x => (c.front.get(x.id) ?? 0) === 0).length;
  const barracks = c.owned.reduce((n, x) => n + x.buildings.filter(b => BUILDINGS[b].family === 'barracks').length, 0);
  const towers = c.owned.reduce((n, x) => n + x.buildings.filter(b => BUILDINGS[b].family === 'tower').length, 0);
  const boldness = 1 / Math.max(1, profile(c).minRatio);
  if (fx.attackMult) v += (fx.attackMult - 1) * (20 + troops) * 4 * boldness;
  if (fx.attackAp !== undefined && (effectsOf(fxOf(f)).attackAp ?? 2) > fx.attackAp) v += 30;
  if (fx.failKill) v += fx.failKill * 3;
  if (fx.winLossMult) v += (1 - fx.winLossMult) * (20 + troops) * boldness;
  if (fx.recruitDiscount) v += fx.recruitDiscount * 8 * Math.max(1.5, (0.5 * before.gold) / recruitCostOf(s, c.f));
  if (fx.capFlat) v += fx.capFlat * (borders + 1) * 2;
  if (fx.capPerBarracks) v += fx.capPerBarracks * (barracks + 1) * 2;
  if (fx.defFlat) v += fx.defFlat * (borders * 3 + 4);
  if (fx.towerMult) v += towers * 6 + 4;
  if (fx.apBonus) v += 45;
  if (fx.seeAll) v += cfg.fogOfWar && !effectsOf(fxOf(f)).seeAll ? 10 : 0;
  if (fx.annexDiscount) v += cfg.enableDiplomacy ? fx.annexDiscount * 2 : 0;
  if (fx.moveFarAp !== undefined) v += 10;
  if (fx.tradeLots) v += 4;
  if (fx.levelMatPct) v += fx.levelMatPct * 0.6;
  if (fx.levelPopPct) v += fx.levelPopPct * 0.2;
  if (fx.starveHalf) v += 4;

  const tree = techsFor(cfg);
  const opens = tree.filter(d => !f.research.includes(d.id) && !closedBy(cfg, f.research, d) && (d.prereqs.includes(t.id) || !!d.anyOf?.includes(t.id))).length;
  v += opens * 2;

  if (cfg.enableAltVictory) {
    if (t.capstone) v += 400;
    // The branch nearest its capstone pulls hardest.
    const best = researchProgress(cfg, f.research).sort((a, b) => b.have / b.need - a.have / a.need)[0];
    if (best && victoryPath(cfg, f.research, best.branch).includes(t.id)) v += 15 + 40 * (best.have / best.need);
  }
  return v / Math.sqrt(t.cost.gold + t.cost.mat);
}


// ---------------------------------------------------------------------------
// Diplomacy and spies
// ---------------------------------------------------------------------------

/** Hostile factions (not neutral, not at peace) that border this faction. */
function hostileNeighbours(c: Ctx): number[] {
  const out = new Set<number>();
  for (const t of c.owned) for (const m of neighboursOf(c.s, t.id)) {
    const o = c.s.nodes[m].owner;
    if (o !== NEUTRAL && o !== c.f && !atPeace(c.s, c.f, o)) out.add(o);
  }
  return [...out].sort((a, b) => a - b);
}

const armyOf = (s: GameState, f: FactionId) => s.nodes.reduce((n, t) => n + (t.owner === f ? t.troops : 0), 0);

/** How badly a faction threatens this one: the defence it could overrun next turn, summed over our territories. */
function threatFrom(c: Ctx, enemy: FactionId): number {
  let total = 0;
  for (const t of c.owned) {
    let worst = 0;
    for (const m of neighboursOf(c.s, t.id)) {
      const h = c.s.nodes[m];
      if (h.owner !== enemy || h.troops < 2) continue;
      worst = Math.max(worst, attackStrength(c.s, enemy, h.troops - 1));
    }
    const gap = worst - defenceOf(t, fxOf(c.s.factions[c.f]));
    if (gap >= 0) total += gap + 1 + (t.capital ? 10 : 0);
  }
  return total;
}

/**
 * A ceasefire, or null. Bought from the most dangerous hostile neighbour when the faction is
 * fighting on two fronts or is out-armed, never from the neighbour it is best placed to attack:
 * peace on one border is bought to fight on another, or to survive.
 */
function bestCeasefire(c: Ctx, plans: Plan[]): GameAction | null {
  const s = c.s;
  if (!s.config.enableDiplomacy) return null;
  const f = s.factions[c.f];
  if (f.resources.influence < CEASEFIRE_COST) return null;
  const enemies = hostileNeighbours(c);
  if (!enemies.length) return null;
  const mine = armyOf(s, c.f);
  const outArmed = enemies.some(e => armyOf(s, e) > mine * 1.2);
  if (enemies.length < 2 && !outArmed) return null;
  const target = plans.find(p => p.score > 4 && p.to.owner !== NEUTRAL)?.to.owner;
  const ranked = enemies
    .filter(e => e !== target)
    .map(e => ({ e, threat: threatFrom(c, e), army: armyOf(s, e) }))
    .filter(x => x.threat > 0 || x.army > mine * 1.2)
    .sort((a, b) => b.threat - a.threat || b.army - a.army || a.e - b.e);
  return ranked.length ? { type: 'CEASEFIRE', faction: ranked[0].e } : null;
}

/** The value of wrecking a building: its tier, doubled for towers and fortresses that guard a target. */
function sabotageValue(b: BuildingType, guardsTarget: boolean): number {
  const d = BUILDINGS[b];
  return d.tier * 3 + (d.family === 'tower' && guardsTarget ? 10 : 0) + (d.family === 'tower' ? 2 : 0);
}

/**
 * A sabotage, or null. First choice: a tower or fortress guarding a fight the faction wants but
 * cannot yet win (a staged plan). Otherwise, with influence to spare (`surplus`), the most
 * valuable building just over the border, leaning toward the faction leading the game and, by
 * difficulty, toward human players.
 */
function bestSabotage(c: Ctx, plans: Plan[], surplus: boolean): GameAction | null {
  const s = c.s;
  if (!s.config.enableSpies) return null;
  const f = s.factions[c.f];
  if (f.resources.influence < SPY_SABOTAGE_COST) return null;
  const staged = plans.filter(p => p.score > 4 && !p.columns.length && p.to.owner !== NEUTRAL)
    .map(p => p.to)
    .filter(t => t.buildings.some(b => BUILDINGS[b].family === 'tower'));
  if (staged.length) return { type: 'SPY', nodeId: staged[0].id, mode: 'sabotage' };
  if (!surplus) return null;
  const d = profile(c);
  const scores = new Map<number, number>();
  for (const id of Object.keys(s.factions).map(Number)) scores.set(id, scoreOf(s, id));
  const lead = Math.max(...[...scores.values()]);
  let best: { id: number; v: number } | null = null;
  for (const t of s.nodes) {
    if (t.owner === NEUTRAL || t.owner === c.f || !t.buildings.length || atPeace(s, c.f, t.owner)) continue;
    if (!neighboursOf(s, t.id).some(m => s.nodes[m].owner === c.f)) continue;
    let v = Math.max(...t.buildings.map(b => sabotageValue(b, false)));
    if (scores.get(t.owner) === lead) v *= 1.5;
    if (s.factions[t.owner]?.human) v *= d.humanFocus;
    if (v >= 6 && (!best || v > best.v)) best = { id: t.id, v };
  }
  return best ? { type: 'SPY', nodeId: best.id, mode: 'sabotage' } : null;
}

// ---------------------------------------------------------------------------
// The planner
// ---------------------------------------------------------------------------

function* candidates(s: GameState): Generator<GameAction> {
  const c = context(s);
  if (!c.owned.length) return;
  const f = s.factions[c.f];
  const inc = incomeOf(s, c.f);
  const cfg = s.config;

  // 1. A starving army melts: fix food before anything else.
  if (inc.foodNet < 0 && f.resources.food + inc.foodNet * 2 < 0) {
    const order = c.owned.slice().sort((a, b) => (c.front.get(b.id) ?? 0) - (c.front.get(a.id) ?? 0) || a.id - b.id);
    for (const t of order) {
      if (t.buildings.length < slotsOf(t) && f.resources.gold >= BUILDINGS.farm.cost.gold && f.resources.mat >= BUILDINGS.farm.cost.mat) {
        yield { type: 'BUILD', nodeId: t.id, building: 'farm' };
      }
      if (t.buildings.includes('farm') && f.resources.gold >= BUILDINGS.large_farm.cost.gold && f.resources.mat >= BUILDINGS.large_farm.cost.mat) {
        yield { type: 'BUILD', nodeId: t.id, building: 'large_farm' };
      }
    }
  }

  // 2. A border territory a rival could take next turn gets reinforced.
  const threatened = c.owned
    .map(t => ({ t, gap: danger(c, t) - defenceOf(t, fxOf(f)) }))
    .filter(x => x.gap >= 0)
    .sort((a, b) => Number(b.t.capital) - Number(a.t.capital) || b.gap - a.gap);
  for (const { t, gap } of threatened) {
    const room = troopCapOf(t, fxOf(f)) - t.troops;
    // Action points are scarce: a reinforcement is worth one only if it is a real batch.
    const n = Math.min(room, Math.max(gap + 2, 3), affordableTroops(c));
    if (n >= Math.min(2, room)) yield { type: 'RECRUIT', nodeId: t.id, amount: n };
  }

  // 2b. Saving for a wonder. A rival has no memory between turns, so the plan is worked out
  // afresh from the board each time: the same board gives the same plan, so it holds steady
  // from turn to turn until it is built, taken by someone else, or out of reach. While it holds,
  // its price is held back from buildings, upgrades and research; never from troops or food.
  const plan = threatened.length ? null : wonderPlan(c, inc);
  if (plan) {
    const w = WONDER_BY_ID[plan.wonder];
    // Hold the price back only in the last turn before it can be paid, when this turn's spending
    // would push the purchase past next turn's income. Earlier, keep investing: holding back for
    // three turns left savers weaker than rivals that never saved (see the build log).
    if (plan.lastTurn) c.reserve = { gold: w.cost.gold, mat: w.cost.mat };
    if (plan.raise) yield { type: 'UPGRADE', nodeId: plan.site };
    else if (f.resources.gold >= w.cost.gold && f.resources.mat >= w.cost.mat) yield { type: 'BUILD_WONDER', nodeId: plan.site, wonder: w.id };
    // Short of materials but rich in gold beyond the savings: buy the difference.
    if (f.resources.mat < w.cost.mat && f.resources.gold - w.cost.gold >= TRADE_PRICES.mat.buy) {
      const lots = Math.min(tradeLotsOf(f) - f.traded.mat, Math.ceil((w.cost.mat - f.resources.mat) / TRADE_LOT), Math.floor((f.resources.gold - w.cost.gold) / TRADE_PRICES.mat.buy));
      if (lots > 0) yield { type: 'TRADE', resource: 'mat', side: 'buy', lots };
    }
  }

  // 2c. Peace on one border, to survive or to fight on another (diplomacy on).
  const plans = attackPlans(c);
  const cf = bestCeasefire(c, plans);
  if (cf) yield cf;
  // 2d. A spy to bring down the tower guarding a fight we are massing for (spies on).
  const sab = bestSabotage(c, plans, false);
  if (sab) yield sab;

  // 3. Take a good fight.
  for (const p of plans.filter(x => x.score > 4 && x.columns.length).slice(0, 4)) yield attackAction(p);

  // 3a. Research that pays for itself, once a turn, from turn 4, when no border is in danger,
  // keeping back half a turn's gold rather than a flat 20 that a rival almost never had. Once a
  // turn is read from this turn's research lines at the head of the log (pure; the log is newest
  // first, so a turn's lines are never the ones its 250-entry cap drops).
  const researchedNow = s.log.some(e => e.turn === s.turn && e.faction === c.f && e.kind === 'research');
  if (!threatened.length && s.turn >= 4 && !researchedNow) {
    const r = bestResearch(c, Math.round(inc.gold * 0.5), 0, 4);
    if (r) yield r;
  }
  // A wonder is weighed at the same point as research, on the same terms: no border in danger,
  // half a turn's gold kept back.
  if (!threatened.length && s.turn >= 4) {
    const w = bestWonder(c, 3, Math.round(inc.gold * 0.5));
    if (w) yield w;
  }

  // 3b. A treasury this full is wasted on anything but growth.
  if (spendable(c) >= 100 || (spendableMat(c) >= 100 && spendable(c) >= 40)) {
    const u = bestUpgrade(c);
    if (u) yield u;
    const r = bestResearch(c);
    if (r) yield r;
    const w = bestWonder(c, 3);
    if (w) yield w;
    const b = bestBuild(c);
    if (b) yield b;
  }

  // 4. Grow the economy while it is cheap to do so.
  const buildings = c.owned.reduce((n, t) => n + t.buildings.length, 0);
  if (buildings < c.owned.length) {
    const b = bestBuild(c);
    if (b) yield b;
  }

  // 5. Stage troops where a few more recruits win a fight worth having.
  const staged = plans.filter(p => p.score > 4 && !p.columns.length);
  for (const p of staged) {
    const have = p.sources.reduce((sum, x) => sum + x.avail, 0);
    let deficit = p.need - have;
    const rooms = p.sources.map(x => ({ id: x.from.id, room: troopCapOf(x.from, fxOf(f)) - x.from.troops })).filter(x => x.room > 0)
      .sort((a, b) => b.room - a.room || a.id - b.id);
    const capacity = rooms.reduce((sum, x) => sum + x.room, 0);
    if (deficit <= 0 || deficit > capacity || deficit > affordableTroops(c) + 2) continue;
    for (const r of rooms) {
      const n = Math.min(r.room, deficit, affordableTroops(c));
      if (n < 1 || (n < 2 && n < deficit)) break;
      yield { type: 'RECRUIT', nodeId: r.id, amount: n };
      deficit -= n;
    }
  }

  // 5b. A fight that the bordering territories cannot even hold enough troops for: raise their
  // capacity, which is how a fortified capital is eventually besieged.
  for (const p of staged.slice(0, 2)) {
    const have = p.sources.reduce((sum, x) => sum + x.avail, 0);
    const capacity = p.sources.reduce((sum, x) => sum + troopCapOf(x.from, fxOf(f)) - x.from.troops, 0);
    if (p.need - have <= capacity) continue;
    for (const x of p.sources) {
      const t = x.from;
      if (t.buildings.includes('barracks')) yield { type: 'BUILD', nodeId: t.id, building: 'fort' };
      else if (t.buildings.length < slotsOf(t)) yield { type: 'BUILD', nodeId: t.id, building: 'barracks' };
      if (spendable(c) >= (upgradeCost(t, fxOf(f))?.gold ?? 0) + 4) yield { type: 'UPGRADE', nodeId: t.id };
    }
  }

  // 6. Pull idle troops from the interior to the most useful border territory.
  const borders = c.owned.filter(t => (c.front.get(t.id) ?? 0) === 0);
  if (borders.length) {
    const pull = (t: Territory) => Math.max(0, ...plans.filter(p => p.sources.some(x => x.from.id === t.id)).map(p => p.score));
    const target = borders.slice().sort((a, b) => pull(b) - pull(a) || danger(c, b) - danger(c, a) || a.id - b.id)[0];
    const donors = c.owned
      .filter(t => (c.front.get(t.id) ?? 0) > 0 && t.troops >= 3)
      .sort((a, b) => b.troops - a.troops || a.id - b.id);
    for (const d of donors) {
      if (!friendlyPath(s, c.f, d.id, target.id)) continue;
      const room = troopCapOf(target, fxOf(f)) - target.troops;
      const n = Math.min(d.troops - 1, room);
      if (n >= 2) yield { type: 'MOVE', fromId: d.id, toId: target.id, troops: n };
    }
  }

  // 6b. Turn surplus gold into the materials every upgrade and building is short of, or sell a
  // granary glut for gold when the treasury is empty.
  if (spendable(c) > 60 && f.resources.mat < 40) {
    yield { type: 'TRADE', resource: 'mat', side: 'buy', lots: Math.min(tradeLotsOf(f) - f.traded.mat, Math.floor((f.resources.gold - 40) / 15)) };
  }
  if (f.resources.gold < 15 && f.resources.food > 80 && inc.foodNet > 0) {
    yield { type: 'TRADE', resource: 'food', side: 'sell', lots: Math.min(tradeLotsOf(f) - f.traded.food, Math.floor((f.resources.food - 60) / 5)) };
  }

  // 6c. Gold is what an army is short of: sell what lies idle, keeping enough for the next build.
  {
    const left = (r: 'food' | 'mat') => tradeLotsOf(f) - f.traded[r];
    const matKeep = Math.max(40, c.reserve.mat);
    if (f.resources.mat > matKeep + 10 && spendable(c) < 40 && left('mat') > 0) yield { type: 'TRADE', resource: 'mat', side: 'sell', lots: Math.min(left('mat'), Math.floor((f.resources.mat - matKeep) / 5)) };
    const foodKeep = Math.max(30, inc.upkeep * 2);
    if (f.resources.food > foodKeep + 10 && inc.foodNet > 0 && f.resources.gold < 40 && left('food') > 0) yield { type: 'TRADE', resource: 'food', side: 'sell', lots: Math.min(left('food'), Math.floor((f.resources.food - foodKeep) / 5)) };
  }

  // 7. Everything else that compounds.
  const b = bestBuild(c);
  if (b) yield b;
  const u = bestUpgrade(c);
  if (u) yield u;
  const r = bestResearch(c);
  if (r) yield r;
  const w = bestWonder(c, 5);
  if (w) yield w;

  // 8. Peaceful expansion when diplomacy allows it.
  if (cfg.enableDiplomacy && f.resources.influence >= annexCost(f)) {
    const options = c.s.nodes
      .filter(t => t.owner === NEUTRAL && neighboursOf(s, t.id).some(m => s.nodes[m].owner === c.f))
      .sort((a, b) => worth(b) - worth(a) || b.troops - a.troops || a.id - b.id);
    if (options.length) yield { type: 'ANNEX', nodeId: options[0].id };
  }

  // 8b. Influence left over: sabotage the best building over the border. Annexing comes first,
  // and a faction on two fronts keeps enough back for a ceasefire.
  {
    const annexable = cfg.enableDiplomacy && c.s.nodes.some(t => t.owner === NEUTRAL && neighboursOf(s, t.id).some(m => s.nodes[m].owner === c.f));
    const keep = (annexable ? annexCost(f) : 0) + (cfg.enableDiplomacy && hostileNeighbours(c).length >= 2 ? CEASEFIRE_COST : 0);
    if (f.resources.influence >= SPY_SABOTAGE_COST + keep) {
      const spy = bestSabotage(c, plans, true);
      if (spy) yield spy;
    }
  }

  // 9. Bank spare gold as troops on the most exposed border, within what the granary can feed.
  if (borders.length && f.resources.gold > 30) {
    const pull = (t: Territory) => Math.max(0, ...plans.filter(p => p.sources.some(x => x.from.id === t.id)).map(p => p.score));
    for (const t of borders.slice().sort((a, b) => pull(b) - pull(a) || danger(c, b) - danger(c, a) || a.id - b.id)) {
      const n = Math.min(troopCapOf(t, fxOf(f)) - t.troops, affordableTroops(c), Math.floor((f.resources.gold - 20) / recruitCostOf(s, c.f)));
      if (n >= 3) yield { type: 'RECRUIT', nodeId: t.id, amount: n };
    }
  }
}

/** The first legal action the AI would take next, or null when it is done for the turn. */
export function nextAiAction(state: GameState): GameAction | null {
  if (state.status !== 'active') return null;
  for (const a of candidates(state)) if (tryAct(state, a)) return a;
  return null;
}

/**
 * Plays the active faction's turn up to (not including) END_TURN. Used inside END_TURN for every
 * AI faction, and by the harness to stand in for a human.
 */
export function playAiTurn(state: GameState): GameState {
  let s = state;
  for (let guard = 0; guard < 40; guard++) {
    const a = nextAiAction(s);
    if (!a) break;
    s = step(s, a);
  }
  return s;
}
