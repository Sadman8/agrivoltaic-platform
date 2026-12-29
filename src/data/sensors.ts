import { siteClock, sunAt } from '../geo/sunPosition';
import { shadedShare } from '../geo/shadeModel';
import { bedSkylines, hiddenShare } from '../geo/skyline';
import type { SiteLayout } from '../types/platform';
import { DIRTY, dustMean, OWN_SENSORS, soilsAt, unheard, waterNow, type Controls, type Point } from './control';
import { spotOf } from './cropLight';
import { rowYields } from './solarYield';
import { airTemperature, hash01, irradianceAt, PAR_PER_WATT } from './weather';

/**
 * Every sensor of a field with what it says. No real one is connected: the values come from the
 * same calculation as the rest of the app, and the soil from the pretend sensors.
 */

export type SensorSort = 'soil' | 'light' | 'weather' | 'level' | 'salt' | 'flow' | 'pressure' | 'power' | 'dust';

export interface FieldSensor {
  id: string;
  name: string;
  sort: SensorSort;
  unit: string;
  /** Digits behind the point. */
  digits: number;
  /** In percent; null for one that hangs on a cable. */
  battery: number | null;
  /** 1 weak, 2 good, 3 strong. */
  signal: number;
  works: boolean;
  zoneId: string | null;
  /** True for the sensors that stand in the field and can be shown there. */
  inField: boolean;
}

const UNITS: Record<SensorSort, [unit: string, digits: number]> = {
  soil: ['%', 1],
  light: ['µmol/m²/s', 0],
  weather: ['°C', 1],
  level: ['cm', 0],
  salt: ['dS/m', 1],
  flow: ['L/min', 0],
  pressure: ['bar', 1],
  power: ['kW', 0],
  dust: ['%', 1],
};

const known = new WeakMap<SiteLayout['sensors'], FieldSensor[]>();

export function sensorsOf(layout: SiteLayout): FieldSensor[] {
  const before = known.get(layout.sensors);
  if (before) return before;
  const make = (id: string, name: string, sort: SensorSort, rest: Partial<FieldSensor>): FieldSensor => ({
    id, name, sort, unit: UNITS[sort][0], digits: UNITS[sort][1], battery: null, works: true, zoneId: null, inField: false,
    signal: 1 + Math.min(2, Math.floor(hash01(`${layout.site.id}${id}signal`) * 3 + 0.6)), ...rest,
  });
  const list = [
    ...layout.sensors.map((s) => make(s.id, s.name, s.kind, { battery: s.batteryPct, works: s.online, zoneId: s.zoneId, inField: true })),
    make(OWN_SENSORS.level, 'Water depth sensor', 'level', { battery: 83 }),
    make(OWN_SENSORS.salt, 'Salt sensor at the pump', 'salt', {}),
    make(OWN_SENSORS.flow, 'Flow meter at the pump', 'flow', {}),
    make(OWN_SENSORS.pressure, 'Pressure gauge at the pump', 'pressure', {}),
    ...(layout.rows.length ? [make(OWN_SENSORS.power, 'Power meter', 'power', {}), make(OWN_SENSORS.dust, 'Dust sensor on the panels', 'dust', { battery: 71 })] : []),
  ];
  known.set(layout.sensors, list);
  return list;
}

/** When a sensor last sent something: at its set times, or when someone asked. */
export function lastSent(c: Controls, id: string, now: string): string {
  const step = c.every * 60_000;
  const set = new Date(Math.floor(Date.parse(now) / step) * step).toISOString();
  const asked = c.got[id];
  return asked && asked > set && asked <= now ? asked : set;
}

/** The last moment that was written down before this one, and the next. */
function around(past: Point[], at: string): [Point | null, Point | null] {
  let low = 0;
  let high = past.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (past[mid].at <= at) low = mid + 1;
    else high = mid;
  }
  return [past[low - 1] ?? null, past[low] ?? null];
}

/** Soil in the days before the control panel was first used: an example that ends at the first real value. */
function exampleSoil(first: number, at: string, start: string, timeZone: string): number {
  const wave = (iso: string) => 4 * Math.exp(-((siteClock(iso, timeZone).minutes - 360 + 1440) % 1440) / 700);
  return first + wave(at) - wave(start);
}

/** Values that cannot be true, for a sensor that went wrong. */
const NONSENSE: Record<SensorSort, number> = { soil: 97, light: 9999, weather: 85, level: 480, salt: 45, flow: 9000, pressure: 25, power: -50, dust: 100 };

/** What a sensor said at one moment, also when it is dirty or wrong. */
export function valueAt(sensor: FieldSensor, at: string, c: Controls, layout: SiteLayout): number {
  const trouble = c.troubles.find((t) => t.target === sensor.id && t.at <= at);
  if (trouble?.kind === 'wrong') return NONSENSE[sensor.sort];
  return trueAt(sensor, at, c, layout) * (trouble?.kind === 'dirty' ? DIRTY : 1);
}

function trueAt(sensor: FieldSensor, at: string, c: Controls, layout: SiteLayout): number {
  const { site, tracker, rows } = layout;
  const { sort, zoneId } = sensor;
  const [before, after] = around(c.past, at);
  const live = at >= c.readings.at;
  if (sort === 'soil') {
    const id = zoneId ?? layout.zones[0]?.id ?? '';
    if (live) return soilsAt(c, layout, at)[id] ?? c.readings.soil;
    const next = after?.soil[id] ?? soilsAt(c, layout, c.readings.at)[id] ?? c.readings.soil;
    const nextAt = after?.at ?? c.readings.at;
    const last = before?.soil[id];
    if (last === undefined) return exampleSoil(next, at, nextAt, site.timeZone);
    const share = (Date.parse(at) - Date.parse(before!.at)) / (Date.parse(nextAt) - Date.parse(before!.at) || 1);
    return last + (next - last) * share;
  }
  if (sort === 'level') return live ? c.readings.level : (before ?? after)?.level ?? c.readings.level;
  if (sort === 'salt') return live ? c.readings.salt : (before ?? after)?.salt ?? c.readings.salt;
  if (sort === 'flow' || sort === 'pressure') return live ? waterNow(c, layout, at)[sort] : (before?.[sort] ?? 0);
  if (sort === 'dust') return live ? dustMean(c, layout, at) : before ? before.dust : Math.max(0, after?.dust ?? c.dust.percent);

  const { date, minutes } = siteClock(at, site.timeZone);
  const temp = airTemperature(date, minutes, site.origin.lat, site.climate);
  if (sort === 'weather') return temp;
  const sun = sunAt(at, site.origin);
  if (sun.direction.y <= 0) return 0;
  const light = irradianceAt(date, minutes, sun, site.climate);
  const { angles, perKw } = rowYields(sun, light, temp, layout);
  if (sort === 'power') {
    const on = before?.on ?? 1;
    const dust = 1 - (before?.dust ?? after?.dust ?? 0) / 100;
    return rows.reduce((s, r, i) => s + r.ratedKw * perKw[i] * r.health, 0) * on * dust;
  }
  const zone = layout.zones.find((z) => z.id === zoneId);
  if (!zone) return (light.direct + light.diffuse) * PAR_PER_WATT;
  const below = rows.length ? 1 - shadedShare(zone.strips, sun, rows, angles, tracker) : 1;
  const lit = below * (1 - hiddenShare(bedSkylines(site.around, zone.strips), sun));
  return (light.direct * lit + light.diffuse * spotOf(layout, zone).sky) * PAR_PER_WATT;
}

export type Span = 'day' | 'week' | 'month';
const STEPS: Record<Span, [days: number, minutes: number]> = { day: [1, 15], week: [7, 60], month: [30, 240] };

export interface Reading {
  at: string;
  /** Null while the sensor was off or broken. */
  value: number | null;
}

/** What a sensor said over the last day, week or month. */
export function historyOf(sensor: FieldSensor, span: Span, now: string, c: Controls, layout: SiteLayout): Reading[] {
  const [days, minutes] = STEPS[span];
  const step = minutes * 60_000;
  const end = Math.floor(Date.parse(now) / step) * step;
  const list: Reading[] = [];
  const broken = !c.sensorsOff.includes(sensor.id) && unheard(c, sensor.id) ? c.troubles.find((t) => t.target === sensor.id)!.at : null;
  const add = (at: string) => {
    const off = !sensor.works || (broken !== null && at >= broken) || (around(c.past, at)[0]?.silent ?? []).includes(sensor.id);
    list.push({ at, value: off ? null : valueAt(sensor, at, c, layout) });
  };
  for (let t = end - days * 86_400_000; t <= end; t += step) {
    add(new Date(t).toISOString());
  }
  if (now > list.at(-1)!.at) add(now);
  return list;
}

const quoted = (text: string) => (/[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** A table for Excel: one line for each moment, one column for each sensor. */
export function sensorTable(sensors: FieldSensor[], span: Span, now: string, c: Controls, layout: SiteLayout, say: (text: string) => string): string {
  const { timeZone } = layout.site;
  const columns = sensors.map((s) => historyOf(s, span, now, c, layout));
  const head = [say('Time'), ...sensors.map((s) => `${say(s.name)} (${s.unit})`)].map(quoted).join(',');
  const lines = (columns[0] ?? []).map(({ at }, i) => {
    const { date, minutes } = siteClock(at, timeZone);
    const time = `${date} ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(Math.floor(minutes % 60)).padStart(2, '0')}`;
    return [time, ...columns.map((list, k) => list[i].value?.toFixed(sensors[k].digits) ?? '')].join(',');
  });
  // The first sign tells Excel that the file has letters other than English ones.
  return `\ufeff${[quoted(say('Test values, not measured')), head, ...lines].join('\r\n')}\r\n`;
}
