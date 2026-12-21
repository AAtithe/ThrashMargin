import { useEffect, useRef, useState } from 'react';
import { FONT, HUD, UI } from '../theme';
import { Vignette, type VignetteKind } from './Art';
import { CARD_CLASS, MarkClose, cardInk } from './ui';
import type { Captain, LogEntry, LogKind } from '../sim/types';
import { isUpgradeLine, upgradeWord } from './hud/upgrades';

/**
 * Pops a card for anything notable, so the game can be watched rather than read.
 *
 * The owner's report was "pirates don't seem to do anything". They do — measured over 1,394 rounds,
 * 268 storms, 70 ransoms and 8 seizures, roughly a storm every five rounds. But every one of them
 * produced only a line in a scrolling log, and if it fired during a computer captain's turn nobody
 * ever saw it. That is a presentation failure, not a rules one, and this is the fix.
 *
 * The log is the single source of truth here rather than a parallel event channel: every notable
 * thing already writes one entry with structured `data`, so there is nothing to keep in step.
 */

/**
 * Is this worth interrupting for? A predicate rather than a list of kinds, because one kind is not
 * uniformly notable.
 *
 * Insurance is the case that proved it: a standing policy writes a premium line at every single
 * cast-off, and promoting those to cards buried the storm that had just happened under three
 * identical notices about paperwork. Only an actual payout — the underwriters making good on a loss
 * — is news. The premium is a running cost and belongs in the log.
 */
function isNotable(entry: LogEntry, viewerId: string | null): boolean {
  switch (entry.kind) {
    // Escorts and privateers (8.3). A raid is public and always news; pirates beaten off by an escort
    // are news (nothing was lost, which a line alone would bury); a rival taking a letter of marque is
    // news to everyone else at the table, and the player's own is her own click.
    case 'raid':
      return true;
    case 'escort':
      return entry.data?.beatenOff !== undefined;
    case 'fitting':
      return entry.data?.fitting === 'marque' && entry.captainId !== viewerId;
    // Port upgrades (8.4). A warehouse or wharf built is news to everyone, the builder included (it is
    // a step up the ladder, and the card says what it brings); a rival putting a lot ashore or taking
    // one aboard is news, the viewer's own is her own click.
    case 'agent':
      return isUpgradeLine(entry);
    case 'warehouse':
      return entry.captainId !== viewerId;
    // A composition with creditors (session 25) is news to the table and to her; other wage lines
    // (paid, in arrears, a repayment) are running costs and stay in the log.
    case 'wages':
      return entry.data?.composition !== undefined;
    case 'storm':
    case 'piracy':
    case 'declare':
    case 'lapse':
    case 'victory':
    case 'contract':
    case 'event':
      return true;
    case 'insurance':
      return entry.data?.indemnity !== undefined;
    // The race is the table's one shared contest, so every turn of it is news.
    case 'teaRace':
    case 'renown':
    case 'era':
      return true;
    // The post: outcomes are news, the letter itself is in the post panel already.
    case 'wager':
      return entry.data?.won !== undefined || entry.data?.void !== undefined || entry.data?.opened !== undefined;
    case 'letter':
      return entry.data?.delivered !== undefined || entry.data?.failed !== undefined || entry.data?.owed !== undefined;
    // A level is news; the skill learned with it is the player's own click.
    case 'career':
      return entry.data?.level !== undefined;
    // A charter completed is news; a new one dealt is paperwork and shows in the charters panel.
    case 'charter':
      return entry.data?.reward !== undefined;
    // Driving a ship or taking a pilot is only news when it goes wrong; the choice itself happened
    // in the orders panel, in front of whoever made it.
    case 'crackOn':
    case 'encounter':
      return entry.data?.damaged !== undefined;
    default:
      return false;
  }
}

/** How a card is coloured and titled. */
const PRESENTATION: Partial<Record<LogKind, { title: string; colour: string; art: VignetteKind }>> = {
  storm: { title: 'Heavy weather', colour: UI.warn, art: 'storm' },
  piracy: { title: 'Pirates', colour: UI.bad, art: 'piracy' },
  insurance: { title: 'The underwriters', colour: UI.verdigris, art: 'insurance' },
  contract: { title: 'New commission', colour: UI.textSoft, art: 'contract' },
  event: { title: 'From the exchange', colour: UI.warn, art: 'event' },
  declare: { title: 'A claim is made', colour: UI.brass, art: 'declare' },
  lapse: { title: 'The claim collapses', colour: UI.warn, art: 'lapse' },
  victory: { title: 'The company is carried', colour: UI.brass, art: 'victory' },
  teaRace: { title: 'The Great Tea Race', colour: UI.brass, art: 'teaRace' },
  crackOn: { title: 'Carried away', colour: UI.bad, art: 'spar' },
  encounter: { title: 'On the reef', colour: UI.bad, art: 'pilot' },
  charter: { title: 'The owners are pleased', colour: UI.brass, art: 'contract' },
  renown: { title: 'A name in every port', colour: UI.brass, art: 'crackOn' },
  era: { title: 'A new era', colour: UI.brass, art: 'event' },
  career: { title: 'Promotion', colour: UI.verdigris, art: 'declare' },
  wager: { title: 'A wager', colour: UI.brass, art: 'declare' },
  letter: { title: 'The post', colour: UI.verdigris, art: 'contract' },
  warehouse: { title: 'At the warehouse', colour: UI.textSoft, art: 'contract' },
};

/** Port upgrades, toned for the viewer: her own warehouse or wharf a gain, a rival's a warning. */
function upgradeLook(entry: LogEntry, viewerId: string | null): { title: string; colour: string; art: VignetteKind } | null {
  if (!isUpgradeLine(entry)) return null;
  const word = upgradeWord(entry.data) ?? 'warehouse';
  const mine = entry.captainId !== null && entry.captainId === viewerId;
  return mine
    ? { title: word === 'wharf' ? 'Your wharf is built' : 'Your warehouse is built', colour: HUD.gain, art: 'declare' }
    : { title: word === 'wharf' ? 'A rival builds a wharf' : 'A rival builds a warehouse', colour: UI.warn, art: 'declare' };
}

/**
 * Escorts and privateers, toned for the viewer: a raid she made and won, or beat off, is a gain (green);
 * one that cost her a lot, or her privateer's hull, a loss (red); anyone else's raid is the table's news.
 */
function privateerLook(entry: LogEntry, viewerId: string | null): { title: string; colour: string; art: VignetteKind } | null {
  const d = entry.data;
  if (entry.kind === 'raid' && d) {
    const won = Number(d.won) === 1;
    if (d.attackerId === viewerId) return won ? { title: 'A prize taken', colour: HUD.gain, art: 'piracy' } : { title: 'Beaten off', colour: HUD.loss, art: 'piracy' };
    if (d.defenderId === viewerId) return won ? { title: 'Raided by a privateer', colour: HUD.loss, art: 'piracy' } : { title: 'Privateer beaten off', colour: HUD.gain, art: 'piracy' };
    return { title: 'A privateer strikes', colour: UI.warn, art: 'piracy' };
  }
  if (entry.kind === 'escort' && d?.beatenOff !== undefined) {
    return { title: 'Her escort beats them off', colour: entry.captainId === viewerId ? HUD.gain : UI.textSoft, art: 'piracy' };
  }
  if (entry.kind === 'fitting' && d?.fitting === 'marque') return { title: 'A letter of marque', colour: UI.warn, art: 'declare' };
  return null;
}

/**
 * A composition with her creditors: for the viewer a neutral "Your creditors accept" (relief, not a
 * gain: she keeps trading, owing the mortgage); a rival's is a warning (she is back in the trade).
 */
function compositionLook(entry: LogEntry, viewerId: string | null): { title: string; colour: string; art: VignetteKind } | null {
  if (entry.kind !== 'wages' || entry.data?.composition === undefined) return null;
  return entry.captainId !== null && entry.captainId === viewerId
    ? { title: 'Your creditors accept', colour: UI.textSoft, art: 'insurance' }
    : { title: 'A rival compounds', colour: UI.warn, art: 'insurance' };
}

const MAX_ON_SCREEN = 4;

export default function EventCards({
  log,
  captains,
  viewerId,
  inGazette,
}: {
  log: LogEntry[];
  captains: Captain[];
  viewerId: string | null;
  /**
   * Entries the Shipping Gazette is already printing. The cards stand aside for those: a rival's
   * turn reported twice, once as a card and once in the paper, is noise.
   */
  inGazette?: Set<number>;
}) {
  const [queue, setQueue] = useState<LogEntry[]>([]);

  /**
   * Everything already in the log when this mounts counts as seen. Without that, opening a save or
   * simply reloading would dump the whole backlog on screen at once.
   *
   * Tracked by `seq`, never by array index: the log is trimmed to LOG_LIMIT from the front, so
   * indices shift under you while seq does not.
   */
  const seen = useRef<number | null>(null);

  useEffect(() => {
    const highest = log.reduce((max, e) => Math.max(max, e.seq), -1);
    if (seen.current === null) {
      seen.current = highest;
      return;
    }
    const fresh = log.filter(e => e.seq > seen.current! && isNotable(e, viewerId) && !inGazette?.has(e.seq));
    seen.current = highest;
    if (fresh.length === 0) return;
    // Newest on top, and never more than a handful — a bad turn can fire several at once.
    // Never queue an entry twice. The board can show a later log and then an earlier one (a
    // rivals' replay starts from the final state's commit and winds back to its first step), so
    // `seen` can move backwards and the same entries arrive again.
    setQueue(prev => {
      const have = new Set(prev.map(e => e.seq));
      return [...fresh.reverse().filter(e => !have.has(e.seq)), ...prev].slice(0, MAX_ON_SCREEN);
    });
    // inGazette is derived from the same log, so watching the log alone is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log]);

  if (queue.length === 0) return null;

  const dismiss = (seq: number) => setQueue(prev => prev.filter(e => e.seq !== seq));

  return (
    <div style={stack} className="tr-event-stack" aria-live="polite">
      {queue.map(entry => {
        const look = (entry.kind === 'era' && entry.data?.level !== undefined
          ? { title: `New at level ${entry.data.level}`, colour: UI.brass, art: 'teaRace' as VignetteKind }
          : privateerLook(entry, viewerId) ?? upgradeLook(entry, viewerId) ?? compositionLook(entry, viewerId) ?? PRESENTATION[entry.kind]) ?? {
          title: 'News',
          colour: UI.textSoft,
          art: 'event' as VignetteKind,
        };
        const captain = captains.find(c => c.id === entry.captainId);
        const mine = entry.captainId !== null && entry.captainId === viewerId;

        return (
          <button
            key={entry.seq}
            type="button"
            className={`${CARD_CLASS} tr-card-enter`}
            onClick={() => dismiss(entry.seq)}
            title="Dismiss"
            style={card}
          >
            {/* The card's tone: a short rule down its left edge (loss, gain or news). */}
            <span aria-hidden="true" style={{ ...toneRule, background: look.colour }} />
            <Vignette kind={look.art} colour={look.colour} size={44} style={vignetteFrame} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minWidth: 0, flex: 1 }}>
              {captain && <span style={eyebrow}>{mine ? 'you' : captain.name}</span>}
              <span style={{ ...heading, color: look.colour }}>{look.title}</span>
              <span style={body}>{entry.text}</span>
            </span>
            <span aria-hidden="true" style={closeMark}>
              <MarkClose size={12} />
            </span>
          </button>
        );
      })}
      {queue.length > 1 && (
        <button type="button" onClick={() => setQueue([])} style={clearAll}>
          Dismiss all
        </button>
      )}
    </div>
  );
}

/**
 * Bottom *left*, not right, and that is deliberate. The first version floated bottom-right and sat
 * squarely on top of the orders panel — the one column in this layout you actually click. The left
 * column is the exchange: reference you read rather than operate, so a card resting over it costs
 * nothing. Sized to sit roughly over that column so it reads as belonging there.
 */
const stack: React.CSSProperties = {
  position: 'fixed',
  left: '0.9rem',
  // The bottom offset lives in styles.css (`.tr-event-stack`): the stack sits clear of the turn
  // bar that floats along the bottom of the chart, whose height differs on a phone. Sitting on top
  // of it once covered the roll button with a card that stays until clicked.
  width: 'min(320px, calc(100vw - 1.8rem))',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.45rem',
  zIndex: 30,
  ...cardInk,
};

const card: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'row',
  gap: '0.65rem',
  alignItems: 'flex-start',
  textAlign: 'left',
  padding: '0.65rem 0.7rem 0.65rem 0.95rem',
  cursor: 'pointer',
  font: 'inherit',
  width: '100%',
  boxSizing: 'border-box',
  background: HUD.cardRaised,
};

const toneRule: React.CSSProperties = {
  position: 'absolute',
  left: 5,
  top: 10,
  bottom: 10,
  width: 3,
  borderRadius: 2,
};

const vignetteFrame: React.CSSProperties = {
  border: `1px solid ${HUD.hairlineSoft}`,
  background: HUD.card,
  borderRadius: 10,
  boxShadow: `inset 0 1px 2px ${HUD.shadowContact}`,
};

const eyebrow: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.62rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textFaint,
};

const heading: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.98rem',
  fontWeight: 600,
  lineHeight: 1.2,
};

const body: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.8rem',
  lineHeight: 1.4,
  color: UI.text,
};

const closeMark: React.CSSProperties = {
  flex: '0 0 auto',
  color: UI.textFaint,
  marginTop: 2,
};

const clearAll: React.CSSProperties = {
  alignSelf: 'flex-start',
  background: HUD.card,
  border: `1px solid ${HUD.hairline}`,
  borderRadius: 999,
  color: UI.textSoft,
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  fontWeight: 600,
  minHeight: 40,
  padding: '0 0.9rem',
  cursor: 'pointer',
  boxShadow: `0 1px 2px ${HUD.shadowContact}, 0 8px 18px -8px ${HUD.shadowAmbient}`,
};
