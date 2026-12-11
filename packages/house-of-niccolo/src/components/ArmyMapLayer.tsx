/**
 * The armies on the map (sim/armies.ts, Story and Free play): a battle the player's company fought in
 * the last few days, drawn where it was fought (a city, or the middle of the road for an ambush or a
 * hunt) as both sides' banners over crossed swords in a cloud of dust; and a pennant over each city
 * where one of the house's condotte is to be served.
 *
 * The skirmish moves on the map's beat (`data-b2` on the live map's group, MapView's useUnitBeat):
 * smoke puffs and a sword's swing in two poses. With motion off or reduced there is no beat and the
 * marker stands still. Nothing here takes a click: the units and the towns under it keep theirs.
 */
import { memo } from 'react';
import type { Battle, Contract, GameState } from '../sim/types';

/** Battles stay on the map this many days. */
export const BATTLE_MARK_DAYS = 4;

type Pt = [number, number];

/**
 * A battle in a city is drawn in the fields to the town's left, clear of its houses, its name below
 * and the house's own banners on its right; one on the road, on the road.
 */
const BattleMark = memo(function BattleMark({ b, at, q, age, r }: { b: Battle; at: Pt; q: number; age: number; r: number }) {
  const mine = `var(--map-house-${b.a.house ?? 'player'})`;
  const theirs = b.b.house ? `var(--map-house-${b.b.house})` : 'var(--map-battle-foe)';
  // The beaten side's banner leans; a withdrawal leans the house's too.
  const leanA = b.result === 'won' ? 0 : -24;
  const leanB = b.result === 'lost' || b.result === 'withdrew' ? 0 : 24;
  return (
    <g className={`map-battle is-${b.result}`} data-battle-mark={b.id}
      transform={`translate(${at[0]} ${at[1]}) scale(${q})${b.road ? '' : ` translate(${-(r + 22)} ${-r * 0.2})`} scale(1.3)`}
      opacity={age <= 1 ? 1 : 1 - (age - 1) * 0.2} pointerEvents="none">
      <ellipse cx={0} cy={4} rx={20} ry={7} className="map-battle-dust" />
      <g className="map-battle-puffs">
        <circle cx={-9} cy={-1} r={4.5} className="map-battle-puff p-a" />
        <circle cx={8} cy={0} r={5} className="map-battle-puff p-a" />
        <circle cx={-3} cy={-4} r={5.5} className="map-battle-puff p-b" />
        <circle cx={11} cy={-5} r={4} className="map-battle-puff p-b" />
      </g>
      <g transform={`translate(-13 3) rotate(${leanA})`}>
        <path d="M0 0V-22" className="map-battle-pole" />
        <path d="M1 -21H13L9.5 -16.5L13 -12H1Z" fill={mine} className="map-battle-flag" />
      </g>
      <g transform={`translate(13 3) rotate(${leanB})`}>
        <path d="M0 0V-22" className="map-battle-pole" />
        <path d="M-1 -21H-13L-9.5 -16.5L-13 -12H-1Z" fill={theirs} className="map-battle-flag" />
      </g>
      <g className="map-battle-swords" transform="translate(0 -9)">
        <g className="map-battle-sword s-a"><path d="M-7 7L6 -6" className="map-battle-blade" /><path d="M-8 3L-3 8" className="map-battle-hilt" /></g>
        <g className="map-battle-sword s-b"><path d="M7 7L-6 -6" className="map-battle-blade" /><path d="M8 3L3 8" className="map-battle-hilt" /></g>
      </g>
    </g>
  );
});

function ContractPennant({ c, at, q, r }: { c: Contract; at: Pt; q: number; r: number }) {
  return (
    <g className="map-condotta" data-contract-mark={c.id} transform={`translate(${at[0]} ${at[1]}) scale(${q}) translate(${-r * 0.6 - 3} ${-r * 0.45})`} pointerEvents="none">
      <path d="M0 6V-14" className="map-battle-pole" />
      <path d="M1 -14H12L8.5 -10L12 -6H1Z" className="map-condotta-flag" />
      <path d="M3.5 -12.5L8 -7.5M8 -12.5L3.5 -7.5" className="map-condotta-x" />
    </g>
  );
}

/** The layer: recent battles and the house's condotte. `place` finds a battle's point on the sheet. */
export function ArmyMapLayer({ s, q, place, cityAt, cityR }: {
  s: GameState;
  q: number;
  place: (b: Battle) => Pt;
  cityAt: (id: string) => Pt;
  cityR: (id: string) => number;
}) {
  const recent = (s.battles ?? []).filter(b => s.day - b.day < BATTLE_MARK_DAYS);
  // One mark a place: the newest battle there.
  const seen = new Set<string>();
  const marks = recent.filter(b => {
    const k = b.road ? `${b.road[0]}|${b.road[1]}` : b.city;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const mine = s.contracts.filter(c => c.holder === 'player' && c.status === 'taken');
  const cities = [...new Set(mine.map(c => c.city))];
  if (!marks.length && !cities.length) return null;
  return (
    <g className="map-armies">
      {cities.map(id => {
        const c = mine.find(x => x.city === id)!;
        return <ContractPennant key={id} c={c} at={cityAt(id)} q={q} r={cityR(id)} />;
      })}
      {marks.map(b => <BattleMark key={b.id} b={b} at={place(b)} q={q} age={s.day - b.day} r={cityR(b.city)} />)}
    </g>
  );
}
