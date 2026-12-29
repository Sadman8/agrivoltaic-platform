import type { CropKind, CropZone, SiteLayout, Status } from '../types/platform';
import { openSpot, spotOf } from './cropLight';
import { CROPS } from './crops';
import {
  bestPlanting,
  concernFor,
  formatDay,
  growSeason,
  harvestOf,
  yearlyDay,
  type Season,
} from './growthModel';
import { LIMITS } from './limits';
import { evenRows, toRow } from './panels';

export interface Advice {
  status: Status;
  text: string;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** A tidy field with other row spacing, to see how much light one crop would get in it. */
function spacingForLight(kind: CropKind, planted: number, layout: SiteLayout, zone: CropZone): number | null {
  const usual = layout.tracker.pitch;
  const { height } = layout.rows[0] ?? { height: layout.tracker.hubHeight };
  for (let pitch = Math.floor(usual * 2 + 1) / 2; pitch <= LIMITS.rowSpacing[1]; pitch += 0.5) {
    const rows = evenRows(layout, pitch, height).map((r) => toRow(r, 1, layout.tracker));
    const season = growSeason(kind, spotOf({ ...layout, rows }, zone), planted);
    if (season.ready !== null && concernFor(kind, season) !== 'dark') return pitch;
  }
  return null;
}

/** What to change: the planting day if that solves it, or else the rows or the crop. */
function whatToDo(zone: CropZone, season: Season, layout: SiteLayout): string {
  if (zone.turn !== undefined) return 'Try another crop, another order or fewer crops in the year.';
  const kind = zone.plant;
  const spot = spotOf(layout, zone);
  const year = new Date(season.planted * 86_400_000).getUTCFullYear();
  const best = yearlyDay(bestPlanting(kind, spot), year);
  const better = growSeason(kind, spot, best);
  const replant = `Plant it around ${formatDay(best)} instead.`;
  if (concernFor(kind, better) === 'none') return replant;
  if (spot.covered > 0 && concernFor(kind, season) === 'dark') {
    const spacing = spacingForLight(kind, season.planted, layout, zone);
    if (spacing) return `Even rows ${spacing} m apart would give it enough, or grow a crop that needs less.`;
  }
  if (harvestOf(better) > harvestOf(season) + 0.08) return replant;
  return 'No other planting day here is much better, so try another crop.';
}

/** Says whether a crop gets what it needs in one season, and if not, what to do about it. */
export function adviceFor(zone: CropZone, season: Season, layout: SiteLayout): Advice {
  const kind = zone.plant;
  const spot = spotOf(layout, zone);
  const { dailyLightRange } = CROPS[kind];
  const concern = concernFor(kind, season);
  if (concern === 'none') {
    return { status: 'nominal', text: 'It gets enough light and warmth for a good harvest.' };
  }
  const open = harvestOf(growSeason(kind, openSpot(spot), season.planted));
  const less = spot.covered > 0 && open > 0 ? 1 - harvestOf(season) / open : 0;
  const problem = {
    never: 'It is too cold or too dark here for this crop to ripen.',
    cold: `Nights drop to about ${Math.round(season.coldestNight)} °C while it grows, which can kill it.`,
    dark: season.light >= dailyLightRange[0]
      ? `Too much shade for this crop: the panels keep away ${percent(1 - season.light / season.openLight)} of the light. Expect about ${percent(less)} less than in the open field.`
      : `Too little light: about ${Math.floor(season.light)} mol/m² a day, and it needs ${dailyLightRange[0]}.${
      less > 0.03 ? ` Expect ${percent(less)} less than in the open field.` : ''
    }`,
    hot: `Too hot for this crop. The heat costs about ${percent(season.heatLoss)} of the harvest.`,
  }[concern];
  return { status: 'warning', text: `${problem} ${whatToDo(zone, season, layout)}` };
}
