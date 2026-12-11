/**
 * Condotte. Every war hires on both sides; every prince wants a garrison now and then. A company
 * takes a contract, marches to its city by the date, and serves: a garrison by sitting there, a
 * campaign by winning engagements against the enemy (and against any rival company in the enemy's
 * pay that is in the same city).
 */
import { CITIES, CITY, POWER_NAMES, yearOf } from './content';
import { activeWars, warYearScale } from './history';
import { cityOpen, findPath } from './map';
import { armiesOn, campaignDay, clash, garrisonDay, swiftBonus, swiftDays } from './armies';
import type { Contract, GameState, HouseId, Unit } from './types';
import {
  adjustFavour, adjustStanding, cityName, earn, houseName, log, newId, pick, roll, rollInt, strength, troopCount,
} from './world';

export function contractById(s: GameState, id: string): Contract | undefined {
  return s.contracts.find(c => c.id === id);
}

/** New offers every ten days: two per war at most, and a few garrisons. Old offers lapse. */
export function generateContracts(s: GameState): void {
  for (const c of s.contracts) {
    if (c.status === 'open' && c.expires <= s.day) c.status = 'lapsed';
  }
  // Keep the list short: drop settled contracts older than a year.
  s.contracts = s.contracts.filter(c => c.status === 'open' || c.status === 'taken' || s.day - c.arriveBy < 365);
  if (s.day < s.nextContracts) return;
  s.nextContracts = s.day + 10;
  const scale = warYearScale(s);

  for (const w of activeWars(s)) {
    const open = s.contracts.filter(c => c.warId === w.id && c.status === 'open').length;
    if (open >= 2 || w.end - s.day < 30) continue;
    const aSide = roll(s) < 0.5;
    const employer = aSide ? w.sideA : w.sideB;
    const enemy = aSide ? w.sideB : w.sideA;
    // Rebels and foreign armies do not hire on credit with the houses of Bruges.
    if (['carlotta', 'swiss', 'granada'].includes(employer) && roll(s) < 0.7) continue;
    const city = pick(s, w.theatre);
    const minStrength = Math.round(w.strength * (0.45 + roll(s) * 0.4) * scale);
    const needed = rollInt(s, 8, 18);
    const pay = Math.round(minStrength * 0.24);
    s.contracts.push({
      id: newId(s, 'c'),
      warId: w.id,
      employer,
      enemy,
      city,
      kind: 'campaign',
      title: `${w.name}: ${POWER_NAMES[employer] ?? employer} at ${cityName(city)}`,
      minStrength,
      pay,
      bonus: Math.round(needed * pay * 2.2 + minStrength * 4),
      needed,
      progress: 0,
      expires: s.day + 40,
      arriveBy: s.day + 90,
      holder: null,
      unitId: null,
      status: 'open',
    });
  }

  const garrisons = s.contracts.filter(c => c.kind === 'garrison' && c.status === 'open').length;
  if (garrisons < 3) offerGarrison(s, pick(s, CITIES).id, scale);

  // The third chapter asks for a condotta in Cyprus. Its war can end before the house is ready, and
  // garrisons fall anywhere on the map, so while that objective stands the island always has a
  // garrison on offer (or one already in the player's hands): an objective must stay winnable.
  if (s.chapter.index === 2 && !s.chapter.won) {
    const cy = (c: Contract) => CYPRUS.includes(c.city);
    const done = CYPRUS.some(c => s.houses.player.stats.servedIn.includes(c));
    const live = s.contracts.some(c => cy(c) && (c.status === 'open' || (c.status === 'taken' && c.holder === 'player')));
    if (!done && !live) offerGarrison(s, pick(s, CYPRUS), scale);
  }
}

/** The two Cypriot cities the third chapter's condotta can be served in. */
export const CYPRUS = ['famagusta', 'kouklia'];

function offerGarrison(s: GameState, city: string, scale: number): void {
  const power = s.cities[city].power;
  const minStrength = Math.round((30 + rollInt(s, 0, 60)) * scale);
  const needed = rollInt(s, 60, 150);
  s.contracts.push({
    id: newId(s, 'c'),
    warId: null,
    employer: power,
    enemy: null,
    city,
    kind: 'garrison',
    title: `Garrison for ${POWER_NAMES[power] ?? power} at ${cityName(city)}`,
    minStrength,
    pay: Math.round(minStrength * 0.21),
    bonus: Math.round(minStrength * 6),
    needed,
    progress: 0,
    expires: s.day + 45,
    arriveBy: s.day + 120,
    holder: null,
    unitId: null,
    status: 'open',
  });
}

/** Can this company take this contract? Returns the reason it cannot, or null. */
export function contractRefusal(s: GameState, c: Contract, u: Unit): string | null {
  if (c.status !== 'open') return 'This contract is no longer on offer.';
  if (u.kind !== 'company') return 'Only a company can take a condotta.';
  if (u.task.kind === 'contract') return 'This company is already under contract.';
  if (strength(u) < c.minStrength) return `The employer wants a strength of ${c.minStrength}; this company has ${Math.round(strength(u))}.`;
  if (!cityOpen(s, u.owner, c.city)) return `${cityName(c.city)} is not yet open to your house.`;
  if (u.owner === 'player' && (s.favour[c.employer] ?? 0) < -20) return `${POWER_NAMES[c.employer] ?? c.employer} will not hire a house it distrusts.`;
  return null;
}

export function takeContract(s: GameState, c: Contract, u: Unit): void {
  c.status = 'taken';
  c.holder = u.owner;
  c.unitId = u.id;
  c.arriveBy = Math.max(c.arriveBy, s.day + 30);
  u.task = { kind: 'contract', contractId: c.id };
  u.startStrength = strength(u);
  u.route = null;
  if (c.kind === 'campaign' && armiesOn(s)) {
    // Armies: won within a few days of engagements after reaching the field, a swift bonus.
    const from = u.at ?? u.to;
    const travel = from ? findPath(s, u.owner, u.kind, from, c.city)?.days ?? 30 : 30;
    c.swiftBy = s.day + Math.ceil(travel + u.progress) + swiftDays(c);
  }
  if (u.owner === 'player') {
    log(s, 'contract', `${u.name} signs the condotta: ${c.title}. On station by ${c.arriveBy - s.day} days from now.`, 'info', c.city);
  } else if (roll(s) < 0.5) {
    log(s, 'contract', `${houseName(s, u.owner)} has a company under contract to ${POWER_NAMES[c.employer] ?? c.employer} at ${cityName(c.city)}.`, 'info', c.city);
  }
}

function served(s: GameState, owner: HouseId, city: string): void {
  const list = s.houses[owner].stats.servedIn;
  if (!list.includes(city)) list.push(city);
}

function finish(s: GameState, c: Contract, u: Unit): void {
  c.status = 'done';
  u.task = { kind: 'none' };
  // Armies: a campaign won by its swift day pays two fifths more (swiftBonus is the bonus otherwise).
  const { bonus, swift } = swiftBonus(s, c);
  earn(s, u.owner, bonus, 'condotte');
  if (u.record) u.record.contracts += 1;
  const h = s.houses[u.owner];
  h.stats.contractsDone += 1;
  served(s, u.owner, c.city);
  adjustStanding(s, u.owner, c.kind === 'campaign' ? 3 : 1);
  if (u.owner === 'player') {
    adjustFavour(s, c.employer, c.kind === 'campaign' ? 12 : 6);
    if (c.enemy) adjustFavour(s, c.enemy, -8);
    log(s, 'contract', `${u.name} has fulfilled the condotta at ${cityName(c.city)}. ${POWER_NAMES[c.employer] ?? c.employer} pays the bonus: ${bonus} ducats${swift ? ', two fifths more for a campaign won swiftly' : ''}.`, 'good', c.city);
  }
}

export function failContract(s: GameState, c: Contract, u: Unit | undefined, why: string): void {
  c.status = 'failed';
  if (u) {
    u.task = { kind: 'none' };
    const h = s.houses[u.owner];
    h.stats.contractsFailed += 1;
    adjustStanding(s, u.owner, -4);
    if (u.owner === 'player') {
      adjustFavour(s, c.employer, -10);
      log(s, 'contract', `The condotta at ${cityName(c.city)} is broken: ${why}`, 'bad', c.city);
    }
  }
}

export function casualties(s: GameState, u: Unit, frac: number): number {
  let lost = 0;
  for (const k of ['lance', 'crossbow', 'handgun', 'gun'] as const) {
    const exact = u.troops[k] * frac;
    let n = Math.floor(exact);
    if (roll(s) < exact - n) n += 1;
    n = Math.min(n, u.troops[k]);
    u.troops[k] -= n;
    lost += n;
  }
  return lost;
}

/**
 * A day's pay: the contract's rate for the strength the employer asked for, rising with a bigger
 * company up to twice that strength (condotte paid by the lance).
 */
export function contractPay(c: Contract, u: Unit): number {
  return c.pay * Math.min(2, Math.max(1, strength(u) / c.minStrength));
}

/** One day of service for every company under contract. */
export function serveContracts(s: GameState): void {
  const scale = warYearScale(s);
  const wars = activeWars(s);
  const armies = armiesOn(s);
  for (const u of s.units) {
    if (u.kind !== 'company' || u.task.kind !== 'contract') continue;
    const c = contractById(s, u.task.contractId);
    if (!c || c.status !== 'taken') {
      u.task = { kind: 'none' };
      continue;
    }
    if (u.at !== c.city) {
      if (s.day > c.arriveBy) failContract(s, c, u, `${u.name} never reached ${cityName(c.city)}.`);
      continue;
    }
    earn(s, u.owner, contractPay(c, u), 'condotte');
    if (c.kind === 'garrison') {
      // Armies: now and then a sortie against the walls.
      if (armies) {
        garrisonDay(s, u, c);
        if (c.status !== 'taken') continue;
      }
      c.progress += 1;
      if (c.progress >= c.needed) finish(s, c, u);
      continue;
    }
    const war = wars.find(w => w.id === c.warId);
    if (!war) {
      // The war ended: what was served is paid for, and the bonus in proportion.
      const part = Math.round(c.bonus * Math.min(1, c.progress / c.needed));
      c.status = 'done';
      u.task = { kind: 'none' };
      earn(s, u.owner, part, 'condotte');
      if (u.record) u.record.contracts += 1;
      s.houses[u.owner].stats.contractsDone += 1;
      served(s, u.owner, c.city);
      adjustStanding(s, u.owner, 2);
      if (u.owner === 'player') {
        adjustFavour(s, c.employer, 6);
        log(s, 'contract', `Peace at ${cityName(c.city)}. ${u.name} is paid off with ${part} ducats of the bonus.`, 'good', c.city);
      }
      continue;
    }
    if (armies) {
      // Armies: a pitched battle now and then, by the company's stance (armies.ts).
      campaignDay(s, u, c, war, scale);
      if (c.status !== 'taken') continue;
    } else {
      // Half the days bring an engagement.
      if (roll(s) < 0.5) continue;
      const mine = strength(u);
      const enemy = war.strength * scale * (0.55 + roll(s) * 0.5);
      const win = roll(s) < mine / (mine + enemy * 0.85);
      if (win) {
        c.progress += 1;
        u.veterancy = Math.min(1, u.veterancy + 0.015);
        casualties(s, u, 0.004);
      } else {
        casualties(s, u, 0.015);
      }
    }
    if (strength(u) < u.startStrength / 3 || troopCount(u.troops) === 0) {
      failContract(s, c, u, `${u.name} was cut to pieces and has broken.`);
      continue;
    }
    if (c.progress >= c.needed) finish(s, c, u);
  }

  // Companies under contract to the two sides of one war, in the same city, fight each other.
  for (const city of new Set(s.units.filter(u => u.kind === 'company' && u.at && u.task.kind === 'contract').map(u => u.at!))) {
    const here = s.units.filter(u => u.kind === 'company' && u.at === city && u.task.kind === 'contract');
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const a = here[i];
        const b = here[j];
        if (a.owner === b.owner || a.task.kind !== 'contract' || b.task.kind !== 'contract') continue;
        const ca = contractById(s, a.task.contractId);
        const cb = contractById(s, b.task.contractId);
        if (!ca || !cb || !ca.warId || ca.warId !== cb.warId || ca.employer === cb.employer) continue;
        if (roll(s) < 0.6) {
          if (armies) clash(s, a, b, ca, cb);
          else battle(s, a, b, ca, cb);
        }
      }
    }
  }
}

function battle(s: GameState, a: Unit, b: Unit, ca: Contract, cb: Contract): void {
  const sa = strength(a);
  const sb = strength(b);
  const aWins = roll(s) < sa / (sa + sb);
  const [w, l, cw, cl] = aWins ? [a, b, ca, cb] : [b, a, cb, ca];
  casualties(s, w, 0.02);
  casualties(s, l, 0.07);
  cw.progress = Math.min(cw.needed, cw.progress + 2);
  w.veterancy = Math.min(1, w.veterancy + 0.03);
  if (w.owner === 'player' || l.owner === 'player') {
    log(s, 'contract', `Battle at ${cityName(cw.city)}: ${w.name} (${houseName(s, w.owner)}) beats ${l.name} (${houseName(s, l.owner)}).`, w.owner === 'player' ? 'good' : 'bad', cw.city);
  }
  if (strength(l) < l.startStrength / 3) {
    s.houses[w.owner].stats.battlesWon += 1;
    failContract(s, cl, l, `${l.name} was routed by ${w.name}.`);
    if (l.owner !== 'player' && w.owner !== 'player') return;
    if (l.owner !== 'player') log(s, 'contract', `${l.name} of ${houseName(s, l.owner)} breaks and runs.`, 'good', cw.city);
  }
}

/** The player's open offers, best first, filtered to cities the house can reach. */
export function offersFor(s: GameState, owner: HouseId): Contract[] {
  return s.contracts
    .filter(c => c.status === 'open' && cityOpen(s, owner, c.city))
    .sort((a, b) => b.pay - a.pay);
}

export function contractSummary(c: Contract): string {
  return `${c.kind === 'garrison' ? 'Garrison' : 'Campaign'} for ${POWER_NAMES[c.employer] ?? c.employer} at ${CITY[c.city]?.name ?? c.city}`;
}

export function yearLabel(s: GameState): number {
  return yearOf(s.day);
}
