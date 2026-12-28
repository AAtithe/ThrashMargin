/**
 * The Western Lakes: one ground, set down by hand, for the seven chapters (dalegarth-design.md §6). Everything here has
 * its own name and lies where it lies in the real country, from Calder and Wasdale Head in the north to Furness in the
 * south. Seven steps go to a kilometre east and west; fewer go north and south, and most of those to Eskdale. A step of
 * height is about thirteen metres.
 *
 * Places are [across, down], in steps. Noise only roughens what is set down. Plain arithmetic, as maps.ts requires, so
 * every browser makes the same ground. Any change moves its sum, and no save made on it will open.
 */
import { around, step, type Grid } from './lattice';
import { checksum, noiseField, slopeAt, type DaleMap, type Ground } from './maps';
import { roll } from './rng';
import { MAP_DIMS, ROCK_LOADS } from './rules';

/** A place on a river: how high the dale's floor lies there, how far it runs level to each side, and how steeply it then climbs. */
type Reach = [x: number, y: number, floor: number, level: number, climb: number];
interface River { name: string; way: readonly Reach[]; /** Steps of deep water each side of the middle, from its widest reach down. */ wide?: number; from?: number }
const RIVERS: readonly River[] = [
  { name: 'Esk', wide: 0.8, from: 13, way: [[141, 24, 24, 2, 3], [139, 33, 17, 4, 3], [138, 42, 9, 3, 3.4], [134, 53, 5, 5, 3], [127, 57, 3, 6, 2.6], [120, 60, 2, 8, 2.4], [112, 57, 1, 9, 2.4], [105, 60, 1, 10, 2.2], [98, 59, 1, 10, 2.2], [93, 64, 1, 9, 2.2], [88, 67, 0, 6, 2.4], [81, 74, 0, 3, 4], [75, 82, 0, 3, 4], [68, 89, 0, 5, 2.8], [60, 92, 0, 9, 2]] },
  { name: 'Mite', way: [[103, 38, 14, 2, 2.6], [98, 44, 7, 3, 2.8], [92, 51, 4, 4, 2.6], [85, 58, 2, 5, 2.2], [77, 62, 1, 2, 4], [68, 67, 0, 2, 4], [58, 74, 0, 5, 2.2], [51, 82, 0, 7, 2], [48, 87, 0, 7, 2]] },
  { name: 'Irt', way: [[87, 40, 4, 4, 2.4], [79, 45, 3, 5, 2.2], [70, 50, 3, 6, 2], [62, 54, 2, 7, 2], [53, 60, 1, 8, 2], [44, 66, 0, 9, 2], [38, 73, 0, 9, 2], [37, 83, 0, 8, 2]] },
  { name: 'Lingmell Beck', way: [[133, 9, 12, 2, 3.2], [125, 13, 6, 4, 3.4], [118, 17, 5, 5, 3.4], [113, 21, 5, 4, 3.4]] },
  { name: 'Bleng', way: [[57, 13, 13, 2, 2.6], [51, 25, 8, 3, 2.4], [48, 36, 4, 5, 2], [51, 46, 3, 6, 2], [54, 58, 1, 7, 2]] },
  { name: 'Calder', way: [[38, 4, 14, 2, 2.4], [30, 15, 8, 3, 2.2], [22, 25, 4, 6, 2], [16, 35, 2, 8, 2], [6, 43, 0, 9, 2]] },
  { name: 'Duddon', wide: 0.8, from: 6, way: [[181, 46, 22, 2, 3], [170, 50, 16, 3, 3], [159, 53, 13, 4, 2.8], [153, 61, 10, 3, 3.2], [150, 70, 8, 3, 3], [149, 80, 5, 5, 2.6], [144, 89, 4, 6, 2.4], [135, 95, 3, 6, 2.4], [127, 102, 3, 6, 2.4], [125, 111, 2, 5, 2.4], [126, 119, 1, 6, 2.2], [124, 127, 0, 6, 2]] },
  { name: 'Annas', way: [[73, 109, 9, 2, 2.6], [66, 115, 4, 5, 2.2], [59, 120, 1, 8, 2], [54, 126, 1, 8, 2], [48, 131, 0, 8, 2]] },
  { name: 'Whicham Beck', way: [[108, 131, 4, 4, 2.6], [101, 137, 2, 6, 2.4], [92, 143, 1, 7, 2.2], [89, 149, 1, 8, 2], [94, 155, 0, 9, 2], [97, 162, 0, 9, 2]] },
  { name: 'Lickle', way: [[153, 100, 9, 2, 2.8], [147, 108, 4, 4, 2.4], [138, 116, 2, 6, 2.2], [127, 123, 1, 6, 2]] },
  { name: 'Mill Beck', way: [[155, 158, 6, 3, 3], [150, 165, 3, 5, 3], [142, 171, 1, 8, 1.8], [137, 178, 1, 9, 1.8], [132, 186, 0, 9, 1.8]] },
  { name: 'Crake', way: [[182, 108, 3, 4, 2.4], [178, 118, 2, 5, 2.2], [181, 130, 1, 6, 2.2], [186, 141, 0, 7, 2]] },
];

/** Everything that stands up is drawn a quarter higher than it is set down, or from so far above the fells look like downs. */
const BOLD = 1.25;
/** High ground: its line, with the height of each top, and how it falls away to each step. */
interface Fell { name: string; top: readonly [x: number, y: number, h: number][]; fall: number; /** It stands between two rivers too near each other for their dales to leave it any height, and keeps it all the same. */ spine?: true }
const FELLS: readonly Fell[] = [
  { name: 'Scafell', top: [[120, 25, 42], [128, 25, 58], [135, 19, 60], [142, 13, 54], [150, 9, 50]], fall: 2.3 },
  { name: 'Slight Side', top: [[128, 30, 48], [124, 39, 34], [121, 47, 22]], fall: 2.4 },
  { name: 'Great Gable', top: [[131, 1, 54], [140, 3, 46]], fall: 3 },
  { name: 'Yewbarrow', top: [[108, 10, 38], [112, 3, 46]], fall: 3 },
  { name: 'Seatallan', top: [[86, 7, 42], [95, 13, 40], [97, 21, 34]], fall: 2.4 },
  { name: 'Buckbarrow', top: [[84, 22, 28], [78, 30, 20]], fall: 2.2 },
  { name: 'Haycock', top: [[70, 3, 46], [60, 4, 38]], fall: 2 },
  { name: 'Cold Fell', top: [[44, 4, 26], [41, 16, 18]], fall: 1.6 },
  { name: 'Illgill Head', top: [[116, 29, 38], [108, 34, 38], [99, 39, 34], [92, 43, 24]], fall: 2.6 },
  { name: 'Irton Pike', top: [[86, 47, 26], [78, 53, 22], [72, 57, 17]], fall: 2 },
  { name: 'Boot Bank', top: [[107, 47, 22], [99, 53, 17]], fall: 1.7 },
  { name: 'Eskdale Fell', top: [[115, 46, 22], [124, 49, 26]], fall: 1.7 },
  { name: 'Muncaster Fell', top: [[79, 67, 13], [73, 73, 20], [68, 78, 19], [65, 81, 12]], fall: 3.6, spine: true },
  { name: 'Esk Pike', top: [[150, 17, 54], [148, 28, 48]], fall: 2.6 },
  { name: 'Crinkle Crags', top: [[157, 25, 53], [160, 36, 50], [152, 42, 38]], fall: 2.4 },
  { name: 'Hard Knott', top: [[147, 47, 33], [149, 54, 24]], fall: 2.6 },
  { name: 'Harter Fell', top: [[141, 66, 40], [138, 73, 30]], fall: 2.5 },
  { name: 'Green Crag', top: [[127, 71, 28], [126, 79, 29], [131, 86, 22]], fall: 2.1 },
  { name: 'Birker Fell', top: [[116, 76, 18], [111, 84, 18], [119, 90, 18]], fall: 1.7 },
  { name: 'Rough Crag', top: [[93, 80, 18], [101, 78, 17]], fall: 2 },
  { name: 'Water Crag', top: [[88, 87, 16], [95, 92, 19], [104, 95, 20]], fall: 1.8 },
  { name: 'Whitfell', top: [[94, 100, 32], [98, 107, 36], [96, 115, 32], [93, 122, 28]], fall: 2.2 },
  { name: 'Ulpha Fell', top: [[110, 102, 24], [112, 112, 20]], fall: 1.9 },
  { name: 'Corney Fell', top: [[84, 106, 24], [82, 114, 23]], fall: 2 },
  { name: 'Black Combe', top: [[84, 124, 34], [78, 131, 40], [86, 134, 34]], fall: 2.6 },
  { name: 'Thwaites Fell', top: [[104, 121, 22], [108, 125, 16]], fall: 2 },
  { name: 'Wetherlam', top: [[180, 62, 50], [188, 58, 46]], fall: 2.6 },
  { name: 'Grey Friar', top: [[163, 63, 46], [170, 58, 44]], fall: 2.6 },
  { name: 'Coniston Old Man', top: [[172, 70, 50], [173, 80, 50], [165, 84, 48]], fall: 2.5 },
  { name: 'Pike o’ Blisco', top: [[172, 40, 44], [184, 38, 40]], fall: 2.4 },
  { name: 'Cold Pike', top: [[186, 24, 40], [174, 16, 46], [162, 7, 46]], fall: 2.2 },
  { name: 'White Maiden', top: [[162, 91, 34], [156, 96, 24]], fall: 2.2 },
  { name: 'Dunnerdale Fells', top: [[140, 103, 19], [135, 109, 15]], fall: 2 },
  { name: 'Woodland Fell', top: [[168, 109, 20], [168, 118, 20], [163, 127, 18]], fall: 1.5 },
  { name: 'Kirkby Moor', top: [[160, 133, 22], [163, 142, 21], [160, 150, 16]], fall: 1.7 },
  { name: 'High Haume', top: [[151, 156, 20], [146, 160, 18]], fall: 2.2 },
  { name: 'Tarn Flat', top: [[158, 163, 14], [158, 170, 12]], fall: 2 },
  { name: 'Birkrigg', top: [[172, 170, 9], [176, 175, 8]], fall: 1.2 },
  { name: 'Hoad', top: [[178, 152, 9]], fall: 1.6 },
  { name: 'Millom Park', top: [[110, 140, 13], [113, 145, 10]], fall: 2 },
];

/** Standing water and level ground: [across, down] of each end, half its width, and how high it lies. */
interface Flat { name: string; way: readonly [number, number][]; half: number; h: number; wet?: 'tarn' }
const FLATS: readonly Flat[] = [
  { name: 'Wastwater', way: [[89, 38], [101, 30], [111, 22]], half: 2.6, h: 4, wet: 'tarn' },
  { name: 'Burnmoor Tarn', way: [[109, 40], [111, 38]], half: 1.7, h: 18, wet: 'tarn' },
  { name: 'Burn Moor', way: [[110, 43], [106, 42]], half: 3, h: 18 },
  { name: 'Devoke Water', way: [[97, 86], [104, 84]], half: 1.9, h: 17, wet: 'tarn' },
  { name: 'Birker Moor', way: [[110, 78], [116, 83]], half: 4, h: 19 },
  { name: 'Eel Tarn', way: [[121, 51], [121, 51]], half: 1.2, h: 16, wet: 'tarn' },
  { name: 'Seathwaite Tarn', way: [[159, 74], [162, 70]], half: 1.5, h: 28, wet: 'tarn' },
  { name: 'Coniston Water', way: [[187, 84], [185, 95], [182, 106]], half: 2.2, h: 3, wet: 'tarn' },
  { name: 'Great Moss', way: [[140, 28], [139, 33]], half: 3, h: 17 },
  { name: 'Wasdale Head', way: [[116, 15], [120, 14]], half: 4, h: 5 },
];

/** Where the tide comes, one shore after another. What lies in SANDS is bare at low water, but for the channels. */
const TIDES: readonly (readonly [number, number])[][] = [
  // The open sea, from Sellafield to Walney and up the Duddon to its head.
  [[-9, -9], [1, -9], [2, 20], [5, 40], [8, 50], [13, 59], [21, 68], [28, 77], [32, 85], [34, 90], [36, 94], [38, 99], [40, 106], [43, 113], [45, 121], [46, 128], [50, 135], [58, 143], [69, 150], [81, 157], [92, 161], [101, 165], [111, 164], [118, 158], [119, 150], [117, 143], [118, 136], [121, 129], [124, 125], [127, 126], [132, 131], [139, 138], [142, 146], [140, 153], [135, 160], [129, 166], [125, 172], [123, 180], [126, 187], [128, 200], [-9, 200]],
  // Ravenglass, where three rivers meet.
  [[33, 88], [38, 84], [40, 88], [44, 87], [47, 88], [51, 86], [50, 90], [57, 90], [66, 88], [66, 91], [58, 95], [50, 96], [44, 96], [40, 99], [33, 98]],
  // The Leven, along the eastern edge.
  [[188, 136], [186, 142], [188, 150], [186, 157], [189, 164], [187, 172], [188, 182], [185, 192], [185, 200], [202, 200], [202, 136]],
];
const SANDS: readonly [x: number, y: number, r: number][] = [[125, 130, 9], [129, 139, 13], [130, 149, 13], [127, 158, 11], [122, 166, 8], [120, 176, 7], [121, 187, 7], [44, 91, 11], [58, 92, 9], [189, 145, 9], [190, 160, 9], [190, 177, 12]];
/** The channels that never dry: their lines, and half their width. */
const CHANNELS: readonly { way: readonly [number, number][]; half: number }[] = [
  { way: [[124, 126], [128, 133], [125, 140], [132, 147], [126, 154], [122, 162], [113, 167], [104, 170]], half: 0.7 },
  { way: [[133, 131], [135, 138], [131, 143], [133, 152], [128, 159], [121, 164]], half: 0 }, { way: [[122, 134], [121, 142], [124, 150], [125, 155]], half: 0 },
  { way: [[66, 89], [58, 92], [50, 92], [44, 91], [38, 93], [30, 95]], half: 0.9 },
  { way: [[49, 87], [46, 89], [43, 91]], half: 0 }, { way: [[37, 83], [37, 88], [40, 91]], half: 0 },
  { way: [[132, 186], [122, 184], [119, 176], [112, 170]], half: 0.7 },
  { way: [[186, 141], [191, 150]], half: 0.5 },
];
/** Walney, low and narrow. */
const WALNEY: readonly [number, number][] = [[112, 176], [113, 184], [115, 192]];

/** Becks, each from its head to its foot. Everywhere they go down the picture or up it, never along. */
const BECKS: readonly (readonly [number, number])[][] = [
  /* Whillan Beck, by Boot */ [[110, 43], [112, 50], [110, 59]],
  /* Stanley Ghyll, by Dalegarth */ [[107, 77], [109, 70], [106, 61]],
  /* Birker Beck */ [[119, 75], [121, 68], [119, 61]],
  /* Hardknott Beck */ [[145, 60], [140, 56], [136, 53]],
  /* Eel Beck */ [[121, 53], [120, 60]],
  /* Devoke's outfall, Linbeck Gill */ [[97, 84], [93, 77], [91, 67]],
  /* Gill Force, Eskdale Green */ [[93, 57], [95, 62]],
  /* Bull Ghyll, Miterdale */ [[104, 41], [99, 44]],
  /* Nether Beck */ [[103, 9], [105, 17], [104, 26]], /* Over Beck */ [[111, 8], [112, 19]],
  /* Greendale Gill */ [[91, 19], [93, 26], [90, 36]],
  /* Mosedale Beck */ [[121, 6], [119, 16]],
  /* Cinderdale Beck, Irton */ [[74, 57], [68, 51]], /* Kid Beck */ [[52, 70], [49, 78], [48, 86]],
  /* Newmill Beck */ [[30, 34], [26, 44], [19, 60]], /* Whitriggs */ [[34, 46], [36, 56], [40, 69]],
  /* Black Beck, Muncaster */ [[62, 80], [61, 91]],
  /* Samgarth Beck, Birkby */ [[82, 92], [80, 84], [77, 77]], /* Whitrow Beck */ [[78, 97], [72, 93], [66, 89]],
  /* Kinmont Beck, Corney */ [[58, 113], [53, 105], [49, 95]],
  /* Holegill, Black Combe */ [[70, 130], [66, 138], [62, 146]], /* Whitbeck mill */ [[77, 135], [75, 143], [73, 152]],
  /* Black Beck, Thwaites */ [[104, 124], [110, 131], [115, 141]], /* Hallbeck, Millom */ [[106, 143], [109, 151], [107, 164]],
  /* Crosby Gill */ [[119, 89], [121, 96], [126, 105]],
  /* Tarn Beck */ [[158, 76], [155, 81], [151, 88]], /* Holehouse Gill */ [[125, 93], [128, 100]],
  /* Mosedale, Duddon */ [[155, 44], [159, 52]],
  /* Steers Pool */ [[153, 114], [148, 122], [144, 130], [139, 139]], /* Kirkby Pool */ [[154, 137], [151, 143], [143, 156]],
  /* Poaka Beck */ [[158, 149], [155, 158]], /* Yarl, Barrow */ [[133, 172], [129, 180]],
  /* Gleaston Beck */ [[168, 173], [171, 181], [174, 191]], /* Pennington Beck */ [[170, 149], [173, 158], [176, 168], [181, 180]],
  /* Torver Beck */ [[174, 84], [178, 95], [181, 103]], /* Church Beck */ [[180, 74], [184, 83]], /* Mere Beck */ [[174, 118], [178, 127], [181, 131]],
];

/** Where a road or a line of stones crosses. */
const FORDS: readonly [number, number][] = [
  /* St Catherine's */ [110, 58], /* Dalegarth */ [102, 60], /* Doctor's Bridge */ [120, 60], /* Wha House */ [132, 55], /* Forge */ [92, 65], [82, 72], /* Hinning House */ [73, 82], /* Muncaster */ [66, 89], /* the sands */ [55, 92],
  /* Mite */ [88, 55], [77, 63], [58, 74], [50, 84], /* Irt */ [80, 44], [63, 54], [46, 65], [37, 80], /* Wasdale Head */ [119, 16], /* Bleng */ [48, 36], [53, 54], /* Calder */ [21, 27], [12, 38],
  /* Cockley Beck */ [159, 53], /* Birks */ [151, 67], /* Seathwaite */ [149, 81], /* Ulpha */ [130, 99], /* Rawfold */ [138, 93], /* Beckstones */ [125, 111], /* Duddon Bridge */ [126, 121],
  /* Annas */ [61, 118], [52, 128], /* Whicham */ [98, 139], [90, 147], /* Haverigg */ [96, 158], /* Lickle */ [145, 110], [132, 120],
  /* Mill Beck */ [149, 166], [140, 174], [134, 183], /* Crake */ [179, 121], [184, 137], /* over the Duddon sands, Millom to Ireleth */ [131, 147], [132, 150], [124, 158], [122, 145], [133, 141], /* Foxfield */ [127, 131],
];

/** Mosses, and how far each spreads. */
const MOSSES: readonly [x: number, y: number, r: number][] = [
  /* Brantrake */ [99, 70, 1.8], /* Eskdale */ [114, 55, 1.6], [90, 62, 1.7], /* Burn Moor */ [109, 44, 2.6], /* Birker Moor */ [111, 79, 2.8], [117, 84, 2.4], /* Low Birker */ [118, 65, 1.7], /* Miterdale */ [96, 49, 1.4],
  /* Muncaster */ [54, 87, 1.8], [59, 77, 1.8], /* Birkby */ [82, 80, 1.9], /* Waberthwaite */ [62, 98, 2.2], [52, 103, 2.4], /* Eskmeals */ [44, 101, 1.6], /* Drigg */ [30, 70, 2.4], [40, 62, 2.4], /* Hallsenna */ [27, 57, 2.8], /* Gosforth */ [38, 45, 2.2], /* Ponsonby */ [27, 33, 2.4], [13, 30, 2], /* Santon */ [66, 47, 2], /* Irton */ [58, 68, 2.2],
  /* Nether Wasdale */ [80, 39, 2], /* Great Moss */ [140, 30, 2.4], /* Bootle */ [52, 119, 2.4], [63, 126, 2], /* Whitbeck */ [59, 138, 2.2], /* Whicham */ [84, 146, 2.2], /* Millom Marsh */ [100, 150, 2.4], [112, 154, 2.6], /* White Moss, Thwaites */ [113, 134, 2.2],
  /* Ulpha */ [119, 104, 2], [116, 97, 2.2], /* Seathwaite */ [152, 77, 1.6], /* Cockley Beck */ [163, 51, 1.8], /* Broughton */ [134, 124, 2.4], /* Angerton */ [140, 133, 2.6], [147, 137, 2.4], /* Woodland */ [156, 115, 2.2], /* Kirkby */ [147, 147, 2.2], /* Ireleth */ [142, 158, 1.8],
  /* Dalton */ [147, 173, 2], [152, 170, 2], /* Barrow */ [131, 177, 2], /* Aldingham */ [170, 180, 2.4], /* Ulverston */ [176, 163, 2], [184, 150, 1.6], /* Torver */ [176, 99, 2], /* Lowick */ [174, 124, 1.8],
];

/** Crag and scree, which nobody walks: middle, how far across and down, and how much of it is bare rock, in a hundred. */
const CRAGS: readonly [x: number, y: number, across: number, down: number, bare: number][] = [
  /* The Screes */ [97, 36, 4, 2, 80], [104, 31, 5, 2, 80], [111, 27, 4, 2, 75], /* Scafell */ [129, 21, 6, 3, 62], [136, 24, 5, 3, 55], [138, 15, 5, 3, 50], /* Great Gable */ [132, 5, 5, 2, 55], /* Yewbarrow */ [109, 13, 3, 3, 50], /* Buckbarrow */ [85, 26, 4, 2, 55], /* Esk Pike */ [147, 23, 3, 5, 45], /* Bow Fell */ [156, 31, 3, 6, 45], /* Hard Knott */ [145, 48, 2, 3, 55], [149, 58, 3, 2, 40], /* Harter Fell */ [141, 63, 4, 2, 60], [145, 69, 2, 4, 45],
  /* Brantrake Crags */ [91, 76, 4, 1, 55], /* Gate Crag, over Dalegarth */ [103, 73, 4, 1, 55], /* Birker Force */ [115, 70, 4, 1, 50], /* Green Crag */ [127, 77, 3, 3, 45], /* Goat Crag, over Boot */ [117, 49, 4, 1, 50], [106, 51, 3, 1, 50], /* Bell Hill */ [97, 56, 3, 1, 45], /* Muncaster Fell */ [72, 77, 4, 1, 50], [66, 81, 3, 1, 45], /* Irton Pike */ [76, 57, 3, 1, 45], /* Birkby */ [85, 85, 4, 1, 45], [78, 90, 3, 1, 45],
  /* Buck Barrow, Corney */ [86, 110, 4, 1, 50], [74, 105, 3, 1, 40], /* Black Combe Screes */ [84, 130, 3, 3, 60], [76, 136, 5, 1, 40], [96, 134, 4, 1, 45], /* Millom Park */ [110, 142, 3, 1, 50], [104, 127, 3, 1, 45], /* Ulpha */ [118, 99, 2, 2, 45], [113, 106, 2, 3, 40], /* Wallowbarrow */ [146, 78, 1, 3, 60], [153, 88, 3, 2, 50], /* Dow Crag */ [168, 79, 2, 4, 60], [175, 74, 3, 3, 45], [181, 66, 4, 2, 45], [165, 65, 3, 2, 45], [174, 44, 4, 2, 40], /* Stickle Pike */ [138, 105, 3, 1, 50], [159, 95, 3, 1, 45],
  /* Kirkby slate */ [154, 139, 2, 3, 50], [158, 148, 3, 1, 40], /* Elliscales, by Dalton */ [149, 160, 3, 1, 50], [156, 166, 2, 2, 45], /* Stainton */ [161, 173, 3, 1, 45], [174, 172, 3, 1, 40], [178, 155, 2, 1, 45], [170, 114, 3, 1, 35], [44, 12, 3, 1, 35], [58, 20, 3, 2, 35], [80, 33, 3, 1, 40],
];

/** Woods in 1345: middle, how far across and down. Elsewhere trees come and go as the ground suits them. */
const WOODS: readonly [x: number, y: number, across: number, down: number][] = [
  /* Dalegarth and Stanley Ghyll */ [111, 71, 8, 4], [95, 71, 7, 3], [119, 70, 6, 3], [95, 58, 5, 2], /* Milkingstead */ [86, 73, 4, 3], [76, 76, 4, 2], /* Miterdale */ [92, 47, 6, 3], [82, 55, 6, 3], /* Muncaster */ [67, 76, 7, 3], [53, 78, 4, 3], [64, 87, 4, 2], /* Irton */ [68, 57, 6, 3], [53, 66, 5, 3], /* Nether Wasdale */ [84, 43, 6, 2], [74, 42, 5, 4], /* Blengdale */ [52, 28, 5, 7], [45, 40, 5, 3], /* Ponsonby */ [28, 24, 6, 5], [18, 30, 4, 3], [24, 45, 6, 3], [31, 63, 5, 3], /* Brotherilkeld */ [130, 62, 6, 2], [127, 54, 5, 2],
  /* Birkby and Waberthwaite */ [79, 86, 6, 3], [66, 95, 6, 3], [56, 107, 7, 3], /* Bootle */ [68, 111, 5, 3], [62, 131, 4, 5], /* Whicham */ [98, 134, 6, 2], [90, 139, 5, 2], [82, 141, 5, 2], /* Millom Park */ [112, 141, 5, 4], [104, 145, 3, 3], [110, 128, 5, 3],
  /* The Duddon woods */ [122, 107, 4, 8], [131, 105, 6, 4], [133, 91, 7, 3], [144, 83, 4, 5], [142, 95, 6, 3], [131, 114, 5, 4], [119, 118, 5, 4], /* Seathwaite */ [155, 80, 4, 4], /* Woodland and High Furness */ [146, 118, 8, 4], [160, 120, 5, 6], [172, 120, 6, 7], [176, 109, 5, 5], [180, 98, 4, 6], [174, 92, 4, 4], [183, 125, 5, 6], [150, 130, 5, 3], /* Kirkby */ [152, 144, 4, 5], [149, 153, 4, 3], /* Furness */ [146, 167, 5, 2], [139, 166, 4, 3], [156, 172, 5, 3], [136, 182, 4, 3], [167, 160, 5, 4], [180, 169, 4, 4], [166, 185, 5, 3], [182, 147, 4, 3],
];

/** Workable stone, in threes. */
const OUTCROPS: readonly [number, number][] = [
  /* Dalegarth */ [98, 71], [113, 68], [108, 53], [90, 72], [101, 55], /* Boot */ [116, 52], [128, 63], [137, 58], /* Eskdale Green */ [84, 63], [80, 78], /* Miterdale */ [90, 47], [96, 52], /* Muncaster */ [63, 83], [65, 76], [61, 86], [76, 86], [70, 92], /* Irton, Santon */ [66, 60], [72, 47], [57, 53], /* Gosforth */ [43, 38], [48, 45], [30, 40], [24, 20], [16, 48], [34, 58], [33, 22], /* Wasdale */ [83, 37], [114, 14], [122, 17], [87, 33],
  /* Waberthwaite */ [63, 103], [55, 98], [70, 106], /* Bootle */ [65, 121], [56, 131], [68, 142], /* Whicham */ [86, 140], [97, 143], [106, 137], /* Millom */ [105, 141], [114, 148], [101, 131], [112, 127], /* Ulpha */ [121, 98], [131, 104], [120, 113], [138, 98], /* Duddon */ [146, 82], [153, 84], [158, 57], [151, 64],
  /* Broughton */ [133, 115], [142, 121], [150, 116], [159, 110], /* Kirkby */ [152, 137], [149, 149], [146, 156], /* Dalton */ [150, 163], [144, 166], [142, 178], [153, 175], [134, 173], [129, 184], /* Furness */ [164, 170], [172, 166], [178, 178], [173, 154], [168, 145], /* Torver */ [172, 95], [179, 91], [174, 116], [182, 119],
];

/** Where each house has its hall: Austhwaite, Muncaster, Millom, and the abbey by Dalton. */
const SEATS: readonly [number, number][] = [[104, 66], [57, 83], [105, 149], [142, 168]];

/** A manor: the places its people would say it is, whose it is at first, and the chapter from which it can be gained. */
export interface LakeManor { name: string; at: readonly [number, number][]; first: 'waste' | 'free' | 0 | 1 | 2 | 3; seat?: number; opens: number }
export const LAKE_MANORS: readonly LakeManor[] = [
  { name: 'Austhwaite', at: [[103, 63], [96, 63], [109, 61]], first: 0, seat: 0, opens: 1 },
  { name: 'Birker', at: [[118, 67], [113, 76], [118, 84]], first: 0, opens: 1 },
  { name: 'Brantrake', at: [[88, 70], [93, 77], [100, 84]], first: 0, opens: 1 },
  { name: 'Boot', at: [[112, 50], [121, 51]], first: 'free', opens: 2 },
  { name: 'Eskdale Green', at: [[82, 65], [90, 55]], first: 'free', opens: 2 },
  { name: 'Brotherilkeld', at: [[133, 53], [138, 40], [142, 25]], first: 3, opens: 2 },
  { name: 'Burnmoor', at: [[110, 41], [120, 41], [105, 48]], first: 'waste', opens: 2 },
  { name: 'Hardknott', at: [[146, 53], [140, 65], [133, 66]], first: 'waste', opens: 2 },
  { name: 'Ponsonby', at: [[20, 32]], first: 'free', opens: 3 },
  { name: 'Calder', at: [[27, 15], [40, 10]], first: 'waste', opens: 3 },
  { name: 'Gosforth', at: [[38, 38], [46, 26]], first: 'free', opens: 3 },
  { name: 'Seascale', at: [[18, 52]], first: 'free', opens: 3 },
  { name: 'Drigg', at: [[34, 67], [30, 76]], first: 'free', opens: 3 },
  { name: 'Santon', at: [[58, 48], [62, 36]], first: 'free', opens: 3 },
  { name: 'Irton', at: [[60, 63], [50, 66], [73, 60]], first: 'free', opens: 3 },
  { name: 'Ravenglass', at: [[46, 82], [42, 88]], first: 'free', opens: 4 },
  { name: 'Miterdale', at: [[86, 51], [92, 47], [99, 41]], first: 'waste', opens: 4 },
  { name: 'Muncaster', at: [[57, 84], [64, 77]], first: 1, seat: 1, opens: 4 },
  { name: 'Birkby', at: [[76, 79], [80, 88]], first: 1, opens: 4 },
  { name: 'Waberthwaite', at: [[63, 97], [73, 97]], first: 1, opens: 4 },
  { name: 'Eskmeals', at: [[48, 102]], first: 'free', opens: 4 },
  { name: 'Nether Wasdale', at: [[77, 41], [80, 26], [90, 28]], first: 'free', opens: 5 },
  { name: 'Wasdale Head', at: [[118, 14], [105, 14], [112, 26], [128, 20]], first: 'waste', opens: 5 },
  { name: 'Ulpha', at: [[122, 101], [112, 97], [118, 110]], first: 'free', opens: 5 },
  { name: 'Dunnerdale', at: [[139, 97], [134, 106]], first: 'free', opens: 5 },
  { name: 'Seathwaite', at: [[150, 82], [160, 76], [136, 82]], first: 'waste', opens: 5 },
  { name: 'Cockley Beck', at: [[159, 53], [160, 36], [174, 50], [152, 65]], first: 'waste', opens: 5 },
  { name: 'Corney', at: [[64, 109], [73, 107], [82, 104]], first: 'free', opens: 6 },
  { name: 'Bootle', at: [[57, 121], [76, 117]], first: 'free', opens: 6 },
  { name: 'Whitbeck', at: [[62, 136], [74, 131]], first: 'waste', opens: 6 },
  { name: 'Whicham', at: [[86, 143], [92, 132], [80, 148]], first: 2, opens: 6 },
  { name: 'Millom', at: [[105, 149], [98, 154], [112, 157]], first: 2, seat: 2, opens: 6 },
  { name: 'Thwaites', at: [[110, 133], [102, 122], [118, 122]], first: 2, opens: 6 },
  { name: 'Broughton', at: [[135, 119], [131, 126]], first: 'free', opens: 6 },
  { name: 'Woodland', at: [[153, 113], [156, 124], [153, 100]], first: 'waste', opens: 6 },
  { name: 'Kirkby', at: [[149, 142], [158, 138]], first: 'free', opens: 6 },
  { name: 'Ireleth', at: [[143, 156], [153, 153]], first: 'free', opens: 6 },
  { name: 'Dalton', at: [[142, 168], [151, 169], [148, 162]], first: 3, seat: 3, opens: 6 },
  { name: 'Barrow', at: [[132, 175], [135, 186], [146, 182], [115, 182]], first: 3, opens: 6 },
  { name: 'Aldingham', at: [[176, 181], [163, 180]], first: 'free', opens: 6 },
  { name: 'Ulverston', at: [[178, 158], [168, 163], [171, 145]], first: 'free', opens: 6 },
  { name: 'Torver', at: [[177, 96], [178, 80], [178, 112], [178, 128]], first: 'waste', opens: 6 },
];

// ---------------------------------------------------------------------------------------------
// The making.

/** A square root by plain arithmetic, near enough: the same in every browser. */
function root(v: number): number {
  if (v <= 0) return 0;
  let r = v > 100 ? 14 : v > 4 ? 4 : 1;
  for (let i = 0; i < 6; i++) r = (r + v / r) / 2;
  return r;
}
const LOW = 55 / 64;
type XY = readonly [number, number, ...number[]];
/** Everywhere within `r` of a line: its node, how far off, which stretch and how far along that. */
function near(g: Grid, line: readonly XY[], r: number, each: (n: number, d: number, i: number, t: number) => void): void {
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i];
    const [bx, by] = line[i + 1];
    const dx = bx - ax;
    const dy = (by - ay) * LOW;
    const len = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r / LOW)); y <= Math.min(g.h - 1, Math.max(ay, by) + r / LOW); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(g.w - 1, Math.max(ax, bx) + r); x++) {
      const px = x + (y & 1) / 2 - ax;
      const py = (y - ay) * LOW;
      const t = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
      const ex = px - dx * t;
      const ey = py - dy * t;
      const d = ex * ex + ey * ey;
      if (d <= r * r) each(y * g.w + x, root(d), i, t);
    }
  }
}
const inside = (ring: readonly (readonly [number, number])[], x: number, y: number): boolean => {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};
const nodeAt = (g: Grid, x: number, y: number) => { const j = Math.max(0, Math.min(g.h - 1, Math.round(y))); return j * g.w + Math.max(0, Math.min(g.w - 1, Math.round(x - (j & 1) / 2))); };

export function lakesMap(): DaleMap {
  const { w, h } = MAP_DIMS.lakes;
  const g: Grid = { w, h };
  const size = w * h;
  const n1 = noiseField(1345);
  const n2 = noiseField(1388);
  const n3 = noiseField(1437);
  const ground: Ground[] = new Array(size).fill('g');
  const ford: boolean[] = new Array(size).fill(false);
  const beck: boolean[] = new Array(size).fill(false);
  const salt: boolean[] = new Array(size).fill(false);

  // The fells, one behind another: the highest of them at each place.
  const up = new Float64Array(size);
  const low = new Float64Array(size).fill(99);
  const floor = new Float64Array(size);
  for (let k = 0; k < size; k++) { const x = k % w; const y = Math.floor(k / w); up[k] = 1.4 + n1(x * 0.11, y * 0.13) * 2.6 + n2(x * 0.27, y * 0.3) * 1.2; }
  for (const f of FELLS) near(g, f.top, Math.max(...f.top.map(t => t[2])) / f.fall, (k, d, i, t) => {
    const v = Math.min(60, (f.top[i][2] + (f.top[i + 1][2] - f.top[i][2]) * t - d * f.fall) * BOLD);
    if (v > up[k]) up[k] = v;
  });
  // A single top is a round one.
  for (const f of FELLS) if (f.top.length === 1) near(g, [f.top[0], f.top[0]], f.top[0][2] / f.fall, (k, d) => { up[k] = Math.max(up[k], (f.top[0][2] - d * f.fall) * BOLD); });
  for (let k = 0; k < size; k++) { const x = k % w; const y = Math.floor(k / w); up[k] += (n1(x * 0.16 + 9, y * 0.19) - 0.5) * Math.min(13, up[k] * 0.55) + (n2(x * 0.42, y * 0.45 + 7) - 0.5) * Math.min(4, up[k] * 0.2); }

  // The rivers, set wandering, and the dales they have cut.
  const lines = RIVERS.map((r, q) => {
    const out: Reach[] = [];
    r.way.slice(1).forEach((b, i) => {
      const a = r.way[i];
      const parts = Math.max(2, Math.round((Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])) / 3));
      for (let p = i ? 1 : 0; p <= parts; p++) {
        const t = p / parts;
        const end = (i === 0 && p === 0) || (i === r.way.length - 2 && p === parts);
        const v = a.map((n, j) => n + (b[j] - n) * t) as Reach;
        if (!end) { v[0] += (n3(out.length * 0.53 + q * 9, q * 5 + 0.5) - 0.5) * 4.2; v[1] += (n3(out.length * 0.53 + q * 9, q * 5 + 2.5) - 0.5) * 3.4; }
        out.push(v);
      }
    });
    return out;
  });
  for (const line of lines) near(g, line, 32, (k, d, i, t) => {
    const [a, b] = [line[i], line[i + 1]];
    const v = (j: 2 | 3 | 4) => a[j] + (b[j] - a[j]) * t;
    const rise = v(2) + 1 + Math.max(0, d - v(3)) * v(4);
    if (rise < low[k]) { low[k] = rise; floor[k] = v(2); }
  });
  for (let k = 0; k < size; k++) up[k] = Math.min(Math.max(up[k], floor[k] + 1), low[k]);
  for (const f of FELLS) if (f.spine) near(g, f.top, 6, (k, d, i, t) => { up[k] = Math.max(up[k], (f.top[i][2] + (f.top[i + 1][2] - f.top[i][2]) * t - d * f.fall) * BOLD); });
  // Shelves on the fell and the hollows that hold the tarns.
  const tarn = new Set<number>();
  for (const f of FLATS) near(g, f.way, f.half + 4, (k, d) => {
    const t = Math.max(0, Math.min(1, (d - f.half) / 4));
    up[k] = f.h + (f.wet ? 0.6 : 0) + (up[k] - f.h) * t;
    if (d <= f.half) { floor[k] = f.wet ? f.h : floor[k]; if (f.wet) tarn.add(k); }
  });

  // The tide.
  const tide = new Uint8Array(size);
  for (const ring of TIDES) for (let k = 0; k < size; k++) { const y = Math.floor(k / w); const x = (k % w) + (y & 1) / 2; if (inside(ring, x + (n1(x * 0.23, y * 0.25) - 0.5) * 2.4, y + (n2(x * 0.2, y * 0.23) - 0.5) * 2.4)) tide[k] = 1; }
  near(g, WALNEY, 2.2, k => { tide[k] = 0; });

  let height: number[] = Array.from(up, (v, k) => (tide[k] ? 0 : v));
  for (let pass = 0; pass < 2; pass++) { const was = height; height = was.map((v, k) => { if (tide[k]) return 0; const a = around(g, k); return (v * 3 + a.reduce((t, n) => t + was[n], 0)) / (3 + a.length); }); }
  height = height.map((v, k) => (tide[k] ? 0 : Math.max(1, Math.min(60, Math.round(v)))));

  const m: DaleMap = { w, h, height, ground, ford, beck, river: [], salt, trees: '', rocks: [], hall: -1, seats: [], sum: 0 };

  // Sea and sand.
  const off = new Int16Array(size).fill(-1);
  const shore: number[] = [];
  for (let k = 0; k < size; k++) if (tide[k] && around(g, k).some(n => !tide[n])) { off[k] = 1; shore.push(k); }
  for (let i = 0; i < shore.length; i++) for (const n of around(g, shore[i])) if (tide[n] && off[n] < 0) { off[n] = off[shore[i]] + 1; shore.push(n); }
  for (let k = 0; k < size; k++) if (tide[k]) {
    const y = Math.floor(k / w);
    const x = (k % w) + (y & 1) / 2;
    const bare = SANDS.some(([a, b, r]) => (x - a) * (x - a) + (y - b) * (y - b) * LOW * LOW <= r * r);
    // Along the open coast a strand of two or three steps lies between the grass and the sea.
    ground[k] = bare || (off[k] > 0 && off[k] <= 1 + Math.round(n3(x * 0.12, y * 0.14) * 2)) ? 'd' : 'w';
    salt[k] = ground[k] === 'w';
  }
  for (const c of CHANNELS) { near(g, c.way, c.half, k => { if (tide[k]) { ground[k] = 'w'; salt[k] = true; } }); }

  /** The nodes a line goes over, each beside the last, so nothing slips across between two of them. */
  const over = (line: readonly XY[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const parts = Math.ceil((Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])) * 6) + 1;
      for (let p = 0; p <= parts; p++) { const n = nodeAt(g, a[0] + ((b[0] - a[0]) * p) / parts, a[1] + ((b[1] - a[1]) * p) / parts); if (n !== out[out.length - 1]) out.push(n); }
    }
    return out;
  };
  for (const c of CHANNELS) for (const k of over(c.way)) if (tide[k]) { ground[k] = 'w'; salt[k] = true; }
  const wetten = (k: number, level: number) => { if (tide[k]) { ground[k] = 'w'; salt[k] = true; return; } ground[k] = 'w'; height[k] = Math.max(0, Math.round(level)); };
  RIVERS.forEach((r, q) => {
    for (const k of over(lines[q])) wetten(k, floor[k]);
    if (r.wide) near(g, lines[q].slice(-Math.ceil(lines[q].length * 0.45)), r.wide, k => wetten(k, floor[k]));
  });
  for (const k of tarn) wetten(k, floor[k]);
  // No step in the water: a river comes down to a lake or the tide by single steps.
  for (let k = 0; k < size; k++) if (ground[k] === 'w') for (const n of around(g, k)) if (ground[n] !== 'w' && ground[n] !== 'd' && height[n] < height[k]) height[n] = height[k];

  for (let k = 0; k < size; k++) {
    if (ground[k] !== 'g') continue;
    const x = k % w;
    const y = Math.floor(k / w);
    const rel = height[k] - floor[k];
    const s = slopeAt(m, k);
    const wet = around(g, k).some(n => ground[n] === 'w' && !salt[n] && !tarn.has(n)) || around(g, k).some(n => around(g, n).some(q => ground[q] === 'w' && !salt[q] && !tarn.has(q)));
    if (s >= 8) ground[k] = 'c';
    else if (rel >= 15 || height[k] >= 18) ground[k] = 'f';
    else if (rel >= 5 || height[k] >= 15) ground[k] = 'i';
    else if (wet && s <= 3 && n3(x * 0.17, y * 0.2) > 0.3) ground[k] = 'm';
  }
  for (const [cx, cy, rx, ry, bare] of CRAGS) near(g, [[cx - rx + ry * 0.7, cy], [cx + rx - ry * 0.7, cy]], ry + 0.6, k => {
    const x = k % w; const y = Math.floor(k / w);
    if (ground[k] !== 'w' && ground[k] !== 'd' && n3(x * 0.55 + 3, y * 0.6) * 100 < bare) ground[k] = 'c';
  });
  for (const [x, y, r] of MOSSES) near(g, [[x, y], [x, y]], r + 1.6, (k, d) => { if (d < r - 0.9 + n3((k % w) * 0.37, Math.floor(k / w) * 0.41 + 20) * 2.6 && 'gmif'.includes(ground[k]) && slopeAt(m, k) <= 3) ground[k] = 's'; });

  // Becks: down the rows one at a time, always to the nearer of the two nodes below.
  for (const way of BECKS) {
    const down = way[0][1] < way[way.length - 1][1] ? way : [...way].reverse();
    let bx = down[0][0];
    let i = 0;
    const foot = down[down.length - 1][1];
    let head = down[0][1];
    while (head > 1 && head > down[0][1] - 9 && ground[(head - 1) * w + bx] === 'd') head--;
    // One that comes out on the sand goes on over it a little way, to the water if that is near.
    for (let y = head; y <= foot || (y < foot + 9 && y < h && ground[(y - 1) * w + bx] === 'd'); y++) {
      while (i < down.length - 2 && y > down[i + 1][1]) i++;
      const [a, b] = [down[i], down[i + 1]];
      const want = a[0] + ((b[0] - a[0]) * (y - a[1])) / Math.max(1, b[1] - a[1]) + (n2(y * 0.5, a[0] * 0.7) - 0.5) * 2 - (y & 1) / 2;
      if (y > head) { const right = (y - 1) & 1 ? bx + 1 : bx; bx = Math.abs(right - want) < Math.abs(right - 1 - want) ? right : right - 1; }
      const k = y * w + bx;
      if (ground[k] === 'w') continue;
      if (ground[k] === 'c') ground[k] = height[k] - floor[k] >= 15 ? 'f' : 'i';
      beck[k] = true;
    }
  }
  // Fords: all the water within a step of the place, bank to bank.
  for (const [x, y] of FORDS) {
    let best = -1; let bd = 1e9;
    near(g, [[x, y], [x, y]], 5, (k, d) => { if (ground[k] === 'w' && d < bd) { bd = d; best = k; } });
    if (best < 0) continue;
    ford[best] = true;
    const beside = around(g, best).filter(n => ground[n] === 'w');
    for (const n of beside) ford[n] = true;
    // Where it is broad, one step more.
    if (beside.length > 2) for (const n of beside) for (const q of around(g, n)) if (ground[q] === 'w') ford[q] = true;
  }

  // Trees.
  const wood = new Uint8Array(size);
  for (const [x, y, rx, ry] of WOODS) near(g, [[x - Math.max(0, rx - ry), y], [x + Math.max(0, rx - ry), y]], ry + 0.5, (k, d) => { wood[k] = Math.max(wood[k], d < ry * 0.6 ? 2 : 1); });
  let s = 0x2545f491 ^ 1345;
  const chars: string[] = [];
  for (let k = 0; k < size; k++) {
    const x = k % w;
    const y = Math.floor(k / w);
    const t = ground[k];
    const patch = n3(x * 0.19 + 40, y * 0.24);
    let odds = 0;
    if (t === 'w' || t === 'd' || t === 'c' || t === 's') odds = 0;
    else if (wood[k]) odds = wood[k] === 2 ? 84 : 60;
    else if (t === 'i') odds = patch > 0.6 ? 26 : 4;
    else if (t === 'f') odds = patch > 0.74 && height[k] < 30 ? 9 : 0;
    // Near the sea the wind keeps them down.
    else odds = patch > 0.64 ? (x < 52 ? 12 : 22) : 3;
    const r = roll(s, 100);
    s = r.seed;
    chars.push(r.value < odds && !beck[k] ? '1' : '0');
  }
  const taken = new Set<number>();
  for (const [x, y] of OUTCROPS) {
    let best = -1; let bd = 1e9;
    near(g, [[x, y], [x, y]], 4, (k, d) => { if ((ground[k] === 'i' || ground[k] === 'g') && !beck[k] && !taken.has(k) && d + (ground[k] === 'i' ? 0 : 1.5) < bd) { bd = d + (ground[k] === 'i' ? 0 : 1.5); best = k; } });
    if (best >= 0) for (const n of [best, ...around(g, best).slice(0, 2)]) if (ground[n] !== 'w' && ground[n] !== 'd' && ground[n] !== 'c' && !beck[n]) taken.add(n);
  }
  m.rocks = [...taken].sort((a, b) => a - b).map(n => [n, ROCK_LOADS]);
  for (const n of taken) chars[n] = '0';

  m.seats = SEATS.map(([x, y]) => {
    let best = -1; let bd = 1e9;
    near(g, [[x, y], [x, y]], 5, (k, d) => { if (d < bd && ground[k] === 'g' && !beck[k] && !taken.has(k) && slopeAt(m, k) <= 1) { const door = step(g, k, 1); if (door >= 0 && ground[door] === 'g' && !beck[door]) { bd = d; best = k; } } });
    return best;
  });
  m.hall = m.seats[0];
  for (const seat of m.seats) if (seat >= 0) { const y = Math.floor(seat / w); const x = (seat % w) + (y & 1) / 2; near(g, [[x, y], [x, y]], 5.2, k => { chars[k] = '0'; }); }
  m.trees = chars.join('');
  m.sum = checksum(m);
  return m;
}
