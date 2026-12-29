/** What is said of the family elsewhere than on its own page (Family.tsx): what a man is called in it, and whether it wants looking at. */
import { headOf, heirOf } from '../sim/family';
import { yearOf } from '../sim/rules';
import type { Family, GameState, Person } from '../sim/types';

const COUNT = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
/** Which of the name a head is, where there has been more than one: fathers and grandsons here are called alike. */
function ofTheName(f: Family, p: Person): string {
  const same = f.heads.map(h => f.people.find(x => x.id === h.id)).filter(x => x?.name === p.name);
  const i = same.findIndex(x => x!.id === p.id);
  return same.length > 1 && i >= 0 ? `the ${COUNT[i] ?? `${i + 1}th`} of the name` : '';
}
export const nameIn = (f: Family, p: Person): string => { const n = ofTheName(f, p); return n ? `${p.name}, ${n}` : p.name; };

/** Whether the family wants a word: nobody to come after a head who is old or ailing. */
export function familyWants(s: GameState): boolean {
  const head = headOf(s);
  return !!s.family && !!head && !heirOf(s) && (yearOf(s.tick) - head.born >= 40 || s.family.health < 50);
}
