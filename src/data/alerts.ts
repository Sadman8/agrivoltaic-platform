import { formatClock, siteClock } from '../geo/sunPosition';
import type { EntityType, SiteLayout } from '../types/platform';
import { holdText, pumpBlock, saltLimit, soilAt, soilOf, type Controls } from './control';
import { spotOf } from './cropLight';
import { CROPS } from './crops';
import { daysOf, strongWind, type Forecast } from './forecast';
import { adviceFor } from './growthAdvice';
import { growthOn } from './growthModel';
import { conditionsOf, FAULT_NAMES, type PanelFault } from './panelHealth';
import { threatsFor } from './pestRisk';
import { resultsOf } from './results';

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
  page?: 'pests' | 'layout';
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
  for (const { zone, season, concern } of resultsOf(layout).crops) {
    if (concern === 'none') continue;
    const { text } = adviceFor(zone, season, layout);
    const title = { dark: 'Too much shade for', cold: 'Too cold for', hot: 'Too hot for', never: 'Will not ripen:' }[concern];
    list.push({ id: `crop ${zone.id}`, level: 'later', title: `${title} ${zone.name.toLowerCase()}`, help: text, at: { type: 'crop_zone', id: zone.id } });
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
  const { level, salt } = c.readings;
  const growing = zones.filter((z) => growthOn(z, today, spotOf(layout, z)).standing);

  if (level >= c.floodAt) {
    list.push({ id: 'flood', level: 'urgent', title: `Flood: ${level} cm of water on the field`, help: 'Open the drain. The pump stays off until the water is lower.' });
  }
  const limit = saltLimit(zones);
  if (limit && salt > limit.whole) {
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
  const soil = soilAt(c, now);
  const dry = growing.filter((z) => soilOf(z, zones, soil) < z.moistureRange[0]);
  if (dry.length && !c.pump) {
    list.push({
      id: 'dry',
      level: 'soon',
      title: `Dry soil: ${names([...new Set(dry.map((z) => z.crop.toLowerCase()))])}`,
      help: pumpBlock(c, layout) ? 'The pump may not run now, so find other water.' : 'Start the pump, or add a watering time.',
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
    const flat = c.hold === 0 || !layout.rows.some((r) => r.tilt === 'sun');
    if (wind) {
      const near = wind.time <= `${today}T${formatClock(Math.min(1439, minutes + 360))}`;
      list.push({
        id: 'wind',
        level: near && !flat ? 'urgent' : 'soon',
        title: `Strong wind ${whenText(wind.time, today)}: gusts of ${Math.round(wind.gust)} km/h`,
        help: flat ? 'The panels cannot turn or already lie flat.' : 'Lay the panels flat before it comes.',
      });
    } else if (c.hold !== null) {
      list.push({ id: 'hold', level: 'later', title: `All turning panels ${holdText(c.hold)}`, help: 'No strong wind is coming, so let them follow the sun again for more power.' });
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
  } else if (c.hold !== null) {
    list.push({ id: 'hold', level: 'later', title: `All turning panels ${holdText(c.hold)}`, help: 'Let them follow the sun again when the wind is gone.' });
  }
  return [...list, ...lastingAlerts(layout)].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
}
