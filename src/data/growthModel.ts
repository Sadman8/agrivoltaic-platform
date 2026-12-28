import { SKY_VIEW_UNDER_PANELS, shadedFraction, trackerAngle } from '../geo/shadeModel';
import { sunAtMoment } from '../geo/sunPosition';
import type { CropKind, CropZone, LngLat, TrackerSpec, ZoneGrowth } from '../types/platform';
import { CROPS } from './crops';
import { irradianceAt, meanTemperature, NIGHT_DROP, PAR_PER_WATT } from './weather';

/**
 * Grows each crop one day at a time. Warmth moves it on in age, light builds its size, and heat
 * takes some of the harvest away.
 */

const DAY_MS = 86_400_000;
const STEP_MIN = 30;
/** A crop that is not ripe by now never will be before its next planting date. */
const LONGEST_SEASON = 300;
/** Panels shade the air too, so it stays about this much cooler underneath, in °C. */
const COOLER_UNDER_PANELS = 1;
const SMALLEST = 0.08;
/** The beds run this much further than the panel rows, counting both ends, in metres. */
const BEYOND_ROWS = 2;

/** The parts of a field that decide how much light its crops get. */
export interface Place {
  origin: LngLat;
  tracker: TrackerSpec;
}

/** Days are counted from 1 January 1970, which makes adding and comparing them easy. */
export const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
export const dateOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const formatDay = (day: number): string => longDate.format(day * DAY_MS);

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const formatDayShort = (day: number): string => shortDate.format(day * DAY_MS);

/** A yearly date such as "05-01", as a day in one year. */
export function yearlyDay(monthDay: string, year: number): number {
  const [month, day] = monthDay.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

interface DayLight {
  /** Plant light over the whole day, in mol/m2. */
  open: number;
  under: number;
}

const lightByPlace = new Map<string, Map<number, DayLight>>();
const seasons = new Map<string, Season>();
const bestDates = new Map<string, string>();

const keyOf = ({ origin, tracker }: Place) => `${origin.lat},${origin.lng},${tracker.pitch},${tracker.hubHeight}`;

/** Forgets the oldest results once there are many, as when someone types in the field form. */
function remember<K, V>(map: Map<K, V>, key: K, value: V, most: number): V {
  if (map.size >= most) map.delete(map.keys().next().value!);
  map.set(key, value);
  return value;
}

function lightOn(day: number, place: Place, key: string): DayLight {
  const days = lightByPlace.get(key) ?? remember(lightByPlace, key, new Map<number, DayLight>(), 60);
  const known = days.get(day);
  if (known) return known;

  const { origin, tracker } = place;
  const date = dateOf(day);
  // Midnight by the sun, so the steps cover one whole day at any longitude.
  const midnight = day * DAY_MS - (origin.lng / 360) * DAY_MS;
  const beds = tracker.length + BEYOND_ROWS;
  const sky = (tracker.length * SKY_VIEW_UNDER_PANELS + BEYOND_ROWS) / beds;
  let open = 0;
  let under = 0;
  for (let min = 0; min < 1440; min += STEP_MIN) {
    const sun = sunAtMoment(midnight + min * 60_000, origin);
    if (sun.direction.y <= 0) continue;
    const { direct, diffuse } = irradianceAt(date, min, sun);
    // A low sun pushes the shadows along the beds, so one end of each bed lies in full sun.
    const slide = Math.abs((tracker.hubHeight * sun.direction.z) / sun.direction.y);
    const reach = Math.max(0, Math.min(tracker.length, tracker.length + BEYOND_ROWS / 2 - slide));
    const shaded = shadedFraction(sun, trackerAngle(sun, tracker), tracker) * (reach / beds);
    open += direct + diffuse;
    under += direct * (1 - shaded) + diffuse * sky;
  }
  const toMol = (PAR_PER_WATT * STEP_MIN * 60) / 1e6;
  const light = { open: open * toMol, under: under * toMol };
  days.set(day, light);
  return light;
}

/**
 * Growth for one day's light, from 0 to 1. The first light counts most: a crop reaches 80% at the
 * bottom of the range it likes, and more light adds less and less.
 */
function lightResponse(mol: number, enough: number): number {
  return 1 - Math.exp((-1.609 * Math.max(0, mol - 2)) / (enough - 2));
}

/** Share of a full crop put on by a given age: slow, then fast, then slow again. */
const buildUp = (age: number) => age * age * (3 - 2 * age);

export interface Season {
  planted: number;
  /** First day of harvest, or null if the crop never gets that far. */
  ready: number | null;
  /** The beds are bare again from this day on. */
  end: number;
  /** Age (0 planted, 1 ready) and share of a full crop, for each day since planting. */
  age: number[];
  mass: number[];
  /** Average daily light until harvest, in mol/m2. */
  light: number;
  /** Share of the harvest lost to heat. */
  heatLoss: number;
  /** The coldest night until harvest, in °C. */
  coldestNight: number;
}

export function growSeason(
  kind: CropKind,
  underPanels: boolean,
  planted: number,
  place: Place,
): Season {
  const placeKey = keyOf(place);
  const key = `${placeKey},${kind},${underPanels},${planted}`;
  const known = seasons.get(key);
  if (known) return known;

  const { dailyLightRange, warmth, heat, daysToHarvest, pickDays } = CROPS[kind];
  const age = [0];
  const mass = [0];
  let lightSum = 0;
  let cool = 0;
  let coldestNight = Infinity;
  let day = planted;
  while (age[age.length - 1] < 1 && day < planted + LONGEST_SEASON) {
    const light = lightOn(day, place, placeKey);
    const mol = underPanels ? light.under : light.open;
    const mean = meanTemperature(dateOf(day), place.origin.lat);
    const temp = mean - (underPanels ? COOLER_UNDER_PANELS : 0);
    const warm = Math.max(0, Math.min(1, (temp - warmth[0]) / (warmth[1] - warmth[0])));
    const tooHot = Math.max(0, Math.min(1, (temp - heat[0]) / (heat[1] - heat[0])));
    const fed = lightResponse(mol, dailyLightRange[0]);

    const before = age[age.length - 1];
    // Plants in the shade are also a little later.
    const now = Math.min(1, before + (warm * (0.65 + 0.35 * fed)) / daysToHarvest);
    const gain = (buildUp(now) - buildUp(before)) * fed;
    age.push(now);
    mass.push(mass[mass.length - 1] + gain * (1 - 0.75 * tooHot));
    cool += gain;
    lightSum += mol;
    coldestNight = Math.min(coldestNight, mean - NIGHT_DROP);
    day++;
  }

  const ready = age[age.length - 1] >= 1 ? day : null;
  return remember(
    seasons,
    key,
    {
      planted,
      ready,
      end: day + (ready === null ? 0 : pickDays),
      age,
      mass,
      light: lightSum / (age.length - 1),
      heatLoss: cool > 0 ? 1 - mass[mass.length - 1] / cool : 0,
      coldestNight,
    },
    3000,
  );
}

/** Width of the plants on one day of the season, from 0 to 1. Leaves spread before they fill up. */
export const sizeAt = (season: Season, day: number): number =>
  Math.max(SMALLEST, Math.sqrt(season.mass[Math.min(day, season.mass.length - 1)]));

export const harvestOf = (season: Season): number =>
  season.ready === null ? 0 : season.mass[season.mass.length - 1];

export type Concern = 'none' | 'never' | 'cold' | 'dark' | 'hot';

/** The main thing that holds a crop back in this season. */
export function concernFor(kind: CropKind, season: Season): Concern {
  const { coldestNight, dailyLightRange } = CROPS[kind];
  if (season.ready === null) return 'never';
  if (season.coldestNight < coldestNight) return 'cold';
  if (season.light < dailyLightRange[0]) return 'dark';
  return season.heatLoss > 0.25 ? 'hot' : 'none';
}

/** The 1st and 15th of every month: the planting dates offered in the app. */
export const PLANTING_DATES = Array.from({ length: 24 }, (_, i) => {
  const month = String(Math.floor(i / 2) + 1).padStart(2, '0');
  return `${month}-${i % 2 ? '15' : '01'}`;
});

/** The planting date that gives the biggest harvest under the panels at this place. */
export function bestPlanting(kind: CropKind, place: Place): string {
  const key = `${keyOf(place)},${kind}`;
  const known = bestDates.get(key);
  if (known) return known;
  let best = PLANTING_DATES[0];
  let most = -Infinity;
  for (const monthDay of PLANTING_DATES) {
    const season = growSeason(kind, true, yearlyDay(monthDay, 2026), place);
    const score = harvestOf(season) - (concernFor(kind, season) === 'cold' ? 0.5 : 0);
    if (score > most + 0.005) {
      most = score;
      best = monthDay;
    }
  }
  return remember(bestDates, key, best, 200);
}

/** The season a crop is in on one day: the one that began on its latest planting date. */
export function seasonOn(
  zone: Pick<CropZone, 'plant' | 'underPanels' | 'planted'>,
  day: number,
  place: Place,
): Season {
  const year = new Date(day * DAY_MS).getUTCFullYear();
  const thisYear = yearlyDay(zone.planted, year);
  const planted = thisYear > day ? yearlyDay(zone.planted, year - 1) : thisYear;
  return growSeason(zone.plant, zone.underPanels, planted, place);
}

const BARE_NDVI = 0.15;

/** How a crop stands on one day, for the readings and the drawings. */
export function growthOn(zone: CropZone, date: string, place: Place): ZoneGrowth {
  const today = dayNumber(date);
  const season = seasonOn(zone, today, place);
  const facts = CROPS[zone.plant];
  const day = today - season.planted;
  if (today >= season.end) {
    const stage = season.ready === null ? 'Did not ripen' : 'Harvested';
    return { standing: false, stage, day, age: 0, size: 0, cover: 0, fading: 0, ndvi: BARE_NDVI };
  }
  const i = Math.min(day, season.age.length - 1);
  const age = season.age[i];
  const ripe = season.ready !== null && today >= season.ready;
  const size = sizeAt(season, i);
  const cover = Math.min(1, size ** 1.2);
  const fading = facts.diesBack ? Math.max(0, (age - 0.88) / 0.12) : 0;
  let stage = ripe ? facts.ripe : '';
  if (!ripe) for (const [from, name] of facts.stages) if (age >= from) stage = name;
  return {
    standing: true,
    stage,
    day,
    age,
    size,
    cover,
    fading,
    ndvi: BARE_NDVI + (zone.ndvi - BARE_NDVI) * cover * (1 - fading * 0.6),
  };
}
