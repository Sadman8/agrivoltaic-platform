import { rectArea } from '../geo/shapes';
import type { CropKind, Prices, SiteLayout } from '../types/platform';
import { openSpot, spotOf } from './cropLight';
import { CROP_KINDS } from './crops';
import { bestPlanting, concernFor, growSeason, harvestOf, yearlyDay, type Concern, type Season } from './growthModel';

/** Every crop the app knows, tried under the panels of one field on its own best planting day. */
export interface CropTrial {
  kind: CropKind;
  season: Season;
  concern: Concern;
  /** Share of the harvest this crop gives here without panels, from 0 to 1; null if it never ripens. */
  share: number | null;
  /** Kilograms and money left for one square metre and one harvest. */
  kg: number;
  money: number;
}

const YEAR = 2026;

export function tryCrops(layout: SiteLayout, prices: Prices): CropTrial[] {
  // The beds of the largest crop stand for all beds with panels.
  const beds = layout.zones.filter((z) => z.underPanels);
  if (!beds.length) return [];
  const size = (z: (typeof beds)[number]) => z.strips.reduce((s, r) => s + rectArea(r), 0);
  const zone = beds.reduce((a, b) => (size(b) > size(a) ? b : a));
  const spot = spotOf(layout, zone);
  const open = openSpot(spot);
  return CROP_KINDS.map((kind) => {
    const season = growSeason(kind, spot, yearlyDay(bestPlanting(kind, spot), YEAR));
    const without = harvestOf(growSeason(kind, open, yearlyDay(bestPlanting(kind, open), YEAR)));
    const harvest = harvestOf(season);
    const { price, yield: most, cost } = prices.crops[kind];
    const kg = harvest * most;
    return {
      kind,
      season,
      concern: concernFor(kind, season),
      share: without > 0 && season.ready !== null ? harvest / without : null,
      kg,
      money: kg * price - cost,
    };
  });
}

export type Order = 'money' | 'harvest';

/** The best first. Crops that die of cold or never ripen come last. */
export function inOrder(trials: CropTrial[], order: Order): CropTrial[] {
  const bad = (t: CropTrial) => (t.concern === 'never' ? 2 : t.concern === 'cold' ? 1 : 0);
  const value = (t: CropTrial) => (order === 'money' ? t.money : (t.share ?? 0));
  return [...trials].sort((a, b) => bad(a) - bad(b) || value(b) - value(a));
}
