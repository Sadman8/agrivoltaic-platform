import { CAM_HEIGHTS, MOST_CAMS, type Cam } from './cameras';
import { ACTS, GOALS, isEvent, MODES, SENSES, type Controls, type Goal, type Limit, type LogEntry, type Point, type Rule, type Visit, type WaterTime } from './control';
import { KINDS, MOST_TROUBLES, type Trouble } from './trouble';

/** Keeps the control panel of every field, in this browser only. */

const KEY = 'agrivoltaic.control';
type Loose = Record<string, unknown>;

const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isText = (v: unknown): v is string => typeof v === 'string';
const inside = (v: unknown, low: number, high: number): v is number => typeof v === 'number' && v >= low && v <= high;
const within = <T extends string>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);
const listOf = <T>(v: unknown, check: (item: Loose) => boolean): T[] =>
  Array.isArray(v) ? (v.filter((item) => isObject(item) && check(item)) as T[]) : [];
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isText) : []);
const mapOf = <T>(v: unknown, check: (item: unknown) => boolean): Record<string, T> =>
  isObject(v) ? (Object.fromEntries(Object.entries(v).filter(([, item]) => check(item))) as Record<string, T>) : {};

const isAngle = (v: unknown) => inside(v, -90, 90);
const isRule = (r: Loose) =>
  isText(r.id) && typeof r.on === 'boolean' && isText(r.what) && Object.hasOwn(SENSES, r.what) &&
  isText(r.then) && Object.hasOwn(ACTS, r.then) && (isEvent(r.what as Rule['what']) || (within(r.is, ['above', 'below']) && inside(r.value, 0, 1000)));

const isTrouble = (t: Loose) =>
  isText(t.id) && isText(t.kind) && Object.hasOwn(KINDS, t.kind) && isText(t.target) && inside(t.spot, 0, 1) && isTime(t.at) &&
  (t.found === null || isTime(t.found)) && (t.rest === undefined || inside(t.rest, 1, 240));
const isCam = (m: Loose) =>
  isText(m.id) && isText(m.name) && within(m.role, ['entry', 'pump', 'field']) && inside(m.x, -5000, 5000) && inside(m.z, -5000, 5000) &&
  inside(m.height, ...CAM_HEIGHTS) && inside(m.bearing, 0, 360);

/** Older versions only kept who came first. */
function orderFrom(v: Loose): Goal[] {
  const { order, first } = v;
  if (Array.isArray(order) && order.length === GOALS.length && GOALS.every((g) => order.includes(g))) return order as Goal[];
  return first === 'battery' ? ['battery', 'farm', 'pump', 'grid'] : first === 'sell' ? ['grid', 'farm', 'pump', 'battery'] : GOALS;
}

/** Saved data can be old or edited by hand. What does not fit is left out; null if it is no use. */
function controlsFrom(v: unknown): Controls | null {
  if (!isObject(v) || !isObject(v.readings) || !isTime(v.readings.at)) return null;
  const { readings: r, pump, wash, charge } = v;
  const { at } = r as { at: string };
  if (!inside(r.soil, 0, 100) || !inside(r.level, 0, 500) || !inside(r.salt, 0, 100)) return null;
  const zones = isObject(pump) ? mapOf<string>(pump.zones, isTime) : {};
  const washRows = isObject(wash) ? texts(wash.rows) : [];
  const troubles = listOf<Trouble>(v.troubles, isTrouble).slice(0, MOST_TROUBLES);
  const held = isObject(wash) && isObject(wash.held) && isTime(wash.held.at) && troubles.some((t) => t.id === (wash.held as Loose).by) ? (wash.held as { at: string; by: string }) : undefined;
  const yes = (key: string, usual: boolean): boolean => (typeof v[key] === 'boolean' ? (v[key] as boolean) : usual);
  const number = (key: string, low: number, high: number, usual: number): number => (inside(v[key], low, high) ? (v[key] as number) : usual);
  return {
    name: isText(v.name) ? v.name.slice(0, 40) : '',
    pump: isObject(pump) && isTime(pump.from) && Object.keys(zones).length ? { from: pump.from, zones } : null,
    pumpMinutes: number('pumpMinutes', 1, 240, 30),
    times: listOf<WaterTime>(v.times, (t) => isText(t.id) && inside(t.start, 0, 1439) && inside(t.minutes, 1, 240) && typeof t.on === 'boolean')
      .map(({ zones: beds, ...t }) => ({ ...t, ...(Array.isArray(beds) && { zones: texts(beds) }) })),
    timesPaused: yes('timesPaused', false),
    closed: texts(v.closed),
    autoWater: yes('autoWater', false),
    saltStop: yes('saltStop', true),
    floodAt: number('floodAt', 1, 200, 15),
    stopped: isTime(v.stopped) ? v.stopped : null,
    solarOff: yes('solarOff', false),
    rowsOff: texts(v.rowsOff),
    partsOff: mapOf<number[]>(v.partsOff, (x) => Array.isArray(x) && x.length > 0 && x.every((n) => Number.isInteger(n) && inside(n, 0, 99))),
    still: yes('still', false),
    hold: isAngle(v.hold) ? (v.hold as number) : null,
    rowHold: mapOf(v.rowHold, (x) => x === null || isAngle(x)),
    autoFlat: yes('autoFlat', false),
    windLimit: number('windLimit', 10, 200, 60),
    order: orderFrom(v),
    farmOff: yes('farmOff', false),
    gridOff: yes('gridOff', false),
    batteryOff: yes('batteryOff', false),
    reserve: number('reserve', 0, 100, 20),
    charge: isObject(charge) && isTime(charge.at) && inside(charge.kwh, 0, 1e6) ? { at: charge.at, kwh: charge.kwh } : null,
    dust: isObject(v.dust) && isTime(v.dust.at) && inside(v.dust.percent, 0, 100) ? { at: v.dust.at, percent: v.dust.percent } : { at, percent: 0 },
    washed: mapOf(v.washed, isTime),
    wash: isObject(wash) && isTime(wash.from) && isTime(wash.until) && washRows.length ? { from: wash.from, until: wash.until, rows: washRows, ...(held && { held }) } : null,
    autoWash: within(v.autoWash, ['off', 'days', 'dust']) ? v.autoWash : 'off',
    washDays: Array.isArray(v.washDays) ? v.washDays.filter((d): d is number => inside(d, 1, 7)) : [1, 4],
    washFrom: number('washFrom', 1, 40, 5),
    washStart: number('washStart', 0, 1439, 360),
    readings: { at, soil: r.soil, level: r.level, salt: r.salt },
    uneven: mapOf(v.uneven, (x) => inside(x, -100, 100)),
    past: listOf<Point>(v.past, (p) => isTime(p.at) && inside(p.level, 0, 500) && inside(p.salt, 0, 100) && inside(p.dust, 0, 100) && inside(p.on, 0, 1) && isObject(p.soil) && [p.flow, p.pressure].every((x) => x === undefined || inside(x, 0, 1e6))).map((p) => ({ ...p, silent: texts(p.silent) })),
    sensorsOff: texts(v.sensorsOff),
    every: number('every', 1, 1440, 15),
    got: mapOf(v.got, isTime),
    limits: mapOf<Limit>(v.limits, (l) => isObject(l) && [l.low, l.high].every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)))),
    lights: within(v.lights, ['off', 'on', 'dark']) ? v.lights : 'dark',
    gateOpen: yes('gateOpen', false),
    gateNight: yes('gateNight', true),
    siren: isTime(v.siren) ? v.siren : null,
    sirenAuto: yes('sirenAuto', false),
    watch: yes('watch', false),
    fieldCam: yes('fieldCam', true),
    pumpCam: yes('pumpCam', true),
    follow: yes('follow', true),
    cams: Array.isArray(v.cams) ? listOf<Cam>(v.cams, isCam).slice(0, MOST_CAMS) : null,
    troubles,
    rules: listOf<Rule>(v.rules, isRule),
    ruleOn: texts(v.ruleOn),
    mode: isText(v.mode) && Object.hasOwn(MODES, v.mode) ? (v.mode as Controls['mode']) : null,
    counts: isObject(v.counts)
      ? Object.fromEntries(Object.entries(v.counts).filter((e): e is [string, number] => /^\d{4}-\d\d-\d\d$/.test(e[0]) && inside(e[1], 0, 1e5)))
      : {},
    trapLimit: number('trapLimit', 1, 1e5, 25),
    visits: listOf<Visit>(v.visits, (x) => isText(x.id) && isTime(x.at) && within(x.kind, ['person', 'animal']) && (x.animal === undefined || within(x.animal, ['cow', 'dog']))),
    log: listOf<LogEntry>(v.log, (e) => isText(e.id) && isTime(e.at) && isText(e.who) && isText(e.text)),
  };
}

export function readControls(): Record<string, Controls> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!isObject(saved)) return {};
    return Object.fromEntries(
      Object.entries(saved).flatMap(([id, v]) => {
        const good = controlsFrom(v);
        return good ? [[id, good]] : [];
      }),
    );
  } catch {
    return {};
  }
}

export function writeControls(controls: Record<string, Controls>): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(controls));
    return true;
  } catch {
    return false;
  }
}
