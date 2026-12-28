import { irradianceAt, PAR_PER_WATT } from '../data/weather';
import type { GroundRect, SiteLayout, TrackerSpec } from '../types/platform';
import { siteTimeToIso, sunAt, type SunState } from './sunPosition';

const DEG = Math.PI / 180;

/** Share of the open sky's diffuse light that still reaches the ground between the rows. */
export const SKY_VIEW_UNDER_PANELS = 0.68;

/**
 * Single-axis tracking around a north-south axis, with backtracking: when the sun is low the
 * rows flatten out so they stop shading each other. Radians, positive faces east.
 */
export function trackerAngle(sun: SunState, tracker: TrackerSpec): number {
  const { x, y } = sun.direction;
  if (y <= 0.02) return 0;
  let angle = Math.atan2(x, y);
  const fit = (Math.abs(Math.cos(angle)) * tracker.pitch) / tracker.width;
  if (fit < 1) angle -= Math.sign(angle) * Math.acos(fit);
  const max = tracker.maxTiltDeg * DEG;
  return Math.max(-max, Math.min(max, angle));
}

/** Share of the ground between rows that sits in panel shadow right now, from 0 to 1. */
export function shadedFraction(sun: SunState, angle: number, tracker: TrackerSpec): number {
  const { x, y } = sun.direction;
  if (y <= 0.02) return 1;
  const shadow = tracker.width * Math.abs(Math.cos(angle) + Math.sin(angle) * (x / y));
  return Math.min(1, shadow / tracker.pitch);
}

export interface DailyLight {
  bounds: GroundRect;
  /** Grid size: `nx` cells west to east, `nz` cells north to south. */
  nx: number;
  nz: number;
  /** Share of open-field light reaching each cell over the day, from 0 to 1. */
  share: Float32Array;
  /** Average share per crop zone. */
  zoneShare: Record<string, number>;
  /** Daily light in the open field, in mol/m2/day. */
  openMol: number;
}

const CELL = 1;
const STEP_MIN = 20;
let cached: { date: string; layout: SiteLayout; value: DailyLight } | null = null;

/** Traces the sun across one whole day and adds up the light reaching every square metre. */
export function dailyLight(date: string, layout: SiteLayout): DailyLight {
  if (cached?.date === date && cached.layout === layout) return cached.value;

  const { site, tracker, rows, zones } = layout;
  const b = site.boundary;
  const nx = Math.round((b.maxX - b.minX) / CELL);
  const nz = Math.round((b.maxZ - b.minZ) / CELL);
  const direct = new Float32Array(nx * nz);

  const rowX = [...new Set(rows.map((r) => r.center.x))].sort((p, q) => p - q);
  const blockZ = [...new Set(rows.map((r) => r.center.z))];
  const firstX = rowX[0];
  const lastX = rowX[rowX.length - 1];
  const halfW = tracker.width / 2;
  const halfL = tracker.length / 2;

  let directSum = 0;
  let diffuseSum = 0;

  for (let min = 0; min < 1440; min += STEP_MIN) {
    const iso = siteTimeToIso(date, min, site.timeZone);
    const sun = sunAt(iso, site.origin);
    const light = irradianceAt(date, min, sun);
    diffuseSum += light.diffuse;
    if (sun.altitudeDeg < 3) {
      // Too low for useful direct light; count it as diffuse.
      diffuseSum += light.direct;
      continue;
    }
    directSum += light.direct;

    const angle = trackerAngle(sun, tracker);
    const sinT = Math.sin(angle);
    const kx = sun.direction.x / sun.direction.y;
    const kz = sun.direction.z / sun.direction.y;
    const stretch = Math.cos(angle) + sinT * kx;

    for (let ix = 0; ix < nx; ix++) {
      // Follow the ray from this cell up towards the sun until it meets a row.
      const atHub = b.minX + (ix + 0.5) * CELL + tracker.hubHeight * kx;
      const i = Math.round((atHub - firstX) / tracker.pitch);
      let inShadowColumn = false;
      let shift = 0;
      if (i >= 0 && i < rowX.length) {
        const w = (atHub - rowX[i]) / stretch;
        if (Math.abs(w) < halfW) {
          inShadowColumn = true;
          shift = (tracker.hubHeight - w * sinT) * kz;
        }
      }
      for (let iz = 0; iz < nz; iz++) {
        let lit = true;
        if (inShadowColumn) {
          const z = b.minZ + (iz + 0.5) * CELL + shift;
          for (const cz of blockZ) if (Math.abs(z - cz) < halfL) lit = false;
        }
        if (lit) direct[iz * nx + ix] += light.direct;
      }
    }
  }

  const total = directSum + diffuseSum || 1;
  const share = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = b.minX + (ix + 0.5) * CELL;
      const z = b.minZ + (iz + 0.5) * CELL;
      const covered =
        x > firstX - tracker.pitch / 2 &&
        x < lastX + tracker.pitch / 2 &&
        blockZ.some((cz) => Math.abs(z - cz) < halfL);
      const sky = covered ? SKY_VIEW_UNDER_PANELS : 1;
      share[iz * nx + ix] = (direct[iz * nx + ix] + diffuseSum * sky) / total;
    }
  }

  const zoneShare: Record<string, number> = {};
  for (const zone of zones) {
    let sum = 0;
    let n = 0;
    for (let z = zone.bounds.minZ + 0.5; z < zone.bounds.maxZ; z += CELL) {
      for (let x = zone.bounds.minX + 0.5; x < zone.bounds.maxX; x += CELL) {
        const ix = Math.floor((x - b.minX) / CELL);
        const iz = Math.floor((z - b.minZ) / CELL);
        sum += share[iz * nx + ix];
        n++;
      }
    }
    zoneShare[zone.id] = sum / n;
  }

  const openMol = ((directSum + diffuseSum) * PAR_PER_WATT * STEP_MIN * 60) / 1e6;
  const value: DailyLight = { bounds: b, nx, nz, share, zoneShare, openMol };
  cached = { date, layout, value };
  return value;
}
