import type { LngLat } from '../types/platform';
import type { MapHouse, Position } from './mapTiles';

/**
 * How tall houses in Bangladesh are. The map knows this for very few of them, so the rest comes
 * from Google's Open Buildings 2.5D Temporal data for 2023, an estimate from satellite pictures. The
 * files in `public/heights` hold the average for every square of about 130 metres.
 */

export const HEIGHT_SOURCE = {
  name: 'Google Open Buildings 2.5D Temporal, 2023',
  url: 'https://sites.research.google/gr/open-buildings/temporal',
};

/** Must match the files: south-west corner, size of a square in degrees, squares along one file. */
const WEST = 88;
const SOUTH = 20.5;
const STEP = 0.00125;
const SIDE = 400;
const COLUMNS = 10;
const ROWS = 13;

const files = new Map<string, Promise<Uint8Array | null>>();

function fileAt(i: number, j: number): Promise<Uint8Array | null> {
  if (i < 0 || j < 0 || i >= COLUMNS || j >= ROWS) return Promise.resolve(null);
  const key = `${i}-${j}`;
  let file = files.get(key);
  if (!file) {
    file = (async () => {
      const reply = await fetch(`${import.meta.env.BASE_URL}heights/${key}.bin`);
      if (!reply.ok || !reply.body) return null;
      const open = reply.body.pipeThrough(new DecompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(open).arrayBuffer());
      return bytes.length === SIDE * SIDE ? bytes : null;
    })().catch(() => null);
    files.set(key, file);
  }
  return file;
}

/** Looks up the usual height of houses at a place, in metres; null where nothing is known. */
export async function heightsBetween(
  southWest: LngLat,
  northEast: LngLat,
): Promise<(at: Position) => number | null> {
  const cell = (v: number, from: number) => Math.floor((v - from) / STEP);
  const [i0, i1] = [southWest.lng, northEast.lng].map((v) => Math.floor(cell(v, WEST) / SIDE));
  const [j0, j1] = [southWest.lat, northEast.lat].map((v) => Math.floor(cell(v, SOUTH) / SIDE));
  const known = new Map<string, Uint8Array>();
  const loads: Promise<void>[] = [];
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      loads.push(fileAt(i, j).then((f) => void (f && known.set(`${i}-${j}`, f))));
    }
  }
  await Promise.all(loads);
  const read = (x: number, y: number): number => {
    const file = known.get(`${Math.floor(x / SIDE)}-${Math.floor(y / SIDE)}`);
    return file ? file[(y % SIDE) * SIDE + (x % SIDE)] / 2 : 0;
  };
  return ([lng, lat]) => {
    const [x, y] = [cell(lng, WEST), cell(lat, SOUTH)];
    const here = read(x, y);
    if (here) return here;
    // A new house, or one that the pictures missed: go by the squares around it.
    let sum = 0;
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const near = read(x + dx, y + dy);
        if (near) {
          sum += near;
          n++;
        }
      }
    }
    return n ? sum / n : null;
  };
}

export const FLOOR = 3.1;
/** Up to this height a house is drawn with a tin roof, in metres. */
export const LOW_HOUSE = 4.6;
const USUAL = 3.4;

/** The same number between 0 and 1 for the same house on every visit. */
export function luckOf([lng, lat]: Position): number {
  const n = Math.sin(lng * 91_733.1 + lat * 47_261.7) * 43_758.5453;
  return n - Math.floor(n);
}

/**
 * Height of one house. The estimate is an average of its surroundings, so houses vary a little
 * around it, and tall ones get whole floors.
 */
export function heightOf(house: MapHouse, area: number, near: number | null): number {
  if (house.height) return house.height;
  const usual = (near ?? USUAL) * (0.84 + 0.32 * luckOf(house.ring[0]));
  // Sheds stay low, also between tall houses.
  const height = area < 22 ? Math.min(usual, 3) : usual;
  if (height <= LOW_HOUSE) return Math.max(2.3, height);
  return Math.max(2, Math.round(height / FLOOR)) * FLOOR;
}
