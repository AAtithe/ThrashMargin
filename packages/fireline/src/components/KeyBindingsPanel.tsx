import { useState } from 'react';
import { KEY_COMMANDS, bindable, clashOf, keyFor, readBindings, writeBindings, type KeyBindings } from '../lib/keymap';

/**
 * The keys screen (2026-12-10; lib/keymap.ts): each single-letter command with its key, a Change
 * button that waits for the next key pressed, and Reset. Shown under the controls list on a keyboard.
 */
export default function KeyBindingsPanel() {
  const [b, setB] = useState<KeyBindings>(readBindings);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const save = (next: KeyBindings) => {
    writeBindings(next);
    setB(next);
  };
  const shown = (k: string) => (k === ';' ? '; (semicolon)' : k.toUpperCase());
  return (
    <section className="fl-keys-rebind" aria-labelledby="fl-keys-rebind-title" data-testid="key-bindings">
      <h3 id="fl-keys-rebind-title" className="fl-d-sect">
        Change keys
      </h3>
      <table className="fl-d-keys">
        <tbody>
          {KEY_COMMANDS.map(c => (
            <tr key={c.id}>
              <th scope="row">{waiting === c.id ? 'Press a key…' : shown(keyFor(c.id, b))}</th>
              <td>
                {c.label}{' '}
                <button
                  type="button"
                  className="fl-d-btn"
                  data-testid={`rebind-${c.id}`}
                  aria-label={`Change the key for ${c.label}`}
                  onClick={() => {
                    setNote(null);
                    setWaiting(c.id);
                  }}
                  onKeyDown={e => {
                    if (waiting !== c.id) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      setWaiting(null);
                      return;
                    }
                    if (!bindable(e.key)) {
                      setNote(`${e.key} cannot be used: choose a letter or a symbol key (not a digit, an arrow or a function key).`);
                      return;
                    }
                    const k = e.key.toLowerCase();
                    const clash = clashOf(c.id, k, b);
                    const next = { ...b };
                    if (k === c.key) delete next[c.id];
                    else next[c.id] = k;
                    // Moving a command onto another command's key swaps the two.
                    for (const o of KEY_COMMANDS) if (o.id !== c.id && keyFor(o.id, b) === k) {
                      const old = keyFor(c.id, b);
                      if (old === o.key) delete next[o.id];
                      else next[o.id] = old;
                    }
                    save(next);
                    setWaiting(null);
                    setNote(clash ? `${shown(k)} was ${clash}.${KEY_COMMANDS.some(o => o.label === clash) ? ' The two have swapped.' : ''}` : null);
                  }}
                  onBlur={() => setWaiting(w => (w === c.id ? null : w))}
                >
                  {waiting === c.id ? 'Waiting' : 'Change'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && (
        <p className="fl-setup-note" role="status">
          {note}
        </p>
      )}
      <button
        type="button"
        className="fl-d-btn"
        data-testid="rebind-reset"
        onClick={() => {
          save({});
          setNote('Every key is back to its default.');
        }}
      >
        Reset to defaults
      </button>
    </section>
  );
}
