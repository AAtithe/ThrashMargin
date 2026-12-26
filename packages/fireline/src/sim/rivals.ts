/**
 * Rivalries and intercepted orders (fireline-heroes-design.md §5 D4), behind `setup.generalCommand`.
 *
 * - Rivals (GENERAL_RIVALS): Hale and Kade, Voss and Ilse. A side whose units kill the field General
 *   of a side fighting under its doctrine General's rival has its own signature power ready at once, and
 *   the rival's set back DOCTRINE_RIVAL_SETBACK (credit in tick.ts calls `rivalKill`).
 * - Intercepted orders: the computer commits an aimed signature power (DOCTRINE_COMMITTED) a minute
 *   ahead (`commitPlan`, from aiDoctrine.ts): `PlayerState.sigPlan` holds the power, the point and the
 *   tick it will be called. Every enemy side with a working Intelligence Centre reads it (`read`, a bit per
 *   side), at the commitment or any second before the call, and is told what is coming and where; a Feint
 *   is named as one, and its phantoms are seen through by every side that read it (doctrine.ts).
 *
 * Nothing here runs without the command, and migrateState drops the plans without it. Pure: no
 * Math.random, no clock.
 */
import { doctrineOn, isDoctrinePower, signatureOf } from './doctrine';
import { DOCTRINE_COMMIT_TICKS, DOCTRINE_PLAN_GRACE, DOCTRINE_RIVAL_SETBACK, GENERAL_IDS, GENERAL_RIVALS, GENERALS, POWERS, type GeneralId, type Owner, type SupportPower } from './rules';
import { isEnemy, sidesOf } from './sides';
import { tell } from './state';
import { workingIntel } from './structures';
import type { GameState } from './types';

const isGeneralId = (g: unknown): g is GeneralId => typeof g === 'string' && (GENERAL_IDS as string[]).includes(g);
const secs = (ticks: number): number => Math.round(ticks / 10);

/** This side's doctrine General, with the command on; else null. */
function generalWith(s: GameState, o: Owner): GeneralId | null {
  const g = s.players[o]?.general;
  return doctrineOn(s) && isGeneralId(g) ? g : null;
}

/** True when side `a`'s General is the rival of side `b`'s. */
export function rivals(s: GameState, a: Owner, b: Owner): boolean {
  const ga = generalWith(s, a);
  const gb = generalWith(s, b);
  return !!ga && !!gb && GENERAL_RIVALS[ga] === gb;
}

/**
 * credit's part (tick.ts) when a field General is killed: if the killer's side fights under the rival
 * of the fallen General's side, its signature power is ready at once and the rival's set back.
 */
export function rivalKill(s: GameState, by: Owner, victim: Owner): void {
  if (by === victim || !isEnemy(s, by, victim) || !rivals(s, by, victim)) return;
  const mine = signatureOf(s, by);
  const theirs = signatureOf(s, victim);
  const me = GENERALS[generalWith(s, by)!].name;
  const them = GENERALS[generalWith(s, victim)!].name;
  if (s.powers) {
    if (mine && s.powers[by]) s.powers[by] = { ...s.powers[by], [mine]: 0 };
    if (theirs && s.powers[victim]) s.powers[victim] = { ...s.powers[victim], [theirs]: (s.powers[victim]![theirs] ?? 0) + DOCTRINE_RIVAL_SETBACK };
  }
  tell(s, by, `${me} has beaten his old rival: ${them}'s field General is down. ${mine ? `${POWERS[mine].name} is ready now.` : ''}`.trim(), 'good');
  tell(s, victim, `Our field General has fallen to ${me}, ${them}'s old rival. ${theirs ? `${POWERS[theirs].name} is set back ${secs(DOCTRINE_RIVAL_SETBACK)} seconds.` : ''}`.trim(), 'bad');
}

/** The bits of the enemy sides of `owner` that have a working Intelligence Centre now. */
function readers(s: GameState, owner: Owner): number {
  let bits = 0;
  for (const o of sidesOf(s)) if (o !== owner && isEnemy(s, owner, o) && workingIntel(s, o).length > 0) bits |= 1 << o;
  return bits;
}

/** What side `o` hears when it reads this plan. */
function intercepted(s: GameState, owner: Owner, plan: NonNullable<GameState['players'][number]['sigPlan']>): string {
  const g = generalWith(s, owner);
  const name = g ? GENERALS[g].name : 'The enemy General';
  const left = Math.max(0, plan.at - s.tick);
  const what = POWERS[plan.power].name;
  const tail = plan.power === 'feint' ? ' It is a Feint: the tanks will be phantoms.' : '';
  return `Intercepted orders: ${name} will call ${what} in about ${secs(left)} seconds, at the point marked on the map.${tail}`;
}

/** Whoever reads the plan now (a working Intelligence Centre) and had not, hears of it. */
function readPlan(s: GameState, owner: Owner): void {
  const plan = s.players[owner].sigPlan;
  if (!plan) return;
  const now = readers(s, owner) & ~plan.read;
  if (!now) return;
  const next = { ...plan, read: plan.read | now };
  s.players[owner].sigPlan = next;
  for (const o of sidesOf(s)) if (now & (1 << o)) tell(s, o, intercepted(s, owner, next), 'info');
}

/** The bits of the sides that read this side's committed plan for this power (0 without one). */
export function planRead(s: GameState, owner: Owner, power: SupportPower): number {
  const plan = s.players[owner]?.sigPlan;
  return plan && plan.power === power ? plan.read : 0;
}

/** The computer commits its signature power to this point, to be called DOCTRINE_COMMIT_TICKS from now (aiDoctrine.ts). */
export function commitPlan(s: GameState, owner: Owner, power: SupportPower, x: number, y: number): void {
  s.players[owner].sigPlan = { power, x, y, at: s.tick + DOCTRINE_COMMIT_TICKS, read: 0 };
  readPlan(s, owner);
}

/** Once a tick, from doctrineStep: a plan read by a new Intelligence Centre (checked every second), and plans gone stale given up. */
export function planStep(s: GameState): void {
  for (const o of sidesOf(s)) {
    const plan = s.players[o].sigPlan;
    if (!plan) continue;
    if (s.tick > plan.at + DOCTRINE_PLAN_GRACE || signatureOf(s, o) !== plan.power) {
      delete s.players[o].sigPlan;
      continue;
    }
    if (s.tick % 10 === 0) readPlan(s, o);
  }
}

/** The committed plans side `viewer` has read, for the screen's markers. */
export function plansReadBy(s: GameState, viewer: Owner): { owner: Owner; power: SupportPower; x: number; y: number; left: number }[] {
  const out: { owner: Owner; power: SupportPower; x: number; y: number; left: number }[] = [];
  for (const o of sidesOf(s)) {
    const plan = s.players[o]?.sigPlan;
    if (plan && (plan.read & (1 << viewer)) !== 0) out.push({ owner: o, power: plan.power, x: plan.x, y: plan.y, left: Math.max(0, plan.at - s.tick) });
  }
  return out;
}

/** migrateDoctrine's part: a plan is kept only with the command, for the side's own signature power, on the map, with whole ticks and a bit per side. */
export function migratePlans(out: GameState): void {
  if (!out.players.some(p => p.sigPlan !== undefined)) return;
  const n = out.players.length;
  out.players = out.players.map(p => {
    if (p.sigPlan === undefined) return p;
    const f = p.sigPlan as unknown as Record<string, unknown>;
    const ok =
      doctrineOn(out) &&
      !!f &&
      typeof f === 'object' &&
      typeof f.power === 'string' &&
      isDoctrinePower(f.power as SupportPower) &&
      signatureOf(out, p.owner) === f.power &&
      Number.isFinite(f.x) && Number.isFinite(f.y) && (f.x as number) >= 0 && (f.y as number) >= 0 && (f.x as number) < out.mapW && (f.y as number) < out.mapH &&
      Number.isInteger(f.at) && (f.at as number) >= 0 &&
      Number.isInteger(f.read) && (f.read as number) >= 0 && (f.read as number) < 2 ** n;
    const c = { ...p };
    if (ok) c.sigPlan = { power: f.power as SupportPower, x: f.x as number, y: f.y as number, at: f.at as number, read: f.read as number };
    else delete c.sigPlan;
    return c;
  });
}
