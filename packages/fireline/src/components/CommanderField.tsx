/**
 * The lobby's enemy commander picks (2026-12-10; src/sim/characters.ts): one choice per computer
 * seat, Drawn from the seed (as before) or one of the five characters by name. Writes
 * `setup.commanders`, one entry per seat with side 0 always null; normaliseSetup keeps it only with
 * characters on and some seat chosen, on the server as here.
 */
import { CHARACTER_IDS, CHARACTERS, type CharacterId } from '../sim/characters';
import { SIDE_NAMES, type Owner, type SkirmishSetup } from '../sim/rules';
import { SelectField } from '../lib/Kit';

export default function CommanderField({ value, onPick }: { value: SkirmishSetup; onPick: (commanders: (CharacterId | null)[]) => void }) {
  const seats = Array.from({ length: value.sides }, (_, i) => i as Owner);
  const current = seats.map(i => (i > 0 && CHARACTER_IDS.includes(value.commanders?.[i] as CharacterId) ? (value.commanders![i] as CharacterId) : null));
  const pick = (seat: Owner, c: CharacterId | null) => onPick(current.map((x, i) => (i === seat ? c : x)));
  return (
    <div className="fl-setup-field fl-commander-field" data-testid="commander-field">
      {seats
        .filter(seat => seat > 0)
        .map(seat => (
          <SelectField
            key={seat}
            label={`${SIDE_NAMES[seat]}'s commander`}
            value={current[seat] ?? 'drawn'}
            data-testid={`commander-${seat}`}
            onChange={e => pick(seat, e.target.value === 'drawn' ? null : (e.target.value as CharacterId))}
          >
            <option value="drawn">Drawn from the seed (unknown)</option>
            {CHARACTER_IDS.map(c => (
              <option key={c} value={c}>
                {CHARACTERS[c].name}
              </option>
            ))}
          </SelectField>
        ))}
      {seats.some(seat => seat > 0 && current[seat]) && (
        <ul className="fl-setup-note fl-commander-lines">
          {seats
            .filter(seat => seat > 0 && current[seat])
            .map(seat => (
              <li key={seat}>
                {SIDE_NAMES[seat]}: {CHARACTERS[current[seat]!].name}, {CHARACTERS[current[seat]!].line}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
