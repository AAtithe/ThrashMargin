/**
 * Rebindable keys (2026-12-10). The battle's single-letter commands can be moved to other keys, for
 * left-handed play and other keyboard layouts; stored in this browser under `fl_keys`.
 *
 * How it works: the battle's key handler reads every key through `remapKey` first. A key the player
 * bound to a command reads as that command's default key; a command's default key, once its command
 * is bound elsewhere, reads as nothing (so pressing it does not run the command twice over). Every
 * other key passes through unchanged, so build keys, groups and arrows are untouched unless the
 * player binds a command onto one of them, which the panel warns about.
 */
export interface KeyCommand {
  id: string;
  label: string;
  /** The default key, lower case, as the handler in GameScreen.tsx tests it. */
  key: string;
}

export const KEY_COMMANDS: KeyCommand[] = [
  { id: 'attack', label: 'Attack-move', key: 'a' },
  { id: 'stop', label: 'Stop', key: 's' },
  { id: 'pause', label: 'Pause', key: 'p' },
  { id: 'home', label: 'Jump to the Command Yard', key: 'h' },
  { id: 'repair', label: 'Repair the selected structure', key: 'g' },
  { id: 'mute', label: 'Sound on or off', key: 'm' },
  { id: 'command', label: "The selection's own command (Deploy, a hero's ability)", key: 'f' },
  // heroes:F1. The field General's orders (Generals on): Hold the line, Charge, Rally.
  { id: 'genHold', label: 'General: Hold the line', key: '[' },
  { id: 'genCharge', label: 'General: Charge', key: ']' },
  { id: 'genRally', label: 'General: Rally', key: '\\' },
  // fireline-heroes-design.md U2.1. V is also the fourth hero where heroes are in play; there the hero
  // keeps it while a fourth hero stands, and V opens the tree otherwise.
  { id: 'techtree', label: 'Open the tech tree', key: 'v' },
];

/** Keys a command may not take: modifiers, the arrows, digits (groups) and the handler's fixed keys. */
const FIXED = new Set(['escape', 'tab', ' ', 'delete', 'home', '?', '`', '.', 'enter', 'shift', 'control', 'alt', 'meta']);
export const BUILD_KEY_SET = new Set(['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'j', 'k', 'l', 'b', 'n', 'd', ';']);
const KEY = 'fl_keys';

export type KeyBindings = Record<string, string>;

/** Whether a key may be bound to a command: one printable character, not a digit or a fixed key. */
export function bindable(key: string): boolean {
  const k = key.toLowerCase();
  return k.length === 1 && !/[0-9]/.test(k) && !FIXED.has(k);
}

export function readBindings(): KeyBindings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    const out: KeyBindings = {};
    if (raw && typeof raw === 'object')
      for (const c of KEY_COMMANDS) if (typeof raw[c.id] === 'string' && bindable(raw[c.id]) && raw[c.id] !== c.key) out[c.id] = raw[c.id].toLowerCase();
    return out;
  } catch {
    return {};
  }
}

export function writeBindings(b: KeyBindings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    // Private browsing: kept for this page only.
  }
  cache = { ...b };
}

let cache: KeyBindings | null = null;

/** The key the handler should see for a pressed key (lower case). */
export function remapKey(pressed: string, b: KeyBindings = cache ?? (cache = readBindings())): string {
  for (const c of KEY_COMMANDS) if (b[c.id] === pressed) return c.key;
  for (const c of KEY_COMMANDS) if (c.key === pressed && b[c.id] && b[c.id] !== pressed) return '';
  return pressed;
}

/** The key a command is on now. */
export const keyFor = (id: string, b: KeyBindings = cache ?? (cache = readBindings())): string => b[id] ?? KEY_COMMANDS.find(c => c.id === id)?.key ?? '';

/** What a key would clash with, for the panel: another command, or a build key. */
export function clashOf(id: string, key: string, b: KeyBindings): string | null {
  const k = key.toLowerCase();
  for (const c of KEY_COMMANDS) if (c.id !== id && keyFor(c.id, b) === k) return c.label;
  if (BUILD_KEY_SET.has(k)) return 'a build key (it will no longer build)';
  if (['z', 'x', 'c', 'v'].includes(k) && !(id === 'techtree' && k === 'v')) return 'a hero key';
  return null;
}
