import { formatClock, siteClock } from '../geo/sunPosition';
import type { EntityType, SiteLayout } from '../types/platform';
import {
  ACTS,
  type Controls,
  holdOf,
  holdText,
  levelSaid,
  OWN_SENSORS,
  pumpBlock,
  ruleText,
  saltLimit,
  saltSaid,
  sameTurn,
  soilsAt,
  turns,
  unheard,
} from './control';
import { spotOf } from './cropLight';
import { CROPS } from './crops';
import { daysOf, strongWind, type Forecast } from './forecast';
import { adviceFor } from './growthAdvice';
import { dayNumber, growthOn, zoneOn } from './growthModel';
import { conditionsOf, FAULT_NAMES, type PanelFault } from './panelHealth';
import { threatsFor } from './pestRisk';
import { resultsOf } from './results';
import { lastSent, sensorsOf, valueAt } from './sensors';
import { findingOf, sortOf } from './trouble';

/** Everything that needs attention in one field, the most urgent first. */

export type Level = 'urgent' | 'soon' | 'later';
export const LEVEL_NAMES: Record<Level, string> = { urgent: 'Now', soon: 'Soon', later: 'When you can' };
const ORDER: Level[] = ['urgent', 'soon', 'later'];

export interface Alert {
  id: string;
  level: Level;
  title: string;
  /** What to do about it. */
  help: string;
  /** Something in the field to look at. */
  at?: { type: EntityType; id: string; panel?: number };
  /** Or the page that has more about it. */
  page?: 'pests' | 'layout' | 'control';
}

const HEAVY_RAIN = 50;
const HOT_DAY = 36;
const names = (list: string[]) =>
  list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

/** Problems of the design and of the machines: these change only with the field itself. */
const lasting = new WeakMap<SiteLayout, Alert[]>();

export function lastingAlerts(layout: SiteLayout): Alert[] {
  const before = lasting.get(layout);
  if (before) return before;
  const list: Alert[] = [];
  for (const row of layout.rows) {
    const conditions = conditionsOf(layout.site.id, row);
    for (const fault of ['off', 'hot', 'dirty'] as PanelFault[]) {
      const panels = conditions.flatMap((c, i) => (c.fault === fault ? [i + 1] : []));
      if (!panels.length) continue;
      const which = panels.length === 1 ? `panel ${panels[0]}` : `${panels.length} panels`;
      list.push({
        id: `${fault} ${row.id}`,
        level: fault === 'dirty' ? 'later' : 'soon',
        title: `${FAULT_NAMES[fault]}: ${which} in row ${row.id}`,
        help: {
          off: 'They share one cable, so check that cable and its fuse first.',
          hot: 'Look for a crack or a loose plug, and have it checked.',
          dirty: 'Clean the glass early in the morning, while it is cool.',
          none: '',
        }[fault],
        at: { type: 'panel', id: row.id, panel: panels[0] },
      });
    }
  }
  for (const s of layout.sensors) {
    if (!s.online) list.push({ id: `sensor ${s.id}`, level: 'later', title: `${s.name} is not sending`, help: 'Replace its battery.', at: { type: 'sensor', id: s.id } });
  }
  for (const { id, zone, season, concern } of resultsOf(layout).crops) {
    if (concern === 'none') continue;
    const { text } = adviceFor(zone, season, layout);
    const title = { dark: 'Too much shade for', cold: 'Too cold for', hot: 'Too hot for', never: 'Will not ripen:' }[concern];
    list.push({ id: `crop ${id}`, level: 'later', title: `${title} ${zone.name.toLowerCase()}`, help: text, at: { type: 'crop_zone', id: zone.id } });
  }
  lasting.set(layout, list);
  return list;
}

/** "tomorrow at 14:00", from an hour on the clock of the field. */
function whenText(time: string, today: string): string {
  const [date, hour] = time.split('T');
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days === 0) return `today at ${hour}`;
  if (days === 1) return `tomorrow at ${hour}`;
  return `on ${dayName(date)} at ${hour}`;
}

export const dayName = (date: string): string =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

export function alertsOf(layout: SiteLayout, c: Controls, forecast: Forecast | null, now: string): Alert[] {
  const list: Alert[] = [];
  const { zones, site } = layout;
  const { date: today, minutes } = siteClock(now, site.timeZone);
  const [level, salt] = [levelSaid(c), saltSaid(c)];
  const growing = zones
    .map((z) => zoneOn(z, dayNumber(today)))
    .filter((z) => growthOn(z, today, spotOf(layout, z)).standing);

  const off = (id: string) => unheard(c, id);
  if (c.stopped) {
    list.push({ id: 'stop', level: 'urgent', title: 'The emergency stop is on', help: 'Release it on the Control page once everyone is safe.' });
  } else if (c.solarOff && layout.rows.length) {
    list.push({ id: 'solar', level: 'soon', title: 'The solar is turned off', help: 'The field makes no power until you turn it on.' });
  }
  for (const t of c.troubles) {
    if (!t.found) continue;
    const { title, did } = findingOf(t, c, layout, now);
    list.push({ id: `trouble ${t.id}`, level: sortOf(t) === 'sensor' ? 'soon' : 'urgent', title, help: `${did} This is a test.`, at: { type: 'trouble', id: t.id } });
  }
  const blind = [
    off(OWN_SENSORS.level) && 'the flood stop',
    off(OWN_SENSORS.salt) && c.saltStop && 'the salt stop',
  ].filter((x): x is string => !!x);
  if (blind.length) {
    list.push({ id: 'blind', level: 'soon', title: `A safety sensor is off: ${names(blind)} cannot work`, help: 'The pump does not start by itself until the sensor is on again.' });
  }
  for (const sensor of sensorsOf(layout)) {
    const limit = c.limits[sensor.id];
    if (!limit || !sensor.works || off(sensor.id)) continue;
    const value = valueAt(sensor, lastSent(c, sensor.id, now), c, layout);
    const low = limit.low !== null && value < limit.low;
    if (!low && (limit.high === null || value <= limit.high)) continue;
    list.push({
      id: `limit ${sensor.id}`,
      level: 'soon',
      title: `${sensor.name}: ${value.toFixed(sensor.digits)} ${sensor.unit}`,
      help: `${low ? 'Below' : 'Above'} your limit of ${low ? limit.low : limit.high} ${sensor.unit}.`,
      ...(sensor.inField && { at: { type: 'sensor' as const, id: sensor.id } }),
    });
  }
  for (const rule of c.rules) {
    if (rule.on && rule.then === 'warn' && c.ruleOn.includes(rule.id)) {
      list.push({ id: `rule ${rule.id}`, level: 'soon', title: ruleText(rule), help: `Your own rule: ${ACTS.warn}.` });
    }
  }
  if (!off(OWN_SENSORS.level) && level >= c.floodAt) {
    list.push({ id: 'flood', level: 'urgent', title: `Flood: ${level} cm of water on the field`, help: 'Open the drain. The pump stays off until the water is lower.' });
  }
  const limit = saltLimit(zones);
  if (limit && !off(OWN_SENSORS.salt) && salt > limit.whole) {
    const bad = salt >= limit.most;
    list.push({
      id: 'salt',
      level: bad ? 'urgent' : 'soon',
      title: `Water is ${bad ? 'too' : 'getting'} salty: ${salt.toFixed(1)} dS/m`,
      help: `It hurts the ${limit.crop.toLowerCase()} first, from ${limit.whole.toFixed(1)} dS/m. ${
        bad && c.saltStop ? 'The pump stays off.' : 'Mix in fresh water or wait before watering.'
      }`,
    });
  }
  const soils = soilsAt(c, layout, now);
  const dry = growing.filter((z) => soils[z.id] < z.moistureRange[0] && !c.pump?.zones[z.id]);
  if (dry.length) {
    list.push({
      id: 'dry',
      level: 'soon',
      title: `Dry soil: ${names([...new Set(dry.map((z) => z.crop.toLowerCase()))])}`,
      help: pumpBlock(c, layout)
        ? 'The pump may not run now, so find other water.'
        : c.autoWater
          ? 'Water by soil looks once an hour, and leaves out closed valves.'
          : 'Start the pump, or turn on water by soil.',
    });
  }
  const unseen = c.visits.filter((v) => !v.seen);
  if (unseen.length) {
    const people = unseen.filter((v) => v.kind === 'person').length;
    const animals = unseen.length - people;
    const parts = [
      people ? `${people} ${people === 1 ? 'person' : 'people'}` : '',
      animals ? `${animals} ${animals === 1 ? 'animal' : 'animals'}` : '',
    ].filter(Boolean);
    list.push({ id: 'visit', level: 'urgent', title: `Test alarm: ${names(parts)} came in`, help: 'Look at the entry camera.', page: 'pests' });
  }
  const last = Object.keys(c.counts).sort().at(-1);
  if (last && Date.parse(today) - Date.parse(last) <= 3 * 86_400_000 && c.counts[last] >= c.trapLimit) {
    list.push({ id: 'trap', level: 'soon', title: `${c.counts[last]} insects on the trap`, help: `That is over your limit of ${c.trapLimit}. Walk the field and look at the plants.`, page: 'pests' });
  }

  if (forecast) {
    const days = daysOf(forecast, today);
    const wind = strongWind(forecast, now, site.timeZone, c.windLimit, 48);
    const flat = !layout.rows.some((r) => turns(r) && holdOf(c, r.id) !== 0);
    if (wind) {
      const near = wind.time <= `${today}T${formatClock(Math.min(1439, minutes + 360))}`;
      list.push({
        id: 'wind',
        level: near && !flat ? 'urgent' : 'soon',
        title: `Strong wind ${whenText(wind.time, today)}: gusts of ${Math.round(wind.gust)} km/h`,
        help: flat ? 'The panels cannot turn or already lie flat.' : 'Lay the panels flat before it comes.',
      });
    } else if (c.hold !== null && !c.stopped) {
      list.push({ id: 'hold', level: 'later', title: `All turning panels ${holdText(c.hold, sameTurn(layout.rows.filter(turns)))}`, help: 'No strong wind is coming, so let them follow the sun again for more power.' });
    }
    const wet = days.slice(0, 3).find((d) => d.rain >= HEAVY_RAIN);
    if (wet) list.push({ id: 'rain', level: 'soon', title: `Heavy rain on ${dayName(wet.date)}: ${Math.round(wet.rain)} mm`, help: 'Clear the drains and skip the watering times.' });
    const hot = days.slice(0, 3).find((d) => d.max >= HOT_DAY);
    if (hot && growing.length) list.push({ id: 'heat', level: 'soon', title: `Heat on ${dayName(hot.date)}: ${Math.round(hot.max)} °C`, help: 'Water early in the morning, not at midday.' });
    for (const { threat, days: week } of threatsFor([...new Set(growing.map((z) => z.plant))], days)) {
      const day = week.slice(0, 4).find((d) => d.risk === 'high');
      if (!day) continue;
      const crops = growing.filter((z) => threat.crops.includes(z.plant)).map((z) => CROPS[z.plant].crop.toLowerCase());
      list.push({ id: `pest ${threat.id}`, level: 'soon', title: `Weather for ${threat.name.toLowerCase()} ${day.date === today ? 'today' : `on ${dayName(day.date)}`}`, help: `Check the ${names([...new Set(crops)])}. ${threat.look}`, page: 'pests' });
    }
  } else if (c.hold !== null && !c.stopped) {
    list.push({ id: 'hold', level: 'later', title: `All turning panels ${holdText(c.hold, sameTurn(layout.rows.filter(turns)))}`, help: 'Let them follow the sun again when the wind is gone.' });
  }
  // Washing takes care of dirty panels, and a sensor that is off cannot fail.
  const still = lastingAlerts(layout).filter(({ id, at }) => !at || (id.startsWith('dirty') ? !c.washed[at.id] : !(id.startsWith('sensor') && off(at.id))));
  return [...list, ...still].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
}
