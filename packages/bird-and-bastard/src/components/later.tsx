/** A part of the screen whose script is fetched when it is first wanted. Until then, and if it does not come, the shared loader stands in its place. */
import { useEffect, useState, type ComponentType, type FunctionComponent } from 'react';
import { mend, renew } from '../hooks/fetched';
import { Button } from '../lib/Kit';
import { LoadingScreen } from '../lib/Loading';

/** Where the loader stands: the whole window, over the dale as a page does, as a page where the dale is covered already, within a panel, or nowhere, for what draws nothing. */
type Where = 'window' | 'over' | 'page' | 'panel' | 'nowhere';
export type Later<P> = FunctionComponent<P> & { fetch: () => Promise<unknown>; /** Whether it is here already. */ here: () => boolean };

export function later<P extends object>(from: () => Promise<ComponentType<P>>, where: Where, caption: string): Later<P> {
  // Once here it is drawn at once, with no moment of a loader: what was fetched quietly beforehand is never waited for.
  let have: ComponentType<P> | null = null;
  const fetch = () => from().then(c => { have = c; });
  const Part = (props: P) => {
    const [C, setC] = useState<{ c: ComponentType<P> } | null>(() => have && { c: have });
    const [lost, setLost] = useState(false);
    const [n, setN] = useState(0);
    useEffect(() => {
      if (C) return;
      let gone = false;
      fetch().then(() => { if (!gone) setC({ c: have! }); }, async () => {
        if (await mend()) return;
        if (!gone) setLost(true);
      });
      return () => { gone = true; };
    }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
    if (C) return <C.c {...props} />;
    if (where === 'nowhere') return null;
    // Some browsers will not fetch again what failed once, so the second time the page itself is opened again, with the dale kept.
    const again = async () => { if (n > 0 && (await renew(true))) return; setLost(false); setN(n + 1); };
    const loader = (
      <LoadingScreen
        motif="ledger"
        caption={caption}
        fullPage={where === 'window'}
        error={lost ? 'This part of the game could not be fetched. Nothing in your dale is lost. Check your connection, and try again.' : null}
        actions={<><Button tone="primary" onClick={again} data-testid="fetch-again">Try again</Button>{where !== 'panel' && <Button onClick={() => window.location.assign(import.meta.env.BASE_URL)}>Your dales</Button>}</>}
      />
    );
    const page = <section className="bb-card bb-panel bb-fetching" role="dialog" aria-modal="true" aria-label={caption}>{loader}</section>;
    if (where === 'page') return page;
    if (where === 'over') return <div className="bb-over">{page}</div>;
    return where === 'panel' ? <div className="bb-fetching">{loader}</div> : loader;
  };
  return Object.assign(Part, { fetch, here: () => have !== null });
}
