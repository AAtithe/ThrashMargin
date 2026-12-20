/**
 * The alert feed: the latest lines of the chronicle as a short stack down the left of the chart, the
 * way an RTS lists "unit under attack" and "construction complete". An item that names a port is a
 * button that sends the chart there. Folds to a single chip.
 */
import { type CSSProperties } from 'react';
import { FONT, UI, HUD } from '../../theme';
import type { Captain, LogEntry, LogKind, PortId } from '../../sim/types';
import { portInText } from './geo';

const TONE: Partial<Record<LogKind, string>> = {
  deliver: HUD.gain,
  storm: HUD.loss,
  piracy: HUD.loss,
  missed: HUD.loss,
  lapse: UI.warn,
  declare: UI.warn,
  victory: UI.brass,
  teaRace: UI.brass,
  arrive: UI.verdigris,
  share: UI.verdigris,
  ship: UI.verdigris,
};

/** Kinds that are routine noise in a feed meant for what changed. */
const QUIET: Set<LogKind> = new Set(['roll']);

export interface AlertFeedProps {
  log: LogEntry[];
  captains: Captain[];
  round: number;
  open: boolean;
  onToggle: (open: boolean) => void;
  onJump: (port: PortId) => void;
  style?: CSSProperties;
  limit?: number;
}

export default function AlertFeed({ log, captains, round, open, onToggle, onJump, style, limit = 6 }: AlertFeedProps) {
  const recent = log.filter(e => !QUIET.has(e.kind) && e.round >= round - 1).slice(-limit).reverse();
  const colourOf = (id: string | null) => captains.find(c => c.id === id)?.colour ?? UI.textFaint;

  if (!open) {
    return (
      <button type="button" className="tr-hud-btn" style={{ ...chip, ...style }} onClick={() => onToggle(true)} aria-expanded={false} id="cmd-alerts-open">
        Alerts{recent.length > 0 ? ` (${recent.length})` : ''}
      </button>
    );
  }

  return (
    <section className="tr-hud-frame tr-card-enter" style={{ ...feed, ...style }} aria-label="Alerts">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
        <span style={{ fontFamily: FONT.ui, fontSize: '0.6rem', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: soft }}>
          Alerts · round {round}
        </span>
        <button type="button" className="tr-icon-btn" onClick={() => onToggle(false)} aria-label="Fold the alerts" aria-expanded style={foldBtn}>
          –
        </button>
      </div>
      {recent.length === 0 ? (
        <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', color: soft }}>Quiet seas.</span>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 3 }} aria-live="polite">
          {recent.map(e => {
            const port = portInText(e.text);
            const body = (
              <>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: colourOf(e.captainId), flex: '0 0 auto', marginTop: 5 }} />
                <span style={{ flex: 1, minWidth: 0, color: TONE[e.kind] ?? text }}>{e.text}</span>
              </>
            );
            return (
              <li key={e.seq}>
                {port ? (
                  <button type="button" style={item} onClick={() => onJump(port)} title="Show on the chart">
                    {body}
                  </button>
                ) : (
                  <div style={{ ...item, cursor: 'default' }}>{body}</div>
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

const feed: CSSProperties = {
  width: 250,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem',
  padding: '0.45rem 0.5rem',
  color: text,
  maxHeight: '45%',
  overflowY: 'auto',
};

const item: CSSProperties = {
  display: 'flex',
  gap: '0.4rem',
  width: '100%',
  textAlign: 'left',
  background: 'none',
  border: 'none',
  borderLeft: `2px solid ${UI.rule}`,
  padding: '0.15rem 0.3rem',
  fontFamily: FONT.body,
  fontSize: '0.74rem',
  lineHeight: 1.3,
  color: text,
  cursor: 'pointer',
};

const chip: CSSProperties = {
  minHeight: 36,
  padding: '0 0.7rem',
  fontSize: '0.8rem',
  cursor: 'pointer',
};

const foldBtn: CSSProperties = {
  background: 'none',
  border: `1px solid ${UI.rule}`,
  borderRadius: 2,
  color: soft,
  cursor: 'pointer',
  width: 26,
  height: 26,
  fontFamily: FONT.data,
};
