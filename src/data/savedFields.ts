import type { CropKind, FieldSpec } from '../types/platform';
import { CROPS } from './crops';
import { LIMITS } from './fieldBuilder';

const FIELDS_KEY = 'agrivoltaic.fields';
const OPEN_KEY = 'agrivoltaic.openField';

function within([low, high]: readonly [number, number], value: unknown): value is number {
  return typeof value === 'number' && value >= low && value <= high;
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

/** Fields saved before planting days existed do not have them; that is fine. */
function plantingDays(value: unknown): boolean {
  if (value === undefined) return true;
  return (
    Array.isArray(value) &&
    value.every((d) => typeof d === 'string' && /^(|(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))$/.test(d))
  );
}

/** Saved data can be old or edited by hand, so anything that does not fit is left out. */
function isFieldSpec(value: unknown): value is FieldSpec {
  if (typeof value !== 'object' || value === null) return false;
  const f = value as Record<string, unknown>;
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
    plantingDays(f.plantingDays)
  );
}

/** The fields this person added, kept in this browser only. */
export function readFields(): FieldSpec[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FIELDS_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isFieldSpec) : [];
  } catch {
    return [];
  }
}

/** Returns false when the browser refuses to save, for example in some private windows. */
export function writeFields(fields: FieldSpec[]): boolean {
  try {
    localStorage.setItem(FIELDS_KEY, JSON.stringify(fields));
    return true;
  } catch {
    return false;
  }
}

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
