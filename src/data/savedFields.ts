import type {
  Climate,
  CropKind,
  CropPrices,
  Design,
  FieldSettings,
  FieldSpec,
  Prices,
  RowSetup,
  SavedDesign,
} from '../types/platform';
import { CROP_KINDS, CROPS } from './crops';
import { LIMITS } from './limits';
import { ROW_LIMITS } from './panels';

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
    (value.tilt === 'sun' || within(ROW_LIMITS.tilt, value.tilt))
  );
}

const rowList = (value: unknown): value is RowSetup[] =>
  Array.isArray(value) &&
  value.length <= 200 &&
  value.every(isRow) &&
  new Set(value.map((r) => r.id)).size === value.length;

/** Fields saved by an earlier version have no rows or planting days of their own; that is fine. */
const isDesign = (v: unknown): v is Design =>
  isObject(v) &&
  (v.rows === undefined || rowList(v.rows)) &&
  (v.plantingDays === undefined || plantingDays(v.plantingDays));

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
    f.crops.every((c) => typeof c === 'string' && Object.hasOwn(CROPS, c as CropKind)) &&
    isShape(f.shape) &&
    isDesign(f)
  );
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

/** What was changed in the demo field. */
export function readDemoDesign(): Design {
  const saved = read(DEMO_KEY);
  return isDesign(saved) ? saved : {};
}

export const writeDemoDesign = (design: Design): boolean => write(DEMO_KEY, design);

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
  records(DESIGNS_KEY, (v) => (Array.isArray(v) ? v.filter(isSavedDesign) : null));

export const writeDesigns = (designs: Record<string, SavedDesign[]>): boolean =>
  write(DESIGNS_KEY, designs);

const money = (v: unknown): v is number => within([0, 1e9], v);

function isPrices(v: unknown): v is Prices {
  if (!isObject(v) || !isObject(v.crops)) return false;
  const crops = v.crops as Partial<Record<CropKind, CropPrices>>;
  return (
    typeof v.currency === 'string' &&
    v.currency.length <= 5 &&
    [v.power, v.build, v.buildHigher, v.care].every(money) &&
    CROP_KINDS.every((k) => {
      const c = crops[k];
      return isObject(c) && money(c.price) && money(c.yield) && money(c.cost);
    })
  );
}

export const readSettings = (): Record<string, FieldSettings> =>
  records(SETTINGS_KEY, (v) => {
    if (!isObject(v)) return null;
    const settings: FieldSettings = {};
    if (v.realWeather === true) settings.realWeather = true;
    if (isPrices(v.prices)) settings.prices = v.prices;
    return settings;
  });

export const writeSettings = (settings: Record<string, FieldSettings>): boolean =>
  write(SETTINGS_KEY, settings);

function isClimate(v: unknown): v is Climate {
  return (
    isObject(v) &&
    typeof v.key === 'string' &&
    typeof v.years === 'string' &&
    [v.mean, v.night, v.swing, v.clear].every(
      (list) => Array.isArray(list) && list.length === 366 && list.every(isNumber),
    )
  );
}

/** Real weather that was fetched before, by place. */
export const readClimates = (): Record<string, Climate> =>
  records(WEATHER_KEY, (v) => (isClimate(v) ? v : null));

export const writeClimates = (climates: Record<string, Climate>): boolean =>
  write(WEATHER_KEY, climates);
