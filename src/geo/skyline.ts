import type { GroundPoint, GroundRect, PanelRow, Surroundings } from '../types/platform';
import { toGround } from './rowShape';
import type { SunState } from './sunPosition';

/**
 * Shade from the houses around a field. From a spot in the field, the houses are a skyline: for
 * every direction, how high they reach into the sky. The sun is hidden while it is below that line.
 */

const TURN = Math.PI * 2;
/** Directions around the spot: one for every 4 degrees. */
const STEPS = 90;

export interface Skyline {
  /** For each direction, metres that the houses rise for every metre away. */
  slope: Float32Array;
  /** Share of sky light that still arrives, from 0 to 1. */
  sky: number;
}

const OPEN: Skyline = { slope: new Float32Array(STEPS), sky: 1 };

function skylineAt({ shading }: Surroundings, x: number, z: number, height: number): Skyline {
  if (!shading.length) return OPEN;
  const slope = new Float32Array(STEPS);
  for (const h of shading) {
    const rise = h.height - height;
    if (rise <= 0) continue;
    const n = h.outline.length;
    for (let i = 0; i < n; i++) {
      const a = h.outline[i];
      const b = h.outline[(i + 1) % n];
      const [ax, az, bx, bz] = [a.x - x, a.z - z, b.x - x, b.z - z];
      const from = Math.atan2(az, ax);
      let span = Math.atan2(bz, bx) - from;
      if (span > Math.PI) span -= TURN;
      if (span < -Math.PI) span += TURN;
      const start = span < 0 ? from + span : from;
      const first = Math.ceil((start / TURN) * STEPS);
      const last = Math.floor(((start + Math.abs(span)) / TURN) * STEPS);
      const [ex, ez] = [bx - ax, bz - az];
      const cross = ax * ez - az * ex;
      for (let k = first; k <= last; k++) {
        const angle = (k / STEPS) * TURN;
        const across = Math.cos(angle) * ez - Math.sin(angle) * ex;
        if (Math.abs(across) < 1e-9) continue;
        const away = cross / across;
        if (away <= 0) continue;
        const at = ((k % STEPS) + STEPS) % STEPS;
        slope[at] = Math.max(slope[at], rise / Math.max(0.5, away));
      }
    }
  }
  let hidden = 0;
  // On level ground, the sky counts more the higher it is: sin² of the angle up to the skyline.
  for (const s of slope) hidden += (s * s) / (1 + s * s);
  return { slope, sky: 1 - hidden / STEPS };
}

function hides({ slope }: Skyline, { direction: { x, y, z } }: SunState): boolean {
  const at = Math.round((Math.atan2(z, x) / TURN) * STEPS);
  return y / Math.hypot(x, z) < slope[((at % STEPS) + STEPS) % STEPS];
}

/** Share of some spots that the houses keep the sun from, from 0 to 1. */
export function hiddenShare(spots: Skyline[], sun: SunState): number {
  let n = 0;
  for (const s of spots) if (hides(s, sun)) n++;
  return spots.length ? n / spots.length : 0;
}

export const meanSky = (spots: Skyline[]): number =>
  spots.length ? spots.reduce((sum, s) => sum + s.sky, 0) / spots.length : 1;

const MOST_SPOTS = 36;

/** Spots spread over some strips of ground. */
function spread(strips: GroundRect[]): GroundPoint[] {
  const list: GroundPoint[] = [];
  for (const s of strips) {
    const nx = Math.min(4, Math.max(1, Math.round((s.maxX - s.minX) / 9)));
    const nz = Math.min(5, Math.max(2, Math.round((s.maxZ - s.minZ) / 9)));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        list.push({
          x: s.minX + ((i + 0.5) / nx) * (s.maxX - s.minX),
          z: s.minZ + ((j + 0.5) / nz) * (s.maxZ - s.minZ),
        });
      }
    }
  }
  const every = Math.max(1, list.length / MOST_SPOTS);
  return list.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every));
}

type Kept = { around: Surroundings; spots: Skyline[] };
const beds = new WeakMap<GroundRect[], Kept>();

/** The skylines of a crop. Empty when no house is near enough to matter. */
export function bedSkylines(around: Surroundings | undefined, strips: GroundRect[]): Skyline[] {
  if (!around?.shading.length) return [];
  const known = beds.get(strips);
  if (known?.around === around) return known.spots;
  const spots = spread(strips).map((p) => skylineAt(around, p.x, p.z, 0.3));
  beds.set(strips, { around, spots });
  return spots;
}

const rowSpots = new WeakMap<Surroundings, Map<string, Skyline[]>>();
const rowLists = new WeakMap<PanelRow[], { around: Surroundings; spots: Skyline[][] }>();

/** Three skylines along every row of panels, in the order of the list. */
export function rowSkylines(around: Surroundings | undefined, rows: PanelRow[]): Skyline[][] | null {
  if (!around?.shading.length) return null;
  const known = rowLists.get(rows);
  if (known?.around === around) return known.spots;
  let places = rowSpots.get(around);
  if (!places) {
    places = new Map();
    rowSpots.set(around, places);
  }
  if (places.size > 4000) places.clear();
  const spots = rows.map((r) => {
    const key = `${r.center.x},${r.center.z},${r.height},${r.length},${r.turn}`;
    let here = places.get(key);
    if (!here) {
      here = [-0.35, 0, 0.35].map((t) => {
        const at = toGround(r.center, r.turn, 0, t * r.length);
        return skylineAt(around, at.x, at.z, r.height);
      });
      places.set(key, here);
    }
    return here;
  });
  rowLists.set(rows, { around, spots });
  return spots;
}

/** Marks every cell of a grid that lies in the shadow of a house. Cells are one metre. */
export function castHouseShadows(
  { shading }: Surroundings,
  sun: SunState,
  bounds: GroundRect,
  nx: number,
  nz: number,
  mark: (cell: number) => void,
): void {
  const { x, y, z } = sun.direction;
  const [sx, sz] = [-x / y, -z / y];
  for (const h of shading) {
    const [ox, oz] = [sx * h.height, sz * h.height];
    const b = h.bounds;
    if (
      Math.max(b.maxX, b.maxX + ox) < bounds.minX || Math.min(b.minX, b.minX + ox) > bounds.maxX ||
      Math.max(b.maxZ, b.maxZ + oz) < bounds.minZ || Math.min(b.minZ, b.minZ + oz) > bounds.maxZ
    ) continue;
    // Each wall throws a slanted four-sided shadow. Together they cover the shadow of the house.
    h.outline.forEach((a, i) => {
      const c = h.outline[(i + 1) % h.outline.length];
      const quad = [a, c, { x: c.x + ox, z: c.z + oz }, { x: a.x + ox, z: a.z + oz }];
      const zs = quad.map((p) => p.z);
      const j0 = Math.max(0, Math.ceil(Math.min(...zs) - bounds.minZ - 0.5));
      const j1 = Math.min(nz - 1, Math.floor(Math.max(...zs) - bounds.minZ - 0.5));
      for (let j = j0; j <= j1; j++) {
        const line = bounds.minZ + j + 0.5;
        let west = Infinity;
        let east = -Infinity;
        for (let k = 0; k < 4; k++) {
          const p = quad[k];
          const q = quad[(k + 1) % 4];
          if (p.z > line === q.z > line) continue;
          const at = p.x + ((q.x - p.x) * (line - p.z)) / (q.z - p.z);
          west = Math.min(west, at);
          east = Math.max(east, at);
        }
        const i0 = Math.max(0, Math.ceil(west - bounds.minX - 0.5));
        const i1 = Math.min(nx - 1, Math.floor(east - bounds.minX - 0.5));
        for (let k = i0; k <= i1; k++) mark(j * nx + k);
      }
    });
  }
}

const SKY_STEP = 8;

/** Share of sky light the houses leave for every cell of a grid, blended between spots 8 m apart. */
export function skyBesideHouses(around: Surroundings, bounds: GroundRect, nx: number, nz: number): Float32Array {
  const cols = Math.ceil(nx / SKY_STEP) + 1;
  const lines = Math.ceil(nz / SKY_STEP) + 1;
  const coarse = new Float32Array(cols * lines);
  for (let j = 0; j < lines; j++) {
    for (let i = 0; i < cols; i++) {
      coarse[j * cols + i] = skylineAt(around, bounds.minX + i * SKY_STEP, bounds.minZ + j * SKY_STEP, 0.3).sky;
    }
  }
  const fine = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [u, v] = [(i + 0.5) / SKY_STEP, (j + 0.5) / SKY_STEP];
      const [i0, j0] = [Math.floor(u), Math.floor(v)];
      const [fu, fv] = [u - i0, v - j0];
      const at = (a: number, b: number) => coarse[Math.min(lines - 1, b) * cols + Math.min(cols - 1, a)];
      fine[j * nx + i] =
        (at(i0, j0) * (1 - fu) + at(i0 + 1, j0) * fu) * (1 - fv) +
        (at(i0, j0 + 1) * (1 - fu) + at(i0 + 1, j0 + 1) * fu) * fv;
    }
  }
  return fine;
}
