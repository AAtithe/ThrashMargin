import { GOOD_BY_ID, portName } from '../sim/content';
import { HOLD_SLOTS } from '../sim/rules';
import { destinationOf, pointsToDestination } from '../sim/movement';
import { FONT, UI, money } from '../theme';
import { Label, Panel, captainInk, tile } from './ui';
import { CaptainBanner, GoodIcon } from './Art';
import type { GameState, Sighting } from '../sim/types';

/** A rival ship as the viewer last saw her, keyed by ship id (agent B's prop, optional). */
export type LastSeen = Record<string, { round: number; port?: string | null; cargo?: string[]; bound?: string | null }>;

/**
 * What every other captain is actually doing.
 *
 * The whole board is public information in this game, so hiding it was never a design choice, just
 * friction — you could see rival hulls on the chart but had no way to tell what they carried or
 * where they were bound without hovering each one. Since only the first two ships home are paid,
 * knowing who is already loaded and closer than you is the single most useful thing on the screen.
 */
export default function RivalFleets({
  state,
  viewerId,
  allShips,
  lastSeen,
}: {
  state: GameState;
  viewerId: string | null;
  /**
   * Under fog of the sea `state` holds only the ships in sight; this is every ship, so a captain
   * whose fleet is out of sight reads "out of sight", not "no ships". Absent: nothing is hidden.
   */
  allShips?: GameState['ships'];
  /**
   * Fog memory: where each out-of-sight ship was last seen. Optional; without it the panel reads the
   * viewer's own `sightings` record (sim/fog.ts) from `state`, which is the same memory.
   */
  lastSeen?: LastSeen;
}) {
  const rivals = state.captains.filter(c => c.id !== viewerId);
  const memory = state.captains.find(c => c.id === viewerId)?.sightings;
  const recall = (shipId: string): Memory | null => {
    const given = lastSeen?.[shipId];
    if (given) return { round: given.round, where: given.port ? `at ${portName(given.port)}` : 'at sea', cargo: given.cargo ?? [], bound: given.bound ?? null };
    const seen = memory?.[shipId];
    return seen ? fromSighting(seen) : null;
  };

  return (
    <Panel collapseId="rival-fleets" title="The other captains" aside={<Label>{allShips ? 'what you can see' : 'everything is public'}</Label>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {rivals.map(captain => {
          const ships = state.ships.filter(s => s.ownerId === captain.id);
          const unseen = allShips ? allShips.filter(s => s.ownerId === captain.id).length - ships.length : 0;
          return (
            <div key={captain.id} style={{ ...tile, boxShadow: 'none', padding: '0.5rem 0.6rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <CaptainBanner colour={captain.colour} size={20} />
                <span style={{ fontFamily: FONT.display, fontSize: '0.92rem', fontWeight: 600, color: captainInk(captain.colour), marginRight: 'auto' }}>
                  {captain.name}
                </span>
                <span style={{ ...meta, color: UI.brass }}>{money(captain.cash)}</span>
                <span style={{ ...meta, color: UI.verdigris }}>{captain.shares} sh</span>
              </div>

              {unseen > 0 && (
                <span style={{ ...meta, paddingLeft: '1.6rem' }}>
                  {unseen} ship{unseen === 1 ? '' : 's'} out of sight
                </span>
              )}
              {allShips
                ?.filter(s => s.ownerId === captain.id && !ships.some(v => v.id === s.id))
                .map(ship => {
                  const m = recall(ship.id);
                  return (
                    <div key={ship.id} style={ghostRow}>
                      <span style={{ ...meta, color: UI.textSoft, minWidth: 0, fontStyle: 'italic' }}>{ship.name}</span>
                      <span style={{ ...meta, whiteSpace: 'normal', color: UI.textSoft }}>
                        {m ? (
                          <>
                            last seen {m.where}, round {m.round}
                            {m.bound ? `, bound for ${portName(m.bound)}` : ''}
                            {m.round < state.round ? (
                              <span style={{ color: UI.textFaint }}>{` (${state.round - m.round} round${state.round - m.round === 1 ? '' : 's'} ago)`}</span>
                            ) : null}
                          </>
                        ) : (
                          'never sighted'
                        )}
                      </span>
                      <span style={{ display: 'flex', gap: '0.15rem', flexWrap: 'wrap', opacity: 0.7 }}>
                        {m && m.cargo.length > 0
                          ? m.cargo.map((good, i) => (
                              <span key={i} title={`${GOOD_BY_ID[good]?.name ?? good}, when last seen`} style={{ display: 'inline-flex' }}>
                                <GoodIcon good={good} size={15} />
                              </span>
                            ))
                          : m
                            ? <span style={{ ...meta, color: UI.textFaint }}>light</span>
                            : null}
                      </span>
                    </div>
                  );
                })}
              {ships.length === 0 ? (
                unseen > 0 ? null : <span style={{ ...meta, paddingLeft: '1.6rem' }}>no ships</span>
              ) : (
                ships.map(ship => {
                  const dest = destinationOf(ship);
                  return (
                    <div key={ship.id} style={row}>
                      <span style={{ ...meta, color: UI.textSoft, minWidth: 0 }}>{ship.name}</span>
                      <span style={{ ...meta, color: UI.textFaint }}>
                        {ship.location
                          ? ship.roads
                            ? `roads off ${portName(ship.location)}`
                            : portName(ship.location)
                          : dest
                            ? `for ${portName(dest)} (${pointsToDestination(ship)})`
                            : 'at sea'}
                      </span>
                      <span style={{ display: 'flex', gap: '0.15rem', flexWrap: 'wrap' }}>
                        {ship.hold.length === 0 ? (
                          <span style={{ ...meta, color: UI.textFaint }}>light</span>
                        ) : (
                          ship.hold.map((lot, i) => (
                            <span key={i} title={GOOD_BY_ID[lot.good]?.name ?? lot.good} style={{ display: 'inline-flex' }}>
                              <GoodIcon good={lot.good} size={15} />
                            </span>
                          ))
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          );
        })}
      </div>
      <p style={{ ...meta, margin: 0, color: UI.textFaint, whiteSpace: 'normal', lineHeight: 1.4 }}>
        Each cargo glyph is a loaded slot, up to {HOLD_SLOTS}. Only the first two ships home are paid,
        so a rival already loaded and closer than you has the race.
      </p>
    </Panel>
  );
}

interface Memory {
  round: number;
  where: string;
  cargo: string[];
  bound: string | null;
}

/** A sighting in words: at the quay she lay at, or off the nearer end of the leg she was on. */
function fromSighting(s: Sighting): Memory {
  let where = 'at sea';
  if (s.location) where = `at ${portName(s.location)}`;
  else if (s.legFrom && s.legTo) {
    const nearer = (s.legMade ?? 0) * 2 < (s.legDistance ?? 0) ? s.legFrom : s.legTo;
    where = `off ${portName(nearer)}`;
  }
  return { round: s.round, where, cargo: s.hold ?? [], bound: s.bound ?? null };
}

/** An out-of-sight ship: her name, where she was last seen, and her hold then, faded and dashed. */
const ghostRow: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '5.5rem 1fr auto',
  gap: '0.4rem',
  alignItems: 'center',
  marginLeft: '1.6rem',
  paddingLeft: '0.45rem',
  borderLeftWidth: 1,
  borderLeftStyle: 'dashed',
  borderLeftColor: 'var(--tr-hairline)',
};

const row: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '5.5rem 1fr auto',
  gap: '0.4rem',
  alignItems: 'center',
  paddingLeft: '1.6rem',
};

const meta: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.72rem',
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums lining-nums',
  color: UI.textSoft,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};
