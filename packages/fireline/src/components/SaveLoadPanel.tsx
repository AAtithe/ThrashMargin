import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { SaveMeta } from '../hooks/useSaves';
import { Field } from '../lib/Kit';
import { BusyLabel } from '../lib/Loading';
import { TICKS_PER_SECOND } from '../sim/rules';
import type { GameState } from '../sim/types';
import { UI } from '../theme';

/**
 * Save and load, mid-battle. The battle autosaves every 15 seconds into its own row; this panel adds
 * the three things autosave cannot do:
 *
 * - Save now: send the battle as it stands this moment, and say when the server has it.
 * - Save a copy: a save point. The battle as it stands goes into a new save under its own name, and
 *   play carries on in the original, so a later mistake can be undone by opening the copy.
 * - Open another battle: the current one is saved first, then the chosen save opens in its place.
 *
 * A campaign or war battle saves inside its campaign or war, which is one row, so it gets Save now
 * only: a copy or a switch there would be of the whole career, which belongs to the lobby.
 */

export interface BattleFiles {
  list: SaveMeta[];
  loaded: boolean;
  refresh: () => void;
  copy: (s: GameState, name: string) => Promise<string | null>;
}

export function battleClock(s: GameState): string {
  const secs = Math.floor(s.tick / TICKS_PER_SECOND);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

function ago(at: number, now: number): string {
  const secs = Math.max(0, Math.round((now - at) / 1000));
  if (secs < 5) return 'just now';
  if (secs < 60) return `${secs} seconds ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return mins === 1 ? 'a minute ago' : `${mins} minutes ago`;
  return new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function rowDetail(m: SaveMeta): string {
  const what = m.kind === 'campaign' ? `Campaign, ${m.turn} won` : m.kind === 'planet' ? `War, turn ${m.turn}` : `${m.turn} min`;
  const how = m.status === 'victory' ? 'won' : m.status === 'defeated' ? 'lost' : 'in progress';
  return `${what} · ${how}`;
}

export default function SaveLoadPanel({
  s,
  cloud,
  lastSaved,
  saveError,
  saving,
  files,
  onSaveNow,
  onOpen,
  onClose,
}: {
  s: GameState;
  cloud: boolean;
  lastSaved: number | null;
  saveError: string | null;
  /** A Save now is waiting on the server. */
  saving: boolean;
  files?: BattleFiles;
  onSaveNow: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [copyName, setCopyName] = useState(() => `${s.name} · T+${battleClock(s)}`.slice(0, 40));
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    files?.refresh();
    const iv = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(iv);
    // Once, on opening: the list is fetched again each time the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => setNow(Date.now()), [lastSaved]);

  const where = cloud ? 'to your account' : 'in this browser';
  const status = saveError
    ? saveError
    : saving
      ? 'Saving…'
      : lastSaved
        ? `Last saved ${ago(lastSaved, now)} ${where}. Autosaves every 15 seconds while you play.`
        : `Autosaves ${where} every 15 seconds while you play.`;

  const saveCopy = async () => {
    if (!files || copying) return;
    setCopying(true);
    setCopied(null);
    setCopyFailed(false);
    const id = await files.copy(s, copyName.trim() || `${s.name} (copy)`);
    setCopying(false);
    if (id) setCopied(copyName.trim() || `${s.name} (copy)`);
    else setCopyFailed(true);
  };

  const others = files ? files.list.filter(m => m.id !== s.id) : [];

  return (
    <div style={scrim} onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Save and load"
        className="fl-d-sheet"
        style={sheet}
        tabIndex={-1}
        data-testid="save-panel"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <div style={head}>
          <strong style={{ fontSize: '0.95rem' }}>Save and load</strong>
          <span style={{ fontSize: '0.75rem', color: UI.textFaint }}>Time holds while this is open</span>
        </div>

        <section style={section} aria-labelledby="fl-save-now">
          <h3 id="fl-save-now" style={h3}>
            This battle
          </h3>
          <p style={{ ...note, color: saveError ? UI.bad : UI.textSoft }} role="status" data-testid="save-status">
            {status}
          </p>
          <div>
            <button type="button" className="fl-d-btn fl-d-primary" style={btn} onClick={onSaveNow} disabled={saving} data-testid="save-now">
              {saving ? <BusyLabel>Saving</BusyLabel> : 'Save now'}
            </button>
          </div>
        </section>

        {files ? (
          <>
            <section style={section} aria-labelledby="fl-save-copy">
              <h3 id="fl-save-copy" style={h3}>
                Save a copy
              </h3>
              <p style={note}>
                Keeps the battle as it stands now as a separate save. You carry on playing this one; open the copy later to go back to
                this moment.
              </p>
              <Field label="Name of the copy" value={copyName} maxLength={40} onChange={e => setCopyName(e.target.value)} data-testid="copy-name" />
              <div>
                <button type="button" className="fl-d-btn" style={btn} onClick={saveCopy} disabled={copying} data-testid="save-copy">
                  {copying ? <BusyLabel>Saving copy</BusyLabel> : 'Save a copy'}
                </button>
              </div>
              {copied && (
                <p style={{ ...note, color: UI.good }} role="status" data-testid="copy-done">
                  Saved as "{copied}". It is in the list below and in the lobby.
                </p>
              )}
              {copyFailed && (
                <p style={{ ...note, color: UI.bad }} role="alert">
                  {saveError ?? 'The copy could not be saved.'}
                </p>
              )}
            </section>

            <section style={section} aria-labelledby="fl-load">
              <h3 id="fl-load" style={h3}>
                Open another battle
              </h3>
              <p style={note}>This battle is saved first, so nothing here is lost.</p>
              {!files.loaded ? (
                <p style={note}>Loading your saves…</p>
              ) : others.length === 0 ? (
                <p style={note}>No other saved battles yet. Save a copy above to make one.</p>
              ) : (
                <ul style={list} data-testid="load-list">
                  {others.map(m => (
                    <li key={m.id} style={row}>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={rowName}>{m.name}</span>
                        <span style={rowMeta}>
                          {rowDetail(m)} · saved {ago(m.savedAt, now)}
                        </span>
                      </span>
                      <button type="button" className="fl-d-btn" style={btn} onClick={() => onOpen(m.id)} aria-label={`Open ${m.name}`}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : (
          <p style={note}>
            This battle saves inside its {s.planet ? 'war' : 'campaign'}. To open a different save, leave the battle and choose one in the
            lobby.
          </p>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="fl-d-btn" style={btn} onClick={onClose} data-testid="save-close">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

const scrim: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1600,
  background: UI.scrim,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'flex-start',
  padding: '48px 8px 8px',
  overflowY: 'auto',
};

const sheet: CSSProperties = {
  background: 'linear-gradient(180deg, var(--d-console-hi), var(--ui-panel) 90px)',
  border: '1px solid var(--d-btn-rule)',
  borderTop: `3px solid ${UI.accent}`,
  borderRadius: 8,
  padding: 16,
  width: 'min(460px, 100%)',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  boxShadow: `0 10px 40px ${UI.shadow}`,
  color: UI.text,
  outline: 'none',
};

const head: CSSProperties = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' };
const section: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 10, borderTop: `1px solid ${UI.rule}` };
const h3: CSSProperties = { margin: 0, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: UI.textSoft };
const note: CSSProperties = { margin: 0, fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.4 };
const btn: CSSProperties = { minHeight: 40, padding: '0 14px' };
const list: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' };
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', border: `1px solid ${UI.rule}`, borderRadius: 4 };
const rowName: CSSProperties = { display: 'block', fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const rowMeta: CSSProperties = { display: 'block', fontSize: '0.72rem', color: UI.textFaint };
