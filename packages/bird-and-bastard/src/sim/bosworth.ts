/**
 * From the dale to the field and home again (dalegarth-design.md, D9): the two smaller fields, the muster, the march, and
 * the endings. SLOT: the builder of the story replaces the bodies; the names and what they promise stand.
 */
import { copyField, fight, giveOrder, orderRefusal } from './battle';
import type { Ending, EndingKey, GameAction, GameState, March, Own } from './types';

export type AwayOrder = Extract<GameAction, { type: 'MUSTER' | 'MARCH' | 'FIELD' | 'FIGHT' | 'HAND_OVER' | 'LEAVE' }>;
const ORDERS: readonly string[] = ['MUSTER', 'MARCH', 'FIELD', 'FIGHT', 'HAND_OVER', 'LEAVE'];
export const isFieldOrder = (a: GameAction): a is AwayOrder => ORDERS.includes(a.type);
export const MARCH_DAYS = 6;
export const FIGHT_MOST = 600;

/** The muster has been called, and waits for an answer. */
export const mustering = (s: GameState): boolean => (s.saga?.marks.muster ?? 0) === 1;
/** The dale's clock waits: on the muster, on the road, or on a field. */
export const away = (s: GameState): boolean => !!s.field || !!s.march || mustering(s);
export const copyMarch = (m: March): March => ({ ...m, companies: m.companies.map(c => ({ ...c, from: c.from.map(([b, n]) => [b, n]) })), paces: m.paces.slice(), said: m.said.slice() });
export const marchShape = (m: March): boolean => Array.isArray(m.companies) && Array.isArray(m.said) && Array.isArray(m.paces) && Number.isInteger(m.day);

export function fieldRefusal(s: GameState, a: AwayOrder): string | null {
  if (a.type === 'MUSTER') return mustering(s) ? null : 'Nobody has been called.';
  if (a.type === 'MARCH') return s.march && !s.field ? null : 'You are not on the road.';
  if (!s.field) return 'There is no field.';
  if (a.type === 'FIELD') return orderRefusal(s.field, a.order);
  if (a.type === 'LEAVE') return s.field.won === null ? 'It is not over.' : null;
  if (s.field.won !== null) return 'It is over.';
  return a.type === 'FIGHT' && !(Number.isInteger(a.ticks) && a.ticks >= 1 && a.ticks <= FIGHT_MOST) ? 'Not a length of time.' : null;
}
/** An order that has not been refused, on a draft. */
export function fieldOrder(s: GameState, a: AwayOrder): void {
  switch (a.type) {
    case 'FIELD': giveOrder(s.field!, a.order); return;
    case 'FIGHT': fight(s.field!, a.ticks); return;
    case 'HAND_OVER': s.field!.handed = true; return;
    case 'LEAVE': s.field = null; return;
  }
}
/** What could be sent, by manor and arm, with what each would cost the harvest: the muster page. */
export interface Muster { rows: { manor: number; name: string; arm: Own['arm']; most: number; loads: number }[]; bread: number; ponies: number }
export const musterOf = (_s: GameState): Muster => ({ rows: [], bread: 0, ponies: 0 });
export const ENDINGS: Record<EndingKey, { name: string; text: string }> = {
  honour: { name: 'Honour of Dalegarth', text: '' }, thanks: { name: 'The King’s Thanks', text: '' }, late: { name: 'Counted Among the Friends', text: '' },
  home: { name: 'Home for the Harvest', text: '' }, pardon: { name: 'Fined and Pardoned', text: '' }, attainted: { name: 'Attainted', text: '' },
};
export const endingOf = (s: GameState): Ending | null => s.saga?.ending ?? null;
export { copyField };
