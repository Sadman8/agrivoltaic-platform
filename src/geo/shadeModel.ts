import { irradianceAt, PAR_PER_WATT } from '../data/weather';
import type { GroundPoint, GroundRect, PanelRow, SiteLayout, TrackerSpec } from '../types/platform';
import { clipped, sizeOf, sunFor, toGround, toRowAxes } from './rowShape';
import { boundsOf, isInside, rectArea } from './shapes';
import { castHouseShadows, skyBesideHouses } from './skyline';
import { siteTimeToIso, sunAt, type SunState } from './sunPosition';

const DEG = Math.PI / 180;

/** Below this height the sun gives too little direct light to cast useful shade, in degrees. */
export const LOW_SUN_DEG = 3;

/**
 * Share of sky light that a panel keeps from the ground below. It is less than 1 because some
 * light gets under the panels after bouncing off the ground and the rows next to it.
 */
const SKY_BLOCK = 0.59;
/** Panels further away than this hide next to nothing of the sky, in metres. */
const SKY_REACH = 30;

export interface Neighbours {
  /** Metres to the nearest row beside this one, from middle to middle. */
  gap: number;
  /** Place in the list of the nearest row on each side, or -1. */
  east: number;
  west: number;
  /** All rows whose shade can fall on this one. */
  near: number[];
}

/** Half the width of the usual panels: near enough to tell which rows stand beside each other. */
const HALF = 2.3;

const found = new WeakMap<PanelRow[], Neighbours[]>();

/** Finds which rows stand beside each other. Rows on the other side of the track do not count. */
export function neighboursOf(rows: PanelRow[]): Neighbours[] {
  const known = found.get(rows);
  if (known) return known;
  const list = rows.map((row, i) => {
    let east = -1;
    let west = -1;
    let toEast = Infinity;
    let toWest = Infinity;
    const around: { j: number; u: number; past: number }[] = [];
    rows.forEach((other, j) => {
      if (i === j) return;
      const { u, v } = toRowAxes(row.center, row.turn, other.center.x, other.center.z);
      const lean = ((other.turn - row.turn) * Math.PI) / 180;
      const [c, s] = lean ? [Math.abs(Math.cos(lean)), Math.abs(Math.sin(lean))] : [1, 0];
      const past = Math.abs(v) - (row.length + other.length * c) / 2 - HALF * s;
      const dx = Math.sign(u) * Math.max(0.01, Math.abs(u) - (other.length / 2) * s - HALF * (c - 1));
      if (past < 16) around.push({ j, u: dx, past });
      if (past > -1) return;
      if (dx > 0 && dx < toEast) [toEast, east] = [dx, j];
      if (dx < 0 && -dx < toWest) [toWest, west] = [-dx, j];
    });
    // What stands behind the nearest rows is in their shade already.
    const near = around.filter(({ u, past }) => {
      const wide = Math.abs(u);
      return wide <= Math.min(24, u > 0 ? toEast : toWest) + 1.2 && past <= wide * 0.6;
    }).map(({ j }) => j);
    return { gap: Math.min(toEast, toWest), east, west, near };
  });
  found.set(rows, list);
  return list;
}

/**
 * Single-axis tracking around the axis of a row, with backtracking: when the sun is low the
 * rows flatten out so they stop shading each other. Radians, positive faces east.
 */
export function trackerAngle(sun: SunState, gap: number, tracker: TrackerSpec, turn = 0): number {
  const { x, y } = sunFor(sun, turn).direction;
  if (y <= 0.02) return 0;
  let angle = Math.atan2(x, y);
  const fit = (Math.abs(Math.cos(angle)) * gap) / tracker.width;
  if (fit < 1) angle -= Math.sign(angle) * Math.acos(fit);
  const max = tracker.maxTiltDeg * DEG;
  return Math.max(-max, Math.min(max, angle));
}

/** The angle of every row at one moment, in the order of the list. */
export function rowAngles(sun: SunState, rows: PanelRow[], tracker: TrackerSpec): number[] {
  const beside = neighboursOf(rows);
  return rows.map((row, i) =>
    row.tilt === 'sun' ? trackerAngle(sun, beside[i].gap, tracker, row.turn) : row.tilt * DEG,
  );
}

/** Share of a row's glass that lies in the shade of the rows next to it, from 0 to 1. */
export function shadeFromNeighbour(
  sun: SunState,
  rows: PanelRow[],
  angles: number[],
  width: number,
  i: number,
): number {
  if (sun.direction.y <= 0.02) return 0;
  let share = 0;
  for (const j of neighboursOf(rows)[i].near) {
    share += rows[j].turn === rows[i].turn
      ? shadeAlongside(sunFor(sun, rows[i].turn), rows, angles, width, i, j)
      : shadeAcross(sun, rows[j], angles[j], rows[i], angles[i], width);
    if (share >= 1) return 1;
  }
  return share;
}

/** Shade of one row on another that runs the same way. The sun is seen from the rows. */
function shadeAlongside(sun: SunState, rows: PanelRow[], angles: number[], width: number, i: number, j: number): number {
  const { x: sx, y: sy, z: sz } = sun.direction;
  if (Math.abs(sx) < 0.05) return 0;
  const { u, v } = toRowAxes(rows[i].center, rows[i].turn, rows[j].center.x, rows[j].center.z);
  if (u > 0 !== sx > 0) return 0;
  // Seen from the sun, each row is a stripe. Work out how much of this stripe the other covers.
  const half = (k: number) => (width / 2) * Math.abs(Math.cos(angles[k]) * sy + Math.sin(angles[k]) * sx);
  const [hi, hj, ui, uj] = [half(i), half(j), -rows[i].height * sx, u * sy - rows[j].height * sx];
  const across = Math.min(ui + hi, uj + hj) - Math.max(ui - hi, uj - hj);
  if (across < 0.01 || hi < 0.01) return 0;
  const me = rows[i];
  const other = rows[j];
  const z = v - (u * sz) / sx;
  const along = Math.min(me.length / 2, z + other.length / 2) - Math.max(-me.length / 2, z - other.length / 2);
  if (along <= 0) return 0;
  return Math.min(1, across / (2 * hi)) * Math.min(1, along / me.length);
}

/** Shade of one row on another that runs another way: its corners, carried along the light onto the glass. */
function shadeAcross(sun: SunState, from: PanelRow, fromAngle: number, to: PanelRow, toAngle: number, width: number): number {
  const s = sunFor(sun, to.turn).direction;
  const [c, d] = [Math.cos(toAngle), Math.sin(toAngle)];
  const facing = s.x * d + s.y * c;
  if (Math.abs(facing) < 0.05) return 0;
  const [half, high] = [(width / 2) * Math.cos(fromAngle), (width / 2) * Math.sin(fromAngle)];
  let before = 0;
  const shape = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): [number, number] => {
    const p = toGround(from.center, from.turn, a * half, (b * from.length) / 2);
    const { u, v } = toRowAxes(to.center, to.turn, p.x, p.z);
    const y = from.height - a * high - to.height;
    const t = (u * d + y * c) / facing;
    before += t;
    return [(u - s.x * t) * c - (y - s.y * t) * d, v - s.z * t];
  });
  // A row that is further from the sun throws its shade away from this one.
  if (before <= 0) return 0;
  return sizeOf(clipped(shape, width / 2, to.length / 2)) / (width * to.length);
}

/** The side of a row that its neighbour's shade reaches first. */
export function shadedSide(sun: SunState, rows: PanelRow[], angles: number[], i: number): 'east' | 'west' {
  const { x: sx, y: sy } = sunFor(sun, rows[i].turn).direction;
  const { east, west } = neighboursOf(rows)[i];
  const j = sx > 0 ? east : west;
  if (j < 0) return sx > 0 ? 'east' : 'west';
  const { u } = toRowAxes(rows[i].center, rows[i].turn, rows[j].center.x, rows[j].center.z);
  // Seen from the sun: does the east edge lie on the side where the other row is?
  const eastEdge = Math.cos(angles[i]) * sy + Math.sin(angles[i]) * sx;
  const other = u * sy - (rows[j].height - rows[i].height) * sx;
  return eastEdge > 0 === other > 0 ? 'east' : 'west';
}

/** Corners of the shadow of one row on the ground, in order. */
function shadowOf(row: PanelRow, angle: number, width: number, kx: number, kz: number): GroundPoint[] {
  const [half, high] = [(width / 2) * Math.cos(angle), (width / 2) * Math.sin(angle)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const p = toGround(row.center, row.turn, a * half, (b * row.length) / 2);
    const y = row.height - a * high;
    return { x: p.x - y * kx, z: p.z - y * kz };
  });
}

/** Where a line from north to south goes into a shape without dents, and where it comes out. */
function cutAt(shape: GroundPoint[], x: number): [number, number] | null {
  let [low, high] = [Infinity, -Infinity];
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length];
    if (a.x > x === b.x > x) return;
    const z = a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
    low = Math.min(low, z);
    high = Math.max(high, z);
  });
  return high > low ? [low, high] : null;
}

const COLUMN = 0.5;
const columns = new Float64Array(2000);

/** The parts of a tracker that decide how much light it keeps away. */
type Shading = Pick<TrackerSpec, 'width' | 'through'>;

/** Share of direct sun that the panels keep from some strips of ground at one moment, from 0 to 1. */
export function shadedShare(
  strips: GroundRect[],
  sun: SunState,
  rows: PanelRow[],
  angles: ArrayLike<number>,
  { width, through }: Shading,
): number {
  const { x, y, z } = sun.direction;
  if (y <= 0.02) return 1;
  const kx = x / y;
  const kz = z / y;
  let shaded = 0;
  let total = 0;
  for (const s of strips) {
    const depth = s.maxZ - s.minZ;
    const wide = s.maxX - s.minX;
    const n = Math.min(columns.length, Math.max(1, Math.round(wide / COLUMN)));
    const cell = wide / n;
    columns.fill(0, 0, n);
    let from = Infinity;
    let to = -Infinity;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (row.turn) {
        const shape = shadowOf(row, angles[r], width, kx, kz);
        const b = boundsOf(shape);
        if (b.maxX <= s.minX || b.minX >= s.maxX || b.maxZ <= s.minZ || b.minZ >= s.maxZ) continue;
        const last = Math.min(n - 1, Math.floor((b.maxX - s.minX) / cell));
        for (let i = Math.max(0, Math.floor((b.minX - s.minX) / cell)); i <= last; i++) {
          const cut = cutAt(shape, s.minX + (i + 0.5) * cell);
          if (!cut) continue;
          const [z0, z1] = [Math.max(cut[0], s.minZ), Math.min(cut[1], s.maxZ)];
          if (z0 >= z1) continue;
          from = Math.min(from, z0);
          to = Math.max(to, z1);
          columns[i] += (z1 - z0) / depth;
        }
        continue;
      }
      const half = (width / 2) * Math.abs(Math.cos(angles[r]) + Math.sin(angles[r]) * kx);
      const middle = row.center.x - row.height * kx;
      const a = Math.max(middle - half, s.minX) - s.minX;
      const b = Math.min(middle + half, s.maxX) - s.minX;
      if (a >= b) continue;
      const mid = row.center.z - row.height * kz;
      const z0 = Math.max(mid - row.length / 2, s.minZ);
      const z1 = Math.min(mid + row.length / 2, s.maxZ);
      if (z0 >= z1) continue;
      from = Math.min(from, z0);
      to = Math.max(to, z1);
      const part = (z1 - z0) / depth;
      const last = Math.min(n - 1, Math.floor(b / cell));
      for (let i = Math.floor(a / cell); i <= last; i++) {
        columns[i] += (part * (Math.min(b, (i + 1) * cell) - Math.max(a, i * cell))) / cell;
      }
    }
    // Where shadows lie over each other, the ground is not any darker.
    const most = to > from ? (to - from) / depth : 0;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Math.min(most, columns[i]);
    shaded += (sum / n) * wide * depth;
    total += wide * depth;
  }
  return total ? (shaded / total) * (1 - through) : 0;
}

/** Share of sky light that reaches one spot on the ground between and below the panels. */
export function skyView(x: number, z: number, rows: PanelRow[], { width, through }: Shading): number {
  let hidden = 0;
  for (const { center, height, length, turn } of rows) {
    // The same from both sides, so which way the row is seen makes no difference.
    const { u: dx, v: dz } = toRowAxes(center, turn, x, z);
    if (Math.abs(dx) > SKY_REACH) continue;
    if (Math.abs(dz) > length / 2 + SKY_REACH) continue;
    const sine = (d: number) => d / Math.hypot(d, height);
    const acrossRow = (sine(dx + width / 2) - sine(dx - width / 2)) / 2;
    const alongRow = (sine(dz + length / 2) - sine(dz - length / 2)) / 2;
    hidden += acrossRow * alongRow;
  }
  return 1 - SKY_BLOCK * Math.min(1, hidden) * (1 - through);
}

/** Average of `skyView` over some strips of ground. */
export function meanSkyView(strips: GroundRect[], rows: PanelRow[], tracker: Shading): number {
  if (!rows.length) return 1;
  let sum = 0;
  let total = 0;
  for (const s of strips) {
    const nx = Math.max(2, Math.round((s.maxX - s.minX) / 1.1));
    const nz = Math.max(2, Math.round((s.maxZ - s.minZ) / 4));
    let here = 0;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        here += skyView(
          s.minX + ((i + 0.5) / nx) * (s.maxX - s.minX),
          s.minZ + ((j + 0.5) / nz) * (s.maxZ - s.minZ),
          rows,
          tracker,
        );
      }
    }
    sum += (here / (nx * nz)) * rectArea(s);
    total += rectArea(s);
  }
  return total ? sum / total : 1;
}

export interface DailyLight {
  bounds: GroundRect;
  /** Grid size: `nx` cells west to east, `nz` cells north to south. */
  nx: number;
  nz: number;
  /** Share of open-field light reaching each cell over the day, from 0 to 1; -1 outside the field. */
  share: Float32Array;
  /** Average share per crop zone. */
  zoneShare: Record<string, number>;
  /** Daily light in the open field, in mol/m2/day. */
  openMol: number;
}

const CELL = 1;
const STEP_MIN = 20;
let cached: { date: string; layout: SiteLayout; value: DailyLight } | null = null;
let sky: { rows: PanelRow[]; around: string; view: Float32Array } | null = null;

/** Traces the sun across one whole day and adds up the light reaching every square metre. */
export function dailyLight(date: string, layout: SiteLayout): DailyLight {
  if (cached?.date === date && cached.layout === layout) return cached.value;

  const { site, tracker, rows, zones } = layout;
  const b = site.boundary;
  const around = site.around?.shading.length ? site.around : null;
  const nx = Math.round((b.maxX - b.minX) / CELL);
  const nz = Math.round((b.maxZ - b.minZ) / CELL);
  const direct = new Float32Array(nx * nz);
  /**
   * The last step in which a cell was in shadow, so overlapping shadows count once: twice the step
   * below a panel, one more below a house.
   */
  const shadedAt = new Int16Array(nx * nz).fill(-1);

  let directSum = 0;
  let diffuseSum = 0;

  for (let min = 0; min < 1440; min += STEP_MIN) {
    const sun = sunAt(siteTimeToIso(date, min, site.timeZone), site.origin);
    const light = irradianceAt(date, min, sun, site.climate);
    diffuseSum += light.diffuse;
    if (sun.altitudeDeg < LOW_SUN_DEG) {
      // Too low for useful direct light; count it as diffuse.
      diffuseSum += light.direct;
      continue;
    }
    directSum += light.direct;

    const angles = rowAngles(sun, rows, tracker);
    const kx = sun.direction.x / sun.direction.y;
    const kz = sun.direction.z / sun.direction.y;
    const step = (min / STEP_MIN) * 2;
    rows.forEach((row, r) => {
      if (row.turn) {
        const shape = shadowOf(row, angles[r], tracker.width, kx, kz);
        const { minX, maxX } = boundsOf(shape);
        const last = Math.min(nx - 1, Math.floor((maxX - b.minX) / CELL - 0.5));
        for (let ix = Math.max(0, Math.ceil((minX - b.minX) / CELL - 0.5)); ix <= last; ix++) {
          const cut = cutAt(shape, b.minX + (ix + 0.5) * CELL);
          if (!cut) continue;
          const j1 = Math.min(nz - 1, Math.floor((cut[1] - b.minZ) / CELL - 0.5));
          for (let iz = Math.max(0, Math.ceil((cut[0] - b.minZ) / CELL - 0.5)); iz <= j1; iz++) shadedAt[iz * nx + ix] = step;
        }
        return;
      }
      // The shadow of a panel is a slanted rectangle on the ground.
      const sinT = Math.sin(angles[r]);
      const stretch = Math.cos(angles[r]) + sinT * kx;
      const half = (tracker.width / 2) * Math.abs(stretch);
      if (half < 0.01) return;
      const middle = row.center.x - row.height * kx;
      const i0 = Math.max(0, Math.ceil((middle - half - b.minX) / CELL - 0.5));
      const i1 = Math.min(nx - 1, Math.floor((middle + half - b.minX) / CELL - 0.5));
      for (let ix = i0; ix <= i1; ix++) {
        const across = (b.minX + (ix + 0.5) * CELL - middle) / stretch;
        const z = row.center.z - (row.height - across * sinT) * kz;
        const j0 = Math.max(0, Math.ceil((z - row.length / 2 - b.minZ) / CELL - 0.5));
        const j1 = Math.min(nz - 1, Math.floor((z + row.length / 2 - b.minZ) / CELL - 0.5));
        for (let iz = j0; iz <= j1; iz++) shadedAt[iz * nx + ix] = step;
      }
    });
    if (around) castHouseShadows(around, sun, b, nx, nz, (cell) => (shadedAt[cell] = step + 1));
    for (let i = 0; i < direct.length; i++) {
      if (shadedAt[i] === step) direct[i] += light.direct * tracker.through;
      else if (shadedAt[i] !== step + 1) direct[i] += light.direct;
    }
  }

  const aroundKey = around?.key ?? '';
  if (sky?.rows !== rows || sky.around !== aroundKey || sky.view.length !== nx * nz) {
    const beside = around && skyBesideHouses(around, b, nx, nz);
    const view = new Float32Array(nx * nz);
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const x = b.minX + (ix + 0.5) * CELL;
        const z = b.minZ + (iz + 0.5) * CELL;
        const cell = iz * nx + ix;
        view[cell] = isInside(site.outline, x, z)
          ? skyView(x, z, rows, tracker) * (beside ? beside[cell] : 1)
          : -1;
      }
    }
    sky = { rows, around: aroundKey, view };
  }

  const total = directSum + diffuseSum || 1;
  const share = new Float32Array(nx * nz);
  for (let i = 0; i < share.length; i++) {
    share[i] = sky.view[i] < 0 ? -1 : (direct[i] + diffuseSum * sky.view[i]) / total;
  }

  const zoneShare: Record<string, number> = {};
  for (const zone of zones) {
    let sum = 0;
    let n = 0;
    for (const s of zone.strips) {
      for (let z = s.minZ + 0.5; z < s.maxZ; z += CELL) {
        for (let x = s.minX + 0.5; x < s.maxX; x += CELL) {
          const ix = Math.floor((x - b.minX) / CELL);
          const iz = Math.floor((z - b.minZ) / CELL);
          sum += Math.max(0, share[iz * nx + ix]);
          n++;
        }
      }
    }
    zoneShare[zone.id] = sum / n;
  }

  const openMol = ((directSum + diffuseSum) * PAR_PER_WATT * STEP_MIN * 60) / 1e6;
  const value: DailyLight = { bounds: b, nx, nz, share, zoneShare, openMol };
  cached = { date, layout, value };
  return value;
}
