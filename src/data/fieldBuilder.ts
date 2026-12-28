import type {
  CropKind,
  CropZone,
  FieldSpec,
  GroundRect,
  PanelRow,
  SensorNode,
  SiteLayout,
  TrackerSpec,
} from '../types/platform';
import { CROPS } from './crops';
import { bestPlanting } from './growthModel';
import { hash01 } from './weather';

/** Length of one bay: two modules side by side. The 3D models are made to this size. */
export const BAY_LENGTH = 40 / 34;
export const MODULE_KW = 0.58;
export const ROW_LENGTH = 40;
export const PANEL_WIDTH = 4.6;
export const MODULES_PER_ROW = 68;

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

/** The part of a crop's facts that a zone carries with it. */
export function zoneLooks(kind: CropKind) {
  const { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi } = CROPS[kind];
  return { crop, color, baseMoisture, moistureRange, dailyLightRange, ndvi, plant: kind };
}

/** Draws up a whole field from the few things a person fills in. */
export function buildField(spec: FieldSpec): SiteLayout {
  const { rowsPerSide, rowSpacing, panelHeight, crops } = spec;
  const covered = rowsPerSide * rowSpacing;
  const total = covered + 9 + OPEN_WIDTH;
  const west = -Math.round(total / 2);
  const openWest = west + covered + 9;
  const boundary: GroundRect = { minX: west - 7, maxX: west + total + 6, minZ: -55, maxZ: 55 };

  const origin = { lat: spec.lat, lng: spec.lng };
  const tracker: TrackerSpec = {
    pitch: rowSpacing,
    width: PANEL_WIDTH,
    length: ROW_LENGTH,
    hubHeight: panelHeight,
    maxTiltDeg: 55,
  };
  const plantingOf = (i: number) => {
    const chosen = spec.plantingDays?.[i];
    return {
      planted: chosen || bestPlanting(crops[i], { origin, tracker }),
      plantedAtBest: !chosen,
      planting: i,
    };
  };

  const rows: PanelRow[] = [];
  const zones: CropZone[] = [];
  const sensors: SensorNode[] = [];

  // Panels sit on both sides of the track; the crops share them out from north-west to south-east.
  const northCount = Math.ceil(crops.length / 2);
  const sides = [
    { block: 'N', sign: -1, first: 0, crops: crops.slice(0, northCount) },
    {
      block: 'S',
      sign: 1,
      first: crops.length > 1 ? northCount : 0,
      crops: crops.length > 1 ? crops.slice(northCount) : crops,
    },
  ];
  for (const { block, sign, first, crops: planted } of sides) {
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
      const facts = zoneLooks(kind);
      const z: [number, number] = sign < 0 ? [-BLOCK_FAR, -BLOCK_NEAR] : [BLOCK_NEAR, BLOCK_FAR];
      const bounds: GroundRect = {
        minX: west + from * rowSpacing + 0.5,
        maxX: west + to * rowSpacing - 0.5,
        minZ: z[0],
        maxZ: z[1],
      };
      zones.push({
        ...facts, id, name: facts.crop, bounds, underPanels: true, ...plantingOf(first + i),
      });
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
  const openFacts = zoneLooks(crops[0]);
  zones.push({
    ...openFacts,
    id: openId,
    name: `${openFacts.crop}, open field`,
    ...plantingOf(0),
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
      origin,
      timeZone: spec.timeZone,
      boundary,
      road: { minX: boundary.minX, maxX: boundary.maxX, minZ: -ROAD_HALF, maxZ: ROAD_HALF },
      yard: { minX: openWest - 0.5, maxX: openWest + OPEN_WIDTH + 1.5, minZ: 9, maxZ: 35 },
    },
    tracker,
    rows,
    zones,
    sensors,
  };
}
