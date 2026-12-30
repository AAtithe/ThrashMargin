/**
 * The words of the ninth chapter: the page it opens with, by how the house came out of Bosworth, what is told of Stoke, and the eight endings. A page is ninety words
 * at most, for a phone, in paragraphs split by a blank line. What is recorded and what is not is in bird-and-bastard-history.md, "Michaelmas 1485 to the end of 1487".
 */
import { menIn } from './host';
import { money } from './money';
import { PARDONED } from './pielbase';
import { BOND } from './pielrules';
import type { CodaEnd, EndingKey, GameState } from './types';

const NUMBERS = ['nobody', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const words = (n: number): string => NUMBERS[n] ?? String(n);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const FELLS = 'Sir Thomas Broughton, of the tower at Broughton, is not to have it. He is in the woods above Furness with a number of friends.';
/** The first of it, by how it went in 1485: what the king knows of you, and where Broughton is. */
const FIRST: Record<EndingKey, string> = {
  honour: `King Henry has written to you, and the letter is in the chest with the spoons. He has pardoned the north, all but a few men. ${FELLS}`,
  thanks: `King Henry has thanked you, in a short letter with a purse in it. He has pardoned the north, all but a few men. ${FELLS}`,
  late: `You are on the list of the king’s friends, some way down. He has pardoned the north, all but a few men. ${FELLS}`,
  home: `The king has not written, and you have not written to remind him. He has pardoned the north, all but a few men. ${FELLS}`,
  pardon: `You were for King Richard, and have the king’s pardon with everybody else in the north, all but a few men. ${FELLS}`,
  attainted: 'King Henry has pardoned the north, all but a few men by name, and yours is one of the names. Sir Thomas Broughton’s is another. He is in the woods above Furness with a number of friends. You are at home, because nobody has come to say that you may not be.',
};
/** A dale that was carried on comes in later, when he is out of them. */
const OUT = 'Sir Thomas Broughton was not to have it, and was a year in the woods above Furness with a number of friends. He has it now, and is at home in his tower.';
export const openingFor = (s: GameState): string => `${(s.saga?.coda?.from ?? 0) < PARDONED ? FIRST[s.saga?.coda?.was ?? 'home'] : FIRST[s.saga?.coda?.was ?? 'home'].replace(FELLS, OUT).replace('Sir Thomas Broughton’s is another. He is in the woods above Furness with a number of friends.', 'Sir Thomas Broughton’s was another. He was a year in the woods above Furness, and then was pardoned after all, and is at home in his tower.')}\n\nThe war is over, and everybody is tired of it. There is Ireland, too, where nobody seems to have been told. You have until Christmas 1487 to feed your people, and to be known for as little as possible.`;

export const PAGE = {
  opening: '',
  opens: ['The landing in Furness, in June 1487, and who is to have your corn.', 'A fight at your own ford, if you choose it.'],
  aim: 'Fill the barn, lay in arms, and keep your name out of an act of parliament',
  note: 'Recorded: Broughton was left out of the king’s pardon in 1485, was told in July 1486 to come out of hiding, was pardoned that August, and in March 1487 was made a magistrate for Cumberland. The boy was crowned in Dublin in the last week of May. An army landed in Furness on Monday 4 June and was at Masham, eighty-eight miles off, on the Friday. The act that condemned it says that there were eight thousand of them. Stoke was fought on 16 June.\n\nDisputed: that they landed on Piel itself, and by which way they went east. The number of King Edward the Sixth is what a clerk at York wrote over his copy of the boy’s letter. The letter says only “By the King”.\n\nInvented: everything that happens in Eskdale. No record brings any of that army here, or puts anybody from Dalegarth on either side. The letters to you, the men the Earl asks for, the bond, the ponies, the company at the ford and the man in the barn are the game’s own. Their letter from Masham says that they would pay for what they took, and no robbery in Furness or Cumberland is recorded of them.',
};

const spelt = (n: number, one: string, many: string): string => `${cap(words(n))} ${n === 1 ? one : many}`;
/** Word of Stoke, as it comes over the fells, with the count of whoever of yours was there. */
export function stokeText(s: GameState): string {
  const c = s.saga!.coda!;
  const x = c.men;
  const battle = 'It was fought on the sixteenth, at a village called Stoke, near Newark. The Germans stood until there were hardly any of them. They say that the Irish had no armour, and that the king had archers. They say four thousand dead, and that the king lost nobody whom anybody has heard of.\n\nThe Earl of Lincoln is dead, and so is the German captain. The boy is taken, and is to be found something to do in the kitchens. Of Broughton some say one thing, and some another.';
  if (!x) return battle;
  const home = menIn(x.companies);
  const went = home + x.dead;
  const count = `${spelt(went, 'man', 'men')} went from here. ${x.dead ? `${spelt(x.dead, 'is', 'are')} buried there, or near there.` : 'None of them was killed.'} ${home ? `${spelt(home, 'is', 'are')} on the way home${x.to === 'broughton' ? ', by night, and not together' : ', with a letter from Lord Strange to say that they were very useful'}.` : ''}`.trim();
  return x.to === 'broughton' ? `${battle}\n\n${count}` : `${battle}\n\nLord Strange brought the king a great host of the Earl’s people, enough by themselves to have done it, as one of them has told everybody since. ${count}`;
}

/** What went south with the company, and for how much. */
function took(s: GameState): string {
  const t = s.saga!.coda!.took;
  const ponies = `${t.ponies === 1 ? 'a pony' : `${words(t.ponies)} ponies`}`;
  return t.loads ? `${spelt(t.loads, 'load', 'loads')} of corn and food went with them${t.ponies ? `, and ${ponies} to carry it` : ''}${t.pence ? `, and ${money(t.pence)} came` : ''}.` : t.ponies ? `They found nothing to eat, and took ${ponies}.` : 'They found nothing worth the carrying.';
}
/** Those killed at the ford. */
function fallen(s: GameState): string {
  const f = s.saga!.fields?.find(x => x.of === 'esk');
  return !f ? '' : f.dead ? ` Of the ${words(f.went)} who stood there ${words(f.dead)} ${f.dead === 1 ? 'is' : 'are'} in the churchyard.` : ' Nobody of yours was killed.';
}
function stoke(s: GameState): string {
  const x = s.saga!.coda!.men;
  if (!x) return '';
  const went = menIn(x.companies) + x.dead;
  return ` ${cap(words(went))} went, and ${x.dead ? `${words(x.dead)} did not come home` : 'all of them came home'}.`;
}
/** Of a house that held the ford, or lost it, with men away besides. */
const earls = (s: GameState): string => (s.saga!.coda!.men?.to === 'derby' ? ` You had men with the Earl’s son besides.${stoke(s)}` : '');

/** Excepted by name in 1485, and never sworn or pardoned since. */
export const stillOut = (s: GameState): boolean => s.saga!.coda!.was === 'attainted' && !s.saga!.marks.sworn && !s.saga!.marks.sued;
/** The bond for Broughton, in a sentence of its own for every ending, or ''. */
export function bondText(s: GameState): string {
  const m = s.saga!.marks;
  if (!m.surety) return '';
  const had = m.bond ?? 0;
  return `You were bound in ${money(BOND)} for Sir Thomas Broughton’s good behaviour. ${had === BOND ? 'The king’s receiver had it at Michaelmas.' : had ? `The king’s receiver had what there was at Michaelmas, which was ${money(had)}.` : 'There was nothing in the strongbox at Michaelmas for the king’s receiver to have.'}`;
}
export const ENDS: Record<CodaEnd, { name: string; text: (s: GameState) => string }> = {
  ford: {
    name: 'The Ford Was Held',
    text: s => `They came for corn, and went away without it.${fallen(s)} It is a small ford, and there was a battle at it, and it was about oatmeal.\n\nThe king knows of it. He has been held up at a good many fords himself.${earls(s)}`,
  },
  corn: {
    name: 'The Corn Went South',
    text: s => `You stood at the ford, and they came over it. ${took(s)}${fallen(s)}\n\nIt went to feed an army that had nine days left to eat. Nobody has blamed you. People have been to look at the place.${earls(s)}`,
  },
  earl: {
    name: 'The Earl’s Men',
    text: s => `Your men were at Stoke in the Earl of Derby’s company.${stoke(s)} At home you shut the door. ${took(s)}\n\nIt can be told either way, and you have found that people will let you choose.`,
  },
  both: {
    name: 'Both Sides of the Book',
    text: s => `You sent men to the Earl, and sold corn to the people he was sent to fight.${stoke(s)} ${took(s)}\n\nIn the reeve’s account the two are on facing pages. He has asked whether you would like a leaf put in between.`,
  },
  paid: {
    name: 'Paid For',
    text: s => `They asked for corn, and you sold it to them. ${took(s)} It was fairly done on both sides, and it was treason.\n\n${s.saga!.marks.sued ? 'You have the king’s pardon for it.' : 'Nobody has proved it.'} There are some coins in the box with King Edward’s name on them, and no number. The packmen take them by weight.`,
  },
  shut: {
    name: 'The Door Stayed Shut',
    text: s => `They came, and knocked, and nobody was in. ${took(s)}\n\nThere were two kings and a great many earls in it, and none of it was about you. ${s.saga!.marks.surety ? 'You would have come out of it owing nothing to anybody, if you had not put your name to a paper about Sir Thomas Broughton.' : stillOut(s) ? 'It has left you as you were: a dead man in law since 1485, with a good barn.' : 'You have come out owing nothing to anybody, and there are not many houses between the Duddon and the Derwent that can say as much.'}`,
  },
  sued: {
    name: 'Home by the High Ways',
    text: s => `You went south with Sir Thomas Broughton, for a king of ten years old.${stoke(s)}\n\nYou have a pardon, under a seal the size of a plate. It says that you did something, and does not say what. The boy is turning the king’s spit, and is thought to be quite good at it.`,
  },
  named: {
    name: 'In the Act',
    text: s => `You went south with Sir Thomas Broughton, for a king of ten years old, and did not ask to be forgiven.${stoke(s)}\n\nYou are in the act of parliament, by name, and in law there is nobody at Dalegarth. The king’s men have been, and written that down, and had their dinner, and gone home over the pass before the snow.`,
  },
};
