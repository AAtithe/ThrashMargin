import { advanceWeek as advanceWeekCounter } from './clock';
import { HOME_CITY, ROUTES, findCity, findRoute, findRouteById, otherEndOfRoute } from './content';
import { assignCharacter, resolveWeeklyUpkeep, tradeBonus } from './characters';
import { resolveWeeklyCondotta } from './condotta';
import { discountObligation, resolveMaturingObligations, takeDeposit, writeBill, writeLoan } from './credit';
import { driftExchangeRates } from './currency';
import {
  disbandConvoy,
  escortedVesselIds,
  formConvoy,
  hireEscort,
  inConvoy,
  resolveWeeklyConvoy,
} from './convoy';
import { useDivining } from './divining';
import { readParentage, resolveUnmasking } from './dossier';
import { establishEstate, harvestEstate, resolveWeeklyEstate, shipEstateGoods } from './estates';
import { checkTriggers, resolveEvent, withFlagsSet } from './events';
import { resolveWeeklyExpedition } from './expedition';
import {
  applyHouseTradeFootprint,
  corruptNews,
  driftHouseRelations,
  placeAgent,
  resolveHouseSabotage,
  resolveWeeklyAgentEvidence,
  resolveWeeklyAgentIntelligence,
} from './houses';
import { canInsureAt, clearArrivedInsurance, quoteInsurance, resolveVoyageRisk } from './insurance';
import { addGrade, gradeBuyMultiplier, gradeHeld, gradeSellMultiplier, reconcileVesselCargoGrades, removeGrade } from './grades';
import { adjustScarcity, applyBackgroundFlows, cargoTotal, deriveMarketCauses, driftScarcity, priceAt, sellProceeds } from './market';
import { cityBarred, resolveWeeklyMarketEvents, tradeBlockedAt } from './marketEvents';
import { canInvestFurther, courierInvestmentCost, generateNews, resolveArrivals } from './news';
import { checkFreeplayWin, resolveFreeplayWeek, resolveWeeklyRivalPlants } from './freeplay';
import { buyVessel, resolveWeeklyFleet, sellVessel, vesselSpeed } from './shipyard';
import {
  expandWarehouse,
  leaseWarehouse,
  resolveWeeklyWarehouses,
  storeGood,
  withdrawGood,
} from './warehouse';
import { resolveSecretExpiry, useSecret } from './secrets';
import type { GameState, GameAction, GradeId, HotseatDecision, PriceCauseNote, Vessel } from './types';
import { openStream, seedFromString, type Rand } from './rng';
import { Refusal } from './refusal';

function tickVessel(v: Vessel): Vessel {
  if (!v.destination || v.weeksRemaining <= 0) return v;
  const weeksRemaining = v.weeksRemaining - 1;
  if (weeksRemaining <= 0) {
    return { ...v, location: v.destination, destination: null, routeId: null, weeksRemaining: 0 };
  }
  return { ...v, weeksRemaining };
}

function dispatchVessel(
  state: GameState,
  vesselId: string,
  destinationId: string,
  insure?: boolean,
  plannedRoute?: string[],
): GameState {
  const vessel = state.vessels.find(v => v.id === vesselId);
  if (!vessel) throw new Refusal(`No such vessel: ${vesselId}`);
  if (vessel.destination) throw new Refusal(`${vessel.name} is already under way`);
  // A mothballed hull stays put until the house can pay for her again (Phase 30). This is the half
  // of laying up that makes it a real cost — without it, being unable to pay upkeep was a saving.
  if (vessel.laidUp) {
    throw new Refusal(`${vessel.name} is laid up for want of upkeep and cannot sail`);
  }

  // Exile (Chapter 7): Flanders is closed to the house until the ban lifts. Checked here rather
  // than in the UI alone so it holds for a queued journey's own auto-continued legs too.
  if (cityBarred(state.flags, destinationId)) {
    throw new Refusal(`${findCity(destinationId)?.name ?? destinationId} is closed to the house while the ban stands`);
  }

  const landOnly = vessel.kind === 'courier';
  const route = findRoute(vessel.location, destinationId);
  if (!route) throw new Refusal(`No route from ${vessel.location} to ${destinationId}`);
  if (landOnly && route.type !== 'land') {
    throw new Refusal(`${vessel.name} cannot travel by sea`);
  }

  let cash = state.cash;
  let insurance = state.insurance ?? [];
  if (insure) {
    if (!canInsureAt(vessel.location)) {
      throw new Refusal('Insurance is only underwritten at Bruges, Venice, or Genoa');
    }
    const quote = quoteInsurance(state, vessel, route, destinationId);
    if (quote.coverage <= 0) throw new Refusal(`${vessel.name} is carrying no cargo to insure`);
    if (quote.premium > cash) {
      throw new Refusal(`Not enough cash for the premium (need ${quote.premium}, have ${Math.round(cash)})`);
    }
    cash -= quote.premium;
    insurance = [
      ...insurance.filter(i => i.vesselId !== vesselId),
      { vesselId, routeId: route.id, coverage: quote.coverage, premiumPaid: quote.premium },
    ];
  }

  // A convoy (Chapter 6) sails as one: dispatching any member sends every other member that is in
  // the same port and free to go, on the same route, with the same queued plan — otherwise an
  // auto-continued journey would split the convoy at the first intermediate stop, which is exactly
  // the failure mode `Vessel.plannedRoute` was introduced to prevent for a single hull.
  // The insurance policy above stays on the explicitly dispatched vessel only: `quoteInsurance`
  // prices one hull's cargo, and silently charging a premium per member would spend the player's
  // cash on a decision they didn't make.
  const sailingWith = new Set<string>([vesselId]);
  if (inConvoy(state.convoy, vesselId)) {
    for (const member of state.vessels) {
      if (!state.convoy!.vesselIds.includes(member.id)) continue;
      if (member.destination) continue;
      if (member.location !== vessel.location) continue;
      if (member.kind === 'courier' && route.type !== 'land') continue;
      sailingWith.add(member.id);
    }
  }

  // Vessel class changes the passage time (Phase 28): a galley is quick, a carrack slow, and an
  // untyped hull sails at exactly the speed it always did. A convoy moves at its **slowest**
  // member's pace — the whole point of sailing together is arriving together, and letting members
  // arrive on different weeks would silently undo `Convoy`'s own reason to exist.
  const convoySpeed = Math.max(
    ...state.vessels.filter(v => sailingWith.has(v.id)).map(vesselSpeed),
  );
  const weeksRemaining = Math.max(1, Math.ceil(route.distanceWeeks * convoySpeed));

  return {
    ...state,
    cash,
    insurance,
    vessels: state.vessels.map(v =>
      sailingWith.has(v.id)
        ? {
            ...v,
            destination: destinationId,
            routeId: route.id,
            weeksRemaining,
            // Always set explicitly (undefined if not passed) — a manual redispatch away from a
            // queued journey correctly drops the stale plan rather than leaving a "Continue to X?"
            // prompt pointing at a city the vessel is no longer chained toward.
            plannedRoute,
          }
        : v,
    ),
  };
}

/** Dispatches the next leg of a journey queued via "Queue journey" (Phase 15) — resolves the
 * queued route id to a real destination from the vessel's *current* location (not assumed from
 * when the plan was made) and dispatches through the exact same `dispatchVessel` every other
 * voyage uses, so this leg is insured, risked, and expedition-tracked identically to a manually
 * chosen one. */
function continuePlannedRoute(state: GameState, vesselId: string, insure?: boolean): GameState {
  const vessel = state.vessels.find(v => v.id === vesselId);
  if (!vessel) throw new Refusal(`No such vessel: ${vesselId}`);
  if (!vessel.plannedRoute || vessel.plannedRoute.length === 0) {
    throw new Refusal(`${vessel.name} has no planned route to continue`);
  }
  const [nextRouteId, ...remaining] = vessel.plannedRoute;
  const route = findRouteById(nextRouteId);
  if (!route) throw new Refusal(`Unknown route: ${nextRouteId}`);
  const destinationId = otherEndOfRoute(route, vessel.location);
  return dispatchVessel(state, vesselId, destinationId, insure, remaining);
}

/** Drops a queued journey without moving the vessel — it stays a normal docked, tradeable,
 * freely-redirectable vessel exactly as if it had never been queued. */
function cancelPlannedRoute(state: GameState, vesselId: string): GameState {
  return {
    ...state,
    vessels: state.vessels.map(v => (v.id === vesselId ? { ...v, plannedRoute: undefined } : v)),
  };
}

/**
 * Auto-continues any vessel that's sitting docked with a queued plan still remaining (Phase 17
 * follow-up: "it still only takes you one port at a time" — the owner wanted the queued journey
 * to keep sailing on its own rather than needing a manual "Continue?" click at every intermediate
 * stop). Deliberately uninsured — insuring is a paid, opt-in choice (`quoteInsurance`), and
 * auto-applying it would silently charge the player a premium they never explicitly asked for on
 * this leg; a player who wants a leg insured can still cancel the plan and redispatch manually.
 *
 * Called at the very top of `advanceWeek`, *before* this week's own `tickVessel`/`checkTriggers`
 * run — critically, this means a vessel that arrives at an intermediate city *this* week is never
 * auto-continued in that same tick. It's still sitting there (destination non-null) when this
 * function runs, since it only acts on vessels already docked *before* this week's movement — so
 * arrival events (e.g. "Landfall at Madeira") always get a full turn to queue and be resolved
 * first. The vessel only actually auto-continues on the *next* `ADVANCE_WEEK` after it arrives,
 * exactly mirroring how a manual "Continue" click already worked (dispatch is a free action; only
 * the following `ADVANCE_WEEK` ticks travel time). The player can still interrupt at any
 * intermediate stop with `CANCEL_PLANNED_ROUTE` any time before that next `ADVANCE_WEEK`.
 */
function autoContinuePlannedRoutes(state: GameState): GameState {
  let next = state;
  for (const vessel of state.vessels) {
    // Re-read from `next`, not the loop's own snapshot: a convoy member's continuation fans out to
    // every other member (see `dispatchVessel`), so by the time the loop reaches member two it is
    // already under way — and `continuePlannedRoute` would throw "already under way" and take the
    // whole week's tick down with it.
    const current = next.vessels.find(v => v.id === vessel.id);
    if (!current || current.destination) continue;
    if (current.plannedRoute && current.plannedRoute.length > 0) {
      next = continuePlannedRoute(next, current.id);
    }
  }
  return next;
}

/** Records that the player has seen the "Chapter N complete" acknowledgment card (Phase 15) — a
 * monotonic high-water mark, never lowered, so re-showing an already-seen card is impossible even
 * if this were somehow dispatched twice for the same transition. */
function acknowledgeChapter(state: GameState, chapterNumber: number): GameState {
  return { ...state, lastAcknowledgedChapter: Math.max(state.lastAcknowledgedChapter ?? 0, chapterNumber) };
}

function buyGood(
  state: GameState,
  vesselId: string,
  goodId: string,
  quantity: number,
  grade: GradeId = 'common',
): GameState {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Refusal('Quantity must be a positive whole number');

  const vessel = state.vessels.find(v => v.id === vesselId);
  if (!vessel) throw new Refusal(`No such vessel: ${vesselId}`);
  if (vessel.destination) throw new Refusal(`${vessel.name} is under way and cannot trade`);
  if (vessel.capacity <= 0) throw new Refusal(`${vessel.name} has no cargo hold`);

  const city = findCity(vessel.location);
  const blocked = tradeBlockedAt(state.marketEvents, vessel.location, goodId);
  if (blocked) throw new Refusal(`That trade is closed at ${city?.name ?? vessel.location}: ${blocked.headline}`);
  const price = priceAt(state.scarcity, vessel.location, goodId, state.marketEvents);
  if (price === null) throw new Refusal(`${city?.name ?? vessel.location} has no market for that good`);

  const spaceLeft = vessel.capacity - cargoTotal(vessel.cargo);
  if (quantity > spaceLeft) throw new Refusal(`Only ${spaceLeft} unit${spaceLeft === 1 ? '' : 's'} of cargo space left`);

  // Quality grades (pilot: cloth/silk, `sim/grades.ts`) charge a flat premium on top of the same
  // market price every other buyer pays — a real cost, not a discount, so grade is never "free."
  const cost = price * quantity * gradeBuyMultiplier(grade) * (1 - tradeBonus(state.characters, vesselId));
  if (cost > state.cash) throw new Refusal(`Not enough cash (need ${Math.round(cost)}, have ${Math.round(state.cash)})`);

  // Deliberately does NOT call adjustScarcity: an earlier version raised the local price on every
  // purchase, priced at a single pre-trade snapshot for the whole quantity — buying up a port's
  // stock (or as much as capacity allowed) inflated the price *after* the fact, and immediately
  // selling the same goods back cashed in that self-inflicted spike for a real, repeatable,
  // zero-risk profit. The player's own buying no longer moves the price at all; only selling
  // does (below), which still creates the intended "dump crashes the local price, recovers over
  // about a month" dynamic without a same-city round-trip to exploit. Genuine cross-city arbitrage
  // (buy cheap here, sail elsewhere, sell for more) is untouched — that price gap comes from each
  // city's own base price plus background flows/AI house trade, not the player's own purchase.
  return {
    ...state,
    cash: state.cash - cost,
    vessels: state.vessels.map(v =>
      v.id === vesselId
        ? {
            ...v,
            cargo: { ...v.cargo, [goodId]: (v.cargo[goodId] ?? 0) + quantity },
            cargoGrades: addGrade(v.cargoGrades, goodId, grade, quantity),
          }
        : v,
    ),
  };
}

function sellGood(
  state: GameState,
  vesselId: string,
  goodId: string,
  quantity: number,
  grade: GradeId = 'common',
): GameState {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Refusal('Quantity must be a positive whole number');

  const vessel = state.vessels.find(v => v.id === vesselId);
  if (!vessel) throw new Refusal(`No such vessel: ${vesselId}`);
  if (vessel.destination) throw new Refusal(`${vessel.name} is under way and cannot trade`);

  const held = gradeHeld(vessel.cargo, vessel.cargoGrades, goodId, grade);
  if (quantity > held) throw new Refusal(`${vessel.name} is not carrying that much of that grade`);

  const city = findCity(vessel.location);
  const blockedSale = tradeBlockedAt(state.marketEvents, vessel.location, goodId);
  if (blockedSale) throw new Refusal(`That trade is closed at ${city?.name ?? vessel.location}: ${blockedSale.headline}`);

  // The market impact is applied *across* the quantity rather than after it (Phase 26): each unit
  // sells at the price standing when it goes out and pushes the next one down. Before this, the
  // whole lot was priced at one pre-trade snapshot, which made dumping a full hold free and made
  // splitting a sale in two a penalty — see `sellProceeds` for the full account, and for why the
  // warehousing feature was worthless without this fix.
  const sale = sellProceeds(state.scarcity, vessel.location, goodId, quantity, state.marketEvents);
  if (sale === null) throw new Refusal(`${city?.name ?? vessel.location} has no market for that good`);

  const qualityMarket = city?.market?.[goodId]?.qualityMarket ?? false;
  const revenue = sale.revenue * gradeSellMultiplier(grade, qualityMarket) * (1 + tradeBonus(state.characters, vesselId));

  return {
    ...state,
    cash: state.cash + revenue,
    scarcity: sale.scarcity,
    vessels: state.vessels.map(v =>
      v.id === vesselId
        ? {
            ...v,
            cargo: { ...v.cargo, [goodId]: (v.cargo[goodId] ?? 0) - quantity },
            cargoGrades: removeGrade(v.cargoGrades, goodId, grade, quantity),
          }
        : v,
    ),
  };
}

function advanceWeek(rawState: GameState, rand: Rand, hotseatDecision?: HotseatDecision): GameState {
  const state = autoContinuePlannedRoutes(rawState);
  const week = advanceWeekCounter(state.week);
  const exchangeRates = driftExchangeRates(state.exchangeRates, rand);
  const maturity = resolveMaturingObligations(state, week, exchangeRates, rand);
  // Chapter 0: an apprentice doesn't owe the household's wages — that's Marian's problem until
  // Claes is formally made her factor. Wages and loyalty drift are suspended until then.
  const upkeep = state.flags.chapter0_complete
    ? resolveWeeklyUpkeep({ ...state, cash: maturity.cash })
    : { cash: maturity.cash, characters: state.characters };
  const condottaResolution = resolveWeeklyCondotta({ ...state, cash: upkeep.cash });
  // A hired escort draws its weekly pay here, alongside the household's own wages and the condotta's
  // retainer — and lapses if it can't be met, rather than accruing a debt the ladder never sees.
  const convoyResolution = resolveWeeklyConvoy({ ...state, cash: condottaResolution.cash });
  // Warehouse rent (Phase 26) is drawn here, in the same run of weekly commitments as the
  // household's wages, the condotta's retainer and the escort's pay — storage is an ongoing cost or
  // it is not a decision. Unpaid rent lapses the lease rather than accruing hidden arrears; see
  // `resolveWeeklyWarehouses` for why, and for why the fullest shed is paid first.
  // `week` (the new one), not `state.week`: a lapse is reported by the same "did this happen this
  // week" test every other `last*Event` uses, and stamping the old week would make it invisible.
  // Prices for the distress sale are deliberately last week's — the landlord's agent sold when the
  // rent came due, before this week's drift and demand shifts resolve further down.
  // Per-vessel upkeep (Phase 28), drawn in the same run of weekly commitments as the wages, the
  // retainer, the escort and the warehouse rent. A hull that cannot be paid for is laid up rather
  // than repossessed — see `resolveWeeklyFleet` for why losing the hull would be the wrong
  // consequence, and why it is only ever one hull a week.
  const fleetResolution = resolveWeeklyFleet({ ...state, cash: convoyResolution.cash }, week);
  const warehouseResolution = resolveWeeklyWarehouses({ ...state, cash: fleetResolution.cash, week });
  // A hotseat house's own weekly decision (Phase 14) replaces that one house's dice at each of the
  // three points below — every other house still rolls, exactly as before.
  const hotseatHouseId = state.hotseatHouseId ?? null;
  const manualTrade =
    hotseatHouseId && hotseatDecision
      ? { houseId: hotseatHouseId, goodId: hotseatDecision.tradeGoodId, direction: hotseatDecision.tradeDirection }
      : undefined;
  const manualPlant =
    hotseatHouseId && hotseatDecision
      ? { houseId: hotseatHouseId, targetCityId: hotseatDecision.plantTargetCityId }
      : undefined;
  const manualSabotage =
    hotseatHouseId && hotseatDecision
      ? { houseId: hotseatHouseId, attempt: hotseatDecision.attemptSabotage }
      : undefined;
  // Named intermediates (Phase 16), not a single chained expression — deriveMarketCauses (below)
  // needs to compare each stage against the last to explain which force actually moved a price.
  const afterBackgroundFlows = applyBackgroundFlows(maturity.scarcity, rand);
  const afterDrift = driftScarcity(afterBackgroundFlows);
  const houseFootprint = applyHouseTradeFootprint(afterDrift, rand, manualTrade);
  // Free-play rivals trade last in the scarcity chain (Phase 27), so they act on the market the
  // background flows, drift and house footprints have already produced — the same market the player
  // will read this week. Their trades are threaded through each rival in turn inside
  // `resolveFreeplayWeek`, and returns the input untouched in a campaign, where there are none.
  // An agent inside a rival feeds it a lie *before* it trades this week (Phase 29), so the rival
  // acts on the corrupted books rather than being handed them after the fact — which would make the
  // whole feature a week late and invisible.
  const rivalPlants = resolveWeeklyRivalPlants(state, week, rand);
  const freeplayResolution = resolveFreeplayWeek(
    { ...state, scarcity: houseFootprint.scarcity, aiTraders: rivalPlants.aiTraders },
    week,
  );
  const scarcity = freeplayResolution.scarcity;
  // Market events resolve before news is generated, so this week's reports quote the prices the
  // demand layer has actually produced rather than last week's.
  const marketEventResolution = resolveWeeklyMarketEvents(state.marketEvents, week, rand);
  const houseRelations = driftHouseRelations(state.houseRelations, state.flags);
  const secretsAfterExpiry = resolveSecretExpiry(state.secrets, week);
  const secrets = resolveWeeklyAgentIntelligence(state.agents, secretsAfterExpiry, week, rand);
  const evidence = resolveWeeklyAgentEvidence(state.agents, state.evidence ?? [], week, rand);
  // `fleetResolution.vessels` rather than `maturity.vessels`: a hull laid up this week has had its
  // class cleared, and every later stage must see that rather than a stale copy.
  const laidUpApplied = maturity.vessels.map(v => {
    const after = fleetResolution.vessels.find(f => f.id === v.id);
    if (!after) return v;
    // `laidUp` as well as `typeId`: the flag is now what lay-up actually changes, and threading only
    // the class would have left every later stage this week seeing a hull still in service.
    return after.typeId !== v.typeId || !!after.laidUp !== !!v.laidUp
      ? { ...v, typeId: after.typeId, laidUp: after.laidUp }
      : v;
  });
  const risk = resolveVoyageRisk(
    laidUpApplied,
    state.insurance ?? [],
    ROUTES,
    week,
    rand,
    escortedVesselIds(convoyResolution.convoy),
  );
  const tickedVessels = risk.vessels.map(tickVessel);
  const insurance = clearArrivedInsurance(risk.insurance, tickedVessels);
  const sabotage = resolveHouseSabotage(tickedVessels, week, rand, manualSabotage);
  const estate = resolveWeeklyEstate(state.estate);
  const expeditionResolution = resolveWeeklyExpedition(
    { ...state, cash: warehouseResolution.cash + risk.cashDelta, vessels: sabotage.vessels, characters: upkeep.characters },
    week,
    rand,
  );

  const scarcityCauses = deriveMarketCauses(
    maturity.scarcity, afterBackgroundFlows, afterDrift, scarcity, houseFootprint.trades,
    freeplayResolution.notes,
  );
  // Demand shifts are the one price move `deriveMarketCauses` structurally cannot see (it compares
  // scarcity stages, and demand is not scarcity), so they are merged in here rather than derived.
  const marketCauses: Record<string, PriceCauseNote[]> = { ...scarcityCauses };
  for (const [cityId, notes] of Object.entries(marketEventResolution.causes)) {
    marketCauses[cityId] = [...(marketCauses[cityId] ?? []), ...notes];
  }
  const rawNews = generateNews(
    scarcity,
    week,
    state.courierInvestment,
    upkeep.characters,
    marketCauses,
    marketEventResolution.events,
  );
  const newNews = corruptNews(rawNews, state.agents, HOME_CITY, rand, manualPlant);
  const { arrived, stillPending } = resolveArrivals([...state.pendingNews, ...newNews], week);
  const knownPrices = { ...state.knownPrices };
  for (const item of arrived) knownPrices[item.cityId] = item;

  // Every engine-side flag this week sets, collected before being applied, so all of them get a
  // `flagWeeks` timestamp from the one place that knows how to record one (see `withFlagsSet`) —
  // relative `weeksAfterFlag` deadlines are only as trustworthy as the dating behind them.
  const engineFlags: string[] = [];
  if (condottaResolution.condottaJustCompleted) engineFlags.push('condotta_naples_complete');
  if (sabotage.sabotaged) engineFlags.push('doria_sabotage_occurred');
  if (expeditionResolution.crisisReached) engineFlags.push('expedition_crisis');
  // A masked house is unmasked the moment the dossier is complete, whichever route completed it
  // (a placed agent's lead this very week, or a chapter event's earlier grant) — read against the
  // post-agent `evidence` above, not `state.evidence`, or an agent's final lead would sit unread
  // for a week.
  engineFlags.push(...resolveUnmasking({ ...state, evidence }));
  // The parentage reading is re-derived every week and its flag re-set, so Chapter 8's own content
  // can branch on it without the resolution needing to be hard-coded anywhere. Setting it early and
  // often is harmless — flags are permanent, and a dossier only ever grows, so the highest band the
  // player has ever reached is the one that stays set.
  engineFlags.push(readParentage({ ...state, evidence }).flag);
  const { flags, flagWeeks } = withFlagsSet(state.flags, state.flagWeeks, week, engineFlags);

  // Storm/piracy loss, sabotage, and forced liquidation (maturity.vessels, above) each just remove
  // `n` units of some good with no idea grades (`sim/grades.ts`) exist — this is the one place all
  // three have already run, so it's the one place a pilot good's cargoGrades needs clamping back
  // down to what `cargo` actually still holds, rather than patching all three files individually.
  const vessels = sabotage.vessels.map(reconcileVesselCargoGrades);

  // Free play has no scripted layer at all (Phase 27), so the trigger check is skipped rather than
  // suppressed. This is load-bearing and was nearly missed: a free-play game is created with
  // `chapter0_complete` set — that flag is what unlocks wages, warehousing and the other standing
  // systems — and Chapter 1's opening event triggers on exactly that flag. Without this branch the
  // sandbox would open with Marian handing Claes a dyeworks contract.
  const resolved: GameState = {
    ...state,
    week,
    cash: expeditionResolution.cash,
    conscience: expeditionResolution.conscience,
    vessels,
    obligations: maturity.obligations,
    insolvent: state.insolvent || maturity.insolvent,
    characters: upkeep.characters,
    condotta: condottaResolution.condotta,
    flags,
    flagWeeks,
    exchangeRates,
    scarcity,
    houseRelations,
    secrets,
    evidence,
    pendingNews: stillPending,
    knownPrices,
    lastMarketCauses: marketCauses,
    estate,
    marketEvents: marketEventResolution.events,
    convoy: convoyResolution.convoy,
    escortLapsed: convoyResolution.escortLapsed,
    warehouses: warehouseResolution.warehouses,
    lastWarehouseLapses: warehouseResolution.lapses,
    vesselLaidUp: fleetResolution.laidUp,
    aiTraders: freeplayResolution.aiTraders,
    lastAiNotes: freeplayResolution.notes,
    lastRivalPlant: rivalPlants.plant ?? state.lastRivalPlant ?? null,
    insurance,
    lastVoyageEvent: risk.event ?? state.lastVoyageEvent,
    lastSabotageEvent: sabotage.event ?? state.lastSabotageEvent ?? null,
    expedition: expeditionResolution.expedition,
    lastExpeditionEvent: expeditionResolution.event ?? state.lastExpeditionEvent ?? null,
  };
  if (resolved.mode === 'freeplay') {
    // The sandbox's own "ending": recorded once and never cleared, and deliberately not a freeze —
    // see `checkFreeplayWin` for why taking the board away the week a rival crosses the line would
    // be the wrong call in a mode with no story to conclude.
    if (resolved.freeplayWonWeek === undefined && checkFreeplayWin(resolved).winners.length > 0) {
      return { ...resolved, freeplayWonWeek: week };
    }
    return resolved;
  }
  return checkTriggers(resolved);
}

function investCourier(state: GameState, cityId: string): GameState {
  if (cityId === HOME_CITY) throw new Refusal(`${findCity(HOME_CITY)?.name ?? HOME_CITY} is home: reports are already instant`);
  if (!canInvestFurther(cityId, state.courierInvestment)) {
    throw new Refusal(`The courier line to ${findCity(cityId)?.name ?? cityId} is already as fast as it can be`);
  }

  const cost = courierInvestmentCost(cityId, state.courierInvestment);
  if (cost > state.cash) throw new Refusal(`Not enough cash (need ${cost}, have ${Math.round(state.cash)})`);

  return {
    ...state,
    cash: state.cash - cost,
    courierInvestment: {
      ...state.courierInvestment,
      [cityId]: (state.courierInvestment[cityId] ?? 0) + 1,
    },
  };
}

/**
 * Applies one action, or refuses it. Every roll inside it comes from one stream opened on
 * `state.rngSeed` (rng.ts), and the stream's end position becomes the new state's seed, so the same
 * state and action always give the same result. A save from before the seed existed takes one from
 * its game id.
 *
 * A refused order (refusal.ts) gives back the state it was given, the same object, with `refusal`
 * saying why in the sentence the screen shows. An order that is allowed but changes nothing gives
 * back the same object with no reason. Any other error is a bug and is thrown, never swallowed.
 */
export function tryAction(state: GameState, action: GameAction): { state: GameState; refusal: string | null } {
  const stream = openStream(state.rngSeed ?? seedFromString(state.id));
  let next: GameState;
  try {
    next = applyAction(state, action, stream.rand);
  } catch (e) {
    if (e instanceof Refusal) return { state, refusal: e.message };
    throw e;
  }
  if (next === state || stream.drawn() === 0) return { state: next, refusal: null };
  return { state: { ...next, rngSeed: stream.seed() }, refusal: null };
}

/**
 * The reducer: the next state, or the same object when the order is refused or changes nothing
 * (the rule every game's engine on the portal follows). `tryAction` when the reason is wanted.
 */
export function processAction(state: GameState, action: GameAction): GameState {
  return tryAction(state, action).state;
}

function applyAction(state: GameState, action: GameAction, rand: Rand): GameState {
  if (state.insolvent) return state;
  // chapter1_complete through chapter7_complete no longer freeze play — each is a mid-campaign
  // flag the next chapter's own events trigger on (design doc §12, "Phase 9 onward: one chapter
  // content pack per phase"). Only the true end of the shipped content (chapter8_complete) stops
  // the clock now.
  if (state.flags.chapter8_complete) return state;
  // ACKNOWLEDGE_CHAPTER is UI bookkeeping (dismissing the "Chapter N complete" card), not a
  // commercial/narrative action — it must go through even while the next chapter's own opening
  // event is already queued in pendingEvents (which it typically is, by design: that event's
  // trigger fires the same tick the previous chapter's flag does), or the card could never be
  // dismissed at all.
  // `DISMISS_COUNSEL` joins `ACKNOWLEDGE_CHAPTER` here for the same reason: both are UI bookkeeping
  // rather than commercial or narrative acts, and a dismiss that silently no-ops leaves a card the
  // player cannot get rid of.
  if (
    state.pendingEvents.length > 0 &&
    action.type !== 'RESOLVE_EVENT' &&
    action.type !== 'ACKNOWLEDGE_CHAPTER' &&
    action.type !== 'DISMISS_COUNSEL'
  ) {
    return state;
  }

  switch (action.type) {
    case 'ADVANCE_WEEK':
      return advanceWeek(state, rand, action.hotseatDecision);
    case 'DISPATCH_VESSEL':
      return dispatchVessel(state, action.vesselId, action.destinationId, action.insure, action.plannedRoute);
    case 'CONTINUE_PLANNED_ROUTE':
      return continuePlannedRoute(state, action.vesselId, action.insure);
    case 'CANCEL_PLANNED_ROUTE':
      return cancelPlannedRoute(state, action.vesselId);
    case 'ACKNOWLEDGE_CHAPTER':
      return acknowledgeChapter(state, action.chapterNumber);
    case 'DISMISS_COUNSEL':
      return { ...state, counselDismissedWeek: state.week };
    case 'BUY_GOOD':
      return buyGood(state, action.vesselId, action.goodId, action.quantity, action.grade);
    case 'SELL_GOOD':
      return sellGood(state, action.vesselId, action.goodId, action.quantity, action.grade);
    case 'INVEST_COURIER':
      return investCourier(state, action.cityId);
    case 'WRITE_BILL':
      return writeBill(state, action.cityId, action.florins, action.termWeeks, rand);
    case 'TAKE_DEPOSIT':
      return takeDeposit(state, action.florins, action.termWeeks, rand);
    case 'WRITE_LOAN':
      return writeLoan(state, action.kind, action.florins, action.termWeeks, rand);
    case 'DISCOUNT_OBLIGATION':
      return discountObligation(state, action.obligationId);
    case 'ASSIGN_CHARACTER':
      return assignCharacter(state, action.characterId, action.assignment);
    case 'RESOLVE_EVENT':
      return resolveEvent(state, action.eventId, action.choiceIndex);
    case 'USE_SECRET':
      return useSecret(state, action.secretId);
    case 'PLACE_AGENT':
      return placeAgent(state, action.placement, rand, action.name);
    case 'USE_DIVINING':
      return useDivining(state, action.purpose);
    case 'FORM_CONVOY':
      return formConvoy(state, action.vesselIds);
    case 'DISBAND_CONVOY':
      return disbandConvoy(state);
    case 'HIRE_ESCORT':
      return hireEscort(state, action.escortName);
    case 'ESTABLISH_ESTATE':
      return establishEstate(state);
    case 'HARVEST_ESTATE':
      return harvestEstate(state);
    case 'SHIP_ESTATE_GOODS':
      return shipEstateGoods(state, action.vesselId, action.quantity);
    case 'LEASE_WAREHOUSE':
      return leaseWarehouse(state, action.cityId);
    case 'EXPAND_WAREHOUSE':
      return expandWarehouse(state, action.cityId);
    case 'STORE_GOOD':
      return storeGood(state, action.vesselId, action.goodId, action.quantity, action.grade);
    case 'WITHDRAW_GOOD':
      return withdrawGood(state, action.vesselId, action.goodId, action.quantity, action.grade);
    case 'BUY_VESSEL':
      return buyVessel(state, action.typeId, action.name);
    case 'SELL_VESSEL':
      return sellVessel(state, action.vesselId);
    default:
      return state;
  }
}
