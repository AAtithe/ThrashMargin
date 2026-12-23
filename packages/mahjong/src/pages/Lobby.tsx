import { useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import { Button, Field, SelectField, Toggle } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import PortalNav from '../components/PortalNav';
import Shell, { Card, body, display, eyebrow } from '../components/Shell';
import Tile from '../components/Tile';
import { PRESETS, gameLengthLabel, type Difficulty, type GameLength, type Settings } from '../sim/state';
import { FELT, UI } from '../theme';

const DIFFICULTY_TEXT: Record<Difficulty, string> = {
  easy: 'Easy: they build hands but make loose discards and claim anything.',
  normal: 'Normal: sound discards and sensible claims.',
  hard: 'Hard: sound play, defence when someone looks close, and an eye on the faan minimum.',
};

function presetFor(s: Settings): keyof typeof PRESETS | null {
  for (const key of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
    const p = PRESETS[key].settings;
    if ((Object.keys(p) as (keyof Settings)[]).every(k => p[k] === s[k])) return key;
  }
  return null;
}

/** A fan of tiles for the header. */
function HeroTiles() {
  const kinds = [31, 27, 4, 13, 22, 32, 33];
  return (
    <div aria-hidden style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', height: 104, marginTop: 6 }}>
      {kinds.map((k, i) => {
        const mid = (kinds.length - 1) / 2;
        const a = (i - mid) * 7;
        return (
          <span key={k} style={{ transform: `rotate(${a}deg) translateY(${Math.abs(i - mid) * 5}px)`, transformOrigin: '50% 140%', margin: '0 -3px' }}>
            <Tile kind={k} w={52} showIndex={false} />
          </span>
        );
      })}
    </div>
  );
}

const errorBanner: CSSProperties = { background: UI.accentSoft, color: UI.bad, border: `1px solid ${UI.rule}`, borderRadius: 10, padding: '0.7rem 1rem' };

export default function Lobby() {
  const navigate = useNavigate();
  const { saves, savesLoaded, error, createGame, loadGame, deleteGame } = useGameHybrid();
  const user = getStoredUser();
  const [name, setName] = useState('');
  const [settings, setSettings] = useState<Settings>(PRESETS.learner.settings);
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page,
  // which is off screen by then (2026-12-23). A failed delete still reports at the top.
  const [refused, setRefused] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const chosen = presetFor(settings);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings(prev => ({ ...prev, [k]: v }));

  /**
   * Every game on the portal requires a real account. There is no guest path, and none is to be
   * added back: one existed and was deliberately removed. See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render.
   * The real boundary is server-side (api/_lib/auth.ts and api/play/[kind].ts), where every request
   * without a valid session is refused with 401. Do not relax either half to make local work easier.
   */
  if (!user) {
    return (
      <Shell>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
          <Card style={{ width: 380, maxWidth: '100%', textAlign: 'center' }}>
            <h1 style={{ ...display, fontSize: '1.6rem', marginBottom: '0.6rem' }}>Mahjong</h1>
            <p style={{ ...body, marginBottom: '1.4rem' }}>Sign in to keep your games and lessons on your account.</p>
            <Button tone="primary" onClick={() => { window.location.href = '/thrash-margin/login?next=/mahjong/'; }}>
              Sign in / Register
            </Button>
          </Card>
        </div>
      </Shell>
    );
  }

  // Game access, set per account on the Admin page. Presentational, like the check above: the
  // server refuses every request to a game the account does not have (api/play/[kind].ts).
  if (!hasGameAccess(user, 'mahjong')) {
    return <NoGameAccess title="Mahjong" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  const begin = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(false);
    try {
      const id = await createGame(name || 'Mahjong', { settings, seed: seed.trim() || undefined, playerName: user.username });
      if (id) navigate(`/game/${id}`);
      else setRefused(true);
    } finally {
      setBusy(false);
    }
  };

  const open = async (id: string) => {
    await loadGame(id);
    navigate(`/game/${id}`);
  };

  return (
    <Shell>
      <header style={{ textAlign: 'center', marginBottom: '1.6rem' }}>
        <HeroTiles />
        <p style={{ ...eyebrow, marginTop: '1.6rem' }}>Hong Kong rules · You against three</p>
        <h1 style={{ ...display, fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Mahjong</h1>
        <p style={{ ...body, maxWidth: '56ch', margin: '0.6rem auto 0' }}>
          Draw, discard and build four sets and a pair before anyone else. A coach sits at your shoulder
          the whole way: it suggests a discard, tells you why, and explains every claim and every score.
        </p>
      </header>

      {error && !refused && (
        <div role="alert" style={{ ...errorBanner, marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 16 }}>
        <Card title="New to mahjong?" testId="learn-card">
          <p style={{ ...body, marginBottom: '1rem' }}>
            Seven short lessons, each with a few things to try: the tiles, the sets, a winning hand, a turn,
            claiming discards, scoring and simple strategy. About fifteen minutes in all.
          </p>
          <Link to="/learn" className="kit-btn kit-btn--primary" data-testid="start-lessons">
            Start the lessons
          </Link>
          <div className="mj-felt" aria-hidden style={{ marginTop: 18, padding: '14px 10px 10px', display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {[[1, 2, 3], [15, 15, 15], [20, 21, 22], [31, 31, 31], [27, 27]].map((g, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div style={{ display: 'flex', gap: 1 }}>
                  {g.map((x, j) => <Tile key={j} kind={x} w={30} showIndex={false} />)}
                </div>
                <span style={{ fontSize: '0.7rem', color: FELT.soft }}>{i === 4 ? 'Pair' : g[0] === g[1] ? 'Pung' : 'Chow'}</span>
              </div>
            ))}
          </div>
          <p style={{ ...body, fontSize: '0.85rem', marginTop: 10 }}>
            Four sets and a pair: that is a winning hand. The lessons show you how to build one.
          </p>
        </Card>

        <Card title="A new game" testId="new-game">
          <div style={{ display: 'grid', gap: 12 }}>
            <Field label="Name this game" value={name} placeholder="Friday night table" onChange={e => setName(e.target.value)} maxLength={60} />
            <div>
              <div className="kit-label" style={{ marginBottom: 6 }}>How to play</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map(k => (
                  <Button key={k} tone={chosen === k ? 'primary' : 'default'} onClick={() => setSettings(PRESETS[k].settings)}>
                    {PRESETS[k].label}
                  </Button>
                ))}
              </div>
              <p className="kit-hint" style={{ marginTop: 6 }}>{chosen ? PRESETS[chosen].blurb : 'Your own mixture of the settings below.'}</p>
            </div>
            <SelectField label="Opponents" value={settings.difficulty} onChange={e => set('difficulty', e.target.value as Difficulty)} hint={DIFFICULTY_TEXT[settings.difficulty]}>
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard</option>
            </SelectField>
            <SelectField label="Length" value={settings.length} onChange={e => set('length', e.target.value as GameLength)}>
              {(['quick', 'east', 'south', 'full'] as GameLength[]).map(l => (
                <option key={l} value={l}>{gameLengthLabel(l)}</option>
              ))}
            </SelectField>
            <SelectField
              label="Faan needed to win"
              value={String(settings.minFaan)}
              onChange={e => set('minFaan', Number(e.target.value) as Settings['minFaan'])}
              hint={settings.minFaan === 0 ? 'Any complete hand wins. The best way to learn.' : settings.minFaan === 3 ? 'The Hong Kong club standard: plan a scoring hand from the start.' : 'A hand needs one scoring pattern.'}
            >
              <option value="0">None (any complete hand)</option>
              <option value="1">1 faan</option>
              <option value="3">3 faan (club rules)</option>
            </SelectField>
            <Toggle pressed={settings.flowers} onPressedChange={v => set('flowers', v)}>
              Flowers and seasons
            </Toggle>
            <Field label="Seed (optional)" value={seed} placeholder="leave blank for a fresh deal" onChange={e => setSeed(e.target.value)} maxLength={64} hint="The same seed deals the same walls, for replaying a game exactly." />
            {error && refused && <div role="alert" data-testid="refused" style={errorBanner}>{error}</div>}
            <Button tone="primary" onClick={begin} disabled={busy} data-testid="begin">
              {busy ? <BusyLabel>Dealing</BusyLabel> : 'Begin the game'}
            </Button>
          </div>
        </Card>
      </div>

      <Card title="Your games" testId="saves">
        {!savesLoaded ? (
          <LoadingRows />
        ) : saves.length === 0 ? (
          <p style={body}>No games yet. Begin one above, or start with the lessons.</p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {saves.map(s => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '0.55rem 0.8rem', border: `1px solid ${UI.rule}`, borderRadius: 10, background: UI.raised }}>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ fontWeight: 700, color: UI.text }}>{s.name}</div>
                  <div style={{ fontSize: '0.8rem', color: UI.faint }}>
                    {s.status === 'victory' ? 'Finished' : `Hand ${s.turn}`} · saved {new Date(s.savedAt).toLocaleString()}
                  </div>
                </div>
                <Button tone="primary" size="small" onClick={() => open(s.id)}>{s.status === 'victory' ? 'Review' : 'Continue'}</Button>
                {confirmDelete === s.id ? (
                  <>
                    <Button tone="danger" size="small" onClick={() => { setRefused(false); deleteGame(s.id); setConfirmDelete(null); }}>Delete it</Button>
                    <Button tone="quiet" size="small" onClick={() => setConfirmDelete(null)}>Keep</Button>
                  </>
                ) : (
                  <Button tone="quiet" size="small" onClick={() => setConfirmDelete(s.id)}>Delete</Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </Shell>
  );
}
