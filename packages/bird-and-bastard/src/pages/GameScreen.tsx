import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { clearToken, getStoredUser, hasGameAccess } from '../lib/portalAuth';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button, LiveRegion } from '../lib/Kit';
import { usePace } from '../lib/motion';
import Dale, { type DaleHandle } from '../components/Dale';
import GuidedTour, { STEPS, tourDone } from '../components/GuidedTour';
import { BuildList, SidePanel, StockBar, goodsSeen, when } from '../components/Panels';
import { AccountSheet, ManorPanel } from '../components/Manor';
import { ValleyPanel } from '../components/Valley';
import { manorsOf } from '../sim/land';
import { money } from '../sim/money';
import type { Overlay, Picked, View } from '../game/scene';
import { landOf } from '../sim/growth';
import { siteProblem } from '../sim/build';
import { findRoad, network, occupied } from '../sim/route';
import { refusal } from '../sim/orders';
import { spotFor, wayToHall } from '../sim/suggest';
import { busyHands, totalHands } from '../sim/logistics';
import { households } from '../sim/tick';
import { DIFFICULTY, GOODS, GOOD_NAME, OPEN_GIFT, RULES, TICKS_PER_SECOND } from '../sim/rules';
import type { GameAction, GameState, Kind } from '../sim/types';

const SPEEDS = [{ label: 'Pause', x: 0 }, { label: 'Normal', x: 1 }, { label: 'Fast', x: 2 }, { label: 'Faster', x: 4 }];

export default function GameScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = getStoredUser();
  const allowed = !!user && hasGameAccess(user, 'bird_bastard');
  const { state, error, loadGame, dispatch } = useGameHybrid();
  useEffect(() => {
    // The same gate as the lobby, which explains itself: nobody signed out sees a dale.
    if (!allowed) { navigate('/', { replace: true }); return; }
    if (id && state?.id !== id) loadGame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, allowed]);

  if (!state || state.id !== id) {
    const expired = error === SESSION_EXPIRED;
    return (
      <LoadingScreen
        motif="ledger"
        caption="Opening the dale"
        error={expired ? SIGN_IN_AGAIN : error}
        actions={expired
          ? <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
          : <><Button tone="primary" onClick={() => id && loadGame(id)}>Try again</Button><Button onClick={() => navigate('/')}>Back to your dales</Button></>}
      />
    );
  }
  return <Game key={state.id} state={state} dispatch={dispatch} saveError={error} leave={() => navigate('/')} />;
}

function Game({ state, dispatch, saveError, leave }: { state: GameState; dispatch: (a: GameAction) => void; saveError: string | null; leave: () => void }) {
  const [speed, setSpeed] = useState(state.tick === 0 ? 1 : 0);
  const [picked, setPicked] = useState<Picked>(null);
  const [view, setView] = useState<View>('dale');
  const [building, setBuilding] = useState(false);
  const [manor, setManor] = useState(false);
  const [valley, setValley] = useState(false);
  // The reeve's account opens by itself on the day it is made up, once, and by its button afterwards.
  const lastAccount = state.accounts.length ? state.accounts[state.accounts.length - 1].tick : 0;
  const readAccount = useRef(lastAccount);
  const [account, setAccount] = useState(false);
  useEffect(() => { if (lastAccount > readAccount.current) { readAccount.current = lastAccount; setAccount(true); } }, [lastAccount]);
  const [placing, setPlacing] = useState<Kind | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  const [tour, setTour] = useState<number | null>(() => (state.setup.mode === 'story' && state.tick === 0 && !tourDone(state.id) ? 0 : null));
  const dale = useRef<DaleHandle>(null);
  const pace = usePace();
  const map = landOf(state);
  const latest = useRef(state);
  latest.current = state;

  const choice = state.chapter.stage === 'warned' && state.chapter.choice === null;
  const [closed, setClosed] = useState(false);
  const over = state.status === 'ended' && !closed;
  const held = choice || account || state.status !== 'active' || (tour !== null && STEPS[tour].manual);

  // The clock. Ticks are handed to the rules in whole numbers as real time passes; the rest is only for drawing.
  const running = useRef({ x: 0, ahead: 0, tick: state.tick });
  running.current.x = held ? 0 : speed;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const r = running.current;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (r.tick < latest.current.tick || r.tick - latest.current.tick > 20) r.tick = latest.current.tick;
      if (!r.x) return;
      r.ahead += dt * TICKS_PER_SECOND * r.x;
      const n = Math.floor(r.ahead);
      if (n > 0) { r.ahead -= n; r.tick += n; dispatch({ type: 'ADVANCE', ticks: n }); }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [dispatch]);
  const clock = useCallback(() => (running.current.x ? running.current.tick + running.current.ahead : latest.current.tick), []);

  const say = useCallback((text: string) => setSaid(p => ({ text, n: p.n + 1 })), []);
  useEffect(() => {
    if (!said.text) return;
    const t = window.setTimeout(() => setSaid(p => ({ ...p, text: '' })), 4200);
    return () => window.clearTimeout(t);
  }, [said]);

  /** Give an order, or say why not. */
  const act = useCallback((a: GameAction): boolean => {
    const no = refusal(latest.current, a);
    if (no) { say(no); return false; }
    dispatch(a);
    return true;
  }, [dispatch, say]);

  const stopAiming = useCallback(() => { setPlacing(null); setFrom(null); setHover(null); }, []);
  const lead = useCallback((flag: number) => {
    const f = latest.current.flags.find(x => x.id === flag);
    if (!f) return;
    setPlacing(null);
    setBuilding(false);
    setHover(null);
    setFrom(f.node);
  }, []);

  // The way a new path would take: to where the pointer is, or to the nearest flag when it is nowhere useful.
  const fromFlag = from === null ? undefined : state.flags.find(f => f.node === from);
  const home = useMemo(() => (fromFlag ? wayToHall(state, fromFlag.id) : null), [state.orders, from]); // eslint-disable-line react-hooks/exhaustive-deps
  const way = useMemo(() => {
    if (from === null) return null;
    if (hover === null || hover === from) return home;
    return findRoad(map, occupied(state), from, n => n === hover, 700);
  }, [state.orders, from, hover, home]); // eslint-disable-line react-hooks/exhaustive-deps

  const layTo = (path: number[] | null) => {
    if (!path) { say('No path can be led there. Try a nearer flag, or go round.'); return; }
    if (!act({ type: 'ROAD', path })) return;
    const end = path[path.length - 1];
    const s = latest.current;
    const reached = network(s).to(s.buildings[0].flag);
    const o = occupied(s);
    const f = o.flag.get(end);
    const r = o.road.get(end);
    // Ended on open ground: carry on from the new flag. Ended at a flag or a path: done.
    if (!f && !r) { setFrom(end); setHover(null); } else { stopAiming(); if (f && reached.has(f.id)) say('The path is laid.'); }
  };

  const onTap = (node: number, hit: Picked) => {
    const s = latest.current;
    if (placing) {
      const no = siteProblem(map, occupied(s), s, placing, node);
      if (no) { say(no); return; }
      if (!act({ type: 'PLACE', kind: placing, node })) return;
      // Straight on to its path, from the flag at its door.
      const door = occupied(s).flag.get(doorNode(node, map.w));
      const reached = network(s).to(s.buildings[0].flag);
      setPlacing(null);
      setHover(null);
      if (!door || !reached.has(door.id)) setFrom(doorNode(node, map.w)); else say('It stands at a flag that is joined already.');
      return;
    }
    if (from !== null) {
      if (node === from) { stopAiming(); return; }
      layTo(findRoad(map, occupied(s), from, n => n === node, 700));
      return;
    }
    setBuilding(false);
    setManor(false);
    setValley(false);
    // Where land is held by manors, open ground stands for its manor: in the land view all of it, else what is not yours.
    const where = s.realm && (view === 'land' || !hit) ? manorsOf(s).of[node] : -1;
    setPicked(where >= 0 && (view === 'land' || s.realm!.owner[where] !== 0) ? { type: 'manor', id: where } : hit);
  };

  /** Take up a building to place: the nearest good plot is brought into view, or the reason there is none. */
  const begin = (k: Kind) => {
    const at = spotFor(state, k, 70);
    if (at < 0) { say(`There is nowhere for ${/^[AEIOU]/.test(RULES[k].name) ? 'an' : 'a'} ${RULES[k].name.toLowerCase()} on your land. ${NEEDS[RULES[k].near?.what ?? ''] ?? 'Clear some level ground, or gain more.'}`); return; }
    setBuilding(false); setFrom(null); setPicked(null); setPlacing(k);
    dale.current?.show(at);
  };

  const choose = (p: Picked, go = false) => {
    setPicked(p);
    if (!go || !p) return;
    const s = latest.current;
    if (p.type === 'building') dale.current?.look(s.buildings.find(b => b.id === p.id)?.node ?? -1);
    if (p.type === 'road') { const r = s.roads.find(x => x.id === p.id); if (r) dale.current?.look(r.path[r.path.length >> 1]); }
  };

  // The guided start points at a good spot, worked out once when it is first needed.
  const wantSpot = tour !== null && STEPS[tour].id === 'place';
  const spot = useMemo(() => (wantSpot ? spotFor(latest.current, 'woodcutter') : -1), [wantSpot]);
  useEffect(() => { if (spot >= 0) dale.current?.look(spot); }, [spot]);
  useEffect(() => {
    // A pulled-down building or a taken-up path is no longer chosen.
    if (picked && !picked.house && picked.type !== 'manor' && !(picked.type === 'building' ? state.buildings : picked.type === 'road' ? state.roads : state.flags).some(x => x.id === picked.id)) setPicked(null);
  }, [state.orders]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      if (e.key === 'Escape') { if (placing || from !== null) stopAiming(); else if (account) setAccount(false); else if (building || manor || valley) { setBuilding(false); setManor(false); setValley(false); } else setPicked(null); }
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button, a')) { e.preventDefault(); setSpeed(x => (x ? 0 : 1)); }
      if (e.key.toLowerCase() === 'b') { stopAiming(); setManor(false); setValley(false); setBuilding(x => !x); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [placing, from, building, manor, valley, account, stopAiming]);

  const overlay: Overlay = { view, picked, placing, from, way, hover };
  const free = totalHands(state) - busyHands(state);
  const homes = households(state);

  return (
    <div className="bb-game" data-aiming={placing || from !== null ? '' : undefined}>
      <header className="bb-bar bb-slate">
        <div className="bb-when" data-testid="when">{when(state.tick)}</div>
        <StockBar state={state} />
        <ul className="bb-stock bb-people" aria-label="People and silver">
          {state.setup.manor && <li data-testid="silver">{money(state.silver)}<span className="kit-sr-only"> in silver</span></li>}
          <li>{homes} <small>{homes === 1 ? 'household' : 'households'}</small></li>
          <li data-testid="hands">{Math.max(0, free)} <small>of {totalHands(state)} hands free</small></li>
        </ul>
        <div className="bb-speed" role="group" aria-label="Speed" data-testid="speed">
          {SPEEDS.map(v => <Button key={v.label} size="small" aria-pressed={speed === v.x} onClick={() => setSpeed(v.x)}>{v.label}</Button>)}
        </div>
      </header>
      <div className="bb-body">
        <div className="bb-map">
          <Dale ref={dale} state={state} overlay={overlay} clock={clock} still={pace === 'off'} marker={wantSpot && spot >= 0 ? spot : null} onTap={onTap} onHover={setHover} />
          {(placing || from !== null) && (
            <div className="bb-hint bb-slate" data-testid="hint">
              <p>{placing ? `${RULES[placing].name}: tap a white mark` : 'Tap a flag, a path, or open ground'}</p>
              {from !== null && home && <Button tone="primary" size="small" data-testid="join" onClick={() => layTo(home)}>Join it to the nearest path</Button>}
              <Button tone="quiet" size="small" onClick={stopAiming}>{placing ? 'Cancel' : 'Leave it'}</Button>
            </div>
          )}
          {said.text && <p className="bb-say" aria-hidden="true">{said.text}</p>}
          <LiveRegion message={said.text} nonce={said.n} politeness="assertive" />
          {building && (
            <section className="bb-build bb-slate" aria-labelledby="build-title" data-testid="build-list">
              <h2 id="build-title">Build</h2>
              <BuildList state={state} pick={begin} />
            </section>
          )}
          {manor && <section className="bb-build bb-slate" aria-labelledby="manor-title" data-testid="manor"><ManorPanel state={state} act={act} /></section>}
          {valley && state.realm && <section className="bb-build bb-slate" aria-labelledby="valley-title" data-testid="valley"><ValleyPanel state={state} act={act} look={id => { setValley(false); setView('land'); setPicked({ type: 'manor', id }); dale.current?.look(manorsOf(state).manors[id].at); }} /></section>}
          <div className="bb-dock">
            <div className="bb-group bb-slate">
              <Button aria-expanded={building} aria-pressed={building} data-testid="build-open" onClick={() => { stopAiming(); setManor(false); setValley(false); setBuilding(x => !x); }}>Build</Button>
              {state.setup.manor && <Button aria-expanded={manor} aria-pressed={manor} data-testid="manor-open" onClick={() => { stopAiming(); setBuilding(false); setValley(false); setManor(x => !x); }}>Manor</Button>}
              {state.realm && <Button aria-expanded={valley} aria-pressed={valley} data-testid="valley-open" onClick={() => { stopAiming(); setBuilding(false); setManor(false); setValley(x => !x); }}>Valley</Button>}
            </div>
            <div className="bb-group bb-views bb-slate" role="group" aria-label="What to show">
              {([['dale', 'Dale'], ['load', 'Path load'], ['ground', 'Ground'], ...(state.realm ? [['land', 'Land']] : [])] as [View, string][]).map(([v, label]) => (
                <Button key={v} aria-pressed={view === v} data-testid={`view-${v}`} onClick={() => setView(v)}>{label}</Button>
              ))}
            </div>
            <div className="bb-group bb-zoom bb-slate">
              <Button aria-label="Zoom in" onClick={() => dale.current?.zoom(1.3)}>+</Button>
              <Button aria-label="Zoom out" onClick={() => dale.current?.zoom(1 / 1.3)}>−</Button>
            </div>
          </div>
        </div>
        <aside className="bb-side bb-slate" data-testid="side" aria-label="What is chosen">
          {saveError && <p role="alert" style={{ color: 'var(--rust-ink)' }}>{saveError}</p>}
          <SidePanel state={state} picked={picked} act={act} choose={choose} lead={lead} />
          {picked && <div className="bb-acts"><Button tone="quiet" onClick={() => setPicked(null)}>Back to the whole dale</Button></div>}
          {!picked && (
            <div className="bb-acts">
              {state.accounts.length > 0 && <Button size="small" onClick={() => setAccount(true)} data-testid="account-open">The reeve’s account</Button>}
              <Button size="small" onClick={() => { stopAiming(); setManor(false); setValley(false); setBuilding(false); setView('dale'); setPicked(null); setTour(0); }} data-testid="tour-open">Guided start</Button>
              <Button size="small" onClick={leave}>Your dales</Button>
            </div>
          )}
        </aside>
      </div>

      {choice && (
        <div className="bb-over">
          <section className="bb-card bb-slate" role="dialog" aria-modal="true" aria-labelledby="choice-title" data-testid="choice">
            <h2 id="choice-title">A great pestilence is coming</h2>
            <p>Packmen from the south tell of towns with nobody left to bury the dead. It will be here by spring. You can shut the road over the fell, or keep it open while there is trade to be had.</p>
            <div className="bb-two">
              <div>
                <b>Shut the road</b>
                <p>Fewer will die. Nobody new will settle until the winter of 1349.</p>
                <Button tone="primary" onClick={() => dispatch({ type: 'CHOOSE', choice: 'shut' })}>Shut it</Button>
              </div>
              <div>
                <b>Keep it open</b>
                <p>{GOODS.filter(g => OPEN_GIFT[g]).map(g => `${OPEN_GIFT[g]} loads of ${GOOD_NAME[g]}`).join(' and ')} now, and households may still come until the spring. More will die.</p>
                <Button onClick={() => dispatch({ type: 'CHOOSE', choice: 'open' })}>Keep it open</Button>
              </div>
            </div>
            <p className="bb-soft">Either way, households that are fed and warm fare better.</p>
          </section>
        </div>
      )}

      {account && !choice && !over && <AccountSheet state={state} close={() => setAccount(false)} show={r => { setAccount(false); setView('load'); choose({ type: 'road', id: r }, true); }} />}

      {over && (
        <div className="bb-over">
          <section className="bb-card bb-slate" role="dialog" aria-modal="true" aria-labelledby="end-title" data-testid="ending">
            <h2 id="end-title">{state.result === 'lost' ? 'The dale is empty' : state.result === 'thriving' ? 'The dale has come through' : state.result === 'held' ? 'The dale has held' : 'The dale endures, barely'}</h2>
            <p>
              {state.result === 'lost'
                ? 'The last household has gone. Look back at when the store first ran short, and at what stood idle in the season before.'
                : `Lady Day, 1351. ${homes} households, against the ${DIFFICULTY[state.setup.difficulty].goal} you set out to have.${state.setup.manor ? ` ${money(state.silver)} in the strongbox.` : ''} The pestilence took ${state.chapter.dead} pairs of hands.`}
            </p>
            <table className="bb-table">
              <thead><tr><th>Loads</th><th>Began with</th><th>Made</th>{state.setup.manor && <th>Came in</th>}<th>Used</th>{state.setup.manor && <th>Sold</th>}<th>Left</th></tr></thead>
              <tbody>{goodsSeen(state).map(g => { const b = state.book[g]; return <tr key={g}><td>{GOOD_NAME[g]}</td><td>{b.open}</td><td>{b.made}</td>{state.setup.manor && <td>{b.in}</td>}<td>{b.used}</td>{state.setup.manor && <td>{b.sold}</td>}<td>{b.open + b.made + b.in - b.used - b.sold}</td></tr>; })}</tbody>
            </table>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {state.result !== 'lost' && <Button tone="primary" onClick={() => { setClosed(true); dispatch({ type: 'CONTINUE' }); setSpeed(0); }}>Carry on in this dale</Button>}
              <Button tone={state.result === 'lost' ? 'primary' : 'default'} onClick={leave}>Your dales</Button>
              {state.result === 'lost' && <Button onClick={() => setClosed(true)}>Look at the dale</Button>}
            </div>
          </section>
        </div>
      )}
      <GuidedTour screen={{ s: state, building, placing, view }} index={tour} setIndex={setTour} hidden={choice || over || account} />
    </div>
  );
}

const NEEDS: Record<string, string> = {
  water: 'It must stand by the water.', moss: 'It must stand by a moss.', rock: 'It must stand by an outcrop, and yours are worked out.', trees: 'It must stand near trees. A coppicer would plant some.',
  crag: 'It must stand by crag or a steep fellside.', fell: 'It must stand at the fellside.', meadow: 'It must stand by open meadow at the water.',
};

/** The node at a building's door: one step to the south-east (sim/build.ts, doorOf). */
const doorNode = (node: number, w: number) => { const y = Math.floor(node / w); return node + w + (y & 1); };
