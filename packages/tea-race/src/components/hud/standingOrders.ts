/**
 * Standing orders: a voyage of several ports plotted for one ship, kept in the browser, offered one
 * leg at a time. Client-side intent only. Nothing is ever issued on the player's behalf: each turn
 * the ship lies at a port with orders, the command deck pre-selects her next port, and the player
 * still presses Cast off. So the rules, the saves and the guided run never see it.
 *
 * Stored in localStorage under `tea_race_orders_<game id>` as { [shipId]: PortId[] }, the ports
 * still to reach, in order. A port is struck off when she lies there; the plan is dropped when the
 * last one is reached, when the ship is no longer the player's, or when the player cancels.
 */
import { useCallback, useEffect, useState } from 'react';
import { planRoute } from '../../sim/content';
import type { PortId, Ship } from '../../sim/types';

export type Orders = Record<string, PortId[]>;

const keyFor = (gameId: string) => `tea_race_orders_${gameId}`;

function load(gameId: string | undefined): Orders {
  if (!gameId) return {};
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(gameId)) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out: Orders = {};
    for (const [ship, ports] of Object.entries(raw)) {
      if (Array.isArray(ports) && ports.every(p => typeof p === 'string') && ports.length > 0) out[ship] = ports as PortId[];
    }
    return out;
  } catch {
    return {};
  }
}

function store(gameId: string, orders: Orders) {
  try {
    if (Object.keys(orders).length === 0) localStorage.removeItem(keyFor(gameId));
    else localStorage.setItem(keyFor(gameId), JSON.stringify(orders));
  } catch {
    // Blocked storage: the plan lasts as long as the page.
  }
}

export function useStandingOrders(gameId: string | undefined) {
  const [orders, setOrders] = useState<Orders>(() => load(gameId));
  useEffect(() => setOrders(load(gameId)), [gameId]);

  const setPlan = useCallback(
    (shipId: string, ports: PortId[] | null) => {
      setOrders(prev => {
        const next = { ...prev };
        if (ports && ports.length) next[shipId] = ports;
        else delete next[shipId];
        if (gameId) store(gameId, next);
        return next;
      });
    },
    [gameId],
  );

  /**
   * Strike off the ports ships now lie at, and drop plans for ships no longer on the board (sold or
   * lost). Called with every ship in the game whenever the fleet may have moved.
   */
  const reconcile = useCallback(
    (ships: Ship[]) => {
      setOrders(prev => {
        let changed = false;
        const next: Orders = {};
        for (const [shipId, ports] of Object.entries(prev)) {
          const ship = ships.find(s => s.id === shipId);
          if (!ship) {
            changed = true;
            continue;
          }
          let rest = ports;
          if (ship.location && rest[0] === ship.location) rest = rest.slice(1);
          if (rest !== ports) changed = true;
          if (rest.length) next[shipId] = rest;
        }
        if (!changed) return prev;
        if (gameId) store(gameId, next);
        return next;
      });
    },
    [gameId],
  );

  return { orders, setPlan, reconcile };
}

/** The sea path through a plan from `from`: every port passed, `from` first. Null if none joins. */
export function pathThrough(from: PortId, ports: PortId[]): PortId[] | null {
  const out: PortId[] = [from];
  let at = from;
  for (const p of ports) {
    if (p === at) continue;
    const r = planRoute(at, p);
    if (!r) return out.length > 1 ? out : null;
    out.push(...r.path);
    at = p;
  }
  return out.length > 1 ? out : null;
}
