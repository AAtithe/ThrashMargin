/** Words and marks the field's screens share (FieldScreen.tsx, FieldTour.tsx, March.tsx). Everything said here is read from the state. */
import { upper } from './warwords';
import { ArmIcon, many } from './menpicker';
import { doing as doingNow, heartOf, whyNot, windOf } from '../sim/battle';
import { against } from '../sim/fieldfight';
import type { Company, Field, FieldArm, FieldSide } from '../sim/types';

const ARM: Record<FieldArm, [string, string]> = { bill: ['billman', 'billmen'], bow: ['archer', 'archers'], horse: ['horseman', 'horse'], arms: ['man at arms', 'men at arms'], gun: ['gunner', 'gunners'], pike: ['pikeman', 'pikemen'] };
export const armMen = (a: FieldArm, n: number) => many(n, ...ARM[a]);
export const armName = (a: FieldArm) => ARM[a][1];

export const mineOf = (f: Field) => f.companies.filter(c => c.party === 0);
export const standing = (c: Company) => c.men > 0 && c.state !== 'gone';
/** Able to be told anything: there, and not running for its life. */
export const ordered = (c: Company) => standing(c) && c.state !== 'rout';
export const sideOf = (f: Field, c: Company): FieldSide => f.parties[c.party]?.side ?? -1;
/** Whom yours may strike as things stand, by the rules: those at odds with you, and the king's watch at Bosworth before you have said whose you are. */
export const foeOf = (f: Field, c: Company): boolean => { const mine = f.companies.find(x => x.party === 0); return !!mine && c.party !== 0 && against(f, mine, c); };

/** What a company is doing, or why it is not doing what it was told, in the rules' own words. `bad` where it wants looking at. */
export function doing(f: Field, c: Company): { text: string; bad: boolean } {
  // At blows, whom with and whether from the side is what matters. Why they are not where they were sent is said when they are asked (FieldScreen's hint).
  const no = c.state === 'fight' ? null : whyNot(f, c);
  return { text: no ?? doingNow(f, c), bad: !!no || c.turned || (c.men <= 0 && c.began > 0) };
}
/** The whole state of a company in a sentence or two, for whoever cannot see the bars. */
export function spoken(f: Field, c: Company): string {
  const no = whyNot(f, c);
  return `${c.name}: ${c.men} of ${armMen(c.arm, c.began)}. ${doingNow(f, c)}${no ? ` ${no}` : ''}${standing(c) ? ` ${upper(heartOf(c))}, and ${windOf(c)}.` : ''}`;
}

export function FieldArmIcon({ arm, size = 22 }: { arm: FieldArm; size?: number }) {
  if (arm !== 'arms' && arm !== 'gun' && arm !== 'pike') return <ArmIcon arm={arm} size={size} />;
  return (
    <svg className="bb-arm" viewBox="0 0 26 26" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {arm === 'arms' ? <><path d="M13 2.500v15M9 17.500h8M13 17.500v5" /><path d="M11 5l2-3 2 3" fill="currentColor" /><path d="M11.500 23h3" /></> : arm === 'pike' ? <><path d="M5 24 9.500 5M11.500 24l3-19M18 24 19.500 5" /><path d="M8.500 6.500 10 1.500l1 5zM13.500 6.500 15 1.500l1 5zM18.500 6.500 20 1.500l1 5z" fill="currentColor" /></> : <><path d="M3 11h16l3-1.500v7L19 15H3z" fill="currentColor" /><circle cx="9" cy="19" r="4" /></>}
    </svg>
  );
}
