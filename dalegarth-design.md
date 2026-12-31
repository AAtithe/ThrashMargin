# RISE OF THE BIRD AND THE BASTARD
## Super scope: a settlement game of the Lake District Stanleys, 1345 to Bosworth

Status (2026-12-30): D0 to D11 built and released, online Rivals shut until the relay runs. At D3 the owner chose to go on. This
file is the contract the build is held to. Every number in it is a starting value to be measured by the
harness, unless marked fixed. Where code and this file disagree, this file wins until its build log says
otherwise. The working title was "Dalegarth", which stays as the name of the place, the file and the study.

The title: the Stanleys' badge is the Eagle and Child, and the family's old legend has an heir found as a baby under an
eagle's nest, a natural son of Sir Thomas Lathom who had staged the finding. His daughter Isabel married Sir John Stanley, and the
badge came with her. The owner has confirmed this reading. The lobby tells the story, marked as a legend written down long after, and a
packman brings it to the dale in the autumn of 1346. It needs a source read in full with the rest of the history (§16).

Read first: `CLAUDE.md` (invariants), `house-of-niccolo-design.md` (chapters, modes, real time saves),
`fireline-grand-war-design.md` (packed saves, tick cost), `multiplayer-scope.md` (lockstep).

---

## 1. The game in one paragraph

You are the head of a small Stanley house in Eskdale. In 1345 you marry an heiress and take over six
households, a ford and a wet valley floor. You lay paths, and carriers walk them with every log, sack and
fleece. You clear fields, build a mill, take fells for sheep, smelt iron, full cloth, and raise a pele
tower against the Scots. The hamlet becomes a village, then a market town, then the seat of a lordship. Heads of
the family die and heirs follow. Neighbours trade with you, marry you, sue you and burn your barns. The
kingdom's quarrel comes over the passes, every lord wants your men, and on 22 August 1485 you stand on a
hillside in Leicestershire with the men your dale could feed, arm and spare, deciding when to move.

The test of the design: at Bosworth the player can point to each company and say which farm, forge
and road put it there.

## 2. The finding that shapes everything

The well known Stanleys, of Lathom and Knowsley, were Lancashire and Cheshire lords. Their Lake District
interest came late: Broughton in Furness was granted to Thomas Stanley, Earl of Derby, only after Sir Thomas
Broughton was attainted for the 1487 rising. A game about that family starting as a hamlet in the Lakes
would be wrong from its first screen.

There was, though, a real Stanley family in the Lake District, and its dates fit the brief:

- A younger son of the Cheshire Stanleys settled at Greysouthen, Cumberland, in the early 1300s.
- About 1345 his grandson Nicholas Stanley married Constance, heiress of Austhwaite in Eskdale. The manor
  was later called Dalegarth.
- The family bought the manor of Ponsonby in 1388 and held Dalegarth for centuries.
- Their arms were three stags' heads on a bend, the source of the Three Stag Race name.

From 1345 to Bosworth is 140 years: long enough to grow a hamlet into a lordship, with the Black Death in
year four. So the player is the Eskdale house. The great Stanleys are its powerful cousins: patrons whose
favour is earned, whose feuds are inherited, and in whose host the player marches in 1485.

What is not known: no source found places the Eskdale Stanleys at Bosworth. That march is invention, and
the game says so (§16).

## 3. Design pillars

1. The road is the game. Goods move only when somebody carries them. A bad network starves a rich dale.
2. Everything visible is true. The sack on a carrier's back is a real sack from a real mill. No good
   appears or vanishes in a panel.
3. Small, then large, on the same ground. The six cottages of 1345 can still be found in the town of 1485.
4. The army is the village. Levied men leave real jobs. Each fight has a price at harvest.
5. The land is Cumbrian. Little flat ground, thin soil, much rain, fells good for sheep, water everywhere. The best
   play follows the land rather than a fixed build order.
6. The books tell you the truth. Each Michaelmas the reeve presents an account (§9) that shows what
   constrains the dale. The game teaches the player to find the bottleneck, and never plays it for them.
7. Pure and replayable, as every engine in this repository.

What makes it different from the genre it honours: generations and inheritance, a workforce that is also
the army, a labour shock in year four, a fixed historical destination, and an annual account.

## 4. What is taken from the genre, and what is not

| Classic settlement game | Here |
|---|---|
| Flags, road segments, one carrier each | Kept. The heart of the game |
| Pack animals on busy roads | Kept, as fell ponies |
| Visible goods, production chains, tools make trades | Kept |
| Land claimed by garrisoned buildings | Kept, joined by purchase, marriage and lease (§8) |
| Soldiers as a product of sword, shield and beer | Changed. A soldier is a tenant with a household, armed from your stores |
| Endless anonymous settlers | Changed. Households with a number of adults, births, deaths and a tenure |
| One map from start to finish | Changed. Chapters open the next dale; years between are passed over |
| Fights settled by duels at the door | Kept in spirit for raids; field battles are their own screen (§10) |

The name, art, text, music, building designs and numbers are all original. The word "Settlers" is a
commercial title and appears nowhere in the product or its marketing.

## 5. Time, chapters and length

A year is four minutes at Normal speed, one minute a season (fixed: every rate below depends on it). Speeds are
Pause, Normal, Fast (x2) and Very fast (x4). Orders can be given while paused. Walking a road takes seconds that would be
hours of the real year; this is the genre's usual compression and is not explained away.

Playing 140 years would take over nine hours at Normal, much of it repetition. So Story plays eight
windows and passes over the years between.

| # | Chapter | Played | The dale | The problem | Opens |
|---|---|---|---|---|---|
| 1 | The Heiress | 1345-1350 | Austhwaite, 6 households | Feed the hamlet, then keep it alive through the pestilence of 1348-9 | Roads, timber, oats, mill, peat |
| 2 | Empty Tofts | 1362-1369 | Eskdale and Boot | Second pestilence just past: land plentiful, hands scarce. Turn plough to sheep | Sheep, cattle, tenures, St Catherine's |
| 3 | Ponsonby | 1386-1393 | West to the coast plain | Raise the price of a manor while the Scots raid (1388) | Purchase, pele towers, watch, levy |
| 4 | The Sea Gate | 1415-1422 | Ravenglass and Miterdale | Sell to the world; the king wants archers for France | Market, port, cloth, ponies |
| 5 | Dalegarth | 1452-1460 | Wasdale and the Duddon | A Hudleston marriage, a hall worthy of it, a lawsuit with Furness Abbey | Iron, arms, hall, marriage, law |
| 6 | The King on the Fell | 1461-1466 | Millom and Furness border | A hunted king is said to be at Muncaster. Shelter him, report him, or see nothing | Allegiance, feuds, companies |
| 7 | Gloucester's North | 1478-1483 | Toward Penrith and Kendal | Duke Richard is the best lord the north has had, and your cousins' rival. Scottish war of 1482 | Gunners, retinue, great council |
| 8 | Bosworth | 1484-1485 | All of it, then Leicestershire | Muster, march, wait, choose | The field battle |

That is 52 played years, about three and a half hours of clock at Normal.
With pauses a first run is expected to take six to eight hours over several sittings. A coda, "Piel, 1487", has
Lambert Simnel's army landing on your doorstep; it was built last (D11).

### The years between

At a chapter's end the player sets one policy for the gap: Plant (more households, less silver), Save
(more silver, fewer repairs) or Arm (better kit, slower growth). A pure function of the closing state, the
policy and the seed produces the opening state of the next chapter: births and deaths, decay of unrepaired
buildings, silver, heirs, and what neighbours did. The map, roads and buildings carry over. A one page
chronicle tells the player what happened and why each figure moved.

### The family

The head of the house has an age, a health and two traits of twelve (Careful, Open-handed, Litigious,
Hardy, and so on), each worth a small stated effect. Heads die by the chronicle in Story and by the dice in free play. An heir
may be schooled in one field (land, law, arms). A minor heir means a wardship: a fee, and an
overlord who meddles until he comes of age. A house without an heir passes to a cousin and loses standing. It never ends the
game by surprise.

## 6. The land

### The map

A triangular lattice: each node has six neighbours, so roads bend naturally and slopes read well. A node has a
height (0 to 60), a ground and a cover. The Story map is one hand-authored, compressed Western Lakes, 256 by
256 nodes: Ravenglass and the sea in the west, Eskdale in the middle, Miterdale and Wasdale to the north,
the Duddon, Millom and Furness to the south, Hardknott and the Langdales to the east. It is geography made
playable, not a survey. Chapters open it dale by dale; chapter 1 is about 64 by 48 nodes.

Free play uses generated dales at 96, 128, 192 and 256 nodes. The generator cuts valleys from the fells down to a tarn or the sea, and proves
each start: enough flat ground, water, wood, peat and stone within reach, and fair distances between rivals.

| Ground | Use |
|---|---|
| Valley floor (inbye) | The only plough land. Under a tenth of a typical map (fixed target) |
| Water meadow | Hay, essential for cattle in winter; floods |
| Fellside (intake) | Can be walled in and improved at a cost in labour |
| Open fell | Sheep and summer cattle; no buildings but shielings, folds and quarries |
| Moss | Peat. Roads across need a causeway |
| Woodland | Oak, ash, birch, hazel; felled or coppiced |
| Crag and scree | Impassable; iron, slate and building stone at the edges |
| Beck, river, tarn, sea | Mills need a beck. Fords flood; bridges do not. Boats on tarns and the estuary |

### Building sites

Slope decides what can stand: flat for a large building, gentle for a medium, moderate for a small. The builder's view marks
every node with what it will take, and names the reason where it will take nothing.

### Seasons and weather

- Spring: sowing, lambing. Labour is short.
- Summer: shielings open, peat dries, passes open, armies march.
- Autumn: harvest, Michaelmas account, slaughter of stock that cannot be fed.
- Winter: passes close, fields idle, fuel use doubles, building stops above the intake wall.

Weather is drawn from the seed for each season, and the forecast is honest one season ahead: wet harvest
(oats down a quarter), hard winter, drought (mills slow), flood (fords shut). A disaster never arrives unannounced and
always has a counter that could have been built.

## 7. People, roads and goods

### Households

The unit is a household: five people, of whom on average two and a half work. A household needs a dwelling, two
loads of food a year, one load of fuel, and a tenure. Children are a number and not a figure on the map. New households
come from births, and from incomers when there is an empty dwelling, a food surplus and a good name.

| Tenure | Pays | Fights | Notes |
|---|---|---|---|
| Cottar | Labour days | No | The start. Cheap, discontented when hands are scarce |
| Husbandman | Rent in kind | Levy | Needs a farm or trade |
| Customary tenant | Silver rent | Levy with own kit | The Cumbrian border tenure; service in arms for security of holding |
| Household man | Is paid | Always | Your standing retinue. Produces nothing |

Contentment runs 0 to 100, driven by food, fuel, rent, levy days and the church. Low contentment
means people leave, then refuse levy, then riot. After 1349 the player must choose between holding wages down, as the
statute demands, and keeping tenants. That choice is chapter 2.

### 7a. Silver, as built

Pence, whole. Tools are bought in until there is a smithy (D5).

| Thing | Pence |
|---|---|
| Tools for a mill, farm, sawpit, quarry, woodcutter | 48, 24, 12, 12, 6 |
| A hand's wage each quarter, by custom or good | 1, 2 |
| A customary tenant's rent, a year | 60 |
| A new household's entry fine; the king's tax on each household | 12; 5 a year |
| Packmen give for a load of boards, stone, bread | 12, 8, 24. They ask half as much again |
| Silver to begin with: Gentle, Fair, Hard | 480, 420, 330 |

### Roads and carriers

- A road joins two flags. Flags stand at least two nodes apart. Each segment has one carrier, who walks to its middle and waits.
- A carrier takes one load and swaps loads at each flag, so he works both ways.
- Level road costs one second a node, a steep one up to three. A flag holds eight loads; a full flag blocks the segment behind it.
- Surfaces: path, metalled track, causeway. A busy segment earns a pony, which doubles its load. Ponies are bred and eat hay.
- Bridges, boats and, from chapter 4, long pack trains to distant markets.

Capacity, worked once so that the numbers hold together: a carrier on a two node segment makes a round trip in
4 seconds, 60 loads a year each way; on a four node segment, 30; with a pony, 60. A farm yields 12 loads a year. So a four node road serves two or
three farms, a trunk road needs short segments or ponies, and flag spacing matters from the first year.

Goods choose their route by a table of next hops at each flag, rebuilt when the network changes. The
player sets priority by good and by destination, in one screen, with sensible defaults.

### Goods (26, in five groups)

- Raw: timber, stone, slate, oats, barley, hay, wool, hides, iron ore, peat.
- Worked: boards, charcoal, meal, malt, cloth web, cloth, leather, iron.
- Food: havver bread, dairy, meat, fish, ale. Ale raises contentment and is not a ration.
- Stores: tools, arms (one good, by quality).
- Money: silver, carried like everything else until it is in the strongbox.

### Production (starting values, per year at full staff)

| Building | Staff | In | Out |
|---|---|---|---|
| Woodcutter / coppice | 1 / 1 | | 12 timber / sustains one woodcutter |
| Sawpit | 2 | 24 timber | 24 boards |
| Quarry | 2 | | 12 stone, or 8 slate |
| Peat cutting | 1 | | 12 fuel |
| Hay meadow | 1 | | 12 hay |
| Farm | 2 | | 12 oats or barley, all at harvest |
| Corn mill (beck) | 1 | 36 oats | 36 meal |
| Bakehouse | 1 | 36 meal, 4 fuel | 36 bread |
| Brewhouse | 1 | 12 barley, 4 fuel | 12 ale |
| Vaccary (cattle farm) | 3 | 6 hay | 10 dairy and meat, 2 hides |
| Sheepfold | 2 | fell | 12 wool, 2 meat |
| Fishery | 1 | | 6 fish |
| Weaver | 2 | 12 wool | 6 webs |
| Fulling mill (beck) | 1 | 24 webs | 24 cloth |
| Iron pit | 2 | 2 food | 12 ore |
| Charcoal pitstead | 1 | 12 timber | 12 charcoal |
| Bloomery | 2 | 12 ore, 12 charcoal | 6 iron |
| Smithy | 1 | 6 iron, 4 charcoal | 6 tools or arms |

A farm's harvest comes in all at once and is held in its own barn, so carriers move it through the year.

Check by hand: three farms, a mill and a bakehouse are 8 workers making 36 loads, which feeds 18 households, or 45
workers. Bread takes 18 per cent of the workforce it feeds. At the planned peak of 240 households (1,200 people, 600
workers):

| Use of 600 workers | Hands |
|---|---|
| Food, three quarters of it bread, hay included | about 115 |
| Fuel | about 25 |
| Carriers, one for each of about 150 segments | about 150 |
| Household men | about 40 |
| Timber, stone, building, iron, cloth, market, church | about 270 |

A levy of 110 on top of the 40 takes two fifths of that last line. That tension is intended, and it is why a tidy
road network, which frees carriers, is a military asset.

### Why is it idle?

Every building shows one plain sentence: "Waiting for meal. The mill has 9 loads at a full flag." A bottleneck view colours each
road by load and each building by days worked. This is a requirement of the first playable build, not polish: the genre's
usual failure is a stalled dale that never says why.

## 8. Growing: hamlet to honour

| Tier | Households | Also needs | Brings |
|---|---|---|---|
| Hamlet | 6 | | Path roads, 12 building types |
| Township | 20 | Mill, chapel | Metalled track, tenures, levy |
| Village | 50 | Church, pele, ale | Stone building, purchase of land, ponies |
| Market town | 110 | Market charter, bridge, cloth or iron | Port, guild, distant markets, law |
| Honour | 200 | Hall, three manors, standing 70 | Council, retinue by indenture, deer park |

About 45 building types in all, opened by tier. Old buildings are improved in place: turf and cruck, then
timber on stone footings, then stone and slate. That is how the change over 140 years is seen.

### Gaining land

1. Improve it: wall in the intake. Slow, sure, uses labour.
2. Hold it: a garrisoned pele claims the ground around it, on waste nobody owns.
3. Lease it: a yearly silver rent, often to Furness Abbey.
4. Buy it: manors come up for sale; Ponsonby in 1388 is the great one.
5. Marry it: an alliance and a dowry of land, with obligations.
6. Sue for it: a court case costing silver and favour over several seasons, with odds shown.
7. Take it: a feud (§10). Fast, and it lowers standing with the Crown and every neighbour.

All seven are open in free play. No single one may win the ladder outright (§13).

## 9. The Michaelmas account

On 29 September each year the reeve presents the account in the form a medieval manor used, charge and discharge:
what he was answerable for, what he can show was properly spent, and what is owed. One page, always
the same four parts:

1. Charge and discharge: silver opening, rents, sales, fines, outgoings, silver closing.
2. Stock account: for each good, opening, made, bought, used, sold, lost, closing. It always balances;
   the harness holds it to that, which also proves conservation of goods in the engine.
3. The year's constraint: the one thing that cost the most output (a road, a trade, a tool, hands), with its cost in loads.
4. A question from the reeve, never an instruction: "The mill stood idle 80 days while oats lay at the ford. What would you have him do?"

The player's answer is what they build next. The following account states the change against last year.
This is the coaching spine: diagnosis, decision, measured result.

## 10. Conflict

### Three scales

| Scale | Where | Length | From |
|---|---|---|---|
| Raid | Live on the dale map | 1 to 3 minutes | Chapter 3 |
| Feud and siege | Live on the dale map | A season or two | Chapter 5 |
| Field battle | Its own battlefield screen | 10 to 15 minutes | Chapter 6 |

### Raising men

A soldier is a named tenant's labour taken out of the economy. The levy is called by township. Men walk to
the muster, collect arms from the store and leave their jobs open. In harvest a levy costs crops, and the call-up
screen shows the forecast loss before the order is given. The dead are households that lose a worker.

| Arm | Needs | Good at |
|---|---|---|
| Billmen | Arms | Holding a line, defending a wall |
| Archers | Bows (ash and yew), practice butts, years of practice | Breaking a line before contact |
| Border horse | Fell pony, arms | Raiding, scouting, pursuit |
| Men at arms | Two arms of good quality, silver | The decisive charge |
| Gunners | Bought at a port, from chapter 7 | Sieges |

Archers cannot be hurried: practice accrues yearly, so Bosworth's bowmen are decided in chapter 6.

### Raids

Beacons and watchtowers give warning time. Raiders want cattle and portable goods, not land, and go home once laden. Answers:
drive stock into the barmkin, shut people in the pele, defend the ford, or ride after them. A pele is meant to survive a raid of hours, not a siege.
You may raid too. Lifted cattle walk home at cattle speed.

### Feuds and sieges

A feud has a cause, a tally and an exit: settlement, arbitration by an overlord, or ruin. Burning is possible and
remembered for generations. Sieges come down to stores: a tower holds as long as its food does.

### Field battles

Each side has up to twelve companies of 20 to 60 figures. Orders are to a company: advance, hold, loose, wheel, charge,
withdraw, and commit the reserve. Ground, slope, marsh, arrows, fatigue and morale decide it. Companies break rather than
die to the last man. The same rules resolve a battle the player hands over, so skipping one is never the better bet.
The simulation is the shared pure one, in ticks, on a map of its own.

### Bosworth

Three stages. Muster (1484 to summer 1485): what the dale can send. The march: six days, with stores, desertion and three letters to answer, one each
from Richard, Lord Stanley and Henry Tudor. The field: the player's contingent stands with Sir William Stanley's men, off
to the side of a battle already joined.

- Lord Strange, Lord Stanley's heir, is Richard's hostage. Moving early risks him.
- The player commands only their own companies, and gives Sir William counsel. How far he heeds it depends on trust built since chapter 6.
- The choice is when to move and for whom: early for Henry, late at Richard's charge, not at all, or for Richard.
- By default history holds: Richard falls. What is decided is the house's part, its dead, and what it is given or
  loses afterwards. With "Open history" on, the crown itself is in play.

Six endings, by allegiance, timing, losses and the state of the dale, from "Honour of Dalegarth" to "Attainted". The closing screen
is the last account: 1345 against 1485, line by line.

Where sources disagree the game chooses and says so in the notes: the Stanley host is put at anywhere from 3,000 to 8,000 men; the battlefield is taken as Fenn Lane,
following the 2005 to 2010 survey, not Ambion Hill.

### D7 as built: the rules of raids and feuds

Where this differs from the sketch above, this stands. The names are in `src/sim/war.ts` and `types.ts`.

**When.** `setup.conflict`, on in Four Houses with a switch in the lobby, off everywhere else and in every older save. With it off, nothing whatever changes.
No band sets out before 1351 or against a house below a township. Trouble is meant to be an event: on Gentle about one raid in four years, Fair one in three, Hard one in two, never two on you at once, and never more
than a dale of its size can answer if it has prepared. The player may ignore war for the first six years and lose nothing by it.

**Men.** A soldier is a grown hand taken out of the economy, by cottage. The idle go first, then those whose work matters least now, in an order that is fixed, shown before the call, and never empties the last farm, mill or
oven while another trade can be spared. Work they leave stands open. Two billmen draw a load of arms, two archers a load of timber for bows and shafts, two horse a load of arms and a pony each; what comes home goes back into the
stores, and what does not is `used`. Every load and penny goes through the book and the purse (`war`). A man costs a penny a week-season as a wage. Past a season's service in a year hearts fall. The dead are a household that has lost a hand.

**Archers** cannot be hurried. `practice` grows about 8 a year with one pair of butts and people to use them, fades slowly without, and multiplies what a bow is worth.

**Seeing them.** Without a beacon a band is seen when it is on your land. A beacon sees farther with each level and with height, and its warning at the first level is worth about half a minute at Normal. What is unseen is unseen on the
screen too: the state holds it, the screens and the picture do not show it.

**Answers.** Shut up in a pele, or a hall of the third level: people safe, what is in the tower's reach safe, all work stopped. Stand at the hall, a ford or any node. Ride after them. Or let them take it. `posture` answers for a
player who is not looking. It is `stand` until he says otherwise, tower or none. A tower holds so many mouths by its level.

**A raid.** The band gathers in its own dale out of its own hands, walks there by land (fords cost time, deep water is not crossed but by a bridge), meets whoever stands in its way, works a while at the building (lifts goods and beasts,
or burns), and goes home at a beast's pace if it drives any. Lifted goods leave one book and enter another. A vaccary or fold robbed of beasts makes nothing for a while. A burnt building is a site again at a level less, never simply gone;
a cottage's people live, and are homeless until another has room or they leave.

**Fighting** is by rounds of FIGHT_ROUND ticks: arrows first, then the line, with walls, ground, practice and numbers on the scale, and dice from `war.rng`. A side breaks when its heart is gone, usually after a fifth to a third have fallen; horse
ride down some of those who run. Small numbers: a big raid is thirty men, not three hundred.

**Feuds.** One begins with a killing, a burning, a lifting, or favour below 15. Heat is what drives raids. It cools about 6 a year. Three ways out: pay what you did more than they did (a dead man £2, a burnt building 10s, lifted stock its price); ask
Percy, who judges by the tally and leans by your standing, at the next quarter day but one; or ruin. A burning takes 15 off the most their favour can ever reach again, and that comes back at one a year. Kin by marriage do not raid. The abbey never raids:
it sues, and excommunicates, which costs you standing.

**Sieges.** Only at a heat of 75, only one at a time, only of a tower or a strong hall, and gone home by harvest or when their own food fails. Within, mouths eat what the tower holds. If it runs out the tower yields: a ransom, or the
manor it stands in, never the manor of your hall. You may do the same to them: a manor `taken` costs 15 of standing, and Percy may order it given back.

**Neighbours** live by all of this: the same levy, arms, butts and towers, out of their own hands and stores. Their planner builds a tower and a beacon once they are a township and have been raided or are at feud, and calls men with sense.
They raid you when feud and favour drive them, and each other now and then. Riders from over the Solway come in bad years and in 1388, against whoever is richest and worst guarded, and vanish over the fell with what they take.

**Accepted when.** The harvest a levy costs is within a tenth, or two loads, of its forecast in 95 of 100 cases; books balance at every tick; any number of ticks at once is the same as one by one; a thousand played raids leave no band standing with nowhere
to go; over 150 valleys of twelve years with nobody helped, at least 95 in 100 neighbours are alive and the valley's households are no fewer than nine tenths of what they are at peace; and over 150 seeds a scripted dale that prepares loses less than one
that does not at every difficulty, and one that raids does not outgrow both.

**Changed in the building**, after play and the ladder, and in force over what is said above:

- Riders nobody goes out to rob from door to door, up to three; a neighbour's men rob one. After a raid nobody stirred against, no household settles for a year and a half.
- Riders lie up on the fell for 300 ticks first, where only a beacon sees them. With 450 ticks of warning nobody is killed, the beasts are driven off, half the goods are hidden, and your men choose their ground. The watch takes no hand from work.
- Harvest is shared: a levy takes its share of all the reapers, and everybody else is put to the corn. In these dales corn waits in the barn when the farm's flag is full, and the weather comes of the seed and the year, for no forecast could be honest otherwise.
- A bow is worth 7 against a bill, and how many bowmen there are goes by practice. The stronger side loses fewer. A pele costs 3 boards and 8 stone, and holds 24 to a level.
- `stand` calls men up by itself, posts them where raiders are heading, and falls back on shutting the gates. Gates open by themselves under every posture, some time after the danger has gone.
- A wedding, a handshake or Percy's hearing calls home raids already on the road. A tower that yields brings two years' truce. Lifted stock is 2s a load or beast in the tally. A band's own dead are not counted in a feud.
- `hide` and `stand` are for different houses. Shut up in good time, by posture or by your own word, people have the beasts in the yard and whatever can be carried under the roof, so robbers find nothing and do not stay (`stowed`);
  what stands out of the tower's reach may still be burnt. Those who meant to stand and could not have only themselves in. So a tower with few arms does best to shut up, and one with many to stand.
- A beacon alight for 240 ticks over a house that could put more in their way than raiders will face sends seven bands in ten home before they come down, with nobody called. With its warning, too, as many are called as raiders will not come at, where there are that many.
- A man on foot carries half a load and a pony a whole one. Beasts walk by themselves.
- A raid's odds count whether they can be seen in time for anybody to be called, what may be gone before the men come in, and arms that may be there tomorrow and are not today. It has come off when the men are home with something, or have burnt what they went to burn.
- A house in want, with less than a quarter of a load of food for each household and until there is half a load, buys only bread, stops what feeds nobody, sows no barley and begins nothing that will not feed it (`inWant`, `plan.ts`). Only where there may be war: neighbours at peace are planned for as before.
- Goods taken, lost and won are kept apart in the books (`taken`, `lost`, `won` on a stock line), so theft is never shown as a sale.

### D8 as it is to be built: seven chapters and the family

A new preset, The Stanleys, 1345 to 1484 (`saga`). The Heiress stays beside it as one short chapter, and every save there is plays on as it was. The slots are laid: `setup.chapters`, `family`, `lords`;
`GameState.saga` and `family`; `chapters.ts`, `between.ts`, `family.ts`, `lords.ts`, `lakes.ts`. All are nothing where their setting is off, and `GOLDEN`, `PEACE` and `GROUND` do not move.

**Dates.** A chapter runs from one Lady Day to another: 1345-51, 1362-70, 1386-94, 1415-23, 1452-60, 1461-67, 1478-84. That is 50 years, 200 minutes at Normal. The tick is the date everywhere, so the years between are a jump of whole years in the tick.

**The ground** is one hand-made Western Lakes (`lakes.ts`), 192 by 192 nodes, the same for everybody; the seed sets the dice only. The sea to the west; the Esk, Mite, Irt and Duddon; Wastwater and Devoke Water; Hardknott and Black Combe. Its manors have
their true names in their true places, compressed. Each manor opens with a chapter (`landOpen`): Austhwaite 1; Eskdale and Boot 2; the coast plain and Ponsonby 3; Ravenglass and Miterdale 4; Wasdale and the Duddon 5; Millom and the Furness border 6. Until then nobody gains it, walls it or builds on it, and
the view says when it opens. Pennington, Hudleston and Furness Abbey hold their own seats from the first day and live by the same rules from the first day.

**What each chapter opens**, by turning on what is already built: 2 growth. 3 raids and feuds, walling, buying. 4 the sea trade (each haven held, up to two, brings 4 loads more each way at every visit of the packmen and 6 in 100 more for goods; a quay, which wants a market town, brings the rest). 5 marriage, leases and the law. 6 the lords. 7 indentures. A thing not yet open is refused with the year it comes. What a tier asks for is unchanged.

**Aims.** Each chapter has four or five aims in the order a sound plan meets them, and one last aim on which it is judged: thriving, held or faded. Difficulty moves the last aim's figure and nothing else that is new. No chapter is failed into an end: only an empty dale ends the story.

**Questions.** Two to four in a chapter are put to the head of the house (`Saga.ask`), and the clock waits. Each has two or three answers, each with its effects stated in figures. None has an answer that is best at every stage of the dale. Where history is silent the chapter's note says so.

| # | The strain | Put to the player |
|---|---|---|
| 2 | Land plentiful, hands scarce; the plague comes back in 1369 | Tenants ask lighter terms; plough or sheep; the wage the law allows or the wage they ask |
| 3 | A price to be raised by 1394 while the Scots are out (1388) | Ponsonby is offered; who stands watch; ransom of a man taken |
| 4 | Selling to the world while the king takes archers | Archers for France, 1415 and again; the quay's dues shared with Pennington |
| 5 | A hall fit for a Hudleston bride, and the abbey at law | The match; the suit for a pasture; the guests' cost |
| 6 | Towton's losers in the fells | Henry VI at the door (told as rumour): shelter, report, see nothing; whose badge your men wear |
| 7 | The best lord the north has had is your cousins' rival | Gloucester's fee; men for Berwick, 1482; what is written to Lathom |

**Lords.** Percy is `Realm.standing`. From chapter 6 there are three more, each 0 to 100 with its last eight causes: the lord of Penrith (Warwick, then Gloucester), Lord Stanley of Lathom, and the king. They are separate, and a player can stand well with all until chapter 7 makes that dear. They
are what D9 reads: how far Sir William heeds you, and who writes to you. Each gives something while it is high and asks something: a fee, a word in court, men.

**Indentures** (chapter 7): men kept under arms by contract for a yearly fee, who are not hands of the dale and do not end with forty days' service.

**The family.** Twelve traits, two to a head, each worth one stated figure. Health falls with age. In the story heads are born, wed and die at their dates; in free play by the dice of `family.rng`. An heir may be schooled in land, law or arms, once, between 12 and 20, at a price. A head under 21 is a ward: a fee,
and an overlord who takes a share until he is of age. No heir: a cousin comes, with standing and favour lost and a fine to pay. In the story's own dates neither a ward nor a cousin arises before 1484; both do in free play. It is always told a year or more beforehand that there is no heir, and it never ends the game. A marriage (`MARRY`) is of somebody: the head or a child of the house.

**The years between** (`TURN`, `between.ts`). One policy: Plant, Save or Arm. A pure function of the closing state, the policy and the dice in it. Men go home, bands and sieges disperse, suits are settled, loads on the road come into store. Then year by year: households grow, wane and die (the plague years by name), what nobody mended goes
down a level or falls, silver comes and goes, neighbours do the same by a policy of their own, land may change hands, heads succeed. Every load goes through the book and every penny through the purse. The policy tells by a tenth to a quarter in what it favours, and none is best for every chapter to follow. The chronicle has one page: a line for each year in which something
happened, and each figure as it was and is with its reason, and the reasons add up. The books begin afresh at the opening.

**Acceptance.** A scripted player finishes all seven at each difficulty, without a bankruptcy or an empty dale, on 20 seeds or more; difficulty in order on the last aims met; each policy the best of the three somewhere; each answer the better one for some dale. Any number of ticks at once is the same as one by one across a chapter's end and a
question. A save packs under 250 KB at the end of chapter 7. A tick's p99 stays under 8 ms alone on a machine (missed: see the build log), and `TURN` under two seconds. An aim, a question and an opening page each fit a phone.

### D9 as it is to be built: the field, the march and Bosworth

Where this differs from the sketches in §10, this stands. Slots: `Setup.open`; `GameState.field` and `march`; `Saga.ending`; `battle.ts`, `fields.ts`, `captain.ts`, `bosworth.ts`, `lastaccount.ts`. Schema 7. With no chapters nothing of it is reached, and `GOLDEN`, `PEACE` and `GROUND` do not move.

**Three fields**, each harder than the last, so that nobody meets his first battle at Bosworth.

| Field | When | What it teaches | Your men |
|---|---|---|---|
| Millom, the rising (recorded, small) | February 1466, chapter 6 | One line, bows before bills, a hill to hold | Yours alone, 3 to 4 companies |
| Over the Solway (the raid on Dumfries, recorded; yours in it invented) | May 1482, chapter 7 | Marsh and ford, a flank, a reserve, a friend who fights beside you | Yours with Hudleston's |
| Bosworth | 22 August 1485, chapter 8 | When to move, and for whom | Yours beside Sir William Stanley |

The first two are put as questions (`questions.ts`): lead them yourself, send them under another, or send nobody. Only the first opens a field. Neither can end the story or empty a dale: at most a third of those who go are lost, and it is said beforehand how many go and from where.

**Chapter 8, Bosworth**, runs from Lady Day 1484 to Michaelmas 1485, straight on from the seventh, with no years between. Four aims (men, arms, food for the road, ponies) and three questions before the muster. Henry lands on 7 August 1485; word reaches the dale on the 11th; the muster is called on one page, which shows what each
company costs the harvest before it is ordered; they set out on the 16th. You may answer the muster with nobody. A story that had closed after seven chapters goes on into the eighth.

**The march** (`GameState.march`): six days, one page to a day. Each day a pace (easy, steady, hard) against the miles left, bread eaten out of what the ponies carry, feet and hearts. Hungry or driven men go home, and are told by township. Three letters, one from King Richard, one from Lord Stanley and one from Henry Tudor, are questions like any other. The dale goes on at home meanwhile, seven
ticks to a day. Arriving late costs the first choice of ground and some of the men's wind, never the battle.

**The field** (`battle.ts`), one pure engine for all three and for a field handed over. Its own state, ten ticks a second, whole numbers, dice from its own seed. Up to twelve companies a side of up to 60. A company has an arm (bills, bows, horse, men at arms; guns for the king at Bosworth only), men, heart, wind, a place, a front and an order. Ground is open, slope, marsh, wood, hedge or water.

- Orders: go there, hold, loose at, charge, fall back, and hold in reserve or commit it. An order is one tap on a company and one on the ground or on an enemy. Time may be stopped to give them.
- What decides it: arrows before contact, fewer in the wet and while tired; the line; the flank and the rear, which count double and more; the hill; the marsh, which slows and disorders; wind, spent by charging and marching; heart, lost by the dead, by a neighbour's flight and by being struck in flank, and lifted by a captain near by and by an enemy's flight.
- Companies break rather than die: usually after a fifth to a third have fallen. Broken men run for their own edge, may rally once if let alone, and horse ride them down.
- A battle lasts five to nine minutes at Normal. It always ends.
- **Handed over**, the same engine runs it to its end with the captain (`captain.ts`) giving your orders. Over 150 seeds a field its result, in fields won and in men brought home, is within five points of a competent player's.

**Scale.** The great armies are drawn at one figure for about ten men, and yours man for man; a company of theirs that meets yours is taken as the part of it that can reach you, and fights at the strength it shows. The page says so.

**Bosworth itself.** The king's van under Norfolk, his own household on the rise, Northumberland behind who never stirs; Oxford's van for Henry, and Henry far back with few; Lord Stanley to one side who never commits; Sir William, and you beside him. It runs by its own hours: guns and arrows, the vans meet, Norfolk falls, the king sees Henry's standard and rides for it, and Sir William comes
in. You command your own companies and nobody else's.

- **Your cause** is yours to declare, once: for Henry, for Richard, or neither. Early, before the vans have met; in the fight; at the king's charge; or never.
- **Counsel to Sir William**: go in now, wait, or go home. He heeds it according to what Lord Stanley's house thinks of you, and the screen says before you speak how likely he is to listen and why.
- Lord Strange is the king's hostage. To move early for Henry is to risk him, and is held against you at Lathom. With history as it was, he lives.
- **History holds** unless `open` is on: Richard falls and Henry is crowned, whatever you do. The screen says so before the muster. What is in play is your house's part, your dead, and what comes of it. With Open history the king's charge is decided by who is there, and either may be left standing.

**Six endings**, by whose side you ended on, when you moved, whom you lost and how the dale stands. All are written against whoever is king that night.

| Key | Name | Reached by |
|---|---|---|
| honour | Honour of Dalegarth | For the winner, at the turn of it, most of your men home and the dale thriving |
| thanks | The King's Thanks | For the winner, early or at the turn, but dearly, or from a poorer dale |
| late | Counted Among the Friends | For the winner, when it was already won |
| home | Home for the Harvest | You came and did not strike, or never came |
| pardon | Fined and Pardoned | For the loser, but few seen to strike a blow, or somebody speaks for you |
| attainted | Attainted | For the loser, in the thick of it |

**The last account** (`lastaccount.ts`) closes the game at Michaelmas 1485: 1345 against 1485, line by line, every figure from the books; each head of the house in a line; each company, the farm that fed it, the forge that armed it and the road it went out by, and who came home. An attainted house loses its land in law, and the page says what became of the Stanleys of Dalegarth in fact.

**Bosworth, 1484**, a card in the lobby beside The Stanleys: the eighth chapter alone, with a house grown by the scripted player and kept as a file, loaded only when it is chosen.

**Cut**, by the list in §14: gunners of your own. The king's guns are fired by his men.

**Accepted when.** Every ending is reached by a scripted player at each difficulty, and all six with Open history on and off. Handing over is within five points over 150 seeds a field. Difficulty is in order on fields won. No field runs past twelve minutes at Normal, and none stands still for two with nobody able to say why. Any number of ticks at once equals the same ticks one by one, a save
in the middle of a march or a field plays on the same, and every man and load that goes out is accounted for. A tick of the field takes under 2 ms at p99. The picture holds 30 frames a second with 24 companies on a laptop without a graphics card. Every page and the field itself fit a phone. The whole story still packs under 250 KB.

**Corrected by the history check** (28 December 2026, `bird-and-bastard-history.md`), and in force over what is said above:

- The road is about 185 miles, over the Leven and Kent sands. Six days on foot is impossible. They set out on **10 August**, twelve days as six pages of two, on a letter from Lathom of about the 1st (invented). The king had news of the landing only on the 11th: it meets your men on the road, about Preston.
- **Richard's is the lawful side.** Cumberland was arrayed for him, and Sir William was proclaimed a traitor before the battle. The muster page and the choice of a cause say so. It is what makes the choice one.
- "Attainted" cannot be known at Michaelmas. The ending keeps its key and is called **Excepted from the Pardon**: the pardon of 24 September covered Cumberland, eight men excepted; parliament attainted in November, and nobody from the north-west for this battle.
- The king's van gives way, and whether Norfolk fell before the king rode or after is not known: the field may do either, and the words do not claim an order.
- Northumberland behind the king is a choice, and the notes say it is disputed. So are the red coats, which are from a ballad.
- Dumfries was burnt by horsemen and no fight is recorded; Millom's rising is recorded in one sentence, and you go for Hudleston against Kirkby and two Penningtons. Both fights are invented, and are said to be.
- Lord Strange lives by delay and not by mercy.

### D10 as it is to be built: release

Until now the game has been seen by a few accounts who knew it was unfinished. At release a stranger opens it on a phone with nobody beside them. D10 adds no new system. It pays what the earlier phases left owing, and opens the door.

**Targets.** Each is measured before and after, on a quiet machine, and the table goes in the build log.

| What | Now | Asked for |
|---|---|---|
| Script to the first screen of play, compressed (page, game screen; not the workers) | about 617 KB | 400 KB, and nothing of Bosworth, the march or the saga's pages fetched before it is wanted |
| A tick late in the story, p99 | 18 to 33 ms | 8 ms, by the same rules to the same result: `GOLDEN`, `PEACE` and `GROUND` do not move |
| Pixel 7 slowed four times, close in on a fight | 12 frames a second | 15 or more in every scene, and the dale the same |
| Men lost to hunger on the road, a player who read the page | up to 38 in 4 stories of 22 | none over 20 |
| Bosworth with history open, a sound player, Gentle, Fair, Hard | 84, 84, 82 | in order, with at least 6 between Gentle and Hard |
| Hard, second and sixth chapters thriving | 3 and 5 of 20 | 5 or more each, with Hard still the hardest everywhere |

**The ground is frozen.** From release a save may be years old. Today any change to `maps.ts` or `lakes.ts` closes every save. So a save names the maker its ground came from, the first maker is kept as it stands and held by its sums, and a later maker is added beside it, never over it. A save without the name is the first maker's.

**The first ten minutes.** A person who has never seen the game must know, without reading a rule: which card to choose, what they are looking at, what to do next, and why something has stopped. The lobby says which way in is meant for them and about how long each takes. Within ten minutes they have laid a path, seen a carrier use it, and had one thing go wrong and be told why. They can stop at any moment and find their dale again, on another device too, with the list naming the chapter it has reached.

**Every way of looking at it.** Light and dark, 375 wide, landscape, tablet, desktop; keyboard alone; a screen reader (names, roles and live messages, checked in the browser's own tree of them); motion off. Safari has never been tried and cannot be here: every browser feature the game leans on is listed, and each one that an older Safari may lack has a way round that is tested by taking the feature away. Sound is rendered and measured: nothing clips, nothing drones, and it is quiet beside a person talking.

**The front door.**
- `optIn` comes off in `shared/games.ts` and the bar. An account whose access was never set has the game at once. An account whose games were chosen by hand keeps exactly what was chosen: the owner turns it on for those, and for new accounts if that list was ever saved, on the Admin page. No release may overrule a choice an admin made.
- The welcome page's card stands with the others, with pictures of the game as it now is, light and dark.
- The Three Stag Race page gains the game, a place in its two questions, and the right count of games wherever a count is given. It stays what it is: no game opened, no save read, no guest path.
- The emails gain an introduction and the game joins the rest. Mahjong was never put in them, though they say seven games: it goes in too, so the count is true. Nothing is sent by the release. The monthly letter, if it is switched on, will send the new introduction to a friend who has had the others, by the rules it already has.
- Nothing claims what is not so: not online, no descent claimed, no crest, and the history as the notes have it.

**Not in D10:** online play, the coda of 1487, and any new system (D11).

### D11 as it is to be built: Rivals, and Piel 1487

Two things, each whole by itself. The Lancashire campaign for the great Stanleys, which §14 names with them, is a third game's worth of map, lords and chapters: it is left out and scoped by itself if it is ever asked for.

**Room first.** The first load stands at 399 KB of 400 and nothing here is wanted on a first evening. So the engine is divided: what a dale cannot need yet (the field and its captains, the coda, people in other houses) is a *wing* (`src/sim/wings.ts`), fetched before the dale that needs it goes on. A wing that is wanted and not there throws, loudly; it never answers as if there were nothing. The harness, the server and the workers fit every wing at the start. The results do not move: `GOLDEN`, `PEACE`, `GROUND`, `LATE`. Asked for: 370 KB before D11's own code, and never over 400 after it.

#### Rivals

Four houses, all alike, and a winner.

- **Seats.** Always four: Austhwaite, Muncaster, Millom and Broughton. Each is a person or the computer. In Rivals the fourth seat is the Broughtons and not the abbey, so that nobody is a monk: no house has an advantage at law, in leases or in marriage. Every seat begins as a township of twelve households with the same buildings, goods and silver, and land of exactly the same worth; the ground is made as Four Houses' is, and the harness measures it.
- **What it is played for.** Land. A match lasts 8, 14 or 20 years, chosen at the start (a year is four minutes at Normal). At the last Michaelmas whoever holds manors of the greatest worth wins; then households; then silver; then it is shared. Sooner: a house that has held more than half the worth of the valley for a whole year, or the last house left. Everybody can see the standing at any time, and what would decide it.
- **Between people there is no favour to be earned.** One person's favour is not a number the other's gifts can move. So there is none between computer houses either: gifts, marriages, leases and settlements by order are not to be had, and each is a bargain. In its place a **bargain**: silver, goods, a manor, a lease, a marriage or a truce, offered by one and taken, refused or let lapse by the other, kept or broken in front of everybody. What a bargain moves goes through both books. A truce broken is told to the valley and costs standing. The computer's houses take and offer bargains too, by a price anybody can work out from what the screen says. They give half the packmen's price for goods, for three loads a season and only of what they are short of, and sell no land in the last two years.
- **Everything else is the game as it stands**: walls, purchases, law, leases, raids, feuds, sieges, on the rules of Four Houses, but for these: raids open after two years; Percy's court hears one suit at a time against a house, and none for two years after; and the two broad manors at the ends of the valley are Percy's own, which he seldom sells. Family, chapters, lords and the pestilence are off; weather, growth, conflict, manor and silver are on (§12's table had tenure off; without the manor there is no silver to bargain with, so it is on).
- **Alone** it is played against three computer houses at three difficulties, saved like any dale. It needs no other person and no relay, so it is a finished game the day it is released. Over 150 seeds a sound scripted player wins about half at Gentle (45 to 65 in 100), a third at Fair and a fifth at Hard, in that order; four computer houses alike win about a quarter each (18 to 32), whichever seat. Following the Next card and nothing else wins at least 35 at Gentle, and is last no oftener than one time in four at any difficulty.
- **Online**, two to four people, by lockstep through the relay as Fireline and The House of Niccolò are (`multiplayer-scope.md`, `packages/relay/README.md`): the same record, tickets, save points, close-out and table's call, no new Vercel function and no new table. Orders carry their seat (`processActionFor(s, seat, action)`); a seat sees the game as its own house (`houseView`), so one screen serves every seat; what belongs to a person (accounts, news, review, guard) is kept by person. Leaving, or being closed out, gives the house to the computer, and it cannot win. Every browser holds the whole valley, as in Fireline; the screen shows a rival's land, buildings and what is seen of his men, never his stores or silver.
- **Until the relay is running** the lobby says that online play is not open yet, as the other two do, and nothing public claims it is.

#### Piel, 1487

A ninth chapter, and the last: from Michaelmas 1485 to Michaelmas 1487. On 4 June 1487 an army of German and Irish soldiers landed at Piel in Furness for a boy they called King Edward the Sixth. Sir Thomas Broughton, your neighbour, joined it and lost everything.

- **History first.** Nothing is written until `bird-and-bastard-history.md` has the two years against sources: who landed, when and where, how they went, who joined, what was forfeited and to whom, what is legend. Each figure on screen is recorded, or is said to be invented.
- **Who may play it.** Any story that has come to its last account with people still on the land, from all six of Bosworth's endings, and what you did there is remembered: by the king, by Derby and by Broughton. It is offered on the last account and never begun unasked: a story that is finished stays finished. And by itself from the lobby, "Piel, 1487", on a house ready made.
- **What it is about.** An army is coming through your own land and is hungry. What can be driven to the fell, hidden, sold or lost; whose friend you were; whether you go with Broughton, hold for the king, send to Derby or bar the door. Everything taken goes through the books. The harvest of 1487 is cut by whoever is left.
- **One field**, at home: foragers of the army at your ford. It is invented, and says so. It uses the field engine as it stands, with hired pikemen as the one new thing to meet. Stoke is told and not fought; if men of yours were sent, the telling counts them.
- **Endings** for every road, none of them empty, each reached by script at each difficulty: and a last page that sets 1485 beside 1487, and says what became of the Broughtons, of Dalegarth and of the boy.
- It is short: 25 to 40 minutes at Normal. It has the same promises as every chapter: aims with a way told, advice that never sends you wrong, no field over twelve minutes, handing over within five points.

**Corrected by the history check** (30 December 2026, `bird-and-bastard-history.md`), and in force over what is said above:

- The army did not come through Eskdale. It landed on Monday 4 June, by its own act of attainder left the same day, went east by an unrecorded way, and was at Masham, 88 miles off, on Friday the 8th. What reaches the Esk is one company of it, with Broughton's men, sent to buy corn. It is invented, and says so.
- It said it paid, and no robbery in Furness or Cumberland is recorded. So it asks first, and names a price. The fight at the ford comes of a refusal, and its hunger is a matter of three days and not weeks.
- "Edward the Sixth" is the number York's clerk wrote over his copy of the boy's letter. The letter says "By the King", and the coins say Edward. The crown said he was the Earl of Warwick's counterfeit, ten years old.
- Broughton was excepted from the pardon of 1485, lay in Furness Fells, was pardoned on 17 August 1486 and was a magistrate for Cumberland from March 1487. He is not an outlaw when he comes to ask. He lost his land; his life, very probably not: Scotland gave him a safe conduct in June 1488, and in May 1492 a man was had up at York for saying he had landed at Ravenglass.
- Nothing of that is known at Michaelmas 1487. Parliament met on 9 November and Derby had the land on 25 February 1489. The last page keeps what came after apart, with its dates.
- Derby's men met the king outside Nottingham on 14 June under Lord Strange. Men sent from Eskdale after the landing would have been late, so the call from Lathom comes in May, on the rumour out of Ireland. It is invented.
- Close to home: Alan Copeland of Santon, four miles from Dalegarth, had a general pardon on 18 September 1487. What for is not said.

**Held to**: the first load; the late tick; saves of every schema open, and an older game never overwrites a newer; `test:api` for every new server rule; both tours' conventions; every screen in both modes and at 375 wide; text for every refusal; nothing public that is not so.

## 11. Neighbours

| House | Seat | Kind | Character |
|---|---|---|---|
| Pennington | Muncaster | On the map, full economy | Closest neighbour. Port and mill rival. Shelters Henry VI |
| Hudleston | Millom | On the map, full economy | Marriage ally in chapter 5; Gloucester's men by chapter 7 |
| Furness Abbey | Furness | On the map, full economy | Never raids. Wool, iron, leases and lawyers |
| Percy | Cockermouth, Egremont | Off the map | Overlord. Dues, favour, summons |
| Neville, then Gloucester | Penrith | Off the map | Overlord and rival patron |
| Parr, Dacre, Harrington, Broughton | Kendal, the March, Hornby, Broughton | Off the map | Marriages, feuds, letters |
| The great Stanleys | Lathom, Knowsley | Off the map | Cousins and patrons |
| Scots and border riders | Over the Solway | Raiders | 1388, 1482 and in bad years |

On-map neighbours run the same engine and rules as the player: real roads, real food, no hidden
income. Difficulty changes how well they plan and how often they raid. It never gives them free goods.

Each house keeps a favour score toward the player (0 to 100) and a memory of up to eight deeds with their dates. Every change of favour is shown
with its cause. Allegiance is one axis for each great lord and not a single red or white switch, so a player can stand
well with both until chapter 7 makes that impossible.

## 12. Ways to play

| Toggle | Plain | Story | Free play | Rivals |
|---|---|---|---|---|
| map | generated | the Western Lakes | generated or Lakes | generated |
| chapters | off | on | off | off |
| neighbours on the map | 0 | 3 | 0 to 3 | 3 |
| conflict | off | on | choice | on |
| pestilence | off | on | choice | off |
| family and heirs | off | on | on | off |
| tenure and contentment | off | on | on | on |
| allegiance and lords | off | on | choice | off |
| weather events | off | on | choice | on |
| open history | off | off (switch) | on | off |
| win | none, build | Bosworth and the last account | chosen goal | most land at the last Michaelmas, more than half for a year, or the last house |

Plain is the faithful ruleset invariant 3 requires: the classic settlement game with nothing added. Each preset states every key, and
the harness compares the key sets.

Difficulty: Gentle, Fair, Hard. It alters neighbours' skill, weather severity and raid strength, all
stated in the lobby. Guided start: chapter 1 is the tutorial, on the live game, driven by `npm run tours`.

Online play is not in the first release. The engine is built ready for it (§13), because adding it
later to an engine that was not has been costly here before.

## 13. Engineering

### Package

`packages/dalegarth`, its own package. It is not a mode of Fireline: Fireline's engine is units on square tiles with stores held in a
number, and this game is goods on a network. Fireline's methods are reused by copying the idea, never by importing across packages, which once broke production.

```
packages/dalegarth/
  api/game/                saves endpoint (one line in api/play/[kind].ts, no new function)
  src/sim/                 pure engine
    types.ts rules.ts content.ts rng.ts state.ts actions.ts
    lattice.ts maps.ts     the ground, generator, the authored Lakes
    events.ts tick.ts      the event queue and the clock
    roads.ts routing.ts carriers.ts goods.ts
    works.ts households.ts seasons.ts land.ts
    account.ts             the Michaelmas account
    houses.ts lords.ts ai*.ts
    raid.ts battle.ts bosworth.ts
    chapters.ts between.ts family.ts modes.ts
    pack.ts migrate.ts lockstep.ts
  src/game/                canvas renderer, terrain chunks, art, sound
  src/pages/ src/components/
  scripts/                 drive.ts, ladder.ts, bots, map-probe.ts, save-size.ts, perf.ts
```

### The engine's one big decision: events, not polling

Fireline touches every unit every tick. This game may have 1,500 people, 3,000 loads and 1,000 buildings across four houses, for hours,
at four times speed. Nearly all of them do something predictable for seconds at a time. So a walker is
stored as "left node A at tick t, reaches B at tick u", and a building as "finishes at tick v". The engine keeps a queue ordered by tick, then by id, and processes only what falls
due. The renderer interpolates positions. The cost follows how much happens, not how much exists, and Very fast becomes affordable.
Battles, which are dense and brief, step every tick on their own state.

Ten ticks a second; a year is 2,400 ticks.

### Rules held from the first commit

1. No `Math.random`, no clock, `createdAt` passed in; the caller sends elapsed ticks as an action.
2. An illegal action returns the same object. The reason comes from a separate reader, so the screen can say why.
3. Whole numbers only in the state: ticks, nodes, loads, pence. No floats, no trigonometry, so no two browsers can differ.
4. One canonical key order from day one. The House of Niccolò learned this through a desync.
5. Actions carry their side: `processAction(state, action, side)`. Online play then needs no new engine.
6. Derived data (routing tables, territory) is never saved, and must rebuild identically. The harness drops every cache at random points and requires the same game.
7. The authored map is rebuilt from content, not saved, with a checksum, as Continental maps are.

### Budgets (gates, not hopes)

| Measure | Budget | Basis |
|---|---|---|
| Save at the end of chapter 8 | 250 KB packed | Portal limit 512 KB. Raw estimate about 300 KB for the player and three neighbours together: 1,500 workers at 40 bytes, 3,000 loads at 20, 1,000 buildings at 120, 800 flags and segments at 30, 40 KB of history. Fireline's tables saved about 45 per cent |
| Step at full size | p99 under 8 ms for a tick, in Node | Leaves a 60 frame screen intact at x4 |
| Network change | under 20 ms to rebuild routing at 1,000 flags | Laying a road must feel instant |
| Draw | 60 frames desktop, 30 on a mid-range phone | Terrain in chunks near the camera, as Fireline |
| First load | under 400 KB of script, compressed | Art is drawn by code |

### Saves

Orders save at once through the shared queue; the clock saves every 15 seconds of play, and always at a chapter's
end. Rows live in `games` with `game = 'dalegarth'`. No schema change is needed.

### Portal wiring

The Mahjong package is the pattern: it touches `shared/games.ts`, `PortalNav.tsx`, `api/play/[kind].ts`, `build-portal.sh`,
`check.sh`, `sync-shared.mjs`, `vercel.json`, the landing page and `portal.js`, `Login.tsx`, `api-test.ts`, the tours, loading and UI checks, and root
`package.json`. The lobby is gated on a signed-in account with no guest path (invariant 1), and its row is added to the table in
`CLAUDE.md`. The game was `optIn` while it was built, so no account saw it until an admin turned it on (D10 took it off). The public page and emails gain it only at release.

### Tests

- `npm run drive:dalegarth`, in `npm run check`, with a quick tier under two minutes. Conservation of every good
  at every Michaelmas; no load ever lost on a road change; no worker in two places; refusal and legal case for every action
  on frozen states; whole scripted games; byte-identical replay; a save round trip mid-carry; a source scan for clocks, dice and floats.
- A deadlock hunt: 200 seeds of scripted dales must never reach a state where nothing can move and nothing says why.
- `npm run ladder:dalegarth`, not in check: 150 seeds or more per plan and difficulty, four scripted plans (sheep, plough, iron, raider).
- Tours, `check:ui` and `check:loading` as every game.

Balance targets: chapter 1 survived by 95 per cent of guided plans on Gentle; difficulty in order at 150 seeds; Rivals
within the figures of its contract (D11); the pestilence recoverable within eight played years in 90 per cent of runs.

## 14. Build order

Each phase ends with its tests green, `npm run check` passed, and an entry in the build log. D3 is a decision point: if roads and carriers are not enjoyable alone, the
rest does not save them, and the build stops there.

| Phase | Scope | Done when |
|---|---|---|
| D0 Shell | Package, sign-in gate, lobby, saves, wiring, opt-in | An empty dale saves and loads through the live endpoint; `test:api` green |
| D1 Ground | Lattice, chunked renderer, generator, slope and site rules, camera on desktop and phone | 200 seeds valid; frame budget met on a phone |
| D2 Roads | Flags, segments, carriers, routing, event queue, stores | Conservation over 200 seeds; network edits in full flow lose nothing; step budget met |
| D3 The hamlet (decision) | Timber, stone, oats, mill, bread, peat, households, seasons, idle reasons, bottleneck view | Chapter 1 playable from start to the pestilence. The owner plays it and decides |
| D4 The account | Tenures, contentment, silver, trade, Michaelmas account | Every account balances to the penny on 200 seeds; constraint named matches the harness's own finding in 90 per cent |
| D5 Growth | All goods and buildings, tiers, upgrades in place, ponies, bridges, port | A scripted dale reaches Honour; peak save and step budgets met |
| D6 Neighbours | Three on-map houses on the same rules, favour, purchase, lease, marriage, law | Neighbours thrive unaided on 150 seeds; each way of gaining land used in play |
| D7 Raids and feuds | Levy, arms, watch, peles, raids, sieges | A levy's harvest cost matches its forecast; ladder run |
| D8 Generations | Chapters 1 to 7, the years between, family, lords, allegiance | Scripted player finishes all seven at each difficulty |
| D9 Battle and Bosworth | Field battle screen, the march, the field, six endings | Every ending reached; handed-over result within 5 points of a competent played one |
| D10 Release | Balance, tours, sound, both colour modes, phone, landing card, public page, emails | Every check green; owner turns off opt-in |
| D11 Rivals and Piel | Rivals alone and online, the 1487 coda. A Lancashire campaign for the great Stanleys is left out, to be scoped by itself | Built |

The first version worth showing to anyone is D3. The first complete small game is D5 (Plain and peaceful free play). D9 completes the brief.

### Cut first, if something must go

In order: gunners, boats on tarns, traits, the deer park, lawsuits, the third on-map neighbour. Never cut: idle reasons, the account, Plain.

## 15. Look, sound and screen

**The look changed again on 2026-12-26, to a medieval Fireline, by the owner's choice** (`prototypes/bird-ideas/6-medieval-fireline.webp`). It replaces the
flat look described next and the screen described at the end of this section; the flat look's outlines, bright colours and side panel are gone.

- Seen from high above and a little to the south, as Fireline is. Buildings, trees and people stand up and throw one another's shadows by one sun (`src/game/kit.ts`). No outlines.
- Real ground: grass, bracken, crag, bog, curving river. One wind moves smoke, corn, trees, flags and cloud shadow. Each season has its own light and weather, and turns over about five seconds.
- People walk by distance along the path as it really runs, and do the work of their trade only while there is work in hand. Motion off stills all of it.
- Flags are blue for you, and each neighbour has a colour, the same on the small map and in the Land view: you are blue there now, not yellow. A full flag of yours turns yellow.
- The screen is Fireline's: a rail of trades at the left, a console at the right (silver, hands, small map, what is building, what is held up), messages at the lower left, and supply chains along
  the bottom, green, amber or red. Every figure is read from the state. Oak and brass in dark mode, oak and parchment in light.

**The look changed on 2026-12-25, by the owner's word: "too shaded", with harder lines wanted, closer to the old settlement games.** This replaces
"painted realism" wherever it is described below; plans, buildings, seasons and screens are as they were. All of it is still original and drawn by code.

- Flat colour in three tones, lit, plain and shaded, and nothing between. No washes, stains, grain, haze or cloud shadow. One solid cast shadow.
- A dark line round everything that stands, and inside it at every corner. Thatch, slate, stone and board are a few bold strokes each.
- Ground in flat patches with hard edges, light in steps, and tufts for texture. Blue water with a sand bank. Bright greens, golden thatch, blue slate.
- Flags are blue on white poles, and yellow when full. Carriers wear near white, with hoods in five strong colours, and stand a fifth larger than the scale of the houses. They are to be the brightest things on the map.
- What is chosen is outlined in yellow along its own shape.

Visual study (2026-12-25): `prototypes/dalegarth/` (open `index.html`; nothing there is deployed). It draws one valley at
1345, 1388, 1437 and 1485 in four seasons, with carriers, a road load view, a building ground view, the building sheet, a
battlefield and the Michaelmas account. `art.js` is written to move into `src/game/` at D1. What it settled:

- Second round (same day), after the owner asked for more realism. The first look, flat wash with a strong ink outline, is replaced by
  weathered materials: stones, slates and thatch laid one by one, eaves shade, rain stains and lichen; a pen edge only just visible.
  The fells are separate rounded hills with cast shadow, crag, bracken and walls climbing them. Colours are muted, so yellow still stands out.
  People have real proportions, and the same figures stand in the battle line. The page now shows the whole set: 30 of the 45 or so
  buildings at each date, 20 goods and 12 figures.
- Third round (same day): the seat of the house, the church and the carriers. The hall is turned to the light and ringed by a wall with a real
  gate: a fenced timber hall in 1345, a tower and hall in 1388, a stone house with a porch in 1437, and by 1485 a towered gatehouse and a
  limewashed solar wing. The church goes from chapel, to nave and chancel, to tower, to aisle and clerestory. That is a player's reward for
  growth, not a record of St Catherine's, which was and is a small plain church.
- Carriers are the one exception to realism. They wear undyed linen, carry loads a third larger than life, have a thin pale edge and
  hold their size as the view pulls back. A carrier with no work loses the edge and fades into the scene. A full flag turns yellow
  and shows its eight loads (the limit in §7). In the road load view the buildings and trees fade.
- Fabric tells the date: wattle and thatch, then timber and rubble, then limewash and slate. A building keeps its site and gains parts.
- Panels are slate with lime lettering, in both colour modes. The account alone is paper. Gorse yellow means chosen, or needs you.
- Lettering: IM Fell English for names and the reeve, Alegreya Sans for figures and orders. Both are open licence and must be
  served from the portal, whose security policy allows no outside fonts.
- A phone gives the map the middle of the screen, with the chosen building in a strip below it.
- One screen of valley holds about 60 households at a readable size. The 240 of §7 therefore spread over about four, as the chapters' dales do.


- Painted realism with a fine pen edge: weathered stone, slate, thatch and turf under one light from the left. Green valley floor, bracken and heather above, slate grey, a low northern light. Drawn by code, all original.
- Seasons change the palette: snow line, hay meadows, brown bracken. Dark mode is chrome only; the dale keeps its daylight.
- Built by eye: smoke from a lit bakehouse, a turning wheel only when the mill works, a carrier sitting down when idle. State is read off the ground before any panel.
- Sound: beck, wind, sheep, axe, bell. Off by the shared rules until switched on.
- Desktop: map full screen, a slim bar (date, silver, food in seasons, hands free), one side panel at a time.
- Phone, 375 wide: tap a flag, tap another, confirm the road; build from a bottom sheet; every target 40 px or more.
- Views: normal, building ground, road load, borders, contentment.

## 16. What is true, disputed and invented

The game carries these labels in its own notes, so nobody learns a wrong fact from it.

Supported by the sources found:
- The Eskdale Stanleys, Austhwaite, the Ponsonby purchase of 1388, the stags' heads on their arms.
- Furness Abbey's vaccary at Brotherilkeld by 1292; medieval bloomeries in Eskdale, one dated to about 1275; corn and fulling mills at Muncaster by 1455; Ravenglass market charter of 1208.
- Plague in the two counties from 1348 with later outbreaks in 1361-2 and 1369; Scottish damage in 1388.
- The landing in Furness of 4 June 1487, Broughton's forfeiture that November and the grant to Lord Stanley, by then Earl of Derby, in February 1489.

Disputed or uncertain:
- Whether 1345 is the marriage or a deed; the exact descent. The marriage to Anne Hudleston was in 1459 or 1460: the pedigrees' 1437 misreads the 38th year of Henry VI. Chapter 5 was moved to 1452-60 to end on it.
- Henry VI at Muncaster: told of 1461 and of 1464, and partly a later legend. Chapter 6 presents it as a rumour, dated to 1464.
- The Stanley siege of Hornby and its great gun: 1470 or 1471. Used only as talk between houses.
- Stanley numbers, positions and timing at Bosworth.

Invented:
- The Eskdale house at Bosworth, its men in France, its part in the 1482 war and its lawsuit with the abbey.
- Characters, speech and traits of heads of the family.
- A hamlet growing to 1,200 people. No Eskdale township did that.

The history pass is done (28 December 2026) and is in `bird-and-bastard-history.md`: chapter text is held to it, and it outranks sections 2, 5 and 11 above where they differ. What it changed: the succession; chapter 5's dates; Austhwaite was held of the lords of Millom, so wardship is Hudleston's; Boot and
St Catherine's were not Stanley land; the Scots' raid nearest home was on Cockermouth, about 1387; and Gloucester was little seen in Cumberland before 1480. What has no source and is the game's own: Ponsonby's price, deaths in Eskdale, a raid on it in 1388, Stanley men in France or in 1482, and a lawsuit with Furness Abbey.

Sources read, 25 December 2026:
- Lysons, Magna Britannia, vol. 4: https://www.british-history.ac.uk/magna-britannia/vol4/lxix-xcviii
- Eskdale Mill, Dalegarth Hall and its family: https://www.eskdalemill.co.uk/dalegarth-hall-open-day/
- Lake District National Park, Eskdale: https://lakedistrict.gov.uk/wp-content/uploads/2026/01/5.-Eskdale.pdf
- Stanley pedigree: https://www.isle-of-man.com/manxnotebook/fulltext/hs173x/p2s01.htm

Search summaries only, not yet read in full:
- VCH Lancashire, Broughton: https://www.british-history.ac.uk/vch/lancs/vol8/pp400-406
- VCH Lancashire, Furness: https://www.british-history.ac.uk/vch/lancs/vol8/pp285-304
- Henry VI at Muncaster: https://www.lakesguides.co.uk/html/lgaz/lk08274.htm
- Harrington feud: https://en.wikipedia.org/wiki/James_Harrington_(Yorkist_knight)
- Bosworth: https://richardiii.net/richard-iii-his-world/the-war-of-the-roses/the-battles/the-battle-of-bosworth/ and https://www.historyofwar.org/articles/battles_bosworth.html
- Plague: https://www.british-history.ac.uk/n-westmorland-records/vol8/pp378-380
- Plague and the 1388 raids: https://grisenthwaite.one-name.net/up/History%20of%20Castle%20Sowerby.htm
- Hudleston of Millom: https://www.geni.com/people/John-Hudleston-9th-Lord-of-Millom/6000000002208677450

## 17. Decisions for the owner

Each has a default. Work proceeds on the default unless overruled.

| # | Decision | Default | Why it matters |
|---|---|---|---|
| 1 | Which Stanleys | The Eskdale house, cousins to the great Stanleys | Changes the map, the story and the start date |
| 2 | Name | Decided: Rise of The Bird and The Bastard. Address `/bird-and-bastard/`, save key `bird_bastard` | The wording can still change; the address and key cannot |
| 3 | Does Richard fall? | Always, unless Open history is on | Decides what the last battle is about |
| 4 | Three stags' heads in the game | Not shown, following the suite's no crest rule | They are the family's historic arms; showing them reverses a recorded choice |
| 5 | Audience | Opt-in until D10, then public | Sets when the landing page and emails change |
| 6 | Online | After release, engine ready | Bringing it forward puts it ahead of story and Bosworth |

## 18. Risks

| Risk | Signal | Answer |
|---|---|---|
| Roads are a chore | The owner is bored at D3 | Stop or redesign there, before any further system |
| Silent deadlock | A stalled dale with no reason shown | Idle reasons and the deadlock hunt from D2 |
| Too many systems at once | New players leave in chapter 2 | One system a chapter; Plain exists |
| The leap from dale to battlefield jars | Bosworth feels like another game | Companies carry township names and the last account counts them home; smaller battles come in chapters 6 and 7 |
| Neighbours cannot run an economy | They starve in the ladder | Same planner as the scripted player, built from D3 |
| Scope | A phase runs past twice its planned content | The cut list in §14, in order |

---

## Build log

### 2026-12-25: D0 to D3, the hamlet

Package `packages/bird-and-bastard`. Everything below is on the live saves endpoint, behind sign-in (and, until D10, the opt-in switch).

**D0 Shell.** Lobby with the sign-in gate, two presets (The Heiress, 1345 and Plain), saves in the shared table, the
portal wiring, card and checks. `test:api` covers the setup being cleaned, the 403 before the switch, the list and the ownership rules.

**D1 Ground.** The triangular lattice, a maker for three sizes (64 by 48, 96 by 60, 128 by 72), slope and site rules with a reason
for every refusal. 265 seeds are playable. The picture is painted in 256 pixel squares by up to three workers. The Story map is
the maker's dale for the seed `austhwaite`, not yet the authored Western Lakes of §6: that belongs with the chapters that need it (D8).

**D2 Roads.** Flags, paths, one carrier to a path, routing, stores.

**D3 The hamlet.** Twelve buildings, eight goods, households, seasons, harvests, the pestilence and its choice, idle reasons, the path
load view, four aims, an ending with the loads accounted for, and a guided start.

Where the build departs from the contract, and why:

- No event queue is stored (§13). Everything with work in hand carries the tick it ends, and each tick looks only for what falls due.
  A stored queue would be one more thing that could disagree with the state. Cost at 28 buildings and 35 paths: four ticks in under 0.2 ms
  (median), under 1 ms at the 99th in a hundred. The question returns at D5, with ten times as much.
- A carrier is kept only while there is something to carry. After 20 seconds without work he goes back to the free hands and another is called
  when a load waits. With one man standing on every path, fifteen hands were gone before the mill had a miller.
- Nobody is kept standing. Farms hold their hands at seed-time and harvest only, and take them then from the woods, the saw and the
  quarry; a mill without oats calls no miller; peat is cut in spring and summer.
- Meal can be eaten as pottage: it keeps a household for two thirds as long as bread. Without it one late bakehouse emptied the dale.
- Households fetch their own food and fuel from the stores. Only goods for work travel by carrier.
- Trees within reach run out. A coppicer is not optional in a long game.

Measured by one scripted player over 150 dales at each difficulty (`npm run ladder:bird -- 150`):

| Difficulty | Reached the goal | Held with fewer | Lost |
|---|---|---|---|
| Gentle | 143 | 3 | 4 |
| Fair | 111 | 34 | 5 |
| Hard | 24 | 112 | 14 |

Gentle meets the target of 95 in 100 surviving (§13). A dale left alone is lost at every difficulty. Setting flags at every
second step did no better than leaving paths whole (143 against 145 on Gentle, which is within the noise): the shorter walk is
paid for in hands. That is the trade the design wanted, and the player has to judge it.

The 200 dale hunt for silent stops (`-- --deep`) changed two rules before it passed. A long path with loads waiting now says that it
is too long for one carrier, where it had said "busy". And a load now calls a carrier to every path ahead of it as it sets out; called one
at a time, seven carriers on a new path had taken a minute to pass on the first load. The mill and the oven are manned before carriers
when they have something to work on, or the extra carriers starve the dale.

**Not done, and known:** the frame budget has not been measured on a real phone; the first view takes a few seconds to paint on a machine
without graphics hardware; there is no sound; the 200 dale hunt takes about four minutes, so it is not in
`npm run check`; meal and oats share a sack, told
apart by a band.

**The question for D3** (§14): play the first chapter. Is finding and clearing a blockage satisfying in itself? If not, stop here.

### 2026-12-25: D4, the account

The owner played on from D3. All of this sits behind one rule, `manor`: always on in Story, off in Plain unless the lobby's
switch puts it on. Saves from before it (schema 1) open and carry on without a manor, and gain the stock side of the account.

- **Tenures.** Cottar, husbandman and customary tenant, set at each cottage and standing for a year. Each trades hands against rent:
  a tenant keeps one hand for his own strip, and pays in oats or in silver. Household men wait for the levy (D7).
- **Contentment.** 0 to 100 for each household, drifting each quarter toward the sum of reasons shown on its cottage. Sullen households leave, and
  a dale with a bad name draws nobody. Riot and refused levies wait for D7.
- **Silver.** Wages at each quarter day, rents and tax at Michaelmas, entry fines, tools for a new building.
- **Trade.** Packmen in spring, summer and autumn while the road is open, dealing at the hall by standing orders: sell over so many, buy up to
  so many. Corn follows the harvest.
- **The account.** Opens by itself at Michaelmas and stops the clock. Charge and discharge, the stock, what held the dale back with its cost, the change
  since last year, and a question that never instructs.

How the constraint is found: every 50 ticks the reeve looks at each workplace whose goods the dale is short of. If it stands idle for a reason,
the work lost is put to that reason, followed back to where it began. A bakehouse without meal because the mill has no miller is a want of hands.

Acceptance (200 dales over three difficulties and four policies): 1,154 accounts, every one balancing to the penny and to the load, each opening where the
last closed. The harness makes its own finding from the sentences on screen, and it named the same cause as the reeve in 895 of 950, 94 in 100
against a target of 90. The first run gave 91, and the gap was two wrong sentences: "every hand is busy" while a man was walking there, and
"on the way" for a load stuck on a path that could not keep up. Both are corrected.

| 150 dales | Reached the goal | Held or faded | Lost | Silver at the end | Mean contentment |
|---|---|---|---|---|---|
| Gentle, all cottars | 144 | 4 | 2 | 7s 6d | 41 |
| Gentle, larger households made customary tenants | 147 | 1 | 2 | £2 19s 2d | 52 |
| Fair, all cottars | 99 | 41 | 10 | 2s 7d | 38 |
| Hard, all cottars | 5 | 123 | 22 | 1s 10d | 33 |

Paying no wages lost 5 dales in 40 on Gentle and left the rest half empty (measured before the last change of sentences). Hard is harder than it was at D3, when it
lost 9 in 100 and reached the goal 16 times in 100. A person who uses tenures should do better than this plan does; if not, Hard comes down.

Departures from the contract: silver goes straight to the strongbox and is not carried (§7), until the port at D5; nothing is ever lost from the stock, so the
account has no Lost column until fire and raids can cause one; repairs wait for decay.

### 2026-12-25: D5, growth

All of it sits behind one rule, `growth`. The first chapter and Plain play as they did; a dale gains growth when its first chapter is carried on, or from the
start in the new preset, The Long Dale (wide ground, silver, weather, no pestilence, no end), or by the lobby's switch.

- **Tiers.** The five of §8, with what the next one asks for shown on the dale's panel and in order. Nothing slips back.
- **Buildings.** 18 more, 30 in all with the hall: chapel, hay meadow, sheepfold, vaccary, malthouse, brewhouse, weaver, fulling mill, tannery, crag quarry, iron pit,
  charcoal pitstead, bloomery, smithy, pony stable, bridge, market, quay. The build list is grouped by purpose and names what the next tier opens.
- **Goods.** 17 more, 25 in all. The bar shows only those the dale has met. Farms sow oats or barley; the smith makes tools or arms.
- **Raising.** Four levels on the same spot, a tier apart: stone, then slate, then iron. A cottage holds a household for each level, a workshop does a quarter more, a
  chapel becomes a church. The picture changes with it.
- **Roads.** Stoned tracks from Township, paid for in stone. Ponies carry a second load, go where the need is, and must be wintered on hay. A bridge is walked dry.
- **Trade.** A market doubles what the packmen carry; a quay adds 16 loads each way and a quarter to the price. From then on they deal from every store.

What the scripted dales found. None of these showed in six years of a hamlet; all of them show in sixty of a town.

| Fault | What it did | Now |
|---|---|---|
| Every carrier on a load's whole route was called as it set out | 17 hands in 20 stood waiting on paths, and nobody felled a tree | Three paths ahead |
| "Lead a second path round" was advice that did nothing | Loads took the one shortest way however long its queue | A load set down joins the shorter queue among roads that bring it nearer |
| Fuel, builders and masons came last for hands | A dale short of hands could never raise the cottage that would mend it | They go before the carriers |
| Flags could fill in a ring, each waiting on the next | One dale stood still for fifty years; one of the four reference games of the first chapter held a carrier for two seasons | A carrier turned away long enough sets his load down. Loads only move nearer, so any ring clears |
| Slate and iron needed crag, and 6 to 8 dales in 10 have none | No honour was possible there | Steep fellside serves, and every dale has it |

The fourth applies to the first chapter too, after two seasons' wait, so one reference game was recorded anew. The chapter's balance over 150 dales is as it was:
goal reached 143 (Gentle), 147 (Gentle, tenants), 99 (Fair) and 5 (Hard), against 144, 147, 99 and 5.

Acceptance. A second scripted player (`scripts/grow.ts`) keeps each trade in proportion, stores where the queue forms and raises before it spreads. Of eight dales it took two to
honour, both in year 57, and four more to market town within fifty years; one stayed a village and one starved in year 6, on twelve cottages and one farm. Measured at honour:

| Budget (§13) | Allowed | At honour (200 households, 180 to 195 buildings, 440 paths) |
|---|---|---|
| Save, packed | 250 KB | 120 to 129 KB (about 250 as it stands) |
| A tick, p99 | 8 ms | 3.7 to 5.4 ms |
| After a change to the paths | 20 ms | 6 ms, worst 9 |
| Script, compressed | 400 KB | 139 KB |

Frames on a phone at this size are not measured: the test machine draws without a graphics card.

Departures from the contract: an honour's three manors and standing of 70 wait for land and neighbours (D6), and a village's pele for raids (D7). 30 buildings, not about 45: the rest belong to war,
law and the great house. No causeway beside the track, no loss of silver on the road to the sea. Raising follows the tier, not the date.

Known weaknesses, for D6: silver has too little to buy late on (an honour held over £500), and oats paid in kind pile up. Land for sale is the planned answer to the first.

### 2026-12-25: D6, neighbours and land

A new preset, Four Houses: yours, Pennington, Hudleston and Furness Abbey along one valley of 256 by 80 nodes. All of it sits behind one rule, `neighbours`.
Every earlier ground is unchanged and every earlier save opens.

- **Neighbours.** Each is a whole dale of its own, run by the same clock and rules and by the planner that plays the scripted dales (`plan.ts`), with a person's orders
  and refusals. They begin with a full store and are given nothing after. Their halls, carriers and fields are on the map, and can be tapped and asked after.
- **Manors.** The ground is cut into 36, worked out from the seed. Each house begins with three. The rest are waste on the fell and freehold on the floor. A house builds only on
  its own land, and a manor passes whole, with its buildings, households, paths and every load on them.
- **Gaining land.** Wall in waste (12 stone, a fee, a year). Buy a freehold when it comes up at Michaelmas, or a house's outlying manor if it thinks well enough of you. Lease for twelve years.
  Marry, once in fifteen years, for a dowry. Go to law: four quarter days, the odds shown, a serjeant-at-law for a price.
- **Losing it.** Rent you cannot pay, a lease not renewed, or a suit brought by a house that thinks ill of you.
- **Favour and standing.** Favour is 0 to 100 for each house, with its last eight deeds and what each was worth. Standing is the same with Percy, the overlord, and tells in court.
  Gifts buy both, up to ten a year. Food sent to a hungry house counts double.
- **Honour** now asks for three manors gained and a standing of 70, where there are neighbours.

Acceptance, 150 valleys of twelve years with nobody helped: 443 of 447 neighbours alive, none smaller than it began, 24 households each on average from six.
Every way to land was used by the scripted house: walled, bought and leased within twelve years, married and won at law within thirty-six.

| Budget (§13) | Allowed | Four houses at 36 years, about 300 to 420 households in all |
|---|---|---|
| Save, packed | 250 KB | 121 to 146 KB, by a second packing format; 580 KB in the first |
| A tick, p99 | 8 ms | 3.6 and 5.9 ms alone; 6.8 to 9.1 with four runs sharing the machine. The worst single tick, when a neighbour plans, 16 to 26 |

What the first runs found:

- One neighbour in eight starved by year six, each beside a store full of oats: the mill was begun last. The planner now begins with the stones and the oven, and adds no homes before both stand.
- Path distances were remembered for one house at a time, so four houses wiped each other's memory every tick. One memory each took the slowest ticks from 17 ms to under 7, and an honour's path change from 6 ms to 2.
- Harder settings were to make neighbours plan better. Measured over 40 valleys each, they came out smaller, because they shared your lean start. They now begin alike, and difficulty is how much less you begin with:
  at year twelve you have 27, 24 or 19 households on Gentle, Fair and Hard, against their 24.

Departures from the contract: improving the intake is walling in a manor of waste, not a strip at a time. Holding land by a pele and taking it by feud wait for D7. Percy is a figure and not yet a lord with dues and
summons (D8). A marriage binds two houses to keep out of court, and carries no other duty until there are levies to call on. Neighbours do not deal, marry or go to law among themselves.

Known weaknesses: the scripted house rarely builds far from its hall, so for it land is more a rank than a need. Whether a person feels the want of it is for the owner to say. A neighbour with
over £100 has little to spend it on, as an honour had before land was for sale.

### 2026-12-26: the medieval Fireline picture

The picture, the animation and the screens were rebuilt; no rule and no save changed. New in `src/game/`: `kit.ts` (projection, sun, walls, roofs), `buildings/` (30 kinds by level, building sites, live parts),
`people.ts`, `flora.ts`, `water.ts`, `fx.ts` (wind, smoke, weather, light), `ways.ts` (where a path really runs), `laid.ts` (paths, scrub and shadows, kept in squares), `sprites.ts` (pictures kept once drawn).
`art.js` is gone. A step of a path is now 64 by 55 pixels, not 34 by 20.

| Measured without a graphics card, 1440 by 860, paused | Before | Now |
|---|---|---|
| Small dale, a frame | 4.9 ms | 7.5 ms |
| Four houses, 110 households in yours | 51 ms | 10.6 ms |
| Script in the lobby, gzip | 157 KB | 110 KB, and 157 KB more when a dale opens |

Known weaknesses: at Faster people cover ground at more than 200 pixels a second, more than legs can, so their legs blur. Zooming can cost a single frame of about a tenth of a second without a graphics card.
People on a bridge are drawn over its near rail. Garden trees cannot be felled, and could be taken for timber. No real phone has been tried.

### 2026-12-26: finer detail

Twenty-four different homesteads with yards of their own (`buildings/homes.ts`), a working hall yard (`hall.ts`), gear for each trade (`trades.ts`), meadow plants by season, ruts and puddles, poppies and a scarecrow in the corn,
bed stones in the shallows, faces and hands close to, and village life as scenery (`life.ts`): spinning, washing, children, mass, packmen on the days they trade. The scenery follows the state, never counts as hands and cannot be chosen.
Nobody shows at an empty cottage. The hall's windows are dark by day and lit in winter.

Three people each stayed inside the speed limit and together went 17 per cent over it, so the sum was measured and brought back: 9.4 ms a frame against 8.4 in the small dale, 11.1 against 11.7 in the big one, without a graphics card. Paths are
painted bare first, everywhere in view, and their detail after: the other order once left flags with no path to them for five seconds.

### 2026-12-27: D7, raids and feuds

Levies, pele towers, beacons, butts, raids, chases, feuds, sieges, riders over the Solway, and neighbours who do all of it. On in Four Houses with a switch in the lobby; off everywhere else and in every older save, where nothing changes (`GOLDEN` unmoved).
The rules are in `src/sim/war*.ts` behind `war.ts`; the screens in `War.tsx`, `Feuds.tsx` and `warwords.tsx`; the picture in `arms.ts`, `host.ts`, `camp.ts` and `buildings/war.ts`, `ruin.ts`. Schema 5. War adds about 2 KB to a packed save.

150 seeds a difficulty, 18 years. Households in all, for a house that takes no care, one that prepares, and one that raids:

| | Careless | Prepared | Raider | The same at peace |
|---|---|---|---|---|
| Gentle | 4,636 | 4,837 | 4,691 | 5,407 |
| Fair | 4,321 | 4,715 | 4,496 | 5,432 |
| Hard | 3,535 | 3,946 | 3,806 | 4,438 |

| Accepted when | Found |
|---|---|
| A levy's harvest cost within a tenth or two loads of its forecast, 95 in 100 | 97.1 |
| Neighbours alive over 150 valleys, 95 in 100 | 99.1 |
| Their households against peace, nine tenths | 96.4 per cent |
| A thousand raids, no band left standing | 1,109, none |

- In the first version the careless house ended a tenth larger than the prepared one: defence cost more than raids did, and the best play was to ignore the phase. Raids now bite where nobody stirs, and preparing costs less.
- Raids come to a township about once in 4.4, 3.2 and 2.2 years.

Known weaknesses, but for those mended below: a melee with many horse still overlaps. The dead are kept by the picture only, and are gone after a reload.

### 2026-12-27: raids and feuds, the known faults mended

- **The prepared house's 13 lost dales on Gentle** (and the careless one's 9, and the 7 at peace) all starved; no raid killed one. Six of the 13 starve careless too, two of those at peace as well. Seven died only when prepared: stone, boards and arms were bought in the packmen's
  eight loads while there was no bread, a tower or a beacon was begun on an empty store, barley was sown, and meal lay at full flags behind timber. The fault was the planner's and the scripted player's: `inWant` mends it. Of 150 it now loses none.
- **A raid's odds**, on 1,517 raids of seeds nothing was set by: told 7, 22, 57, 82 and 93 in a hundred, came to 9, 18, 55, 78 and 91.
- **A beacon** over a strong house turns raiders back before they come down, and halves the fights. **Shut up** has its own reason, and the first tower no longer sets it. **Raiding** no longer leaves a house richer than building on any difficulty.

150 seeds a difficulty, 18 years. Households in all, with wealth in thousands of pence:

| | Careless | Prepared | Prepared, no beacon | Raider | At peace | Prepared, lost |
|---|---|---|---|---|---|---|
| Gentle | 5,236 (700) | 5,668 (706) | 5,598 (700) | 5,251 (698) | 5,928 (701) | 0 |
| Fair | 4,620 (577) | 5,008 (644) | 5,028 (641) | 4,715 (616) | 5,549 (657) | 2 |
| Hard | 3,922 (410) | 4,336 (455) | 4,284 (444) | 4,242 (439) | 4,849 (476) | 2 |

The same riders against the same dale with a tower, Fair, 155 raids (`war-ladder.ts answers`; the last row is 78 raids on such dales with an empty armoury):

| | Stand | Stand, no beacon | Shut up | Do nothing |
|---|---|---|---|---|
| Poorer by, in pence | 45 | 51 | 120 | 353 |
| Loads taken | 0.15 | 0.25 | 0 | 20 |
| Dead, in 100 raids | 1 | 7 | 0 | 149 |
| Fights, in 100 raids | 9 | 65 | 0 | 0 |
| Poorer by, no arms | 268 | 273 | 154 | 330 |

Harvest forecast close in 97.3 of 100; neighbours alive 450 of 450 over 150 valleys; 5,000 raids and more, and no band left standing.

Still weak: a neighbour at peace is planned for without `inWant` and may starve as it did, for peaceful valleys were to play unchanged. A hamlet of six to eight that has spent its silver before its first ovens pay can still starve on Fair and Hard. A beacon saves lives and blows, and hardly shows in households.

### 2026-12-27: pause as Fireline has it

Pause is a switch of its own beside the three paces (P, or Space), and keeps the pace chosen. A banner says so, with Resume, the reeve's account and Save and leave, and the map stays live under it: building, paths and orders all work while time stands still.
Pausing keeps the dale, and leaving the tab pauses it. The banner stands aside for placing, for the guided start and, on a phone, for any open panel.

### 2026-12-27: one decision, the first levy, sound, the year's review, and smoothness

- **One decision** (`src/sim/advice.ts`, `components/Advice.tsx`). "What is held up" is one card at the head of the console: the single thing most worth doing, why, and a button that does it or takes the place up with the best plot ringed. It is pure and only
  offers what the rules would take: no refusal in about 4,700 trials. Households over 60 seeds, for somebody who only follows it, beside the older scripted player: Gentle 10.7 and 8.6, Fair 10.1 and 7.7, Hard 7.7 and 4.8, Long Dale 18.5 and 10.8. Left alone, every one of those dales comes to nothing.
- **The first levy** (`components/WarTour.tsx`), a guided run on the live dale that holds the clock while it teaches, offered once, in quiet, before anybody comes, and again from the Guard panel. Driven by `scripts/tours/bird-levy.cjs`.
- **Sound** (`src/game/sound.ts`, `voices.ts`, `hearing.ts`), all made by the browser and no files: work heard from where it is done, weather, the bell, the horn. Off until asked for, kept under `bird_sound`, and a fault in it can never stop the game. `scripts/look/sound.html` plays each one.
- **The year's review** at Michaelmas (`src/sim/review.ts`, `components/YearReview.tsx`): what changed, what it cost, what to look to next year. Ten years' accounts are kept.
- **Smoothness.** Ground, people and buildings are painted by workers (`src/game/hands.ts`, `picture.ts`), with a painter that dies replaced; sharpness follows the measured time of a frame (`ease.ts`) and comes back when the view is still.
  The biggest dale at twice the pixels with no graphics card: 178 to 117 ms a frame panning, 203 to 104 as the season turns, open and nearly complete in 6.4 s where it took 10.2. `scripts/look/perf.cjs` measures it.
- Two hostile reviews found and mended, among others, a picture that stayed blurred when still, a second peat cutting advised while the first stood empty, and a first summer with nothing to do for a season and a half (now 20 ticks at most).

Still weak: the biggest dale on a sharp screen without a graphics card draws about seven frames a second. It has never been tried on a real phone or in Safari, and nobody has yet judged the sound by ear. The first advice of a session takes about 90 ms. Following the advice alone at Hard
still loses about 2 dales in 150. Seed `si-3` begins with a cottage no path can reach.

### 2026-12-28: D8, seven chapters and the family

The Stanleys, 1345 to 1484: seven chapters and the six gaps between them, on one hand-made Western Lakes of 42 manors. Nineteen questions, twelve traits, three lords beside Percy, indentured men, a chronicle for every gap. The Heiress stays as one short chapter, and every older save plays on as it did (`GOLDEN`, `PEACE` and `GROUND` have not moved).

- **Balance.** The scripted player finished all seven chapters in 60 stories of 60, 20 at each difficulty, and no dale was emptied. Last aims thriving, of 20 (the seventh judged again on its final figures, from the same runs, since the figure does not touch play):

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | In 100 | Aims met |
|---|---|---|---|---|---|---|---|---|---|
| Gentle | 20 | 20 | 13 | 17 | 14 | 16 | 14 | 81 | 87 |
| Fair | 20 | 15 | 15 | 15 | 13 | 9 | 10 | 69 | 85 |
| Hard | 15 | 3 | 5 | 6 | 7 | 3 | 7 | 33 | 76 |

- **The stall in the second chapter.** Half the Fair dales stood still at fourteen households for eight years, and one starved beside 29 loads of oats. The scripted player had let a third of its cottages for silver when every hand was already carrying. With that mended Fair went from 9 to 13 thriving of 20 on the same figures. The advice now tells a dale that has let too many to take one back, and never to open a quarry again while it starves.
- **Policies**, where each does best: Plant for the fourth and fifth chapters, Save narrowly for the second and third, Arm for the seventh. For the sixth there is nothing in it. **Answers**: the five that could be doubted were measured again over 12 stories, and every one of them was the best answer for some dale.
- **A hostile review** found 22 faults; 21 were real, and all are mended with a check each. The worst: building in the gaps that nobody paid for, suits that charged once, a damaged save that opened as something else, and heads who all died between chapters where nobody saw it. Heads now die in play in 1393, 1421 and 1457.
- **History**, against sources: the Hudleston marriage is 1459 or 1460, so the fifth chapter was moved to 1452-60; the settlement is dated 1354 and 1345 is the family's own tradition; Constance was old Thomas's granddaughter. Every opening says what is recorded and what is invented. The sources are in `bird-and-bastard-history.md`.

Departures from the contract: neither a ward nor a cousin can arise in the story before 1484 (in 50 years of free play 10 families in 100 meet a ward and 2 a cousin); questions begin in the second chapter; the plague of 1391 is not played; in the story corn is ground by hand at the hearth, at half its worth, before anybody starves beside it.

Still weak:
- **Speed.** Late in the story a tick's p99 is 18 to 33 ms, against the 8 of the contract. The median is about 2.7 ms: the rest is a pulse of about 20 ms every fifty ticks, when a neighbour takes his decisions. The Lakes cost 25 to 50 per cent more to draw than Four Houses.
- **Haulage.** In a large dale most of the corn lies by the paths and a third of the mills wait for it, about half of all late Lady Days for the scripted player. Nobody goes hungry of it, and the reeve names the path.
- **Silver.** The scripted player ends most late years with nothing in the box: it gives it to the lords. A player will want a reserve, and nothing says so.
- Following the advice alone rarely buys Ponsonby. The advice does not save up for it; the aim says what it costs.
- Hard is thin in the second and sixth chapters. Fair and Hard have been played through by script and not by hand. A real phone and Safari have never been tried.
- The list of saves names the chapter only on a device that has opened the game.

### 2026-12-29: D9, battle and Bosworth

Three fields that can be fought: Millom (February 1466, chapter six), the Solway (May 1482, chapter seven) and Bosworth (22 August 1485). An eighth chapter from Lady Day 1484 to Michaelmas 1485, with a muster, a march of 185 miles in six stages, three letters, a cause declared once, six endings and a last account that sets 1345 beside 1485. A lone start, "Bosworth, 1484", opens on a house ready made (`src/data/eve.json`, its own chunk). Saves are schema 7; every older one opens, and one that ended with the seventh chapter goes on into the eighth.

**Fields won**, of 100, over 150 seeds (Gentle / Fair / Hard):

| Plan | Millom | Solway |
|---|---|---|
| No orders | 35 / 5 / 1 | 0 / 0 / 0 |
| Rush | 9 / 0 / 0 | 37 / 14 / 10 |
| Hold | 89 / 41 / 37 | 1 / 1 / 0 |
| Bows first | 83 / 40 / 25 | 51 / 31 / 18 |
| Flank | 51 / 5 / 2 | 41 / 28 / 20 |
| Keep a reserve | 95 / 77 / 73 | 33 / 21 / 10 |
| A sound player | 97 / 96 / 88 | 91 / 79 / 71 |
| Handed to the captain | 97 / 94 / 88 | 84 / 78 / 69 |

Handing over is within five points of a sound player at Millom and, over 300 seeds nobody had used, at the Solway (86.5 against 90.5, 78.5 against 75.5, 69 against 66). Gentle at the Solway is the border case: seven apart on the table's own seeds, about five over all 450. No field passes twelve minutes.

**Bosworth**, history as it was, 150 seeds. Henry wins every one; what the cause decides is what it costs:

| Cause | Dead | Engaged | Longest quiet, average and worst |
|---|---|---|---|
| Henry, when the king rides | 19% | 96% | 16s, 63s |
| Richard, when the king rides | 21% | 96% | 21s, 63s |
| Richard from the start | 8% | 80% | 61s, 70s |
| Never declared | 12% | 96% | 32s, 188s |
| Handed over | 19% | 100% | 16s, 93s |

With history left open Henry wins 80 in 100 if the house fights for him, 77 if it does nothing, 60 if it turns for Richard at the ride and 45 if it is Richard's from the start.

- **Whole stories.** 60 of 60 finished, 20 a difficulty, none emptied. Last aims thriving: Gentle 82, Fair 67, Hard 34 in 100 (D8: 81, 69, 33). The first five chapters are D8's exactly; the last three were played on from those closes, and before the last changes to the battle and to the bread. All six endings are reached at each difficulty, with history held and open. Eighteen more, played whole on the final rules, lost no house: thriving 79, 77 and 40 in 100, from six stories each.
- **The king's watch on the Stanleys is invented**, and the note says so. Without it a house beside Sir William stood idle for five minutes. It comes within the law, against a proclaimed traitor's friends, costs the same whoever the house is for, and goes when a cause is declared for Richard or for nobody.
- **The muster's cost.** The contract had the harvest suffer. Everybody alive is home before the corn is cut, so it could not, and to move the harvest would move every balance in the game. The page says the true cost: who stops work and for how long, what goes unmade (it can be ten loads out), what the road eats and costs, and that a dead man is a hand fewer for good.
- **A hostile review** found one critical fault, four serious and fourteen smaller. The critical one: signed in, the lone start could open as a dale of 1345, because the page moved on before the house was saved. No harness saw it, since they all save in the browser.

Departures from the contract: the enemy's numbers grow in part with yours; bowmen pass through standing bills; a captain is hurt and never killed; there are 25 to 27 companies at Bosworth, not 24; the lone start asks its own figure (158, 159, 160 households), because it is one house and always opens the same.

Still weak:
- Difficulty at Bosworth hardly shows in who wins, even with history open. It shows in men lost.
- For nobody at Bosworth there can still be three minutes' wait. Going home is the way out.
- Four of 22 stories played again lost 25 to 38 men to hunger on the road.
- On an upright phone with the whole of Bosworth in view the ground runs out into mist above and below.
- Speed: 60 frames a second at a desk with no graphics card. A Pixel 7 slowed four times gives 19 to 27, and 12 close in on a fight as it begins, against the 15 asked for.
- Played by scripts that press the real buttons, and by nobody's hand. A real phone, Safari and a screen reader have never been tried, and nobody has judged the sound by ear.

### 2026-12-30: D10, release

No new system. What the earlier phases left owing was paid, two strangers were set on the game, and the door was opened. Saves are still schema 7.

**The targets**, measured on a quiet machine with no graphics chip. The phone is a Pixel 7 slowed four times.

| What | Before | Asked for | Now |
|---|---|---|---|
| Script to the first screen of play | 617 KB | 400 KB | 399 KB, and the lobby 66 of 75 |
| A tick late in the story, p99 | 18 to 33 ms | 8 ms | 6.0 to 6.5 ms, 12 to 13 at the longest; `GOLDEN`, `PEACE` and `GROUND` did not move |
| Phone, the whole field, 300 ticks in and 1900 | 23 and 13 frames a second | 15 | 28 and 14 |
| Phone, close in on a fight, the same | 8 and 12 | 15 | 34 and 22 |
| Phone, a summer dale: opening, at rest, moving about | 3, 5, 6 | 15 | 5, 10, 12: **missed** |
| Phone, a dale of 110 households, the same | 3, 3, 4 | 15 | 6, 7, 6: **missed** |
| Stories of 60 that lost over 20 men to hunger on the road | 11 | none | none |
| Bosworth with history open, a sound player, 300 seeds | 86, 83, 79 | in order, 6 apart | 90, 83, 76; handed over 91, 78, 76 |
| Hard, second and sixth chapters thriving, of 20 | 8 and 6 | 5 each, Hard the hardest | 19 and 9; Hard asks for 19 households in the second |

**Whole stories**, the scripted player, 20 a difficulty, chapters thriving in order, before the last two rounds on the advice (which the player follows in the first chapter only):

| | Before | Now |
|---|---|---|
| Gentle | 20 18 14 14 15 15 17 18 | 20 20 19 20 18 17 18 16 |
| Fair | 20 15 7 13 8 13 8 7 | 20 20 12 14 15 15 15 13 |
| Hard | 9 8 7 9 9 6 4 9 | 12 19 15 10 11 9 8 14 |

Hard came out above Fair in the third and eighth. Over 40 more seeds it did not: 24 against 15 in the third, 30 against 28 in the eighth, which is even within the noise.

- **The ground is frozen** (`makers.ts`): a save names the maker its ground came from, the first maker is held by its sums, and a second is added beside it and never over it.
- **The advice was the worst thing in the game.** A scripted player that did only what the advice said was not lost, so it had passed for good. A stranger pressed its button twice. It sent Lord Stanley the same £4 again and again; it built where no path could go, and had the building pulled down; it courted Pennington and sued him in the same weeks; it stopped the brewhouse and then waited two years for the ale. All mended, a check for each, and every aim of every chapter now has a way or a true word on what comes first (`aims.ts`). Over the same 30 stories, orders undone within a year for nothing went from 280, 262 and 273 to 6, 18 and 12; chapters thriving, of 80, from 55, 63 and 56 to 69, 65 and 63.
- **A slow phone is drawn for differently** (`spare.ts`): what stands is kept and only what changes is drawn. It goes without sway, cloud shade, weather, moving water and birds. An ordinary machine is not touched.
- **The first ten minutes**: the lobby says which way in is meant for a new player and how long each takes; a dale left in the middle of a question, a march or a battle is named so in the list, on any device.
- **Every way of looking at it**: keyboard alone, names on every control in the browser's own tree, a phone on its side, motion off. Each browser feature that an older Safari or Firefox lacks was taken away in turn (`scripts/look/hardships.cjs`). Sound peaks at -3.8 dBFS and sits near -31 LUFS.
- **The door**: `optIn` off, the card, the public page, an introduction in the emails and Mahjong with it, and the privacy notice. No account's own list of games was touched, and nothing was emailed.
- **Raids and fields**, run again at 150 seeds: a house that prepares ends with 104, 105 and 107 in 100 of a careless one's wealth and loses a sixth to an eighth of the people. Handing a field over is within two points of a sound player everywhere. The Solway on Gentle, which was the border case, is one apart.
- **Two reviews by people who built none of it** came before the end. The second found two blockers and nine serious faults that no harness had seen, said "not ready" twice, and was right twice.

Departures from the contract: the phone misses its frame rate in the dale; the lone start asks 158, 158 and 159 households.

Still weak:
- **The first load has no room.** 399 of 400. The next thing on the first screen must take the place of another.
- A phone's first ten seconds in a big dale are rough: the picture shows in seven and is whole in eleven.
- The advice alone rarely carries the fourth chapter (6 of 30 thriving, before its last round), and can still choose a plot a long way off.
- With 1,900 ticks gone and the whole field in view, the slowed phone gives 14 frames a second.
- A real phone, a real Safari and a real screen reader have still never been tried, and nobody has judged the sound by ear.
- **Older engines are slower.** On the JavaScript engine of 2023 (Node 20) the same late tick takes 11 to 12 ms at p99 against 6, half of it in copying the buildings and roads. Every other way of copying tried was slower on the engines people have now. The harness therefore holds a tick to 8 ms, or, on a slow or busy machine, to 2.7 times that machine's own yardstick (`pace.ts`), where the code before D10 took over five everywhere. Every other timed check in the suite is stretched the same way (`yard.ts`): two had failed on GitHub's machine with nothing wrong in the game.

### 2026-12-30: D11, Piel 1487

The ninth chapter, a wing of the engine by itself (`src/sim/piel*.ts`). Saves are schema 8. A save of schema 7 opens as it was, and a finished story stays finished until the offer on its last account is taken.

**What it is.** Michaelmas 1485 to Christmas 1487, half an hour at Normal (26 minutes by `howlong.ts`, 10 of them with the clock stopped). Broughton in the woods, Lord Lovell with no luggage, two knights with a box of pardons, a call from Lathom. On 5 June 1487 the landing is heard of: so many men, so many hours, and it is said who drives the ponies and corn to the fell and who stands. Two days after, a company is at the ford and asks to buy. Sell, hold, shut the door, or go with them. Then Stoke, told; Broughton in the barn; the king at Durham; the harvest; and parliament in November. Eight endings.

**Balance**, as it stands after two reviews and a recheck (below). The last aim is so much corn at Christmas, arms laid in for a quiet year and again after Lady Day 1487, and no act of parliament. Played on seeds nobody had looked at (`scripts/piel-idle.ts`, prefix `verify`): by the advice card alone, and by somebody who orders arms on the first day, answers what he is asked and does nothing else. The six ways out of Bosworth by five plans in turn, and the lone start.

| | Stories, by the advice | Lone start, by the advice | One order and nothing else |
|---|---|---|---|
| Gentle | 21 of 30 thrive | 10 of 10 | 0 of 40 |
| Fair | 21 of 30 | 8 of 10 | 0 of 40 |
| Hard | 5 of 30 | 4 of 10 | 0 of 40 |

Hard was then eased a little, from 86 loads to every hundred households to 80, and played on 60 more stories nobody had looked at (prefix `fresher`): 21 of 60 by the advice, and 0 of 60 by one order and nothing else. The 5 of 30 was mostly luck: at 86 the set tuned on (`sixty`) would have given a third and more.

The set before it (`stone`) gave 17, 18 and 10 of 24 for stories at a lower asking, and one order throve in 11 lone games of 30 and no story: a house may come by arms from raiders. Five houses are five houses, so one set may be ten in a hundred out either way. The figures are `LASTS`, `KEEPS`, `HUNGRY`, `ALONE`, `ARMS`, `MORE_ARMS`, `AGAIN` and `LAYS` (`pielrules.ts`).

**The ford**, 450 seeds: a sound player wins 94, 83 and 59 in 100, and handing it over 96, 80 and 54. Six minutes at Normal. Whoever walks away from it loses it. The other three fields play as they did, seed for seed.

By the one decision alone the lone house is through the chapter in all of nine tries, and no order was taken back for nothing.

Departures from the contract, and why:
- **It closes at Christmas and not at Michaelmas.** The corn of 1487 is cut after Michaelmas in this game, and parliament met on 9 November. A chapter about whether there is corn, and who is named, cannot end before either.
- **It is not offered where Richard is king.** Nobody would have landed against him. The page says why, and that Piel can be played by itself.
- **It can still be begun from a dale carried on**, until Lady Day 1487, from a box beside it.
- **The company asks before it takes, and pays**: see the corrections in §10.

What went wrong on the way, for whoever is next:
- The scripted player who went with the rebels had nothing in the box in August, two times in three, and was named for being poor. So the king takes corn for a pardon as well.
- `CHAPTERS.length` had meant the end of the story in a dozen places. It is `STORY` now.
- The box with the offer in it stood under the last account as well as beside a dale that goes on, and the keyboard found it there first. Only the tour saw it.
- "Faded" was written in the ink of dark mode on a page that is always light.

**Two reviews by people who had not built it**, and what came of them:
- **A pardon could be offered after the sentence.** A question waits for riders to leave the door, and the act of parliament did not. Every question that can be overtaken now has a last day (`by`, `asked.ts`), in the first eight chapters too, and parliament waits for the answer.
- **The dale could be ignored.** Answering and nothing else throve in three lone starts of four. The harvest aim is gone and arms are part of the last aim. That was not enough: one order for arms on the first day, and the Earl's corn, still throve. So from Lady Day 1487 more arms are asked for than were enough for a quiet year, and the Earl lends only what is short of half a load to a household, or of a whole one to a house that came to the chapter hungry.
- **The harness read the size of a change and not whose it was, or which way.** `scripts/said.ts` reads who, which way and how much out of the words, for every answer of every chapter. No wrong sentence was found in the first eight. Twelve rules broken on purpose are now each caught.
- **One order to fall back beat the captain.** A ford left open for forty seconds is lost.
- **An aim for iron was met by a dale left to itself**, and could not be set above it: the advice smelts no more than the bloomery does of its own accord. Paths laid with stone are asked for instead, which nobody does unless he is told to: 0 idle games of 120, and all 120 played by the advice.
- **The lone start opened on a row of things to stop or start.** Its house is run by the advice for the year and a half before it opens, and in this chapter the advice never stops a work that the arms or the iron want, and sends nothing to the king while there are arms to find the silver for.
- **A hungry house was hungry whatever it did.** The offer says what is in the barn and what will be asked, and the Earl has corn for whoever asks him, twice. Of the six story houses that had faded, the two emptiest end held by every one of four plans, and the other four in 11 games of 12.
- **Words that were untrue of one house in six**: a man attainted in 1485, a man bound for Broughton, a dale begun late. Each has its own now.
- Between the oath and the call from Lathom two true things were put: a priest's evidence of 17 February 1487, and Broughton on the bench for Cumberland from 24 March.

Still weak:
- Two orders for arms, one of them after Lady Day 1487, and nothing else, would still do in most houses at Fair and in the lone start, whose corn holds up by itself.
- The lone start is one house, and its games are much alike.
- The attainted seldom stand well with the king by the end, whatever they do.

### 2026-12-30: D11, Rivals, the rules

Four houses alike and a winner: the engine's side of it, a wing by itself (`src/sim/rivals*.ts`, with `online.ts`, `lockstep.ts` and `onlineMatch.ts`). The screens and the portal have an entry of their own. No schema was raised for it: `Setup.rivals` and `GameState.rivals` are missing from an older save, and `migrateState` puts nought.

**What it is.** The preset `rivals`, of 8, 14 or 20 years, which end at the Michaelmas of the last. Seats are Stanley, Pennington, Hudleston and Broughton. A match is won by the worth of land held at the last Michaelmas, then households, then silver, and then it is shared; or sooner by more than half the valley for a year, or by being the last house left.

- **Any seat, by one swap** (`rivalsswap.ts`). The rules are written for house 0. `sitAt(s, k)` puts house k in its place and names everything anew, and doing it twice gives back the very valley. So no order, refusal or reader had to be taught a seat, and house 0's game is what `processAction` gives. What passes between two houses that are neither of them house 0 lies in `s.rivals`, in lists beside the ones there always were.
- **News goes to whoever it is for** (`sayTo`, `rivalsseat.ts`). `warfare.ts` and `warmind.ts` had said "if this is house 0" in three dozen places. They ask `played(s, side)` now. In every other game that is the same question, and `GOLDEN`, `PEACE`, `GROUND` and `LATE` did not move.
- **Bargains** (`rivalsbargain.ts`). Nothing is set aside when one is offered. Both sides are looked at again when it is taken, and it is carried out whole or not at all. The computer goes by `reckon` and nothing else, which the screen shows line by line. A lease counts as the landlord's land.
- **Lockstep.** Orders are read field by field first (`rivalsclean.ts`), because they come from another person's browser. The harness plays two and four people in copies of their own, one of them from a save point with its keys shuffled, and one match in a program that shares nothing with the rest.

**The ladder**, wins in 100, 14 years, `scripts/rivals-ladder.ts`:

| | Asked for | Gentle | Fair | Hard | Seeds, each |
|---|---|---|---|---|---|
| A sound script | 45 to 65, a third, a fifth | 55 | 31 | 21 | 150 |
| The Next card and nothing else | 35 at Gentle | 77 | 58 | 41 | 150 |
| The same, last of the four | 25 at most | 0 | 8 | 18 | 150 |
| Four computer houses, by seat | 18 to 32 each | 32 20 29 19 | 24 23 30 24 | 24 22 26 28 | 150, Fair 200 |

*Selling.* The sound script that also sells every house its spare goods won 58 at Gentle against 55 without, over the same 240 seeds; 5 more is what is allowed. At Fair and Hard it was measured only under an easier rule for goods than the one that stands: 35 and 19. So were a script that takes land for its goods first (55, 30 and 9) and one that turns goods and land over and asks silver for nothing (30 at Fair and 14 at Hard, 50 seeds each).

*Other lengths*, 30 seeds each, where the noise is about 9 either way: at 8 years the sound script wins 53, 40 and 20, and the card 70, 40 and 13; at 20 years 77, 40 and 23, and 80, 50 and 23. The card's figures at these lengths are from before it walled the richest waste first and stopped keeping silver for bills that fall after the end. At 14 years that took it from 74, 45 and 28 to what the table says.

A tick after 18 years at Hard took 6 ms at p99, with other work on the machine. A save point is about 110 KB by then.

**Departures from the contract, and why:**
- **Each house begins as a township** of 12 households with its mill, oven and chapel. In the valley tried first, one house of the four was a township after eight years and two after twelve, and there is no levy, law suit or marriage worth the name before it.
- **Raids open after two years** and not after six, or a match of eight years would have had two with any war in it.
- **Favour is gone altogether**, between computer houses as well, and gifts, `SETTLE`, `MARRY` and `LEASE` with it. One rule for four seats was simpler to say than two.
- **One suit at a time against a house, and none for two years after.** A house with a neighbour on either hand was at law with both at once.
- **Percy holds the two broad manors at the ends**, and sells one year in eight where a freeholder sells one in four.
- **A computer's house sells no land in the last two years.** Silver wins nothing, and whoever bought at the last could not lose by it.
- **The same land to each, to the penny**, and not to within 5 in 100. The manors are dealt to within 5, and the hall's own manor is then put at the difference. The ground is not touched. About half of all seeds go on to the ground after their own, or a later one, where that can be done.

**What went wrong on the way, for whoever is next:**
- **Whose turn comes just after the packmen decided matches.** The seats looked at their dales in a fixed order, and the one that looked last won 7 in 100. The order goes round with the seasons and the years now. Going round with the seasons alone was not enough, for land always came up in the same one.
- **What evens the seats at one difficulty can tip them at another.** Percy never selling was even at Hard and gave the two in the middle two wins in three at Fair. Count all three.
- **Sixty seeds said the third seat won 35 in 100.** A hundred and fifty said 27.
- **The card lost.** Whoever did what it said and nothing else came last in nine matches of nine, Gentle included, because it asked for a fifty-household village in a game that is won by land. No harness had followed it.
- **A computer's house bought anything at the packmen's price.** Selling it spare goods took the sound script from 29 to 83 in 100 at Hard. It now gives half that price, for three loads a season, of what it is short of.
- **Rents are the strongest lever there is.** Four households in nine paying silver, or half of them, is the difference between the card winning 28 and 46 at Hard (150 seeds and 50). A change to either wants the ladder again.
- **One mended fault moves the whole balance.** When the houses stopped wasting their court fees and the starting lands were made alike, the sound script went from 57 to 78 at Gentle.
- **The deep suite was run last and found six things.** Two of the grounds left a seat no room for a quarry, and are passed over. At the Esk men were jostled out of a crowded bank and set off again, over and over; they now keep their place. One check was wrong about a son born the same Lady Day. One bar was lowered: at Bosworth one game in twenty-four may have your men in it for under 60 in 100 of the time, and none under 50, because one in 120 always did.
- **The match ended a tick late or never.** Alone, with the clock given a tick at a time, the last household could go between two looks, and then nobody had won. It is settled on that very tick.

Still weak:
- Computer houses seldom ride against each other: two or three feuds in a match among the four at Hard. When they rode oftener it was they who won less.
- At Gentle and Fair the two seats in the middle keep a small edge, 61 and 54 in 100 between them.
- At 20 years on Gentle the sound script wins 77, over the band, and at 8 years on Hard the card is last 27 in 100. Both are of 30 seeds.
- The card wins more than the sound script at every difficulty, so the script is no longer the best plan there is, only a fixed one.
- Nobody has played a whole match by hand to see whether the bargains are any fun.

### 2026-12-30: D11, Rivals: the screens and online play

**What it is.** Two to four accounts at one table, a house each, and the computer in the rest. The browsers play in lockstep through the relay: ten ticks a second at Normal, orders stamped three ticks ahead, prints compared every 200 ticks, a save point every 1,200 (half a year). The portal never runs the match. It keeps the record, the save points and the tickets. The screen is the game's own, seen from the seat's house (`houseView`), so a match alone and one between people have the same panels, bargains and last page.

- A save point is kept only when every seat still played has sent the same match, compared by SHA-256.
- Each browser says who won. If all agree, it stands; if not, nobody is credited.
- Silence wins nothing. After a week a result stands only if the last page all had agreed to says the same. Otherwise the table is closed unfinished.
- Leaving loses, whatever was said first. Away five minutes while the others wait, the computer has the house.
- Whoever's house is gone may go, come back and look on. Nobody waits for him.
- A relay begun afresh goes back to the last save point. A browser that cannot sit down where the others are tries five times more, each after twice as long, and then says so.
- Until there is a relay the lobby says that playing with friends is not open yet, and offers no seat.

**Checked by** 211 relay tests, 2,109 server tests, and real browsers against the real server code, a real database and the real relay (`scripts/table-check.ts`: two, end, four, close, last, stuck). First load 358 KB of 400, lobby 67 of 75.

What went wrong on the way, for whoever is next:
- The print folded numbers to 32 bits, so silver with 2^32 more in it had the same one, and the portal took the first match sent under a print.
- One browser's word that it was over stopped everybody, and a winner who had put his page away could be closed out and lose.
- Orders were cleared at a relay restart that the others had already played.
- A week of silence once settled a match on whoever had spoken: a false word half a year in would have won it.
- The dot for a waiting offer had no width, and only a newcomer saw that it was missing.
- The guard on sitting down again never counted past one, and only a browser with a false relay showed it.

Still weak:
- A false word followed by a closed tab makes a dispute, so the true winner is not credited.
- An unfinished table lets a silent loser off.
- A cheat can stop save points being kept by never agreeing.
- The last player at a table is believed.
- After a relay restart, two Fireline or House browsers that heard different last frames can part.
- Not tried on real phones or over a real network.
