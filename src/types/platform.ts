export type ViewMode = '2d' | '3d';

export type EntityType = 'panel' | 'crop_zone' | 'sensor' | 'camera' | 'trouble' | 'machine';

export interface SelectedEntity {
  type: EntityType | null;
  id: string | null;
  /** One panel of a row, counted from its north end; left out for the whole row. */
  panel?: number;
}

export interface LayerVisibility {
  solarPanels: boolean;
  cropZones: boolean;
  sensors: boolean;
  shadeHeatmap: boolean;
  /** Cables with the current in them, pipes with their water, and messages of the sensors. */
  wires: boolean;
  pipes: boolean;
  messages: boolean;
  cameras: boolean;
  /** Colours the ground by what the cameras see. */
  coverage: boolean;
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

/** Real past weather for one place, averaged over some years. Every list has 366 days. */
export interface Climate {
  /** Place and years, so results for different weather are never mixed up. */
  key: string;
  /** For people, for example "2021 to 2025". */
  years: string;
  /** Average temperature of the day, in °C. */
  mean: number[];
  /** Coldest night of the week around that day, in °C. */
  night: number[];
  /** How far the afternoon rises above the average of the day, in °C. */
  swing: number[];
  /** Sunlight as a share of a cloudless day, from 0 to 1. */
  clear: number[];
  /** Rain in mm. Left out in weather that was fetched by an earlier version. */
  rain?: number[];
}

/** A real house near a field, as it stands on the map. */
export interface House {
  outline: GroundPoint[];
  bounds: GroundRect;
  height: number;
  /** A number between 0 and 1 of its own, which picks the look that nobody knows. */
  luck: number;
}

/** Real houses, roads and water around a field. Shapes list their outline first, then their holes. */
export interface Surroundings {
  /** Place and field, so results with other surroundings are never mixed up. */
  key: string;
  houses: House[];
  /** How many of the houses have an estimated height. */
  guessed: number;
  /** Houses that are tall or near enough to shade the field. */
  shading: House[];
  /** Houses left out because the field stands there. */
  inField: number;
  ways: { line: GroundPoint[]; kind: WayKind; width: number; paved: boolean }[];
  streams: { line: GroundPoint[]; width: number }[];
  water: GroundPoint[][][];
  woods: GroundPoint[][][];
  greens: GroundPoint[][][];
  sands: GroundPoint[][][];
  wetlands: GroundPoint[][][];
}

export type WayKind = 'motorway' | 'main' | 'street' | 'service' | 'track' | 'path' | 'rail';

/** What is really known about a place, instead of made up. */
export interface Real {
  climate?: Climate;
  around?: Surroundings;
}

export interface SiteInfo {
  id: string;
  name: string;
  origin: LngLat;
  timeZone: string;
  /** The smallest rectangle around the field. */
  boundary: GroundRect;
  /** The fence, corner by corner. */
  outline: GroundPoint[];
  road: GroundRect;
  /** Gravel yard with the inverter cabin, water tank and tractor. */
  yard: GroundRect;
  /** Left out while the app makes up its own weather. */
  climate?: Climate;
  /** Left out while the app makes up its own countryside. */
  around?: Surroundings;
  /** Places without panels; left out when there are none. */
  free?: FreeArea[];
}

/** What all panel rows share, and the usual spacing and height. All lengths in metres. */
export interface TrackerSpec {
  /** Usual distance between neighbouring rows. */
  pitch: number;
  /** Width of the panel surface across the row. */
  width: number;
  /** Usual height of the rotation axis above the ground. */
  hubHeight: number;
  maxTiltDeg: number;
  /** Which panels; left out for the usual ones. */
  panel?: PanelChoice;
  /** Share of the light that passes through the panels, from 0 to 1. */
  through: number;
  /** True when the panels also use light that comes from below. */
  back: boolean;
}

export type PanelSize = 'small' | 'medium' | 'long';
export type PanelKind = 'front' | 'both' | 'light';

export interface PanelChoice {
  size: PanelSize;
  kind: PanelKind;
  /** Power of one panel in full sun; left out for what such a panel usually has. */
  watts?: number;
}

/** 'sun' turns with the sun. A number is a fixed angle in degrees: plus faces east, minus west. */
export type Tilt = 'sun' | number;

/** The things a person can change about one panel row. */
export interface RowSetup {
  id: string;
  /** Middle of the row. */
  x: number;
  z: number;
  /** Height of the turning axis above the ground, in metres. */
  height: number;
  /** Length, counted in bays of two panels. */
  bays: number;
  tilt: Tilt;
  /** Degrees that the row is turned clockwise from north to south; left out for none. */
  turn?: number;
}

/** What stands or lies in a place without panels. On `open` ground crops still grow. */
export type FreeKind = 'open' | 'path' | 'pond' | 'tree' | 'house';

/** A place in the field where no panels may stand. */
export interface FreeArea {
  id: string;
  kind: FreeKind;
  shape: GroundPoint[];
}

export interface PanelRow {
  id: string;
  name: string;
  center: GroundPoint;
  height: number;
  bays: number;
  /** Length from end to end, in metres. */
  length: number;
  tilt: Tilt;
  /** Degrees that the row is turned clockwise from north to south. */
  turn: number;
  moduleCount: number;
  ratedKw: number;
  /** Share of expected output the row really delivers (1 = as designed). */
  health: number;
}

/** Every kind of crop with its own 3D plant. */
export type CropKind =
  | 'lettuce'
  | 'strawberry'
  | 'broccoli'
  | 'potato'
  | 'spinach'
  | 'bean'
  | 'rice'
  | 'tomato'
  | 'eggplant'
  | 'onion'
  | 'garlic'
  | 'ginger'
  | 'turmeric';

export interface CropZone {
  id: string;
  name: string;
  crop: string;
  /** The smallest rectangle around the crop. */
  bounds: GroundRect;
  /** The beds themselves. A tidy field has one block; a drawn field has a strip for each row. */
  strips: GroundRect[];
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
  /** Crops that follow in the same beds, in order, with their planting days. */
  later?: { plant: CropKind; planted: string }[];
  /** Crops that were wanted too, but that the year has no time left for. */
  noRoom?: CropKind[];
  /** Set on the crops of one year when there are several: 0 for the first, 1 for the next. */
  turn?: number;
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

/** What a person changed about a field after it was laid out. */
export interface Design {
  /** Every panel row; left out while they stand in their even lines. */
  rows?: RowSetup[];
  /** Planting day for each crop, as "05-01". Empty text or nothing means the best day here. */
  plantingDays?: string[];
  /** Crops that follow in the same beds in the same year, for each crop. */
  laterCrops?: CropKind[][];
  /** Which panels; left out for the usual ones. */
  panel?: PanelChoice;
  /** Places without panels. */
  free?: FreeArea[];
}

export type WholeDesign = Required<Omit<Design, 'panel' | 'free'>> & Pick<Design, 'panel' | 'free'>;

/** What a person fills in to add a field. `buildField` turns it into a `SiteLayout`. */
export interface FieldSpec extends Design {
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
  /** Corners drawn on the map, in metres from the middle of the field. */
  shape?: GroundPoint[];
}

/** A design kept under a name, to compare with others. */
export interface SavedDesign {
  id: string;
  name: string;
  design: WholeDesign;
}

export interface CropPrices {
  /** Money for one kilogram. */
  price: number;
  /** Kilograms from one square metre when the crop grows as well as it can. */
  yield: number;
  /** Cost of growing one square metre for one harvest. */
  cost: number;
}

export interface Prices {
  currency: string;
  /** Money for one kilowatt-hour. */
  power: number;
  /** Cost of building one kilowatt of panels at the lowest height. */
  build: number;
  /** Extra cost for each kilowatt and each metre of height above that. */
  buildHigher: number;
  /** Yearly cost of looking after one kilowatt. */
  care: number;
  crops: Record<CropKind, CropPrices>;
}

/** Choices about a field that are not part of its design. */
export interface FieldSettings {
  realWeather?: boolean;
  /** False when someone does not want the real map around the field. */
  realPlace?: boolean;
  prices?: Prices;
}

export type Status = 'nominal' | 'warning' | 'offline';

/** What the control panel does to the rows and the sensors of a field right now. */
export interface Running {
  /** Changes whenever anything below does. */
  key: string;
  /** Angle that turning rows are held at, in degrees; rows left out follow the sun. */
  held: Record<string, number>;
  off: string[];
  /** Rows that are being washed; these are off too. */
  wet: string[];
  /** Share of the power that dust on the glass costs, from 0 to 1. */
  dust: Record<string, number>;
  /** Rows without dirty panels, because someone washed them. */
  washed: string[];
  /** Rows whose cable or fuse is broken. */
  dead: string[];
  /** Pairs of panels that are off in rows that are on, counted from 0 at the north end. */
  parts: Record<string, number[]>;
  sensorsOff: string[];
  /** Sensors that are on, but broken. */
  mute: string[];
}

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
  /** The crop that has its turn in these beds now. */
  now: CropZone;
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
  parOpen: number;
  /** Average over all crops that have panels above them. */
  parUnderPanels: number;
  meanMoisturePct: number;
  rowKw: Record<string, number>;
  /** Angle of each row: positive faces east, negative faces west. */
  rowTiltDeg: Record<string, number>;
  zones: Record<string, ZoneReading>;
  sensors: Record<string, SensorReading>;
}
