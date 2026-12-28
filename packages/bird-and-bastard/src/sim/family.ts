/** The head of the house, his kin and his heirs (dalegarth-design.md §5). Nothing here acts without `family`. */
import type { Family, GameState, Person, School } from './types';

export interface Trait { id: string; name: string; does: string }
/** Twelve, each worth a small stated effect. */
export const TRAITS: readonly Trait[] = [];
export const SCHOOLS: Record<School, { label: string; does: string; cost: number }> = {
  land: { label: 'Land', does: '', cost: 0 }, law: { label: 'Law', does: '', cost: 0 }, arms: { label: 'Arms', does: '', cost: 0 },
};
/** The family as it stands on the first day. */
export const newFamily = (rng: number): Family => ({
  people: [{ id: 1, name: 'Nicholas', sex: 'm', born: 1322, died: 0, of: 0, wed: { at: 0, to: 'Constance of Austhwaite' }, traits: [], school: null }],
  next: 2, rng, head: 1, health: 90, ward: null, heads: [{ id: 1, from: 1345, to: 0, end: '' }],
});
export const copyFamily = (f: Family): Family => ({ ...f, people: f.people.map(p => ({ ...p })), heads: f.heads.map(h => ({ ...h })) });
export const headOf = (s: GameState): Person | null => s.family?.people.find(p => p.id === s.family!.head) ?? null;
/** Who would succeed today, or null when it would pass to a cousin. */
export const heirOf = (_s: GameState): Person | null => null;
/** How much of something the head's traits and schooling add, in hundredths: 0 without a family, so that every reader is what it was. */
export const headGives = (_s: GameState, _what: string): number => 0;
export const schoolRefusal = (_s: GameState, _person: number, _school: School): string | null => 'There is nobody of an age to be schooled.';
export function sendToSchool(s: GameState, person: number, school: School): void { s.family!.people.find(p => p.id === person)!.school = school; }
/** The family's year, at each Lady Day. On a draft. */
export function familyYear(_s: GameState): void { /* D8 */ }
/** Who would be married if a match were made today. */
export const matchOf = (_s: GameState): Person | null => null;
