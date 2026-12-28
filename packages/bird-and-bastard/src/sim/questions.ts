/**
 * What is put to the head of the house, chapter by chapter: the words, the answers, and what each answer does. An answer's
 * `does` states its figures from the same constants `act` uses. One answer to every question can always be given.
 */
import { DEARER, DUES, EARNEST, PONSONBY, havens, landOpen, lyingEmpty, nameOfPromised, promised, promisedPrice, tickOf } from './chapters';
import { menToSpare, sendAway } from './company';
import { manorsOf } from './land';
import { courts, lordName, pleased } from './lords';
import { pay, rentOf } from './manor';
import { money } from './money';
import { FIRST_YEAR, SEASON, YEAR, yearOf } from './rules';
import { deed, wedHouses, oddsOf, passTo, takePayment } from './realm';
import { roll } from './rng';
import { tell } from './tick';
import { handsOf } from './manor';
import { menOut } from './warmen';
import { joinHouses, matchOf } from './family';
import { RANSOM } from './warrules';
import type { Building, GameState } from './types';

export interface Answer { id: string; label: string; does: string; /** Silver it takes at once. */ cost?: number; /** Why it cannot be given today, whatever there is in the box. */ no?: string | null; act: (s: GameState) => void }
export interface Put { id: string; chapter: number; at: number; when?: (s: GameState) => boolean; title: (s: GameState) => string; text: (s: GameState) => string; choices: (s: GameState) => Answer[] }

const on = (year: number, season: number, tick = 50) => (year - FIRST_YEAR) * YEAR + season * SEASON + tick;
const clamp = (n: number) => Math.max(0, Math.min(100, n));
const hearts = (s: GameState, by: number) => { for (const b of s.buildings) if (b.kind === 'cottage' && b.homes > 0) b.heart = clamp(b.heart + by); };
const percy = (s: GameState, by: number) => { s.realm!.standing = clamp(s.realm!.standing + by); };
const dice = (s: GameState, n: number) => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
const mark = (s: GameState, k: string, n: number) => { s.saga!.marks[k] = n; };
const plain = (t: string) => () => t;
const alive = (s: GameState, house: number) => !!s.realm && !s.realm.houses[house - 1].failed;

/** Fine for an empty manor. */
const TOFT = 120;
const COTTARS = 4;
const SEED = 12;
const CLOTHIERS = 4;
const LOOKOUTS = 6;
const FELL_RIDERS = 240;
const FRANCE = [{ n: 6, wage: 480, lose: 33 }, { n: 6, wage: 720, lose: 40 }] as const;
const SCUTAGE = 360;
const BERWICK = 6;
const FEAST = 480;
const EGREMONT = 360;
const DOWRY = 1440;
const ABBEY = 960;
const FIGHT = 240;

/** Cottages of cottars with a hand to spare for land of their own, the largest households first. */
const mayHold = (s: GameState): Building[] => s.buildings.filter(b => b.kind === 'cottage' && b.homes > 0 && b.tenure === 'cottar' && b.adults > b.homes && menOut(s, b.id) === 0).sort((p, q) => q.adults - p.adults || p.id - q.id).slice(0, COTTARS);
/** A cottage with a man in it who could be taken and leave somebody behind. */
const robbed = (s: GameState): Building | undefined => s.buildings.filter(b => b.kind === 'cottage' && b.adults > b.homes && handsOf(b) > menOut(s, b.id)).sort((p, q) => q.adults - p.adults || p.id - q.id)[0];
/** The pasture the abbey claims: whatever you hold by the worst title, and never the land round your hall. */
const pasture = (s: GameState): number => { const l = manorsOf(s).manors; return (s.holds ?? []).filter(id => l[id].seat < 0 && landOpen(s, id) && !s.realm!.suits.some(x => x.manor === id) && !s.realm!.leases.some(x => x.manor === id)).sort((p, q) => l[q].doubt - l[p].doubt || p - q)[0] ?? -1; };
const claim = (s: GameState, counsel: boolean) => ({ manor: pasture(s), by: 3, against: 0, counsel });

function france(s: GameState, which: 0 | 1, home: number): Answer[] {
  const f = FRANCE[which];
  const have = menToSpare(s);
  return [
    { id: 'men', label: 'Send six archers', does: `Six men leave their cottages until spring ${home}. The king pays ${money(f.wage)}. About ${which ? 'two in five' : 'one in three'} will not come back. Percy thinks 6 better of you.`,
      no: have < f.n ? `There ${have === 1 ? 'is one man' : `are ${have} men`} in the dale who could go and leave somebody at home.` : null,
      act: d => { sendAway(d, f.n, tickOf(home) + 200, f.lose, 8); pay(d, 'received', f.wage); percy(d, 6); tell(d, `Six archers are gone to France, and will be looked for in the spring of ${home}.`); } },
    { id: 'silver', label: 'Send silver instead', does: `${money(SCUTAGE)} in place of men. Nobody goes, and nobody thinks the better or the worse of you.`, cost: SCUTAGE, act: d => { pay(d, 'tax', SCUTAGE); tell(d, 'The king has your silver in place of your men.'); } },
    { id: 'none', label: 'Send nobody', does: 'Nobody goes and nothing is paid. Percy thinks 8 the worse of you.', act: d => { percy(d, -8); tell(d, 'You have sent nobody to France. Percy has noticed.', 'bad'); } },
  ];
}

export const QUESTIONS: readonly Put[] = [
  // ---- 2. Empty Tofts. ----
  {
    id: 'tofts', chapter: 2, at: on(1362, 0), when: s => lyingEmpty(s).length > 0 && (s.silver >= TOFT * 2 || s.tick >= on(1364, 3)),
    title: s => (lyingEmpty(s).length > 1 ? 'Land for the asking' : `${lyingEmpty(s)[0].name} lies empty`),
    text: s => `The people of ${lyingEmpty(s).map(x => x.name).join(' and ')} are dead, or gone where wages are better, and rushes grow in the ploughland. The steward of Egremont, whose lord has them now, would sooner have a fine from you than nettles from them. What will you take up?`,
    choices: s => {
      const l = lyingEmpty(s);
      const take = (d: GameState, ids: number[]) => { pay(d, 'land', TOFT * ids.length); for (const id of ids) { d.realm!.gained.bought++; passTo(d, id, 0); } tell(d, `${ids.map(id => manorsOf(d).manors[id].name).join(' and ')} ${ids.length > 1 ? 'are' : 'is'} yours.`, 'good'); };
      return [
        ...(l.length > 1 ? [{ id: 'both', label: l.length > 2 ? 'Take all of it' : 'Take both', does: `${money(TOFT * l.length)}. ${l.map(x => x.name).join(' and ')} are yours from today.`, cost: TOFT * l.length, act: (d: GameState) => take(d, l.map(x => x.id)) }] : []),
        { id: 'one', label: `Take ${l[0].name}`, does: `${money(TOFT)}. ${l[0].name} is yours from today.`, cost: TOFT, act: d => take(d, [l[0].id]) },
        { id: 'none', label: 'Leave it to the nettles', does: 'Nothing is paid. It goes to other owners, and from 1386 you may buy it, for more, when one of them is selling.', act: d => tell(d, 'The empty land is left to lie.') },
      ];
    },
  },
  {
    id: 'terms', chapter: 2, at: on(1363, 1), title: plain('They ask for lighter terms'),
    text: plain('There is more land than there are people to plough it, and your tenants know what they are worth. They have come to the hall together, caps in hand, to ask that their rents and services be eased.'),
    choices: s => {
      const who = mayHold(s);
      const n = who.reduce((t, b) => t + b.homes, 0);
      return [
        { id: 'ease', label: 'Ease the rents', does: `Rents are low: a quarter less, and you cannot raise them before 1370. Every heart rises 12.`, act: d => { d.terms.rent = 'low'; mark(d, 'rents', 1); hearts(d, 12); tell(d, 'The rents are eased, on your word, until 1370.', 'good'); } },
        { id: 'land', label: 'Give them land to hold', does: `${n} cottar ${n === 1 ? 'household becomes a customary tenant' : 'households become customary tenants'}: ${money(rentOf(s))} a year each in rent at today’s terms, and a hand the fewer each for your work.`, no: who.length ? null : 'No household of cottars has a hand to spare for land of its own.',
          act: d => { for (const b of mayHold(d)) { b.tenure = 'customary'; b.since = d.tick; } tell(d, 'New customary tenants have taken up their land.', 'good'); } },
        { id: 'custom', label: 'Hold to custom', does: 'Nothing is changed. Every heart falls 15.', act: d => { hearts(d, -15); tell(d, 'You have held to custom. They went home without a word.', 'bad'); } },
      ];
    },
  },
  {
    id: 'sheep', chapter: 2, at: on(1365, 0), title: plain('Plough or sheep'),
    text: plain('Six men can plough a field that one boy and a dog can graze. The clothiers are asking for wool, and your overlord’s steward for corn. Each will give you something for your word.'),
    choices: () => [
      { id: 'sheep', label: 'Promise the clothiers wool', does: `The packmen give ${CLOTHIERS}d a load more for wool until 1370.`, act: d => { mark(d, 'clothiers', CLOTHIERS); tell(d, `The clothiers will give ${CLOTHIERS}d a load more for your wool until 1370.`, 'good'); } },
      { id: 'plough', label: 'Keep the land in corn', does: `${SEED} loads of oats come from the steward now. Your overlord thinks 3 better of you.`, act: d => { d.buildings[0].stock.oats += SEED; d.book.oats.in += SEED; percy(d, 3); tell(d, `${SEED} loads of oats have come from your overlord’s steward.`, 'good'); } },
    ],
  },
  {
    id: 'wage', chapter: 2, at: on(1367, 2), title: plain('The wage the law allows'),
    text: plain('The Statute says that nobody may ask or be paid more than was usual before the pestilence. Your people ask for twice that, and somebody in Furness is paying it. The justices will want to know what you do.'),
    choices: () => [
      { id: 'asked', label: 'Pay what they ask', does: `Good wages, 2d a hand a quarter, until you change them. The justices fine you 5s. Every heart rises 6.`, cost: 60, act: d => { pay(d, 'law', 60); d.terms.wage = 'good'; hearts(d, 6); tell(d, 'You pay what they ask, and the justices have had their fine.', 'good'); } },
      { id: 'law', label: 'Pay what the law allows', does: 'Wages by custom, 1d a hand a quarter, and no more than that until 1370. Every heart falls 6. Your overlord thinks 5 better of you.', act: d => { d.terms.wage = 'custom'; mark(d, 'statute', 1); hearts(d, -6); percy(d, 5); tell(d, 'You pay by the Statute, and your overlord has heard of it.'); } },
    ],
  },
  // ---- 3. Ponsonby. ----
  {
    id: 'ponsonby', chapter: 3, at: on(1386, 2), when: s => promised(s) >= 0 && s.realm!.owner[promised(s)] < 0,
    title: s => `${nameOfPromised(s)} is offered`,
    text: s => `Adam de Eskdale means to sell ${nameOfPromised(s)}, and has come to you first. He asks ${money(PONSONBY[s.setup.difficulty])}, and will wait until Lady Day 1394 for it. He would like something in his hand today.`,
    choices: () => {
      const seal = (d: GameState) => { d.realm!.sale = [...d.realm!.sale.filter(x => x.manor !== promised(d)), { manor: promised(d), until: tickOf(1394) + 1 }]; };
      return [
        { id: 'seal', label: 'Pay an earnest now', does: `${money(EARNEST)} now, off the price. Nobody else may buy it before Lady Day 1394. If the rest is not found by then, the earnest is lost.`, cost: EARNEST, act: d => { pay(d, 'land', EARNEST); mark(d, 'paid', EARNEST); seal(d); tell(d, `${nameOfPromised(d)} is kept for you. ${money(promisedPrice(d, promised(d)))} is still to find.`, 'good'); } },
        { id: 'wait', label: 'Promise, and pay later', does: `Nothing now, and ${money(DEARER)} more on the price. Nobody else may buy it before Lady Day 1394.`, act: d => { mark(d, 'dearer', DEARER); seal(d); tell(d, `${nameOfPromised(d)} is kept for you, at ${money(promisedPrice(d, promised(d)))}.`); } },
      ];
    },
  },
  {
    id: 'fellwatch', chapter: 3, at: on(1388, 1, 200), when: s => yearOf(s.tick) === 1388 && s.tick < tickOf(1388) + 2 * SEASON + 100, title: plain('Who stands watch'),
    text: plain('The Scots are out this summer in greater numbers than anybody has seen, and nobody knows on which side of the country they will come down. Cockermouth is looking to its walls. You have a fell, and whoever happens to be on it.'),
    choices: s => [
      { id: 'lookout', label: 'Set six men to watch the fell', does: 'Six men leave their work, harvest and all, until winter. Riders are seen while they are still on the fell, as from a beacon.', no: menToSpare(s) < LOOKOUTS ? 'There are not six men in the dale who could go and leave somebody at home.' : null, act: d => { mark(d, 'fellwatch', 2); sendAway(d, LOOKOUTS, on(1388, 3), 0, 0); tell(d, 'Six men are gone up to watch the fell until winter.'); } },
      { id: 'hire', label: 'Hire riders to keep the fell', does: `${money(FELL_RIDERS)}. Any riders who come to your dale this year come two thirds as strong.`, cost: FELL_RIDERS, act: d => { pay(d, 'war', FELL_RIDERS); mark(d, 'fellwatch', 1); tell(d, 'Hired men are riding the fell this summer.'); } },
      { id: 'old', label: 'Leave it to whoever is there', does: 'Nothing is spent, and nobody leaves his work. If they come, they come in all their strength.', act: d => tell(d, 'Nobody is set to watch but those who watch already.') },
    ],
  },
  {
    id: 'ransom', chapter: 3, at: on(1389, 0), when: s => !!robbed(s), title: plain('A man is taken'),
    text: plain('One of your tenants went over the fell after a strayed cow and did not come home. A friar brings word that he is alive, in a barn in Liddesdale, and that those who have him would sooner have silver.'),
    choices: () => {
      const lose = (d: GameState) => { robbed(d)!.adults--; };
      return [
        { id: 'pay', label: 'Pay what they ask', does: `${money(RANSOM)}. He comes home, and every heart rises 4.`, cost: RANSOM, act: d => { pay(d, 'war', RANSOM); hearts(d, 4); tell(d, 'He is home, thinner, and will not talk about it.', 'good'); } },
        { id: 'half', label: 'Offer half', does: `${money(RANSOM / 2)}, gone whatever comes of it. One chance in two that he comes home. If not, his cottage is a man the fewer.`, cost: RANSOM / 2,
          act: d => { pay(d, 'war', RANSOM / 2); if (dice(d, 2)) tell(d, 'They took the half, and he is home.', 'good'); else { lose(d); tell(d, 'They took the half, and nobody has seen him since.', 'bad'); } } },
        { id: 'no', label: 'Pay nothing', does: 'His cottage is a man the fewer. Every heart falls 6.', act: d => { lose(d); hearts(d, -6); tell(d, 'He is not spoken of in the hall. He is spoken of everywhere else.', 'bad'); } },
      ];
    },
  },
  // ---- 4. The Sea Gate. ----
  {
    id: 'france', chapter: 4, at: on(1415, 0, 150), title: plain('Archers for France'),
    text: s => `The king takes ship for France this summer${alive(s, 2) ? ', and Hudleston is going with him' : ''}. He pays an archer 6d a day. Somebody has been asking who in Eskdale can draw a bow, and has written a number against your name: six.`,
    choices: s => france(s, 0, 1416),
  },
  {
    id: 'dues', chapter: 4, at: on(1417, 0), when: s => alive(s, 1) && (havens(s) > 0 || s.buildings.some(b => b.kind === 'quay' && b.up)), title: plain('Whose water is it'),
    text: s => `Your goods go out by boat now, and there is one good channel in, which runs under Muncaster. ${s.holds!.some(id => manorsOf(s).manors[id].name === 'Ravenglass') ? 'You may have bought the town, says Pennington’s steward, but nobody has bought the water.' : 'Pennington has had the watching of it longer than your family has had anything.'} He asks what is to be paid.`,
    choices: () => [
      { id: 'share', label: 'Share the dues', does: `${money(DUES)} to Muncaster each Michaelmas until 1423. Pennington thinks 15 better of you.`, act: d => { mark(d, 'dues', 1); deed(d, 1, 15, 'You agreed to share the dues of the haven'); tell(d, 'The dues of the haven are shared with Muncaster.', 'good'); } },
      { id: 'once', label: 'Pay once, and be done', does: `${money(DUES * 5)} now, and nothing after. Pennington thinks 5 better of you.`, cost: DUES * 5, act: d => { pay(d, 'land', DUES * 5); takePayment(d, 1, DUES * 5); deed(d, 1, 5, 'You bought yourself out of the haven’s dues'); tell(d, 'The haven is free to you.', 'good'); } },
      { id: 'refuse', label: 'Pay nothing', does: 'Nothing is paid. Pennington thinks 20 the worse of you.', act: d => { deed(d, 1, -20, 'You would not pay for the use of his haven'); tell(d, 'Pennington’s steward has gone home with nothing.', 'bad'); } },
    ],
  },
  {
    id: 'france2', chapter: 4, at: on(1420, 0, 150), title: plain('Archers again'),
    text: plain('Normandy is won, and has to be held. They have come back with the same book and the same number. This time it is garrison work: longer, better paid, and less healthy.'),
    choices: s => france(s, 1, 1422),
  },
  // ---- 5. Dalegarth. ----
  {
    id: 'egremont', chapter: 5, at: on(1453, 1), when: s => alive(s, 2) && s.tick < tickOf(1455), title: plain('Lord Egremont’s friends'),
    text: plain('Percy’s second son has the use of a castle and a great many men in good boots. He asks what you will give toward their keep. Hudleston is thick with the Nevilles, and asks what you will say.'),
    choices: () => [
      { id: 'egremont', label: 'Give to Egremont', does: `${money(EGREMONT)}. Raids on you are half as likely until 1456. Percy thinks 8 better of you, and Hudleston 8 the worse.`, cost: EGREMONT, act: d => { pay(d, 'war', EGREMONT); mark(d, 'unrest', 50); percy(d, 8); deed(d, 2, -8, 'You gave silver to Lord Egremont'); tell(d, 'Lord Egremont’s friends have your silver, and will drink your health.'); } },
      { id: 'hudleston', label: 'Stand with Hudleston', does: 'Raids on you are half as likely again until 1456. Hudleston thinks 10 better of you, and Percy 10 the worse.', act: d => { mark(d, 'unrest', 150); deed(d, 2, 10, 'You stood with him against Lord Egremont'); percy(d, -10); tell(d, 'You have told Lord Egremont’s man that you have no silver for boots.'); } },
      { id: 'none', label: 'Say you are building', does: 'Percy and Hudleston each think 3 the worse of you. Nothing else is changed.', act: d => { percy(d, -3); deed(d, 2, -3, 'You would not say whose side you were on'); tell(d, 'You have shown them both the scaffolding.'); } },
    ],
  },
  {
    id: 'abbey', chapter: 5, at: on(1454, 2), when: s => alive(s, 3) && pasture(s) >= 0, title: plain('The abbey’s charter'),
    text: s => `The monks of Furness have found a charter. It says that the grazing of ${manorsOf(s).manors[pasture(s)].name} was theirs before your family had a name. It may even be true. The case will be heard at four quarter days, and whoever wins has the manor.`,
    choices: s => [
      { id: 'serjeant', label: 'Retain a serjeant', does: `${money(FIGHT)} each quarter day for a year. About ${100 - oddsOf(s, claim(s, true))} chances in a hundred that you keep the manor.`, act: d => { d.realm!.suits.push({ ...claim(d, true), heard: 0 }); tell(d, 'Your serjeant has the case.'); } },
      { id: 'attorney', label: 'Let your attorney speak', does: `Nothing is spent. About ${100 - oddsOf(s, claim(s, false))} chances in a hundred that you keep the manor.`, act: d => { d.realm!.suits.push({ ...claim(d, false), heard: 0 }); tell(d, 'Your attorney will do what he can.'); } },
      { id: 'settle', label: 'Buy the monks off', does: `${money(ABBEY)} to the abbey, and there is no suit. The abbot thinks 10 better of you.`, cost: ABBEY, act: d => { mark(d, 'suits', 1); pay(d, 'law', ABBEY); takePayment(d, 3, ABBEY); deed(d, 3, 10, 'You settled with them out of court'); tell(d, 'The abbey has your silver, and has put its charter away.', 'good'); } },
    ],
  },
  {
    id: 'guests', chapter: 5, at: on(1456, 2), title: plain('Guests at Dalegarth'),
    text: plain('A new hall is a thing people ride a long way to look at. Eleven came last week, and stayed until the ale was gone. Your steward asks what the custom of the house is to be.'),
    choices: () => [
      { id: 'open', label: 'Keep an open door', does: `${money(300)} this year. Every heart rises 6, and Percy thinks 6 better of you.`, cost: 300, act: d => { pay(d, 'gifts', 300); hearts(d, 6); percy(d, 6); tell(d, 'The door of the hall stands open to all comers.', 'good'); } },
      { id: 'plain', label: 'Feed them, and no more', does: `${money(120)} this year. Percy thinks 1 better of you.`, cost: 120, act: d => { pay(d, 'gifts', 120); percy(d, 1); tell(d, 'Guests are fed at Dalegarth, and leave in good time.'); } },
      { id: 'shut', label: 'Send them to the abbey', does: 'Nothing is spent. Every heart falls 4, and Percy thinks 5 the worse of you.', act: d => { hearts(d, -4); percy(d, -5); tell(d, 'Guests are pointed down the road to the abbey.', 'bad'); } },
    ],
  },
  {
    id: 'match', chapter: 5, at: on(1459, 2), when: s => alive(s, 2) && (!s.family || !!matchOf(s)) && !s.realm!.houses[1].wed && !s.realm!.suits.some(x => x.by === 2 || x.against === 2), title: plain('A bride from Millom'),
    text: plain('John Hudleston has a daughter, Anne, and thinks that Thomas Stanley would do. He has ridden over from Millom to say so, and looked at your roof on his way in. The wedding would be before Lady Day.'),
    choices: s => {
      const gives = (n: number) => Math.min(n, s.realm!.houses[1].dale.silver);
      return [
        { id: 'feast', label: 'Feast half the county', does: `${money(FEAST)} for the feast. ${money(gives(DOWRY))} comes with the bride. Hudleston thinks 15 better of you, and neither house raids the other.`, cost: FEAST, act: d => { pay(d, 'gifts', FEAST); wedHouses(d, 2, 15, DOWRY); if (matchOf(d)) joinHouses(d, 'hudleston', 'Hudleston'); } },
        { id: 'quiet', label: 'Marry them quietly', does: `${money(FEAST / 4)}. ${money(gives(DOWRY / 2))} comes with the bride. Hudleston thinks 5 the worse of you, but neither house raids the other.`, cost: FEAST / 4, act: d => { pay(d, 'gifts', FEAST / 4); wedHouses(d, 2, -5, DOWRY / 2); if (matchOf(d)) joinHouses(d, 'hudleston', 'Hudleston'); } },
        { id: 'no', label: 'Thank him, and say no', does: `Hudleston thinks 15 the worse of you.${alive(s, 1) ? ' Pennington, who has daughters too, thinks 10 better.' : ''}`, act: d => { deed(d, 2, -15, 'You would not have his daughter'); if (alive(d, 1)) deed(d, 1, 10, 'You would not have a Hudleston'); tell(d, 'Hudleston has gone home to Millom, by the shortest way.', 'bad'); } },
      ];
    },
  },
  // ---- 6. The King on the Fell. ----
  {
    id: 'badge', chapter: 6, at: on(1461, 1), title: plain('Whose badge your men wear'),
    text: s => `Towton is fought, and Percy lies dead on the losing side. Warwick has the keeping of the north${alive(s, 2) ? ', and Hudleston is his man already' : ''}. Your men have nothing on their jackets, and people have begun to ask why.`,
    choices: s => [
      { id: 'warwick', label: 'Warwick’s ragged staff', does: 'Warwick thinks 15 better of you, and the king 5. Percy’s people think 10 the worse of you.', act: d => { courts(d, 'gloucester', 15, 'Your men put on his badge'); pleased(d, 'crown', 5, 'You came in to the new king’s side', yearOf(d.tick)); percy(d, -10); tell(d, `Your men wear ${lordName(s, 'gloucester')}’s badge.`); } },
      { id: 'stanley', label: 'Lord Stanley’s', does: 'Lord Stanley thinks 15 better of you, and Warwick 5 the worse.', act: d => { courts(d, 'stanley', 15, 'Your men put on his badge'); pleased(d, 'gloucester', -5, 'You went to Lathom for a lord', yearOf(d.tick)); tell(d, 'Your men wear Lord Stanley’s badge. He is a cousin, after all.'); } },
      { id: 'none', label: 'Nobody’s', does: 'Percy’s people think 8 better of you. Warwick and the king think 5 the worse.', act: d => { percy(d, 8); for (const k of ['gloucester', 'crown'] as const) pleased(d, k, -5, 'Your men wear nobody’s badge', yearOf(d.tick)); tell(d, 'Your men wear what their wives made them.'); } },
    ],
  },
  {
    id: 'henry', chapter: 6, at: on(1464, 1), title: plain('A knock after dark'),
    text: plain('A shepherd has found a man on the fell, tired, courteous and badly shod. He says his name is Henry. There are those who say that he is a king, and that it is worth a great deal to know where he slept.'),
    choices: () => [
      { id: 'shelter', label: 'Give him a bed', does: 'He is gone by morning. Percy’s people think 12 better of you. One chance in three that it is told: then the king thinks 20 the worse of you.',
        act: d => { percy(d, 12); if (dice(d, 3) === 0) { pleased(d, 'crown', -20, 'It was told that you sheltered Henry', yearOf(d.tick)); tell(d, 'He is gone by morning, and somebody has told the king’s men where he slept.', 'bad'); } else tell(d, 'He is gone by morning. Nobody saw anything.', 'good'); } },
      { id: 'report', label: 'Send word to the king’s men', does: `The king thinks 15 better of you, and sends ${money(480)}. Percy’s people think 15 the worse, and every heart falls 6.`, act: d => { pleased(d, 'crown', 15, 'You sent word of Henry', yearOf(d.tick)); pay(d, 'received', 480); percy(d, -15); hearts(d, -6); tell(d, 'The king’s men came too late to find him, and paid you all the same.'); } },
      { id: 'nothing', label: 'You have seen nobody', does: 'He goes on over the fell. Every heart falls 2, and nobody else hears of it.', act: d => { hearts(d, -2); tell(d, 'The shepherd has been told that he was mistaken.'); } },
    ],
  },
  // ---- 7. Gloucester's North. ----
  {
    id: 'fee', chapter: 7, at: on(1478, 1), title: plain('Gloucester’s fee'),
    text: plain('Gloucester’s receiver has come from Penrith for the rents, and has a second errand. The duke would like to have you in his book, for a fee. Your cousin at Lathom has been at odds with the duke for eight years.'),
    choices: () => [
      { id: 'take', label: 'Take it', does: `${money(480)} now. Gloucester thinks 18 better of you, and Lord Stanley 9 the worse.`, act: d => { pay(d, 'received', 480); courts(d, 'gloucester', 18, 'You took his fee'); tell(d, 'You are Gloucester’s man, for a fee.'); } },
      { id: 'ask', label: 'Ask Lathom’s leave first', does: `${money(240)} now. Gloucester thinks 8 better of you, and Lord Stanley 2 better.`, act: d => { pay(d, 'received', 240); pleased(d, 'gloucester', 8, 'You took his fee, after asking', yearOf(d.tick)); pleased(d, 'stanley', 2, 'You asked his leave', yearOf(d.tick)); tell(d, 'You have a small fee, and both of them know about it.'); } },
      { id: 'no', label: 'Thank him, and decline', does: 'Lord Stanley thinks 12 better of you, and Gloucester 6 the worse.', act: d => { courts(d, 'stanley', 12, 'You would not take Gloucester’s fee'); tell(d, 'You have declined the fee. Gloucester was perfectly civil.'); } },
    ],
  },
  {
    id: 'berwick', chapter: 7, at: on(1482, 0, 150), title: plain('Men for Berwick'),
    text: plain('Gloucester marches on Scotland this summer, and Lord Stanley with him: for once they want the same thing, which is Berwick, and more men. They will be home by winter, those who are.'),
    choices: s => {
      const have = menToSpare(s);
      const kept = s.guard?.kept?.men ?? 0;
      const thanks = (d: GameState) => { for (const [k, n] of [['gloucester', 10], ['stanley', 10], ['crown', 5]] as const) pleased(d, k, n, 'Your men were at Berwick', yearOf(d.tick)); };
      return [
        { id: 'men', label: 'Send six men of the dale', does: 'Six men leave their cottages until winter. About one in six will not come back. Gloucester and Lord Stanley think 10 better of you, and the king 5.', no: have < BERWICK ? `There ${have === 1 ? 'is one man' : `are ${have} men`} in the dale who could go and leave somebody at home.` : null,
          act: d => { sendAway(d, BERWICK, on(1482, 3), 16, 4); thanks(d); tell(d, 'Six men of the dale are gone to Berwick.'); } },
        { id: 'kept', label: 'Send your indentured men', does: 'One of your indentured men does not come back. Gloucester and Lord Stanley think 10 better of you, and the king 5.', no: kept < BERWICK ? `It wants ${BERWICK} indentured men, and you keep ${kept || 'none'}.` : null,
          act: d => { d.guard!.kept!.men--; thanks(d); tell(d, 'Your indentured men have been to Berwick, and one of them has stayed there.'); } },
        { id: 'none', label: 'Send nobody', does: 'Nobody goes. Gloucester thinks 12 the worse of you, and Lord Stanley 4.', act: d => { pleased(d, 'gloucester', -12, 'You sent nobody to Berwick', yearOf(d.tick)); pleased(d, 'stanley', -4, 'You sent nobody to Berwick', yearOf(d.tick)); tell(d, 'You have sent nobody to Berwick. They have taken it without you.', 'bad'); } },
      ];
    },
  },
  {
    id: 'lathom', chapter: 7, at: on(1483, 1, 200), title: plain('What is written to Lathom'),
    text: plain('King Edward is dead, and Gloucester was crowned three weeks ago, with Lord Stanley walking in the procession. Now Lord Stanley writes to ask how many men there are in Eskdale, and who would lead them. He does not say why he wants to know.'),
    choices: () => [
      { id: 'tell', label: 'Tell him all of it', does: 'Lord Stanley thinks 14 better of you. Gloucester, who is king now, thinks 7 the worse.', act: d => { courts(d, 'stanley', 14, 'You wrote to him plainly'); tell(d, 'The letter to Lathom is gone, with every man in it.'); } },
      { id: 'show', label: 'Show the king the letter', does: 'Gloucester, who is king now, thinks 14 better of you, and Lord Stanley 7 the worse.', act: d => { courts(d, 'gloucester', 14, 'You showed him Lord Stanley’s letter'); tell(d, 'The king has read Lord Stanley’s letter, and given it back.'); } },
      { id: 'weather', label: 'Write about the weather', does: 'Neither thinks the better or the worse of you.', act: d => tell(d, 'You have told Lord Stanley that it has been a wet summer.') },
    ],
  },
];
