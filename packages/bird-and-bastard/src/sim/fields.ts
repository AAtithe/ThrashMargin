/**
 * The three fields, each its ground and who stands on it (dalegarth-design.md, D9 and D11). Content only: battle.ts has the rules.
 * A field is a grid of squares CELL paces on a side; `ground` has a letter a square, row by row, and `height` a figure from 0 to 9.
 */
import type { Host } from './battle';
import type { FieldArm, FieldId, FieldSide } from './types';

export const CELL = 10;
/** A square in the tenths of a pace that places are given in. */
export const SQUARE = CELL * 10;
export type Ground = 'open' | 'marsh' | 'wood' | 'hedge' | 'water' | 'ford' | 'sand';
export interface FieldPlan {
  id: FieldId;
  title: string;
  /** Where and when, in a line. */
  where: string;
  /** What you are told before it begins. Paragraphs are split by a blank line. */
  brief: string;
  /** What is recorded, disputed and invented. */
  note: string;
  /** Squares across and down. */
  w: number;
  h: number;
  ground: string;
  height: string;
  /** There is deep water on it, so that a straight way may not do. */
  wet: boolean;
  /** Tick at which it ends whatever has happened, and what is said of it. */
  limit: number;
  /** Rain, which spoils bowstrings, on so many days in a hundred. */
  rain: number;
  /** Places that matter, by name, in tenths of a pace: the screen may name them, and captains make for them. */
  posts: Record<string, [number, number]>;
}
const LETTER: Record<string, Ground> = { '.': 'open', m: 'marsh', w: 'wood', h: 'hedge', '~': 'water', f: 'ford', s: 'sand' };

/** In an oval about a square, its edge a little ragged. */
const oval = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean => {
  const a = (x - cx) * ry;
  const b = (y - cy) * rx;
  return a * a + b * b <= rx * rx * ry * ry * (90 + ((x * 37 + y * 57) % 21)) / 100;
};
/** How high a hill stands at a square: `top` in the middle, nothing at its foot. */
const hill = (x: number, y: number, cx: number, cy: number, rx: number, ry: number, top: number): number => {
  const a = ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry);
  return a >= 1 ? 0 : Math.ceil(top * (1 - a));
};
const paint = (w: number, h: number, of: (x: number, y: number) => string | number): string => Array.from({ length: w * h }, (_, i) => of(i % w, Math.floor(i / w))).join('');

/** The river at the Solway: the square its middle runs through on each row. */
const burn = (y: number): number => 31 + [0, 0, 1, 1, 2, 2, 2, 1, 1, 0, 0, -1, -1, -2, -2, -2, -1, -1, 0, 0, 1, 1, 1, 1, 0, 0, 0, -1, -1, -2, -2, -3, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2][y];

/** The Esk at the ford, in the same way: it comes down from the top, and bends toward your own bank below the ford. */
const esk = (y: number): number => 30 + [2, 2, 2, 1, 1, 1, 1, 0, 0, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, -1, -2, -2, -3, -3, -3, -3, -4, -4, -4, -4, -4][y];

export const FIELDS: Record<FieldId, FieldPlan> = {
  millom: {
    id: 'millom', title: 'The rising near Millom', where: 'February 1466, in the winter of 1465 as the year was then counted, from Lady Day',
    brief: 'Roland Kirkby is up near Millom with two of the Penningtons, and Sir John Hudleston has sent to you for help. Yours are here and Hudleston’s are not. They are coming on from the right of the field, and more of them than of you.\n\nThere is a hill between you and them, and you are the nearer to it. A line on a hill strikes harder than the men who climb to it. Bowmen do best in front until the enemy is close, and behind the billmen after that: they cannot stand hand to hand.',
    note: 'A small rising near Millom in February 1466, with Roland Kirkby and two Penningtons in it, is recorded, and so are the men sent to put it down; no record found says on what ground, how many or whether they fought, so this field and your part in it are invented.',
    w: 48, h: 32, wet: false, limit: 6000, rain: 25,
    ground: paint(48, 32, (x, y) => (oval(x, y, 30, 12, 3, 5) ? 'm' : oval(x, y, 27, 3, 5, 3) ? 'w' : x === 26 + (y > 26 ? 1 : 0) && y >= 23 && y <= 29 ? 'h' : '.')),
    height: paint(48, 32, (x, y) => Math.max(hill(x, y, 18, 15, 9, 9, 5), hill(x, y, 44, 26, 8, 7, 2))),
    posts: { hill: [2050, 1500] },
  },
  solway: {
    id: 'solway', title: 'Over the Solway', where: 'May 1482',
    brief: 'Dumfries has been burnt. The way home is over a mile of wet sand at low water, with a river running through it, and men of Annandale have reached the far side of the river first. Sir Richard Hudleston’s company is with you, and most of both sides came on horses and have got down to fight. He will go straight at the lower ford as soon as his arrows have told, and he is not likely to get over it alone.\n\nThere is an upper ford, away to the left, with a wood beyond it. Men who cross there come down on the flank of whoever holds the lower one. Men may walk on the sand, but horse cannot gallop on it. Below the lower ford it is moss, and a company in that is slow and out of order. Some of them have stayed in the saddle, and are not in the line. Keep somebody back for when they come.\n\nThe tide will not wait. If the ford is not won by the time it makes, the field is theirs.',
    note: 'Gloucester’s men burned Dumfries in May 1482 and were home within the week; the crossing by Bowness is likely, how much else they burned is disputed, and the fight at the water, Hudleston’s company and yours are invented.',
    w: 64, h: 44, wet: true, limit: 6600, rain: 20,
    ground: paint(64, 44, (x, y) => {
      const b = x - burn(y);
      if (b >= 0 && b <= 2) return (y >= 24 && y <= 28) || (y >= 6 && y <= 9) ? 'f' : '~';
      if (oval(x, y, 38, 33, 5, 6) || oval(x, y, 26, 34, 5, 4)) return 'm';
      if (oval(x, y, 40, 5, 4, 4)) return 'w';
      // Wet sand on either hand, narrower toward the top of the water.
      if (b >= -10 - Math.floor(y / 6) + ((x * 7 + y * 13) % 3) && b <= 6 + Math.floor(y / 9) - ((x * 5 + y * 11) % 3)) return 's';
      return '.';
    }),
    height: paint(64, 44, (x, y) => Math.max(hill(x, y, 45, 25, 8, 9, 4), hill(x, y, 11, 16, 7, 8, 2))),
    posts: { lower: [3200, 2650], upper: [3350, 750], beyond: [4200, 1100], rise: [4400, 2500] },
  },
  bosworth: {
    id: 'bosworth', title: 'Bosworth', where: '22 August 1485',
    brief: 'It is flat land on both sides of the Fenn Lane, with a marsh in the middle of it. King Richard’s army is on the right, Norfolk before him with the van. Oxford leads the van that is coming against it from the left, and Henry Tudor is far behind him with few about him. Lord Stanley stands off on the rise to the south and will not say whose he is. Sir William stands nearer, and you stand beside him.\n\nThe king’s is the lawful side: it was in his name that Cumberland was called out, and Sir William has been proclaimed a traitor.\n\nThe great companies are drawn at about one figure for ten men, and yours man for man. A company of theirs that meets yours is taken as the part of it that can reach you, and fights at the strength it shows.\n\nYou command your own companies and nobody else’s. You may say whose you are, once. You may give Sir William a word, and he may heed it.\n\nBecause you stand beside a proclaimed traitor the king has sent men against this side of the field, and they are within the law. Say that you are the king’s, and they will leave off, and the first of them will come in beside you. Say that you are for neither, and they will leave off and let you be. Until you have said something they will try you. The way round the marsh runs below the rise where you stand: whoever holds the ground beside it will be near whatever comes along it.',
    note: 'The battle by the Fenn Lane, the king’s charge and Sir William Stanley’s 3,000 are recorded; the numbers, where the Stanleys and Northumberland stood and when Norfolk fell are disputed; that anyone from Dalegarth was there is invented.\n\nNorthumberland is put behind the king here, and strikes no blow. The accounts agree on the second and not on the first. The company sent to watch the Stanleys is invented.',
    w: 80, h: 52, wet: false, limit: 6300, rain: 0,
    ground: paint(80, 52, (x, y) => (oval(x, y, 41, 30, 8, 4) || oval(x, y, 27, 33, 5, 3) ? 'm' : oval(x, y, 70, 46, 7, 4) || oval(x, y, 30, 3, 8, 3) ? 'w' : y === 40 && x >= 33 && x <= 41 ? 'h' : '.')),
    height: paint(80, 52, (x, y) => Math.max(hill(x, y, 47, 49, 19, 9, 4), hill(x, y, 24, 51, 13, 7, 3))),
    posts: { vans: [4000, 1900], gap: [5500, 3300], henry: [1500, 2800], standard: [1700, 2800], own: [5300, 4350], road: [5350, 3750] },
  },
  esk: {
    id: 'esk', title: 'The ford of the Esk', where: '7 June 1487',
    brief: 'They have come for the corn, and you have said no. Yours are coming down the lane from the hall, one company behind another, and have a minute or so before they are wanted. They are over the water, to the right of the field, and will come by the ford in the middle, because it is the shortest way to a loaf.\n\nThe first of them are hired pikes. The points are eighteen feet long, and while they keep their order whoever goes at them from in front is wasted. They are slow to turn, arrows tell on them, and in the side they are only men with long sticks. The ford breaks them up. The bank as they come out of it is the place to have somebody waiting on either hand.\n\nIt is the corn they want, and not you. If you leave them the ford and the lane behind it, they will go by you and have it.\n\nThere are stepping stones higher up, at the top of the field. Somebody may think of those, on one side or the other.',
    note: 'An army from Ireland landed in Furness on Monday 4 June 1487, and was at Masham in Yorkshire by the Friday. Pikes and hired Germans are recorded with it. It went east, and no record brings any of it to Eskdale: that a company came to the Esk for corn is invented, and so are this ford and the fight. Their own letter says that they paid for what they took.',
    w: 56, h: 38, wet: true, limit: 6000, rain: 20,
    ground: paint(56, 38, (x, y) => {
      const b = x - esk(y);
      if (b >= 0 && b <= 2) return y >= 17 && y <= 22 ? 'f' : y >= 4 && y <= 6 ? 'f' : '~';
      if (oval(x, y, 24, 31, 4, 4)) return 'm';
      if (oval(x, y, 38, 6, 4, 3) || oval(x, y, 45, 31, 6, 4)) return 'w';
      return x === 17 && y >= 24 && y <= 30 ? 'h' : '.';
    }),
    height: paint(56, 38, (x, y) => Math.max(hill(x, y, 11, 17, 9, 9, 4), hill(x, y, 48, 17, 8, 10, 3))),
    posts: { ford: [3150, 1980], bank: [2560, 1980], stones: [3250, 550], over: [2700, 700] },
  },
};

const inside = (p: FieldPlan, x: number, y: number) => Math.max(0, Math.min(p.h - 1, Math.floor(y / SQUARE))) * p.w + Math.max(0, Math.min(p.w - 1, Math.floor(x / SQUARE)));
/** What is underfoot at a place in tenths of a pace, and how high it stands. Off the edge is as the edge is. */
export const groundAt = (p: FieldPlan, x: number, y: number): Ground => LETTER[p.ground[inside(p, x, y)]];
export const heightAt = (p: FieldPlan, x: number, y: number): number => p.height.charCodeAt(inside(p, x, y)) - 48;

/** Who is there, before anybody is numbered. Places are in tenths of a pace. */
export interface PartyPlan { key: string; name: string; side: FieldSide; captain: string | null; with: number }
export interface Row { party: string; name: string; arm: FieldArm; men: number; heart: number; x: number; y: number; face: number }
/** The edge a party came in by, and runs for, as the way there: 0 right, 4 down, 8 left, 12 up. */
export const HOME: Record<FieldId, Record<string, number>> = {
  millom: { you: 8, risen: 0 },
  solway: { you: 8, hudleston: 8, scots: 0 },
  esk: { you: 8, piel: 0, furness: 0 },
  bosworth: { you: 4, william: 4, lathom: 4, oxford: 8, henry: 8, norfolk: 0, king: 0, watch: 0, north: 0 },
};
/** Where your line first stands: the middle of it, and the way it faces. */
export const START: Record<FieldId, { x: number; y: number; face: number }> = {
  millom: { x: 750, y: 1500, face: 0 },
  solway: { x: 1500, y: 1350, face: 0 },
  bosworth: { x: 5650, y: 4350, face: 12 },
  esk: { x: 2150, y: 1900, face: 0 },
};
/** How many of them there are at the two smaller fields, in hundredths, and what is added to their hearts. */
const HARDER = { millom: { gentle: 98, fair: 111, hard: 123 }, solway: { gentle: 74, fair: 82, hard: 95 }, esk: { gentle: 98, fair: 107, hard: 113 } };
/** Broughton keeps his own people out of it when he thinks so well of you as this. */
export const FRIENDLY = 60;
const STOUT = { gentle: -5, fair: 0, hard: 3 };

/** Everybody but you. The enemy at the two smaller fields is as many as your coming would draw: more of you bring more of them, but not as many more. */
export function others(id: FieldId, h: Host): { parties: PartyPlan[]; rows: Row[] } {
  const own = h.own.reduce((n, o) => n + o.men * (o.arm === 'arms' ? 2 : 1), 0);
  const heart = 68 + STOUT[h.difficulty];
  const men = (total: number, share: number) => Math.max(6, Math.min(60, Math.round((total * share) / 100)));
  if (id === 'millom') {
    const n = (Math.max(34, 14 + own) * HARDER.millom[h.difficulty]) / 100;
    const horse = h.difficulty !== 'gentle';
    return {
      parties: [{ key: 'risen', name: 'The men who have risen', side: 1, captain: 'Roland Kirkby', with: 0 }],
      rows: [
        { party: 'risen', name: 'Roland Kirkby’s own', arm: 'bill', men: men(n, horse ? 27 : 30), heart: heart + 4, x: 4000, y: 1520, face: 8 },
        { party: 'risen', name: 'The Penningtons’ men', arm: 'bill', men: men(n, horse ? 23 : 26), heart, x: 4000, y: 1080, face: 8 },
        { party: 'risen', name: 'The rest of the risen men', arm: 'bill', men: men(n, 14), heart: heart - 6, x: 4060, y: 1960, face: 8 },
        { party: 'risen', name: 'Kirkby’s bowmen', arm: 'bow', men: men(n, 28), heart: heart - 4, x: 3750, y: 1300, face: 8 },
        ...(horse ? [{ party: 'risen', name: 'The Penningtons’ riders', arm: 'horse' as const, men: men(n, 11), heart, x: 4200, y: 2350, face: 8 }] : []),
      ],
    };
  }
  if (id === 'solway') {
    const n = ((104 + own * 0.85) * HARDER.solway[h.difficulty]) / 100;
    return {
      parties: [
        { key: 'hudleston', name: 'Hudleston’s company', side: 0, captain: 'Sir Richard Hudleston', with: 0 },
        { key: 'scots', name: 'The men of Annandale', side: 1, captain: 'the captain of Annandale', with: 1 },
      ],
      rows: [
        { party: 'hudleston', name: 'Hudleston’s own bills', arm: 'bill', men: 40, heart: 76, x: 1500, y: 2450, face: 0 },
        { party: 'hudleston', name: 'Hudleston’s bowmen', arm: 'bow', men: 36, heart: 68, x: 1800, y: 2700, face: 0 },
        { party: 'hudleston', name: 'Hudleston’s riders', arm: 'horse', men: 26, heart: 72, x: 1300, y: 3000, face: 0 },
        { party: 'scots', name: 'The first Annandale spears', arm: 'bill', men: men(n, 24), heart: heart + 4, x: 4100, y: 2350, face: 8 },
        { party: 'scots', name: 'The captain of Annandale’s own', arm: 'bill', men: men(n, 24), heart: heart + 6, x: 4100, y: 2850, face: 8 },
        { party: 'scots', name: 'The Lochmaben spears', arm: 'bill', men: men(n, 16), heart, x: 4700, y: 2050, face: 8 },
        { party: 'scots', name: 'The Annandale bowmen', arm: 'bow', men: men(n, 12), heart, x: 3900, y: 2600, face: 8 },
        { party: 'scots', name: 'The Annandale riders', arm: 'horse', men: men(n, 14), heart: heart + 2, x: 5400, y: 1200, face: 8 },
        { party: 'scots', name: 'The Lochmaben riders', arm: 'horse', men: men(n, 10), heart, x: 5400, y: 3300, face: 8 },
      ],
    };
  }
  if (id === 'esk') {
    const n = ((40 + own * 0.9) * HARDER.esk[h.difficulty]) / 100;
    const kind = h.trust >= FRIENDLY;
    return {
      parties: [
        { key: 'piel', name: 'The company from Piel', side: 1, captain: 'the German captain', with: 0 },
        ...(kind ? [] : [{ key: 'furness', name: 'Broughton’s people', side: 1 as const, captain: null, with: 0 }]),
      ],
      rows: [
        { party: 'piel', name: 'The first pikes', arm: 'pike', men: men(n, 27), heart: heart + 12, x: 4200, y: 1850, face: 8 },
        { party: 'piel', name: 'The second pikes', arm: 'pike', men: men(n, 23), heart: heart + 8, x: 4550, y: 2200, face: 8 },
        { party: 'piel', name: 'The Irish', arm: 'bill', men: men(n, 24), heart: heart - 6, x: 4350, y: 1250, face: 8 },
        ...(kind ? [] : [
          { party: 'furness', name: 'Broughton’s bowmen', arm: 'bow' as const, men: men(n, 14), heart: heart - 8, x: 3950, y: 2250, face: 8 },
          { party: 'furness', name: 'Broughton’s bills', arm: 'bill' as const, men: men(n, 12), heart: heart - 8, x: 4700, y: 1700, face: 8 },
        ]),
      ],
    };
  }
  const king = STOUT[h.difficulty];
  // Those sent to watch you are as many as you would seem to need.
  const n = (own * { gentle: 70, fair: 92, hard: 114 }[h.difficulty]) / 100;
  const watch: Row[] = own ? [
    { party: 'watch', name: 'The bowmen of the watch', arm: 'bow', men: men(n, 22), heart: 64 + king, x: 6000, y: 2950, face: 4 },
    { party: 'watch', name: 'The bills of the watch', arm: 'bill', men: men(n, 34), heart: 68 + king, x: 5900, y: 3250, face: 4 },
    { party: 'watch', name: 'The king’s outriders', arm: 'horse', men: men(n, 18), heart: 70 + king, x: 7000, y: 3150, face: 4 },
    { party: 'watch', name: 'The second bills of the watch', arm: 'bill', men: men(n, 30), heart: 68 + king, x: 7000, y: 2650, face: 4 },
  ] : [];
  return {
    parties: [
      { key: 'william', name: 'Sir William Stanley’s men', side: -1, captain: 'Sir William', with: 0 },
      { key: 'lathom', name: 'Lord Stanley’s men', side: -1, captain: 'Lord Stanley', with: 0 },
      { key: 'oxford', name: 'Oxford’s van', side: 0, captain: 'Oxford', with: 1 },
      { key: 'henry', name: 'Henry Tudor and his guard', side: 0, captain: 'Henry Tudor', with: 0 },
      { key: 'norfolk', name: 'Norfolk’s van', side: 1, captain: 'Norfolk', with: 1 },
      { key: 'king', name: 'The king’s household', side: 1, captain: 'King Richard', with: 0 },
      ...(own ? [{ key: 'watch', name: 'The watch on the Stanleys', side: 1 as const, captain: null, with: 0 }] : []),
      { key: 'north', name: 'Northumberland’s men', side: -1, captain: 'Northumberland', with: 0 },
    ],
    rows: [
      { party: 'william', name: 'Sir William’s riders', arm: 'horse', men: 44, heart: 80, x: 4750, y: 4200, face: 12 },
      { party: 'william', name: 'Sir William’s bills', arm: 'bill', men: 54, heart: 76, x: 4350, y: 4350, face: 12 },
      { party: 'lathom', name: 'Lord Stanley’s bills', arm: 'bill', men: 60, heart: 78, x: 2350, y: 4600, face: 12 },
      { party: 'lathom', name: 'Lord Stanley’s bowmen', arm: 'bow', men: 50, heart: 74, x: 2850, y: 4550, face: 12 },
      { party: 'oxford', name: 'Oxford’s archers', arm: 'bow', men: 44, heart: 76, x: 2450, y: 1900, face: 0 },
      { party: 'oxford', name: 'Oxford’s own', arm: 'arms', men: 46, heart: 90, x: 2150, y: 1850, face: 0 },
      { party: 'oxford', name: 'Savage’s men', arm: 'bill', men: 50, heart: 80, x: 2150, y: 1350, face: 0 },
      { party: 'oxford', name: 'Talbot’s men', arm: 'bill', men: 50, heart: 78, x: 2150, y: 2350, face: 0 },
      { party: 'henry', name: 'Henry Tudor and his guard', arm: 'arms', men: { gentle: 25, fair: 22, hard: 20 }[h.difficulty], heart: 77, x: 1200, y: 2800, face: 0 },
      { party: 'henry', name: 'Henry’s few foot', arm: 'bill', men: 16, heart: 68, x: 1150, y: 3200, face: 0 },
      { party: 'norfolk', name: 'Norfolk’s archers', arm: 'bow', men: 44, heart: 76 + king, x: 5350, y: 1900, face: 8 },
      { party: 'norfolk', name: 'Norfolk’s own', arm: 'arms', men: 38, heart: 82 + king, x: 5650, y: 1950, face: 8 },
      { party: 'norfolk', name: 'The bills of the van', arm: 'bill', men: 50, heart: 76 + king, x: 5650, y: 1400, face: 8 },
      { party: 'norfolk', name: 'The second bills of the van', arm: 'bill', men: 44, heart: 74 + king, x: 5650, y: 2450, face: 8 },
      { party: 'king', name: 'The king and his riders', arm: 'horse', men: 60, heart: 96 + king, x: 6500, y: 1900, face: 8 },
      { party: 'king', name: 'The king’s household on foot', arm: 'arms', men: 40, heart: 84 + king, x: 6750, y: 2350, face: 8 },
      { party: 'king', name: 'The king’s guns', arm: 'gun', men: 14, heart: 66, x: 6000, y: 1650, face: 8 },
      { party: 'north', name: 'Northumberland’s bills', arm: 'bill', men: 60, heart: 74, x: 7350, y: 1300, face: 8 },
      ...watch,
    ],
  };
}
