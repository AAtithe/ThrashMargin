/** Words and marks the field's screens share (FieldScreen.tsx, FieldTour.tsx, March.tsx). Everything said here is read from the state. */
import { ArmIcon, many } from './warwords';
import type { Company, Field, FieldArm, FieldSide } from '../sim/types';

const ARM: Record<FieldArm, [string, string]> = { bill: ['billman', 'billmen'], bow: ['archer', 'archers'], horse: ['horseman', 'horse'], arms: ['man at arms', 'men at arms'], gun: ['gunner', 'gunners'] };
export const armMen = (a: FieldArm, n: number) => many(n, ...ARM[a]);
export const armName = (a: FieldArm) => ARM[a][1];

export const mineOf = (f: Field) => f.companies.filter(c => c.party === 0);
export const standing = (c: Company) => c.men > 0 && c.state !== 'gone';
/** Able to be told anything: there, and not running for its life. */
export const ordered = (c: Company) => standing(c) && c.state !== 'rout';
export const sideOf = (f: Field, c: Company): FieldSide => f.parties[c.party]?.side ?? -1;
/** At odds with you as things stand. Before you have said whose you are nobody is, and nobody is not. */
export const foeOf = (f: Field, c: Company): boolean => { const [a, b] = [f.parties[0].side, sideOf(f, c)]; return c.party !== 0 && a !== -1 && b !== -1 && a !== b; };

/** How long it has gone on, as the field's clock: ten ticks a second at Normal. */
export const clockOf = (tick: number) => `${Math.floor(tick / 600)}:${String(Math.floor(tick / 10) % 60).padStart(2, '0')}`;

const nameOf = (f: Field, id: number) => f.companies.find(c => c.id === id)?.name ?? 'the enemy';
const HEART: [number, string][] = [[75, 'in high heart'], [50, 'steady'], [30, 'uneasy'], [0, 'close to breaking']];
const WIND: [number, string][] = [[75, 'fresh'], [45, 'warm'], [20, 'blown'], [0, 'spent']];
const word = (of: [number, string][], n: number) => of.find(([k]) => n >= k)![1];
export const heartWord = (c: Company) => word(HEART, c.heart);
export const windWord = (c: Company) => word(WIND, c.wind);

/** What a company is doing, or why it is not, in a few words. `bad` where it wants looking at. */
export function doing(f: Field, c: Company): { text: string; bad?: boolean } {
  if (c.men <= 0) return { text: 'None left standing', bad: true };
  if (c.state === 'gone') return { text: 'Off the field' };
  if (c.state === 'rout') return { text: 'Broken, and running', bad: true };
  if (c.state === 'fight') return c.turned ? { text: 'Struck from the side', bad: true } : { text: `Fighting ${nameOf(f, c.foe)}` };
  if (c.state === 'loose') return { text: `Shooting at ${nameOf(f, c.foe)}` };
  const o = c.order;
  const dry = (c.arm === 'bow' || c.arm === 'gun') && c.shafts <= 0;
  if (o.do === 'charge') return { text: `Charging ${nameOf(f, o.foe)}` };
  if (o.do === 'at') return dry ? { text: 'No arrows left', bad: true } : { text: `Making for ${nameOf(f, o.foe)}` };
  if (o.do === 'back') return { text: c.state === 'stand' ? 'Fallen back' : 'Falling back' };
  if (o.do === 'go') return { text: c.state === 'stand' ? 'Come to its place' : 'Going where it was sent' };
  if (o.do === 'reserve') return { text: 'Held in reserve' };
  return dry ? { text: 'Holding. No arrows left', bad: true } : { text: 'Holding' };
}
/** The whole state of a company in a sentence or two, for whoever cannot see the bars. */
export const spoken = (f: Field, c: Company) => `${c.name}: ${c.men} of ${armMen(c.arm, c.began)}. ${standing(c) ? `${doing(f, c).text}. Heart ${c.heart} of 100, ${heartWord(c)}. Wind ${c.wind} of 100, ${windWord(c)}.` : `${doing(f, c).text}.`}`;

export function FieldArmIcon({ arm, size = 22 }: { arm: FieldArm; size?: number }) {
  if (arm !== 'arms' && arm !== 'gun') return <ArmIcon arm={arm} size={size} />;
  return (
    <svg className="bb-arm" viewBox="0 0 26 26" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {arm === 'arms' ? <><path d="M13 2.500v15M9 17.500h8M13 17.500v5" /><path d="M11 5l2-3 2 3" fill="currentColor" /><path d="M11.500 23h3" /></> : <><path d="M3 11h16l3-1.500v7L19 15H3z" fill="currentColor" /><circle cx="9" cy="19" r="4" /></>}
    </svg>
  );
}
