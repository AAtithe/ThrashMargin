/**
 * A battle on ground of its own (dalegarth-design.md, D9): one engine for every field, and for a field handed over. Pure:
 * whole numbers, dice from `Field.rng`, and any number of ticks at once the same as one by one. SLOT: the builder of the
 * battle replaces the bodies; the names and what they promise are what the others build on.
 */
import type { Field, FieldId, FieldOrder, FieldSide, GameState, Own } from './types';

export interface Host {
  own: readonly Own[];
  seed: number;
  difficulty: GameState['setup']['difficulty'];
  /** Practice at the butts, 0 to 100. */
  practice: number;
  /** Bosworth: the crown is in play; what Lathom thinks of you, 0 to 100; and the state you come in, 0 to 100 each. */
  open: boolean;
  trust: number;
  wind: number;
  heart: number;
  /** Came late to it. */
  late: boolean;
}
export const TICKS_MOST = 7200;
/** The field as it stands before the first tick. Your companies are party 0, in the order of `own` and with its ids. */
export function newField(id: FieldId, h: Host): Field {
  return { id, tick: 0, rng: h.seed, parties: [{ key: 'you', name: 'Yours', side: 0, captain: null }], companies: h.own.map((o, i) => ({ id: o.id, party: 0, name: o.name, arm: o.arm, men: o.men, began: o.men, heart: 70, wind: 100, x: 1000, y: 1000 + i * 600, face: 0, files: 10, order: { do: 'hold' }, state: 'stand', foe: -1, shafts: 0, since: 0, turned: false })), said: [], marks: {}, handed: false, won: null };
}
export const copyField = (f: Field): Field => ({ ...f, parties: f.parties.map(p => ({ ...p, captain: p.captain && { ...p.captain } })), companies: f.companies.map(c => ({ ...c })), said: f.said.slice(), marks: { ...f.marks } });
/** Why an order cannot be given on this field, in words for the screen, or null. */
export const orderRefusal = (f: Field, o: FieldOrder): string | null => (f.won !== null ? 'It is over.' : f.handed ? 'Your captain has the field.' : o ? null : 'That is not an order.');
/** An order that has not been refused, on a draft. */
export function giveOrder(f: Field, o: FieldOrder): void {
  if (o.do === 'company') f.companies.find(c => c.id === o.id)!.order = o.order;
}
/** So many ticks of it, on a draft. Stops when it is over. */
export function fight(f: Field, ticks: number): void {
  for (let i = 0; i < ticks && f.won === null; i++) if (++f.tick >= 100) f.won = 0;
}
/** Sir William: how likely he is to do as he is told, 0 to 100, and why, in a sentence. Null on any other field. */
export const heeds = (_f: Field, _say: 'go' | 'wait' | 'home'): { odds: number; why: string } | null => null;
/** A field as a save keeps it. */
export const fieldShape = (f: Field): boolean => Array.isArray(f.companies) && Array.isArray(f.parties) && Array.isArray(f.said) && !!f.marks && Number.isInteger(f.tick) && Number.isInteger(f.rng);
export const wonBy = (f: Field): FieldSide | null => f.won;
