import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { clearToken, getStoredUser, hasGameAccess } from '../lib/portalAuth';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button, LiveRegion, Toggle } from '../lib/Kit';
import { paced, usePace } from '../lib/motion';
import Tile from '../components/Tile';
import GuidedTour, { tourDone, useTourHold } from '../components/GuidedTour';
import { Compass, MeldRow, BonusRow, Pond, SeatPanel, WindBadge } from '../components/Table';
import { GameOverCard, HandResultCard } from '../components/ResultCard';
import ThemeToggle from '../components/ThemeToggle';
import MotionToggle from '../components/MotionToggle';
import { chooseAction, handGroups } from '../sim/ai';
import { adviceFor, listKinds, shantenWords } from '../sim/coach';
import { shanten, waitingKinds } from '../sim/hand';
import { canTsumo, seatWind, selfKongKinds, waitingOn, type Claim, type GameState } from '../sim/state';
import { WIND_NAMES, countKinds, kindName, kindOf, rankOf, type TileId } from '../sim/tiles';
import { FELT, UI } from '../theme';

const PREFS_KEY = 'mahjong_prefs';
interface Prefs {
  coach: boolean;
  hints: boolean;
  groups: boolean;
  index: boolean;
}
const DEFAULT_PREFS: Prefs = { coach: true, hints: true, groups: false, index: true };
function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<Prefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

function useWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1200 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

const GROUP_LABEL = { set: 'Set', pair: 'Pair', partial: 'Partial', single: 'Loose' } as const;
const GROUP_TIP = {
  set: 'A complete set: a run or three of a kind.',
  pair: 'Your pair, the eyes of the hand.',
  partial: 'Two tiles waiting for a third.',
  single: 'Not working with anything yet: the first candidates to discard.',
} as const;

export default function GameScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state, error, loadGame, dispatch } = useGameHybrid();
  const user = getStoredUser();
  const width = useWidth();
  const pace = usePace();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [selected, setSelected] = useState<TileId | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const holdForTour = useTourHold(tourIndex);
  const setPref = (k: keyof Prefs, v: boolean) =>
    setPrefs(prev => {
      const next = { ...prev, [k]: v };
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });

  useEffect(() => {
    if (id && (!state || state.id !== id)) loadGame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The guided hand is offered on a game's first table, once (GuidedTour.tsx), and from the header.
  const openedId = state && state.id === id ? state.id : null;
  useEffect(() => {
    if (!openedId || !state) return;
    if (state.handNo === 1 && state.actions === 0 && !tourDone(openedId)) setTourIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId]);

  // The computer players. One decision per tick, after a pause the table can follow; the pace
  // setting shortens it and "off" makes it near instant.
  useEffect(() => {
    if (!state || state.id !== id || holdForTour) return;
    const seats = waitingOn(state).filter(seat => !state.players[seat].human);
    if (!seats.length) return;
    const base = state.phase === 'claim' ? 420 : 850;
    const t = setTimeout(() => {
      const a = chooseAction(state, seats[0]);
      if (a) dispatch(a);
    }, Math.max(40, paced(base, pace)));
    return () => clearTimeout(t);
  }, [state, id, dispatch, pace, holdForTour]);

  // A new turn clears any half-made selection.
  const turnKey = state ? `${state.actions}` : '';
  useEffect(() => setSelected(null), [turnKey]);

  const advice = useMemo(() => (state && state.id === id && prefs.coach ? adviceFor(state, 0) : null), [state, id, prefs.coach]);
  const groups = useMemo(() => (state && prefs.groups ? handGroups(state, 0) : null), [state, prefs.groups]);

  if (!user) {
    // The sign-in gate lives on the lobby (see CLAUDE.md); a direct link without a session goes there.
    window.location.href = '/thrash-margin/login?next=/mahjong/';
    return null;
  }
  if (!hasGameAccess(user, 'mahjong')) {
    navigate('/');
    return null;
  }
  if (!state || state.id !== id) {
    return (
      <LoadingScreen
        motif="coins"
        caption="Shuffling the tiles"
        error={error === SESSION_EXPIRED ? SIGN_IN_AGAIN : error}
        accent="var(--ui-accent)"
        actions={
          error === SESSION_EXPIRED ? (
            <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
          ) : (
            <>
              <Button tone="primary" onClick={() => id && loadGame(id)}>Try again</Button>
              <Button onClick={() => navigate('/')}>Back to the lobby</Button>
            </>
          )
        }
      />
    );
  }

  const s: GameState = state;
  const me = s.players[0];
  const narrow = width <= 720;
  const handW = width < 420 ? 40 : width < 720 ? 42 : width < 1180 ? 46 : 52;
  const pondW = width < 420 ? 20 : width < 720 ? 22 : width < 1180 ? 25 : 28;
  const myTurn = s.phase === 'discard' && s.turn === 0;
  const myClaim = s.phase === 'claim' && s.claims[0] === null ? s.claimOptions[0] : null;
  const tsumo = myTurn ? canTsumo(s, 0) : null;
  const kongs = myTurn ? selfKongKinds(s, 0) : [];
  const suggested = prefs.coach && prefs.hints && advice?.action === 'discard' ? advice.tile : null;
  const counts = countKinds(me.hand);
  const sh = shanten(counts, me.melds.length);
  const waits = !myTurn && sh === 0 ? waitingKinds(counts, me.melds.length) : [];

  const tapTile = (t: TileId) => {
    if (!myTurn) return;
    if (selected === t) {
      dispatch({ type: 'DISCARD', seat: 0, tile: t });
      setSelected(null);
    } else setSelected(t);
  };
  const claim = (c: Claim) => dispatch({ type: 'CLAIM', seat: 0, claim: c });

  // The hand, sorted, with a just-drawn tile set apart on the right as at a real table.
  const drawn = myTurn && s.justDrew && s.lastDraw !== null && me.hand.includes(s.lastDraw) ? s.lastDraw : null;
  const handTile = (t: TileId) => (
    <Tile
      key={t}
      kind={kindOf(t)}
      w={handW}
      showIndex={prefs.index}
      selected={selected === t}
      suggested={suggested === t}
      enter={t === drawn ? 'draw' : undefined}
      dim={!myTurn && s.phase !== 'handEnd'}
      onClick={myTurn ? () => tapTile(t) : undefined}
      testId="hand-tile"
      label={`${kindName(kindOf(t))}${t === drawn ? ', just drawn' : ''}${suggested === t ? ', the coach suggests discarding this' : ''}`}
    />
  );

  let handView: JSX.Element;
  if (groups) {
    const pool = [...me.hand];
    handView = (
      <div className="mj-hand-row" style={{ gap: 10, alignItems: 'flex-start' }}>
        {groups.map((g, gi) => {
          const ids = g.kinds.map(k => {
            const i = pool.findIndex(t => kindOf(t) === k);
            return pool.splice(i, 1)[0];
          });
          return (
            <div key={gi} title={GROUP_TIP[g.role]} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ display: 'flex', gap: 2 }}>{ids.map(handTile)}</div>
              <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: g.role === 'single' ? FELT.glow : FELT.soft }}>{GROUP_LABEL[g.role]}</span>
            </div>
          );
        })}
      </div>
    );
  } else {
    const rest = me.hand.filter(t => t !== drawn);
    handView = (
      <div className="mj-hand-row">
        {rest.map(handTile)}
        {drawn !== null && <span className="mj-hand-gap" aria-hidden />}
        {drawn !== null && handTile(drawn)}
      </div>
    );
  }

  const status = (() => {
    if (s.phase === 'handEnd' || s.phase === 'gameOver') return '';
    if (myClaim) return `${s.players[s.lastDiscard!.seat].name} discarded the ${kindName(kindOf(s.lastDiscard!.tile))}. Claim it, or pass.`;
    if (myTurn) return tsumo ? 'Your hand is complete. Declare Mahjong!' : selected !== null ? `Tap the ${kindName(kindOf(selected))} again to discard it.` : 'Your turn: tap a tile to choose your discard.';
    if (s.phase === 'discard') return `${s.players[s.turn].name} is thinking.`;
    return 'Waiting for claims.';
  })();

  return (
    <div style={{ minHeight: '100vh', background: UI.ground, color: UI.text }}>
      <LiveRegion message={s.log[s.log.length - 1] ?? ''} nonce={s.actions} />
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px clamp(10px, 2vw, 20px)', borderBottom: `1px solid ${UI.rule}`, background: UI.panel }}>
        <Link to="/" className="kit-btn kit-btn--quiet kit-btn--small" style={{ minHeight: 40 }}>Lobby</Link>
        <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>{s.name}</div>
        <div style={{ color: UI.soft, fontSize: '0.85rem' }} data-testid="hand-info">
          Hand {s.handNo} · {WIND_NAMES[s.roundWind]} round · you sit {WIND_NAMES[seatWind(s, 0)]}
          {s.settings.minFaan > 0 ? ` · ${s.settings.minFaan} faan to win` : ''}
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button size="small" tone="quiet" style={{ minHeight: 40 }} onClick={() => setTourIndex(0)} data-testid="tour-open">Guided tour</Button>
          <Link to="/learn" className="kit-btn kit-btn--quiet kit-btn--small" style={{ minHeight: 40 }} target="_blank" rel="noopener">Lessons</Link>
          <MotionToggle style={{ minHeight: 40 }} />
          <ThemeToggle style={{ minHeight: 40 }} />
        </div>
      </header>

      <div className="mj-layout" style={{ padding: 'clamp(8px, 1.6vw, 18px)', maxWidth: 1500, margin: '0 auto' }}>
        <div className="mj-felt" data-testid="table">
          <div className="mj-table">
            <SeatPanel s={s} seat={2} compact={narrow} showIndex={prefs.index} className="mj-seat-top" style={narrow ? undefined : { justifySelf: 'center', minWidth: 300 }} />
            <SeatPanel s={s} seat={3} compact={narrow} showIndex={prefs.index} className="mj-seat-left" />
            <SeatPanel s={s} seat={1} compact={narrow} showIndex={prefs.index} className="mj-seat-right" />
            <div className="mj-centre">
              <div className="mj-ponds">
                <Pond s={s} seat={2} w={pondW} showIndex={prefs.index} className="mj-pond-2" />
                <Pond s={s} seat={3} w={pondW} showIndex={prefs.index} className="mj-pond-3" />
                <Compass s={s} size={narrow ? 92 : 124} />
                <Pond s={s} seat={1} w={pondW} showIndex={prefs.index} className="mj-pond-1" />
                <Pond s={s} seat={0} w={pondW} showIndex={prefs.index} className="mj-pond-0" />
              </div>
            </div>
          </div>

          {/* Your side of the table. */}
          <div style={{ padding: '0 clamp(8px, 1.6vw, 16px) clamp(10px, 1.6vw, 16px)' }} data-testid="my-area">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <WindBadge wind={seatWind(s, 0)} dealer={seatWind(s, 0) === 0} size={26} />
              <span style={{ fontWeight: 800, color: FELT.text }}>{me.name}</span>
              <span style={{ color: FELT.soft, fontVariantNumeric: 'tabular-nums' }} data-testid="my-score">{me.score} points</span>
              {waits.length > 0 && (
                <span style={{ marginLeft: 'auto', color: FELT.glow, fontWeight: 700, fontSize: '0.88rem' }} data-testid="ready-banner">
                  Ready: waiting on {listKinds(waits)}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 10 }}>
              <MeldRow melds={me.melds} w={Math.round(handW * 0.78)} showIndex={prefs.index} seatOf={0} />
              <BonusRow tiles={me.bonus} w={Math.round(handW * 0.6)} />
            </div>
            <div data-testid="my-hand" style={{ minHeight: handW * 1.6, paddingTop: 12 }}>{handView}</div>

            {narrow && prefs.coach && advice && (myTurn || myClaim) && (
              <p className="mj-only-narrow" data-testid="coach-inline" style={{ margin: '12px 0 0', color: FELT.text, fontWeight: 700, fontSize: '0.9rem' }}>
                Coach: {advice.headline} <a href="#coach" style={{ color: FELT.soft, fontWeight: 600 }}>Why?</a>
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12, minHeight: 44 }} data-testid="action-bar">
              {status && <span style={{ color: FELT.text, fontSize: '0.92rem', marginRight: 6 }} data-testid="status">{status}</span>}
              {myTurn && tsumo && (
                <Button tone="primary" onClick={() => dispatch({ type: 'TSUMO', seat: 0 })} data-testid="declare-win">
                  Declare Mahjong ({tsumo.faan} faan)
                </Button>
              )}
              {myTurn && selected !== null && (
                <Button tone={tsumo ? 'default' : 'primary'} onClick={() => tapTile(selected)} data-testid="discard">
                  Discard the {kindName(kindOf(selected))}
                </Button>
              )}
              {myTurn && kongs.map(k => (
                <Button key={k} onClick={() => dispatch({ type: 'KONG', seat: 0, kind: k })} data-testid="declare-kong">
                  Kong of {kindName(k)}
                </Button>
              ))}
              {myClaim && (
                <>
                  {myClaim.win && <Button tone="primary" onClick={() => claim({ type: 'win' })} data-testid="claim-win">Mahjong!</Button>}
                  {myClaim.kong && <Button onClick={() => claim({ type: 'kong' })} data-testid="claim-kong">Kong</Button>}
                  {myClaim.pung && <Button onClick={() => claim({ type: 'pung' })} data-testid="claim-pung">Pung</Button>}
                  {myClaim.chows.map(k => (
                    <Button key={k} onClick={() => claim({ type: 'chow', kind: k })} data-testid="claim-chow">
                      Chow {rankOf(k)}-{rankOf(k) + 1}-{rankOf(k) + 2}
                    </Button>
                  ))}
                  <Button tone="quiet" onClick={() => claim({ type: 'pass' })} data-testid="claim-pass">Pass</Button>
                </>
              )}
            </div>
          </div>
        </div>

        <aside style={{ display: 'grid', gap: 12 }}>
          <section className="mj-card" style={{ padding: 16 }} data-testid="coach" id="coach">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span aria-hidden style={{ width: 34, height: 34, borderRadius: 10, background: UI.accentSoft, color: UI.accent, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontFamily: 'var(--kit-font)' }}>師</span>
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Coach</h2>
            </div>
            {prefs.coach && advice ? (
              <div data-testid="coach-advice">
                <p style={{ margin: '0 0 6px', fontWeight: 800, color: UI.text }} data-testid="coach-headline">{advice.headline}</p>
                {advice.lines.map((l, i) => (
                  <p key={i} style={{ margin: '0 0 6px', color: UI.soft, lineHeight: 1.5, fontSize: '0.9rem' }}>{l}</p>
                ))}
                {advice.action === 'discard' && advice.tile !== null && myTurn && (
                  <Button size="small" onClick={() => setSelected(advice.tile)} data-testid="coach-pick" style={{ marginTop: 4 }}>
                    Pick that tile for me
                  </Button>
                )}
              </div>
            ) : (
              <p style={{ margin: 0, color: UI.soft, fontSize: '0.9rem' }}>
                {prefs.coach ? 'The coach has nothing to add right now.' : `The coach is off. Your hand: ${shantenWords(sh)}`}
              </p>
            )}
            <div style={{ display: 'grid', gap: 6, marginTop: 12, borderTop: `1px solid ${UI.rule}`, paddingTop: 10 }}>
              <Toggle pressed={prefs.coach} onPressedChange={v => setPref('coach', v)}>Coach advice</Toggle>
              <Toggle pressed={prefs.hints} onPressedChange={v => setPref('hints', v)} disabled={!prefs.coach}>Glow on the suggested tile</Toggle>
              <Toggle pressed={prefs.groups} onPressedChange={v => setPref('groups', v)}>Arrange my hand into groups</Toggle>
              <Toggle pressed={prefs.index} onPressedChange={v => setPref('index', v)}>Corner numbers on tiles</Toggle>
            </div>
          </section>

          <section className="mj-card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: '1rem' }}>At the table</h2>
              <Button size="small" tone="quiet" onClick={() => setShowLog(v => !v)}>{showLog ? 'Fewer' : 'More'}</Button>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 4 }} data-testid="log">
              {s.log.slice(showLog ? -30 : -5).map((l, i) => (
                <li key={`${s.handNo}-${s.log.length}-${i}`} style={{ fontSize: '0.84rem', color: UI.soft, lineHeight: 1.4 }}>{l}</li>
              ))}
            </ul>
          </section>

          <section className="mj-card" style={{ padding: 16 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1rem' }}>Scores</h2>
            {s.players.map((p, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}>
                <span style={{ width: 70, color: UI.faint, fontSize: '0.82rem' }}>{WIND_NAMES[seatWind(s, i)]}</span>
                <span style={{ flex: 1, fontWeight: i === 0 ? 800 : 600 }}>{p.name}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{p.score}</span>
              </div>
            ))}
          </section>
        </aside>
      </div>

      <GuidedTour s={s} index={tourIndex} setIndex={setTourIndex} hidden={s.phase === 'handEnd' || s.phase === 'gameOver'} />
      {s.phase === 'handEnd' && s.result && (
        <HandResultCard s={s} onNext={() => dispatch({ type: 'NEXT_HAND' })} showIndex={prefs.index} tileW={narrow ? 26 : 34} />
      )}
      {s.phase === 'gameOver' && <GameOverCard s={s} onLobby={() => navigate('/')} onAgain={() => navigate('/')} />}
    </div>
  );
}
