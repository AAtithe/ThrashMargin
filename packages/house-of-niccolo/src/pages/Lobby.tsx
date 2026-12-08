import { useState } from 'react';
import type { Difficulty } from '../sim/types';
import { useNavigate } from 'react-router-dom';
import { FONT, UI } from '../theme';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import PortalNav from '../components/PortalNav';
import type { SaveMeta } from '../hooks/useGameLocal';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import { Button as KitButton } from '../lib/Kit';

const PAGE: React.CSSProperties = { minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body };
const CONTENT: React.CSSProperties = { maxWidth: 640, margin: '0 auto', padding: '2rem 1.5rem', flex: 1, width: '100%', boxSizing: 'border-box' };
const TITLE: React.CSSProperties = { fontFamily: FONT.display, fontSize: '2rem', letterSpacing: '0.08em', color: UI.brass, margin: '0 0 0.2rem', fontWeight: 'normal' };
const LABEL: React.CSSProperties = { fontSize: '0.75rem', letterSpacing: '0.15em', textTransform: 'uppercase', color: UI.textSoft, margin: '0 0 0.6rem' };
const CARD: React.CSSProperties = { border: `1px solid ${UI.rule}`, background: UI.panelRaised, padding: '0.8rem 1rem', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.8rem' };
const BUTTON: React.CSSProperties = { background: UI.panel, border: `1px solid ${UI.ruleStrong}`, color: UI.text, padding: '0.5rem 0.9rem', fontFamily: 'inherit', fontSize: '0.85rem', cursor: 'pointer', whiteSpace: 'nowrap' };
/** The lobby's kit buttons (lib/Kit.tsx) are a size up from the game screen's; the tone gives the colours. */
const LOBBY_BUTTON: React.CSSProperties = { padding: '0.5rem 0.9rem', fontSize: '0.85rem', whiteSpace: 'nowrap' };
/** A plain button sits a shade below its card. */
const LOBBY_PLAIN: React.CSSProperties = { ...LOBBY_BUTTON, backgroundColor: UI.panel };
/** The name field is the kit's (`kit-input`), with its border and padding in styles.css (`.nr-field`). */
const FIELD: React.CSSProperties = { flex: 1, minWidth: 0, width: 'auto' };

const DIFFICULTIES: [Difficulty, string, string][] = [
  ['apprentice', 'Apprentice', 'More credit, gentler rivals and fewer corsairs.'],
  ['factor', 'Factor', 'The house as the novels found it.'],
  ['banker', 'Banker', 'Less credit, richer and bolder rivals, more corsairs.'],
];

function relTime(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function Lobby() {
  const { saves, savesLoaded, error, createGame, deleteGame } = useGameHybrid();
  const nav = useNavigate();
  const user = getStoredUser();
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('factor');

  const handleNew = async () => {
    setStarting(true);
    const id = await Promise.resolve(createGame(name.trim() || undefined, undefined, difficulty));
    setStarting(false);
    if (id) nav(`/game/${id}`);
  };

  /**
   * Every game on the portal requires a real account. **There is no guest path, and none is to be
   * added back**: one existed and was deliberately removed. See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render,
   * so it protects nothing on its own. It still has to stay, because it is what stops the app
   * inviting somebody to found a house they cannot save.
   *
   * The real boundary is server-side, in `api/_lib/auth.ts`: `getUser(req)` requires a Bearer JWT
   * verified against JWT_SECRET, and the game endpoint 401s without one. Do not relax either half to
   * make local work easier; to check the UI, set `tm_user` in the browser console instead.
   */
  if (!user) {
    return (
      <div style={PAGE}>
        <PortalNav variant="header" />
        <div style={{ ...CONTENT, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
          <div style={{ ...CARD, flexDirection: 'column', alignItems: 'stretch', maxWidth: 360, padding: '2rem 2.2rem' }}>
            <h1 style={{ ...TITLE, textAlign: 'center' }}>The House of Niccolò</h1>
            <p style={{ color: UI.textSoft, fontSize: '0.85rem', textAlign: 'center', margin: '0 0 1.6rem' }}>
              Sign in to keep your house on your account.
            </p>
            <button
              style={{ ...BUTTON, background: UI.panelRaised, borderColor: UI.brass, color: UI.brass }}
              onClick={() => { window.location.href = '/thrash-margin/login?next=/house/'; }}
            >
              Sign in / Register →
            </button>
          </div>
        </div>
        <PortalNav variant="footer" />
      </div>
    );
  }

  // Game access, set per account on the Admin page. Presentational, like the check above: the server
  // refuses every request to a game the account does not have (api/play/[kind].ts).
  if (!hasGameAccess(user, 'house_niccolo')) {
    return <NoGameAccess title="The House of Niccolò" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  return (
    <div style={PAGE}>
      <PortalNav variant="header" />
      <div style={CONTENT}>
        <h1 style={TITLE}>The House of Niccolò</h1>
        <p style={{ color: UI.textSoft, fontSize: '0.85rem', margin: '0 0 0.6rem' }}>
          Bruges, 1460. A dyeworks, one mule train, Astorre's company in winter quarters, and twenty-four years.
        </p>
        <p style={{ color: UI.textFaint, fontSize: '0.78rem', lineHeight: 1.5, margin: '0 0 2rem' }}>
          A real-time strategy game on Ptolemy's map of the known world. Run ships and mule trains on trade
          routes from Iceland to Timbuktu, build agencies, workshops and banks, hire a condotta company
          into the wars of Burgundy, Venice and the Turk, and set agents against St Pol, Doria and the
          Vatachino. Eight chapters, after the novels, from 1460 to 1484: at the normal pace a year
          takes about six minutes, so a whole game runs to hours. Pause whenever you like.
        </p>

        {error && (
          <p role="alert" style={{ fontSize: '0.8rem', color: UI.bad, background: UI.tintBad, border: `1px solid ${UI.badRule}`, padding: '0.6rem 0.8rem', margin: '0 0 1.2rem' }}>{error}</p>
        )}

        <label htmlFor="nr-new-name" style={{ ...LABEL, display: 'block' }}>Found a new house</label>
        <div role="radiogroup" aria-label="Difficulty" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.6rem' }}>
          {DIFFICULTIES.map(([d, label, hint]) => (
            <KitButton key={d} className="nr-btn" role="radio" aria-checked={difficulty === d} tone={difficulty === d ? 'primary' : 'default'}
              style={LOBBY_BUTTON} title={hint} onClick={() => setDifficulty(d)}>{label}</KitButton>
          ))}
        </div>
        <p style={{ color: UI.textFaint, fontSize: '0.75rem', margin: '0 0 0.8rem' }}>
          {DIFFICULTIES.find(([d]) => d === difficulty)?.[2]}
        </p>
        <form
          style={{ display: 'flex', gap: '0.6rem', marginBottom: '2rem' }}
          onSubmit={e => { e.preventDefault(); if (!starting) void handleNew(); }}
        >
          <input id="nr-new-name" className="kit-input nr-field" style={FIELD} placeholder="Charetty" value={name} onChange={e => setName(e.target.value)} maxLength={40} autoComplete="off" />
          <KitButton className="nr-btn" type="submit" tone="primary" style={{ ...LOBBY_BUTTON, ...(starting ? { opacity: 0.6, cursor: 'wait' } : {}) }} disabled={starting}>
            {starting ? <BusyLabel>Founding…</BusyLabel> : 'Begin →'}
          </KitButton>
        </form>

        <h2 style={{ ...LABEL, fontWeight: 'normal' }}>Your houses</h2>
        {!savesLoaded && <LoadingRows rows={2} label="Loading your houses" />}
        {savesLoaded && saves.length === 0 && (
          <p style={{ color: UI.textSoft, fontSize: '0.85rem', border: `1px dashed ${UI.rule}`, padding: '0.9rem 1rem', margin: 0 }}>
            None yet. Name your house above and begin.
          </p>
        )}
        {saves.map(save => (
          <SaveCard
            key={save.id}
            save={save}
            confirming={confirmDelete === save.id}
            onConfirm={() => setConfirmDelete(save.id)}
            onCancel={() => setConfirmDelete(null)}
            onContinue={() => nav(`/game/${save.id}`)}
            onDelete={() => { deleteGame(save.id); setConfirmDelete(null); }}
          />
        ))}
      </div>
      <PortalNav variant="footer" />
    </div>
  );
}

function SaveCard({ save, confirming, onConfirm, onCancel, onContinue, onDelete }: {
  save: SaveMeta;
  confirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onContinue: () => void;
  onDelete: () => void;
}) {
  return (
    <div style={{ ...CARD, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 8rem', minWidth: 0 }}>
        <div style={{ color: UI.brass, fontSize: '0.95rem', fontFamily: FONT.display, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{save.name}</div>
        <div style={{ fontSize: '0.75rem', color: UI.textSoft, marginTop: 2 }}>{save.status === 'completed' ? 'Ledger closed' : `Year ${save.turn}`} · {relTime(save.savedAt)}</div>
      </div>
      <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
        {confirming ? (
          <>
            <span style={{ color: UI.bad, fontSize: '0.78rem' }}>Delete for good?</span>
            <KitButton className="nr-btn" tone="danger" style={LOBBY_BUTTON} onClick={onDelete}>Yes</KitButton>
            <KitButton className="nr-btn" style={LOBBY_PLAIN} onClick={onCancel}>No</KitButton>
          </>
        ) : (
          <>
            <KitButton className="nr-btn" style={LOBBY_PLAIN} onClick={onContinue}>Continue →</KitButton>
            <KitButton className="nr-btn" tone="quiet" style={LOBBY_BUTTON} onClick={onConfirm}>Delete</KitButton>
          </>
        )}
      </div>
    </div>
  );
}
