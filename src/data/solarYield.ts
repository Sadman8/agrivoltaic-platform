import { neighboursOf, rowAngles, shadeFromNeighbour } from '../geo/shadeModel';
import { sunFor } from '../geo/rowShape';
import { hiddenShare, meanSky, rowSkylines } from '../geo/skyline';
import { sunAtMoment, type SunState } from '../geo/sunPosition';
import type { Climate, LngLat, Running, SiteLayout } from '../types/platform';
import { airTemperature, irradianceAt, type Irradiance } from './weather';

/** What reaches the glass of a panel at some angle, and what it makes of it. */
export function onGlass(
  sun: SunState,
  light: Irradiance,
  airTempC: number,
  angle: number,
  /** Share of the glass in direct sunlight. */
  lit: number,
  /** Share of the sky that houses leave free. */
  sky = 1,
  /** Share of the light on open ground that the back of the panel turns into power as well. */
  back = 0,
  turn = 0,
): { watts: number; glassTemp: number; perKw: number } {
  /** Which way the row runs. */
  const facing = Math.max(0, sunFor(sun, turn).direction.x * Math.sin(angle) + sun.direction.y * Math.cos(angle));
  // Sunlight landing on the tilted panels, W/m2.
  const front = light.beam * facing * lit + ((light.diffuse * (1 + Math.cos(angle))) / 2) * sky;
  const watts = front + (light.direct + light.diffuse) * sky * back;
  const glassTemp = airTempC + watts * 0.028;
  const perKw = Math.max(0, (watts / 1000) * (1 - 0.0035 * (glassTemp - 25)) * 0.9);
  return { watts, glassTemp, perKw };
}

/** Light that farm soil and low crops throw back. */
const GROUND_BRIGHT = 0.2;
/** The back of a panel makes about this share of what its front would, frames and tubes counted. */
const BACK_WORKS = 0.68;

/**
 * Share of the light on open ground that the back of one row can use. Rows that stand close keep the
 * ground below them dark, so little comes back.
 */
export function backShare({ rows, tracker }: SiteLayout, i: number): number {
  if (!tracker.back) return 0;
  const { gap } = neighboursOf(rows)[i];
  const dark = 0.8 * Math.min(1, tracker.width / gap) * (1 - tracker.through);
  return GROUND_BRIGHT * BACK_WORKS * (1 - dark);
}

const turned = new WeakMap<SiteLayout, { key: string; layout: SiteLayout }>();

/**
 * The field with its rows held at the angles that the control panel gives them. The design itself
 * stays as it is.
 */
export function turnedTo(layout: SiteLayout, running: Running | null): SiteLayout {
  if (!running || !layout.rows.some((r) => r.id in running.held)) return layout;
  const before = turned.get(layout);
  if (before?.key === running.key) return before.layout;
  const rows = layout.rows.map((r) => (r.tilt === 'sun' && r.id in running.held ? { ...r, tilt: running.held[r.id] } : r));
  const held = { ...layout, rows };
  turned.set(layout, { key: running.key, layout: held });
  return held;
}

/** Power that each row makes for every kilowatt it is rated at, before dirt and faults. */
export function rowYields(
  sun: SunState,
  light: Irradiance,
  airTempC: number,
  layout: SiteLayout,
): { angles: number[]; perKw: number[] } {
  const { rows, tracker, site } = layout;
  const houses = rowSkylines(site.around, rows);
  const angles = rowAngles(sun, rows, tracker);
  const perKw = angles.map((angle, i) => {
    const lit = 1 - shadeFromNeighbour(sun, rows, angles, tracker.width, i);
    if (!houses) return onGlass(sun, light, airTempC, angle, lit, 1, backShare(layout, i), rows[i].turn).perKw;
    const sunny = lit * (1 - hiddenShare(houses[i], sun));
    return onGlass(sun, light, airTempC, angle, sunny, meanSky(houses[i]), backShare(layout, i), rows[i].turn).perKw;
  });
  return { angles, perKw };
}

interface Moment {
  month: number;
  sun: SunState;
  light: Irradiance;
  temp: number;
}

const DAY_MS = 86_400_000;
/** The year is worked out from every fifth day, half-hour by half-hour. */
const DAY_STEP = 5;
const STEP_MIN = 30;
/** Rows that are kept clean and in repair give about this share of what they could. */
const WELL_KEPT = 0.97;

const years = new Map<string, Moment[]>();

function yearOfSun(origin: LngLat, climate?: Climate): Moment[] {
  const key = `${origin.lat},${origin.lng},${climate?.key ?? ''}`;
  const known = years.get(key);
  if (known) return known;
  const list: Moment[] = [];
  for (let d = 2; d < 365; d += DAY_STEP) {
    const start = Date.UTC(2026, 0, 1 + d);
    const date = new Date(start).toISOString().slice(0, 10);
    const midnight = start - (origin.lng / 360) * DAY_MS;
    for (let min = 0; min < 1440; min += STEP_MIN) {
      const sun = sunAtMoment(midnight + min * 60_000, origin);
      if (sun.direction.y <= 0.01) continue;
      list.push({
        month: Number(date.slice(5, 7)) - 1,
        sun,
        light: irradianceAt(date, min, sun, climate),
        temp: airTemperature(date, min, origin.lat, climate),
      });
    }
  }
  if (years.size >= 8) years.delete(years.keys().next().value!);
  years.set(key, list);
  return list;
}

export interface YearlyPower {
  /** Kilowatt-hours in a year when every row is kept in repair. */
  total: number;
  months: number[];
  rows: Record<string, number>;
}

const known = new WeakMap<SiteLayout['rows'], { layout: SiteLayout; value: YearlyPower }>();

/** Electricity over a whole year. */
export function yearlyPower(layout: SiteLayout): YearlyPower {
  const { rows, site } = layout;
  const before = known.get(rows);
  const then = before?.layout.site;
  if (before && then?.climate === site.climate && then?.around === site.around) return before.value;
  neighboursOf(rows);
  const months = new Array<number>(12).fill(0);
  const sums = new Float64Array(rows.length);
  const hours = (STEP_MIN / 60) * DAY_STEP;
  for (const { month, sun, light, temp } of yearOfSun(site.origin, site.climate)) {
    const { perKw } = rowYields(sun, light, temp, layout);
    for (let i = 0; i < rows.length; i++) {
      const kwh = perKw[i] * rows[i].ratedKw * WELL_KEPT * hours;
      sums[i] += kwh;
      months[month] += kwh;
    }
  }
  const value = {
    total: months.reduce((a, b) => a + b, 0),
    months,
    rows: Object.fromEntries(rows.map((r, i) => [r.id, sums[i]])),
  };
  known.set(rows, { layout, value });
  return value;
}
