/**
 * The Engineer's lines in a structure's selection panel (fireline-heroes-design.md §2, engineers.ts).
 *
 * - heroes:E3: a rigged structure. Ours: what sets it off. Theirs, once our Engineer has seen the rig: that
 *   he defuses it before he captures.
 *
 * - heroes:E6: on our rigged structure, the Detonate button while the Engineer who rigged it lives.
 * - heroes:E5: a structure we captured that our Engineer could take apart, and what it would teach.
 * - heroes:E4: the Engineer hero's own line: his rigs, and the sandbag line he is raising or how to start one.
 *
 * Nothing at all for a structure with nothing to say.
 */
import { reverseBlueprint, rigDetonateProblem, rigOn, rigSeen, rigsOf } from '../sim/engineers';
import { Button } from '../lib/Kit';
import { DETONATE_BLAST, RIG_DETONATE_RADIUS, DISMANTLE_REFUND, DISMANTLE_TICKS, UNITS, FIELDWORKS_LENGTH, RIG_BLAST, RIG_DEFUSE_TICKS, RIG_MAX, RIG_RADIUS, TICKS_PER_SECOND } from '../sim/rules';
import type { Building, GameAction, GameState, Unit } from '../sim/types';
import { UI } from '../theme';

const note = { margin: 0, fontSize: '0.72rem', lineHeight: 1.4, color: UI.textSoft } as const;
const secs = (ticks: number) => Math.round(ticks / TICKS_PER_SECOND);

export function EngineerNotes({ state, building, dispatch }: { state: GameState; building: Building; dispatch?: (a: GameAction) => boolean; touch?: boolean }) {
  const r = rigOn(state, building.id);
  const taken = building.owner === 0 && building.takenFrom !== undefined ? <TakenNote state={state} building={building} /> : null;
  if (!r || !rigSeen(state, r, 0)) return taken;
  const ours = r.side === 0;
  return (
    <>
    {taken}
    <p data-testid="rig-note" style={note}>
      <strong style={{ color: ours ? UI.text : UI.bad }}>Rigged.</strong>{' '}
      {ours
        ? `An enemy capture or Spy sets it off: it is lost, and every enemy unit within ${RIG_RADIUS} tiles takes up to ${RIG_BLAST} damage. Only an enemy Engineer close by can see it.`
        : `Our Engineer has found a booby trap on it. Sent to take it, he defuses it first, in ${secs(RIG_DEFUSE_TICKS)} seconds beside it. A Spy sent in would die.`}
    </p>
    {ours && dispatch && <DetonateRig state={state} building={building} dispatch={dispatch} />}
    </>
  );
}

/** The Engineer hero's line in the selection panel: his rigs, and the sandbag line (heroes:E3, E4). */
export function EngineerHeroNote({ state, u, touch }: { state: GameState; u: Unit; touch?: boolean }) {
  const rigs = rigsOf(state, u.owner).length;
  const w = u.hero?.works;
  return (
    <span data-testid="engineer-note" style={note}>
      {rigs ? `${rigs} of ${RIG_MAX} structures rigged. ` : ''}
      {w
        ? `Raising sandbags: ${w.i} of ${FIELDWORKS_LENGTH} done.`
        : touch
          ? 'Tap one of your whole structures to rig it.'
          : `Right-click one of your whole structures to rig it; Ctrl + right-click your own ground for a line of ${FIELDWORKS_LENGTH} sandbags.`}
    </span>
  );
}

/** heroes:E5. One of our structures captured from the enemy: what our Engineer would get by taking it apart. */
function TakenNote({ state, building }: { state: GameState; building: Building }) {
  const from = building.takenFrom!;
  const k = building.kind;
  if (k !== 'factory' && k !== 'barracks' && k !== 'researchlab' && k !== 'techcentre') return null;
  const unit = k === 'factory' || k === 'barracks' ? reverseBlueprint(state, 0, from, k === 'factory' ? 'vehicle' : 'infantry') : null;
  const gain = unit ? `we could build their ${UNITS[unit].name}` : `${Math.round(DISMANTLE_REFUND * 100)}% of its price back${k === 'factory' || k === 'barracks' ? '' : ' and one of their technologies'}`;
  return (
    <p data-testid="taken-note" style={note}>
      <strong style={{ color: UI.text }}>Captured.</strong> Our Engineer, sent to it, takes it apart in {secs(DISMANTLE_TICKS)} seconds: {gain}.
    </p>
  );
}

/** heroes:E6. Our rigged structure's Detonate button: live while the Engineer who rigged it stands. */
function DetonateRig({ state, building, dispatch }: { state: GameState; building: Building; dispatch: (a: GameAction) => boolean }) {
  const why = rigDetonateProblem(state, 0, building.id);
  return (
    <span style={{ ...note, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <span>Set it off by hand: up to {DETONATE_BLAST} damage within {RIG_DETONATE_RADIUS} tiles, allies too.</span>
      <Button size="small" data-testid="rig-detonate" disabled={why !== null} disabledReason={why ?? undefined} onClick={() => dispatch({ type: 'detonateRig', id: building.id })}>
        Detonate
      </Button>
    </span>
  );
}
