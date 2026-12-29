import { formatClock, siteClock } from '../geo/sunPosition';
import type { LngLat } from '../types/platform';
import { nameOf, placeOf } from './realWeather';

/**
 * The weather of the coming week from Open-Meteo. Like the past weather it gets only a rounded
 * location, and is asked for the first time when a person presses the button.
 */

const SERVICE = 'https://api.open-meteo.com/v1/forecast';
const KEY = 'agrivoltaic.forecast';
/** A forecast older than this is fetched again, in ms. */
export const STALE = 3 * 3_600_000;

export interface Forecast {
  fetched: string;
  /** Hours on the clock of the field, as "2026-05-01T06:00". */
  time: string[];
  temp: number[];
  humidity: number[];
  rain: number[];
  gust: number[];
}

export interface ForecastDay {
  date: string;
  min: number;
  max: number;
  mean: number;
  rain: number;
  gust: number;
  hours: { temp: number; humidity: number }[];
}

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null;
const numbers = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

function isForecast(v: unknown): v is Forecast {
  if (!isObject(v) || typeof v.fetched !== 'string' || !Array.isArray(v.time) || !v.time.length) return false;
  const n = v.time.length;
  return v.time.every((t) => typeof t === 'string') && [v.temp, v.humidity, v.rain, v.gust].every((l) => numbers(l, n));
}

export function readForecasts(): Record<string, Forecast> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return isObject(saved)
      ? (Object.fromEntries(Object.entries(saved).filter(([, v]) => isForecast(v))) as Record<string, Forecast>)
      : {};
  } catch {
    return {};
  }
}

export function writeForecasts(list: Record<string, Forecast>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // It is fetched again next time.
  }
}

export const forecastKey = (at: LngLat): string => nameOf(at);

export async function fetchForecast(at: LngLat, timeZone: string): Promise<Forecast> {
  const { lat, lng } = placeOf(at);
  const query = new URLSearchParams({
    latitude: lat,
    longitude: lng,
    hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m',
    forecast_days: '7',
    wind_speed_unit: 'kmh',
    timezone: timeZone,
  });
  const reply = await fetch(`${SERVICE}?${query}`, { signal: AbortSignal.timeout(20_000) });
  if (!reply.ok) throw new Error(`The weather service answered ${reply.status}`);
  const { hourly: h } = (await reply.json()) as { hourly: Record<string, unknown> };
  // The last hours can still be empty; they are left out.
  const full = (h.time as string[]).map((_, i) =>
    ['temperature_2m', 'relative_humidity_2m', 'precipitation', 'wind_gusts_10m'].every(
      (k) => typeof (h[k] as unknown[])[i] === 'number',
    ),
  );
  const keep = <T>(list: unknown) => (list as T[]).filter((_, i) => full[i]);
  const forecast: Forecast = {
    fetched: new Date().toISOString(),
    time: keep(h.time),
    temp: keep(h.temperature_2m),
    humidity: keep(h.relative_humidity_2m),
    rain: keep(h.precipitation),
    gust: keep(h.wind_gusts_10m),
  };
  if (!isForecast(forecast)) throw new Error('The weather service sent an empty forecast');
  return forecast;
}

/** The days from today on. Days with hours missing are left out. */
export function daysOf(f: Forecast, today: string): ForecastDay[] {
  const byDay = new Map<string, number[]>();
  f.time.forEach((t, i) => {
    const date = t.slice(0, 10);
    if (date >= today) byDay.set(date, [...(byDay.get(date) ?? []), i]);
  });
  return [...byDay].flatMap(([date, list]) => {
    if (list.length < 20) return [];
    const temps = list.map((i) => f.temp[i]);
    return [{
      date,
      min: Math.min(...temps),
      max: Math.max(...temps),
      mean: temps.reduce((s, v) => s + v, 0) / temps.length,
      rain: list.reduce((s, i) => s + f.rain[i], 0),
      gust: Math.max(...list.map((i) => f.gust[i])),
      hours: list.map((i) => ({ temp: f.temp[i], humidity: f.humidity[i] })),
    }];
  });
}

/** Gusts in this hour, or null when the forecast does not reach it. */
export function gustNow(f: Forecast, now: string, timeZone: string): number | null {
  const { date, minutes } = siteClock(now, timeZone);
  const i = f.time.indexOf(`${date}T${formatClock(Math.floor(minutes / 60) * 60)}`);
  return i < 0 ? null : f.gust[i];
}

/** Rain on one whole day in mm, or null when the forecast does not have it. */
export function rainOn(f: Forecast, date: string): number | null {
  const hours = f.time.flatMap((t, i) => (t.startsWith(date) ? [f.rain[i]] : []));
  return hours.length < 20 ? null : hours.reduce((s, v) => s + v, 0);
}

/** The first hour from now with gusts above the limit, looking some hours ahead. */
export function strongWind(f: Forecast, now: string, timeZone: string, limit: number, ahead: number): { time: string; gust: number } | null {
  const { date, minutes } = siteClock(now, timeZone);
  const from = `${date}T${formatClock(Math.floor(minutes / 60) * 60)}`;
  const first = f.time.findIndex((t) => t >= from);
  if (first < 0) return null;
  for (let i = first; i < Math.min(f.time.length, first + ahead); i++) {
    if (f.gust[i] >= limit) return { time: f.time[i], gust: f.gust[i] };
  }
  return null;
}
