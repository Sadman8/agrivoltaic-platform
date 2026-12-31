import { toRowAxes } from '../geo/rowShape';
import { holdsPoint } from '../geo/shapes';
import { fenceAround } from '../geo/fence';
import type { GroundPoint, SiteLayout } from '../types/platform';
import type { Controls } from './control';
import { equipmentOf, type Spot } from './equipment';

/** Where the cameras stand, and what each of them can see past the panels. */

export type CamRole = 'entry' | 'pump' | 'field' | 'wash';

export interface Cam {
  id: string;
  name: string;
  role: CamRole;
  x: number;
  z: number;
  /** Metres above the ground. */
  height: number;
  /** Compass direction it looks, in degrees. */
  bearing: number;
}

/** What a usual outdoor camera can do: how wide it looks, and how far a person can still be told apart. */
export const CAM_VIEW = 90;
export const CAM_REACH = 45;
export const MOST_CAMS = 10;
export const CAM_HEIGHTS = [2, 8] as const;
const DEG = Math.PI / 180;

/** Angles the panels are tried at, as they turn during the day. What is seen in two of the three counts as seen. */
const TILTS = [-45, 0, 45].map((a) => a * DEG);
/** Height of what the camera looks for: the middle of a person, or of a cow. */
const BODY = 0.9;

const turnTo = (from: number, to: number) => Math.abs(((to - from + 540) % 360) - 180);
export const bearingTo = (from: GroundPoint, to: GroundPoint): number => (Math.atan2(to.x - from.x, from.z - to.z) / DEG + 360) % 360;

/** Half the size of the big things in the yard, and their height, in metres. */
const CABIN = [4.9, 2.9, 3];
const TANK = [2.7, 2.7, 4.6];

/** True when the straight way between two points goes through a box on the ground. */
function through(from: Spot, to: Spot, middle: GroundPoint, [wide, deep, high]: number[]): boolean {
  let [first, last] = [0.001, 0.999];
  for (const [a, b, low, top] of [
    [from.x, to.x, middle.x - wide, middle.x + wide],
    [from.z, to.z, middle.z - deep, middle.z + deep],
    [from.y, to.y, 0, high],
  ]) {
    if (Math.abs(b - a) < 1e-9) {
      if (a < low || a > top) return false;
      continue;
    }
    const [t0, t1] = [(low - a) / (b - a), (top - a) / (b - a)];
    first = Math.max(first, Math.min(t0, t1));
    last = Math.min(last, Math.max(t0, t1));
  }
  return first < last;
}

/** At how many of the angles no panel, and nothing big in the yard, is in the way between two points. */
function clear(from: Spot, to: Spot, layout: SiteLayout, now?: Record<string, number>): number {
  const { cabin, tank } = equipmentOf(layout);
  if (through(from, to, cabin, CABIN) || through(from, to, tank, TANK)) return 0;
  const half = layout.tracker.width / 2;
  const [west, east] = [Math.min(from.x, to.x) - half, Math.max(from.x, to.x) + half];
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
  // Turned rows see both points on their own axes.
  const turned = new Map(layout.rows.filter((r) => r.turn).map((r) => {
    const [a, b] = [toRowAxes(r.center, r.turn, from.x, from.z), toRowAxes(r.center, r.turn, to.x, to.z)];
    return [r, { u: a.u, v: a.v, du: b.u - a.u, dv: b.v - a.v }];
  }));
  let open = 0;
  for (const tried of TILTS) {
    const blocked = layout.rows.some((r) => {
      const { x, z } = r.center;
      const own = turned.get(r);
      if (own ? Math.max(own.u, own.u + own.du) < -half || Math.min(own.u, own.u + own.du) > half : x < west || x > east) return false;
      const wide = own ? own.du : dx;
      // A panel is a line when it is looked at from the end of its row.
      const tilt = now ? (now[r.id] ?? 0) : tried;
      const [ux, uy] = [Math.cos(tilt), -Math.sin(tilt)];
      const cross = wide * uy - dy * ux;
      if (Math.abs(cross) < 1e-9) return false;
      const [px, py] = [own ? -own.u : x - from.x, r.height - from.y];
      const t = (px * uy - py * ux) / cross;
      const along = (px * dy - py * wide) / cross;
      const far = own ? own.v + own.dv * t : from.z + dz * t - z;
      return t > 0.001 && t < 0.999 && Math.abs(along) <= half && Math.abs(far) <= r.length / 2;
    });
    if (!blocked) open++;
  }
  return open;
}

const inReach = (cam: GroundPoint, to: GroundPoint) => Math.hypot(to.x - cam.x, to.z - cam.z) <= CAM_REACH;
const eye = (cam: Cam): Spot => ({ x: cam.x, y: cam.height, z: cam.z });

/** Whether a camera can see a point. Give the angles of the rows to know it for this moment. */
export function sees(cam: Cam, to: Spot, layout: SiteLayout, now?: Record<string, number>): boolean {
  if (!inReach(cam, to) || turnTo(cam.bearing, bearingTo(cam, to)) > CAM_VIEW / 2) return false;
  return clear(eye(cam), to, layout, now) >= 2;
}

/** The cameras that see a point when they turn to it: first those that always see it, then the nearest. */
export function bestViews(cams: Cam[], to: Spot, layout: SiteLayout, always = false): Cam[] {
  return cams
    .map((cam) => ({ cam, open: inReach(cam, to) ? clear(eye(cam), to, layout) : 0, away: Math.hypot(cam.x - to.x, cam.z - to.z) }))
    .filter((v) => v.open >= (always ? TILTS.length : 2))
    .sort((a, b) => b.open - a.open || a.away - b.away)
    .map((v) => v.cam);
}

/* What they see together */

export const CELL = 4;
export interface Cell extends GroundPoint {
  /** How many cameras see this square. */
  seen: number;
}

/** The ground inside the fence and the yard, in squares. */
export function cellsOf({ site }: SiteLayout): GroundPoint[] {
  const { boundary: b, yard, outline } = site;
  const list: GroundPoint[] = [];
  const [west, east] = [Math.min(b.minX, yard.minX), Math.max(b.maxX, yard.maxX)];
  for (let x = west + CELL / 2; x < east; x += CELL) {
    for (let z = b.minZ + CELL / 2; z < b.maxZ; z += CELL) {
      const p = { x, z };
      if (holdsPoint(outline, p) || (x > yard.minX && x < yard.maxX && z > yard.minZ && z < yard.maxZ)) list.push(p);
    }
  }
  return list;
}

export function coverage(cams: Cam[], layout: SiteLayout): { cells: Cell[]; share: number } {
  const cells = cellsOf(layout).map((p) => ({ ...p, seen: cams.filter((c) => sees(c, { ...p, y: BODY }, layout)).length }));
  return { cells, share: cells.length ? cells.filter((c) => c.seen).length / cells.length : 0 };
}

/* The best places */

/** The gate that is nearest to the yard. */
export function mainGate(layout: SiteLayout): number {
  const { yard, boundary, outline } = layout.site;
  const middle = (yard.minX + yard.maxX) / 2;
  const { gates } = fenceAround(outline);
  return [...gates].sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? boundary.maxX;
}

const ENOUGH = 0.95;
/** Another camera has to add at least this much of the ground. */
const WORTH = 0.025;

/**
 * Puts one camera at the gate and one at the pump, and then, one after the other, the camera that
 * adds the most ground nobody sees yet.
 */
export function bestCams(layout: SiteLayout, most = MOST_CAMS): Cam[] {
  const { boundary: b, outline } = layout.site;
  const { pump } = equipmentOf(layout);
  const gate = mainGate(layout);
  const inward = gate > (b.minX + b.maxX) / 2 ? -1 : 1;
  const post = { x: pump.x + 6.5, z: pump.z + 8 };
  const cams: Cam[] = [
    { id: 'entry', name: 'Entry camera', role: 'entry', x: gate + inward * 9, z: -3.7, height: 4, bearing: inward < 0 ? 85 : 275 },
    { id: 'pump', name: 'Pump camera', role: 'pump', ...post, height: 4, bearing: Math.round(bearingTo(post, pump) / 5) * 5 },
  ];
  const cells = cellsOf(layout).map((p) => ({ ...p, y: BODY }));
  const open = new Set(cells.keys());
  const take = (cam: Cam) => cells.forEach((p, i) => open.has(i) && sees(cam, p, layout) && open.delete(i));
  cams.forEach(take);

  // Beside the track between the rows, and along the fence.
  const places: GroundPoint[] = [];
  const usual = layout.tracker.pitch;
  for (let x = b.minX + 4; x < b.maxX - 2; x += Math.max(usual, 8)) for (const z of [-3.7, 3.7]) places.push({ x, z });
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const n = Math.max(1, Math.round(Math.hypot(q.x - p.x, q.z - p.z) / 17));
    for (let k = 0; k < n; k++) {
      const [x, z] = [p.x + ((q.x - p.x) * k) / n, p.z + ((q.z - p.z) * k) / n];
      const inside = 1 - 1.2 / Math.max(2, Math.hypot(x, z));
      places.push({ x: x * inside, z: z * inside });
    }
  });
  const low = Math.max(2.6, Math.min(...layout.rows.map((r) => r.height), 4) - 0.6);
  const spots = places.flatMap((p) => (layout.rows.length ? [low, 6] : [5]).map((height) => ({ ...p, height: Math.round(height * 10) / 10 })));
  // What each place could see if it looked all around; the direction is chosen afterwards.
  const around = spots.map((s) => {
    const list: [cell: number, bearing: number][] = [];
    cells.forEach((p, i) => {
      if (open.has(i) && inReach(s, p) && clear({ x: s.x, y: s.height, z: s.z }, p, layout) >= 2) list.push([i, bearingTo(s, p)]);
    });
    return list;
  });
  while (cams.length < most && 1 - open.size / cells.length < ENOUGH) {
    let best = { gain: 0, place: 0, bearing: 0 };
    around.forEach((list, place) => {
      if (list.length <= best.gain) return;
      const left = list.filter(([i]) => open.has(i));
      if (left.length <= best.gain) return;
      for (let bearing = 0; bearing < 360; bearing += 15) {
        const gain = left.filter(([, to]) => turnTo(bearing, to) <= CAM_VIEW / 2).length;
        if (gain > best.gain) best = { gain, place, bearing };
      }
    });
    if (best.gain < cells.length * WORTH) break;
    const n = cams.length - 1;
    const cam: Cam = { id: `field-${n}`, name: `Field camera ${n}`, role: 'field', ...spots[best.place], bearing: best.bearing };
    cams.push(cam);
    take(cam);
  }
  return cams;
}

const planned = new WeakMap<SiteLayout['rows'], Cam[]>();
/** The cameras of a field: where a person put them, or else the best places. */
export function camsOf(c: Pick<Controls, 'cams'>, layout: SiteLayout): Cam[] {
  if (c.cams) return c.cams;
  const before = planned.get(layout.rows);
  if (before) return before;
  const cams = bestCams(layout);
  planned.set(layout.rows, cams);
  return cams;
}

export const camOn = (c: Pick<Controls, 'watch' | 'fieldCam' | 'pumpCam'>, { role }: Cam): boolean =>
  ({ entry: c.watch, pump: c.pumpCam, field: c.fieldCam, wash: true })[role];

/** The camera that is on and sees a point best when it turns there; null when none can. */
export const camFor = (to: Spot, c: Controls, layout: SiteLayout, always = false): Cam | null =>
  bestViews(camsOf(c, layout).filter((cam) => camOn(c, cam)), to, layout, always)[0] ?? null;
