import { CHARACTER_IDS, CHARACTERS } from '../sim/characters';
import { DROP_VALUE, RELIEF_HOLD_TICKS } from '../sim/events';
import type { CSSProperties, ReactNode } from 'react';
import { INFANTRY_UPKEEP, UPKEEP_GRACE, VEHICLE_UPKEEP } from '../sim/upkeep';
import { SNATCH_HP_SHARE, SNATCH_SPEED, SNATCH_TICKS } from '../sim/rules';
import { HIJACK_GUARD_RANGE, HIJACK_MAX_COST, HIJACK_STILL_TICKS, HIJACK_TICKS, TRAP_DAMAGE, TRAP_MAX, TRAP_RADIUS, TRAP_TICKS } from '../sim/rules';
import { AI_BRIDGE_WAVE, BRIDGE_REPAIR_TICKS, PAINT_COOLDOWN, PAINT_RANGE, PAINT_SALVO_TICKS, PAINT_SHELL_DAMAGE, PAINT_SHELLS, PAINT_TICKS } from '../sim/rules';
import { ASSEMBLY_ALLOYS, ASSEMBLY_PARTS, ASSEMBLY_RUBBER, ASSEMBLY_TICKS, KITCHEN_FOOD, KITCHEN_FUEL, KITCHEN_RATIONS, PARTS_SHARE, PLANTATION_HOLD, PLANTATION_TICKS, REPAIR_PARTS_SHARE, SYNTH_FUEL, SYNTH_TICKS } from '../sim/rules';
import { CHARGE_HQ_CHARGES, CHARGE_HQ_SHARE, CHARGE_PLANT_TICKS, CHARGE_SPOT_RANGE, COMMANDO_SATCHELS, DEFUSE_TICKS, DETONATE_RANGE, ENGINEER_STRUCT_REPAIR, ENGINEER_SWEEP_TICKS, SATCHEL_REFILL_TICKS } from '../sim/rules';
// heroes:E3.
import { RIG_BLAST, RIG_DEFUSE_TICKS, RIG_MAX, RIG_RADIUS, RIG_SEARCH_TICKS, RIG_SPOT_RANGE, RIG_TICKS } from '../sim/rules';
// heroes:E4.
import { FIELDWORKS_LENGTH, FIELDWORKS_TICKS } from '../sim/rules';
// heroes:E5.
import { DISMANTLE_REFUND, DISMANTLE_TICKS } from '../sim/rules';
// heroes:E6.
import { DETONATE_BLAST, DETONATE_VALUE, RIG_DETONATE_RADIUS, RIG_FRIENDLY_TRUST } from '../sim/rules';
import { ACE_WHEEL_RANGE, ACE_RAM_RANGE, ACE_RAM_SELF, ACE_RAM_SHARE, ACE_RAM_STUN_TICKS, ACE_STAND_AT, ACE_STAND_HEAL, ACE_STAND_MUL, ACE_STAND_TICKS, ACE_DUEL_MARKS, ACE_DUEL_MUL, ACE_DUEL_RANGE, ACE_GRUDGE_MUL, ACE_SENSE_RANGE, KESSEL_MARKS_PER_RETURN, ACE_PLATOON_LEADERLESS_TICKS, ACE_PLATOON_MAX, ACE_PLATOON_RANGE, ACE_PLATOON_RELOAD, ACE_AFOOT_HP, ACE_AFOOT_SPOT, ACE_CAPTURE_TICKS, ACE_REMOUNT_COST, ACE_REMOUNT_RANGE, ACE_REMOUNT_TICKS, ACE_DREAD_MARKS, ACE_DREAD_RADIUS, ACE_DREAD_RELOAD, ACE_GIVEAWAY_HITS, ACE_GIVEAWAY_TICKS, ACE_MARKS_MAX, ACE_REPAINT_TICKS, ACE_SHOWN_TICKS } from '../sim/rules';
import { ASSASSIN_COOLDOWN_MUL, DEBRIEF_TICKS, FORGED_TICKS, SPY_BLOWN_TICKS, SPY_SABOTAGE_TICKS, SPY_SPOT_RANGE, TURN_COOL, TURN_EXPOSED, TURN_TICKS, TURN_TRUST } from '../sim/rules';
import { GROWING_TICKS, HOARD_DECAY, HOARD_FREE, LEAN_ROT, SEASON_YEAR } from '../sim/seasons';
import { Link } from 'react-router-dom';
import PortalNav from '../components/PortalNav';
import { Button, ManualSection as Section, bodySmall, manualSlug as slug } from '../components/ui';
import { iconFor } from '../game/icons';
import { Controls } from './GameScreen';
import { listedCost, statsOf } from '../game/Sidebar';
import { TECH_TEXT, techText } from '../components/SkirmishSetup';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { GeneralsPanel } from '../components/Generals';
// round7:structures.
import { StructuresHelp } from './StructuresHelp';
import {
  CITY_BEAT,
  CITY_CLAIM_PER_LEVEL,
  CITY_DISTRICTS_BASE,
  CITY_DISTRICTS_PER_LEVEL,
  CITY_FOUNDED_POP,
  CITY_FOUNDING_COST,
  CITY_GAP,
  SITE_MAX_CREW,
  CITY_BUILDERS,
  CITY_LEVEL_POP,
  CITY_START_POP,
  MAP_SIZE_NAMES,
  MAP_SIZE_TILES,
  MAP_SIZES,
  ROUTE_COST,
  TOWN_HOUSING,
  TOWN_INCOME,
  TREATY_MINUTES,
} from '../sim/rules';
// heroes:ransom.
import { RANSOM, RANSOM_CEASEFIRE_TICKS, RANSOM_HERO_BASE, RANSOM_HERO_LEVEL, RANSOM_OFFER_TICKS, RANSOM_RESERVE } from '../sim/rules';
import { AMBUSH_RANGE, ARC_FRONT, ARC_REAR, REVERSE_SPEED, WRECK_MIN_COST } from '../sim/rules';
import { BOMBARD_REACH, DC_CAP, DC_QUIET_TICKS, SEAMINE_DAMAGE } from '../sim/rules';
import { BREACH_RADIUS, DESIGNATE_RADIUS, DISMOUNT_TICKS, MELTDOWN_RADIUS, TIER3_HIGH_AI_TICKS, TIER4_AI_TICKS, TIER5_AI_TICKS } from '../sim/rules';
import {
  AIR_LOAD_FUEL,
  ALLOY_STORE_BASE,
  ALLOY_STORE_PER_FOUNDRY,
  ALLOY_VALUE,
  FOUNDRY_ALLOYS,
  FOUNDRY_CREDITS,
  FOUNDRY_FUEL,
  FOUNDRY_RESERVE,
  FOUNDRY_TICKS,
  FUEL_STORE_BASE,
  FUEL_STORE_PER_WELL,
  FUEL_WELL_ORE,
  FUEL_WELL_REACH,
  FUEL_WELL_TICKS,
  INDUSTRY_AIR_FUEL_SHARE,
  INDUSTRY_ALLOY_SHARE,
  INDUSTRY_START_ALLOYS,
  INDUSTRY_START_FUEL,
  REFINERY_HOLD,
  SUPPLY_FLOW_CREDITS,
  SUPPLY_FLOW_GOODS,
  SUPPLY_LINK_RANGE,
  SUPPLY_SERVE_RANGE,
  SUPPLY_TICKS,
  WELL_HOLD,
  CLAIM_RADIUS,
  FARM_TICKS,
  INFANTRY_FOOD,
  FOOD_TICKS,
  QUARTERS_FOOD,
  MUNITIONS_ALLOYS,
  MUNITIONS_FUEL,
  MUNITIONS_MADE,
  MUNITIONS_TICKS,
  MUNITION_UNITS,
  START_MUNITIONS,
  TRUCK_CREDITS,
  TRUCK_FUEL,
  TECHNICIANS_PER_CENTRE,
  TECH_CREW,
  PROJECTS,
  PROJECT_ORDER,
  CREW,
  CREW_ORDER,
  HOUSING,
} from '../sim/rules';
// round6:B. Heroes in free play: its panel's numbers.
import { HERO_ACADEMY, HERO_RECRUIT_COST, HERO_RECRUIT_TICKS, HERO_REVIVE_SHARE, HERO_REVIVE_TICKS } from '../sim/rules';
import {
  AIR_MENU,
  NAVAL_MENU,
  BUILD_MENU,
  BUILDINGS,
  HERO_ABILITY,
  HERO_KINDS,
  INFANTRY_MENU,
  MAP_TYPE_BLURBS,
  MAP_TYPE_NAMES,
  MAP_TYPES,
  MISSILE_DAMAGE,
  POWERS,
  SKIRMISH_POWERS,
  STANDARD_TECH,
  TICKS_PER_SECOND,
  UNITS,
  VEHICLE_MENU,
  type BuildingKind,
  type SupportPower,
  type UnitKind,
} from '../sim/rules';
import { FONT, UI } from '../theme';
// round6:A. Two armies (fireline-round6-design.md, workstream A): its panel.
import ArmiesPanel from './ArmiesPanel';
import { CITY_BUILDING_SPECS, LENGTH_PRESETS, PRESETS } from '../planet/rules';
import { CITY_BUILDINGS } from '../planet/types';
// round5:D. Neutral sites and tier three (fireline-round5-design.md, workstream D).
import {
  DERRICK_INCOME,
  DERRICK_TICKS,
  HOSPITAL_HEAL,
  HOSPITAL_RANGE,
  HOSPITAL_TICKS,
  RELAY_RADIUS,
  SITE_CAPTURE_RANGE,
  SITE_CAPTURE_TICKS,
  SITE_KINDS,
  SITES,
  SITES_PER_SIDE,
  STEALTH_DETECT_RANGE,
  RADAR_RANGE,
  JAM_RADIUS,
  COVER_TAKEN,
  DIG_TAKEN,
  DIG_TICKS,
  FIELD_TRAINING_HP,
  HOLD_DIG_TAKEN,
  HOLD_DIG_TICKS,
  SUPPRESS_RELOAD,
  SUPPRESS_SPEED,
  STEALTH_REVEAL_TICKS,
} from '../sim/rules';

/** The rules, generated from the same tables the simulation reads, so they cannot drift apart. */
export default function HowToPlay() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav />
      <main className="fl-d-manual">
        <header className="fl-d-manual-head">
          <Link to="/" style={{ textDecoration: 'none' }}>
            <Button tone="quiet">← Back to the lobby</Button>
          </Link>
          <p className="fl-d-manual-eyebrow">Field manual</p>
          <h1 className="fl-d-manual-title">HOW TO PLAY FIRELINE</h1>
          <p className="fl-d-manual-lede">
            Everything on this page is read from the same tables the battle runs on, so the numbers are always the live ones.
          </p>
        </header>
        <nav className="fl-d-manual-index" aria-label="On this page">
          <span className="fl-d-sect">On this page</span>
          <ol>
            {SECTIONS.map(t => (
              <li key={t}>
                <a href={`#${slug(t)}`}>{t}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="fl-d-manual-body">

        <Section title="The first five minutes">
          <ol style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Click <strong>Build</strong> (or press <kbd>`</kbd>), then <strong>Generator</strong>. When it says Ready, click it again and
              place it on open ground near your Command Yard.
            </li>
            <li>Build a <strong>Refinery</strong> close to the nearest ore. It comes with a hauler, which starts work by itself.</li>
            <li>Add a <strong>Barracks</strong> for infantry, then a <strong>War Factory</strong> for vehicles. Keep power ahead of demand with more Generators.</li>
            <li>A second refinery and hauler roughly doubles your income. Ore regrows slowly, but fields do run thin.</li>
            <li>Put a <strong>Gun Turret</strong> or two on the side facing the enemy. The first attack comes after a few minutes.</li>
            <li>Build a <strong>Comms Uplink</strong> to bring the radar online and unlock artillery. Then go and find their base.</li>
          </ol>
        </Section>

        <Section title="The rules that matter">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>Everything is paid for when you queue it, and refunded in full if you cancel (right-click its button).</li>
            <li>One structure is built at a time. Infantry and vehicles each have their own queue of up to five.</li>
            <li>New structures must go within four tiles of one you already own, on clear ground, not on ore.</li>
            <li>
              <strong>Power:</strong> when demand passes supply, all production runs at half speed, turrets fire half as fast and
              the radar goes dark. Damaged generators make less.
            </li>
            <li>Selling returns half the cost, less for a damaged structure. Repair costs credits as it goes.</li>
            <li>Units guard where they stand and return fire. Attack-move (A) makes them fight their way to a point; a plain move does not stop to fight.</li>
            <li>
              A unit stuck where no order frees it can be dismissed: select it and press <strong>Disband</strong> (or Delete). It leaves
              for good and nothing is paid back; heroes, Generals and loaded carriers cannot be disbanded.
            </li>
            <li>
              Each Barracks, War Factory, Helipad and Naval Yard is a production line of its own, with five queue places. Two
              Barracks train two soldiers at once, each walking out of its own door, and take ten in the queue. Losing one, or a
              Spy stopping it, stops only its line. Structures are still built one at a time.
            </li>
            <li>You win when the enemy has no structures left, and lose when you have none.</li>
          </ul>
        </Section>

        <Section title="Playing faster">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              <kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> <kbd>R</kbd> <kbd>T</kbd> <kbd>Y</kbd> press the build buttons of the open list in order;
              with advanced tech the list runs on to <kbd>U</kbd> <kbd>I</kbd> <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> <kbd>B</kbd> <kbd>N</kbd> <kbd>D</kbd>. Each button shows its letter. <kbd>Tab</kbd> moves to the next list. Hold <kbd>Shift</kbd> to queue five infantry or
              vehicles in one go.
            </li>
            <li>Hover any build button, or a unit or structure in the selection panel, for its full card: cost, build time, armour, weapon, range, reload and speed.</li>
            <li>
              When your base or a hauler is hit, the radar pings the spot (even while the radar itself is offline) and a chip
              appears on the battlefield. <kbd>Space</kbd> jumps the view there.
            </li>
            <li>A red banner on the battlefield means power is short. Build a Generator before anything else.</li>
          </ul>
        </Section>

        <Section title="Setting up a skirmish">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              <strong>Battlefield.</strong> Pick a map type, or Random to let the seed choose. Each card in the lobby shows the
              real map for the current seed, so you see the layout before you deploy; <strong>New map</strong> draws another.
              Every map is mirrored, so both sides get the same ground and the same ore.
            </li>
            <li>
              <strong>Tech level.</strong> {TECH_TEXT.standard.name}: {TECH_TEXT.standard.text} {TECH_TEXT.advanced.name}:{' '}
              {techText('advanced')}
            </li>
            <li>
              <strong>Starting credits</strong> are the same for both sides. <strong>Ore</strong> sets how rich the fields are:
              poor fields run dry quickly, rich ones are denser and wider.
            </li>
            <li>
              <strong>Commander character</strong> (Varied by default): each computer commander fights in one of five ways, drawn
              from the seed. {CHARACTER_IDS.map(c => `${CHARACTERS[c].name}: ${CHARACTERS[c].line}`).join(' ')} You are told which once
              it first attacks or raids; scouting tells you sooner. The after-action review says what beats it.
            </li>
            <li>
              <strong>Battlefield events</strong> (on by default): from about the fifth minute, every six to eight minutes, one of three.
              A <em>supply drop</em> puts a crate per side near the middle, {DROP_VALUE.toLocaleString('en-GB')} credits and rising to the
              first ground unit to reach it. An <em>ore strike</em> opens a fresh field in each side&apos;s forward ground. A{' '}
              <em>relief column</em> joins whoever holds the beacon at the middle with armed units, unopposed, for{' '}
              {RELIEF_HOLD_TICKS / 10} seconds. Each is announced, marked on the map and the minimap, and the computer races for them too.
            </li>
          </ul>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {MAP_TYPES.map(t => (
              <div key={t} style={{ ...tile, flexDirection: 'column', gap: 4 }}>
                <strong style={{ fontSize: '0.88rem' }}>{MAP_TYPE_NAMES[t]}</strong>
                <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>{MAP_TYPE_BLURBS[t]}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Advanced tech">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              The build window gains an Air tab and a longer tree. Items marked <span style={advBadge}>Advanced</span> below appear only
              with advanced tech; the computer builds from the same list.
            </li>
            <li>
              <strong>Medics</strong> heal hurt infantry near them and walk to the wounded. <strong>Grenadiers</strong> lob
              grenades over cover but cannot hit anything right beside them. <strong>Flame Tanks</strong> burn infantry and
              structures at short range. <strong>Missile Carriers</strong> outrange turrets but back away from anything that gets
              close. The <strong>Bastion</strong> is slow and enormous, and mends itself out of combat.
            </li>
            <li>
              <strong>Sandbag Walls</strong> are cheap and block movement. They do not extend your build area and do not count as
              structures for victory. A <strong>Repair Bay</strong> mends vehicles parked beside it, paid as it goes.
            </li>
            <li>
              <strong>Support powers</strong> come with structures and go when the last of them falls. Each charges first, then
              sits in the bar at the bottom of the battlefield: click it, then click the map.
            </li>
          </ul>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {(Object.entries(SKIRMISH_POWERS) as [SupportPower, BuildingKind][]).map(([p, b]) => (
              <div key={p} style={{ ...tile, flexDirection: 'column', gap: 4 }}>
                <strong style={{ fontSize: '0.88rem' }}>{POWERS[p].name}</strong>
                <span style={{ fontSize: '0.72rem', color: UI.textFaint, fontFamily: FONT.mono }}>
                  From a {BUILDINGS[b].name} · recharges in {duration(POWERS[p].cooldown)}
                </span>
                <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>
                  {POWERS[p].blurb}
                  {p === 'missile' && ` Up to ${MISSILE_DAMAGE} damage at the centre.`}
                </span>
              </div>
            ))}
          </div>
          <p style={{ ...bodySmall, margin: 0 }}>
            When the enemy launches a missile at you, a red banner counts down to impact and a red ring marks the target. Click
            the banner to jump there, and move everything you can out of the ring.
          </p>
        </Section>

        {/* round5:A. The build window (fireline-round5-design.md): its panel goes on the line below. */}
        <Section title="The build window">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Everything you can build is in the <strong>build window</strong>. Open it with the <strong>Build</strong> button in
              the sidebar or the <kbd>`</kbd> key; close it the same way, with <kbd>Esc</kbd>, or with its ×. The battle keeps
              running while it is open, and on a computer you can drag it by its title bar to wherever suits you.
            </li>
            <li>
              Each list is a <strong>tech tree</strong>: items in tiers from left to right, a line from each one to every structure
              it needs. A greyed item names what is missing under it. A structure from another list shows as a small box at the
              start of the tree.
            </li>
            <li>
              The letter keys work with the window open or closed, on the list the Build button names; <kbd>Tab</kbd> changes the
              list. A list's fifteenth item onwards has no key: click it in the tree.
            </li>
            {/* fireline-heroes-design.md section 6: the Tech tree button and the right bar that never scrolls. */}
            <li>
              The <strong>Tech tree</strong> button at the top of the right bar lights when something opens: it names what is new
              ("New: Tank"), says <strong>Research ready</strong> when a Research Lab first stands or an upgrade opens, and{' '}
              <strong>Lab idle</strong> when research ends with more on offer. Press it, or <kbd>V</kbd>, and the tree opens on
              the right on the advisor&apos;s suggestion, with why, and what was new. Opening it, looking at a list or queuing an
              item puts the light out.
            </li>
            <li>
              The right bar never scrolls. Under the radar, its tabs show the <strong>Selection</strong>, your{' '}
              <strong>Forces</strong> and, in modes with gauges, their <strong>Status</strong>; when a selection will not fit, it
              splits into Units, Orders and Info, and a long list turns pages.
            </li>
            <li>
              When a structure is ready and you pick it up, the window steps aside while you place it and comes back afterwards.
              Under the Build button, the <strong>production strip</strong> shows everything under way; click a ready structure
              there to place it, or anything else to cancel the last one queued.
            </li>
            <li>Once a Research Lab stands, the window gains a <strong>Research</strong> tab for upgrades.</li>
          </ul>
        </Section>
        {/* round5:B. Larger maps and long games: its panel goes on the line below. */}
        <Section title="Larger maps and long games">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Choose the <strong>Map size</strong> in the lobby. Standard is the original size; Large and Huge spread the bases
              further apart and lay out more ore, with a second field behind each base and more out on the flanks.
            </li>
            <li>
              {MAP_SIZES.map(z => `${MAP_SIZE_NAMES[z]}: ${MAP_SIZE_TILES[z][2]}, ${MAP_SIZE_TILES[z][3]} or ${MAP_SIZE_TILES[z][4]} tiles across for two, three or four sides.`).join(' ')}
            </li>
            <li>
              On Large and Huge maps a worked-out ore field grows back from its edges: while one tile of a field still holds
              ore, the empty tiles beside it slowly fill again. Nothing grows under a structure.
            </li>
            <li>
              The computer plays the long game on a larger map: it builds more refineries and turrets, waits longer before
              its first attack and sends bigger waves less often. Expect battles of 30 minutes to an hour.
            </li>
          </ul>
        </Section>
        {/* round5:C. Engineering vehicles: its panel goes on the line below. */}
        <Section title="Engineering vehicles">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Two unarmed vehicles from the War Factory, with advanced tech only. Neither appears in a campaign mission.
            </li>
            <li>
              The <strong>{UNITS.repairtruck.name}</strong> ({UNITS.repairtruck.cost} credits, needs a Repair Bay) mends the most
              damaged of your vehicles right beside it, free and a little faster than the Repair Bay. It never mends infantry,
              aircraft or itself. Left idle, it drives to a damaged vehicle nearby; select it and press <strong>Stay put</strong> to keep
              it where you parked it, and <strong>Roam</strong> to let it go looking again. The computer sends its own with its attack waves.
              Sent into an attack with fighting units, a Repair Truck (and a Medic) stops six tiles short of the target, on the side
              your force comes from, rather than driving into the fire; to leave support out of an order altogether, click its kind
              in the selection panel to take it out of the selection first.
            </li>
            <li>
              The <strong>{UNITS.basetruck.name}</strong> ({UNITS.basetruck.cost} credits, needs a Comms Uplink) drives anywhere
              and <strong>deploys</strong> where it stands into a <strong>{BUILDINGS.fieldyard.name}</strong>: select it and press{' '}
              <strong>Deploy</strong> (or F). It needs a clear 2x2 patch of open ground, but not near your base.
            </li>
            <li>
              A Field Yard is a second base. You may build within {BUILDINGS.fieldyard.buildRadius} tiles of it, and it works the
              Structures list, so you can keep building if your Command Yard falls. It counts as a structure for victory. Select it
              and press <strong>Pack up</strong> to turn it back into a truck, as long as something else of yours still stands.
              You may have three Field Yards and trucks at once.
            </li>
            <li>
              On large and huge maps the computer sends a Forward Base Truck to a distant ore field and builds a Refinery and a
              Gun Turret beside it.
            </li>
          </ul>
        </Section>
        {/* round5:D. Neutral sites and tier three: its panel goes on the line below. */}
        <SitesPanel />
        {/* round6:A. Two armies (fireline-round6-design.md): its panel goes on the line below. */}
        <ArmiesPanel />
        {/* round6:B. Heroes in free play: its panel goes on the line below. */}
        <FreeHeroesPanel />
        {/* round6:C. Generals: its panel goes on the line below. */}
        <GeneralsPanel />
        {/* Industry (2026-11-21): its panel goes on the line below. */}
        <IndustryPanel />
        {/* Supply lines (2026-11-21): its panel goes on the line below. */}
        <SupplyPanel />
        {/* Territory and workforce (2026-11-21): its panel goes on the line below. */}
        <TerritoryPanel />
        {/* round7:structures: structure upgrades and strategic structures. */}
        <StructuresHelp />
        {/* Advanced production (2026-11-22): its panel goes on the line below. */}
        <ProductionPanel />
        {/* round6:D. Formations and squads: its panel goes on the line below. */}
        <Section title="Formations and groups">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Select two or more units and press <strong>Line</strong>, <strong>Column</strong>, <strong>Wedge</strong> or{' '}
              <strong>Box</strong> beside the stance buttons (or press <kbd>.</kbd> to cycle through them). They form up where they
              stand and become a squad. From then on, any move you give exactly those units keeps the shape, turned to face the way
              you send them. <strong>None</strong> breaks the squad up.
            </li>
            <li>
              Tanks and other armour take the front, infantry the ranks behind, Medics and Repair Trucks the middle (the inside of a
              box), and artillery and unarmed vehicles the rear. A line puts every gun forward; a column fits roads and bridges; a
              wedge drives in with its armour at the tip; a box holds, with the support inside.
            </li>
            <li>
              A squad keeps pace: nobody outruns its slowest member, so it arrives together. One unit leads and the rest keep to
              their places beside it. Order some of a squad elsewhere and they leave it; a squad down to one unit is over.
            </li>
            <li>
              In an advanced-tech skirmish the computer does the same: its waves attack in a wedge and pull together into a box. A
              War for the Planet battle keeps the computer's old marching order, and its armies are all Meridian.
            </li>
            <li>
              Control groups (<kbd>Ctrl</kbd> + 1 to 9) are remembered for each battle in this browser. On a touch screen they are
              chips under the formation buttons: tap one to select the group, again to jump to it, and <strong>+ Group</strong> to
              make the selection the next group.
            </li>
          </ul>
        </Section>

        <Section title="Campaign">
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              Start a campaign in the lobby and name your Commander. The campaign map shows eight missions in order; each one
              you win opens the next. Click an open mission for its briefing, then <strong>Deploy</strong>.
            </li>
            <li>
              A mission is won by its <strong>objectives</strong> (top right of the battlefield), not by flattening the map. Bonus
              objectives are optional and earn a star each. Some missions have a time limit, shown beside the objectives.
            </li>
            <li>
              Your <strong>Commander</strong> earns experience from every mission, even a lost one, and gains a skill point with
              every rank. Spend them in the Commander panel on income, faster and cheaper production, tougher units and support
              powers.
            </li>
            <li>
              <strong>Heroes</strong> join as the campaign goes on. They level up from kills and carry their experience between
              missions. A hero who falls is out for the rest of the mission and starts the next one wounded, at half health.
            </li>
            <li>
              The hero bar sits at the bottom of the battlefield. <kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> select heroes one
              to four (press twice to jump to the hero). <kbd>F</kbd> uses the selected hero's ability; Infiltrate and Capture then
              want a click on an enemy structure, and the Commando's Detonate goes at once. Right-click or <kbd>Esc</kbd> cancels.
            </li>
            <li>
              The <strong>Spy</strong> needs no button: select him and right-click an enemy structure, and he walks there and slips
              inside, waiting beside it if Infiltrate is still recharging. In a War Factory he stops production for{' '}
              {seconds(SPY_SABOTAGE_TICKS)} and leaves forged orders (marked FORGED): the next vehicle it finishes in the{' '}
              {Math.round(FORGED_TICKS / 600)} minutes after that comes out on your side, paid for by them (two with your
              Intelligence Centre working), and drives for your yard through their base. Nothing sees him but an enemy Spy within{' '}
              {SPY_SPOT_RANGE} tiles or an enemy Intelligence Centre. Once he is spotted, or fires, his cover is blown for{' '}
              {seconds(SPY_BLOWN_TICKS)}: everyone sees him and the troops nearby turn on him. Your own Spy is your best guard
              against theirs: two Spies who meet unmask each other. Wherever he goes in he leaves a listening post
              (marked BUGGED): the ground round it stays in sight and its owner's research and production show in the
              Intelligence panel, until one of their Spies comes within {SPY_SPOT_RANGE} tiles of it or their
              Intelligence Centre covers it. Walk your own Spy round your base now and then to find theirs. Right-click an
              enemy hero or General instead and he follows him unseen and, once beside him with Infiltrate ready, kills him:
              Infiltrate then recharges {ASSASSIN_COOLDOWN_MUL} times as long and his cover is blown, so get him out. In a Grand War
              with Heroes on, a Spy who gets into a rival power's Command Yard turns its commander: a war between you becomes a
              ceasefire at once, its trust in you rises by {TURN_TRUST}, and for {Math.round(TURN_TICKS / 600)} minutes it
              wants war on you far less. The same power can be turned again {Math.round(TURN_COOL / 600)} minutes later. If
              they find his listening post in the Command Yard while the turn lasts, it ends and their trust falls by{' '}
              {TURN_EXPOSED}. An enemy Spy who falls within reach of your working Intelligence Centre is taken by its
              garrison and talks: every listening post his side has in your base is found, and the computer's next attack
              wave is shown to you, first the point where it gathers and then every unit in it, until that wave is spent or{' '}
              {Math.round(DEBRIEF_TICKS / 600)} minutes pass. Theirs works the same on yours.
            </li>
            <li>
              The <strong>Engineer</strong> and the <strong>Commando</strong> take the same right-click. Select the Engineer and
              right-click an enemy structure (not a Command Yard): he walks there and takes it over, waiting beside it if Capture
              is still recharging. Any wound, from a shot, a mine or a blast, breaks his grip and the capture must start again.
              Right-click one of your own damaged structures and he walks there and mends it, free, {ENGINEER_STRUCT_REPAIR * TICKS_PER_SECOND}{' '}
              health a second. Left standing beside your structures for {seconds(ENGINEER_SWEEP_TICKS)} he sweeps them: he finds
              an enemy listening post in one, voids forged orders in a War Factory, and defuses any enemy Commando's charge
              within {CHARGE_SPOT_RANGE} tiles of him, seen or not. Park him by your War Factory or Command Yard when he has
              nothing else to do; the computer's Engineer patrols its own that way.
            </li>
            {/* heroes:E3 begin. The Engineer's booby traps (engineers.ts). */}
            <li data-testid="howto-engineer-rigs">
              The <strong>Engineer</strong> booby-traps your structures. Right-click one of your own whole structures (not a
              Command Yard) with Capture ready: he rigs it in {seconds(RIG_TICKS)} beside it (a hit or a step stops him), and
              Capture recharges. You may keep {RIG_MAX} rigged at once; they are marked RIGGED. The enemy cannot see a rig
              unless their Engineer stands still within {RIG_SPOT_RANGE} tiles of it for {seconds(RIG_SEARCH_TICKS)}, looking, before
              he starts a capture. An enemy Engineer who captures without looking first, and so finishes a capture there,
              or an enemy Spy who goes in, sets it off: the structure is lost, every enemy unit within {RIG_RADIUS} tiles takes
              up to {RIG_BLAST} damage, and the Spy dies without learning anything. Their rigs work the same on you: an Engineer
              of yours finds one only if you walk him beside the structure and leave him standing there first; told to capture
              at once, he goes straight in. Once he has seen it he defuses it, in {seconds(RIG_DEFUSE_TICKS)}, then takes it. On
              Normal and Hard the computer's Engineer always looks first. The computer rigs the structures nearest its front, and its Spy keeps out of any its Engineer has found rigged.
            </li>
            {/* heroes:E3 end. */}
            {/* heroes:E4 begin. The Engineer's field works (engineers.ts). */}
            <li data-testid="howto-engineer-works">
              The <strong>Engineer</strong> raises field works. Select him alone and Ctrl + right-click your own ground (anywhere
              you could build a Sandbag Wall): he walks beside the spot and lays a line of {FIELDWORKS_LENGTH} Sandbag Walls
              across his way there, one every {seconds(FIELDWORKS_TICKS)}, free. Any other order stops him; a tile he cannot
              build on is skipped. The computer's Engineer lays one line in front of its Command Yard, toward you.
            </li>
            {/* heroes:E4 end. */}
            {/* heroes:E5 begin. Reverse engineering (engineers.ts). */}
            <li data-testid="howto-engineer-reverse">
              The <strong>Engineer</strong> takes captured structures apart. Right-click a War Factory, Barracks, Research Lab or
              Tech Centre your Engineer captured: he dismantles it in {seconds(DISMANTLE_TICKS)} beside it (a hit or a step stops
              him). A War Factory or Barracks of the other army puts its best vehicle or soldier that your army cannot field on
              your build list for the rest of the battle; in a campaign mission you keep its plans if you win. A Research Lab or
              Tech Centre pays back {Math.round(DISMANTLE_REFUND * 100)}% of its price and gives you one technology they have
              finished; anything with nothing to teach pays back the same share. A damaged one is mended first. The computer
              takes apart the labs it captures, and a War Factory or Barracks when it has its own.
            </li>
            {/* heroes:E5 end. */}
            {/* heroes:E6 begin. Detonating a rig (engineers.ts). */}
            <li data-testid="howto-engineer-detonate">
              A rig can also be the bait. While the Engineer who rigged a structure lives, select it and press{' '}
              <strong>Detonate</strong>: next moment it goes up with up to {DETONATE_BLAST} damage on everything within{' '}
              {RIG_DETONATE_RADIUS} tiles that is not yours. Capture their Refinery, rig it, let their army gather to take it
              back, and blow it. The computer does the same once {DETONATE_VALUE} credits of your army stand round one of its
              rigs. Allies are not spared: in a Grand War with diplomacy, an ally caught by your blast trusts you{' '}
              {RIG_FRIENDLY_TRUST} less.
            </li>
            {/* heroes:E6 end. */}
            <li>
              The <strong>Commando</strong> plants remote charges. Select him and right-click an enemy structure: he walks there
              and plants one, {seconds(CHARGE_PLANT_TICKS)} standing beside it (a hit or a step stops him). Shift-click more
              structures to plant on each in turn. He carries {COMMANDO_SATCHELS} satchels (the hero bar counts them) and gets
              one back every {seconds(SATCHEL_REFILL_TICKS)}; with none left he shoots like any soldier. A charge has no fuse:
              press Detonate (<kbd>F</kbd>, or the button in the selection panel) and every charge of his within{' '}
              {DETONATE_RANGE} tiles goes off at once. One destroys a structure; a Command Yard loses{' '}
              {Math.round(CHARGE_HQ_SHARE * 100)}% of its health to each, and only {CHARGE_HQ_CHARGES} together bring it down. If
              he falls, or walks more than {DETONATE_RANGE} tiles from a charge, it is dead. Their charges on your base are
              hidden: you see one only with a unit of yours within {CHARGE_SPOT_RANGE} tiles of it or your working Intelligence
              Centre close by. Select infantry and right-click the structure carrying a charge you have seen: they walk to it
              and defuse it in {seconds(DEFUSE_TICKS)}, an Engineer at once. The computer plants two or three, then blows them as
              its attack arrives; keep troops among your structures and you will find them first. Talents: Short fuse brings
              each satchel back sooner, Extra satchel carries one more.
            </li>
            <li>
              <strong>Painting a target.</strong> Select the Commando on his own, press <kbd>G</kbd> and click a point within{' '}
              {PAINT_RANGE} tiles of him: he holds a beam on it for {seconds(PAINT_TICKS)}, standing still, and then{' '}
              {PAINT_SHELLS} shells of {PAINT_SHELL_DAMAGE} come down on it over {seconds(PAINT_SALVO_TICKS)}, while every artillery
              piece of yours with the point in range fires on it once, exactly there. Then {seconds(PAINT_COOLDOWN)} before he
              paints again. The beam is plain to any enemy who sees him or the point: a step, any wound, or smoke at either end
              loses it. The computer paints your structures and your clusters of three or more, and walks out from under a beam
              it sees while its troops fire on him.
            </li>
            <li>
              <strong>Hijacking.</strong> Right-click an enemy ground vehicle costing up to {HIJACK_MAX_COST} (never a hero,
              a General, an aircraft or a ship, nor one with men aboard) with the Commando: he walks up to it and, once it
              has stood still {seconds(HIJACK_STILL_TICKS)}, gets in over {seconds(HIJACK_TICKS)}. It is then yours, with him
              inside; if it is destroyed he climbs out at half health, and Get him out (in its selection panel) lets him
              out whenever you like. A vehicle on the move is safe, and so is one with enemy infantry within{' '}
              {HIJACK_GUARD_RANGE} tiles of it: he shoots at it instead. A wound or a step stops him. The computer takes
              an unguarded vehicle of yours left standing near its Commando, and drives off from him when it sees him at
              one of its own.
            </li>
            <li>
              <strong>Tripwires.</strong> <kbd>Ctrl</kbd> + right-click a point with the Commando: he walks there and lays a
              hidden satchel in {seconds(CHARGE_PLANT_TICKS)}, a satchel spent, at most {TRAP_MAX} of his at a time. The first
              enemy ground unit within {TRAP_RADIUS} tiles of it takes {TRAP_DAMAGE}; after {seconds(TRAP_TICKS)} it is gone.
              Theirs are hidden like their charges: a unit within {CHARGE_SPOT_RANGE} tiles, or a working Intelligence Centre,
              shows one, and infantry right-clicked on it defuse it in {seconds(DEFUSE_TICKS)} (an Engineer at once) without
              setting it off. The Engineer's sweep finds them too. The computer lays its tripwires on the way in to its base.
            </li>
            <li>
              <strong>Snatching.</strong> Right-click an enemy General or hero on foot below{' '}
              {Math.round(SNATCH_HP_SHARE * 100)}% of his health with the Commando: he closes in and overpowers him in{' '}
              {seconds(SNATCH_TICKS)}, then carries him at {Math.round(SNATCH_SPEED * 100)}% of his pace to your Command Yard
              (a Barracks if you have none), where he becomes your prisoner and talks, as a General taken by your infantry
              does. Any wound to the Commando and he drops him. Above that share he simply shoots. The computer snatches
              your badly hurt heroes the same way, and throws everything near at a Commando carrying one of its own.
            </li>
            <li>
              <strong>Bridges</strong> (vast maps). Select the Commando on his own and right-click a bridge: he walks onto it and
              plants a charge there, a satchel spent, hidden and defused like any other. Detonate brings the whole span down:
              everything standing on it falls into the ravine, and nothing crosses there again until it is rebuilt. Every army,
              the computer's too, goes round by another bridge. Select an Engineer hero or Pioneers and right-click a blown
              bridge: they rebuild it in {seconds(BRIDGE_REPAIR_TICKS)} standing beside it; any other order stops them. The
              computer's Commando blows a bridge in front of an attack of {AI_BRIDGE_WAVE} or more coming at its base, the moment
              the first of them is on it, and its Pioneers rebuild the bridges near home.
            </li>
            <li>
              The <strong>Ace</strong> keeps a kill mark for every enemy unit she destroys, up to {ACE_MARKS_MAX}, and carries
              them from mission to mission. She starts in plain colours: the enemy takes her for an ordinary Tank and the
              computer's Spy leaves her alone, until {ACE_GIVEAWAY_HITS} hits within{' '}
              {seconds(ACE_GIVEAWAY_TICKS)} give her away for {seconds(ACE_SHOWN_TICKS)}. An enemy Spy within {SPY_SPOT_RANGE}{' '}
              tiles or an enemy Intelligence Centre sees through plain colours. Press Repaint (or her colours button on the hero
              bar) and she paints her marks on, standing still for {seconds(ACE_REPAINT_TICKS)}: with {ACE_DREAD_MARKS} or more,
              enemy troops within {ACE_DREAD_RADIUS} tiles who can see her waver (vehicles reload {Math.round((ACE_DREAD_RELOAD - 1) * 100)}%
              slower, and with Infantry Command soldiers are pinned down), but every enemy knows her and the computer's troops go for her first. Elite
              units, troops beside their own General, heroes and Generals do not waver, and smoke hides her. The computer paints
              its own Ace for an attack: break its line of sight, or bring elite troops.
            </li>
            <li>
              When her tank is destroyed the Ace <strong>bails out</strong> and walks on foot ({ACE_AFOOT_HP} health, her marks
              halved): the enemy sees her only within {ACE_AFOOT_SPOT} tiles, or with a Spy or Intelligence Centre. Bring her within{' '}
              {ACE_REMOUNT_RANGE} tiles of a War Factory or Command Yard and she remounts in a new prototype after{' '}
              {seconds(ACE_REMOUNT_TICKS)} ({ACE_REMOUNT_COST} credits in a skirmish, free in a mission). Killed on foot, she falls.
              Enemy infantry beside her for {seconds(ACE_CAPTURE_TICKS)} take her prisoner, held in their Barracks or Command Yard
              like a General. On foot she still counts as alive for "must survive". The computer walks its own Ace home and sends
              soldiers to take yours.
            </li>
            <li>
              Select the Ace with up to {ACE_PLATOON_MAX} of your tanks within {ACE_PLATOON_RANGE} tiles of her and press{' '}
              <strong>Form platoon</strong>: near her they reload {Math.round((1 - ACE_PLATOON_RELOAD) * 100)}% faster, take up
              her target and keep up with her Overdrive. If she is knocked out the platoon breaks and wavers for{' '}
              {seconds(ACE_PLATOON_LEADERLESS_TICKS)}. The computer forms one for an attack, and goes for an Ace it knows who leads
              one: keep her plain.
            </li>
            <li>
              Rival Aces <strong>sense each other</strong> within {ACE_SENSE_RANGE} tiles: you are told which way she is, and
              you know her whatever her colours. Within {ACE_DUEL_RANGE} tiles, both in their tanks, they duel: each does{' '}
              {Math.round((ACE_DUEL_MUL - 1) * 100)}% more to the other. Knocking out a rival Ace is worth {ACE_DUEL_MARKS} kill
              marks, and the one knocked out holds a grudge: {Math.round((ACE_GRUDGE_MUL - 1) * 100)}% more to that rival at any
              range, sensed from twice as far. In the campaign, Major Kessel of the Combine meets you in Convoy North and again
              at the Bastion Line: knocked out, he walks home and gets away, to return a level stronger with{' '}
              {KESSEL_MARKS_PER_RETURN} more marks. Destroy or take him on foot and he is gone for good.
            </li>
            <li>
              In Overdrive the Ace can <strong>ram</strong> once (the Ram button): the nearest enemy vehicle within{' '}
              {ACE_RAM_RANGE} tiles loses {Math.round(ACE_RAM_SHARE * 100)}% of its health and is stunned for{' '}
              {seconds(ACE_RAM_STUN_TICKS)}, and she loses {Math.round(ACE_RAM_SELF * 100)}% of hers. The first time in a tank she
              drops below {Math.round(ACE_STAND_AT * 100)}% of her health she makes a <strong>last stand</strong>: for{' '}
              {seconds(ACE_STAND_TICKS)} her shots do {Math.round((ACE_STAND_MUL - 1) * 100)}% more and each kill gives back{' '}
              {Math.round(ACE_STAND_HEAL * 100)}% of her health. The computer rams too, and finishes off an Ace it knows in her last stand.
            </li>
            <li>
              On foot, the Ace can <strong>take the wheel</strong> of one of your own tanks within {ACE_WHEEL_RANGE} tiles (a
              Battle Tank, Flame Tank, Bastion, Railgun Tank or Tank Destroyer) and fight it as herself: her level, talents,
              marks and Overdrive on its numbers. Knocked out, she bails out again. Her prototype comes back only at home, by the
              same rule as on foot, and the tank she borrowed is handed back there. She never takes an enemy's: that is the
              Commando's trade.
            </li>
            <li>
              Support powers sit beside the heroes. Click one, then click the map: a Recon sweep reveals an area (never a Spy), an Artillery barrage shells it, Reinforcements arrive at the edge of the map nearest your base.
            </li>
          </ul>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {HERO_KINDS.map(k => (
              <div key={k} style={{ ...tile, flexDirection: 'column', gap: 4 }}>
                <strong style={{ fontSize: '0.88rem' }}>{UNITS[k].name}</strong>
                <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>
                  <strong style={{ color: UI.text }}>{HERO_ABILITY[k].name}.</strong> {HERO_ABILITY[k].blurb}
                </span>
                <span style={{ fontSize: '0.72rem', color: UI.textFaint, lineHeight: 1.4 }}>{UNITS[k].blurb}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Grand War">
          <p style={{ ...bodySmall, margin: 0 }}>
            One real-time war of three or four powers on one map, begun from the lobby&apos;s Grand War panel. Everything in a battle still
            holds; around it, the war:
          </p>
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem' }}>
            <li>
              <strong>Cities.</strong> Your Command Yard is a city of {CITY_START_POP}. Every {CITY_BEAT / 600 * 60} seconds it grows a person
              toward the housing round it (fed Quarters raise it; a hungry Quarters houses half). Levels 2 to 5 come at{' '}
              {CITY_LEVEL_POP.join(', ')} people; each widens its borders by {CITY_CLAIM_PER_LEVEL} tiles and lets it hold{' '}
              {CITY_DISTRICTS_PER_LEVEL} more districts (structures that need a crew), from {CITY_DISTRICTS_BASE + CITY_DISTRICTS_PER_LEVEL} at level 1.
            </li>
            <li>
              <strong>Construction.</strong> The Command Yard prepares a structure&apos;s materials in a quarter of its usual time; placing
              it lays a building site, and your workers build the rest: each city&apos;s {CITY_BUILDERS} builders, and any workers housed and not
              crewing a structure. Each
              site takes up to {SITE_MAX_CREW}, who build it in the rest of the usual time; two take twice as long, one four times. Free workers
              go to the oldest site first, so a long list of sites builds one at a time. Work stops while an enemy is close. The structure
              does nothing until it stands, and a site called off from the war&apos;s panel refunds everything paid for it.
            </li>
            <li>
              <strong>Founding.</strong> A Forward Base Truck deployed at least {CITY_GAP} tiles from every city and town, on your own ground or
              nobody&apos;s, founds a new city of {CITY_FOUNDED_POP}, taking {CITY_FOUNDING_COST} people from your largest city. A city is never
              packed up or sold.
            </li>
            <li>
              <strong>Towns.</strong> Independent towns fire on anyone near. Wear their militia down with a strong force, then infantry take
              them: the town&apos;s militia bar shows what is left, and the news says when it breaks. Infantry must stand right beside it. A held town pays {TOWN_INCOME * 12} credits a minute, houses {TOWN_HOUSING} workers, claims the ground round it and counts as a city.
            </li>
            <li>
              <strong>Diplomacy.</strong> Ceasefires, trade pacts and alliances last {TREATY_MINUTES.c}, {TREATY_MINUTES.p} and {TREATY_MINUTES.a}{' '}
              minutes and must be renewed; one that runs out steps down a level, and a ceasefire that runs out is war again. You can treat only with
              a power you have met: once your troops or buildings come near theirs. Powers at peace never fire on each other; allies share sight and
              win together. Breaking a treaty early costs the trust of every power. Each rival has a temperament: expansionist, mercantile or
              defensive.
            </li>
            <li>
              <strong>Ransom.</strong> A General or hero held prisoner between you and another power can be ransomed from the Diplomacy panel,
              by either side: his side pays credits ({RANSOM} for a General; for a hero {RANSOM * RANSOM_HERO_BASE} at level one and{' '}
              {RANSOM * RANSOM_HERO_LEVEL} more a level), or, while you are at war, the two sign a{' '}
              {Math.round(RANSOM_CEASEFIRE_TICKS / 600)}-minute ceasefire, and he is handed back beside his own Command Yard. A computer
              power asks more and pays less the less it trusts you, asks more once it is feared, pays more for its own General, never pays
              itself below {RANSOM_RESERVE} credits, and counters a price it refuses with its own. Its offers to you stand{' '}
              {Math.round(RANSOM_OFFER_TICKS / 600)} minutes, and any offer is void if he is freed or given up first.
            </li>
            <li>
              <strong>Trade.</strong> A route between two of your cities, or to a partner&apos;s, costs {ROUTE_COST} and runs a convoy that is
              paid on arrival; longer routes pay more a minute, and raiders hunt convoys.
            </li>
            <li>
              <strong>Winning.</strong> Conquest, or dominion: you and your allies hold a set share of all cities and towns for a set time
              without a break. A war with a time limit is decided, when it runs out, on cities and towns held by each power with its allies, then
              on people; level on both, it goes on until one leads.
            </li>
          </ul>
        </Section>

        <Section title="War for the Planet">
          <p style={{ ...bodySmall, margin: 0 }}>
            The turn-based war that came before Grand War. Wars begun before 2026-11-28 still open from the lobby and play exactly as they
            did; new wars are Grand Wars. A whole planet held by you, the Meridian Corps, and two to four computer factions, each with its own
            temperament.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {LENGTH_PRESETS.map(k => {
              const o = PRESETS[k];
              return (
                <div key={k} style={{ ...tile, flexDirection: 'column', gap: 2 }}>
                  <strong style={{ fontSize: '0.88rem' }}>{k === 'short' ? 'Short' : k === 'long' ? 'Long' : 'Very long'}</strong>
                  <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>
                    {o.regions} regions on {o.continents} continents, {o.factions} factions. {o.openingTruce} turns of truce, then {o.turnLimit} turns in all;
                    {' '}{o.victoryShare}% of the planet wins outright. Field army of up to {o.armyCap}.
                  </span>
                </div>
              );
            })}
          </div>
          <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <li>
              <strong>The turn.</strong> Give any number of orders: build, recruit, research, trade, negotiate, move the field army up to two
              regions, and attack one neighbouring region. Then press <strong>End turn</strong>: every other faction moves, everyone produces, and
              any attack on you becomes a battle to settle before your next orders.
            </li>
            <li>
              <strong>Cities.</strong> Every region has one city, level 1 to 5. A city holds one more building than its level, and buildings go up
              to Mk 3 (no higher than the city level). One build or growth per city per turn. What a city has built decides what its defenders
              start the battle with:
              <ul style={{ margin: '4px 0 0', paddingLeft: '1.1rem' }}>
                {CITY_BUILDINGS.map(b => (
                  <li key={b}>
                    <strong>{CITY_BUILDING_SPECS[b].name}</strong>: {CITY_BUILDING_SPECS[b].blurb}
                  </li>
                ))}
              </ul>
            </li>
            <li>
              <strong>Resources.</strong> Ore, fuel, alloys and food come from the land and the cities. Food feeds cities and infantry, fuel
              runs vehicles and airfields, alloys pay for vehicles, buildings and the credits you bring to a battle. Research needs science,
              from research institutes and the capital. A shortfall disbands units.
            </li>
            <li>
              <strong>Trade.</strong> A route between two of your cities pays ore and food; a route to a city of a trading partner pays fuel and
              alloys to you both. A route whose path is cut by war pays nothing that turn: it is blockaded. Treaties can add tribute and exchanges
              of resources each turn, and exchanges flow only while a route between you is open.
            </li>
            <li>
              <strong>Diplomacy.</strong> War, ceasefire, trade pact, alliance. Every faction trusts every other to a degree, shown as a bar.
              A proposal shows whether they would accept before you send it, and why. The computer factions sign treaties for a set number of
              turns and renew them only while peace pays them better than war: trade that flows, a stronger neighbour, enemies elsewhere. A
              treaty that runs out leaves you at war. They turn on a weak or exposed neighbour, and every one of them turns on a faction close to
              winning, you included. Breaking a treaty before its end is a breach: the victim's trust in you falls by 30 and everyone else's by
              10. Peace and war wear trust up or down each turn, but never past 90 or below 10 on their own. Allies bordering a battle join it
              on your side, and their regions are open to your army.
            </li>
            <li>
              <strong>Battles.</strong> Each attack is a Fireline battle on the region's own terrain, two to four sides on two teams, with the
              defender's city as its base and both sides' research in place. Fight it yourself, or auto-resolve it from the strength of each side.
              When time runs out, the defenders win. Your units keep their kills and rank from battle to battle; heroes join attacks and defences.
            </li>
            <li>
              <strong>Encirclement.</strong> A region with no path to its owner's capital through friendly ground is cut off: it yields half, and
              after a few turns it surrenders to the enemy next to it. Lose the capital and the largest remaining city takes its place.
            </li>
            <li>
              <strong>Winning.</strong> Hold the share of the planet the length sets, drive every rival out, or (with allied victory on) hold it
              together with your allies while you lead them. At the turn limit you win only if you hold more regions than any other faction. Lose every region, or
              let a rival reach the share first, and the war is lost.
            </li>
          </ul>
        </Section>

        <Section title="Structures">
          <Grid kinds={BUILD_MENU} />
        </Section>
        <Section title="Infantry">
          <Grid kinds={INFANTRY_MENU} />
        </Section>
        <Section title="Vehicles">
          <Grid kinds={VEHICLE_MENU} />
        </Section>
        <Section title="Aircraft">
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            Advanced tech only. A Helipad builds, rearms and repairs two aircraft: an aircraft out of ammunition flies home by
            itself, and <strong>Return to base</strong> in the selection panel sends one home at any time, to land, rearm, be
            repaired for nothing and stay parked. Aircraft are repaired only on their Helipad. To bring air cover into a fight,
            click <strong>All air</strong> or a kind on the right bar's Forces tab (wherever they are on the map), then
            right-click the enemy; click it again to go to them. They fly over water, rock and structures, and only
            anti-air (Skyhunters, Flak Tracks, Flak Cannons, Interceptors) and machine guns can reach them. Once a Research Lab
            stands, the build window's Research tab offers upgrades, one at a time, that last the rest of the battle: six with
            classic research, the development lines below otherwise.
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            The air war has four jobs. Scout: send a Recon Plane over the fog and it circles there, seeing far and uncovering
            Stealth Tanks for everything on your side, until its fuel brings it home (shift-click waypoints for a patrol).
            Strike: Gunships against vehicles and haulers, Bombers against structures, and the Heavy Bomber, which takes a whole
            Helipad, for ten bombs in one run. Carry: right-click a Troop Carrier with infantry selected and up to six walk to it and
            climb in; fly it anywhere and press Unload (F) to set them down, at once if it is hovering, or where it stops. A carrier
            shot down takes everyone aboard with it. Defend: an Interceptor left on its Helipad
            scrambles at enemy aircraft that come near, chases them a short way and lands again; Countermeasures research cuts what
            flak and missiles do to your aircraft by a quarter. Send Interceptors on attack-move with a strike and they take on
            the fighters that come up to meet it. Both armies fly the Recon Plane, Interceptor, Troop Carrier and Heavy Bomber
            alike; the Ashen Combine strikes with the Kestrel and Firebrand in place of the Gunship and Bomber.
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            With development lines (the default for a new advanced skirmish), research is five lines: Logistics, Armour, Engines,
            Weapons and Air, all on the build window's Research tab. Each has three marks, researched in order. At the top of each
            line you adopt one of two doctrines and the other closes for the rest of the battle. Research also unlocks modules: on
            the build window's Vehicles tab, under the tree, set a loadout for each vehicle type, and every one built afterwards
            carries it, for a little more money. Countermeasures is classic research only: in the lines, the Air line's Armoured
            cockpits doctrine does its job and more.
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            With Eras on (the Long and Epic game sizes turn it on; Customise turns it on or off for any size), research climbs four eras: Foundations, Industrial,
            Mechanised and Information. Every line's Mk I belongs to the first, Mk II to the second and the doctrines to the third.
            Beside the lines, the Eras page carries an economy tree: Geological survey and Deep-seam mining for ore, Power grid
            and Combined-cycle power for Generators, Rotary drilling and Synthetic fuel for Fuel Wells and Oil Derricks,
            Metallurgy for Foundries, Crop rotation for Farms, Prefabrication, Mass production and Automation for build speed,
            Railways for upkeep, and late armour and guidance techs for the army. Some techs need others first. Once four techs of
            your era are done, the next era opens and you choose one of three paths: an economic policy (Free Market, Planned
            Economy or War Economy), then a way of war (Manoeuvre Warfare, Overwhelming Firepower or Defence in Depth), then a
            grand strategy (Technocracy, Total War or Autarky). Each path gives its own bonus and opens one tech only it offers;
            the other two, and their techs, close for the rest of the battle. One tech researches at a time, from the eras or the
            lines, so every choice is a trade.
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            A new battle starts with its game size. Quick is the original pace. Standard, Long and Epic give both sides more time
            before the waves come, and with development lines make research cheaper and quicker, so Mk II and the doctrines
            come within reach. Long and Epic are also played on a Large and a Huge map. Every size, and the map size on its own,
            can be changed in Customise.
          </p>
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            On the Expanse every base stands on a plateau of its own, walled off from the rest, so the only way to the enemy is by
            air: the <strong>{UNITS.lifter.name}</strong> carries four vehicles or tanks (or eight infantry) and the{' '}
            <strong>{UNITS.blackhawk.name}</strong> eight infantry under its door guns. Right-click either with units selected to
            board, fly it over and press Unload (F) to set them down where it lands. The Expanse is drawn twice as wide as other maps
            of its size, and its aircraft fly a little faster still.
          </p>
          <Grid kinds={AIR_MENU} />
        </Section>
        <Section title="Naval">
          <p style={{ margin: '0 0 10px', fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.5 }}>
            Advanced tech, on a map with open sea (the Coast and Island maps have one between the bases). On the Island map
            the sea runs from edge to edge, so no army walks to the enemy at all: every attack lands from the sea or the air. There
            every aircraft but the Stratos carries fuel (the bar under it) and turns for the nearest Helipad, Airfield or Aircraft
            Carrier before it runs dry; from home none reaches the far shore and back, so take a carrier forward (right-click it with
            aircraft to base them on its deck, four at most, where they refuel, rearm and are mended). The sea also surrounds the
            Arsenal: infantry set down by a Landing Craft, a Black Hawk or a Troop Carrier take it
            in thirty seconds, and it then pays 600 credits a minute, launches a Destroyer every ninety seconds, and wins the battle
            for a side that holds it eight minutes without a break. Build a Naval Yard on the shore and
            its ships sail open water only. Patrol Boats are fast and their machine guns reach aircraft too; Destroyers carry the
            deck gun and the sonar that finds Submarines seven tiles off; Submarines are unseen until close, or until they fire, and
            their torpedoes hit ships alone; the Battleship shells the shore from eleven tiles out. Anything that hits the ground
            hits a ship, so turrets on the beach defend a coast. For a landing, right-click a Landing Craft beside the shore with
            infantry or vehicles selected (a vehicle takes two of its six places), sail it to the enemy's beach and press Unload (F).
            Ships beside your Naval Yard are mended for nothing; select a damaged ship and press <strong>Return to base</strong> to
            sail it back there.
          </p>
          <Grid kinds={NAVAL_MENU} />
        </Section>
        <Section title="Controls">
          <Controls campaign skirmish />
        </Section>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

/** The page's sections, in order, for the index. Each title is also its anchor (see slug). */
const SECTIONS = [
  'The first five minutes',
  'The rules that matter',
  'Playing faster',
  'Setting up a skirmish',
  'Advanced tech',
  'The build window',
  'Larger maps and long games',
  'Engineering vehicles',
  'Neutral sites and tier three',
  'Two armies',
  'Heroes in free play',
  'Generals',
  'Industry',
  'Supply lines',
  'Territory and workforce',
  // round7:structures.
  'Upgrades and strategic structures',
  'Advanced production',
  'Formations and groups',
  'Campaign',
  'War for the Planet',
  'Structures',
  'Infantry',
  'Vehicles',
  'Aircraft',
  'Naval',
  'Controls',
];


function Grid({ kinds }: { kinds: (BuildingKind | UnitKind)[] }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
      {kinds.map(k => {
        const isB = k in BUILDINGS;
        const spec = isB ? BUILDINGS[k as BuildingKind] : UNITS[k as UnitKind];
        const needs = spec.requires.map(r => BUILDINGS[r].name).join(', ');
        // A hero's recruit price, not the campaign's 0 (listedCost).
        const facts: ReactNode[] = [`${listedCost(k).cost} credits`, `${spec.hp} hp`];
        if (isB) {
          const p = BUILDINGS[k as BuildingKind].power;
          facts.push(p > 0 ? `+${p} power` : `${p} power`);
        }
        const w = spec.weapon;
        if (w) facts.push(`range ${w.range}`);
        // The full card, the same one the build menu shows on hover.
        const rows = statsOf(k).filter(r => r.label !== 'Needs' && r.label !== 'Cost' && r.label !== 'Health');
        return (
          <div key={k} style={tile}>
            <img src={iconFor(k)} alt="" width={96} height={64} style={{ borderRadius: 3, flexShrink: 0 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
              <strong style={{ fontSize: '0.88rem' }}>
                {spec.name}
                {!STANDARD_TECH.includes(k) && <span style={{ ...advBadge, marginLeft: 6 }}>Advanced</span>}
              </strong>
              <span style={{ fontSize: '0.72rem', color: UI.textFaint, fontFamily: FONT.mono }}>{facts.join(' · ')}</span>
              <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>{spec.blurb}</span>
              <details style={{ fontSize: '0.72rem', color: UI.textSoft }}>
                <summary style={{ cursor: 'pointer', color: UI.textFaint }}>All numbers</summary>
                <dl style={{ margin: '4px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 8, rowGap: 1 }}>
                  {rows.map(r => (
                    <div key={r.label} style={{ display: 'contents' }}>
                      <dt style={{ color: UI.textFaint }}>{r.label}</dt>
                      <dd style={{ margin: 0 }}>{r.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
              {needs && <span style={{ fontSize: '0.7rem', color: UI.textFaint }}>Needs: {needs}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const tile: CSSProperties = {
  display: 'flex',
  gap: 10,
  padding: 9,
  border: '1px solid var(--d-btn-rule)',
  borderLeft: `3px solid ${UI.accent}`,
  borderRadius: 5,
  background: 'linear-gradient(180deg, var(--d-btn-hi), var(--d-btn))',
  boxShadow: 'inset 0 1px 0 var(--d-bevel)',
};

const advBadge: CSSProperties = {
  display: 'inline-block',
  padding: '0 5px',
  fontSize: '0.62rem',
  fontWeight: 600,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  verticalAlign: '1px',
  color: UI.accent,
  border: `1px solid ${UI.accent}`,
  borderRadius: 3,
};

/** A cooldown in words: seconds under two minutes, else minutes. */
const duration = (ticks: number) => {
  const secs = Math.round(ticks / TICKS_PER_SECOND);
  return secs < 120 ? `${secs}s` : `${Math.round((secs / 60) * 10) / 10} min`;
};

// Industry (2026-11-21): the panel, from the same numbers the battle reads.
function IndustryPanel() {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const perMinute = (amount: number, ticks: number) => Math.round((amount * 600) / ticks);
  return (
    <Section title="Industry">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Industry</strong> in the lobby and the economy has three goods, not one: credits, fuel and alloys. The
          Industry gauge under credits and power shows fuel and alloys against what you can store.
        </li>
        <li>
          A <strong>{BUILDINGS.fuelwell.name}</strong> must stand within {FUEL_WELL_REACH} tiles of an ore field. It pumps{' '}
          {perMinute(1, FUEL_WELL_TICKS)} fuel a minute by drawing {FUEL_WELL_ORE} ore out of the ground for each: ore your haulers
          will never bring in. Once the field round it is worked out it runs dry; sell it and build another by a fresh field.
        </li>
        <li>
          A <strong>{BUILDINGS.foundry.name}</strong> smelts {FOUNDRY_CREDITS} credits and {FOUNDRY_FUEL} fuel into {FOUNDRY_ALLOYS} alloys
          every {FOUNDRY_TICKS / TICKS_PER_SECOND} seconds: {perMinute(FOUNDRY_ALLOYS, FOUNDRY_TICKS)} alloys a minute, for{' '}
          {perMinute(FOUNDRY_CREDITS, FOUNDRY_TICKS)} credits and {perMinute(FOUNDRY_FUEL, FOUNDRY_TICKS)} fuel. It never smelts your last{' '}
          {FOUNDRY_RESERVE} credits, so a second Foundry adds speed without draining you dry. Both run at half speed when power is short.
        </li>
        <li>
          Vehicles and ships cost {pct(INDUSTRY_ALLOY_SHARE)} of their price in alloys, at {ALLOY_VALUE} credits an alloy; aircraft{' '}
          {pct(INDUSTRY_ALLOY_SHARE)} in alloys and {pct(INDUSTRY_AIR_FUEL_SHARE)} in fuel, and every load an aircraft takes on at its
          Helipad burns {AIR_LOAD_FUEL} fuel (without it the load takes twice as long). Infantry, structures, the Ore Hauler and the
          Forward Base Truck stay credits only, so you can always rebuild your economy.
        </li>
        <li>
          The stores cap what is made, not what is held: a Fuel Well stops at {FUEL_STORE_BASE} fuel plus {FUEL_STORE_PER_WELL} a well,
          a Foundry at {ALLOY_STORE_BASE} alloys plus {ALLOY_STORE_PER_FOUNDRY} a Foundry. Alloys sitting in store are credits you
          cannot spend on anything else: smelt what the factory will use. Every side starts with {INDUSTRY_START_ALLOYS} alloys and{' '}
          {INDUSTRY_START_FUEL} fuel.
        </li>
        <li>The computer builds the same chain right after its first War Factory: one Fuel Well and one Foundry, at every level.</li>
      </ul>
    </Section>
  );
}

// Advanced production (2026-11-22): the panel, from the same numbers the battle reads.
function ProductionPanel() {
  const perMin = (n: number, ticks: number) => Math.round((n * 600) / ticks);
  return (
    <Section title="Advanced production">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Advanced production</strong> in the lobby (it needs Industry, Supply lines and Territory). The Industry gauge
          adds food and munitions.
        </li>
        <li>
          A <strong>{BUILDINGS.farm.name}</strong> grows {perMin(1, FARM_TICKS)} food a minute. Every Quarters eats{' '}
          {perMin(QUARTERS_FOOD, FOOD_TICKS)} a minute; one that finds no food at its meal is HUNGRY and houses half its workers
          until it eats again. Your yards feed their own. Every soldier costs {INFANTRY_FOOD} food to train (heroes and the General
          excepted): an army of riflemen needs Farms as tanks need a Foundry.
        </li>
        <li>
          A <strong>{BUILDINGS.munitions.name}</strong> turns {MUNITIONS_ALLOYS} alloys and {MUNITIONS_FUEL} fuel into {MUNITIONS_MADE}{' '}
          munitions every {MUNITIONS_TICKS / TICKS_PER_SECOND} seconds. {MUNITION_UNITS.map(k => UNITS[k].name).join(', ')} spend one a
          shot and hold fire without; aircraft spend one a load and take twice as long without. Every side starts with {START_MUNITIONS}.
        </li>
        <li>
          The <strong>{UNITS.supplytruck.name}</strong> (War Factory, with a Depot standing) drives to the cut-off Refinery or Fuel Well
          holding the most, loads up to {TRUCK_CREDITS} credits or {TRUCK_FUEL} fuel, and brings it to the nearest linked yard or Depot.
          It works on its own whenever it is idle; give it any order and it is yours until it is idle again. It is unarmed, and a convoy
          worth ambushing.
        </li>
        <li>
          A <strong>{BUILDINGS.trainingcentre.name}</strong> trains {TECHNICIANS_PER_CENTRE} Technicians. Beside their crews,{' '}
          {Object.entries(TECH_CREW).map(([k, n]) => `a ${BUILDINGS[k as keyof typeof BUILDINGS].name} needs ${n}`).join(', ')}; without
          them it stops like any uncrewed structure, and research waits for a crewed Research Lab.
        </li>
        <li>
          The Training Centre also runs <strong>Industry projects</strong>, one at a time, paid up front and refunded if cancelled: select
          it to start one. {PROJECT_ORDER.map(id => `${PROJECTS[id].name} (${PROJECTS[id].cost}): ${PROJECTS[id].blurb}`).join(' ')}
        </li>
        <li>
          <strong>Army upkeep</strong> (a further lobby option, on the Economy step as Full economy with upkeep): every minute each
          soldier eats {INFANTRY_UPKEEP} food and each armed vehicle, ship or aircraft burns {VEHICLE_UPKEEP} fuel. Run short and the
          units that go without take half as long again to reload; after {UPKEEP_GRACE} more short minutes, a quarter of those unpaid desert
          each minute, the newest recruits first. Your army can only be as big as your Farms and Fuel Wells can feed, so growing it
          means taking and holding the ground they stand on.
        </li>
        <li>
          <strong>Seasons and spoilage</strong> (with upkeep; on with the Long game card): a {SEASON_YEAR / 600}-minute year,{' '}
          {GROWING_TICKS / 600} minutes growing, when Farms yield half as much again, then {(SEASON_YEAR - GROWING_TICKS) / 600} lean, at a
          quarter, when {Math.round(LEAN_ROT * 100)}% of the food above half the store rots each minute. All year, credits above{' '}
          {HOARD_FREE.toLocaleString('en-GB')} lose {Math.round(HOARD_DECAY * 100)}% of the excess a minute. The gauge shows the season and the
          minutes left. Fill the stores while the harvest is good, and strike before the lean season starves you.
        </li>
        <li>
          <strong>Production chains</strong> (a further lobby option, with advanced production): a{' '}
          <strong>{BUILDINGS.plantation.name}</strong> taps {perMin(1, PLANTATION_TICKS)} rubber a minute from ground your Farms also want, and
          slows with the season as they do. A <strong>{BUILDINGS.synthrubber.name}</strong> makes a rubber from {SYNTH_FUEL} fuel every{' '}
          {SYNTH_TICKS / TICKS_PER_SECOND} seconds instead: dearer, but it needs no land. An <strong>{BUILDINGS.assembly.name}</strong> turns{' '}
          {ASSEMBLY_ALLOYS} alloys and {ASSEMBLY_RUBBER} rubber into {ASSEMBLY_PARTS} parts every {ASSEMBLY_TICKS / TICKS_PER_SECOND} seconds, and
          every vehicle, ship and aircraft is paid {Math.round(PARTS_SHARE * 100)}% of its price in parts, out of its alloy share, so the
          whole price is the same. A <strong>{BUILDINGS.kitchen.name}</strong> cooks {KITCHEN_FOOD} food and {KITCHEN_FUEL} fuel into{' '}
          {KITCHEN_RATIONS} rations; with upkeep, soldiers eat rations before food, so a Kitchen stretches every Farm by half again. Lose the
          Kitchen and they eat food as before. Lose the rubber and the factories stop. Mending costs parts too: the Repair Bay, the
          Repair Truck and the Armour Works take {Math.round(REPAIR_PARTS_SHARE * 100)}% of a vehicle's parts price for a full repair, as they
          mend, and with no parts in store they mend nothing. With supply lines, all four need a link to your yards like any producer:
          a cut-off Plantation taps into its own store, up to {PLANTATION_HOLD}, for a Depot link or a Supply Truck to bring home, and the
          other three stand idle until linked.
        </li>
      </ul>
    </Section>
  );
}

// Territory and workforce (2026-11-21): the panel, from the same numbers the battle reads.
function TerritoryPanel() {
  const name = (k: string) => BUILDINGS[k as keyof typeof BUILDINGS].name;
  return (
    <Section title="Territory and workforce">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Territory and workforce</strong> in the lobby (it needs Industry and Supply lines). Your borders show as a
          dashed blue line, the enemy's in red where you have seen them.
        </li>
        <li>
          Ground is claimed by {Object.entries(CLAIM_RADIUS).map(([k, r]) => `a ${name(k)} (${r} tiles)`).join(', ')}. Where claims
          meet, each tile goes to the nearest claim, so a Watchtower near the enemy pushes their border back. You may build only where
          every tile of the footprint is yours; a Forward Base Truck still deploys anywhere and claims ground round it.
        </li>
        <li>
          Workers live in {Object.entries(HOUSING).map(([k, n]) => `a ${name(k)} (${n})`).join(', ')}. Structures need a crew to work:{' '}
          {CREW_ORDER.map(k => `${name(k)} ${CREW[k]}`).join(', ')}. Crews go out in that order, so your economy is staffed first; a
          structure without a crew shows NO CREW and stops until workers are housed for it. The Industry gauge shows workers wanted
          against workers housed.
        </li>
        <li>
          The computer plays by the same rules: it builds Quarters before it runs short, and a Watchtower, or a Depot, toward the next
          rich field when its own runs out. Its Quarters and Watchtowers are worth hunting.
        </li>
      </ul>
    </Section>
  );
}

// Supply lines (2026-11-21): the panel, from the same numbers the battle reads.
function SupplyPanel() {
  return (
    <Section title="Supply lines">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Supply lines</strong> in the lobby (it needs Industry) and what your Refineries, Fuel Wells and Foundries
          make only reaches your stores while they are linked to a yard.
        </li>
        <li>
          Your Command Yard and Field Yards are the roots. A <strong>{BUILDINGS.depot.name}</strong> links to a yard or another linked
          Depot within {SUPPLY_LINK_RANGE} tiles, centre to centre, so a chain of Depots carries supply out across the map. A
          Refinery, Fuel Well or Foundry is supplied within {SUPPLY_SERVE_RANGE} tiles of a linked yard or Depot. Your links show as
          moving dashed lines; placing one of these structures shows the rings it must stand inside.
        </li>
        <li>
          Cut off, a Refinery keeps what its haulers bring on site, up to {REFINERY_HOLD.toLocaleString('en-GB')} credits (then they
          wait), a Fuel Well keeps up to {WELL_HOLD} fuel (then it stops), and a Foundry stops. A CUT badge shows over each one and the
          Industry gauge counts them. Link it again and what it held comes home at {(SUPPLY_FLOW_CREDITS * 600) / SUPPLY_TICKS}{' '}
          credits or {(SUPPLY_FLOW_GOODS * 600) / SUPPLY_TICKS} fuel a minute.
        </li>
        <li>
          Lose a Depot and everything beyond it is cut. Lose a cut-off structure and what it held is gone. A hauler that finds its
          Refinery cut off and full takes its ore to another. The computer plays by the same rules: it builds its Refineries, Fuel
          Wells and Foundries only where they are supplied, and reconnects anything cut off before it builds anything else.
        </li>
      </ul>
    </Section>
  );
}

// round5:D begin. Neutral sites and tier three: the panel, from the same numbers the battle reads.
const seconds = (ticks: number) => `${ticks / TICKS_PER_SECOND} second${ticks === TICKS_PER_SECOND ? '' : 's'}`;
const SITE_EFFECT: Record<(typeof SITE_KINDS)[number], string> = {
  derrick: `${DERRICK_INCOME} credits every ${seconds(DERRICK_TICKS)} to its holder: ${(DERRICK_INCOME * 600) / DERRICK_TICKS} a minute, half a Hauler's load.`,
  hospital: `${HOSPITAL_HEAL} health every ${seconds(HOSPITAL_TICKS)} to each of its holder's infantry within ${HOSPITAL_RANGE} tiles.`,
  relay: `Its holder and the holder's allies see everything within ${RELAY_RADIUS} tiles of it.`,
};

function SitesPanel() {
  return (
    <Section title="Neutral sites and tier three">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Neutral sites</strong> in the lobby and every side's share of the map holds the same set of sites, at
          the same distances from every base. They start neutral, with a grey flag.
        </li>
        <li>
          <strong>Infantry take a site</strong>: stand them within {SITE_CAPTURE_RANGE} tiles of it for {seconds(SITE_CAPTURE_TICKS)}{' '}
          and it flies your colours. A ring round the site fills as they work. If an enemy's infantry are there too, the ring
          stops; walk away and it empties again. Vehicles and aircraft cannot take sites, and allies never take each other's.
        </li>
        <li>
          A site is not a structure: nothing can shoot it, it never shoots, and it does not keep you in the battle. A side that is
          out loses its sites, which go back to neutral.
        </li>
      </ul>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {SITE_KINDS.map(k => (
          <div key={k} style={{ ...tile, flexDirection: 'column', gap: 4 }}>
            <strong style={{ fontSize: '0.88rem' }}>{SITES[k].name}</strong>
            <span style={{ fontSize: '0.72rem', color: UI.textFaint, fontFamily: FONT.mono }}>
              {MAP_SIZES.map(z => `${MAP_SIZE_NAMES[z]} ${SITES_PER_SIDE[z][k]}`).join(' · ')} per side
            </span>
            <span style={{ fontSize: '0.76rem', color: UI.textSoft, lineHeight: 1.4 }}>{SITE_EFFECT[k]}</span>
          </div>
        ))}
      </div>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          <strong>Tier three</strong> comes with advanced tech. A <strong>{BUILDINGS.protoworks.name}</strong> needs a{' '}
          {BUILDINGS.researchlab.name} and a {BUILDINGS.techcentre.name}, and unlocks the {UNITS.railtank.name}, the{' '}
          {UNITS.stealthtank.name} and the {BUILDINGS.fortress.name}. The {BUILDINGS.protoworks.name} and the{' '}
          {BUILDINGS.fortress.name} are the fifteenth and sixteenth Structures (with heroes on, the {BUILDINGS.academy.name} is
          the seventeenth), so they have no hotkey: click them in the build list.
        </li>
        <li>
          The <strong>{UNITS.railtank.name}</strong> fires a slug that lands the instant it fires: the heaviest hit on armour in
          the game, and little use against infantry.
        </li>
        <li>
          The <strong>{UNITS.stealthtank.name}</strong> cannot be seen or targeted by an enemy unless one of that enemy's units or
          structures is within {STEALTH_DETECT_RANGE} tiles of it, or for {seconds(STEALTH_REVEAL_TICKS)} after it fires. Yours
          are drawn faint. A recon sweep shows them too.
        </li>
        <li>
          The computer turns to tier three late in a long battle, and on a map with sites sends small parties of infantry to take
          them, the nearest first.
        </li>
      </ul>
      {/* High tiers (2026-11-28; src/sim/hightiers.ts). */}
      <h3 style={{ margin: '0.6rem 0 0', fontSize: '0.95rem' }}>Tiers four and five</h3>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="howto-hightiers">
        <li>
          With <strong>High tiers</strong> on (the customise step; on for a new advanced skirmish), tier three adds the{' '}
          <strong>{UNITS.outrider.name}</strong> (a motorcycle troop that finds Stealth Tanks), the{' '}
          <strong>{UNITS.mechinf.name}</strong> (its squad climbs out after {seconds(DISMOUNT_TICKS)} halted, hits half as hard
          again, reaches a tile further and takes a quarter less), the <strong>{UNITS.vanguard.name}</strong> (elite warriors,
          trained at Elite rank) and the <strong>{UNITS.scoutdrone.name}</strong>.
        </li>
        <li>
          <strong>Tier four</strong>: <strong>{BUILDINGS.battlecommand.name}</strong> needs a {BUILDINGS.protoworks.name},{' '}
          {BUILDINGS.strikecommand.name}, {BUILDINGS.helipad.name}, {BUILDINGS.researchlab.name} and{' '}
          {BUILDINGS.battlecommand.researchNeeded} finished upgrades. Every unit you make while it stands arrives a Veteran. It
          unlocks the <strong>{UNITS.rotarygun.name}</strong> (a rapid-fire gun that spins up to two and a half times its first
          rate and reaches aircraft), the <strong>{UNITS.seacommando.name}</strong> (special forces, unseen like a Stealth Tank,
          whose charges wreck structures, armour and ships), the <strong>{UNITS.strikedrone.name}</strong> (a one-use diving warhead) and the{' '}
          <strong>{UNITS.pathfinder.name}</strong> (a long-range recon jet with three minutes of fuel).
        </li>
        <li>
          <strong>Tier five</strong>: the <strong>{BUILDINGS.reactor.name}</strong> needs {BUILDINGS.battlecommand.name}, a{' '}
          {BUILDINGS.techcentre.name}, a {BUILDINGS.uplink.name} and {BUILDINGS.reactor.researchNeeded} finished upgrades, and
          makes {BUILDINGS.reactor.power} power; destroyed, it melts down over every enemy within {MELTDOWN_RADIUS} tiles. It
          unlocks the <strong>{UNITS.atomictank.name}</strong> (nuclear-powered: burns no fuel, mends itself, and its reactor
          breaches over enemies within {BREACH_RADIUS} tiles when it dies) and the <strong>{UNITS.stratos.name}</strong>, an
          ultra-high-altitude plane nothing can shoot down: it sees {UNITS.stratos.sight} tiles, finds anything hidden, and
          everything within {DESIGNATE_RADIUS} tiles of it takes a fifth more from your side. One at a time. And the{' '}
          <strong>{UNITS.shadowbomber.name}</strong>, a stealth bomber that flak and fighters see only close up or for a moment after
          each bomb.
        </li>
        <li>
          The Spy and the Commando are heroes, not part of the tiers: switch Heroes on in the customise step, build a Command
          Academy, and recruit one of each.
        </li>
        <li>
          On Normal and Hard the computer climbs too: tier three from about minute {Math.round(TIER3_HIGH_AI_TICKS / 600)}, tier
          four from {Math.round(TIER4_AI_TICKS / 600)} and tier five from {Math.round(TIER5_AI_TICKS / 600)}, once its army at
          home is up to strength.
        </li>
      </ul>
      {/* Air Command (round 9; src/sim/aircommand.ts, fireline-round9-air.md). */}
      <h3 style={{ margin: '0.6rem 0 0', fontSize: '0.95rem' }}>Air Command</h3>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="howto-aircommand">
        <li>
          With <strong>Air Command</strong> on (the customise step; advanced tech with development lines, on for a new skirmish),
          the Research tab gains an Air Command line. Its first mark, Jet engines, opens the <strong>{BUILDINGS.airfield.name}</strong>{' '}
          (it serves four aircraft, rearms them faster and mends them twice as fast; jets base only there) and the{' '}
          <strong>{UNITS.strikefighter.name}</strong>, a fast jet with air-to-air missiles for aircraft and rockets for the ground.
        </li>
        <li>
          Radar networks opens the <strong>{BUILDINGS.radarstation.name}</strong> (it shows enemy aircraft, never ground units, within{' '}
          {RADAR_RANGE} tiles through the fog, and warns you of them; it needs power), the <strong>{BUILDINGS.samsite.name}</strong>{' '}
          and <strong>{UNITS.mobilesam.name}</strong> (missiles that hit only aircraft) and the <strong>{UNITS.warhawk.name}</strong>,
          an attack helicopter that hits armour hard and infantry lightly.
        </li>
        <li>
          The third mark is a choice. <strong>Air superiority</strong>: Strike Fighters and Interceptors hit a fifth harder, and a
          parked Interceptor scrambles at any enemy aircraft your radar shows. <strong>Electronic warfare</strong>: the{' '}
          <strong>{UNITS.jammer.name}</strong>, an unarmed jet whose field of {JAM_RADIUS} tiles weakens enemy anti-air and blinds
          enemy radar.
        </li>
        <li>
          With it on the Bomber waits for Air frames, the Heavy Bomber for Avionics and the Interceptor for Jet engines. An Airfield
          grants the <strong>Air strike</strong>: three Sonic Jets cross the map from your edge in seconds, drop six guided bombs on a
          point you have scouted and are gone.
        </li>
      </ul>
      {/* Armour Command (round 11; src/sim/armour.ts, fireline-round11-vehicles.md). */}
      <h3 style={{ margin: '0.6rem 0 0', fontSize: '0.95rem' }}>Armour Command</h3>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="howto-armourcommand">
        <li>
          With <strong>Armour Command</strong> on (the customise step; advanced tech with development lines, on for a new skirmish),
          vehicles have <strong>facing armour</strong>: bullets, shells, rockets and rail into the front do{' '}
          {Math.round((1 - ARC_FRONT) * 100)}% less, into the rear {Math.round((ARC_REAR - 1) * 100)}% more. A vehicle in a fight turns
          its hull to face it. One ordered straight back from a shooter that has just hit it reverses, front to the threat, at{' '}
          {Math.round(REVERSE_SPEED * 100)}% of its speed; an order any other way, or once out of the fight, turns it round as before.
          Splash and indirect fire ignore the arcs.
        </li>
        <li>
          The Research tab gains an Armour Command line. <strong>Heavy assembly</strong> opens the{' '}
          <strong>{BUILDINGS.armourworks.name}</strong> (a second vehicle line, the only one for the Bastion, Railgun Tank, Atomic Tank
          and Pioneer; it mends vehicles beside it), the <strong>{UNITS.tankdestroyer.name}</strong> (a fixed gun that turns to fire,
          unseen beyond {AMBUSH_RANGE} tiles once it has waited still) and Side skirts. <strong>Combat engineering</strong> opens the{' '}
          <strong>{UNITS.pioneer.name}</strong>, which lays anti-tank mines (Lay mine), clears enemy mines it finds and recovers wrecks
          for credits, and with an Armour Works the <strong>Smoke screen</strong>.
        </li>
        <li>
          The third mark is a choice. <strong>Breakthrough</strong>: your vehicles hit a fifth harder into sides and rears, and move
          faster on an attack-move. <strong>Hull-down</strong>: a vehicle that has stood still takes a quarter less into its front.
        </li>
        <li>
          The <strong>{UNITS.apc.name}</strong> (four infantry aboard, who bail out if it is destroyed) and the{' '}
          <strong>{UNITS.mortar.name}</strong> are open from the start. The Flame Tank, Missile Carrier, Bastion, Stealth Tank, Railgun
          Tank, Rotary Cannon and Atomic Tank wait for research. Vehicles costing {WRECK_MIN_COST} or more leave a wreck.
        </li>
      </ul>
      {/* Naval Command (round 12; src/sim/navalcommand.ts, fireline-round12-naval.md). */}
      <h3 style={{ margin: '0.6rem 0 0', fontSize: '0.95rem' }}>Naval Command</h3>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="howto-navalcommand">
        <li>
          With <strong>Naval Command</strong> on (the customise step; advanced tech with development lines, on for a new skirmish),
          a ship left unhit for {Math.round(DC_QUIET_TICKS / 10)} seconds patches itself up at sea, to {Math.round(DC_CAP * 100)}% of its
          health, and troops in a Landing Craft sunk near a beach swim ashore with half their health.
        </li>
        <li>
          The Research tab gains a Naval Command line. <strong>Dry docks</strong> opens the <strong>{BUILDINGS.drydock.name}</strong> (a
          second naval line on the shore, the only one for the Battleship and Cruiser; it mends ships beside it fast), the{' '}
          <strong>{UNITS.frigate.name}</strong> (the fleet's anti-air) and the <strong>{BUILDINGS.coastalgun.name}</strong>, which
          out-ranges Destroyers from the shore. <strong>Naval strike</strong> opens the <strong>{UNITS.cruiser.name}</strong> (cruise
          missiles from {UNITS.cruiser.weapon!.range} tiles), the <strong>{UNITS.minesweeper.name}</strong>, which lays sea mines (Lay sea
          mine, {SEAMINE_DAMAGE} to an enemy ship) and clears the enemy's, and with a Dry Dock <strong>Shore bombardment</strong> on
          ground within {BOMBARD_REACH} tiles of one of your warships.
        </li>
        <li>
          The third mark is a choice. <strong>Wolf packs</strong>: Submarines reload a quarter faster and a shot gives one away for half
          as long. <strong>Fleet gunnery</strong>: ships hit structures and anything ashore a fifth harder, and see a tile further.
        </li>
        <li>
          The Patrol Boat, Destroyer and Landing Craft are open from the start. The Submarine waits for Weapon calibration and the
          Battleship for Dry docks, built only at a Dry Dock.
        </li>
      </ul>
      {/* Infantry Command (round 10; src/sim/infantry.ts, fireline-round10-infantry.md). */}
      <h3 style={{ margin: '0.6rem 0 0', fontSize: '0.95rem' }}>Infantry Command</h3>
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="howto-infantrycommand">
        <li>
          With <strong>Infantry Command</strong> on (the customise step; advanced tech with development lines, on for a new skirmish),
          infantry beside woods, rock or ruins is in <strong>cover</strong>: it takes {Math.round((1 - COVER_TAKEN) * 100)}% less from
          bullets, shells, rockets and rail, though not from splash, flame or bombs.
        </li>
        <li>
          Bullets and shells <strong>pin infantry down</strong>. A soldier who has taken enough fire reloads {SUPPRESS_RELOAD}× slower
          and moves at {Math.round(SUPPRESS_SPEED * 100)}% until it wears off; Machine Gun and Mortar Teams pin hardest. Shock
          Troopers and heroes are never pinned.
        </li>
        <li>
          The Research tab gains an Infantry Command line. <strong>Field training</strong> gives infantry {Math.round((FIELD_TRAINING_HP - 1) * 100)}% more
          health and opens the <strong>{BUILDINGS.infantryschool.name}</strong>, the <strong>{UNITS.marksman.name}</strong> (a long
          rifle, hidden while it is still and quiet) and the <strong>{UNITS.mgteam.name}</strong>. <strong>Entrenching tools</strong>{' '}
          lets infantry that stand still for {DIG_TICKS / 10} seconds dig in and take {Math.round((1 - DIG_TAKEN) * 100)}% less from
          everything but flame, and opens the <strong>{UNITS.atteam.name}</strong> and the <strong>{UNITS.mortarteam.name}</strong>.
          Weapon teams fire only once they have set up.
        </li>
        <li>
          The third mark is a choice. <strong>Assault doctrine</strong>: the <strong>{UNITS.shocktrooper.name}</strong>, flamethrowers
          that are never pinned and burn the soldiers inside a Bunker, and pinning wears off twice as fast. <strong>Hold the line</strong>:
          infantry dig in after {HOLD_DIG_TICKS / 10} seconds and take {Math.round((1 - HOLD_DIG_TAKEN) * 100)}% less, and Bunker
          garrisons fire at full strength.
        </li>
        <li>
          With it on the Sapper waits for Field training, the Vanguard and Sea Commando for Entrenching tools. The School grants the{' '}
          <strong>Rangers</strong>: two Machine Gun Teams, two AT Teams and two Marksmen land dug in on ground you have scouted.
        </li>
      </ul>
    </Section>
  );
}
// round5:D end.

// round6:B begin. Heroes in free play (fireline-round6-design.md, workstream B).
function FreeHeroesPanel() {
  const order = ['engineer', 'spy', 'commando', 'ace'] as const;
  return (
    <Section title="Heroes in free play">
      <ul style={{ ...bodySmall, margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>
          Turn on <strong>Heroes</strong> in the lobby (advanced tech only) and the campaign's four heroes can be recruited in a
          skirmish. Build a <strong>{BUILDINGS[HERO_ACADEMY].name}</strong> after a Tech Centre: the Spy, Commando and Engineer
          then join the Infantry list (trained at the Barracks) and the Ace the Vehicles list (at the War Factory). With
          strategic structures on, the Spy comes from an Intelligence Centre instead, and its analysts make each infiltration
          half as strong again; a Research Lab infiltrated gives up a technology its owner has finished.
        </li>
        <li>
          One of each at a time, counting the one in the queue. A hero who falls can be recruited again after{' '}
          {seconds(HERO_REVIVE_TICKS)} at {Math.round(HERO_REVIVE_SHARE * 100)}% of the price, and comes back wounded, at half
          health, with the experience it had.
        </li>
        <li>
          Heroes level up from kills as in the campaign. The hero bar at the bottom of the battlefield works the same way:{' '}
          <kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> select them, and <kbd>F</kbd> uses the ability when one hero alone is
          selected (otherwise <kbd>F</kbd> is the selection's own command, such as Deploy).
        </li>
        <li>
          The computer recruits heroes too: its Engineer takes undefended structures and sites (and, with nothing to take, mends
          its base and patrols its War Factory, Research Lab and Command Yard, sweeping each), its Commando goes with an escort
          for an outlying structure, its Ace rides with the attack, and its Spy slips into your base before an attack. Only your own Spy or an Intelligence Centre will see him coming.
        </li>
        <li>
          Looking for an engineer without heroes? The <strong>{UNITS.repairtruck.name}</strong> and the{' '}
          <strong>{UNITS.basetruck.name}</strong> are free play's engineering units.
        </li>
      </ul>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {order.map(k => (
          <div key={k} style={{ ...tile, flexDirection: 'column', gap: 4 }}>
            <strong style={{ fontSize: '0.88rem' }}>{UNITS[k].name}</strong>
            <span style={{ fontSize: '0.72rem', color: UI.textFaint, fontFamily: FONT.mono }}>
              {HERO_RECRUIT_COST[k].toLocaleString('en-GB')} credits · {seconds(HERO_RECRUIT_TICKS[k])} · {HERO_ABILITY[k].name}
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}
// round6:B end.
