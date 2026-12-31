import { facing, toGround } from '../geo/rowShape';
import { bedArea } from './freeAreas';
import { siteClock, sunAt } from '../geo/sunPosition';
import type { CropKind, CropZone, PanelRow, Running, SiteLayout } from '../types/platform';
import type { Cam } from './cameras';
import { hasDirt } from './panelHealth';
import { isSample } from './siteApi';
import type { Trouble } from './trouble';
import { allTurns } from './turns';

/**
 * The control panel of one field: what is switched on, and what that does. Nothing here moves a
 * real machine yet: `controlDo.ts` is a stand-in for the box on the land. It keeps the same safety
 * rules the real box needs, so that a real one can take its place.
 */

export interface WaterTime {
  id: string;
  /** Minutes after midnight, on the clock of the field. */
  start: number;
  minutes: number;
  on: boolean;
  /** The beds it waters; left out for all of them. */
  zones?: string[];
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
  /** Which animal; a cow when nothing is said. */
  animal?: 'cow' | 'dog';
  seen: boolean;
}

/** What the sensors said at one moment, kept for the history. */
export interface Point {
  at: string;
  level: number;
  salt: number;
  dust: number;
  /** Share of the panels that was switched on, from 0 to 1. */
  on: number;
  /** Soil moisture of each bed. */
  soil: Record<string, number>;
  /** Water through the pump in litres a minute, and its pressure in bar. */
  flow?: number;
  pressure?: number;
  /** Sensors that were turned off from here on. */
  silent: string[];
}

export type Sense = 'wind' | 'rain' | 'temp' | 'soil' | 'level' | 'salt' | 'dust' | 'person' | 'animal';
export type Act = 'flat' | 'sun' | 'pumpOff' | 'water' | 'solarOff' | 'wash' | 'lights' | 'siren' | 'lock' | 'warn';

export interface Rule {
  id: string;
  on: boolean;
  what: Sense;
  is: 'above' | 'below';
  value: number;
  then: Act;
}

/** Where solar power can go. */
export type Goal = 'farm' | 'pump' | 'battery' | 'grid';
export const GOALS: Goal[] = ['farm', 'pump', 'battery', 'grid'];

export type Mode = 'normal' | 'storm' | 'harvest' | 'clean' | 'night' | 'away';

export interface Limit {
  low: number | null;
  high: number | null;
}

export interface Controls {
  /** Who is at the control panel, for the history. */
  name: string;
  /** Since when the pump runs, and until when each open valve gets water. */
  pump: { from: string; zones: Record<string, string> } | null;
  /** The pump stops by itself after this many minutes. */
  pumpMinutes: number;
  times: WaterTime[];
  timesPaused: boolean;
  /** Beds whose valve was closed by hand. */
  closed: string[];
  /** Waters each bed by itself once its soil is too dry. */
  autoWater: boolean;
  /** Keeps the pump off while the water is too salty for the crops. */
  saltStop: boolean;
  /** Water this deep on the field counts as a flood, in cm. */
  floodAt: number;

  /** Since when the emergency stop is on. */
  stopped: string | null;
  solarOff: boolean;
  rowsOff: string[];
  /** Pairs of panels that are off in rows that are on, counted from 0 at the north end. */
  partsOff: Record<string, number[]>;
  /** No grid and no battery that works: then the inverters stop by themselves. */
  still: boolean;
  /** Angle all turning rows are held at; null while they follow the sun. */
  hold: number | null;
  /** Rows that do something else than the rest. */
  rowHold: Record<string, number | null>;
  /** Lays the panels flat when gusts above `windLimit`, in km/h, are close. */
  autoFlat: boolean;
  windLimit: number;
  /** Who gets the solar power, the first one first. Nothing is left for what comes after the grid. */
  order: Goal[];
  farmOff: boolean;
  gridOff: boolean;
  batteryOff: boolean;
  /** How full the battery stays when the power is not needed badly, in percent. */
  reserve: number;
  /** Power in the battery at one moment, in kWh; null before it was ever used. */
  charge: { at: string; kwh: number } | null;

  /** Power that dust on the glass costs, in percent, at one moment. */
  dust: { at: string; percent: number };
  /** When each row was last washed. */
  washed: Record<string, string>;
  /** `held` while something is in the way of the machine: since when, and which trouble. */
  wash: { from: string; until: string; rows: string[]; held?: { at: string; by: string } } | null;
  autoWash: 'off' | 'days' | 'dust';
  /** Days of the week, 1 for Monday. */
  washDays: number[];
  /** Washes from this much dust, in percent. */
  washFrom: number;
  /** Minutes after midnight. */
  washStart: number;

  /** What the sensors said at one moment; the soil is worked out from there. */
  readings: SensorValues & { at: string };
  /** How much wetter or drier each bed is than the average field. */
  uneven: Record<string, number>;
  past: Point[];
  sensorsOff: string[];
  /** Minutes between two readings that the sensors send. */
  every: number;
  /** When a person last asked a sensor for a reading. */
  got: Record<string, string>;
  limits: Record<string, Limit>;

  lights: 'off' | 'on' | 'dark';
  gateOpen: boolean;
  /** Locks the gate by itself when it gets dark. */
  gateNight: boolean;
  /** The siren stops by itself at this moment. */
  siren: string | null;
  /** Sounds the siren when an animal comes in. */
  sirenAuto: boolean;
  /** The entry camera. */
  watch: boolean;
  fieldCam: boolean;
  pumpCam: boolean;
  /** The nearest camera turns to the work by itself. */
  follow: boolean;
  /** Where a person put the cameras; null for the best places. */
  cams: Cam[] | null;
  /** What a person broke or blocked on purpose, to try it. */
  troubles: Trouble[];

  rules: Rule[];
  /** Rules whose limit is passed right now. */
  ruleOn: string[];
  mode: Mode | null;

  /** Insects on the trap, counted by a person, by day. */
  counts: Record<string, number>;
  /** Warn from this many insects in one day. */
  trapLimit: number;
  visits: Visit[];
  log: LogEntry[];
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** Pretend soil: how much wetter each hour of water makes a bed, and how much each hour dries it. */
export const WETTER = 6;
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
  const list = allTurns(zones).flatMap((z) => {
    const limit = SALT_LIMITS[z.plant];
    return limit ? [{ crop: z.crop, whole: limit[0], most: limit[1] }] : [];
  });
  return list.sort((a, b) => a.whole - b.whole || a.most - b.most)[0] ?? null;
}

/* What the field is like */

const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / (list.length || 1);
const inRange = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const hoursSince = (from: string, to: string) => Math.max(0, Date.parse(to) - Date.parse(from)) / HOUR;
const usualSoil = (zones: CropZone[]) => mean(zones.map((z) => z.baseMoisture)) + 3;

export function newControls(layout: SiteLayout, now: string): Controls {
  return {
    name: '',
    pump: null,
    pumpMinutes: 30,
    times: [],
    timesPaused: false,
    closed: [],
    autoWater: false,
    saltStop: true,
    floodAt: 15,
    stopped: null,
    solarOff: false,
    rowsOff: [],
    partsOff: {},
    still: false,
    hold: null,
    rowHold: {},
    autoFlat: false,
    windLimit: 60,
    order: GOALS,
    farmOff: false,
    gridOff: false,
    batteryOff: false,
    reserve: 20,
    charge: null,
    // Nobody knows how dusty the panels of a real field are, so only the samples start with some.
    dust: { at: now, percent: isSample(layout.site.id) ? 6 : 0 },
    washed: {},
    wash: null,
    autoWash: 'off',
    washDays: [1, 4],
    washFrom: 5,
    washStart: 360,
    readings: { at: now, soil: Math.round(usualSoil(layout.zones)), level: 0, salt: 0.4 },
    uneven: {},
    past: [],
    sensorsOff: [],
    every: 15,
    got: {},
    limits: {},
    lights: 'dark',
    gateOpen: false,
    gateNight: true,
    siren: null,
    sirenAuto: false,
    watch: false,
    fieldCam: true,
    pumpCam: true,
    follow: true,
    cams: null,
    troubles: [],
    rules: [],
    ruleOn: [],
    mode: null,
    counts: {},
    trapLimit: 25,
    visits: [],
    log: [],
  };
}

/** Moisture in the beds of one crop when the field has this average. */
const evenly = (zone: CropZone, zones: CropZone[], soil: number): number => zone.baseMoisture + 3 + soil - usualSoil(zones);

/** Soil moisture of every bed right now, with the water pumped since the last reading. */
export function soilsAt(c: Controls, { zones }: SiteLayout, now: string): Record<string, number> {
  const { readings, uneven, pump, troubles } = c;
  const soil = readings.soil - hoursSince(readings.at, now) * DRIER;
  return Object.fromEntries(
    zones.map((z) => {
      const until = pump?.zones[z.id];
      const wet = until ? hoursSince(readings.at, until < now ? until : now) * WETTER * reaches(troubles, z.id) : 0;
      return [z.id, inRange(evenly(z, zones, soil) + (uneven[z.id] ?? 0) + wet, ...SOIL)];
    }),
  );
}

/** The kinds of trouble that keep water from a bed, and how much still arrives. */
const LEFT: Partial<Record<Trouble['kind'], number>> = { clog: 0, stuck: 0, leak: 0.3 };
function reaches(troubles: Trouble[], zone: string): number {
  const t = troubles.find((x) => x.target === zone && LEFT[x.kind] !== undefined);
  return t ? LEFT[t.kind]! : 1;
}

/** Litres on one square metre of bed in an hour, and the usual pressure in bar. Our own estimates. */
const LITRES_AN_HOUR = 10;
const PRESSURE = 1.5;

/** What goes through the pump at one moment, and through the valve of each bed, in litres a minute. */
export function waterNow(c: Controls, { zones, site }: SiteLayout, now: string): { flow: number; pressure: number; beds: Record<string, number> } {
  const beds: Record<string, number> = {};
  let pressure = 0;
  for (const z of zones) {
    if (!c.pump || !((c.pump.zones[z.id] ?? '') > now)) continue;
    const usual = (bedArea(z, site) * LITRES_AN_HOUR) / 60;
    const t = c.troubles.find((x) => x.target === z.id && LEFT[x.kind] !== undefined);
    beds[z.id] = !t ? usual : t.kind === 'leak' ? usual * 1.6 : 0;
    pressure = Math.max(pressure, !t ? PRESSURE : t.kind === 'leak' ? 0.7 : 2.4);
  }
  // A leak anywhere lets the pressure of the whole net drop.
  if (c.troubles.some((t) => t.kind === 'leak' && beds[t.target])) pressure = 0.7;
  return { flow: Object.values(beds).reduce((s, v) => s + v, 0), pressure, beds };
}

/** The average of all beds. */
export const soilMean = (c: Controls, layout: SiteLayout, now: string): number =>
  layout.zones.length ? mean(Object.values(soilsAt(c, layout, now))) : c.readings.soil;

/** The same field with its readings moved on to this moment. */
export function settled(c: Controls, at: string, layout: SiteLayout): Controls {
  if (at === c.readings.at) return c;
  const soils = soilsAt(c, layout, at);
  const soil = soilMean(c, layout, at);
  const uneven = Object.fromEntries(layout.zones.map((z) => [z.id, soils[z.id] - evenly(z, layout.zones, soil)]));
  return { ...c, readings: { ...c.readings, soil, at }, uneven };
}

export const isDark = (iso: string, layout: SiteLayout): boolean => sunAt(iso, layout.site.origin).direction.y < -0.05;
export const lightsOn = (c: Controls, now: string, layout: SiteLayout): boolean =>
  c.lights === 'on' || (c.lights === 'dark' && isDark(now, layout));

/* Dust */

/** Power that each day without washing costs, in percent, and the most it comes to. Our own estimate. */
export const DUST_A_DAY = 0.2;
const MOST_DUST = 40;
/** Minutes for one row, and litres for one panel. Our own estimates. */
export const WASH_MINUTES = 2;
export const WASH_LITRES = 2;

export function dustOf(c: Controls, rowId: string, now: string): number {
  const washed = c.washed[rowId];
  const [at, percent] = washed && washed >= c.dust.at ? [washed, 0] : [c.dust.at, c.dust.percent];
  return Math.min(MOST_DUST, percent + (hoursSince(at, now) / 24) * DUST_A_DAY);
}

export const dustMean = (c: Controls, layout: SiteLayout, now: string): number =>
  mean(layout.rows.map((r) => dustOf(c, r.id, now)));

/* What it does to the rows */

export const turns = (row: PanelRow): boolean => row.tilt === 'sun';
/** Angle a row is held at, or null while it follows the sun. */
export const holdOf = (c: Pick<Controls, 'hold' | 'rowHold'>, rowId: string): number | null =>
  rowId in c.rowHold ? c.rowHold[rowId] : c.hold;
/** A row is off for its washing too: water and power do not go together. */
export const washing = (c: Controls, rowId: string): boolean => !!c.wash?.rows.includes(rowId);
/** No current comes from this row, because its cable or its fuse is broken. */
export const dead = (c: Pick<Controls, 'troubles'>, rowId: string): boolean =>
  c.troubles.some((t) => t.target === rowId && (t.kind === 'cut' || t.kind === 'fuse'));
export const rowOff = (c: Controls, rowId: string): boolean => c.solarOff || c.still || c.rowsOff.includes(rowId) || washing(c, rowId) || dead(c, rowId);

/** Pairs of panels that are off in a row that is on. */
export const baysOff = (c: Pick<Controls, 'partsOff'>, row: Pick<PanelRow, 'id' | 'bays'>): number[] =>
  (c.partsOff[row.id] ?? []).filter((bay) => bay < row.bays);

/** Pairs of panels that somebody switched off, not the ones that wait for the grid or for washing. */
export const switchedOff = (c: Controls, row: Pick<PanelRow, 'id' | 'bays'>): number[] =>
  c.solarOff || c.rowsOff.includes(row.id) ? Array.from({ length: row.bays }, (_, i) => i) : baysOff(c, row);

/** After rows were cut or made shorter, the panels that were off stay off where they stand. */
export function offAfter(c: Controls, before: SiteLayout, after: SiteLayout): Controls {
  if (c.solarOff || (!c.rowsOff.length && !Object.keys(c.partsOff).length)) return c;
  const same = new Set(after.rows.filter((r) => before.rows.some((o) => o.id === r.id && o.bays === r.bays)).map((r) => r.id));
  const spot = (row: PanelRow, bay: number) => toGround(row.center, row.turn, 0, (bay - (row.bays - 1) / 2) * (row.length / row.bays));
  const changed = before.rows.filter((r) => !same.has(r.id));
  const dark = changed.flatMap((r) => {
    const off = c.rowsOff.includes(r.id) ? Array.from({ length: r.bays }, (_, i) => i) : baysOff(c, r);
    return off.map((bay) => spot(r, bay));
  });
  if (!dark.length) return c;
  const known = (id: string) => !changed.some((r) => r.id === id);
  const rowsOff = c.rowsOff.filter(known);
  const partsOff = Object.fromEntries(Object.entries(c.partsOff).filter(([id]) => known(id)));
  for (const row of after.rows) {
    if (same.has(row.id)) continue;
    const off = Array.from({ length: row.bays }, (_, i) => i).filter((bay) => {
      const at = spot(row, bay);
      return dark.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 0.4);
    });
    if (off.length >= row.bays) rowsOff.push(row.id);
    else if (off.length) partsOff[row.id] = off;
  }
  return { ...c, rowsOff, partsOff };
}

/** Share of the panels that is switched on, by their size. */
export function shareOn(c: Controls, { rows }: SiteLayout): number {
  const all = rows.reduce((s, r) => s + r.ratedKw, 0);
  return all ? rows.reduce((s, r) => s + (rowOff(c, r.id) ? 0 : r.ratedKw * (1 - baysOff(c, r).length / r.bays)), 0) / all : 0;
}

export function runningOf(c: Controls, layout: SiteLayout, now: string): Running {
  const held: Running['held'] = {};
  const off: string[] = [];
  const dust: Running['dust'] = {};
  const washed: string[] = [];
  const parts: Running['parts'] = {};
  for (const row of layout.rows) {
    const some = baysOff(c, row);
    if (some.length) parts[row.id] = some;
    const angle = turns(row) ? holdOf(c, row.id) : null;
    if (angle !== null) held[row.id] = angle;
    if (rowOff(c, row.id)) off.push(row.id);
    const share = Math.round(dustOf(c, row.id, now) * 10) / 1000;
    if (share) dust[row.id] = share;
    if (c.washed[row.id]) washed.push(row.id);
  }
  const wet = layout.rows.map((r) => r.id).filter((id) => washing(c, id));
  const lost = layout.rows.map((r) => r.id).filter((id) => dead(c, id));
  const mute = layout.sensors.map((s) => s.id).filter((id) => !c.sensorsOff.includes(id) && unheard(c, id));
  const all = { held, off, wet, dust, washed, dead: lost, parts, sensorsOff: c.sensorsOff, mute };
  return { ...all, key: JSON.stringify(all) };
}

/** Rows with single panels that are dirtier than the rest, not counting rows that were washed. */
export const spotsLeft = (c: Controls, layout: SiteLayout): PanelRow[] =>
  layout.rows.filter((r) => !c.washed[r.id] && hasDirt(layout.site.id, r));

/* What may not run */

/** The sensors that belong to the machines, next to those in the beds. */
export const OWN_SENSORS = { level: '#level', salt: '#salt', flow: '#flow', pressure: '#pressure', power: '#power', dust: '#dust' } as const;

/** Nobody hears this sensor: it is turned off or sends nothing, or everyone knows that it is wrong. */
export const unheard = (c: Pick<Controls, 'sensorsOff' | 'troubles'>, id: string): boolean =>
  c.sensorsOff.includes(id) ||
  c.troubles.some((t) => t.target === id && (t.kind === 'battery' || t.kind === 'loose' || (t.kind === 'wrong' && t.found !== null)));

/** What a dirty sensor makes of a value. */
export const DIRTY = 0.7;
const heard = (c: Pick<Controls, 'troubles'>, id: string, value: number): number =>
  c.troubles.some((t) => t.target === id && t.kind === 'dirty') ? value * DIRTY : value;
/** Water on the field and salt in the water, the way their sensors tell it. */
export const levelSaid = (c: Controls): number => Math.round(heard(c, OWN_SENSORS.level, c.readings.level));
export const saltSaid = (c: Controls): number => heard(c, OWN_SENSORS.salt, c.readings.salt);
const quiet = (c: Controls, id: string, name: string) => `the ${name} ${c.sensorsOff.includes(id) ? 'is turned off' : 'does not work'}`;
const STOPPED = 'the emergency stop is on';

/** Why the pump may not run now, or null. */
export function pumpBlock(c: Controls, layout: SiteLayout): string | null {
  if (c.stopped) return STOPPED;
  const [level, salt] = [levelSaid(c), saltSaid(c)];
  if (!unheard(c, OWN_SENSORS.level) && level >= c.floodAt) return `${level} cm of water already stands on the field`;
  const limit = saltLimit(layout.zones);
  if (c.saltStop && !unheard(c, OWN_SENSORS.salt) && limit && salt >= limit.most) {
    return `the water has ${salt.toFixed(1)} dS/m of salt, too much for ${limit.crop.toLowerCase()}`;
  }
  return null;
}

/** Without its safety sensors the pump still starts by hand, but never by itself. */
export function autoPumpBlock(c: Controls, layout: SiteLayout): string | null {
  const block = pumpBlock(c, layout);
  if (block) return block;
  if (unheard(c, OWN_SENSORS.level)) return quiet(c, OWN_SENSORS.level, 'water depth sensor');
  if (c.saltStop && unheard(c, OWN_SENSORS.salt)) return quiet(c, OWN_SENSORS.salt, 'salt sensor');
  return null;
}

/** Saltier water than this leaves marks on the glass, in dS/m. Our own estimate. */
const WASH_SALT = 1.5;

export function washBlock(c: Controls): string | null {
  if (c.stopped) return STOPPED;
  if (!unheard(c, OWN_SENSORS.salt) && saltSaid(c) >= WASH_SALT) {
    return `the water has ${saltSaid(c).toFixed(1)} dS/m of salt, which leaves marks on the glass`;
  }
  return null;
}

/** Cold water on hot glass can crack it. */
export function glassHot(now: string, layout: SiteLayout): boolean {
  const { minutes } = siteClock(now, layout.site.timeZone);
  return minutes >= 600 && minutes < 960;
}

/* Words */

export const minutesText = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
export const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The way rows run when they all run the same way, or else null. */
export function sameTurn(rows: PanelRow[]): number | null {
  const turn = rows[0]?.turn ?? 0;
  return rows.every((r) => r.turn === turn) ? turn : null;
}

/** `turn` is the way the rows run; null when they run in different ways. */
export const holdText = (hold: number | null, turn: number | null = 0): string =>
  hold === null
    ? 'follow the sun'
    : hold === 0
      ? 'lie flat'
      : `are held at ${Math.abs(hold)}°${turn === null ? '' : ` to the ${facing(turn, hold)}`}`;

export function rowsText(rows: string[] | undefined, layout: SiteLayout): string {
  if (!rows || rows.length >= layout.rows.length) return 'All rows';
  return rows.length === 1 ? `Row ${rows[0]}` : `${rows.length} rows`;
}

interface SenseInfo {
  label: string;
  unit: string;
  min: number;
  max: number;
  usual: number;
  /** Known only once the weather forecast is there. */
  forecast?: true;
}

export const SENSES: Record<Sense, SenseInfo> = {
  wind: { label: 'Wind gusts', unit: 'km/h', min: 10, max: 200, usual: 60, forecast: true },
  rain: { label: 'Rain today', unit: 'mm', min: 1, max: 300, usual: 20, forecast: true },
  temp: { label: 'Air temperature', unit: '°C', min: 0, max: 50, usual: 36 },
  soil: { label: 'Driest bed', unit: '%', min: 5, max: 55, usual: 18 },
  level: { label: 'Water on the field', unit: 'cm', min: 1, max: 200, usual: 10 },
  salt: { label: 'Salt in the water', unit: 'dS/m', min: 0, max: 20, usual: 1 },
  dust: { label: 'Dust on the panels', unit: '%', min: 1, max: 40, usual: 5 },
  person: { label: 'A person comes in', unit: '', min: 0, max: 0, usual: 0 },
  animal: { label: 'An animal comes in', unit: '', min: 0, max: 0, usual: 0 },
};

export const isEvent = (what: Sense): what is 'person' | 'animal' => what === 'person' || what === 'animal';

export const ACTS: Record<Act, string> = {
  warn: 'Only warn me',
  flat: 'Lay the panels flat',
  sun: 'Let the panels follow the sun',
  solarOff: 'Turn the solar off',
  wash: 'Wash the panels',
  water: 'Water all open beds',
  pumpOff: 'Stop the pump',
  lights: 'Turn the lights on',
  siren: 'Sound the siren',
  lock: 'Lock the gate',
};

export const ruleText = ({ what, is, value }: Pick<Rule, 'what' | 'is' | 'value'>): string =>
  isEvent(what) ? SENSES[what].label : `${SENSES[what].label} ${is} ${value} ${SENSES[what].unit}`;

export const MODES: Record<Mode, { label: string; does: string }> = {
  normal: { label: 'Normal', does: 'Solar on, panels follow the sun, watering times run.' },
  storm: { label: 'Storm', does: 'Panels lie flat, the pump and the watering times stop, the gate is locked.' },
  harvest: { label: 'Harvest day', does: 'Panels lie flat and stay still, no watering or washing, siren off, gate open.' },
  clean: { label: 'Cleaning day', does: 'Panels tilt so the dirt runs off, and all rows are washed.' },
  night: { label: 'Night', does: 'Panels lie flat, gate locked, lights and entry camera on, siren for animals.' },
  away: { label: 'Away', does: 'Water by soil, flat in strong wind, washing when dusty, gate locked, cameras on.' },
};

export const GOAL_NAMES: Record<Goal, string> = { farm: 'Farm', pump: 'Pump', battery: 'Battery', grid: 'Grid' };
