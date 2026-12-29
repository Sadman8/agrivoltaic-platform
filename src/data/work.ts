import type { SiteLayout } from '../types/platform';
import { spotOf } from './cropLight';
import { dateOf, dayNumber, growSeason, yearlyDay } from './growthModel';
import { allTurns } from './turns';
import { formatWater, waterInWeek, waterPlan, type Method } from './water';

/** The jobs on a field through the year, worked out from its crops and panels. */

export type TaskKind = 'plant' | 'water' | 'pests' | 'clean' | 'harvest' | 'beds' | 'check' | 'own';

export const TASK_NAMES: Record<TaskKind, string> = {
  plant: 'Planting',
  water: 'Water',
  pests: 'Pests',
  clean: 'Clean panels',
  harvest: 'Harvest',
  beds: 'Beds',
  check: 'Check',
  own: 'Your own',
};

export interface Task {
  /** Stays the same for the same job, so that a tick is not lost. */
  id: string;
  day: number;
  kind: TaskKind;
  title: string;
  note?: string;
}

export interface OwnTask {
  id: string;
  date: string;
  text: string;
}

export interface WorkList {
  /** The day the list was first used; nothing before it can be late. */
  since: string | null;
  /** Jobs that are done, with the day they were ticked off. */
  done: Record<string, string>;
  own: OwnTask[];
}

const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));

export function workList(saved: unknown): WorkList {
  const v = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  const done = typeof v.done === 'object' && v.done !== null ? v.done : {};
  return {
    since: isDate(v.since) ? v.since : null,
    done: Object.fromEntries(Object.entries(done).filter((e): e is [string, string] => isDate(e[1]))),
    own: Array.isArray(v.own)
      ? v.own.filter((o): o is OwnTask => typeof o?.id === 'string' && isDate(o.date) && typeof o.text === 'string')
      : [],
  };
}

/** Mondays, counted in days from 1 January 1970, which was a Thursday. */
const isWeekday = (day: number, weekday: number) => (day + 4) % 7 === weekday;
const MONDAY = 1;
const THURSDAY = 4;

/** All jobs from one day up to and including another. */
export function tasksOf(layout: SiteLayout, method: Method, from: number, to: number): Task[] {
  const list: Task[] = [];
  const add = (task: Task) => {
    if (task.day >= from && task.day <= to) list.push(task);
  };
  const grows: [first: number, last: number][] = [];
  const years = [new Date(from * 86_400_000).getUTCFullYear() - 1, new Date(to * 86_400_000).getUTCFullYear()];
  for (const zone of allTurns(layout.zones)) {
    const key = `${zone.id} ${zone.plant}`;
    const name = zone.name.toLowerCase();
    for (let year = years[0]; year <= years[1]; year++) {
      const season = growSeason(zone.plant, spotOf(layout, zone), yearlyDay(zone.planted, year));
      const { planted, ready, end } = season;
      grows.push([planted, end]);
      add({ id: `beds ${key} ${dateOf(planted)}`, day: planted - 5, kind: 'beds', title: `Get the beds ready for ${name}` });
      add({ id: `plant ${key} ${dateOf(planted)}`, day: planted, kind: 'plant', title: `Plant ${name}` });
      if (ready !== null) {
        add({ id: `harvest ${key} ${dateOf(planted)}`, day: ready, kind: 'harvest', title: `Start to harvest ${name}`, note: 'Look at the plants first. The day is an estimate.' });
        add({ id: `clear ${key} ${dateOf(planted)}`, day: end, kind: 'beds', title: `Clear the beds of ${name}` });
      }
    }
  }
  const plan = waterPlan(layout, method);
  const wet = monthRain(layout);
  const cleanOn = layout.rows.length > 0;
  for (let day = from; day <= to; day++) {
    const date = dateOf(day);
    if (isWeekday(day, MONDAY)) {
      const m3 = waterInWeek(plan, day);
      if (m3 >= 0.5) add({ id: `water ${date}`, day, kind: 'water', title: 'Water the crops this week', note: `About ${formatWater(m3)} in all. Less if it rains.` });
      // Every second week, except when the rain does it.
      const month = Number(date.slice(5, 7)) - 1;
      if (cleanOn && Math.floor((day + 4) / 7) % 2 === 0 && !(wet && wet[month] > 150)) {
        add({ id: `clean ${date}`, day, kind: 'clean', title: 'Clean the panels', note: 'Early or late in the day, with cool panels and soft water. No salt water.' });
      }
    }
    if (isWeekday(day, THURSDAY) && grows.some(([a, b]) => day >= a && day < b)) {
      add({ id: `pests ${date}`, day, kind: 'pests', title: 'Look for pests and count the trap', note: 'Look under the leaves too.' });
    }
    if (cleanOn && /-(01|07)-10$/.test(date)) {
      add({ id: `check ${date}`, day, kind: 'check', title: 'Check posts, bolts and cables', note: 'An electrician should look at the cables and the inverter.' });
    }
  }
  return list;
}

/** Rain in each month in mm, when it is known. */
function monthRain({ site }: SiteLayout): number[] | null {
  const rain = site.climate?.rain;
  if (!rain) return null;
  const months = new Array<number>(12).fill(0);
  for (let d = 0; d < 365; d++) months[Number(dateOf(yearlyDay('01-01', 2026) + d).slice(5, 7)) - 1] += rain[d];
  return months;
}

export const ownTasks = (own: OwnTask[]): Task[] =>
  own.map(({ id, date, text }) => ({ id: `own ${id}`, day: dayNumber(date), kind: 'own', title: text }));

export const inOrder = (tasks: Task[]): Task[] => tasks.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));

const plain = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** The jobs as a calendar file, with a reminder at seven in the morning. Phones and computers can open it. */
export function calendarFile(tasks: Task[], field: string, now: string): string {
  const day = (n: number) => dateOf(n).replaceAll('-', '');
  const stamp = `${now.slice(0, 19).replace(/[-:]/g, '')}Z`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Agrivoltaic//Work list//EN',
    ...tasks.flatMap((t) => [
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(`${field} ${t.id}`)}@agrivoltaic`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(t.day)}`,
      `DTEND;VALUE=DATE:${day(t.day + 1)}`,
      `SUMMARY:${plain(`${t.title} (${field})`)}`,
      ...(t.note ? [`DESCRIPTION:${plain(t.note)}`] : []),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${plain(t.title)}`,
      'TRIGGER:PT7H',
      'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
