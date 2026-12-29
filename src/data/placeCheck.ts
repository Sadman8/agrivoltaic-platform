import { groundToLngLat, lngLatToGround } from '../geo/projection';
import { boundsOf, isInside, isNear, lineIsNear, rectCorners, rectsTouch } from '../geo/shapes';
import type { GroundPoint, LngLat, SiteLayout } from '../types/platform';
import type { Bangladesh } from './bangladesh';
import { mapSquare, squaresBetween, type MapSquare, type Position } from './mapTiles';

/** What already is where someone wants to put a field. */
export interface PlaceCheck {
  /** False while a part of the field lies outside Bangladesh. */
  inCountry: boolean;
  houses: number;
  roads: number;
  /** Footpaths can move, so they are only mentioned. */
  paths: number;
  water: boolean;
  /** False until the map of this place is here. */
  known: boolean;
}

/** Room that a field needs from its middle, in metres, so all of its map squares are there. */
const ROOM = 420;

/** The map squares below a field. */
export function squaresUnder(at: LngLat): Promise<MapSquare[]> {
  const list = squaresBetween(
    groundToLngLat({ x: -ROOM, z: ROOM }, at),
    groundToLngLat({ x: ROOM, z: -ROOM }, at),
  );
  return Promise.all(list.map(([x, y]) => mapSquare(x, y)));
}

export function checkPlace(
  { site: { outline, yard } }: SiteLayout,
  at: LngLat,
  country: Bangladesh,
  squares: MapSquare[] | null,
): PlaceCheck {
  const parts = [outline, rectCorners(yard)];
  const all = parts.flat();
  const check: PlaceCheck = {
    inCountry: all.every((p) => country.isInside(groundToLngLat(p, at))),
    houses: 0,
    roads: 0,
    paths: 0,
    water: false,
    known: squares !== null,
  };
  if (!squares) return check;
  const box = boundsOf(all);
  const ground = ([lng, lat]: Position): GroundPoint => lngLatToGround({ lng, lat }, at);
  const close = (points: GroundPoint[]) => rectsTouch(boundsOf(points), box);
  const crossed = (line: GroundPoint[], width: number) =>
    parts.some((part) => lineIsNear(line, part, width / 2));

  // Most houses are far away, so look at one corner first.
  const reach = 0.006;
  for (const square of squares) {
    for (const { ring } of square.houses) {
      if (Math.abs(ring[0][0] - at.lng) > reach || Math.abs(ring[0][1] - at.lat) > reach) continue;
      const house = ring.map(ground);
      if (close(house) && parts.some((part) => isNear(house, part, 0.5))) check.houses++;
    }
    for (const { line, width, kind } of square.ways) {
      const way = line.map(ground);
      if (!close(way) || !crossed(way, width)) continue;
      if (kind === 'path') check.paths++;
      else check.roads++;
    }
    for (const shape of square.water) {
      if (check.water) break;
      const [lake, ...islands] = shape.map((r) => r.map(ground));
      if (!close(lake)) continue;
      const wet = (p: GroundPoint) => isInside(lake, p.x, p.z) && !islands.some((i) => isInside(i, p.x, p.z));
      check.water =
        all.some(wet) || [lake, ...islands].some((shore) => crossed([...shore, shore[0]], 0));
    }
    for (const { line, width } of square.streams) {
      const stream = line.map(ground);
      if (close(stream) && crossed(stream, width)) check.water = true;
    }
  }
  return check;
}

export const isFree = (c: PlaceCheck): boolean => c.inCountry && !c.houses && !c.roads && !c.water;
