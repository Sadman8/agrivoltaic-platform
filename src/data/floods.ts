import { groundToLngLat } from '../geo/projection';
import type { GroundPoint, LngLat } from '../types/platform';
import { boundsOf, isInside } from '../geo/shapes';
import { squaresOf } from './squareFiles';

/**
 * How often there was water at a place in past years. The numbers come from the Global Surface Water
 * data of the European Commission's Joint Research Centre, made from satellite pictures of 1984 to
 * 2024: the share of years in which water came back. The files in `public/water` hold the average for
 * every square of about 130 metres, in steps of 4%.
 */
export const FLOOD_SOURCE = {
  name: 'EC JRC/Google',
  url: 'https://global-surface-water.appspot.com/',
  years: '1984 to 2024',
};

/** One step in the files stands for this share of the years. */
export const FLOOD_STEP = 0.04;

export interface FloodHistory {
  /** Share of the years with water, averaged over the field, from 0 to 1. */
  share: number;
  /** The wettest square of the field. */
  worst: number;
  level: 'none' | 'some' | 'often' | 'most';
}

/** Null when nothing is known, for example outside Bangladesh. */
export async function floodsAt(at: LngLat, outline: GroundPoint[]): Promise<FloodHistory | null> {
  const b = boundsOf(outline);
  const squares = await squaresOf(
    'water',
    groundToLngLat({ x: b.minX, z: b.maxZ }, at),
    groundToLngLat({ x: b.maxX, z: b.minZ }, at),
  );
  let sum = 0;
  let n = 0;
  let worst = 0;
  // Spots every few metres, so squares count for as much as the field covers of them.
  const step = Math.max(6, (b.maxX - b.minX) / 24);
  for (let x = b.minX + step / 2; x < b.maxX; x += step) {
    for (let z = b.minZ + step / 2; z < b.maxZ; z += step) {
      if (!isInside(outline, x, z)) continue;
      const p = groundToLngLat({ x, z }, at);
      const value = squares.read([p.lng, p.lat]);
      if (value === null) continue;
      sum += value * FLOOD_STEP;
      worst = Math.max(worst, value * FLOOD_STEP);
      n++;
    }
  }
  if (!n) return null;
  const share = sum / n;
  const level = share < 0.04 ? 'none' : share < 0.2 ? 'some' : share < 0.55 ? 'often' : 'most';
  return { share, worst, level };
}

export function floodText({ share, worst, level }: FloodHistory): string {
  const percent = Math.round(share * 100);
  if (level === 'none') {
    return worst >= 0.12
      ? 'Almost no water here in past years, but one side of the field was wet at times.'
      : 'Satellites saw almost no water here in past years.';
  }
  if (level === 'some') return `Water stood here in some years: about ${percent}% of them.`;
  if (level === 'often') return `Water often stood here: in about ${percent}% of the years.`;
  return `Water stood here in most years: about ${percent}% of them. This is not a good place for panels and crops.`;
}
