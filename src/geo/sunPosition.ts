import { getPosition, getTimes } from 'suncalc';
import type { LngLat } from '../types/platform';

const DEG = Math.PI / 180;

export interface SunState {
  altitudeDeg: number;
  /** Compass direction of the sun, clockwise from north. */
  azimuthDeg: number;
  /** Unit vector from the ground towards the sun (+x east, +y up, +z south). */
  direction: { x: number; y: number; z: number };
}

/** SunCalc 2 returns degrees, with azimuth measured clockwise from north. */
export function sunAtMoment(ms: number, origin: LngLat): SunState {
  const { altitude, azimuth } = getPosition(new Date(ms), origin.lat, origin.lng);
  const flat = Math.cos(altitude * DEG);
  return {
    altitudeDeg: altitude,
    azimuthDeg: azimuth,
    direction: {
      x: Math.sin(azimuth * DEG) * flat,
      y: Math.sin(altitude * DEG),
      z: -Math.cos(azimuth * DEG) * flat,
    },
  };
}

export const sunAt = (iso: string, origin: LngLat): SunState => sunAtMoment(Date.parse(iso), origin);

const formatters = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Calendar date and minutes after midnight, on a clock at the site. */
export function siteClock(iso: string, timeZone: string): { date: string; minutes: number } {
  const parts: Record<string, string> = {};
  for (const p of zoneFormatter(timeZone).formatToParts(new Date(iso))) parts[p.type] = p.value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Reverse of `siteClock`: a clock time at the site to an ISO-8601 timestamp. */
export function siteTimeToIso(date: string, minutes: number, timeZone: string): string {
  const wanted = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  let guess = wanted;
  // Two passes settle the UTC offset, daylight-saving changes included.
  for (let i = 0; i < 2; i++) {
    const c = siteClock(new Date(guess).toISOString(), timeZone);
    const shown = Date.parse(`${c.date}T00:00:00Z`) + c.minutes * 60_000;
    guess += wanted - shown;
  }
  return new Date(guess).toISOString();
}

export interface DaylightTimes {
  sunriseMin: number;
  sunsetMin: number;
}

/** Sunrise and sunset as minutes after midnight, or null when the sun does not rise or set. */
export function daylightTimes(
  date: string,
  origin: LngLat,
  timeZone: string,
): DaylightTimes | null {
  const noon = new Date(siteTimeToIso(date, 720, timeZone));
  const { sunrise, sunset } = getTimes(noon, origin.lat, origin.lng);
  if (!sunrise || !sunset) return null;
  return {
    sunriseMin: siteClock(sunrise.toISOString(), timeZone).minutes,
    sunsetMin: siteClock(sunset.toISOString(), timeZone).minutes,
  };
}

export function formatClock(minutes: number): string {
  const m = Math.max(0, Math.min(1439, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
