import { groundToLngLat, lngLatToGround } from '../geo/projection';
import { areaOf, boundsOf, isNear, rectCorners, rectGap } from '../geo/shapes';
import type { GroundPoint, GroundRect, House, LngLat, SiteInfo, Surroundings } from '../types/platform';
import { floorsAt, houseName } from './houseFloors';
import { heightOf, heightsBetween, luckOf } from './houseHeights';
import { mapSquare, squaresBetween, type Position } from './mapTiles';

/** Real houses, roads, water and woods around a field, in metres from its middle. */

/** How far the real map reaches from the middle of the field, in metres. */
export const AROUND = 1000;
/** Houses closer to the fence than this are left out, because the field stands there. */
const FENCE_ROOM = 1.5;
/** A house matters for shade when it rises at least this much for every metre it is away. */
const LOWEST_SLOPE = 0.05;

const nameOf = ({ lat, lng }: LngLat) => `${lat.toFixed(6)},${lng.toFixed(6)}`;

const ready = new Map<string, Surroundings>();
const MOST_PLACES = 6;

/** The real surroundings of a place, if they were loaded before. */
export const knownSurroundings = (at: LngLat): Surroundings | undefined => ready.get(nameOf(at));

/** After someone counted floors, every place is drawn up again. */
export const forgetSurroundings = (): void => ready.clear();

export async function fetchSurroundings(at: LngLat): Promise<Surroundings> {
  const known = knownSurroundings(at);
  if (known) return known;
  const box: GroundRect = { minX: -AROUND, maxX: AROUND, minZ: -AROUND, maxZ: AROUND };
  const southWest = groundToLngLat({ x: box.minX, z: box.maxZ }, at);
  const northEast = groundToLngLat({ x: box.maxX, z: box.minZ }, at);
  const [squares, nearHeight] = await Promise.all([
    Promise.all(squaresBetween(southWest, northEast).map(([x, y]) => mapSquare(x, y))),
    heightsBetween(southWest, northEast),
  ]);
  const ground = ([lng, lat]: Position): GroundPoint => lngLatToGround({ lng, lat }, at);
  const touches = (points: GroundPoint[]) => {
    const b = boundsOf(points);
    return b.maxX > box.minX && b.minX < box.maxX && b.maxZ > box.minZ && b.minZ < box.maxZ;
  };
  const shapes = (list: Position[][][]): GroundPoint[][][] =>
    list.map((rings) => rings.map((r) => r.map(ground))).filter(([outline]) => touches(outline));

  const houses: House[] = [];
  let guessed = 0;
  const counted: string[] = [];
  for (const h of squares.flatMap((s) => s.houses)) {
    const outline = h.ring.map(ground);
    if (!touches(outline)) continue;
    const floors = floorsAt(h.ring[0]);
    if (floors) counted.push(`${houseName(h.ring[0])}:${floors}`);
    else if (h.height === null) guessed++;
    const height = heightOf(h, areaOf(outline), nearHeight(h.ring[0]));
    houses.push({ outline, bounds: boundsOf(outline), height, luck: luckOf(h.ring[0]) });
  }
  const around: Surroundings = {
    key: [nameOf(at), ...counted].join('|'),
    houses,
    guessed,
    shading: [],
    inField: 0,
    ways: squares
      .flatMap((s) => s.ways)
      .map((w) => ({ ...w, line: w.line.map(ground) }))
      .filter((w) => touches(w.line)),
    streams: squares
      .flatMap((s) => s.streams)
      .map((w) => ({ ...w, line: w.line.map(ground) }))
      .filter((w) => touches(w.line)),
    water: shapes(squares.flatMap((s) => s.water)),
    woods: shapes(squares.flatMap((s) => s.woods)),
    greens: shapes(squares.flatMap((s) => s.greens)),
    sands: shapes(squares.flatMap((s) => s.sands)),
    wetlands: shapes(squares.flatMap((s) => s.wetlands)),
  };
  ready.set(nameOf(at), around);
  if (ready.size > MOST_PLACES) ready.delete(ready.keys().next().value!);
  return around;
}

const cleared = new WeakMap<Surroundings, Map<string, Surroundings>>();

/** The surroundings without the houses that stand where the field is, and with those that shade it. */
export function clearedFor(around: Surroundings, site: SiteInfo): Surroundings {
  const { outline, yard, boundary } = site;
  let list = cleared.get(around);
  if (!list) {
    list = new Map();
    cleared.set(around, list);
  }
  const key = JSON.stringify([outline, yard]);
  const before = list.get(key);
  if (before) return before;
  const yardCorners = rectCorners(yard);
  const houses = around.houses.filter(
    (h) =>
      (rectGap(h.bounds, boundary) > FENCE_ROOM || !isNear(h.outline, outline, FENCE_ROOM)) &&
      (rectGap(h.bounds, yard) > FENCE_ROOM || !isNear(h.outline, yardCorners, FENCE_ROOM)),
  );
  const next: Surroundings = {
    ...around,
    key: `${around.key}|${key}`,
    houses,
    inField: around.houses.length - houses.length,
    shading: houses.filter((h) => h.height / Math.max(1, rectGap(h.bounds, boundary)) > LOWEST_SLOPE),
  };
  if (list.size > 8) list.delete(list.keys().next().value!);
  list.set(key, next);
  return next;
}
