/** Words, marks and small controls the screens of war share (War.tsx, Feuds.tsx, Radar.tsx). Everything said here is read from the state. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '../lib/Kit';
import { HOLDER } from '../game/scene';
import { TICKS_PER_SECOND, YEAR } from '../sim/rules';
import { ARMS_KINDS, RIDERS, WAR_LOOK, count } from '../sim/war';
import type { Arm, Band, GameState, Good, Men, Side } from '../sim/types';
import { GOOD_NAME } from '../sim/rules';

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** A list as it is said: a, b and c. */
export const said = (list: readonly string[]) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** When anything of war may next have changed: it is looked at on every tenth tick, and at every order. */
export const warKey = (s: GameState) => `${s.id}/${s.orders}/${Math.floor(s.tick / WAR_LOOK)}`;
export const days = (ticks: number) => Math.round((ticks * 365) / YEAR);

const ARM_ONE: Record<Arm, [string, string]> = { bill: ['billman', 'billmen'], bow: ['archer', 'archers'], horse: ['border horseman', 'border horse'] };
export const menWords = (m: Men) => said(ARMS_KINDS.filter(a => m[a] > 0).map(a => many(m[a], ...ARM_ONE[a]))) || 'no men';
export const lootWords = (b: Pick<Band, 'loot' | 'beasts'>) => said([...(b.beasts ? [many(b.beasts, 'beast')] : []), ...b.loot.filter(([, n]) => n > 0).map(([g, n]) => `${n} ${GOOD_NAME[g]}`)]);
export const goodsWords = (list: readonly [Good, number][]) => said(list.filter(([, n]) => n > 0).map(([g, n]) => `${n} ${GOOD_NAME[g]}`));

/** How long, as a watchman would shout it, at Normal speed. */
export function soon(ticks: number): string {
  const s = ticks / TICKS_PER_SECOND;
  if (s < 5) return 'any moment now';
  if (s < 12) return 'about ten seconds';
  if (s < 22) return 'about a quarter of a minute';
  if (s < 40) return 'about half a minute';
  if (s < 52) return 'about three quarters of a minute';
  if (s < 76) return 'about a minute';
  if (s < 105) return 'about a minute and a half';
  return `about ${['', '', 'two', 'three', 'four', 'five', 'six'][Math.min(6, Math.round(s / 60))]} minutes`;
}

/** Where a band stands now, or the node it is walking from. */
export const bandNode = (b: Band) => b.path[Math.min(b.i, b.path.length - 1)] ?? -1;

/** Whose men, told by shape first and colour after: yours a shield, a house's a pennon, riders a cross. */
export function SideMark({ side, size = 18 }: { side: Side; size?: number }) {
  const ink = side === RIDERS ? 'var(--riders)' : HOLDER[side] ?? 'var(--rule)';
  return (
    <svg className="bb-sidemark" viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" data-side={side === 0 ? 'yours' : side === RIDERS ? 'riders' : 'house'}>
      {side === 0 ? <path d="M3 3h14v6.5c0 4.3-3 6.9-7 8.3-4-1.4-7-4-7-8.3z" fill={ink} />
        : side === RIDERS ? <path d="M5.6 2 10 6.4 14.4 2 18 5.6 13.6 10 18 14.4 14.4 18 10 13.6 5.6 18 2 14.4 6.4 10 2 5.6z" fill={ink} />
          : <path d="M10 2 18.5 17.5h-17z" fill={ink} />}
    </svg>
  );
}

export function ArmIcon({ arm, size = 26 }: { arm: Arm; size?: number }) {
  return (
    <svg className="bb-arm" viewBox="0 0 26 26" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {arm === 'bill' && <><path d="M7.5 24 14 8" /><path d="M14 8c-2.6-1-3-3.6-2-6 1 1.7 2.3 2.3 4.3 2.2 2.6 0 4.2 1.6 3.9 4.6-1.7-1.5-3.9-1.7-6.2-.8zM16.4 4l3.2-2.6" fill="currentColor" /></>}
      {arm === 'bow' && <><path d="M8 2.5c9 3.5 9 17.5 0 21" /><path d="M8 2.5 8 23.5" strokeWidth="1" /><path d="M3 13h19M19 10l3 3-3 3" /></>}
      {arm === 'horse' && <><path d="M4 23.5c0-6 1.5-8.5 4.5-11L7 9.5 9.5 9l1.5-5 2.5 2.5c4.5.5 7 3 9 9.5l-2.5 2.5-5-2.5c-2 0-2.5 1.5-1.5 7.5z" /><path d="M14.5 10.5h.1" strokeWidth="2.4" /></>}
    </svg>
  );
}

/** A number with a step either side. Held down, it runs on. */
export function Counter({ label, value, most, onChange, testid }: { label: string; value: number; most: number; onChange: (n: number) => void; testid?: string }) {
  const now = useRef({ value, most, onChange });
  now.current = { value, most, onChange };
  const timer = useRef(0);
  const ran = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const by = (d: number) => { const n = now.current; const to = Math.max(0, Math.min(n.most, n.value + d)); if (to !== n.value) n.onChange(to); };
  const hold = (d: number) => {
    ran.current = false;
    const again = () => { ran.current = true; by(d); timer.current = window.setTimeout(again, 90); };
    timer.current = window.setTimeout(again, 420);
  };
  const press = (d: number) => ({ onPointerDown: () => hold(d), onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop, onClick: () => { stop(); if (!ran.current) by(d); ran.current = false; } });
  return (
    <span className="bb-step" role="group" aria-label={label} data-testid={testid}>
      <Button size="small" aria-label={`${label}: fewer`} disabled={value <= 0} {...press(-1)}>−</Button>
      <b aria-live="polite">{value}</b>
      <Button size="small" aria-label={`${label}: more`} disabled={value >= most} {...press(1)}>+</Button>
    </span>
  );
}

/** A choice of men, arm by arm, each bounded by what there is. */
export function MenPicker({ men, most, all = Infinity, set, what, why }: { /** Why there are none of an arm to be had, where that can be told. */ why?: (a: Arm) => string | null; men: Men; most: Men; /** The most there can be of all three together. */ all?: number; set: (m: Men) => void; what: string }) {
  return (
    <ul className="bb-men">
      {ARMS_KINDS.map(a => (
        <li key={a}>
          <ArmIcon arm={a} />
          <span><b>{upper(ARM_ONE[a][1])}</b><small>{most[a] ? `${most[a]} ${what}` : why?.(a) ?? `none ${what}`}</small></span>
          <Counter label={upper(ARM_ONE[a][1])} value={Math.min(men[a], most[a])} most={Math.min(most[a], men[a] + Math.max(0, all - count(men)))} onChange={n => set({ ...men, [a]: n })} testid={`men-${a}`} />
        </li>
      ))}
    </ul>
  );
}
export const within = (m: Men, most: Men): Men => ({ bill: Math.min(m.bill, most.bill), bow: Math.min(m.bow, most.bow), horse: Math.min(m.horse, most.horse) });
export const anyMen = (m: Men) => count(m) > 0;

/** A bar with its figure said in words beside it, for anybody who cannot see the bar. */
export function Bar({ share, label, tone, children }: { share: number; label: string; tone?: 'good' | 'bad' | 'warn'; children?: ReactNode }) {
  const k = Math.max(0, Math.min(1, share));
  return <div className="bb-warbar" role="img" aria-label={label} data-tone={tone}><i style={{ transform: `scaleX(${k})` }} />{children}</div>;
}
