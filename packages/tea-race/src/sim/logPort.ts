/**
 * Which port a line of the log is about (round 10). Pure: reads the entry, nothing else.
 *
 * Every place-bound line written since round 10 carries `port` (see `LogEntry.port`), and every
 * line without one names no port in its text (the harness asserts both over whole games). So an
 * entry with no `port` field is either about no place or was written before round 10, and matching
 * port names in its text is right for both: it finds nothing in the first and recovers the old
 * behaviour for the second.
 */
import { PORTS, PORT_BY_ID } from './content';
import type { LogEntry, PortId } from './types';

/** Port names, longest first, so "New Orleans" is never read as some shorter name inside it. */
const NAMES = [...PORTS].sort((a, b) => b.name.length - a.name.length);

/** The first port named in a line of text, longest names first; null if none. */
export function portNamedIn(text: string): PortId | null {
  for (const p of NAMES) if (text.includes(p.name)) return p.id;
  return null;
}

/**
 * The port a log entry is about: its `port` field when it carries a known one, otherwise (an entry
 * from an older save) the first port its text names. Null for a line about no place.
 */
export function portOfLog(entry: Pick<LogEntry, 'port' | 'text'>): PortId | null {
  if (entry.port !== undefined) return PORT_BY_ID[entry.port] ? entry.port : null;
  return typeof entry.text === 'string' ? portNamedIn(entry.text) : null;
}
