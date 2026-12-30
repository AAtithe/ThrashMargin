/**
 * Whose men are whose, by the coat and by a plain banner. Drawing only. No arms and no badge is drawn on anybody: a
 * banner here is one or two bands of dyed cloth.
 */
import type { Company, Field, Party } from '../../sim/types';
import { COAT, SASH, type Armed } from '../arms';

export interface Livery { coat: string; sash: string; /** The cloth of the banner: one colour, or two, one over the other. */ cloth: readonly string[]; /** For the ink of a plate and a mark on the ground. */ mark: string }
/** By the party's key. The first five are the dale's own, in arms.ts. */
const NEW: Record<string, Livery> = {
  william: { coat: '#a32a22', sash: '#efe6d2', cloth: ['#a32a22'], mark: '#c8473a' },
  stanley: { coat: '#a7672f', sash: '#4c5c37', cloth: ['#a7672f', '#4c5c37'], mark: '#c58447' },
  king: { coat: '#6c2c46', sash: '#33507f', cloth: ['#6c2c46', '#33507f'], mark: '#a0527a' },
  watch: { coat: '#7a3a52', sash: '#cfc6ab', cloth: ['#6c2c46', '#cfc6ab'], mark: '#a0527a' },
  norfolk: { coat: '#c9bb95', sash: '#8e2f2b', cloth: ['#e4d9b8', '#8e2f2b'], mark: '#d8c690' },
  northumberland: { coat: '#7d4b2a', sash: '#d0ad4a', cloth: ['#7d4b2a', '#d0ad4a'], mark: '#a9713f' },
  oxford: { coat: '#c07a35', sash: '#2f4877', cloth: ['#c07a35', '#2f4877'], mark: '#d99a50' },
  henry: { coat: '#dcd8c6', sash: '#4a7a43', cloth: ['#e8e5d4', '#4a7a43'], mark: '#6ea763' },
  rebels: { coat: '#6d6558', sash: '#8d2f2a', cloth: ['#6d6558', '#8d2f2a'], mark: '#a39880' },
  scots: { coat: '#66707a', sash: '#c9c1a8', cloth: ['#66707a', '#c9c1a8'], mark: '#97a4b0' },
  piel: { coat: '#4d5a3a', sash: '#c9a24a', cloth: ['#4d5a3a', '#c9a24a'], mark: '#93a86a' },
  foe: { coat: '#7b3a2c', sash: '#d9c58c', cloth: ['#7b3a2c', '#d9c58c'], mark: '#b2634c' },
  friend: { coat: '#c99527', sash: '#2e2a26', cloth: ['#c99527', '#2e2a26'], mark: '#e0b13c' },
};
const HOUSES: Livery[] = [
  { coat: COAT[0], sash: SASH[0], cloth: ['#3d6fc0', '#eee6d0'], mark: '#7fb0ff' },
  { coat: COAT[1], sash: SASH[1], cloth: ['#a83c2b', '#ecd9a6'], mark: '#c8553d' },
  { coat: COAT[2], sash: SASH[2], cloth: ['#c99527', '#2e2a26'], mark: '#e0b13c' },
  { coat: COAT[3], sash: SASH[3], cloth: ['#d8cfb4', '#8f2f2c'], mark: '#efe9da' },
  { coat: COAT[4], sash: '#b59a6c', cloth: ['#6a5138', '#b59a6c'], mark: '#b08c62' },
];
const NAMES = Object.keys(NEW);
export const LIVERY: readonly Livery[] = [...HOUSES, ...NAMES.map(k => NEW[k])];
// The figures ask arms.ts for a coat by its number; these come after the dale's five. A worker loads this file as the page does.
NAMES.forEach((k, i) => { COAT[5 + i] = NEW[k].coat; SASH[5 + i] = NEW[k].sash; });

/** Other names by which the same people may be called. */
const ALSO: readonly (readonly [RegExp, number | string])[] = [
  [/^(you|yours|own|dale)/i, 0], [/^watch/i, 'watch'], [/william/i, 'william'], [/hudleston/i, 2], [/pennington/i, 1], [/^north$|northumberland|percy/i, 'northumberland'], [/norfolk|howard|surrey/i, 'norfolk'], [/oxford|vere/i, 'oxford'],
  [/stanley|lathom|derby/i, 'stanley'], [/henry|tudor|richmond/i, 'henry'], [/king|richard/i, 'king'], [/risen|furness|broughton/i, 'rebels'], [/^piel$/i, 'piel'], [/scot|nithsdale|annandale|galloway|dumfries|maxwell|douglas/i, 'scots'], [/rebel|rising|rioter|commons/i, 'rebels'], [/border|graham|armstrong/i, 4],
];
/** The number of a party's coat. */
export function coatOf(p: Party, at: number): number {
  if (at === 0) return 0;
  for (const text of [p.key, p.name]) for (const [re, to] of ALSO) if (re.test(text)) return typeof to === 'number' ? to : 5 + NAMES.indexOf(to);
  return 5 + NAMES.indexOf(p.side === 0 ? 'friend' : 'foe');
}

/** How a man of a company is armed and dressed for the picture. */
export function kitOf(f: Field, c: Company): Armed {
  const p = f.parties[c.party];
  const house = coatOf(p, c.party);
  // Who rides at the head of a great household rides in harness; a dalesman does not.
  const great = c.arm === 'horse' && /^(king|william|henry)$/i.test(p.key);
  return great ? { arm: 'horse', house, plate: true, late: true } : { arm: c.arm, house, late: true };
}
export const kitKey = (a: Armed): string => `${a.arm}${a.house}${a.plate ? 'h' : ''}${a.lead ? 'l' : ''}${a.foot ? 'f' : ''}`;
