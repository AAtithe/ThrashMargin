/**
 * Armies: the rules that make a company more than a number under contract. On in Story and Free
 * play (MODE_PRESETS `armies`), off in Classic, which stays the faithful game: every function here is
 * a no-op or is never called when the toggle is off, and draws no dice, so Classic replays byte for
 * byte (scripts/drive.ts IDENTITY).
 *
 *   - Battles are reported. Every fight a player's company is in becomes a `Battle` (GameState.battles,
 *     newest first, capped) with both sides, strengths, losses, veterancy, loot and standing, and a
 *     chronicle entry that links to it; the screen draws it on the map and as a report card.
 *   - Campaigns are fought as pitched battles: about one day in six on station, each worth three
 *     engagements won (four for an aggressive company), with heavier losses than the old daily
 *     skirmish. Over a campaign the pay, the losses and the days to finish are about as they were.
 *   - A company's stance (aggressive, steady, defensive) sets its strength in battle, its losses, its
 *     plunder, and when its captain falls back from a battle it would likely lose. Three battles
 *     declined in a row and the employer ends the contract.
 *   - Every company has a named captain with a trait, a rank from its veterancy (Raw to Famed), and a
 *     record of battles, contracts and brigands beaten.
 *   - A garrison can be attacked (a sortie): a defensive company holds the walls best, and a lost
 *     sortie costs days of service.
 *   - A company can escort one of the house's mule trains: brigands (and corsairs, if the train takes
 *     passage) who fall on it fight the company instead, and the train loses nothing unless the
 *     company is beaten. A patrolling company hunts the worst band on the roads out of its city now
 *     and then: a bounty from the prince, and the road is quieter for three months.
 *   - A campaign won by its `swiftBy` day pays the bonus and two fifths more.
 *
 * Any dice come from rng.ts through roll(), and only when the toggle is on.
 */
import { POWER_NAMES, yearOf } from './content';
import { casualties, contractById, failContract } from './contracts';
import { edgesFrom, routeKey } from './map';
import { presetOf } from './modes';
import type {
  Battle, BattleKind, BattleSide, Captain, CaptainTrait, CompanyRecord, Contract, GameState, HouseId, Stance, Unit, War,
} from './types';
import {
  adjustFavour, cityName, earn, houseName, log, newId, roll, spend, strength, troopCount,
} from './world';
import { tell } from './world';

export function armiesOn(s: GameState): boolean {
  return presetOf(s).armies;
}

// ---------------------------------------------------------------------------------------------
// Stances, captains, ranks.

export interface StanceDef {
  id: Stance;
  name: string;
  /** Strength in a field battle (campaign engagements and clashes). */
  mul: number;
  /** Strength holding a garrison's walls against a sortie. */
  walls: number;
  /** Casualties, as a multiple of a steady company's. */
  losses: number;
  /** The captain falls back from a battle when the odds are below this (0: never). */
  withdraw: number;
  /** Plunder from a battle won. */
  loot: number;
  /** Extra engagements a campaign battle won counts for. */
  push: number;
  blurb: string;
}

export const STANCES: Record<Stance, StanceDef> = {
  aggressive: {
    id: 'aggressive', name: 'Aggressive', mul: 1.2, walls: 1.05, losses: 1.4, withdraw: 0, loot: 1.6, push: 1,
    blurb: 'Fights a fifth harder and never falls back: a campaign is won sooner and plunder is richer, but losses are two fifths heavier.',
  },
  steady: {
    id: 'steady', name: 'Steady', mul: 1, walls: 1, losses: 1, withdraw: 0.3, loot: 1, push: 0,
    blurb: 'The usual way of war. The captain falls back from a battle when the odds are worse than three in ten.',
  },
  defensive: {
    id: 'defensive', name: 'Defensive', mul: 0.85, walls: 1.3, losses: 0.6, withdraw: 0.45, loot: 0.6, push: 0,
    blurb: 'Losses are two fifths lighter and the walls of a garrison are held three tenths harder, but it fights the field weaker and falls back when the odds are under even.',
  },
};
export const STANCE_IDS: Stance[] = ['aggressive', 'steady', 'defensive'];

export interface TraitDef {
  id: CaptainTrait;
  name: string;
  blurb: string;
}

export const TRAITS: Record<CaptainTrait, TraitDef> = {
  bold: { id: 'bold', name: 'Bold', blurb: 'A tenth stronger in every battle.' },
  wary: { id: 'wary', name: 'Wary', blurb: 'Losses a quarter lighter, and a battle declined costs no favour.' },
  shrewd: { id: 'shrewd', name: 'Shrewd', blurb: 'Twice the plunder and bounty from every battle won.' },
  drillmaster: { id: 'drillmaster', name: 'Drillmaster', blurb: 'Half as much again veterancy from every battle.' },
  hunter: { id: 'hunter', name: 'Hunter', blurb: 'Three fifths stronger against brigands and corsairs, and finds them twice as often on patrol.' },
};
export const TRAIT_IDS: CaptainTrait[] = ['bold', 'wary', 'shrewd', 'drillmaster', 'hunter'];

/** Astorre, who has led the Charetty company since before 1460. */
export const ASTORRE: Captain = { name: 'Astorre', trait: 'bold' };

const CAPTAIN_NAMES = [
  'Thomas', 'Lionetto', 'Manoli', 'Cristoffels', 'Ochoa', 'Bartolomeo', 'Roberto', 'Giacomo', 'Guillaume', 'Hans',
  'Diego', 'Federico', 'Andrea', 'Jaume', 'Pieter', 'Ruy', 'Matthias', 'Benedetto', 'Antonello', 'Wouter',
];

export interface RankDef {
  name: string;
  /** Veterancy (0..1) from which the rank holds. */
  from: number;
  chevrons: number;
}

export const RANKS: RankDef[] = [
  { name: 'Raw', from: 0, chevrons: 0 },
  { name: 'Blooded', from: 0.1, chevrons: 1 },
  { name: 'Seasoned', from: 0.25, chevrons: 2 },
  { name: 'Veteran', from: 0.45, chevrons: 3 },
  { name: 'Famed', from: 0.7, chevrons: 4 },
];

export function rankOf(veterancy: number): RankDef {
  let r = RANKS[0];
  for (const k of RANKS) if (veterancy + 1e-9 >= k.from) r = k;
  return r;
}

/** The next rank and the veterancy it needs, or null at the top. */
export function nextRank(veterancy: number): RankDef | null {
  return RANKS.find(k => k.from > veterancy + 1e-9) ?? null;
}

export function stanceOf(u: Unit): Stance {
  return u.stance ?? 'steady';
}

export function traitOf(u: Unit): CaptainTrait | null {
  return u.captain?.trait ?? null;
}

export function emptyRecord(): CompanyRecord {
  return { won: 0, lost: 0, withdrawn: 0, contracts: 0, brigands: 0, loot: 0 };
}

function rec(u: Unit): CompanyRecord {
  if (!u.record) u.record = emptyRecord();
  return u.record;
}

/** A new captain for a company: a name its house is not already using, and a trait. Draws dice. */
export function newCaptain(s: GameState, owner: HouseId): Captain {
  const used = new Set(s.units.filter(x => x.owner === owner && x.captain).map(x => x.captain!.name));
  const free = CAPTAIN_NAMES.filter(n => !used.has(n));
  const list = free.length ? free : CAPTAIN_NAMES;
  const name = list[Math.floor(roll(s) * list.length)];
  const trait = TRAIT_IDS[Math.floor(roll(s) * TRAIT_IDS.length)];
  return { name, trait };
}

/** A rival's company by its house: ai.ts names it from the house's first word ("St's company"). */
const RIVAL_COMPANY: Partial<Record<HouseId, string>> = {
  stpol: 'The St Pol company', doria: 'The Doria company', vatachino: 'The Vatachino company', medici: 'The Medici company',
};

/** Give a company its captain, stance and record if it has none (armies only). */
export function armCompany(s: GameState, u: Unit): void {
  if (u.kind !== 'company') return;
  if (!u.captain && u.owner !== 'player' && RIVAL_COMPANY[u.owner] && / company$/.test(u.name)) u.name = RIVAL_COMPANY[u.owner]!;
  if (!u.captain) u.captain = u.name === 'Astorre\'s company' && u.owner === 'player' ? { ...ASTORRE } : newCaptain(s, u.owner);
  if (!u.stance) u.stance = 'steady';
  if (!u.record) u.record = emptyRecord();
}

/** The strength a company brings to a field battle, its stance and its captain's trait included. */
export function fieldStrength(u: Unit): number {
  return strength(u) * STANCES[stanceOf(u)].mul * (traitOf(u) === 'bold' ? 1.1 : 1);
}

function lossMul(u: Unit): number {
  return STANCES[stanceOf(u)].losses * (traitOf(u) === 'wary' ? 0.75 : 1);
}

function lootMul(u: Unit): number {
  return STANCES[stanceOf(u)].loot * (traitOf(u) === 'shrewd' ? 2 : 1);
}

/** Add veterancy, with the drillmaster's half again; returns the points gained (of a hundred). */
function season(u: Unit, add: number): number {
  const before = u.veterancy;
  u.veterancy = Math.min(1, u.veterancy + add * (traitOf(u) === 'drillmaster' ? 1.5 : 1));
  return Math.round((u.veterancy - before) * 1000) / 10;
}

// ---------------------------------------------------------------------------------------------
// Reports.

export const BATTLES_CAP = 30;

/** The rank a company won in a battle, as a note, or null. */
function rankNote(u: Unit, before: number): string | null {
  const a = rankOf(before);
  const b = rankOf(u.veterancy);
  return b.from > a.from ? `${u.name} is now ${b.name}.` : null;
}

function joinNotes(...notes: (string | null)[]): string | null {
  const n = notes.filter(Boolean);
  return n.length ? n.join(' ') : null;
}

/**
 * Record a battle the player's company fought (`a` is the player's side), with a chronicle entry that
 * links to the report. Battles between rivals are not reported: the house hears of them only by
 * their effects, as before.
 */
function report(s: GameState, b: Omit<Battle, 'id' | 'day'>): void {
  if (b.a.house !== 'player') return;
  const battle: Battle = { id: newId(s, 'b'), day: s.day, ...b };
  if (!s.battles) s.battles = [];
  s.battles.unshift(battle);
  if (s.battles.length > BATTLES_CAP) s.battles.length = BATTLES_CAP;
  log(s, 'contract', battleLine(battle), battle.result === 'won' ? 'good' : battle.result === 'lost' ? 'bad' : 'warn', battle.city);
  s.chronicle[0].battle = battle.id;
}

export const BATTLE_KIND_NAME: Record<BattleKind, string> = {
  engagement: 'Battle', clash: 'Clash of companies', sortie: 'Sortie', escort: 'Ambush', hunt: 'Hunt',
};

/** Where a battle was, in words. */
export function battlePlace(b: Battle): string {
  return b.road ? `on the road between ${cityName(b.road[0])} and ${cityName(b.road[1])}` : `at ${cityName(b.city)}`;
}

/** One sentence for the news. */
export function battleLine(b: Battle): string {
  const where = battlePlace(b);
  const losses = `${b.a.lost} of ${b.a.men} men lost`;
  const loot = b.loot > 0 ? `, ${b.loot} ducats taken` : '';
  if (b.result === 'withdrew') {
    return `${b.a.name} fell back ${where} rather than meet ${b.b.name} (${Math.round(b.b.strength)} against ${Math.round(b.a.strength)}): ${losses}.${b.note ? ` ${b.note}` : ''}`;
  }
  const verb = b.result === 'won' ? (b.kind === 'escort' || b.kind === 'hunt' ? 'beat off' : 'beat') : 'was beaten by';
  return `${BATTLE_KIND_NAME[b.kind]} ${where}: ${b.a.name} ${verb} ${b.b.name}, ${losses}${loot}.${b.note ? ` ${b.note}` : ''}`;
}

function side(u: Unit, s: GameState, fight: number): BattleSide {
  return { house: u.owner, name: u.name, strength: Math.round(fight), men: troopCount(u.troops), lost: 0 };
}

function foe(name: string, fight: number): BattleSide {
  return { house: null, name, strength: Math.round(fight), men: Math.max(10, Math.round(fight / 2.4)), lost: 0 };
}

function armyName(c: Contract): string {
  const p = c.enemy ? POWER_NAMES[c.enemy] ?? c.enemy : null;
  return p ? `the army of ${p}` : 'the enemy';
}

function progressText(c: Contract): string {
  return c.kind === 'garrison' ? `${c.progress} of ${c.needed} days served` : `${c.progress} of ${c.needed} engagements won`;
}

// ---------------------------------------------------------------------------------------------
// Campaigns, sorties and clashes (called from contracts.ts serveContracts when the toggle is on).

/** About one day in six on station brings a pitched battle. */
export const BATTLE_CHANCE = 0.18;
/** Engagements a battle won counts for (an aggressive company's push adds one). */
export const BATTLE_WORTH = 3;
/** A garrison is attacked about once in this many days. */
export const SORTIE_DAYS = 45;
/** Battles declined in a row before the employer ends the contract. */
export const WITHDRAW_LIMIT = 3;
/** A campaign won by `swiftBy` pays its bonus times this. */
export const SWIFT_BONUS = 1.4;

/** A day on station in a campaign: about one in six brings a battle (or the captain declines it). */
export function campaignDay(s: GameState, u: Unit, c: Contract, war: War, scale: number): void {
  if (roll(s) >= BATTLE_CHANCE) return;
  const st = STANCES[stanceOf(u)];
  const mine = fieldStrength(u);
  const enemy = war.strength * scale * (0.55 + roll(s) * 0.5);
  const odds = mine / (mine + enemy * 0.85);
  const a = side(u, s, mine);
  const b = foe(armyName(c), enemy);
  const vet0 = u.veterancy;
  const r = rec(u);
  if (odds < st.withdraw) {
    a.lost = casualties(s, u, 0.004 * lossMul(u));
    c.withdrawals = (c.withdrawals ?? 0) + 1;
    r.withdrawn += 1;
    const wary = traitOf(u) === 'wary';
    if (u.owner === 'player' && !wary) adjustFavour(s, c.employer, -2);
    const broken = c.withdrawals >= WITHDRAW_LIMIT;
    report(s, {
      kind: 'engagement', city: c.city, road: null, a, b, result: 'withdrew', unitId: u.id, stance: stanceOf(u), odds,
      veterancy: 0, loot: 0, standing: broken ? -4 : 0, progress: progressText(c),
      note: broken
        ? `${POWER_NAMES[c.employer] ?? c.employer} will not pay a company that will not fight: the condotta is ended.`
        : `${WITHDRAW_LIMIT - c.withdrawals} more and ${POWER_NAMES[c.employer] ?? c.employer} ends the condotta.`,
    });
    if (broken) failContract(s, c, u, `${u.name} declined ${WITHDRAW_LIMIT} battles in a row.`);
    return;
  }
  c.withdrawals = 0;
  const won = roll(s) < odds;
  let loot = 0;
  let vet = 0;
  if (won) {
    c.progress = Math.min(c.needed, c.progress + BATTLE_WORTH + st.push);
    vet = season(u, 0.04);
    a.lost = casualties(s, u, 0.012 * lossMul(u));
    b.lost = Math.round(b.men * 0.14);
    loot = Math.round(enemy * 0.12 * (0.5 + roll(s)) * lootMul(u));
    if (loot > 0) earn(s, u.owner, loot, 'condotte');
    r.won += 1;
    r.loot += loot;
  } else {
    vet = season(u, 0.01);
    a.lost = casualties(s, u, 0.045 * lossMul(u));
    b.lost = Math.round(b.men * 0.05);
    r.lost += 1;
  }
  const routed = strength(u) < u.startStrength / 3 || troopCount(u.troops) === 0;
  report(s, {
    kind: 'engagement', city: c.city, road: null, a, b, result: won ? 'won' : 'lost', unitId: u.id, stance: stanceOf(u), odds,
    veterancy: vet, loot, standing: routed ? -4 : 0, progress: progressText(c),
    note: joinNotes(rankNote(u, vet0), routed ? `${u.name} is cut to pieces and breaks: the condotta is lost.` : null),
  });
}

/** A day of a garrison on station: now and then a sortie against it. */
export function garrisonDay(s: GameState, u: Unit, c: Contract): void {
  if (roll(s) >= 1 / SORTIE_DAYS) return;
  const st = STANCES[stanceOf(u)];
  const mine = strength(u) * st.walls * (traitOf(u) === 'bold' ? 1.1 : 1);
  const enemy = c.minStrength * (0.4 + roll(s) * 0.8);
  const odds = mine / (mine + enemy * 0.85);
  const a = side(u, s, mine);
  const b = foe(c.enemy ? `raiders from ${POWER_NAMES[c.enemy] ?? c.enemy}` : 'raiders', enemy);
  const vet0 = u.veterancy;
  const r = rec(u);
  const won = roll(s) < odds;
  let loot = 0;
  let vet = 0;
  if (won) {
    vet = season(u, 0.02);
    a.lost = casualties(s, u, 0.008 * lossMul(u));
    b.lost = Math.round(b.men * 0.15);
    loot = Math.round(enemy * 0.1 * (0.5 + roll(s)) * lootMul(u));
    if (loot > 0) earn(s, u.owner, loot, 'condotte');
    r.won += 1;
    r.loot += loot;
  } else {
    vet = season(u, 0.005);
    a.lost = casualties(s, u, 0.035 * lossMul(u));
    b.lost = Math.round(b.men * 0.05);
    c.progress = Math.max(0, c.progress - 6);
    r.lost += 1;
  }
  const routed = strength(u) < u.startStrength / 3 || troopCount(u.troops) === 0;
  report(s, {
    kind: 'sortie', city: c.city, road: null, a, b, result: won ? 'won' : 'lost', unitId: u.id, stance: stanceOf(u), odds,
    veterancy: vet, loot, standing: routed ? -4 : 0, progress: progressText(c),
    note: joinNotes(rankNote(u, vet0), won ? null : 'Six days of service are lost to the repairs.', routed ? `${u.name} breaks: the garrison is lost.` : null),
  });
  if (routed) failContract(s, c, u, `${u.name} was driven from the walls.`);
}

/**
 * Two companies in the pay of the two sides of a war, in one city. The weaker may fall back if its
 * stance says so, leaving the other the field (an engagement won); otherwise they fight.
 */
export function clash(s: GameState, x: Unit, y: Unit, cx: Contract, cy: Contract): void {
  // The player's company is side a of the report.
  const [a, b, ca, cb] = y.owner === 'player' ? [y, x, cy, cx] : [x, y, cx, cy];
  const ma = fieldStrength(a);
  const mb = fieldStrength(b);
  const oddsA = ma / (ma + mb);
  const sa = side(a, s, ma);
  const sb = side(b, s, mb);
  const va = a.veterancy;
  // The weaker side's captain may decline the battle.
  const weak = oddsA < 0.5 ? a : b;
  const weakOdds = weak === a ? oddsA : 1 - oddsA;
  if (weakOdds < STANCES[stanceOf(weak)].withdraw) {
    const held = weak === a ? cb : ca;
    held.progress = Math.min(held.needed, held.progress + 1);
    const lost = casualties(s, weak, 0.006 * lossMul(weak));
    if (weak === a) sa.lost = lost; else sb.lost = lost;
    rec(weak).withdrawn += 1;
    report(s, {
      kind: 'clash', city: ca.city, road: null, a: sa, b: sb, result: weak === a ? 'withdrew' : 'won', unitId: a.id, stance: stanceOf(a), odds: oddsA,
      veterancy: 0, loot: 0, standing: 0, progress: progressText(ca),
      note: weak === a ? `${a.name} kept out of ${b.name}'s way.` : `${b.name} would not stand, and fell back.`,
    });
    return;
  }
  const aWins = roll(s) < oddsA;
  const [w, l, cw, cl] = aWins ? [a, b, ca, cb] : [b, a, cb, ca];
  const wl = casualties(s, w, 0.02 * lossMul(w));
  const ll = casualties(s, l, 0.07 * lossMul(l));
  cw.progress = Math.min(cw.needed, cw.progress + 2);
  const vet = season(w, 0.03);
  rec(w).won += 1;
  rec(l).lost += 1;
  const loot = Math.round(strength(l) * 0.15 * lootMul(w));
  if (loot > 0) earn(s, w.owner, loot, 'condotte');
  rec(w).loot += loot;
  sa.lost = aWins ? wl : ll;
  sb.lost = aWins ? ll : wl;
  const routed = strength(l) < l.startStrength / 3;
  if (routed) {
    s.houses[w.owner].stats.battlesWon += 1;
    failContract(s, cl, l, `${l.name} was routed by ${w.name}.`);
  }
  report(s, {
    kind: 'clash', city: ca.city, road: null, a: sa, b: sb, result: aWins ? 'won' : 'lost', unitId: a.id, stance: stanceOf(a), odds: oddsA,
    veterancy: aWins ? vet : 0, loot: aWins ? loot : 0, standing: routed ? (aWins ? 0 : -4) : 0, progress: progressText(ca),
    note: joinNotes(
      rankNote(a, va),
      routed ? (l === a ? `${a.name} is routed: the condotta is lost.` : `${l.name} of ${houseName(s, l.owner)} breaks and runs.`) : null,
    ),
  });
}

/** Note a campaign won early: the bonus to pay, and the words for the chronicle. */
export function swiftBonus(s: GameState, c: Contract): { bonus: number; swift: boolean } {
  const swift = armiesOn(s) && c.kind === 'campaign' && c.swiftBy !== undefined && s.day <= c.swiftBy;
  return { bonus: swift ? Math.round(c.bonus * SWIFT_BONUS) : c.bonus, swift };
}

/** Days a campaign is given, after its deadline to arrive, to be won swiftly. */
export function swiftDays(c: Contract): number {
  return Math.round(c.needed * 3);
}

// ---------------------------------------------------------------------------------------------
// The day's army work (tick.ts, after movement): captains, escorts, patrols' hunts.

export function armiesDay(s: GameState): void {
  for (const u of s.units) if (u.kind === 'company' && !u.captain) armCompany(s, u);
  syncEscorts(s);
  hunts(s);
}

/** The company escorting this train, if any. */
export function escortOf(s: GameState, train: Unit): Unit | undefined {
  return s.units.find(x => x.kind === 'company' && x.task.kind === 'escort' && x.task.unitId === train.id && troopCount(x.troops) > 0);
}

/** An escort rides with its train: where the train is, the company is. */
function syncEscorts(s: GameState): void {
  for (const u of s.units) {
    if (u.kind !== 'company' || u.task.kind !== 'escort') continue;
    const id = u.task.unitId;
    const t = s.units.find(x => x.id === id);
    if (!t || t.owner !== u.owner || troopCount(u.troops) === 0) {
      u.task = { kind: 'none' };
      tell(s, u.owner, 'fleet', `${u.name} has no train to escort and waits for orders.`, 'info', u.at ?? u.to ?? undefined);
      continue;
    }
    if (t.passage && t.to && !u.passage) {
      // The men's passage, once a leg, at the fare a company taking ship pays by the day.
      spend(s, u.owner, troopCount(u.troops) * 0.25 * t.legDays, 'passage');
    }
    u.at = t.at;
    u.from = t.from;
    u.to = t.to;
    u.progress = t.progress;
    u.legDays = t.legDays;
    u.passage = t.passage;
    u.path = [];
    u.route = null;
  }
}

/**
 * Brigands (or corsairs) fall on a train its company escorts: the band is bigger than one that
 * robs a lone train, and fights the company. Returns true if the train is safe.
 */
export function escortFight(s: GameState, esc: Unit, train: Unit, sea: boolean, raid: number): boolean {
  const band = raid * 1.5;
  const mine = strength(esc) * (traitOf(esc) === 'hunter' ? 1.6 : 1);
  const odds = mine / (mine + band * 2);
  const a = side(esc, s, mine);
  const b = foe(sea ? 'corsairs' : 'brigands', band);
  const vet0 = esc.veterancy;
  const r = rec(esc);
  const won = roll(s) < odds;
  let loot = 0;
  let vet = 0;
  if (won) {
    vet = season(esc, 0.015);
    a.lost = casualties(s, esc, 0.01 * lossMul(esc));
    b.lost = Math.round(b.men * 0.4);
    loot = Math.round(band * (0.6 + roll(s)) * (traitOf(esc) === 'shrewd' ? 2 : 1));
    if (loot > 0) earn(s, esc.owner, loot, 'condotte');
    r.brigands += 1;
    r.won += 1;
    r.loot += loot;
  } else {
    a.lost = casualties(s, esc, 0.05 * lossMul(esc));
    b.lost = Math.round(b.men * 0.1);
    r.lost += 1;
  }
  report(s, {
    kind: 'escort', city: train.from!, road: [train.from!, train.to!], a, b, result: won ? 'won' : 'lost', unitId: esc.id, stance: stanceOf(esc), odds,
    veterancy: vet, loot, standing: 0, progress: null,
    note: joinNotes(rankNote(esc, vet0), won ? `${train.name} goes on untouched.` : `${train.name} must fend for itself.`),
  });
  return won;
}

/** The danger on a road today, as legDanger reads it before patrols and difficulty. */
function roadDanger(s: GameState, a: string, b: string, base: number): number {
  const extra = s.routeDanger[routeKey(a, b)];
  return base + (extra && extra.until > s.day ? extra.add : 0);
}

/** Patrolling companies hunt the worst band on the roads out of their city, now and then. */
function hunts(s: GameState): void {
  for (const u of s.units) {
    if (u.kind !== 'company' || u.task.kind !== 'patrol' || !u.at || troopCount(u.troops) === 0) continue;
    const hunter = traitOf(u) === 'hunter';
    if (roll(s) >= (hunter ? 1 / 12 : 1 / 25)) continue;
    const at = u.at;
    let best: { to: string; danger: number; base: number } | null = null;
    for (const e of edgesFrom(at)) {
      const d = roadDanger(s, at, e.to, e.route.danger);
      if (!best || d > best.danger || (d === best.danger && e.to < best.to)) best = { to: e.to, danger: d, base: e.route.danger };
    }
    if (!best || best.danger < 0.005) continue;
    const year = yearOf(s.day);
    const band = (8 + roll(s) * 30) * (1 + (year - 1460) * 0.03);
    const mine = strength(u) * (hunter ? 1.6 : 1);
    const odds = mine / (mine + band * 2);
    const a = side(u, s, mine);
    const b = foe('brigands', band);
    const vet0 = u.veterancy;
    const r = rec(u);
    const won = roll(s) < odds;
    let loot = 0;
    let vet = 0;
    const power = s.cities[at].power;
    if (won) {
      vet = season(u, 0.015);
      a.lost = casualties(s, u, 0.008 * lossMul(u));
      b.lost = Math.round(b.men * 0.5);
      loot = Math.round(band * 1.2 * (traitOf(u) === 'shrewd' ? 2 : 1));
      earn(s, u.owner, loot, 'condotte');
      if (u.owner === 'player') adjustFavour(s, power, 1);
      // The road is quieter for three months: a paid band on it is scattered.
      const k = routeKey(at, best.to);
      const cur = s.routeDanger[k];
      if (cur && cur.until > s.day && cur.add > 0) delete s.routeDanger[k];
      else s.routeDanger[k] = { add: -best.base * 0.6, until: s.day + 90 };
      r.brigands += 1;
      r.won += 1;
      r.loot += loot;
    } else {
      a.lost = casualties(s, u, 0.04 * lossMul(u));
      b.lost = Math.round(b.men * 0.1);
      r.lost += 1;
    }
    report(s, {
      kind: 'hunt', city: at, road: [at, best.to], a, b, result: won ? 'won' : 'lost', unitId: u.id, stance: stanceOf(u), odds,
      veterancy: vet, loot, standing: 0, progress: null,
      note: joinNotes(
        rankNote(u, vet0),
        won ? `${POWER_NAMES[power] ?? power} pays a bounty, and the road to ${cityName(best.to)} is quieter for three months.` : null,
      ),
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Orders (actions.ts).

/** Why a company cannot escort this train, or null. */
export function escortRefusal(s: GameState, u: Unit, trainId: string | null): string | null {
  if (u.kind !== 'company') return 'Only a company escorts.';
  if (trainId === null) return u.task.kind === 'escort' ? null : 'Not escorting.';
  if (u.task.kind === 'contract') return 'Under contract: it serves, it does not escort.';
  if (u.task.kind === 'escort' && u.task.unitId === trainId) return 'Already escorting that train.';
  if (troopCount(u.troops) === 0) return 'The company has no men.';
  const t = s.units.find(x => x.id === trainId);
  if (!t || t.owner !== u.owner) return 'No such train of yours.';
  if (t.kind !== 'mule') return 'A company escorts mule trains.';
  if (!u.at || u.at !== t.at) return `${u.name} and ${t.name} must stand in the same city.`;
  const other = escortOf(s, t);
  if (other && other.id !== u.id) return `${other.name} already escorts ${t.name}.`;
  return null;
}

export function contractOfUnit(s: GameState, u: Unit): Contract | undefined {
  return u.task.kind === 'contract' ? contractById(s, u.task.contractId) : undefined;
}
