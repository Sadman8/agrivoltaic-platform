import { siteTimeToIso, sunAt } from '../geo/sunPosition';
import type { Prices, SiteLayout } from '../types/platform';
import { formatDay } from './growthModel';
import { formatLand, formatMoney, formatMwh, formatShare, moneyOf, resultsOf, type Money } from './results';
import { rowYields, yearlyPower } from './solarYield';
import { airTemperature, irradianceAt } from './weather';

/** What the report works out on top of the results. */

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const YEARS = 25;
const SOUND = 0.97;

const hourly = new WeakMap<SiteLayout, number[][]>();

/** Average power in kW for each hour of the day (first) and each month (second), on the field's clock. */
export function powerByHour(layout: SiteLayout): number[][] {
  const before = hourly.get(layout);
  if (before) return before;
  const { site, rows } = layout;
  const days = ['05', '15', '25'];
  const table = Array.from({ length: 24 }, () => new Array<number>(12).fill(0));
  for (let month = 0; month < 12; month++) {
    for (const day of days) {
      const date = `2026-${String(month + 1).padStart(2, '0')}-${day}`;
      for (let hour = 0; hour < 24; hour++) {
        const min = hour * 60 + 30;
        const sun = sunAt(siteTimeToIso(date, min, site.timeZone), site.origin);
        if (sun.direction.y <= 0.01) continue;
        const light = irradianceAt(date, min, sun, site.climate);
        const { perKw } = rowYields(sun, light, airTemperature(date, min, site.origin.lat, site.climate), layout);
        table[hour][month] += perKw.reduce((s, v, i) => s + v * rows[i].ratedKw * SOUND, 0) / days.length;
      }
    }
  }
  hourly.set(layout, table);
  return table;
}

/** Share of the yearly power that dirt and faults cost now. */
export function lostToFaults(layout: SiteLayout): { kwh: number; share: number } {
  const { total, rows } = yearlyPower(layout);
  // A few percent under full health is normal and not a fault.
  const kwh = layout.rows.reduce((s, r) => s + (r.health < 0.9 ? rows[r.id] * (1 - r.health / SOUND) : 0), 0);
  return { kwh, share: total ? kwh / total : 0 };
}

export interface Lever {
  name: string;
  /** Gain after all years with this 20% lower and 20% higher. */
  less: number;
  more: number;
}

/** Money gained in all years next to a field with crops only, after paying for the panels. */
const gainOf = ({ yearly, yearlyWithout, build }: Money) => (yearly - yearlyWithout) * YEARS - build;

export function moneyReport(layout: SiteLayout, prices: Prices): { money: Money; gain: number; levers: Lever[] } {
  const money = moneyOf(layout, prices);
  const crops = (f: number, key: 'price' | 'cost') =>
    Object.fromEntries(Object.entries(prices.crops).map(([k, c]) => [k, { ...c, [key]: c[key] * f }])) as Prices['crops'];
  const changes: [string, (f: number) => Partial<Prices>][] = [
    ['Price of power', (f) => ({ power: prices.power * f })],
    ['Cost of building', (f) => ({ build: prices.build * f, buildHigher: prices.buildHigher * f })],
    ['Yearly care', (f) => ({ care: prices.care * f })],
    ['Crop prices', (f) => ({ crops: crops(f, 'price') })],
  ];
  const levers = changes
    .map(([name, change]) => ({
      name,
      less: gainOf(moneyOf(layout, { ...prices, ...change(0.8) })),
      more: gainOf(moneyOf(layout, { ...prices, ...change(1.2) })),
    }))
    .sort((a, b) => Math.abs(b.more - b.less) - Math.abs(a.more - a.less));
  return { money, gain: gainOf(money), levers };
}

/** The report in a few sentences. Written by fixed rules from the numbers. */
export function summaryOf(layout: SiteLayout, prices: Prices, own: boolean, urgent: number): string[] {
  const { kwh, months, harvestShare, land, crops } = resultsOf(layout);
  const list: string[] = [];
  if (kwh > 0) {
    const best = months.indexOf(Math.max(...months));
    const weak = months.indexOf(Math.min(...months));
    list.push(`The panels can make about ${formatMwh(kwh)} in a year. ${LONG[best]} is the best month and ${LONG[weak]} the weakest.`);
  } else {
    list.push('This field has no panels, so it makes no power.');
  }
  if (harvestShare !== null && kwh > 0) {
    list.push(`The crops give about ${formatShare(harvestShare)} of what they would give without panels. The land score is ${formatLand(land)}, where 1 means no gain from sharing the land.`);
  }
  const poor = crops.filter((c) => c.concern !== 'none');
  if (poor.length) list.push(`${poor.length} of ${crops.length} crops ${poor.length === 1 ? 'does' : 'do'} not get what ${poor.length === 1 ? 'it needs' : 'they need'}. The Problems part says what to change.`);
  else if (crops.length) list.push(`Every crop gets enough light and warmth. The first is planted on ${formatDay(Math.min(...crops.map((c) => c.season.planted)))}.`);
  if (kwh > 0) {
    const { money } = moneyReport(layout, prices);
    const start = own ? 'At your prices' : 'At the example prices';
    list.push(
      money.years === null
        ? `${start} the panels do not earn back what they cost.`
        : `${start} the panels are paid back after about ${money.years.toFixed(1)} years, and ${formatMoney(money.yearly, prices.currency)} is left over each year.`,
    );
  }
  list.push(urgent ? `${urgent} ${urgent === 1 ? 'thing needs' : 'things need'} attention now or soon.` : 'There are no urgent warnings right now.');
  return list;
}
