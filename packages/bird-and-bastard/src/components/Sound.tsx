/** What the dale sounds like (game/sound.ts), and the switch for it. */
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { Button } from '../lib/Kit';
import { chooseSound, onSoundChoice, soundChoice, Sounds, type SoundChoice } from '../game/sound';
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

const useChoice = (): SoundChoice => useSyncExternalStore(onSoundChoice, soundChoice);

/** On or off, and on a wide screen how loud. It says which it is in words, and not by its colour alone. */
export function SoundToggle({ small }: { small?: boolean }) {
  const { on: open, volume } = useChoice();
  // Turned right down, it is off to anybody listening, and says so.
  const on = open && volume > 0;
  return (
    <span className="bb-sound" data-on={open ? '' : undefined} data-testid="sound">
      <Button size="small" data-testid="sound-toggle" aria-label={on ? 'Sound on. Switch it off' : 'Sound off. Switch it on'} title={on ? 'Sound is on. Click to silence the dale' : 'Sound is off. Click to hear the dale'} onClick={() => chooseSound(volume > 0 ? { on: !on } : { on: true, volume: 0.6 })}>
        <svg viewBox="0 0 20 16" width="19" height="15" aria-hidden="true">
          <path d="M1.500 5.500h3L9 1.700v12.600L4.500 10.500h-3z" fill="currentColor" stroke="currentColor" strokeWidth="1.200" strokeLinejoin="round" />
          {on ? <path d="M12 5.300a4 4 0 0 1 0 5.400M14.600 3a7.200 7.200 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" /> : <path d="m12.500 5.500 5 5M17.500 5.500l-5 5" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" />}
        </svg>
        {on ? 'Sound on' : 'Sound off'}
      </Button>
      {open && !small && <input type="range" min={0} max={100} step={5} value={Math.round(volume * 100)} aria-label="How loud" aria-valuetext={`${Math.round(volume * 100)} in a hundred`} title="How loud" data-testid="sound-volume" onChange={e => chooseSound({ volume: Number(e.target.value) / 100 })} />}
    </span>
  );
}
