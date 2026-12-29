/**
 * The game's palette as CSS variable references. The values, one set per mode, are in styles.css; never put
 * a hex colour in a component. (The drawn dale, game/, keeps daylight colours in both modes by design.)
 */
export const UI = {
  ground: 'var(--ui-ground)',
  panel: 'var(--ui-panel)',
  raised: 'var(--ui-panel-raised)',
  rule: 'var(--ui-rule)',
  text: 'var(--ui-text)',
  soft: 'var(--ui-text-soft)',
  faint: 'var(--ui-text-faint)',
  accent: 'var(--ui-accent)',
  bad: 'var(--ui-bad)',
};

/**
 * The pigments of the small map (components/Radar.tsx), as the ground's own: daylight in both modes, one set a
 * season from spring to winter. They are painted, never used for the screen round it.
 */
type RGB = readonly [number, number, number];
interface Season { grass: RGB; meadow: RGB; fell: RGB; high: RGB; moss: RGB; crag: RGB; bank: RGB; water: RGB; air: RGB }
export const RADAR = {
  season: [
    { grass: [84, 102, 56], meadow: [112, 122, 70], fell: [118, 112, 76], high: [124, 118, 106], moss: [84, 78, 54], crag: [128, 125, 120], bank: [128, 112, 78], water: [58, 92, 108], air: [176, 186, 184] },
    { grass: [76, 93, 48], meadow: [104, 111, 60], fell: [112, 106, 70], high: [120, 112, 100], moss: [78, 71, 48], crag: [126, 122, 116], bank: [128, 110, 74], water: [48, 84, 104], air: [178, 184, 176] },
    { grass: [106, 106, 54], meadow: [130, 116, 62], fell: [128, 92, 62], high: [122, 104, 92], moss: [92, 72, 46], crag: [124, 118, 110], bank: [122, 102, 70], water: [56, 82, 94], air: [186, 178, 164] },
    { grass: [148, 152, 138], meadow: [170, 172, 160], fell: [172, 174, 170], high: [196, 200, 203], moss: [120, 116, 100], crag: [138, 138, 140], bank: [150, 144, 128], water: [70, 90, 102], air: [196, 202, 206] },
  ] as readonly Season[],
  leaf: [
    ['#4c6a34', '#5b7a3c', '#3c5a35', '#6a8445'],
    ['#3a5a2b', '#476a31', '#2f4c2c', '#56743a'],
    ['#7d5a2a', '#94702f', '#4a5a30', '#8a4f2a'],
    ['#5e564a', '#6b6356', '#38493a', '#75706a'],
  ] as readonly (readonly string[])[],
  shadow: 'rgba(18, 20, 10, 0.34)',
  sunlit: 'rgba(255, 236, 170, 0.22)',
  path: '#c0a071',
  pathEdge: 'rgba(58, 42, 22, 0.6)',
  roof: '#d8b25e',
  site: '#b89a78',
  wall: '#4a3724',
};

/** The colour each holder's land is drawn in, on this map and the great one: yours, Pennington, Hudleston, the abbey. */
export const HOLDER: Record<number, string> = { 0: '#86b6ff', 1: '#c8553d', 2: '#e0b13c', 3: '#efe9da' };
