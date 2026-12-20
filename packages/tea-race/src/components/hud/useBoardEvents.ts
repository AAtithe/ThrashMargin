/**
 * What just happened on the board, read from the log as it grows: a pulse for the chart where it
 * happened, the entries that are new (for the alert feed's "just now" mark), and a sound cue.
 *
 * The board's log (`view.log`) grows one step at a time while the rivals' turns replay (each frame
 * of useAiReplay is a real intermediate state), and in one jump when the player acts. So one reader
 * covers both: the rivals' sales, storms and pirates pulse on the chart as the replay reaches them,
 * and the player's own cast-off creaks and sale clinks.
 *
 * Presentation only: reads the log, never the dice; plays nothing on the first read (a load), and
 * nothing for history.
 */
import { useEffect, useRef, useState } from 'react';
import { PORT_BY_ID } from '../../sim/content';
import type { Captain, GameAction, LogEntry, PortId, Ship } from '../../sim/types';
import { play, type Cue } from '../../audio/sound';
import { portInText } from './geo';

export type PulseKind = 'sale' | 'load' | 'storm' | 'pirate' | 'arrive' | 'raid' | 'escort';

export interface ChartPulse {
  /** Where it happened; '' for a burst on a ship at sea (`shipId`), which the chart places on her. */
  portId: PortId | '';
  kind: PulseKind;
  colour: string;
  nonce: number;
  /** Escorts and privateers: the ship at sea the burst stands on (a raid's defender, an escort hired). */
  shipId?: string;
}

const KIND: Partial<Record<LogEntry['kind'], PulseKind>> = {
  storm: 'storm',
  piracy: 'pirate',
  deliver: 'sale',
  buy: 'load',
  arrive: 'arrive',
  raid: 'raid',
  escort: 'escort',
};
/** Which pulse wins when one step writes several lines. */
const RANK: Record<PulseKind, number> = { raid: 6, pirate: 5, storm: 4, sale: 3, escort: 2.5, arrive: 2, load: 1 };

/** Raids and escorts carry their own cue rules (below): only one involving the viewer fires a gun. */
const CUE: Partial<Record<PulseKind, Cue>> = { storm: 'rumble', pirate: 'cannon', sale: 'coin' };

export interface BoardEvents {
  pulse: ChartPulse | null;
  /** Seq numbers written by the latest step, for the alert feed to mark as new. */
  fresh: Set<number>;
}

export function useBoardEvents(args: {
  log: LogEntry[] | null;
  ships: Ship[];
  captains: Captain[];
  /** The action behind the step on screen, while a replay plays (it names the ship, so the port). */
  action: GameAction | null;
  viewerId: string | null;
  /**
   * Whether the viewer may see a ship (fog of the sea): a burst on a ship at sea is drawn only on one
   * she can see, or the chart would show where an unseen rival is. Omitted: every ship.
   */
  seesShip?: (shipId: string) => boolean;
}): BoardEvents {
  const { log, ships, captains, action, viewerId, seesShip } = args;
  const seen = useRef<number | null>(null);
  const [out, setOut] = useState<BoardEvents>({ pulse: null, fresh: EMPTY });
  const top = log && log.length ? log[log.length - 1].seq : -1;

  useEffect(() => {
    if (!log) return;
    const before = seen.current;
    seen.current = top;
    if (before === null || top <= before) return; // first read, or nothing new
    const fresh = log.filter(e => e.seq > before);
    // A load or a skipped replay can bring a whole turn at once; only a step's worth is news.
    if (fresh.length > 12) {
      setOut({ pulse: null, fresh: EMPTY });
      return;
    }
    let best: { kind: PulseKind; entry: LogEntry } | null = null;
    for (const e of fresh) {
      const k = KIND[e.kind];
      if (k && (!best || RANK[k] > RANK[best.kind])) best = { kind: k, entry: e };
    }
    // The step's own ship says where it happened when the line does not name a port.
    const shipId = action && 'shipId' in action ? action.shipId : null;
    const ship = shipId ? ships.find(s => s.id === shipId) : null;
    let pulse: ChartPulse | null = null;
    if (best) {
      const colour = captains.find(c => c.id === best!.entry.captainId)?.colour ?? 'var(--tr-brass)';
      if (best.kind === 'raid' || best.kind === 'escort') {
        // At sea: on the raid's defender (where the flag went up), or the escorted ship.
        const at = String(best.entry.data?.targetId ?? best.entry.data?.shipId ?? '');
        if (at && ships.some(s => s.id === at) && (!seesShip || seesShip(at))) {
          pulse = { portId: '', shipId: at, kind: best.kind, colour, nonce: best.entry.seq };
        }
      } else {
        const port = portInText(best.entry.text) ?? ship?.location ?? null;
        if (port && PORT_BY_ID[port]) pulse = { portId: port, kind: best.kind, colour, nonce: best.entry.seq };
      }
    }
    setOut({ pulse, fresh: new Set(fresh.map(e => e.seq)) });

    // Sound: the strongest cue of the step. The player's own cast-off creaks; their own sale (or any
    // rival's, as the replay narrates it) clinks; storms and pirates are heard whoever they hit.
    const mineSailed = fresh.some(e => e.kind === 'sail' && e.captainId === viewerId);
    // Escorts and privateers: a gun for a raid the viewer made or suffered, or pirates her escort beat off.
    const myFight = fresh.some(
      e =>
        (e.kind === 'raid' && viewerId !== null && (e.data?.attackerId === viewerId || e.data?.defenderId === viewerId)) ||
        (e.kind === 'escort' && !!e.data?.beatenOff && e.captainId === viewerId),
    );
    const cue = best ? CUE[best.kind] : undefined;
    if (myFight) play('cannon');
    else if (cue) play(cue);
    else if (mineSailed) play('creak');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top]);

  return out;
}

const EMPTY: Set<number> = new Set();
