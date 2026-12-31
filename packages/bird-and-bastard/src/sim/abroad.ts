/**
 * What a dale has to know of men who are away from it, on a field or on the road, whether or not the rules of either are here (wings.ts): whether the
 * clock waits for them, how they are copied, whether a save of them is whole, and which orders are for them. What they do is battle.ts, host.ts and bosworth.ts.
 */
import { GIVEN, MARCH_DAYS, PACES } from './roadrules';
import { wing } from './wings';
import type { Ending, Field, GameAction, GameState, Homeward, March, Own } from './types';

export type AwayOrder = Extract<GameAction, { type: 'MUSTER' | 'MARCH' | 'FIELD' | 'FIGHT' | 'HAND_OVER' | 'LEAVE' }>;
const ORDERS: readonly string[] = ['MUSTER', 'MARCH', 'FIELD', 'FIGHT', 'HAND_OVER', 'LEAVE'];
export const isFieldOrder = (a: GameAction): a is AwayOrder => ORDERS.includes(a.type);
export const FIGHT_MOST = 600;

/** The muster has been called, and waits for an answer. */
export const mustering = (s: GameState): boolean => (s.saga?.marks.muster ?? 0) === 1;
/** The dale's clock waits: on the muster, on the road, or on a field. */
export const away = (s: GameState): boolean => !!s.field || !!s.march || mustering(s);

export const cloneOwn = (l: readonly Own[]): Own[] => l.map(c => ({ ...c, from: c.from.map(([b, n]): [number, number] => [b, n]) }));
export const copyHomeward = (l: readonly Homeward[]): Homeward[] => l.map(h => ({ ...h, from: h.from.map(([b, n]): [number, number] => [b, n]) }));
export const copyMarch = (m: March): March => ({ ...m, companies: cloneOwn(m.companies), paces: m.paces.slice(), said: m.said.slice() });
export const copyEnding = (e: Ending): Ending => ({ ...e, companies: cloneOwn(e.companies), land: e.land.slice() });
export const copyField = (f: Field): Field => ({ ...f, parties: f.parties.map(p => ({ ...p, captain: p.captain && { ...p.captain } })), companies: f.companies.map(c => ({ ...c })), said: f.said.slice(), marks: { ...f.marks } });

/** A field as a save keeps it. */
export const fieldShape = (f: Field): boolean => Array.isArray(f.companies) && Array.isArray(f.parties) && Array.isArray(f.said) && !!f.marks && Number.isInteger(f.tick) && Number.isInteger(f.rng);
const whole = (...n: unknown[]): boolean => n.every(Number.isSafeInteger);
const count = (...n: unknown[]): boolean => n.every(x => Number.isSafeInteger(x) && (x as number) >= 0);
/** Men by the cottage they are of: a cottage that is there, or was once (one may be burnt or pulled down while they are away), and at least one man of each. */
export const rowsShape = (s: GameState, l: unknown): boolean => Array.isArray(l) && l.every((r: unknown) => Array.isArray(r) && r.length === 2 && whole(r[0], r[1]) && r[0] > 0 && r[0] < s.nextId && r[1] > 0);
export const ownShape = (s: GameState, l: unknown): boolean => Array.isArray(l) && l.every(c => c && whole(c.id, c.fed, c.forge, c.gate) && count(c.manor, c.men, c.went) && c.manor < (s.realm?.owner.length ?? 0) && c.men <= c.went && ['bill', 'bow', 'horse', 'arms'].includes(c.arm) && typeof c.name === 'string' && rowsShape(s, c.from) && c.from.reduce((n: number, r: number[]) => n + r[1], 0) <= c.went);
const has = (o: object, k: unknown): boolean => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const marchShape = (s: GameState, m: March): boolean => ownShape(s, m.companies) && Array.isArray(m.said) && Array.isArray(m.paces) && whole(m.miles) && count(m.day, m.bread, m.ponies, m.strayed, m.feet, m.heart) && m.day <= MARCH_DAYS && m.paces.every(p => has(PACES, p));
/** What the saga keeps of men away, as a save has it. */
export function awayShape(s: GameState): boolean {
  const g = s.saga!;
  if (g.host !== undefined && !ownShape(s, g.host)) return false;
  if (g.fields !== undefined && !(Array.isArray(g.fields) && g.fields.every(f => f && count(f.year, f.went, f.dead) && f.dead <= f.went))) return false;
  if (g.homeward !== undefined && !(Array.isArray(g.homeward) && g.homeward.every(h => h && count(h.at, h.kept, h.arms, h.timber, h.bread, h.ponies, h.lost) && rowsShape(s, h.from)))) return false;
  if (g.ending !== undefined && !(g.ending && has(GIVEN, g.ending.key) && ownShape(s, g.ending.companies) && Array.isArray(g.ending.land) && g.ending.land.every(x => count(x) && x < s.realm!.owner.length) && count(g.ending.pence))) return false;
  return !s.field || (s.field.id === 'bosworth' ? !!s.march : !!g.host);
}

/** Why an order for men who are away cannot be given, or null. */
export function fieldRefusal(s: GameState, a: AwayOrder): string | null {
  if (a.type === 'MUSTER') return !mustering(s) ? 'Nobody has been called.' : a.send === null ? null : wing('field').sentRefusal(s, a.send);
  if (a.type === 'MARCH') return !s.march || s.field ? 'You are not on the road.' : has(PACES, a.pace) ? null : 'That is not a pace.';
  if (!s.field) return 'There is no field.';
  if (a.type === 'FIELD') return wing('field').orderRefusal(s.field, a.order);
  if (a.type === 'LEAVE') return s.field.won === null ? 'It is not over.' : null;
  if (s.field.won !== null) return 'It is over.';
  if (a.type === 'HAND_OVER') return s.field.handed ? 'Your captain has the field.' : null;
  return Number.isInteger(a.ticks) && a.ticks >= 1 && a.ticks <= FIGHT_MOST ? null : 'Not a length of time.';
}
