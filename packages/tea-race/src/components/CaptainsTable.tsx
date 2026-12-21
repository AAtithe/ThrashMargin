import { SHARE_MAJORITY, VICTORY_CASH } from '../sim/rules';
import { FONT, HUD, UI, money } from '../theme';
import { Label, Panel, captainInk } from './ui';
import { CaptainBanner, TeaChest } from './Art';
import { Counted } from './Motion';
import { careerOn, levelFor } from '../sim/career';
import { assetValue } from '../sim/actions';
import type { GameState } from '../sim/types';

/**
 * Everyone's position, always visible. This is a board game: cash, shares and fleet are public,
 * and hiding them would make the race unplayable rather than tense — which is also why hotseat
 * here needs nothing hidden per player, only a pause between turns.
 */
export default function CaptainsTable({ state }: { state: GameState }) {
  const active = state.captains[state.activeIndex];
  /**
   * Free play has no share race, so the column that matters is worth. Showing "0 shares" beside every
   * captain for a hundred rounds tells a player nothing about who is winning.
   */
  const freePlay = state.rules === 'voyage';
  const worthOf = (c: (typeof state.captains)[number]) => assetValue(state, c);
  const leader = freePlay
    ? Math.max(...state.captains.map(worthOf))
    : Math.max(...state.captains.map(c => c.shares));

  return (
    <Panel collapseId="captains-table" title="The table" aside={<Label>{`round ${state.round}`}</Label>}>
      <table style={table}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left' }}>Captain</th>
            <th style={th}>Cash</th>
            <th style={th}>{freePlay ? 'Worth' : 'Shares'}</th>
            <th style={th}>Ships</th>
            {careerOn(state) && <th style={th}>Lvl</th>}
          </tr>
        </thead>
        <tbody>
          {state.captains.map(captain => {
            const ships = state.ships.filter(s => s.ownerId === captain.id).length;
            const isActive = captain.id === active.id;
            const isDeclarer = state.declaration?.captainId === captain.id;
            return (
              <tr key={captain.id} style={isActive ? activeRow : undefined}>
                <td style={{ ...td, textAlign: 'left' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <CaptainBanner colour={captain.colour} size={16} />
                    <span style={{ ...nameStyle, color: captainInk(captain.colour), fontWeight: isActive ? 700 : 600 }}>
                      {/* "Capt." is every row's title; the table has room only for the name. */}
                      <span title={captain.name}>{captain.name.replace(/^Capt\. /, '')}</span>
                      {captain.kind === 'ai' ? '' : ' ·'}
                    </span>
                    {isDeclarer && <span style={{ color: UI.warn, fontSize: '0.7rem' }}>claimed</span>}
                    {(captain.teaRaceWins ?? 0) + (captain.teaRaceSeconds ?? 0) > 0 && (
                      <span
                        title={`Tea race: ${captain.teaRaceWins ?? 0} won, ${captain.teaRaceSeconds ?? 0} second`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.15rem', color: UI.brass, fontSize: '0.66rem' }}
                      >
                        <TeaChest size={11} />
                        {captain.teaRaceWins ?? 0}
                        {captain.teaRaceSeconds ? `/${captain.teaRaceSeconds}` : ''}
                      </span>
                    )}
                  </span>
                </td>
                <td
                  style={{
                    ...td,
                    color: captain.cash >= VICTORY_CASH ? UI.good : UI.textSoft,
                  }}
                >
                  <Counted value={captain.cash} format={money} />
                </td>
                <td
                  style={{
                    ...td,
                    color:
                      !freePlay && captain.shares >= SHARE_MAJORITY
                        ? UI.brass
                        : (freePlay ? worthOf(captain) : captain.shares) === leader && leader > 0
                          ? UI.text
                          : UI.textSoft,
                  }}
                >
                  {freePlay ? <Counted value={worthOf(captain)} format={money} /> : <Counted value={captain.shares} />}
                </td>
                <td style={{ ...td, color: UI.textSoft }}>{ships}</td>
                {careerOn(state) && (
                  <td style={{ ...td, color: UI.verdigris }} title={`${captain.xp ?? 0} experience; ${(captain.skills ?? []).length} skills`}>
                    {levelFor(captain.xp)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ fontFamily: FONT.ui, fontSize: '0.7rem', lineHeight: 1.4, color: UI.textFaint, margin: 0 }}>
        A dot after a name marks a human captain.{' '}
        {freePlay
          ? 'Worth counts cash, cargo, hulls and holdings, less anything owed.'
          : `Cash turns green past ${money(VICTORY_CASH)}.`}
        {state.hazards?.teaRace && !freePlay ? ' A tea chest counts tea races won, then seconds.' : ''}
      </p>
    </Panel>
  );
}

const table: React.CSSProperties = {
  width: '100%',
  borderCollapse: 'separate',
  borderSpacing: 0,
  fontFamily: FONT.ui,
  fontSize: '0.76rem',
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums lining-nums',
};

// Tight on purpose: the table lives in the narrow left column, and with the career column added
// five columns at the old padding ran past the panel's edge.
const th: React.CSSProperties = {
  textAlign: 'right',
  fontWeight: 600,
  fontSize: '0.6rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textFaint,
  padding: '0 0.12rem 0.35rem',
  borderBottom: `1px solid ${HUD.hairline}`,
};

const td: React.CSSProperties = {
  textAlign: 'right',
  padding: '0.32rem 0.12rem',
  borderBottom: `1px solid ${HUD.quietRule}`,
};

/** The captain whose turn it is: a raised parchment band. */
const activeRow: React.CSSProperties = { background: HUD.cardRaised };

const nameStyle: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.84rem',
};
