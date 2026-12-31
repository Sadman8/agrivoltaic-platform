import { sunAtMoment } from '../geo/sunPosition';
import type { Climate, LngLat } from '../types/platform';
import { readClimates, writeClimates } from './savedFields';
import { clearSky } from './weather';

/**
 * Past weather from Open-Meteo, a free service that needs no account. Only a rounded location is
 * sent, and only after a person asks for real weather.
 */

export const SERVICE = 'https://archive-api.open-meteo.com/v1/archive';
const YEARS = 5;
const DAYS = 366;
const DAY_MS = 86_400_000;

export const WEATHER_SOURCE = { name: 'Open-Meteo.com', url: 'https://open-meteo.com/' };

const climates = readClimates();

/** About one kilometre: close enough for weather, and it does not give away the exact field. */
export const placeOf = ({ lat, lng }: LngLat) => ({ lat: lat.toFixed(2), lng: lng.toFixed(2) });
export const nameOf = (at: LngLat) => {
  const { lat, lng } = placeOf(at);
  return `${lat},${lng}`;
};

/** Weather for a place if it was fetched before. */
export const knownClimate = (at: LngLat): Climate | undefined => climates[nameOf(at)];

export interface Reply {
  daily: {
    time: string[];
    temperature_2m_mean: (number | null)[];
    temperature_2m_min: (number | null)[];
    temperature_2m_max: (number | null)[];
    shortwave_radiation_sum: (number | null)[];
    precipitation_sum: (number | null)[];
  };
}

/** Averages a list around the year with the days next to each day, so single days do not stand out. */
function smooth(list: number[], reach: number): number[] {
  return list.map((_, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += list[(i + k + DAYS) % DAYS];
    return sum / (reach * 2 + 1);
  });
}

/** Sunlight on a cloudless day, in MJ/m2. */
function clearDay(day: number, at: LngLat): number {
  let sum = 0;
  for (let min = 0; min < 1440; min += 10) {
    sum += clearSky(sunAtMoment(day * DAY_MS + min * 60_000, at).direction.y) * 600;
  }
  return sum / 1e6;
}

export function climateFrom({ daily }: Reply, at: LngLat, years: string): Climate {
  const sums = { mean: new Array<number>(DAYS).fill(0), swing: new Array<number>(DAYS).fill(0), sun: new Array<number>(DAYS).fill(0), night: new Array<number>(DAYS).fill(0), rain: new Array<number>(DAYS).fill(0) };
  const counts = new Array<number>(DAYS).fill(0);
  const n = daily.time.length;
  for (let i = 0; i < n; i++) {
    const mean = daily.temperature_2m_mean[i];
    const min = daily.temperature_2m_min[i];
    const max = daily.temperature_2m_max[i];
    const sun = daily.shortwave_radiation_sum[i];
    if (mean === null || min === null || max === null || sun === null) continue;
    const date = daily.time[i];
    const start = Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`);
    const d = (Date.parse(`${date}T00:00:00Z`) - start) / DAY_MS;
    let coldest = min;
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) {
      coldest = Math.min(coldest, daily.temperature_2m_min[k] ?? coldest);
    }
    sums.mean[d] += mean;
    sums.swing[d] += (max - min) / 2;
    sums.sun[d] += sun;
    sums.night[d] += coldest;
    sums.rain[d] += daily.precipitation_sum[i] ?? 0;
    counts[d]++;
  }
  if (counts.slice(0, 365).some((c) => c === 0)) throw new Error('The weather record has gaps');
  // The last day exists only in leap years.
  if (!counts[365]) {
    counts[365] = counts[364];
    for (const list of Object.values(sums)) list[365] = list[364];
  }
  const average = (list: number[]) => list.map((v, i) => v / counts[i]);
  const first = Date.UTC(2024, 0, 1) / DAY_MS;
  const clear = average(sums.sun).map((mj, i) => {
    const most = clearDay(first + i, at);
    return most > 0.2 ? Math.min(1, mj / most) : 0.5;
  });
  const round = (list: number[], digits: number) => list.map((v) => Number(v.toFixed(digits)));
  return {
    key: `${nameOf(at)} ${years}`,
    years,
    mean: round(smooth(average(sums.mean), 2), 1),
    night: round(average(sums.night), 1),
    swing: round(smooth(average(sums.swing), 2), 1),
    clear: round(smooth(clear, 2), 3),
    rain: round(smooth(average(sums.rain), 3), 1),
  };
}

/** Fetches the last five full years for a place and keeps the result in this browser. */
export async function fetchClimate(at: LngLat): Promise<Climate> {
  const known = knownClimate(at);
  if (known?.rain) return known;
  const last = new Date().getFullYear() - 1;
  const first = last - YEARS + 1;
  const { lat, lng } = placeOf(at);
  const query = new URLSearchParams({
    latitude: lat,
    longitude: lng,
    start_date: `${first}-01-01`,
    end_date: `${last}-12-31`,
    daily: 'temperature_2m_mean,temperature_2m_min,temperature_2m_max,shortwave_radiation_sum,precipitation_sum',
    timezone: 'auto',
  });
  const reply = await fetch(`${SERVICE}?${query}`, { signal: AbortSignal.timeout(30_000) });
  if (!reply.ok) throw new Error(`The weather service answered ${reply.status}`);
  const climate = climateFrom((await reply.json()) as Reply, { lat: Number(lat), lng: Number(lng) }, `${first} to ${last}`);
  climates[nameOf(at)] = climate;
  writeClimates(climates);
  return climate;
}
