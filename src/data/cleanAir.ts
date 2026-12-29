import type { SiteLayout } from '../types/platform';

/**
 * How much CO2 the power of a field keeps out of the air: what the same power from the grid gives
 * off, less what making the panels gave off. In grams of CO2 for one kilowatt-hour, everything counted.
 */
const GRID: Record<'bangladesh' | 'spain' | 'world', { grams: number; name: string }> = {
  bangladesh: { grams: 696, name: 'Bangladesh' },
  spain: { grams: 154, name: 'Spain' },
  world: { grams: 458, name: 'the world' },
};
export const GRID_YEAR = 2025;
/** Middle value for large solar plants (IPCC, 2014). Newer panels give off less. */
export const PANELS_GRAMS = 48;
/** Kilograms of CO2 from burning one litre of diesel. */
const DIESEL = 2.68;

export const CO2_SOURCES = [
  { name: 'Ember and Our World in Data, CC BY', url: 'https://ourworldindata.org/grapher/carbon-intensity-electricity' },
  { name: 'IPCC, 2014, annex III', url: 'https://www.ipcc.ch/site/assets/uploads/2018/02/ipcc_wg3_ar5_annex-iii.pdf' },
];

/** The clock of a field tells its country well enough for this. */
export function gridOf({ timeZone }: Pick<SiteLayout['site'], 'timeZone'>): { grams: number; name: string } {
  if (timeZone === 'Asia/Dhaka') return GRID.bangladesh;
  return timeZone === 'Europe/Madrid' ? GRID.spain : GRID.world;
}

export interface CleanAir {
  /** Tonnes of CO2 a year. */
  tonnes: number;
  /** Litres of diesel that give off as much. */
  diesel: number;
  grid: { grams: number; name: string };
}

export function cleanAir(site: Pick<SiteLayout['site'], 'timeZone'>, kwh: number): CleanAir {
  const grid = gridOf(site);
  const kg = (kwh * Math.max(0, grid.grams - PANELS_GRAMS)) / 1000;
  return { tonnes: kg / 1000, diesel: kg / DIESEL, grid };
}

export const formatTonnes = (t: number): string =>
  t < 1 ? `${Math.round(t * 100) * 10} kg` : `${(t < 100 ? Number(t.toPrecision(2)) : Number(t.toPrecision(3))).toLocaleString('en')} tonnes`;
