/**
 * The battle screen's right bar (fireline-heroes-design.md, section 6): a fixed column that never
 * scrolls. The owner: "the right bar shouldn't be scrollable, redesign it so it's always all visible".
 *
 * Top to bottom: the Tech tree button (U2.1); Credits and Power in one row; a status strip only when
 * a mode gauge is on (one line each, at most two, the rest on the Status tab); Build and the queue
 * strip; the radar; then the deck, one tabbed panel taking the rest of the height (Selection, Forces,
 * Status). On a phone held upright (`stacked`) and on its side (`short`) the radar sits beside the
 * controls instead.
 *
 * Nothing here scrolls. `useDeckFit` measures the deck before paint and folds it until it fits:
 * level 0 full; 1 compact rows (no portrait, blurb in two lines, notes in one); 2 the radar smaller,
 * down to its minimum; 3 the selection split into Units (paged), Orders and Info. A panel still too
 * tall at level 3 turns pages beside the tabs instead of scrolling. scripts/tours/fireline-sidebar.cjs
 * holds it at six window sizes in eight battles.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { LiveRegion } from '../lib/Kit';
import { keyFor } from '../lib/keymap';
import type { BuildingKind } from '../sim/rules';
import type { GameAction, GameState } from '../sim/types';
import type { Group } from './buildPlan';
import { techNews, useStore } from './buildStores';
import { BuildOpenButton, CashGauges, ForcesPanel, ProductionStrip, SelectionPanel, StatusPanel, StatusStrip, statusOf, type SelectionPart, type Tab } from './Sidebar';
import { newsLabel, newsSentence } from './techNews';

export type BarForm = 'column' | 'stacked' | 'short';
export type DeckTab = 'selection' | 'units' | 'orders' | 'info' | 'forces' | 'status';

/** The radar's frame, in pixels across, at its largest and smallest (the map inside is 10 less). */
export const RADAR_MAX = 248;
export const RADAR_MIN = 142;

const DECK_LABEL: Record<DeckTab, string> = { selection: 'Selection', units: 'Units', orders: 'Orders', info: 'Info', forces: 'Forces', status: 'Status' };

/**
 * The deck's fit level and the radar's size, measured before paint (after `useBarFit`, layout.ts).
 * `key` names what the deck holds; when it changes, or the bar is resized, the fit starts again from
 * level 0 and climbs while the deck's body holds more than it shows.
 */
export function useDeckFit(ref: React.RefObject<HTMLElement>, key: string, maxRadar: number, radarFlexes: boolean): { level: number; radar: number } {
  const [size, setSize] = useState('');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize(`${el.clientWidth}x${el.clientHeight}`);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  const full = `${key}|${size}|${maxRadar}|${radarFlexes}`;
  const [fit, setFit] = useState({ key: full, level: 0, radar: maxRadar, grown: false });
  let cur = fit;
  if (fit.key !== full) {
    cur = { key: full, level: 0, radar: maxRadar, grown: false };
    setFit(cur);
  }
  useLayoutEffect(() => {
    const body = ref.current?.querySelector<HTMLElement>('.fl-deck-body');
    if (!body) return;
    if (cur.level >= 3) {
      // Split, the deck may now hold less than its room: the radar takes the spare back, once.
      const pages = body.querySelector<HTMLElement>('.fl-deck-pages');
      const panel = pages?.firstElementChild as HTMLElement | null | undefined;
      const spare = pages && panel && pages.scrollWidth <= pages.clientWidth + 1 ? body.clientHeight - panel.offsetHeight : 0;
      if (radarFlexes && !cur.grown && spare > 12 && cur.radar < maxRadar) setFit({ ...cur, grown: true, radar: Math.min(maxRadar, cur.radar + spare - 8) });
      return;
    }
    const over = body.scrollHeight - body.clientHeight;
    if (over <= 1) return;
    if (cur.level === 0) setFit({ ...cur, level: 1 });
    else if (cur.level === 1 && radarFlexes && cur.radar > RADAR_MIN) setFit({ ...cur, level: 2, radar: Math.max(RADAR_MIN, cur.radar - over - 2) });
    else setFit({ ...cur, level: 3, radar: radarFlexes ? RADAR_MIN : cur.radar });
  });
  return cur;
}

/**
 * The Tech tree button (U2.1): full width at the top of the bar, key V. At rest "Tech tree"; lit
 * (`data-news="1"`) it has an accent border, a dot and one pulse, and says what is new.
 */
export function TechButton({ open, touch, onOpen }: { open: boolean; touch: boolean; onOpen: () => void }) {
  const news = useStore(techNews);
  const label = newsLabel(news);
  const sentence = newsSentence(news);
  const key = keyFor('techtree');
  return (
    <>
      <button
        type="button"
        id="fl-tech-open"
        data-testid="tech-open"
        className="fl-tech-open"
        data-news={label ? '1' : '0'}
        data-open={open ? '1' : '0'}
        aria-expanded={open}
        aria-controls={open ? 'fl-build-window' : undefined}
        aria-keyshortcuts={touch || !key ? undefined : key.toUpperCase()}
        aria-label={label ? `Tech tree. ${sentence}` : 'Tech tree'}
        title={open ? 'Close the tech tree' : `Open the tech tree on the advisor's suggestion${touch || !key ? '' : ` (${key.toUpperCase()})`}`}
        onClick={onOpen}
      >
        <span className="fl-tech-word">Tech tree</span>
        {label && <span className="fl-tech-dot" aria-hidden="true" />}
        {label && <span className="fl-tech-news">{label}</span>}
        {!touch && key && <kbd>{key.toUpperCase()}</kbd>}
      </button>
      <LiveRegion message={sentence} />
    </>
  );
}

/** A deck panel too tall even at the tightest fit: its content laid in pages side by side, one shown. */
function PagedBody({ paged, pageKey, onPages, page, children }: { paged: boolean; pageKey: string; onPages: (n: number) => void; page: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !paged) {
      onPages(1);
      return;
    }
    const gap = 24;
    const width = el.clientWidth;
    if (width !== w) setW(width);
    onPages(Math.max(1, Math.round((el.scrollWidth + gap) / (width + gap))));
  });
  useEffect(() => {
    onPages(1);
  }, [pageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      ref={ref}
      className="fl-deck-pages"
      data-paged={paged ? '1' : '0'}
      style={paged ? { transform: page ? `translateX(-${page * (w + 24)}px)` : undefined } : undefined}
    >
      {children}
    </div>
  );
}

export interface RightBarProps {
  state: GameState;
  form: BarForm;
  touch: boolean;
  selected: Set<number>;
  dispatch: (a: GameAction) => boolean;
  onSelect: (ids: number[]) => void;
  onCentre: (x: number, y: number) => void;
  tab: Tab;
  group: Group;
  placing: BuildingKind | null;
  setPlacing: (k: BuildingKind | null) => void;
  /** The build window is open on the left, by Build. */
  buildOpen: boolean;
  /** The build window is open on the right, by the Tech tree button. */
  techOpen: boolean;
  onToggleBuild: () => void;
  onOpenTech: () => void;
  onOpenTab: (t: Tab) => void;
  onOpenGrand?: () => void;
  minimap: ReactNode;
  style?: React.CSSProperties;
}

export function RightBar(p: RightBarProps) {
  const { state: s, form, touch, selected } = p;
  const ref = useRef<HTMLElement>(null);
  const status = statusOf(s);
  const ownUnits = s.units.some(u => u.owner === 0 && u.hp > 0);
  const building = s.buildings.find(b => selected.has(b.id));
  const units = building ? [] : s.units.filter(u => selected.has(u.id));
  const any = !!building || units.length > 0;
  const selKey = [...selected].sort((a, b) => a - b).join(',');
  const queued = (['building', 'infantry', 'vehicle', 'air', 'naval'] as const).filter(c => s.players[0].queues[c].length).length + (s.players[0].research ? 1 : 0);

  // The tab held by a click, until the selection changes; otherwise the deck follows the selection.
  const [held, setHeld] = useState<{ tab: DeckTab; sel: string } | null>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const radarFlexes = form === 'column';
  const tabsAt = (level: number): DeckTab[] => {
    const own = any && (building ? building.owner === 0 : units[0]?.owner === 0);
    const sel: DeckTab[] = level >= 3 && own ? (building ? ['info', 'orders'] : ['units', 'orders', 'info']) : ['selection'];
    return [...sel, ...(ownUnits ? (['forces'] as DeckTab[]) : []), ...(status.length ? (['status'] as DeckTab[]) : [])];
  };
  const pick = (tabs: DeckTab[]): DeckTab => (held && held.sel === selKey && tabs.includes(held.tab) ? held.tab : tabs[0]);
  // The key the fit starts again on. The held tab is read at level 0's tabs, which hold the
  // selection whole, so a split never moves the key it was measured under.
  const fitTab = pick(tabsAt(0));
  const fit = useDeckFit(ref, `${form}|${selKey}|${fitTab}|${status.join()}|${ownUnits}|${queued}|${building?.kind ?? ''}`, RADAR_MAX, radarFlexes);
  const tabs = tabsAt(fit.level);
  let active = pick(tabs);
  // A tab held at level 0 that the split replaced ('selection') maps to the split's first part.
  if (held && held.sel === selKey && held.tab === 'selection' && !tabs.includes('selection')) active = tabs[0];
  const choose = (t: DeckTab) => {
    setHeld({ tab: t, sel: selKey });
    setPage(0);
  };
  const pageKey = `${active}|${selKey}|${fit.level}`;
  useEffect(() => {
    setPage(0);
  }, [pageKey]);
  const part: SelectionPart = active === 'units' || active === 'orders' || active === 'info' ? active : 'all';
  const pc = Math.max(1, pages);

  return (
    <aside ref={ref} className="fl-d-side" data-form={form} data-fit={fit.level} data-short={form === 'short' ? '1' : '0'} style={p.style}>
      <div className="fl-rb-tech">
        <TechButton open={p.techOpen} touch={touch} onOpen={p.onOpenTech} />
      </div>
      <div className="fl-rb-cash">
        <CashGauges state={s} stack={form === 'short'} />
      </div>
      {status.length > 0 && (
        <div className="fl-rb-status">
          <StatusStrip state={s} rows={form === 'column' ? 2 : 1} onMore={() => choose('status')} onOpenGrand={p.onOpenGrand} />
        </div>
      )}
      <div className="fl-rb-build">
        <BuildOpenButton tab={p.tab} group={p.group} buildOpen={p.buildOpen} onToggleBuild={p.onToggleBuild} touch={touch} />
      </div>
      {/* On a phone an empty queue strip gives its line to the deck. */}
      {(form === 'column' || queued > 0) && (
        <div className="fl-rb-strip">
          <ProductionStrip state={s} dispatch={p.dispatch} placing={p.placing} setPlacing={p.setPlacing} touch={touch} onOpenTab={p.onOpenTab} />
        </div>
      )}
      <div className="fl-rb-radar">
        <div id="fl-minimap" className="fl-d-radar" style={{ width: radarFlexes ? fit.radar : RADAR_MIN }}>
          {p.minimap}
        </div>
      </div>
      <section className="fl-deck" aria-label="Deck">
        <div className="fl-deck-tabs" role="tablist" aria-label="Deck">
          {tabs.map(t => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`fl-deck-tab-${t}`}
              data-testid={`deck-tab-${t}`}
              className="fl-deck-tab"
              aria-selected={active === t}
              aria-controls="fl-deck-body"
              onClick={() => choose(t)}
            >
              {DECK_LABEL[t]}
              {t === 'selection' && any && <span className="fl-deck-count">{building ? 1 : units.length}</span>}
            </button>
          ))}
          {pc > 1 && (
            <span className="fl-deck-pager" data-testid="deck-pager">
              <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(Math.max(0, page - 1))}>
                ‹
              </button>
              <span>
                {Math.min(page, pc - 1) + 1}/{pc}
              </span>
              <button type="button" aria-label="Next page" disabled={page >= pc - 1} onClick={() => setPage(Math.min(pc - 1, page + 1))}>
                ›
              </button>
            </span>
          )}
        </div>
        <div className="fl-deck-body" id="fl-deck-body" role="tabpanel" aria-labelledby={`fl-deck-tab-${active}`} data-tab={active}>
          <PagedBody paged={fit.level >= 3} pageKey={pageKey} onPages={n => n !== pages && setPages(n)} page={Math.min(page, pc - 1)}>
            {active === 'forces' ? (
              <ForcesPanel state={s} selected={selected} onSelect={p.onSelect} onCentre={p.onCentre} />
            ) : active === 'status' ? (
              <StatusPanel state={s} />
            ) : (
              <SelectionPanel state={s} selected={selected} dispatch={p.dispatch} touch={touch} onSelect={p.onSelect} part={part} />
            )}
          </PagedBody>
        </div>
      </section>
    </aside>
  );
}
