import type { CSSProperties } from 'react';
import { GOOD_BY_ID, PORT_BY_ID } from '../../sim/content';
import { destinationOf } from '../../sim/movement';
import { DEFAULT_SHIP_CLASS, SHIP_CLASSES } from '../../sim/rules';
import type { Captain, Contract, GoodId, PortId, Ship } from '../../sim/types';
import { FONT, money } from '../../theme';
import { GoodIcon } from '../Art';
import { KIT } from './tokens';

const W = 236;

/**
 * Rival intel: the card over a rival's ship while the pointer rests on it or it has keyboard focus.
 * Her captain, her hull, what she carries, where she is bound, and which of the face-up commissions
 * her hold could land, so the player can read a rival's plan the way a strategy game lets you
 * inspect an enemy unit. All of it is public on the board already; the card only gathers it.
 *
 * Positioned in pane pixels by the caller, kept inside the pane, and never takes a pointer.
 */
export function intelSummary(ship: Ship, captain: Captain | undefined, contracts: Contract[]): string {
  const cargo = ship.hold.length ? ship.hold.map(l => GOOD_BY_ID[l.good]?.name ?? l.good).join(', ') : 'nothing';
  const dest = destinationOf(ship);
  const where = ship.location ? `in ${PORT_BY_ID[ship.location]?.name ?? ship.location}` : dest ? `bound for ${PORT_BY_ID[dest]?.name ?? dest}` : 'at sea';
  const can = landable(ship, contracts);
  return `${ship.name}, ${captain?.name ?? 'a rival'}'s ship, ${where}, carrying ${cargo}.${
    can.length ? ` Could land ${can.map(c => `${GOOD_BY_ID[c.good]?.name ?? c.good} at ${PORT_BY_ID[c.destination]?.name ?? c.destination}`).join(', ')}.` : ''
  }`;
}

/** Face-up commissions with a place left that a good in her hold matches. */
export function landable(ship: Ship, contracts: Contract[]): Contract[] {
  const goods = new Set(ship.hold.map(l => l.good));
  return contracts.filter(c => c.fills.length < 2 && goods.has(c.good));
}

export default function ShipIntel({
  ship,
  captain,
  contracts,
  x,
  y,
  minX,
  maxX,
  paneH,
  minY = 8,
}: {
  ship: Ship;
  captain: Captain | undefined;
  contracts: Contract[];
  x: number;
  y: number;
  minX: number;
  maxX: number;
  paneH: number;
  /** The highest the card may sit, in pane pixels (below any HUD band along the top). */
  minY?: number;
}) {
  const cls = SHIP_CLASSES[ship.shipClass ?? DEFAULT_SHIP_CLASS];
  const dest = destinationOf(ship);
  const can = landable(ship, contracts);
  const portName = (id: string) => PORT_BY_ID[id]?.name ?? id;
  const left = x + 22 + W > maxX - 8 ? Math.max(minX + 8, x - 22 - W) : Math.max(minX + 8, x + 22);
  const top = Math.min(Math.max(minY, y - 40), Math.max(minY, paneH - 200));
  const route = ship.voyage ? ship.voyage.route : [];

  return (
    <div className="tr-map-tip tr-map-anim" role="tooltip" data-ship-intel={ship.id} style={{ ...card, left, top }}>
      <div style={head}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: captain?.colour ?? 'var(--tr-hud-text-soft, #5c4630)', outline: `1px solid ${KIT.woodEdge}` }} />
          <span style={{ fontFamily: FONT.display, fontSize: '0.95rem', fontWeight: 600, color: 'var(--tr-hud-text, #2b1c0e)' }}>{ship.name}</span>
        </span>
        <span style={{ fontSize: '0.62rem', fontWeight: 650, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tr-hud-text-soft, #5c4630)' }}>
          {captain?.name ?? 'A rival'} · {cls?.name ?? 'Clipper'}
          {ship.damaged ? ' · damaged' : ''}
        </span>
      </div>
      <div style={row}>
        <span style={lab}>Cargo</span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, color: 'var(--tr-hud-text, #2b1c0e)' }}>
          {ship.hold.length === 0
            ? 'running light'
            : ship.hold.map((lot, i) => (
                <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <GoodIcon good={lot.good} size={16} />
                  {GOOD_BY_ID[lot.good]?.name ?? lot.good}
                </span>
              ))}
        </span>
      </div>
      <div style={row}>
        <span style={lab}>{ship.location ? 'Berthed' : 'Bound'}</span>
        <span style={{ color: 'var(--tr-hud-text, #2b1c0e)' }}>
          {ship.location
            ? portName(ship.location)
            : dest
              ? `${portName(dest)}${route.length > 1 ? ` via ${route.slice(0, -1).map(portName).join(', ')}` : ''}${
                  ship.voyage
                    ? route.length > 1
                      ? `; ${ship.voyage.legRemaining} sail points to ${portName(ship.voyage.route[0])}`
                      : `, ${ship.voyage.legRemaining} sail points out`
                    : ''
                }`
              : 'at sea'}
        </span>
      </div>
      <div style={row}>
        <span style={lab}>Could land</span>
        <span style={{ color: 'var(--tr-hud-text, #2b1c0e)' }}>
          {can.length
            ? can.map(c => `${GOOD_BY_ID[c.good]?.name ?? c.good} at ${portName(c.destination)} (${money(c.price)}${c.fills.length ? ', one landed' : ''})`).join('; ')
            : 'no commission on the board'}
        </span>
      </div>
    </div>
  );
}

/**
 * What the viewer knows of a rival out of sight (fog memory): where and when she was last seen,
 * and what she carried and where she was bound then. Everything comes from the sighting, never from
 * the ship herself, so the card cannot betray a hidden hold. Her name and hull are public.
 */
export interface GhostFacts {
  shipName: string;
  shipClass?: Ship['shipClass'];
  round: number;
  /** The port she lay at when seen, or null when she was at sea. */
  portId: PortId | null;
  cargo?: GoodId[];
  destination?: PortId | null;
}

export function ghostSummary(g: GhostFacts, captain: Captain | undefined): string {
  const where = g.portId ? `in ${PORT_BY_ID[g.portId]?.name ?? g.portId}` : 'at sea';
  const cargo = g.cargo === undefined ? 'unknown cargo' : g.cargo.length ? g.cargo.map(id => GOOD_BY_ID[id]?.name ?? id).join(', ') : 'nothing';
  const dest = g.destination ? `, bound for ${PORT_BY_ID[g.destination]?.name ?? g.destination}` : '';
  return `${g.shipName}, ${captain?.name ?? 'a rival'}'s ship, out of sight. Last seen ${where} in round ${g.round}, carrying ${cargo}${dest}, as last seen.`;
}

export function GhostIntel({
  ghost,
  captain,
  x,
  y,
  minX,
  maxX,
  paneH,
  minY = 8,
}: {
  ghost: GhostFacts;
  captain: Captain | undefined;
  x: number;
  y: number;
  minX: number;
  maxX: number;
  paneH: number;
  minY?: number;
}) {
  const cls = SHIP_CLASSES[ghost.shipClass ?? DEFAULT_SHIP_CLASS];
  const portName = (id: string) => PORT_BY_ID[id]?.name ?? id;
  const left = x + 22 + W > maxX - 8 ? Math.max(minX + 8, x - 22 - W) : Math.max(minX + 8, x + 22);
  const top = Math.min(Math.max(minY, y - 40), Math.max(minY, paneH - 170));
  const asSeen = <span style={seenTag}>as last seen</span>;
  return (
    <div className="tr-map-tip tr-map-anim" role="tooltip" data-ghost-intel={ghost.shipName} style={{ ...card, left, top }}>
      <div style={head}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: captain?.colour ?? 'var(--tr-hud-text-soft, #5c4630)', outline: `1px dashed ${KIT.woodEdge}` }} />
          <span style={{ fontFamily: FONT.display, fontSize: '0.95rem', fontWeight: 600, color: 'var(--tr-hud-text, #2b1c0e)' }}>{ghost.shipName}</span>
        </span>
        <span style={{ fontSize: '0.62rem', fontWeight: 650, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tr-hud-text-soft, #5c4630)' }}>
          {captain?.name ?? 'A rival'} · {cls?.name ?? 'Clipper'} · out of sight
        </span>
      </div>
      <div style={row}>
        <span style={lab}>Seen</span>
        <span style={{ color: 'var(--tr-hud-text, #2b1c0e)' }}>
          round {ghost.round}, {ghost.portId ? `in ${portName(ghost.portId)}` : 'at sea'}
        </span>
      </div>
      <div style={row}>
        <span style={lab}>Cargo</span>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, color: 'var(--tr-hud-text, #2b1c0e)', alignItems: 'center' }}>
          {ghost.cargo === undefined
            ? 'not known'
            : ghost.cargo.length === 0
              ? 'running light'
              : ghost.cargo.map((g, i) => (
                  <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <GoodIcon good={g} size={16} />
                    {GOOD_BY_ID[g]?.name ?? g}
                  </span>
                ))}
          {ghost.cargo !== undefined && asSeen}
        </span>
      </div>
      <div style={row}>
        <span style={lab}>Bound</span>
        <span style={{ color: 'var(--tr-hud-text, #2b1c0e)' }}>
          {ghost.destination ? portName(ghost.destination) : ghost.portId ? 'in port' : 'not known'} {ghost.destination ? asSeen : null}
        </span>
      </div>
    </div>
  );
}

const seenTag: CSSProperties = {
  fontSize: '0.62rem',
  fontStyle: 'italic',
  color: 'var(--tr-hud-text-soft, #5c4630)',
  whiteSpace: 'nowrap',
};

const card: CSSProperties = {
  position: 'absolute',
  width: W,
  padding: '10px 12px 11px',
  background: 'var(--tr-card, #f8f1e0)',
  color: 'var(--tr-hud-text, #2b1c0e)',
  border: '1px solid var(--tr-hairline, #d3b97f)',
  borderRadius: 12,
  boxShadow:
    'inset 0 1px 0 var(--tr-specular-soft, rgba(255,255,255,.7)), 0 1px 2px var(--tr-shadow-contact, rgba(60,36,12,.18)), 0 16px 36px -12px var(--tr-shadow-ambient, rgba(60,36,12,.22))',
  fontFamily: FONT.ui,
  fontVariantNumeric: 'tabular-nums lining-nums',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  pointerEvents: 'none',
  zIndex: 5,
};
const head: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 2, borderBottom: '1px solid var(--tr-hairline-soft, rgba(160,120,50,.22))', paddingBottom: 6, marginBottom: 1 };
const row: CSSProperties = { display: 'flex', gap: 8, fontSize: '0.74rem', lineHeight: 1.4, alignItems: 'baseline' };
const lab: CSSProperties = {
  flex: '0 0 72px',
  color: 'var(--tr-hud-text-soft, #5c4630)',
  fontFamily: FONT.ui,
  fontSize: '0.62rem',
  fontWeight: 650,
  textTransform: 'uppercase',
  letterSpacing: '0.12em',
};
