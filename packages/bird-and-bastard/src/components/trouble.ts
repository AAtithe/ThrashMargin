/** What the screen always asks about raids: whether there is trouble, and what a place is called. The rest of it is in War.tsx and Guard.tsx. */
import { useMemo } from 'react';
import { warKey } from './warwords';
import { manorsOf } from '../sim/land';
import { RULES } from '../sim/rules';
import { alarms } from '../sim/war';
import type { Alarm } from '../sim/war';
import { fieldOf } from '../sim/warroad';
import type { GameState } from '../sim/types';

/** What is known of trouble now, looked over as often as the rules look and no oftener. */
export function useAlarms(s: GameState): Alarm[] {
  return useMemo(() => (s.war ? alarms(s) : []), [warKey(s)]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** What stands at a node, or whose land it is. */
export function placeAt(s: GameState, node: number): string {
  const own = s.buildings.find(b => b.node === node);
  if (own) return own.kind === 'hall' ? 'your hall' : `your ${RULES[own.kind].name.toLowerCase()}`;
  for (const h of s.realm?.houses ?? []) { const b = h.dale.buildings.find(x => x.node === node); if (b) return b.kind === 'hall' ? `${h.dale.name} Hall` : `the ${RULES[b.kind].name.toLowerCase()} at ${h.dale.name}`; }
  const m = s.realm ? manorsOf(s).of[node] : -1;
  // Shallow water, as the ways of the valley have it (warroad.ts).
  if (m >= 0 && fieldOf(s).walk[node] === 3) return `the ford at ${manorsOf(s).manors[m].name}`;
  return m >= 0 ? `open ground in ${manorsOf(s).manors[m].name}` : 'open ground';
}
/** The same, as where something happens. */
export const onPlace = (s: GameState, node: number) => { const p = placeAt(s, node); return `${p.startsWith('open ground') ? 'on' : 'at'} ${p}`; };
