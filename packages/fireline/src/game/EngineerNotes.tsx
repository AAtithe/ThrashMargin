/**
 * The Engineer's lines in a structure's selection panel (fireline-heroes-design.md §2, engineers.ts).
 *
 * - heroes:E3: a rigged structure. Ours: what sets it off. Theirs, once our Engineer has seen the rig: that
 *   he defuses it before he captures.
 *
 * Nothing at all for a structure with nothing to say.
 */
import { rigOn, rigSeen } from '../sim/engineers';
import { RIG_BLAST, RIG_DEFUSE_TICKS, RIG_RADIUS, TICKS_PER_SECOND } from '../sim/rules';
import type { Building, GameAction, GameState } from '../sim/types';
import { UI } from '../theme';

const note = { margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: UI.textSoft } as const;
const secs = (ticks: number) => Math.round(ticks / TICKS_PER_SECOND);

export function EngineerNotes({ state, building }: { state: GameState; building: Building; dispatch?: (a: GameAction) => boolean; touch?: boolean }) {
  const r = rigOn(state, building.id);
  if (!r || !rigSeen(state, r, 0)) return null;
  const ours = r.side === 0;
  return (
    <p data-testid="rig-note" style={note}>
      <strong style={{ color: ours ? UI.text : UI.bad }}>Rigged.</strong>{' '}
      {ours
        ? `An enemy capture or Spy sets it off: it is lost, and every enemy unit within ${RIG_RADIUS} tiles takes up to ${RIG_BLAST} damage. Only an enemy Engineer close by can see it.`
        : `Our Engineer has found a booby trap on it. Sent to take it, he defuses it first, in ${secs(RIG_DEFUSE_TICKS)} seconds beside it. A Spy sent in would die.`}
    </p>
  );
}
