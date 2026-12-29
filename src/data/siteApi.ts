import { rectCorners } from '../geo/shapes';
import type {
  CropZone,
  Design,
  FieldSpec,
  LngLat,
  PanelRow,
  Real,
  SensorNode,
  SiteLayout,
  TrackerSpec,
} from '../types/platform';
import { withDesign } from './design';
import { buildField } from './fieldBuilder';
import { toRow, USUAL_BAYS } from './panels';
import { trackerParts } from './panelTypes';
import { hash01 } from './weather';

/** The demo field, laid out by hand. Everything in it is made-up sample data. */

const tracker: TrackerSpec = {
  pitch: 8.5,
  ...trackerParts(undefined),
  hubHeight: 3.6,
  maxTiltDeg: 55,
};

const ROWS_PER_BLOCK = 13;
const FIRST_ROW_X = -72;

function buildRows(): PanelRow[] {
  const rows: PanelRow[] = [];
  for (const [block, z] of [
    ['N', -27],
    ['S', 27],
  ] as const) {
    for (let i = 0; i < ROWS_PER_BLOCK; i++) {
      const id = `${block}-${String(i + 1).padStart(2, '0')}`;
      const setup = {
        id,
        x: FIRST_ROW_X + i * tracker.pitch,
        z,
        height: tracker.hubHeight,
        bays: USUAL_BAYS,
        tilt: 'sun' as const,
      };
      // One row is deliberately weak, so there is a fault to find.
      rows.push(toRow(setup, id === 'S-08' ? 0.63 : 0.95 + 0.05 * hash01(id), tracker));
    }
  }
  return rows;
}

const zoneList: Omit<CropZone, 'strips'>[] = [
  {
    id: 'Z1',
    name: 'Lettuce, under panels',
    crop: 'Lettuce',
    bounds: { minX: -77, maxX: -43, minZ: -48, maxZ: -6 },
    underPanels: true,
    plant: 'lettuce',
    color: '#86b84a',
    baseMoisture: 25,
    moistureRange: [23, 36],
    dailyLightRange: [14, 26],
    ndvi: 0.78,
    planted: '05-01',
    plantedAtBest: false,
    planting: 0,
  },
  {
    id: 'Z2',
    name: 'Strawberries',
    crop: 'Strawberries',
    bounds: { minX: -42, maxX: -9, minZ: -48, maxZ: -6 },
    underPanels: true,
    plant: 'strawberry',
    color: '#4f8f3f',
    baseMoisture: 24,
    moistureRange: [22, 34],
    dailyLightRange: [17, 30],
    ndvi: 0.71,
    planted: '03-01',
    plantedAtBest: false,
    planting: 1,
  },
  {
    id: 'Z3',
    name: 'Broccoli',
    crop: 'Broccoli',
    bounds: { minX: -8, maxX: 35, minZ: -48, maxZ: -6 },
    underPanels: true,
    plant: 'broccoli',
    color: '#5d9478',
    baseMoisture: 27,
    moistureRange: [24, 38],
    dailyLightRange: [18, 34],
    ndvi: 0.74,
    planted: '04-15',
    plantedAtBest: false,
    planting: 2,
  },
  {
    id: 'Z4',
    name: 'Potatoes',
    crop: 'Potatoes',
    bounds: { minX: -77, maxX: -43, minZ: 6, maxZ: 48 },
    underPanels: true,
    plant: 'potato',
    color: '#5f8f35',
    baseMoisture: 20,
    moistureRange: [23, 35],
    dailyLightRange: [20, 38],
    ndvi: 0.66,
    planted: '03-15',
    plantedAtBest: false,
    planting: 3,
  },
  {
    id: 'Z5',
    name: 'Spinach',
    crop: 'Spinach',
    bounds: { minX: -42, maxX: -9, minZ: 6, maxZ: 48 },
    underPanels: true,
    plant: 'spinach',
    color: '#3f7f3c',
    baseMoisture: 26,
    moistureRange: [23, 37],
    dailyLightRange: [13, 25],
    ndvi: 0.81,
    planted: '05-15',
    plantedAtBest: false,
    planting: 4,
  },
  {
    id: 'Z6',
    name: 'Climbing beans',
    crop: 'Climbing beans',
    bounds: { minX: -8, maxX: 35, minZ: 6, maxZ: 48 },
    underPanels: true,
    plant: 'bean',
    color: '#6da046',
    baseMoisture: 25,
    moistureRange: [22, 36],
    dailyLightRange: [18, 35],
    ndvi: 0.69,
    planted: '04-15',
    plantedAtBest: false,
    planting: 5,
  },
  {
    id: 'Z7',
    name: 'Lettuce, open field',
    crop: 'Lettuce',
    bounds: { minX: 44, maxX: 76, minZ: -48, maxZ: -6 },
    underPanels: false,
    plant: 'lettuce',
    color: '#9dbb55',
    baseMoisture: 19,
    moistureRange: [23, 36],
    dailyLightRange: [14, 26],
    ndvi: 0.58,
    planted: '05-01',
    plantedAtBest: false,
    planting: 0,
  },
];

const zones: CropZone[] = zoneList.map((z) => ({ ...z, strips: [z.bounds] }));

const probe = (
  zoneId: string,
  name: string,
  x: number,
  z: number,
  batteryPct: number,
  online = true,
): SensorNode => ({
  id: `soil-${zoneId.toLowerCase()}`,
  name,
  kind: 'soil',
  position: { x, z },
  zoneId,
  underPanels: zoneId !== 'Z7',
  online,
  batteryPct,
});

const sensors: SensorNode[] = [
  probe('Z1', 'Lettuce soil probe', -59.2, -16, 88),
  probe('Z2', 'Strawberry soil probe', -25.2, -36, 74),
  probe('Z3', 'Broccoli soil probe', 8.8, -20, 91),
  probe('Z4', 'Potato soil probe', -59.2, 34, 67),
  probe('Z5', 'Spinach soil probe', -25.2, 18, 0, false),
  probe('Z6', 'Bean soil probe', 8.8, 36, 82),
  probe('Z7', 'Open lettuce soil probe', 60, -18, 79),
  {
    id: 'light-under',
    name: 'Light sensor under panels',
    kind: 'light',
    position: { x: -33.7, z: -12 },
    zoneId: 'Z2',
    underPanels: true,
    online: true,
    batteryPct: 95,
  },
  {
    id: 'light-open',
    name: 'Light sensor in open field',
    kind: 'light',
    position: { x: 66, z: -36 },
    zoneId: 'Z7',
    underPanels: false,
    online: true,
    batteryPct: 93,
  },
  {
    id: 'weather',
    name: 'Weather station',
    kind: 'weather',
    position: { x: 60, z: 40 },
    zoneId: null,
    underPanels: false,
    online: true,
    batteryPct: 100,
  },
];

export const DEMO_ID = 'demo';

/**
 * A made-up field in the part of Bangladesh where these six crops were tried under solar panels in
 * 2024 and 2025 (doi.org/10.1002/pei3.70154). The panels here are larger than in that trial.
 */
const tetulia: FieldSpec = {
  id: 'tetulia',
  name: 'Tetulia sample field',
  lat: 26.5005,
  lng: 88.412,
  timeZone: 'Asia/Dhaka',
  rowsPerSide: 9,
  rowSpacing: 12,
  panelHeight: 3.5,
  crops: ['tomato', 'eggplant', 'onion', 'garlic', 'ginger', 'turmeric'],
};

const boundary = { minX: -84, maxX: 82, minZ: -55, maxZ: 55 };

const demo: SiteLayout = {
  site: {
    id: DEMO_ID,
    name: 'Vega demo field',
    // Farmland near Carmona, southern Spain. The farm itself is fictional.
    origin: { lat: 37.47, lng: -5.72 },
    timeZone: 'Europe/Madrid',
    boundary,
    outline: rectCorners(boundary),
    road: { minX: -84, maxX: 82, minZ: -3, maxZ: 3 },
    yard: { minX: 43.5, maxX: 77.5, minZ: 9, maxZ: 35 },
  },
  tracker,
  rows: buildRows(),
  zones,
  sensors,
};

/** The fields that come with the app. */
export const SAMPLES: { id: string; name: string; place: string; origin: LngLat }[] = [
  { id: DEMO_ID, name: demo.site.name, place: 'Spain', origin: demo.site.origin },
  { id: tetulia.id, name: tetulia.name, place: 'Bangladesh', origin: { lat: tetulia.lat, lng: tetulia.lng } },
];

export const isSample = (id: string): boolean => SAMPLES.some((s) => s.id === id);

/**
 * The layout for one field. To show a real farm with its own shape, return the same
 * `SiteLayout` form from your own source here.
 */
export function layoutFor(
  id: string,
  fields: FieldSpec[],
  /** What was changed in the sample fields. */
  sampleDesigns: Record<string, Design> = {},
  real: Real = {},
): SiteLayout {
  const spec = fields.find((f) => f.id === id);
  if (spec) return buildField(spec, real);
  if (id === tetulia.id) return buildField({ ...tetulia, ...sampleDesigns[id] }, real);
  return withDesign(demo, sampleDesigns[DEMO_ID] ?? {}, real);
}
