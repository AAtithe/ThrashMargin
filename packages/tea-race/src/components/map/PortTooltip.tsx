import type { CSSProperties, ReactNode } from 'react';
import { GOOD_BY_ID, LEGS, PORT_BY_ID } from '../../sim/content';
import { piracyRating } from '../../sim/hazards';
import { windFor, type Season } from '../../sim/weather';
import type { Captain, Contract, PortId, Ship } from '../../sim/types';
import { FONT, UI, money } from '../../theme';
import { KIT } from './tokens';

const W = 248;

/**
 * The card that opens over a port while the pointer rests on it: what the port sells and wants,
 * the commissions that name it, who is berthed there, the fair winds out of it this season and the
 * worst pirate water on its doorstep. Everything here is already public on the board; the card only
 * gathers it in one place, the way a strategy game's hover card does.
 *
 * Positioned in pane pixels by the caller and kept inside the pane. Pointer events pass through it,
 * so it can never block the click it is describing.
 */
export default function PortTooltip({
  portId,
  x,
  y,
  minX,
  maxX,
  paneH,
  contracts,
  ships,
  captains,
  season,
  showPiracy,
}: {
  portId: PortId;
  x: number;
  y: number;
  /** The uncovered stretch of the pane, in pane pixels: panels float over the rest. */
  minX: number;
  maxX: number;
  paneH: number;
  contracts: Contract[];
  ships: Ship[];
  captains: Captain[];
  season: Season | null;
  showPiracy: boolean;
}) {
  const port = PORT_BY_ID[portId];
  if (!port) return null;
  const name = (id: PortId) => PORT_BY_ID[id]?.name ?? id;
  const goodName = (g: string) => GOOD_BY_ID[g]?.name ?? g;

  const wanted = contracts.filter(c => c.destination === portId && c.fills.length < 2);
  const berthed = ships.filter(s => s.location === portId);
  const captainName = (id: string) => captains.find(c => c.id === id)?.name.replace('Capt. ', '') ?? '';

  const neighbours = LEGS.filter(l => l.a === portId || l.b === portId).map(l => (l.a === portId ? l.b : l.a));
  const fair = season ? neighbours.filter(n => windFor(portId, n, season).modifier > 0) : [];
  const piracy = showPiracy ? Math.max(0, ...neighbours.map(n => piracyRating(portId, n))) : 0;

  // Right of the port unless that would leave the pane; above it unless too near the top.
  const left = x + 18 + W > maxX - 8 ? Math.max(minX + 8, x - 18 - W) : Math.max(minX + 8, x + 18);
  const top = Math.min(Math.max(8, y - 24), Math.max(8, paneH - 220));

  return (
    <div className="tr-map-tip tr-map-anim" role="tooltip" style={{ ...card, left, top }}>
      <div style={head}>
        <span style={{ fontFamily: FONT.display, fontSize: '0.95rem', color: UI.text }}>{port.name}</span>
        <span style={{ fontSize: '0.7rem', color: UI.textSoft }}>{port.region.charAt(0).toUpperCase() + port.region.slice(1)}{port.home ? ' · home port' : ''}</span>
      </div>
      {port.supplies.length > 0 && (
        <Row label="Sells">
          {port.supplies.map(g => `${goodName(g)} ${money(GOOD_BY_ID[g]?.basePrice ?? 0)}`).join(', ')}
        </Row>
      )}
      {port.demands.length > 0 && <Row label="Wants">{port.demands.map(goodName).join(', ')}</Row>}
      {wanted.length > 0 && (
        <Row label="Commissions">
          {wanted.map(c => `${goodName(c.good)} for ${money(c.price)}${c.fills.length ? ' (one landed)' : ''}`).join('; ')}
        </Row>
      )}
      <Row label="Berths">
        {berthed.length ? berthed.map(s => `${s.name} (${captainName(s.ownerId)})`).join(', ') : 'none taken'}
      </Row>
      {season && <Row label="Fair winds">{fair.length ? fair.map(name).join(', ') : 'none out of here this season'}</Row>}
      {piracy > 0 && <Row label="Pirates">{'\u2694'.repeat(Math.min(3, piracy))} on the way out</Row>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: '0.74rem', lineHeight: 1.35 }}>
      <span style={{ flex: '0 0 74px', color: UI.textSoft, fontFamily: FONT.data, fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.04em', paddingTop: 1 }}>
        {label}
      </span>
      <span style={{ color: UI.text }}>{children}</span>
    </div>
  );
}

const card: CSSProperties = {
  position: 'absolute',
  width: W,
  padding: '8px 10px 9px',
  background: UI.panelRaised,
  color: UI.text,
  border: `2px solid ${KIT.brass}`,
  outline: `1px solid ${KIT.woodDark}`,
  borderRadius: 4,
  boxShadow: `0 6px 18px ${UI.shadow}`,
  fontFamily: FONT.body,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  pointerEvents: 'none',
  zIndex: 5,
};

const head: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  borderBottom: `1px solid ${KIT.rope}`,
  paddingBottom: 4,
  marginBottom: 2,
};
