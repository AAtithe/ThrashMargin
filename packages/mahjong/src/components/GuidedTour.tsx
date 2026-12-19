/**
 * The guided first hand: a few cards on the live table that point at the real controls, ending
 * when the player has made their first discard and seen where claims appear.
 *
 * Conventions shared with every game's tour (CLAUDE.md, "A guided tour is only verified by driving
 * it in a browser"):
 *   - the card carries data-tour-step (the step's id) and data-tour-target (the selector of the
 *     element actually ringed), and data-tour-manual on a step that is read rather than acted on;
 *   - steps are walked in order and the tour never guesses where to resume from the game state;
 *   - an action step's predicate compares against what was true when the step began, so it cannot
 *     read as done on arrival;
 *   - the ring is measured after the target has scrolled into view, and again on scroll and resize.
 *
 * While a read-only card is showing, the computer players wait (GameScreen reads `holdsTable`), so
 * the table does not move under the explanation.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../lib/Kit';
import { UI } from '../theme';
import type { GameState } from '../sim/state';

export const TOUR_DONE_KEY = 'mahjong_tour_done';

interface Step {
  id: string;
  title: string;
  body: string;
  /** The selector of the element to ring, or null for a centred card. */
  target: ((s: GameState) => string) | null;
  /** Read-only: the card's Next button moves on. Otherwise `done` decides. */
  manual: boolean;
  done?: (s: GameState, start: GameState) => boolean;
}

/** Tiles the player has let go of this hand: still in their pond, or claimed from it. */
function discardedBy0(s: GameState): number {
  const claimed = s.players.reduce((n, p) => n + p.melds.filter(m => m.from === 0).length, 0);
  return s.players[0].discards.length + claimed + (s.result && s.result.from === 0 ? 1 : 0);
}

const STEPS: Step[] = [
  {
    id: 'welcome',
    title: 'Your first hand, guided',
    body: 'A few pointers on the real table, then you play. The coach on the right stays with you the whole game, so nothing here needs memorising.',
    target: null,
    manual: true,
  },
  {
    id: 'hand',
    title: 'Your tiles',
    body: 'These are yours, sorted by suit. As East you start with 14; everyone else holds 13. Each turn you draw one and discard one, aiming for four sets and a pair.',
    target: () => '[data-testid="my-hand"]',
    manual: true,
  },
  {
    id: 'coach',
    title: 'The coach',
    body: 'Every turn the coach suggests a discard and says why, and it explains every claim you could make. The suggested tile glows on the table.',
    target: () => '[data-testid="coach"]',
    manual: true,
  },
  {
    id: 'discard',
    title: 'Make your first discard',
    body: 'Tap a tile to pick it up, then tap it again (or press Discard). The glowing one is the coach\u2019s choice, but any tile is allowed.',
    target: s => (s.phase === 'discard' && s.turn === 0 ? '[data-testid="my-hand"]' : '[data-testid="table"]'),
    manual: false,
    done: (s, start) => discardedBy0(s) > discardedBy0(start) || s.handNo !== start.handNo,
  },
  {
    id: 'pond',
    title: 'The ponds and the compass',
    body: 'Discards land in front of whoever threw them; the newest glows. The compass shows the wind of the round in the middle, each player\u2019s seat wind round the edge, and lights whoever is to play.',
    target: () => '[data-testid="compass"]',
    manual: true,
  },
  {
    id: 'left',
    title: 'The player on your left',
    body: 'Play passes to your right. The player on your left discards just before you, and theirs is the only discard you may chow (take to finish a run). Anyone\u2019s discard can be punged, or claimed for Mahjong.',
    target: () => '[data-testid="seat-3"]',
    manual: true,
  },
  {
    id: 'claims',
    title: 'Claiming',
    body: 'When a discard is one you can use, buttons appear here: Mahjong, Kong, Pung, Chow and Pass. The game waits for you, and the coach says whether it would take it.',
    target: () => '[data-testid="action-bar"]',
    manual: true,
  },
  {
    id: 'finish',
    title: 'Over to you',
    body: 'Play on with the coach beside you. Turn on \u201cArrange my hand into groups\u201d to see your sets, pairs and loose tiles laid out. The lessons are under Lessons at the top whenever you want them.',
    target: null,
    manual: true,
  },
];

export function tourDone(id: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_DONE_KEY) || '[]');
    return Array.isArray(v) && (v.includes(id) || v.includes('*'));
  } catch {
    return false;
  }
}

function markDone(id: string) {
  try {
    const v = JSON.parse(localStorage.getItem(TOUR_DONE_KEY) || '[]');
    const list = Array.isArray(v) ? v : [];
    localStorage.setItem(TOUR_DONE_KEY, JSON.stringify([...new Set([...list, id])].slice(-100)));
  } catch {
    /* private mode */
  }
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function useTourHold(index: number | null): boolean {
  return index !== null && STEPS[index]?.manual === true;
}

export default function GuidedTour({ s, index, setIndex, hidden }: { s: GameState; index: number | null; setIndex: (i: number | null) => void; hidden?: boolean }) {
  const start = useRef<GameState>(s);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vw, setVw] = useState(() => window.innerWidth);
  const step = index === null ? null : STEPS[index];
  const selector = step?.target ? step.target(s) : null;

  // A new step remembers the state it began in, for its predicate.
  useEffect(() => {
    start.current = s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Action steps finish themselves when the thing is done, after a short beat.
  useEffect(() => {
    if (!step || step.manual || !step.done) return;
    if (!step.done(s, start.current)) return;
    const t = setTimeout(() => setIndex((index ?? 0) + 1), 650);
    return () => clearTimeout(t);
  }, [s, step, index, setIndex]);

  // Scroll the target into view, then measure once the scroll has settled, and on every scroll or
  // resize after that.
  useLayoutEffect(() => {
    if (!selector || hidden) {
      setRect(null);
      return;
    }
    const el = document.querySelector(selector) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return;
    }
    const measure = () => {
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      setVw(window.innerWidth);
    };
    const r = el.getBoundingClientRect();
    const offscreen = r.top < 0 || r.bottom > window.innerHeight;
    if (offscreen) el.scrollIntoView({ block: 'center', behavior: 'auto' });
    measure();
    const t = setTimeout(measure, 120);
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [selector, hidden, index, s.actions]);

  if (!step || hidden || index === null) return null;
  const last = index === STEPS.length - 1;
  const finish = () => {
    markDone(s.id);
    setIndex(null);
  };
  const narrow = vw < 640;
  // The card sits away from the ringed element: below it if there is room, otherwise above.
  const cardStyle: React.CSSProperties = (() => {
    const base: React.CSSProperties = { position: 'fixed', zIndex: 60, width: narrow ? 'calc(100vw - 24px)' : 360, maxWidth: 'calc(100vw - 24px)' };
    // Centred without a transform: the entrance animation (mj-modal-in) owns transform.
    if (!rect) {
      const w = narrow ? window.innerWidth - 24 : 360;
      return { ...base, top: Math.max(12, window.innerHeight / 2 - 130), left: Math.max(12, (window.innerWidth - w) / 2) };
    }
    const below = rect.top + rect.height + 12;
    const roomBelow = window.innerHeight - below;
    const left = narrow ? 12 : Math.min(Math.max(12, rect.left), window.innerWidth - 372);
    if (roomBelow > 230) return { ...base, top: below, left };
    if (rect.top > 240) return { ...base, bottom: window.innerHeight - rect.top + 12, left };
    return { ...base, bottom: 12, left };
  })();

  return (
    <>
      {rect && (
        <div
          aria-hidden
          data-tour-ring
          style={{
            position: 'fixed',
            zIndex: 59,
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            borderRadius: 14,
            border: '3px solid var(--felt-glow)',
            boxShadow: '0 0 0 4000px var(--ui-scrim)',
            pointerEvents: 'none',
            transition: 'all 200ms ease',
          }}
        />
      )}
      {!rect && <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 58, background: UI.scrim, pointerEvents: 'none' }} />}
      <div
        role="dialog"
        aria-label={step.title}
        className="mj-card mj-modal-in"
        data-tour-step={step.id}
        data-tour-target={selector ?? undefined}
        data-tour-manual={step.manual ? '' : undefined}
        style={{ ...cardStyle, padding: 16 }}
      >
        <p style={{ margin: '0 0 4px', fontSize: '0.72rem', letterSpacing: '0.12em', textTransform: 'uppercase', fontWeight: 700, color: UI.accent }}>
          Guided hand · {index + 1} of {STEPS.length}
        </p>
        <h2 style={{ margin: '0 0 6px', fontSize: '1.1rem', color: UI.text }}>{step.title}</h2>
        <p style={{ margin: '0 0 12px', color: UI.soft, lineHeight: 1.5, fontSize: '0.92rem' }}>{step.body}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {step.manual && (
            <Button tone="primary" onClick={() => (last ? finish() : setIndex(index + 1))} data-testid="tour-next">
              {index === 0 ? 'Show me' : last ? 'Start playing' : 'Next'}
            </Button>
          )}
          {!last && (
            <Button tone="quiet" onClick={finish} data-testid="tour-skip">
              Skip the tour
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
