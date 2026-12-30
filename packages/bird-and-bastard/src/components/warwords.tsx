/** What the map and the screens of war both want: whose a mark is, and where a band stands. The rest of their words are in menpicker.tsx. Everything said here is read from the state. */
import { HOLDER } from '../game/scene';
import { RIDERS, WAR_LOOK } from '../sim/war';
import type { Band, GameState, Side } from '../sim/types';

export const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** When anything of war may next have changed: it is looked at on every tenth tick, and at every order. */
export const warKey = (s: GameState) => `${s.id}/${s.orders}/${Math.floor(s.tick / WAR_LOOK)}`;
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
