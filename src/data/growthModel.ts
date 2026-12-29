import type { CropKind, CropZone, ZoneGrowth } from '../types/platform';
import { lightOn, openLightOn, type Spot } from './cropLight';
import { CROPS } from './crops';
import { SHADE_GROUP, shadeResponse } from './shadeResponse';
import { meanTemperature, nightTemperature } from './weather';

/**
 * Grows each crop one day at a time. Warmth moves it on in age, light builds its size, and heat
 * takes some of the harvest away. What the shade of the panels does comes from field trials.
 */

const DAY_MS = 86_400_000;
/** A crop that is not ripe by now never will be before its next planting date. */
const LONGEST_SEASON = 300;
/** Panels shade the air too. Under half a roof of them it stays about this much cooler, in °C. */
const COOLER_UNDER_PANELS = 1;
const SMALLEST = 0.08;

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

/**
 * Growth in the open for one day's light, from 0 to 1. The first light counts most: a crop reaches
 * 80% at the bottom of the range it likes, and more light adds less and less.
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
  /** Average daily light until harvest, in mol/m2, here and without panels. */
  light: number;
  openLight: number;
  /** Share of the harvest lost to the shade of the panels; below zero when shade helps. */
  shadeLoss: number;
  /** Share of the harvest lost to heat. */
  heatLoss: number;
  /** The coldest night until harvest, in °C. */
  coldestNight: number;
}

export function growSeason(kind: CropKind, spot: Spot, planted: number): Season {
  const key = `${kind},${planted}`;
  const known = spot.notes.get(key) as Season | undefined;
  if (known) return known;
  const { origin, climate } = spot;
  const cooler = COOLER_UNDER_PANELS * Math.min(1, spot.covered / 0.5);

  const { dailyLightRange, warmth, heat, daysToHarvest, pickDays } = CROPS[kind];
  const age = [0];
  const mass = [0];
  let lightSum = 0;
  let openSum = 0;
  let sunny = 0;
  let cool = 0;
  let coldestNight = Infinity;
  let day = planted;
  while (age[age.length - 1] < 1 && day < planted + LONGEST_SEASON) {
    const date = dateOf(day);
    const mol = lightOn(day, spot);
    const open = spot.shade ? openLightOn(day, spot) : mol;
    const temp = meanTemperature(date, origin.lat, climate) - cooler;
    const warm = Math.max(0, Math.min(1, (temp - warmth[0]) / (warmth[1] - warmth[0])));
    const tooHot = Math.max(0, Math.min(1, (temp - heat[0]) / (heat[1] - heat[0])));
    const bright = lightResponse(open, dailyLightRange[0]);
    const kept = open > 0 ? shadeResponse(SHADE_GROUP[kind], 1 - mol / open) : 1;
    const fed = bright * kept;

    const before = age[age.length - 1];
    // Plants in the shade are also a little later.
    const now = Math.min(1, before + (warm * (0.65 + 0.35 * fed)) / daysToHarvest);
    const step = buildUp(now) - buildUp(before);
    const gain = step * fed;
    sunny += step * bright;
    age.push(now);
    mass.push(mass[mass.length - 1] + gain * (1 - 0.75 * tooHot));
    cool += gain;
    lightSum += mol;
    openSum += open;
    coldestNight = Math.min(coldestNight, nightTemperature(date, origin.lat, climate));
    day++;
  }

  const ready = age[age.length - 1] >= 1 ? day : null;
  const season: Season = {
    planted,
    ready,
    end: day + (ready === null ? 0 : pickDays),
    age,
    mass,
    light: lightSum / (age.length - 1),
    openLight: openSum / (age.length - 1),
    shadeLoss: sunny > 0 ? 1 - cool / sunny : 0,
    heatLoss: cool > 0 ? 1 - mass[mass.length - 1] / cool : 0,
    coldestNight,
  };
  spot.notes.set(key, season);
  return season;
}

/** Width of the plants on one day of the season, from 0 to 1. Leaves spread before they fill up. */
export const sizeAt = (season: Season, day: number): number =>
  Math.max(SMALLEST, Math.sqrt(season.mass[Math.min(day, season.mass.length - 1)]));

export const harvestOf = (season: Season): number =>
  season.ready === null ? 0 : season.mass[season.mass.length - 1];

export type Concern = 'none' | 'never' | 'cold' | 'dark' | 'hot';

/** Losing more than this share of the harvest to shade or heat is worth a warning. */
const WORTH_A_WARNING = 0.25;

/** The main thing that holds a crop back in this season. */
export function concernFor(kind: CropKind, season: Season): Concern {
  const { coldestNight, dailyLightRange } = CROPS[kind];
  if (season.ready === null) return 'never';
  if (season.coldestNight < coldestNight) return 'cold';
  if (season.light < dailyLightRange[0] || season.shadeLoss > WORTH_A_WARNING) return 'dark';
  return season.heatLoss > WORTH_A_WARNING ? 'hot' : 'none';
}

/** The 1st and 15th of every month: the planting dates offered in the app. */
export const PLANTING_DATES = Array.from({ length: 24 }, (_, i) => {
  const month = String(Math.floor(i / 2) + 1).padStart(2, '0');
  return `${month}-${i % 2 ? '15' : '01'}`;
});

/** Of two dates with much the same harvest, the one with fewer days in the beds is better. */
const DAY_IN_BEDS = 0.0003;

/** The planting date that gives the biggest harvest on this ground. */
export function bestPlanting(kind: CropKind, spot: Spot): string {
  const key = `best ${kind}`;
  const known = spot.notes.get(key) as string | undefined;
  if (known) return known;
  let best = PLANTING_DATES[0];
  let most = -Infinity;
  for (const monthDay of PLANTING_DATES) {
    const season = growSeason(kind, spot, yearlyDay(monthDay, 2026));
    const cold = concernFor(kind, season) === 'cold' ? 0.5 : 0;
    const score = harvestOf(season) - cold - (season.age.length - 1) * DAY_IN_BEDS;
    if (score > most) {
      most = score;
      best = monthDay;
    }
  }
  spot.notes.set(key, best);
  return best;
}

/** The season a crop is in on one day: the one that began on its latest planting date. */
export function seasonOn(
  zone: Pick<CropZone, 'plant' | 'planted'>,
  day: number,
  spot: Spot,
): Season {
  const year = new Date(day * DAY_MS).getUTCFullYear();
  const thisYear = yearlyDay(zone.planted, year);
  const planted = thisYear > day ? yearlyDay(zone.planted, year - 1) : thisYear;
  return growSeason(zone.plant, spot, planted);
}

const BARE_NDVI = 0.15;

/** How a crop stands on one day, for the readings and the drawings. */
export function growthOn(zone: CropZone, date: string, spot: Spot): ZoneGrowth {
  const today = dayNumber(date);
  const season = seasonOn(zone, today, spot);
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
