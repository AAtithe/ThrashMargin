import { useState } from 'react';
import { SEASON_NAMES, seasonOf, voyageYear } from '../sim/weather';
import { FONT, HUD, UI, money } from '../theme';
import { cardInk } from './ui';
import { Vignette, type VignetteKind } from './Art';
import type { Captain, GameState, LogEntry } from '../sim/types';

/**
 * The Shipping Gazette: what the rest of the table did while you were waiting.
 *
 * Computer turns resolve in an instant, so everything a rival did reached you as a stack of cards
 * or a scroll of log — the race was hard to follow. This reads the same log at the top of your turn
 * and prints it as a front page: one headline, the rest as news in brief. Nothing here is new
 * information, only an editor's ordering of it.
 */

interface Story {
  /** The log entry it was written from, so the event cards can stand aside for it. */
  seq: number;
  weight: number;
  art: VignetteKind;
  headline: string;
  text: string;
  colour: string;
}

/** Turn one log entry into a story, or nothing if it is not news. */
function story(e: LogEntry, nameOf: (id: string | null) => string): Omit<Story, 'seq'> | null {
  const who = nameOf(e.captainId);
  const d = e.data ?? {};
  switch (e.kind) {
    case 'teaRace':
      if (d.rank === 1) return { weight: 100, art: 'teaRace', headline: `${who} wins the Tea Race`, text: e.text, colour: UI.brass };
      if (d.rank === 2) return { weight: 60, art: 'teaRace', headline: `${who} second in the Tea Race`, text: e.text, colour: UI.brass };
      if (d.opened) return { weight: 70, art: 'teaRace', headline: 'The new season’s tea is down', text: e.text, colour: UI.brass };
      return null;
    case 'declare':
      return { weight: 95, art: 'declare', headline: `${who} claims the company`, text: e.text, colour: UI.warn };
    case 'deliver': {
      const payout = Number(d.payout ?? 0);
      return {
        weight: 20 + Math.min(50, payout / 25),
        art: 'deliver',
        headline: `${who} ${d.rank === 1 ? 'first home' : 'second home'}, ${money(payout)}`,
        text: e.text,
        colour: UI.good,
      };
    }
    case 'piracy':
      return { weight: 45, art: 'piracy', headline: `${who} boarded by pirates`, text: e.text, colour: UI.bad };
    case 'storm':
      return { weight: 15, art: 'storm', headline: `Heavy weather for ${who}`, text: e.text, colour: UI.warn };
    case 'event':
      return d.ended ? null : { weight: 50, art: 'event', headline: e.text.split('.')[0], text: e.text, colour: UI.warn };
    case 'share':
      return { weight: 30, art: 'declare', headline: `${who} buys into the company`, text: e.text, colour: UI.verdigris };
    case 'charter':
      return d.reward !== undefined
        ? { weight: 25, art: 'contract', headline: `${who}'s owners are pleased`, text: e.text, colour: UI.brass }
        : null;
    case 'era':
      return { weight: 110, art: 'event', headline: e.text.split('.')[0], text: e.text, colour: UI.brass };
    case 'career':
      return d.level !== undefined
        ? { weight: 28, art: 'declare', headline: `${who} rises to level ${d.level}`, text: e.text, colour: UI.verdigris }
        : null;
    case 'wager':
      if (d.won !== undefined) return { weight: 55, art: 'declare', headline: `${who} wins a wager`, text: e.text, colour: UI.brass };
      if (d.opened) return { weight: 32, art: 'contract', headline: `${who} accepts a wager`, text: e.text, colour: UI.brass };
      return null;
    case 'letter':
      if (d.delivered) return { weight: 30, art: 'contract', headline: `${who} delivers the Admiralty's dispatches`, text: e.text, colour: UI.verdigris };
      if (d.failed) return { weight: 26, art: 'lapse', headline: `${who}'s dispatches go astray`, text: e.text, colour: UI.warn };
      return null;
    case 'renown':
      return { weight: 35, art: 'crackOn', headline: `${who}'s ship makes her name`, text: e.text, colour: UI.brass };
    case 'crackOn':
    case 'encounter':
      return d.damaged ? { weight: 18, art: 'spar', headline: `${who} carries away a spar`, text: e.text, colour: UI.bad } : null;
    case 'ship':
      return d.sold
        ? { weight: 25, art: 'repair', headline: `${who} sells a ship to the yard`, text: e.text, colour: UI.warn }
        : { weight: 22, art: 'trader', headline: `${who} buys a new hull`, text: e.text, colour: UI.verdigris };
    default:
      return null;
  }
}

/**
 * Everything since the viewer last acted, other than their own doings, as a front page. Null when
 * nothing worth printing happened.
 */
export function frontPage(state: GameState, viewer: Captain): Story[] {
  // Since the viewer's previous turn, not their last action, so the paper stays on the table after
  // they roll rather than vanishing under their own first move.
  let lastOwn = -1;
  for (const e of state.log) if (e.captainId === viewer.id && e.turn < state.turn && e.seq > lastOwn) lastOwn = e.seq;
  if (lastOwn < 0) return [];
  const nameOf = (id: string | null) => {
    const c = state.captains.find(x => x.id === id);
    return c ? c.name : 'The exchange';
  };
  return state.log
    // Round-turn news (the race opening, world events) is stamped with the new turn, so the
    // world's own entries are let through whatever their turn.
    .filter(e => e.seq > lastOwn && e.captainId !== viewer.id && (e.turn < state.turn || e.captainId === null))
    .map(e => {
      const st = story(e, nameOf);
      return st ? { ...st, seq: e.seq } : null;
    })
    .filter((x): x is Story => x !== null)
    .sort((a, b) => b.weight - a.weight);
}

export default function ShippingGazette({ state, viewer }: { state: GameState; viewer: Captain }) {
  // Folded per turn: a new turn prints a new paper.
  const [foldedOn, setFoldedOn] = useState<number | null>(null);
  if (foldedOn === state.turn) return null;
  const stories = frontPage(state, viewer);
  if (stories.length === 0) return null;

  const [lead, ...rest] = stories;
  const brief = rest.slice(0, 5);

  return (
    <article style={paper} className="tr-card-enter" aria-label="The Shipping Gazette">
      <div style={sheet}>
        {/* The newsprint's grain and a fold down the middle, drawn behind the type (aria-hidden,
            and a sibling of the text rather than its background, so the type sits on the plain
            sheet colour and keeps its contrast). */}
        <span aria-hidden="true" style={grain} />
        <span aria-hidden="true" style={foldLine} />

        <header style={{ position: 'relative', textAlign: 'center' }}>
          <div style={masthead}>The Shipping Gazette</div>
          <div style={tagline}>and Mercantile Intelligence of the Seven Seas</div>
          <div style={dateline}>
            <span>No. {state.round}</span>
            <span>{SEASON_NAMES[seasonOf(state.round)]}, year {voyageYear(state.round)}</span>
            <span>For {viewer.name}</span>
          </div>
        </header>

        <div style={{ position: 'relative', display: 'flex', gap: '0.8rem', alignItems: 'flex-start' }}>
          <Vignette kind={lead.art} size={68} colour={lead.colour} style={leadPlate} />
          <div style={{ minWidth: 0 }}>
            <h3 style={leadHead}>{lead.headline}</h3>
            <p style={leadText}>{lead.text}</p>
          </div>
        </div>

        {brief.length > 0 && (
          <div style={columns}>
            {brief.map((s, i) => (
              <div key={i} style={{ breakInside: 'avoid', marginBottom: '0.5rem' }}>
                <div style={{ ...briefHead, color: s.colour }}>{s.headline}</div>
                <div style={briefText}>{s.text}</div>
              </div>
            ))}
          </div>
        )}

        <button type="button" onClick={() => setFoldedOn(state.turn)} style={fold}>
          <FoldMark />
          {rest.length > brief.length ? `${rest.length - brief.length} more in the chronicle · ` : ''}Fold the paper
        </button>
      </div>
    </article>
  );
}

/** Folding a sheet in half: the line language of the command icons. */
function FoldMark() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 5h16v14H4z" />
      <path d="M12 5v14M12 19l4-4" />
    </svg>
  );
}

/** A deckle (torn-paper) foot for the sheet, as a clip path: fixed, so it never shimmers. */
const DECKLE = (() => {
  const pts: string[] = ['0% 0%', '100% 0%'];
  const n = 48;
  for (let i = n; i >= 0; i--) {
    const x = (i / n) * 100;
    // A fixed ripple: two incommensurate waves, never a random draw.
    const lift = (0.5 + 0.5 * Math.sin(i * 2.3) * Math.cos(i * 0.7)) * 5;
    pts.push(`${x.toFixed(2)}% calc(100% - ${lift.toFixed(1)}px)`);
  }
  return `polygon(${pts.join(', ')})`;
})();

/*
 * The paper as an object on the table (5.19, G-35): a newsprint sheet a touch askew, its foot torn
 * deckle, lifted off the chart by a shadow that follows that edge (a drop-shadow filter on the
 * outer element, since the clip on the sheet would cut a box shadow).
 */
const paper: React.CSSProperties = {
  ...cardInk,
  transform: 'rotate(-0.6deg)',
  filter: `drop-shadow(0 1px 1px ${HUD.shadowContact}) drop-shadow(0 14px 18px ${HUD.shadowAmbient})`,
};

const sheet: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.65rem',
  background: HUD.cardRaised,
  color: HUD.hudText,
  border: `1px solid ${HUD.hairline}`,
  borderBottom: 0,
  borderRadius: '6px 6px 0 0',
  padding: '0.85rem 1.05rem 1.1rem',
  clipPath: DECKLE,
  overflow: 'hidden',
};

/** Newsprint grain: the faintest of crossed hatching, under the type. */
const grain: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  opacity: 0.22,
  backgroundImage: `repeating-linear-gradient(0deg, ${HUD.hairlineSoft} 0 1px, transparent 1px 4px), radial-gradient(ellipse at 30% 20%, ${HUD.hairlineSoft}, transparent 60%)`,
  mixBlendMode: 'multiply',
};

/** The crease where the paper was folded for the post. */
const foldLine: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: '50%',
  width: 18,
  marginLeft: -9,
  pointerEvents: 'none',
  background: `linear-gradient(90deg, transparent, ${HUD.shadowContact} 48%, ${HUD.specular} 52%, transparent)`,
  opacity: 0.2,
};

const masthead: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '1.5rem',
  fontWeight: 700,
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  lineHeight: 1.05,
  color: HUD.hudText,
};

const tagline: React.CSSProperties = {
  fontFamily: FONT.display,
  fontStyle: 'italic',
  fontSize: '0.74rem',
  color: HUD.hudTextSoft,
  margin: '0.1rem 0 0.35rem',
};

/** The date line between a thick and a thin rule, the way a broadsheet sets it. */
const dateline: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: '0.6rem',
  flexWrap: 'wrap',
  fontFamily: FONT.ui,
  fontSize: '0.62rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: HUD.hudTextSoft,
  borderTop: `2px solid ${HUD.hudText}`,
  borderBottom: `1px solid ${HUD.hudText}`,
  padding: '0.22rem 0.1rem',
};

const leadPlate: React.CSSProperties = {
  border: `1px solid ${HUD.hairline}`,
  background: HUD.card,
  borderRadius: 4,
  boxShadow: `inset 0 1px 2px ${HUD.shadowContact}`,
};

const leadHead: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '1.22rem',
  fontWeight: 700,
  margin: '0 0 0.25rem',
  color: HUD.hudText,
  lineHeight: 1.15,
};

const leadText: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.84rem',
  lineHeight: 1.45,
  margin: 0,
  color: HUD.hudTextSoft,
};

const columns: React.CSSProperties = {
  position: 'relative',
  columnWidth: '14rem',
  columnGap: '1.2rem',
  columnRule: `1px solid ${HUD.hairline}`,
  borderTop: `1px solid ${HUD.hudText}`,
  paddingTop: '0.55rem',
};

const briefHead: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.86rem',
  fontWeight: 700,
  lineHeight: 1.2,
  marginBottom: '0.1rem',
};

const briefText: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.78rem',
  lineHeight: 1.4,
  color: HUD.hudTextSoft,
};

const fold: React.CSSProperties = {
  position: 'relative',
  alignSelf: 'flex-end',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.4rem',
  background: HUD.card,
  border: `1px solid ${HUD.hairline}`,
  borderRadius: 999,
  color: HUD.hudTextSoft,
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  fontWeight: 600,
  minHeight: 40,
  padding: '0 0.9rem',
  cursor: 'pointer',
  boxShadow: `0 1px 2px ${HUD.shadowContact}`,
};
