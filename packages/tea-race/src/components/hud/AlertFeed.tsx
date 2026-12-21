/**
 * The alert feed: the latest lines of the chronicle as a short stack down the left of the chart, the
 * way an RTS lists "unit under attack" and "construction complete". An item that names a port is a
 * button that sends the chart there. Folds to a single chip.
 *
 * Round four (tea-race-element-design.md 5.4 and 5.6):
 *   - "In force" at its head: the declaration standing and the world events (strikes, embargoes,
 *     gluts, shortages, bounties) as drawn chips, replacing the news line and the declaration banner
 *     that each cost the chart a strip of height (G-06).
 *   - One line per action, not per lot: a ship loading three lots reads "loads 3 Cloth at Liverpool"
 *     (G-14).
 *   - Notes from the HUD itself (a group order's summary) at the top, until the next turn.
 *   - Only new lines are announced, through a separate visually hidden live region; the list is not
 *     live, so a re-render during the replay never re-reads it (G-41).
 *   - Items, the fold button and the folded chip are 40px tall on touch (G-15).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT, UI, HUD, money } from '../../theme';
import { goodName, portName } from '../../sim/content';
import { BOUNTY_PER_UNIT, GLUT_FACTOR, SHORTAGE_FACTOR } from '../../sim/events';
import { DECLARATION_TURNS, SHARE_MAJORITY, VICTORY_CASH } from '../../sim/rules';
import type { Captain, GameState, GoodId, LogEntry, LogKind, PortId, WorldEvent } from '../../sim/types';
import { portInText } from './geo';
import { IconBounty, IconContested, IconDeclare, IconEmbargo, IconEscort, IconFold, IconGlut, IconPrivateer, IconRaid, IconShortage, IconStrike, IconWarehouse, IconWharf } from './HudIcons';
import { isUpgradeLine, isWharfArrival, upgradeTone } from './upgrades';

const TONE: Partial<Record<LogKind, string>> = {
  deliver: HUD.gain,
  storm: HUD.loss,
  piracy: HUD.loss,
  missed: HUD.loss,
  wages: HUD.loss,
  lapse: UI.warn,
  declare: UI.warn,
  victory: UI.brass,
  teaRace: UI.brass,
  renown: UI.brass,
  arrive: UI.verdigris,
  share: UI.verdigris,
  ship: UI.verdigris,
  season: HUD.hudAccent,
  era: HUD.hudAccent,
  warehouse: UI.verdigris,
};

/** Kinds that are routine noise in a feed meant for what changed. */
const QUIET: Set<LogKind> = new Set(['roll']);

/** A line the HUD writes itself (not the sim's log), e.g. what a group order did and skipped. */
export interface HudNote {
  id: number;
  text: string;
  tone?: 'gain' | 'loss' | 'warn';
}

export interface AlertFeedProps {
  log: LogEntry[];
  captains: Captain[];
  round: number;
  open: boolean;
  onToggle: (open: boolean) => void;
  onJump: (port: PortId) => void;
  style?: CSSProperties;
  limit?: number;
  /** Entries the latest step wrote: they arrive with a brief brass flash. */
  fresh?: Set<number>;
  /** While the rivals' turns replay: the step being shown, narrated at the head of the feed. */
  live?: { key: string | number; text: string; colour: string; who: string } | null;
  /** What stands in force: the world events and a declaration. */
  events?: WorldEvent[];
  declaration?: GameState['declaration'];
  notes?: HudNote[];
  /** Fog of the sea is in force: said once under "In force", in a line. */
  fog?: boolean;
  /** Contested quays are in force: a chip and a line under "In force", and the berth lines marked. */
  contested?: boolean;
  /** The viewer, so a berth lost to a rival reads as a loss and one won as a gain. */
  viewerId?: string | null;
  /** The ships on the board, to tell whose ship a bid put out. */
  ships?: { id: string; ownerId: string }[];
  /** Escorts and privateers are in force (8.3): a chip and a line under "In force", raids marked. */
  privateers?: boolean;
  /** Port upgrades are in force (8.4): a chip and a line under "In force", upgrade lines marked. */
  upgrades?: boolean;
  /**
   * Early word from the viewer's own wharves (`earlyWord`, sim/upgrades.ts): the commissions the deck
   * will post next for a port where she has a wharf. For her eyes only, so never part of the log: the
   * screen passes it only for the human whose seat it is (never under a hot-seat handover).
   */
  word?: { good: GoodId; destination: PortId }[];
}

/** One line of the feed: a log entry, or several of one action folded together. */
interface Line {
  key: number;
  seqs: number[];
  kind: LogKind;
  captainId: string | null;
  text: string;
  port: PortId | null;
  /**
   * A contested-quay line (sim/quays.ts writes them as 'arrive' with facts): 'roads' for a ship
   * anchoring off a full quay, 'bid' for a berth taken by a bid (`displaced` names the ship put out).
   */
  quay?: { kind: 'roads' | 'bid'; displaced?: string };
  /** The sim's facts for the line (raids, escorts, payouts), for its tone. */
  data?: LogEntry['data'];
}

const BUY = /^(.+?) loads (.+?) at (.+?) for £([\d,]+)/;

/**
 * Fold a turn's loading into one line per ship and port: "Cutty Sark loads 3 Cloth at Liverpool
 * (£156)", or "loads 2 Cloth, 1 Tea" when the goods differ. Reads the sim's own sentence; a line that
 * does not match is left as it is.
 */
export function groupLines(entries: LogEntry[]): Line[] {
  const out: Line[] = [];
  const buys = new Map<string, { line: Line; goods: Map<string, number>; total: number; ship: string; at: string }>();
  for (const e of entries) {
    const m = e.kind === 'buy' ? BUY.exec(e.text) : null;
    if (m) {
      const [, ship, good, at, price] = m;
      const k = `${e.turn}|${e.captainId}|${ship}|${at}`;
      const g = buys.get(k);
      if (g) {
        g.goods.set(good, (g.goods.get(good) ?? 0) + 1);
        g.total += Number(price.replace(/,/g, ''));
        g.line.seqs.push(e.seq);
        g.line.key = e.seq;
        continue;
      }
      const line: Line = { key: e.seq, seqs: [e.seq], kind: e.kind, captainId: e.captainId, text: e.text, port: portInText(at) };
      buys.set(k, { line, goods: new Map([[good, 1]]), total: Number(price.replace(/,/g, '')), ship, at });
      out.push(line);
      continue;
    }
    const d = e.data;
    const quay: Line['quay'] = d?.displaced !== undefined ? { kind: 'bid', displaced: String(d.displaced) } : d?.roads ? { kind: 'roads' } : undefined;
    out.push({ key: e.seq, seqs: [e.seq], kind: e.kind, captainId: e.captainId, text: e.text, port: portInText(e.text), ...(quay ? { quay } : {}), ...(d ? { data: d } : {}) });
  }
  for (const g of buys.values()) {
    if (g.line.seqs.length < 2) continue;
    const goods = [...g.goods.entries()].map(([good, n]) => `${n} ${good}`).join(', ');
    g.line.text = `${g.ship} loads ${goods} at ${g.at} (${money(g.total)} in all).`;
  }
  return out;
}

const EVENT_LOOK: Record<WorldEvent['kind'], { icon: (p: { size?: number }) => ReactNode; tone: string }> = {
  strike: { icon: IconStrike, tone: HUD.loss },
  embargo: { icon: IconEmbargo, tone: HUD.loss },
  glut: { icon: IconGlut, tone: UI.warn },
  shortage: { icon: IconShortage, tone: HUD.gain },
  bounty: { icon: IconBounty, tone: HUD.gain },
};

/** The consequence, stated as a rule rather than as prose: this is read mid-decision. */
function effect(e: WorldEvent): string {
  switch (e.kind) {
    case 'strike':
      return `${portName(e.port!)} shut`;
    case 'embargo':
      return `No ${goodName(e.good!)} loaded`;
    case 'glut':
      return `${goodName(e.good!)} ×${GLUT_FACTOR}`;
    case 'shortage':
      return `${goodName(e.good!)} ×${SHORTAGE_FACTOR}`;
    case 'bounty':
      return `${goodName(e.good!)} +£${BOUNTY_PER_UNIT}`;
  }
}

/**
 * Escorts and privateers (8.3), as the viewer feels them: a raid she won or beat off is a gain, one
 * that cost her a lot or damaged her privateer a loss; pirates beaten off by her own escort a gain;
 * the underwriters paying her a gain; a rival taking a letter of marque a warning. Undefined for
 * anything else (the kind's own tone applies).
 */
export function privateerTone(kind: LogKind, captainId: string | null, data: LogEntry['data'] | undefined, viewerId: string | null): 'gain' | 'loss' | 'warn' | undefined {
  if (kind === 'raid' && data) {
    const won = Number(data.won) === 1;
    if (data.attackerId === viewerId) return won ? 'gain' : 'loss';
    if (data.defenderId === viewerId) return won ? 'loss' : 'gain';
    return 'warn';
  }
  if (kind === 'escort' && data?.beatenOff) return captainId === viewerId ? 'gain' : undefined;
  if (kind === 'insurance' && data?.indemnity !== undefined && captainId === viewerId) return 'gain';
  if (kind === 'fitting' && data?.fitting === 'marque' && captainId !== viewerId) return 'warn';
  return undefined;
}

export default function AlertFeed({ log, captains, round, open, onToggle, onJump, style, limit = 6, fresh, live, events = [], declaration, notes = [], fog = false, contested = false, viewerId = null, ships = [], privateers = false, upgrades = false, word = [] }: AlertFeedProps) {
  const lines = useMemo(() => {
    const recent = log.filter(e => !QUIET.has(e.kind) && e.round >= round - 1);
    return groupLines(recent).slice(-limit).reverse();
  }, [log, round, limit]);
  const colourOf = (id: string | null) => captains.find(c => c.id === id)?.colour ?? UI.textFaint;
  const inForce = events.length + (declaration ? 1 : 0) + (fog ? 1 : 0) + (contested ? 1 : 0) + (privateers ? 1 : 0) + (upgrades ? 1 : 0);
  const toneOf = (l: Line): string | undefined => {
    const t = privateerTone(l.kind, l.captainId, l.data, viewerId) ?? upgradeTone(l.kind, l.captainId, l.data, viewerId);
    return t === 'gain' ? HUD.gain : t === 'loss' ? HUD.loss : t === 'warn' ? UI.warn : undefined;
  };
  // A berth taken from the viewer is a loss to her; one she took, a gain; anyone else's, a warning.
  const quayTone = (l: Line): string | undefined => {
    if (!l.quay) return undefined;
    if (l.quay.kind === 'roads') return l.captainId === viewerId ? HUD.loss : undefined;
    if (l.captainId === viewerId) return HUD.gain;
    return ships.find(sh => sh.id === l.quay!.displaced)?.ownerId === viewerId ? HUD.loss : UI.warn;
  };
  /**
   * The replay's step, matched to the feed by meaning rather than by wording: the narration is the
   * sim's own sentence for the step (useAiReplay's narrate), so the latest entry with those words is
   * the step's entry. If a line of the feed holds it (alone, or folded into "loads 3 Cloth"), that
   * line is marked "now" and nothing is printed twice; only a step the feed does not list (a roll, a
   * quiet line) gets its own "now" line.
   */
  const liveLine = useMemo(() => {
    if (!live) return null;
    let seq = -1;
    for (const e of log) if (e.text === live.text && e.seq > seq) seq = e.seq;
    return seq < 0 ? null : lines.find(l => l.seqs.includes(seq))?.key ?? null;
  }, [live, log, lines]);

  // What the screen reader hears: only the lines a step has just written, said once.
  const [said, setSaid] = useState('');
  const lastFresh = useRef<Set<number> | undefined>(undefined);
  useEffect(() => {
    if (!fresh || fresh === lastFresh.current || fresh.size === 0) return;
    lastFresh.current = fresh;
    const news = groupLines(log.filter(e => fresh.has(e.seq) && !QUIET.has(e.kind)));
    if (news.length) setSaid(news.map(l => l.text).join(' '));
  }, [fresh, log]);
  const liveRegion = (
    <span className="tr-visually-hidden" aria-live="polite" aria-atomic="true">
      {said}
    </span>
  );

  if (!open) {
    return (
      <>
        {liveRegion}
        <button type="button" className="tr-hud-btn tr-alert-chip" style={style} onClick={() => onToggle(true)} aria-expanded={false} id="cmd-alerts-open">
          {live ? `${live.who}'s turn` : `Alerts${lines.length > 0 ? ` (${lines.length})` : ''}${inForce ? ` · ${inForce} in force` : ''}`}
        </button>
      </>
    );
  }

  const declarer = declaration ? captains.find(c => c.id === declaration.captainId) : null;

  return (
    <section className="tr-hud-frame tr-card-enter tr-alert-feed" style={style} aria-label="Alerts">
      {liveRegion}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
        <span className="tr-eyebrow">Alerts · round {round}</span>
        <button type="button" className="tr-icon-btn tr-alert-fold" onClick={() => onToggle(false)} aria-label="Fold the alerts" aria-expanded>
          <IconFold size={14} />
        </button>
      </div>

      {inForce > 0 && (
        <div className="tr-inforce" aria-label="In force">
          <span className="tr-eyebrow">In force</span>
          {declaration && (
            <div className="tr-inforce__claim" role="note">
              <span style={{ color: HUD.seal, display: 'inline-flex' }}><IconDeclare size={16} /></span>
              <span>
                <strong>{declarer?.name ?? 'A captain'} has claimed the company.</strong> {declaration.turnsRemaining} of {DECLARATION_TURNS} turns left; at the close they must still hold {SHARE_MAJORITY} shares, {money(VICTORY_CASH)} and a ship.
              </span>
            </div>
          )}
          {fog && (
            <div className="tr-inforce__fog" role="note">
              <span className="tr-fog-chip">Fog</span>
              <span>You see rival ships only near your own ships, agents and home port.</span>
            </div>
          )}
          {contested && (
            <div className="tr-inforce__fog tr-inforce__quays" role="note">
              <span className="tr-fog-chip"><IconContested size={14} />Quays</span>
              <span>Berths are few: a ship off a full quay waits in the roads, or bids (H) to put out one lying idle.</span>
            </div>
          )}
          {privateers && (
            <div className="tr-inforce__fog tr-inforce__privateers" role="note">
              <span className="tr-fog-chip"><IconPrivateer size={14} />Privateers</span>
              <span>Hire an escort the turn she sails (G). An armed ship with a letter of marque (M) may raid a laden rival on her leg (X).</span>
            </div>
          )}
          {upgrades && (
            <div className="tr-inforce__fog tr-inforce__upgrades" role="note">
              <span className="tr-fog-chip"><IconWarehouse size={14} />Port upgrades</span>
              <span>Agents grow into warehouses and wharves (counting house). U stores or takes a lot.</span>
            </div>
          )}
          {/* Early word: the viewer's alone, so it is drawn here and never written to the log. */}
          {word.map(w => (
            <button
              key={`${w.good}|${w.destination}`}
              type="button"
              className="tr-inforce__word"
              data-early-word
              title={`Only you see this: your wharf hears of commissions for ${portName(w.destination)} before they are posted. Show on the chart.`}
              onClick={() => onJump(w.destination)}
            >
              <span className="tr-inforce__word-icon" aria-hidden="true"><IconWharf size={14} /></span>
              <span>
                Word from your wharf at {portName(w.destination)}: <strong>{goodName(w.good)}</strong> wanted there next.
              </span>
            </button>
          ))}
          {events.length > 0 && (
            <div className="tr-inforce__chips">
              {events.map(e => {
                const look = EVENT_LOOK[e.kind];
                const left = e.until - round + 1;
                const Icon = look.icon;
                const body = (
                  <>
                    <span style={{ color: look.tone, display: 'inline-flex' }}><Icon size={14} /></span>
                    <span>{effect(e)}</span>
                    <span className="tr-inforce__left" aria-label={`${left} ${left === 1 ? 'round' : 'rounds'} left`}>{left}</span>
                  </>
                );
                return e.port ? (
                  <button key={e.id} type="button" className="tr-inforce__chip" title={`${e.detail} (${left} ${left === 1 ? 'round' : 'rounds'} left). Show on the chart.`} onClick={() => onJump(e.port!)}>
                    {body}
                  </button>
                ) : (
                  <span key={e.id} className="tr-inforce__chip" title={`${e.detail} (${left} ${left === 1 ? 'round' : 'rounds'} left)`}>
                    {body}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {notes.length > 0 && (
        <ul className="tr-alert-notes">
          {notes.map(n => (
            <li key={n.id} style={{ color: n.tone === 'loss' ? HUD.loss : n.tone === 'gain' ? HUD.gain : n.tone === 'warn' ? UI.warn : text }}>
              {n.text}
            </li>
          ))}
        </ul>
      )}

      {/* The step's own line, only when the feed below does not already hold the step. */}
      {live && liveLine === null && (
        <div key={live.key} className="tr-alert-live tr-card-enter" style={{ borderLeftColor: live.colour }}>
          <span className="tr-eyebrow">{live.who} · now</span>
          <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', lineHeight: 1.3, color: text }}>{live.text}</span>
        </div>
      )}
      {lines.length === 0 ? (
        <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', color: soft }}>Quiet seas.</span>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {lines.map(l => {
            const body = (
              <>
                <span className="tr-alert-dot" style={{ background: colourOf(l.captainId) }} />
                <span style={{ flex: 1, minWidth: 0, color: quayTone(l) ?? toneOf(l) ?? TONE[l.kind] ?? text }}>
                  {l.key === liveLine && <span className="tr-alert-now">Now</span>}
                  {l.quay && (
                    <span className="tr-alert-quay" aria-label={l.quay.kind === 'bid' ? 'Berth contested: ' : 'Quay full: '}>
                      <IconContested size={13} />
                    </span>
                  )}
                  {(l.kind === 'raid' || (l.kind === 'escort' && l.data?.beatenOff)) && (
                    <span className="tr-alert-raid" aria-label={l.kind === 'raid' ? 'Raid: ' : 'Escort: '}>
                      {l.kind === 'raid' ? <IconRaid size={13} /> : <IconEscort size={13} />}
                    </span>
                  )}
                  {(isUpgradeLine(l) || l.kind === 'warehouse') && (
                    <span className="tr-alert-raid tr-alert-upgrade" aria-label={l.kind === 'warehouse' ? 'Warehouse: ' : 'Port upgrade: '}>
                      <IconWarehouse size={13} />
                    </span>
                  )}
                  {isWharfArrival(l) && (
                    <span className="tr-alert-raid tr-alert-upgrade" aria-label="At her wharf: ">
                      <IconWharf size={13} />
                    </span>
                  )}
                  {l.kind === 'fitting' && l.data?.fitting === 'marque' && l.captainId !== viewerId && (
                    <span className="tr-alert-raid" aria-label="Letter of marque: ">
                      <IconPrivateer size={13} />
                    </span>
                  )}
                  {l.text}
                </span>
              </>
            );
            return (
              <li key={l.key} className={l.seqs.some(s => fresh?.has(s)) ? 'tr-alert-new' : undefined}>
                {l.port ? (
                  <button type="button" className="tr-alert-item" onClick={() => onJump(l.port!)} title="Show on the chart">
                    {body}
                  </button>
                ) : (
                  <div className="tr-alert-item tr-alert-item--static">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

const text = HUD.hudText;
const soft = HUD.hudTextSoft;
