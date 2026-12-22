import { useEffect, useState } from 'react';
import {
  DECLARATION_TURNS,
  FITTING_PRICES,
  MAX_SHIPS,
  SHARE_MAJORITY,
  shareBuybackFor,
  sharePriceFor,
  SHARE_RAID_MULTIPLIER,
  SHIP_CLASSES,
  TOTAL_SHARES,
  VICTORY_CASH,
  canBuyOut,
  canHostileBid,
  hostileBidPrice,
  loanCeilingFor,
  loanRateLabel,
  LOAN_INTEREST_PER_ROUND,
  LOAN_STEP,
  wagesFor,
  COMPOSITION_ROUNDS,
} from '../sim/rules';
import { HOME_PORT, portName } from '../sim/content';
import { COMPANIES, STOCK_IDS, standing } from '../sim/stocks';
import { assetValue, processAction } from '../sim/actions';
import { compoundRefusal, compositionTerms } from '../sim/composition';
import { TIER_NAMES, WAREHOUSE_LOTS, establishmentAt, storedLots, upgradePrice, upgradeRefusal, upgradesOn, warehouseAt } from '../sim/upgrades';
import { goodName } from '../sim/content';
import { IconWarehouse, IconWharf } from './hud/HudIcons';
import { GoodIcon } from './hud/HudArt';
import { insurancePremium } from '../sim/hazards';
import { marqueRefusal, privateerOf, privateersOn } from '../sim/privateers';
import { MARQUE_FEE } from '../sim/rules';
import { FONT, UI, money } from '../theme';
import { Button, Label, MarkCheck, MarkTrend, Panel, bodySmall, dataText, tile } from './ui';
import { Counted } from './Motion';
import type { Captain, GameAction, GameState, Ship } from '../sim/types';
import type { ShipClassId } from '../sim/rules';

interface Props {
  state: GameState;
  captain: Captain;
  fleetSize: number;
  dispatch: (action: GameAction) => void;
  enabled: boolean;
  /** The captain's own ships, so fittings can be bought for whichever is in port. */
  ships: Ship[];
}

/**
 * Shares, ships and the claim to the company. Everything here is how a captain converts a good
 * trading season into an actual win, which is a separate skill from running cargo well.
 */
export default function CountingHouse({ state, captain, fleetSize, dispatch, enabled, ships }: Props) {
  const bankHasShares = state.sharesRemaining > 0;
  const sharePrice = bankHasShares
    ? sharePriceFor(state.sharesRemaining)
    : sharePriceFor(0) * SHARE_RAID_MULTIPLIER;
  // During the countdown anyone may buy off anyone — the source's sabotage window.
  const sabotage = state.declaration !== null;

  const buyoutTarget = state.captains
    .filter(c => c.id !== captain.id && c.shares > 0 && canBuyOut(captain.shares, c.shares, sabotage))
    .sort((a, b) =>
      sabotage
        ? b.shares - a.shares || state.captains.indexOf(a) - state.captains.indexOf(b)
        : a.shares - b.shares || state.captains.indexOf(a) - state.captains.indexOf(b),
    )[0];

  const canBuyShare = bankHasShares
    ? captain.cash >= sharePrice
    : Boolean(buyoutTarget) && captain.cash >= sharePrice;

  /**
   * Free play has no company to carry: no majority, no declaration, and the ten shares are not a win
   * condition. Offering the controls anyway was worse than useless — the buttons were live, the
   * declaration was silently refused by the reducer, and the panel's headline still told you to
   * collect six shares in a mode where that achieves nothing.
   */
  const freePlay = state.rules === 'voyage';
  const worth = assetValue(state, captain);
  const wagesOn = state.hazards?.wages ?? false;
  const loansOn = state.hazards?.loans ?? false;
  const arrears = captain.arrears ?? 0;
  const debt = captain.debt ?? 0;
  // A composition's mortgage with loans out of play: shown and repaid here, as a loan would be.
  const mortgaged = !loansOn && captain.compoundedRound !== undefined && debt > 0;
  const ceiling = loanCeilingFor(fleetSize, captain.shares);
  const ladenSlots = ships.reduce((n, sh) => n + sh.hold.length, 0);
  const classesOn = state.hazards?.shipClasses ?? false;
  const stocksOn = state.hazards?.stocks ?? false;

  const canDeclare = captain.shares >= SHARE_MAJORITY && !state.declaration;
  const buyback = shareBuybackFor(state.sharesRemaining);

  /**
   * The hostile bid, and who it is worth making against.
   *
   * Targets the biggest holder: taking one off the leader is a two-share swing, which is the whole
   * reason to pay this price. This is the panel that used to read "No share to be had" and stop —
   * stating the dead end without naming the way out of it.
   */
  const bidsEnabled = state.hazards?.hostileBids ?? false;
  const bidsMade = state.hostileBids ?? 0;
  const bidPrice = hostileBidPrice(bidsMade, captain.shares);
  const bidTarget = bidsEnabled
    ? [...state.captains]
        .filter(c => c.id !== captain.id && c.shares > 0)
        .sort((a, b) => b.shares - a.shares)[0]
    : undefined;
  const canBid =
    bidsEnabled &&
    Boolean(bidTarget) &&
    canHostileBid(captain.shares, captain.cash, bidTarget!.shares, bidsMade);

  /**
   * Why a button is shut, shown under it (the kit Button's disabledReason). Only while the panel is
   * live: before the roll every button here is shut for the same reason, which the turn bar gives.
   * An empty string keeps the button's wrapper in place, so the row does not jump.
   */
  const why = (reason: string | false | null | undefined) => (enabled && reason ? reason : '');
  const needs = (price: number) => captain.cash < price && `Needs ${money(price)}`;

  return (
    <Panel
      collapseId="counting-house"
      title="Counting house"
      summary={
        <>
          {freePlay ? `worth ${money(worth)}` : `${captain.shares}/${TOTAL_SHARES} shares`}, {money(captain.cash)}
          {loansOn || mortgaged ? `, ${money(debt)} debt` : ''}
        </>
      }
      aside={
        <Label>
          {freePlay ? (
            <>
              worth <Counted key={captain.id} value={worth} format={money} />
            </>
          ) : (
            <>
              <Counted key={captain.id} value={captain.shares} />/{TOTAL_SHARES} shares
            </>
          )}
        </Label>
      }
    >
      <p style={{ ...bodySmall, margin: 0 }}>
        {freePlay ? (
          <>
            No company to carry in free play: be worth the most when the season closes. Cash, cargo,
            hulls and holdings all count; debts come off.
          </>
        ) : (
          <>
            To carry the company you need {SHARE_MAJORITY} of the {TOTAL_SHARES} shares, then{' '}
            {money(VICTORY_CASH)} and a ship still afloat {DECLARATION_TURNS} turns later.
          </>
        )}
      </p>

      {/* The shipping exchange. Investments, never a second way to win — the ten shares above stay
          the only route to the company, so the endgame is untouched. */}
      {stocksOn && (
        <div style={ledger}>
          <span style={{ color: UI.textFaint, letterSpacing: '0.12em', fontSize: '0.62rem', fontWeight: 600, textTransform: 'uppercase' }}>
            THE SHIPPING EXCHANGE
          </span>
          {STOCK_IDS.map(id => {
            const co = COMPANIES[id];
            const price = state.stockPrices?.[id] ?? co.base;
            const held = captain.holdings?.[id] ?? 0;
            const trend = standing(price, co.base);
            return (
              // Wraps rather than overflowing: at the panel's narrowest the two buttons used to run
              // off its right edge and clip.
              <span key={id} style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span
                  style={{ flex: '1 1 8rem', minWidth: 0, color: UI.text }}
                  title={`${co.blurb} Opens at ${money(co.base)}; moves with cargo landed in its waters.`}
                >
                  {co.name}
                </span>
                <span
                  style={{
                    color: trend === 'high' ? UI.warn : trend === 'low' ? UI.verdigris : UI.textSoft,
                    minWidth: '3.2rem',
                  }}
                >
                  {money(price)}
                  {trend === 'high' ? <> <MarkTrend dir="up" size={10} title="above its base" /></> : trend === 'low' ? <> <MarkTrend dir="down" size={10} title="below its base" /></> : ''}
                </span>
                <span style={{ color: UI.textFaint, minWidth: '3.5rem' }}>
                  {held > 0 ? `${held} held` : 'none'}
                </span>
                <Button
                  disabled={!enabled || captain.cash < price}
                  disabledReason={why(needs(price))}
                  title={`Buy one at ${money(price)}. It is worth having when the price is under ${money(
                    co.base,
                  )} and the cards are about to send everyone that way.`}
                  onClick={() => dispatch({ type: 'BUY_STOCK', stock: id, lots: 1 })}
                >
                  Buy
                </Button>
                <Button
                  tone="quiet"
                  disabled={!enabled || held <= 0}
                  onClick={() => dispatch({ type: 'SELL_STOCK', stock: id, lots: held })}
                >
                  Sell{held > 1 ? ` all ${held}` : ''}
                </Button>
              </span>
            );
          })}
        </div>
      )}

      {/* The running costs, and what can be done about them. Shown above the share market because a
          captain in arrears has no business buying shares. */}
      {(wagesOn || loansOn) && (
        <div style={ledger}>
          {wagesOn && (
            <span>
              Wages next round{' '}
              <strong style={{ color: UI.text }}>{money(wagesFor(fleetSize, ladenSlots))}</strong>
              <span style={{ color: UI.textFaint }}>
                {' '}
                ({fleetSize} ship{fleetSize === 1 ? '' : 's'}, {ladenSlots} laden)
              </span>
            </span>
          )}
          {arrears > 0 && (
            <span style={{ color: UI.bad }}>
              <strong>{money(arrears)} in arrears</strong>, and it comes off the top next round
            </span>
          )}
          {loansOn && debt > 0 && (
            <span style={{ color: UI.warn }}>
              {money(debt)} owed, {money(Math.ceil(debt * LOAN_INTEREST_PER_ROUND))} interest a round
            </span>
          )}
          {mortgaged && (
            <span style={{ color: UI.warn }}>
              {money(debt)} mortgage owed on your hull since round {captain.compoundedRound}, no interest
            </span>
          )}
        </div>
      )}

      {/* With loans out of play, a composition's mortgage is the one debt there can be: repay it here
          (REPAY_LOAN accepts it for a captain who has compounded). */}
      {mortgaged && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <Button
            tone="quiet"
            disabled={!enabled || captain.cash <= 0}
            disabledReason={why(captain.cash <= 0 && 'No cash to repay with')}
            title="Pays down the mortgage on your hull from what you have in hand."
            onClick={() => dispatch({ type: 'REPAY_LOAN' })}
          >
            Repay {money(Math.min(debt, LOAN_STEP, captain.cash))}
          </Button>
        </div>
      )}


      {loansOn && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <Button
            disabled={!enabled || debt + LOAN_STEP > ceiling}
            disabledReason={why(
              debt + LOAN_STEP > ceiling && (ceiling === 0 ? 'Nothing to borrow against' : `At your ${money(ceiling)} ceiling`),
            )}
            title={
              ceiling === 0
                ? 'The bank lends against ships and shares, and you have nothing to pledge.'
                : `Draws ${money(LOAN_STEP)} now against your ships and shares. Interest of ` +
                  `${loanRateLabel()} a round accrues on the whole ` +
                  `balance, and the debt counts against you if a claim is settled on assets. ` +
                  `Your ceiling is ${money(ceiling)}.`
            }
            onClick={() => dispatch({ type: 'TAKE_LOAN' })}
          >
            Borrow {money(LOAN_STEP)}
          </Button>
          <Button
            tone="quiet"
            disabled={!enabled || debt <= 0 || captain.cash <= 0}
            disabledReason={why(debt <= 0 ? 'Nothing owed' : captain.cash <= 0 && 'No cash to repay with')}
            onClick={() => dispatch({ type: 'REPAY_LOAN' })}
          >
            Repay {money(Math.min(debt, LOAN_STEP, captain.cash))}
          </Button>
        </div>
      )}

      {/* The broke captain's exit (sim/composition.ts): offered whenever wages or loans are in play
          in the classic game; shut, with the move she still has, until nothing else can raise money. */}
      {(wagesOn || loansOn) && !freePlay && (
        <Compound state={state} captain={captain} dispatch={dispatch} enabled={enabled} ships={ships} />
      )}

      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
        {!freePlay && (
        <Button
          id="buy-share-button"
          disabled={!enabled || !canBuyShare}
          // "No share to be had" already says it on the button's face.
          disabledReason={why((bankHasShares || buyoutTarget) && needs(sharePrice))}
          onClick={() => dispatch({ type: 'BUY_SHARE' })}
        >
          {bankHasShares
            ? `Take up a share (${money(sharePrice)})`
            : buyoutTarget
              ? `Buy out ${buyoutTarget.name} (${money(sharePrice)})`
              : 'No share to be had'}
        </Button>
        )}

        {!freePlay && bidsEnabled && bidTarget && (
          <Button
            disabled={!enabled || !canBid}
            disabledReason={why(
              !canBid &&
                (captain.shares >= SHARE_MAJORITY
                  ? 'You hold a majority: declare instead'
                  : captain.cash < bidPrice
                    ? `Needs ${money(bidPrice)}`
                    : 'Not open to you now'),
            )}
            title={
              captain.shares >= SHARE_MAJORITY
                ? 'You already hold a majority: declare instead.'
                : captain.cash < bidPrice
                  ? `A bid costs ${money(bidPrice)} and you hold ${money(captain.cash)}.`
                  : `Takes one share off ${bidTarget.name} whatever your own holding. Dearer the ` +
                    `more you already hold, and every bid anyone makes doubles the price for ` +
                    `everyone after. Both compound, so your next would cost ${money(
                      hostileBidPrice(bidsMade + 1, captain.shares + 1),
                    )}.`
            }
            onClick={() => dispatch({ type: 'HOSTILE_BID', targetId: bidTarget.id })}
          >
            Bid for {bidTarget.name}'s share ({money(bidPrice)})
          </Button>
        )}

        {!freePlay && (
        <Button
          tone="quiet"
          disabled={!enabled || captain.shares === 0}
          disabledReason={why(captain.shares === 0 && 'You hold no shares')}
          title={`The bank pays half. Use it when you cannot afford a cargo.`}
          onClick={() => dispatch({ type: 'SELL_SHARE' })}
        >
          Surrender a share ({money(buyback)})
        </Button>
        )}

        {(classesOn ? (Object.keys(SHIP_CLASSES) as ShipClassId[]) : ['clipper' as ShipClassId]).map(
          id => {
            const hull = SHIP_CLASSES[id];
            return (
              <Button
                key={id}
                disabled={!enabled || fleetSize >= MAX_SHIPS || captain.cash < hull.price}
                disabledReason={why(fleetSize >= MAX_SHIPS ? `Fleet full at ${MAX_SHIPS} ships` : needs(hull.price))}
                title={
                  fleetSize >= MAX_SHIPS
                    ? `No captain may run more than ${MAX_SHIPS} ships`
                    : `${hull.blurb} ${hull.slots} slots, ${
                        hull.speed === 0
                          ? 'no speed penalty'
                          : `${hull.speed} to every roll`
                      }${hull.fittings?.guns ? ', built with guns' : ''}. She fits out at ${portName(
                        HOME_PORT,
                      )}.`
                }
                onClick={() => dispatch({ type: 'BUY_SHIP', shipClass: id })}
              >
                {classesOn ? hull.name : 'Buy a clipper'} ({money(hull.price)})
                {classesOn && (
                  <span style={{ color: UI.textFaint }}>
                    {' '}
                    {hull.slots} slots{hull.speed !== 0 ? `, ${hull.speed}` : ''}
                  </span>
                )}
              </Button>
            );
          },
        )}
      </div>

      {!freePlay && !bankHasShares && (
        <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
          The bank's ten are all out. A share now costs {SHARE_RAID_MULTIPLIER}×{' '}
          {sabotage
            ? 'and, while the countdown runs, you may buy one off anyone, including the leader.'
            : 'and can only be bought off a captain holding no more than you do.'}
          {bidsEnabled && !sabotage && (
            <>
              {' '}
              Falling behind is not the end of it: a <strong style={{ color: UI.text }}>bid</strong>{' '}
              takes a share off anyone at all, and costs least when you hold least.
            </>
          )}
        </p>
      )}

      {/* The standing position, so the route to a win is never something you have to work out. */}
      {!freePlay && bidsEnabled && !canDeclare && (
        <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
          You hold {captain.shares} of {TOTAL_SHARES}; {bidTarget?.name ?? 'no rival'} leads on{' '}
          {bidTarget?.shares ?? 0}. {bidsMade === 0 ? 'No bid' : `${bidsMade} bid${bidsMade === 1 ? '' : 's'}`}{' '}
          made so far, so the next costs {money(bidPrice)}.
        </p>
      )}

      {!freePlay && canDeclare && (
        <div style={{ borderTop: `1px solid var(--tr-hairline-soft)`, paddingTop: '0.55rem' }}>
          <Button tone="primary" disabled={!enabled} onClick={() => dispatch({ type: 'DECLARE' })}>
            Declare a majority
          </Button>
          <p style={{ ...bodySmall, fontSize: '0.75rem', margin: '0.4rem 0 0', color: UI.warn }}>
            {DECLARATION_TURNS} turns from the declaration the books close. You must still hold{' '}
            {SHARE_MAJORITY} shares, {money(VICTORY_CASH)} and a ship, or the claim lapses and
            trading goes on.
          </p>
        </div>
      )}

      <p style={{ ...dataText, fontSize: '0.7rem', margin: 0, color: UI.textFaint }}>
        Bank holds {state.sharesRemaining} · you hold {captain.shares} · {fleetSize}/{MAX_SHIPS} ships
      </p>

      {/* --- Establishments (port upgrades, 8.4) -------------------------------------------- */}
      {upgradesOn(state) && <Establishments state={state} captain={captain} dispatch={dispatch} enabled={enabled} />}

      {/* --- Fitting out ------------------------------------------------------------------ */}
      {(state.hazards?.weather || state.hazards?.piracy) && (
        <div style={{ borderTop: `1px solid var(--tr-hairline-soft)`, paddingTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <Label>Fitting out</Label>
          {ships.length === 0 ? (
            <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>No ships.</p>
          ) : (
            ships.map(ship => {
              // In the roads off a full quay (contested quays) she is at the port but cannot fit out.
              const docked = ship.location !== null && !ship.roads;
              // What the underwriters would be covering, and therefore what they would charge.
              const holdValue = ship.hold.reduce((n, lot) => n + lot.paid, 0);
              return (
                <div key={ship.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <span style={{ ...dataText, fontSize: '0.7rem', color: UI.textSoft }}>
                    {ship.name}
                    {ship.roads ? ', in the roads, waiting for a berth' : !docked && ', at sea'}
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {state.hazards?.weather && (
                      <Button
                        disabled={!enabled || !docked || Boolean(ship.fittings?.copper) || captain.cash < FITTING_PRICES.copper}
                        disabledReason={why(docked && !ship.fittings?.copper && needs(FITTING_PRICES.copper))}
                        title="Coppered hulls foul less: a point of speed always, and less ground lost to heavy weather."
                        onClick={() => dispatch({ type: 'BUY_FITTING', shipId: ship.id, fitting: 'copper' })}
                      >
                        {ship.fittings?.copper ? <><MarkCheck /> Coppered</> : `Copper (${money(FITTING_PRICES.copper)})`}
                      </Button>
                    )}
                    {state.hazards?.piracy && (
                      <>
                        <Button
                          disabled={!enabled || !docked || Boolean(ship.fittings?.guns) || captain.cash < FITTING_PRICES.guns}
                          disabledReason={why(docked && !ship.fittings?.guns && needs(FITTING_PRICES.guns))}
                          title="Guns halve the chance of being troubled, and talk most boarders down to a ransom."
                          onClick={() => dispatch({ type: 'BUY_FITTING', shipId: ship.id, fitting: 'guns' })}
                        >
                          {ship.fittings?.guns ? <><MarkCheck /> Armed</> : `Guns (${money(FITTING_PRICES.guns)})`}
                        </Button>
                        <Button
                          tone={ship.insured ? 'default' : 'quiet'}
                          disabled={!enabled}
                          title={
                            `A cargo policy: premium taken at each cast-off, scaled by what she is ` +
                            `carrying and how piratical the route. Covers goods taken and ransoms ` +
                            `paid, never lost time. An empty hull costs nothing and is covered for ` +
                            `nothing.` +
                            (ship.hold.length === 0
                              ? ' She is light, so no premium would fall due.'
                              : ` As laden, a calm passage would cost about ${money(
                                  insurancePremium(holdValue, 0),
                                )} and a piratical one about ${money(insurancePremium(holdValue, 1))}.`)
                          }
                          onClick={() =>
                            dispatch({ type: 'SET_INSURANCE', shipId: ship.id, insured: !ship.insured })
                          }
                        >
                          {ship.insured ? <><MarkCheck /> Insured</> : 'Insure her'}
                          {holdValue > 0 && (
                            <span style={{ color: UI.textFaint }}>
                              {' '}
                              ({money(insurancePremium(holdValue, 0))}–
                              {money(insurancePremium(holdValue, 1))} a passage)
                            </span>
                          )}
                        </Button>
                        {/* Escorts and privateers (8.3): the letter sits with the guns it needs. */}
                        {privateersOn(state) && (() => {
                          const refusal = marqueRefusal(state, ship.id);
                          const holder = privateerOf(state, captain.id);
                          return (
                            <Button
                              disabled={!enabled || refusal !== null}
                              disabledReason={ship.marque ? '' : why(refusal)}
                              title={
                                `A letter of marque lets an armed ship raise the flag on a rival's laden ship on her leg ` +
                                `and take her dearest lot. One letter a captain` +
                                (holder && holder.id !== ship.id ? `: taking it here moves it from ${holder.name}.` : '.')
                              }
                              onClick={() => dispatch({ type: 'TAKE_MARQUE', shipId: ship.id })}
                            >
                              {ship.marque ? <><MarkCheck /> Letter of marque</> : `Letter of marque (${money(MARQUE_FEE)})`}
                            </Button>
                          );
                        })()}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <p style={{ ...bodySmall, fontSize: '0.74rem', margin: 0, color: UI.textFaint }}>
            Fittings are permanent and fitted in port. A policy can be opened or closed at any time.
          </p>
        </div>
      )}
    </Panel>
  );
}

const ledger: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.2rem',
  padding: '0.55rem 0.7rem',
  ...tile,
  fontFamily: FONT.ui,
  fontSize: '0.76rem',
  fontVariantNumeric: 'tabular-nums lining-nums',
  color: UI.textSoft,
};

/**
 * Port upgrades (tea-race-element-design.md 8.4): each port where she keeps an agent, its tier, and the
 * next step up. Built from here because no ship need be at the port (an agent is the same: the sim
 * takes `UPGRADE_PORT` from anywhere). Each button is shut with the sim's own refusal, and opens only
 * when the reducer would take the action.
 */
function Establishments({
  state,
  captain,
  dispatch,
  enabled,
}: {
  state: GameState;
  captain: Captain;
  dispatch: (action: GameAction) => void;
  enabled: boolean;
}) {
  const ports = captain.agents ?? [];
  // The same button reads "Upgrade to wharf" the moment the warehouse is built, so a double click
  // would buy both. Each port's button rests for a moment after a press.
  const [resting, setResting] = useState<string | null>(null);
  useEffect(() => {
    if (!resting) return;
    const t = window.setTimeout(() => setResting(null), 900);
    return () => window.clearTimeout(t);
  }, [resting]);
  const ashore = storedLots(state, captain.id).length;
  return (
    <div className="tr-estab" style={{ borderTop: `1px solid var(--tr-hairline-soft)`, paddingTop: '0.55rem' }} aria-label="Establishments">
      <Label>Establishments</Label>
      {ports.length === 0 ? (
        <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>
          No agents yet. Set one up at a port (in her orders), then grow him a warehouse and a wharf here.
        </p>
      ) : (
        ports.map(port => {
          const tier = establishmentAt(state, captain.id, port);
          const price = upgradePrice(state, captain.id, port);
          const refusal = upgradeRefusal(state, captain.id, port);
          const action: GameAction = { type: 'UPGRADE_PORT', port };
          const ok = enabled && resting !== port && refusal === null && processAction(state, action) !== state;
          const lots = warehouseAt(state, captain.id, port);
          const next = tier === 1 ? 'warehouse' : 'wharf';
          return (
            <div key={port} className="tr-estab__row" data-estab={port}>
              <span className="tr-estab__port">
                <span className="tr-estab__name">{portName(port)}</span>
                <span className="tr-estab__tier">
                  <span className="tr-estab__pips" aria-hidden="true">
                    {[1, 2, 3].map(t => (
                      <span key={t} className="tr-estab__pip" data-on={tier >= t ? '' : undefined} />
                    ))}
                  </span>
                  {TIER_NAMES[tier]}
                  {tier >= 2 && (
                    <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center', textTransform: 'none', letterSpacing: 0, fontWeight: 600 }} title={lots.map(l => `${goodName(l.good)}, paid ${money(l.paid)}`).join('; ') || 'Empty'}>
                      {' · '}
                      {lots.map((l, i) => (
                        <GoodIcon key={i} good={l.good} size={14} />
                      ))}
                      {lots.length} of {WAREHOUSE_LOTS} lots
                    </span>
                  )}
                </span>
              </span>
              {tier === 3 ? (
                <span className="tr-estab__done">
                  <IconWharf size={16} /> Wharf built
                </span>
              ) : (
                <Button
                  id={`upgrade-port-${port}`}
                  disabled={!ok}
                  disabledReason={enabled && refusal ? refusal : ''}
                  title={
                    tier === 1
                      ? `Room ashore for ${WAREHOUSE_LOTS} lots at ${portName(port)}: put a lot from a hold there and take it aboard later, freshness and all.`
                      : `A berth of your own at ${portName(port)}, which no full quay or bid can take, and word of its commissions before they are posted.`
                  }
                  onClick={() => {
                    if (!ok) return;
                    setResting(port);
                    dispatch(action);
                  }}
                >
                  {tier === 1 ? <IconWarehouse size={16} /> : <IconWharf size={16} />} Upgrade to {next}
                  {price !== null ? ` (${money(price)})` : ''}
                </Button>
              )}
            </div>
          );
        })
      )}
      {ports.length > 0 && (
        <p style={{ ...bodySmall, fontSize: '0.74rem', margin: 0, color: UI.textFaint }}>
          Each upgrade costs more for every one you own.{ashore > 0 ? ` ${ashore} lot${ashore === 1 ? '' : 's'} ashore, counted in your worth.` : ''}
        </p>
      )}
    </div>
  );
}

/**
 * Compound with your creditors (session 25): the button, shut with the refusal as visible text, and
 * when open a second click that states the terms in plain words, as selling a hull does.
 */
function Compound({ state, captain, dispatch, enabled, ships }: { state: GameState; captain: Captain; dispatch: (action: GameAction) => void; enabled: boolean; ships: Ship[] }) {
  const [armed, setArmed] = useState(false);
  const refusal = compoundRefusal(state, captain.id);
  const terms = compositionTerms(state, captain.id);
  const action: GameAction = { type: 'COMPOUND' };
  const live = enabled && refusal === null && terms !== null && processAction(state, action) !== state;
  useEffect(() => {
    if (!live) setArmed(false);
  }, [live]);
  const ship = terms ? ships.find(sh => sh.id === terms.shipId) ?? state.ships.find(sh => sh.id === terms.shipId) : null;
  const owed = terms
    ? [
        terms.arrears > 0 ? `${money(terms.arrears)} to your crew` : '',
        terms.debt > 0 ? `${money(terms.debt)} to the bank` : '',
        terms.patron > 0 ? `${money(terms.patron)} to your patron` : '',
      ].filter(Boolean)
    : [];
  const detail =
    terms && ship
      ? `${money(terms.written)} owed${owed.length > 1 ? ` (${owed.join(', ')})` : owed.length ? ` ${owed[0].replace(/^£[\d,]+ /, '')}` : ''} is written off against ${ship.name}; the bank takes a mortgage on her for ${money(terms.mortgage)}, advanced to you. Your creditors will not compound again before round ${state.round + COMPOSITION_ROUNDS}.`
      : '';
  return (
    <div className="tr-compound" data-live={live ? '' : undefined}>
      {live && !armed && (
        <p className="tr-compound__prompt" role="note">
          Nothing else can raise a penny: your creditors will hear terms. You keep {ship?.name ?? 'your ship'} and trade on.
        </p>
      )}
      <span style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
        <Button
          id="compound-button"
          tone={armed ? 'danger' : 'quiet'}
          disabled={!live}
          disabledReason={enabled && refusal ? refusal : ''}
          title={live ? detail : refusal ?? undefined}
          onClick={() => {
            if (!live) return;
            if (armed) {
              setArmed(false);
              dispatch(action);
            } else setArmed(true);
          }}
        >
          {armed ? 'Yes, compound' : 'Compound with your creditors'}
        </Button>
        {armed && (
          <Button tone="quiet" onClick={() => setArmed(false)}>
            Not yet
          </Button>
        )}
      </span>
      {armed && <span className="tr-compound__terms">{detail}</span>}
    </div>
  );
}
