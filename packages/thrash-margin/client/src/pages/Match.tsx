/**
 * An online match (/match/:id): its lobby until the host starts it, then the ordinary game screen
 * driven by the match (hooks/useGameMatch.ts). Two accounts, each a human faction, against the
 * computer factions the host chose; the server runs every move (api/game/match.ts).
 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FACTION_COLORS } from 'shared/sim';
import PortalNav from '../components/PortalNav';
import { Button, Label, Muted } from '../components/ui';
import { useGameMatch, type OnlineInfo } from '../hooks/useGameMatch';
import { GameScreen } from './Game';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { SESSION_EXPIRED } from '../lib/api';
import { clearToken } from '../lib/token';
import { matchApi, showCode } from '../lib/matchClient';
import { FONT, UI } from '../theme';

const api = matchApi('thrash-margin');

export default function MatchRoute() {
  const { id } = useParams<{ id: string }>();
  return <Match key={id} id={id} />;
}

function Match({ id }: { id: string | undefined }) {
  const nav = useNavigate();
  const game = useGameMatch(id);
  const { online } = game;

  if (!online) {
    return (
      <LoadingScreen
        motif="territories"
        caption="Loading the match…"
        accent={UI.accent}
        error={!id ? 'Match not found.' : game.error === SESSION_EXPIRED ? SIGN_IN_AGAIN : game.error}
        actions={
          game.error === SESSION_EXPIRED ? (
            <Button tone="primary" onClick={() => { clearToken(); nav('/'); }}>Sign in again</Button>
          ) : (
            <>
              {id && <Button tone="primary" onClick={() => void game.reload()}>Try again</Button>}
              <Button tone="quiet" onClick={() => nav('/')}>Back to the lobby</Button>
            </>
          )
        }
      />
    );
  }
  if (online.status === 'lobby') return <MatchLobby online={online} onChanged={game.reload} />;
  return <GameScreen id={id} game={game} online={online} />;
}

/** Waiting for the second player: the invite code to pass on, who is in, and Start for the host. */
function MatchLobby({ online, onChanged }: { online: OnlineInfo; onChanged: () => Promise<void> }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState<'start' | 'leave' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const open = online.seats.filter(s => !s.userId).length;
  const code = online.inviteCode ? showCode(online.inviteCode) : '';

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
    nav('/');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* the code is on screen to read out */ }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground }}>
      <PortalNav variant="header" />
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <div data-testid="tm-match-lobby" style={{ background: UI.panel, border: `1px solid ${UI.rule}`, borderRadius: 12, padding: '26px 24px', maxWidth: 440, width: '100%', display: 'grid', gap: 16 }}>
          <div>
            <Label>Online match · Thrash Margin</Label>
            <h1 style={{ fontFamily: FONT.display, fontSize: 28, margin: '6px 0 0', fontWeight: 600 }}>
              {open ? 'Waiting for a second player' : online.isHost ? 'Ready to start' : 'Waiting for the host to start'}
            </h1>
          </div>
          {code && open > 0 && (
            <div>
              <Label style={{ marginBottom: 6 }}>Invite code</Label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span data-testid="tm-invite-code" style={{ fontFamily: FONT.data, fontSize: 26, fontWeight: 700, letterSpacing: '0.08em' }}>{code}</span>
                <Button small tone="quiet" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
              </div>
              <Muted style={{ marginTop: 6 }}>Send this code to the other player. They open Thrash Margin, choose Join a match, and type it in. It works until the match starts.</Muted>
            </div>
          )}
          <div>
            <Label style={{ marginBottom: 6 }}>Players</Label>
            <div style={{ display: 'grid', gap: 6 }}>
              {online.seats.map(s => {
                const fc = FACTION_COLORS[s.seat + 1];
                return (
                  <div key={s.seat} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
                    <span style={{ width: 12, height: 12, borderRadius: 3, background: fc.fill, border: `1px solid ${fc.edge}` }} />
                    <span style={{ fontWeight: s.userId ? 600 : 400, color: s.userId ? UI.text : UI.textSoft }}>
                      {s.username ?? 'Open seat'}{s.seat === online.faction - 1 ? ' (you)' : ''}{s.seat === 0 ? ', host' : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          {error && <div role="alert" style={{ background: UI.dangerBg, border: `1px solid ${UI.bad}`, color: UI.dangerText, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <Button tone="quiet" onClick={() => nav('/')}>Back to the lobby</Button>
            <Button tone={online.isHost ? 'danger' : 'quiet'} onClick={() => void leave()} disabled={busy !== null}>
              {online.isHost ? 'Close this match' : 'Leave'}
            </Button>
            {online.isHost && (
              <Button id="tm-match-start" tone="primary" icon="next" onClick={() => void start()} disabled={busy !== null || open > 0}
                disabledReason={open > 0 ? 'Waiting for the second player to join.' : null}>
                {busy === 'start' ? 'Starting…' : 'Start the match'}
              </Button>
            )}
          </div>
          <Muted>This page checks for the other player every few seconds.</Muted>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}
