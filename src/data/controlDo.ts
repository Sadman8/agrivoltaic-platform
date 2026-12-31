import { siteClock, siteTimeToIso } from '../geo/sunPosition';
import type { SiteLayout } from '../types/platform';
import {
  type Act,
  autoPumpBlock,
  clock,
  type Controls,
  DAY,
  dustMean,
  type Goal,
  GOAL_NAMES,
  holdOf,
  holdText,
  HOUR,
  isDark,
  isEvent,
  levelSaid,
  type Limit,
  type LogEntry,
  minutesText,
  type Mode,
  MODES,
  OWN_SENSORS,
  pumpBlock,
  rowsText,
  type Rule,
  ruleText,
  saltSaid,
  sameTurn,
  type SensorValues,
  settled,
  shareOn,
  soilMean,
  soilsAt,
  turns,
  unheard,
  type Visit,
  WASH_MINUTES,
  washBlock,
  waterNow,
  type WaterTime,
  WETTER,
} from './control';
import { MOST_CAMS, type Cam } from './cameras';
import { spotOf } from './cropLight';
import { gustNow, rainOn, type Forecast } from './forecast';
import { dayNumber, growthOn, zoneOn } from './growthModel';
import { sensorsOf } from './sensors';
import { findingOf, inText, KINDS, MOST_TROUBLES, noticedAt, sortOf, targetName, washHit, type Trouble, type TroubleKind } from './trouble';
import { airTemperature } from './weather';

/** Carries out what the control panel asks for, the way the box on the land should. */

type Settings = Pick<
  Controls,
  | 'pumpMinutes' | 'timesPaused' | 'autoWater' | 'saltStop' | 'floodAt' | 'autoFlat' | 'windLimit' | 'order' | 'farmOff' | 'gridOff' | 'batteryOff' | 'reserve'
  | 'autoWash' | 'washDays' | 'washFrom' | 'washStart' | 'every' | 'lights' | 'gateNight' | 'sirenAuto' | 'watch'
  | 'fieldCam' | 'pumpCam' | 'follow' | 'trapLimit' | 'name'
>;

export type Command =
  | { do: 'pump'; on: true; minutes: number; zones?: string[] }
  | { do: 'pump'; on: false; zones?: string[] }
  | { do: 'valve'; zone: string; open: boolean }
  | { do: 'hold'; hold: number | null; rows?: string[]; why?: string }
  | { do: 'solar'; on: boolean; rows?: string[] }
  | { do: 'bays'; on: boolean; parts: Record<string, number[]> }
  | { do: 'wash'; on: true; rows?: string[] }
  | { do: 'wash'; on: false }
  | { do: 'stop' }
  | { do: 'clear' }
  | { do: 'mode'; mode: Mode }
  | { do: 'time'; time: WaterTime }
  | { do: 'forgetTime'; id: string }
  | { do: 'set'; change: Partial<Settings> }
  | { do: 'sensor'; ids: string[]; on: boolean }
  | { do: 'pull'; ids: string[] }
  | { do: 'limit'; id: string; limit: Limit }
  | { do: 'gate'; open: boolean }
  | { do: 'siren'; on: boolean }
  | { do: 'rule'; rule: Rule }
  | { do: 'forgetRule'; id: string }
  | { do: 'pretend'; change: Partial<SensorValues & { dust: number }> }
  | { do: 'count'; date: string; insects: number | null }
  | { do: 'visit'; kind: Visit['kind']; animal?: Visit['animal'] }
  | { do: 'trouble'; kind: TroubleKind; target: string; spot?: number }
  | { do: 'fixed'; id: string }
  | { do: 'cams'; cams: Cam[] | null }
  | { do: 'seen' };

const MOST_LINES = 200;
const MOST_POINTS = 300;
export const MOST_RULES = 12;
export const MOST_TIMES = 12;
const SIREN = 30_000;

const newId = () => crypto.randomUUID();
const later = (at: string, minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();
const without = <T>(list: Record<string, T>, ids: string[]): Record<string, T> =>
  Object.fromEntries(Object.entries(list).filter(([id]) => !ids.includes(id)));

function noted(c: Controls, at: string, who: string, text: string, key?: string): Controls {
  const last = c.log[0];
  const same = key && last?.key === key && Date.parse(at) - Date.parse(last.at) < 60_000;
  const entry: LogEntry = { id: newId(), at, who, text, key };
  return { ...c, log: [entry, ...(same ? c.log.slice(1) : c.log)].slice(0, MOST_LINES) };
}

/** Writes down what the sensors say now, for their history. */
function marked(c: Controls, layout: SiteLayout): Controls {
  const { at, level, salt } = c.readings;
  const soil = Object.fromEntries(Object.entries(soilsAt(c, layout, at)).map(([id, v]) => [id, Math.round(v * 10) / 10]));
  const { flow, pressure } = waterNow(c, layout, at);
  const silent = sensorsOf(layout).map((s) => s.id).filter((id) => unheard(c, id));
  const point = { at, level, salt, flow: Math.round(flow), pressure, dust: Math.round(dustMean(c, layout, at) * 10) / 10, on: Math.round(shareOn(c, layout) * 100) / 100, soil, silent };
  return { ...c, past: [...c.past, point].slice(-MOST_POINTS) };
}

const movedTo = (c: Controls, at: string, layout: SiteLayout) => marked(settled(c, at, layout), layout);

const minutesBetween = (from: string, to: string) => Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));

/* Water */

/** What keeps water from a bed, once it was found. */
const blockedBed = (c: Controls, zone: string): Trouble | undefined =>
  c.troubles.find((t) => t.found !== null && t.target === zone && sortOf(t) === 'water');

/** Closes the water to some beds, or to all; the pump stops with the last one. */
function pumpEnds(c: Controls, at: string, who: string, layout: SiteLayout, zones?: string[], why = ''): Controls {
  if (!c.pump) return c;
  const next = settled(c, at, layout);
  const left = zones ? without(next.pump!.zones, zones) : {};
  if (Object.keys(left).length) return { ...next, pump: { ...next.pump!, zones: left } };
  const ran = minutesText(minutesBetween(c.pump.from, at));
  return marked(noted({ ...next, pump: null }, at, who, `Pump stopped after ${ran}${why}`), layout);
}

function pumpStarts(c: Controls, at: string, minutes: number, who: string, layout: SiteLayout, zones?: string[], byItself = false): Controls {
  const block = byItself ? autoPumpBlock(c, layout) : pumpBlock(c, layout);
  if (block) return noted(c, at, 'Safety stop', `Pump not started: ${block}`, 'pump block');
  const asked = layout.zones.filter((z) => (!zones || zones.includes(z.id)) && !c.closed.includes(z.id));
  const beds = asked.filter((z) => !blockedBed(c, z.id));
  if (asked.length && !beds.length) {
    const { kind } = blockedBed(c, asked[0].id)!;
    return noted(c, at, 'Safety stop', `Pump not started: ${KINDS[kind].label.toLowerCase()} at ${asked[0].name.toLowerCase()}`, 'pump block');
  }
  if (!beds.length) return noted(c, at, 'Safety stop', 'Pump not started: the valves are closed', 'pump block');
  const next = movedTo(c, at, layout);
  const until = later(at, minutes);
  const running = next.pump?.zones ?? {};
  const all = { ...running };
  for (const { id } of beds) if (!all[id] || all[id] < until) all[id] = until;
  const what = beds.length === layout.zones.length ? 'all beds' : beds.length === 1 ? beds[0].name.toLowerCase() : `${beds.length} beds`;
  return marked(noted({ ...next, pump: { from: next.pump?.from ?? at, zones: all } }, at, who, `Watering ${what} for ${minutesText(minutes)}`), layout);
}

/** Beds with a crop on them whose soil is too dry for it, and how long they need water. */
export function dryBeds(c: Controls, layout: SiteLayout, at: string): { id: string; minutes: number }[] {
  const { date } = siteClock(at, layout.site.timeZone);
  const soils = soilsAt(c, layout, at);
  return layout.zones.flatMap((bed) => {
    const zone = zoneOn(bed, dayNumber(date));
    const [low, high] = zone.moistureRange;
    if (soils[bed.id] >= low || !growthOn(zone, date, spotOf(layout, zone)).standing) return [];
    const target = low + (high - low) * 0.7;
    return [{ id: bed.id, minutes: Math.max(10, Math.min(120, Math.ceil(((target - soils[bed.id]) / WETTER) * 60))) }];
  });
}

/** A bed whose soil probes are all off or broken: nobody knows how dry it is. */
export const isBlind = (c: Controls, layout: SiteLayout, zone: string): boolean =>
  !layout.sensors.some((s) => s.kind === 'soil' && s.zoneId === zone && s.online && !unheard(c, s.id));

function waterDry(c: Controls, at: string, layout: SiteLayout): Controls {
  if (!c.autoWater || c.timesPaused || autoPumpBlock(c, layout)) return c;
  let next = c;
  for (const { id, minutes } of dryBeds(c, layout, at)) {
    if (c.closed.includes(id) || isBlind(c, layout, id) || c.pump?.zones[id] || blockedBed(c, id)) continue;
    next = pumpStarts(next, at, minutes, 'Water by soil', layout, [id], true);
  }
  return next;
}

/* Washing */

function washStarts(c: Controls, at: string, who: string, layout: SiteLayout, rows?: string[]): Controls {
  const block = washBlock(c);
  if (block) return noted(c, at, 'Safety stop', `Washing not started: ${block}`, 'wash block');
  const list = layout.rows.map((r) => r.id).filter((id) => !rows || rows.includes(id));
  if (!list.length || c.wash) return c;
  const next = { ...movedTo(c, at, layout), wash: { from: at, until: later(at, list.length * WASH_MINUTES), rows: list } };
  return noted(next, at, who, `Washing started: ${rowsText(list, layout)}`);
}

function washEnds(c: Controls, at: string, who: string, layout: SiteLayout, why = ''): Controls {
  if (!c.wash) return c;
  const { from, rows, held: stuck } = c.wash;
  const done = rows.slice(0, Math.floor((Date.parse(stuck?.at ?? at) - Date.parse(from)) / 60_000 / WASH_MINUTES + 0.01));
  const washed = { ...c.washed, ...Object.fromEntries(done.map((id) => [id, at])) };
  const text = done.length ? `Washing finished: ${rowsText(done, layout)}` : 'Washing stopped before the first row was clean';
  return marked(noted({ ...settled(c, at, layout), wash: null, washed }, at, who, `${text}${why}`), layout);
}

/* Things that happen by themselves */

/* What went wrong */

/** The sensors or a camera noticed it: from here on the app knows, and keeps the work away from it. */
function found(c: Controls, id: string, at: string, layout: SiteLayout): Controls {
  const trouble = c.troubles.find((t) => t.id === id)!;
  const { title } = findingOf(trouble, c, layout, at);
  const know = (rest?: number) => c.troubles.map((t) => (t.id === id ? { ...t, found: at, ...(rest && { rest }) } : t));
  switch (sortOf(trouble)) {
    case 'wash':
      return noted({ ...c, troubles: know(), wash: { ...c.wash!, held: { at, by: id } } }, at, 'Washing machine', title);
    case 'water': {
      const until = c.pump?.zones[trouble.target];
      const next = noted({ ...c, troubles: know(until ? minutesBetween(at, until) : undefined) }, at, 'Field watch', title);
      return pumpEnds(next, at, 'Field watch', layout, [trouble.target]);
    }
    default:
      return marked(noted({ ...settled(c, at, layout), troubles: know() }, at, 'Field watch', title), layout);
  }
}

/** Someone repaired it, so what had to wait goes on where it stopped. */
function repaired(c: Controls, id: string, at: string, who: string, layout: SiteLayout): Controls {
  const trouble = c.troubles.find((t) => t.id === id);
  if (!trouble) return c;
  const { kind, target, rest } = trouble;
  const sort = sortOf(trouble);
  let next: Controls = { ...settled(c, at, layout), troubles: c.troubles.filter((t) => t !== trouble) };
  next = noted(next, at, who, `${KINDS[kind].fixed}: ${inText(targetName(trouble, layout))}`);
  if (sort === 'sensor') next = { ...next, got: { ...next.got, [target]: at } };
  if (sort === 'wash' && next.wash?.held?.by === id) {
    const { held: since, ...wash } = next.wash;
    const moved = (iso: string) => new Date(Date.parse(iso) + Date.parse(at) - Date.parse(since!.at)).toISOString();
    next = noted({ ...next, wash: { ...wash, from: moved(wash.from), until: moved(wash.until) } }, at, 'Washing machine', 'Washing goes on where it stopped');
  }
  if (sort === 'water' && rest) next = pumpStarts(next, at, rest, 'Field watch', layout, [target]);
  return marked(next, layout);
}

/** What the sensors, the cameras or the washing machine will notice next. */
export function nextFound(c: Controls, layout: SiteLayout): { at: string; id: string } | null {
  const hit = washHit(c);
  const list = c.troubles.flatMap((t) => {
    const at = t.found ? null : noticedAt(t, c, layout);
    return at ? [{ at, id: t.id }] : [];
  });
  if (hit) list.push({ at: hit.at, id: hit.trouble.id });
  // Nothing is noticed before the last moment that is written down.
  const [first] = list.map((x) => (x.at < c.readings.at ? { ...x, at: c.readings.at } : x)).sort((a, b) => a.at.localeCompare(b.at));
  return first ?? null;
}

/** Water, washing and the siren that ran out of time, in the order they did. */
function due(c: Controls, now: string, layout: SiteLayout): Controls {
  let next = c;
  for (;;) {
    const seen = nextFound(next, layout);
    const ends: { at: string; zone: string | null; id?: string }[] = [
      ...(seen ? [{ ...seen, zone: null }] : []),
      ...Object.entries(next.pump?.zones ?? {}).map(([zone, at]) => ({ at, zone })),
      ...(next.wash && !next.wash.held ? [{ at: next.wash.until, zone: null }] : []),
    ].filter((e) => e.at <= now).sort((a, b) => a.at.localeCompare(b.at));
    const [first] = ends;
    if (!first) break;
    if (first.id) next = found(next, first.id, first.at, layout);
    else next = first.zone === null
      ? washEnds(next, first.at, 'Timer', layout)
      : pumpEnds(next, first.at, 'Timer', layout, [first.zone], ', the time that was set');
  }
  return next.siren && next.siren <= now ? { ...next, siren: null } : next;
}

function gateAtDusk(c: Controls, at: string, layout: SiteLayout): Controls {
  if (!c.gateNight || !c.gateOpen || !isDark(at, layout) || isDark(later(at, -60), layout)) return c;
  return noted({ ...c, gateOpen: false }, at, 'Timer', 'Gate locked for the night');
}

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
/** Rain does the washing for free from about this much, in mm. */
const RAIN_WASHES = 5;

function washDue(c: Controls, at: string, layout: SiteLayout, forecast: Forecast | null): Controls {
  const { date } = siteClock(at, layout.site.timeZone);
  if (c.autoWash === 'off' || c.timesPaused || washBlock(c) || !layout.rows.length) return c;
  if (c.autoWash === 'days' ? !c.washDays.includes(weekday(date)) : dustMean(c, layout, at) < c.washFrom) return c;
  if (unheard(c, OWN_SENSORS.dust) && c.autoWash === 'dust') return c;
  const rain = forecast && rainOn(forecast, date);
  if (rain !== null && rain >= RAIN_WASHES) return noted(c, at, 'Timer', 'Washing skipped: rain is coming', 'wash rain');
  return washStarts(c, at, 'Timer', layout);
}

/** Everything that happened by itself up to now: times that came, and things that ran out. */
export function caughtUp(controls: Controls, now: string, layout: SiteLayout, forecast: Forecast | null = null): Controls {
  const { timeZone } = layout.site;
  // After a long time away, only the last week is played back.
  const from = Math.max(Date.parse(controls.readings.at), Date.parse(now) - 7 * DAY);
  const events: { at: string; run: (c: Controls, at: string) => Controls }[] = [];
  const add = (at: string, run: (c: Controls, at: string) => Controls) => {
    if (Date.parse(at) > from && at <= now) events.push({ at, run });
  };
  for (let day = from - DAY; day < Date.parse(now) + DAY; day += DAY) {
    const { date } = siteClock(new Date(day).toISOString(), timeZone);
    for (const t of controls.times) {
      if (!t.on || controls.timesPaused) continue;
      add(siteTimeToIso(date, t.start, timeZone), (c, at) => pumpStarts(c, at, t.minutes, 'Watering time', layout, t.zones, true));
    }
    if (controls.autoWash !== 'off') add(siteTimeToIso(date, controls.washStart, timeZone), (c, at) => washDue(c, at, layout, forecast));
  }
  for (let t = Math.floor(from / HOUR) * HOUR; t <= Date.parse(now); t += HOUR) {
    add(new Date(t).toISOString(), (c, at) => waterDry(gateAtDusk(c, at, layout), at, layout));
  }
  let c = controls;
  let last = '';
  for (const { at, run } of events.sort((a, b) => a.at.localeCompare(b.at))) {
    const before = due(c, at, layout);
    const after = run(before, at);
    c = after === before ? after : settled(after, at, layout);
    last = at;
  }
  c = due(c, now, layout);
  // Moving on now and then keeps the history whole and the list of things to play back short.
  return last && Date.parse(now) - Date.parse(c.readings.at) >= HOUR ? movedTo(c, now, layout) : c;
}

/* Own rules */

/** What a rule looks at; null when nobody knows it now. */
export function senseNow(what: Rule['what'], c: Controls, now: string, layout: SiteLayout, forecast: Forecast | null): number | null {
  const { site } = layout;
  const { date, minutes } = siteClock(now, site.timeZone);
  const off = (id: string) => unheard(c, id);
  switch (what) {
    case 'wind': return forecast && gustNow(forecast, now, site.timeZone);
    case 'rain': return forecast && rainOn(forecast, date);
    case 'temp': {
      const station = layout.sensors.find((s) => s.kind === 'weather');
      return station && (off(station.id) || !station.online) ? null : airTemperature(date, minutes, site.origin.lat, site.climate);
    }
    case 'soil': {
      const seen = layout.sensors.filter((s) => s.kind === 'soil' && s.online && !off(s.id)).map((s) => s.zoneId);
      const values = Object.entries(soilsAt(c, layout, now)).filter(([id]) => seen.includes(id)).map(([, v]) => v);
      return values.length ? Math.min(...values) : null;
    }
    case 'level': return off(OWN_SENSORS.level) ? null : levelSaid(c);
    case 'salt': return off(OWN_SENSORS.salt) ? null : saltSaid(c);
    case 'dust': return off(OWN_SENSORS.dust) || !layout.rows.length ? null : dustMean(c, layout, now);
    default: return null;
  }
}

function carryOut(c: Controls, act: Act, now: string, layout: SiteLayout): Controls {
  const who = 'Own rule';
  switch (act) {
    case 'flat': return held(c, 0, now, who, layout);
    case 'sun': return held(c, null, now, who, layout);
    case 'solarOff': return solar(c, false, now, who, layout);
    case 'pumpOff': return pumpEnds(c, now, who, layout);
    case 'water': return pumpStarts(c, now, c.pumpMinutes, who, layout, undefined, true);
    case 'wash': return washStarts(c, now, who, layout);
    case 'lights': return c.lights === 'on' ? c : noted({ ...c, lights: 'on' }, now, who, 'Lights turned on');
    case 'siren': return sounded(c, now, who);
    case 'lock': return c.gateOpen ? noted({ ...c, gateOpen: false }, now, who, 'Gate locked') : c;
    case 'warn': return c;
  }
}

/** Each rule acts once when its limit is passed, and again only after the value was back. */
export function ruled(c: Controls, now: string, layout: SiteLayout, forecast: Forecast | null): Controls {
  let next = c;
  const passed: string[] = [];
  for (const rule of c.rules) {
    if (!rule.on || isEvent(rule.what)) continue;
    const value = senseNow(rule.what, c, now, layout, forecast);
    if (value === null || (rule.is === 'above' ? value <= rule.value : value >= rule.value)) continue;
    passed.push(rule.id);
    if (!c.ruleOn.includes(rule.id)) next = carryOut(noted(next, now, 'Own rule', ruleText(rule)), rule.then, now, layout);
  }
  const same = passed.length === c.ruleOn.length && passed.every((id) => c.ruleOn.includes(id));
  return same ? next : { ...next, ruleOn: passed };
}

/* Solar */

function held(c: Controls, hold: number | null, at: string, who: string, layout: SiteLayout, rows?: string[], why = ''): Controls {
  if (c.stopped && hold !== 0) return c;
  const able = layout.rows.filter(turns).map((r) => r.id);
  const some = rows?.filter((id) => able.includes(id));
  if (some && !some.length) return c;
  const text = `Panels ${holdText(hold, sameTurn(layout.rows.filter(turns)))}${why && `: ${why}`}`;
  if (!some || some.length === able.length) {
    if (c.hold === hold && able.every((id) => holdOf(c, id) === hold)) return c;
    return noted({ ...c, hold, rowHold: {} }, at, who, text, why ? undefined : 'hold');
  }
  if (some.every((id) => holdOf(c, id) === hold)) return c;
  const rowHold = { ...c.rowHold, ...Object.fromEntries(some.map((id) => [id, hold])) };
  return noted({ ...c, rowHold }, at, who, `${rowsText(some, layout)}: ${holdText(hold, sameTurn(layout.rows.filter((r) => some.includes(r.id))))}`, `hold ${some.join()}`);
}

function solar(c: Controls, on: boolean, at: string, who: string, layout: SiteLayout, rows?: string[]): Controls {
  if (c.stopped && on) return c;
  const all = layout.rows.map((r) => r.id);
  const whole = !rows || rows.length >= all.length;
  const now = c.solarOff ? all : c.rowsOff;
  const rowsOff = whole ? [] : on ? now.filter((id) => !rows.includes(id)) : [...new Set([...now, ...rows])];
  const solarOff = whole ? !on : rowsOff.length >= all.length;
  const next = { ...movedTo(c, at, layout), solarOff, rowsOff: solarOff ? [] : rowsOff, partsOff: whole ? {} : without(c.partsOff, rows) };
  return marked(noted(next, at, who, `${rowsText(rows, layout)}: solar turned ${on ? 'on' : 'off'}`), layout);
}

/** Turns pairs of panels on or off. A row whose pairs are all off is off as a whole. */
function pairs(c: Controls, on: boolean, parts: Record<string, number[]>, at: string, who: string, layout: SiteLayout): Controls {
  if (c.stopped && on) return c;
  const all = layout.rows.map((r) => r.id);
  let rowsOff = c.solarOff ? all : c.rowsOff;
  const partsOff = { ...c.partsOff };
  let [panels, rows] = [0, 0];
  for (const row of layout.rows) {
    const list = parts[row.id]?.filter((bay) => bay >= 0 && bay < row.bays);
    if (!list?.length) continue;
    const off = new Set(rowsOff.includes(row.id) ? Array.from({ length: row.bays }, (_, i) => i) : partsOff[row.id]);
    for (const bay of list) {
      if (on) off.delete(bay);
      else off.add(bay);
    }
    panels += list.length * 2;
    rows++;
    rowsOff = rowsOff.filter((id) => id !== row.id);
    delete partsOff[row.id];
    if (off.size >= row.bays) rowsOff = [...rowsOff, row.id];
    else if (off.size) partsOff[row.id] = [...off].sort((a, b) => a - b);
  }
  if (!rows) return c;
  const solarOff = rowsOff.length >= all.length;
  const next = { ...movedTo(c, at, layout), solarOff, rowsOff: solarOff ? [] : rowsOff, partsOff };
  return marked(noted(next, at, who, `Area turned ${on ? 'on' : 'off'}: ${panels} panels in ${rows === 1 ? '1 row' : `${rows} rows`}`), layout);
}

const sounded = (c: Controls, at: string, who: string): Controls =>
  c.stopped ? c : noted({ ...c, siren: new Date(Date.parse(at) + SIREN).toISOString() }, at, who, 'Siren sounded for half a minute', 'siren');

function emergency(c: Controls, at: string, who: string, layout: SiteLayout): Controls {
  let next = washEnds(pumpEnds(c, at, who, layout), at, who, layout);
  next = { ...movedTo(next, at, layout), solarOff: true, rowsOff: [], partsOff: {}, hold: 0, rowHold: {}, siren: null, mode: null, stopped: at };
  return marked(noted(next, at, who, 'Emergency stop: solar off, pumps off, panels flat'), layout);
}

/* Modes */

/** Tilt at which water takes the dirt along. */
const RUN_OFF = 45;

function moded(c: Controls, mode: Mode, at: string, who: string, layout: SiteLayout): Controls {
  if (c.stopped) return c;
  let next = noted(c, at, who, `Mode: ${MODES[mode].label}`);
  const quiet = (n: Controls): Controls => ({ ...pumpEnds(n, at, who, layout), timesPaused: true });
  const lock: Partial<Controls> = { gateOpen: false, gateNight: true };
  const all = (n: Controls, hold: number | null): Controls => ({ ...n, hold, rowHold: {} });
  switch (mode) {
    case 'normal':
      next = { ...all(next, null), timesPaused: false };
      if (next.solarOff || next.rowsOff.length || Object.keys(next.partsOff).length) next = solar(next, true, at, who, layout);
      break;
    case 'storm':
      next = { ...quiet(all(next, 0)), ...lock };
      break;
    case 'harvest':
      next = { ...washEnds(quiet(all(next, 0)), at, who, layout), sirenAuto: false, siren: null, gateOpen: true };
      break;
    case 'clean':
      next = washStarts(all(next, Math.min(RUN_OFF, layout.tracker.maxTiltDeg)), at, who, layout);
      break;
    case 'night':
      next = { ...all(next, 0), ...lock, lights: 'dark', watch: true, sirenAuto: true };
      break;
    case 'away':
      next = {
        ...all(next, null), ...lock, timesPaused: false, autoWater: true, autoFlat: true, autoWash: 'dust', lights: 'dark',
        watch: true, fieldCam: true, pumpCam: true, sirenAuto: true,
      };
      break;
  }
  return { ...next, mode };
}

/** Changing one of these by hand ends a mode. */
const PARTS_OF_MODE: (keyof Settings)[] = ['timesPaused', 'autoWater', 'autoFlat', 'autoWash', 'lights', 'gateNight', 'sirenAuto', 'watch', 'fieldCam', 'pumpCam'];

/* Commands */

const onOff = (what: string) => (v: unknown) => `${what} turned ${v ? 'on' : 'off'}`;
const offOn = (what: string) => (v: unknown) => `${what} turned ${v ? 'off' : 'on'}`;

const SETTINGS: Record<keyof Settings, ((v: never) => string) | null> = {
  pumpMinutes: (v: number) => `Pump now stops by itself after ${minutesText(v)}`,
  timesPaused: (v: boolean) => (v ? 'Watering times paused' : 'Watering times run again'),
  autoWater: onOff('Water by soil'),
  saltStop: onOff('Salt stop'),
  floodAt: (v: number) => `Flood warning set to ${v} cm of water`,
  autoFlat: onOff('Lying flat by itself in strong wind'),
  windLimit: (v: number) => `Strong wind set to ${v} km/h`,
  order: (v: Goal[]) => `Solar power now goes to: ${v.map((g) => GOAL_NAMES[g].toLowerCase()).join(', ')}`,
  farmOff: offOn('Power for the farm'),
  gridOff: (v: boolean) => (v ? 'Cut off from the grid' : 'Joined to the grid again'),
  batteryOff: offOn('Battery'),
  reserve: (v: number) => `Battery is kept at ${v}% or more`,
  autoWash: (v: Controls['autoWash']) => ({ off: 'Washing by itself turned off', days: 'Washing on set days turned on', dust: 'Washing when dusty turned on' })[v],
  washDays: () => 'Washing days changed',
  washFrom: (v: number) => `Washing starts from ${v}% dust`,
  washStart: (v: number) => `Washing time set to ${clock(v)}`,
  every: (v: number) => `Sensors now send every ${minutesText(v)}`,
  lights: (v: Controls['lights']) => ({ off: 'Lights turned off', on: 'Lights turned on', dark: 'Lights turn on when it gets dark' })[v],
  gateNight: onOff('Locking the gate at night'),
  sirenAuto: onOff('Siren for animals'),
  watch: onOff('Entry camera'),
  fieldCam: onOff('Field camera'),
  pumpCam: onOff('Pump camera'),
  follow: onOff('Cameras following the work'),
  trapLimit: (v: number) => `Trap warning set to ${v} insects a day`,
  name: null,
};

/** Carries out one command, with the time and the person written down. */
export function apply(controls: Controls, command: Command, now: string, layout: SiteLayout, forecast: Forecast | null = null): Controls {
  const before = settled(caughtUp(controls, now, layout, forecast), now, layout);
  const next = carried(before, command, now, layout);
  return ruled(next, now, layout, forecast);
}

function carried(c: Controls, command: Command, now: string, layout: SiteLayout): Controls {
  const who = c.name.trim() || 'You';
  const own = (next: Controls): Controls => (next === c || !next.mode ? next : { ...next, mode: null });
  switch (command.do) {
    case 'pump':
      return command.on ? pumpStarts(c, now, command.minutes, who, layout, command.zones) : pumpEnds(c, now, who, layout, command.zones);
    case 'valve': {
      const { zone: id, open } = command;
      const zone = layout.zones.find((z) => z.id === id);
      if (!zone || open === !c.closed.includes(id)) return c;
      const next = open ? c : c.pump?.zones[id] ? pumpEnds(c, now, who, layout, [id]) : c;
      const closed = open ? c.closed.filter((x) => x !== id) : [...c.closed, id];
      return noted({ ...next, closed }, now, who, `Valve ${open ? 'opened' : 'closed'}: ${zone.name.toLowerCase()}`, `valve ${id}`);
    }
    case 'hold':
      return own(held(c, command.hold, now, command.why ? 'Wind watch' : who, layout, command.rows, command.why));
    case 'solar':
      return own(solar(c, command.on, now, who, layout, command.rows));
    case 'bays':
      return own(pairs(c, command.on, command.parts, now, who, layout));
    case 'wash':
      return command.on ? washStarts(c, now, who, layout, command.rows) : washEnds(c, now, who, layout);
    case 'stop':
      return emergency(c, now, who, layout);
    case 'clear':
      return c.stopped ? noted({ ...c, stopped: null }, now, who, 'Emergency stop released. Everything stays off until someone turns it on') : c;
    case 'mode':
      return moded(c, command.mode, now, who, layout);
    case 'time': {
      const { time } = command;
      const known = c.times.some((t) => t.id === time.id);
      if (!known && c.times.length >= MOST_TIMES) return c;
      const times = (known ? c.times.map((t) => (t.id === time.id ? time : t)) : [...c.times, time]).sort((a, b) => a.start - b.start);
      const text = time.on
        ? `Watering at ${clock(time.start)} every day for ${minutesText(time.minutes)}`
        : `Watering at ${clock(time.start)} turned off`;
      return noted({ ...c, times }, now, who, text, `time ${time.id}`);
    }
    case 'forgetTime': {
      const time = c.times.find((t) => t.id === command.id);
      return time ? noted({ ...c, times: c.times.filter((t) => t !== time) }, now, who, `Watering at ${clock(time.start)} removed`) : c;
    }
    case 'set': {
      const { change } = command;
      let next: Controls = { ...c, ...change };
      for (const [name, value] of Object.entries(change)) {
        const key = name as keyof Settings;
        const text = SETTINGS[key];
        if (text && value !== c[key]) next = noted(next, now, who, text(value as never), key);
      }
      if (PARTS_OF_MODE.some((key) => key in change)) next = { ...next, mode: null };
      return change.autoWater ? waterDry(next, now, layout) : next;
    }
    case 'sensor': {
      const { ids, on } = command;
      const list = sensorsOf(layout).filter((s) => ids.includes(s.id) && c.sensorsOff.includes(s.id) === on);
      if (!list.length) return c;
      const sensorsOff = on ? c.sensorsOff.filter((id) => !ids.includes(id)) : [...c.sensorsOff, ...list.map((s) => s.id)];
      // A sensor that comes back sends its first reading at once.
      const got = on ? { ...c.got, ...Object.fromEntries(list.map((s) => [s.id, now])) } : c.got;
      const text = list.length === 1 ? `${list[0].name} turned ${on ? 'on' : 'off'}` : `${list.length} sensors turned ${on ? 'on' : 'off'}`;
      return marked(noted({ ...c, sensorsOff, got }, now, who, text), layout);
    }
    case 'pull': {
      const list = sensorsOf(layout).filter((s) => command.ids.includes(s.id) && s.works && !unheard(c, s.id));
      const got = { ...c.got, ...Object.fromEntries(list.map((s) => [s.id, now])) };
      return marked({ ...c, got }, layout);
    }
    case 'limit': {
      const { id, limit } = command;
      const name = sensorsOf(layout).find((s) => s.id === id)?.name;
      if (!name) return c;
      const none = limit.low === null && limit.high === null;
      const limits = none ? without(c.limits, [id]) : { ...c.limits, [id]: limit };
      return noted({ ...c, limits }, now, who, `${name}: ${none ? 'warning limits removed' : 'warning limits changed'}`, `limit ${id}`);
    }
    case 'gate':
      return command.open === c.gateOpen ? c : own(noted({ ...c, gateOpen: command.open }, now, who, command.open ? 'Gate unlocked' : 'Gate locked'));
    case 'siren':
      return command.on ? sounded(c, now, who) : c.siren ? noted({ ...c, siren: null }, now, who, 'Siren stopped') : c;
    case 'rule': {
      const { rule } = command;
      const known = c.rules.find((r) => r.id === rule.id);
      if (!known && c.rules.length >= MOST_RULES) return c;
      const rules = known ? c.rules.map((r) => (r.id === rule.id ? rule : r)) : [...c.rules, rule];
      const text = !known ? 'Rule added' : rule.on === known.on ? 'Rule changed' : `Rule turned ${rule.on ? 'on' : 'off'}`;
      return noted({ ...c, rules, ruleOn: c.ruleOn.filter((id) => id !== rule.id) }, now, who, `${text}: ${ruleText(rule)}`, `rule ${rule.id}`);
    }
    case 'forgetRule': {
      const rule = c.rules.find((r) => r.id === command.id);
      if (!rule) return c;
      const next = { ...c, rules: c.rules.filter((r) => r !== rule), ruleOn: c.ruleOn.filter((id) => id !== rule.id) };
      return noted(next, now, who, `Rule removed: ${ruleText(rule)}`);
    }
    case 'pretend': {
      const { dust, soil, ...rest } = command.change;
      const got = { ...c.got };
      const said = (id: string) => (got[id] = now);
      if (rest.level !== undefined) said(OWN_SENSORS.level);
      if (rest.salt !== undefined) said(OWN_SENSORS.salt);
      if (dust !== undefined) said(OWN_SENSORS.dust);
      if (soil !== undefined) for (const s of layout.sensors) if (s.kind === 'soil') said(s.id);
      let next: Controls = { ...marked(c, layout), got, readings: { ...c.readings, ...rest } };
      if (soil !== undefined) next = { ...next, readings: { ...next.readings, soil }, uneven: {} };
      if (dust !== undefined) next = { ...next, dust: { at: now, percent: dust }, washed: {} };
      next = marked(next, layout);
      const block = next.pump && pumpBlock(next, layout);
      if (block) next = pumpEnds(next, now, 'Safety stop', layout, undefined, `: ${block}`);
      const dirty = next.wash && washBlock(next);
      return dirty ? washEnds(next, now, 'Safety stop', layout, `: ${dirty}`) : next;
    }
    case 'count': {
      const counts = { ...c.counts };
      if (command.insects === null) delete counts[command.date];
      else counts[command.date] = command.insects;
      const text = command.insects === null ? `Trap count of ${command.date} removed` : `${command.insects} insects counted on the trap on ${command.date}`;
      return noted({ ...c, counts }, now, who, text, `count ${command.date}`);
    }
    case 'visit': {
      const { kind, animal } = command;
      const visit: Visit = { id: newId(), at: now, kind, ...(animal && { animal }), seen: false };
      const what = kind === 'person' ? 'A person' : animal ? `A ${animal}` : 'An animal';
      let next = noted({ ...c, visits: [visit, ...c.visits].slice(0, 30) }, now, 'Entry camera (test)', `${what} came in`);
      if (kind === 'animal' && c.sirenAuto) next = sounded(next, now, 'Entry camera (test)');
      for (const rule of c.rules) {
        if (rule.on && rule.what === kind) next = carryOut(noted(next, now, 'Own rule', ruleText(rule)), rule.then, now, layout);
      }
      return next;
    }
    case 'trouble': {
      const { kind, target, spot = 0.5 } = command;
      const { sort, label } = KINDS[kind];
      const there = sort === 'sensor' ? sensorsOf(layout).some((s) => s.id === target && s.works)
        : sort === 'water' ? layout.zones.some((z) => z.id === target) : layout.rows.some((r) => r.id === target);
      const same = c.troubles.some((t) => t.target === target && sortOf(t) === sort);
      if (!there || same || c.troubles.length >= MOST_TROUBLES) return c;
      const trouble: Trouble = { id: newId(), kind, target, spot, at: now, found: null };
      const next = sort === 'wash' ? c : movedTo(c, now, layout);
      return marked(noted({ ...next, troubles: [...c.troubles, trouble] }, now, who, `Test: ${label.toLowerCase()} at ${inText(targetName(trouble, layout))}`), layout);
    }
    case 'fixed':
      return repaired(c, command.id, now, who, layout);
    case 'cams':
      return noted({ ...c, cams: command.cams?.slice(0, MOST_CAMS) ?? null }, now, who, command.cams ? 'Cameras moved' : 'Cameras put in the best places', 'cams');
    case 'seen':
      return { ...c, visits: c.visits.map((v) => (v.seen ? v : { ...v, seen: true })) };
  }
}

/** The driest and the wettest bed, for people. */
export const soilSpread = (c: Controls, layout: SiteLayout, now: string): { mean: number; low: number; high: number } => {
  const list = Object.values(soilsAt(c, layout, now));
  return { mean: soilMean(c, layout, now), low: Math.min(...list), high: Math.max(...list) };
};
