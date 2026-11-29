/**
 * Fireline Grand War: the guided first battle in a Frontier war, played in a real browser. The same
 * driver as fireline.cjs (every check it makes holds here), begun from the lobby's Grand War panel,
 * with the war's two steps walked as a person would: the gauge read, then the panel opened and closed.
 * The card must hide while the panel is open and come back on the same step; no ceasefire may be
 * proposed before first contact; the save must carry the diplomacy table.
 *
 *   npm run tours -- fireline-grand
 */
process.env.TOUR_GRAND = '1';
require('./fireline.cjs');
