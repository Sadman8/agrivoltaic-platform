import type {
  Climate,
  CropKind,
  CropPrices,
  Design,
  FieldSettings,
  FieldSpec,
  FreeArea,
  Prices,
  RowSetup,
  SavedDesign,
} from '../types/platform';
import { CROP_KINDS, CROPS } from './crops';
import { LIMITS } from './limits';
import { FREE_KINDS, MOST_FREE } from './freeAreas';
import { MOST_ROWS, ROW_LIMITS } from './panels';
import { isPanel } from './panelTypes';
import { EXAMPLE_PRICES, isTaka } from './results';
import { DEMO_ID, SAMPLES } from './siteApi';
import { MOST_LATER } from './turns';

/** Everything is kept in this browser only. */
const FIELDS_KEY = 'agrivoltaic.fields';
const OPEN_KEY = 'agrivoltaic.openField';
const DEMO_KEY = 'agrivoltaic.demoDesign';
const DESIGNS_KEY = 'agrivoltaic.designs';
const SETTINGS_KEY = 'agrivoltaic.settings';
const WEATHER_KEY = 'agrivoltaic.weather';

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function within([low, high]: readonly [number, number], value: unknown): value is number {
  return isNumber(value) && value >= low && value <= high;
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Returns false when the browser refuses to save, for example in some private windows. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function knownTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function plantingDays(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((d) => typeof d === 'string' && /^(|(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))$/.test(d))
  );
}

function isRow(value: unknown): value is RowSetup {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    /^[NS]-\d{2,3}$/.test(value.id) &&
    isNumber(value.x) &&
    isNumber(value.z) &&
    within(ROW_LIMITS.height, value.height) &&
    within(ROW_LIMITS.bays, value.bays) &&
    Number.isInteger(value.bays) &&
    (value.tilt === 'sun' || within(ROW_LIMITS.tilt, value.tilt)) &&
    (value.turn === undefined || within([-90, 90], value.turn))
  );
}

const rowList = (value: unknown): value is RowSetup[] =>
  Array.isArray(value) &&
  value.length <= MOST_ROWS &&
  value.every(isRow) &&
  new Set(value.map((r) => r.id)).size === value.length;

const isCrop = (v: unknown): v is CropKind => typeof v === 'string' && Object.hasOwn(CROPS, v);

const laterCrops = (v: unknown): v is CropKind[][] =>
  Array.isArray(v) &&
  v.length <= 20 &&
  v.every((list) => Array.isArray(list) && list.length <= MOST_LATER && list.every(isCrop));

/** Fields saved by an earlier version have no rows or planting days of their own; that is fine. */
const isDesign = (v: unknown): v is Design =>
  isObject(v) &&
  (v.rows === undefined || rowList(v.rows)) &&
  (v.plantingDays === undefined || plantingDays(v.plantingDays)) &&
  (v.laterCrops === undefined || laterCrops(v.laterCrops)) &&
  (v.panel === undefined || isPanel(v.panel)) &&
  (v.free === undefined || freeList(v.free));

const freeList = (v: unknown): v is FreeArea[] =>
  Array.isArray(v) &&
  v.length <= MOST_FREE &&
  v.every((f) => isObject(f) && typeof f.id === 'string' && FREE_KINDS.includes(f.kind as FreeArea['kind']) && f.shape !== undefined && isShape(f.shape));

const isShape = (value: unknown): boolean =>
  value === undefined ||
  (Array.isArray(value) &&
    within(LIMITS.corners, value.length) &&
    value.every((p) => isObject(p) && within([-400, 400], p.x) && within([-400, 400], p.z)));

/** Saved data can be old or edited by hand, so anything that does not fit is left out. */
function isFieldSpec(value: unknown): value is FieldSpec {
  if (!isObject(value)) return false;
  const f = value;
  return (
    typeof f.id === 'string' &&
    typeof f.name === 'string' &&
    within(LIMITS.latitude, f.lat) &&
    within(LIMITS.longitude, f.lng) &&
    knownTimeZone(f.timeZone) &&
    within(LIMITS.rowsPerSide, f.rowsPerSide) &&
    Number.isInteger(f.rowsPerSide) &&
    within(LIMITS.rowSpacing, f.rowSpacing) &&
    within(LIMITS.panelHeight, f.panelHeight) &&
    Array.isArray(f.crops) &&
    within(LIMITS.crops, f.crops.length) &&
    f.crops.every(isCrop) &&
    isShape(f.shape) &&
    isDesign(f)
  );
}

/** A field that came from somewhere else, under a new id. Only the parts the app knows are taken over. */
export function fieldFrom(value: unknown, id: string): FieldSpec | null {
  if (!isObject(value)) return null;
  const { name, lat, lng, timeZone, rowsPerSide, rowSpacing, panelHeight, crops, shape, rows, plantingDays, laterCrops, panel, free } = value;
  const field = {
    id, lat, lng, timeZone, rowsPerSide, rowSpacing, panelHeight, crops, shape, rows, plantingDays, laterCrops, panel, free,
    name: typeof name === 'string' ? name.trim().slice(0, 60) : name,
  };
  return isFieldSpec(field) && field.name ? field : null;
}

export function readFields(): FieldSpec[] {
  const saved = read(FIELDS_KEY);
  return Array.isArray(saved) ? saved.filter(isFieldSpec) : [];
}

export const writeFields = (fields: FieldSpec[]): boolean => write(FIELDS_KEY, fields);

export function readOpenField(): string | null {
  try {
    return localStorage.getItem(OPEN_KEY);
  } catch {
    return null;
  }
}

export function writeOpenField(id: string): void {
  try {
    localStorage.setItem(OPEN_KEY, id);
  } catch {
    // The field still opens; it just is not remembered for next time.
  }
}

const sampleKey = (id: string) => (id === DEMO_ID ? DEMO_KEY : `agrivoltaic.sample.${id}`);

/** What was changed in the sample fields. */
export function readSampleDesigns(): Record<string, Design> {
  const designs: Record<string, Design> = {};
  for (const { id } of SAMPLES) {
    const saved = read(sampleKey(id));
    if (isDesign(saved)) designs[id] = saved;
  }
  return designs;
}

export const writeSampleDesign = (id: string, design: Design): boolean => write(sampleKey(id), design);

function records<T>(key: string, check: (v: unknown) => T | null): Record<string, T> {
  const saved = read(key);
  const list: Record<string, T> = {};
  if (isObject(saved)) {
    for (const [id, value] of Object.entries(saved)) {
      const good = check(value);
      if (good) list[id] = good;
    }
  }
  return list;
}

const isSavedDesign = (v: unknown): v is SavedDesign =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.name === 'string' &&
  isDesign(v.design) &&
  rowList(v.design.rows) &&
  plantingDays(v.design.plantingDays);

/** Designs kept to compare with, for each field. */
export const readDesigns = (): Record<string, SavedDesign[]> =>
  records(DESIGNS_KEY, (v) =>
    // Designs from before crops could follow each other have one crop a year.
    Array.isArray(v)
      ? v.filter(isSavedDesign).map((d) => ({ ...d, design: { ...d.design, laterCrops: d.design.laterCrops ?? [] } }))
      : null);

export const writeDesigns = (designs: Record<string, SavedDesign[]>): boolean =>
  write(DESIGNS_KEY, designs);

const money = (v: unknown): v is number => within([0, 1e9], v);

const isCropPrices = (c: unknown): c is CropPrices =>
  isObject(c) && money(c.price) && money(c.yield) && money(c.cost);

/** Prices saved before a crop was added get the example for it, turned roughly into their own money. */
function pricesFrom(v: unknown): Prices | null {
  if (!isObject(v) || !isObject(v.crops)) return null;
  const { currency, power, build, buildHigher, care } = v;
  if (typeof currency !== 'string' || currency.length > 5) return null;
  if (!money(power) || !money(build) || !money(buildHigher) || !money(care)) return null;
  const old = v.crops;
  const rate = isTaka(currency) ? 1 : build / EXAMPLE_PRICES.build;
  const round = (n: number) => Number((n * rate).toPrecision(2));
  const crops = Object.fromEntries(
    CROP_KINDS.map((k): [CropKind, CropPrices] => {
      const mine = old[k];
      if (isCropPrices(mine)) return [k, mine];
      const { price, yield: most, cost } = EXAMPLE_PRICES.crops[k];
      return [k, rate === 1 ? EXAMPLE_PRICES.crops[k] : { price: round(price), yield: most, cost: round(cost) }];
    }),
  ) as Prices['crops'];
  return { currency, power, build, buildHigher, care, crops };
}

export const readSettings = (): Record<string, FieldSettings> =>
  records(SETTINGS_KEY, (v) => {
    if (!isObject(v)) return null;
    const settings: FieldSettings = {};
    if (v.realWeather === true) settings.realWeather = true;
    if (typeof v.realPlace === 'boolean') settings.realPlace = v.realPlace;
    const prices = pricesFrom(v.prices);
    if (prices) settings.prices = prices;
    return settings;
  });

export const writeSettings = (settings: Record<string, FieldSettings>): boolean =>
  write(SETTINGS_KEY, settings);

function isClimate(v: unknown): v is Climate {
  return (
    isObject(v) &&
    typeof v.key === 'string' &&
    typeof v.years === 'string' &&
    [v.mean, v.night, v.swing, v.clear, v.rain ?? v.clear].every(
      (list) => Array.isArray(list) && list.length === 366 && list.every(isNumber),
    )
  );
}

/** Real weather that was fetched before, by place. */
export const readClimates = (): Record<string, Climate> =>
  records(WEATHER_KEY, (v) => (isClimate(v) ? v : null));

export const writeClimates = (climates: Record<string, Climate>): boolean =>
  write(WEATHER_KEY, climates);
