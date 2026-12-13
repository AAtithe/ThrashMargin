/**
 * The world's own story: the wars and turns of history from 1460 to 1484, fired on their dates,
 * and a stream of chance events (plague, storms, fairs, corsairs, gluts) between them.
 */
import { CITY, CITIES, POWER_NAMES, ROUTES, dayOf, yearOf } from './content';
import { routeKey } from './map';
import type { CityId, GameState, GoodId, War } from './types';
import { adjustFavour, cityName, log, pick, roll, rollInt } from './world';

interface WarDef {
  id: string;
  name: string;
  sideA: string;
  sideB: string;
  theatre: CityId[];
  start: number;
  end: number;
  strength: number;
}

/** History's wars. Each one hires: its two sides offer condotte while it lasts. */
export const HISTORIC_WARS: WarDef[] = [
  { id: 'w_trebizond', name: 'The fall of Trebizond', sideA: 'trebizond', sideB: 'ottoman', theatre: ['trebizond'], start: dayOf(1461, 5), end: dayOf(1461, 8, 14), strength: 220 },
  { id: 'w_venice_turk', name: 'The Venetian-Turkish war', sideA: 'venice', sideB: 'ottoman', theatre: ['ragusa', 'phocaea', 'rhodes'], start: dayOf(1463, 7), end: dayOf(1479, 1, 25), strength: 260 },
  { id: 'w_cyprus', name: 'The Cypriot civil war', sideA: 'cyprus', sideB: 'carlotta', theatre: ['famagusta', 'kouklia'], start: dayOf(1463, 9), end: dayOf(1464, 12), strength: 150 },
  { id: 'w_weal', name: 'The League of the Public Weal', sideA: 'burgundy', sideB: 'france', theatre: ['paris'], start: dayOf(1465, 3), end: dayOf(1465, 11), strength: 210 },
  { id: 'w_liege', name: 'The Liège wars', sideA: 'burgundy', sideB: 'empire', theatre: ['cologne'], start: dayOf(1466, 8), end: dayOf(1468, 11), strength: 190 },
  { id: 'w_roses', name: 'Warwick\'s rebellion', sideA: 'england', sideB: 'france', theatre: ['london', 'calais'], start: dayOf(1469, 7), end: dayOf(1471, 5), strength: 230 },
  { id: 'w_neuss', name: 'The siege of Neuss', sideA: 'burgundy', sideB: 'empire', theatre: ['cologne'], start: dayOf(1474, 7), end: dayOf(1475, 6), strength: 300 },
  { id: 'w_castile', name: 'The War of the Castilian Succession', sideA: 'castile', sideB: 'portugal', theatre: ['seville', 'lisbon'], start: dayOf(1475, 5), end: dayOf(1479, 9), strength: 250 },
  { id: 'w_swiss', name: 'The Burgundian Wars', sideA: 'burgundy', sideB: 'swiss', theatre: ['geneva', 'nancy'], start: dayOf(1475, 10), end: dayOf(1477, 1, 5), strength: 340 },
  { id: 'w_succession', name: 'The War of the Burgundian Succession', sideA: 'burgundy', sideB: 'france', theatre: ['ghent', 'dijon'], start: dayOf(1477, 2), end: dayOf(1482, 12), strength: 300 },
  { id: 'w_pazzi', name: 'The Pazzi war', sideA: 'florence', sideB: 'papacy', theatre: ['florence', 'rome'], start: dayOf(1478, 7), end: dayOf(1480, 3), strength: 270 },
  { id: 'w_rhodes', name: 'The siege of Rhodes', sideA: 'knights', sideB: 'ottoman', theatre: ['rhodes'], start: dayOf(1480, 5), end: dayOf(1480, 8, 17), strength: 320 },
  { id: 'w_otranto', name: 'Otranto', sideA: 'naples', sideB: 'ottoman', theatre: ['naples'], start: dayOf(1480, 8), end: dayOf(1481, 9), strength: 320 },
  { id: 'w_scots', name: 'The Anglo-Scottish war', sideA: 'scotland', sideB: 'england', theatre: ['edinburgh'], start: dayOf(1480, 6), end: dayOf(1482, 8), strength: 240 },
  { id: 'w_ferrara', name: 'The War of Ferrara', sideA: 'venice', sideB: 'milan', theatre: ['venice', 'milan'], start: dayOf(1482, 5), end: dayOf(1484, 8), strength: 300 },
  { id: 'w_granada', name: 'The Granada war', sideA: 'castile', sideB: 'granada', theatre: ['seville'], start: dayOf(1482, 2), end: dayOf(1484, 6), strength: 280 },
];

/** Wars a chapter starts if history has already moved past them, so its objective stays winnable. */
export const CHAPTER_WARS: Record<number, WarDef> = {
  2: { id: 'w_cyprus_late', name: 'Carlotta\'s partisans', sideA: 'cyprus', sideB: 'carlotta', theatre: ['famagusta', 'kouklia'], start: 0, end: 0, strength: 150 },
  6: { id: 'w_charles', name: 'Duke Charles\'s war', sideA: 'burgundy', sideB: 'swiss', theatre: ['geneva', 'nancy', 'cologne'], start: 0, end: 0, strength: 330 },
};

interface HistoryEvent {
  id: string;
  day: number;
  run: (s: GameState) => void;
}

function setPower(s: GameState, city: CityId, power: string): void {
  s.cities[city].power = power;
}

function priceMod(s: GameState, city: CityId, good: GoodId, mod: number, days: number): void {
  const e = s.cities[city]?.market[good];
  if (!e) return;
  e.mod = mod;
  e.modUntil = s.day + days;
}

function dangerNear(s: GameState, cities: CityId[], add: number, days: number): void {
  for (const r of ROUTES) {
    if (!cities.includes(r.a) && !cities.includes(r.b)) continue;
    const k = routeKey(r.a, r.b);
    const cur = s.routeDanger[k];
    s.routeDanger[k] = { add: Math.max(add, cur && cur.until > s.day ? cur.add : 0), until: Math.max(s.day + days, cur?.until ?? 0) };
  }
}

export const HISTORY: HistoryEvent[] = [
  { id: 'trebizond_falls', day: dayOf(1461, 8, 15), run: s => {
    setPower(s, 'trebizond', 'ottoman');
    priceMod(s, 'trebizond', 'silk', 1.35, 900);
    log(s, 'history', 'Trebizond has surrendered to Mehmed. The last Greek empire is gone, and the silk will cost more under the Turk.', 'story', 'trebizond');
  } },
  { id: 'tolfa_alum', day: dayOf(1462, 4), run: s => {
    const e = s.cities.tolfa.market.alum;
    if (e) { e.eq = 360; e.stock = 360; }
    log(s, 'history', 'Alum in the Pope\'s own hills at Tolfa. The Apostolic Chamber will grant works there to houses in its favour (favour 10 with the Pope).', 'story', 'tolfa');
  } },
  { id: 'negroponte', day: dayOf(1470, 7, 12), run: s => {
    dangerNear(s, ['rhodes', 'phocaea', 'ragusa', 'constantinople'], 0.012, 365);
    log(s, 'history', 'Negroponte has fallen to the Turk. The Aegean is a corsairs\' sea for a year.', 'warn', 'phocaea');
  } },
  { id: 'margaret', day: dayOf(1468, 7, 3), run: s => {
    for (const g of ['wine', 'silk', 'spices', 'sugar', 'gold'] as GoodId[]) priceMod(s, 'bruges', g, 1.35, 75);
    log(s, 'history', 'Duke Charles marries Margaret of York at Damme. Bruges feasts for weeks: wine, silk, spices and sugar sell high there.', 'story', 'bruges');
  } },
  { id: 'mina', day: dayOf(1471, 1, 20), run: s => {
    const g = s.cities.gambia.market.gold;
    if (g) { g.eq = 200; g.stock = Math.max(g.stock, 160); }
    priceMod(s, 'lisbon', 'gold', 0.9, 1500);
    log(s, 'history', 'Portuguese ships have found the Gold Coast. More gold reaches the Gambia, and Lisbon pays a little less for it.', 'story', 'gambia');
  } },
  { id: 'otlukbeli', day: dayOf(1473, 8, 11), run: s => {
    dangerNear(s, ['tabriz'], 0.02, 400);
    priceMod(s, 'tabriz', 'silk', 1.3, 400);
    log(s, 'history', 'Uzun Hasan is beaten by the Sultan at Otlukbeli. The road to Tabriz is unsafe and its silk dear.', 'warn', 'tabriz');
  } },
  { id: 'caffa_falls', day: dayOf(1475, 6, 6), run: s => {
    setPower(s, 'caffa', 'ottoman');
    priceMod(s, 'caffa', 'furs', 1.3, 700);
    log(s, 'history', 'Caffa has fallen to the Turk. Genoa\'s Black Sea is closed to her, and furs from there cost more.', 'story', 'caffa');
  } },
  { id: 'nancy', day: dayOf(1477, 1, 5), run: s => {
    // Charles is killed: his debts are not all honoured.
    let lost = 0;
    s.loans = s.loans.filter(l => {
      if (l.power !== 'burgundy') return true;
      if (roll(s) < 0.6) { lost += l.amount; return false; }
      return true;
    });
    setPower(s, 'dijon', 'france');
    s.favour.burgundy = Math.round((s.favour.burgundy ?? 0) / 2);
    log(s, 'history', `Duke Charles is dead in the snow before Nancy. Dijon opens its gates to France.${lost ? ` His treasury will not honour ${Math.round(lost)} ducats of your loans.` : ''}`, 'story', 'nancy');
  } },
  { id: 'pazzi', day: dayOf(1478, 4, 26), run: s => {
    adjustFavour(s, 'papacy', -5);
    log(s, 'history', 'Giuliano de\' Medici is murdered in the cathedral at Florence; Lorenzo escapes. The Pope and Naples will make war on Florence.', 'story', 'florence');
  } },
];

/** Start a war (a historic one or a chapter's) on the given day. */
export function startWar(s: GameState, def: WarDef, start: number, end: number): War {
  const war: War = { id: def.id, name: def.name, sideA: def.sideA, sideB: def.sideB, theatre: def.theatre, start, end, strength: def.strength, history: true };
  s.wars.push(war);
  for (const c of war.theatre) priceMod(s, c, 'arms', 1.4, end - start);
  dangerNear(s, war.theatre, 0.008, end - start);
  // Story, before companies open, has nobody to hire out: the news leaves the hiring out.
  const hiring = s.options?.mode === 'story' && !s.story?.open.includes('arms') ? '' : ' Both sides are hiring.';
  log(s, 'war', `${def.name}: ${POWER_NAMES[def.sideA] ?? def.sideA} against ${POWER_NAMES[def.sideB] ?? def.sideB}, about ${war.theatre.map(cityName).join(' and ')}.${hiring}`, 'story', war.theatre[0]);
  return war;
}

export function runHistory(s: GameState): void {
  for (const w of HISTORIC_WARS) {
    if (w.start === s.day && !s.fired.includes(w.id)) {
      s.fired.push(w.id);
      startWar(s, w, w.start, w.end);
    }
  }
  for (const e of HISTORY) {
    if (e.day === s.day && !s.fired.includes(e.id)) {
      s.fired.push(e.id);
      e.run(s);
    }
  }
  // Wars end on their day.
  for (const w of s.wars) {
    if (w.end === s.day) log(s, 'war', `${w.name} is over.`, 'info', w.theatre[0]);
  }
}

export function activeWars(s: GameState): War[] {
  return s.wars.filter(w => w.start <= s.day && w.end > s.day);
}

export function atWar(s: GameState, power: string): boolean {
  return activeWars(s).some(w => w.sideA === power || w.sideB === power);
}

/** Chance events: one every three to seven weeks. */
export function runChance(s: GameState): void {
  if (s.day < s.nextEvent) return;
  s.nextEvent = s.day + rollInt(s, 20, 48);
  const r = roll(s);
  const city = pick(s, CITIES).id;
  const def = CITY[city];
  if (r < 0.16) {
    // Plague: the city shuts for a month or two.
    if (s.cities[city].plagueUntil > s.day) return;
    const days = rollInt(s, 30, 70);
    s.cities[city].plagueUntil = s.day + days;
    log(s, 'plague', `Plague in ${def.name}. The markets are shut and the gates watched for ${days} days.`, 'bad', city);
  } else if (r < 0.32) {
    // A fair or a feast: one good sells high.
    const goods = Object.keys(def.market) as GoodId[];
    const g = pick(s, goods);
    priceMod(s, city, g, 1.3 + roll(s) * 0.3, rollInt(s, 30, 60));
    log(s, 'trade', `A fair at ${def.name}: ${g} is fetching high prices there for a few weeks.`, 'good', city);
  } else if (r < 0.46) {
    const goods = Object.keys(def.market) as GoodId[];
    const g = pick(s, goods);
    const e = s.cities[city].market[g]!;
    e.stock = Math.round(e.eq * 2.2);
    log(s, 'trade', `A glut of ${g} at ${def.name}: the price has fallen through the floor.`, 'info', city);
  } else if (r < 0.62) {
    // Corsairs.
    const zones: [string, CityId[]][] = [
      ['Barbary corsairs', ['tunis', 'barcelona', 'naples', 'genoa']],
      ['Catalan pirates', ['barcelona', 'genoa', 'seville']],
      ['Turkish galleys', ['rhodes', 'phocaea', 'ragusa']],
      ['Breton rovers', ['bruges', 'london', 'calais', 'lisbon']],
      ['Hanse privateers', ['danzig', 'antwerp', 'edinburgh']],
    ];
    const [who, cities] = pick(s, zones);
    dangerNear(s, cities, 0.02 + roll(s) * 0.02, rollInt(s, 40, 90));
    log(s, 'raid', `${who} are out. Routes near ${cities.map(cityName).join(', ')} are dangerous for a while.`, 'warn', cities[0]);
  } else if (r < 0.74) {
    // Brigands on a road.
    const land = ROUTES.filter(x => x.kind === 'land');
    const route = pick(s, land);
    const k = routeKey(route.a, route.b);
    s.routeDanger[k] = { add: 0.03, until: s.day + rollInt(s, 30, 70) };
    log(s, 'raid', `Brigands on the road between ${cityName(route.a)} and ${cityName(route.b)}.`, 'warn', route.a);
  } else if (r < 0.86) {
    // Bad harvest: wine or wool dear everywhere it is made.
    const g: GoodId = roll(s) < 0.5 ? 'wine' : 'wool';
    for (const c of CITIES) if (c.market[g]?.[1] === 'p') priceMod(s, c.id, g, 1.35, 120);
    log(s, 'event', `A bad year for ${g === 'wine' ? 'the vintage' : 'the flocks'}. ${g === 'wine' ? 'Wine' : 'Wool'} is dear at source for four months.`, 'info');
  } else {
    // A prince borrows and spends: arms sell high in one city.
    priceMod(s, city, 'arms', 1.5, 60);
    const e = s.cities[city].market.arms;
    if (!e) {
      log(s, 'event', `${def.name} is quiet this season.`, 'info', city);
      return;
    }
    log(s, 'event', `${POWER_NAMES[s.cities[city].power] ?? 'The prince'} is arming. Arms sell high at ${def.name}.`, 'info', city);
  }
}

/** Expire price modifiers and route dangers. */
export function expireMods(s: GameState): void {
  for (const id in s.cities) {
    const c = s.cities[id];
    for (const g in c.market) {
      const e = c.market[g as GoodId]!;
      if (e.mod !== 1 && e.modUntil <= s.day) e.mod = 1;
    }
  }
  for (const k in s.routeDanger) if (s.routeDanger[k].until <= s.day) delete s.routeDanger[k];
}

export function warYearScale(s: GameState): number {
  return 1 + (yearOf(s.day) - 1460) * 0.05;
}

