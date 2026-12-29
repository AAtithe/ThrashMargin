/** The switch for the sound. */
import { useSyncExternalStore } from 'react';
import { Button } from '../lib/Kit';
import { chooseSound, onSoundChoice, soundChoice, type SoundChoice } from '../game/soundchoice';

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
