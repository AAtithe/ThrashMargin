/**
 * The short form of a disabled order's reason: two or three words on one line of the command tile
 * (round 13), written to fit a 1024px screen's tile (about ten characters). The full reason stays the source of truth: it is the tile's title, its tooltip, its
 * aria-describedby text, and what a tap on a phone shows. Keeping the short form a pure function of
 * the full one means the two can never disagree (the hand-written short forms once said "Nothing"
 * while the reason said "Not enough money").
 *
 * The ones a phone's row can show (Cast off, Load, Sell, the bid, Escort, Raid) are also written so
 * each word fits that tile at 12px even at 320px ("Has escort", not "Escorted").
 *
 * Exact reasons first (the game screen's own and the sim's refusals), then patterns for the ones that
 * carry a figure or a name, then a fallback that keeps the reason's first words.
 */
export const SHORT_REASONS: Record<string, string> = {
  // Whose turn, and the turn's phase.
  'The voyage is over': 'Game over',
  'Watching the rivals': 'Replay',
  'Roll for the wind first': 'Roll first',
  'Rolled this turn': 'Rolled',
  'Not now': 'Not now',
  // The selection.
  'Choose a ship first': 'Pick a ship',
  'No such ship': 'No ship',
  'One ship at a time': 'Pick one',
  'No ships': 'No ships',
  'Only one ship': 'One ship',
  // Cast off.
  'Choose a port on the chart': 'Pick a port',
  'None of them can sail there': 'Can\u2019t sail',
  'She cannot sail there now': 'Can\u2019t sail',
  'No sea route there': 'No route',
  // Where she lies.
  'She is at sea': 'At sea',
  'They are all at sea': 'At sea',
  'She is in port': 'In port',
  'In the roads: no berth': 'In roads',
  'She is in the roads: no berth, no cargo': 'In roads',
  // Load and sell.
  'Her hold is full': 'Hold full',
  'Her hold is empty': 'Hold empty',
  'Nothing to load here': 'No cargo',
  'Nothing any of them can load': 'No cargo',
  'Not enough money': 'Can\u2019t pay',
  'No buyer for her cargo here': 'No buyer',
  'No commission any of them can land': 'No buyer',
  // Crack on and repair.
  'Driven this turn already': 'Driven',
  'She is damaged': 'Damaged',
  'She is damaged: repair her first': 'Repair first',
  'She cannot be driven now': 'Can\u2019t drive',
  'She is sound': 'No damage',
  'The port is struck': 'On strike',
  // Contested quays.
  'She has a berth': 'Has berth',
  'She already has a berth': 'Has berth',
  'Every ship at the quay is hers or has traded this round': 'No berth',
  // Escorts and privateers.
  'She already has an escort': 'Has escort',
  'An escort is hired as she casts off': 'Sail first',
  'Escorts are hired only on the turn she clears port': 'Too late',
  'She already carries the letter': 'Has letter',
  'A letter of marque is taken at a quay': 'At sea',
  'She needs guns': 'Needs guns',
  'She has no letter of marque': 'No letter',
  'She has raised the flag this turn': 'Raided',
  'No room in her hold for a prize': 'Hold full',
  // Warehouses.
  'No warehouse of hers here': 'No store',
  'The dockers are out': 'On strike',
  'Nothing to move': 'Nothing',
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/ is at the helm$/, () => 'Their turn'],
  [/^Needs (£[\d,]+)$/, m => `Needs ${m[1]}`],
  [/costs (£[\d,]+)$/, m => `Needs ${m[1]}`],
  [/^Fleet full/, () => 'Fleet full'],
  [/^No laden rival within/, () => 'None near'],
  [/ are not in play$/, () => 'Not in play'],
];

/** The most a short reason may run to before the fallback trims it (a tile's one line). */
const MAX = 11;

export function shortReason(full: string | undefined | null): string | undefined {
  if (!full) return undefined;
  const exact = SHORT_REASONS[full];
  if (exact) return exact;
  for (const [re, make] of PATTERNS) {
    const m = full.match(re);
    if (m) return make(m);
  }
  if (full.length <= MAX) return full;
  // Unknown and long: its first words, up to the tile's width. The full reason is a hover away.
  const words = full.replace(/^(She|Her|They) (is |are |has |have )?/, '').split(/\s+/);
  let out = '';
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > MAX) break;
    out = next;
  }
  out = out.replace(/[:,;.]$/, '');
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : full.slice(0, MAX);
}
