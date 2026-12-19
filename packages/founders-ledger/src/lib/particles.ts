/**
 * The particle field in index.html sits outside #root, so it keeps moving through the whole open:
 * the bundle download, React taking over, the ledger's request. This fades it out once there is
 * something to read, then removes it so nothing animates behind the ledger.
 */
export function endParticles(): void {
  const el = document.getElementById('fl-particles');
  if (!el || el.classList.contains('done')) return;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (still) { el.remove(); return; }
  el.classList.add('done');
  window.setTimeout(() => el.remove(), 600);
}
