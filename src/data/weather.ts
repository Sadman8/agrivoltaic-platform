import type { SunState } from '../geo/sunPosition';

const DEG = Math.PI / 180;

/** Converts sunlight in W/m2 to plant-usable light (PAR) in umol/m2/s. */
export const PAR_PER_WATT = 2.02;

/** Repeatable pseudo-random number from 0 to 1, so the same date always gives the same weather. */
export function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Sky clearness: 1 is a cloudless sky, 0.35 is heavy cloud. */
export function clearness(date: string, minutes: number): number {
  const base = 0.74 + 0.26 * hash01(`sky${date}`);
  const phase = hash01(`phase${date}`) * 6.28;
  const drift = 0.07 * Math.sin(minutes / 41 + phase) + 0.04 * Math.sin(minutes / 13 + phase * 2);
  return Math.max(0.35, Math.min(1, base + drift));
}

export interface Irradiance {
  /** Direct sunlight on level ground, W/m2. */
  direct: number;
  /** Scattered sky light on level ground, W/m2. */
  diffuse: number;
  /** Direct sunlight on a surface facing the sun, W/m2. */
  beam: number;
}

/** Haurwitz clear-sky model, dimmed by clouds and split into direct and diffuse light. */
export function irradianceAt(date: string, minutes: number, sun: SunState): Irradiance {
  const up = sun.direction.y;
  if (up <= 0) return { direct: 0, diffuse: 0, beam: 0 };
  const clear = clearness(date, minutes);
  const total = 1098 * up * Math.exp(-0.057 / up) * clear;
  const directShare = 0.2 + 0.62 * ((clear - 0.35) / 0.65);
  const direct = total * directShare;
  return { direct, diffuse: total - direct, beam: Math.min(980, direct / Math.max(up, 0.05)) };
}

/** Nights get this much colder than the average of the day, and afternoons as much warmer, in °C. */
export const NIGHT_DROP = 7;

/**
 * Average temperature of one day. It follows the distance from the equator, with midsummer in
 * July in the north and in January in the south. Height above the sea is left out.
 */
export function meanTemperature(date: string, latitude: number): number {
  const day = Date.parse(`${date}T00:00:00Z`);
  const dayOfYear = (day - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000;
  const yearly = 27 - 0.00605 * latitude ** 2;
  const swing = 15 * (1 - Math.exp(-Math.abs(latitude) / 41));
  const warmestDay = latitude >= 0 ? 205 : 22;
  const seasonal = yearly + swing * Math.cos(((dayOfYear - warmestDay) / 365) * 360 * DEG);
  return seasonal + (clearness(date, 780) - 0.85) * 6;
}

export function airTemperature(date: string, minutes: number, latitude: number): number {
  const daily = NIGHT_DROP * Math.cos(((minutes / 60 - 15.5) / 24) * 360 * DEG);
  return meanTemperature(date, latitude) + daily;
}

export function humidity(date: string, minutes: number): number {
  const swing = Math.cos(((minutes / 60 - 15.5) / 24) * 360 * DEG);
  return Math.max(18, Math.min(96, 58 - 18 * swing - (clearness(date, 780) - 0.85) * 40));
}
