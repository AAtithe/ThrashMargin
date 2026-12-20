import { sourcesFor, GOOD_BY_ID, distanceBetween, portName } from '../sim/content';
import { CONTRACT_LIFE_ROUNDS } from '../sim/rules';
import { payoutFor } from '../sim/contracts';
import { FONT, UI, money } from '../theme';
import { Empty, Label, Panel, bodySmall, dataText, tile, tileChosen } from './ui';
import { GoodIcon } from './Art';
import type { Captain, Contract, Ship } from '../sim/types';

interface Props {
  contracts: Contract[];
  captains: Captain[];
  /** The ship whose position the "how far" figures are measured from, if one is selected. */
  reference: Ship | null;
  onFocus: (contract: Contract) => void;
  focusedId: string | null;
  /** The round now, and whether commissions expire at all, for the countdown on each card. */
  round: number;
  deadlines: boolean;
}

/**
 * The five face-up commissions. This is the screen's centre of gravity — it is what every captain
 * is racing over — so it shows the payout ladder explicitly rather than making anyone remember
 * that the multipliers are four and two.
 */
export default function ContractBoard({
  contracts,
  captains,
  reference,
  onFocus,
  focusedId,
  round,
  deadlines,
}: Props) {
  const nameOf = (id: string) => captains.find(c => c.id === id)?.name ?? 'someone';

  return (
    <Panel collapseId="commissions" title="Commissions" aside={<Label>{contracts.length} on the board</Label>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {contracts.map(contract => {
          const good = GOOD_BY_ID[contract.good];
          const next = payoutFor(contract);
          const focused = contract.id === focusedId;
          // Every port that stocks the good, nearest the destination first — the list a captain
          // actually reads when deciding where to load.
          const sellers = sourcesFor(contract.good, contract.destination);

          // Distance is measured from wherever the selected ship actually is: if she is empty the
          // run starts at whichever port selling this good is nearest her, if she is already loaded
          // with the right cargo it starts at the destination. Anything else would be answering a
          // question nobody asked.
          //
          // "Nearest seller" rather than a named source port, because the card names no source —
          // sourcing is the captain's decision, and this line is the number that decision needs.
          let reach: string | null = null;
          let nearestSeller: string | null = null;
          if (reference) {
            const at = reference.location ?? reference.voyage?.route[reference.voyage.route.length - 1];
            if (at) {
              const carryingIt = reference.hold.some(lot => lot.good === contract.good);
              nearestSeller = sourcesFor(contract.good, at)[0] ?? null;
              const target = carryingIt ? contract.destination : nearestSeller;
              const legs = target ? distanceBetween(at, target) : Infinity;
              if (Number.isFinite(legs)) {
                reach = carryingIt ? `${legs} pts to deliver` : `${legs} pts to the nearest seller`;
              }
            }
          }

          return (
            <button
              key={contract.id}
              type="button"
              id={`contract-card-${contract.id}`}
              onClick={() => onFocus(contract)}
              aria-pressed={focused}
              style={{ ...cardStyle, ...(focused ? tileChosen : tile) }}
            >
              <span style={iconWell}>
                <GoodIcon good={contract.good} size={24} />
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', minWidth: 0, flex: 1 }}>
                <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={goodName}>{good?.name ?? contract.good}</span>
                  <span style={{ ...dataText, color: UI.textSoft }}>
                    <strong style={{ color: UI.text, fontWeight: 650 }}>{money(contract.price)}</strong> a lot
                  </span>
                </span>

                <span style={{ ...bodySmall, color: UI.textSoft }}>
                  wanted at <strong style={{ color: UI.text }}>{portName(contract.destination)}</strong>
                  {contract.postedOn !== undefined && deadlines && (
                    <span
                      style={{
                        color:
                          CONTRACT_LIFE_ROUNDS - (round - contract.postedOn) <= 5
                            ? UI.warn
                            : UI.textFaint,
                      }}
                    >
                      {' '}
                      · withdrawn in {Math.max(0, CONTRACT_LIFE_ROUNDS - (round - contract.postedOn))}{' '}
                      rounds
                    </span>
                  )}
                </span>

                {/* Where it can be had. The card does not dictate a source, so the useful thing to
                    show is the choice: nearest first, with the selected ship's nearest picked out. */}
                <span style={{ ...bodySmall, color: UI.textFaint, fontSize: '0.72rem' }}>
                  load at{' '}
                  {sellers.length === 0
                    ? 'nowhere on this chart'
                    : sellers.map((portId, i) => (
                        <span key={portId}>
                          {i > 0 && ', '}
                          <span
                            style={
                              portId === nearestSeller
                                ? { color: UI.verdigris, fontWeight: 600 }
                                : undefined
                            }
                          >
                            {portName(portId)}
                          </span>
                        </span>
                      ))}
                </span>

                <span style={ladder}>
                  {([1, 2] as const).map(rank => {
                    const fill = contract.fills[rank - 1];
                    const multiplier = rank === 1 ? 4 : 2;
                    return (
                      <span
                        key={rank}
                        style={{
                          ...rung,
                          color: fill ? UI.textFaint : rank === 1 ? UI.brass : UI.verdigris,
                          textDecoration: fill ? 'line-through' : 'none',
                          background: fill ? 'transparent' : rank === 1 ? UI.tintBrass : UI.tintVerdigris,
                        }}
                      >
                        {rank === 1 ? '1st' : '2nd'} ×{multiplier} {money(contract.price * multiplier)}
                        {fill ? `, ${nameOf(fill.captainId)}` : ''}
                      </span>
                    );
                  })}
                </span>

                <span style={{ display: 'flex', gap: '0.7rem', flexWrap: 'wrap' }}>
                  <span style={{ ...dataText, color: next > 0 ? UI.good : UI.textFaint, fontSize: '0.72rem' }}>
                    {next > 0 ? `pays ${money(next)} next` : 'spent'}
                  </span>
                  {reach && (
                    <span style={{ ...dataText, color: UI.textFaint, fontSize: '0.72rem' }}>{reach}</span>
                  )}
                </span>
              </span>
            </button>
          );
        })}
        {contracts.length === 0 && <Empty>The exchange is empty.</Empty>}
      </div>
    </Panel>
  );
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  gap: '0.6rem',
  alignItems: 'stretch',
  textAlign: 'left',
  padding: '0.6rem 0.7rem',
  color: 'inherit',
  cursor: 'pointer',
  font: 'inherit',
  width: '100%',
  boxSizing: 'border-box',
};

/** The good's glyph in a small sunk well at the card's head. */
const iconWell: React.CSSProperties = {
  flex: '0 0 auto',
  alignSelf: 'flex-start',
  display: 'grid',
  placeItems: 'center',
  width: 34,
  height: 34,
  borderRadius: 9,
  background: 'var(--tr-hud-slot)',
  boxShadow: 'inset 0 1px 3px var(--tr-shadow-contact)',
};

const goodName: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '1rem',
  fontWeight: 600,
  color: UI.text,
};

const ladder: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.25rem',
  fontFamily: FONT.ui,
  fontSize: '0.72rem',
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums lining-nums',
};

/** One rung of the payout ladder, a small rounded plate. */
const rung: React.CSSProperties = {
  whiteSpace: 'nowrap',
  fontWeight: 600,
  border: `1px solid ${UI.rule}`,
  borderRadius: 999,
  padding: '0.08rem 0.5rem',
};
