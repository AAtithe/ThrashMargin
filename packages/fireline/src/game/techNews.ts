/**
 * What the Tech tree button says is new (fireline-heroes-design.md, section 6, U2.1 and U2.2).
 *
 * Pure functions on a small immutable record, so the rules for when the button lights and when it
 * clears are tested in node (scripts/drive-technews.ts); `techNews` in buildStores.ts holds the record
 * for the screen. Interface only: none of it is saved with the battle or read by the simulation.
 *
 * It lights for: a kind newly buildable ("New: Tank"), research newly on offer ("Research ready",
 * when a Research Lab first stands or an upgrade opens), and the Lab falling idle with more on offer
 * ("Lab idle"). It clears all at once when the tree is opened; one tab's items when that tab is seen;
 * an item when it is queued; and the research notes when research starts. Nothing lights for what a
 * battle loads with: the screen only diffs one state it has shown against the next.
 */
import { UPGRADES, type UpgradeId } from '../sim/rules';
import { researchProblem } from '../sim/research';
import { hasBuilding } from '../sim/state';
import type { GameState } from '../sim/types';

/** The build window's lists (Tab in Sidebar.tsx, kept apart so this file loads without React). */
export type NewsTab = 'building' | 'infantry' | 'vehicle' | 'air' | 'naval' | 'research' | 'upgrades';

export type NewsFlag = 'research-ready' | 'lab-idle';

export interface NewsItem {
  /** `kind:<kind>` for an unlock, or the flag itself. */
  id: string;
  tab: NewsTab;
  /** The kind (or upgrade) unlocked; absent on a flag. */
  kind?: string;
  /** Its name as the screen shows it. */
  name: string;
}

export interface TechNews {
  /** The newest unlocks first (each batch in the build lists' order), then any research note. */
  items: readonly NewsItem[];
}

export const NO_NEWS: TechNews = { items: [] };

const FLAG_TEXT: Record<NewsFlag, string> = { 'research-ready': 'Research ready', 'lab-idle': 'Lab idle' };

/** Newly buildable kinds, each once, ahead of what was new before; one already listed moves up with them. */
export function addUnlocks(n: TechNews, list: { kind: string; tab: NewsTab; name: string }[]): TechNews {
  if (!list.length) return n;
  const ids = new Set(list.map(x => `kind:${x.kind}`));
  return { items: [...list.map(x => ({ id: `kind:${x.kind}`, tab: x.tab, kind: x.kind, name: x.name })), ...n.items.filter(i => !ids.has(i.id))] };
}

/** "Research ready" or "Lab idle"; each replaces the other, as only one is ever true. */
export function addFlag(n: TechNews, flag: NewsFlag): TechNews {
  return { items: [...n.items.filter(i => i.id !== 'research-ready' && i.id !== 'lab-idle'), { id: flag, tab: 'research', name: FLAG_TEXT[flag] }] };
}

/** Opening the tree: everything has been seen. */
export const clearNews = (n: TechNews): TechNews => (n.items.length ? NO_NEWS : n);

/** A tab looked at: its items have been seen. */
export function seeNewsTab(n: TechNews, tab: NewsTab): TechNews {
  return n.items.some(i => i.tab === tab) ? { items: n.items.filter(i => i.tab !== tab) } : n;
}

/** An item queued (or researched): it has been acted on. */
export function newsQueued(n: TechNews, kind: string): TechNews {
  return n.items.some(i => i.kind === kind) ? { items: n.items.filter(i => i.kind !== kind) } : n;
}

/** Research started: neither research note stands. */
export function researchStarted(n: TechNews): TechNews {
  return n.items.some(i => !i.kind) ? { items: n.items.filter(i => !!i.kind) } : n;
}

/**
 * The button's words, or null when nothing is new: "New: Tank", "New: Tank, Medic +2" (the newest
 * first), else "Research ready" or "Lab idle".
 */
export function newsLabel(n: TechNews): string | null {
  const named = n.items.filter(i => i.kind);
  if (named.length) return `New: ${named.slice(0, 2).map(i => i.name).join(', ')}${named.length > 2 ? ` +${named.length - 2}` : ''}`;
  const flag = n.items.find(i => !i.kind);
  return flag ? flag.name : null;
}

/** The whole list, for the button's label and the live region: "New: Tank, Medic and Rocketeer. Research ready." */
export function newsSentence(n: TechNews): string {
  const named = n.items.filter(i => i.kind).map(i => i.name);
  const flag = n.items.find(i => !i.kind);
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  return [list ? `New: ${list}.` : '', flag ? `${flag.name}.` : ''].filter(Boolean).join(' ');
}

/** The newest item, which the tree opens on when the advisor has nothing to suggest. */
export const newestNews = (n: TechNews): NewsItem | null => n.items[0] ?? null;

// ---- Research on offer -------------------------------------------------------------------------

/** Problems that still leave an upgrade on offer: it could be researched once these pass. */
const STILL_OPEN = new Set([null, 'Not enough credits', 'Already researching', 'Researching']);

/** Upgrades side 0 could research now or once credits or the Lab allow: on offer, not done. */
export function researchOnOffer(s: GameState): Set<UpgradeId> {
  const out = new Set<UpgradeId>();
  if (!hasBuilding(s, 0, 'researchlab')) return out;
  for (const id of Object.keys(UPGRADES) as UpgradeId[]) if (STILL_OPEN.has(researchProblem(s, 0, id))) out.add(id);
  return out;
}

/** What the screen remembers of research between two states it has shown. */
export interface ResearchSeen {
  lab: boolean;
  running: UpgradeId | null;
  offer: Set<UpgradeId>;
}

export function researchSeen(s: GameState): ResearchSeen {
  const offer = researchOnOffer(s);
  return { lab: offer.size > 0 || hasBuilding(s, 0, 'researchlab'), running: s.players[0].research?.id ?? null, offer };
}

/**
 * The research note due between two states, if any: "Lab idle" when research just ended with more
 * on offer; else "Research ready" when a Lab first stands with something on offer, or an upgrade
 * opened that was not on offer before.
 */
export function researchNews(prev: ResearchSeen, now: ResearchSeen): NewsFlag | null {
  const waiting = [...now.offer].some(id => id !== now.running);
  if (prev.running && !now.running) return waiting ? 'lab-idle' : null;
  if (now.running) return null;
  if (!waiting) return null;
  if (now.lab && !prev.lab) return 'research-ready';
  return [...now.offer].some(id => !prev.offer.has(id)) ? 'research-ready' : null;
}
