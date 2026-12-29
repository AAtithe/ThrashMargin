/**
 * Grand War (fireline-grand-war-design.md, G4b): the war's own panel, beside the battle. Three tabs:
 *
 *  - Cities: each of your cities (population, level, housing, districts against the cap) and the towns
 *    you hold; the dominion race.
 *  - Diplomacy: each other power (temperament, stance and the minutes left on it, trust both ways),
 *    with a button for each step the rules allow (a disabled one says why), and the offers waiting.
 *  - Trade: your routes (trips, credits paid, the convoy's state), and opening a new one between two
 *    cities, with what a trip would pay.
 *
 * It reads the live state handed in on each refresh, and every button sends an ordinary action through
 * `dispatch`, so a refused one changes nothing (the same rules as the reducer: grandDiplomacy.ts and
 * grandTrade.ts give the reasons).
 */
import { Fragment, useState } from 'react';
import { Button, SelectField } from '../lib/Kit';
import { cityCounts, cityLevel, cityName, citiesOf, districtCap, districtsOf, sitesFor, townName, townsHeld, townsOf } from '../sim/cities';
import { buildersOf, constructionOn, siteThreatened, sitesOf } from '../sim/construction';
import { CITY_BUILDERS } from '../sim/rules';
import { cityHousing, dominantTeam } from '../sim/grand';
import { diplomacyOn, diplomacyProblem, endsOf, fears, isTurned, temperOf, trustOf, turnedUntilOf } from '../sim/grandDiplomacy';
import { generalName, renownOf, renownOn } from '../sim/renown';
import { RENOWN_ASSASSIN, RENOWN_CITY, RENOWN_FEAR, RENOWN_GENERAL, RENOWN_STRUCTURE } from '../sim/rules';
import { endOf, routeCap, routeProblem, routesOf, tradeOn, tripValue } from '../sim/grandTrade';
import { chainsOn } from '../sim/chains';
import { BUILDINGS, CARGOES, CONVOY_COST, ROUTE_COST, type Cargo, SITE_MAX_CREW, SIDE_NAMES, TREATY_NAME, type Owner } from '../sim/rules';
import { isAlly, sidesOf, stanceOf } from '../sim/sides';
import type { GameAction, GameState, Prisoner } from '../sim/types';
// heroes:ransom. The ransom row for each prisoner either way (ransom.ts).
import { ransomAnswerProblem, ransomFor, ransomPrice, ransomProblem, prisonerName } from '../sim/ransom';
import { RANSOM, RANSOM_CEASEFIRE_TICKS, RANSOM_OFFER_TICKS } from '../sim/rules';

type TabId = 'cities' | 'diplomacy' | 'trade';

/** A power's name as a heading: "Ashen Combine". */
const powerName = (o: Owner): string => SIDE_NAMES[o];

const STANCE_WORDS: Record<string, string> = { w: 'At war', c: 'Ceasefire', p: 'Trade pact', a: 'Alliance' };

/** A route end or a city as the player reads it: "Capital", "City 2", "Town 3", "Ashen Combine: Capital". */
function endName(s: GameState, id: number): string {
  const b = s.buildings.find(x => x.id === id);
  const t = b ? undefined : townsOf(s).find(x => x.id === id);
  const owner = b ? b.owner : t?.owner ?? null;
  const name = b ? cityName(s, b) : t ? townName(s, t) : 'a lost city';
  return owner !== null && owner !== 0 ? `${powerName(owner)}: ${name}` : name;
}

/** "1 city", "3 cities". */
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const minutesLeft = (s: GameState, ticks: number): string => `${Math.max(0, Math.ceil((ticks - s.tick) / 600))} min`;

/** Offers waiting on the player: treaties, and (heroes:ransom) ransoms made to side 0. */
const waiting = (s: GameState): number => (s.grand?.offers?.length ?? 0) + (s.grand?.ransoms?.filter(r => r.to === 0).length ?? 0);

export default function GrandPanel({ state: s, dispatch, onClose }: { state: GameState; dispatch: (a: GameAction) => boolean; onClose: () => void }) {
  const [tab, setTab] = useState<TabId>(() => (waiting(s) ? 'diplomacy' : 'cities'));
  const tabs: { id: TabId; label: string; on: boolean }[] = [
    { id: 'cities', label: 'Cities', on: true },
    { id: 'diplomacy', label: `Diplomacy${waiting(s) ? ` (${waiting(s)})` : ''}`, on: diplomacyOn(s) },
    { id: 'trade', label: 'Trade', on: tradeOn(s) },
  ];
  return (
    <div className="fl-d-card fl-d-help-card fl-scroll" role="dialog" aria-label="Grand War" data-testid="grand-panel" onClick={e => e.stopPropagation()}>
      <header className="fl-d-card-head">
        <h2 className="fl-d-card-title">Grand War</h2>
        <button type="button" className="fl-d-btn" data-testid="grand-close" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="fl-grand-tabs" role="tablist" aria-label="Grand War">
        {tabs
          .filter(t => t.on)
          .map(t => (
            <button key={t.id} type="button" role="tab" className="fl-d-btn" aria-selected={tab === t.id} data-testid={`grand-tab-${t.id}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
      </div>
      {tab === 'cities' && <CitiesTab s={s} dispatch={dispatch} />}
      {tab === 'diplomacy' && diplomacyOn(s) && <DiplomacyTab s={s} dispatch={dispatch} />}
      {tab === 'trade' && tradeOn(s) && <TradeTab s={s} dispatch={dispatch} />}
    </div>
  );
}

function CitiesTab({ s, dispatch }: { s: GameState; dispatch: (a: GameAction) => boolean }) {
  const g = s.setup!.grand!;
  const { total, byTeam } = cityCounts(s);
  const ours = byTeam.get(0) ?? 0;
  const lead = dominantTeam(s);
  const dom = s.grand?.dominion;
  return (
    <div className="fl-grand-body">
      <p className="fl-grand-line" data-testid="grand-dominion">
        You and your allies hold <strong>{ours}</strong> of {total} cities and towns; dominion needs {g.dominionShare}% held for {g.dominionMinutes} minutes.
        {dom && lead !== null
          ? isAlly(s, 0, dom.team)
            ? ` Held for ${Math.floor((s.tick - dom.since) / 600)} min: ${minutesLeft(s, dom.since + g.dominionMinutes * 600)} to victory.`
            : ` The ${powerName(dom.team)} holds the share: ${minutesLeft(s, dom.since + g.dominionMinutes * 600)} until it wins.`
          : ''}
        {g.timeLimit
          ? s.tick < g.timeLimit * 600
            ? ` At ${g.timeLimit} minutes the war is decided on cities held (then people): ${minutesLeft(s, g.timeLimit * 600)} to go.`
            : ' Time has run out with the leaders level: the first to lead on cities, then people, wins.'
          : ''}
      </p>
      <table className="fl-grand-table">
        <thead>
          <tr>
            <th scope="col">City</th>
            <th scope="col">People</th>
            <th scope="col">Level</th>
            <th scope="col">Housing</th>
            <th scope="col">Districts</th>
          </tr>
        </thead>
        <tbody>
          {citiesOf(s, 0).map(c => {
            const level = cityLevel(c.pop!);
            return (
              <tr key={c.id} data-testid="grand-city">
                <th scope="row">{cityName(s, c)}</th>
                <td>{c.pop}</td>
                <td>{level}</td>
                <td>{cityHousing(s, c)}</td>
                <td>
                  {districtsOf(s, c).length} of {districtCap(level)}
                  {sitesFor(s, c) ? `, ${sitesFor(s, c)} going up` : ''}
                </td>
              </tr>
            );
          })}
          {townsHeld(s, 0).map(t => (
            <tr key={t.id}>
              <th scope="row">{townName(s, t)}</th>
              <td colSpan={4}>Militia {t.garrison ?? 0}; pays, houses 8 and claims the ground round it</td>
            </tr>
          ))}
        </tbody>
      </table>
      {constructionOn(s) && <SitesTable s={s} dispatch={dispatch} />}
      <p className="fl-grand-note">
        A city grows a person every 30 seconds toward the housing round it; fed Quarters raise it. Each level widens its borders and lets it hold two more
        districts. A Forward Base Truck deployed well away from every city and town founds a new one, taking six people from your largest city.
      </p>
    </div>
  );
}

/**
 * Construction by workers (construction.ts): every site going up, how far along, who is on it, and a
 * way to call one off. Free workers are shared among sites oldest first, so the order explains a site
 * that is standing idle.
 */
function SitesTable({ s, dispatch }: { s: GameState; dispatch: (a: GameAction) => boolean }) {
  const sites = sitesOf(s, 0);
  const free = buildersOf(s, 0);
  const busy = sites.reduce((n, b) => n + b.crew, 0);
  return (
    <>
      <p className="fl-grand-line" data-testid="grand-sites-line">
        Building sites: {sites.length}. Workers on them: {busy}; still free: {Math.max(0, free - busy)} (each city&apos;s {CITY_BUILDERS} builders, and workers
        housed but crewing nothing). Each site takes up to {SITE_MAX_CREW}, oldest site first. Calling a site off refunds everything paid for it.
      </p>
      {sites.length > 0 && (
        <table className="fl-grand-table">
          <thead>
            <tr>
              <th scope="col">Structure</th>
              <th scope="col">Built</th>
              <th scope="col">Workers</th>
              <th scope="col">
                <span className="fl-sr">Call off</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sites.map(b => (
              <tr key={b.id} data-testid="grand-site">
                <th scope="row">{BUILDINGS[b.kind].name}</th>
                <td>{Math.floor((100 * b.work) / b.need)}%</td>
                <td>{b.crew ? b.crew : siteThreatened(s, b) ? 'None: enemy close by' : 'None: no free workers'}</td>
                <td>
                  <Button size="small" tone="quiet" onClick={() => dispatch({ type: 'cancelSite', id: b.id })}>
                    Call off
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

// heroes:ransom begin.
const cease = `a ${Math.round(RANSOM_CEASEFIRE_TICKS / 600)}-minute ceasefire`;

/**
 * One row per prisoner between the player and another power, either way: who he is and who holds him, his
 * fair price, the offer standing over him (with Accept and Decline), or the player's two ways to bargain.
 */
function RansomRow({ s, p, dispatch }: { s: GameState; p: Prisoner; dispatch: (a: GameAction) => boolean }) {
  const ours = p.of === 0;
  const other = ours ? p.by : p.of;
  const who = `${prisonerName(p)}${p.hero ? ` (level ${p.hero.level})` : ''}`;
  const price = ransomPrice(p);
  const r = ransomFor(s, p.id);
  const terms = (t: 'credits' | 'ceasefire', n: number) => (t === 'credits' ? `${n} credits` : cease);
  const line = ours ? `Our ${who}, held by the ${powerName(other)}.` : `The ${powerName(other)}'s ${who}, held by us.`;
  if (r && r.to === 0) {
    const why = ransomAnswerProblem(s, 0, r.id, true);
    const asks = r.from === p.by ? `They ask ${terms(r.terms, r.price)} for him` : `They offer ${terms(r.terms, r.price)} for him`;
    return (
      <div className="fl-grand-offer" data-testid="grand-ransom" data-prisoner={p.id}>
        <span>
          {line} {asks} ({minutesLeft(s, r.expires)} to answer).
        </span>
        <Button tone="primary" size="small" disabled={why !== null} disabledReason={why ?? ''} data-testid="grand-ransom-accept" onClick={() => dispatch({ type: 'ransomAnswer', offer: r.id, accept: true })}>
          Accept
        </Button>
        <Button tone="quiet" size="small" data-testid="grand-ransom-decline" onClick={() => dispatch({ type: 'ransomAnswer', offer: r.id, accept: false })}>
          Decline
        </Button>
      </div>
    );
  }
  const bargain = (t: 'credits' | 'ceasefire', label: string) => {
    const why = ransomProblem(s, 0, p.id, t);
    return (
      <Button size="small" disabled={why !== null} disabledReason={why ?? ''} data-testid={`grand-ransom-${t}`} onClick={() => dispatch({ type: 'ransom', prisoner: p.id, terms: t })}>
        {label}
      </Button>
    );
  };
  return (
    <div className="fl-grand-offer" data-testid="grand-ransom" data-prisoner={p.id}>
      <span>
        {line} {r ? 'Waiting for their answer.' : `Fair price ${price} credits.`}
      </span>
      {!r && bargain('credits', ours ? `Offer ${price} credits` : `Ask ${price} credits`)}
      {!r && bargain('ceasefire', ours ? 'Offer a ceasefire' : 'Ask a ceasefire')}
    </div>
  );
}
// heroes:ransom end.

function DiplomacyTab({ s, dispatch }: { s: GameState; dispatch: (a: GameAction) => boolean }) {
  const others = sidesOf(s).filter(o => o !== 0);
  // An offer from a power out of the war cannot be answered (answerProblem): not shown.
  const offers = (s.grand?.offers ?? []).filter(o => s.buildings.some(b => b.owner === o.from && b.hp > 0));
  const held = (s.prisoners ?? []).filter(p => (p.of === 0) !== (p.by === 0));
  return (
    <div className="fl-grand-body">
      {offers.length > 0 && (
        <section aria-label="Offers" className="fl-grand-offers">
          {offers.map(o => (
            <div key={o.id} className="fl-grand-offer" data-testid="grand-offer">
              <span>
                The {powerName(o.from)} offers {o.kind === 'a' ? 'an' : 'a'} {TREATY_NAME[o.kind]} ({minutesLeft(s, o.expires)} to answer).
              </span>
              <Button tone="primary" size="small" data-testid="grand-accept" onClick={() => dispatch({ type: 'answer', offer: o.id, accept: true })}>
                Accept
              </Button>
              <Button tone="quiet" size="small" data-testid="grand-decline" onClick={() => dispatch({ type: 'answer', offer: o.id, accept: false })}>
                Decline
              </Button>
            </div>
          ))}
        </section>
      )}
      {/* heroes:ransom. A row for each prisoner between us and another power. */}
      {held.length > 0 && (
        <section aria-label="Prisoners" className="fl-grand-offers" data-testid="grand-prisoners">
          {held.map(p => (
            <RansomRow key={p.id} s={s} p={p} dispatch={dispatch} />
          ))}
        </section>
      )}
      {others.map(o => {
        const out = !s.buildings.some(b => b.owner === o && b.hp > 0);
        const st = stanceOf(s, 0, o) ?? 'w';
        const T = temperOf(s, o);
        const step = (act: 'ceasefire' | 'pact' | 'alliance' | 'war', label: string, tone: 'default' | 'danger' = 'default') => {
          const why = diplomacyProblem(s, 0, o, act);
          return (
            <Button size="small" tone={tone} disabled={why !== null} disabledReason={why ?? ''} data-testid={`grand-${act}-${o}`} onClick={() => dispatch({ type: 'diplomacy', to: o as Owner, act })}>
              {label}
            </Button>
          );
        };
        return (
          <section key={o} className="fl-grand-power" aria-label={powerName(o)} data-testid={`grand-power-${o}`} data-stance={st}>
            <header>
              <strong>{powerName(o)}</strong>
              <span>{T ? T.name : ''}</span>
              <span data-testid={`grand-stance-${o}`}>
                {out ? 'Out of the war' : STANCE_WORDS[st]}
                {!out && st !== 'w' ? `, ${minutesLeft(s, endsOf(s, 0, o as Owner))} left` : ''}
              </span>
            </header>
            {!out && (
              <>
                <p className="fl-grand-line">
                  Their trust in you {trustOf(s, o as Owner, 0)}; yours in them {trustOf(s, 0, o as Owner)}. {count(citiesOf(s, o as Owner).length, 'city', 'cities')},{' '}
                  {count(townsHeld(s, o as Owner).length, 'town', 'towns')}.
                  {isTurned(s, o as Owner, 0) ? ` Our Spy has turned their commander: they lean our way for ${minutesLeft(s, turnedUntilOf(s, o as Owner, 0))}.` : ''}
                  {/* heroes:D5. Renown (renown.ts), in a war that keeps it. */}
                  {renownOn(s) ? ` Renown: theirs ${renownOf(s, o as Owner)}, ours ${renownOf(s, 0)}.${fears(s, o as Owner, 0) ? ` They fear ${generalName(s, 0)}.` : fears(s, 0, o as Owner) ? ` We fear ${generalName(s, o as Owner)}.` : ''}` : ''}
                </p>
                <div className="fl-grand-actions">
                  {step('ceasefire', st === 'c' ? 'Renew ceasefire' : 'Propose ceasefire')}
                  {step('pact', st === 'p' ? 'Renew trade pact' : 'Propose trade pact')}
                  {step('alliance', st === 'a' ? 'Renew alliance' : 'Propose alliance')}
                  {step('war', 'Declare war', 'danger')}
                </div>
              </>
            )}
          </section>
        );
      })}
      <p className="fl-grand-note">
        Treaties last 10, 15 and 20 minutes and must be renewed: one that runs out steps down a level, and a ceasefire that runs out is war again. Breaking a
        treaty before its time costs you the trust of every power. A prisoner either way can be ransomed: his side pays credits (a General {RANSOM}, a hero by
        his level) or the two sign {cease}, and he is handed back at home. A computer power answers at once, counters with its own price, and asks or
        offers of its own; an offer to you stands {Math.round(RANSOM_OFFER_TICKS / 600)} minutes.
        {renownOn(s)
          ? ` Renown: ${RENOWN_STRUCTURE} for an enemy structure destroyed, ${RENOWN_CITY} for a city destroyed or a town taken, ${RENOWN_GENERAL} for an enemy General killed or taken; a Spy's assassination costs ${RENOWN_ASSASSIN}. At ${RENOWN_FEAR} every weaker power fears you: it wants war on you less and sooner takes your ceasefires and trade pacts.`
          : ''}
      </p>
    </div>
  );
}

function TradeTab({ s, dispatch }: { s: GameState; dispatch: (a: GameAction) => boolean }) {
  const mine = [...citiesOf(s, 0).map(b => b.id), ...townsHeld(s, 0).map(t => t.id)];
  const partners = sidesOf(s).filter(o => o !== 0 && (stanceOf(s, 0, o) === 'p' || stanceOf(s, 0, o) === 'a'));
  const ends = [...mine, ...partners.flatMap(o => [...citiesOf(s, o).map(b => b.id), ...townsHeld(s, o).map(t => t.id)])];
  const [from, setFrom] = useState<number>(mine[0] ?? 0);
  const [to, setTo] = useState<number>(ends.find(e => e !== mine[0]) ?? 0);
  const why = routeProblem(s, 0, from, to);
  const value = why === null ? tripValue(s, { owner: 0, from, to }) : null;
  const routes = routesOf(s, 0);
  // Production chains (2026-12-19): a route may carry rubber, rations or parts home, for half its credits.
  const cargo = chainsOn(s);
  const tripText = (r: (typeof routes)[number]): string => {
    if (!endOf(s, r.from) || !endOf(s, r.to)) return '0';
    const v = tripValue(s, r);
    return v.goods && r.cargo ? `${v.credits} and ${v.goods} ${r.cargo}` : String(v.credits);
  };
  return (
    <div className="fl-grand-body">
      <p className="fl-grand-line">
        {routes.length} of {count(routeCap(s, 0), 'route', 'routes')} running. A convoy is paid each time it reaches the far city; raiders hunt convoys as they hunt
        haulers.
      </p>
      {routes.length > 0 && (
        <table className="fl-grand-table">
          <thead>
            <tr>
              <th scope="col">Route</th>
              <th scope="col">A trip</th>
              <th scope="col">Trips</th>
              <th scope="col">Paid</th>
              <th scope="col">Convoy</th>
              <th scope="col">
                <span className="fl-sr">Close</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {routes.map(r => (
              <Fragment key={r.id}>
              <tr data-testid="grand-route" data-cargo-row={cargo ? '1' : undefined}>
                <th scope="row">
                  {endName(s, r.from)} to {endName(s, r.to)}
                </th>
                <td data-testid="grand-route-trip">{tripText(r)}</td>
                <td>{r.trips}</td>
                <td>{r.paid}</td>
                <td>{r.convoy ? 'On the road' : r.wait > s.tick ? `Lost: a new one in ${minutesLeft(s, r.wait)}` : `Lost: a new one when you have ${CONVOY_COST} credits`}</td>
                <td>
                  <Button size="small" tone="quiet" onClick={() => dispatch({ type: 'unroute', id: r.id })}>
                    Close
                  </Button>
                </td>
              </tr>
              {cargo && (
                <tr className="fl-grand-cargo-row">
                  <td colSpan={6}>
                    <SelectField
                      label="Carries"
                      aria-label={`What the route from ${endName(s, r.from)} to ${endName(s, r.to)} carries`}
                      wrapClassName="fl-grand-cargo"
                      value={r.cargo ?? ''}
                      data-testid="grand-route-cargo"
                      onChange={e => dispatch({ type: 'cargo', id: r.id, cargo: (e.target.value || null) as Cargo | null })}
                    >
                      <option value="">Credits only</option>
                      {CARGOES.map(c => (
                        <option key={c} value={c}>
                          {c[0].toUpperCase() + c.slice(1)}
                        </option>
                      ))}
                    </SelectField>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      {ends.length < 2 ? (
        <p className="fl-grand-note" data-testid="grand-trade-none">
          A route needs two cities: found one with a Forward Base Truck, take a town, or sign a trade pact to trade with another power's cities.
        </p>
      ) : (
      <div className="fl-grand-new">
        <SelectField label="From" value={from} onChange={e => setFrom(Number(e.target.value))} data-testid="grand-from">
          {mine.map(id => (
            <option key={id} value={id}>
              {endName(s, id)}
            </option>
          ))}
        </SelectField>
        <SelectField label="To" value={to} onChange={e => setTo(Number(e.target.value))} data-testid="grand-to">
          {ends.map(id => (
            <option key={id} value={id}>
              {endName(s, id)}
            </option>
          ))}
        </SelectField>
        <Button tone="primary" disabled={why !== null} disabledReason={why ?? ''} data-testid="grand-route-open" onClick={() => dispatch({ type: 'route', from, to })}>
          Open route ({ROUTE_COST})
        </Button>
      </div>
      )}
      {value && (
        <p className="fl-grand-line">
          A trip pays {value.credits} credits{value.food ? ` and ${value.food} food` : ''}
          {value.partner ? `, and ${value.partner} to the partner` : ''}.
        </p>
      )}
      {!partners.length && <p className="fl-grand-note">Foreign routes, which pay more, need a trade pact or an alliance.</p>}
      {cargo && routes.length > 0 && (
        <p className="fl-grand-note" data-testid="grand-cargo-note">
          A route can carry rubber, rations or parts home instead of half its credits: the longer the route, the bigger the load. Short of land for
          Plantations, or of an Assembly Plant, trade for what your chain lacks.
        </p>
      )}
    </div>
  );
}
