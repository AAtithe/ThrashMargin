import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { GOOD_BY_ID, LEGS, PORT_BY_ID } from '../../sim/content';
import { piracyRating } from '../../sim/hazards';
import { windFor, type Season } from '../../sim/weather';
import type { Captain, Contract, PortId, Ship } from '../../sim/types';
import { money } from '../../theme';
import { GoodIcon } from '../Art';
import { SwordsIcon } from './glyphs';

const W = 260;
/** The card's padding and border, top and bottom, outside its content-box height. */
const CHROME = 10 + 11 + 2;

/** The card's own palette: the standard parchment card (bible 4.15, 2.7, 2.8). */
const C = {
  face: 'var(--tr-card, #f8f1e0)',
  hairline: 'var(--tr-hairline, #d3b97f)',
  hairSoft: 'var(--tr-hairline-soft, rgba(160,120,50,.22))',
  text: 'var(--tr-hud-text, #2b1c0e)',
  soft: 'var(--tr-hud-text-soft, #5c4630)',
  accent: 'var(--tr-hud-accent, #7a4b0c)',
  bad: 'var(--tr-loss, #a12d27)',
  display: 'var(--tr-font-display, Georgia, serif)',
  ui: 'var(--tr-font-ui, system-ui, sans-serif)',
};

/**
 * The card that opens over a port while the pointer rests on it (or it holds keyboard focus, or a
 * finger presses and holds it): what the port sells and wants, the commissions that name it, who
 * is berthed there, the fair winds out of it this season and the worst pirate water on its
 * doorstep. Everything here is already public on the board; the card only gathers it in one place,
 * the way a strategy game's hover card does.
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
  minY = 8,
  contracts,
  ships,
  captains,
  season,
  showPiracy,
  struck = false,
  agent = false,
  errand = false,
  race = false,
  contested = false,
  berthCount = null,
  establishments = [],
  wharfShips,
  interactive = false,
  id,
}: {
  /**
   * The card was pinned by a press and hold (no pointer is resting on the port): a card too tall for
   * the pane, capped with its own scroll, then takes the pointer so a finger or a wheel can scroll it.
   */
  interactive?: boolean;
  /**
   * Port upgrades: the captains with a warehouse or a wharf here (tier 2 or 3; a wharf includes its
   * warehouse). Listed as "Warehouse: Capt. X" and "Wharf: Capt. Y", each with their colour.
   */
  establishments?: { captainId: string; tier: 1 | 2 | 3 }[];
  /** Ships tied at their captain's own wharf: the Berths row says so. */
  wharfShips?: Set<string>;
  /** Contested quays: the port's berths, taken and waiting; the Berths row leads with "2 of 2, 1 waiting". */
  berthCount?: { berths: number; berthed: number; waiting: number } | null;
  portId: PortId;
  x: number;
  y: number;
  /** The uncovered stretch of the pane, in pane pixels: panels float over the rest. */
  minX: number;
  maxX: number;
  paneH: number;
  /** The highest the card may sit, in pane pixels (below any HUD band along the top). */
  minY?: number;
  contracts: Contract[];
  ships: Ship[];
  captains: Captain[];
  season: Season | null;
  showPiracy: boolean;
  /** A strike shuts the port. */
  struck?: boolean;
  /** The viewer keeps an agent here. */
  agent?: boolean;
  /** The viewer carries Admiralty dispatches for it. */
  errand?: boolean;
  /** A tea-race port. */
  race?: boolean;
  /** Contested quays: ships are bidding for its berths. */
  contested?: boolean;
  /** DOM id, so a focused port proxy can point at the card with aria-describedby. */
  id?: string;
}) {
  // The card's real height, measured after each render (rows come and go with the port, its ships and
  // its establishments), so it is placed to fit inside the pane; `capped` when even the whole pane
  // height is too little and it scrolls inside. Hooks before the early return below.
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y: number } | null>(null);
  const [fit, setFit] = useState({ h: 260, capped: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      const capped = el.scrollHeight > el.clientHeight + 1;
      setFit(f => (Math.abs(f.h - h) > 0.5 || f.capped !== capped ? { h, capped } : f));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [portId, paneH, minY]);
  const port = PORT_BY_ID[portId];
  if (!port) return null;
  const name = (pid: PortId) => PORT_BY_ID[pid]?.name ?? pid;
  const goodName = (g: string) => GOOD_BY_ID[g]?.name ?? g;

  const wanted = contracts.filter(c => c.destination === portId && c.fills.length < 2);
  const berthed = ships.filter(s => s.location === portId);
  const captainName = (cid: string) => captains.find(c => c.id === cid)?.name.replace('Capt. ', '') ?? '';

  const neighbours = LEGS.filter(l => l.a === portId || l.b === portId).map(l => (l.a === portId ? l.b : l.a));
  const fair = season ? neighbours.filter(n => windFor(portId, n, season).modifier > 0) : [];
  const piracy = showPiracy ? Math.max(0, ...neighbours.map(n => piracyRating(portId, n))) : 0;

  // Right of the port unless that would leave the pane; above it unless too near the top.
  const left = x + 18 + W > maxX - 8 ? Math.max(minX + 8, x - 18 - W) : Math.max(minX + 8, x + 18);
  // Kept inside the pane's insets by its measured height; taller than the space, it is capped there.
  const room = Math.max(80, paneH - 8 - minY);
  const top = Math.min(Math.max(minY, y - 24), Math.max(minY, paneH - 8 - fit.h));
  const takes = interactive && fit.capped;
  const region = port.region.replace(/_/g, ' ');
  const notes = [port.home ? 'home port' : '', race ? 'tea race port' : '', agent ? 'your agent' : '', errand ? 'your dispatches' : '']
    .filter(Boolean)
    .join(' \u00b7 ');

  return (
    <div
      ref={ref}
      className="tr-map-tip tr-map-anim"
      role="tooltip"
      id={id}
      data-port-card={portId}
      data-port-card-capped={fit.capped ? '' : undefined}
      style={{ ...card, left, top, maxHeight: room - CHROME, overflowY: fit.capped ? 'auto' : 'hidden', pointerEvents: takes ? 'auto' : 'none' }}
      // A capped, pinned card scrolls under a finger (the chart below keeps `touch-action: none`, so
      // the browser would not): its own pointer drags move it, and never reach the chart's pan.
      onPointerDown={takes ? e => { e.stopPropagation(); drag.current = { id: e.pointerId, y: e.clientY }; } : undefined}
      onPointerMove={takes ? e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        e.stopPropagation();
        if (ref.current) ref.current.scrollTop -= e.clientY - d.y;
        d.y = e.clientY;
      } : undefined}
      onPointerUp={takes ? e => { e.stopPropagation(); drag.current = null; } : undefined}
      onPointerCancel={takes ? () => { drag.current = null; } : undefined}
    >
      <div style={head}>
        <span style={{ fontFamily: C.display, fontSize: '0.95rem', fontWeight: 600, color: C.text, lineHeight: 1.2 }}>{port.name}</span>
        <span style={eyebrowText}>
          {region}
          {notes ? ` \u00b7 ${notes}` : ''}
        </span>
      </div>
      {contested && <div style={{ fontSize: '0.74rem', color: C.accent, fontWeight: 600 }} data-port-contested="">Contested quay: ships are bidding for its berths.</div>}
      {struck && <div style={{ fontSize: '0.74rem', color: C.bad, fontWeight: 600 }}>Shut by a strike: nothing loads or lands here.</div>}
      {port.supplies.length > 0 && (
        <Row label="Sells">
          <Goods>
            {port.supplies.map(g => (
              <Good key={g} good={g}>
                {goodName(g)} <span style={{ color: C.soft }}>{money(GOOD_BY_ID[g]?.basePrice ?? 0)}</span>
              </Good>
            ))}
          </Goods>
        </Row>
      )}
      {port.demands.length > 0 && (
        <Row label="Wants">
          <Goods>
            {port.demands.map(g => (
              <Good key={g} good={g}>
                {goodName(g)}
              </Good>
            ))}
          </Goods>
        </Row>
      )}
      {wanted.length > 0 && (
        <Row label="Commissions">
          <Goods>
            {wanted.map(c => (
              <Good key={c.id ?? `${c.good}-${c.price}`} good={c.good}>
                {goodName(c.good)} for <strong style={{ color: C.accent, fontWeight: 650 }}>{money(c.price)}</strong>
                {c.fills.length ? ' (one landed)' : ''}
              </Good>
            ))}
          </Goods>
        </Row>
      )}
      <Row label="Berths">
        {berthCount && (
          <span data-port-berths="">
            {`${berthCount.berthed} of ${berthCount.berths}${berthCount.waiting ? `, ${berthCount.waiting} waiting` : ''}`}
            {berthed.length ? ': ' : ''}
          </span>
        )}
        {berthed.length ? berthed.map(s => `${s.name} (${captainName(s.ownerId)})${s.roads ? ' in the roads' : wharfShips?.has(s.id) ? ' at her wharf' : ''}`).join(', ') : berthCount ? '' : 'none taken'}
      </Row>
      {([['Warehouse', 2], ['Wharf', 3]] as const).map(([label, tier]) => {
        const who = establishments.filter(e => e.tier >= tier);
        return who.length > 0 && (
          <Row key={label} label={label}>
            <span data-port-estab={label.toLowerCase()} style={{ display: 'flex', flexWrap: 'wrap', columnGap: 8, rowGap: 2 }}>
              {who.map(e => {
                const c = captains.find(k => k.id === e.captainId);
                return (
                  <span key={e.captainId} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                    <span aria-hidden="true" style={{ ...swatch, background: c?.colour ?? C.soft }} />
                    {c?.name ?? e.captainId}
                  </span>
                );
              })}
            </span>
          </Row>
        );
      })}
      {season && <Row label="Fair winds">{fair.length ? fair.map(name).join(', ') : 'none out of here this season'}</Row>}
      {piracy > 0 && (
        <Row label="Pirates">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: C.bad }} aria-label={`piracy rating ${piracy}`}>
            {Array.from({ length: Math.min(3, piracy) }, (_, i) => (
              <SwordsIcon key={i} size={14} />
            ))}
          </span>{' '}
          on the way out
        </Row>
      )}
      {/* Capped: the last rows fade into the card's face at its foot, so a cut row reads as "more below". */}
      {fit.capped && <div aria-hidden="true" style={moreBelow} />}
    </div>
  );
}

const moreBelow: CSSProperties = {
  position: 'sticky',
  bottom: -11,
  flex: '0 0 auto',
  height: 26,
  marginTop: -26,
  background: `linear-gradient(to bottom, transparent, ${C.face} 80%)`,
  pointerEvents: 'none',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: '0.74rem', lineHeight: 1.4, alignItems: 'baseline' }}>
      <span style={{ ...eyebrowText, flex: '0 0 78px' }}>{label}</span>
      <span style={{ color: C.text, minWidth: 0 }}>{children}</span>
    </div>
  );
}

function Goods({ children }: { children: ReactNode }) {
  return <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 8, rowGap: 2 }}>{children}</span>;
}

function Good({ good, children }: { good: string; children: ReactNode }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}>
      <span style={{ display: 'inline-flex', alignSelf: 'center' }}>
        <GoodIcon good={good} size={16} />
      </span>
      <span>{children}</span>
    </span>
  );
}

const eyebrowText: CSSProperties = {
  color: C.soft,
  fontFamily: C.ui,
  fontSize: '0.62rem',
  fontWeight: 650,
  textTransform: 'uppercase',
  letterSpacing: '0.12em',
};

/** A captain's colour beside their name, keyed with the card's ink so it reads in both modes. */
const swatch: CSSProperties = {
  display: 'inline-block',
  width: 9,
  height: 9,
  borderRadius: 2,
  border: `1px solid ${C.soft}`,
  flex: '0 0 auto',
};

const card: CSSProperties = {
  position: 'absolute',
  width: W,
  padding: '10px 12px 11px',
  background: C.face,
  color: C.text,
  border: `1px solid ${C.hairline}`,
  borderRadius: 12,
  boxShadow:
    'inset 0 1px 0 var(--tr-specular-soft, rgba(255,255,255,.7)), 0 1px 2px var(--tr-shadow-contact, rgba(60,36,12,.18)), 0 16px 36px -12px var(--tr-shadow-ambient, rgba(60,36,12,.22))',
  fontFamily: C.ui,
  fontVariantNumeric: 'tabular-nums lining-nums',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  zIndex: 5,
  overscrollBehavior: 'contain',
};

const head: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  borderBottom: `1px solid ${C.hairSoft}`,
  paddingBottom: 6,
  marginBottom: 1,
};
