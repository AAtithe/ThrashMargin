import { setSound, useSound } from './sound';

/**
 * Sound on or off (`hn_sound`), beside the light/dark and motion toggles and styled like them. The
 * game's own: the other games have no sound.
 */
export default function SoundToggle({ style, className }: { style?: React.CSSProperties; className?: string }) {
  const on = useSound();
  return (
    <button
      type="button"
      onClick={() => setSound(!on)}
      aria-label={on ? 'Sound on. Switch it off' : 'Sound off. Switch it on'}
      title={on ? 'Sound is on. Click to mute' : 'Sound is off. Click to turn it on'}
      className={className}
      // Given a className (the Race of Scorpions bar passes rs-btn), the class styles it.
      style={className ? style : {
        background: 'transparent',
        border: '1px solid var(--portal-btn-rule)',
        color: 'var(--portal-link)',
        borderRadius: 4,
        padding: '0.15rem 0.5rem',
        fontSize: '0.72rem',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {on ? 'Sound on' : 'Sound off'}
    </button>
  );
}
