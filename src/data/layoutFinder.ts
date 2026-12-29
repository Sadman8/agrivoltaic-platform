import type { RowSetup, SiteLayout } from '../types/platform';
import { withRows } from './design';
import { evenRows, ROW_LIMITS } from './panels';
import { closestTried, resultsOf, type LandScore } from './results';

/** Tries many heights and distances between rows, and picks the one that suits a person best. */

export interface Trial {
  spacing: number;
  height: number;
  rows: RowSetup[];
  kwh: number;
  /** Harvest as a share of the same field without panels. */
  harvest: number;
  /** Crops that get too little light. */
  dark: number;
  land: LandScore;
}

/** Row distances from as close as these panels can stand up to 12 metres. */
const spacingsFor = (layout: SiteLayout) => {
  const first = closestTried(layout);
  return Array.from({ length: (12 - first) * 2 + 1 }, (_, i) => first + i * 0.5);
};
const HEIGHTS = Array.from({ length: 6 }, (_, i) => ROW_LIMITS.height[0] + i * 0.5);
/** Tall posts cost more, so a metre of height has to win at least this much. */
const HEIGHT_COST = 0.01;

/** Works in short bursts, so the app stays usable, and reports how far it is from 0 to 1. */
export async function tryLayouts(
  layout: SiteLayout,
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<Trial[]> {
  const trials: Trial[] = [];
  const spacings = spacingsFor(layout);
  let rest = performance.now();
  for (const [i, spacing] of spacings.entries()) {
    for (const [j, height] of HEIGHTS.entries()) {
      const rows = evenRows(layout, spacing, height);
      if (rows.length) {
        const { kwh, harvestShare, dark, land } = resultsOf(withRows(layout, rows));
        trials.push({ spacing, height, rows, kwh, harvest: harvestShare ?? 0, dark, land });
      }
      if (performance.now() - rest < 24) continue;
      onProgress((i * HEIGHTS.length + j + 1) / (spacings.length * HEIGHTS.length));
      await new Promise((resolve) => setTimeout(resolve));
      if (signal.aborted) return [];
      rest = performance.now();
    }
  }
  return trials;
}

/**
 * The best trial for someone who cares this much about power: 0 is harvest only, 1 is power only.
 * Both sides count as a share of the best that is possible here.
 */
export function bestOf(trials: Trial[], power: number): Trial | null {
  const mostKwh = Math.max(...trials.map((t) => t.kwh), 1);
  const mostHarvest = Math.max(...trials.map((t) => t.harvest), 0.01);
  let best: Trial | null = null;
  let top = -Infinity;
  for (const t of trials) {
    const score =
      (t.kwh / mostKwh) ** power * (t.harvest / mostHarvest) ** (1 - power) -
      HEIGHT_COST * (t.height - ROW_LIMITS.height[0]);
    if (score > top) {
      top = score;
      best = t;
    }
  }
  return best;
}
