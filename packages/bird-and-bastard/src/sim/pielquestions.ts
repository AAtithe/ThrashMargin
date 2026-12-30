/**
 * What is put to the head of the house in the ninth chapter (piel.ts has the rules, questions.ts how a question is put). An answer's `does` states its figures from
 * the constants `act` uses. One answer to every question can always be given. What is recorded of each is in bird-and-bastard-history.md, sections 1 to 8.
 */
import { cottagesOf, lostMost } from './bosworth';
import { companiesOf, menIn, takeOut, beasts } from './host';
import { FREEHOLD, manorsOf } from './land';
import { homesIn } from './growth';
import { inStore } from './logistics';
import { hungry } from './pielbase';
import { lordOf, pleased } from './lords';
import { pay } from './manor';
import { money } from './money';
import { askedFor, atFord, barred, cornIn, foes, friends, goSouth, goingWith, hearts, holdFord, loads, pick, sell, sendWith, takenFrom, worth } from './piel';
import { AT_FORD, BEGGED, BOND, CALL, FELLS_FOOD, FINE, FINE_CORN, FINE_SHARE, FINE_LEAST, FINED, FRIEND, GO, LITTLE, LOVELL_PONIES, PAYS, PONIES, SCUTAGE, SPEAKS, SPOKEN_FINE, THANKS } from './pielrules';
import { stokeText } from './pielwords';
import { passTo } from './realm';
import { roll } from './rng';
import { FIRST_YEAR, SEASON, YEAR, yearOf } from './rules';
import { tell } from './tick';
import type { Answer, Put } from './questions';
import type { GameState } from './types';

const on = (year: number, season: number, tick: number) => (year - FIRST_YEAR) * YEAR + season * SEASON + tick;
const coda = (s: GameState) => s.saga!.coda!;
const mark = (s: GameState, k: string) => { s.saga!.marks[k] = 1; };
const plain = (t: string) => () => t;
const dice = (s: GameState, n: number) => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
const king = (s: GameState, by: number, text: string) => pleased(s, 'crown', by, text, yearOf(s.tick));
const earl = (s: GameState, by: number, text: string) => pleased(s, 'stanley', by, text, yearOf(s.tick));
/** You are excepted from the king's pardon by name, as Broughton is. */
const excepted = (s: GameState): boolean => coda(s).was === 'attainted';
/** Land the king took after Bosworth that nobody has had of him since. */
const lost = (s: GameState): number[] => (excepted(s) ? s.saga!.ending!.land.filter(id => s.realm!.owner[id] === FREEHOLD) : []);
const names = (s: GameState, l: readonly number[]): string => { const x = l.map(id => manorsOf(s).manors[id].name); return x.length > 1 ? `${x.slice(0, -1).join(', ')} and ${x[x.length - 1]}` : x[0]; };
/** Loads of it that will do in place of a fine: a share of what there is, and never fewer than are worth the carting. */
const cornFine = (s: GameState): number => Math.max(FINE_CORN, Math.ceil(cornIn(s) / FINE_SHARE));
/** What can be said to an empty barn. */
const lent = (s: GameState): Answer[] => {
  // Half a load to a household, less what there is; and a whole one to a house that came to this chapter hungry, which has nothing behind it.
  const t = coda(s).then;
  const bare = (t.corn ?? 0) * 2 < (t.Households ?? 0);
  const n = Math.max(1, (bare ? homesIn(s) : Math.ceil(homesIn(s) / 2)) - cornIn(s));
  const meal = n >> 1;
  return [
    { id: 'ask', label: 'Ask the Earl', does: `${loads(n)} of meal and oats come over the sands: ${bare ? 'a' : 'half a'} load to a household, with what there is. The Earl thinks ${BEGGED} the worse of you.`, act: d => {
      const hall = d.buildings.find(b => b.kind === 'hall')!;
      for (const [g, k] of [['meal', meal], ['oats', n - meal]] as const) { hall.stock[g] += k; d.book[g].in += k; }
      earl(d, -BEGGED, 'You asked him for bread'); tell(d, `${loads(n)} of meal and oats have come over the sands from Lathom, with a man to see them counted.`, 'good');
    } },
    { id: 'bear', label: 'Say nothing, and go short', does: 'Nothing comes. Every heart falls 3.', act: d => { hearts(d, -3); tell(d, 'Nothing has been said at Lathom. A good deal has been said here.', 'bad'); } },
  ];
};
const NOBODY = (n: number) => `It wants ${n} men who could go and leave somebody at home, and there are not so many.`;
/** Sworn, and pardoned: what the king has of yours comes back with it. */
function sworn(s: GameState): void {
  const back = lost(s);
  for (const id of back) passTo(s, id, 0);
  mark(s, 'sworn');
  if (back.length) tell(s, `${names(s, back)} ${back.length > 1 ? 'are' : 'is'} yours again, under the king’s seal.`, 'good');
}
const givesBack = (s: GameState): string => (excepted(s) ? ` You are pardoned by name${lost(s).length ? `, and ${names(s, lost(s))} ${lost(s).length > 1 ? 'are' : 'is'} yours again` : ''}.` : '');

export const QUESTIONS: readonly Put[] = [
  {
    id: 'fells', chapter: 9, at: on(1485, 2, 200), by: on(1485, 3, 300), title: plain('Men in the woods'),
    text: s => `${excepted(s) ? 'The king has pardoned the north, all but a few men by name. You are one of them, and Sir Thomas Broughton is another.' : 'The king has pardoned the north, all but a few men by name, and Sir Thomas Broughton is one of them.'} He is in the woods above Furness with a number of others, and it has begun to rain.\n\nOne of his people has come to your kitchen door after dark. He has not said who sent him. He is looking at the oatmeal.`,
    choices: s => [
      { id: 'feed', label: 'Send him back with something to eat', does: `${loads(FELLS_FOOD)} of corn and food. Broughton thinks 15 better of you, and the king 5 the worse: he hears of most things in the end.`, no: cornIn(s) < FELLS_FOOD ? `There ${cornIn(s) === 1 ? 'is 1 load' : `are ${cornIn(s)} loads`} in the store.` : null,
        act: d => { for (const [g, n] of pick(d, FELLS_FOOD)) takeOut(d, g, n); friends(d, 15, 'You fed him in the woods', 1485); king(d, -5, 'Somebody in Eskdale fed his enemies'); tell(d, `${loads(FELLS_FOOD)} have gone over the Duddon by night, and nobody has asked where.`); } },
      { id: 'none', label: 'Say that you saw nobody', does: 'Broughton thinks 5 the worse of you.', act: d => { friends(d, -5, 'You sent his man away', 1485); tell(d, 'Broughton’s man has gone away as he came.'); } },
      { id: 'tell', label: 'Write to Lathom where they lie', does: 'The Earl of Derby thinks 8 better of you, and the king 5. Broughton thinks 25 the worse.', act: d => { earl(d, 8, 'You told him who was in the woods'); king(d, 5, 'You told the Earl who was in the woods'); friends(d, -25, 'You told the Earl where he lay', 1485); tell(d, 'The Earl of Derby thanks you for your letter. He had heard about the woods.'); } },
    ],
  },
  {
    id: 'dearth', chapter: 9, at: on(1485, 3, 60), by: on(1485, 3, 400), when: s => hungry(s) && s.tick <= on(1485, 3, 400), title: plain('An empty barn'),
    text: s => `There ${cornIn(s) === 1 ? 'is 1 load' : `are ${cornIn(s) || 'no'} loads`} of corn and food in the barn, and ${homesIn(s)} households looking at ${cornIn(s) === 1 ? 'it' : 'them'}. The reeve has counted twice, in case it was a mistake.\n\nThe Earl of Derby has corn at Lathom, more than anybody could want. He likes to be asked.`,
    choices: s => lent(s),
  },
  {
    id: 'lovell', chapter: 9, at: on(1486, 0, 190), by: on(1486, 0, 500), title: plain('A gentleman with no luggage'),
    text: plain('There has been a rising about Ripon, for King Richard’s friends, now that there is no King Richard. The king was at York with hardly an army. He sent heralds to offer a pardon, and most of the rising went home to think about it.\n\nIts captain was Lord Lovell, who had been the last king’s chamberlain. He has ridden over the fells by night, and is with Broughton. He would like to go on from there as soon as may be, and it is a long way to anywhere.'),
    choices: s => [
      { id: 'ponies', label: 'Lend him ponies', does: `${LOVELL_PONIES} ponies, which do not come back. Broughton thinks 15 better of you, and the king 8 the worse.`, no: s.ponies < LOVELL_PONIES ? `There ${s.ponies === 1 ? 'is 1 pony' : `are ${s.ponies || 'no'} ponies`} in the dale.` : null,
        act: d => { beasts(d, LOVELL_PONIES); friends(d, 15, 'You horsed Lord Lovell', 1486); king(d, -8, 'Lord Lovell rode away on something'); tell(d, 'Two ponies have gone over the Duddon, and Lord Lovell with them. He said that he would remember it.'); } },
      { id: 'none', label: 'Have nothing to spare', does: 'Nobody thinks the better or the worse of you.', act: d => tell(d, 'Lord Lovell has gone on without your help. People do.') },
      { id: 'york', label: 'Send word to the king at York', does: 'He will be gone before anybody comes. The king thinks 10 better of you, and the Earl of Derby 3. Broughton thinks 20 the worse.', act: d => { king(d, 10, 'You sent him word of Lord Lovell'); earl(d, 3, 'You sent the king word of Lord Lovell'); friends(d, -20, 'You sent to York about his guest', 1486); tell(d, 'The king’s men came to Broughton, and found it swept.'); } },
    ],
  },
  {
    id: 'oath', chapter: 9, at: on(1486, 1, 350), by: on(1486, 2, 100), title: plain('Oaths taken here'),
    text: s => s.tick > on(1486, 2, 150) ? 'Two knights rode through Furness last August with a box of pardons, for whoever would swear to be the king’s man, and no fee asked. Sir Thomas Broughton had one, and is at home again. There is one left at the bottom of the box, and it has your name on it.\n\nThey have sent to say that it need not be wasted. They would still like somebody respectable to be bound for him, that he will be good.' : `The king has changed his mind about the woods. Two knights are riding through Furness and Cartmel with a box of pardons, and whoever swears to be his man may have one, and no fee asked. Broughton has come down and sworn with the rest.${excepted(s) ? ' There is one in the box with your name on it.' : ''}\n\nThey would like somebody respectable to be bound for him, that he will be good.`,
    choices: s => [
      { id: 'surety', label: 'Swear, and be bound for Broughton', does: `Broughton thinks 20 better of you, and the king 4.${givesBack(s)} Nothing is paid today. If he is ever out against the king, you owe ${money(BOND)} at the Michaelmas after.`,
        act: d => { mark(d, 'surety'); sworn(d); friends(d, 20, 'You were bound for him', 1486); king(d, 4, 'You swore, and stood surety'); tell(d, `You are bound in ${money(BOND)} for Sir Thomas Broughton, who is very much obliged to you.`); } },
      { id: 'swear', label: 'Swear for yourself', does: `The king thinks 10 better of you.${givesBack(s)} Broughton thinks 3 the worse.`, act: d => { sworn(d); king(d, 10, 'You swore to be his man'); friends(d, -3, 'You would not be bound for him', 1486); tell(d, 'You have sworn to be the king’s man. It was done in a barn, with a great deal of wax.', 'good'); } },
      { id: 'home', label: 'Stay at home', does: `The king thinks 6 the worse of you.${excepted(s) ? ' You are not pardoned.' : ''}`, act: d => { king(d, -6, 'You did not come to swear'); tell(d, 'The two knights have gone by, and have made a note of who was not there.'); } },
    ],
  },
  {
    id: 'bench', chapter: 9, at: on(1487, 0, 20), by: on(1487, 0, 280), when: s => !s.saga!.marks.landing, title: plain('On the bench'),
    text: plain('There is a new commission of the peace for Cumberland, and Sir Thomas Broughton is on it. A year ago he was living in a wood. He is a magistrate now, and rides about seeing to other people’s behaviour.\n\nHe has stopped at your door on his way to the sessions, to ask whether there is anything you would like seen to.'),
    choices: () => [
      { id: 'fines', label: 'Give him a list', does: `He finds that ${money(FINED)} is owing to you, and has it out of them. Every heart falls 3. Broughton thinks 5 better of you.`, act: d => { pay(d, 'received', FINED); hearts(d, -3); friends(d, 5, 'You had a use for him on the bench', 1487); tell(d, `Sir Thomas Broughton has sat, and ${money(FINED)} has come in from people who had thought it was forgotten.`); } },
      { id: 'mercy', label: 'Ask him to let your people off', does: 'Every heart rises 4. Broughton thinks 3 better of you, and the king 3 the worse.', act: d => { hearts(d, 4); friends(d, 3, 'You asked him for mercy, and he was in a position to know', 1487); king(d, -3, 'Nobody in Eskdale was fined at the sessions'); tell(d, 'Sir Thomas Broughton has sat, and has found nothing the matter with anybody in Eskdale.', 'good'); } },
      { id: 'none', label: 'Say that all is quiet', does: 'Nothing is changed. Broughton thinks 2 the worse of you.', act: d => { friends(d, -2, 'You had no use for a magistrate', 1487); tell(d, 'Sir Thomas Broughton has gone on to the sessions. He said that quiet was what he had told the king.'); } },
    ],
  },
  {
    id: 'call', chapter: 9, at: on(1487, 0, 320), by: on(1487, 0, 440), title: plain('The boy in Dublin'),
    text: s => `The Irish have a boy who says that he is the Earl of Warwick, and ought to be king. King Henry has an Earl of Warwick already, in the Tower. There are two thousand Germans in Dublin, and ships.\n\nThe Earl of Derby’s son is to raise Lancashire for the king, and the Earl asks his cousin in Eskdale for ${CALL} men. They would be home in July.`,
    choices: s => {
      const l = goingWith(s, 'derby');
      return [
        { id: 'men', label: `Send ${CALL} men to Lathom`, does: `${CALL} men, from ${l ? cottagesOf(companiesOf(s, l, AT_FORD)) : 0} cottages, armed by the Earl. About one in ten will not come back. They cannot be in Eskdale as well. The Earl thinks 12 better of you, and the king 8.`, no: l ? null : NOBODY(CALL),
          act: d => { sendWith(d, 'derby'); earl(d, 12, 'You sent him your men'); king(d, 8, 'Your men went to Lord Strange'); tell(d, `${menIn(coda(d).men!.companies)} men are gone to Lathom, by the sands.`); } },
        { id: 'silver', label: 'Send silver instead', does: `${money(SCUTAGE)}. Nobody goes. The Earl thinks 5 better of you.`, cost: SCUTAGE, act: d => { pay(d, 'gifts', SCUTAGE); earl(d, 5, 'You sent him silver for men'); tell(d, 'The Earl has your silver, and has found somebody in Ormskirk to stand in your place.'); } },
        { id: 'none', label: 'Say that it is seed time', does: 'Nobody goes. The Earl thinks 8 the worse of you.', act: d => { earl(d, -8, 'You sent him nobody'); tell(d, 'You have written to the Earl that it is seed time. He has land of his own, and knows when seed time is.'); } },
      ];
    },
  },
  {
    // Put by piel.ts when the company is at the ford, and not by the calendar.
    id: 'asked', chapter: 9, at: 0, road: true, title: plain('A company at the ford'),
    text: s => {
      const c = coda(s);
      return `They are on the far bank: Germans with very long spears, some Irish with none, and one of Broughton’s people to say what they want. It is corn. The army has gone east, and they are to catch it up.\n\nThey will pay, he says. King Edward does not rob his own people.${c.friend >= FRIEND ? ' He has been told to ask you kindly, and to take what you say.' : c.friend < LITTLE ? ' He says it looking at your barn, and not at you.' : ''} He would sooner that you came yourself, with men. There are about ${foes(s)} of them.\n\nThere ${cornIn(s) === 1 ? 'is' : 'are'} ${cornIn(s) ? loads(cornIn(s)) : 'no loads'} of corn and food that anybody could find.${askedFor(s, cornIn(s)) ? '' : ' They have looked, and stopped talking about the price.'}`;;
    },
    choices: s => {
      const food = cornIn(s);
      const want = askedFor(s, food);
      const take = takenFrom(s, food);
      const stand = atFord(s);
      const line = stand ? companiesOf(s, stand, AT_FORD) : [];
      const n = menIn(line);
      const go = goingWith(s, 'broughton');
      const kind = coda(s).friend >= FRIEND;
      const ponies = Math.min(PONIES, s.ponies);
      const lifted = `${loads(take)} of corn and food${ponies ? ` and ${ponies === 1 ? 'a pony' : `${ponies} ponies`}` : ''}`;
      return [
        { id: 'sell', label: 'Sell them corn', does: want ? `${loads(want)} ${want === 1 ? 'goes' : 'go'} with them, for ${money(worth(s, pick(s, want)))}: ${kind ? 'what the packmen would give' : `${PAYS[s.setup.difficulty]} in 100 of what the packmen would give`}. The king thinks 12 the worse of you, and the Earl of Derby 6. Broughton thinks 8 better.` : 'There is nothing to sell them, and they go away with that. The king still hears that you offered: he thinks 12 the worse of you, and the Earl 6.', act: sell },
        { id: 'hold', label: 'Hold the ford against them', does: `${n ? `${n} men stand, against about ${foes(s)}, and at most ${lostMost(n)} are lost.` : ''} Hold it, and they get nothing: the king thinks 15 better of you, and the Earl 8. Lose it, and they take ${lifted}; the king thinks 8 better, and the Earl 4.`.trim(),
          no: stand ? null : 'There are not the men at the hall, with something in their hands, to stand in a line.', act: holdFord },
        { id: 'shut', label: 'Shut the door, and say nothing', does: `Nobody is hurt. They help themselves to ${lifted}, and every heart falls 4. Broughton thinks 10 the worse of you, and the king nothing either way.`, act: barred },
        { id: 'go', label: 'Go with them', does: `${GO} men${go ? ` from ${cottagesOf(companiesOf(s, go, AT_FORD))} cottages` : ''} go${want ? ` with ${loads(Math.ceil(want / 2))} of corn` : ', with nothing to eat'}, for King Edward, who is ten. It is treason: the king thinks 40 the worse of you, and the Earl 30. Broughton thinks 40 better. Two in five may not come home, but never more than half are lost.`,
          no: coda(s).men ? 'You have men with the Earl of Derby’s son already. They would be killing each other.' : go ? null : NOBODY(GO), act: goSouth },
      ];
    },
  },
  {
    id: 'stoke', chapter: 9, at: 0, road: true, title: plain('Stoke'), text: stokeText,
    choices: () => [{ id: 'on', label: 'Go back to the hay', does: 'There is nothing to be done about it.', act: () => {} }],
  },
  {
    id: 'barn', chapter: 9, at: on(1487, 1, 40), by: on(1487, 1, 250), when: s => !!s.saga!.marks.told, title: plain('Somebody in the barn'),
    text: s => `They say at Ulverston that Sir Thomas Broughton was killed at Stoke. He is in your barn. ${coda(s).did === 'went' ? 'He came over the tops with two of your own people, who would like it known that they tried to lose him.' : coda(s).friend >= FRIEND ? 'He has come here because there are not many doors left, and yours was always one of the better ones.' : coda(s).friend < LITTLE ? 'He says that he would not have troubled you if there had been anybody else at all.' : 'He walked it, by night. He does not take up much room.'}\n\nThere is a boat at Ravenglass whose master does not ask people their names, if he is told beforehand that they have none.`,
    choices: s => [
      { id: 'boat', label: 'Put him on the boat', does: `The master wants ${money(480)}. Broughton thinks 20 better of you. There is one chance in four that the king hears of it, and then he thinks 20 the worse.`, cost: 480,
        act: d => { pay(d, 'gifts', 480); mark(d, 'boat'); friends(d, 20, 'You put him on a boat', 1487); if (dice(d, 4)) tell(d, 'A boat has gone out from Ravenglass on the night tide, a little lower in the water than it came.'); else { king(d, -20, 'Somebody saw a boat at Ravenglass'); tell(d, 'A boat has gone out from Ravenglass, and somebody has told the king about it.', 'bad'); } } },
      { id: 'none', label: 'Have no occasion to go to the barn', does: `He is gone in the morning${inStore(s, 'dairy') ? ', and a load of cheese and butter with him' : ''}. Nobody thinks the better or the worse of you.`,
        act: d => { if (inStore(d, 'dairy')) { takeOut(d, 'dairy', 1); tell(d, 'There was nobody in the barn. There were some cheeses in it yesterday.'); } else tell(d, 'There was nobody in the barn. The straw had been left very tidy.'); } },
      { id: 'send', label: 'Send to the Earl', does: `He is gone before anybody comes: people here have known him all his life. The Earl thinks 10 better of you, and the king 10. Broughton thinks 40 the worse. Every heart falls 3.`,
        act: d => { earl(d, 10, 'You sent word of Broughton'); king(d, 10, 'You sent word of Broughton'); friends(d, -40, 'You sent to the Earl when he was in your barn', 1487); hearts(d, -3); tell(d, 'The Earl’s men have been, and looked in the barn. Somebody had told him that they were coming.'); } },
    ],
  },
  {
    id: 'again', chapter: 9, at: on(1487, 1, 200), by: on(1487, 1, 400), when: s => hungry(s) && s.tick <= on(1487, 1, 400), title: plain('Hungry in August'),
    text: s => `It is five weeks to the corn, and there ${cornIn(s) === 1 ? 'is 1 load' : `are ${cornIn(s) || 'no'} loads`} of food in the barn for ${homesIn(s)} households. Half the north says the same this summer, and has an army to blame for it.\n\nThere is still corn at Lathom. The Earl is said to be keeping a list.`,
    choices: s => lent(s),
  },
  {
    id: 'progress', chapter: 9, at: on(1487, 1, 350), by: on(1487, 1, 500), title: s => (coda(s).did === 'held' || coda(s).did === 'lost' ? 'The king at Durham' : 'Something to explain'),
    text: s => {
      const c = coda(s);
      const head = 'The king is at Durham, on his way round the north, and the roads to him are full of people with something to explain.';
      if (c.did === 'held') return `${head} You have not. He has heard about the ford. His clerk writes to ask what it cost you, and what you would like, and hopes that it will be one thing and not two.`;
      if (c.did === 'lost') return `${head} He has heard about the ford, and that you lost it. His clerk writes that the king was once in a similar position himself, and would like to know what they had of you.`;
      if (c.did === 'went') return `${head} You have more than most. Pardons are to be had, under the great seal. It is not said what becomes of those who do not ask for one. There is to be a parliament in November.`;
      if (c.did === 'sold') return `${head} He has heard that some of the rebels ate well on their way to York, and that some of it was oatmeal. His clerk is writing to everybody who grows any.`;
      return `${head} His clerk writes to ask what was done in Eskdale when the king’s enemies came to it. It is a short letter, and there is a good deal of room left at the foot of it.`;
    },
    choices: s => {
      const c = coda(s);
      const friend = (lordOf(s, 'stanley')?.favour ?? 0) >= SPEAKS;
      const word = friend ? null : `He thinks ${lordOf(s, 'stanley')?.favour ?? 0} of you, and will say a word for anybody he puts at ${SPEAKS}.`;
      if (c.did === 'held' || c.did === 'lost') {
        const sum = c.did === 'held' ? THANKS : THANKS / 2;
        return [
          { id: 'silver', label: 'Ask for what it cost', does: `${money(sum)}, in the king’s own silver.`, act: (d: GameState) => { pay(d, 'received', sum); tell(d, `The king has sent ${money(sum)} to Eskdale, and thanks with it.`, 'good'); } },
          { id: 'word', label: 'Ask for nothing', does: 'The king thinks 14 better of you, and the Earl of Derby 5.', act: (d: GameState) => { king(d, 14, 'You held a ford for him, and sent no bill'); earl(d, 5, 'You asked the king for nothing'); tell(d, 'The king is not used to it, and has had the letter read to him twice.', 'good'); } },
        ];
      }
      const sue = (id: string, label: string, sum: number, no: string | null, done: string): Answer => {
        // A poor house may have it for what there is.
        const cost = Math.max(FINE_LEAST, Math.min(sum, s.silver));
        const all = cost === sum ? money(sum) : s.silver < FINE_LEAST ? `${money(FINE_LEAST)} at the least, in place of ${money(sum)}` : `${money(cost)}, which is what there is, in place of ${money(sum)}`;
        return {
          id, label, no, cost, does: `${all}. You are pardoned${c.did === 'went' ? ', and in no act' : ', and it is not spoken of again'}. The king thinks ${c.did === 'went' ? 25 : 10} better of you.`,
          act: (d: GameState) => { pay(d, 'law', cost); mark(d, 'sued'); king(d, c.did === 'went' ? 25 : 10, 'You sued for his pardon'); tell(d, done, 'good'); },
        };
      };
      if (c.did === 'went') return [
        sue('sue', 'Sue for a pardon', FINE, null, 'You have a pardon under the great seal. It is a handsome thing, and cost more than the roof.'),
        sue('earl', 'Ask the Earl to say a word', SPOKEN_FINE, word, 'The Earl has said a word, and you have a pardon under the great seal. He has not let you forget it.'),
        { id: 'corn', label: 'Offer him corn for it', does: `${loads(cornFine(s))} of corn and food, for the king’s household, which is at Durham and hungry${cornFine(s) > FINE_CORN ? `: a load in every ${FINE_SHARE}` : ''}. You are pardoned, and in no act. The king thinks 15 better of you.`, no: cornIn(s) < FINE_CORN ? `There ${cornIn(s) === 1 ? 'is 1 load' : `are ${cornIn(s)} loads`} in the store.` : null,
          act: d => { for (const [g, n] of pick(d, cornFine(d))) takeOut(d, g, n); mark(d, 'sued'); king(d, 15, 'You sued for his pardon, and paid in corn'); tell(d, 'You have a pardon under the great seal, and the king has your corn. It is not often that a clerk of the seal has to count oats.', 'good'); } },
        { id: 'wait', label: 'Say nothing, and see', does: 'Nothing is paid. In November parliament names those who were at Stoke, and you with them. The strongbox is forfeit, with whatever manors nobody lives on, and the king thinks nothing of you.', act: d => tell(d, 'You have not written to the king. He has other people’s letters to be going on with.') },
      ];
      if (c.did === 'sold') return [
        sue('own', 'Own to it, and pay', FINE / 2, null, 'You have told the king that you sold his enemies corn, and that they paid. He has kept the difference.'),
        sue('earl', 'Ask the Earl to say a word', SPOKEN_FINE / 2, word, 'The Earl has told the king that oatmeal is all one, and it is not spoken of again.'),
        { id: 'deny', label: 'Say that it was somebody else’s', does: 'Nothing is paid. One chance in two that he believes it. If he does not, he thinks 20 the worse of you.', act: d => { if (dice(d, 2)) tell(d, 'The king’s clerk thanks you for your letter, and is asking at Muncaster.'); else { king(d, -20, 'You told him that it was somebody else’s oatmeal'); tell(d, 'The king does not believe that it was somebody else’s oatmeal.', 'bad'); } } },
      ];
      return [
        { id: 'truth', label: 'Say that you shut the door', does: 'The king thinks 3 the worse of you. It is what most people did.', act: d => { king(d, -3, 'You shut your door in June'); tell(d, 'You have told the king that the door was shut. He says that he has heard of a great many doors.'); } },
        { id: 'gift', label: 'Send something with the letter', does: `${money(SCUTAGE)}. The king thinks 8 better of you.`, cost: SCUTAGE, act: d => { pay(d, 'gifts', SCUTAGE); king(d, 8, 'You wrote him a letter with something in it'); tell(d, 'The king has had your letter, and what was in it.'); } },
      ];
    },
  },
];
