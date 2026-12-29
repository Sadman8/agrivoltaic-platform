import { lngLatToGround } from '../geo/projection';
import type { LngLat } from '../types/platform';

/**
 * Cyclones that came near Bangladesh since 1980, from the IBTrACS list of NOAA. The wind is the one
 * near the middle of the storm, averaged over a minute, as the forecasters judged it.
 */
export const STORM_SOURCE = { name: 'IBTrACS, NOAA', url: 'https://www.ncei.noaa.gov/products/international-best-track-archive' };
export const STORMS_SINCE = 1980;
/** Storms that passed within this many metres count as near. */
export const NEAR_STORM = 100_000;

interface StormFile {
  /** When the list was copied. */
  day: string;
  /** First day near the country, name or nothing, then lng, lat and wind in knots, again and again. */
  storms: [day: string, name: string, track: number[]][];
}

let file: Promise<StormFile> | null = null;

function load(): Promise<StormFile> {
  file ??= fetch(`${import.meta.env.BASE_URL}storms.json`)
    .then((reply) => {
      if (!reply.ok) throw new Error(`storms.json: ${reply.status}`);
      return reply.json() as Promise<StormFile>;
    })
    .catch((error: unknown) => {
      file = null;
      throw error;
    });
  return file;
}

export interface Storm {
  year: number;
  name: string;
  /** Metres from the place to the middle of the storm when it was nearest. */
  metres: number;
  /** Wind near its middle at that moment, in km/h. */
  wind: number;
}

/** Below this a storm has no name and little force. */
const WEAKEST = 62;
const KMH = 1.852;

/** Storms that passed near a place, the strongest first. */
export async function stormsNear(at: LngLat): Promise<Storm[]> {
  const { storms } = await load();
  const list: Storm[] = [];
  for (const [day, name, track] of storms) {
    let best = { metres: Infinity, wind: 0 };
    let before: { x: number; z: number; kt: number } | null = null;
    for (let i = 0; i < track.length; i += 3) {
      const next = { ...lngLatToGround({ lng: track[i], lat: track[i + 1] }, at), kt: track[i + 2] };
      const from = before ?? next;
      const [dx, dz] = [next.x - from.x, next.z - from.z];
      const long = dx * dx + dz * dz;
      const t = long ? Math.max(0, Math.min(1, -(from.x * dx + from.z * dz) / long)) : 0;
      const metres = Math.hypot(from.x + dx * t, from.z + dz * t);
      if (metres < best.metres) best = { metres, wind: (from.kt + (next.kt - from.kt) * t) * KMH };
      before = next;
    }
    if (best.metres <= NEAR_STORM && best.wind >= WEAKEST) list.push({ year: Number(day.slice(0, 4)), name, ...best });
  }
  return list.sort((a, b) => b.wind - a.wind);
}

export const formatWind = (kmh: number): string => `${Math.round(kmh / 5) * 5} km/h`;

export function stormText(list: Storm[]): string {
  if (!list.length) return `No cyclone passed within ${NEAR_STORM / 1000} km since ${STORMS_SINCE}.`;
  const many = list.length === 1 ? 'One cyclone' : `${list.length} cyclones`;
  return `${many} passed within ${NEAR_STORM / 1000} km since ${STORMS_SINCE}.`;
}
