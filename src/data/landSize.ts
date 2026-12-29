import { lngLatToGround } from '../geo/projection';
import { areaOf } from '../geo/shapes';
import type { LngLat } from '../types/platform';

/**
 * Land sizes as people in Bangladesh say them. A decimal (shotangsho) is a hundredth of an acre, a
 * bigha is counted as 33 decimals and a katha as a twentieth of a bigha. Some districts use others.
 */
export const DECIMAL = 40.4686;
export const BIGHA = 33 * DECIMAL;
export const KATHA = BIGHA / 20;

const few = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

export const formatBigha = (m2: number): string => `${few.format(m2 / BIGHA)} bigha`;

/** The same land in every measure, for a list. */
export const landSizes = (m2: number): [string, string][] => [
  ['Bigha', few.format(m2 / BIGHA)],
  ['Katha', few.format(m2 / KATHA)],
  ['Decimal', few.format(m2 / DECIMAL)],
  ['Hectares', few.format(m2 / 10_000)],
  ['Square metres', whole.format(m2)],
];

const middle = (list: number[]) => (Math.min(...list) + Math.max(...list)) / 2;

export const middleOf = (corners: LngLat[]): LngLat => ({
  lat: middle(corners.map((c) => c.lat)),
  lng: middle(corners.map((c) => c.lng)),
});

/** Size in square metres and the way around in metres of land drawn on the map. */
export function measure(corners: LngLat[]): { area: number; around: number } {
  if (corners.length < 2) return { area: 0, around: 0 };
  const at = middleOf(corners);
  const ground = corners.map((c) => lngLatToGround(c, at));
  const around = ground.reduce((sum, p, i) => {
    const q = ground[(i + 1) % ground.length];
    return sum + Math.hypot(q.x - p.x, q.z - p.z);
  }, 0);
  return { area: corners.length > 2 ? areaOf(ground) : 0, around: corners.length > 2 ? around : around / 2 };
}
