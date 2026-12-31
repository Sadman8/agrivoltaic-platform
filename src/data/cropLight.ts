import {
  LOW_SUN_DEG,
  meanSkyView,
  neighboursOf,
  shadedShare,
  trackerAngle,
} from '../geo/shadeModel';
import { bedSkylines, hiddenShare, meanSky } from '../geo/skyline';
import { areaWithin, slabCorners } from '../geo/rowShape';
import { sunAtMoment, type SunState } from '../geo/sunPosition';
import type { Climate, CropZone, LngLat, PanelRow, SiteLayout } from '../types/platform';
import { irradianceAt, PAR_PER_WATT } from './weather';

/**
 * How much light each crop gets on every day of the year. Shade changes slowly with the seasons,
 * so it is worked out for every tenth day and the days between are blended.
 */

const DAY_MS = 86_400_000;
const STEPS = 48;
const STEP_MIN = 1440 / STEPS;
const SHADE_DAYS = 37;
const DEG = Math.PI / 180;
const TO_MOL = (PAR_PER_WATT * STEP_MIN * 60) / 1e6;
/** Rows further than this from a crop hardly ever shade it, in metres. */
const SHADOW_REACH = 45;

/** One piece of ground with its own light: a crop below its panels, or the open field. */
export interface Spot {
  origin: LngLat;
  climate: Climate | undefined;
  /** Share of direct sun kept away, for each sample day and half-hour; null in the open. */
  shade: Float32Array | null;
  /** Share of sky light that arrives. */
  sky: number;
  /** Share of the ground that lies straight below panels. */
  covered: number;
  /** The same ground without panels, when houses shade that too. */
  open?: Spot;
  /** Results that depend on this light, kept so they are worked out once. */
  notes: Map<string, unknown>;
}

interface SunDay {
  /** Direct light for each half-hour, in W/m2. */
  direct: Float32Array;
  /** Sum over the day. */
  diffuse: number;
  /** All light on open ground over the day, in mol/m2. */
  open: number;
}

function forgetOldest<V>(map: Map<string, V>, most: number): void {
  if (map.size > most) map.delete(map.keys().next().value!);
}

const placeKey = (origin: LngLat, climate?: Climate) => `${origin.lat},${origin.lng},${climate?.key ?? ''}`;

const sunDays = new Map<string, Map<number, SunDay>>();

function sunDay(day: number, origin: LngLat, climate?: Climate): SunDay {
  const key = placeKey(origin, climate);
  let days = sunDays.get(key);
  if (!days) {
    days = new Map();
    sunDays.set(key, days);
    forgetOldest(sunDays, 12);
  }
  const known = days.get(day);
  if (known) return known;
  const date = new Date(day * DAY_MS).toISOString().slice(0, 10);
  // Midnight by the sun, so the steps cover one whole day at any longitude.
  const midnight = day * DAY_MS - (origin.lng / 360) * DAY_MS;
  const direct = new Float32Array(STEPS);
  let diffuse = 0;
  for (let s = 0; s < STEPS; s++) {
    const sun = sunAtMoment(midnight + s * STEP_MIN * 60_000, origin);
    const light = irradianceAt(date, s * STEP_MIN, sun, climate);
    diffuse += light.diffuse;
    if (sun.altitudeDeg < LOW_SUN_DEG) diffuse += light.direct;
    else direct[s] = light.direct;
  }
  const open = (direct.reduce((a, b) => a + b, 0) + diffuse) * TO_MOL;
  const value = { direct, diffuse, open };
  days.set(day, value);
  return value;
}

const sunTables = new Map<string, (SunState | null)[]>();

/** The sun on every sample day and half-hour; null while it is too low to matter. */
function sunTable(origin: LngLat): (SunState | null)[] {
  const key = placeKey(origin);
  const known = sunTables.get(key);
  if (known) return known;
  const table: (SunState | null)[] = [];
  for (let d = 0; d < SHADE_DAYS; d++) {
    const midnight = Date.UTC(2026, 0, 5 + d * 10) - (origin.lng / 360) * DAY_MS;
    for (let s = 0; s < STEPS; s++) {
      const sun = sunAtMoment(midnight + s * STEP_MIN * 60_000, origin);
      table.push(sun.altitudeDeg < LOW_SUN_DEG - 2 ? null : sun);
    }
  }
  sunTables.set(key, table);
  forgetOldest(sunTables, 12);
  return table;
}

const byContent = new Map<string, Map<string, Spot>>();
const byLayout = new WeakMap<SiteLayout, Map<string, Spot>>();
const openSpots = new Map<string, Spot>();

const rowText = (r: PanelRow) => `${r.center.x},${r.center.z},${r.height},${r.bays},${r.tilt},${r.turn}`;

function spotsOf(layout: SiteLayout): Map<string, Spot> {
  const known = byLayout.get(layout);
  if (known) return known;
  const { site, rows, zones, tracker } = layout;
  const { origin, climate, around } = site;
  const beds = zones.map((z) => z.strips.map((s) => `${s.minX},${s.maxX},${s.minZ},${s.maxZ}`).join('_'));
  const key = `${placeKey(origin, climate)}|${around?.key ?? ''}|${tracker.width},${tracker.through}|${rows.map(rowText).join(';')}|${beds.join(';')}`;
  let spots = byContent.get(key);
  if (!spots) {
    spots = new Map();
    const table = sunTable(origin);
    const beside = neighboursOf(rows);
    const { width } = tracker;
    const near = zones.map((zone) => {
      const b = zone.bounds;
      return rows.flatMap((r, i) => {
        const reach = r.turn ? Math.abs(Math.sin(r.turn * DEG)) * (r.length / 2) : 0;
        const away = Math.max(b.minX - r.center.x, r.center.x - b.maxX, 0) - reach;
        return away < SHADOW_REACH ? [i] : [];
      });
    });
    const houses = zones.map((zone) => bedSkylines(around, zone.strips));
    const dark = () => new Float32Array(table.length).fill(1);
    const shades = zones.map((_, i) => (near[i].length || houses[i].length ? dark() : null));
    const opens = houses.map((list) => (list.length ? dark() : null));
    const nearRows = near.map((list) => list.map((i) => rows[i]));
    const nearAngles = near.map((list) => new Float64Array(list.length));
    table.forEach((sun, t) => {
      if (!sun) return;
      const angles = rows.map((r, i) =>
        r.tilt === 'sun' ? trackerAngle(sun, beside[i].gap, tracker, r.turn) : r.tilt * DEG,
      );
      zones.forEach((zone, k) => {
        const shade = shades[k];
        if (!shade) return;
        near[k].forEach((r, n) => (nearAngles[k][n] = angles[r]));
        const hidden = hiddenShare(houses[k], sun);
        const open = opens[k];
        if (open) open[t] = hidden;
        const below = shadedShare(zone.strips, sun, nearRows[k], nearAngles[k], tracker);
        shade[t] = 1 - (1 - below) * (1 - hidden);
      });
    });
    zones.forEach((zone, k) => {
      const besideHouses = meanSky(houses[k]);
      const sky = meanSkyView(zone.strips, nearRows[k], tracker) * besideHouses;
      const place = { origin, climate, covered: 0 };
      const open: Spot | undefined = opens[k]
        ? { ...place, shade: opens[k], sky: besideHouses, notes: new Map() }
        : undefined;
      if (open) open.open = open;
      spots!.set(zone.id, {
        origin,
        climate,
        shade: shades[k],
        sky,
        covered: coverage(zone, rows, width) * (1 - tracker.through),
        open,
        notes: new Map(),
      });
    });
    byContent.set(key, spots);
    forgetOldest(byContent, 40);
  }
  byLayout.set(layout, spots);
  return spots;
}

function coverage(zone: CropZone, rows: PanelRow[], width: number): number {
  let covered = 0;
  let total = 0;
  for (const s of zone.strips) {
    total += (s.maxX - s.minX) * (s.maxZ - s.minZ);
    for (const row of rows) {
      const { center, length } = row;
      if (row.turn) {
        covered += areaWithin(slabCorners(row, width), s);
        continue;
      }
      const x = Math.min(s.maxX, center.x + width / 2) - Math.max(s.minX, center.x - width / 2);
      const z = Math.min(s.maxZ, center.z + length / 2) - Math.max(s.minZ, center.z - length / 2);
      if (x > 0 && z > 0) covered += x * z;
    }
  }
  return total ? covered / total : 0;
}

/** The light on one crop of a field. */
export const spotOf = (layout: SiteLayout, zone: Pick<CropZone, 'id'>): Spot =>
  spotsOf(layout).get(zone.id)!;

/** The same place without any panels. */
export function openSpot({ origin, climate, open }: Pick<Spot, 'origin' | 'climate' | 'open'>): Spot {
  if (open) return open;
  const key = placeKey(origin, climate);
  let spot = openSpots.get(key);
  if (!spot) {
    spot = { origin, climate, shade: null, sky: 1, covered: 0, notes: new Map() };
    openSpots.set(key, spot);
    forgetOldest(openSpots, 30);
  }
  return spot;
}

/** Plant light over one whole day on the same ground without panels, in mol/m2. */
export const openLightOn = (day: number, spot: Spot): number =>
  sunDay(day, spot.origin, spot.climate).open;

/** Share of the light on one day that houses keep away, from 0 to 1. */
export const lostToHouses = (day: number, { open }: Spot): number =>
  open ? 1 - lightOn(day, open) / (openLightOn(day, open) || 1) : 0;

/** Plant light over one whole day, in mol/m2. Days are counted from 1 January 1970. */
export function lightOn(day: number, spot: Spot): number {
  const { direct, diffuse } = sunDay(day, spot.origin, spot.climate);
  let sum = diffuse * spot.sky;
  if (!spot.shade) {
    for (let s = 0; s < STEPS; s++) sum += direct[s];
    return sum * TO_MOL;
  }
  const year = new Date(day * DAY_MS).getUTCFullYear();
  const at = Math.max(0, Math.min(SHADE_DAYS - 1, (day - Date.UTC(year, 0, 5) / DAY_MS) / 10));
  const a = Math.min(SHADE_DAYS - 2, Math.floor(at));
  const blend = at - a;
  for (let s = 0; s < STEPS; s++) {
    if (!direct[s]) continue;
    const before = spot.shade[a * STEPS + s];
    const after = spot.shade[(a + 1) * STEPS + s];
    sum += direct[s] * (1 - before - (after - before) * blend);
  }
  return sum * TO_MOL;
}
