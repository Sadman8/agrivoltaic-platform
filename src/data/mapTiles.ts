import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { LngLat, WayKind } from '../types/platform';

/**
 * The real map, in squares of about two kilometres, from OpenFreeMap. The service is free, needs no
 * account and may be used in products that are sold. The map itself is made by OpenStreetMap.
 */

export const TILE_SERVICE = 'https://tiles.openfreemap.org/planet';
export const TILE_ZOOM = 14;

export const MAP_CREDIT =
  '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

/** Longitude and latitude, as in GeoJSON. */
export type Position = [lng: number, lat: number];

export interface MapHouse {
  ring: Position[];
  /** Metres, when someone wrote it on the map; most houses have none. */
  height: number | null;
}

export interface MapWay {
  line: Position[];
  kind: WayKind;
  /** Metres from side to side: usual for its kind, not measured. */
  width: number;
  paved: boolean;
}

export interface MapSquare {
  houses: MapHouse[];
  ways: MapWay[];
  /** Rivers, lakes and ponds: an outline each, followed by its islands. */
  water: Position[][][];
  /** Rivers and canals that are drawn as a line only. */
  streams: { line: Position[]; width: number }[];
  woods: Position[][][];
  greens: Position[][][];
  sands: Position[][][];
  wetlands: Position[][][];
}

/** The map gives this height to houses that have none of their own. */
const NO_HEIGHT = 5;

const WAYS: Record<string, [kind: WayKind, width: number]> = {
  motorway: ['motorway', 15],
  trunk: ['motorway', 11],
  primary: ['main', 8.5],
  secondary: ['main', 7.5],
  tertiary: ['main', 6],
  minor: ['street', 4.4],
  service: ['service', 3.2],
  track: ['track', 2.8],
  path: ['path', 1.5],
  rail: ['rail', 3],
};

const STREAMS: Record<string, number> = { river: 14, canal: 6, stream: 3, drain: 1.8, ditch: 1.4 };

interface Dot {
  x: number;
  y: number;
}

/** Twice the area with a sign: outlines turn one way, holes the other. */
const turnOf = (ring: Dot[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);

function shapesIn(feature: VectorTileFeature): Dot[][][] {
  const shapes: Dot[][][] = [];
  for (const ring of feature.loadGeometry()) {
    if (ring.length < 4) continue;
    const turn = turnOf(ring);
    if (turn === 0) continue;
    if (turn > 0 || !shapes.length) shapes.push([ring]);
    else shapes[shapes.length - 1].push(ring);
  }
  return shapes;
}

/** Squares overlap a little. Cutting lines at the edge keeps a road from being there twice. */
function cutLine(line: Dot[], size: number): Dot[][] {
  const parts: Dot[][] = [];
  let part: Dot[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    let from = 0;
    let to = 1;
    for (const [p, d] of [[a.x, b.x - a.x], [a.y, b.y - a.y]]) {
      if (d === 0) {
        if (p < 0 || p > size) to = -1;
        continue;
      }
      const [t0, t1] = [(0 - p) / d, (size - p) / d];
      from = Math.max(from, Math.min(t0, t1));
      to = Math.min(to, Math.max(t0, t1));
    }
    if (from >= to) {
      if (part.length) parts.push(part);
      part = [];
      continue;
    }
    const at = (t: number): Dot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (from > 0 && part.length) {
      parts.push(part);
      part = [];
    }
    if (!part.length) part.push(at(from));
    part.push(at(to));
    if (to < 1) {
      parts.push(part);
      part = [];
    }
  }
  if (part.length) parts.push(part);
  return parts.filter((p) => p.length > 1);
}

function decode(data: ArrayBuffer, x: number, y: number): MapSquare {
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(data)));
  const world = 2 ** TILE_ZOOM;
  const out: MapSquare = {
    houses: [], ways: [], water: [], streams: [], woods: [], greens: [], sands: [], wetlands: [],
  };
  const each = (name: string, use: (f: VectorTileFeature, place: (d: Dot) => Position, size: number) => void) => {
    const layer = layers[name];
    if (!layer) return;
    const size = layer.extent;
    const place = (d: Dot): Position => {
      const north = Math.PI * (1 - (2 * (y + d.y / size)) / world);
      return [((x + d.x / size) / world) * 360 - 180, (Math.atan(Math.sinh(north)) * 180) / Math.PI];
    };
    for (let i = 0; i < layer.length; i++) use(layer.feature(i), place, size);
  };

  each('building', (f, place, size) => {
    const own = Number(f.properties.render_height);
    const height = own > 0 && own !== NO_HEIGHT ? own : null;
    for (const [ring] of shapesIn(f)) {
      const xs = ring.map((p) => p.x);
      const ys = ring.map((p) => p.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      // A house on the edge is in both squares; it belongs to the one that holds its middle.
      if (cx < 0 || cy < 0 || cx >= size || cy >= size) continue;
      out.houses.push({ ring: ring.slice(0, -1).map(place), height });
    }
  });
  each('transportation', (f, place, size) => {
    if (f.type !== 2 || f.properties.brunnel === 'tunnel') return;
    const way = WAYS[String(f.properties.class).replace(/_construction$/, '')];
    if (!way) return;
    const [kind, width] = way;
    const { surface } = f.properties;
    const paved = surface ? surface === 'paved' : kind === 'motorway' || kind === 'main';
    for (const line of f.loadGeometry()) {
      for (const part of cutLine(line, size)) out.ways.push({ line: part.map(place), kind, width, paved });
    }
  });
  each('water', (f, place) => {
    if (f.properties.class === 'swimming_pool') return;
    for (const s of shapesIn(f)) out.water.push(s.map((r) => r.slice(0, -1).map(place)));
  });
  each('waterway', (f, place, size) => {
    if (f.type !== 2 || f.properties.brunnel === 'tunnel') return;
    const width = STREAMS[String(f.properties.class)] ?? 3;
    for (const line of f.loadGeometry()) {
      for (const part of cutLine(line, size)) out.streams.push({ line: part.map(place), width });
    }
  });
  const covers: Record<string, Position[][][]> = {
    wood: out.woods, grass: out.greens, farmland: out.greens, sand: out.sands, wetland: out.wetlands,
  };
  each('landcover', (f, place) => {
    const list = covers[String(f.properties.class)];
    if (!list || f.type !== 3) return;
    for (const s of shapesIn(f)) list.push(s.map((r) => r.slice(0, -1).map(place)));
  });
  return out;
}

const waiting = new Map<string, Promise<MapSquare>>();
const MOST_SQUARES = 24;
let address: Promise<string> | null = null;

async function getJson(url: string): Promise<{ tiles: string[] }> {
  const reply = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!reply.ok) throw new Error(`The map service answered ${reply.status}`);
  return reply.json();
}

/** One square of the map. It is kept in memory, so asking again costs nothing. */
export function mapSquare(x: number, y: number): Promise<MapSquare> {
  const key = `${x}/${y}`;
  const known = waiting.get(key);
  if (known) return known;
  const load = async () => {
    address ??= getJson(TILE_SERVICE).then((t) => t.tiles[0]);
    address.catch(() => (address = null));
    const url = (await address)
      .replace('{z}', String(TILE_ZOOM))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
    const reply = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!reply.ok) throw new Error(`The map service answered ${reply.status}`);
    return decode(await reply.arrayBuffer(), x, y);
  };
  const square = load();
  square.catch(() => waiting.delete(key));
  waiting.set(key, square);
  if (waiting.size > MOST_SQUARES) waiting.delete(waiting.keys().next().value!);
  return square;
}

function squareOf({ lng, lat }: LngLat): [number, number] {
  const world = 2 ** TILE_ZOOM;
  const north = Math.asinh(Math.tan((lat * Math.PI) / 180));
  return [Math.floor(((lng + 180) / 360) * world), Math.floor(((1 - north / Math.PI) / 2) * world)];
}

/** All squares that touch the box between two corners. */
export function squaresBetween(southWest: LngLat, northEast: LngLat): [number, number][] {
  const [x0, y1] = squareOf(southWest);
  const [x1, y0] = squareOf(northEast);
  const list: [number, number][] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) list.push([x, y]);
  return list;
}
