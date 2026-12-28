export type ViewMode = '2d' | '3d';

export type EntityType = 'panel' | 'crop_zone' | 'sensor';

export interface SelectedEntity {
  type: EntityType | null;
  id: string | null;
}

export interface LayerVisibility {
  solarPanels: boolean;
  cropZones: boolean;
  sensors: boolean;
  shadeHeatmap: boolean;
  /** OpenStreetMap background, 2D view only. */
  streetMap: boolean;
}

/** What the crop colours stand for. */
export type CropTint = 'natural' | 'moisture' | 'ndvi';

export interface LngLat {
  lng: number;
  lat: number;
}

/**
 * A point on the ground in local metres, measured from the site origin.
 * Three.js axes: +x is east, +y is up, +z is south.
 */
export interface GroundPoint {
  x: number;
  z: number;
}

export interface GroundRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SiteInfo {
  id: string;
  name: string;
  origin: LngLat;
  timeZone: string;
  boundary: GroundRect;
  road: GroundRect;
  /** Gravel yard with the inverter cabin, water tank and tractor. */
  yard: GroundRect;
}

/** Geometry shared by every tracker row. All lengths in metres. */
export interface TrackerSpec {
  /** Distance between neighbouring rows. */
  pitch: number;
  /** Width of the panel surface across the row. */
  width: number;
  /** Row length, north to south. */
  length: number;
  /** Height of the rotation axis above the ground. */
  hubHeight: number;
  maxTiltDeg: number;
}

export interface PanelRow {
  id: string;
  name: string;
  center: GroundPoint;
  moduleCount: number;
  ratedKw: number;
  /** Share of expected output the row really delivers (1 = as designed). */
  health: number;
}

/** Every kind of crop with its own 3D plant. */
export type CropKind = 'lettuce' | 'strawberry' | 'broccoli' | 'potato' | 'spinach' | 'bean';

export interface CropZone {
  id: string;
  name: string;
  crop: string;
  bounds: GroundRect;
  underPanels: boolean;
  plant: CropKind;
  color: string;
  /** Soil moisture before irrigation, in percent by volume. */
  baseMoisture: number;
  moistureRange: [number, number];
  /** Daily light the crop does well with, in mol/m2/day. */
  dailyLightRange: [number, number];
  /** Plant health (NDVI) of the full-grown crop. */
  ndvi: number;
  /** Planting day in every year, as month and day: "05-01" is 1 May. */
  planted: string;
  /** True when the app chose that day because it gives the biggest harvest. */
  plantedAtBest: boolean;
  /** Zones with the same number are planted together, so they can be compared. */
  planting: number;
}

export type SensorKind = 'soil' | 'light' | 'weather';

export interface SensorNode {
  id: string;
  name: string;
  kind: SensorKind;
  position: GroundPoint;
  zoneId: string | null;
  underPanels: boolean;
  online: boolean;
  batteryPct: number;
}

export interface SiteLayout {
  site: SiteInfo;
  tracker: TrackerSpec;
  rows: PanelRow[];
  zones: CropZone[];
  sensors: SensorNode[];
}

/** What a person fills in to add a field. `buildField` turns it into a `SiteLayout`. */
export interface FieldSpec {
  id: string;
  name: string;
  lat: number;
  lng: number;
  timeZone: string;
  /** Panel rows north of the track; the same number stands south of it. */
  rowsPerSide: number;
  /** Metres from the middle of one row to the next. */
  rowSpacing: number;
  /** Height of the turning axis above the ground, in metres. */
  panelHeight: number;
  crops: CropKind[];
  /** Planting day for each crop, as "05-01". Empty text or nothing means the best day here. */
  plantingDays?: string[];
}

export type Status = 'nominal' | 'warning' | 'offline';

/** How far a crop has come on one day. */
export interface ZoneGrowth {
  /** False while the beds are bare, from harvest to the next planting. */
  standing: boolean;
  /** For people, for example "Growing leaves". */
  stage: string;
  /** Days since planting. */
  day: number;
  /** 0 when planted, 1 when ready to harvest. */
  age: number;
  /** Width of the plants compared with full-grown ones, from 0 to 1. */
  size: number;
  /** Share of the bed the leaves cover, from 0 to 1. */
  cover: number;
  /** How far the leaves have yellowed before harvest, from 0 to 1. */
  fading: number;
  ndvi: number;
}

export interface ZoneReading {
  moisturePct: number;
  /** Light reaching the crop right now, in umol/m2/s. */
  par: number;
  /** About the water in the soil; bare beds are always fine. */
  status: Status;
  growth: ZoneGrowth;
}

export interface SensorReading {
  status: Status;
  /** Short value for labels, for example "31%". */
  display: string;
}

export interface TelemetryFrame {
  time: string;
  powerKw: number;
  airTempC: number;
  humidityPct: number;
  /** Tracker rotation: positive faces east, negative faces west. */
  trackerAngleDeg: number;
  parOpen: number;
  parUnderPanels: number;
  meanMoisturePct: number;
  rowKw: Record<string, number>;
  zones: Record<string, ZoneReading>;
  sensors: Record<string, SensorReading>;
}
