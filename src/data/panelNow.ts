import { shadedSide, shadeFromNeighbour } from '../geo/shadeModel';
import { hiddenShare, meanSky, rowSkylines } from '../geo/skyline';
import { siteClock, siteTimeToIso, sunAt } from '../geo/sunPosition';
import type { PanelRow, Running, SiteLayout } from '../types/platform';
import { conditionsOf, isEast } from './panelHealth';
import { backShare, onGlass, rowYields, turnedTo } from './solarYield';
import { airTemperature, irradianceAt } from './weather';

/** Everything worked out for one panel at one moment. */
export interface PanelNow {
  watts: number;
  /** Sunlight on the glass, in W/m2. */
  light: number;
  /** Share of the glass in the shade of the next row or of a house, from 0 to 1. */
  shade: number;
  glassTemp: number;
}

export function panelNow(
  iso: string,
  field: SiteLayout,
  running: Running | null,
  rowId: string,
  panel: number,
): PanelNow {
  const layout = turnedTo(field, running);
  const { site, rows, tracker } = layout;
  const i = rows.findIndex((r) => r.id === rowId);
  const { date, minutes } = siteClock(iso, site.timeZone);
  const sun = sunAt(iso, site.origin);
  const light = irradianceAt(date, minutes, sun, site.climate);
  const temp = airTemperature(date, minutes, site.origin.lat, site.climate);
  const { angles } = rowYields(sun, light, temp, layout);
  const share = shadeFromNeighbour(sun, rows, angles, tracker.width, i);
  // Shade creeps over the glass from one side, so one of the two panels gets it first.
  const first = shadedSide(sun, rows, angles, i) === (isEast(panel) ? 'east' : 'west');
  const beside = first ? Math.min(1, share * 2) : Math.max(0, share * 2 - 1);
  const houses = rowSkylines(site.around, rows)?.[i] ?? [];
  const shade = 1 - (1 - beside) * (1 - hiddenShare(houses, sun));
  const { watts, glassTemp, perKw } = onGlass(sun, light, temp, angles[i], 1 - shade, meanSky(houses), backShare(layout, i), rows[i].turn);
  const original = field.rows.find((r) => r.id === rowId)!;
  const { health } = conditionsOf(site.id, original, running?.washed.includes(rowId))[panel - 1];
  const kept = running?.off.includes(rowId) || running?.parts[rowId]?.includes(Math.floor((panel - 1) / 2)) ? 0 : 1 - (running?.dust[rowId] ?? 0);
  return { watts: kept * ((perKw * original.ratedKw) / original.moduleCount) * 1000 * health, light: watts, shade, glassTemp };
}

const DAY_STEP = 20;
let lastDay: { key: string; rows: PanelRow[]; perKw: Record<string, number> } | null = null;

/** Kilowatt-hours that each kilowatt of a row makes on one whole day. */
export function rowDay(date: string, field: SiteLayout, running: Running | null): Record<string, number> {
  const { site } = field;
  const key = `${date},${JSON.stringify(running?.held)},${site.climate?.key ?? ''},${site.around?.key ?? ''}`;
  if (lastDay && lastDay.key === key && lastDay.rows === field.rows) return lastDay.perKw;
  const layout = turnedTo(field, running);
  const sums = new Float64Array(layout.rows.length);
  const midnight = Date.parse(siteTimeToIso(date, 0, site.timeZone));
  for (let min = 0; min < 1440; min += DAY_STEP) {
    const iso = new Date(midnight + min * 60_000).toISOString();
    const sun = sunAt(iso, site.origin);
    if (sun.direction.y <= 0.01) continue;
    const { perKw } = rowYields(
      sun,
      irradianceAt(date, min, sun, site.climate),
      airTemperature(date, min, site.origin.lat, site.climate),
      layout,
    );
    perKw.forEach((v, i) => (sums[i] += (v * DAY_STEP) / 60));
  }
  const perKw = Object.fromEntries(layout.rows.map((r, i) => [r.id, sums[i]]));
  lastDay = { key, rows: field.rows, perKw };
  return perKw;
}
