import { useMemo, useState } from 'react';
import { priceAt } from '../sim/pricing';
import { sourcesFor, GOOD_BY_ID, PORTS, REGION_NAMES, REGION_ORDER, distanceBetween } from '../sim/content';
import { FONT, HUD, UI, money } from '../theme';
import { Panel, tile, tileChosen } from './ui';
import { GoodIcon } from './Art';
import type { Contract, GoodId, PortId, Ship } from '../sim/types';

interface Props {
  contracts: Contract[];
  /** Distances are measured from this ship, when one is selected. */
  reference: Ship | null;
  /** Clicking a port here does the same thing as clicking it on the chart. */
  onPortClick: (portId: PortId) => void;
  targetPort: PortId | null;
}

type Mode = 'sells' | 'buys';

/**
 * What every port trades, on the board at all times — the printed table the 1988 board carried
 * around the edge of its map.
 *
 * This is reference, not decoration. Without it, working out where to load a cargo means clicking
 * ports one at a time and reading the Orders panel, which is exactly the kind of hunting a printed
 * board never made you do. Sells and buys are separate views rather than crammed together: at any
 * given moment a captain is asking one question or the other, never both.
 */
export default function PortLedger({ contracts, reference, onPortClick, targetPort }: Props) {
  const [mode, setMode] = useState<Mode>('sells');
  const [onlyWanted, setOnlyWanted] = useState(false);

  /** Goods a live commission wants loaded at, or landed at, each port. */
  const { hotSources, hotSinks } = useMemo(() => {
    const sources: Record<PortId, Set<GoodId>> = {};
    const sinks: Record<PortId, Set<GoodId>> = {};
    for (const c of contracts) {
      if (c.fills.length >= 2) continue;
      // Any port stocking the good is a place a live commission can be loaded, not one named port.
      for (const seller of sourcesFor(c.good, c.destination)) {
        (sources[seller] ??= new Set()).add(c.good);
      }
      (sinks[c.destination] ??= new Set()).add(c.good);
    }
    return { hotSources: sources, hotSinks: sinks };
  }, [contracts]);

  const from = reference?.location ?? reference?.voyage?.route[reference.voyage.route.length - 1] ?? null;

  const grouped = useMemo(() => {
    const hot = mode === 'sells' ? hotSources : hotSinks;
    return REGION_ORDER.map(region => ({
      region,
      ports: PORTS.filter(p => p.region === region).filter(
        p => !onlyWanted || (hot[p.id]?.size ?? 0) > 0,
      ),
    })).filter(g => g.ports.length > 0);
  }, [mode, onlyWanted, hotSources, hotSinks]);

  return (
    <Panel
      collapseId="port-ledger"
      title="What the ports trade"
    >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div style={switcher} role="group" aria-label="Show what ports sell or buy">
            {(['sells', 'buys'] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                style={{
                  ...switchButton,
                  ...(mode === m ? switchOn : {}),
                }}
              >
                {m === 'sells' ? 'Sells' : 'Buys'}
              </button>
            ))}
          </div>
          <label style={{ ...checkboxLabel }}>
            <input
              type="checkbox"
              checked={onlyWanted}
              onChange={e => setOnlyWanted(e.target.checked)}
              style={{ accentColor: UI.brass }}
            />
            on a commission
          </label>
        </div>
      <div style={grid}>
        {grouped.map(group => (
          <div key={group.region} style={{ display: 'contents' }}>
            <h3 style={regionHeading}>{REGION_NAMES[group.region] ?? group.region}</h3>
            {group.ports.map(port => {
              const goods = mode === 'sells' ? port.supplies : port.demands;
              const hot = (mode === 'sells' ? hotSources : hotSinks)[port.id];
              const away = from && from !== port.id ? distanceBetween(from, port.id) : null;
              const isTarget = port.id === targetPort;

              return (
                <button
                  key={port.id}
                  type="button"
                  id={`ledger-port-${port.id}`}
                  onClick={() => onPortClick(port.id)}
                  aria-pressed={isTarget}
                  style={{ ...portCell, ...(isTarget ? tileChosen : tile) }}
                >
                  <span style={portHead}>
                    <span style={{ fontFamily: FONT.display, fontSize: '0.88rem', fontWeight: 600, color: UI.text, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                      {port.name}
                      {port.home && <AnchorMark />}
                    </span>
                    {away !== null && Number.isFinite(away) && (
                      <span style={{ ...distance }}>{away} pts</span>
                    )}
                  </span>

                  {goods.length === 0 ? (
                    <span style={{ ...goodChip, color: UI.textFaint, borderColor: 'transparent' }}>
                      nothing
                    </span>
                  ) : (
                    <span style={chipRow}>
                      {goods.map(id => {
                        const good = GOOD_BY_ID[id];
                        const wanted = hot?.has(id);
                        return (
                          <span
                            key={id}
                            title={
                              wanted
                                ? `A commission wants ${good?.name} ${mode === 'sells' ? 'loaded' : 'landed'} here`
                                : mode === 'sells'
                                  ? `${good?.name}: ${port.name} asks ${money(
                                      priceAt(port.id, id),
                                    )} a lot, reckoned at ${money(good?.basePrice ?? 0)}`
                                  : `${good?.name}: reckoned at ${money(good?.basePrice ?? 0)} a lot`
                            }
                            style={{
                              ...goodChip,
                              color: UI.text,
                              background: wanted ? UI.tintBrass : 'transparent',
                              borderColor: wanted ? HUD.hudAccent : HUD.hairlineSoft,
                              fontWeight: wanted ? 700 : 500,
                            }}
                          >
                            <GoodIcon good={id} size={13} />
                            {good?.name ?? id}
                          </span>
                        );
                      })}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <p style={footnote}>
        {mode === 'sells'
          ? 'Where a cargo can be loaded. A chip ringed in brass means a face-up commission wants that good from this quay.'
          : 'Where a cargo can be landed or, failing a commission, dumped at half price.'}
        {from && ' Distances are from the selected ship.'}
      </p>
    </Panel>
  );
}

const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
  gap: '0.4rem',
  alignItems: 'start',
};

const regionHeading: React.CSSProperties = {
  gridColumn: '1 / -1',
  margin: '0.45rem 0 0',
  fontFamily: FONT.ui,
  fontSize: '0.62rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textFaint,
  borderBottom: `1px solid ${HUD.hairlineSoft}`,
  paddingBottom: '0.25rem',
};

const portCell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem',
  alignItems: 'flex-start',
  textAlign: 'left',
  padding: '0.45rem 0.55rem',
  cursor: 'pointer',
  font: 'inherit',
  color: 'inherit',
  width: '100%',
  minHeight: 40,
  boxSizing: 'border-box',
};

const portHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '0.4rem',
  width: '100%',
};

const distance: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.68rem',
  fontWeight: 500,
  color: UI.textFaint,
  fontVariantNumeric: 'tabular-nums lining-nums',
  whiteSpace: 'nowrap',
};

const chipRow: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.22rem',
};

const goodChip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.2rem',
  fontFamily: FONT.ui,
  fontSize: '0.66rem',
  borderWidth: 1,
  borderStyle: 'solid',
  borderRadius: 999,
  padding: '0.05rem 0.4rem 0.05rem 0.2rem',
  whiteSpace: 'nowrap',
};

/** A segmented control: two halves in one rounded well. */
const switcher: React.CSSProperties = {
  display: 'flex',
  padding: 2,
  gap: 2,
  background: HUD.hudSlot,
  border: `1px solid ${HUD.hairlineSoft}`,
  borderRadius: 10,
  boxShadow: `inset 0 1px 2px ${HUD.shadowContact}`,
};

const switchButton: React.CSSProperties = {
  appearance: 'none',
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: UI.textSoft,
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  fontWeight: 600,
  minHeight: 40,
  padding: '0 0.9rem',
  cursor: 'pointer',
};

const switchOn: React.CSSProperties = {
  background: HUD.cardRaised,
  color: UI.text,
  boxShadow: `0 1px 2px ${HUD.shadowContact}, inset 0 0 0 1px ${HUD.hairline}`,
};

const checkboxLabel: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.35rem',
  minHeight: 40,
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  color: UI.textSoft,
  cursor: 'pointer',
};

const footnote: React.CSSProperties = {
  margin: 0,
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  color: UI.textFaint,
  lineHeight: 1.4,
};

/** The home port's anchor, drawn (2.9: no text glyphs as icons): 24-unit grid, 1.6 stroke. */
function AnchorMark() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="home port" style={{ color: HUD.hudAccent, flex: '0 0 auto' }}>
      <circle cx={12} cy={5} r={2.2} />
      <path d="M12 7.2V21M7.5 11h9M4.5 14.5c.8 3.6 3.9 6.5 7.5 6.5s6.7-2.9 7.5-6.5" />
    </svg>
  );
}
