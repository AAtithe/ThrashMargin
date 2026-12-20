/** The hotkey sheet, opened with `?`. A small dialog; Escape, `?` or the button closes it. */
import { useEffect, useRef } from 'react';
import { FONT, UI, HUD } from '../../theme';
import { HOTKEYS } from './useHotkeys';

const GROUPS = ['Turn', 'Orders', 'Ships', 'View', 'Panels'] as const;

export default function KeySheet({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 70, background: UI.scrimLight, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hud-keysheet-title"
        data-hud-keysheet
        className="tr-hud-frame tr-card-enter"
        onClick={e => e.stopPropagation()}
        style={{ padding: '1rem 1.1rem', maxWidth: 460, width: '100%', maxHeight: 'calc(100dvh - 2rem)', overflowY: 'auto', boxSizing: 'border-box' }}
      >
        <h2 id="hud-keysheet-title" style={{ fontFamily: FONT.display, fontSize: '1.1rem', margin: '0 0 0.6rem' }}>Keys</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: FONT.body, fontSize: '0.84rem' }}>
          {GROUPS.map(g => (
          <tbody key={g}>
            <tr>
              <th colSpan={2} scope="colgroup" className="tr-eyebrow" style={{ textAlign: 'left', padding: '0.55rem 0 0.2rem' }}>{g}</th>
            </tr>
            {HOTKEYS.filter(k => k.group === g).map(k => (
              <tr key={k.keys} style={{ borderTop: `1px solid ${HUD.quietRule}` }}>
                <td style={{ padding: '0.3rem 0.5rem 0.3rem 0', whiteSpace: 'nowrap' }}>
                  <span className="tr-hud-key" style={{ position: 'static', display: 'inline-block', fontSize: '0.72rem', lineHeight: '18px', padding: '0 6px' }}>{k.keys}</span>
                </td>
                <td style={{ padding: '0.3rem 0' }}>{k.what}</td>
              </tr>
            ))}
          </tbody>
          ))}
        </table>
        <p style={{ fontFamily: FONT.body, fontSize: '0.74rem', color: HUD.hudTextSoft, margin: '0.6rem 0 0.7rem' }}>
          Keys never fire while you type in a field, and orders keys only on your own turn.
        </p>
        <button ref={closeRef} type="button" className="kit-btn" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
