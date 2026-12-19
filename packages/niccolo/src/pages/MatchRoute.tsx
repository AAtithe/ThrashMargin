/**
 * An online match (/match/:id): its waiting room until the host starts it, then the ordinary game
 * screen played from this seat's own house (hooks/useBancoMatch.ts). Each account runs a house in one
 * free-play world; every house gives its week before it turns (sim/online.ts).
 *
 * The game screen's code is fetched alongside the match, as the single-player route does
 * (pages/GameRoute.tsx), so a long match does not wait for one download after the other.
 */
import { useEffect, useState, type ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import PortalNav from '../components/PortalNav';
import CampaignLoading from '../components/CampaignLoading';
import { useBancoMatch, type BancoOnline } from '../hooks/useBancoMatch';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { clearToken } from '../lib/portalAuth';
import { matchApi, showCode } from '../lib/matchClient';
import { Button } from '../lib/Kit';
import type { GameScreenProps } from './GameScreen';
import { FONT, UI } from '../theme';

const api = matchApi('niccolo');
type Screen = ComponentType<GameScreenProps>;
const loadScreen = () => import('./GameScreen');

export default function MatchRoute() {
  const { id } = useParams<{ id: string }>();
  return <Match key={id} id={id} />;
}

function Match({ id }: { id: string | undefined }) {
  const nav = useNavigate();
  const game = useBancoMatch(id);
  const { online } = game;
  const [screen, setScreen] = useState<Screen | null>(null);
  const [chunkFailed, setChunkFailed] = useState(false);
  const fetchScreen = () => {
    setChunkFailed(false);
    loadScreen().then(m => setScreen(() => m.default), () => setChunkFailed(true));
  };
  useEffect(fetchScreen, []);

  if (online?.status === 'lobby') return <MatchLobby online={online} onChanged={game.reload} />;
  const GameScreen = screen;
  if (online && GameScreen && game.state) return <GameScreen game={game} online={online} />;

  const error = !id ? 'Match not found.' : game.error ?? (chunkFailed ? 'The game could not be downloaded. Check the connection and try again.' : null);
  return (
    <CampaignLoading
      error={error}
      onRetry={() => {
        if (chunkFailed) fetchScreen();
        void game.reload();
      }}
      onBack={() => nav('/')}
      onSignIn={game.error === SESSION_EXPIRED ? () => { clearToken(); nav('/'); } : undefined}
    />
  );
}

/** Waiting for the other houses: the invite code to pass on, who is in, and Start for the host. */
function MatchLobby({ online, onChanged }: { online: BancoOnline; onChanged: () => Promise<void> }) {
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
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the code is on screen to read out */
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav variant="header" />
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
        <div data-testid="nc-match-lobby" style={{ maxWidth: 480, width: '100%', background: UI.panel, border: `1px solid ${UI.rule}`, padding: '1.4rem 1.6rem' }}>
          <p style={{ margin: 0, fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: UI.textFaint }}>
            Online match · Banco di Niccolò{online.name ? ` · ${online.name}` : ''}
          </p>
          <h1 style={{ fontFamily: FONT.display, fontSize: '1.6rem', margin: '0.3rem 0 1rem', lineHeight: 1.15 }}>
            {open > 0
              ? `Waiting for ${open} more house${open === 1 ? '' : 's'}`
              : online.isHost ? 'Every house is here' : 'Waiting for the host to start'}
          </h1>
          {code && open > 0 && (
            <div style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.75rem', color: UI.textSoft }}>Invite code</div>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.3rem' }}>
                <span data-testid="nc-invite-code" style={{ fontFamily: FONT.data, fontSize: '1.5rem', fontWeight: 700, letterSpacing: '0.08em' }}>{code}</span>
                <Button size="small" tone="quiet" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
              </div>
              <p style={{ margin: '0.4rem 0 0', fontSize: '0.8rem', color: UI.textFaint }}>
                Send this code to the other merchants. They open Banco di Niccolò, type it under Join a match, and
                take the next house. It works until the match starts.
              </p>
            </div>
          )}
          <div style={{ fontSize: '0.75rem', color: UI.textSoft }}>Houses</div>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0.3rem 0 1rem' }}>
            {online.seats.map(s => (
              <li key={s.seat} style={{ fontSize: '0.9rem', color: s.userId ? UI.text : UI.textFaint, padding: '0.15rem 0' }}>
                {s.username ?? 'An empty house'}{s.seat === online.seat ? ' (you)' : ''}{s.seat === 0 ? ', host' : ''}
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" style={{ fontSize: '0.8rem', border: `1px solid ${UI.badRule}`, background: UI.tintBad, padding: '0.5rem 0.7rem', margin: '0 0 1rem' }}>
              {error}
            </p>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <Button tone="quiet" onClick={() => nav('/')}>Back to the lobby</Button>
            <Button tone={online.isHost ? 'danger' : 'quiet'} onClick={() => void leave()} disabled={busy !== null}>
              {online.isHost ? 'Close this match' : 'Leave'}
            </Button>
            {online.isHost && (
              <Button
                id="nc-match-start"
                tone="primary"
                onClick={() => void start()}
                disabled={busy !== null || open > 0}
                disabledReason={open > 0 ? 'Waiting for every house to be taken.' : undefined}
              >
                {busy === 'start' ? 'Starting…' : 'Start the match'}
              </Button>
            )}
          </div>
          <p style={{ margin: '0.8rem 0 0', fontSize: '0.75rem', color: UI.textFaint }}>This page checks for the other houses every few seconds.</p>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}
