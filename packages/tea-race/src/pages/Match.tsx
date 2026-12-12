/**
 * An online match (/match/:id): its waiting room until the host starts it, then the ordinary game
 * screen driven by the match (hooks/useGameMatch.ts). Each account is a captain, seated in the order
 * they joined, with any computer captains after them; the server runs every move.
 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import PortalNav from '../components/PortalNav';
import { Button, Label, Panel, bodySmall, dataText } from '../components/ui';
import { useGameMatch, type OnlineInfo } from '../hooks/useGameMatch';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { GameScreen } from './GameScreen';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { clearToken } from '../lib/portalAuth';
import { matchApi, showCode } from '../lib/matchClient';
import { CAPTAIN_COLOURS } from '../sim/rules';
import { FONT, UI } from '../theme';

const api = matchApi('tea-race');

export default function MatchRoute() {
  const { id } = useParams<{ id: string }>();
  return <Match key={id} id={id} />;
}

function Match({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const game = useGameMatch(id);
  const { online } = game;

  if (!online) {
    return (
      <LoadingScreen
        motif="clipper"
        caption="Loading the match…"
        error={!id ? 'Match not found.' : game.error === SESSION_EXPIRED ? SIGN_IN_AGAIN : game.error}
        actions={
          game.error === SESSION_EXPIRED ? (
            <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
          ) : (
            <>
              {id && <Button tone="primary" onClick={() => void game.reload()}>Try again</Button>}
              <Button onClick={() => navigate('/')}>Back to the lobby</Button>
            </>
          )
        }
      />
    );
  }
  if (online.status === 'lobby') return <MatchLobby online={online} onChanged={game.reload} />;
  return <GameScreen id={id} game={game} online={online} />;
}

/** Waiting for the other captains: the invite code to pass on, who is in, and Start for the host. */
function MatchLobby({ online, onChanged }: { online: OnlineInfo; onChanged: () => Promise<void> }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'start' | 'leave' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const open = online.seats.filter(s => !s.userId).length;
  const code = online.inviteCode ? showCode(online.inviteCode) : '';
  const mySeat = Number(online.captainId.slice(1)) - 1;

  const start = async () => {
    setBusy('start');
    const r = await api.start(online.matchId);
    setBusy(null);
    if (!r.ok) { setError(r.message); return; }
    await onChanged();
  };
  const leave = async () => {
    setBusy('leave');
    const r = await api.leave(online.matchId);
    setBusy(null);
    if (!r.ok) { setError(r.message); return; }
    navigate('/');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the code is on screen to read out */
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground }}>
      <PortalNav />
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
        <div data-testid="tr-match-lobby" style={{ maxWidth: 460, width: '100%' }}>
          <Panel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <Label>Online match · The Tea Race</Label>
                <h1 style={{ fontFamily: FONT.display, fontSize: '1.7rem', margin: '0.3rem 0 0', lineHeight: 1.15 }}>
                  {open > 0
                    ? `Waiting for ${open} more captain${open === 1 ? '' : 's'}`
                    : online.isHost ? 'Ready to cast off' : 'Waiting for the host to start'}
                </h1>
              </div>
              {code && open > 0 && (
                <div>
                  <Label>Invite code</Label>
                  <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.3rem' }}>
                    <span data-testid="tr-invite-code" style={{ ...dataText, fontSize: '1.6rem', fontWeight: 700, letterSpacing: '0.08em', color: UI.text }}>
                      {code}
                    </span>
                    <Button size="small" tone="quiet" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
                  </div>
                  <p style={{ ...bodySmall, margin: '0.4rem 0 0', color: UI.textFaint }}>
                    Send this code to the other captains. They open The Tea Race, type it under Join a match, and
                    take the next seat. It works until the match starts.
                  </p>
                </div>
              )}
              <div>
                <Label>Captains</Label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.3rem' }}>
                  {online.seats.map(s => (
                    <div key={s.seat} style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', ...bodySmall }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: CAPTAIN_COLOURS[s.seat % CAPTAIN_COLOURS.length] }} />
                      <span style={{ color: s.userId ? UI.text : UI.textFaint, fontWeight: s.userId ? 600 : 400 }}>
                        {s.username ?? 'Open seat'}
                        {s.seat === mySeat ? ' (you)' : ''}
                        {s.seat === 0 ? ', host' : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              {error && (
                <div role="alert" style={{ ...bodySmall, border: `1px solid ${UI.bad}`, color: UI.text, padding: '0.5rem 0.7rem' }}>
                  {error}
                </div>
              )}
              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <Button tone="quiet" onClick={() => navigate('/')}>Back to the lobby</Button>
                <Button tone={online.isHost ? 'danger' : 'quiet'} onClick={() => void leave()} disabled={busy !== null}>
                  {online.isHost ? 'Close this match' : 'Leave'}
                </Button>
                {online.isHost && (
                  <Button
                    id="tr-match-start"
                    tone="primary"
                    onClick={() => void start()}
                    disabled={busy !== null || open > 0}
                    disabledReason={open > 0 ? 'Waiting for every seat to be taken.' : undefined}
                  >
                    {busy === 'start' ? 'Starting…' : 'Start the match'}
                  </Button>
                )}
              </div>
              <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>This page checks for the other captains every few seconds.</p>
            </div>
          </Panel>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}
