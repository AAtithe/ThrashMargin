/** The words of 1345 the game cannot do without, in ours: folded, on the first page of the story and at the foot of the console. */
const WORDS: readonly [string, string][] = [
  ['Lady Day', '25 March, when the year begins.'],
  ['Michaelmas', '29 September, after the harvest, when accounts are made up.'],
  ['Reeve', 'The man who sees to the dale for you and keeps the account.'],
  ['Havver bread', 'Flat bread made of oats.'],
  ['Peat', 'Turf cut from a wet moss and dried, for the fire.'],
  ['Hands', 'Grown people who can work. Each building and each busy path wants some.'],
  ['Load', 'As much of anything as one person carries at a time.'],
  ['Packmen', 'Traders with ponies, who come over the fell to buy and sell.'],
  ['Beck, fell', 'A stream, and a hill or mountain.'],
  ['£ s d', 'Pounds, shillings and pence: twelve pence to a shilling, twenty shillings to a pound.'],
];
export function OldWords() {
  return (
    <details className="bb-note" data-testid="old-words">
      <summary><span>Old words, and what they mean</span></summary>
      <dl className="bb-words">{WORDS.map(([w, m]) => <div key={w}><dt>{w}</dt><dd>{m}</dd></div>)}</dl>
    </details>
  );
}
