/** The numbers of the ninth chapter (dalegarth-design.md, D11, "Piel, 1487"), in one place. piel.ts and pielquestions.ts have what is done with them. */
import type { Difficulty, EndingKey } from './types';

type By = Record<Difficulty, number>;
/** What Sir Thomas Broughton thinks of a house on the morrow of Bosworth, by how it came out of it. He is supposed to have been on the other side. */
export const FRIEND_AT: Record<EndingKey, number> = { honour: 15, thanks: 20, late: 30, home: 45, pardon: 60, attainted: 75 };
/** A friend at this and over keeps his own people out of a fight with you, takes a third less, and sees that you are paid in full. Under LITTLE they help themselves to more. */
export const FRIEND = 60;
export const LITTLE = 25;
/** Men who can be called together in two days. The rest are too far off, or have not heard. */
export const READY: By = { gentle: 90, fair: 80, hard: 72 };
/** Loads one man can hide or drive in the time; and one load in so many is spoilt by it. */
export const CARRIES = 1;
export const SPOILT = 20;
/** Of the corn and food they can find, what they ask to buy, and what they take where nobody sells it to them, in a hundred. Never more of either than so many loads. */
export const ASKED: By = { gentle: 20, fair: 25, hard: 30 };
export const ASKED_MOST = 45;
/** Nobody walks four miles over the fell with a cart to buy less than this. */
export const ASKED_LEAST = 3;
export const TAKEN: By = { gentle: 45, fair: 55, hard: 65 };
export const CARTS = 140;
/** Of what the packmen would give for it, in a hundred. */
export const PAYS: By = { gentle: 90, fair: 75, hard: 60 };
export const PONIES = 6;
/** Those who stand at the ford: at the least, and the most of them who can be ordered about in one place. */
export const STAND_LEAST = 16;
export const STAND_MOST = 100;
export const AT_FORD = 24;
/** Men asked for by the Earl in May, and men who go with Broughton in June. One in ten of the first does not come home, and two in five of the second, but never more than half. */
export const CALL = 24;
export const EARL_LOSES = 10;
export const GO = 32;
export const REBEL_LOSES = 40;
export const SCUTAGE = 1920;
/** The bond for Broughton's good behaviour. */
export const BOND = 4800;
export const FELLS_FOOD = 8;
export const LOVELL_PONIES = 2;
/** August 1487: a king's thanks, a fine for a pardon, and what a word from the Earl brings it down to. */
export const THANKS = 3600;
export const FINE = 4800;
/** Whoever has not so much in the strongbox may have it for what there is, if there is this. */
export const FINE_LEAST = 480;
/** Or in corn and food, for a house with a barn and no silver: about as much as the least. */
export const FINE_CORN = 40;
export const FINE_SHARE = 4;
export const SPOKEN_FINE = 1200;
/** What a magistrate who owes you something finds that other people owe you. */
export const FINED = 360;
export const SPEAKS = 60;
/**
 * Loads of corn and food asked for at the close: so many for every hundred households there were when it opened, and never less than so much in a hundred of what was in the barn. Of a
 * house that began hungry (`hungry`, pielbase.ts) as many as it may hope for. The house of the lone start has a figure of its own.
 */
export const LASTS: By = { gentle: 45, fair: 84, hard: 80 };
export const KEEPS: By = { gentle: 40, fair: 42, hard: 44 };
export const HUNGRY: By = { gentle: 40, fair: 45, hard: 50 };
export const ALONE: By = { gentle: 240, fair: 268, hard: 340 };
/** A house with less than half a load to a household is a hungry one. The Earl will make it up to that and no more, or to a whole load for a house that began so, and thinks so much the worse of it. */
export const BEGGED = 10;
/** Paths to be laid with stone, over those there were. Nobody does it unless he is told to. */
export const LAYS: By = { gentle: 3, fair: 4, hard: 5 };
/** The aims: loads of arms, and how many more than there were at the opening; the king's opinion once word of Stoke has come; and silver while the corn is cut. */
export const ARMS = 8;
export const MORE_ARMS: By = { gentle: 1, fair: 1, hard: 1 };
/** And from Lady Day 1487, when there is a boy in Ireland whom some people call king, so many more again: what was enough for a quiet year is not enough for that one. */
export const AGAIN: By = { gentle: 1, fair: 3, hard: 3 };
export const KING_AT = 60;
export const PURSE = 1440;
