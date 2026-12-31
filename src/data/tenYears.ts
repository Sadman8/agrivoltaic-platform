import type { Climate, LngLat, SiteLayout } from '../types/platform';
import { climateFrom, nameOf, placeOf, type Reply, SERVICE } from './realWeather';
import { yearlyPower } from './solarYield';

/** What the panels would have made in each of the last ten full years, with the weather of that year. */

export const TEN = 10;
const KEY = 'agrivoltaic.tenyears';
/** Weather of more places than this is not kept, because browsers have little room. */
const MOST_PLACES = 3;

export interface WeatherYear {
  year: number;
  climate: Climate;
  /** Millimetres in the whole year. */
  rain: number;
  /** Average temperature in °C. */
  warm: number;
}

const isYear = (v: unknown): v is WeatherYear => {
  const y = v as WeatherYear | null;
  const full = (list: unknown) => Array.isArray(list) && list.length === 366 && list.every((n) => Number.isFinite(n));
  return !!y && Number.isInteger(y.year) && Number.isFinite(y.rain) && Number.isFinite(y.warm) && typeof y.climate?.key === 'string'
    && [y.climate.mean, y.climate.night, y.climate.swing, y.climate.clear].every(full);
};

function readAll(): Record<string, WeatherYear[]> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, list]) => Array.isArray(list) && list.length === TEN && list.every(isYear)));
  } catch {
    return {};
  }
}

const lastYear = () => new Date().getFullYear() - 1;

/** The ten years of a place when they were fetched before and are not outdated. */
export function knownYears(at: LngLat): WeatherYear[] | null {
  const list = readAll()[nameOf(at)];
  return list?.[TEN - 1].year === lastYear() ? list : null;
}

/** Cuts a long record into years. */
export function yearsFrom({ daily }: Reply, at: LngLat, first: number): WeatherYear[] {
  return Array.from({ length: TEN }, (_, k) => {
    const year = first + k;
    const from = daily.time.findIndex((t) => t.startsWith(String(year)));
    const next = daily.time.findIndex((t) => t.startsWith(String(year + 1)));
    const cut = <T,>(list: T[]) => list.slice(from, next < 0 ? undefined : next);
    if (from < 0) throw new Error(`No weather for ${year}`);
    const own = Object.fromEntries(Object.entries(daily).map(([name, list]) => [name, cut(list as unknown[])])) as unknown as Reply['daily'];
    const numbers = (list: (number | null)[]) => list.filter((v): v is number => v !== null);
    const warm = numbers(own.temperature_2m_mean);
    return {
      year,
      climate: climateFrom({ daily: own }, at, String(year)),
      rain: Math.round(numbers(own.precipitation_sum).reduce((a, b) => a + b, 0)),
      warm: Math.round((warm.reduce((a, b) => a + b, 0) / warm.length) * 10) / 10,
    };
  });
}

/** Asks for the weather. Only a rounded location is sent. */
export async function fetchYears(at: LngLat): Promise<WeatherYear[]> {
  const known = knownYears(at);
  if (known) return known;
  const last = lastYear();
  const { lat, lng } = placeOf(at);
  const query = new URLSearchParams({
    latitude: lat,
    longitude: lng,
    start_date: `${last - TEN + 1}-01-01`,
    end_date: `${last}-12-31`,
    daily: 'temperature_2m_mean,temperature_2m_min,temperature_2m_max,shortwave_radiation_sum,precipitation_sum',
    timezone: 'auto',
  });
  const reply = await fetch(`${SERVICE}?${query}`, { signal: AbortSignal.timeout(45_000) });
  if (!reply.ok) throw new Error(`The weather service answered ${reply.status}`);
  const list = yearsFrom((await reply.json()) as Reply, { lat: Number(lat), lng: Number(lng) }, last - TEN + 1);
  const { [nameOf(at)]: _, ...others } = readAll();
  const kept = Object.fromEntries([...Object.entries(others).slice(-(MOST_PLACES - 1)), [nameOf(at), list]]);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Without room it is asked for again next time.
  }
  return list;
}

export interface YearPower {
  year: number;
  kwh: number;
  months: number[];
  rain: number;
  warm: number;
}

export function powerIn(layout: SiteLayout, { year, climate, rain, warm }: WeatherYear): YearPower {
  // A list of its own, so that the usual year stays in memory.
  const { total, months } = yearlyPower({ ...layout, rows: [...layout.rows], site: { ...layout.site, climate } });
  return { year, kwh: total, months, rain, warm };
}

export interface TenYears {
  best: YearPower;
  worst: YearPower;
  mean: number;
  /** Nine of the ten years make at least this much. */
  sure: number;
}

export function summed(years: YearPower[]): TenYears {
  const order = [...years].sort((a, b) => a.kwh - b.kwh);
  return {
    worst: order[0],
    best: order[order.length - 1],
    mean: years.reduce((s, y) => s + y.kwh, 0) / years.length,
    sure: order[1].kwh,
  };
}
