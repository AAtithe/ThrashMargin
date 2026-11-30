/**
 * Faction identities: historical leaders (`factionLeaders`).
 *
 * With the rule on, every faction is led by one of these figures. The player picks theirs in the
 * lobby (or leaves it to the draw); rivals draw distinct leaders from the game's seed. A leader
 * gives the faction its realm's name and a trait. The trait is effect data of exactly the kind a
 * technology carries (`TechFx`), summed into the faction's effects by `effectsOf` through the
 * faction's effect list (`fxOf`, tech.ts), so it reaches production, combat and costs through the
 * same path, and the sidebar can never disagree with the engine.
 *
 * Traits are kept out of the research list, so research counts, achievements and the score are
 * untouched. The faction's colour stays with its seat. Every leader died centuries ago; each
 * biography is one plain, checkable sentence. Pure data.
 */
import type { TechFx } from './tech';

export interface LeaderDef {
  id: string;
  /** The figure, as players know them. */
  name: string;
  /** Their title, in their realm. */
  title: string;
  /** The faction's name in play. */
  realm: string;
  /** Their seat: the faction's starting capital takes this name. */
  capital: string;
  /** Years of rule, for the card. */
  reign: string;
  /** A name they were known by, or what their name meant. */
  epithet: string;
  /** Their motto or a line tied to their realm, and what it means in English when it is not. */
  motto: string;
  mottoGloss?: string;
  bio: string;
  /** Two letters for the seal drawn in the faction's colour. */
  seal: string;
  trait: { name: string; desc: string; fx: TechFx };
}

export const LEADERS: LeaderDef[] = [
  {
    id: 'elizabeth', name: 'Elizabeth I', title: 'Queen of England', realm: 'England', capital: 'London', reign: '1558 to 1603',
    epithet: 'Gloriana', motto: 'Video et taceo', mottoGloss: 'I see and say nothing', seal: 'EI',
    bio: 'Held a small, indebted kingdom together for forty-four years through sea power, trade and patience.',
    trait: { name: 'Sea Dogs', desc: 'Coast territories give +2 gold, and every market gives +1 gold.',
      fx: { terrain: { coast: { gold: 2 } }, family: { market: { gold: 1 } } } },
  },
  {
    id: 'genghis', name: 'Genghis Khan', title: 'Great Khan of the Mongols', realm: 'Mongol Empire', capital: 'Karakorum', reign: '1206 to 1227',
    epithet: 'Temüjin', motto: 'Under the Eternal Blue Sky', seal: 'GK',
    bio: 'United the steppe tribes and built the largest contiguous land empire in history on horseback.',
    trait: { name: 'Steppe Riders', desc: 'Recruits cost 1 gold less, and a march farther than next door costs 1 action point.',
      fx: { recruitDiscount: 1, moveFarAp: 1 } },
  },
  {
    id: 'caesar', name: 'Julius Caesar', title: 'Dictator of Rome', realm: 'Rome', capital: 'Rome', reign: '49 to 44 BC',
    epithet: 'Divus Iulius', motto: 'Veni, vidi, vici', mottoGloss: 'I came, I saw, I conquered', seal: 'IC',
    bio: 'Conquered Gaul in eight years, crossed the Rubicon, and turned a republic into a one-man state.',
    trait: { name: 'The Legions', desc: '+15% attack strength, and every territory holds 2 more troops.',
      fx: { attackMult: 1.15, capFlat: 2 } },
  },
  {
    id: 'cleopatra', name: 'Cleopatra VII', title: 'Queen of Egypt', realm: 'Egypt', capital: 'Alexandria', reign: '51 to 30 BC',
    epithet: 'Philopator', motto: 'The gift of the Nile', seal: 'CL',
    bio: 'The last ruler of Ptolemaic Egypt, she kept the richest granary of the Mediterranean independent of Rome for two decades.',
    trait: { name: 'Gift of the Nile', desc: 'Every farm, large farm and granary gives +1 food; your capital gives +4 gold.',
      fx: { family: { farm: { food: 1 } }, capitalGold: 4 } },
  },
  {
    id: 'qin', name: 'Qin Shi Huang', title: 'First Emperor of China', realm: 'Qin', capital: 'Xianyang', reign: '221 to 210 BC',
    epithet: 'Ying Zheng', motto: 'All under Heaven', seal: 'QS',
    bio: 'Unified the warring Chinese states, standardised their script, coins and weights, and joined their walls.',
    trait: { name: 'Walls and Measures', desc: 'Every territory defends at +1, troop upkeep is cut by 15%, and raising a settlement costs 25% fewer materials.',
      fx: { defFlat: 1, upkeepMult: 0.85, levelMatPct: 25 } },
  },
  {
    id: 'lorenzo', name: "Lorenzo de' Medici", title: 'Lord of Florence', realm: 'Florence', capital: 'Florence', reign: '1469 to 1492',
    epithet: 'il Magnifico', motto: 'Le temps revient', mottoGloss: 'The time returns', seal: 'LM',
    bio: "Ran Florence through his family's bank, and kept the peace of Italy by diplomacy and credit.",
    trait: { name: 'House of Medici', desc: '+15% gold income, and your capital gives +2 gold.',
      fx: { incomePct: { gold: 15 }, capitalGold: 2 } },
  },
  {
    id: 'mansa', name: 'Mansa Musa', title: 'Mansa of Mali', realm: 'Mali', capital: 'Niani', reign: 'c. 1312 to 1337',
    epithet: 'Lord of the Wangara gold', motto: 'Gold from Wangara, scholars at Timbuktu', seal: 'MM',
    bio: 'Ruled the gold trade of West Africa; his pilgrimage to Mecca spent enough gold to depress its price in Cairo.',
    trait: { name: 'Wangara Gold', desc: 'Desert territories give +2 gold, mountains +1 gold, and your capital +2 gold.',
      fx: { terrain: { desert: { gold: 2 }, mountain: { gold: 1 } }, capitalGold: 2 } },
  },
  {
    id: 'saladin', name: 'Saladin', title: 'Sultan of Egypt and Syria', realm: 'Ayyubids', capital: 'Cairo', reign: '1174 to 1193',
    epithet: 'Righteousness of the Faith', motto: 'Salah ad-Din', mottoGloss: 'Righteousness of the Faith', seal: 'SD',
    bio: 'United Egypt and Syria, retook Jerusalem in 1187, and held it against the Third Crusade.',
    trait: { name: 'Citadels', desc: 'Every territory you hold defends at +2.',
      fx: { defFlat: 2 } },
  },
];

export const LEADER_BY_ID: Record<string, LeaderDef> = Object.fromEntries(LEADERS.map(l => [l.id, l]));
export const isLeaderId = (v: unknown): v is string => typeof v === 'string' && Object.prototype.hasOwnProperty.call(LEADER_BY_ID, v);

/** The effect-list id a leader's trait is summed under (tech.ts). Never a research id. */
export const LEADER_FX_PREFIX = 'leader:';
