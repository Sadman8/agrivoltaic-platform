import { areaWithin } from '../geo/rowShape';
import { rectArea } from '../geo/shapes';
import type { CropZone, FreeArea, FreeKind, SiteLayout } from '../types/platform';

/** Places in a field where no panels may stand, and what they take from the crops. */

export const FREE_KINDS: FreeKind[] = ['open', 'path', 'pond', 'tree', 'house'];
export const MOST_FREE = 30;

export const FREE_NAMES: Record<FreeKind, string> = {
  open: 'No panels, crops grow',
  path: 'Path',
  pond: 'Pond',
  tree: 'Trees',
  house: 'House or shed',
};

/** Colours on the map and in the plan. */
export const FREE_COLORS: Record<FreeKind, string> = {
  open: '#e7d27a',
  path: '#c9bfa9',
  pond: '#4b8fb8',
  tree: '#3f7a3a',
  house: '#b58a6a',
};

export const takesCrops = ({ kind }: FreeArea): boolean => kind !== 'open';

/** Square metres of beds of one crop, without the ground that ponds, paths and houses take. */
export function bedArea({ strips }: Pick<CropZone, 'strips'>, { free }: SiteLayout['site']): number {
  const lost = (free ?? []).filter(takesCrops);
  return strips.reduce((sum, s) => sum + Math.max(0, rectArea(s) - lost.reduce((t, f) => t + areaWithin(f.shape, s), 0)), 0);
}
