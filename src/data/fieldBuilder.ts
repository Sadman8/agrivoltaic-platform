import type {
  CropKind,
  CropZone,
  FieldSpec,
  GroundRect,
  PanelRow,
  SensorNode,
  SiteLayout,
} from '../types/platform';
import { hash01 } from './weather';

/** Length of one bay: two modules side by side. The 3D models are made to this size. */
export const BAY_LENGTH = 40 / 34;
export const MODULE_KW = 0.58;
export const ROW_LENGTH = 40;
export const PANEL_WIDTH = 4.6;
export const MODULES_PER_ROW = 68;

type CropFacts = Pick<
  CropZone,
  'crop' | 'color' | 'baseMoisture' | 'moistureRange' | 'dailyLightRange' | 'ndvi'
>;

/** What each crop looks like and likes. Used for the demo and for fields people add. */
export const CROPS: Record<CropKind, CropFacts> = {
  lettuce: {
    crop: 'Lettuce',
    color: '#86b84a',
    baseMoisture: 25,
    moistureRange: [23, 36],
    dailyLightRange: [14, 26],
    ndvi: 0.78,
  },
  strawberry: {
    crop: 'Strawberries',
    color: '#4f8f3f',
    baseMoisture: 24,
    moistureRange: [22, 34],
    dailyLightRange: [17, 30],
    ndvi: 0.71,
  },
  broccoli: {
    crop: 'Broccoli',
    color: '#5d9478',
    baseMoisture: 27,
    moistureRange: [24, 38],
    dailyLightRange: [18, 34],
    ndvi: 0.74,
  },
  potato: {
    crop: 'Potatoes',
    color: '#5f8f35',
    baseMoisture: 25,
    moistureRange: [23, 35],
    dailyLightRange: [20, 38],
    ndvi: 0.7,
  },
  spinach: {
    crop: 'Spinach',
    color: '#3f7f3c',
    baseMoisture: 26,
    moistureRange: [23, 37],
    dailyLightRange: [13, 25],
    ndvi: 0.81,
  },
  bean: {
    crop: 'Climbing beans',
    color: '#6da046',
    baseMoisture: 25,
    moistureRange: [22, 36],
    dailyLightRange: [18, 35],
    ndvi: 0.69,
  },
};

export const CROP_KINDS = Object.keys(CROPS) as CropKind[];

/** Limits for the form. They keep a field inside the drawn countryside and drawable at speed. */
export const LIMITS = {
  latitude: [-65, 65],
  longitude: [-180, 180],
  rowsPerSide: [3, 16],
  rowSpacing: [6.5, 12],
  panelHeight: [2.5, 5],
  crops: [1, 6],
} as const;

const ROAD_HALF = 3;
const BLOCK_NEAR = 6;
const BLOCK_FAR = 48;
const OPEN_WIDTH = 32;

/** Draws up a whole field from the few things a person fills in. */
export function buildField(spec: FieldSpec): SiteLayout {
  const { rowsPerSide, rowSpacing, panelHeight, crops } = spec;
  const covered = rowsPerSide * rowSpacing;
  const total = covered + 9 + OPEN_WIDTH;
  const west = -Math.round(total / 2);
  const openWest = west + covered + 9;
  const boundary: GroundRect = { minX: west - 7, maxX: west + total + 6, minZ: -55, maxZ: 55 };

  const rows: PanelRow[] = [];
  const zones: CropZone[] = [];
  const sensors: SensorNode[] = [];

  // Panels sit on both sides of the track; the crops share them out from north-west to south-east.
  const northCount = Math.ceil(crops.length / 2);
  const sides = [
    { block: 'N', sign: -1, crops: crops.slice(0, northCount) },
    { block: 'S', sign: 1, crops: crops.length > 1 ? crops.slice(northCount) : crops },
  ];
  for (const { block, sign, crops: planted } of sides) {
    for (let i = 0; i < rowsPerSide; i++) {
      const id = `${block}-${String(i + 1).padStart(2, '0')}`;
      rows.push({
        id,
        name: `Panel row ${id}`,
        center: { x: west + (i + 0.5) * rowSpacing, z: sign * 27 },
        moduleCount: MODULES_PER_ROW,
        ratedKw: MODULES_PER_ROW * MODULE_KW,
        health: 0.95 + 0.05 * hash01(`${spec.id}${id}`),
      });
    }
    planted.forEach((kind, i) => {
      // Crop borders fall half-way between two rows of panels.
      const from = Math.round((i * rowsPerSide) / planted.length);
      const to = Math.round(((i + 1) * rowsPerSide) / planted.length);
      if (to === from) return;
      const id = `Z${zones.length + 1}`;
      const facts = CROPS[kind];
      const z: [number, number] = sign < 0 ? [-BLOCK_FAR, -BLOCK_NEAR] : [BLOCK_NEAR, BLOCK_FAR];
      const bounds: GroundRect = {
        minX: west + from * rowSpacing + 0.5,
        maxX: west + to * rowSpacing - 0.5,
        minZ: z[0],
        maxZ: z[1],
      };
      zones.push({ ...facts, id, name: facts.crop, plant: kind, bounds, underPanels: true });
      const gap = Math.max(1, Math.round((to - from) / 2));
      // With a single row there is no gap between rows, so the probe stands beside the row.
      const x = to - from > 1 ? west + (from + gap) * rowSpacing : bounds.minX + 1;
      sensors.push({
        id: `soil-${id.toLowerCase()}`,
        name: `${facts.crop} soil probe`,
        kind: 'soil',
        position: { x, z: sign * (17 + 18 * hash01(`${spec.id}${id}probe`)) },
        zoneId: id,
        underPanels: true,
        online: true,
        batteryPct: 65 + Math.round(34 * hash01(`${spec.id}${id}battery`)),
      });
    });
  }

  // A strip without panels, growing the first crop, to compare with.
  const openId = `Z${zones.length + 1}`;
  const openFacts = CROPS[crops[0]];
  zones.push({
    ...openFacts,
    id: openId,
    name: `${openFacts.crop}, open field`,
    plant: crops[0],
    bounds: { minX: openWest, maxX: openWest + OPEN_WIDTH, minZ: -BLOCK_FAR, maxZ: -BLOCK_NEAR },
    underPanels: false,
    baseMoisture: openFacts.baseMoisture - 6,
    ndvi: openFacts.ndvi - 0.16,
  });
  const openMiddle = openWest + OPEN_WIDTH / 2;
  const station = (
    id: string,
    name: string,
    kind: SensorNode['kind'],
    x: number,
    z: number,
    zoneId: string | null,
    underPanels: boolean,
  ): SensorNode => ({
    id, name, kind, position: { x, z }, zoneId, underPanels, online: true, batteryPct: 95,
  });
  sensors.push(
    station(`soil-${openId.toLowerCase()}`, 'Open field soil probe', 'soil', openMiddle, -18, openId, false),
    station(
      'light-under', 'Light sensor under panels', 'light',
      west + Math.max(1, Math.floor(rowsPerSide / 2)) * rowSpacing, -11, zones[0].id, true,
    ),
    station('light-open', 'Light sensor in open field', 'light', openMiddle + 6, -36, openId, false),
    station('weather', 'Weather station', 'weather', openMiddle, 42, null, false),
  );

  return {
    site: {
      id: spec.id,
      name: spec.name,
      origin: { lat: spec.lat, lng: spec.lng },
      timeZone: spec.timeZone,
      boundary,
      road: { minX: boundary.minX, maxX: boundary.maxX, minZ: -ROAD_HALF, maxZ: ROAD_HALF },
      yard: { minX: openWest - 0.5, maxX: openWest + OPEN_WIDTH + 1.5, minZ: 9, maxZ: 35 },
    },
    tracker: {
      pitch: rowSpacing,
      width: PANEL_WIDTH,
      length: ROW_LENGTH,
      hubHeight: panelHeight,
      maxTiltDeg: 55,
    },
    rows,
    zones,
    sensors,
  };
}
