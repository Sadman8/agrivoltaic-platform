import type { Feature, FeatureCollection } from 'geojson';
import { lngLatToGround } from '../geo/projection';
import { gapToLine } from '../geo/shapes';
import type { LngLat } from '../types/platform';

/**
 * Power lines and substations of Bangladesh as OpenStreetMap knows them. Large lines are well mapped;
 * most of the small village lines are missing.
 */
interface GridFile {
  /** When the map was copied. */
  day: string;
  /** Highest voltage in kV, 0 when unknown, and corners as lng, lat, lng, lat. */
  lines: [kv: number, corners: number[]][];
  stations: [lng: number, lat: number, kv: number, name: string][];
}

let file: Promise<GridFile> | null = null;

export function loadGrid(): Promise<GridFile> {
  file ??= fetch(`${import.meta.env.BASE_URL}power.json`)
    .then((reply) => {
      if (!reply.ok) throw new Error(`power.json: ${reply.status}`);
      return reply.json() as Promise<GridFile>;
    })
    .catch((error: unknown) => {
      file = null;
      throw error;
    });
  return file;
}

export interface NearPower {
  line: { metres: number; kv: number } | null;
  station: { metres: number; kv: number; name: string } | null;
}

/** The nearest line and the nearest substation on the map, as the crow flies. */
export async function powerNear(at: LngLat): Promise<NearPower> {
  const { lines, stations } = await loadGrid();
  const here = { x: 0, z: 0 };
  let line: NearPower['line'] = null;
  for (const [kv, c] of lines) {
    let before = lngLatToGround({ lng: c[0], lat: c[1] }, at);
    for (let i = 2; i < c.length; i += 2) {
      const next = lngLatToGround({ lng: c[i], lat: c[i + 1] }, at);
      const metres = gapToLine(here, before, next);
      if (!line || metres < line.metres) line = { metres, kv };
      before = next;
    }
  }
  let station: NearPower['station'] = null;
  for (const [lng, lat, kv, name] of stations) {
    const p = lngLatToGround({ lng, lat }, at);
    const metres = Math.hypot(p.x, p.z);
    if (!station || metres < station.metres) station = { metres, kv, name };
  }
  return { line, station };
}

export const formatDistance = (metres: number): string =>
  metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1000).toFixed(metres < 9950 ? 1 : 0)} km`;

export const formatKv = (kv: number): string => (kv ? `${kv} kV` : 'voltage not on the map');

/** The same grid to draw on the map. */
export async function gridShapes(): Promise<{ lines: FeatureCollection; stations: FeatureCollection }> {
  const { lines, stations } = await loadGrid();
  const all = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
  return {
    lines: all(lines.map(([kv, c]) => ({
      type: 'Feature',
      properties: { kv },
      geometry: {
        type: 'LineString',
        coordinates: Array.from({ length: c.length / 2 }, (_, i) => [c[i * 2], c[i * 2 + 1]]),
      },
    }))),
    stations: all(stations.map(([lng, lat, kv, name]) => ({
      type: 'Feature',
      properties: { kv, name },
      geometry: { type: 'Point', coordinates: [lng, lat] },
    }))),
  };
}
