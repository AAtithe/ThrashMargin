import { setSoundOn, useSoundOn } from './sound';

/**
 * The sound pack's switch, beside Motion and Dark mode and dressed the same way (the game passes the
 * kit's quiet button class). Off by default; stored under `tea_race_sound`.
 */
export default function SoundToggle({ style, className }: { style?: React.CSSProperties; className?: string }) {
  const on = useSoundOn();
  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-pressed={on}
      title={on ? 'Sound is on (bells, rigging, coins, storms). Click to mute' : 'Sound is off. Click for bells, rigging, coins and storms'}
      onClick={() => setSoundOn(!on)}
    >
      {on ? 'Sound: on' : 'Sound: off'}
    </button>
  );
}
