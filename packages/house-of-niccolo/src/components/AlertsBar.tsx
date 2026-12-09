/**
 * The alerts strip over the map: what waits on a decision (sim/alerts.ts), the most urgent first.
 * Collapsed it is one carved row: a bell with the count, and the first alerts as plaques (as many
 * as the width allows). "All" opens the whole list over the map. Each alert does the obvious thing
 * when pressed: selects its unit or city, or opens the page it concerns. A note (the info level) can
 * be put away with its ×; it stays away while its condition holds (GameScreen keeps the list, per
 * save). Warnings and urgent alerts cannot be put away.
 */
import { useEffect, useRef, useState } from 'react';
import type { Alert, AlertLevel } from '../sim/alerts';
import { Icon } from './icons';

export const LEVEL_LABEL: Record<AlertLevel, string> = { urgent: 'Urgent', warn: 'Warning', info: 'Note' };

/** What pressing an alert does, said as the button's purpose. */
function actionHint(a: Alert): string {
  switch (a.action) {
    case 'repay': return 'Open the credit line';
    case 'select-unit': return 'Select the unit';
    case 'select-city': return 'Show the city';
    case 'read-chapter': return 'Read the chapter';
    case 'open-condotte': return 'Open the condotte';
    case 'open-rivals': return 'Open the rivals';
    case 'open-house': return 'Open the house';
    default: return '';
  }
}

export function AlertsBar({ list, onAct, onDismiss, hidden = 0, onRestore }: {
  list: Alert[];
  onAct: (a: Alert) => void;
  /** Put a note away. */
  onDismiss?: (a: Alert) => void;
  /** How many notes are put away, and how to bring them back. */
  hidden?: number;
  onRestore?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const urgent = list.filter(a => a.level === 'urgent').length;
  const top = list[0]?.level ?? null;

  // Closes on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => { if (list.length === 0 && hidden === 0) setOpen(false); }, [list.length, hidden]);

  const press = (a: Alert) => {
    setOpen(false);
    onAct(a);
  };

  return (
    <div
      ref={wrap}
      id="hn-alerts"
      className={`hn-alerts hn-wood${top ? ` is-${top}` : ''}`}
      role="region"
      aria-label="Alerts"
      onKeyDown={e => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          setOpen(false);
        }
      }}
    >
      <span className="hn-alerts-count" title={`${list.length} alert${list.length === 1 ? '' : 's'}${urgent ? `, ${urgent} urgent` : ''}`}>
        <Icon name="bell" size={18} />
        <span className="hn-alerts-n">{list.length}</span>
        <span className="kit-sr-only">alert{list.length === 1 ? '' : 's'}{urgent ? `, ${urgent} urgent` : ''}</span>
      </span>
      <div className="hn-alerts-row">
        {list.length === 0 && <span className="hn-alerts-quiet">{hidden ? 'Nothing waits on you but the notes put away.' : 'All quiet. Nothing waits on you.'}</span>}
        {list.slice(0, 3).map(a => (
          <span key={a.id} className={`hn-alert-chipwrap is-${a.level}`}>
            <button type="button" className={`hn-alert-chip is-${a.level}`} onClick={() => press(a)}
              title={`${LEVEL_LABEL[a.level]}: ${a.text}${a.action ? ` (${actionHint(a)})` : ''}`}>
              <span className="hn-alert-mark" aria-hidden />
              <span className="kit-sr-only">{LEVEL_LABEL[a.level]}: </span>
              <span className="hn-alert-text">{a.text}</span>
            </button>
            {a.level === 'info' && onDismiss && (
              <button type="button" className="hn-alert-x" aria-label={`Put away the note: ${a.text}`} title="Put this note away"
                onClick={() => onDismiss(a)}>
                <span aria-hidden>×</span>
              </button>
            )}
          </span>
        ))}
      </div>
      {(list.length > 0 || hidden > 0) && (
        <button type="button" className="kit-btn kit-btn--small nr-btn hn-woodbtn hn-alerts-all" aria-expanded={open}
          aria-controls="hn-alerts-list" onClick={() => setOpen(o => !o)}>
          {open ? 'Close' : list.length ? `All ${list.length}` : `${hidden} put away`}
        </button>
      )}
      {open && (
        <div className="hn-alerts-list hn-parchment" id="hn-alerts-list">
          <ul>
            {list.map(a => (
              <li key={a.id} className="hn-alert-li">
                <button type="button" className={`hn-alert-item is-${a.level}`} onClick={() => press(a)}>
                  <span className={`hn-alert-level is-${a.level}`}>{LEVEL_LABEL[a.level]}</span>
                  <span className="hn-alert-body">
                    <span>{a.text}</span>
                    {a.action && <span className="hn-alert-go">{actionHint(a)} →</span>}
                  </span>
                </button>
                {a.level === 'info' && onDismiss && (
                  <button type="button" className="kit-btn kit-btn--small kit-btn--quiet nr-btn hn-alert-put" aria-label={`Put away the note: ${a.text}`}
                    onClick={() => onDismiss(a)}>
                    Put away
                  </button>
                )}
              </li>
            ))}
          </ul>
          {hidden > 0 && onRestore && (
            <p className="hn-alerts-hidden">
              {hidden} note{hidden === 1 ? '' : 's'} put away; each comes back by itself if its matter clears and returns.{' '}
              <button type="button" className="kit-btn kit-btn--small kit-btn--quiet nr-btn" onClick={onRestore}>Show them again</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
