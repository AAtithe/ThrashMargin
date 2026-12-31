/**
 * The parts of the game that are not fetched with it (later.tsx): what most people do not see in their first evening, and what nobody sees
 * before he asks for it. `ahead` says which are worth having in the house beforehand, so that nobody waits for a battle. The first load has
 * a budget (scripts/size.mjs): import one of these from its own file anywhere else, and it comes with the first page again.
 */
import type { GameState } from '../sim/types';
import { soundChoice } from '../game/soundchoice';
import { fetchHosts } from '../game/hosted';
import { fetchWing } from '../hooks/wings';
import { mayNeed } from '../sim/wings';
import { later } from './later';

const manor = () => import('./Manor');
const valley = () => import('./Valley');
const guard = () => import('./Guard');
const road = () => import('./March');

export const ManorPanel = later(() => manor().then(m => m.ManorPanel), 'panel', 'Opening the manor’s book');
export const AccountSheet = later(() => manor().then(m => m.AccountSheet), 'over', 'Sending for the reeve');
export const Household = later(() => manor().then(m => m.Household), 'panel', 'Asking at the door');
export const ValleyPanel = later(() => valley().then(m => m.ValleyPanel), 'panel', 'Looking over the valley');
export const HoldingPanel = later(() => valley().then(m => m.HoldingPanel), 'panel', 'Asking whose land it is');
export const GuardPanel = later(() => guard().then(m => m.GuardPanel), 'panel', 'Calling the constable');
export const WarBuilding = later(() => guard().then(m => m.WarBuilding), 'nowhere', '');
export const WarStrip = later(() => import('./War').then(m => m.WarStrip), 'nowhere', '');
export const Reckoning = later(() => import('./War').then(m => m.Reckoning), 'nowhere', '');
export const ChapterClose = later(() => import('./Close').then(m => m.ChapterClose), 'over', 'Closing the chapter');
export const GuidedTour = later(() => import('./GuidedTour').then(m => m.GuidedTour), 'nowhere', '');
export const WarTour = later(() => import('./WarTour').then(m => m.WarTour), 'nowhere', '');
export const Succession = later(() => import('./Succession').then(m => m.Succession), 'over', 'There is news from the hall');
export const LastAccountPage = later(() => import('./LastAccount').then(m => m.LastAccountPage), 'over', 'Making up the last account');
const piel = () => import('./Piel');
export const LandingPage = later(() => piel().then(m => m.LandingPage), 'over', 'There is news from Furness');
export const PielAccountPage = later(() => piel().then(m => m.PielAccountPage), 'over', 'Making up the last account');
export const PielOffer = later(() => import('./PielOffer').then(m => m.PielOffer), 'nowhere', '');
export const MusterPage = later(() => road().then(m => m.MusterPage), 'over', 'Calling the muster');
export const MarchPage = later(() => road().then(m => m.MarchPage), 'over', 'Taking the road');
export const EndingPage = later(() => road().then(m => m.EndingPage), 'over', 'Waiting for word');
export const FieldScreen = later(() => import('./FieldScreen').then(m => m.default), 'window', 'Coming to the field');
const asking = () => import('./Asking');
export const QuestionCard = later(() => asking().then(m => m.QuestionCard), 'over', 'Somebody is at the door');
export const ChapterQuestion = later(() => asking().then(m => m.ChapterQuestion), 'over', 'Somebody is at the door');
export const Waiting = later(() => asking().then(m => m.Waiting), 'nowhere', '');
export const YearsBetween = later(() => import('./YearsBetween').then(m => m.YearsBetween), 'page', 'Reading what was written down');
export const OldWords = later(() => import('./OldWords').then(m => m.OldWords), 'nowhere', '');
const match = () => import('./Match');
export const StandingBox = later(() => match().then(m => m.StandingBox), 'nowhere', '');
export const MatchWhen = later(() => match().then(m => m.MatchWhen), 'nowhere', '');
export const MatchPanel = later(() => match().then(m => m.MatchPanel), 'panel', 'Reckoning up the valley');
export const MatchEnd = later(() => match().then(m => m.MatchEnd), 'over', 'Reckoning up the valley');
export const MatchValley = later(() => import('./MatchLand').then(m => m.MatchValley), 'panel', 'Looking over the valley');
export const MatchHolding = later(() => import('./MatchLand').then(m => m.MatchHolding), 'panel', 'Asking whose land it is');
export const MatchTour = later(() => import('./MatchTour').then(m => m.MatchTour), 'nowhere', '');
export const Sound = later(() => import('./Sound').then(m => m.Sound), 'nowhere', '');

/** Chapters from which a field may be fought, and from which the road to Bosworth may be taken. */
const FIELDS_FROM = 6;
const ROAD_FROM = 7;
/** What this dale may ask for before long, in the order it is likely to. */
export function ahead(s: GameState): (() => Promise<unknown>)[] {
  const chapter = s.saga?.chapter ?? 0;
  return [
    // Rules before pages: a dale whose rules are late stands still (hooks/wings.ts).
    ...mayNeed(s).map(n => () => fetchWing(n)),
    QuestionCard.fetch, ChapterQuestion.fetch, Waiting.fetch,
    ...(soundChoice().on ? [Sound.fetch] : []),
    ...(s.setup.manor ? [ManorPanel.fetch] : []),
    ...(s.rivals ? [StandingBox.fetch, MatchWhen.fetch, MatchPanel.fetch, MatchValley.fetch, MatchHolding.fetch, MatchEnd.fetch, MatchTour.fetch] : s.realm ? [ValleyPanel.fetch] : []),
    ...(s.setup.conflict ? [WarStrip.fetch, Reckoning.fetch, fetchHosts, GuardPanel.fetch, WarTour.fetch] : []),
    OldWords.fetch,
    Sound.fetch,
    ...(s.saga ? [ChapterClose.fetch, YearsBetween.fetch] : []),
    ...(s.family && chapter > 1 ? [Succession.fetch] : []),
    ...(chapter >= FIELDS_FROM ? [FieldScreen.fetch] : []),
    ...(chapter > ROAD_FROM ? [PielOffer.fetch] : []),
    ...(s.saga?.coda ? [LandingPage.fetch] : []),
    ...(chapter >= ROAD_FROM ? [MusterPage.fetch, LastAccountPage.fetch] : []),
  ];
}
