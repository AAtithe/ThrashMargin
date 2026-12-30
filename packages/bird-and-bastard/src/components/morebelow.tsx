/** On a sheet longer than the screen, at its foot: says that something to be chosen is still below, and goes to it. Nothing at all once it has been seen. */
import { useEffect, useState, type RefObject } from 'react';

export function MoreBelow({ box, find, children }: { box: RefObject<HTMLElement | null>; find: string; children: string }) {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = box.current?.querySelector(find);
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // Seen when half of it is clear of the foot of the sheet; and never below when it is above.
    const o = new IntersectionObserver(l => { const e = l[l.length - 1]; setBelow(e.intersectionRatio < 0.5 && e.boundingClientRect.bottom > window.innerHeight - FOOT); }, { threshold: [0, 0.25, 0.5, 0.75, 1], rootMargin: `0px 0px -${FOOT}px 0px` });
    o.observe(el);
    return () => o.disconnect();
  }, [box, find]);
  if (!below) return null;
  return <button type="button" className="bb-more-below" data-testid="more-below" onClick={() => box.current?.querySelector(find)?.scrollIntoView({ block: 'center' })}>{children}</button>;
}
/** The height of the foot, about, in pixels. */
const FOOT = 64;
