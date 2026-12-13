/**
 * The keyboard shortcuts: one list, read by the game screen's key handler's sheet (press ? or H, or
 * the Menu's "Keyboard shortcuts"). The handler itself is in pages/GameScreen.tsx; keep the two in step.
 * No shortcut uses Ctrl, Cmd or Alt (the browser's own), and none fires while typing in a field.
 */
import { useEffect, useRef } from 'react';
import { Scroll } from './Reports';

export interface ShortcutGroup {
  title: string;
  keys: { keys: string[]; does: string; seq?: boolean }[];
}

export function shortcutGroups(o: { fullscreen: boolean }): ShortcutGroup[] {
  return [
    {
      title: 'Orders on the map',
      keys: [
        { keys: ['Click'], does: 'Select a unit, a city, or a town\'s stack of units' },
        { keys: ['Right-click'], does: 'With one of your units selected: send it to the town (or to the town a unit stands in). On the town it stands in, open that town' },
        { keys: ['Hover'], does: 'With one of your units selected: its way to the town and the days, or why it cannot go' },
        { keys: ['Long press'], does: 'On a touch screen: send the selected unit to the town. Tapping one of your units and then a town does the same' },
      ],
    },
    {
      title: 'Time',
      keys: [
        { keys: ['P', 'Space'], does: 'Pause, or resume at the last speed' },
        { keys: ['1', '2', '3', '4', '5'], does: 'Pause, Slow, Normal, Fast, Very fast', seq: true },
        { keys: ['+', '−'], does: 'One speed faster, or slower' },
      ],
    },
    {
      title: 'Your units and the map',
      keys: [
        { keys: ['.', ','], does: 'Next, or previous, of your units: select it and bring it to the middle' },
        { keys: ['C', 'Home'], does: 'Bring the selection to the middle (or, with nothing selected, your home city)' },
        { keys: ['Arrows', 'W A S D'], does: 'Pan the map' },
        { keys: ['E', 'Q'], does: 'Zoom in, zoom out (also ] and [)' },
        { keys: ['Esc'], does: 'Stop choosing where to send a unit; close the list of units in a town; deselect; then open the Menu' },
      ],
    },
    {
      title: 'Pages',
      keys: [
        { keys: ['I'], does: 'Inspect the selection (its own page)' },
        { keys: ['B'], does: 'The house\'s books' },
        { keys: ['K'], does: 'Condotte, once companies are open' },
        { keys: ['G'], does: 'The chapter (in free play, the goal)' },
        { keys: ['R'], does: 'Rivals' },
        { keys: ['N'], does: 'News' },
        { keys: ['L'], does: 'Ledger' },
        { keys: ['M'], does: 'The Menu (pauses the game)' },
        ...(o.fullscreen ? [{ keys: ['F'], does: 'Full screen, or leave it (Esc leaves it too)' }] : []),
        { keys: ['?', 'H'], does: 'This list' },
      ],
    },
  ];
}

export function ShortcutsSheet({ onClose, fullscreen }: { onClose: () => void; fullscreen: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <Scroll title="Keyboard shortcuts" kicker="The House of Niccolò" onEscape={onClose}
      foot={<button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onClose}>Close</button>}>
      <div className="hn-keys" data-shortcuts="">
        <p className="hn-soft" style={{ marginTop: 0 }}>
          Keys work anywhere on the game screen except while you type in a field. None of them uses Ctrl, Cmd or Alt.
        </p>
        {shortcutGroups({ fullscreen }).map(g => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <dl className="hn-keys-list">
              {g.keys.map(k => (
                <div key={k.does} className="hn-keys-row">
                  <dt>
                    {k.keys.map((x, i) => (
                      <span key={x}>
                        {i > 0 && (k.seq ? ' ' : <span className="hn-keys-or"> or </span>)}
                        <kbd className="hn-kbd">{x}</kbd>
                      </span>
                    ))}
                  </dt>
                  <dd>{k.does}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Scroll>
  );
}
