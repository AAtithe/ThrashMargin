/** The way on from a story that has closed to Piel, 1487: on the last account, and at the side of a dale that was carried on past it. Its rules are fetched before the page is turned. */
import { useState } from 'react';
import { Button } from '../lib/Kit';
import { BusyLabel } from '../lib/Loading';
import { mend } from '../hooks/fetched';
import { fetchWing } from '../hooks/wings';
import { homesIn } from '../sim/growth';
import { codaRefusal, cornFor, cornIn, hungry } from '../sim/pielbase';
import type { GameAction, GameState } from '../sim/types';

export function PielOffer({ state: s, act, boxed }: { state: GameState; act: (a: GameAction) => boolean | void; /** At the side of the dale, and not on the page. */ boxed?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const no = codaRefusal(s);
  const corn = cornIn(s);
  if (no && boxed) return null;
  const go = () => {
    if (busy) return;
    setBusy(true);
    setLost(false);
    fetchWing('piel').then(() => { act({ type: 'CODA' }); }, async () => { if (!(await mend())) setLost(true); }).finally(() => setBusy(false));
  };
  return (
    <section className={boxed ? 'bb-offer' : undefined} aria-labelledby="offer-title" data-testid="piel-offer">
      <h3 id="offer-title">Piel, 1487</h3>
      {no ? <p>{no}</p> : <>
        <p>{boxed ? 'There is one chapter more, if you want it, and this dale is in time for it until Lady Day 1487.' : 'The story is finished, and may be left here. There is one chapter more for whoever wants it.'} An army lands in Furness for a boy it calls King Edward, and is hungry. It runs to Christmas 1487, about half an hour, in this dale as it stands, and what you did at Bosworth is remembered.</p>
        <p data-testid="piel-barn">There {corn === 1 ? 'is 1 load' : `are ${corn || 'no'} loads`} of corn and food in the barn today. At Christmas 1487 you would be asked for {cornFor(s.setup.difficulty, homesIn(s), Math.max(corn, s.saga?.marks['last:corn'] ?? 0))}, and there is a hungry army to come between.{hungry(s) ? ' It is not half a load to a household. The Earl of Derby has corn, and may be asked for some; whoever goes on from here goes on hungry.' : ''}</p>
        {lost && <p role="alert">The chapter could not be fetched. Nothing in your dale is lost. Check your connection, and try again.</p>}
        <Button onClick={go} aria-disabled={busy || undefined} data-testid="to-piel">{busy ? <BusyLabel>Turning the page</BusyLabel> : 'Go on to Piel, 1487'}</Button>
      </>}
    </section>
  );
}
