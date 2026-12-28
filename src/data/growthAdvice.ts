import type { CropKind, Status } from '../types/platform';
import { CROPS } from './crops';
import { LIMITS } from './fieldBuilder';
import {
  bestPlanting,
  concernFor,
  formatDay,
  growSeason,
  harvestOf,
  yearlyDay,
  type Place,
  type Season,
} from './growthModel';

export interface Advice {
  status: Status;
  text: string;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** The smallest row spacing, in metres, that gives a crop enough light; null if none does. */
function spacingForLight(kind: CropKind, planted: number, place: Place): number | null {
  const { tracker, origin } = place;
  for (let pitch = Math.floor(tracker.pitch * 2 + 1) / 2; pitch <= LIMITS.rowSpacing[1]; pitch += 0.5) {
    const season = growSeason(kind, true, planted, { origin, tracker: { ...tracker, pitch } });
    if (season.ready !== null && season.light >= CROPS[kind].dailyLightRange[0]) return pitch;
  }
  return null;
}

/** What to change: the planting day if that solves it, or else the rows or the crop. */
function whatToDo(kind: CropKind, underPanels: boolean, season: Season, place: Place): string {
  const year = new Date(season.planted * 86_400_000).getUTCFullYear();
  const best = yearlyDay(bestPlanting(kind, place), year);
  const better = growSeason(kind, underPanels, best, place);
  const replant = `Plant it around ${formatDay(best)} instead.`;
  if (concernFor(kind, better) === 'none') return replant;
  if (underPanels && concernFor(kind, season) === 'dark') {
    const spacing = spacingForLight(kind, season.planted, place);
    if (spacing) return `Rows ${spacing} m apart would give it enough, or grow a crop that needs less.`;
  }
  if (harvestOf(better) > harvestOf(season) + 0.08) return replant;
  return 'No other planting day here is much better, so try another crop.';
}

/** Says whether a crop gets what it needs in one season, and if not, what to do about it. */
export function adviceFor(
  kind: CropKind,
  underPanels: boolean,
  season: Season,
  place: Place,
): Advice {
  const { dailyLightRange } = CROPS[kind];
  const concern = concernFor(kind, season);
  if (concern === 'none') {
    return { status: 'nominal', text: 'It gets enough light and warmth for a good harvest.' };
  }
  const open = harvestOf(growSeason(kind, false, season.planted, place));
  const less = underPanels && open > 0 ? 1 - harvestOf(season) / open : 0;
  const problem = {
    never: 'It is too cold or too dark here for this crop to ripen.',
    cold: `Nights drop to about ${Math.round(season.coldestNight)} °C while it grows, which can kill it.`,
    dark: `Too little light: about ${Math.floor(season.light)} mol/m² a day, and it needs ${dailyLightRange[0]}.${
      less > 0.03 ? ` Expect ${percent(less)} less than in the open field.` : ''
    }`,
    hot: `Too hot for this crop. The heat costs about ${percent(season.heatLoss)} of the harvest.`,
  }[concern];
  return { status: 'warning', text: `${problem} ${whatToDo(kind, underPanels, season, place)}` };
}
