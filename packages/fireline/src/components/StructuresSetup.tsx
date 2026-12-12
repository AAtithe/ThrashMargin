import type { ReactNode } from 'react';
import type { SkirmishSetup } from '../sim/rules';
import { Label } from './ui';

/**
 * Round 7 (fireline-round7-structures.md): the lobby's two structure options, Structure upgrades and
 * Strategic structures. Both Off or On, both greyed on standard tech (normaliseSetup turns them off
 * there), both on for a new skirmish.
 */

function upgradesNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced') return 'Advanced tech only.';
  if (!setup.structureUpgrades) return 'Off: every structure stays as built.';
  return 'On: turrets, Generators, Refineries, Barracks, War Factories, sensors and the Command Yard can be raised a level. The work costs credits and time, and the structure takes a quarter more damage until it is done.';
}

function strategicNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced') return 'Advanced tech only.';
  if (!setup.strategicBuildings) return 'Off: no Bunkers, Supply Caches, Intelligence Centres or Decoys.';
  return 'On: Fortified Bunkers to shelter infantry, Supply Caches to mend troops far from home, an Intelligence Centre to read the enemy, and Decoys to draw their fire.';
}

function Toggle({ label, testid, on, disabled, onPick, note }: { label: string; testid: string; on: boolean; disabled: boolean; onPick: (on: boolean) => void; note: ReactNode }) {
  return (
    <div className="fl-setup-field" data-testid={`${testid}-field`} data-disabled={disabled ? '1' : '0'}>
      <Label>{label}</Label>
      <div className="fl-seg" role="radiogroup" aria-label={label}>
        {[false, true].map(v => (
          <button key={v ? 'on' : 'off'} type="button" role="radio" aria-checked={!disabled && on === v} disabled={disabled} data-testid={`${testid}-${v ? 'on' : 'off'}`} onClick={() => onPick(v)}>
            {v ? 'On' : 'Off'}
          </button>
        ))}
      </div>
      <p className="fl-setup-note">{note}</p>
    </div>
  );
}

/** What the High tiers field does (2026-11-28; src/sim/hightiers.ts). */
function highTiersNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced') return 'Advanced tech only.';
  if (!setup.highTiers) return 'Off: tier three is the top of the tree.';
  return 'Tier three adds the Outrider, Mechanised Infantry, Vanguard and Scout Drone. Tier four, Battlefield Command (three upgrades researched first): the Rotary Cannon, Sea Commando, Strike Drone and Pathfinder. Tier five, the Reactor Complex (five upgrades): the Atomic Tank, the Stratos, which nothing can shoot down, and the Shadow Bomber.';
}

/** What the Air Command field does (round 9, fireline-round9-air.md; src/sim/aircommand.ts). */
function airCommandNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced' || setup.research !== 'lines') return 'Advanced tech with development lines only.';
  if (!setup.airCommand) return 'Off: the Helipad is the whole air force.';
  return 'On: an Air Command research line. Jet engines bring the Airfield and the Strike Fighter, Radar networks the Radar Station, SAM Site, Mobile SAM and Warhawk, and the third mark a doctrine: Air superiority or Electronic warfare (the Jammer). Bombers then wait for Air frames, the Heavy Bomber for Avionics and the Interceptor for Jet engines. An Airfield grants the Air strike.';
}

/** What the Infantry Command field does (round 10, fireline-round10-infantry.md; src/sim/infantry.ts). */
function infantryCommandNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced' || setup.research !== 'lines') return 'Advanced tech with development lines only.';
  if (!setup.infantryCommand) return 'Off: infantry fights in the open, as before.';
  return 'On: an Infantry Command research line. Infantry take cover beside woods, rock and ruins, dig in when they stand still, and are pinned down by machine guns and mortars. Field training brings the Infantry School, the Marksman and the Machine Gun Team; Entrenching tools digging in, the AT Team and the Mortar Team; the third mark a doctrine: Assault (the Shock Trooper) or Hold the line. The Sapper, Vanguard and Sea Commando then wait for the line. The School grants the Rangers.';
}

/** What the Naval Command field does (round 12, fireline-round12-naval.md; src/sim/navalcommand.ts). */
function navalCommandNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced' || setup.research !== 'lines') return 'Advanced tech with development lines only.';
  if (!setup.navalCommand) return 'Off: ships fight as before.';
  return 'On: a Naval Command research line. Damaged ships patch themselves up at sea, and Landing Craft riders sunk near a beach swim ashore. Dry docks brings the Dry Dock (a second naval line, the only one for capital ships), the Frigate (anti-air) and the Coastal Gun; Naval strike the Cruiser, the Minesweeper (sea mines) and Shore bombardment; the third mark a doctrine: Wolf packs or Fleet gunnery. The Submarine and the Battleship then wait for research, and the Battleship comes only from a Dry Dock. Plays on maps with open sea.';
}

/** What the Armour Command field does (round 11, fireline-round11-vehicles.md; src/sim/armour.ts). */
function armourCommandNote(setup: SkirmishSetup): string {
  if (setup.tech !== 'advanced' || setup.research !== 'lines') return 'Advanced tech with development lines only.';
  if (!setup.armourCommand) return 'Off: vehicles fight as before, with no facing armour.';
  return 'On: an Armour Command research line. Vehicles take less in front and more in the rear, so flanks pay; costly vehicles leave wrecks. Heavy assembly brings the Armour Works, the Tank Destroyer and Side skirts; Combat engineering the Pioneer (mines and wreck recovery) and the Smoke screen; the third mark a doctrine: Breakthrough or Hull-down. The APC and the Mortar Carrier are open from the start; the Flame Tank, Missile Carrier, Bastion, Stealth Tank, Railgun Tank, Rotary Cannon and Atomic Tank then wait for research, and the heaviest come only from an Armour Works.';
}

export function StructuresSetup({ value, set }: { value: SkirmishSetup; set: (patch: Partial<SkirmishSetup>) => void }) {
  const adv = value.tech === 'advanced';
  return (
    <>
      <Toggle label="Structure upgrades" testid="upgrades" on={!!value.structureUpgrades} disabled={!adv} onPick={v => set({ structureUpgrades: v })} note={upgradesNote(value)} />
      <Toggle label="Strategic structures" testid="strategic" on={!!value.strategicBuildings} disabled={!adv} onPick={v => set({ strategicBuildings: v })} note={strategicNote(value)} />
      {/* High tiers (2026-11-28; src/sim/hightiers.ts). */}
      <Toggle label="High tiers" testid="hightiers" on={!!value.highTiers} disabled={!adv} onPick={v => set({ highTiers: v })} note={highTiersNote(value)} />
      {/* Air Command (round 9; src/sim/aircommand.ts). */}
      <Toggle label="Air Command" testid="aircommand" on={!!value.airCommand} disabled={!adv || value.research !== 'lines'} onPick={v => set({ airCommand: v })} note={airCommandNote(value)} />
      {/* Infantry Command (round 10; src/sim/infantry.ts). */}
      <Toggle label="Infantry Command" testid="infantrycommand" on={!!value.infantryCommand} disabled={!adv || value.research !== 'lines'} onPick={v => set({ infantryCommand: v })} note={infantryCommandNote(value)} />
      {/* Armour Command (round 11; src/sim/armour.ts). */}
      <Toggle label="Armour Command" testid="armourcommand" on={!!value.armourCommand} disabled={!adv || value.research !== 'lines'} onPick={v => set({ armourCommand: v })} note={armourCommandNote(value)} />
      {/* Naval Command (round 12; src/sim/navalcommand.ts). */}
      <Toggle label="Naval Command" testid="navalcommand" on={!!value.navalCommand} disabled={!adv || value.research !== 'lines'} onPick={v => set({ navalCommand: v })} note={navalCommandNote(value)} />
    </>
  );
}
