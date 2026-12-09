/**
 * Alerts: the things waiting on a decision from the player, worked out from the state alone (pure,
 * no dice, no writes), cheap enough to call on every render. Each alert's `id` is stable for as long
 * as its condition holds, so the UI can remember which ones the player has dismissed.
 */
import { GOOD, HOUSES, POWER_NAMES, UNIT, formatDate } from './content';
import { activeWars, atWar } from './history';
import { edgesFrom, findPath, routeKey } from './map';
import type { CityId, GameState, HouseId } from './types';
import { closedRoads, saleBanned } from './variety';
import { cargoTotal, cityName, creditLimit, strength, upkeep, warehouseCap } from './world';

export type AlertLevel = 'urgent' | 'warn' | 'info';

export type AlertKind =
  | 'credit-over' | 'credit-near' | 'cash-low' | 'loan-due'
  | 'contract-late' | 'contract-due' | 'contract-weak'
  | 'idle-unit' | 'idle-company' | 'plague-unit' | 'warehouse-full' | 'sabotaged'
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

export function alerts(s: GameState): Alert[] {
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
        text: `Your debt to the Medici (${Math.round(h.debt)}) is over your credit (${limit}). Pay it down: about ${left} days before they call it in.`,
      });
    } else if (h.debt > 0 && h.debt > limit * CREDIT_WARN) {
      add({
        id: 'credit-near', kind: 'credit-near', level: 'warn', action: 'repay',
        text: `Debt of ${Math.round(h.debt)} is close to your credit of ${limit}.`,
      });
    }
    const daily = mine.reduce((n, u) => n + upkeep(u), 0);
    if (daily > 0) {
      const purse = h.cash + Math.max(0, limit - h.debt);
      const days = Math.floor(purse / daily);
      if (days < CASH_WARN_DAYS) {
        add({
          id: 'cash-low', kind: 'cash-low', level: days < CASH_URGENT_DAYS ? 'urgent' : 'warn', action: 'open-house',
          text: `Cash and credit cover only ${days} days of keep (${Math.round(daily)} ducats a day). Sell, disband, or trade your way out.`,
        });
      }
    }
    for (const l of s.loans) {
      const days = l.due - s.day;
      if (days < 0 || days > 30) continue;
      const war = atWar(s, l.power);
      add({
        id: `loan-due:${l.id}`, kind: 'loan-due', level: war ? 'warn' : 'info', city: l.city, action: 'select-city',
        text: `${POWER_NAMES[l.power] ?? l.power} owes you ${Math.round(l.amount * (1 + l.rate))} in ${days} days${war ? ', and is at war: it may not pay' : ''}.`,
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
          text: `${u.name} must be at ${cityName(c.city)} within ${c.arriveBy - s.day} days.`,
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
      if (!u.at || u.path.length) continue;
      if (isTrader(u.kind) && !u.route) {
        add({
          id: `idle-unit:${u.id}`, kind: 'idle-unit', level: 'info', unitId: u.id, city: u.at, action: 'select-unit',
          text: `${u.name} sits idle at ${cityName(u.at)} with ${cargoTotal(u.cargo) ? `${cargoTotal(u.cargo)} loads aboard` : 'an empty hold'}. Give it a route.`,
        });
      } else if (u.kind === 'company' && u.task.kind === 'none') {
        add({
          id: `idle-company:${u.id}`, kind: 'idle-company', level: 'info', unitId: u.id, city: u.at, action: 'open-condotte',
          text: `${u.name} is idle at ${cityName(u.at)}, costing ${Math.round(upkeep(u))} a day. Find it a condotta or set it to patrol.`,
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
        text: `Your spy in ${r.name}'s house says they mean to move against you within ${Math.max(0, r.nextScheme - s.day)} days. Set an agent to guard.`,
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
        text: `${w.name} has begun near your house at ${list.map(cityName).join(', ')}. Roads there are dangerous; both sides are hiring.`,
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
