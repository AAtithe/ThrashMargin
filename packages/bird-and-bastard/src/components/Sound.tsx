/** What the dale sounds like (game/sound.ts). The switch for it is SoundToggle.tsx. */
import { useEffect, useRef, type RefObject } from 'react';
import { Sounds } from '../game/sound';
import { NOTHING, Tidings, listen, whence } from '../game/hearing';
import type { GameState } from '../sim/types';
import type { DaleHandle } from './Dale';

/** Milliseconds between two looks round. Less than what is laid out ahead (sound.ts, AHEAD), and every other one is a full look. */
const LOOK = 120;

/** Plays the dale, and draws nothing. */
export function Sound({ state, dale, still, pace }: { state: GameState; dale: RefObject<DaleHandle | null>; /** Time stands still. */ still: boolean; /** Ticks a second against Normal. */ pace: number }) {
  const sounds = useRef<Sounds | null>(null);
  const live = useRef({ state, dale, pace });
  live.current = { state, dale, pace };
  const tidings = useRef<Tidings | null>(null);

  useEffect(() => {
    const s = new Sounds();
    sounds.current = s;
    if (import.meta.env.DEV) (window as unknown as { __bird_sound?: Sounds }).__bird_sound = s;
    let n = 0;
    let heard = NOTHING;
    // The picture's clock stops when motion is off, and work is still heard then: it goes by the room's instead.
    let [was, own] = [-1, 0];
    let last = performance.now();
    const every = window.setInterval(() => {
      if (!s.awake) return;
      const { state: now, dale: d } = live.current;
      const t = performance.now();
      own += (t - last) / 1000;
      last = t;
      const shown = d.current?.seconds() ?? 0;
      const moving = shown !== was;
      was = shown;
      s.tick(() => {
        if (n++ % 2 === 0) { const v = d.current?.view(); heard = v ? listen(now, v, shown) : NOTHING; }
        return heard;
      }, moving ? shown : own);
    }, LOOK);
    return () => { window.clearInterval(every); s.close(); sounds.current = null; };
  }, []);

  useEffect(() => { sounds.current?.setStill(still); }, [still]);

  // What has happened since the last state. It is asked whether or not it can be heard, so that turning the sound on tells nothing old.
  useEffect(() => {
    const t = (tidings.current ??= new Tidings()).ask(state);
    const s = sounds.current;
    if (!t.length || !s?.awake) return;
    const v = dale.current?.view() ?? null;
    // At a quicker pace things come thicker, so each is a little softer.
    const soft = pace > 2 ? 0.8 : pace > 1 ? 0.9 : 1;
    for (const x of t) { const w = whence(state, v, x); if (w) s.tell(x.kind, w.loud * (x.kind === 'horn' || x.kind === 'alarmbell' || x.kind === 'order' ? 1 : soft), w.x, x.after); }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // A no. The screen says every one of them in words (.bb-say) and says nothing else there but what follows an order given, so
  // a new line there with no order behind it is a refusal. Asked at each drawing of the screen, which a new line always is.
  const said = useRef<{ line: Element | null; orders: number; at: number }>({ line: null, orders: state.orders, at: 0 });
  useEffect(() => {
    const q = said.current;
    if (state.orders !== q.orders) { q.orders = state.orders; q.at = performance.now(); }
    const line = document.querySelector('.bb-game .bb-say');
    if (line === q.line) return;
    q.line = line;
    if (line && performance.now() - q.at > 250 && !/^(Saving|It stands|The path is laid)/.test(line.textContent ?? '')) sounds.current?.tell('refused');
  });
  return null;
}
