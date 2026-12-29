import type { LngLat } from '../types/platform';
import type { Position } from './mapTiles';

/**
 * Border, districts and upazilas of Bangladesh. They come from the Bangladesh Bureau of Statistics
 * and OCHA by way of geoBoundaries, under CC BY 3.0 IGO, and are drawn a little simpler here.
 */

export const BORDER_SOURCE = { name: 'geoBoundaries', url: 'https://www.geoboundaries.org' };

export const TIME_ZONE = 'Asia/Dhaka';
/** West, south, east, north. */
export type Box = [number, number, number, number];
export const COUNTRY_BOX: Box = [88.0, 20.55, 92.7, 26.65];

interface PlacesFile {
  border: Position[][][];
  lines: Position[][];
  districts: { n: string; old?: string; at: Position; box: Box }[];
  upazilas: { n: string; d: number; at: Position; box: Box; shape: number[][][] }[];
}

export interface NamedPlace {
  key: string;
  name: string;
  /** The district of an upazila; empty for a district itself. */
  district: string;
  at: Position;
  box: Box;
  /** Name in small plain letters, with an older spelling after it. */
  search: string;
}

export interface Bangladesh {
  border: Position[][][];
  districtLines: Position[][];
  districts: NamedPlace[];
  upazilas: NamedPlace[];
  isInside: (at: LngLat) => boolean;
  /** "Savar, Dhaka", or null outside the country. */
  nameAt: (at: LngLat) => string | null;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

function crosses(x: number, y: number, ax: number, ay: number, bx: number, by: number): boolean {
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax;
}

function inRing(ring: Position[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (crosses(x, y, ring[i][0], ring[i][1], ring[j][0], ring[j][1])) inside = !inside;
  }
  return inside;
}

/** The same for corners written one after the other: x, y, x, y. */
function inFlatRing(ring: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if (crosses(x, y, ring[i], ring[i + 1], ring[j], ring[j + 1])) inside = !inside;
  }
  return inside;
}

function build({ border, lines, districts, upazilas }: PlacesFile): Bangladesh {
  const isInside = ({ lng, lat }: LngLat) =>
    border.some(([outline, ...holes]) => inRing(outline, lng, lat) && !holes.some((h) => inRing(h, lng, lat)));
  const full = (u: PlacesFile['upazilas'][number]) => `${u.n}, ${districts[u.d].n}`;
  return {
    border,
    districtLines: lines,
    districts: districts.map((d) => ({
      key: d.n, name: d.n, district: '', at: d.at, box: d.box, search: plain(d.n) + (d.old ? ` ${plain(d.old)}` : ''),
    })),
    upazilas: upazilas.map((u) => ({
      key: full(u), name: u.n, district: districts[u.d].n, at: u.at, box: u.box, search: plain(u.n),
    })),
    isInside,
    nameAt: (at) => {
      if (!isInside(at)) return null;
      const { lng, lat } = at;
      const here = upazilas.find(
        ({ box: [w, s, e, n], shape }) =>
          lng >= w && lng <= e && lat >= s && lat <= n &&
          shape.some(([outline, ...holes]) => inFlatRing(outline, lng, lat) && !holes.some((h) => inFlatRing(h, lng, lat))),
      );
      if (here) return full(here);
      // Between the simplified borders of two upazilas, or on a river island: take the nearest.
      const away = (u: PlacesFile['upazilas'][number]) => Math.hypot(u.at[0] - lng, u.at[1] - lat);
      return full(upazilas.reduce((a, b) => (away(b) < away(a) ? b : a)));
    },
  };
}

let country: Promise<Bangladesh> | null = null;

export function loadBangladesh(): Promise<Bangladesh> {
  country ??= (async () => {
    const reply = await fetch(`${import.meta.env.BASE_URL}bangladesh.json`);
    if (!reply.ok) throw new Error(`The borders answered ${reply.status}`);
    return build((await reply.json()) as PlacesFile);
  })();
  country.catch(() => (country = null));
  return country;
}

/** Districts and upazilas that fit what someone typed, the closest first. */
export function findPlaces({ districts, upazilas }: Bangladesh, typed: string, most = 8): NamedPlace[] {
  const text = plain(typed);
  if (!text) return [];
  const score = (p: NamedPlace): number => {
    const words = p.search.split(' ');
    if (words.some((w) => w === text)) return 0;
    if (words.some((w) => w.startsWith(text))) return 1;
    if (words.some((w) => w.includes(text))) return 2;
    return plain(p.district).startsWith(text) ? 3 : 9;
  };
  return [...districts, ...upazilas]
    .map((p, i) => ({ p, s: score(p) + (p.district ? 0.5 : 0), i }))
    .filter(({ s }) => s < 9)
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .slice(0, most)
    .map(({ p }) => p);
}
