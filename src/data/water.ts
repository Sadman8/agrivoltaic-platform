import type { CropKind, CropZone, SiteLayout } from '../types/platform';
import { lightOn, openLightOn, openSpot, spotOf } from './cropLight';
import { dateOf, growSeason, yearlyDay } from './growthModel';
import { resultsOf } from './results';
import { dayOfYear, meanTemperature, PAR_PER_WATT, usualSwing } from './weather';

/**
 * How much water the crops need, from the methods of the FAO: how much a field of short grass would
 * use on that day, times a number for each crop and its age.
 */

const YEAR = 2026;
const DAYS = 365;
const START = yearlyDay('01-01', YEAR);
const DEG = Math.PI / 180;

/** Water use of a young, a full-grown and a ripe crop next to short grass (FAO paper 56, table 12). */
const USE: Record<CropKind, [young: number, full: number, ripe: number]> = {
  lettuce: [0.7, 1.0, 0.95],
  strawberry: [0.4, 0.85, 0.75],
  broccoli: [0.7, 1.05, 0.95],
  potato: [0.5, 1.15, 0.75],
  spinach: [0.7, 1.0, 0.95],
  bean: [0.5, 1.15, 0.9],
  rice: [1.05, 1.2, 0.9],
  tomato: [0.6, 1.15, 0.8],
  eggplant: [0.6, 1.05, 0.9],
  onion: [0.7, 1.05, 0.75],
  garlic: [0.7, 1.0, 0.7],
  // The table has no ginger or turmeric; these are its values for roots and tubers.
  ginger: [0.5, 1.1, 0.95],
  turmeric: [0.5, 1.1, 0.95],
};

/** Ages at which a crop starts to spread, is full-grown and starts to ripen. */
const AGES = [0.2, 0.45, 0.8];

/** Wet rice loses this much into the ground each day, and needs this much to fill the field, in mm. */
const SEEPS = 6;
const FILLING = 300;

/** The part of the water use that comes from sun rather than from warm, dry wind. Our own estimate. */
const FROM_SUN = 0.7;

export const WATER_SOURCES = [
  { name: 'FAO paper 56, crop water', url: 'https://www.fao.org/4/x0490e/x0490e0b.htm' },
  { name: 'FAO, irrigation water needs', url: 'https://www.fao.org/4/s2022e/s2022e08.htm' },
  { name: 'FAO, irrigation scheduling', url: 'https://www.fao.org/4/t7202e/t7202e08.htm' },
];

export type Method = 'drip' | 'sprinkler' | 'surface';
/** Share of the pumped water that reaches the roots. */
export const REACHES: Record<Method, number> = { drip: 0.9, sprinkler: 0.75, surface: 0.6 };

/** Water use of short grass on one day, in mm (Hargreaves). */
function grassUse(date: string, { origin, climate }: SiteLayout['site']): number {
  const j = dayOfYear(date) + 1;
  const lat = origin.lat * DEG;
  const tilt = 0.409 * Math.sin((2 * Math.PI * j) / 365 - 1.39);
  const near = 1 + 0.033 * Math.cos((2 * Math.PI * j) / 365);
  const sunset = Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(tilt))));
  const mj =
    ((24 * 60) / Math.PI) * 0.082 * near *
    (sunset * Math.sin(lat) * Math.sin(tilt) + Math.cos(lat) * Math.cos(tilt) * Math.sin(sunset));
  const warm = meanTemperature(date, origin.lat, climate) + 17.8;
  return Math.max(0, 0.0023 * warm * Math.sqrt(2 * usualSwing(date, climate)) * 0.408 * mj);
}

function cropUse(kind: CropKind, age: number): number {
  const [young, full, ripe] = USE[kind];
  const [spread, grown, ripens] = AGES;
  if (age <= spread) return young;
  if (age < grown) return young + ((full - young) * (age - spread)) / (grown - spread);
  if (age <= ripens) return full;
  return full + ((ripe - full) * (age - ripens)) / (1 - ripens);
}

export const monthOf = (day: number): number => new Date((START + day) * 86_400_000).getUTCMonth();
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Rain that crops can really use, for each month, in mm. Little rain dries up, much rain runs off. */
function usefulRain(rain: number[]): number[] {
  const months = new Array<number>(12).fill(0);
  for (let d = 0; d < DAYS; d++) months[monthOf(d)] += rain[d];
  return months.map((mm) => Math.max(0, mm > 75 ? 0.8 * mm - 25 : 0.6 * mm - 10));
}

export interface CropWater {
  id: string;
  zone: CropZone;
  /** Square metres of beds. */
  area: number;
  /** Water to pump in a whole season, in an average week and in the busiest week, in m3. */
  total: number;
  week: number;
  most: number;
  /** Month of the busiest week, from 0. */
  mostIn: number;
}

export interface WaterPlan {
  crops: CropWater[];
  /** Water to pump on each day of the year, in m3. */
  days: number[];
  /** The same for each month, and what rain gives; null while the rain is not known. */
  months: number[];
  rain: number[] | null;
  total: number;
  /** Water that the shade of the panels saves in a year. */
  saved: number;
  /** Water a day in the busiest week. */
  busiest: { perDay: number; month: number };
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** The seven days with the most water, going on from December into January. */
function busiestWeek(days: number[]): { sum: number; day: number } {
  let now = 0;
  for (let d = 0; d < 7; d++) now += days[d];
  let best = { sum: now, day: 3 };
  for (let d = 1; d < DAYS; d++) {
    now += days[(d + 6) % DAYS] - days[d - 1];
    if (now > best.sum + 1e-6) best = { sum: now, day: (d + 3) % DAYS };
  }
  return best;
}

const known = new WeakMap<SiteLayout, Map<Method, WaterPlan>>();

export function waterPlan(layout: SiteLayout, method: Method): WaterPlan {
  let plans = known.get(layout);
  if (!plans) known.set(layout, (plans = new Map()));
  const before = plans.get(method);
  if (before) return before;

  const { site } = layout;
  const grass = Array.from({ length: DAYS }, (_, d) => grassUse(dateOf(START + d), site));
  const useful = site.climate?.rain ? usefulRain(site.climate.rain) : null;
  const rainOn = (d: number) => (useful ? useful[monthOf(d)] / MONTH_DAYS[monthOf(d)] : 0);

  const field = new Array<number>(DAYS).fill(0);
  const months = new Array<number>(12).fill(0);
  const rain = new Array<number>(12).fill(0);
  let saved = 0;
  const crops = resultsOf(layout).crops.map(({ id, zone, area }): CropWater => {
    const spot = spotOf(layout, zone);
    const open = openSpot(spot);
    const season = growSeason(zone.plant, spot, yearlyDay(zone.planted, YEAR));
    const wet = zone.plant === 'rice';
    // Wet rice always stands in water, whatever the other crops get.
    const share = REACHES[wet ? 'surface' : method];
    const m3 = area / 1000 / share;
    const days = new Array<number>(DAYS).fill(0);
    const length = Math.min(DAYS, season.end - season.planted);
    for (let i = 0; i < length; i++) {
      const day = season.planted + i;
      const d = (day - START) % DAYS;
      const age = season.age[Math.min(i, season.age.length - 1)];
      const full = grass[d] * cropUse(zone.plant, age);
      const light = openLightOn(day, open);
      const kept = light > 0 ? Math.min(1, lightOn(day, spot) / light) : 1;
      const keptOpen = light > 0 ? Math.min(1, lightOn(day, open) / light) : 1;
      // The field is drained two weeks before the rice is cut.
      const extra = wet ? (i === 0 ? FILLING : 0) + (i < length - 14 ? SEEPS : 0) : 0;
      const useAt = (share: number) => full * (1 - FROM_SUN + FROM_SUN * share) + extra;
      const needs = useAt(kept);
      const fromSky = Math.min(needs, rainOn(d));
      const pump = (needs - fromSky) * m3;
      days[d] += pump;
      rain[monthOf(d)] += (fromSky * area) / 1000;
      saved += Math.max(0, useAt(keptOpen) - rainOn(d)) * m3 - pump;
    }
    const total = sum(days);
    const top = busiestWeek(days);
    days.forEach((v, d) => {
      field[d] += v;
      months[monthOf(d)] += v;
    });
    return { id, zone, area, total, week: (total / length) * 7, most: top.sum, mostIn: monthOf(top.day) };
  });
  const top = busiestWeek(field);
  const plan: WaterPlan = {
    crops,
    days: field,
    months,
    rain: useful ? rain : null,
    total: sum(field),
    saved,
    busiest: { perDay: top.sum / 7, month: monthOf(top.day) },
  };
  plans.set(method, plan);
  return plan;
}

/** Water to pump in the seven days from one day on, in m3. Days are counted from 1 January 1970. */
export function waterInWeek({ days }: WaterPlan, day: number): number {
  const first = dayOfYear(dateOf(day));
  let m3 = 0;
  for (let k = 0; k < 7; k++) m3 += days[(first + k) % DAYS];
  return m3;
}

/* The pump, its panels and the battery */

export interface PumpSetup {
  method: Method;
  /** Metres from the water up to the highest point it has to reach. */
  lift: number;
  /** Hours the pump runs in a day. */
  hours: number;
  /** Days in a row without sun that everything has to get through. */
  cloudy: number;
  /** What keeps the water going on those days. */
  store: 'tank' | 'battery';
  cameras: number;
  lights: number;
}

export const SETUP_LIMITS = {
  lift: [1, 100],
  hours: [1, 12],
  cloudy: [0, 7],
  cameras: [0, 40],
  lights: [0, 100],
} as const;

const USUAL: PumpSetup = { method: 'drip', lift: 12, hours: 5, cloudy: 2, store: 'tank', cameras: 2, lights: 4 };

export function pumpSetup(saved: unknown): PumpSetup {
  if (typeof saved !== 'object' || saved === null) return USUAL;
  const v = saved as Record<string, unknown>;
  const next = { ...USUAL };
  for (const key of ['lift', 'hours', 'cloudy', 'cameras', 'lights'] as const) {
    const n = v[key];
    const [low, high] = SETUP_LIMITS[key];
    if (typeof n === 'number' && n >= low && n <= high) next[key] = n;
  }
  if (typeof v.method === 'string' && Object.hasOwn(REACHES, v.method)) next.method = v.method as Method;
  if (v.store === 'battery') next.store = 'battery';
  return next;
}

/** What small things use. Common values; look at the label of the real ones. */
export const LOADS = { camera: 8, light: 15, box: 10, lightHours: 11 };
/** Pump and motor together turn this much of the power into lifted water. */
export const PUMP_GIVES = 0.45;
/** Share of what panels should make that is left after dust, heat and cables. */
const PANELS_GIVE = 0.75;
/** Share of a battery that may be used, times what it gives back. */
const BATTERY_GIVES = 0.8 * 0.95;

export interface PumpSize {
  /** Litres a minute. */
  flow: number;
  /** Power of the pump motor, in kW. */
  motor: number;
  /** Energy on a day in the busiest week, in kWh. */
  pumpDay: number;
  /** Panels for the pump alone, in kW. */
  pumpPanels: number;
  /** Energy a day for cameras, lights and the control box, and panels for them. */
  smallDay: number;
  smallPanels: number;
  battery: number;
  /** Water to keep for days without sun, in m3; zero when a battery does it. */
  tank: number;
  /** How many panels of the kind on this field that makes, or null without panels. */
  count: number | null;
  /** Power of the field's own panels on a day in the busiest month, in kWh. */
  ownDay: number;
}

/** Hours of full sun a day in each month: the light of the day packed together. */
function sunHours(layout: SiteLayout): number[] {
  const { origin, climate } = layout.site;
  const spot = openSpot({ origin, climate });
  const list = new Array<number>(12).fill(0);
  for (let d = 0; d < DAYS; d++) list[monthOf(d)] += openLightOn(START + d, spot) / PAR_PER_WATT / 3.6;
  return list.map((v, m) => v / MONTH_DAYS[m]);
}

export function pumpSize(layout: SiteLayout, plan: WaterPlan, setup: PumpSetup): PumpSize {
  const { perDay, month } = plan.busiest;
  const kwhFor = (m3: number) => (m3 * setup.lift * 9.81) / 3600 / PUMP_GIVES;
  const sun = sunHours(layout);
  const weakest = Math.max(0.3, Math.min(...sun));
  const pumpDay = kwhFor(perDay);
  const pumpPanels = Math.max(
    ...plan.months.map((m3, m) => {
      const day = m === month ? perDay : m3 / MONTH_DAYS[m];
      return kwhFor(day) / (Math.max(0.3, sun[m]) * PANELS_GIVE);
    }),
  );
  const { camera, light, box, lightHours } = LOADS;
  const smallDay = ((setup.cameras * camera + box) * 24 + setup.lights * light * lightHours) / 1000;
  const smallPanels = smallDay / (weakest * PANELS_GIVE);
  const pumpStore = setup.store === 'battery' ? pumpDay * setup.cloudy : 0;
  const { kw, panels, months } = resultsOf(layout);
  return {
    flow: (perDay * 1000) / (setup.hours * 60),
    motor: pumpDay / setup.hours,
    pumpDay,
    pumpPanels,
    smallDay,
    smallPanels,
    // Half a day more than the days without sun, for the night before them.
    battery: (smallDay * (setup.cloudy + 0.5) + pumpStore) / BATTERY_GIVES,
    tank: setup.store === 'tank' ? perDay * setup.cloudy : 0,
    count: panels ? Math.ceil((pumpPanels + smallPanels) / (kw / panels)) : null,
    ownDay: months[month] / MONTH_DAYS[month],
  };
}

/** Water in m3, or in litres when it is little. */
export const formatWater = (m3: number): string =>
  m3 < 1
    ? `${Math.round(m3 * 100) * 10} litres`
    : `${m3 < 10 ? m3.toFixed(1) : Number(m3.toPrecision(3)).toLocaleString('en')} m³`;

export const formatHours = (hours: number): string => {
  const minutes = Math.round((hours * 60) / 5) * 5;
  if (minutes < 60) return `${Math.max(5, minutes)} min`;
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
};
