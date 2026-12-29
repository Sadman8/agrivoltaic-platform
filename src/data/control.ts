import { siteClock, siteTimeToIso } from '../geo/sunPosition';
import type { CropKind, CropZone, SiteLayout } from '../types/platform';

/**
 * The control panel of one field. Nothing here moves a real machine yet: `apply` is a stand-in for
 * the box on the land. It keeps the same safety rules the real box needs, so that a real one can
 * take its place: send it each `Command` and show what it answers.
 */

export interface WaterTime {
  id: string;
  /** Minutes after midnight, on the clock of the field. */
  start: number;
  minutes: number;
  on: boolean;
}

export interface LogEntry {
  id: string;
  at: string;
  who: string;
  text: string;
  /** Quick changes of the same thing share one line. */
  key?: string;
}

export interface SensorValues {
  /** Average moisture of the soil, in percent by volume. */
  soil: number;
  /** Depth of the water standing on the field, in cm. */
  level: number;
  /** Salt in the water that is pumped, in dS/m. */
  salt: number;
}

export interface Visit {
  id: string;
  at: string;
  kind: 'person' | 'animal';
  seen: boolean;
}

export interface Controls {
  /** Who is at the control panel, for the history. */
  name: string;
  pump: { from: string; until: string } | null;
  /** The pump stops by itself after this many minutes. */
  pumpMinutes: number;
  times: WaterTime[];
  /** Keeps the pump off while the water is too salty for the crops. */
  saltStop: boolean;
  /** Water this deep on the field counts as a flood, in cm. */
  floodAt: number;
  /** Angle all turning rows are held at; null while they follow the sun. */
  hold: number | null;
  /** Lays the panels flat when gusts above `windLimit`, in km/h, are close. */
  autoFlat: boolean;
  windLimit: number;
  /** What the sensors said at one moment; the soil is worked out from there. */
  readings: SensorValues & { at: string };
  /** Insects on the trap, counted by a person, by day. */
  counts: Record<string, number>;
  /** Warn from this many insects in one day. */
  trapLimit: number;
  watch: boolean;
  visits: Visit[];
  log: LogEntry[];
}

export type Command =
  | { do: 'pump'; on: true; minutes: number }
  | { do: 'pump'; on: false }
  | { do: 'hold'; hold: number | null; why?: string }
  | { do: 'time'; time: WaterTime }
  | { do: 'forgetTime'; id: string }
  | { do: 'set'; change: Partial<Pick<Controls, 'pumpMinutes' | 'saltStop' | 'floodAt' | 'autoFlat' | 'windLimit' | 'trapLimit' | 'watch' | 'name'>> }
  | { do: 'pretend'; change: Partial<SensorValues> }
  | { do: 'count'; date: string; insects: number | null }
  | { do: 'visit'; kind: Visit['kind'] }
  | { do: 'seen' };

const MOST_LINES = 200;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Pretend soil: how much wetter each hour of pumping makes it, and how much each hour dries it. */
const WETTER = 6;
const DRIER = 0.12;
const SOIL: [number, number] = [5, 55];

/* Salt */

/**
 * Salt in irrigation water, in dS/m, up to which a crop gives its whole harvest, and at which it
 * gives about 90%. From the FAO tables; eggplant and garlic are worked out from its soil values
 * with the FAO's usual 1.5. There is no value for ginger and turmeric.
 */
export const SALT_LIMITS: Partial<Record<CropKind, [whole: number, most: number]>> = {
  rice: [2.0, 2.6],
  tomato: [1.7, 2.3],
  broccoli: [1.9, 2.6],
  spinach: [1.3, 2.2],
  potato: [1.1, 1.7],
  lettuce: [0.9, 1.4],
  onion: [0.8, 1.2],
  bean: [0.7, 1.0],
  strawberry: [0.7, 0.9],
  eggplant: [0.7, 1.7],
  garlic: [2.6, 3.1],
};

export const SALT_SOURCE = {
  name: 'FAO, Water quality for agriculture',
  url: 'https://www.fao.org/4/T0234E/T0234E03.htm',
};

/** The crop in this field that salt hurts first, or null when none has a known limit. */
export function saltLimit(zones: CropZone[]): { crop: string; whole: number; most: number } | null {
  const list = zones.flatMap((z) => {
    const limit = SALT_LIMITS[z.plant];
    return limit ? [{ crop: z.crop, whole: limit[0], most: limit[1] }] : [];
  });
  return list.sort((a, b) => a.whole - b.whole || a.most - b.most)[0] ?? null;
}

/* What the field is like */

const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / (list.length || 1);
const usualSoil = (zones: CropZone[]) => mean(zones.map((z) => z.baseMoisture)) + 3;

export function newControls(layout: SiteLayout, now: string): Controls {
  return {
    name: '',
    pump: null,
    pumpMinutes: 30,
    times: [],
    saltStop: true,
    floodAt: 15,
    hold: null,
    autoFlat: false,
    windLimit: 60,
    readings: { at: now, soil: Math.round(usualSoil(layout.zones)), level: 0, salt: 0.4 },
    counts: {},
    trapLimit: 25,
    watch: false,
    visits: [],
    log: [],
  };
}

/** Average soil moisture right now, with the water pumped since the last reading. */
export function soilAt({ readings, pump }: Controls, now: string): number {
  const [from, to] = [Date.parse(readings.at), Date.parse(now)];
  const wet = pump
    ? Math.max(0, Math.min(to, Date.parse(pump.until)) - Math.max(from, Date.parse(pump.from)))
    : 0;
  const soil = readings.soil + (wet / HOUR) * WETTER - (Math.max(0, to - from) / HOUR) * DRIER;
  return Math.max(SOIL[0], Math.min(SOIL[1], soil));
}

/** Moisture in the beds of one crop; some soils and crops are kept wetter than others. */
export const soilOf = (zone: CropZone, zones: CropZone[], soil: number): number =>
  Math.max(SOIL[0], Math.min(60, zone.baseMoisture + 3 + soil - usualSoil(zones)));

/** Why the pump may not run now, or null. */
export function pumpBlock({ readings, floodAt, saltStop }: Controls, layout: SiteLayout): string | null {
  if (readings.level >= floodAt) return `${readings.level} cm of water already stands on the field`;
  const limit = saltLimit(layout.zones);
  if (saltStop && limit && readings.salt >= limit.most) {
    return `the water has ${readings.salt.toFixed(1)} dS/m of salt, too much for ${limit.crop.toLowerCase()}`;
  }
  return null;
}

/* Changing it */

const newId = () => crypto.randomUUID();

function noted(c: Controls, at: string, who: string, text: string, key?: string): Controls {
  const last = c.log[0];
  const same = key && last?.key === key && Date.parse(at) - Date.parse(last.at) < 60_000;
  const entry: LogEntry = { id: newId(), at, who, text, key };
  return { ...c, log: [entry, ...(same ? c.log.slice(1) : c.log)].slice(0, MOST_LINES) };
}

const settled = (c: Controls, at: string): Controls => ({
  ...c,
  readings: { ...c.readings, soil: soilAt(c, at), at },
});

const minutesBetween = (from: string, to: string) =>
  Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
export const minutesText = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

function stopped(c: Controls, at: string, who: string, why = ''): Controls {
  if (!c.pump) return c;
  const ran = minutesText(minutesBetween(c.pump.from, at));
  return noted({ ...settled(c, at), pump: null }, at, who, `Pump stopped after ${ran}${why}`);
}

function started(c: Controls, at: string, minutes: number, who: string, layout: SiteLayout): Controls {
  const block = pumpBlock(c, layout);
  if (block) return noted(c, at, 'Safety stop', `Pump not started: ${block}`);
  const until = new Date(Date.parse(at) + minutes * 60_000).toISOString();
  if (c.pump) return until > c.pump.until ? { ...c, pump: { ...c.pump, until } } : c;
  const next = { ...settled(c, at), pump: { from: at, until } };
  return noted(next, at, who, `Pump started for ${minutesText(minutes)}`);
}

const dueStop = (c: Controls, now: string): Controls =>
  c.pump && c.pump.until <= now ? stopped(c, c.pump.until, 'Safety stop', ', the time that was set') : c;

/** Everything that happened by itself up to now: watering times that came and pumps that stopped. */
export function caughtUp(controls: Controls, now: string, layout: SiteLayout): Controls {
  const { timeZone } = layout.site;
  let c = controls;
  const on = c.times.filter((t) => t.on);
  // After a long time away, only the last week is played back.
  const from = Math.max(Date.parse(c.readings.at), Date.parse(now) - 7 * DAY);
  const starts: { at: string; minutes: number }[] = [];
  if (on.length) {
    for (let day = from - DAY; day < Date.parse(now) + DAY; day += DAY) {
      const { date } = siteClock(new Date(day).toISOString(), timeZone);
      for (const t of on) {
        const at = siteTimeToIso(date, t.start, timeZone);
        if (Date.parse(at) > from && at <= now) starts.push({ at, minutes: t.minutes });
      }
    }
  }
  const seen = new Set<string>();
  for (const { at, minutes } of starts.sort((a, b) => a.at.localeCompare(b.at))) {
    if (seen.has(at)) continue;
    seen.add(at);
    c = dueStop(c, at);
    c = settled(started(c, at, minutes, 'Watering time', layout), at);
  }
  return dueStop(c, now);
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const holdText = (hold: number | null): string =>
  hold === null
    ? 'follow the sun'
    : hold === 0
      ? 'lie flat'
      : `are held at ${Math.abs(hold)}° to the ${hold > 0 ? 'east' : 'west'}`;

const SETTINGS = {
  pumpMinutes: (v: unknown) => `Pump now stops by itself after ${minutesText(v as number)}`,
  saltStop: (v: unknown) => (v ? 'Salt stop turned on' : 'Salt stop turned off'),
  floodAt: (v: unknown) => `Flood warning set to ${v} cm of water`,
  autoFlat: (v: unknown) => (v ? 'Lying flat by itself in strong wind turned on' : 'Lying flat by itself in strong wind turned off'),
  windLimit: (v: unknown) => `Strong wind set to ${v} km/h`,
  trapLimit: (v: unknown) => `Trap warning set to ${v} insects a day`,
  watch: (v: unknown) => (v ? 'Entry camera turned on' : 'Entry camera turned off'),
  name: null,
};

/** Carries out one command, with the time and the person written down. */
export function apply(controls: Controls, command: Command, now: string, layout: SiteLayout): Controls {
  const c = settled(caughtUp(controls, now, layout), now);
  const who = c.name.trim() || 'You';
  switch (command.do) {
    case 'pump':
      return command.on ? started(c, now, command.minutes, who, layout) : stopped(c, now, who);
    case 'hold':
      if (command.hold === c.hold) return c;
      return noted({ ...c, hold: command.hold }, now, command.why ? 'Wind watch' : who, `Panels ${holdText(command.hold)}${command.why ? `: ${command.why}` : ''}`, command.why ? undefined : 'hold');
    case 'time': {
      const { time } = command;
      const known = c.times.some((t) => t.id === time.id);
      const times = (known ? c.times.map((t) => (t.id === time.id ? time : t)) : [...c.times, time]).sort((a, b) => a.start - b.start);
      const text = time.on
        ? `Watering at ${clock(time.start)} every day for ${minutesText(time.minutes)}`
        : `Watering at ${clock(time.start)} turned off`;
      return noted({ ...c, times }, now, who, text, `time ${time.id}`);
    }
    case 'forgetTime': {
      const time = c.times.find((t) => t.id === command.id);
      if (!time) return c;
      return noted({ ...c, times: c.times.filter((t) => t !== time) }, now, who, `Watering at ${clock(time.start)} removed`);
    }
    case 'set': {
      let next: Controls = { ...c, ...command.change };
      for (const [key, value] of Object.entries(command.change)) {
        const text = SETTINGS[key as keyof typeof SETTINGS];
        if (text && value !== controls[key as keyof Controls]) next = noted(next, now, who, text(value), key);
      }
      return next;
    }
    case 'pretend': {
      const next = { ...c, readings: { ...c.readings, ...command.change } };
      const block = next.pump && pumpBlock(next, layout);
      return block ? stopped(next, now, 'Safety stop', `: ${block}`) : next;
    }
    case 'count': {
      const counts = { ...c.counts };
      if (command.insects === null) delete counts[command.date];
      else counts[command.date] = command.insects;
      const text = command.insects === null ? `Trap count of ${command.date} removed` : `${command.insects} insects counted on the trap on ${command.date}`;
      return noted({ ...c, counts }, now, who, text, `count ${command.date}`);
    }
    case 'visit': {
      const visit: Visit = { id: newId(), at: now, kind: command.kind, seen: false };
      const what = command.kind === 'person' ? 'A person' : 'An animal';
      return noted({ ...c, visits: [visit, ...c.visits].slice(0, 30) }, now, 'Entry camera (test)', `${what} came in`);
    }
    case 'seen':
      return { ...c, visits: c.visits.map((v) => (v.seen ? v : { ...v, seen: true })) };
  }
}

/* Keeping it, in this browser only */

const KEY = 'agrivoltaic.control';
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const inside = (v: unknown, low: number, high: number): v is number =>
  typeof v === 'number' && v >= low && v <= high;
const listOf = <T>(v: unknown, check: (item: Loose) => boolean): T[] =>
  Array.isArray(v) ? (v.filter((item) => isObject(item) && check(item)) as T[]) : [];

/** Saved data can be old or edited by hand. What does not fit is left out; null if it is no use. */
function controlsFrom(v: unknown): Controls | null {
  if (!isObject(v) || !isObject(v.readings) || !isTime(v.readings.at)) return null;
  const { readings: r, pump } = v;
  if (!inside(r.soil, 0, 100) || !inside(r.level, 0, 500) || !inside(r.salt, 0, 100)) return null;
  return {
    name: typeof v.name === 'string' ? v.name.slice(0, 40) : '',
    pump: isObject(pump) && isTime(pump.from) && isTime(pump.until) ? { from: pump.from, until: pump.until } : null,
    pumpMinutes: inside(v.pumpMinutes, 1, 240) ? v.pumpMinutes : 30,
    times: listOf<WaterTime>(v.times, (t) => typeof t.id === 'string' && inside(t.start, 0, 1439) && inside(t.minutes, 1, 240) && typeof t.on === 'boolean'),
    saltStop: v.saltStop !== false,
    floodAt: inside(v.floodAt, 1, 200) ? v.floodAt : 15,
    hold: inside(v.hold, -90, 90) ? v.hold : null,
    autoFlat: v.autoFlat === true,
    windLimit: inside(v.windLimit, 10, 200) ? v.windLimit : 60,
    readings: { at: r.at as string, soil: r.soil, level: r.level, salt: r.salt },
    counts: isObject(v.counts)
      ? Object.fromEntries(Object.entries(v.counts).filter((e): e is [string, number] => /^\d{4}-\d\d-\d\d$/.test(e[0]) && inside(e[1], 0, 1e5)))
      : {},
    trapLimit: inside(v.trapLimit, 1, 1e5) ? v.trapLimit : 25,
    watch: v.watch === true,
    visits: listOf<Visit>(v.visits, (x) => typeof x.id === 'string' && isTime(x.at) && (x.kind === 'person' || x.kind === 'animal')),
    log: listOf<LogEntry>(v.log, (e) => typeof e.id === 'string' && isTime(e.at) && typeof e.who === 'string' && typeof e.text === 'string'),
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
