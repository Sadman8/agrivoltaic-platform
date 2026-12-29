import type { LngLat } from '../types/platform';
import { floorsAt } from './houseFloors';
import type { MapHouse, Position } from './mapTiles';
import { squaresOf } from './squareFiles';

/**
 * How tall houses in Bangladesh are. The map knows this for very few of them, so the rest comes
 * from Google's Open Buildings 2.5D Temporal data for 2023, an estimate from satellite pictures. The
 * files in `public/heights` hold the average for every square of about 130 metres.
 */

export const HEIGHT_SOURCE = {
  name: 'Google Open Buildings 2.5D Temporal, 2023',
  url: 'https://sites.research.google/gr/open-buildings/temporal',
};

/** Looks up the usual height of houses at a place, in metres; null where nothing is known. */
export async function heightsBetween(
  southWest: LngLat,
  northEast: LngLat,
): Promise<(at: Position) => number | null> {
  const squares = await squaresOf('heights', southWest, northEast);
  return (at) => {
    const here = squares.read(at);
    if (here) return here / 2;
    // A new house, or one that the pictures missed: go by the squares around it.
    let sum = 0;
    let n = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const near = squares.read(at, dx, dy);
        if (near) {
          sum += near / 2;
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
 * Height of one house. Floors that someone counted come first, then the map. The estimate is an average of its surroundings, so houses vary a little
 * around it, and tall ones get whole floors.
 */
export function heightOf(house: MapHouse, area: number, near: number | null): number {
  const counted = floorsAt(house.ring[0]);
  if (counted) return counted * FLOOR;
  if (house.height) return house.height;
  const usual = (near ?? USUAL) * (0.84 + 0.32 * luckOf(house.ring[0]));
  // Sheds stay low, also between tall houses.
  const height = area < 22 ? Math.min(usual, 3) : usual;
  if (height <= LOW_HOUSE) return Math.max(2.3, height);
  return Math.max(2, Math.round(height / FLOOR)) * FLOOR;
}
