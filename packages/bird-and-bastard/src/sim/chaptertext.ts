import { HAVENS_MOST, HAVEN_LOADS, HAVEN_PRICE } from './rules';

/**
 * The words of the chapters: the page each opens with, what it opens, its last aim, and the note on what is recorded,
 * disputed and invented (dalegarth-design.md §16). A page is ninety words at most, for a phone, in paragraphs split by a blank line.
 */
/** `without`: what the page says of a neighbour, and what it says instead when there is nobody left of that house. */
export const PAGES: readonly { opening: string; without: readonly (readonly [1 | 2 | 3, string, string])[]; opens: readonly string[]; aim: string; note: string }[] = [
  {
    opening: 'You are Nicholas Stanley, and you have married land. Constance is heir to Austhwaite: a hall, a farm and six households, in a dale nobody passes through on the way to anywhere. Old Thomas de Austhwaite is alive, and has the best chair.\n\nPennington sits at Muncaster below you, Hudleston at Millom, and the monks of Furness beyond. None of them has asked your business yet. Feed your people first.',
    without: [],
    opens: ['Roads, timber, oats, the mill and the peat.'],
    aim: 'Have households enough when the pestilence has gone by',
    note: 'Recorded: a deed of 1354 settles Austhwaite on old Thomas for life, and then on Nicholas and Constance. It was held of the lords of Millom. The pestilence was in the diocese in 1349.\n\nDisputed: the marriage is put at 1345 by family tradition only, and Constance may have been Thomas’s daughter or his granddaughter.\n\nInvented: the six households, the hamlet’s growth, and every death in Eskdale. Nobody wrote those down.',
  },
  {
    opening: 'The great pestilence came to the dale in 1349, and another in 1361. There are fields in Eskdale with nobody left to say whose they were.\n\nLand is to be had for the asking. Hands are not. Whoever is left can name his wage, and has noticed. There is room now for sheep where there were ploughs, and time to build in stone, if you can find anybody to lift it.',
    without: [],
    opens: ['Growth: chapels, sheep, cattle, and raising what stands.', 'Eskdale Green and Boot, which lie empty.'],
    aim: 'Have people in the dale after the third pestilence',
    note: 'Recorded: in 1361 a chantry in Cumberland was moved because labourers were so scarce, and in 1363 the bishop asked leave to ordain forty men to replace the dead. Plague was in these counties again in 1369. The Statute held wages to what they had been.\n\nInvented: what happened in Eskdale itself, and everything asked of you here. The land north of the river, Boot with it, was never Stanley land. It belonged to the lordship of Egremont.',
  },
  {
    opening: 'The house has done well enough to be offered things. Ponsonby, on the coast plain, is good land with an owner who wants silver, and he has come to you first.\n\nThere is also Scotland. Penrith was robbed at its own fair, and the monks of Holmcultram have paid not to be burned. Percy has the lordship north of the river now, and can be written to. A price has to be raised in eight years, out of a dale that somebody may be coming to rob.',
    without: [],
    opens: ['Raids and feuds, the levy, towers and beacons.', 'Walling in waste, and buying land.', 'The coast plain, and Ponsonby.'],
    aim: 'Buy Ponsonby',
    note: 'Recorded: Nicholas Stanley bought Ponsonby of Adam de Eskdale in 1387 or 1388. Percy gained his share of these parts by his marriage to Maud Lucy, in the 1380s. The Scots fired Cockermouth, nineteen miles off, and burned Appleby at Christmas 1388.\n\nDisputed: the year of the Cockermouth raid, given as 1386, 1387 or 1388.\n\nInvented: the price of Ponsonby and the time allowed for it, any raid on Eskdale, the man in the barn in Liddesdale, and the year Nicholas died: he was alive in 1392. No record says that the Scots came here at all.',
  },
  {
    opening: 'The sea has always been there. It is only lately that anything of yours has gone out on it. There is a haven at Ravenglass that dries out twice a day, and has never been any the worse for it.\n\nThe king is young, and has been reading about France. He will want archers, and you have some. You also have a harvest, and one man cannot stand in both fields.',
    without: [],
    opens: [`The sea trade. Each haven you hold, up to ${HAVENS_MOST}, brings ${HAVEN_LOADS} loads more each way at every visit of the packmen, and ${HAVEN_PRICE} in 100 more for your goods.`, 'The quay, which brings the rest of it, and needs a market town.', 'Miterdale, and Ravenglass, which is for sale.'],
    aim: 'Sell to the world',
    note: 'Recorded: Ravenglass had its market and fair from 1208, and the Penningtons a hand in it. Sir Richard Hudleston of Millom was at Agincourt, where an archer had 6d a day. The Scots burned Penrith in 1415. In 1425 Sir John Pennington gave up all his quarrels with Nicholas Stanley.\n\nInvented: what the quarrel was about, the year Thomas died, men of Eskdale in France, and the trade of the quay, and Ravenglass being for sale. Percy was held in Scotland until 1416, and had his earldom back that year, so what he thought of your archers is invented too. No Stanley of this house has been found on the rolls for 1415, and no figures for the haven.',
  },
  {
    opening: 'People have begun to say Dalegarth when they mean you. It is a good name, and wants a good house to go with it. Hudleston of Millom has a daughter, and has let it be known that he would like to see the roof first.\n\nMeanwhile Percy’s second son, Lord Egremont, is at Cockermouth with nothing to do and a great many friends. You have eight years to build something that a bride would live in.',
    without: [[2, 'Hudleston of Millom has a daughter, and has let it be known that he would like to see the roof first.', 'There is nobody left at Millom, and other fathers with daughters have begun to ask about the roof.']],
    opens: ['Marriage between houses.', 'Leases, and suits at law.', 'Wasdale and the Duddon.'],
    aim: 'Have a hall fit for a bride',
    note: 'Recorded: Thomas Stanley married Anne Hudleston in the 38th year of Henry VI, which was 1459 to 1460. Lord Egremont terrorised the sheriff of Cumberland in 1453. Hudleston kept in with both sides, and in April 1459 judged a suit over land for Thomas Stanley.\n\nDisputed: many books give the marriage as 1437. That is a slip in counting the king’s years.\n\nInvented: the abbey’s suit, the guests, the year old Nicholas died, and what anybody said about the roof.',
  },
  {
    opening: 'There are two kings in England, and this week there will be a battle in the snow at Towton to find out which.\n\nPennington is for Lancaster, and Hudleston for York. You live between them. Whoever loses will be in the fells by Easter, walking home by the high ways. Nobody has asked you yet which side you are on. They will.',
    without: [[1, 'Pennington is for Lancaster, and Hudleston for York. You live between them.', 'Hudleston is for York. Muncaster is empty, and is for nobody.'], [2, 'Pennington is for Lancaster, and Hudleston for York. You live between them.', 'Pennington is for Lancaster. Millom is empty, and is for nobody.']],
    opens: ['Three great lords beside Percy: Warwick, Lord Stanley and the king.', 'Millom and the Furness border.', 'A field of battle, if you choose to lead your own men to it.'],
    aim: 'Stand well with two of the great',
    note: 'Recorded: Towton was fought on 29 March 1461. Percy was killed there. Pennington was sheriff for Lancaster that spring, and Hudleston was sent to put down trouble in Furness for York.\n\nDisputed: that Henry VI was hidden at Muncaster, in 1461 or in 1464. It is a family tradition, and no record of the time has been found. A Thomas Stanley was punished as a Lancastrian in 1461, and may or may not have been yours.\n\nA small rising near Millom in February 1466, with Roland Kirkby and two Penningtons in it, is recorded, and so are the men sent to put it down.\n\nInvented: the knock at your own door, and the badge. The Percys had lost their title and lands from 1461 to 1470, and that his people still judge and remember is the game’s own. No record found says on what ground the rising was met, how many there were or whether they fought, so that field and your part in it are invented.',
  },
  {
    opening: 'The king’s brother, Richard of Gloucester, has Penrith. He is not often seen on this side of the fells, but his letters are, and they are answered. He has been at odds with Lord Stanley since 1470, when the king had to tell them both to stop.\n\nLord Stanley calls you cousin. He never forgets a kindness, or mentions a grudge. You can stand well with either. It has been done with both, by people who were careful, and wrote very short letters.',
    without: [],
    opens: ['Indentures: men kept under arms for a yearly fee.'],
    aim: 'Have armed men to put in the field',
    note: 'Recorded: Gloucester had Penrith from 1471, and was sheriff of Cumberland for life from 1475. The king forbade his quarrel with Lord Stanley in 1470. Both were in the Scottish war of 1482, and Berwick castle yielded that August. Gloucester’s men burned Dumfries in May 1482 and were home within the week. Sir Richard Hudleston was made a banneret in it. Men did serve by indenture, for a fee and for life.\n\nDisputed: how good a lord he was here. He was little seen in Cumberland before 1480. So is your kinship with Lathom: the pedigrees claim it, and no deed has been found that proves it.\n\nInvented: your fee, your men at Berwick, and every letter. The crossing by Bowness is likely, but the fight at the water, Hudleston’s company and yours are invented. The fees in the game are its own.',
  },
  {
    opening: 'Richard is king. Lord Stanley, who is steward of his household, is married to the mother of the other man. Nobody mentions it in front of them.\n\nThe other man is Henry Tudor. He is in Brittany, with no money, and a great many friends who have nothing else to do. Cumberland is to be arrayed for the king this spring. Sooner or later somebody will land somewhere, and two people you cannot well refuse will each want your men. You have a year and a half.',
    without: [],
    opens: ['The muster, in August 1485, and the road south.', 'The field of Bosworth.'],
    aim: 'Come out of it with a king’s thanks',
    note: 'Recorded: Cumberland was arrayed for the king in May and December 1484. Henry landed on 7 August 1485. The battle by the Fenn Lane, the king’s charge and Sir William Stanley’s 3,000 are recorded, and so is the pardon to the northern counties of 24 September.\n\nDisputed: the numbers, where the Stanleys and Northumberland stood, and when Norfolk fell. Richard’s was the lawful side, and Sir William had been proclaimed a traitor before the battle. The red coats of his men come from a ballad.\n\nInvented: that anyone from Dalegarth was there, and the watch the king sends against you. So are the letters to you, the questions asked of you, what was given and what was taken.',
  },
];
