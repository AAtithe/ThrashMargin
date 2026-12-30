/** Words, marks the screens of war share (War.tsx, Feuds.tsx, Radar.tsx). Everything said here is read from the state. */
import { HOLDER } from '../game/scene';
import { TICKS_PER_SECOND, YEAR } from '../sim/rules';
import { ARMS_KINDS, RIDERS, WAR_LOOK } from '../sim/war';
import type { Arm, Band, GameState, Good, Men, Side } from '../sim/types';
import { someOf } from '../sim/rules';

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** A list as it is said: a, b and c. */
export const said = (list: readonly string[]) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
/** When anything of war may next have changed: it is looked at on every tenth tick, and at every order. */
export const warKey = (s: GameState) => `${s.id}/${s.orders}/${Math.floor(s.tick / WAR_LOOK)}`;
export const days = (ticks: number) => Math.round((ticks * 365) / YEAR);

export const ARM_ONE: Record<Arm, [string, string]> = { bill: ['billman', 'billmen'], bow: ['archer', 'archers'], horse: ['border horseman', 'border horse'] };
export const menWords = (m: Men) => said(ARMS_KINDS.filter(a => m[a] > 0).map(a => many(m[a], ...ARM_ONE[a]))) || 'no men';
export const lootWords = (b: Pick<Band, 'loot' | 'beasts'>) => said([...(b.beasts ? [many(b.beasts, 'beast')] : []), ...b.loot.filter(([, n]) => n > 0).map(([g, n]) => someOf(n, g))]);
export const goodsWords = (list: readonly [Good, number][]) => said(list.filter(([, n]) => n > 0).map(([g, n]) => someOf(n, g)));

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
