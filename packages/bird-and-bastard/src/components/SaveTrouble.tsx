/** A save that did not go through: what has become of the dale, and the one thing to be done about it. */
import { useEffect } from 'react';
import { Button } from '../lib/Kit';
import { clearToken } from '../lib/portalAuth';
import { SAVE_TROUBLE } from '../hooks/keeper';

export function SaveTrouble({ said, id, save, leave, bar }: { said: string; id: string; save?: () => void; leave: () => void; /** Across the head of a phone, and not in the console. */ bar?: boolean }) {
  const signIn = () => {
    // Everything played since is held on this device (hooks/unsaved.ts), and is put back when the dale is opened again.
    clearToken();
    window.location.href = `/thrash-margin/login?next=${encodeURIComponent(`${import.meta.env.BASE_URL}game/${id}`)}`;
  };
  const way: [string, () => void] | null = said === SAVE_TROUBLE.expired ? ['Sign in again', signIn]
    : said === SAVE_TROUBLE.conflict ? ['Load it again', () => window.location.reload()]
      : said === SAVE_TROUBLE.full || said === SAVE_TROUBLE.missing || said === SAVE_TROUBLE.denied ? ['Your dales', leave]
        : said === SAVE_TROUBLE.failed && save ? ['Try now', save] : null;
  // The day's play is worth more than the picture under it: brought into view where the console has been scrolled away from it.
  useEffect(() => { if (!bar) document.querySelector('.bb-side')?.scrollTo(0, 0); }, [said, bar]);
  return (
    <div role="alert" className={`bb-alert${bar ? ' bb-alert-bar bb-panel' : ''}`} data-testid="save-trouble">
      <p>{said}</p>
      {way && <Button size="small" onClick={way[1]} data-testid="save-way">{way[0]}</Button>}
    </div>
  );
}
