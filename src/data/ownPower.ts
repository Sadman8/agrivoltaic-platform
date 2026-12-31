import type { SiteLayout } from '../types/platform';
import { powerByHour } from './reportData';
import { resultsOf } from './results';
import { MONTH_DAYS, waterPlan, PUMP_GIVES, type PumpSetup } from './water';

/**
 * Where the power of the field goes: used right away, kept in a battery for the night, or sold. Worked
 * out hour by hour for one usual day of each month.
 */

export interface PowerUse {
  /** Homes, and what one uses in a day, in kWh. */
  homes: number;
  homeDay: number;
  /** Counts the pump from the Water page. */
  pump: boolean;
  /** A cold store runs day and night, in kWh a day. */
  cold: number;
  /** Machines that run from 8 to 17, such as a rice mill, in kWh a day. */
  machines: number;
  /** Battery that is there, in kWh as written on it. */
  battery: number;
  /** What one kWh from the grid costs. */
  buy: number;
}

export const USE_LIMITS = {
  homes: [0, 500],
  homeDay: [1, 60],
  cold: [0, 5000],
  machines: [0, 5000],
  battery: [0, 20_000],
  buy: [0, 1000],
} as const;

const USUAL: PowerUse = { homes: 1, homeDay: 5, pump: true, cold: 0, machines: 0, battery: 0, buy: 10 };

export function powerUse(saved: unknown): PowerUse {
  if (typeof saved !== 'object' || saved === null) return USUAL;
  const v = saved as Record<string, unknown>;
  const next = { ...USUAL };
  for (const key of ['homes', 'homeDay', 'cold', 'machines', 'battery', 'buy'] as const) {
    const n = v[key];
    const [low, high] = USE_LIMITS[key];
    if (typeof n === 'number' && n >= low && n <= high) next[key] = n;
  }
  if (typeof v.pump === 'boolean') next.pump = v.pump;
  return next;
}

/** How a home spreads its power over the day: a little by day, most in the evening. Our own estimate. */
const HOME = [3, 3, 3, 3, 3, 4, 4, 4, 3, 3, 3, 4, 4, 4, 3, 3, 4, 5, 8, 9, 9, 8, 6, 4];
const HOME_ALL = HOME.reduce((a, b) => a + b, 0);
const WORK_FROM = 8;
const WORK_TO = 17;

/** Share of a battery that may be used, and what comes back of the power that goes in. */
export const BATTERY_MAY = 0.8;
export const COMES_BACK = 0.9;
/** Most batteries fill or empty in no less than two hours: 0.5 kW for each kWh of their size. */
export const BATTERY_PACE = 0.5;

/** Use in each hour of a usual day of one month, in kW. */
function useOn(use: PowerUse, pumpDay: number, pumpHours: number): number[] {
  const from = Math.round(12.5 - pumpHours / 2);
  return HOME.map((share, h) => {
    const home = (use.homes * use.homeDay * share) / HOME_ALL;
    const work = h >= WORK_FROM && h < WORK_TO ? use.machines / (WORK_TO - WORK_FROM) : 0;
    const pump = h >= from && h < from + pumpHours ? pumpDay / pumpHours : 0;
    return home + use.cold / 24 + work + pump;
  });
}

/** Power for the pump on a usual day of one month, in kWh. */
function pumpDayOf(layout: SiteLayout, pump: PumpSetup, month: number): number {
  return (waterPlan(layout, pump.method).months[month] / MONTH_DAYS[month]) * pump.lift * (9.81 / 3600) / PUMP_GIVES;
}

const pumpHours = (pump: PumpSetup) => Math.max(1, Math.round(pump.hours));

/** What the farm uses in each hour of any day without the pump, in kW. */
export const farmByHour = (use: PowerUse): number[] => useOn(use, 0, 1);

/** What the farm uses in each hour of a usual day of one month, in kW. */
export const needByHour = (layout: SiteLayout, use: PowerUse, pump: PumpSetup, month: number): number[] =>
  useOn(use, use.pump ? pumpDayOf(layout, pump, month) : 0, pumpHours(pump));

interface Day {
  used: number;
  direct: number;
  stored: number;
  bought: number;
  sold: number;
}

function dayOf(made: number[], need: number[], battery: number): Day {
  const room = battery * BATTERY_MAY;
  let kept = 0;
  let day: Day = { used: 0, direct: 0, stored: 0, bought: 0, sold: 0 };
  // After a few days alike, the battery starts each one as full as it ended the last.
  for (let round = 0; round < 4; round++) {
    day = { used: 0, direct: 0, stored: 0, bought: 0, sold: 0 };
    for (let h = 0; h < 24; h++) {
      const direct = Math.min(made[h], need[h]);
      const extra = made[h] - direct;
      const into = Math.min(extra, (room - kept) / COMES_BACK, battery * BATTERY_PACE);
      kept += into * COMES_BACK;
      const out = Math.min(kept, need[h] - direct);
      kept -= out;
      day.used += need[h];
      day.direct += direct;
      day.stored += out;
      day.bought += need[h] - direct - out;
      day.sold += extra - into;
    }
  }
  return day;
}

export interface PowerPlan {
  /** All in kWh a year. */
  made: number;
  used: number;
  direct: number;
  stored: number;
  bought: number;
  sold: number;
  /** For each month, in kWh. */
  months: { direct: number; stored: number; bought: number }[];
  /** The battery, in kWh as written on it, that brings an average day through its night. */
  fits: number;
  /** False when the panels make less in some month than is used, so no battery can do it all. */
  enough: boolean;
}

export function powerPlan(layout: SiteLayout, use: PowerUse, pump: PumpSetup): PowerPlan {
  const { months: monthly, kwh } = resultsOf(layout);
  const table = powerByHour(layout);
  const total = { used: 0, direct: 0, stored: 0, bought: 0, sold: 0 };
  let night = 0;
  let enough = true;
  const months = MONTH_DAYS.map((days, m) => {
    const raw = table.map((hour) => hour[m]);
    const sum = raw.reduce((a, b) => a + b, 0);
    // The hours give the shape of the day; the total comes from the yearly count.
    const made = raw.map((kw) => (sum > 0 ? (kw / sum) * (monthly[m] / days) : 0));
    const need = needByHour(layout, use, pump, m);
    const day = dayOf(made, need, use.battery);
    const alone = dayOf(made, need, 0);
    const lack = alone.bought;
    if (lack / COMES_BACK > alone.sold + 0.01) enough = false;
    night = Math.max(night, Math.min(lack, alone.sold * COMES_BACK));
    for (const k of ['used', 'direct', 'stored', 'bought', 'sold'] as const) total[k] += day[k] * days;
    return { direct: day.direct * days, stored: day.stored * days, bought: day.bought * days };
  });
  return { made: kwh, ...total, months, fits: night / BATTERY_MAY, enough };
}

/** Batteries come in steps, so this rounds up to a size that reads well. */
export function batterySize(kwh: number): number {
  if (kwh <= 0) return 0;
  const step = kwh < 10 ? 1 : kwh < 50 ? 5 : kwh < 200 ? 10 : 50;
  return Math.ceil(kwh / step - 0.01) * step;
}
