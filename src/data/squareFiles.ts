import type { LngLat } from '../types/platform';
import type { Position } from './mapTiles';

/**
 * Small files that hold one number for every square of about 130 metres in Bangladesh, such as how
 * tall houses are or how often there was water. All of them share the same grid.
 */

/** Must match the files: south-west corner, size of a square in degrees, squares along one file. */
const WEST = 88;
const SOUTH = 20.5;
const STEP = 0.00125;
const SIDE = 400;
const COLUMNS = 10;
const ROWS = 13;

const files = new Map<string, Promise<Uint8Array | null>>();

export function fileAt(folder: string, i: number, j: number): Promise<Uint8Array | null> {
  if (i < 0 || j < 0 || i >= COLUMNS || j >= ROWS) return Promise.resolve(null);
  const key = `${folder}/${i}-${j}`;
  let file = files.get(key);
  if (!file) {
    file = (async () => {
      const reply = await fetch(`${import.meta.env.BASE_URL}${key}.bin`);
      if (!reply.ok || !reply.body) return null;
      const open = reply.body.pipeThrough(new DecompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(open).arrayBuffer());
      return bytes.length === SIDE * SIDE ? bytes : null;
    })().catch(() => {
      // Tried again next time.
      files.delete(key);
      return null;
    });
    files.set(key, file);
  }
  return file;
}

const cell = (v: number, from: number) => Math.floor((v - from) / STEP);

export interface Squares {
  /** The number in the square at a place, moved by whole squares; null where there is no file. */
  read: (at: Position, dx?: number, dy?: number) => number | null;
}

/** Loads what is needed to look up any place between two corners. */
export async function squaresOf(folder: string, southWest: LngLat, northEast: LngLat): Promise<Squares> {
  const known = new Map<string, Uint8Array>();
  await Promise.all(
    filesBetween(southWest, northEast).map(([i, j]) =>
      fileAt(folder, i, j).then((f) => void (f && known.set(`${i}-${j}`, f))),
    ),
  );
  return {
    read: ([lng, lat], dx = 0, dy = 0) => {
      const [x, y] = [cell(lng, WEST) + dx, cell(lat, SOUTH) + dy];
      const file = known.get(`${Math.floor(x / SIDE)}-${Math.floor(y / SIDE)}`);
      return file ? file[(y % SIDE) * SIDE + (x % SIDE)] : null;
    },
  };
}

/** Which files cover the ground between two corners. */
export function filesBetween(southWest: LngLat, northEast: LngLat): [i: number, j: number][] {
  const [i0, i1] = [southWest.lng, northEast.lng].map((v) => Math.floor(cell(v, WEST) / SIDE));
  const [j0, j1] = [southWest.lat, northEast.lat].map((v) => Math.floor(cell(v, SOUTH) / SIDE));
  const list: [number, number][] = [];
  for (let i = Math.max(0, i0); i <= Math.min(COLUMNS - 1, i1); i++) {
    for (let j = Math.max(0, j0); j <= Math.min(ROWS - 1, j1); j++) list.push([i, j]);
  }
  return list;
}

export const FILE_SIDE = SIDE;
/** Size of a square in degrees. */
export const SQUARE = STEP;

/** The corners of one file on the map, clockwise from the north-west. */
export function cornersOf(i: number, j: number): [Position, Position, Position, Position] {
  const [w, s, size] = [WEST + i * SIDE * STEP, SOUTH + j * SIDE * STEP, SIDE * STEP];
  return [[w, s + size], [w + size, s + size], [w + size, s], [w, s]];
}
