/** What the dale sounds like (game/sound.ts), and the switch for it. */
import type { RefObject } from 'react';
import type { GameState } from '../sim/types';
import type { DaleHandle } from './Dale';

export function Sound(_: { state: GameState; dale: RefObject<DaleHandle | null>; /** Time stands still. */ still: boolean; /** Ticks a second against Normal. */ pace: number }) { return null; }
export function SoundToggle(_: { small?: boolean }) { return null; }
