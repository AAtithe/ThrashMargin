/**
 * What the world is doing right now, in one line under the season.
 *
 * The event cards announce news once; this is the standing reminder, because a strike you were told
 * about four turns ago is still shutting the port you are steering for. Cards are the notification,
 * this is the state.
 */

import type { ReactNode } from 'react';
import { FONT, HUD, UI } from '../theme';
import { CARD_CLASS, MarkStar, MarkTrend, cardInk } from './ui';
import { goodName, portName } from '../sim/content';
import { BOUNTY_PER_UNIT, GLUT_FACTOR, SHORTAGE_FACTOR } from '../sim/events';
import type { WorldEvent } from '../sim/types';

/*
 * Each kind's mark is drawn (2.9, G-17), not a text character: a struck port's flag, an embargo's
 * barred circle, a glut's falling and a shortage's rising triangle, a bounty's star.
 */
const LOOK: Record<WorldEvent['kind'], { glyph: ReactNode; colour: string }> = {
  strike: { glyph: <StrikeFlag />, colour: UI.bad },
  embargo: { glyph: <Barred />, colour: UI.bad },
  glut: { glyph: <MarkTrend dir="down" size={12} />, colour: UI.warn },
  shortage: { glyph: <MarkTrend dir="up" size={12} />, colour: UI.verdigris },
  bounty: { glyph: <MarkStar size={12} />, colour: UI.brass },
};

function StrikeFlag() {
  return (
    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-0.1em' }}>
      <path d="M5 21V3.5" />
      <path d="M5 4h12.5l-3 4.5 3 4.5H5" fill="currentColor" fillOpacity={0.85} />
    </svg>
  );
}

function Barred() {
  return (
    <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true" style={{ verticalAlign: '-0.1em' }}>
      <circle cx={12} cy={12} r={8.5} />
      <path d="M6 18L18 6" />
    </svg>
  );
}

/** The consequence, stated as a rule rather than as prose — this line is read mid-decision. */
function effect(e: WorldEvent): string {
  switch (e.kind) {
    case 'strike':
      return `${portName(e.port!)} shut: no lading, no landing`;
    case 'embargo':
      return `${goodName(e.good!)} cannot be loaded`;
    case 'glut':
      return `${goodName(e.good!)} lands at ×${GLUT_FACTOR}`;
    case 'shortage':
      return `${goodName(e.good!)} lands at ×${SHORTAGE_FACTOR}`;
    case 'bounty':
      return `${goodName(e.good!)} pays +£${BOUNTY_PER_UNIT} a unit`;
  }
}

export default function NewsBanner({ events, round }: { events: WorldEvent[]; round: number }) {
  if (events.length === 0) return null;

  return (
    <div className={CARD_CLASS} style={bar} role="status">
      <span style={label}>The news</span>
      {events.map(e => {
        const look = LOOK[e.kind];
        const roundsLeft = e.until - round + 1;
        return (
          <span key={e.id} style={item} title={e.detail}>
            <span style={{ color: look.colour, display: 'inline-flex', alignSelf: 'center' }}>{look.glyph}</span>
            <span style={{ color: UI.text }}>{effect(e)}</span>
            <span style={{ color: UI.textFaint }}>
              ({roundsLeft} {roundsLeft === 1 ? 'round' : 'rounds'})
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** A slim parchment card under the bar: the news as a standing notice, brass-edged on its left. */
const bar: React.CSSProperties = {
  ...cardInk,
  display: 'flex',
  flexDirection: 'row',
  flexWrap: 'wrap',
  alignItems: 'baseline',
  gap: '0.35rem 1.1rem',
  margin: '6px 10px 0',
  padding: '0.4rem 0.85rem',
  boxShadow: `inset 3px 0 0 ${UI.warn}, 0 1px 2px ${HUD.shadowContact}, 0 8px 18px -10px ${HUD.shadowAmbient}`,
  fontFamily: FONT.ui,
  fontSize: '0.76rem',
  fontVariantNumeric: 'tabular-nums lining-nums',
};

const label: React.CSSProperties = {
  color: UI.textFaint,
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  fontSize: '0.62rem',
};

const item: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'baseline',
  gap: '0.35rem',
};
