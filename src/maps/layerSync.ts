import { equipmentOf } from '../data/equipment';
import { panelOffset } from '../data/panelHealth';
import type { DailyLight } from '../geo/shadeModel';
import { rectArea } from '../geo/shapes';
import type {
  CropTint,
  CropZone,
  GroundPoint,
  SelectedEntity,
  SiteLayout,
  Status,
  TelemetryFrame,
} from '../types/platform';

/**
 * Everything the 2D map and the 3D scene must agree on: colours, scales and what part of the
 * field is in view. Both views import from here so they can never drift apart.
 */

export const COLORS = {
  panel: '#23407c',
  panelEdge: '#8fa9dc',
  select: '#f0a818',
  soil: '#7a5a3f',
  road: '#c9bfa9',
  boundary: '#17233d',
};

export const STATUS_COLORS: Record<Status, string> = {
  nominal: '#3f9b46',
  warning: '#e59a12',
  offline: '#c2402d',
};

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

function toHex(c: Rgb): string {
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

function sampleRgb(stops: readonly (readonly [number, string])[], value: number): Rgb {
  if (value <= stops[0][0]) return toRgb(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    const [hi, hiColor] = stops[i];
    const [lo, loColor] = stops[i - 1];
    if (value <= hi) {
      const t = (value - lo) / (hi - lo);
      return mix(toRgb(loColor), toRgb(hiColor), t);
    }
  }
  return toRgb(stops[stops.length - 1][1]);
}

export interface Scale {
  title: string;
  low: string;
  high: string;
  stops: readonly (readonly [number, string])[];
}

export const MOISTURE_SCALE: Scale = {
  title: 'Soil moisture',
  low: '18%',
  high: '34%',
  stops: [
    [18, '#d3a25f'],
    [24, '#c9c78a'],
    [29, '#5fa79c'],
    [34, '#1f5f7a'],
  ],
};

export const NDVI_SCALE: Scale = {
  title: 'Plant health (NDVI)',
  low: '0.15, bare soil',
  high: '0.85',
  stops: [
    [0.15, '#a88663'],
    [0.4, '#d3b550'],
    [0.6, '#a3b64b'],
    [0.75, '#5a9440'],
    [0.85, '#20602f'],
  ],
};

export const LIGHT_SCALE: Scale = {
  title: 'Light reaching the ground today',
  low: '20%',
  high: '100%',
  stops: [
    [0.2, '#2c2a5e'],
    [0.45, '#7d4a86'],
    [0.65, '#d6716b'],
    [0.85, '#f3b45a'],
    [1, '#fbe89a'],
  ],
};

export function scaleGradient(scale: Scale): string {
  const lo = scale.stops[0][0];
  const span = scale.stops[scale.stops.length - 1][0] - lo;
  const parts = scale.stops.map(([v, c]) => `${c} ${Math.round(((v - lo) / span) * 100)}%`);
  return `linear-gradient(to right, ${parts.join(', ')})`;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const FRESH = toRgb('#a9cf62');
const FADED = toRgb('#c2ab55');
const SOIL = toRgb('#94745a');

/** Colour of a crop's leaves: fresh and light on young plants, yellow when they die back. */
export function zoneColor(zone: CropZone, tint: CropTint, frame: TelemetryFrame | null): string {
  const reading = frame?.zones[zone.id];
  if (!reading) return zone.color;
  const { growth, moisturePct, now } = reading;
  if (tint === 'ndvi') return toHex(sampleRgb(NDVI_SCALE.stops, growth.ndvi));
  if (tint === 'moisture') return toHex(sampleRgb(MOISTURE_SCALE.stops, moisturePct));
  const young = mix(toRgb(now.color), FRESH, 0.5 * Math.max(0, 1 - growth.size / 0.7));
  return toHex(mix(young, FADED, growth.fading * 0.75));
}

/** Colour of a whole bed seen from above, where soil shows between small plants. */
export function bedColor(zone: CropZone, tint: CropTint, frame: TelemetryFrame | null): string {
  const leaves = zoneColor(zone, tint, frame);
  if (tint !== 'natural' || !frame) return leaves;
  return toHex(mix(SOIL, toRgb(leaves), frame.zones[zone.id].growth.cover));
}

/** Paints the day's light grid once; the map and the 3D ground both use this picture. */
export function paintDailyLight(light: DailyLight): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = light.nx;
  canvas.height = light.nz;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(light.nx, light.nz);
  for (let i = 0; i < light.share.length; i++) {
    // Ground outside the fence stays as it is.
    if (light.share[i] < 0) continue;
    const [r, g, b] = sampleRgb(LIGHT_SCALE.stops, light.share[i]);
    image.data[i * 4] = r;
    image.data[i * 4 + 1] = g;
    image.data[i * 4 + 2] = b;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface SkyColors {
  zenith: string;
  horizon: string;
}

const ZENITH: [number, string][] = [
  [-14, '#0d1630'],
  [-4, '#26386a'],
  [4, '#5479ad'],
  [14, '#5b93c9'],
  [35, '#3f7fc0'],
];
const HORIZON: [number, string][] = [
  [-14, '#18233f'],
  [-6, '#4a4568'],
  [0, '#d98b62'],
  [6, '#efc494'],
  [16, '#dfe3dc'],
  [35, '#cfe1ec'],
];

/** Sky colours by sun height; used for the 3D sky and for the day ribbon. */
export function skyColorsAt(altitudeDeg: number): SkyColors {
  return {
    zenith: toHex(sampleRgb(ZENITH, altitudeDeg)),
    horizon: toHex(sampleRgb(HORIZON, altitudeDeg)),
  };
}

/** The part of the field on screen, in a form both cameras understand. */
export interface FieldView {
  x: number;
  z: number;
  /** Metres of ground from the top to the bottom of the view. */
  span: number;
  /** Compass direction at the top of the view, in degrees. */
  bearing: number;
}

/** The middle of a crop, on the side of the track where most of it grows. */
export function middleOf({ strips }: Pick<CropZone, 'strips'>): GroundPoint {
  const north = strips.filter((s) => s.maxZ <= 0);
  const south = strips.filter((s) => s.maxZ > 0);
  const area = (list: typeof strips) => list.reduce((sum, s) => sum + rectArea(s), 0);
  const side = area(north) >= area(south) ? north : south;
  const total = area(side);
  return {
    x: side.reduce((sum, s) => sum + ((s.minX + s.maxX) / 2) * rectArea(s), 0) / total,
    z: side.reduce((sum, s) => sum + ((s.minZ + s.maxZ) / 2) * rectArea(s), 0) / total,
  };
}

/** Where an item is and how much ground to show around it, for "zoom to" in either view. */
/** How much of the yard fits in the view around each machine, in metres. */
const MACHINE_SPANS = { cabin: 9, battery: 7, box: 4, transformer: 8, pole: 16, tank: 9, pump: 4 };

export function locateEntity(
  layout: SiteLayout,
  { type, id, panel }: SelectedEntity,
): { x: number; y: number; z: number; span: number } | null {
  if (type === 'panel') {
    const row = layout.rows.find((r) => r.id === id);
    if (!row) return null;
    if (!panel) return { ...row.center, y: 2, span: 27 };
    const { dx, dz } = panelOffset(row, Math.min(panel, row.moduleCount), layout.tracker.width);
    return { x: row.center.x + dx, z: row.center.z + dz, y: row.height, span: 9 };
  }
  if (type === 'crop_zone') {
    const zone = layout.zones.find((z) => z.id === id);
    return zone ? { ...middleOf(zone), y: 0, span: 34 } : null;
  }
  if (type === 'machine') {
    const places = equipmentOf(layout);
    const spot = places[id as keyof typeof MACHINE_SPANS];
    return { x: spot.x, z: spot.z, y: 1.2, span: MACHINE_SPANS[id as keyof typeof MACHINE_SPANS] };
  }
  // Cameras and troubles come from the control panel, so whoever asks for those looks there.
  if (type !== 'sensor') return null;
  const sensor = layout.sensors.find((s) => s.id === id);
  const own = equipmentOf(layout).own[id ?? ''];
  if (own) return { x: own.x, z: own.z, y: own.y + 0.4, span: 2.6 };
  if (!sensor) return null;
  const tall = sensor.kind === 'weather';
  return { ...sensor.position, y: tall ? 2.6 : 0.6, span: tall ? 7 : 3 };
}

/** What to show when a field is opened: nearly all of it. */
export function openingView(layout: SiteLayout): FieldView {
  const { minX, maxX, minZ, maxZ } = layout.site.boundary;
  const span = Math.max(70, (maxX - minX) * 0.5, (maxZ - minZ) * 0.62);
  return { x: (minX + maxX) / 2 - 6, z: 10, span, bearing: 0 };
}

/** The view on screen now, so the map and the 3D field pick up where the other left off. */
export const viewLink: { current: FieldView } = {
  current: { x: 0, z: 10, span: 83, bearing: 0 },
};
