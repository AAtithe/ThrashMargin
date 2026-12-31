import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { SAVE_TROUBLE } from '../hooks/keeper';
import { useDale, useNavigate, wanted } from '../hooks/route';
import { SESSION_EXPIRED } from '../hooks/useDales';
import { SPOILT } from '../hooks/useGameLocal';
import { NARROW, useNarrow } from '../hooks/useNarrow';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { clearToken, getStoredUser, hasGameAccess } from '../lib/portalAuth';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button, LiveRegion } from '../lib/Kit';
import { useCountUp, usePace } from '../lib/motion';
import Dale, { type DaleHandle } from '../components/Dale';
import { AimsBox, ChapterPage, aimsMet } from '../components/Saga';
import { AccountSheet, ChapterClose, ChapterQuestion, EndingPage, FieldScreen, GuardPanel, GuidedTour, LastAccountPage, ManorPanel, MarchPage, MatchEnd, MatchPanel, MatchTour, MatchValley, MatchWhen, LandingPage, MusterPage, PielAccountPage, PielOffer, QuestionCard, Reckoning, Sound, StandingBox, Succession, ValleyPanel, Waiting, WarStrip, WarTour, ahead } from '../components/parts';
import { frontOf } from '../components/front';
import { familyWants } from '../components/familywords';
import { endingRead, headsRead, matchRead, readEnding, readHeads, readMatch } from '../hooks/told';
import { keepBefore, quietly } from '../hooks/fetched';
import { useWings } from '../hooks/wings';
import { SaveTrouble } from '../components/SaveTrouble';
import { CHAPTERS, questionOf } from '../sim/chapters';
import { Advice, NextLine, adviceFor } from '../components/Advice';
import { useDialog } from '../components/dialog';
import { SoundToggle } from '../components/SoundToggle';
import { STEPS, noteTour, stepAt, tourAt, unjoined } from '../components/toursteps';
import { BuildList, GROUPS, SidePanel, goodsSeen, groupsOpen, when } from '../components/Panels';
import { Feed, Hands, Heard, Rail, RailButton, Works } from '../components/Console';
import { SupplyStrip } from '../components/Supply';
import Radar, { type RadarView } from '../components/Radar';
import { onPlace, placeAt, useAlarms } from '../components/trouble';
import { bandNode, upper } from '../components/warwords';
import { sheltered, underArms, wouldSee } from '../sim/war';
import { manorsOf } from '../sim/land';
import { dales } from '../sim/realm';
import { money } from '../sim/money';
import type { Overlay, Picked, View } from '../game/scene';
import { keepPictures } from '../game/memory';
import { dismiss, hands } from '../game/hands';
import { landOf } from '../sim/growth';
import { siteProblem } from '../sim/build';
import { findRoad, network, occupied } from '../sim/route';
import { refusal } from '../sim/orders';
import { goodPlot, spotFor, wayToHall } from '../sim/suggest';
import { busyHands, totalHands } from '../sim/logistics';
import { households } from '../sim/tick';
import { DIFFICULTY, GOODS, GOOD_NAME, OPEN_GIFT, RULES, an, plagueOf, TICKS_PER_SECOND } from '../sim/rules';
import { processAction } from '../sim/orders';
import type { GameAction, GameState, Kind } from '../sim/types';
import type { Table } from '../online/table';
import type { Deal } from '../components/Bargain';

const SPEEDS = [{ label: 'Normal', x: 1 }, { label: 'Fast', x: 2 }, { label: 'Faster', x: 4 }];

/** Milliseconds after a dale is opened, or a chapter turned, before what it may ask for is fetched. */
const AHEAD = 12_000;

/** There is something for the strip at the head of the screen to tell: until then its script may wait. */
const stirring = (s: GameState): boolean => !!s.war && (s.war.bands.length + s.war.fights.length + s.war.sieges.length > 0 || !!s.guard?.shut);

export default function GameScreen() {
  const id = useDale();
  const navigate = useNavigate();
  const user = getStoredUser();
  const allowed = !!user && hasGameAccess(user, 'bird_bastard');
  const { state, error, loadGame, dispatch, flush, keep } = useGameHybrid();
  // A script that is gone because the game has been renewed means opening the page again, and never before the dale is kept.
  useEffect(() => { keepBefore(keep); return () => keepBefore(null); }, [keep]);
  useEffect(() => {
    // The same gate as the lobby, which explains itself: nobody signed out sees a dale.
    if (!allowed) { if (!user && id) wanted(`game/${encodeURIComponent(id)}`); navigate('/', { replace: true }); return; }
    wanted(null);
    if (id && state?.id !== id) loadGame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, allowed]);

  // Those who paint are sent for while the save is still on its way: starting them takes about as long.
  useEffect(() => { if (!allowed) return; hands(); return dismiss; }, [allowed]);

  // With somebody at the door the strip that tells of it is there from the first, and does not come in over a dale already open.
  const shown = useRef<string | null>(null);
  const [strip, setStrip] = useState(false);
  const alarmed = !!state && state.id === id && shown.current !== id && !strip && stirring(state) && !WarStrip.here();
  useEffect(() => { if (alarmed) WarStrip.fetch().catch(() => {}).then(() => setStrip(true)); }, [alarmed]);

  // Nothing is ticked or ordered in a dale whose next tick may want rules that are not here yet (sim/wings.ts).
  const wings = useWings(state && state.id === id ? state : null);

  if (state && state.id === id && !wings.ready) return (
    <LoadingScreen
      motif="ledger"
      caption="Opening the dale"
      error={wings.lost ? 'This part of the game could not be fetched. Nothing in your dale is lost. Check your connection, and try again.' : null}
      actions={<><Button tone="primary" onClick={wings.again} data-testid="fetch-again">Try again</Button><Button onClick={() => navigate('/')}>Back to your dales</Button></>}
    />
  );
  if (!state || state.id !== id || alarmed) {
    const expired = error === SESSION_EXPIRED;
    return (
      <LoadingScreen
        motif="ledger"
        caption="Opening the dale"
        error={expired ? SIGN_IN_AGAIN : error}
        actions={expired
          ? <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
          : error === SPOILT ? <Button tone="primary" onClick={() => navigate('/')}>Back to your dales</Button>
            : <><Button tone="primary" onClick={() => id && loadGame(id)}>Try again</Button><Button onClick={() => navigate('/')}>Back to your dales</Button></>}
      />
    );
  }
  shown.current = state.id;
  return <Game key={state.id} state={state} dispatch={dispatch} saveError={error} save={flush} leave={() => navigate('/')} rematch={next => navigate(`/game/${next}`)} />;
}

/** The dale on the screen. `table`: it is a seat in a match between people, and the clock is everybody's (online/table.ts). */
export function Game({ state, dispatch, saveError, save, leave, rematch, table }: { state: GameState; dispatch: (a: GameAction) => void; saveError: string | null; save: () => void; leave: () => void; /** To another dale begun from this one: only for whoever plays by himself. */ rematch?: (id: string) => void; table?: Table }) {
  // Pausing keeps the pace chosen, as Fireline's does: resume, and the clock goes on as fast as it was. A dale opened again waits for you.
  const [pace1, setPace1] = useState(1);
  const speed = table ? table.speed : pace1;
  const shared = useRef(table);
  shared.current = table;
  const setSpeed = useCallback((x: number) => { if (shared.current) shared.current.pace(x); else setPace1(x); }, []);
  const [tour, setTour] = useState<number | null>(() => tourAt(state));
  const [stopped, setStopped] = useState(!table && state.tick > 0 && tour === null);
  const paused = table ? table.paused : stopped;
  /** Stop the clock, or let it go. At a table it is everybody's, and is asked of the relay: only ever by the player's own hand. */
  const setPaused = useCallback((v: boolean | ((was: boolean) => boolean)) => { const t = shared.current; if (!t) setStopped(v); else if (v !== true && t.paused) t.resume(); else if (typeof v === 'function') t.pause(); }, []);
  // A match: its panel, the half it opens at, and a bargain begun from somewhere else.
  const match = !!state.rivals;
  const settled = !!state.rivals?.over;
  /** There is no more to play for: it is decided, or your people have gone. The dale can be looked at, and nothing about it can be changed. */
  const done = match && state.status !== 'active';
  const [half, setHalf] = useState<'standing' | 'bargains'>('standing');
  const [deal, setDeal] = useState<Deal | null>(null);
  const [learning, setLearning] = useState(false);
  /** The first match is explained before the first levy is: one offer at a time. */
  const [matchTold, setMatchTold] = useState(() => !match || !!table || matchRead());
  const [picked, setPicked] = useState<Picked>(null);
  const [view, setView] = useState<View>('dale');
  // One panel at a time beside the rail: a group of the build list by name, the manor or the valley.
  const [panel, setPanel] = useState<string | null>(null);
  const [group, setGroup] = useState('timber');
  const building = GROUPS.some(g => g.id === panel);
  const narrow = useNarrow();
  const finger = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []) || narrow;
  // On a phone the console and the small map are put away until they are wanted.
  const [sheet, setSheet] = useState(false);
  const [charted, setCharted] = useState(false);
  // The reeve's account opens by itself on the day it is made up, once, and by its button afterwards.
  const lastAccount = state.accounts.length ? state.accounts[state.accounts.length - 1].tick : 0;
  const readAccount = useRef(lastAccount);
  const [account, setAccount] = useState(false);
  const [placing, setPlacing] = useState<Kind | null>(null);
  /** The plot the advice has in mind for what is being placed. */
  const [best, setBest] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Raids and feuds: choosing where the men stand, the levy opened within the Guard panel, and the place last looked at.
  const [posting, setPosting] = useState(false);
  const [levy, setLevy] = useState(false);
  const [ring, setRing] = useState<{ node: number; band?: number; n: number } | null>(null);
  const [told, setTold] = useState(false);
  const [taught, setTaught] = useState(false);
  const [lesson, setLesson] = useState(0);
  const screen = useRef<HTMLDivElement>(null);
  const speedNow = useRef(speed);
  speedNow.current = speed;
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  const dale = useRef<DaleHandle>(null);
  const pace = usePace();
  const map = landOf(state);
  const latest = useRef(state);
  latest.current = state;

  // What has the screen, of everything that wants it (front.ts), and whether it has been folded away to look at the dale.
  const [closed, setClosed] = useState(false);
  // In the middle of the guided start the first page has been read, though no tick has gone by since.
  const [read, setRead] = useState(() => (tour ? state.saga?.chapter ?? 0 : 0));
  const [again, setAgain] = useState(false);
  /** How many heads of the house the player has been told of: each death after that is told once. */
  const [known, setKnown] = useState(() => headsRead(state));
  const knows = (n: number) => { setKnown(n); readHeads(state.id, n); };
  /** The panel of the manor opened at the family, so many times, from a page that spoke of it. */
  const [manorAt, setManorAt] = useState(0);
  const [passing, setPassing] = useState(false);
  /** What Bosworth meant has been read, on this device. Until it is, a dale opened again tells it again. */
  const [toldEnd, setToldEnd] = useState(() => endingRead(state.id));
  const front = frontOf(state, { table: !!table?.sheet, fought: !!state.saga?.ending && !state.saga.done && !state.saga.coda && !toldEnd, over: closed, read, told, again, account, dead: !!state.family && state.family.heads.length > known && (!passing || state.status === 'ended') });
  const waitingOn = front === 'question' ? state.saga!.ask!.id : front === 'close' ? `close/${state.saga!.chapter}` : front === 'pestilence' || front === 'muster' || front === 'landing' ? front : null;
  const [folded, setFolded] = useState<string | null>(null);
  const choice = front === 'pestilence' || front === 'question' || front === 'muster' || front === 'landing';
  const paged = front === 'opening' || front === 'again';
  /** A page or a card has the whole screen, and nothing is to be ordered under it. */
  const full = front !== null && front !== 'raid' && !(waitingOn && folded === waitingOn);
  const saga = state.saga;
  /** A pestilence after the first. */
  const later = !!saga && saga.chapter > 1;

  // The clock. Ticks are handed to the rules in whole numbers as real time passes; the rest is only for drawing.
  const running = useRef({ x: 0, ahead: 0, tick: state.tick });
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
  const clock = useCallback(() => (shared.current ? shared.current.clock() : running.current.x ? running.current.tick + running.current.ahead : latest.current.tick), []);

  const say = useCallback((text: string) => setSaid(p => ({ text, n: p.n + 1 })), []);
  useEffect(() => {
    if (!said.text) return;
    const t = window.setTimeout(() => setSaid(p => ({ ...p, text: '' })), 4200);
    return () => window.clearTimeout(t);
  }, [said]);

  /** Give an order, or say why not. */
  const act = useCallback((a: GameAction): boolean => {
    const no = latest.current.rivals?.over ? 'The match is over.' : refusal(latest.current, a);
    if (no) { say(no); return false; }
    const lost = shared.current?.order(a);
    if (lost) { say(lost); return false; }
    if (!shared.current) dispatch(a);
    return true;
  }, [dispatch, say]);

  /** Open a panel, or put it away if it is the one that is open. */
  const toggle = (id: string) => {
    stopAiming();
    setSheet(false);
    setCharted(false);
    if (GROUPS.some(g => g.id === id)) setGroup(id);
    setLevy(false);
    setManorAt(0);
    setPanel(p => (p === id ? null : id));
  };
  /** The match, at the standing or at the bargains, and there at terms begun. */
  const openMatch = (at: 'standing' | 'bargains', d: Omit<Deal, 'n'> | null = null) => {
    stopAiming();
    setSheet(false);
    setCharted(false);
    setHalf(at);
    setDeal(old => (d ? { ...d, n: (old?.n ?? 0) + 1 } : null));
    setPanel('match');
    window.requestAnimationFrame(() => screen.current?.querySelector<HTMLElement>('.bb-build')?.focus({ preventScroll: true }));
  };
  const askedOf = state.rivals?.bargains.some(b => b.to === 0) ?? false;
  const stopAiming = useCallback(() => { setPlacing(null); setFrom(null); setHover(null); setPosting(false); }, []);
  const lead = useCallback((flag: number) => {
    const f = latest.current.flags.find(x => x.id === flag);
    if (!f) return;
    setPlacing(null);
    setPanel(null);
    setSheet(false);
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

  const onTap = (node: number, hit: Picked, touch = false) => {
    const s = latest.current;
    if (posting) {
      if (act({ type: 'POST', node })) { stopAiming(); say(`They are on their way to ${placeAt(latest.current, node)}.`); }
      return;
    }
    if (placing) {
      const no = siteProblem(map, occupied(s), s, placing, node);
      if (no) { say(no); return; }
      // How far a beacon would see is what it is chosen by, and a finger shows nothing until it touches: the first touch tells it.
      if (touch && placing === 'watch' && hover !== node) { setHover(node); return; }
      const order: GameAction = { type: 'PLACE', kind: placing, node };
      if (!act(order)) return;
      // Straight on to its path, from the flag at its door: as the dale is with it there, for a door on a path sets its own flag in that path.
      const after = processAction(s, order);
      const door = occupied(after).flag.get(doorNode(node, map.w));
      const reached = network(after).to(after.buildings[0].flag);
      setPlacing(null);
      setHover(null);
      if (!door || !reached.has(door.id)) setFrom(doorNode(node, map.w)); else say('It stands on a path already.');
      return;
    }
    if (from !== null) {
      if (node === from) { stopAiming(); return; }
      layTo(findRoad(map, occupied(s), from, n => n === node, 700));
      return;
    }
    setPanel(null);
    setCharted(false);
    // Where land is held by manors, open ground stands for its manor: in the land view all of it, else what is not yours.
    const where = s.realm && (view === 'land' || !hit) ? manorsOf(s).of[node] : -1;
    const now: Picked = where >= 0 && (view === 'land' || s.realm!.owner[where] !== 0) ? { type: 'manor', id: where } : hit;
    setPicked(now);
    setSheet(!!now);
  };

  /** Show a place, or a band where it stands now, and ring it for a moment. On a phone the panels stand aside. */
  const see = (node: number, band?: number, /** The panel stays, and on a phone hides the place anyway. */ stay = false) => {
    if (node < 0 || (stay && narrow)) return;
    if (narrow) { setPanel(null); setSheet(false); }
    const s = latest.current;
    // Where a fight is drawn, whoever was asked for. The panel that was open is gone by the next frame.
    const f = s.war?.fights.find(x => x.node === node || (band !== undefined && (x.a === band || x.b === band)));
    window.requestAnimationFrame(() => dale.current?.look(f?.node ?? node, !!f));
    setRing(r => ({ node, band, n: (r?.n ?? 0) + 1 }));
  };
  useEffect(() => {
    if (!ring) return;
    const t = window.setTimeout(() => setRing(null), 4000);
    return () => window.clearTimeout(t);
  }, [ring]);
  const post = () => { setPanel(null); setSheet(false); setCharted(false); setPicked(null); setPosting(true); say(''); dale.current?.focus(); };
  const callMen = () => { stopAiming(); setSheet(false); setCharted(false); setPanel('guard'); setLevy(true); window.requestAnimationFrame(() => screen.current?.querySelector<HTMLElement>('.bb-build')?.focus()); };

  // Trouble, for the rest of the screen to make room for: a fight of yours above all, then anybody coming or at your door.
  const sighted = useAlarms(state);
  const mine = state.war?.fights.filter(f => f.sideA === 0 || f.sideB === 0) ?? [];
  const trouble = mine.length ? 'fight' : sighted.some(a => a.band.against === 0 && a.band.stage !== 'home' && a.band.stage !== 'sit') ? 'near' : null;
  // A question put while somebody is at the door waits folded under the alarm, and is not laid over it.
  // Away on the road nobody can do anything about it, and the muster says itself who is coming.
  useLayoutEffect(() => { if (choice && trouble && !state.march && front !== 'muster' && front !== 'landing') setFolded(waitingOn); }, [waitingOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // The end that was put away was that one: carried on, the dale may yet have another.
  useEffect(() => { if (state.status === 'active') setClosed(false); }, [state.status]);
  // Whoever put away the page of his own end is shown how the match ended when it does.
  const ended = useRef(settled);
  useEffect(() => { if (settled && !ended.current) setClosed(false); ended.current = settled; }, [settled]);
  // A death waits, as the reeve does, until nobody is at the door.
  useEffect(() => setPassing(!!trouble), [trouble]);
  // The reeve waits with his account until nobody is at the door.
  // And until the guided start is over: thirteen new words are no help in the middle of it.
  useEffect(() => { if (!trouble && tour === null && lastAccount > readAccount.current) { readAccount.current = lastAccount; if (!table && !settled) setAccount(true); } }, [lastAccount, trouble, tour]);
  // The guided start stands aside for an alarm, and the clock is not held by a card nobody can see.
  const guiding = tour !== null && !trouble && !told && !paged;
  // The clock stands still for all of it but the one step that is there to be watched, however slowly it is read.
  const held = table ? false : front !== null || taught || learning || state.status !== 'active' || (guiding && STEPS[tour!].id !== 'watch');
  running.current.x = table || held || paused ? 0 : speed;
  /** Advice is one voice among several, and gives way to a lesson, a first alarm and anybody at the door. */
  const advised = !trouble && !told && !taught && !choice && state.status === 'active' && (!guiding || STEPS[tour!].id === 'ask');
  /** Round a tower of yours, whatever else is wanted comes after. */
  const besieged = !!state.war?.sieges.some(x => x.against === 0);
  /** The console says that people will go hungry or cold. */
  const pressing = advised && !state.guard?.shut && state.status === 'active' && adviceFor(state).kept.now?.grade === 'danger';
  /** What of the map lies under a panel, and under what stands along its foot. */
  const covered = useCallback(() => {
    const el = screen.current;
    if (!el) return { left: 0, foot: 0 };
    const [map, strip, foot, over] = ['.bb-map', '.bb-strip', '.bb-foot', '.bb-build'].map(q => el.querySelector<HTMLElement>(q));
    const small = window.matchMedia(NARROW).matches;
    const down = el.dataset.aiming !== undefined || !foot;
    const wide = map?.clientWidth ?? 0;
    // The account of a fight stands in one corner of a wide screen, and across the whole foot of a narrow one.
    const card = el.querySelector<HTMLElement>('.bb-reckoning');
    const beside = !small && wide > 900;
    const left = beside ? Math.max(over ? over.offsetLeft + over.offsetWidth : 0, card && !down ? card.offsetLeft + card.offsetWidth : 0) : 0;
    return { left, foot: down ? 0 : small ? foot.offsetHeight : el.dataset.trouble === 'fight' ? 0 : (strip?.offsetHeight ?? 0) + (beside ? 0 : card?.offsetHeight ?? 0) };
  }, []);
  // A fight that begins where you are looking is brought clear of whatever lies over the map.
  const joined = mine.map(f => `${f.node}/${f.a}/${f.b}`).join();
  const aiming = placing !== null || posting || from !== null;
  const busyHand = useRef(aiming);
  busyHand.current = aiming || panel !== null;
  const opened = useRef(false);
  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    if (!joined) return;
    const node = Number(joined.split('/')[0]);
    const t = window.setTimeout(() => { if (!busyHand.current && dale.current?.within(node)) dale.current.look(node, true); }, first ? 700 : 80);
    return () => window.clearTimeout(t);
  }, [joined]);
  // When the button that had the keyboard is gone with what it did, the keyboard goes to what is there now, and not back to the top.
  const last = useRef<HTMLElement | null>(null);
  const lastIn = useRef(false);
  useEffect(() => {
    if (last.current && !last.current.isConnected && document.activeElement === document.body && !screen.current?.querySelector('[aria-modal]')) {
      last.current = null;
      const to = (lastIn.current && screen.current?.querySelector<HTMLElement>('.bb-war button:not([disabled])')) || screen.current?.querySelector<HTMLElement>('.bb-build');
      if (to) to.focus({ preventScroll: true }); else dale.current?.focus();
    }
  });
  const slow = useCallback(() => { if (shared.current || speedNow.current <= 1) return false; setSpeed(1); return true; }, []);

  /** A manor, chosen and shown in the view of who holds what. */
  const lookAt = (id: number) => { setView('land'); choose({ type: 'manor', id }); dale.current?.look(manorsOf(state).manors[id].at); };

  /** Take up a building to place: the nearest good plot is brought into view, or the reason there is none. */
  const begin = (k: Kind, node?: number) => {
    const at = node ?? goodPlot(state, k);
    setBest(at < 0 ? null : at);
    if (at < 0) { say(`There is nowhere on your land for ${an(RULES[k].name.toLowerCase())} that a path could reach. ${NEEDS[RULES[k].near?.what ?? ''] ?? 'Clear some level ground, or gain more.'}`); return; }
    setPanel(null); setSheet(false); setFrom(null); setPicked(null); setPlacing(k); say('');
    // The keyboard goes to the map with it, and its mark to the plot. On a phone the sheet is gone by the next frame, and the words at the head of the map must not lie over the plot.
    const keyed = document.activeElement?.matches(':focus-visible');
    dale.current?.focus();
    window.requestAnimationFrame(() => (narrow || keyed ? dale.current?.look(at) : dale.current?.show(at)));
  };

  const choose = (p: Picked, go = false) => {
    setPicked(p);
    if (p) { setPanel(null); setSheet(true); }
    if (!go || !p) return;
    const s = latest.current;
    if (p.type === 'building') dale.current?.look(s.buildings.find(b => b.id === p.id)?.node ?? -1);
    if (p.type === 'road') { const r = s.roads.find(x => x.id === p.id); if (r) dale.current?.look(r.path[r.path.length >> 1]); }
  };

  // On a phone the sheet covers the foot of the map, so what was chosen is brought to the middle of the part still seen.
  const side = useRef<HTMLElement>(null);
  const sheeted = narrow && sheet;
  useEffect(() => {
    // It stands on the rail, at the foot of the map, and is still sliding up: its height is what counts.
    dale.current?.cover(sheeted ? side.current?.offsetHeight ?? 0 : 0);
    if (sheeted && picked) dale.current?.look(nodeOf(latest.current, picked));
  }, [sheeted, picked]);

  // Where the run has got to is kept, so that leaving in the middle of it is not leaving it.
  const step = tour === null ? null : STEPS[tour].id;
  useEffect(() => { noteTour(state.id, tour); }, [state.id, tour]);
  // The clock stands while a card is read: a card that could not be fetched is not waited for, and the dale is simply played.
  const guided = tour !== null;
  useEffect(() => { if (guided) GuidedTour.fetch().catch(() => setTour(null)); }, [guided]);
  // Put away in the middle, the plot is chosen again from its list, and the path is taken up again: a step never waits for what is no longer on the screen.
  const stood = useRef(0);
  useEffect(() => { stood.current = latest.current.buildings.length; }, [step]);
  useEffect(() => {
    if (step === 'place' && placing === null && latest.current.buildings.length <= stood.current) setTour(stepAt('build'));
    if (step === 'path' && from === null) { const b = unjoined(latest.current); if (b) lead(b.flag); else setTour(stepAt('watch')); }
  }, [step, placing, from, lead]);

  // Come back to in the middle, it is his hut that is spoken of and not the hall.
  useEffect(() => {
    if (step !== 'path' && step !== 'watch') return;
    const b = latest.current.buildings.filter(x => x.kind === 'woodcutter').pop();
    const t = window.setTimeout(() => { if (b && !dale.current?.within(b.node)) dale.current?.look(b.node); }, 300);
    return () => window.clearTimeout(t);
  }, [step]);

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
      if ((e.target as HTMLElement).closest('input:not([type="range"]), select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      // Under a sheet that has the whole screen, nothing is to be ordered or opened.
      if (full) {
        if (e.key !== 'Escape') return;
        if (front === 'account') setAccount(false);
        else if (front === 'again') setAgain(false);
        else if (front === 'match') setClosed(true);
        else if (front === 'table') table?.menu();
        else if (waitingOn && !document.querySelector('.bb-over [aria-busy="true"]')) setFolded(waitingOn);
        return;
      }
      if (e.key === 'Escape') { if (placing || from !== null || posting) stopAiming(); else if (panel) setPanel(null); else if (charted) setCharted(false); else { setPicked(null); setSheet(false); } }
      if (done && (e.key === ' ' || ['p', 'b'].includes(e.key.toLowerCase()))) return;
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button, a, summary')) { e.preventDefault(); setPaused(p => !p); }
      if (e.key.toLowerCase() === 'p') setPaused(p => !p);
      if (e.key.toLowerCase() === 'b') toggle(building ? panel! : group);
      if (e.key.toLowerCase() === 'g' && latest.current.guard) toggle('guard');
      if (e.key.toLowerCase() === 'm' && latest.current.rivals) { if (panel === 'match') setPanel(null); else openMatch(askedOf && !learning ? 'bargains' : 'standing'); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [placing, from, posting, panel, group, charted, front, waitingOn, full, done, stopAiming]); // eslint-disable-line react-hooks/exhaustive-deps

  // Taken over from elsewhere, there is no use in the clock running on.
  const lost = saveError === SAVE_TROUBLE.conflict || saveError === SAVE_TROUBLE.missing;
  useEffect(() => { if (lost) setPaused(true); }, [lost]);

  useEffect(keepPictures, []);
  // The dale is kept when the clock is stopped, and the clock is stopped when nobody is looking.
  const keeping = useRef(save);
  keeping.current = save;
  useEffect(() => {
    if (!paused) return;
    // A moment after, so that the last ticks handed to the rules are in what is kept.
    const t = window.setTimeout(() => keeping.current(), 120);
    return () => window.clearTimeout(t);
  }, [paused]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden' && !shared.current) setPaused(true); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  // What may be wanted before long is fetched while there is nothing else to do, once the dale itself has had time to be painted.
  const chapter = saga?.chapter;
  useEffect(() => quietly(ahead(latest.current), AHEAD), [state.id, chapter]);

  const overlay: Overlay = { view, picked, placing, from, way, hover, posting };
  const all = totalHands(state);
  const busy = Math.min(all, busyHands(state));
  const homes = households(state);
  const silver = useCountUp(state.silver, 500);
  const shown = !narrow || sheet || (tour !== null && STEPS[tour].id === 'ask');
  const openGroup = groupsOpen(state).find(g => g.id === group) ?? groupsOpen(state)[0];
  /** The paused card stands aside for whatever else has the top of the map, and for a panel or sheet on a phone. */
  const resting = paused && !done && !held && tour === null && !placing && from === null && !posting && !(narrow && (panel || sheet || charted));
  // It teaches a beginning, and says things that are only so of one: no mill yet, and the bread running out.
  const green = !state.buildings.some(b => b.kind === 'mill' && b.up);
  // On a phone what to do next is behind a button, so it is opened when the run ends, gone through or skipped. The same function at every drawing: the tour waits a moment before it goes on, and a new one would begin the wait again.
  const atEnd = useRef(false);
  atEnd.current = narrow;
  const onStep = useCallback((i: number | null) => { if (i === null) { setView('dale'); stopAiming(); setPanel(null); if (atEnd.current) setSheet(true); } setTour(i); }, [stopAiming]);
  const guide = () => { stopAiming(); setPanel(null); setSheet(false); setCharted(false); setView('dale'); setPicked(null); setPaused(false); setTour(0); };
  const keep = () => { save(); say(saveError ? 'Trying to save it again.' : 'Saving the dale as it stands.'); };
  const [up, begun] = [state.buildings.filter(b => b.up).length, state.buildings.filter(b => !b.up).length];
  const inWords = `${when(state.tick)}. ${homes} ${homes === 1 ? 'household' : 'households'}, ${busy} of ${all} hands at work. ${up} ${up === 1 ? 'building stands' : 'buildings stand'}${begun ? ` and ${begun} ${begun === 1 ? 'is' : 'are'} going up` : ''}. ${placing ? `The mark is on a good place for the ${RULES[placing].name.toLowerCase()}. Press Enter to build it there.` : from !== null ? 'A path is being led. Press Escape to leave it, or use the button to join it to the nearest path.' : advised && adviceFor(state).kept.now ? `To do next: ${adviceFor(state).kept.now!.title.toLowerCase()}. Every building can be asked after by name in the panel, under Ask after anything.` : ''}`;
  const radar = <Radar state={state} dale={dale as RefObject<RadarView | null>} />;
  const foot = (
    <>
      {picked && <Button tone="quiet" onClick={() => { setPicked(null); if (narrow) setSheet(false); }}>{narrow ? 'Done' : 'Back to the whole dale'}</Button>}
      {!picked && state.accounts.length > 0 && <Button size="small" onClick={() => setAccount(true)} data-testid="account-open">The reeve’s account</Button>}
      {!picked && narrow && <SoundToggle small />}
      {!picked && narrow && green && <Button size="small" onClick={guide} data-testid="tour-open">Guided start</Button>}
      {!picked && narrow && !table && <Button size="small" onClick={keep} data-testid="save"><i className="bb-lamp" data-tone={saveError ? 'bad' : 'good'} aria-hidden="true" />{saveError ? 'Not saved' : 'Save'}</Button>}
      {!picked && <a className="kit-btn kit-btn--quiet kit-btn--small" href="/thrash-margin/feedback" target="_blank" rel="noreferrer" data-testid="feedback">Tell us what you think</a>}
    </>
  );

  // A field has the whole window, and the dale is not drawn behind it.
  if (front === 'field') return <FieldScreen key={state.field!.id} state={state} dispatch={dispatch} leave={leave} saveError={saveError} tools={<SoundToggle small />} />;

  return (
    <div ref={screen} onFocus={e => { last.current = e.target; lastIn.current = e.target.closest('.bb-war') !== null; }} className="bb-game" data-tick={state.tick} data-stands={state.buildings.length} data-trouble={trouble ?? undefined} data-sheet={sheeted ? '' : undefined} data-aiming={placing || from !== null || posting ? '' : undefined} data-posting={posting ? '' : undefined} data-ring={ring || (placing && best !== null) ? '' : undefined} data-running={!held && speed ? '' : undefined}>
      <header className="bb-bar bb-oak">
        <Button size="small" className="bb-back" onClick={table ? table.menu : leave} aria-label={table ? 'Leave the table, or go back to it' : 'Your dales'}><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9.5 2.5 4 8l5.5 5.5M4.5 8H14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg><span>{table ? 'The table' : 'Your dales'}</span></Button>
        <h1 title={state.name}>{state.name}</h1>
        {match && narrow ? <MatchWhen state={state} open={() => (panel === 'match' ? setPanel(null) : openMatch(askedOf && !learning ? 'bargains' : 'standing'))} /> : saga && !saga.done && narrow ? (
          <button type="button" className="bb-when bb-when-aims" data-testid="when" onClick={() => setAgain(true)} aria-haspopup="dialog" aria-label={`${when(state.tick)}. ${CHAPTERS[saga.chapter - 1].title}: ${aimsMet(state).join(' of ')} aims met`}>
            <span>{when(state.tick)}</span><small>{aimsMet(state).join(' of ')} aims</small>
          </button>
        ) : <div className="bb-when" data-testid="when">{when(state.tick)}</div>}
        <ul className="bb-people" aria-label="People and silver">
          {state.setup.manor && <li data-testid="silver">{money(silver)}<span className="kit-sr-only"> in silver</span></li>}
          <li>{homes} <small>{homes === 1 ? 'household' : 'households'}</small></li>
          {narrow && <li>{state.guard?.shut ? <small>Nobody at work</small> : <>{busy} <small>of {all} hands at work</small></>}</li>}
        </ul>
        {!narrow && (
          <div className="bb-tools">
            <SoundToggle />
            {green && <Button size="small" onClick={guide} data-testid="tour-open">Guided start</Button>}
            {!table && <Button size="small" data-testid="save" title={saveError ?? 'The dale saves itself as you play'} onClick={keep}><i className="bb-lamp" data-tone={saveError ? 'bad' : 'good'} aria-hidden="true" />{saveError ? 'Not saved' : 'Save'}</Button>}
          </div>
        )}
        {done ? <Button size="small" className="bb-done" data-testid="match-over" title="The four houses, as they ended" onClick={() => { setPanel(null); setSheet(false); setCharted(false); setClosed(false); }}>{settled ? 'The match is over' : 'Your house is gone'}</Button> : <div className="bb-speed" role="group" aria-label="Speed" data-testid="speed">
          {SPEEDS.map(v => (
            <Button key={v.label} size="small" aria-label={v.label} aria-pressed={speed === v.x} onClick={() => setSpeed(v.x)}>
              {narrow ? <svg viewBox="0 0 22 14" width="20" height="13" aria-hidden="true" fill="currentColor">{v.x === 1 ? <path d="m7 1 9 6-9 6z" /> : v.x === 2 ? <path d="m3 1 8 6-8 6zM11 1l8 6-8 6z" /> : <path d="m0 2 7 5-7 5zM7.5 2l7 5-7 5zM15 2l7 5-7 5z" />}</svg> : v.label}
            </Button>
          ))}
          <Button size="small" className="bb-pause" data-on={paused ? '' : undefined} aria-label={paused ? 'Resume' : 'Pause'} title={paused ? 'Resume (P)' : 'Pause (P)'} data-testid="pause" onClick={() => setPaused(p => !p)}>
            <svg viewBox="0 0 22 14" width="20" height="13" aria-hidden="true" fill="currentColor">{paused && !narrow ? <path d="m7 1 9 6-9 6z" /> : <path d="M6 1h3.5v12H6zM12.5 1H16v12h-3.5z" />}</svg>
            {!narrow && <span>{paused ? 'Resume' : 'Pause'}</span>}
          </Button>
        </div>}
      </header>
      {narrow && saveError && <SaveTrouble bar said={saveError} id={state.id} save={save} leave={leave} />}
      {table?.bar}
      {state.war && state.guard && (stirring(state) || WarStrip.here()) && <WarStrip state={state} act={act} look={see} call={callMen} slow={slow} hold={setTold} shared={!!table} />}
      <div className="bb-body">
        <Rail
          state={state}
          group={panel}
          build={!done}
          open={toggle}
          before={narrow && (
            <>
              <RailButton name="To do" art="hall" on={sheet} bad={!!saveError || pressing} testid="sheet-open" onClick={() => { stopAiming(); setPanel(null); setCharted(false); setPicked(null); setSheet(x => !x); }} />
              <RailButton name="Map" on={charted} testid="radar-open" onClick={() => { setPanel(null); setSheet(false); setCharted(x => !x); }}>
                <svg viewBox="0 0 52 37" width="52" height="37" aria-hidden="true"><path d="M8 9.5 20 6l12 3.5L44 6v22l-12 3.5L20 28 8 31.5z" className="bb-map-sheet" /><path d="M20 6v22M32 9.5v22" fill="none" className="bb-map-fold" /><path d="M9 23c7-5 9 2 16-3s9-1 18-7" fill="none" className="bb-map-beck" /></svg>
              </RailButton>
            </>
          )}
          after={(
            <>
              {state.setup.manor && <RailButton name="Manor" art="hall" on={panel === 'manor'} bad={familyWants(state)} onClick={() => toggle('manor')} testid="manor-open" />}
              {match && (
                <RailButton name="Match" on={panel === 'match'} bad={askedOf} onClick={() => (panel === 'match' ? setPanel(null) : openMatch(askedOf && !learning ? 'bargains' : 'standing'))} testid="match-open">
                  <svg viewBox="0 0 52 37" width="52" height="37" aria-hidden="true" className="bb-match-art"><path d="M11 32V20h9v12zM21.500 32V9h9v23zM32 32V15h9v17z" /><path d="M6 32.500h40" /></svg>
                </RailButton>
              )}
              {state.realm && <RailButton name="Valley" art="chapel" on={panel === 'valley'} onClick={() => toggle('valley')} testid="valley-open" />}
              {state.guard && state.war && (
                <RailButton name="Guard" on={panel === 'guard'} bad={state.guard.shut} onClick={() => toggle('guard')} testid="guard-open">
                  <svg viewBox="0 0 52 37" width="52" height="37" aria-hidden="true" className="bb-guard-art"><path d="M12 33 37 8M40 33 15 8" /><path d="M37 8c-3-1-3.5-3.5-2.5-6 1 1.700 2.5 2.200 4.5 2 3 0 4.700 2 4.300 5-2-1.600-4-1.700-6.300-1zM15 8c3-1 3.5-3.5 2.5-6-1 1.700-2.5 2.200-4.5 2-3 0-4.700 2-4.300 5 2-1.600 4-1.700 6.300-1z" /><path d="M20 15h12v7c0 5-3 8-6 9.5-3-1.5-6-4.5-6-9.5z" /></svg>
                </RailButton>
              )}
            </>
          )}
        />
        <div className="bb-map">
          {building && (
            <section key={panel} className="bb-build bb-panel" aria-labelledby="build-title" data-testid="build-list">
              <h2 id="build-title">{GROUPS.find(g => g.id === panel)!.name}</h2>
              <BuildList state={state} group={panel!} pick={begin} />
            </section>
          )}
          {panel === 'manor' && <section className="bb-build bb-panel" aria-labelledby="manor-title" data-testid="manor"><ManorPanel key={manorAt} first={manorAt ? 'family' : 'manor'} state={state} act={act} /></section>}
          {panel === 'match' && match && <section tabIndex={-1} className="bb-build bb-panel" aria-labelledby="match-title" data-testid="match"><MatchPanel key={`${half}${deal?.n ?? ''}`} state={state} act={act} first={half} deal={deal} look={lookAt} /></section>}
          {panel === 'valley' && match && <section tabIndex={-1} className="bb-build bb-panel" aria-labelledby="valley-title" data-testid="valley"><MatchValley state={state} act={act} look={lookAt} see={see} call={callMen} offer={d => openMatch('bargains', d)} /></section>}
          {panel === 'valley' && state.realm && !match && <section tabIndex={-1} className="bb-build bb-panel" aria-labelledby="valley-title" data-testid="valley"><ValleyPanel state={state} act={act} look={lookAt} see={see} call={callMen} /></section>}
          {panel === 'guard' && state.guard && state.war && <section key={levy ? 'levy' : 'guard'} tabIndex={-1} className="bb-build bb-panel" aria-labelledby="guard-title" data-testid="guard"><GuardPanel state={state} act={act} look={see} levy={levy} setLevy={setLevy} post={post} teach={trouble || table ? undefined : () => { stopAiming(); setPaused(false); setLesson(n => n + 1); }} /></section>}
          <Dale ref={dale} state={state} overlay={overlay} clock={clock} still={pace === 'off'} marker={wantSpot && spot >= 0 ? spot : placing && best !== null ? best : ring ? ringed(state, ring) : null} covered={covered} onTap={onTap} onHover={setHover} described="dale-told" />
          {/* The picture in words, for whoever cannot see it: read when the map takes the focus, and not said again each time it changes. */}
          <p id="dale-told" className="kit-sr-only">{inWords}</p>
          <div className="bb-glass">
            <div className="bb-group bb-views bb-oak" role="group" aria-label="What to show">
              {([['dale', 'Dale'], ['load', 'Path load'], ['ground', 'Ground'], ...(state.realm ? [['land', 'Land']] : [])] as [View, string][]).map(([v, label]) => (
                <Button key={v} size="small" aria-pressed={view === v} data-testid={`view-${v}`} onClick={() => setView(v)}>{label}</Button>
              ))}
            </div>
            <div className="bb-group bb-zoom bb-oak">
              <Button aria-label="Zoom in" onClick={() => dale.current?.zoom(1.3)}>+</Button>
              <Button aria-label="Zoom out" onClick={() => dale.current?.zoom(1 / 1.3)}>−</Button>
            </div>
          </div>
          {posting && (
            <div className="bb-hint bb-oak" data-testid="hint">
              <p aria-live="polite">{hover === null ? finger ? 'Tap where they are to stand' : 'Choose where they are to stand' : upper(refusal(state, { type: 'POST', node: hover }) ?? onPlace(state, hover))}</p>
              <Button tone="quiet" size="small" onClick={stopAiming}>Cancel</Button>
            </div>
          )}
          {(placing || from !== null) && (
            <div className="bb-hint bb-oak" data-testid="hint">
              <p role="status">{placing ? `${RULES[placing].name}: tap a white mark${best !== null ? '. The ringed one is a good place' : ''}${placing === 'watch' && hover !== null ? `. From here it would see ${wouldSee(state, hover)} steps${finger ? '. Tap again to build it here' : ''}` : ''}` : 'Where is its path to go? Tap a flag, a path, or open ground'}</p>
              {from !== null && home && <Button tone="primary" size="small" data-testid="join" onClick={() => layTo(home)}>Join it to the nearest path</Button>}
              <Button tone="quiet" size="small" onClick={stopAiming}>{placing ? 'Cancel' : 'Leave it'}</Button>
            </div>
          )}
          {/* A banner and not a scrim: the map stays live, so orders can be given while time stands still. */}
          {resting && (
            <section className="bb-paused bb-panel" data-beside={panel ? '' : undefined} aria-label="Paused" data-testid="paused">
              <svg viewBox="0 0 22 26" width="22" height="26" aria-hidden="true" fill="currentColor"><path d="M2 0h6v26H2zM14 0h6v26h-6z" /></svg>
              <div role="status">
                <h2>Paused</h2>
                <p>{table ? table.pausedSays : saveError ? 'Time is holding, but the dale is not saved to your account.' : 'Time is holding and the dale is kept as it stands.'}<span> Build, lead paths and give orders, then resume.</span></p>
              </div>
              <div className="bb-paused-acts">
                <Button tone="primary" size="small" onClick={() => setPaused(false)} data-testid="resume">Resume <kbd>P</kbd></Button>
                {state.accounts.length > 0 && <Button size="small" onClick={() => setAccount(true)}>The reeve’s account</Button>}
                {!table && <Button size="small" onClick={leave}>Save and leave</Button>}
              </div>
            </section>
          )}
          {waitingOn && !full && (front === 'close'
            ? <Waiting title="The chapter has closed" text="Look round as long as you like. Nothing can be ordered until the page is turned." label="Back to the page" back={() => setFolded(null)} />
            : front === 'muster' ? <Waiting title="The muster is called" text="Nobody goes and nothing goes on until you have said who is sent. You can look at anything meanwhile, but not give orders." label="To the muster" back={() => setFolded(null)} />
            : front === 'landing' ? <Waiting title="An army has landed" text="Nothing goes on until it is settled who hides and who stands. You can look at anything meanwhile, but not give orders." label="To the news" back={() => setFolded(null)} />
            : <Waiting title={front === 'question' ? questionOf(state)?.title ?? 'A question waits' : 'The pestilence is coming'} text="An answer is waited for. You can look at anything meanwhile, but not give orders." label="Answer it" back={() => setFolded(null)} />)}
          {said.text && <p key={said.n} className="bb-say" aria-hidden="true">{said.text}</p>}
          <LiveRegion message={said.text} nonce={said.n} politeness="assertive" />
          <Heard state={state} />
          <div className="bb-foot">
            {state.war && (state.war.reports.length > 0 || Reckoning.here()) && <Reckoning state={state} look={see} brief={narrow} />}
            {!told && <Feed state={state} most={trouble || narrow ? 1 : 3} fresh={trouble ? 80 : undefined} />}
            {narrow && !shown && !panel && !charted && advised && !besieged && <NextLine state={state} open={() => { setPicked(null); setSheet(true); }} />}
            <SupplyStrip state={state} go={id => choose({ type: 'building', id }, true)} build={begin} />
          </div>
        </div>
        {narrow && charted && <section className="bb-chart bb-panel" aria-label="The valley">{radar}</section>}
        {shown && (
          <aside ref={side} className="bb-side bb-panel" data-testid="side" aria-label="The dale, and what is chosen" data-chosen={picked ? '' : undefined}>
            {narrow && <button type="button" className="bb-handle" aria-label="Close" onClick={() => { setSheet(false); setPicked(null); }} />}
            {saveError && !narrow && <SaveTrouble said={saveError} id={state.id} save={save} leave={leave} />}
            {/* Whatever is chosen, what to do next is not lost sight of: three years once went by behind the name of a mill. */}
            {picked && advised && !besieged && <NextLine state={state} open={() => setPicked(null)} />}
            <div className="bb-boxes">
              {state.setup.manor && <div className="bb-box"><h3>Silver</h3><p className="bb-big">{money(silver)}</p></div>}
              <Hands busy={busy} all={all} shut={state.guard?.shut ? sheltered(state) : null} arms={underArms(state)} />
            </div>
            {(!picked || !narrow) && match && <StandingBox state={state} open={() => openMatch(askedOf && !learning ? 'bargains' : 'standing')} />}
            {!picked && state.status === 'active' && saga?.done && saga.ending && !saga.coda && <PielOffer boxed state={state} act={act} />}
            {(!picked || !narrow) && saga && <AimsBox state={state} open={() => setAgain(true)} />}
            {!picked && advised && <Advice aside={aiming} second={besieged} state={state} act={act} choose={choose} lead={lead} begin={begin} />}
            {!narrow && <><h2 className="bb-rule">The valley</h2>{radar}</>}
            {!done && <section className="bb-goingup">
              <h2 className="bb-rule">Building</h2>
              {openGroup && <button type="button" className="bb-open" aria-expanded={building} data-testid="build-open" onClick={() => toggle(building ? panel! : openGroup.id)}><b>Build</b><span>{openGroup.name}</span></button>}
              <Works state={state} choose={id => choose({ type: 'building', id }, true)} />
            </section>}
            <section className="bb-chosen" key={picked ? `${picked.type}${picked.house ?? ''}/${picked.id}` : 'dale'}>
              {picked && !narrow && <p className="bb-rule bb-h2">Chosen</p>}
              <SidePanel offer={d => openMatch('bargains', d)} advised={advised} state={state} picked={picked} act={act} choose={choose} lead={lead} begin={begin} />
              <div className="bb-acts">{foot}</div>
            </section>
          </aside>
        )}
      </div>

      {paged && <ChapterPage key={`${saga!.chapter}${front}`} state={state} again={front === 'again'} close={() => { if (front === 'again') { setAgain(false); return; } setRead(saga!.chapter); setPaused(false); if (state.family) knows(state.family.heads.length); }} />}
      {front === 'succession' && <Succession key={known} state={state} at={known} close={() => knows(known + 1)} family={() => { knows(known + 1); stopAiming(); setSheet(false); setCharted(false); setLevy(false); setPanel('manor'); setManorAt(n => n + 1); }} />}
      {front === 'question' && full && <ChapterQuestion key={saga!.ask!.id} state={state} give={id => act({ type: 'ANSWER', ask: saga!.ask!.id, choice: id })} fold={() => setFolded(waitingOn)} />}
      {front === 'pestilence' && full && (
        <QuestionCard
          testid="choice"
          title={later ? 'The pestilence is coming again' : 'A great pestilence is coming'}
          text={later ? 'It is in Lancaster, and moving north. Everybody over ten knows what that means. It will be here by spring. You can shut the road over the fell as was done before, or keep it open while there is trade to be had. Either way, households that are fed and warm fare better.' : 'Packmen from the south tell of towns with nobody left to bury the dead. It will be here by spring. You can shut the road over the fell, or keep it open while there is trade to be had. Either way, households that are fed and warm fare better.'}
          answers={[
            { id: 'shut', label: 'Shut the road', does: `Fewer will die. Nobody new will settle until the ${when(plagueOf(state).again).replace(' ', ' of ').toLowerCase()}.` },
            { id: 'open', label: 'Keep it open', does: `${GOODS.filter(g => OPEN_GIFT[g]).map(g => `${OPEN_GIFT[g]} loads of ${GOOD_NAME[g]}`).join(' and ')} now, and households may still come until the spring. More will die.` },
          ]}
          give={id => act({ type: 'CHOOSE', choice: id as 'shut' | 'open' })}
          fold={() => setFolded(waitingOn)}
        />
      )}

      {front === 'muster' && full && <MusterPage state={state} act={act} fold={() => setFolded(waitingOn)} />}
      {front === 'landing' && full && <LandingPage state={state} act={act} fold={() => setFolded(waitingOn)} />}
      {front === 'march' && <MarchPage key={state.march!.day} state={state} act={act} />}
      {front === 'ending' && <EndingPage state={state} close={() => { readEnding(state.id); setToldEnd(true); }} />}
      {front === 'table' && table!.sheet}
      {front === 'match' && <MatchEnd state={state} close={() => setClosed(true)} leave={leave} foot={table?.foot} again={rematch} />}
      {front === 'account' && <AccountSheet state={state} close={() => setAccount(false)} show={r => { setAccount(false); setView('load'); choose({ type: 'road', id: r }, true); }} />}

      {front === 'close' && full && <ChapterClose key={saga!.chapter} state={state} turn={policy => { setAccount(false); setFolded(null); setPanel(null); setPicked(null); act({ type: 'TURN', policy }); }} fold={() => setFolded(waitingOn)} />}
      {front === 'last' && saga!.coda && <PielAccountPage state={state} leave={leave} on={() => { setClosed(true); act({ type: 'CONTINUE' }); setPaused(true); }} />}
      {front === 'last' && !saga!.coda && <LastAccountPage state={state} act={act} leave={leave} on={() => { setClosed(true); act({ type: 'CONTINUE' }); setPaused(true); }} />}
      {(front === 'lost' || front === 'end') && (
        <div className="bb-over">
          <Card labelledby="end-title" testid="ending">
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
              {state.result !== 'lost' && <Button tone="primary" onClick={() => { setClosed(true); dispatch({ type: 'CONTINUE' }); setPaused(true); }}>Carry on in this dale</Button>}
              <Button tone={state.result === 'lost' ? 'primary' : 'default'} onClick={leave}>Your dales</Button>
              {state.result === 'lost' && <Button onClick={() => setClosed(true)}>Look at the dale</Button>}
            </div>
          </Card>
        </div>
      )}
      {match && !table && <MatchTour state={state} panel={panel} hidden={front !== null || paused || tour !== null || taught || !!trouble || !!placing || posting || from !== null} narrow={narrow} hold={setLearning} settled={() => { readMatch(); setMatchTold(true); }} told={matchTold} />}
      {state.guard && !table && <WarTour state={state} panel={panel} levy={levy} hidden={front !== null || paused || tour !== null || !!trouble || learning || !matchTold || !!placing || posting || from !== null} pressing={pressing && !narrow} lesson={lesson} guard={() => { setPanel('guard'); setLevy(false); }} hold={setTaught} />}
      <Sound state={state} dale={dale} still={held || paused} pace={speed} />
      <GuidedTour screen={{ s: state, building: building ? panel : null, placing, view }} index={tour} setIndex={onStep} hidden={front !== null || !guiding} narrow={narrow} />
    </div>
  );
}

/** A card that has the whole screen until it is answered. */
function Card({ labelledby, testid, children }: { labelledby: string; testid: string; children: ReactNode }) {
  const box = useDialog<HTMLElement>();
  return <section ref={box} className="bb-card bb-panel" role="dialog" aria-modal="true" aria-labelledby={labelledby} data-testid={testid}>{children}</section>;
}

/** Where the ring goes: with the band, for as long as it is abroad. */
function ringed(s: GameState, ring: { node: number; band?: number }): number {
  const b = ring.band === undefined ? undefined : s.war?.bands.find(x => x.id === ring.band);
  return b ? bandNode(b) : ring.node;
}

/** The node a chosen thing stands at, or the middle of a path. */
function nodeOf(s: GameState, p: NonNullable<Picked>): number {
  if (p.type === 'manor') return s.realm ? manorsOf(s).manors[p.id].at : -1;
  const d = dales(s)[p.house ?? 0] ?? s;
  if (p.type === 'building') return d.buildings.find(b => b.id === p.id)?.node ?? -1;
  if (p.type === 'flag') return d.flags.find(f => f.id === p.id)?.node ?? -1;
  const r = d.roads.find(x => x.id === p.id);
  return r ? r.path[r.path.length >> 1] : -1;
}

const NEEDS: Record<string, string> = {
  water: 'It must stand by the water.', moss: 'It must stand by a moss.', rock: 'It must stand by an outcrop, and yours are worked out.', trees: 'It must stand near trees. A coppicer would plant some.',
  crag: 'It must stand by crag or a steep fellside.', fell: 'It must stand at the fellside.', meadow: 'It must stand by open meadow at the water.',
};

/** The node at a building's door: one step to the south-east (sim/build.ts, doorOf). */
const doorNode = (node: number, w: number) => { const y = Math.floor(node / w); return node + w + (y & 1); };
