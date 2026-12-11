/**
 * Alerts: the things waiting on a decision from the player, worked out from the state alone (pure,
 * no dice, no writes), cheap enough to call on every render. Each alert's `id` is stable for as long
 * as its condition holds (whatever its level), so the UI can remember which ones the player has
 * dismissed. Pass the previous list as `prev` and the cash alarm keeps its level until the purse has
 * moved a few days past the threshold, rather than flipping between warn and urgent day to day.
 */
import { CITY, GOOD, HOUSES, POWER_NAMES, UNIT, WORKSHOP, formatDate } from './content';
import { activeWars, atWar } from './history';
import { edgesFrom, findPath, routeKey } from './map';
import { systemOpen } from './modes';
import type { CityId, GameState, GoodId, HouseId, Unit } from './types';
import { cityTrading, sellProceeds, spread } from './market';
import { costPerLoad } from './ledger';
import { closedRoads, saleBanned } from './variety';
import { cargoTotal, cityName, creditLimit, strength, upkeep, warehouseCap } from './world';

export type AlertLevel = 'urgent' | 'warn' | 'info';

export type AlertKind =
  | 'credit-over' | 'credit-near' | 'cash-low' | 'loan-due'
  | 'contract-late' | 'contract-due' | 'contract-weak'
  | 'idle-unit' | 'idle-company' | 'plague-unit' | 'warehouse-full' | 'sabotaged' | 'workshop-starved'
  | 'chapter-card' | 'scheme' | 'scheme-coming' | 'war-near' | 'road-closed' | 'guild-ban';

/** What the UI might do when the alert is clicked. */
export type AlertAction = 'repay' | 'select-unit' | 'select-city' | 'read-chapter' | 'open-condotte' | 'open-rivals' | 'open-house';

export interface Alert {
  id: string;
  kind: AlertKind;
  level: AlertLevel;
  text: string;
  city?: CityId;
  unitId?: string;
  action?: AlertAction;
}

const LEVEL_ORDER: Record<AlertLevel, number> = { urgent: 0, warn: 1, info: 2 };

/** Days of keep at which cash (and credit) counts as running low, and as nearly gone. */
export const CASH_WARN_DAYS = 30;
export const CASH_URGENT_DAYS = 10;
/** Once raised, the cash alarm holds its level until the purse is this many days past the threshold. */
export const CASH_HYSTERESIS_DAYS = 3;
/** A recent rival move is shown for this many days. */
export const SCHEME_DAYS = 14;
/** A war is news near the house's buildings for this many days after it starts. */
export const WAR_NEWS_DAYS = 45;
/** Debt over this share of the credit limit is a warning. */
export const CREDIT_WARN = 0.85;

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const isTrader = (k: string) => k === 'mule' || k === 'cog' || k === 'galley';

/**
 * ": they fetch 286 d here, against 226 d paid", when everything aboard sells where the unit stands
 * (and the cost is known), so the alert says at once whether the run paid; otherwise nothing.
 */
function worthHere(s: GameState, u: Unit): string {
  const at = u.at!;
  if (!cityTrading(s, at)) return '';
  let got = 0;
  let paid = 0;
  let known = true;
  for (const g of Object.keys(u.cargo) as GoodId[]) {
    const n = u.cargo[g] ?? 0;
    if (n <= 0) continue;
    const e = s.cities[at].market[g];
    if (!e || saleBanned(s, at, g)) return '';
    got += sellProceeds(e, n, spread(s, 'player', at));
    const c = costPerLoad(s, u.id, g);
    if (c) paid += c.each * n;
    else known = false;
  }
  return known ? `: ${got >= 1 ? 'they fetch' : 'worth'} ${ducats(got)} here, against ${ducats(paid)} paid` : `: they fetch ${ducats(got)} here`;
}

/** Ducats as the rest of the game writes them: whole, with thousands separators, and a `d`. */
export function ducats(n: number): string {
  const r = Math.round(n);
  const digits = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${r < 0 ? '-' : ''}${digits} d`;
}

/** "1 day", "3 days". */
export function dayCount(n: number): string {
  return `${n} day${n === 1 ? '' : 's'}`;
}

/** "in 3 days", "tomorrow", "today". */
function inDays(n: number): string {
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${dayCount(n)}`;
}

/**
 * The cash alarm's level for so many days of keep, or null for none. Without `was` the thresholds are
 * plain; with the level it had last time, it keeps that level until the purse has moved
 * CASH_HYSTERESIS_DAYS past the threshold it crossed.
 */
export function cashLevel(days: number, was: AlertLevel | null = null): AlertLevel | null {
  const H = CASH_HYSTERESIS_DAYS;
  if (days < CASH_URGENT_DAYS || (was === 'urgent' && days < CASH_URGENT_DAYS + H)) return 'urgent';
  if (days < CASH_WARN_DAYS || (was !== null && days < CASH_WARN_DAYS + H)) return 'warn';
  return null;
}

export function alerts(s: GameState, prev?: readonly Alert[]): Alert[] {
  const out: Alert[] = [];
  const add = (a: Alert) => out.push(a);
  const h = s.houses.player;
  const mine = s.units.filter(u => u.owner === 'player');

  if (s.status === 'active') {
    // Money.
    const limit = creditLimit(s);
    if (h.debt > limit) {
      const left = Math.max(0, 91 - h.overLimitDays);
      add({
        id: 'credit-over', kind: 'credit-over', level: 'urgent', action: 'repay',
        text: `Your debt to the Medici (${ducats(h.debt)}) is over your credit (${ducats(limit)}). Pay it down: about ${dayCount(left)} before they call it in.`,
      });
    } else if (h.debt > 0 && h.debt > limit * CREDIT_WARN) {
      add({
        id: 'credit-near', kind: 'credit-near', level: 'warn', action: 'repay',
        text: `Debt of ${ducats(h.debt)} is close to your credit of ${ducats(limit)}.`,
      });
    }
    const daily = mine.reduce((n, u) => n + upkeep(u), 0);
    if (daily > 0) {
      const purse = h.cash + Math.max(0, limit - h.debt);
      const days = Math.floor(purse / daily);
      const level = cashLevel(days, prev?.find(a => a.id === 'cash-low')?.level ?? null);
      if (level) {
        add({
          id: 'cash-low', kind: 'cash-low', level, action: 'open-house',
          text: `Cash and credit cover only ${dayCount(days)} of keep (${ducats(daily)} a day). Sell, disband, or trade your way out.`,
        });
      }
    }
    for (const l of s.loans) {
      const days = l.due - s.day;
      if (days < 0 || days > 30) continue;
      const war = atWar(s, l.power);
      add({
        id: `loan-due:${l.id}`, kind: 'loan-due', level: war ? 'warn' : 'info', city: l.city, action: 'select-city',
        text: `${POWER_NAMES[l.power] ?? l.power} owes you ${ducats(l.amount * (1 + l.rate))}, due ${inDays(days)}${war ? ', and is at war: it may not pay' : ''}.`,
      });
    }

    // Condotte.
    for (const c of s.contracts) {
      if (c.status !== 'taken' || c.holder !== 'player') continue;
      const u = mine.find(x => x.id === c.unitId);
      if (!u) continue;
      if (u.at === c.city) {
        if (c.kind === 'campaign' && u.startStrength > 0 && strength(u) < u.startStrength * 0.55) {
          add({
            id: `contract-weak:${c.id}`, kind: 'contract-weak', level: strength(u) < u.startStrength * 0.42 ? 'urgent' : 'warn',
            unitId: u.id, city: c.city, action: 'select-unit',
            text: `${u.name} is down to ${Math.round(strength(u))} of the ${Math.round(u.startStrength)} it signed with. Below a third it breaks: reinforce it or withdraw.`,
          });
        }
        continue;
      }
      const origin = u.at ?? u.to;
      const p = origin ? findPath(s, 'player', u.kind, origin, c.city) : null;
      const marching = !u.at || u.path.length > 0;
      const eta = p ? p.days + (u.to ? Math.max(0, u.legDays - u.progress) : 0) : Infinity;
      if (!marching || !p || s.day + eta > c.arriveBy) {
        add({
          id: `contract-late:${c.id}`, kind: 'contract-late', level: 'urgent', unitId: u.id, city: c.city, action: 'select-unit',
          text: !p
            ? `${u.name} has no way to ${cityName(c.city)}: the condotta will fail.`
            : !marching
              ? `${u.name} is not marching for ${cityName(c.city)}, due there by ${formatDate(c.arriveBy)}.`
              : `${u.name} will not reach ${cityName(c.city)} by ${formatDate(c.arriveBy)}: the condotta will fail.`,
        });
      } else if (c.arriveBy - s.day <= 14) {
        add({
          id: `contract-due:${c.id}`, kind: 'contract-due', level: 'warn', unitId: u.id, city: c.city, action: 'select-unit',
          text: `${u.name} must be at ${cityName(c.city)} ${c.arriveBy - s.day <= 0 ? 'today' : `within ${dayCount(c.arriveBy - s.day)}`}.`,
        });
      }
    }

    // Units.
    for (const u of mine) {
      if (u.at && s.cities[u.at].plagueUntil > s.day) {
        add({
          id: `plague-unit:${u.id}:${u.at}`, kind: 'plague-unit', level: u.kind === 'company' ? 'warn' : 'info',
          unitId: u.id, city: u.at, action: 'select-unit',
          text: u.kind === 'company'
            ? `${u.name} sits in plague-struck ${cityName(u.at)} and is losing men.`
            : `${u.name} is shut in plague-struck ${cityName(u.at)}: nothing can be bought or sold there.`,
        });
      }
      if (!u.at || u.path.length || u.task.kind !== 'none') continue;
      if (isTrader(u.kind) && !u.route) {
        const aboard = cargoTotal(u.cargo);
        add({
          id: `idle-unit:${u.id}`, kind: 'idle-unit', level: 'info', unitId: u.id, city: u.at, action: 'select-unit',
          text: aboard
            ? `${u.name} stands at ${cityName(u.at)} with ${aboard} load${aboard === 1 ? '' : 's'} aboard${worthHere(s, u)}. Sell here, or send it where they fetch more.`
            : `${u.name} sits idle at ${cityName(u.at)} with an empty hold. Give it a route.`,
        });
      } else if (u.kind === 'company') {
        // The offers are taken on the company's own panel, so the alert opens that.
        add({
          id: `idle-company:${u.id}`, kind: 'idle-company', level: 'info', unitId: u.id, city: u.at, action: 'select-unit',
          text: `${u.name} is idle at ${cityName(u.at)}, costing ${ducats(upkeep(u))} a day. Find it a condotta or set it to patrol.`,
        });
      }
    }

    // Buildings.
    for (const w of s.warehouses) {
      if (w.owner !== 'player') continue;
      const cap = warehouseCap(s, 'player', w.city);
      const have = cargoTotal(w.goods);
      if (cap > 0 && have >= cap * 0.9) {
        add({
          id: `warehouse-full:${w.city}`, kind: 'warehouse-full', level: 'warn', city: w.city, action: 'select-city',
          text: `The warehouse at ${cityName(w.city)} is ${have >= cap ? 'full' : 'nearly full'} (${have} of ${cap}). Workshops there stop when it is.`,
        });
      }
    }
    // A workshop with too little of an input in its warehouse for a day's work has stopped
    // (tick.ts, runWorkshops): name what it lacks. Sabotage, plague and a full warehouse have their own.
    for (const b of s.buildings) {
      if (b.owner !== 'player' || b.kind !== 'workshop' || b.disabledUntil > s.day) continue;
      const wk = CITY[b.city].workshop;
      if (!wk || s.cities[b.city].plagueUntil > s.day) continue;
      const def = WORKSHOP[wk];
      if (def.opensWith && !s.fired.includes(def.opensWith)) continue;
      const goods = s.warehouses.find(w => w.owner === 'player' && w.city === b.city)?.goods ?? {};
      const cap = warehouseCap(s, 'player', b.city);
      if (cap > 0 && cargoTotal(goods) >= cap * 0.9) continue;
      const short = (Object.entries(def.inputs) as [keyof typeof def.inputs, number][])
        .filter(([g, n]) => (goods[g] ?? 0) < n)
        .map(([g]) => GOOD[g].name.toLowerCase());
      if (!short.length) continue;
      // "wool and alum"; "wool, alum, madder and woad" (a name with its own "and" takes a comma).
      const last = short[short.length - 1];
      const list = short.length === 1 ? last : `${short.slice(0, -1).join(', ')}${last.includes(' and ') ? ', ' : ' and '}${last}`;
      add({
        id: `workshop-starved:${b.city}`, kind: 'workshop-starved', level: 'warn', city: b.city, action: 'select-city',
        text: `Your ${def.name.toLowerCase()} at ${cityName(b.city)} has stopped: it needs ${list} in the warehouse there.`,
      });
    }
    for (const b of s.buildings) {
      if (b.owner !== 'player' || b.disabledUntil <= s.day) continue;
      add({
        id: `sabotaged:${b.city}:${b.kind}`, kind: 'sabotaged', level: 'info', city: b.city, action: 'select-city',
        text: `Your ${b.kind} at ${cityName(b.city)} is idle until ${formatDate(b.disabledUntil)}.`,
      });
    }
  }

  // The chapter card.
  if (s.chapter.pendingCard !== null) {
    add({ id: `chapter-card:${s.chapter.pendingCard}`, kind: 'chapter-card', level: 'info', action: 'read-chapter', text: 'A chapter is complete: read its card.' });
  }

  if (s.status === 'active') {
    // Rivals: recent moves against the house, and what a spy says is coming.
    for (const c of s.chronicle) {
      if (c.day < s.day - SCHEME_DAYS) break;
      if (c.kind !== 'rival' || (c.tone !== 'bad' && c.tone !== 'warn')) continue;
      add({
        id: `scheme:${c.day}:${hash(c.text)}`, kind: 'scheme', level: 'warn', action: c.city ? 'select-city' : 'open-rivals',
        text: c.text, ...(c.city ? { city: c.city } : {}),
      });
    }
    for (const hd of HOUSES) {
      const r = s.houses[hd.id as HouseId];
      if (hd.temper === 'friendly' && !s.variety) continue;
      if (r.watchedUntil <= s.day || r.nextScheme - s.day > SCHEME_DAYS || r.regard > 60) continue;
      add({
        id: `scheme-coming:${hd.id}:${r.nextScheme}`, kind: 'scheme-coming', level: 'warn', action: 'open-rivals',
        text: `Your spy in ${r.name}'s house says they mean to move against you ${r.nextScheme - s.day <= 0 ? 'any day now' : `within ${dayCount(r.nextScheme - s.day)}`}. Set an agent to guard.`,
      });
    }

    // Wars breaking out near the house's buildings.
    const held = new Set(s.buildings.filter(b => b.owner === 'player').map(b => b.city));
    for (const w of activeWars(s)) {
      if (s.day - w.start > WAR_NEWS_DAYS) continue;
      const near = new Set<CityId>();
      for (const t of w.theatre) {
        if (held.has(t)) near.add(t);
        for (const e of edgesFrom(t)) if (held.has(e.to)) near.add(e.to);
      }
      if (!near.size) continue;
      const list = [...near].sort();
      add({
        id: `war-near:${w.id}`, kind: 'war-near', level: 'warn', city: list[0], action: 'select-city',
        // Story, before companies open: nothing to hire out, so no word of hiring.
        text: `${w.name} has begun near your house at ${list.map(cityName).join(', ')}. Roads there are dangerous${systemOpen(s, 'arms') ? '; both sides are hiring' : ''}.`,
      });
    }

    // Variety: closed roads and guild bans that cut across the player's routes.
    if (s.variety) {
      const roads = closedRoads(s);
      for (const u of mine) {
        const r = u.route;
        if (!r || !isTrader(u.kind) || UNIT[u.kind].medium === 'sea') continue;
        if (roads.length) {
          let hit: (typeof roads)[number] | undefined;
          for (let i = 0; i < r.stops.length && !hit; i++) {
            const a = r.stops[i].city;
            const b = r.stops[(i + 1) % r.stops.length].city;
            const p = findPath(null, 'player', u.kind, a, b);
            if (!p) continue;
            const legs = [a, ...p.path];
            for (let j = 0; j + 1 < legs.length && !hit; j++) {
              const k = routeKey(legs[j], legs[j + 1]);
              hit = roads.find(x => x.key === k);
            }
          }
          if (hit) {
            add({
              id: `road-closed:${u.id}:${hit.key}`, kind: 'road-closed', level: 'warn', unitId: u.id, city: hit.a, action: 'select-unit',
              text: `${u.name}'s route uses the road from ${cityName(hit.a)} to ${cityName(hit.b)}, closed until ${formatDate(hit.until)}. It will go round, or leave its route.`,
            });
          }
        }
      }
      for (const u of mine) {
        for (const st of u.route?.stops ?? []) {
          for (const o of st.sell) {
            if (!saleBanned(s, st.city, o.good)) continue;
            add({
              id: `guild-ban:${u.id}:${st.city}:${o.good}`, kind: 'guild-ban', level: 'warn', unitId: u.id, city: st.city, action: 'select-unit',
              text: `${u.name}'s route sells ${GOOD[o.good].name.toLowerCase()} at ${cityName(st.city)}, where the guild has banned it. It will carry it on unsold.`,
            });
          }
        }
      }
    }
  }

  // Sort by level, keeping the order above within a level (stable).
  return out
    .map((a, i) => ({ a, i }))
    .sort((x, y) => LEVEL_ORDER[x.a.level] - LEVEL_ORDER[y.a.level] || x.i - y.i)
    .map(x => x.a);
}

/** The worst level among the alerts, for a badge; null when there are none. */
export function alertLevel(list: Alert[]): AlertLevel | null {
  return list.length ? list[0].level : null;
}
