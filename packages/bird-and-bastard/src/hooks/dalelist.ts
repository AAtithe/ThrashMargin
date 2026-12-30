/** The list of dales as the lobby shows it, and where this browser keeps its own. */
export interface SaveMeta {
  id: string;
  name: string;
  /** The year the dale has reached. Called `turn` to match every other game's lobby. */
  turn: number;
  status: string;
  savedAt: number;
}

export const INDEX_KEY = 'bird_saves';
export const stateKey = (id: string) => `bird_save_${id}`;

export function readIndex(): SaveMeta[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function newId(): string {
  // Not part of the game's dice: an id only names the save.
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
